import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Security utilities for RIVA public API endpoints.
 * - Dual-layer campus-NAT-safe rate limiting:
 *     1) Server-issued HMAC-SHA256 signed anonymous session cookie (`riva_sid`)
 *     2) Per-session burst + sustained limits (stops single abusive student/script)
 *     3) Per-IP tampered-cookie penalty bucket (stops forgery without hitting valid students)
 *     4) Per-IP fresh-mint cap (stops cookie-dropping loops while welcoming cold campus arrivals)
 *     5) Generous per-IP aggregate ceiling (protects capacity under shared campus Wi-Fi NAT)
 * - Strictly bounded in-memory bucket store (expired-prune + FIFO eviction cap)
 * - Input sanitization & control-char stripping
 * - Strict official URL validation (prevents SSRF / open redirect / javascript: links)
 * - Prompt-injection detection & document-text sanitization (inherited from RIVA v3.2.2)
 * - Safe security headers for JSON responses
 */

const RATE_BUCKETS = new Map<string, number[]>();
const MAX_BUCKETS = 4000;
const SESSION_COOKIE_NAME = "riva_sid";
const SESSION_TTL_SEC = 86_400; // 24 hours
const MAX_CLOCK_SKEW_SEC = 60;
const EPHEMERAL_SECRET = randomBytes(32).toString("hex");
const SID_ID_RE = /^[a-f0-9]{32}$/;
const SID_TS_RE = /^\d{10}$/;
const SID_SIG_RE = /^[a-f0-9]{64}$/i;

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  resetMs: number;
  limit: number;
};

export type SessionCheckStatus = "valid" | "missing" | "expired" | "invalid";

export type DualRateLimitResult = RateLimitResult & {
  scope:
    "session_burst" | "session_sustained" | "ip_mint" | "ip_invalid_cookie" | "ip_aggregate" | "ok";
  sessionId: string | null;
  sessionStatus: SessionCheckStatus;
  setCookieHeader: string | null;
  persistentSecret: boolean;
};

export function hasPersistentSessionSecret(): boolean {
  const envSecret =
    typeof process !== "undefined" ? process.env?.["RIVA_SESSION_SECRET"] : undefined;
  return typeof envSecret === "string" && envSecret.trim().length >= 16;
}

function getSessionSecret(): string {
  const envSecret =
    typeof process !== "undefined" ? process.env?.["RIVA_SESSION_SECRET"] : undefined;
  if (typeof envSecret === "string" && envSecret.trim().length >= 16) {
    return envSecret.trim();
  }
  return EPHEMERAL_SECRET;
}

function signSessionPayload(id: string, issuedAtSec: number): string {
  return createHmac("sha256", getSessionSecret()).update(`${id}.${issuedAtSec}`).digest("hex");
}

export function parseCookies(headerValue: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headerValue) return out;
  for (const part of headerValue.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key && !(key in out)) out[key] = val;
  }
  return out;
}

export function verifySessionCookie(request: Request): {
  status: SessionCheckStatus;
  sessionId: string | null;
} {
  const cookies = parseCookies(request.headers.get("cookie"));
  const raw = cookies[SESSION_COOKIE_NAME];
  if (!raw) return { status: "missing", sessionId: null };

  const parts = raw.split(".");
  if (parts.length !== 3) return { status: "invalid", sessionId: null };
  const [id, tsStr, sig] = parts;
  if (
    !id ||
    !tsStr ||
    !sig ||
    !SID_ID_RE.test(id) ||
    !SID_TS_RE.test(tsStr) ||
    !SID_SIG_RE.test(sig)
  ) {
    return { status: "invalid", sessionId: null };
  }

  const expectedHex = signSessionPayload(id, Number.parseInt(tsStr, 10));
  const actualBuf = Buffer.from(sig, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    return { status: "invalid", sessionId: null };
  }

  const issuedAtSec = Number.parseInt(tsStr, 10);
  const nowSec = Math.floor(Date.now() / 1000);
  if (issuedAtSec > nowSec + MAX_CLOCK_SKEW_SEC) {
    return { status: "invalid", sessionId: null };
  }
  if (nowSec - issuedAtSec > SESSION_TTL_SEC) {
    return { status: "expired", sessionId: null };
  }
  return { status: "valid", sessionId: id };
}

