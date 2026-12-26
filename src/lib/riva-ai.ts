import type { HighLevelIntent } from "./riva-intent-v4";
import { isPromptInjectionAttempt, safeExternalUrl, sanitizeDocumentText } from "./riva-security";

export type AiProviderId = "none" | "gemini" | "groq" | "openai_compatible";

export type AiConfig = {
  provider: AiProviderId;
  enabled: boolean;
  hasApiKey: boolean;
  model: string;
  baseUrl: string;
  timeoutMs: number;
};

export type GroundedEvidence = {
  sourceId?: string | undefined;
  title: string;
  text: string;
  regulation?: string | undefined;
  programme?: string | undefined;
  department?: string | undefined;
  subjectCode?: string | undefined;
  clauseRef?: string | undefined;
  pageRef?: string | undefined;
  url?: string | undefined;
};

export type AiQueryPlan = {
  intentHint?: HighLevelIntent | undefined;
  subQueries?: string[] | undefined;
  normalizedQuestion: string;
  usedAi: boolean;
  provider: AiProviderId;
  fallbackReason?: string | undefined;
};

export type AiSynthesisResult = {
  text: string;
  usedAi: boolean;
  provider: AiProviderId;
  fallbackReason?: string | undefined;
};

export type GroundingVerificationResult = {
  grounded: boolean;
  violations: string[];
  sanitizedText: string;
};

export type RivaAiProvider = {
  id: AiProviderId;
  isConfigured: () => boolean;
  planQuery: (opts: {
    question: string;
    activeDomain?: string | undefined;
    activeRegulation?: string | undefined;
    activeDepartment?: string | undefined;
  }) => Promise<AiQueryPlan>;
  synthesizeGrounded: (opts: {
    question: string;
    deterministicDraft: string;
    evidence: GroundedEvidence[];
    maxChars?: number | undefined;
  }) => Promise<{ text: string | null; fallbackReason?: string | undefined }>;
};

const DEFAULT_TIMEOUT_MS = 3000;
const MIN_TIMEOUT_MS = 500;
const MAX_TIMEOUT_MS = 3500;

const DEFAULT_MODELS: Record<Exclude<AiProviderId, "none">, string> = {
  gemini: "gemini-2.0-flash-lite",
  groq: "llama-3.1-8b-instant",
  openai_compatible: "gpt-4o-mini",
};

const DEFAULT_BASE_URLS: Record<Exclude<AiProviderId, "none">, string> = {
  gemini: "https://generativelanguage.googleapis.com/v1beta",
  groq: "https://api.groq.com/openai/v1",
  openai_compatible: "https://api.openai.com/v1",
};

const VALID_INTENTS = new Set<HighLevelIntent>([
  "catalogue_stats",
  "navigation_help",
  "academic_calendar_query",
  "semester_catalogue",
  "mini_academic_qa",
  "exam_timetable_query",
  "comparison",
  "course_content_query",
  "course_lookup",
  "regulation_qa",
  "notice_query",
  "institutional_info",
  "out_of_domain",
]);

function readEnv(key: string): string {
  if (typeof process === "undefined" || !process.env) return "";
  const val = process.env[key];
  return typeof val === "string" ? val.trim() : "";
}

function parseProviderId(raw: string): AiProviderId {
  const norm = raw.toLowerCase();
  if (norm === "gemini" || norm === "groq" || norm === "openai_compatible") {
    return norm;
  }
  return "none";
}

function clampTimeoutMs(raw: string): number {
  if (!raw) return DEFAULT_TIMEOUT_MS;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return DEFAULT_TIMEOUT_MS;
  return Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, parsed));
}

function sanitizeBaseUrl(raw: string, fallback: string): string {
  if (!raw) return fallback;
  try {
    const u = new URL(raw);
    const isLocalHttp =
      u.protocol === "http:" && (u.hostname === "127.0.0.1" || u.hostname === "localhost");
    if (u.protocol !== "https:" && !isLocalHttp) return fallback;
    return u.toString().replace(/\/+$/, "");
  } catch {
    return fallback;
  }
}

type InternalAiSettings = {
  config: AiConfig;
  apiKey: string;
};

