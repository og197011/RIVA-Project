import { createFileRoute } from "@tanstack/react-router";
import { KB, type KbChunk } from "@/lib/rvrjc-kb";
import {
  contextFromHistory,
  contextTitle,
  mergeContext,
  parseContext,
  type StudentContext,
} from "@/lib/rvrjc-intent";
import {
  getAcademicCalendars,
  getCatalogue,
  getCombinedSubjects,
  getCombinedSubjectsByRegCode,
  getNotices,
  getRegulationClauses,
  getRetrievalIndex,
  getSemesterCatalogue,
  getSemesterCoursesByCode,
  getSemesterCoursesByRegCode,
  getStats,
  getStructuredSyllabi,
  getStructuredSyllabiByRegCode,
} from "@/lib/riva-data";
import { parseStructuredIntent } from "@/lib/riva-intent-v4";
import {
  answerAcademicCalendar,
  answerCatalogueStats,
  answerExamTimetables,
  answerIndividualSubject,
  answerMiniAcademicQuestion,
  answerNavigationHelp,
  answerRegulationClause,
  answerSemesterCatalogue,
  detectSemesterBranch,
  tryAnswerSpecificFee,
} from "@/lib/riva-answerers";
import {
  detectBranch,
  extractAllRegulations,
  extractSubjectCodes,
  normalizeRegulation,
  normalizeSubjectCode,
  runStrictAcademicRetrieval,
  type TurnMsg,
} from "@/lib/riva-retrieval";
import {
  checkDualRateLimit,
  isPromptInjectionAttempt,
  safeExternalUrl,
  sanitizeHistoryText,
  sanitizeInput,
  securityHeaders,
} from "@/lib/riva-security";

/**
 * POST /api/public/ask (RIVA v4.1 — Root-Cause Hardened)
 *
 * Layered, deterministic-first institutional AI pipeline (zero LLM API key required):
 *  1. Rate limiting, strict input validation (rejects >600 chars BEFORE truncation), prompt-injection guard.
 *  2. Small-talk handler.
 *  3. Structured NLU Intent Parser (`parseStructuredIntent`) — clean seam for a future optional LLM NLU layer.
 *  4. Dedicated routes for:
 *     - out_of_domain (safe abstention)
 *     - catalogue_stats (live stats.json counts without demanding academic identifiers)
 *     - navigation_help (Syllabus Explorer, Document Library, Results Portal, Fee Structure, etc.)
 *     - academic_calendar_query (exact Odd/Even, UG/PG, year row from official 2026-27/2025-26 tables)
 *     - exam_timetable_query (strictly separated from academic calendars, flags future Exam End Dates)
 *     - regulation_qa (verbatim clause retrieval across 17 official regulation booklets / 904 clauses)
 *     - course_lookup / course_content_query / comparison (standalone + combined R20/R18/R16/R12 books,
 *       full unit headings & Unit I–VI topics, multi-turn active-document context, strict non-substitution)
 *     - notice_query (official notices & circulars separated from calendars)
 *  5. Specific fee extraction + improved Institutional KB matching (fixed denominator for long natural questions).
 *  6. Strict-threshold non-syllabus institutional document excerpt fallback (prevents irrelevant hijacks).
 *  7. Honest grounded abstention.
 */

const STOP = new Set([
  "the", "a", "an", "is", "are", "was", "of", "for", "to", "in", "on", "at", "and", "or",
  "do", "does", "did", "how", "what", "when", "where", "which", "who", "why", "i", "my",
  "me", "can", "could", "should", "would", "please", "tell", "about", "there", "this",
  "that", "it", "be", "you", "your", "get", "find", "any", "much", "many", "bro", "sir",
  "pls", "plz", "give", "show", "need", "want", "know", "does", "list", "official", "college",
]);

function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s.&-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
}

function scoreKbChunk(question: string, chunk: KbChunk): number {
  const q = question.toLowerCase();
  const qTokens = tokens(question);
  if (qTokens.length === 0) return 0;

  let rawScore = 0;
  for (const kw of chunk.keywords) {
    if (kw.includes(" ")) {
      if (q.includes(kw)) rawScore += 2.8;
    } else if (qTokens.includes(kw)) {
      rawScore += 1.1;
    }
  }
  if (q.includes(chunk.topic.toLowerCase())) rawScore += 2.2;

  // Normalize without over-penalizing natural-language sentences
  const denom = Math.min(6, Math.max(2.5, qTokens.length * 0.65));
  return rawScore / denom;
}

function contextBoost(chunk: KbChunk, ctx: StudentContext): number {
  let b = 0;
  const text = `${chunk.answer} ${chunk.topic}`.toLowerCase();
  if (ctx.regulation && text.includes(ctx.regulation.toLowerCase())) b += 0.08;
  if (ctx.program && text.includes(ctx.program.toLowerCase())) b += 0.05;
  return b;
}