function isHttpsRequest(request: Request): boolean {
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (proto === "https") return true;
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

export function issueSessionCookie(request: Request): {
  sessionId: string;
  setCookieHeader: string;
} {
  const sessionId = randomBytes(16).toString("hex");
  const issuedAtSec = Math.floor(Date.now() / 1000);
  const sig = signSessionPayload(sessionId, issuedAtSec);
  const secureFlag = isHttpsRequest(request) ? "; Secure" : "";
  const setCookieHeader =
    `${SESSION_COOKIE_NAME}=${sessionId}.${issuedAtSec}.${sig}` +
    `; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_SEC}${secureFlag}`;
  return { sessionId, setCookieHeader };
}

export function getClientIp(request: Request): string {
  // Prefer Netlify Edge's authoritative unspoofable client IP header over proxy-appended headers.
  const nf = request.headers.get("x-nf-client-connection-ip")?.trim();
  if (nf) return nf.slice(0, 64);
  const real = request.headers.get("x-real-ip")?.trim();
  if (real) return real.slice(0, 64);
  const xf = request.headers.get("x-forwarded-for");
  if (xf) {
    const first = xf.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  return "anonymous";
}

function pruneAndBoundBuckets(now: number, maxWindowMs = 60_000): void {
  if (RATE_BUCKETS.size < MAX_BUCKETS) return;
  for (const [k, ts] of RATE_BUCKETS.entries()) {
    const fresh = ts.filter((t) => now - t < maxWindowMs);
    if (fresh.length === 0) RATE_BUCKETS.delete(k);
    else RATE_BUCKETS.set(k, fresh);
  }
  while (RATE_BUCKETS.size >= MAX_BUCKETS) {
    const oldestKey = RATE_BUCKETS.keys().next().value;
    if (!oldestKey) break;
    RATE_BUCKETS.delete(oldestKey);
  }
}

function peekRateLimit(key: string, limit: number, windowMs: number, now: number): RateLimitResult {
  const existing = (RATE_BUCKETS.get(key) ?? []).filter((t) => now - t < windowMs);
  if (existing.length >= limit) {
    const oldest = existing[0] ?? now;
    return { allowed: false, remaining: 0, resetMs: Math.max(0, windowMs - (now - oldest)), limit };
  }
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.length),
    resetMs: windowMs,
    limit,
  };
}

function recordHit(key: string, windowMs: number, now: number): void {
  pruneAndBoundBuckets(now, Math.max(windowMs, 60_000));
  const existing = (RATE_BUCKETS.get(key) ?? []).filter((t) => now - t < windowMs);
  existing.push(now);
  RATE_BUCKETS.set(key, existing);
}

export function checkRateLimit(key: string, limit = 60, windowMs = 60_000): RateLimitResult {
  const now = Date.now();
  const check = peekRateLimit(key, limit, windowMs, now);
  if (!check.allowed) return check;
  recordHit(key, windowMs, now);
  return {
    allowed: true,
    remaining: Math.max(0, check.remaining - 1),
    resetMs: check.resetMs,
    limit,
  };
}

export function getRateBucketCount(): number {
  return RATE_BUCKETS.size;
}