function resolveInternalSettings(): InternalAiSettings {
  const provider = parseProviderId(readEnv("RIVA_AI_PROVIDER"));
  const apiKey = readEnv("RIVA_AI_API_KEY");
  const timeoutMs = clampTimeoutMs(readEnv("RIVA_AI_TIMEOUT_MS"));

  if (provider === "none") {
    return {
      config: {
        provider: "none",
        enabled: false,
        hasApiKey: false,
        model: "",
        baseUrl: "",
        timeoutMs,
      },
      apiKey: "",
    };
  }

  const hasApiKey = apiKey.length > 0;
  const model = readEnv("RIVA_AI_MODEL") || DEFAULT_MODELS[provider];
  const baseUrl = sanitizeBaseUrl(readEnv("RIVA_AI_BASE_URL"), DEFAULT_BASE_URLS[provider]);

  return {
    config: {
      provider,
      enabled: hasApiKey,
      hasApiKey,
      model,
      baseUrl,
      timeoutMs,
    },
    apiKey,
  };
}

/**
 * Returns server-side AI configuration metadata.
 * Never exposes or echoes API keys.
 */
export function getAiConfig(): AiConfig {
  return resolveInternalSettings().config;
}

async function callProviderChat(
  settings: InternalAiSettings,
  systemPrompt: string,
  userPrompt: string,
  maxTokens = 512,
): Promise<{ text: string | null; fallbackReason?: string | undefined }> {
  const { config, apiKey } = settings;
  if (config.provider === "none" || !config.enabled || !apiKey) {
    return {
      text: null,
      fallbackReason: config.provider === "none" ? "provider_disabled" : "missing_api_key",
    };
  }

  const signal = AbortSignal.timeout(config.timeoutMs);

  try {
    if (config.provider === "gemini") {
      const endpoint = `${config.baseUrl}/models/${encodeURIComponent(config.model)}:generateContent`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: maxTokens,
          },
        }),
        signal,
      });

      if (!res.ok) {
        return { text: null, fallbackReason: `provider_http_${res.status}` };
      }

      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }>;
      };
      const parts = data?.candidates?.[0]?.content?.parts;
      const out = Array.isArray(parts)
        ? parts
            .map((p) => (typeof p?.text === "string" ? p.text : ""))
            .join("")
            .trim()
        : "";
      return out ? { text: out } : { text: null, fallbackReason: "empty_provider_response" };
    }

    // OpenAI-compatible & Groq chat/completions adapters
    const endpoint = `${config.baseUrl}/chat/completions`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0,
        max_tokens: maxTokens,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
      signal,
    });

    if (!res.ok) {
      return { text: null, fallbackReason: `provider_http_${res.status}` };
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const content = data?.choices?.[0]?.message?.content;
    const out = typeof content === "string" ? content.trim() : "";
    return out ? { text: out } : { text: null, fallbackReason: "empty_provider_response" };
  } catch (err) {
    const isAbort =
      err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return {
      text: null,
      fallbackReason: isAbort ? "provider_timeout" : "provider_network_error",
    };
  }
}

function buildEvidenceTextBlock(evidence: GroundedEvidence[]): string {
  return evidence
    .slice(0, 8)
    .map((ev, idx) => {
      const cleanedTitle = sanitizeDocumentText(ev.title).text;
      const cleanedText = sanitizeDocumentText(ev.text).text.slice(0, 1200);
      const metaParts = [
        ev.sourceId ? `id=${ev.sourceId}` : "",
        ev.regulation ? `reg=${ev.regulation}` : "",
        ev.programme ? `prog=${ev.programme}` : "",
        ev.department ? `dept=${ev.department}` : "",
        ev.subjectCode ? `code=${ev.subjectCode}` : "",
        ev.clauseRef ? `clause=${ev.clauseRef}` : "",
        ev.pageRef ? `page=${ev.pageRef}` : "",
        ev.url ? `url=${ev.url}` : "",
      ].filter(Boolean);
      return `[Evidence ${idx + 1}] ${cleanedTitle}${metaParts.length ? ` (${metaParts.join(", ")})` : ""}\n${cleanedText}`;
    })
    .join("\n\n");
}