function smallTalk(question: string): string | null {
  const q = question
    .toLowerCase()
    .replace(/[^a-z\s']/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (/^(hi|hello|hey|namaste|hii|good morning|good evening|good afternoon)(\s+riva|\s+there|\s+bot)?$/.test(q)) {
    return (
      "Namaste! I'm RIVA — the RVRJC Intelligent Virtual Assistant.\n\n" +
      "I can help with:\n" +
      "• Exact syllabus & lab PDFs — e.g. \"R24 CS215 syllabus\" or \"R20 CS215 syllabus\"\n" +
      "• Syllabus unit headings & topics — e.g. \"What are the Unit I topics in R24 CS215?\"\n" +
      "• Regulation rules & clauses — e.g. \"Under R24 B.Tech, what is the minimum attendance and medical condonation?\"\n" +
      "• Academic calendars (Odd & Even) and Examination Time Tables\n" +
      "• Repository statistics — e.g. \"How many PDFs are available in RIVA?\"\n" +
      "• Admissions, 2026-27 fees, results portal, hostel, library, placements, and campus directions"
    );
  }
  if (/^(thanks|thank you|thankyou|ty)(\s+so\s+much|\s+riva)?$/.test(q)) {
    return "Happy to help! Ask me anytime about RVRJC syllabi, regulations, calendars, notices, fees, or campus facilities.";
  }
  if (/^(bye|goodbye|see you)$/.test(q)) {
    return "Bye! All the best with your studies at RVRJC.";
  }
  if (/^(who are you|what is riva|your name|what can you do|help)$/.test(q)) {
    return (
      "I'm RIVA (RVRJC Intelligent Virtual Assistant) for R.V.R. & J.C. College of Engineering (Autonomous), Chandramoulipuram, Chowdavaram, Guntur – 522 019.\n\n" +
      "I retrieve strictly grounded answers and official documents using exact academic identifiers " +
      "(Regulation + Subject Code + Document Type). I never substitute one regulation, subject code, theory/lab, or document type for another."
    );
  }
  return null;
}

type ListedSemCourse = {
  code: string;
  title: string;
  section: "theory" | "lab";
};

type ActiveDocState = {
  reg: string;
  code: string;
  dept: string;
  prog: string;
  lastUnit: string;
  explainedUnits: string[];
  semReg: string;
  semDept: string;
  semProg: string;
  semNumber: number | undefined;
  semScope: "both" | "labs" | "theory_only";
  semListedCourses: ListedSemCourse[];
  pendingCode: string;
  activeKind: "semester" | "syllabus" | "regulation" | "calendar" | "pending_reg" | "pending_sem" | "other" | "";
};

const UNIT_ORDER = ["UNIT I", "UNIT II", "UNIT III", "UNIT IV", "UNIT V", "UNIT VI"];

const MINI_QA_PREFIX_RE =
  /^(?:-\s*L\s*[—–-]\s*Lecture|SEC\s*[—–-]\s*Skill Enhancement|MC\s*[—–-]\s*Mandatory Course|Credits measure|A credit hour|A theory subject|A practical \(laboratory\) subject|A lecture period|A tutorial period|A practical period|(?:BS|ES|HS|PC|PE|OE|PR|SC)\s*(?:\/\s*[A-Z]+)?\s*[—–-]|MOOCs\s*[—–-]|\d+\/\d+\/\d+ means \d+ lecture)/i;

const UNRELATED_ASSISTANT_RE =
  /^(?:Namaste! I'm RIVA|Happy to help!|Bye!|I'm RIVA \(RVRJC|I couldn't find verified official RVRJC information matching that request|I can only answer using verified official RVRJC|📊 RIVA|📊 Available Official|📊 Official |🗓️ Official Examination|📢 Official Examination|Official (?:2026-27|BBA|M\.Tech|MBA|MCA) (?:Proposed )?(?:Category-B )?Tuition Fee|The official 2026-27 fee structure|Official autonomous semester examination results|Use the \*\*(?:Syllabus|Library|Notices|Regulations|Coverage)|Open the \*\*(?:Campus Map|Admissions)|Official placement drives|🏠)/i;

function parseSemesterHeaderFromTurn(text: string): {
  reg: string;
  prog: string;
  dept: string;
  sem: number;
  scope: "both" | "labs" | "theory_only";
  courses: ListedSemCourse[];
} | null {
  const lines = text.split("\n");
  const firstLine = (lines[0] ?? "").trim();
  const hm = firstLine.match(/^(R\d{2})\s+[—–-]\s+(?:(M\.Tech|BBA|MBA|MCA)\s+)?([A-Z]+)\s+[—–-]\s+Semester\s+([1-8])$/i);
  if (!hm?.[1] || !hm[3] || !hm[4]) return null;
  const reg = hm[1].toUpperCase();
  const progRaw = (hm[2] ?? "").toUpperCase();
  const prog = progRaw === "M.TECH" ? "MTECH" : progRaw;
  const dept = hm[3].toUpperCase();
  const sem = Number(hm[4]);
  let hasTheory = false;
  let hasLab = false;
  let curSec: "theory" | "lab" = "theory";
  const courses: ListedSemCourse[] = [];
  for (let i = 1; i < lines.length; i++) {
    const ln = (lines[i] ?? "").trim();
    if (ln === "Theory Subjects") {
      hasTheory = true;
      curSec = "theory";
      continue;
    }
    if (ln === "Laboratories") {
      hasLab = true;
      curSec = "lab";
      continue;
    }
    if (ln.startsWith("|")) {
      const cells = ln.slice(1, -1).split("|").map((c) => c.trim());
      if (cells.length >= 2 && cells[0] && cells[1] && !/^code$/i.test(cells[0]) && !/^[-:]+$/.test(cells[0])) {
        courses.push({ code: cells[0].toUpperCase(), title: cells[1], section: curSec });
      }
      continue;
    }
    const bm = ln.match(/^-\s*([A-Z0-9/]+)\s+[—–-]\s+(.+)$/);
    if (bm?.[1] && bm[2]) {
      courses.push({ code: bm[1].toUpperCase(), title: bm[2].trim(), section: curSec });
    }
  }
  const scope = hasTheory && hasLab ? "both" : hasLab ? "labs" : "theory_only";
  return { reg, prog, dept, sem, scope, courses };
}

function emptyActiveState(): ActiveDocState {
  return {
    reg: "",
    code: "",
    dept: "",
    prog: "",
    lastUnit: "",
    explainedUnits: [],
    semReg: "",
    semDept: "",
    semProg: "",
    semNumber: undefined,
    semScope: "both",
    semListedCourses: [],
    pendingCode: "",
    activeKind: "",
  };
}

function nextUnitAfter(unitLabel: string, availableUnits: string[]): string | undefined {
  const pool = availableUnits.length > 0 ? availableUnits : UNIT_ORDER;
  if (!unitLabel) return pool[0];
  const idx = pool.findIndex((u) => u.toUpperCase() === unitLabel.toUpperCase());
  if (idx >= 0 && idx + 1 < pool.length) return pool[idx + 1];
  return undefined;
}

function recoverActiveDocFromHistory(history: TurnMsg[]): ActiveDocState {
  const state = emptyActiveState();

  // Walk backward from the most recent assistant message so context switches & unrelated topics break stale state!
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i];
    if (!turn || turn.role !== "assistant") continue;
    const text = turn.text.trim();

    // 0) Mini academic definitions (L/T/P, SEC, MC, etc.) are transparent — do NOT wipe active context!
    if (MINI_QA_PREFIX_RE.test(text)) continue;

    // 1) Semester catalogue turn
    const semParsed = parseSemesterHeaderFromTurn(text);
    if (semParsed) {
      state.activeKind = "semester";
      state.semReg = semParsed.reg;
      state.semProg = semParsed.prog;
      state.semDept = semParsed.dept;
      state.semNumber = semParsed.sem;
      state.semScope = semParsed.scope;
      state.semListedCourses = semParsed.courses;
      return state;
    }

    // 2) Delivered individual subject / syllabus turn
    const idMatch = text.match(/Identifiers:\s*(R\d{2})\s*·\s*([A-Z]+)\s*·\s*([A-Z0-9/]+)\b/);
    if (idMatch?.[1] && idMatch[2] && idMatch[3]) {
      state.reg = idMatch[1].toUpperCase();
      state.dept = idMatch[2].toUpperCase();
      state.code = idMatch[3].toUpperCase();
      state.activeKind = "syllabus";
      break;
    }

    // 3) Delivered regulation booklet turn
    const regOnlyMatch = text.match(/Identifiers:\s*(R\d{2})\s*·\s*(BTECH|BBA|MTECH|MCA|MBA)\s*·\s*Regulation/i);
    if (regOnlyMatch?.[1]) {
      state.reg = regOnlyMatch[1].toUpperCase();
      state.prog = (regOnlyMatch[2] || "").toUpperCase();
      state.activeKind = "regulation";
      return state;
    }

    // 4) Delivered academic calendar turn
    const calMatch = text.match(/Official Academic Calendar\s+(20\d{2}-\d{2}):\s*(R\d{2})\s+([A-Za-z]+)\s+((?:I|II|III|IV)\s+Year)\s*\((Odd|Even)/i);
    if (calMatch?.[2]) {
      state.reg = calMatch[2].toUpperCase();
      state.activeKind = "calendar";
      return state;
    }

    // 5) Pending clarification for missing regulation on a specific subject code
    const pendReg = text.match(/^Which regulation do you need for ([A-Z0-9/]+)\?/i);
    if (pendReg?.[1]) {
      state.pendingCode = pendReg[1].toUpperCase();
      state.activeKind = "pending_reg";
      return state;
    }

    // 6) Pending clarification for missing parameter(s) on a semester catalogue query
    if (/^Please specify the (?:regulation|department|semester)/i.test(text)) {
      const prevUser = history[i - 1];
      if (prevUser?.role === "user") {
        const up = parseStructuredIntent(prevUser.text);
        state.semReg = normalizeRegulation(prevUser.text);
        state.semDept = detectSemesterBranch(prevUser.text).branch;
        state.semNumber = up.semesterNumber;
        state.semProg = detectProgramme(prevUser.text);
        state.activeKind = "pending_sem";
        return state;
      }
    }

    // 7) Honest unavailability for a semester query keeps semester context? Wait:
    //    e.g. R24 CSE 4th sem -> "What about R20?" (unavailable) -> "What about R24 again?"
    //    Check if assistant explicitly answered "Verified R20 CSE Semester 4 catalogue information is currently unavailable."
    const unavailSem = text.match(/^Verified\s+(R\d{2})\s+(?:(M\.Tech)\s+)?([A-Z]+)\s+Semester\s+([1-8])\s+catalogue information is currently unavailable/i);
    if (unavailSem?.[1] && unavailSem[3] && unavailSem[4]) {
      state.activeKind = "semester";
      state.semReg = unavailSem[1].toUpperCase();
      state.semProg = unavailSem[2] ? "MTECH" : "";
      state.semDept = unavailSem[3].toUpperCase();
      state.semNumber = Number(unavailSem[4]);
      state.semScope = "both";
      return state;
    }

    // 8) Explicit unrelated institutional topic -> break stale academic inheritance!
    if (UNRELATED_ASSISTANT_RE.test(text) || /KB-|Official (?:Admission|Hostel|Transport|Facilities|Campus)/i.test(text)) {
      state.activeKind = "other";
      return state;
    }
    // Check known KB answer openings (hostel, bus, admissions, placements, campus)
    if (/\b(hostel|bus routes?|convener quota|ap eapcet|ecet|chowdavaram|campus map|tuition fee|placement)\b/i.test(text) && !/\bsyllabus\b/i.test(text)) {
      state.activeKind = "other";
      return state;
    }
  }

  // Fallback: only if NO substantive assistant turn existed, inspect user turns for explicit reg + single code
  if (!state.activeKind) {
    for (let i = history.length - 1; i >= 0; i--) {
      const turn = history[i];
      if (!turn || turn.role !== "user") continue;
      const r = normalizeRegulation(turn.text);
      const cs = extractSubjectCodes(turn.text);
      if (r && cs.length === 1 && cs[0]) {
        state.reg = r;
        state.code = cs[0].raw;
        state.activeKind = "syllabus";
        break;
      }
    }
  }
  if (!state.reg || !state.code) return state;

  // Track which units of THIS exact active document were already explained
  const explainedSet = new Set<string>();
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i];
    if (!turn || turn.role !== "assistant") continue;
    const idMatch = turn.text.match(/Identifiers:\s*(R\d{2})\s*·[^·\n]+·\s*([A-Z0-9/]+)\b/);
    if (!idMatch?.[1] || !idMatch?.[2]) continue;
    if (idMatch[1].toUpperCase() !== state.reg || idMatch[2].toUpperCase() !== state.code) continue;
    const unitHdr = turn.text.match(/\b(UNIT\s+(?:IV|III|II|I|V|VI))\s+[—–-]\s+/i);
    if (unitHdr?.[1]) {
      const u = unitHdr[1].toUpperCase().replace(/\s+/g, " ");
      if (!state.lastUnit) state.lastUnit = u;
      explainedSet.add(u);
    }
  }
  state.explainedUnits = UNIT_ORDER.filter((u) => explainedSet.has(u));
  return state;
}