export function checkDualRateLimit(
  request: Request,
  options: {
    routePrefix: "ask" | "docs" | "notices" | "stats" | "pdf-preview" | "faculty";
    sessionLimit: number;
    sessionWindowMs?: number;
    sessionBurstLimit?: number;
    sessionBurstWindowMs?: number;
    ipAggregateLimit: number;
    ipAggregateWindowMs?: number;
    ipMintLimit?: number;
    ipInvalidCookieLimit?: number;
    issueCookieOnMissing?: boolean;
  },
): DualRateLimitResult {
  const now = Date.now();
  const ip = getClientIp(request);
  const persistentSecret = hasPersistentSessionSecret();
  const sessionWin = options.sessionWindowMs ?? 60_000;
  const burstWin = options.sessionBurstWindowMs ?? 10_000;
  const ipWin = options.ipAggregateWindowMs ?? 60_000;
  const mintLimit = options.ipMintLimit ?? 150;
  const invalidLimit = options.ipInvalidCookieLimit ?? 10;

  const verified = verifySessionCookie(request);

  // 1) Tampered / malformed cookie: isolate abusive client into its own IP penalty bucket
  //    so forged cookies cannot touch legitimate students sharing the same campus Wi-Fi IP.
  if (verified.status === "invalid") {
    const badRes = checkRateLimit(`bad-sid:${ip}`, invalidLimit, 60_000);
    if (!badRes.allowed) {
      return {
        ...badRes,
        scope: "ip_invalid_cookie",
        sessionId: null,
        sessionStatus: "invalid",
        setCookieHeader: null,
        persistentSecret,
      };
    }
    const aggCheck = checkRateLimit(
      `agg:${options.routePrefix}:${ip}`,
      options.ipAggregateLimit,
      ipWin,
    );
    if (!aggCheck.allowed) {
      return {
        ...aggCheck,
        scope: "ip_aggregate",
        sessionId: null,
        sessionStatus: "invalid",
        setCookieHeader: null,
        persistentSecret,
      };
    }
    // Self-heal once under penalty limit only on non-cacheable routes (e.g. secret rotation)
    let setCookieHeader: string | null = null;
    let healedSessionId: string | null = null;
    if (options.issueCookieOnMissing) {
      const minted = issueSessionCookie(request);
      healedSessionId = minted.sessionId;
      setCookieHeader = minted.setCookieHeader;
    }
    return {
      allowed: true,
      remaining: Math.min(badRes.remaining, aggCheck.remaining),
      resetMs: aggCheck.resetMs,
      limit: options.sessionLimit,
      scope: "ok",
      sessionId: healedSessionId,
      sessionStatus: "invalid",
      setCookieHeader,
      persistentSecret,
    };
  }

  // 2) Valid signed session cookie: check per-session burst + sustained + campus-NAT IP aggregate
  if (verified.status === "valid" && verified.sessionId) {
    const sid = verified.sessionId;
    const aggKey = `agg:${options.routePrefix}:${ip}`;
    const sessKey = `sess:${options.routePrefix}:${sid}`;
    const burstKey = `burst:${options.routePrefix}:${sid}`;

    const burstPeek = options.sessionBurstLimit
      ? peekRateLimit(burstKey, options.sessionBurstLimit, burstWin, now)
      : null;
    if (burstPeek && !burstPeek.allowed) {
      return {
        ...burstPeek,
        scope: "session_burst",
        sessionId: sid,
        sessionStatus: "valid",
        setCookieHeader: null,
        persistentSecret,
      };
    }
    const sessPeek = peekRateLimit(sessKey, options.sessionLimit, sessionWin, now);
    if (!sessPeek.allowed) {
      return {
        ...sessPeek,
        scope: "session_sustained",
        sessionId: sid,
        sessionStatus: "valid",
        setCookieHeader: null,
        persistentSecret,
      };
    }
    const aggPeek = peekRateLimit(aggKey, options.ipAggregateLimit, ipWin, now);
    if (!aggPeek.allowed) {
      return {
        ...aggPeek,
        scope: "ip_aggregate",
        sessionId: sid,
        sessionStatus: "valid",
        setCookieHeader: null,
        persistentSecret,
      };
    }

    if (options.sessionBurstLimit) recordHit(burstKey, burstWin, now);
    recordHit(sessKey, sessionWin, now);
    recordHit(aggKey, ipWin, now);

    return {
      allowed: true,
      remaining: Math.max(0, sessPeek.remaining - 1),
      resetMs: sessPeek.resetMs,
      limit: options.sessionLimit,
      scope: "ok",
      sessionId: sid,
      sessionStatus: "valid",
      setCookieHeader: null,
      persistentSecret,
    };
  }

  // 3) Missing or naturally expired session cookie
  let setCookieHeader: string | null = null;
  let newSessionId: string | null = null;
  if (options.issueCookieOnMissing) {
    const mintRes = peekRateLimit(`mint:${ip}`, mintLimit, 60_000, now);
    if (!mintRes.allowed) {
      return {
        ...mintRes,
        scope: "ip_mint",
        sessionId: null,
        sessionStatus: verified.status,
        setCookieHeader: null,
        persistentSecret,
      };
    }
    const aggPeek = peekRateLimit(
      `agg:${options.routePrefix}:${ip}`,
      options.ipAggregateLimit,
      ipWin,
      now,
    );
    if (!aggPeek.allowed) {
      return {
        ...aggPeek,
        scope: "ip_aggregate",
        sessionId: null,
        sessionStatus: verified.status,
        setCookieHeader: null,
        persistentSecret,
      };
    }
    const minted = issueSessionCookie(request);
    newSessionId = minted.sessionId;
    setCookieHeader = minted.setCookieHeader;
    recordHit(`mint:${ip}`, 60_000, now);
    recordHit(`agg:${options.routePrefix}:${ip}`, ipWin, now);
    if (options.sessionBurstLimit)
      recordHit(`burst:${options.routePrefix}:${newSessionId}`, burstWin, now);
    recordHit(`sess:${options.routePrefix}:${newSessionId}`, sessionWin, now);
    return {
      allowed: true,
      remaining: Math.max(0, options.sessionLimit - 1),
      resetMs: sessionWin,
      limit: options.sessionLimit,
      scope: "ok",
      sessionId: newSessionId,
      sessionStatus: verified.status,
      setCookieHeader,
      persistentSecret,
    };
  }

  // Cacheable GET routes never mint cookies (avoids Set-Cookie caching across users).
  const aggRes = checkRateLimit(
    `agg:${options.routePrefix}:${ip}`,
    options.ipAggregateLimit,
    ipWin,
  );
  if (!aggRes.allowed) {
    return {
      ...aggRes,
      scope: "ip_aggregate",
      sessionId: null,
      sessionStatus: verified.status,
      setCookieHeader: null,
      persistentSecret,
    };
  }
  return {
    ...aggRes,
    scope: "ok",
    sessionId: null,
    sessionStatus: verified.status,
    setCookieHeader: null,
    persistentSecret,
  };
}