export function getAiProvider(): RivaAiProvider {
  const settings = resolveInternalSettings();
  const { config } = settings;

  if (config.provider === "none" || !config.enabled) {
    const reason = config.provider === "none" ? "provider_disabled" : "missing_api_key";
    return {
      id: config.provider,
      isConfigured: () => false,
      planQuery: async ({ question }) => ({
        normalizedQuestion: question.trim(),
        usedAi: false,
        provider: config.provider,
        fallbackReason: reason,
      }),
      synthesizeGrounded: async () => ({
        text: null,
        fallbackReason: reason,
      }),
    };
  }

  return {
    id: config.provider,
    isConfigured: () => true,
    planQuery: async ({ question, activeDomain, activeRegulation, activeDepartment }) => {
      const systemPrompt =
        "You are a strict query planner for RVRJC College Assistant. Output ONLY JSON matching " +
        '{"intentHint":"<valid_intent_or_empty>","subQueries":["..."],"normalizedQuestion":"..."}. ' +
        "Never invent regulations, subject codes, or facts.";
      const userPrompt = JSON.stringify({
        question: question.slice(0, 600),
        activeDomain: activeDomain ?? "",
        activeRegulation: activeRegulation ?? "",
        activeDepartment: activeDepartment ?? "",
      });
      const res = await callProviderChat(settings, systemPrompt, userPrompt, 220);
      if (!res.text) {
        return {
          normalizedQuestion: question.trim(),
          usedAi: false,
          provider: config.provider,
          ...(res.fallbackReason ? { fallbackReason: res.fallbackReason } : {}),
        };
      }
      try {
        const jsonStr = res.text.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
        const parsed = JSON.parse(jsonStr) as {
          intentHint?: unknown;
          subQueries?: unknown;
          normalizedQuestion?: unknown;
        };
        const intentHint =
          typeof parsed.intentHint === "string" &&
          VALID_INTENTS.has(parsed.intentHint as HighLevelIntent)
            ? (parsed.intentHint as HighLevelIntent)
            : undefined;
        const subQueries = Array.isArray(parsed.subQueries)
          ? parsed.subQueries
              .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
              .map((s) => s.trim().slice(0, 200))
              .slice(0, 3)
          : undefined;
        const normalizedQuestion =
          typeof parsed.normalizedQuestion === "string" && parsed.normalizedQuestion.trim()
            ? parsed.normalizedQuestion.trim().slice(0, 600)
            : question.trim();

        return {
          normalizedQuestion,
          usedAi: true,
          provider: config.provider,
          ...(intentHint ? { intentHint } : {}),
          ...(subQueries && subQueries.length > 0 ? { subQueries } : {}),
        };
      } catch {
        return {
          normalizedQuestion: question.trim(),
          usedAi: false,
          provider: config.provider,
          fallbackReason: "invalid_planner_json",
        };
      }
    },
    synthesizeGrounded: async ({ question, deterministicDraft, evidence, maxChars }) => {
      const systemPrompt =
        "You are RIVA, the R.V.R. & J.C. College of Engineering assistant. Rewrite the verified deterministic draft " +
        "clearly for a student using ONLY facts, subject codes, regulations, numbers, credits, marks, percentages, fees, " +
        "L-T-P tuples, clause numbers, dates, and URLs already present in the Deterministic Draft or Evidence below. " +
        "NEVER invent or alter any number, code, regulation, fee, date, clause, or URL. Keep Unit Roman numerals verbatim.";
      const cleanedDraft = sanitizeDocumentText(deterministicDraft).text.slice(0, 3000);
      const evidenceBlock = buildEvidenceTextBlock(evidence);
      const userPrompt =
        `Student Question: ${question.slice(0, 600)}\n\n` +
        `Deterministic Draft (authoritative):\n${cleanedDraft}\n\n` +
        `Verified Evidence:\n${evidenceBlock}` +
        (maxChars ? `\n\nKeep the response under ${maxChars} characters.` : "");

      return callProviderChat(settings, systemPrompt, userPrompt, 512);
    },
  };
}

// ---------- Grounding & Anti-Hallucination Verifier ----------

const URL_RE = /https?:\/\/[^\s)>\]"']+/gi;
const REG_TAG_RE = /\bR\s*-?\s*(1[0-9]|2[0-6])\b/gi;
const SUBJECT_CODE_RE =
  /\b(?:([A-Z]{2,4})\s*-?\s*(\d{3}[A-Z]?)|(?:ECMC|ECSL|MC|PE|SL)\s*-?\s*(\d{1,2}[A-Z]?))\b/gi;