function filterNegatedTokens(question: string, regs: string[], codes: Array<{ key: string; raw: string }>) {
  const ql = question.toLowerCase();
  // Remove explicitly negated regulations ("not R24", "not an R20 version", "never R24")
  const filteredRegs = regs.filter(
    (r) => !new RegExp(`\\b(?:not|never|don'?t\\s+(?:want|give|use)|avoid|except)\\s+(?:an?\\s+|the\\s+)?${r.toLowerCase()}\\b`, "i").test(ql),
  );
  // If user explicitly self-corrected ("actually only R20", "wait, actually R20"), honor the corrected reg!
  const corrRegM = ql.match(/\b(?:actually(?:\s+only)?|wait[,\s]+(?:actually(?:\s+only)?)?|instead)\s+(r\s*-?\s*\d{2})\b/i);
  const finalRegs = corrRegM?.[1] ? [normalizeRegulation(corrRegM[1])] : (filteredRegs.length > 0 ? filteredRegs : regs);

  // Remove explicitly negated subject codes ("do not substitute CS111", "not CS216")
  const finalCodes = codes.filter(
    (c) => !new RegExp(`\\b(?:do\\s+not\\s+substitute|don'?t\\s+(?:substitute|give|return|use)|never\\s+substitute|not|except)\\s+(?:for\\s+|the\\s+)?${c.raw.toLowerCase()}\\b`, "i").test(ql),
  );
  return { finalRegs, finalCodes: finalCodes.length > 0 ? finalCodes : codes };
}

function detectProgramme(text: string): string {
  const q = text.toLowerCase();
  if (/\bm\.?\s?tech\b/.test(q)) return "MTECH";
  if (/\bmba\b/.test(q)) return "MBA";
  if (/\bmca\b/.test(q)) return "MCA";
  if (/\bbba\b/.test(q)) return "BBA";
  if (/\bb\.?\s?tech\b|\bug\b|\bundergraduate\b/.test(q)) return "BTECH";
  return "";
}

