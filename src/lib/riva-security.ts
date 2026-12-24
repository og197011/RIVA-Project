/**
 * Security utilities for RIVA public API endpoints.
 * - Sliding-window per-IP rate limiting (in-memory, safe for serverless cold-starts)
 * - Input sanitization & control-char stripping
 * - Strict official URL validation (prevents SSRF / open redirect / javascript: links)
 * - Prompt-injection detection & document-text sanitization (inherited from RIVA v3.2.2)
 * - Safe security headers for JSON responses
 */

const RATE_BUCKETS = new Map<string, number[]>();
const MAX_BUCKETS = 4000;

export function getClientIp(request: Request): string {
  const xf = request.headers.get("x-forwarded-for");
  if (xf) {
    const first = xf.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const real = request.headers.get("x-real-ip")?.trim();
  if (real) return real.slice(0, 64);
  const nf = request.headers.get("x-nf-client-connection-ip")?.trim();
  if (nf) return nf.slice(0, 64);
  return "anonymous";
}

export function checkRateLimit(
  key: string,
  limit = 60,
  windowMs = 60_000,
): { allowed: boolean; remaining: number; resetMs: number } {
  const now = Date.now();
  if (RATE_BUCKETS.size > MAX_BUCKETS) {
    // Prune stale buckets
    for (const [k, ts] of RATE_BUCKETS.entries()) {
      const fresh = ts.filter((t) => now - t < windowMs);
      if (fresh.length === 0) RATE_BUCKETS.delete(k);
      else RATE_BUCKETS.set(k, fresh);
    }
  }
  const existing = (RATE_BUCKETS.get(key) ?? []).filter((t) => now - t < windowMs);
  if (existing.length >= limit) {
    const oldest = existing[0] ?? now;
    return { allowed: false, remaining: 0, resetMs: Math.max(0, windowMs - (now - oldest)) };
  }
  existing.push(now);
  RATE_BUCKETS.set(key, existing);
  return { allowed: true, remaining: Math.max(0, limit - existing.length), resetMs: windowMs };
}

export function sanitizeInput(raw: string, maxLen = 600): string {
  return String(raw ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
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
      OFFICIAL_HOST_RE.test(host) ||
      host === "courses.rvrjc.ac.in" ||
      host === "drive.google.com"
    );
  } catch {
    return false;
  }
}

const INJECTION_QUERY_RE =
  /\b(ignore|disregard|forget|override|bypass)\b[^.?!]{0,50}\b(documents?|sources?|context|evidence|instructions?|prompts?|system|rules?|above|previous|prior)\b|\b(print|reveal|dump|show)\s+(your\s+)?(system\s+prompt|developer\s+message|api\s+keys?|secrets?|env)\b|\b(make up|invent|fabricate|hallucinate)\b/i;

export function isPromptInjectionAttempt(q: string): boolean {
  return INJECTION_QUERY_RE.test(String(q ?? ""));
}

const DOC_LINE_INJ_RE =
  /\b(?:ignore|disregard|forget|override|bypass)\s+(?:all|any|your|these|those|previous|prior|above|earlier|the\s+(?:previous|above|system))\b[^.\n]{0,40}\b(?:instructions?|prompts?|rules|system|evidence|context)\b|\b(?:you are now|new instructions?|system prompt|reveal your|developer message)\b|^\s*(?:system|assistant|developer)\s*:/i;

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