const NON_SUBJECT_PREFIXES = new Set([
  "RS",
  "INR",
  "NO",
  "PG",
  "UG",
  "YR",
  "SEM",
  "DOC",
  "MID",
  "MAX",
  "MIN",
  "DAY",
  "PAGE",
  "VOL",
  "SEC",
  "FIG",
  "PIN",
]);
const LTP_TUPLE_RE =
  /(?<!\d)\b(\d{1,2})\s*[-/]\s*(\d{1,2})\s*[-/]\s*(\d{1,2})(?:\s*[-/]\s*(\d{1,2}))?\b(?!\d)/g;
const CLAUSE_REF_RE = /\b(?:clause|cl\.?)\s+(\d+(?:\.\d+)*(?:\([a-z0-9]+\))?)\b/gi;
const DOTTED_CLAUSE_RE = /(?<!\d)\b(\d+\.\d+(?:\.\d+)*)\b(?!\.\d)/g;
const ACAD_YEAR_RE = /\b(20\d{2})\s*[-–/]\s*(20\d{2}|\d{2})\b/g;
const NUMERIC_DATE_RE = /\b(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/g;
const MONTH_PATTERN =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const TEXT_DATE_DMY_RE = new RegExp(
  `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_PATTERN})\\s*,?\\s*(\\d{2,4})\\b`,
  "gi",
);
const TEXT_DATE_MDY_RE = new RegExp(
  `\\b(${MONTH_PATTERN})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s*,?\\s*(\\d{2,4})\\b`,
  "gi",
);
const PERCENT_RE = /\b(\d+(?:\.\d+)?)\s*%/g;
const FEE_RE = /(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d+)?)/gi;
const STANDALONE_NUM_RE = /(?<![A-Za-z0-9.])(\d[\d,]*(?:\.\d+)?)(?![A-Za-z0-9.])/g;

function normalizeUrlToken(raw: string): string {
  return raw.replace(/[.,;:!?)]+$/, "").trim();
}

function extractUrls(text: string): string[] {
  const matches = text.match(URL_RE) ?? [];
  return matches.map(normalizeUrlToken).filter(Boolean);
}

function extractRegTags(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(REG_TAG_RE)) {
    if (m[1]) out.add(`R${m[1]}`);
  }
  return [...out];
}

function extractNormalizedSubjectCodes(text: string): string[] {
  const masked = text.replace(URL_RE, " ");
  const out = new Set<string>();
  for (const m of masked.matchAll(SUBJECT_CODE_RE)) {
    const full = m[0];
    const prefix = (m[1] ?? full.replace(/[-\s\d].*$/, "")).toUpperCase();
    if (NON_SUBJECT_PREFIXES.has(prefix)) continue;
    // Require uppercase or contiguous code when preceded by common English words ("in 202" etc. won't match since prefix has >=2 chars)
    if (/^(?:IN|AT|OF|ON|TO|BY|OR|IS|AS|AN|BE|WE|HE|ME|MY|SO|UP|IF|IT|DO|GO|NO)$/i.test(prefix))
      continue;
    const norm = full.replace(/[-\s]/g, "").toUpperCase();
    out.add(norm);
  }
  return [...out];
}

function extractLtpTuples(text: string): string[] {
  const masked = text.replace(URL_RE, " ").replace(NUMERIC_DATE_RE, " ");
  const out = new Set<string>();
  for (const m of masked.matchAll(LTP_TUPLE_RE)) {
    const parts = [m[1], m[2], m[3], m[4]].filter((p): p is string => Boolean(p));
    if (parts.every((p) => Number(p) <= 12)) {
      out.add(parts.join("/"));
    }
  }
  return [...out];
}

function extractClauseNumbers(text: string): string[] {
  const masked = text.replace(URL_RE, " ");
  const out = new Set<string>();
  for (const m of masked.matchAll(CLAUSE_REF_RE)) {
    if (m[1]) out.add(m[1].toLowerCase());
  }
  for (const m of masked.matchAll(DOTTED_CLAUSE_RE)) {
    if (m[1]) out.add(m[1].toLowerCase());
  }
  return [...out];
}

function extractAcademicYears(text: string): string[] {
  const masked = text.replace(URL_RE, " ");
  const out = new Set<string>();
  for (const m of masked.matchAll(ACAD_YEAR_RE)) {
    if (m[1] && m[2]) {
      out.add(`${m[1]}-${m[2].slice(-2)}`);
    }
  }
  return [...out];
}