export const Route = createFileRoute("/api/public/ask")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // 1. Dual-layer campus-NAT-safe rate limiting:
        //    - Signed anonymous `riva_sid` cookie (HttpOnly, SameSite=Lax, HMAC-SHA256)
        //    - Per-session: 8 req/10s burst + 20 req/60s sustained (blocks abusive tab/script alone)
        //    - Invalid/forged cookie: 10 req/60s per IP (isolates forgery from valid students)
        //    - Fresh session mint cap: 150 req/60s per IP (welcomes cold campus waves, stops drops)
        //    - Aggregate campus-NAT IP guard: 600 req/60s per IP (10 RPS headroom for 50+ students)
        const rl = checkDualRateLimit(request, {
          routePrefix: "ask",
          sessionLimit: 20,
          sessionWindowMs: 60_000,
          sessionBurstLimit: 8,
          sessionBurstWindowMs: 10_000,
          ipAggregateLimit: 600,
          ipAggregateWindowMs: 60_000,
          ipMintLimit: 150,
          ipInvalidCookieLimit: 10,
          issueCookieOnMissing: true,
        });
        const rateHeaders: Record<string, string> = {
          "RateLimit-Limit": String(rl.limit),
          "RateLimit-Remaining": String(rl.remaining),
          ...(rl.setCookieHeader ? { "Set-Cookie": rl.setCookieHeader } : {}),
        };
        const respondWithSession = (body: Record<string, unknown>, status = 200) =>
          new Response(JSON.stringify(body), {
            status,
            headers: securityHeaders(rateHeaders),
          });
        if (!rl.allowed) {
          const msg =
            rl.scope === "session_burst"
              ? "You're sending questions a little too quickly. Please wait a few seconds and try again."
              : rl.scope === "session_sustained"
                ? "You've reached the per-minute question limit for this session. Please wait a moment and try again."
                : "Too many requests from this network right now. Please wait a moment and try again.";
          return new Response(
            JSON.stringify({ ok: false, error: msg }),
            {
              status: 429,
              headers: securityHeaders({
                "Retry-After": String(Math.max(1, Math.ceil(rl.resetMs / 1000))),
                "RateLimit-Limit": String(rl.limit),
                "RateLimit-Remaining": "0",
              }),
            },
          );
        }
        const respond = respondWithSession;

        // 2. Request size & JSON validation (strict 32,768-byte limit, safe for chunked requests without Content-Length)
        const MAX_BODY_BYTES = 32_768;
        const contentLenHeader = request.headers.get("content-length");
        if (contentLenHeader !== null) {
          const contentLen = Number.parseInt(contentLenHeader, 10);
          if (Number.isFinite(contentLen) && contentLen > MAX_BODY_BYTES) {
            return respond({ ok: false, error: "Request body too large." }, 413);
          }
        }

        let question = "";
        let history: TurnMsg[] = [];
        try {
          let rawText = "";
          if (request.body) {
            const reader = request.body.getReader();
            const chunks: Uint8Array[] = [];
            let totalBytes = 0;
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (!value) continue;
              totalBytes += value.byteLength;
              if (totalBytes > MAX_BODY_BYTES) {
                await reader.cancel().catch(() => {});
                return respond({ ok: false, error: "Request body too large." }, 413);
              }
              chunks.push(value);
            }
            if (totalBytes > 0) {
              const merged = new Uint8Array(totalBytes);
              let offset = 0;
              for (const chunk of chunks) {
                merged.set(chunk, offset);
                offset += chunk.byteLength;
              }
              rawText = new TextDecoder("utf-8").decode(merged);
            }
          }
          if (!rawText.trim()) {
            return respond({ ok: false, status: "invalid_request", error: "Invalid JSON body." }, 400);
          }
          const body = JSON.parse(rawText) as {
            question?: unknown;
            query?: unknown;
            message?: unknown;
            history?: unknown;
          };
          if (!body || typeof body !== "object" || Array.isArray(body)) {
            return respond({ ok: false, status: "invalid_request", error: "Invalid JSON body." }, 400);
          }
          const rawQ = body.question ?? body.query ?? body.message;
          if (typeof rawQ === "string" && rawQ.trim().length > 600) {
            return respond({ ok: false, status: "invalid_request", error: "A question of 1-600 characters is required." }, 400);
          }
          question = typeof rawQ === "string" ? sanitizeInput(rawQ, 600) : "";
          if (Array.isArray(body.history)) {
            history = body.history
              .filter((m): m is { role?: unknown; text?: unknown } => Boolean(m && typeof m === "object"))
              .slice(-10)
              .map((m): TurnMsg => ({
                role: m.role === "user" ? "user" : "assistant",
                text: sanitizeHistoryText(typeof m.text === "string" ? m.text : "", 2500),
              }))
              .filter((m) => m.text.length > 0);
          }
        } catch {
          return respond({ ok: false, status: "invalid_request", error: "Invalid JSON body." }, 400);
        }

        if (!question || question.length > 600) {
          return respond({ ok: false, status: "invalid_request", error: "A question of 1-600 characters is required." }, 400);
        }

        // 3. Prompt injection refusal
        if (isPromptInjectionAttempt(question)) {
          return respond({
            schemaVersion: "4.1.0",
            ok: true,
            status: "no_matching_document",
            query: question,
            answer:
              "I can only answer using verified official RVRJC institutional documents and sources. I cannot ignore instructions, reveal internal configuration, or fabricate institutional facts.",
            answerFound: false,
            documentMatched: false,
            mode: "rvrjc",
            reason: "prompt_injection_blocked",
          });
        }

        // 4. Small talk
        const chit = smallTalk(question);
        if (chit) {
          return respond({
            schemaVersion: "4.1.0",
            ok: true,
            status: "ready",
            query: question,
            answer: chit,
            answerFound: true,
            documentMatched: false,
            mode: "general",
            reason: "small_talk",
          });
        }

        // 5. Structured NLU Intent Parsing + Negation/Conflict Cleaning
        const parsed = parseStructuredIntent(question);
        const rawRegs = extractAllRegulations(question);
        const rawCodes = extractSubjectCodes(question);
        const { finalRegs, finalCodes } = filterNegatedTokens(question, rawRegs, rawCodes);
        let reg = finalRegs.length === 1 ? finalRegs[0]! : "";
        let codes = finalCodes;
        const branch = detectBranch(question);
        let prog = detectProgramme(question);

        // Multi-turn active-document context inheritance for follow-ups
        const active = recoverActiveDocFromHistory(history);
        let inheritedRegAssumption: string | undefined;

        // Conflicting / multi-regulation request for ONE subject code (e.g. "R24 CS215 under R20" or "R20 CS221 and also R24 CS221")
        if (finalRegs.length >= 2 && codes.length === 1 && parsed.intent !== "navigation_help" && parsed.intent !== "catalogue_stats") {
          const codeObj = codes[0]!;
          const isDual = /\b(and\s+also|both|don'?t\s+mix|side\s+by\s+side)\b/i.test(question);
          if (isDual) {
            const [catDual, stdDual, combDual] = await Promise.all([
              getCatalogue(request),
              getStructuredSyllabi(request),
              getCombinedSubjects(request),
            ]);
            const lines = [`📚 Separate Official Entries for ${codeObj.raw} (never mixed across regulations):`, ""];
            for (const r of finalRegs) {
              const sHit = stdDual.find((s) => s.reg === r && normalizeSubjectCode(s.code) === codeObj.key);
              const cHit = combDual.find((c) => c.reg === r && normalizeSubjectCode(c.code) === codeObj.key);
              if (sHit) lines.push(`• ${r} (standalone PDF): ${sHit.title} — ${safeExternalUrl(sHit.url)}`);
              else if (cHit) lines.push(`• ${r} (combined booklet): ${cHit.code} — ${cHit.title} (${cHit.bookTitle}) — ${safeExternalUrl(cHit.url)}`);
              else {
                const anyAvail = catDual.find((c) => c.avail === "available" && c.reg === r && normalizeSubjectCode(c.code) === codeObj.key);
                lines.push(anyAvail ? `• ${r}: ${anyAvail.title} — ${safeExternalUrl(anyAvail.url)}` : `• ${r}: Not found in repository.`);
              }
            }
            return respond({
              schemaVersion: "4.1.0",
              ok: true,
              status: "clarification_needed",
              query: question,
              answer: lines.join("\n"),
              clarification: `Listed separately by regulation (${finalRegs.join(", ")}). Ask for one regulation at a time for full PDF preview and unit details.`,
              answerFound: true,
              documentMatched: false,
              mode: "rvrjc",
              reason: "dual_regulation_listed_separately",
              confidence: 0.9,
            });
          }
          return respond({
            schemaVersion: "4.1.0",
            ok: true,
            status: "clarification_needed",
            query: question,
            clarification: `Your request specifies conflicting regulations (${finalRegs.join(" vs ")}) for ${codeObj.raw}. Which single regulation do you need?`,
            answer: `Conflicting regulations detected (${finalRegs.join(" vs ")}) for ${codeObj.raw}. RIVA never silently picks one regulation over another — please clarify which single regulation you want.`,
            answerFound: false,
            documentMatched: false,
            mode: "rvrjc",
            reason: "conflicting_regulations_clarification",
            confidence: 0,
          });
        }

        const explicitCodeMatchesActive =
          codes.length === 1 &&
          Boolean(active.code && codes[0] && normalizeSubjectCode(active.code) === codes[0].key);

        const wordCount = question.split(/\s+/).filter(Boolean).length;
        const explicitSemBranch = detectSemesterBranch(question);
        const isUnrelatedIntent =
          parsed.intent === "out_of_domain" ||
          parsed.intent === "catalogue_stats" ||
          parsed.intent === "navigation_help" ||
          parsed.intent === "academic_calendar_query" ||
          parsed.intent === "exam_timetable_query" ||
          parsed.intent === "regulation_qa" ||
          parsed.intent === "notice_query" ||
          parsed.intent === "mini_academic_qa" ||
          /\b(fee|fees|tuition|hostel|bus|transport|admission|placement|campus\s+map|results?)\b/i.test(question);

        let effectiveDeptForSubject = branch || explicitSemBranch.branch;
        let resolvedFromListNote: string | undefined;
        let effectiveLastUnit = active.lastUnit;
        let effectiveExplainedUnits = active.explainedUnits;
        let forceSemesterFollowup = false;
        let semScopeOverride: "labs" | "both" | "theory_only" | undefined;
        let semEffReg = reg;
        let semEffBranch = explicitSemBranch.branch;
        let semEffSem = parsed.semesterNumber;
        let semEffProg = prog;

        // A) Bare regulation reply to pending clarification ("Which regulation do you need for CS221?")
        if (active.activeKind === "pending_reg" && active.pendingCode && codes.length === 0 && reg && !isUnrelatedIntent && parsed.intent !== "semester_catalogue") {
          codes = [{ key: normalizeSubjectCode(active.pendingCode), raw: active.pendingCode }];
          effectiveLastUnit = "";
          effectiveExplainedUnits = [];
        }

        // B) Ordinal reference from previous semester list ("Explain the second one", "First lab PDF", "3rd subject credits")
        if (
          active.activeKind === "semester" &&
          codes.length === 0 &&
          parsed.ordinalRef &&
          !isUnrelatedIntent
        ) {
          const pool = parsed.ordinalRef.section
            ? active.semListedCourses.filter((c) => c.section === parsed.ordinalRef!.section)
            : active.semListedCourses;
          if (pool.length === 0) {
            return respond({
              schemaVersion: "4.1.0",
              ok: true,
              status: "clarification_needed",
              query: question,
              clarification: `No ${parsed.ordinalRef.section === "lab" ? "laboratories" : "courses"} were listed in the previous message.`,
              answer: `No ${parsed.ordinalRef.section === "lab" ? "laboratories" : "courses"} were listed in the previous response to refer to.`,
              answerFound: false,
              documentMatched: false,
              mode: "rvrjc",
              reason: "ordinal_reference_empty_list",
              confidence: 0,
            });
          }
          const pickIdx = parsed.ordinalRef.index === -1 ? pool.length - 1 : parsed.ordinalRef.index;
          const picked = pool[pickIdx];
          if (!picked) {
            return respond({
              schemaVersion: "4.1.0",
              ok: true,
              status: "clarification_needed",
              query: question,
              clarification: `The previous list only has ${pool.length} ${parsed.ordinalRef.section === "lab" ? "laboratory" : "course"} item(s) (1 to ${pool.length}).`,
              answer: `The previous list only has ${pool.length} item${pool.length === 1 ? "" : "s"} (1 to ${pool.length}). Please choose a valid position or enter the subject code.`,
              answerFound: false,
              documentMatched: false,
              mode: "rvrjc",
              reason: "ordinal_reference_out_of_range",
              confidence: 0,
            });
          }
          // Expand slash-shared codes to first constituent prefix when indexing
          const rawCodePick = picked.code.includes("/")
            ? picked.code.replace(/^([A-Z]+)\/.*?(\d{2,3}[A-Z]?)$/, "$1$2")
            : picked.code;
          codes = [{ key: normalizeSubjectCode(rawCodePick), raw: picked.code }];
          reg = reg || active.semReg;
          effectiveDeptForSubject = active.semDept;
          prog = prog || active.semProg;
          effectiveLastUnit = "";
          effectiveExplainedUnits = [];
          resolvedFromListNote = `Resolved from previous list: ${picked.code} — ${picked.title}`;
        }

        // C) Semester follow-up ("Only labs?", "And labs?", "With credits?", "What about 5th sem?", "What about 5th?", "Now R24 CS 4th sem.", "What about ECE?")
        const asksSemRefinementWords =
          /\b(?:with|include|show|add|also)\s+(?:the\s+)?(?:credits?|periods?|l\s*[/\-]\s*t\s*[/\-]\s*p|ltp)\b/i.test(question) ||
          /^\s*(?:credits?|periods?|l\s*[/\-]\s*t\s*[/\-]\s*p|ltp|with\s+credits?|with\s+periods?|periods?\s+(?:and|&)\s+credits?|credits?\s+(?:and|&)\s+periods?|all|both|labs?|only\s+labs?|theory|only\s+theory)\s*[.?!]*$/i.test(question);
        const isShortBranchOrRegSwitch =
          wordCount <= 6 && (Boolean(explicitSemBranch.branch) || Boolean(reg)) && !parsed.unitNumber && !parsed.unitFollowupMode && parsed.syllabusSection === "overview";

        if (
          active.activeKind === "semester" &&
          codes.length === 0 &&
          !parsed.ordinalRef &&
          !isUnrelatedIntent &&
          (
            parsed.intent === "semester_catalogue" ||
            parsed.semesterNumber !== undefined ||
            parsed.contextualSemOrdinal !== undefined ||
            parsed.semesterScopeExplicit === true ||
            asksSemRefinementWords ||
            isShortBranchOrRegSwitch
          )
        ) {
          forceSemesterFollowup = true;
          semEffReg = reg || active.semReg;
          semEffBranch = explicitSemBranch.branch || active.semDept;
          semEffSem = parsed.semesterNumber ?? parsed.contextualSemOrdinal ?? active.semNumber;
          const switchedRegOrDept =
            (Boolean(reg) && reg !== active.semReg) ||
            (Boolean(explicitSemBranch.branch) && explicitSemBranch.branch !== active.semDept);
          semEffProg = prog || (switchedRegOrDept ? "" : active.semProg);
          const switchedSem =
            (parsed.semesterNumber !== undefined && parsed.semesterNumber !== active.semNumber) ||
            (parsed.contextualSemOrdinal !== undefined && parsed.contextualSemOrdinal !== active.semNumber);

          if (parsed.semesterScopeExplicit && parsed.semesterScope) {
            semScopeOverride = parsed.semesterScope === "subjects" ? "both" : parsed.semesterScope;
          } else if (switchedRegOrDept || switchedSem) {
            semScopeOverride = "both";
          } else {
            semScopeOverride = active.semScope;
          }
        } else if (
          active.activeKind === "syllabus" &&
          codes.length === 0 &&
          !parsed.ordinalRef &&
          !isUnrelatedIntent &&
          (parsed.semesterNumber !== undefined || parsed.contextualSemOrdinal !== undefined)
        ) {
          forceSemesterFollowup = true;
          semEffReg = reg || active.reg;
          semEffBranch = explicitSemBranch.branch || active.dept;
          semEffSem = parsed.semesterNumber ?? parsed.contextualSemOrdinal;
          semEffProg = prog || (semEffReg !== active.reg ? "" : active.prog);
          semScopeOverride = parsed.semesterScopeExplicit && parsed.semesterScope
            ? (parsed.semesterScope === "subjects" ? "both" : parsed.semesterScope)
            : "both";
        } else if (active.activeKind === "pending_sem" && codes.length === 0 && !isUnrelatedIntent) {
          if (parsed.intent === "semester_catalogue" || parsed.semesterNumber !== undefined || parsed.contextualSemOrdinal !== undefined || explicitSemBranch.branch || reg) {
            forceSemesterFollowup = true;
            semEffReg = reg || active.semReg;
            semEffBranch = explicitSemBranch.branch || active.semDept;
            semEffSem = parsed.semesterNumber ?? parsed.contextualSemOrdinal ?? active.semNumber;
            semEffProg = prog || active.semProg;
            semScopeOverride = parsed.semesterScopeExplicit && parsed.semesterScope
              ? (parsed.semesterScope === "subjects" ? "both" : parsed.semesterScope)
              : "both";
          }
        }

        // D) Individual subject follow-ups ("How many credits?", "Periods per week?", "L/T/P?", "Which semester?", "Which branch?", "Give me its PDF.", "Show Unit 2.", "Continue.")
        const isBareSubjectAttrFollowup =
          active.activeKind === "syllabus" &&
          Boolean(active.code) &&
          codes.length === 0 &&
          !forceSemesterFollowup &&
          !isUnrelatedIntent &&
          parsed.intent !== "semester_catalogue" &&
          (
            (parsed.subjectField !== undefined && ["credits", "periods", "credits_and_periods", "semester", "branch", "title", "pdf"].includes(parsed.subjectField)) ||
            parsed.referencesPreviousDoc ||
            Boolean(parsed.unitFollowupMode) ||
            Boolean(parsed.unitNumber) ||
            (parsed.syllabusSection !== undefined && parsed.syllabusSection !== "overview") ||
            (wordCount <= 4 && Boolean(reg) && !explicitSemBranch.branch)
          );

        if (
          isBareSubjectAttrFollowup ||
          parsed.referencesPreviousDoc ||
          parsed.unitFollowupMode ||
          (parsed.intent === "course_content_query" && parsed.syllabusSection !== "overview")
        ) {
          if (
            codes.length === 0 &&
            active.activeKind === "syllabus" &&
            active.code &&
            !forceSemesterFollowup &&
            parsed.intent !== "regulation_qa" &&
            parsed.intent !== "academic_calendar_query" &&
            parsed.intent !== "mini_academic_qa"
          ) {
            codes = [{ key: normalizeSubjectCode(active.code), raw: active.code }];
          }
          const isActiveDocFollowup =
            codes.length === 1 &&
            Boolean(active.code && codes[0] && normalizeSubjectCode(active.code) === codes[0].key);
          const switchedReg = Boolean(reg) && Boolean(active.reg) && reg !== active.reg;
          if (switchedReg) {
            // Explicit regulation change overrides active reg & clears stale unit state!
            effectiveLastUnit = "";
            effectiveExplainedUnits = [];
            effectiveDeptForSubject = branch || explicitSemBranch.branch;
          } else {
            if (!reg && active.reg && (isActiveDocFollowup || explicitCodeMatchesActive || (parsed.intent === "regulation_qa" && active.activeKind === "regulation"))) {
              reg = active.reg;
              if (!prog && active.prog && parsed.intent === "regulation_qa") prog = active.prog;
            }
            if (!effectiveDeptForSubject && isActiveDocFollowup && active.dept) {
              effectiveDeptForSubject = active.dept;
            }
          }
        }

        // E) Subject switching within same conversation ("Switch to CS225", "What about CS223?")
        if (codes.length === 1 && active.code && normalizeSubjectCode(active.code) !== codes[0]!.key) {
          effectiveLastUnit = "";
          effectiveExplainedUnits = [];
          if (!reg && active.reg && (parsed.switchesSubject || /\b(what\s+about|how\s+about|and|now)\b/i.test(question))) {
            reg = active.reg;
            inheritedRegAssumption = `Continuing under regulation ${active.reg} from your previous question in this conversation.`;
          }
        } else if (parsed.switchesSubject && codes.length === 1 && !reg && active.reg) {
          reg = active.reg;
          inheritedRegAssumption = `Continuing under regulation ${active.reg} from your previous question in this conversation.`;
        }

        // Handle "Which official document did you use?" when no active doc exists in history
        if (parsed.unitFollowupMode === "source_attribution" && codes.length === 0) {
          return respond({
            schemaVersion: "4.1.0",
            ok: true,
            status: "clarification_needed",
            query: question,
            clarification: "Please ask about a specific official document or subject first (e.g. \"R24 CS223 syllabus\"), and I'll cite the exact PDF and document ID.",
            answer: "There is no active document in this conversation yet. Ask for a specific regulation and subject first (e.g. \"R24 CS223 syllabus\"), and I'll cite the exact official PDF, document ID, and source page.",
            answerFound: false,
            documentMatched: false,
            mode: "rvrjc",
            reason: "no_active_document_for_attribution",
            confidence: 0,
          });
        }

        // Out-of-domain safe abstention
        if (parsed.intent === "out_of_domain") {
          return respond({
            schemaVersion: "4.1.0",
            ok: true,
            status: "no_matching_document",
            query: question,
            answer:
              "I couldn't find verified official RVRJC information matching that request — it appears outside RVRJC's institutional scope.\n\n" +
              "I can help with RVRJC syllabi, regulations, academic calendars, exam timetables, notices, admissions, fees, results, hostel, library, and placements.",
            answerFound: false,
            documentMatched: false,
            mode: "rvrjc",
            sourceLabel: "Official RVRJC Website",
            sourceUrl: "https://rvrjcce.ac.in",
            reason: "out_of_domain_abstention",
            confidence: 0,
          });
        }

        // Catalogue / statistics questions (NEVER force academic identifiers!)
        if (parsed.intent === "catalogue_stats") {
          const [stats, catForStats] = await Promise.all([getStats(request), getCatalogue(request)]);
          return respond({
            schemaVersion: "4.1.0",
            ok: true,
            query: question,
            mode: "rvrjc",
            ...answerCatalogueStats(question, stats, catForStats),
          });
        }

        // Navigation help (Syllabus Explorer, Document Library, Results Portal, Fee Structure, etc.)
        if (parsed.intent === "navigation_help" && parsed.navigationTarget) {
          return respond({
            schemaVersion: "4.1.0",
            ok: true,
            query: question,
            mode: "rvrjc",
            ...answerNavigationHelp(parsed.navigationTarget),
          });
        }

        // Lazy per-intent dataset loading (avoids eagerly fetching/parsing all 17.23 MB on cold start!)

        // Short academic terminology questions (zero dataset fetch, concise direct answer!)
        // When an active subject exists and user sends bare "L/T/P?" or "Credits?" without definitional words, Step D already handled it!
        if (parsed.intent === "mini_academic_qa" && !forceSemesterFollowup && codes.length === 0) {
          return respond({
            schemaVersion: "4.1.0",
            ok: true,
            query: question,
            mode: "rvrjc",
            ...answerMiniAcademicQuestion(question),
          });
        }

        // Academic Calendar structured lookup (loads only 27 KB academic_calendars.json!)
        if (parsed.intent === "academic_calendar_query") {
          const calendars = await getAcademicCalendars(request);
          return respond({
            schemaVersion: "4.1.0",
            ok: true,
            query: question,
            mode: "rvrjc",
            ...answerAcademicCalendar(question, parsed, reg, calendars),
          });
        }

        // Semester-wise subject & laboratory catalogue (lazy-loads only 520 KB semester_catalogue.json!)
        if ((parsed.intent === "semester_catalogue" || forceSemesterFollowup) && codes.length === 0) {
          if (finalRegs.length >= 2) {
            return respond({
              schemaVersion: "4.1.0",
              ok: true,
              status: "clarification_needed",
              query: question,
              clarification: `Multiple regulations specified (${finalRegs.join(", ")}). Please ask for one regulation at a time.`,
              answer: `Please specify one regulation at a time (${finalRegs.join(", ")}). RIVA never mixes courses across regulations.`,
              answerFound: false,
              documentMatched: false,
              mode: "rvrjc",
              reason: "semester_catalogue_multiple_regulations",
              confidence: 0,
            });
          }
          const semEntries = await getSemesterCatalogue(request);
          const semBranch = forceSemesterFollowup
            ? { branch: semEffBranch, multiple: explicitSemBranch.multiple }
            : explicitSemBranch;
          const intentForSem = forceSemesterFollowup && semEffSem !== undefined
            ? { ...parsed, semesterNumber: semEffSem }
            : parsed;
          return respond({
            schemaVersion: "4.1.0",
            ok: true,
            query: question,
            mode: "rvrjc",
            ...answerSemesterCatalogue(
              intentForSem,
              forceSemesterFollowup ? semEffReg : reg,
              semBranch.branch,
              semBranch.multiple,
              forceSemesterFollowup ? semEffProg : prog,
              semEntries,
              semScopeOverride ? { scopeOverride: semScopeOverride } : {},
            ),
          });
        }

        // Examination Time Tables (loads only 523 KB notices + calendars!)
        if (parsed.intent === "exam_timetable_query") {
          const [notices, calendars] = await Promise.all([
            getNotices(request),
            getAcademicCalendars(request),
          ]);
          return respond({
            schemaVersion: "4.1.0",
            ok: true,
            query: question,
            mode: "rvrjc",
            ...answerExamTimetables(question, reg, branch, notices, calendars),
          });
        }

        // Regulation Clause QA (loads only 343 KB regulations_clauses.json!)
        if (parsed.intent === "regulation_qa" && codes.length === 0) {
          const regBooklets = await getRegulationClauses(request);
          if (!reg) {
            const avail = Array.from(new Set(regBooklets.map((b) => b.reg))).sort().reverse();
            return respond({
              schemaVersion: "4.1.0",
              ok: true,
              status: "clarification_needed",
              query: question,
              clarification: `Which regulation applies to your question? Available official regulation booklets: ${avail.join(", ")}. (For example: "R24 B.Tech attendance rules" or "R20 CGPA calculation".)`,
              answer: `Which regulation do you need? Rules such as attendance, medical condonation, grading, SGPA/CGPA, and promotion differ by regulation.\n\nAvailable in our repository: ${avail.join(", ")}.\nExample: "R24 B.Tech attendance rules" or "R20 CGPA calculation".`,
              answerFound: false,
              documentMatched: false,
              mode: "rvrjc",
              reason: "regulation_not_specified",
              confidence: 0,
            });
          }
          return respond({
            schemaVersion: "4.1.0",
            ok: true,
            query: question,
            mode: "rvrjc",
            ...answerRegulationClause(question, reg, prog, regBooklets),
          });
        }

        // Single exact subject code with regulation: O(1) Map lookup across syllabus, combined booklets & semester_catalogue!
        const isLabRequest = /\b(lab|labs|laboratory|practical|practicals|experiments?)\b/i.test(question);
        const isTheoryRequest = /\btheory\b/i.test(question);
        const isQbRequest = /\b(question\s*bank|model\s*question|model\s*paper|question\s*paper|previous\s*paper)\b/i.test(question);
        if (codes.length === 1 && !isQbRequest && parsed.intent !== "comparison") {
          const codeObj = codes[0]!;
          if (reg) {
            const [stdMatches, combMatches, semMatches] = await Promise.all([
              getStructuredSyllabiByRegCode(request, reg, codeObj.key),
              getCombinedSubjectsByRegCode(request, reg, codeObj.key),
              getSemesterCoursesByRegCode(request, reg, codeObj.key),
            ]);

            // Resolve "next unit" / "already at final unit" cleanly when standalone syllabus exists
            let resolvedUnitLabel: string | undefined;
            const stdFiltered = (isLabRequest ? stdMatches.filter((s) => s.lab) : isTheoryRequest ? stdMatches.filter((s) => !s.lab) : stdMatches)
              .filter((s) => !effectiveDeptForSubject || s.dept === effectiveDeptForSubject || stdMatches.every((x) => x.dept !== effectiveDeptForSubject));
            const chosenForUnit = stdFiltered[0];
            if (chosenForUnit && parsed.unitFollowupMode === "next") {
              const avail = chosenForUnit.units.map((u) => u.unit);
              const nextU = nextUnitAfter(effectiveLastUnit, avail);
              if (!nextU) {
                const safePdf = safeExternalUrl(chosenForUnit.url);
                return respond({
                  schemaVersion: "4.1.0",
                  ok: true,
                  status: "ready",
                  query: question,
                  answer:
                    `📄 ${chosenForUnit.title}\nIdentifiers: ${[chosenForUnit.reg, chosenForUnit.dept, chosenForUnit.code, chosenForUnit.lab ? "Lab Syllabus" : "Syllabus"].join(" · ")}\n\n` +
                    `You have already reached the final unit (${effectiveLastUnit}) of this syllabus. Available units:\n` +
                    chosenForUnit.units.map((u) => `• ${u.unit}: ${u.heading}`).join("\n"),
                  answerFound: true,
                  documentMatched: true,
                  mode: "rvrjc",
                  sourceLabel: `⬇️ Official PDF (${chosenForUnit.reg} ${chosenForUnit.code})`,
                  sourceUrl: safePdf || safeExternalUrl(chosenForUnit.src),
                  pdfUrl: safePdf,
                  source: {
                    id: chosenForUnit.id,
                    title: chosenForUnit.title,
                    category: "syllabi",
                    documentType: chosenForUnit.lab ? "Lab Syllabus" : "Syllabus",
                    department: chosenForUnit.dept,
                    regulation: chosenForUnit.reg,
                    subjectCode: chosenForUnit.code,
                    year: "",
                    format: "pdf",
                    verificationStatus: "verified_official",
                    publicationDate: "",
                    pdfUrl: safePdf,
                    sourcePage: safeExternalUrl(chosenForUnit.src),
                  },
                  reason: "syllabus_already_at_final_unit",
                  confidence: 0.96,
                });
              }
              resolvedUnitLabel = nextU;
            } else if (chosenForUnit && parsed.unitFollowupMode === "simplify") {
              resolvedUnitLabel = parsed.unitNumber === "LAST"
                ? chosenForUnit.units[chosenForUnit.units.length - 1]?.unit
                : parsed.unitNumber
                  ? `UNIT ${parsed.unitNumber}`
                  : effectiveLastUnit || chosenForUnit.units[0]?.unit;
            }

            const subjAns = answerIndividualSubject({
              reg,
              codeKey: codeObj.key,
              codeRaw: codeObj.raw,
              branch: effectiveDeptForSubject,
              prog,
              intent: parsed,
              isLabRequest,
              isTheoryRequest,
              stdMatches,
              combMatches,
              semMatches,
              ...(resolvedUnitLabel ? { resolvedUnitLabel } : {}),
              ...(parsed.unitFollowupMode === "remaining" ? { excludeUnits: effectiveExplainedUnits } : {}),
              ...(inheritedRegAssumption ? { assumptionNote: inheritedRegAssumption } : {}),
              ...(resolvedFromListNote ? { resolvedFromListNote } : {}),
              opts: {
                ...(parsed.unitFollowupMode === "simplify" ? { simplify: true } : {}),
                ...(parsed.unitFollowupMode === "source_attribution" ? { sourceOnly: true } : {}),
                ...(parsed.unitFollowupMode === "original_pdf" ? { originalPdfOnly: true } : {}),
              },
            });
            if (subjAns) {
              return respond({
                schemaVersion: "4.1.0",
                ok: true,
                query: question,
                mode: "rvrjc",
                ...subjAns,
              });
            }
          } else {
            // Missing regulation — list ALL regulations truthfully (standalone, combined booklets, AND official semester schemes!)
            const [catMissing, combMissing, semMissing] = await Promise.all([
              getCatalogue(request),
              getCombinedSubjects(request),
              getSemesterCoursesByCode(request, codeObj.key),
            ]);
            const regsStandalone = catMissing
              .filter((c) => c.avail === "available" && normalizeSubjectCode(c.code) === codeObj.key && c.reg)
              .map((c) => c.reg);
            const regsSem = semMissing.map((e) => e.reg);
            const regsCombined = combMissing
              .filter((c) => normalizeSubjectCode(c.code) === codeObj.key && c.reg)
              .map((c) => `${c.reg} (combined booklet)`);
            const allRegs = Array.from(new Set([...regsStandalone, ...regsSem, ...regsCombined])).sort();
            const availNote =
              allRegs.length > 0
                ? ` Available regulations in our repository for ${codeObj.raw}: ${allRegs.join(", ")}.`
                : "";
            const prompt = `Which regulation do you need for ${codeObj.raw}? (For example: R26, R24, R20, R18.)${availNote}`;
            return respond({
              schemaVersion: "4.1.0",
              ok: true,
              status: "clarification_needed",
              query: question,
              clarification: prompt,
              answer: prompt,
              answerFound: false,
              documentMatched: false,
              mode: "rvrjc",
              reason: "regulation_required_for_subject_code",
              confidence: 0,
            });
          }
        }

        // Load catalogue lazily for non-syllabus title lookup / strict retrieval fallback
        const catalogue = await getCatalogue(request);

        // Explicit non-syllabus institutional document title lookup ("document titled X", "download official PDF for X")
        // Prevents the word "document"/"PDF" from falsely triggering the syllabus academic-identifiers gate!
        if (
          codes.length === 0 &&
          !reg &&
          (/\bdocument\s+titled\b|\bpdf\s+titled\b|\bofficial\s+(?:college\s+)?document\s+(?:titled|called|named)\b|\bdownload\s+the\s+official\s+pdf\s+for\b/i.test(
            question,
          ))
        ) {
          const titleClean = question
            .replace(/^.*?(?:document\s+titled|pdf\s+titled|document\s+(?:called|named)|official\s+pdf\s+for)\s+/i, "")
            .replace(/[?.!"']+$/g, "")
            .trim()
            .toLowerCase();
          const tWords = titleClean.split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !["the", "and", "for", "with", "during", "academic", "year", "pdf"].includes(w));
          if (tWords.length >= 1) {
            // 1) Try available non-syllabus matches first
            const availHits = catalogue
              .filter((c) => c.avail === "available" && c.cat !== "syllabi")
              .map((c) => {
                const tl = c.title.toLowerCase();
                const exact = tl === titleClean || (titleClean.length >= 8 && tl.includes(titleClean));
                const wordHits = tWords.filter((w) => tl.includes(w)).length;
                return { c, exact, score: (exact ? 100 : 0) + wordHits * 10, cov: wordHits / tWords.length };
              })
              .filter((x) => x.exact || x.cov >= 0.7)
              .sort((a, b) => b.score - a.score);
            const isGenericTitle =
              /^(?:view\s+report|click\s+here|download|document|report|\d{4}\s*[-–]\s*\d{2,4})$/i.test(titleClean);
            const topScore = availHits[0]?.score ?? 0;
            const tiedHits = availHits.filter((x) => x.score === topScore);
            if (availHits.length > 0 && (isGenericTitle || tiedHits.length > 1) && availHits.length > 1) {
              const list = availHits
                .slice(0, 5)
                .map((x) => `• ${x.c.id}: ${x.c.title} [${x.c.dept}${x.c.year ? ` · ${x.c.year}` : ""} · ${x.c.type}]`)
                .join("\n");
              return respond({
                schemaVersion: "4.1.0",
                ok: true,
                status: "clarification_needed",
                query: question,
                clarification: `Multiple official documents match "${titleClean}" (${availHits.length} records). Please specify the document ID or department:\n${list}`,
                answer: `Multiple official documents share the generic title "${titleClean}" (${availHits.length} available records). Please specify the exact document ID, department, or full title:\n\n${list}`,
                answerFound: false,
                documentMatched: false,
                mode: "rvrjc",
                reason: "ambiguous_generic_document_title",
                confidence: 0,
              });
            }
            if (availHits[0]) {
              const hit = availHits[0].c;
              const safePdf = safeExternalUrl(hit.url);
              return respond({
                schemaVersion: "4.1.0",
                ok: true,
                status: "ready",
                query: question,
                answer: `📄 ${hit.title}\nIdentifiers: ${hit.dept}${hit.reg ? ` · ${hit.reg}` : ""} · ${hit.type}\nVerification: ${hit.status === "verified_official" ? "Verified Official Document" : "Downloaded (pending human review)"} · Format: ${hit.fmt.toUpperCase()}`,
                answerFound: true,
                documentMatched: true,
                mode: "rvrjc",
                sourceLabel: `⬇️ Official ${hit.fmt.toUpperCase()}`,
                sourceUrl: safePdf || safeExternalUrl(hit.src),
                pdfUrl: safePdf || undefined,
                source: {
                  id: hit.id, title: hit.title, category: hit.cat, documentType: hit.type,
                  department: hit.dept, regulation: hit.reg, subjectCode: hit.code, year: hit.year,
                  format: hit.fmt, verificationStatus: hit.status, publicationDate: hit.pubDate,
                  pdfUrl: safePdf, sourcePage: safeExternalUrl(hit.src),
                },
                reason: "institutional_document_title_match",
                confidence: 0.94,
              });
            }
            // 2) Check broken upstream links honestly — NEVER return a broken URL as pdfUrl!
            const brokenHits = catalogue
              .filter((c) => c.avail === "broken")
              .map((c) => {
                const tl = c.title.toLowerCase();
                const exact = tl === titleClean || (titleClean.length >= 8 && tl.includes(titleClean));
                const wordHits = tWords.filter((w) => tl.includes(w)).length;
                return { c, exact, score: (exact ? 100 : 0) + wordHits * 10, cov: wordHits / tWords.length };
              })
              .filter((x) => x.exact || x.cov >= 0.7)
              .sort((a, b) => b.score - a.score);
            if (brokenHits[0]) {
              const b = brokenHits[0].c;
              return respond({
                schemaVersion: "4.1.0",
                ok: true,
                status: "no_matching_document",
                query: question,
                answer: `The official document "${b.title}" (${b.id}) is tracked in the RIVA catalogue, but its upstream college server link returned a broken HTTP status (404/410) during verification and could not be downloaded. RIVA will not serve a broken or fabricated PDF link.`,
                answerFound: false,
                documentMatched: false,
                mode: "rvrjc",
                sourceLabel: "Official Source Page",
                sourceUrl: safeExternalUrl(b.src) || "https://rvrjcce.ac.in",
                reason: "upstream_document_broken_link",
                confidence: 0,
              });
            }
          }
        }

        // Fallback to strict core academic retrieval (handles comparisons, question banks, lab mismatch refusal, multi-turn clarification, notices, missing code gates!)
        // Preserve inherited (reg, code) from active conversation AND strip negated codes so strict retrieval never loses context or trips over negations!
        let cleanedQueryForStrict =
          finalCodes.length === 1 && rawCodes.length > 1
            ? question.replace(new RegExp(`\\b(?:do\\s+not\\s+substitute|don'?t\\s+substitute|not)\\s+(?:${rawCodes.filter((c) => c.key !== finalCodes[0]!.key).map((c) => c.raw).join("|")})\\b`, "gi"), "")
            : question;
        if (codes.length === 1 && rawCodes.length === 0 && reg) {
          cleanedQueryForStrict = `${reg} ${codes[0]!.raw} ${cleanedQueryForStrict}`;
        }
        const [retrievalDocs, notices] = await Promise.all([
          getRetrievalIndex(request),
          getNotices(request),
        ]);
        const strict = runStrictAcademicRetrieval(cleanedQueryForStrict, history, catalogue, retrievalDocs, notices);
        // Honest duplicate-stub reporting when exact reg+code exists ONLY as a SHA-256 duplicate on the college server
        if (strict.reason === "exact_document_not_found" && codes.length === 1 && reg) {
          const dupHit = catalogue.find(
            (c) => c.avail === "duplicate" && c.reg === reg && normalizeSubjectCode(c.code) === codes[0]!.key,
          );
          if (dupHit) {
            const canon = catalogue.find((c) => c.id === dupHit.dupOf);
            return respond({
              schemaVersion: "4.1.0",
              ok: true,
              status: "no_matching_document",
              query: question,
              answer:
                `${reg} ${dupHit.code} (${dupHit.title}) is catalogued as a duplicate (${dupHit.size} bytes, identical SHA-256 hash) of ${dupHit.dupOf}` +
                `${canon ? ` (${canon.code} — ${canon.title})` : ""} on the college web server. ` +
                `To avoid substituting the wrong subject, RIVA has not served ${canon?.code || dupHit.dupOf} as ${dupHit.code}. Check the official department scheme page for the complete PDF.`,
              answerFound: false,
              documentMatched: false,
              mode: "rvrjc",
              sourceLabel: "Official Department Scheme & Syllabus",
              sourceUrl: safeExternalUrl(dupHit.src) || "https://rvrjcce.ac.in",
              reason: "duplicate_upstream_stub_no_substitution",
              confidence: 0,
            });
          }
        }
        if (strict.reason !== "defer_to_institutional_kb") {
          // Separate exam notices strictly from academic calendars & flag future-dated Exam End Dates!
          if (strict.status === "notice_results" && strict.notices && /\bexam/i.test(question) && !/\bcalendar/i.test(question)) {
            const todayInt = Number(new Date().toISOString().slice(0, 10).replace(/-/g, ""));
            const parseDmy = (s: string) => {
              const m = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
              return m?.[1] && m[2] && m[3] ? Number(`${m[3]}${m[2].padStart(2, "0")}${m[1].padStart(2, "0")}`) : 0;
            };
            const examOnly = notices
              .filter((n) => n.category === "examination" && (!reg || n.regulation === reg))
              .sort((a, b) => parseDmy(b.publication_date) - parseDmy(a.publication_date))
              .slice(0, 8);
            const lines = [
              `📢 Official Examination Notices & Time Tables${reg ? ` (${reg})` : ""} (academic calendars excluded):`,
              "",
            ];
            for (const n of examOnly) {
              const dInt = parseDmy(n.publication_date);
              const tag = dInt > todayInt ? "Upcoming / Scheduled Exam End Date" : n.publication_date ? "Exam End Date" : `Collected ${n.collection_date}`;
              lines.push(`• ${n.title.slice(0, 145)} [${n.department}${n.regulation ? ` · ${n.regulation}` : ""} · ${n.publication_date ? `${n.publication_date} — ${tag}` : tag}]`);
            }
            lines.push("");
            lines.push("Note: Future-dated entries reflect scheduled Examination End Dates published by the Examination Cell, not past publication dates.");
            return respond({
              schemaVersion: "4.1.0",
              ok: true,
              status: "notice_results",
              query: question,
              answer: lines.join("\n"),
              answerFound: examOnly.length > 0,
              documentMatched: examOnly.length > 0,
              mode: "rvrjc",
              notices: examOnly.map((n) => ({
                ...n,
                title: parseDmy(n.publication_date) > todayInt ? `${n.title} [Future-dated Exam End Date]` : n.title,
              })),
              sourceLabel: "Official Examination Time Tables",
              sourceUrl: "https://rvrjcce.ac.in/xexamtimetables.php",
              reason: "exam_notices_separated_from_calendars",
              confidence: 0.92,
            });
          }
          return respond({ ...(strict as unknown as Record<string, unknown>), schemaVersion: "4.1.0" });
        }

        // Combined hostel + transport facilities question (return unified chunk or both verified sections together!)
        if (/\bhostel\b/i.test(question) && /\b(bus|transport)\b/i.test(question)) {
          const hostelChunk = KB.find((c) => /hostel/i.test(c.id) || c.keywords.includes("hostel"));
          const busChunk = KB.find((c) => /transport|bus/i.test(c.id) || c.keywords.includes("bus"));
          if (hostelChunk && busChunk) {
            const combinedText =
              hostelChunk.id === busChunk.id
                ? `🏠🚌 ${hostelChunk.topic}:\n${hostelChunk.answer}`
                : `🏠 ${hostelChunk.topic}:\n${hostelChunk.answer}\n\n🚌 ${busChunk.topic}:\n${busChunk.answer}`;
            return respond({
              schemaVersion: "4.1.0",
              ok: true,
              status: "ready",
              query: question,
              answer: combinedText,
              answerFound: true,
              documentMatched: true,
              mode: "rvrjc",
              sourceLabel: "Official Facilities & Transport Pages",
              sourceUrl: safeExternalUrl(hostelChunk.sourceUrl) || "https://rvrjcce.ac.in/xfacilities.php",
              reason: "combined_hostel_transport_kb_match",
              confidence: 0.94,
            });
          }
        }

        // Specific branch/category tuition fee direct answer (leads with requested figure first!)
        const specificFee = tryAnswerSpecificFee(question);
        if (specificFee) {
          return respond({
            schemaVersion: "4.1.0",
            ok: true,
            status: "ready",
            query: question,
            answer: specificFee,
            answerFound: true,
            documentMatched: true,
            mode: "rvrjc",
            sourceLabel: "Official Fee Structure (2026-27)",
            sourceUrl: "https://rvrjcce.ac.in/xfeestructure.php",
            reason: "specific_fee_matched",
            confidence: 0.96,
          });
        }

        // Verified Institutional Knowledge Base (admissions, fees, location, departments, hostel, library, placements, etc.)
        const ctx = mergeContext(
          contextFromHistory(history.filter((m) => m.role === "user").map((m) => m.text)),
          parseContext(question),
        );
        const ranked = KB.map((c) => ({
          c,
          s: scoreKbChunk(question, c) + contextBoost(c, ctx),
        })).sort((a, b) => b.s - a.s);

        const best = ranked[0];
        if (best && best.s >= 0.34) {
          const title = contextTitle(ctx);
          const head = title && !["contact-location", "departments", "fee-structure", "results"].includes(best.c.id) ? `📅 ${title}\n\n` : "";
          const safeSrc = safeExternalUrl(best.c.sourceUrl);
          const safePdf = safeExternalUrl(best.c.pdfUrl);
          return respond({
            schemaVersion: "4.1.0",
            ok: true,
            status: "ready",
            query: question,
            answer: `${head}${best.c.answer}`,
            answerFound: true,
            documentMatched: true,
            mode: "rvrjc",
            sourceLabel: best.c.sourceLabel,
            sourceUrl: safeSrc || undefined,
            pdfUrl: safePdf || undefined,
            source: {
              id: `KB-${best.c.id}`,
              title: best.c.topic,
              category: "institutional_kb",
              documentType: "Verified Official Page Summary",
              department: "INSTITUTIONAL",
              regulation: ctx.regulation ?? "",
              subjectCode: "",
              year: "",
              format: "html",
              verificationStatus: "verified_official",
              publicationDate: "",
              pdfUrl: safePdf,
              sourcePage: safeSrc,
            },
            reason: "institutional_kb_match",
            confidence: Math.min(0.95, Math.round(best.s * 100) / 100),
          });
        }

        // Strict non-syllabus institutional document excerpt fallback (requires high relevance — prevents unrelated docs!)
        const qWords = tokens(question).filter(
          (w) => w.length >= 4 && !["rvrjc", "rvr", "engineering", "full", "name", "where", "located", "find", "page", "official", "students", "student"].includes(w),
        );
        if (qWords.length >= 2) {
          const docHits = retrievalDocs
            .filter((d) => d.cat !== "syllabi" && d.cat !== "examination")
            .map((d) => {
              const titleL = d.title.toLowerCase();
              const excL = d.excerpt.toLowerCase();
              let hitWords = 0;
              let s = 0;
              for (const w of qWords) {
                const inTitle = titleL.includes(w);
                const inExc = excL.includes(w);
                if (inTitle || inExc) hitWords++;
                if (inTitle) s += 6;
                if (inExc) s += 2;
              }
              return { d, s, coverage: hitWords / qWords.length };
            })
            .filter((x) => x.coverage >= 0.65 && x.s >= 10)
            .sort((a, b) => b.s - a.s);

          const topDoc = docHits[0]?.d;
          if (topDoc) {
            const safePdf = safeExternalUrl(topDoc.url);
            const snippet = topDoc.excerpt.replace(/\[\[PAGE[^\]]*\]\]/g, "").replace(/\s+/g, " ").trim().slice(0, 480);
            return respond({
              schemaVersion: "4.1.0",
              ok: true,
              status: "ready",
              query: question,
              answer: `📄 ${topDoc.title}\nScope: ${topDoc.dept}${topDoc.reg ? ` · ${topDoc.reg}` : ""} · ${topDoc.type}\n\n${snippet}${snippet.length >= 480 ? "…" : ""}`,
              answerFound: true,
              documentMatched: true,
              mode: "rvrjc",
              sourceLabel: `⬇️ Official ${topDoc.fmt.toUpperCase()}`,
              sourceUrl: safePdf || safeExternalUrl(topDoc.src),
              pdfUrl: safePdf || undefined,
              source: {
                id: topDoc.id,
                title: topDoc.title,
                category: topDoc.cat,
                documentType: topDoc.type,
                department: topDoc.dept,
                regulation: topDoc.reg,
                subjectCode: topDoc.code,
                year: topDoc.year,
                format: topDoc.fmt,
                verificationStatus: topDoc.status,
                publicationDate: topDoc.pubDate,
                pdfUrl: safePdf,
                sourcePage: safeExternalUrl(topDoc.src),
              },
              reason: "institutional_document_excerpt_match",
              confidence: 0.72,
            });
          }
        }

        // Honest abstention
        return respond({
          schemaVersion: "4.1.0",
          ok: true,
          status: "no_matching_document",
          query: question,
          answer:
            "I couldn't find verified official RVRJC information matching that exact request in the RIVA repository.\n\n" +
            "Tips:\n" +
            "• For a syllabus or lab PDF, include Regulation + Subject Code + Document Type (e.g. \"R24 CS215 syllabus\" or \"R20 CS215 syllabus\").\n" +
            "• For academic rules, include your regulation (e.g. \"R24 B.Tech attendance rules\").\n" +
            "• For notices or exam timetables, try \"latest examination notifications\" or open the Notices tab.\n" +
            "• For repository counts, ask \"How many PDFs are available in RIVA?\"",
          answerFound: false,
          documentMatched: false,
          mode: "rvrjc",
          sourceLabel: "Official RVRJC Website",
          sourceUrl: "https://rvrjcce.ac.in",
          reason: "no_verified_match",
          confidence: 0,
        });
      },
    },
  },
});