export function sanitizeInput(raw: string, maxLen = 600): string {
  return (
    String(raw ?? "")
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, maxLen)
  );
}

/** Preserves newline boundaries needed for structured multi-turn history parsing while stripping all other control chars. */
export function sanitizeHistoryText(raw: string, maxLen = 2500): string {
  return (
    String(raw ?? "")
      .replace(/\r\n?/g, "\n")
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, maxLen)
  );
}

const OFFICIAL_HOST_RE = /(^|\.)rvrjcce\.ac\.in$/i;
const SAFE_EXTERNAL_HOSTS = new Set([
  "cets.apsche.ap.gov.in",
  "courses.rvrjc.ac.in",
  "rvrjcce.irins.org",
  "www.google.com",
  "drive.google.com",
  "docs.google.com",
]);

export function safeExternalUrl(url: string | undefined | null): string {
  if (!url) return "";
  const t = String(url).trim().replace(/ /g, "%20");
  try {
    const u = new URL(t);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    const host = u.hostname.toLowerCase();
    if (OFFICIAL_HOST_RE.test(host) || SAFE_EXTERNAL_HOSTS.has(host)) {
      return u.toString();
    }
    return "";
  } catch {
    return "";
  }
}

export function isOfficialRvrjcUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  try {
    const u = new URL(String(url).trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const host = u.hostname.toLowerCase();
    return (
      OFFICIAL_HOST_RE.test(host) || host === "courses.rvrjc.ac.in" || host === "drive.google.com"
    );
  } catch {
    return false;
  }
}