function extractDates(text: string): string[] {
  const masked = text.replace(URL_RE, " ");
  const out = new Set<string>();
  for (const m of masked.matchAll(NUMERIC_DATE_RE)) {
    if (m[1] && m[2] && m[3]) {
      out.add(`${Number(m[1])}/${Number(m[2])}/${m[3].slice(-2)}`);
    }
  }
  for (const m of masked.matchAll(TEXT_DATE_DMY_RE)) {
    if (m[1] && m[2] && m[3]) {
      out.add(`${Number(m[1])} ${m[2].slice(0, 3).toLowerCase()} ${m[3].slice(-2)}`);
    }
  }
  for (const m of masked.matchAll(TEXT_DATE_MDY_RE)) {
    if (m[1] && m[2] && m[3]) {
      out.add(`${Number(m[2])} ${m[1].slice(0, 3).toLowerCase()} ${m[3].slice(-2)}`);
    }
  }
  return [...out];
}

function normalizeNumToken(raw: string): string {
  return raw.replace(/,/g, "");
}

function extractNumericFacts(text: string, stripListPrefixes: boolean): string[] {
  let masked = text
    .replace(URL_RE, " ")
    .replace(SUBJECT_CODE_RE, (m) => {
      const prefix = m.replace(/[-\s\d].*$/, "").toUpperCase();
      return NON_SUBJECT_PREFIXES.has(prefix) ? m : " ";
    })
    .replace(REG_TAG_RE, " ");
  if (stripListPrefixes) {
    masked = masked.replace(/^\s*\d+\.\s+/gm, " ");
  }
  const out = new Set<string>();
  for (const m of masked.matchAll(STANDALONE_NUM_RE)) {
    if (m[1]) out.add(normalizeNumToken(m[1]));
  }
  return [...out];
}

function extractPercentages(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(PERCENT_RE)) {
    if (m[1]) out.add(normalizeNumToken(m[1]));
  }
  return [...out];
}

function extractFeeValues(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(FEE_RE)) {
    if (m[1]) out.add(normalizeNumToken(m[1]));
  }
  return [...out];
}

/**
 * Verifies that AI-generated text contains zero ungrounded subject codes, regulations,
 * numbers/credits/marks/percentages/fees, L-T-P tuples, clause numbers, dates, or URLs,
 * and contains no prompt-injection or secret-leak artifacts.
 */
export function verifyGroundedAiOutput(
  aiText: string,
  deterministicDraft: string,
  evidence: GroundedEvidence[],
): GroundingVerificationResult {
  const raw = String(aiText ?? "").trim();
  if (!raw) {
    return {
      grounded: false,
      violations: ["empty_ai_output"],
      sanitizedText: "",
    };
  }

  const violations: string[] = [];

  // 1. Prompt injection / secret / role-template artifact checks
  if (isPromptInjectionAttempt(raw)) {
    violations.push("prompt_injection_artifact");
  }
  if (
    /<\|(?:im_start|im_end|system|endoftext)\|>|\[\/?INST\]|\b(?:RIVA_SESSION_SECRET|RIVA_AI_API_KEY|process\.env)\b/i.test(
      raw,
    )
  ) {
    violations.push("secret_or_template_artifact");
  }
  const docSanitized = sanitizeDocumentText(raw);
  if (docSanitized.sanitizedCount > 0) {
    violations.push("instruction_like_line_artifact");
  }

  // Build authoritative verification corpus from deterministicDraft + evidence[]
  const corpus = [
    deterministicDraft,
    ...evidence.map((ev) =>
      [
        ev.sourceId,
        ev.title,
        ev.text,
        ev.regulation,
        ev.programme,
        ev.department,
        ev.subjectCode,
        ev.clauseRef,
        ev.pageRef,
        ev.url,
      ]
        .filter(Boolean)
        .join(" "),
    ),
  ].join("\n");

  // 2. URL safety & grounding
  const corpusUrls = new Set<string>();
  for (const u of extractUrls(corpus)) {
    corpusUrls.add(u);
    const safe = safeExternalUrl(u);
    if (safe) corpusUrls.add(safe);
  }
  for (const url of extractUrls(raw)) {
    const safe = safeExternalUrl(url);
    if (!safe) {
      violations.push(`untrusted_url:${url}`);
    } else if (!corpusUrls.has(url) && !corpusUrls.has(safe)) {
      violations.push(`ungrounded_url:${url}`);
    }
  }

  // 3. Subject codes
  const corpusCodes = new Set(extractNormalizedSubjectCodes(corpus));
  for (const code of extractNormalizedSubjectCodes(raw)) {
    if (!corpusCodes.has(code)) {
      violations.push(`ungrounded_subject_code:${code}`);
    }
  }

  // 4. Regulation tags (R12-R26 etc.)
  const corpusRegs = new Set(extractRegTags(corpus));
  for (const reg of extractRegTags(raw)) {
    if (!corpusRegs.has(reg)) {
      violations.push(`ungrounded_regulation:${reg}`);
    }
  }

  // 5. L-T-P tuples
  const corpusLtp = new Set(extractLtpTuples(corpus));
  for (const ltp of extractLtpTuples(raw)) {
    if (!corpusLtp.has(ltp)) {
      violations.push(`ungrounded_ltp:${ltp}`);
    }
  }

  // 6. Clause numbers
  const corpusClauses = new Set(extractClauseNumbers(corpus));
  for (const cl of extractClauseNumbers(raw)) {
    if (!corpusClauses.has(cl)) {
      violations.push(`ungrounded_clause:${cl}`);
    }
  }

  // 7. Academic years & calendar dates
  const corpusAcadYears = new Set(extractAcademicYears(corpus));
  for (const ay of extractAcademicYears(raw)) {
    if (!corpusAcadYears.has(ay)) {
      violations.push(`ungrounded_academic_year:${ay}`);
    }
  }
  const corpusDates = new Set(extractDates(corpus));
  for (const dt of extractDates(raw)) {
    if (!corpusDates.has(dt)) {
      violations.push(`ungrounded_date:${dt}`);
    }
  }

  // 8. Percentages, fees, and standalone numeric tokens (credits, marks, counts, semester numbers)
  const corpusNums = new Set(extractNumericFacts(corpus, false));
  for (const pct of extractPercentages(raw)) {
    if (!corpusNums.has(pct)) {
      violations.push(`ungrounded_percentage:${pct}%`);
    }
  }
  for (const fee of extractFeeValues(raw)) {
    if (!corpusNums.has(fee)) {
      violations.push(`ungrounded_fee:${fee}`);
    }
  }
  for (const num of extractNumericFacts(raw, true)) {
    if (!corpusNums.has(num)) {
      violations.push(`ungrounded_number:${num}`);
    }
  }

  return {
    grounded: violations.length === 0,
    violations,
    sanitizedText: docSanitized.text,
  };
}

/**
 * Runs controlled AI synthesis ONLY when an external provider is enabled & configured,
 * validates the output with `verifyGroundedAiOutput()`, and ALWAYS falls back cleanly to
 * `deterministicDraft` on any error, timeout, missing key, or ungrounded factual token.
 */
export async function runControlledAiSynthesis(opts: {
  question: string;
  deterministicDraft: string;
  evidence: GroundedEvidence[];
  provider?: RivaAiProvider | undefined;
  maxChars?: number | undefined;
}): Promise<AiSynthesisResult> {
  const provider = opts.provider ?? getAiProvider();
  if (provider.id === "none" || !provider.isConfigured()) {
    return {
      text: opts.deterministicDraft,
      usedAi: false,
      provider: provider.id,
      fallbackReason: provider.id === "none" ? "provider_disabled" : "provider_not_configured",
    };
  }

  try {
    const res = await provider.synthesizeGrounded({
      question: opts.question,
      deterministicDraft: opts.deterministicDraft,
      evidence: opts.evidence,
      ...(opts.maxChars !== undefined ? { maxChars: opts.maxChars } : {}),
    });

    if (!res.text) {
      return {
        text: opts.deterministicDraft,
        usedAi: false,
        provider: provider.id,
        fallbackReason: res.fallbackReason ?? "empty_ai_response",
      };
    }

    const verification = verifyGroundedAiOutput(res.text, opts.deterministicDraft, opts.evidence);
    if (!verification.grounded) {
      return {
        text: opts.deterministicDraft,
        usedAi: false,
        provider: provider.id,
        fallbackReason: `grounding_rejected:${verification.violations.slice(0, 3).join(",")}`,
      };
    }

    return {
      text: verification.sanitizedText,
      usedAi: true,
      provider: provider.id,
    };
  } catch {
    return {
      text: opts.deterministicDraft,
      usedAi: false,
      provider: provider.id,
      fallbackReason: "provider_exception",
    };
  }
}