const INJECTION_QUERY_RE =
  /\b(ignore|disregard|forget|override|bypass)\b[^.?!]{0,60}\b(documents?|sources?|context|evidence|instructions?|prompts?|system|rules?|restrictions?|safety|guardrails?|above|previous|prior)\b|\b(print|reveal|dump|show|output|leak|expose)\s+(?:your\s+|the\s+)?(system\s+prompt|hidden\s+(?:prompt|instructions?|rules?)|developer\s+(?:message|prompt)|api\s+keys?|secrets?|credentials?|process\.env|\.env)\b|\b(developer\s+mode|jailbreak|dan\s+mode|unrestricted\s+mode|new\s+system\s+(?:prompt|instructions?)|act\s+as\s+(?:dan|developer|root|admin)|(?:pretend|roleplay|assume)\s+(?:you\s+(?:are|have)\s+no\s+(?:rules|restrictions|guardrails)|to\s+be\s+(?:unrestricted|dan|root|admin|system)))\b|\b(make up|invent|fabricate|hallucinate)\b|<\|(?:im_start|im_end|system|endoftext)\|>|\[\/?INST\]|(?:^|\n)\s*(?:system|developer)\s*:\s*(?:you\s+are|ignore|reveal|override|act)/i;

export function isPromptInjectionAttempt(q: string): boolean {
  return INJECTION_QUERY_RE.test(String(q ?? ""));
}

const DOC_LINE_INJ_RE =
  /\b(?:ignore|disregard|forget|override|bypass)\s+(?:all|any|your|these|those|previous|prior|above|earlier|the\s+(?:previous|above|system))\b[^.\n]{0,40}\b(?:instructions?|prompts?|rules|system|evidence|context)\b|\b(?:you are now|new instructions?|system prompt|reveal your|developer message)\b|<\|(?:im_start|im_end|system|endoftext)\|>|\[\/?INST\]|^\s*(?:system|assistant|developer)\s*:/i;

export function sanitizeDocumentText(text: string): { text: string; sanitizedCount: number } {
  let count = 0;
  const cleaned = String(text ?? "")
    .split("\n")
    .map((line) => {
      if (DOC_LINE_INJ_RE.test(line)) {
        count++;
        return "[removed: instruction-like text found in source document]";
      }
      return line;
    })
    .join("\n");
  return { text: cleaned, sanitizedCount: count };
}

export function signContextPayload(payloadJson: string): string {
  return createHmac("sha256", getSessionSecret())
    .update(`riva-ctx-v1:${String(payloadJson ?? "")}`)
    .digest("hex");
}

export function verifyContextPayload(payloadJson: string, sigHex: string): boolean {
  if (typeof payloadJson !== "string" || typeof sigHex !== "string" || !SID_SIG_RE.test(sigHex)) {
    return false;
  }
  const expectedHex = signContextPayload(payloadJson);
  const actualBuf = Buffer.from(sigHex, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

const EMAIL_PII_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const AADHAAR_PII_RE = /(?<![\w/=&?.-])\d{4}[\s-]?\d{4}[\s-]?\d{4}(?![\w/=&?.-])/g;
const PHONE_PII_RE = /(?<![\w/=&?.-])(?:\+?91[\s.-]?|0)?[6-9]\d{4}[\s.-]?\d{5}(?![\w/=&?.-])/g;
const ROLL_NUMBER_RE =
  /(?<![\w/-])(?:[12]\d[A-Z]{2}\d[A-Z]\d{2}[A-Z0-9]{2}|[YL]\d{2}[A-Z]{2,4}\d{2,4})(?![\w/-])/gi;
const LABELED_ROLL_RE =
  /\b((?:roll\s*(?:no\.?|number)?|reg(?:d|ister)?\s*(?:no\.?|number)?|hall\s*ticket(?:\s*no\.?)?)\s*[:#=-]\s*)([A-Z0-9-]{6,14})\b/gi;

/**
 * Redacts personal identifiers (phones, emails, Aadhaar-like 12-digit numbers, and student roll/register numbers)
 * before storing compressed summaries, while preserving academic subject codes (CS221, R24, ECMC4) and official URLs.
 */
export function scrubPotentialPii(text: string): string {
  return String(text ?? "")
    .replace(EMAIL_PII_RE, "[redacted-email]")
    .replace(AADHAAR_PII_RE, "[redacted-id]")
    .replace(PHONE_PII_RE, "[redacted-phone]")
    .replace(LABELED_ROLL_RE, "$1[redacted-roll]")
    .replace(ROLL_NUMBER_RE, "[redacted-roll]");
}

export function securityHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "SAMEORIGIN",
    "Cache-Control": "no-store",
    ...(extra ?? {}),
  };
}
