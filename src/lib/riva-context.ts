/**
 * RIVA Structured Conversation Context Engine (v4.4 — R1)
 *
 * Replaces ad-hoc regex follow-up scraping with a session-scoped structured
 * state machine separating:
 *   1. `activeContext` — current academic/institutional focus
 *   2. `conversationHistory` — bounded compact turn metadata (<= 12 entries, zero raw text duplication)
 *   3. `lastResultEntities` — single compact entity store (<= 25 entries) for ordinal & pronoun resolution
 *   4. `pendingClarification` — non-repetitive clarification state
 *   5. `SignedContextEnvelope` — HMAC-SHA256 verified, session-bound (`sidHash`), hard-capped <= 8,192 bytes
 *
 * Supports stateless `{ question, history }` callers seamlessly via deterministic
 * `reconstructStateFromHistory()`, and gracefully discards tampered/expired/cross-session
 * envelopes back to `history` reconstruction without throwing.
 */

import { createHash } from "node:crypto";
import {
  parseStructuredIntent,
  type CorrectionCue,
  type HighLevelIntent,
  type ParsedIntent,
  type SubjectFieldRequest,
} from "./riva-intent-v4";
import {
  detectBranch,
  extractAllRegulations,
  extractSubjectCodes,
  normalizeRegulation,
  normalizeSubjectCode,
  type TurnMsg,
} from "./riva-retrieval";
import {
  detectSubjectAliasMention,
  doesAliasMatchTitle,
  isCorpusWideSyllabusQuery,
} from "./riva-subject-aliases";
import {
  safeExternalUrl,
  scrubPotentialPii,
  signContextPayload,
  verifyContextPayload,
} from "./riva-security";

export const MAX_CONTEXT_ENVELOPE_BYTES = 8_192;
export const MAX_RESULT_ENTITIES = 25;
export const MAX_COMPACT_HISTORY = 12;
export const MAX_SUMMARY_ARCHIVE_CHARS = 400;
export const DEFAULT_ENVELOPE_TTL_MS = 24 * 60 * 60 * 1000;

export type ContextDomain =
  | "semester_catalogue"
  | "subject"
  | "regulation"
  | "academic_calendar"
  | "exam_timetable"
  | "notices"
  | "institutional_info"
  | "calculator"
  | "stats"
  | "general_educational"
  | "general_conversation"
  | "none";

export function isInstitutionalDomain(domain: ContextDomain): boolean {
  return domain !== "none" && domain !== "general_educational" && domain !== "general_conversation";
}

export type ActiveContext = {
  domain: ContextDomain;
  regulation: string;
  programme: string;
  department: string;
  semesterNumber?: number | undefined;
  semesterScope: "both" | "labs" | "theory_only";
  subjectCode: string;
  subjectTitle: string;
  subjectSection?: "theory" | "lab" | undefined;
  lastUnit: string;
  explainedUnits: string[];
  lastClause: string;
  academicYear: string;
  semesterType?: "Odd" | "Even" | undefined;
  studyYear: string;
  generalTopic?: string | undefined;
  preferredLanguage?: "en" | "te" | "tenglish" | undefined;
  turnUpdated: number;
};

export type ResultEntityKind =
  | "semester_course"
  | "subject_doc"
  | "regulation_booklet"
  | "regulation_clause"
  | "calendar_row"
  | "notice_item"
  | "institutional_page";

export type ResultEntity = {
  index: number;
  section?: "theory" | "lab" | undefined;
  kind: ResultEntityKind;
  id: string;
  reg: string;
  prog: string;
  dept: string;
  sem?: number | undefined;
  code: string;
  title: string;
  docType: string;
  ltp?: string | undefined;
  credits?: string | undefined;
  pdfUrl?: string | undefined;
  sourcePage?: string | undefined;
  clause?: string | undefined;
};

export type PendingClarification = {
  kind:
    | "missing_regulation"
    | "missing_semester_params"
    | "ambiguous_department"
    | "ambiguous_document"
    | "conflicting_regulation"
    | "no_active_document";
  originalIntent: HighLevelIntent;
  partialContext: Partial<ActiveContext>;
  missingFields: Array<"regulation" | "department" | "semester" | "programme" | "subjectCode">;
  pendingCode?: string | undefined;
  candidates?: Array<{ label: string; value: string }> | undefined;
  askedAtTurn: number;
};

/** Compact turn metadata ONLY — never duplicates raw turn text already sent in `body.history`. */
export type CompactTurnMeta = {
  turn: number;
  role: "user" | "assistant";
  domain: ContextDomain;
  entityIds?: string[] | undefined;
};

export type ConversationState = {
  schemaVersion: "4.4.0";
  sessionId: string;
  turnCount: number;
  activeContext: ActiveContext;
  conversationHistory: CompactTurnMeta[]; // bounded <= 12 compact entries
  lastResultEntities: ResultEntity[]; // single compact entity store (capped <= 25)
  pendingClarification: PendingClarification | null;
  summaryArchive?: string | undefined; // PII-scrubbed deterministic summary <= 400 chars
};

export type SignedContextEnvelope = {
  v: 1;
  sidHash: string; // SHA-256 prefix of sessionId; prevents cross-session replay
  exp: number;
  state: ConversationState;
  sig: string; // HMAC-SHA256 via signContextPayload()
};

export type VerifyOrRecoverOptions = {
  sessionId: string | null;
  question: string;
  history: TurnMsg[];
  contextEnvelope?: SignedContextEnvelope | unknown;
  reset?: boolean | undefined;
  nowMs?: number | undefined;
};

export type RecoveredStateResult = {
  state: ConversationState;
  source: "reset" | "envelope" | "history" | "fresh";
  envelopeVerified: boolean;
  envelopeRejectedReason?: string | undefined;
  resetApplied: boolean;
};

export type TurnResolutionKind =
  | "reset"
  | "out_of_domain"
  | "source_attribution_no_doc"
  | "ordinal_resolved"
  | "ordinal_empty_list"
  | "ordinal_out_of_range"
  | "pronoun_singular_resolved"
  | "pronoun_plural_resolved"
  | "pronoun_no_antecedent"
  | "clarification_resolved"
  | "correction_applied"
  | "semester_followup"
  | "subject_followup"
  | "regulation_followup"
  | "calendar_followup"
  | "topic_switched"
  | "mini_qa_transparent"
  | "fresh_turn";

export type TurnResolution = {
  kind: TurnResolutionKind;
  nlu: ParsedIntent;
  effectiveContext: ActiveContext;
  resolvedRegulation: string;
  resolvedProgramme: string;
  resolvedDepartment: string;
  resolvedSemesterNumber?: number | undefined;
  resolvedSemesterScope: "both" | "labs" | "theory_only";
  resolvedCodes: Array<{ key: string; raw: string }>;
  resolvedEntity?: ResultEntity | undefined;
  resolvedEntities?: ResultEntity[] | undefined;
  targetField?: SubjectFieldRequest | undefined;
  includeCredits: boolean;
  includePeriods: boolean;
  correctionsApplied: CorrectionCue[];
  inheritedAssumption?: string | undefined;
  resolvedFromListNote?: string | undefined;
  topicSwitched: boolean;
  preserveActiveContext: boolean;
  forceSemesterFollowup: boolean;
  errorMessage?: string | undefined;
  errorReason?: string | undefined;
  clarificationMessage?: string | undefined;
  entityCount?: number | undefined;
};

export type CommitTurnOptions = {
  question: string;
  resolution: TurnResolution;
  answer: string;
  answerFound: boolean;
  documentMatched: boolean;
  status: string;
  reason: string;
  clarification?: string | undefined;
  entities?: ResultEntity[] | undefined;
  source?:
    | {
        id: string;
        title: string;
        category: string;
        documentType: string;
        department: string;
        regulation: string;
        subjectCode: string;
        pdfUrl: string;
        sourcePage: string;
      }
    | undefined;
  unitExplained?: string | undefined;
  clauseCited?: string | undefined;
  pendingClarification?: PendingClarification | null | undefined;
};

const UNIT_ORDER = ["UNIT I", "UNIT II", "UNIT III", "UNIT IV", "UNIT V", "UNIT VI"];

const MINI_QA_PREFIX_RE =
  /^(?:-\s*L\s*[—–-]\s*Lecture|SEC\s*[—–-]\s*Skill Enhancement|MC\s*[—–-]\s*Mandatory Course|Credits measure|A credit hour|A theory subject|A practical \(laboratory\) subject|A lecture period|A tutorial period|A practical period|(?:BS|ES|HS|PC|PE|OE|PR|SC)\s*(?:\/\s*[A-Z]+)?\s*[—–-]|MOOCs\s*[—–-]|\d+\/\d+\/\d+ means \d+ lecture)/i;

const CAPABILITY_REPLY_RE =
  /^I'm here to help with both college information and general learning:|^Yes! I can help you learn programming, debug errors/i;

const GREETING_OR_CHAT_REPLY_RE =
  /^(?:Hey! 👋|Hello! 👋|Anytime! Glad I could help|See you later! All the best|I'm doing great and ready to help|Take a quick breather — I've got you|I'm RIVA, an AI-powered assistant for R\.V\.R\.|Nice to meet you! Feel free to ask|Sounds good! Let me know whenever you have a question|Of course — go ahead! College info)/i;

const UNRELATED_ASSISTANT_RE =
  /^(?:Namaste! I'm RIVA|Happy to help!|Bye!|I'm RIVA \(RVRJC|I couldn't find verified official RVRJC information matching that request|I can only answer using verified official RVRJC|📊 RIVA|📊 Available Official|📊 Official |🗓️ Official Examination|📢 Official Examination|Official (?:2026-27|BBA|M\.Tech|MBA|MCA) (?:Proposed )?(?:Category-B )?Tuition Fee|The official 2026-27 fee structure|Official autonomous semester examination results|Use the \*\*(?:Syllabus|Library|Notices|Regulations|Coverage)|Open the \*\*(?:Campus Map|Admissions)|Official placement drives|🏠)/i;

export function hashSessionId(sessionId: string): string {
  const clean = String(sessionId ?? "").trim();
  if (!clean) return "";
  return createHash("sha256").update(clean).digest("hex").slice(0, 24);
}

export function createEmptyActiveContext(turnUpdated = 0): ActiveContext {
  return {
    domain: "none",
    regulation: "",
    programme: "",
    department: "",
    semesterScope: "both",
    subjectCode: "",
    subjectTitle: "",
    lastUnit: "",
    explainedUnits: [],
    lastClause: "",
    academicYear: "",
    studyYear: "",
    turnUpdated,
  };
}

export function createEmptyConversationState(sessionId = ""): ConversationState {
  return {
    schemaVersion: "4.4.0",
    sessionId,
    turnCount: 0,
    activeContext: createEmptyActiveContext(0),
    conversationHistory: [],
    lastResultEntities: [],
    pendingClarification: null,
  };
}

export function nextUnitAfter(unitLabel: string, availableUnits: string[]): string | undefined {
  const pool = availableUnits.length > 0 ? availableUnits : UNIT_ORDER;
  if (!unitLabel) return pool[0];
  const idx = pool.findIndex((u) => u.toUpperCase() === unitLabel.toUpperCase());
  if (idx >= 0 && idx + 1 < pool.length) return pool[idx + 1];
  return undefined;
}

export function filterNegatedTokens(
  question: string,
  regs: string[],
  codes: Array<{ key: string; raw: string }>,
): { finalRegs: string[]; finalCodes: Array<{ key: string; raw: string }> } {
  const ql = question.toLowerCase();
  const filteredRegs = regs.filter(
    (r) =>
      !new RegExp(
        `\\b(?:not|never|don'?t\\s+(?:want|give|use)|avoid|except)\\s+(?:an?\\s+|the\\s+)?${r.toLowerCase()}\\b`,
        "i",
      ).test(ql),
  );
  const corrRegM = ql.match(
    /\b(?:actually(?:\s+only)?|wait[,\s]+(?:actually(?:\s+only)?)?|instead(?:\s+(?:show|give|use))?|change\s+to|switch\s+to)\s+(r\s*-?\s*\d{2})\b/i,
  );
  const finalRegs = corrRegM?.[1]
    ? [normalizeRegulation(corrRegM[1])]
    : filteredRegs.length > 0
      ? filteredRegs
      : regs;

  const finalCodes = codes.filter(
    (c) =>
      !new RegExp(
        `\\b(?:do\\s+not\\s+substitute|don'?t\\s+(?:substitute|give|return|use)|never\\s+substitute|not|except)\\s+(?:for\\s+|the\\s+)?${c.raw.toLowerCase()}\\b`,
        "i",
      ).test(ql),
  );
  return { finalRegs, finalCodes: finalCodes.length > 0 ? finalCodes : codes };
}

function detectProgrammeForContext(text: string): string {
  const q = text.toLowerCase();
  if (/\bm\.?\s?tech\b/.test(q)) return "MTECH";
  if (/\bmba\b/.test(q)) return "MBA";
  if (/\bmca\b/.test(q)) return "MCA";
  if (/\bbba\b/.test(q)) return "BBA";
  if (/\bb\.?\s?tech\b|\bug\b|\bundergraduate\b/.test(q)) return "BTECH";
  return "";
}

function detectBranchForContext(query: string): { branch: string; multiple: string[] } {
  let masked = query.replace(
    /\b(give|show|tell|get|find|send|fetch|list|bring|help|let|meant)\s+me\b/gi,
    "$1 __",
  );
  const matched: string[] = [];
  const checks: Array<[string, RegExp]> = [
    ["CSBS", /\bcsbs\b|computer science (?:and|&) business(?: systems)?/i],
    ["CSD", /\bcsd\b|cse\s*\(\s*data science\s*\)/i],
    [
      "CSM",
      /\bcsm\b|\baiml\b|ai\s*(?:and|&)\s*ml\b|artificial intelligence (?:and|&) machine learning/i,
    ],
    ["CSO", /\bcso\b|cse\s*\(\s*iot\s*\)|internet of things/i],
    ["AIDS", /\baids\b|\bai\s*(?:and|&)\s*ds\b|artificial intelligence (?:and|&) data science/i],
    ["QTC", /\bqtc\b|quantum computing/i],
    ["CSE", /\bcse\b|computer science(?: (?:and|&) engineering)?/i],
    ["CHEMICAL", /\bchemical\b|\bchem\b|\bche\b/i],
    ["ECE", /\bece\b|electronics (?:and|&) communication/i],
    ["EEE", /\beee\b|electrical (?:and|&) electronics/i],
    ["MCA", /\bmca\b|computer applications/i],
    ["MBA", /\bmba\b/i],
    ["BBA", /\bbba\b/i],
    [
      "ME",
      /\bmech(?:anical)?\b|\b(?:r\s*-?\s*\d{2}\s+)me\b|\b(?:for|in|of|branch|dept|department|instead|actually|to)\s+me\b|\bME\b|\bme\b(?=\s+(?:sem|semester|semister|branch|dept|department|[1-4]-[12]|\d(?:st|nd|rd|th)?\s+(?:sem|semester|year)))/i,
    ],
    [
      "CE",
      /\bcivil\b|\b(?:r\s*-?\s*\d{2}\s+)ce\b|\b(?:for|in|of|branch|dept|department|instead|actually|to)\s+ce\b|\bCE\b|\bce\b(?=\s+(?:sem|semester|semister|branch|dept|department|[1-4]-[12]|\d(?:st|nd|rd|th)?\s+(?:sem|semester|year)))/i,
    ],
    [
      "IT",
      /\binformation technology\b|\b(?:r\s*-?\s*\d{2}\s+)it\b|\b(?:for|in|of|branch|dept|department|instead|actually|to)\s+IT\b|\bIT\b|\bit\b(?=\s+(?:sem|semester|semister|branch|dept|department|[1-4]-[12]|\d(?:st|nd|rd|th)?\s+(?:sem|semester|year)))/,
    ],
    [
      "AI",
      /\bartificial intelligence\b|\b(?:r\s*-?\s*\d{2}\s+)ai\b|\b(?:for|in|of|branch|dept|department|instead|actually|to)\s+ai\b|\bAI\b|\bai\b(?=\s+(?:sem|semester|semister|branch|dept|department|[1-4]-[12]|\d(?:st|nd|rd|th)?\s+(?:sem|semester|year)))/i,
    ],
  ];
  for (const [dept, rx] of checks) {
    if (rx.test(masked)) {
      matched.push(dept);
      masked = masked.replace(new RegExp(rx.source, rx.flags.includes("i") ? "gi" : "g"), " ");
    }
  }
  if (matched.length === 0 && /\bcs\b/i.test(masked) && !/\bcs\s*\d{3}\b/i.test(masked)) {
    matched.push("CSE");
  }
  if (matched.length === 0) {
    const std = detectBranch(masked);
    if (std && std !== "INSTITUTIONAL") matched.push(std);
  }
  return { branch: matched.length === 1 && matched[0] ? matched[0] : "", multiple: matched };
}

function expandSlashCodeKey(code: string): string {
  const raw = code.includes("/") ? code.replace(/^([A-Z]+)\/.*?(\d{2,3}[A-Z]?)$/, "$1$2") : code;
  return normalizeSubjectCode(raw);
}

export function parseSemesterResultEntitiesFromAnswer(text: string): {
  reg: string;
  prog: string;
  dept: string;
  sem: number;
  scope: "both" | "labs" | "theory_only";
  entities: ResultEntity[];
} | null {
  const lines = text.split("\n");
  const firstLine = (lines[0] ?? "").trim();
  const hm = firstLine.match(
    /^(R\d{2})\s+[—–-]\s+(?:(M\.Tech|BBA|MBA|MCA)\s+)?([A-Z]+)\s+[—–-]\s+Semester\s+([1-8])$/i,
  );
  if (!hm?.[1] || !hm[3] || !hm[4]) return null;
  const reg = hm[1].toUpperCase();
  const progRaw = (hm[2] ?? "").toUpperCase();
  const prog = progRaw === "M.TECH" ? "MTECH" : progRaw || (reg === "R25" ? "MTECH" : "BTECH");
  const dept = hm[3].toUpperCase();
  const sem = Number(hm[4]);

  let hasTheory = false;
  let hasLab = false;
  let curSec: "theory" | "lab" = "theory";
  const entities: ResultEntity[] = [];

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
      const cells = ln
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim());
      if (
        cells.length >= 2 &&
        cells[0] &&
        cells[1] &&
        !/^code$/i.test(cells[0]) &&
        !/^[-:]+$/.test(cells[0])
      ) {
        const code = cells[0] === "—" ? "" : cells[0].toUpperCase();
        const title = cells[1].slice(0, 120);
        const ltp = cells[2] && cells[2] !== "—" ? cells[2] : undefined;
        const credits = cells[3] && cells[3] !== "—" ? cells[3] : undefined;
        entities.push({
          index: entities.length,
          section: curSec,
          kind: "semester_course",
          id: `SEM-${reg}-${prog}-${dept}-S${sem}-${code || `ROW${entities.length + 1}`}`,
          reg,
          prog,
          dept,
          sem,
          code,
          title,
          docType: curSec === "lab" ? "Lab Syllabus" : "Syllabus",
          ...(ltp ? { ltp } : {}),
          ...(credits ? { credits } : {}),
        });
      }
      continue;
    }
    const bm = ln.match(/^-\s*([A-Z0-9/]+)\s+[—–-]\s+(.+)$/);
    if (bm?.[1] && bm[2]) {
      const code = bm[1].toUpperCase();
      entities.push({
        index: entities.length,
        section: curSec,
        kind: "semester_course",
        id: `SEM-${reg}-${prog}-${dept}-S${sem}-${code}`,
        reg,
        prog,
        dept,
        sem,
        code,
        title: bm[2].trim().slice(0, 120),
        docType: curSec === "lab" ? "Lab Syllabus" : "Syllabus",
      });
    }
  }

  const scope = hasTheory && hasLab ? "both" : hasLab ? "labs" : "theory_only";
  return { reg, prog, dept, sem, scope, entities: entities.slice(0, MAX_RESULT_ENTITIES) };
}

function buildCompactSummaryArchive(ctx: ActiveContext, turnCount: number): string {
  const parts: string[] = [`Turn ${turnCount}`, `domain=${ctx.domain}`];
  if (ctx.regulation) parts.push(`reg=${ctx.regulation}`);
  if (ctx.programme) parts.push(`prog=${ctx.programme}`);
  if (ctx.department) parts.push(`dept=${ctx.department}`);
  if (ctx.semesterNumber !== undefined) parts.push(`sem=${ctx.semesterNumber}`);
  if (ctx.subjectCode) parts.push(`subj=${ctx.subjectCode}`);
  if (ctx.lastUnit) parts.push(`unit=${ctx.lastUnit}`);
  if (ctx.lastClause) parts.push(`clause=${ctx.lastClause}`);
  return scrubPotentialPii(parts.join(" | ")).slice(0, MAX_SUMMARY_ARCHIVE_CHARS);
}

function compactEntity(e: ResultEntity, idx: number): ResultEntity {
  const safePdf = e.pdfUrl ? safeExternalUrl(e.pdfUrl) : "";
  const safeSrc = e.sourcePage ? safeExternalUrl(e.sourcePage) : "";
  return {
    index: idx,
    ...(e.section ? { section: e.section } : {}),
    kind: e.kind,
    id: String(e.id ?? "").slice(0, 64),
    reg: String(e.reg ?? "").slice(0, 16),
    prog: String(e.prog ?? "").slice(0, 16),
    dept: String(e.dept ?? "").slice(0, 24),
    ...(e.sem !== undefined ? { sem: e.sem } : {}),
    code: String(e.code ?? "").slice(0, 24),
    title: scrubPotentialPii(String(e.title ?? "")).slice(0, 120),
    docType: String(e.docType ?? "").slice(0, 48),
    ...(e.ltp ? { ltp: e.ltp.slice(0, 24) } : {}),
    ...(e.credits ? { credits: e.credits.slice(0, 16) } : {}),
    ...(safePdf ? { pdfUrl: safePdf.slice(0, 240) } : {}),
    ...(safeSrc ? { sourcePage: safeSrc.slice(0, 240) } : {}),
    ...(e.clause ? { clause: e.clause.slice(0, 32) } : {}),
  };
}

function isUnrelatedKbOrGlobalTurn(text: string): boolean {
  if (UNRELATED_ASSISTANT_RE.test(text)) return true;
  if (/KB-|Official (?:Admission|Hostel|Transport|Facilities|Campus)/i.test(text)) return true;
  if (
    /\b(hostel|bus routes?|convener quota|ap eapcet|ecet|chowdavaram|campus map|tuition fee|placement)\b/i.test(
      text,
    ) &&
    !/\bsyllabus\b/i.test(text)
  ) {
    return true;
  }
  return false;
}

export function reconstructStateFromHistory(history: TurnMsg[], sessionId = ""): ConversationState {
  const state = createEmptyConversationState(sessionId);
  if (!Array.isArray(history) || history.length === 0) return state;

  let active = createEmptyActiveContext(0);
  let entities: ResultEntity[] = [];
  let pending: PendingClarification | null = null;
  const compactHist: CompactTurnMeta[] = [];
  let turnNum = 0;
  let lastMatchedAssistant = false;

  for (let i = 0; i < history.length; i++) {
    const turn = history[i];
    if (!turn || !turn.text) continue;
    const text = turn.text.trim();

    if (turn.role === "user") {
      turnNum++;
      const parsedUser = parseStructuredIntent(text);
      if (parsedUser.resetRequested) {
        active = createEmptyActiveContext(turnNum);
        entities = [];
        pending = null;
        compactHist.push({ turn: turnNum, role: "user", domain: "none" });
        continue;
      }
      compactHist.push({
        turn: turnNum,
        role: "user",
        domain: parsedUser.contextDomainHint ?? active.domain,
      });
      continue;
    }

    // Assistant turn
    const curTurn = Math.max(1, turnNum);

    // 0) Explicit reset confirmation from server (honors reset: true even when user text had no reset phrase!)
    if (/^Conversation context has been reset\b/i.test(text)) {
      active = createEmptyActiveContext(curTurn);
      entities = [];
      pending = null;
      compactHist.push({ turn: curTurn, role: "assistant", domain: "none" });
      lastMatchedAssistant = true;
      continue;
    }

    // 0.5) Mini academic QA is transparent — keep activeContext, lastResultEntities, and pendingClarification intact!
    if (MINI_QA_PREFIX_RE.test(text)) {
      compactHist.push({ turn: curTurn, role: "assistant", domain: active.domain });
      lastMatchedAssistant = true;
      continue;
    }

    // 1) Semester catalogue turn
    const semParsed = parseSemesterResultEntitiesFromAnswer(text);
    if (semParsed) {
      active = {
        ...createEmptyActiveContext(curTurn),
        domain: "semester_catalogue",
        regulation: semParsed.reg,
        programme: semParsed.prog,
        department: semParsed.dept,
        semesterNumber: semParsed.sem,
        semesterScope: semParsed.scope,
      };
      entities = semParsed.entities;
      pending = null;
      compactHist.push({
        turn: curTurn,
        role: "assistant",
        domain: "semester_catalogue",
        ...(entities.length > 0 ? { entityIds: entities.slice(0, 5).map((e) => e.id) } : {}),
      });
      lastMatchedAssistant = true;
      continue;
    }

    // 2) Delivered individual subject / syllabus turn
    const idMatch = text.match(
      /Identifiers:\s*(R\d{2})\s*·\s*([A-Z]+)\s*·\s*([A-Z0-9/]+)\b([^\n]*)/,
    );
    if (idMatch?.[1] && idMatch[2] && idMatch[3]) {
      const reg = idMatch[1].toUpperCase();
      const dept = idMatch[2].toUpperCase();
      const code = idMatch[3].toUpperCase();
      const restId = idMatch[4] ?? "";
      const semInId = restId.match(/Semester\s+([1-8])/i);
      const isLab = /Lab\s+Syllabus/i.test(restId);
      const sameSubject =
        active.regulation === reg &&
        normalizeSubjectCode(active.subjectCode) === normalizeSubjectCode(code);

      const unitHdr = text.match(/\b(UNIT\s+(?:IV|III|II|I|V|VI))\s+[—–-]\s+/i);
      const newUnit = unitHdr?.[1] ? unitHdr[1].toUpperCase().replace(/\s+/g, " ") : "";
      const explainedUnits = sameSubject ? active.explainedUnits.slice() : [];
      if (newUnit && !explainedUnits.includes(newUnit)) explainedUnits.push(newUnit);

      const firstLine = (text.split("\n")[0] ?? "").trim();
      const titleClean = firstLine
        .replace(/^(?:📄|📘)\s*/, "")
        .replace(
          new RegExp(`^${code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[—–-]\\s*`, "i"),
          "",
        )
        .replace(/\s*\([^)]*\)\s*$/, "")
        .trim()
        .slice(0, 120);

      const pdfM = text.match(
        /(?:Direct Official PDF|Official PDF URL|Direct PDF link):\s*(https:\/\/\S+)/i,
      );
      const pdfUrl = pdfM?.[1] ? safeExternalUrl(pdfM[1]) : "";
      const ltpM = text.match(/Periods\/Week\s*\(L\/T\/P\):\s*([^\n·]+)/i);
      const credM = text.match(/Credits:\s*([^\n·]+)/i);

      const prevSemEntitiesKeep =
        entities.some((e) => e.kind === "semester_course") &&
        entities.some((e) => expandSlashCodeKey(e.code) === normalizeSubjectCode(code));

      if (!prevSemEntitiesKeep) {
        entities = [
          {
            index: 0,
            section: isLab ? "lab" : "theory",
            kind: "subject_doc",
            id: `${reg}-${dept}-${code}`,
            reg,
            prog: active.programme || (reg === "R25" ? "MTECH" : "BTECH"),
            dept,
            ...(semInId?.[1]
              ? { sem: Number(semInId[1]) }
              : active.semesterNumber !== undefined
                ? { sem: active.semesterNumber }
                : {}),
            code,
            title: titleClean || code,
            docType: isLab ? "Lab Syllabus" : "Syllabus",
            ...(ltpM?.[1] ? { ltp: ltpM[1].trim() } : {}),
            ...(credM?.[1] ? { credits: credM[1].trim() } : {}),
            ...(pdfUrl ? { pdfUrl } : {}),
          },
        ];
      }

      active = {
        ...createEmptyActiveContext(curTurn),
        domain: "subject",
        regulation: reg,
        programme: active.programme || (reg === "R25" ? "MTECH" : "BTECH"),
        department: dept,
        ...(semInId?.[1]
          ? { semesterNumber: Number(semInId[1]) }
          : prevSemEntitiesKeep && active.semesterNumber !== undefined
            ? { semesterNumber: active.semesterNumber }
            : {}),
        subjectCode: code,
        subjectTitle: titleClean || (sameSubject ? active.subjectTitle : code),
        subjectSection: isLab ? "lab" : "theory",
        lastUnit: newUnit || (sameSubject ? active.lastUnit : ""),
        explainedUnits: UNIT_ORDER.filter((u) => explainedUnits.includes(u)),
      };
      pending = null;
      compactHist.push({
        turn: curTurn,
        role: "assistant",
        domain: "subject",
        entityIds: [`${reg}-${dept}-${code}`],
      });
      lastMatchedAssistant = true;
      continue;
    }

    // 3) Delivered regulation booklet / clause turn
    const regOnlyMatch = text.match(
      /Identifiers:\s*(R\d{2})\s*·\s*(BTECH|BBA|MTECH|MCA|MBA)\s*·\s*Regulation/i,
    );
    if (regOnlyMatch?.[1]) {
      const reg = regOnlyMatch[1].toUpperCase();
      const prog = (regOnlyMatch[2] ?? "").toUpperCase();
      const clauseMatches = Array.from(
        text.matchAll(/Clause\s+([0-9]+(?:\.[0-9]+)?(?:\([a-z0-9]+\))?)\s*:\s*([^\n]+)/gi),
      );
      const lastClause = clauseMatches[0]?.[1] ?? "";
      entities =
        clauseMatches.length > 0
          ? clauseMatches.slice(0, 5).map((cm, idx) => ({
              index: idx,
              kind: "regulation_clause" as const,
              id: `REG-${reg}-${prog}-CL-${cm[1] ?? idx}`,
              reg,
              prog,
              dept: "INSTITUTIONAL",
              code: "",
              title: `Clause ${cm[1] ?? ""}: ${(cm[2] ?? "").slice(0, 95)}`,
              docType: "Regulation",
              clause: cm[1] ?? "",
            }))
          : [
              {
                index: 0,
                kind: "regulation_booklet",
                id: `REG-${reg}-${prog}`,
                reg,
                prog,
                dept: "INSTITUTIONAL",
                code: "",
                title: `${reg} ${prog} Academic Regulations`,
                docType: "Regulation",
              },
            ];
      active = {
        ...createEmptyActiveContext(curTurn),
        domain: "regulation",
        regulation: reg,
        programme: prog,
        lastClause,
      };
      pending = null;
      compactHist.push({ turn: curTurn, role: "assistant", domain: "regulation" });
      lastMatchedAssistant = true;
      continue;
    }

    // 4) Delivered academic calendar turn
    const calMatch = text.match(
      /Official Academic Calendar\s+(20\d{2}-\d{2}):\s*(R\d{2})\s+([A-Za-z]+)\s+((?:I|II|III|IV)\s+Year)\s*\((Odd|Even)/i,
    );
    if (calMatch?.[1] && calMatch[2]) {
      const ay = calMatch[1];
      const reg = calMatch[2].toUpperCase();
      const prog = (calMatch[3] ?? "").toUpperCase();
      const studyYear = calMatch[4] ?? "";
      const semType = calMatch[5]?.toLowerCase() === "even" ? ("Even" as const) : ("Odd" as const);
      active = {
        ...createEmptyActiveContext(curTurn),
        domain: "academic_calendar",
        academicYear: ay,
        regulation: reg,
        programme: prog,
        studyYear,
        semesterType: semType,
      };
      entities = [
        {
          index: 0,
          kind: "calendar_row",
          id: `CAL-${ay}-${reg}-${prog}-${semType}`,
          reg,
          prog,
          dept: "INSTITUTIONAL",
          code: "",
          title: `${ay} ${reg} ${prog} ${studyYear} (${semType})`,
          docType: "Academic Calendar",
        },
      ];
      pending = null;
      compactHist.push({ turn: curTurn, role: "assistant", domain: "academic_calendar" });
      lastMatchedAssistant = true;
      continue;
    }

    // 5) Pending clarification for missing regulation on a specific subject code
    const pendReg = text.match(/^Which regulation do you need for ([A-Z0-9/]+)\b/i);
    if (pendReg?.[1]) {
      const pendCode = pendReg[1].toUpperCase();
      const prevUser = history[i - 1];
      let pSection: "lab" | "theory" | undefined;
      if (prevUser?.role === "user") {
        if (/\b(lab|labs|laboratory|practical|practicals|experiments?)\b/i.test(prevUser.text)) {
          pSection = "lab";
        } else if (/\btheory\b/i.test(prevUser.text)) {
          pSection = "theory";
        }
      }
      pending = {
        kind: "missing_regulation",
        originalIntent: "course_lookup",
        partialContext: {
          domain: "subject",
          subjectCode: pendCode,
          ...(pSection ? { subjectSection: pSection } : {}),
        },
        missingFields: ["regulation"],
        pendingCode: pendCode,
        askedAtTurn: curTurn,
      };
      active = {
        ...createEmptyActiveContext(curTurn),
        domain: "subject",
        subjectCode: pendCode,
        ...(pSection ? { subjectSection: pSection } : {}),
      };
      entities = [];
      compactHist.push({ turn: curTurn, role: "assistant", domain: "subject" });
      lastMatchedAssistant = true;
      continue;
    }

    // 5.5) Pending clarification for regulation QA
    if (/^Which regulation do you need\?\s*Rules such as/i.test(text)) {
      pending = {
        kind: "missing_regulation",
        originalIntent: "regulation_qa",
        partialContext: { domain: "regulation" },
        missingFields: ["regulation"],
        askedAtTurn: curTurn,
      };
      active = { ...createEmptyActiveContext(curTurn), domain: "regulation" };
      entities = [];
      compactHist.push({ turn: curTurn, role: "assistant", domain: "regulation" });
      lastMatchedAssistant = true;
      continue;
    }

    // 6) Pending clarification for missing parameter(s) on a semester catalogue query
    if (/^Please specify the (?:regulation|department|semester)/i.test(text)) {
      const prevUser = history[i - 1];
      let pReg = active.regulation;
      let pDept = active.department;
      let pSem = active.semesterNumber;
      let pProg = active.programme;
      if (prevUser?.role === "user") {
        const up = parseStructuredIntent(prevUser.text);
        pReg = normalizeRegulation(prevUser.text) || pReg;
        pDept = detectBranchForContext(prevUser.text).branch || pDept;
        pSem = up.semesterNumber ?? pSem;
        pProg = detectProgrammeForContext(prevUser.text) || pProg;
      }
      const missingFields: PendingClarification["missingFields"] = [];
      if (!pReg) missingFields.push("regulation");
      if (!pDept) missingFields.push("department");
      if (pSem === undefined) missingFields.push("semester");
      pending = {
        kind: "missing_semester_params",
        originalIntent: "semester_catalogue",
        partialContext: {
          domain: "semester_catalogue",
          regulation: pReg,
          department: pDept,
          programme: pProg,
          ...(pSem !== undefined ? { semesterNumber: pSem } : {}),
        },
        missingFields,
        askedAtTurn: curTurn,
      };
      active = {
        ...createEmptyActiveContext(curTurn),
        domain: "semester_catalogue",
        regulation: pReg,
        department: pDept,
        programme: pProg,
        ...(pSem !== undefined ? { semesterNumber: pSem } : {}),
      };
      entities = [];
      compactHist.push({ turn: curTurn, role: "assistant", domain: "semester_catalogue" });
      lastMatchedAssistant = true;
      continue;
    }

    // 7) Unavailable semester still preserves semester coordinates for immediate correction ("What about R24?")
    const unavailSem = text.match(
      /^Verified\s+(R\d{2})\s+(?:(M\.Tech)\s+)?([A-Z]+)\s+Semester\s+([1-8])\s+catalogue information is currently unavailable/i,
    );
    if (unavailSem?.[1] && unavailSem[3] && unavailSem[4]) {
      active = {
        ...createEmptyActiveContext(curTurn),
        domain: "semester_catalogue",
        regulation: unavailSem[1].toUpperCase(),
        programme: unavailSem[2] ? "MTECH" : "",
        department: unavailSem[3].toUpperCase(),
        semesterNumber: Number(unavailSem[4]),
        semesterScope: "both",
      };
      entities = [];
      pending = null;
      compactHist.push({ turn: curTurn, role: "assistant", domain: "semester_catalogue" });
      lastMatchedAssistant = true;
      continue;
    }

    // 8) Calculator response
    if (/Estimate only\s*[—–-]\s*not an official/i.test(text)) {
      active = { ...createEmptyActiveContext(curTurn), domain: "calculator" };
      entities = [];
      pending = null;
      compactHist.push({ turn: curTurn, role: "assistant", domain: "calculator" });
      lastMatchedAssistant = true;
      continue;
    }

    // 9) Exam timetables / Notices
    if (/^🗓️\s*Official Examination|^📢\s*Official Examination/i.test(text)) {
      active = { ...createEmptyActiveContext(curTurn), domain: "exam_timetable" };
      entities = [];
      pending = null;
      compactHist.push({ turn: curTurn, role: "assistant", domain: "exam_timetable" });
      lastMatchedAssistant = true;
      continue;
    }
    if (/^📢\s*Official RVRJC/i.test(text)) {
      active = { ...createEmptyActiveContext(curTurn), domain: "notices" };
      entities = [];
      pending = null;
      compactHist.push({ turn: curTurn, role: "assistant", domain: "notices" });
      lastMatchedAssistant = true;
      continue;
    }

    // 9.5) Fast-path capability / greeting / casual chat replies (preserves topic for follow-ups like "And apart from that?")
    if (CAPABILITY_REPLY_RE.test(text)) {
      active = {
        ...createEmptyActiveContext(curTurn),
        domain: "general_conversation",
        generalTopic: "RIVA capabilities",
      };
      entities = [];
      pending = null;
      compactHist.push({ turn: curTurn, role: "assistant", domain: "general_conversation" });
      lastMatchedAssistant = true;
      continue;
    }
    if (GREETING_OR_CHAT_REPLY_RE.test(text)) {
      active = {
        ...createEmptyActiveContext(curTurn),
        domain: "general_conversation",
        ...(active.domain === "general_conversation" && active.generalTopic
          ? { generalTopic: active.generalTopic }
          : {}),
      };
      entities = [];
      pending = null;
      compactHist.push({ turn: curTurn, role: "assistant", domain: "general_conversation" });
      lastMatchedAssistant = true;
      continue;
    }

    // 10) Unrelated institutional / stats / small-talk / abstention -> hard clear stale academic context!
    if (isUnrelatedKbOrGlobalTurn(text)) {
      const domain: ContextDomain = /^📊/.test(text) ? "stats" : "institutional_info";
      active = { ...createEmptyActiveContext(curTurn), domain };
      entities = [];
      pending = null;
      compactHist.push({ turn: curTurn, role: "assistant", domain });
      lastMatchedAssistant = true;
      continue;
    }

    compactHist.push({ turn: curTurn, role: "assistant", domain: active.domain });
  }

  // Fallback: only if NO substantive assistant turn existed, inspect user turns for explicit reg + single code
  if (!lastMatchedAssistant) {
    for (let i = history.length - 1; i >= 0; i--) {
      const turn = history[i];
      if (!turn || turn.role !== "user") continue;
      const r = normalizeRegulation(turn.text);
      const cs = extractSubjectCodes(turn.text);
      if (r && cs.length === 1 && cs[0]) {
        active = {
          ...createEmptyActiveContext(turnNum),
          domain: "subject",
          regulation: r,
          subjectCode: cs[0].raw,
        };
        break;
      }
    }
  }

  state.turnCount = turnNum;
  state.activeContext = active;
  state.conversationHistory = compactHist.slice(-MAX_COMPACT_HISTORY);
  state.lastResultEntities = entities.slice(0, MAX_RESULT_ENTITIES).map(compactEntity);
  state.pendingClarification = pending;
  state.summaryArchive = buildCompactSummaryArchive(active, turnNum);
  return state;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v && typeof v === "object" && !Array.isArray(v));
}

function normalizeHydratedState(raw: unknown, sessionId: string): ConversationState | null {
  if (!isPlainObject(raw)) return null;
  if (raw["schemaVersion"] !== "4.4.0") return null;
  const acRaw = raw["activeContext"];
  if (!isPlainObject(acRaw)) return null;

  const ac: ActiveContext = {
    domain: typeof acRaw["domain"] === "string" ? (acRaw["domain"] as ContextDomain) : "none",
    regulation: typeof acRaw["regulation"] === "string" ? acRaw["regulation"].slice(0, 16) : "",
    programme: typeof acRaw["programme"] === "string" ? acRaw["programme"].slice(0, 16) : "",
    department: typeof acRaw["department"] === "string" ? acRaw["department"].slice(0, 24) : "",
    ...(typeof acRaw["semesterNumber"] === "number"
      ? { semesterNumber: acRaw["semesterNumber"] }
      : {}),
    semesterScope:
      acRaw["semesterScope"] === "labs" || acRaw["semesterScope"] === "theory_only"
        ? acRaw["semesterScope"]
        : "both",
    subjectCode: typeof acRaw["subjectCode"] === "string" ? acRaw["subjectCode"].slice(0, 24) : "",
    subjectTitle:
      typeof acRaw["subjectTitle"] === "string"
        ? scrubPotentialPii(acRaw["subjectTitle"]).slice(0, 120)
        : "",
    ...(acRaw["subjectSection"] === "theory" || acRaw["subjectSection"] === "lab"
      ? { subjectSection: acRaw["subjectSection"] }
      : {}),
    lastUnit: typeof acRaw["lastUnit"] === "string" ? acRaw["lastUnit"].slice(0, 16) : "",
    explainedUnits: Array.isArray(acRaw["explainedUnits"])
      ? acRaw["explainedUnits"].filter((u): u is string => typeof u === "string").slice(0, 8)
      : [],
    lastClause: typeof acRaw["lastClause"] === "string" ? acRaw["lastClause"].slice(0, 32) : "",
    academicYear:
      typeof acRaw["academicYear"] === "string" ? acRaw["academicYear"].slice(0, 16) : "",
    ...(acRaw["semesterType"] === "Odd" || acRaw["semesterType"] === "Even"
      ? { semesterType: acRaw["semesterType"] }
      : {}),
    studyYear: typeof acRaw["studyYear"] === "string" ? acRaw["studyYear"].slice(0, 16) : "",
    ...(typeof acRaw["generalTopic"] === "string" && acRaw["generalTopic"].trim()
      ? { generalTopic: scrubPotentialPii(acRaw["generalTopic"]).slice(0, 80) }
      : {}),
    turnUpdated: typeof acRaw["turnUpdated"] === "number" ? acRaw["turnUpdated"] : 0,
  };

  const convHist: CompactTurnMeta[] = Array.isArray(raw["conversationHistory"])
    ? raw["conversationHistory"]
        .filter(isPlainObject)
        .slice(-MAX_COMPACT_HISTORY)
        .map((m) => ({
          turn: typeof m["turn"] === "number" ? m["turn"] : 0,
          role: m["role"] === "user" ? ("user" as const) : ("assistant" as const),
          domain: typeof m["domain"] === "string" ? (m["domain"] as ContextDomain) : "none",
          ...(Array.isArray(m["entityIds"])
            ? {
                entityIds: m["entityIds"]
                  .filter((x): x is string => typeof x === "string")
                  .slice(0, 5),
              }
            : {}),
        }))
    : [];

  const entities: ResultEntity[] = Array.isArray(raw["lastResultEntities"])
    ? raw["lastResultEntities"]
        .filter(isPlainObject)
        .slice(0, MAX_RESULT_ENTITIES)
        .map((e, idx) =>
          compactEntity(
            {
              index: typeof e["index"] === "number" ? e["index"] : idx,
              ...(e["section"] === "theory" || e["section"] === "lab"
                ? { section: e["section"] }
                : {}),
              kind: (typeof e["kind"] === "string" ? e["kind"] : "subject_doc") as ResultEntityKind,
              id: typeof e["id"] === "string" ? e["id"] : `E-${idx}`,
              reg: typeof e["reg"] === "string" ? e["reg"] : "",
              prog: typeof e["prog"] === "string" ? e["prog"] : "",
              dept: typeof e["dept"] === "string" ? e["dept"] : "",
              ...(typeof e["sem"] === "number" ? { sem: e["sem"] } : {}),
              code: typeof e["code"] === "string" ? e["code"] : "",
              title: typeof e["title"] === "string" ? e["title"] : "",
              docType: typeof e["docType"] === "string" ? e["docType"] : "",
              ...(typeof e["ltp"] === "string" ? { ltp: e["ltp"] } : {}),
              ...(typeof e["credits"] === "string" ? { credits: e["credits"] } : {}),
              ...(typeof e["pdfUrl"] === "string" ? { pdfUrl: e["pdfUrl"] } : {}),
              ...(typeof e["sourcePage"] === "string" ? { sourcePage: e["sourcePage"] } : {}),
              ...(typeof e["clause"] === "string" ? { clause: e["clause"] } : {}),
            },
            idx,
          ),
        )
    : [];

  let pending: PendingClarification | null = null;
  if (isPlainObject(raw["pendingClarification"])) {
    const pRaw = raw["pendingClarification"];
    const pCtxRaw = isPlainObject(pRaw["partialContext"]) ? pRaw["partialContext"] : {};
    const pCtx: Partial<ActiveContext> = {
      ...(typeof pCtxRaw["domain"] === "string"
        ? { domain: pCtxRaw["domain"] as ContextDomain }
        : {}),
      ...(typeof pCtxRaw["regulation"] === "string" ? { regulation: pCtxRaw["regulation"] } : {}),
      ...(typeof pCtxRaw["programme"] === "string" ? { programme: pCtxRaw["programme"] } : {}),
      ...(typeof pCtxRaw["department"] === "string" ? { department: pCtxRaw["department"] } : {}),
      ...(typeof pCtxRaw["semesterNumber"] === "number"
        ? { semesterNumber: pCtxRaw["semesterNumber"] }
        : {}),
      ...(typeof pCtxRaw["subjectCode"] === "string"
        ? { subjectCode: pCtxRaw["subjectCode"] }
        : {}),
      ...(pCtxRaw["subjectSection"] === "theory" || pCtxRaw["subjectSection"] === "lab"
        ? { subjectSection: pCtxRaw["subjectSection"] }
        : {}),
    };
    pending = {
      kind: (typeof pRaw["kind"] === "string"
        ? pRaw["kind"]
        : "missing_regulation") as PendingClarification["kind"],
      originalIntent: (typeof pRaw["originalIntent"] === "string"
        ? pRaw["originalIntent"]
        : "course_lookup") as HighLevelIntent,
      partialContext: pCtx,
      missingFields: Array.isArray(pRaw["missingFields"])
        ? (pRaw["missingFields"].filter(
            (x): x is string => typeof x === "string",
          ) as PendingClarification["missingFields"])
        : [],
      ...(typeof pRaw["pendingCode"] === "string" ? { pendingCode: pRaw["pendingCode"] } : {}),
      ...(Array.isArray(pRaw["candidates"])
        ? {
            candidates: pRaw["candidates"]
              .filter(isPlainObject)
              .slice(0, 6)
              .map((c) => ({
                label: String(c["label"] ?? "").slice(0, 80),
                value: String(c["value"] ?? "").slice(0, 80),
              })),
          }
        : {}),
      askedAtTurn: typeof pRaw["askedAtTurn"] === "number" ? pRaw["askedAtTurn"] : 0,
    };
  }

  const summary =
    typeof raw["summaryArchive"] === "string"
      ? scrubPotentialPii(raw["summaryArchive"]).slice(0, MAX_SUMMARY_ARCHIVE_CHARS)
      : undefined;

  return {
    schemaVersion: "4.4.0",
    sessionId,
    turnCount: typeof raw["turnCount"] === "number" ? raw["turnCount"] : 0,
    activeContext: ac,
    conversationHistory: convHist,
    lastResultEntities: entities,
    pendingClarification: pending,
    ...(summary ? { summaryArchive: summary } : {}),
  };
}

export function verifyOrRecoverState(opts: VerifyOrRecoverOptions): RecoveredStateResult {
  const effectiveSessionId = opts.sessionId ?? "";
  const parsedQ = parseStructuredIntent(opts.question);
  const nowMs = opts.nowMs ?? Date.now();

  if (opts.reset === true || parsedQ.resetRequested === true) {
    return {
      state: createEmptyConversationState(effectiveSessionId),
      source: "reset",
      envelopeVerified: false,
      resetApplied: true,
    };
  }

  if (opts.contextEnvelope !== undefined && opts.contextEnvelope !== null) {
    let rejectedReason = "invalid_envelope_shape";
    if (isPlainObject(opts.contextEnvelope)) {
      const env = opts.contextEnvelope;
      const v = env["v"];
      const sidHash = env["sidHash"];
      const exp = env["exp"];
      const sig = env["sig"];
      const rawState = env["state"];

      if (
        v === 1 &&
        typeof sidHash === "string" &&
        sidHash.length > 0 &&
        typeof exp === "number" &&
        Number.isFinite(exp) &&
        typeof sig === "string" &&
        /^[a-f0-9]{64}$/i.test(sig) &&
        isPlainObject(rawState)
      ) {
        if (exp <= nowMs) {
          rejectedReason = "envelope_expired";
        } else if (!effectiveSessionId || hashSessionId(effectiveSessionId) !== sidHash) {
          rejectedReason = "envelope_session_mismatch";
        } else {
          let sigOk = false;
          try {
            sigOk = verifyContextPayload(JSON.stringify(rawState), sig);
          } catch {
            sigOk = false;
          }
          if (!sigOk) {
            rejectedReason = "envelope_signature_invalid";
          } else {
            const hydrated = normalizeHydratedState(rawState, effectiveSessionId);
            if (hydrated) {
              return {
                state: hydrated,
                source: "envelope",
                envelopeVerified: true,
                resetApplied: false,
              };
            }
            rejectedReason = "envelope_state_malformed";
          }
        }
      }
    }

    // Untrusted/tampered/expired/wrong-session envelope MUST fall back cleanly to history without throwing!
    const fallback = reconstructStateFromHistory(opts.history, effectiveSessionId);
    return {
      state: fallback,
      source: opts.history.length > 0 ? "history" : "fresh",
      envelopeVerified: false,
      envelopeRejectedReason: rejectedReason,
      resetApplied: false,
    };
  }

  if (opts.history.length === 0) {
    return {
      state: createEmptyConversationState(effectiveSessionId),
      source: "fresh",
      envelopeVerified: false,
      resetApplied: false,
    };
  }

  return {
    state: reconstructStateFromHistory(opts.history, effectiveSessionId),
    source: "history",
    envelopeVerified: false,
    resetApplied: false,
  };
}

function mapIntentToDomain(intent: HighLevelIntent, fallback: ContextDomain): ContextDomain {
  switch (intent) {
    case "semester_catalogue":
      return "semester_catalogue";
    case "course_lookup":
    case "course_content_query":
    case "comparison":
      return "subject";
    case "regulation_qa":
      return "regulation";
    case "academic_calendar_query":
      return "academic_calendar";
    case "exam_timetable_query":
      return "exam_timetable";
    case "notice_query":
      return "notices";
    case "catalogue_stats":
      return "stats";
    case "calculator":
      return "calculator";
    case "institutional_info":
    case "navigation_help":
      return "institutional_info";
    case "out_of_domain":
      return "none";
    case "mini_academic_qa":
      return fallback;
  }
}

export function resolveTurnContext(
  state: ConversationState,
  question: string,
  nluAnalysis?: ParsedIntent,
): TurnResolution {
  const nlu = nluAnalysis ?? parseStructuredIntent(question);
  const prev = state.activeContext;
  const wordCount = question.trim().split(/\s+/).filter(Boolean).length;

  // 1. Explicit reset
  if (nlu.resetRequested) {
    const clean = createEmptyActiveContext(state.turnCount + 1);
    return {
      kind: "reset",
      nlu,
      effectiveContext: clean,
      resolvedRegulation: "",
      resolvedProgramme: "",
      resolvedDepartment: "",
      resolvedSemesterScope: "both",
      resolvedCodes: [],
      includeCredits: false,
      includePeriods: false,
      correctionsApplied: [],
      topicSwitched: true,
      preserveActiveContext: false,
      forceSemesterFollowup: false,
    };
  }

  // 2. Out-of-domain safe reset of stale academic subject/units
  if (nlu.intent === "out_of_domain") {
    const clean = createEmptyActiveContext(state.turnCount + 1);
    return {
      kind: "out_of_domain",
      nlu,
      effectiveContext: clean,
      resolvedRegulation: "",
      resolvedProgramme: "",
      resolvedDepartment: "",
      resolvedSemesterScope: "both",
      resolvedCodes: [],
      includeCredits: false,
      includePeriods: false,
      correctionsApplied: [],
      topicSwitched: true,
      preserveActiveContext: false,
      forceSemesterFollowup: false,
    };
  }

  const normQ = nlu.normalizedQuery ?? question;
  const rawRegs = extractAllRegulations(normQ);
  const rawCodes = extractSubjectCodes(normQ);
  const { finalRegs, finalCodes } = filterNegatedTokens(normQ, rawRegs, rawCodes);
  const corrections = nlu.corrections ?? [];

  let reg = finalRegs.length === 1 && finalRegs[0] ? finalRegs[0] : "";
  let codes = finalCodes;
  const branchInfo = detectBranchForContext(normQ);
  let dept = branchInfo.branch;
  let prog = detectProgrammeForContext(normQ);
  let semNum = nlu.semesterNumber ?? nlu.contextualSemOrdinal;

  // Apply explicit CorrectionCues when single tokens weren't already picked up
  for (const cue of corrections) {
    if (cue.reg && !reg) reg = cue.reg;
    if (cue.code && codes.length === 0) {
      codes = [{ key: normalizeSubjectCode(cue.code), raw: cue.code }];
    }
    if (cue.dept && !dept) dept = cue.dept;
    if (cue.sem !== undefined && semNum === undefined) semNum = cue.sem;
    if (cue.prog && !prog) prog = cue.prog;
  }

  // Check negated tokens against active context so rejected identifiers are NEVER re-inherited!
  const rejectedActiveReg = corrections.some(
    (c) => c.negatedRegs?.includes(prev.regulation) && !c.reg,
  );
  const rejectedActiveDept = corrections.some(
    (c) => c.negatedDepts?.includes(prev.department) && !c.dept,
  );
  const rejectedActiveCode = corrections.some(
    (c) =>
      c.negatedCodes?.some(
        (nc) => normalizeSubjectCode(nc) === normalizeSubjectCode(prev.subjectCode),
      ) && !c.code,
  );

  // 3. CRITICAL Collision Guard: source_attribution ("Which official document did you use for those answers?")
  //    MUST run BEFORE plural "those" pronoun expansion!
  if (nlu.unitFollowupMode === "source_attribution" && codes.length === 0) {
    if (prev.domain === "subject" && prev.subjectCode && prev.regulation && !rejectedActiveCode) {
      return {
        kind: "subject_followup",
        nlu,
        effectiveContext: { ...prev, turnUpdated: state.turnCount + 1 },
        resolvedRegulation: reg || (rejectedActiveReg ? "" : prev.regulation),
        resolvedProgramme: prog || prev.programme,
        resolvedDepartment: dept || (rejectedActiveDept ? "" : prev.department),
        ...(prev.semesterNumber !== undefined
          ? { resolvedSemesterNumber: prev.semesterNumber }
          : {}),
        resolvedSemesterScope: prev.semesterScope,
        resolvedCodes: [{ key: normalizeSubjectCode(prev.subjectCode), raw: prev.subjectCode }],
        ...(state.lastResultEntities[0] ? { resolvedEntity: state.lastResultEntities[0] } : {}),
        targetField: nlu.subjectField,
        includeCredits: Boolean(nlu.includeCredits),
        includePeriods: Boolean(nlu.includePeriods),
        correctionsApplied: corrections,
        topicSwitched: false,
        preserveActiveContext: false,
        forceSemesterFollowup: false,
      };
    }
    if (prev.domain === "regulation" && prev.regulation) {
      return {
        kind: "regulation_followup",
        nlu,
        effectiveContext: { ...prev, turnUpdated: state.turnCount + 1 },
        resolvedRegulation: reg || prev.regulation,
        resolvedProgramme: prog || prev.programme,
        resolvedDepartment: dept || prev.department,
        resolvedSemesterScope: "both",
        resolvedCodes: [],
        ...(state.lastResultEntities[0] ? { resolvedEntity: state.lastResultEntities[0] } : {}),
        includeCredits: false,
        includePeriods: false,
        correctionsApplied: corrections,
        topicSwitched: false,
        preserveActiveContext: false,
        forceSemesterFollowup: false,
      };
    }
    return {
      kind: "source_attribution_no_doc",
      nlu,
      effectiveContext: { ...prev },
      resolvedRegulation: "",
      resolvedProgramme: "",
      resolvedDepartment: "",
      resolvedSemesterScope: "both",
      resolvedCodes: [],
      includeCredits: false,
      includePeriods: false,
      correctionsApplied: [],
      topicSwitched: false,
      preserveActiveContext: true,
      forceSemesterFollowup: false,
      errorReason: "no_active_document_for_attribution",
      clarificationMessage:
        'Please ask about a specific official document or subject first (e.g. "R24 CS223 syllabus"), and I\'ll cite the exact PDF and document ID.',
      errorMessage:
        'There is no active document in this conversation yet. Ask for a specific regulation and subject first (e.g. "R24 CS223 syllabus"), and I\'ll cite the exact official PDF, document ID, and source page.',
    };
  }

  // 4. Identify explicit unrelated / institutional / stats / calendar / exam / notice / calculator topics
  const hasExplicitInstitutionalTopicWord =
    /\b(fee|fees|tuition|hostel|bus|transport|admission|placement|campus\s+map|results?|library|scholarship|exam\s+branch|portal|contact)\b/i.test(
      question,
    );
  const isUnrelatedToAcademicFollowup =
    nlu.intent === "catalogue_stats" ||
    nlu.intent === "navigation_help" ||
    nlu.intent === "academic_calendar_query" ||
    nlu.intent === "exam_timetable_query" ||
    nlu.intent === "notice_query" ||
    nlu.intent === "calculator" ||
    (nlu.intent === "institutional_info" && hasExplicitInstitutionalTopicWord);

  // 5. Transparent Mini Academic QA (preserves activeContext & lastResultEntities intact!)
  const asksActiveSubjectAttr =
    prev.domain === "subject" &&
    Boolean(prev.subjectCode) &&
    (/\b(?:the|its|this|that)\s+(?:credits?|periods?|l\s*[/-]\s*t\s*[/-]\s*p|ltp)\b/i.test(
      question,
    ) ||
      Boolean(nlu.singularReference));

  const isBareAttrOnActiveSubject =
    prev.domain === "subject" &&
    Boolean(prev.subjectCode) &&
    codes.length === 0 &&
    nlu.intent !== "mini_academic_qa" &&
    nlu.subjectField !== undefined &&
    ["credits", "periods", "credits_and_periods", "semester", "branch", "title", "pdf"].includes(
      nlu.subjectField,
    );

  if (nlu.intent === "mini_academic_qa" && codes.length === 0 && !asksActiveSubjectAttr) {
    return {
      kind: "mini_qa_transparent",
      nlu,
      effectiveContext: prev,
      resolvedRegulation: "",
      resolvedProgramme: "",
      resolvedDepartment: "",
      resolvedSemesterScope: prev.semesterScope,
      resolvedCodes: [],
      includeCredits: Boolean(nlu.includeCredits),
      includePeriods: Boolean(nlu.includePeriods),
      correctionsApplied: [],
      topicSwitched: false,
      preserveActiveContext: true,
      forceSemesterFollowup: false,
    };
  }

  // 6. Topic switching (hard clear of stale subjectCode, units, clause, pendingClarification)
  if (isUnrelatedToAcademicFollowup && codes.length === 0) {
    const newDomain = mapIntentToDomain(nlu.intent, prev.domain);
    const isCalendarContinuation =
      nlu.intent === "academic_calendar_query" && prev.domain === "academic_calendar";
    const effReg = reg || (isCalendarContinuation ? prev.regulation : "");
    const effProg =
      prog ||
      nlu.calendarProgramme?.toUpperCase() ||
      (isCalendarContinuation ? prev.programme : "");
    const effAy = nlu.academicYear || (isCalendarContinuation ? prev.academicYear : "");
    const effSemType = nlu.semesterType || (isCalendarContinuation ? prev.semesterType : undefined);
    const effStudyYear = nlu.studyYear || (isCalendarContinuation ? prev.studyYear : "");

    const switchedCtx: ActiveContext = {
      ...createEmptyActiveContext(state.turnCount + 1),
      domain: newDomain,
      regulation: effReg,
      programme: effProg,
      department: dept,
      academicYear: effAy,
      ...(effSemType ? { semesterType: effSemType } : {}),
      studyYear: effStudyYear,
    };
    return {
      kind: isCalendarContinuation ? "calendar_followup" : "topic_switched",
      nlu,
      effectiveContext: switchedCtx,
      resolvedRegulation: effReg,
      resolvedProgramme: effProg,
      resolvedDepartment: dept,
      resolvedSemesterScope: "both",
      resolvedCodes: [],
      includeCredits: Boolean(nlu.includeCredits),
      includePeriods: Boolean(nlu.includePeriods),
      correctionsApplied: corrections,
      topicSwitched: !isCalendarContinuation,
      preserveActiveContext: false,
      forceSemesterFollowup: false,
    };
  }

  // 7. Pending clarification resolution (never re-asks already established identifiers!)
  if (state.pendingClarification && codes.length === 0) {
    const pend = state.pendingClarification;
    if (
      pend.kind === "missing_regulation" &&
      pend.pendingCode &&
      reg &&
      nlu.intent !== "semester_catalogue"
    ) {
      const resolvedCodes = [
        { key: normalizeSubjectCode(pend.pendingCode), raw: pend.pendingCode },
      ];
      const effDept = dept || pend.partialContext.department || prev.department;
      const effProg = prog || pend.partialContext.programme || prev.programme;
      const effSection = pend.partialContext.subjectSection;
      return {
        kind: "clarification_resolved",
        nlu,
        effectiveContext: {
          ...createEmptyActiveContext(state.turnCount + 1),
          domain: "subject",
          regulation: reg,
          programme: effProg,
          department: effDept,
          subjectCode: pend.pendingCode,
          ...(effSection ? { subjectSection: effSection } : {}),
        },
        resolvedRegulation: reg,
        resolvedProgramme: effProg,
        resolvedDepartment: effDept,
        resolvedSemesterScope: "both",
        resolvedCodes,
        targetField: nlu.subjectField,
        includeCredits: Boolean(nlu.includeCredits),
        includePeriods: Boolean(nlu.includePeriods),
        correctionsApplied: corrections,
        topicSwitched: false,
        preserveActiveContext: false,
        forceSemesterFollowup: false,
      };
    }

    if (pend.kind === "missing_regulation" && pend.originalIntent === "regulation_qa" && reg) {
      return {
        kind: "clarification_resolved",
        nlu,
        effectiveContext: {
          ...createEmptyActiveContext(state.turnCount + 1),
          domain: "regulation",
          regulation: reg,
          programme: prog || prev.programme,
        },
        resolvedRegulation: reg,
        resolvedProgramme: prog || prev.programme,
        resolvedDepartment: dept,
        resolvedSemesterScope: "both",
        resolvedCodes: [],
        includeCredits: false,
        includePeriods: false,
        correctionsApplied: corrections,
        topicSwitched: false,
        preserveActiveContext: false,
        forceSemesterFollowup: false,
      };
    }

    const isIndependentNonSemIntent =
      nlu.intent === "regulation_qa" ||
      nlu.intent === "calculator" ||
      nlu.intent === "academic_calendar_query" ||
      nlu.intent === "exam_timetable_query" ||
      nlu.intent === "notice_query" ||
      nlu.intent === "catalogue_stats" ||
      nlu.intent === "navigation_help" ||
      nlu.intent === "mini_academic_qa" ||
      codes.length > 0;

    if (
      pend.kind === "missing_semester_params" &&
      !isIndependentNonSemIntent &&
      (nlu.intent === "semester_catalogue" ||
        semNum !== undefined ||
        Boolean(dept) ||
        Boolean(reg) ||
        Boolean(prog))
    ) {
      const effReg = reg || pend.partialContext.regulation || prev.regulation;
      const effDept = dept || pend.partialContext.department || prev.department;
      const effSem = semNum ?? pend.partialContext.semesterNumber ?? prev.semesterNumber;
      const effProg = prog || pend.partialContext.programme || prev.programme;
      const scope =
        nlu.semesterScopeExplicit && nlu.semesterScope
          ? nlu.semesterScope === "subjects"
            ? "both"
            : nlu.semesterScope
          : "both";
      return {
        kind: "clarification_resolved",
        nlu,
        effectiveContext: {
          ...createEmptyActiveContext(state.turnCount + 1),
          domain: "semester_catalogue",
          regulation: effReg,
          programme: effProg,
          department: effDept,
          ...(effSem !== undefined ? { semesterNumber: effSem } : {}),
          semesterScope: scope,
        },
        resolvedRegulation: effReg,
        resolvedProgramme: effProg,
        resolvedDepartment: effDept,
        ...(effSem !== undefined ? { resolvedSemesterNumber: effSem } : {}),
        resolvedSemesterScope: scope,
        resolvedCodes: [],
        includeCredits: Boolean(nlu.includeCredits),
        includePeriods: Boolean(nlu.includePeriods),
        correctionsApplied: corrections,
        topicSwitched: false,
        preserveActiveContext: false,
        forceSemesterFollowup: true,
      };
    }
  }

  // 8. Ordinal reference resolution ("first one", "second lab", "last subject", "3rd one")
  if (codes.length === 0 && nlu.ordinalRef) {
    const entitiesPool = state.lastResultEntities;
    const pool = nlu.ordinalRef.section
      ? entitiesPool.filter((e) => e.section === nlu.ordinalRef!.section)
      : entitiesPool;
    if (pool.length === 0) {
      const label = nlu.ordinalRef.section === "lab" ? "laboratories" : "courses";
      return {
        kind: "ordinal_empty_list",
        nlu,
        effectiveContext: { ...prev },
        resolvedRegulation: "",
        resolvedProgramme: "",
        resolvedDepartment: "",
        resolvedSemesterScope: prev.semesterScope,
        resolvedCodes: [],
        includeCredits: Boolean(nlu.includeCredits),
        includePeriods: Boolean(nlu.includePeriods),
        correctionsApplied: corrections,
        topicSwitched: false,
        preserveActiveContext: true,
        forceSemesterFollowup: false,
        entityCount: 0,
        errorReason: "ordinal_reference_empty_list",
        clarificationMessage: `No ${label} were listed in the previous message.`,
        errorMessage: `No ${label} were listed in the previous response to refer to.`,
      };
    }
    const pickIdx = nlu.ordinalRef.index === -1 ? pool.length - 1 : nlu.ordinalRef.index;
    const picked = pool[pickIdx];
    if (!picked) {
      const label = nlu.ordinalRef.section === "lab" ? "laboratory" : "course";
      return {
        kind: "ordinal_out_of_range",
        nlu,
        effectiveContext: { ...prev },
        resolvedRegulation: "",
        resolvedProgramme: "",
        resolvedDepartment: "",
        resolvedSemesterScope: prev.semesterScope,
        resolvedCodes: [],
        includeCredits: Boolean(nlu.includeCredits),
        includePeriods: Boolean(nlu.includePeriods),
        correctionsApplied: corrections,
        topicSwitched: false,
        preserveActiveContext: true,
        forceSemesterFollowup: false,
        entityCount: pool.length,
        errorReason: "ordinal_reference_out_of_range",
        clarificationMessage: `The previous list only has ${pool.length} ${label} item(s) (1 to ${pool.length}).`,
        errorMessage: `The previous list only has ${pool.length} item${pool.length === 1 ? "" : "s"} (1 to ${pool.length}). Please choose a valid position or enter the subject code.`,
      };
    }

    const effReg = reg || picked.reg || prev.regulation;
    const effDept = dept || picked.dept || prev.department;
    const effProg = prog || picked.prog || prev.programme;
    const effSem = picked.sem ?? prev.semesterNumber;
    const pickedCode = picked.code;
    const resolvedCodes = pickedCode
      ? [{ key: expandSlashCodeKey(pickedCode), raw: pickedCode }]
      : [];

    return {
      kind: "ordinal_resolved",
      nlu,
      effectiveContext: {
        ...createEmptyActiveContext(state.turnCount + 1),
        domain:
          picked.kind === "regulation_booklet" || picked.kind === "regulation_clause"
            ? "regulation"
            : "subject",
        regulation: effReg,
        programme: effProg,
        department: effDept,
        ...(effSem !== undefined ? { semesterNumber: effSem } : {}),
        subjectCode: pickedCode,
        subjectTitle: picked.title,
        ...(picked.section ? { subjectSection: picked.section } : {}),
      },
      resolvedRegulation: effReg,
      resolvedProgramme: effProg,
      resolvedDepartment: effDept,
      ...(effSem !== undefined ? { resolvedSemesterNumber: effSem } : {}),
      resolvedSemesterScope: prev.semesterScope,
      resolvedCodes,
      resolvedEntity: picked,
      targetField: nlu.subjectField,
      includeCredits: Boolean(nlu.includeCredits),
      includePeriods: Boolean(nlu.includePeriods),
      correctionsApplied: corrections,
      resolvedFromListNote: `Resolved from previous list: ${picked.code ? `${picked.code} — ` : ""}${picked.title}`,
      topicSwitched: false,
      preserveActiveContext: false,
      forceSemesterFollowup: false,
    };
  }

  // 9. Plural pronoun resolution ("these", "those", "all of them", "their credits", "their PDFs")
  if (codes.length === 0 && nlu.pluralReference) {
    if (state.lastResultEntities.length === 0) {
      return {
        kind: "pronoun_no_antecedent",
        nlu,
        effectiveContext: { ...prev },
        resolvedRegulation: reg,
        resolvedProgramme: prog,
        resolvedDepartment: dept,
        resolvedSemesterScope: prev.semesterScope,
        resolvedCodes: [],
        includeCredits: Boolean(nlu.includeCredits),
        includePeriods: Boolean(nlu.includePeriods),
        correctionsApplied: corrections,
        topicSwitched: false,
        preserveActiveContext: true,
        forceSemesterFollowup: false,
        errorReason: "no_previous_entities_for_pronoun",
        clarificationMessage:
          "There is no previous list of subjects or documents in this conversation to refer to. Please specify the regulation, department, semester, or subject code.",
        errorMessage:
          "There are no previous items in this conversation for that reference. Please specify the regulation, department, semester, or subject code.",
      };
    }

    const first = state.lastResultEntities[0]!;
    const effReg = reg || first.reg || prev.regulation;
    const effDept = dept || first.dept || prev.department;
    const effProg = prog || first.prog || prev.programme;
    const effSem = semNum ?? first.sem ?? prev.semesterNumber;

    return {
      kind: "pronoun_plural_resolved",
      nlu,
      effectiveContext: {
        ...prev,
        regulation: effReg,
        programme: effProg,
        department: effDept,
        ...(effSem !== undefined ? { semesterNumber: effSem } : {}),
        turnUpdated: state.turnCount + 1,
      },
      resolvedRegulation: effReg,
      resolvedProgramme: effProg,
      resolvedDepartment: effDept,
      ...(effSem !== undefined ? { resolvedSemesterNumber: effSem } : {}),
      resolvedSemesterScope: prev.semesterScope,
      resolvedCodes: [],
      resolvedEntities: state.lastResultEntities,
      targetField:
        nlu.pronounRef === "plural_credits"
          ? "credits"
          : nlu.pronounRef === "plural_periods"
            ? "periods"
            : nlu.pronounRef === "plural_pdfs"
              ? "pdf"
              : nlu.subjectField,
      includeCredits: Boolean(nlu.includeCredits) || nlu.pronounRef === "plural_credits",
      includePeriods: Boolean(nlu.includePeriods) || nlu.pronounRef === "plural_periods",
      correctionsApplied: corrections,
      topicSwitched: false,
      preserveActiveContext: false,
      forceSemesterFollowup:
        prev.domain === "semester_catalogue" &&
        state.lastResultEntities.some((e) => e.kind === "semester_course"),
    };
  }

  // 10. Singular pronoun & explicit cross-turn reference resolution
  if (codes.length === 0 && nlu.singularReference) {
    if (nlu.pronounRef === "singular_regulation" || nlu.pronounRef === "singular_clause") {
      const effReg = reg || (rejectedActiveReg ? "" : prev.regulation);
      if (!effReg) {
        return {
          kind: "pronoun_no_antecedent",
          nlu,
          effectiveContext: { ...prev },
          resolvedRegulation: "",
          resolvedProgramme: prog,
          resolvedDepartment: dept,
          resolvedSemesterScope: prev.semesterScope,
          resolvedCodes: [],
          includeCredits: false,
          includePeriods: false,
          correctionsApplied: corrections,
          topicSwitched: false,
          preserveActiveContext: true,
          forceSemesterFollowup: false,
          errorReason: "no_previous_regulation_for_pronoun",
          clarificationMessage:
            'No previous regulation is active in this conversation yet. Please specify a regulation (e.g. "R24 B.Tech attendance rules").',
          errorMessage:
            'No previous regulation is active in this conversation yet. Please mention the regulation explicitly (e.g. "R24 B.Tech attendance rules").',
        };
      }
      return {
        kind: "regulation_followup",
        nlu,
        effectiveContext: {
          ...prev,
          domain: "regulation",
          regulation: effReg,
          programme: prog || prev.programme,
          turnUpdated: state.turnCount + 1,
        },
        resolvedRegulation: effReg,
        resolvedProgramme: prog || prev.programme,
        resolvedDepartment: dept,
        resolvedSemesterScope: "both",
        resolvedCodes: [],
        ...(state.lastResultEntities[0] ? { resolvedEntity: state.lastResultEntities[0] } : {}),
        includeCredits: false,
        includePeriods: false,
        correctionsApplied: corrections,
        topicSwitched: false,
        preserveActiveContext: false,
        forceSemesterFollowup: false,
      };
    }

    if (nlu.pronounRef === "singular_semester") {
      const effReg = reg || (rejectedActiveReg ? "" : prev.regulation);
      const effDept = dept || (rejectedActiveDept ? "" : prev.department);
      const effSem = semNum ?? prev.semesterNumber;
      if (effSem === undefined && !effReg) {
        return {
          kind: "pronoun_no_antecedent",
          nlu,
          effectiveContext: { ...prev },
          resolvedRegulation: effReg,
          resolvedProgramme: prog,
          resolvedDepartment: effDept,
          resolvedSemesterScope: prev.semesterScope,
          resolvedCodes: [],
          includeCredits: Boolean(nlu.includeCredits),
          includePeriods: Boolean(nlu.includePeriods),
          correctionsApplied: corrections,
          topicSwitched: false,
          preserveActiveContext: true,
          forceSemesterFollowup: false,
          errorReason: "no_previous_semester_for_pronoun",
          clarificationMessage:
            "No previous semester is active in this conversation yet. Please specify regulation, department, and semester.",
          errorMessage:
            "No previous semester is active in this conversation yet. Please specify regulation, department, and semester.",
        };
      }
      const switchedRegOrDept =
        (Boolean(reg) && reg !== prev.regulation) || (Boolean(dept) && dept !== prev.department);
      const scope =
        nlu.semesterScopeExplicit && nlu.semesterScope
          ? nlu.semesterScope === "subjects"
            ? "both"
            : nlu.semesterScope
          : switchedRegOrDept
            ? "both"
            : prev.semesterScope;
      return {
        kind: "semester_followup",
        nlu,
        effectiveContext: {
          ...createEmptyActiveContext(state.turnCount + 1),
          domain: "semester_catalogue",
          regulation: effReg,
          programme: prog || (switchedRegOrDept ? "" : prev.programme),
          department: effDept,
          ...(effSem !== undefined ? { semesterNumber: effSem } : {}),
          semesterScope: scope,
        },
        resolvedRegulation: effReg,
        resolvedProgramme: prog || (switchedRegOrDept ? "" : prev.programme),
        resolvedDepartment: effDept,
        ...(effSem !== undefined ? { resolvedSemesterNumber: effSem } : {}),
        resolvedSemesterScope: scope,
        resolvedCodes: [],
        includeCredits: Boolean(nlu.includeCredits),
        includePeriods: Boolean(nlu.includePeriods),
        correctionsApplied: corrections,
        topicSwitched: false,
        preserveActiveContext: false,
        forceSemesterFollowup: true,
      };
    }

    // singular_entity / singular_pdf ("it", "its", "this", "that", "that PDF", "the previous subject")
    if (prev.domain === "subject" && prev.subjectCode && !rejectedActiveCode) {
      const switchedReg = Boolean(reg) && Boolean(prev.regulation) && reg !== prev.regulation;
      const effReg = reg || (rejectedActiveReg ? "" : prev.regulation);
      const effDept = dept || (switchedReg || rejectedActiveDept ? "" : prev.department);
      return {
        kind: "pronoun_singular_resolved",
        nlu,
        effectiveContext: {
          ...prev,
          domain: "subject",
          regulation: effReg,
          programme: prog || (switchedReg ? "" : prev.programme),
          department: effDept,
          lastUnit: switchedReg ? "" : prev.lastUnit,
          explainedUnits: switchedReg ? [] : prev.explainedUnits,
          turnUpdated: state.turnCount + 1,
        },
        resolvedRegulation: effReg,
        resolvedProgramme: prog || (switchedReg ? "" : prev.programme),
        resolvedDepartment: effDept,
        ...(prev.semesterNumber !== undefined
          ? { resolvedSemesterNumber: prev.semesterNumber }
          : {}),
        resolvedSemesterScope: prev.semesterScope,
        resolvedCodes: [{ key: normalizeSubjectCode(prev.subjectCode), raw: prev.subjectCode }],
        ...(state.lastResultEntities[0] ? { resolvedEntity: state.lastResultEntities[0] } : {}),
        targetField: nlu.subjectField,
        includeCredits: Boolean(nlu.includeCredits),
        includePeriods: Boolean(nlu.includePeriods),
        correctionsApplied: corrections,
        topicSwitched: false,
        preserveActiveContext: false,
        forceSemesterFollowup: false,
      };
    }

    if (prev.domain === "regulation" && prev.regulation && !rejectedActiveReg) {
      return {
        kind: "regulation_followup",
        nlu,
        effectiveContext: {
          ...prev,
          domain: "regulation",
          regulation: reg || prev.regulation,
          programme: prog || prev.programme,
          turnUpdated: state.turnCount + 1,
        },
        resolvedRegulation: reg || prev.regulation,
        resolvedProgramme: prog || prev.programme,
        resolvedDepartment: dept,
        resolvedSemesterScope: "both",
        resolvedCodes: [],
        ...(state.lastResultEntities[0] ? { resolvedEntity: state.lastResultEntities[0] } : {}),
        includeCredits: false,
        includePeriods: false,
        correctionsApplied: corrections,
        topicSwitched: false,
        preserveActiveContext: false,
        forceSemesterFollowup: false,
      };
    }

    const firstEnt = state.lastResultEntities[0];
    if (firstEnt && firstEnt.code) {
      return {
        kind: "pronoun_singular_resolved",
        nlu,
        effectiveContext: {
          ...createEmptyActiveContext(state.turnCount + 1),
          domain: "subject",
          regulation: reg || firstEnt.reg || prev.regulation,
          programme: prog || firstEnt.prog || prev.programme,
          department: dept || firstEnt.dept || prev.department,
          ...(firstEnt.sem !== undefined ? { semesterNumber: firstEnt.sem } : {}),
          subjectCode: firstEnt.code,
          subjectTitle: firstEnt.title,
        },
        resolvedRegulation: reg || firstEnt.reg || prev.regulation,
        resolvedProgramme: prog || firstEnt.prog || prev.programme,
        resolvedDepartment: dept || firstEnt.dept || prev.department,
        ...(firstEnt.sem !== undefined ? { resolvedSemesterNumber: firstEnt.sem } : {}),
        resolvedSemesterScope: prev.semesterScope,
        resolvedCodes: [{ key: expandSlashCodeKey(firstEnt.code), raw: firstEnt.code }],
        resolvedEntity: firstEnt,
        targetField: nlu.subjectField,
        includeCredits: Boolean(nlu.includeCredits),
        includePeriods: Boolean(nlu.includePeriods),
        correctionsApplied: corrections,
        topicSwitched: false,
        preserveActiveContext: false,
        forceSemesterFollowup: false,
      };
    }
  }

  // 11. Semester catalogue follow-ups ("Only labs?", "With credits?", "What about 5th sem?", "Instead ECE", "What about R20?", "Only the subject names", "Which PDFs are available?", "credits also")
  const asksSemRefinementWords =
    /\b(?:with|without|include|exclude|excluding|hide|omit|skip|no|show|add|also)\s+(?:the\s+)?(?:(?:l\s*[/-]\s*t\s*[/-]\s*p|ltp|periods?)\s+(?:and|&)\s+)?(?:credits?|periods?|l\s*[/-]\s*t\s*[/-]\s*p|ltp|subject\s+names?|names?|titles?)\b/i.test(
      normQ,
    ) ||
    /\b(?:credits?|periods?|l\s*[/-]\s*t\s*[/-]\s*p|ltp)\s+(?:also|too|please)\b/i.test(normQ) ||
    /\b(?:only\s+(?:the\s+)?(?:subject\s+)?(?:names?|titles?)|(?:subject\s+)?(?:names?|titles?)\s+only|just\s+(?:the\s+)?(?:subject\s+)?(?:names?|titles?)|only\s+(?:the\s+)?(?:official\s+)?(?:pdf\s+)?links?|links?\s+only)\b/i.test(
      normQ,
    ) ||
    /^\s*(?:credits?|periods?|l\s*[/-]\s*t\s*[/-]\s*p|ltp|(?:with|without|no|exclude)\s+credits?|(?:with|without|no|exclude)\s+(?:periods?|l\s*[/-]\s*t\s*[/-]\s*p|ltp)|periods?\s+(?:and|&)\s+credits?|credits?\s+(?:and|&)\s+periods?|all|both|labs?|only\s+labs?|theory|only\s+theory)\s*[.?!]*$/i.test(
      normQ,
    );
  const isShortBranchOrRegSwitch =
    wordCount <= 6 &&
    (Boolean(dept) || Boolean(reg)) &&
    !nlu.unitNumber &&
    !nlu.unitFollowupMode &&
    nlu.syllabusSection === "overview";

  if (
    prev.domain === "semester_catalogue" &&
    codes.length === 0 &&
    (nlu.intent === "semester_catalogue" ||
      semNum !== undefined ||
      nlu.semesterScopeExplicit === true ||
      asksSemRefinementWords ||
      isShortBranchOrRegSwitch ||
      corrections.some(
        (c) => c.kind === "regulation" || c.kind === "department" || c.kind === "semester",
      ))
  ) {
    const effReg = reg || (rejectedActiveReg ? "" : prev.regulation);
    const effDept = dept || (rejectedActiveDept ? "" : prev.department);
    const effSem = semNum ?? prev.semesterNumber;
    const switchedRegOrDept =
      (Boolean(reg) && reg !== prev.regulation) || (Boolean(dept) && dept !== prev.department);
    const switchedSem = semNum !== undefined && semNum !== prev.semesterNumber;
    const effProg = prog || (switchedRegOrDept ? "" : prev.programme);
    const isFullExplicitSemQuery =
      nlu.intent === "semester_catalogue" && Boolean(reg) && Boolean(dept) && semNum !== undefined;
    const scope =
      nlu.semesterScopeExplicit && nlu.semesterScope
        ? nlu.semesterScope === "subjects"
          ? "both"
          : nlu.semesterScope
        : switchedRegOrDept || switchedSem || isFullExplicitSemQuery
          ? "both"
          : prev.semesterScope;

    return {
      kind: corrections.length > 0 ? "correction_applied" : "semester_followup",
      nlu,
      effectiveContext: {
        ...createEmptyActiveContext(state.turnCount + 1),
        domain: "semester_catalogue",
        regulation: effReg,
        programme: effProg,
        department: effDept,
        ...(effSem !== undefined ? { semesterNumber: effSem } : {}),
        semesterScope: scope,
      },
      resolvedRegulation: effReg,
      resolvedProgramme: effProg,
      resolvedDepartment: effDept,
      ...(effSem !== undefined ? { resolvedSemesterNumber: effSem } : {}),
      resolvedSemesterScope: scope,
      resolvedCodes: [],
      includeCredits: Boolean(nlu.includeCredits),
      includePeriods: Boolean(nlu.includePeriods),
      correctionsApplied: corrections,
      topicSwitched: switchedRegOrDept,
      preserveActiveContext: false,
      forceSemesterFollowup: true,
    };
  }

  // Transition from subject -> semester catalogue via ordinal/sem mention ("What about 5th sem?")
  if (prev.domain === "subject" && codes.length === 0 && semNum !== undefined) {
    const effReg = reg || (rejectedActiveReg ? "" : prev.regulation);
    const effDept = dept || (rejectedActiveDept ? "" : prev.department);
    const effProg = prog || (effReg !== prev.regulation ? "" : prev.programme);
    const scope =
      nlu.semesterScopeExplicit && nlu.semesterScope
        ? nlu.semesterScope === "subjects"
          ? "both"
          : nlu.semesterScope
        : "both";
    return {
      kind: "semester_followup",
      nlu,
      effectiveContext: {
        ...createEmptyActiveContext(state.turnCount + 1),
        domain: "semester_catalogue",
        regulation: effReg,
        programme: effProg,
        department: effDept,
        semesterNumber: semNum,
        semesterScope: scope,
      },
      resolvedRegulation: effReg,
      resolvedProgramme: effProg,
      resolvedDepartment: effDept,
      resolvedSemesterNumber: semNum,
      resolvedSemesterScope: scope,
      resolvedCodes: [],
      includeCredits: Boolean(nlu.includeCredits),
      includePeriods: Boolean(nlu.includePeriods),
      correctionsApplied: corrections,
      topicSwitched: false,
      preserveActiveContext: false,
      forceSemesterFollowup: true,
    };
  }

  // 12. Regulation follow-up on active regulation domain (includes bare format/length follow-ups!)
  const normBare = normQ
    .replace(/\b(?:cheppu|ivvu|chupinchu|pls|please)\b/gi, "")
    .replace(/[.!?]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
  const isBareFormatFollowup =
    /^(?:in\s+)?(?:exactly\s+\d+\s+(?:points?|bullets?|lines?)|\d+\s+points?|briefly|short(?:ly)?|in\s+short|in\s+detail|in\s+points?|in\s+bullets?|as\s+a\s+table|in\s+table\s+format)$/i.test(
      normBare,
    );
  if (
    prev.domain === "regulation" &&
    codes.length === 0 &&
    (nlu.intent === "regulation_qa" || isBareFormatFollowup) &&
    !reg &&
    prev.regulation &&
    !rejectedActiveReg
  ) {
    return {
      kind: "regulation_followup",
      nlu,
      effectiveContext: {
        ...prev,
        domain: "regulation",
        programme: prog || prev.programme,
        turnUpdated: state.turnCount + 1,
      },
      resolvedRegulation: prev.regulation,
      resolvedProgramme: prog || prev.programme,
      resolvedDepartment: dept,
      resolvedSemesterScope: "both",
      resolvedCodes: [],
      includeCredits: false,
      includePeriods: false,
      correctionsApplied: corrections,
      topicSwitched: false,
      preserveActiveContext: false,
      forceSemesterFollowup: false,
    };
  }

  // 13. Subject follow-up & subject switching ("Show Unit 2", "Continue", "How many credits?", "Actually R20", "Switch to CS225")
  // CRITICAL Repair.7 IDENTITY GUARD: detect explicit subject-name/alias switches (e.g. "DBMS Unit III" after "CS221 Unit I")
  // and corpus-wide queries so we NEVER inherit the wrong subject code!
  const aliasMention = codes.length === 0 ? detectSubjectAliasMention(normQ) : null;
  const switchesToDifferentAlias =
    Boolean(aliasMention) &&
    prev.domain === "subject" &&
    Boolean(prev.subjectCode) &&
    !doesAliasMatchTitle(aliasMention!, prev.subjectTitle);
  const isCorpusWide = codes.length === 0 && isCorpusWideSyllabusQuery(normQ);

  if (isCorpusWide) {
    return {
      kind: "topic_switched",
      nlu,
      effectiveContext: {
        ...createEmptyActiveContext(state.turnCount + 1),
        domain: "semester_catalogue",
        regulation: reg || (rejectedActiveReg ? "" : prev.regulation),
        programme: prog,
        department: dept || (rejectedActiveDept ? "" : prev.department),
      },
      resolvedRegulation: reg || (rejectedActiveReg ? "" : prev.regulation),
      resolvedProgramme: prog,
      resolvedDepartment: dept || (rejectedActiveDept ? "" : prev.department),
      resolvedSemesterScope: "both",
      resolvedCodes: [],
      includeCredits: false,
      includePeriods: false,
      correctionsApplied: corrections,
      topicSwitched: true,
      preserveActiveContext: false,
      forceSemesterFollowup: false,
    };
  }

  if (switchesToDifferentAlias) {
    const effReg = reg || (rejectedActiveReg ? "" : prev.regulation);
    const effDept =
      dept || (reg && reg !== prev.regulation ? "" : rejectedActiveDept ? "" : prev.department);
    return {
      kind: "topic_switched",
      nlu,
      effectiveContext: {
        ...createEmptyActiveContext(state.turnCount + 1),
        domain: "subject",
        regulation: effReg,
        programme: prog || (reg && reg !== prev.regulation ? "" : prev.programme),
        department: effDept,
      },
      resolvedRegulation: effReg,
      resolvedProgramme: prog || (reg && reg !== prev.regulation ? "" : prev.programme),
      resolvedDepartment: effDept,
      resolvedSemesterScope: "both",
      resolvedCodes: [],
      targetField: nlu.subjectField,
      includeCredits: Boolean(nlu.includeCredits),
      includePeriods: Boolean(nlu.includePeriods),
      correctionsApplied: corrections,
      ...(effReg && !reg
        ? {
            inheritedAssumption: `Switched subject to "${aliasMention!.rawMatch}" (discarded previous subject ${prev.subjectCode}); continuing under regulation ${effReg}${effDept ? ` · ${effDept}` : ""}.`,
          }
        : {}),
      topicSwitched: true,
      preserveActiveContext: false,
      forceSemesterFollowup: false,
    };
  }

  const isFormattingFollowupOnSubject =
    prev.domain === "subject" &&
    Boolean(prev.subjectCode) &&
    codes.length === 0 &&
    !aliasMention &&
    /\b(?:only\s+(?:the\s+)?(?:main\s+|major\s+)?headings?|(?:main\s+)?headings?\s+only|only\s+(?:the\s+)?sub[\s-]?topics?|sub[\s-]?topics?\s+only|in\s+(?:a\s+)?table|table\s+format|numbered\s+list|bulleted\s+list|in\s+bullets?|in\s+numbers?|headings?\s+(?:in\s+)?bold|in\s+bold|bold\s+ga|separately|two\s+main\s+headings?|without\s+sub[\s-]?topics?|without\s+(?:main\s+)?headings?|full\s+syllabus|in\s+detail|briefly)\b/i.test(
      normQ,
    );

  const isBareSubjectFollowup =
    prev.domain === "subject" &&
    Boolean(prev.subjectCode) &&
    codes.length === 0 &&
    !rejectedActiveCode &&
    !switchesToDifferentAlias &&
    nlu.intent !== "semester_catalogue" &&
    nlu.intent !== "regulation_qa" &&
    (isBareAttrOnActiveSubject ||
      isFormattingFollowupOnSubject ||
      nlu.referencesPreviousDoc ||
      Boolean(nlu.unitFollowupMode) ||
      Boolean(nlu.unitNumber) ||
      (nlu.syllabusSection !== undefined && nlu.syllabusSection !== "overview") ||
      (wordCount <= 4 && Boolean(reg) && !dept));

  if (isBareSubjectFollowup) {
    const switchedReg = Boolean(reg) && Boolean(prev.regulation) && reg !== prev.regulation;
    const effReg = reg || (rejectedActiveReg ? "" : prev.regulation);
    const effDept = dept || (switchedReg || rejectedActiveDept ? "" : prev.department);
    const resolvedCodes = [{ key: normalizeSubjectCode(prev.subjectCode), raw: prev.subjectCode }];

    return {
      kind: corrections.length > 0 ? "correction_applied" : "subject_followup",
      nlu,
      effectiveContext: {
        ...prev,
        domain: "subject",
        regulation: effReg,
        programme: prog || (switchedReg ? "" : prev.programme),
        department: effDept,
        lastUnit: switchedReg ? "" : prev.lastUnit,
        explainedUnits: switchedReg ? [] : prev.explainedUnits,
        turnUpdated: state.turnCount + 1,
      },
      resolvedRegulation: effReg,
      resolvedProgramme: prog || (switchedReg ? "" : prev.programme),
      resolvedDepartment: effDept,
      ...(prev.semesterNumber !== undefined ? { resolvedSemesterNumber: prev.semesterNumber } : {}),
      resolvedSemesterScope: prev.semesterScope,
      resolvedCodes,
      targetField: nlu.subjectField,
      includeCredits: Boolean(nlu.includeCredits),
      includePeriods: Boolean(nlu.includePeriods),
      correctionsApplied: corrections,
      topicSwitched: false,
      preserveActiveContext: false,
      forceSemesterFollowup: false,
    };
  }

  // Explicit subject code mentioned in current turn
  if (codes.length === 1 && codes[0]) {
    const codeObj = codes[0];
    const sameCodeAsActive =
      Boolean(prev.subjectCode) && normalizeSubjectCode(prev.subjectCode) === codeObj.key;
    const switchedReg = Boolean(reg) && Boolean(prev.regulation) && reg !== prev.regulation;
    let effReg = reg;
    let inheritedAssumption: string | undefined;

    if (sameCodeAsActive) {
      if (!effReg && prev.regulation && !rejectedActiveReg) effReg = prev.regulation;
      if (!dept && !switchedReg && prev.department && !rejectedActiveDept) dept = prev.department;
    } else if (
      !effReg &&
      prev.regulation &&
      !rejectedActiveReg &&
      (prev.domain === "subject" ||
        prev.domain === "semester_catalogue" ||
        nlu.switchesSubject ||
        corrections.some((c) => c.kind === "subject_code") ||
        /\b(what\s+about|how\s+about|and|now)\b/i.test(question))
    ) {
      effReg = prev.regulation;
      inheritedAssumption = `Continuing under regulation ${prev.regulation} from your previous question in this conversation.`;
    }

    const effCtx: ActiveContext = {
      ...createEmptyActiveContext(state.turnCount + 1),
      domain: "subject",
      regulation: effReg,
      programme: prog || (sameCodeAsActive && !switchedReg ? prev.programme : ""),
      department: dept,
      subjectCode: codeObj.raw,
      ...(sameCodeAsActive && !switchedReg
        ? {
            subjectTitle: prev.subjectTitle,
            ...(prev.subjectSection ? { subjectSection: prev.subjectSection } : {}),
            lastUnit: prev.lastUnit,
            explainedUnits: prev.explainedUnits,
          }
        : {}),
    };

    return {
      kind: corrections.length > 0 ? "correction_applied" : "fresh_turn",
      nlu,
      effectiveContext: effCtx,
      resolvedRegulation: effReg,
      resolvedProgramme: effCtx.programme,
      resolvedDepartment: dept,
      resolvedSemesterScope: "both",
      resolvedCodes: [codeObj],
      targetField: nlu.subjectField,
      includeCredits: Boolean(nlu.includeCredits),
      includePeriods: Boolean(nlu.includePeriods),
      correctionsApplied: corrections,
      ...(inheritedAssumption ? { inheritedAssumption } : {}),
      topicSwitched: !sameCodeAsActive && Boolean(prev.subjectCode),
      preserveActiveContext: false,
      forceSemesterFollowup: false,
    };
  }

  // 14. Fresh turn (explicit semester, regulation, etc.)
  const nextDomain = mapIntentToDomain(nlu.intent, "none");
  const scope =
    nlu.semesterScopeExplicit && nlu.semesterScope
      ? nlu.semesterScope === "subjects"
        ? "both"
        : nlu.semesterScope
      : "both";
  const freshCtx: ActiveContext = {
    ...createEmptyActiveContext(state.turnCount + 1),
    domain: nextDomain,
    regulation: reg,
    programme: prog || nlu.calendarProgramme?.toUpperCase() || "",
    department: dept,
    ...(semNum !== undefined ? { semesterNumber: semNum } : {}),
    semesterScope: scope,
    ...(nlu.academicYear ? { academicYear: nlu.academicYear } : {}),
    ...(nlu.semesterType ? { semesterType: nlu.semesterType } : {}),
    ...(nlu.studyYear ? { studyYear: nlu.studyYear } : {}),
  };

  return {
    kind: corrections.length > 0 ? "correction_applied" : "fresh_turn",
    nlu,
    effectiveContext: freshCtx,
    resolvedRegulation: reg,
    resolvedProgramme: freshCtx.programme,
    resolvedDepartment: dept,
    ...(semNum !== undefined ? { resolvedSemesterNumber: semNum } : {}),
    resolvedSemesterScope: scope,
    resolvedCodes: codes,
    targetField: nlu.subjectField,
    includeCredits: Boolean(nlu.includeCredits),
    includePeriods: Boolean(nlu.includePeriods),
    correctionsApplied: corrections,
    topicSwitched: prev.domain !== "none" && prev.domain !== nextDomain,
    preserveActiveContext: false,
    forceSemesterFollowup: false,
  };
}

function inferPendingClarification(
  opts: CommitTurnOptions,
  ctx: ActiveContext,
  turnCount: number,
): PendingClarification | null {
  if (opts.pendingClarification !== undefined) return opts.pendingClarification;
  if (opts.status !== "clarification_needed") return null;

  const missingFields: PendingClarification["missingFields"] = [];
  if (!ctx.regulation) missingFields.push("regulation");
  if (opts.resolution.nlu.intent === "semester_catalogue") {
    if (!ctx.department) missingFields.push("department");
    if (ctx.semesterNumber === undefined) missingFields.push("semester");
    return {
      kind: "missing_semester_params",
      originalIntent: "semester_catalogue",
      partialContext: {
        domain: "semester_catalogue",
        regulation: ctx.regulation,
        department: ctx.department,
        programme: ctx.programme,
        ...(ctx.semesterNumber !== undefined ? { semesterNumber: ctx.semesterNumber } : {}),
      },
      missingFields,
      askedAtTurn: turnCount,
    };
  }

  if (/multiple_departments/i.test(opts.reason)) {
    return {
      kind: "ambiguous_department",
      originalIntent: opts.resolution.nlu.intent,
      partialContext: { ...ctx },
      missingFields: ["department"],
      ...(ctx.subjectCode ? { pendingCode: ctx.subjectCode } : {}),
      askedAtTurn: turnCount,
    };
  }

  if (/conflicting_reg/i.test(opts.reason)) {
    return {
      kind: "conflicting_regulation",
      originalIntent: opts.resolution.nlu.intent,
      partialContext: { ...ctx },
      missingFields: ["regulation"],
      ...(ctx.subjectCode ? { pendingCode: ctx.subjectCode } : {}),
      askedAtTurn: turnCount,
    };
  }

  if (/multiple_programmes|ambiguous/i.test(opts.reason)) {
    return {
      kind: "ambiguous_document",
      originalIntent: opts.resolution.nlu.intent,
      partialContext: { ...ctx },
      missingFields: ["programme"],
      askedAtTurn: turnCount,
    };
  }

  if (/no_active_document/i.test(opts.reason)) {
    return {
      kind: "no_active_document",
      originalIntent: opts.resolution.nlu.intent,
      partialContext: {},
      missingFields: ["regulation", "subjectCode"],
      askedAtTurn: turnCount,
    };
  }

  return {
    kind: "missing_regulation",
    originalIntent: opts.resolution.nlu.intent,
    partialContext: { ...ctx },
    missingFields: missingFields.length > 0 ? missingFields : ["regulation"],
    ...(ctx.subjectCode ? { pendingCode: ctx.subjectCode } : {}),
    askedAtTurn: turnCount,
  };
}

export function commitTurnToState(
  prevState: ConversationState,
  opts: CommitTurnOptions,
): ConversationState {
  const nextTurn = prevState.turnCount + 1;
  const res = opts.resolution;

  if (res.kind === "reset") {
    return createEmptyConversationState(prevState.sessionId);
  }

  if (res.preserveActiveContext) {
    const histMeta: CompactTurnMeta[] = [
      ...prevState.conversationHistory,
      { turn: nextTurn, role: "user" as const, domain: prevState.activeContext.domain },
      { turn: nextTurn, role: "assistant" as const, domain: prevState.activeContext.domain },
    ].slice(-MAX_COMPACT_HISTORY);
    return {
      ...prevState,
      turnCount: nextTurn,
      conversationHistory: histMeta,
      summaryArchive: buildCompactSummaryArchive(prevState.activeContext, nextTurn),
    };
  }

  const nextCtx: ActiveContext = {
    ...res.effectiveContext,
    ...(prevState.activeContext.preferredLanguage && !res.effectiveContext.preferredLanguage
      ? { preferredLanguage: prevState.activeContext.preferredLanguage }
      : {}),
    turnUpdated: nextTurn,
  };

  if (opts.source) {
    if (opts.source.regulation) nextCtx.regulation = opts.source.regulation;
    if (opts.source.department && opts.source.department !== "INSTITUTIONAL") {
      nextCtx.department = opts.source.department;
    }
    if (opts.source.subjectCode) nextCtx.subjectCode = opts.source.subjectCode;
    if (opts.source.title && nextCtx.domain === "subject") {
      nextCtx.subjectTitle = scrubPotentialPii(opts.source.title).slice(0, 120);
    }
  }

  if (nextCtx.domain === "subject" && opts.documentMatched) {
    const unitFromAnswer =
      opts.unitExplained ||
      opts.answer
        .match(/\b(UNIT\s+(?:IV|III|II|I|V|VI))\s+[—–-]\s+/i)?.[1]
        ?.toUpperCase()
        .replace(/\s+/g, " ") ||
      "";
    if (unitFromAnswer) {
      nextCtx.lastUnit = unitFromAnswer;
      const merged = nextCtx.explainedUnits.includes(unitFromAnswer)
        ? nextCtx.explainedUnits
        : [...nextCtx.explainedUnits, unitFromAnswer];
      nextCtx.explainedUnits = UNIT_ORDER.filter((u) => merged.includes(u));
    }
  }

  if (nextCtx.domain === "regulation" && opts.documentMatched) {
    const clauseFromAnswer =
      opts.clauseCited ||
      opts.answer.match(/Clause\s+([0-9]+(?:\.[0-9]+)?(?:\([a-z0-9]+\))?)\s*:/i)?.[1] ||
      "";
    if (clauseFromAnswer) nextCtx.lastClause = clauseFromAnswer;
  }

  let nextEntities: ResultEntity[] = [];
  if (
    (res.kind === "ordinal_resolved" || Boolean(res.resolvedFromListNote)) &&
    prevState.lastResultEntities.some((e) => e.kind === "semester_course")
  ) {
    // Keep the semester course list available so consecutive ordinal picks ("1st subject" -> "3rd subject" -> "2nd lab") work!
    nextEntities = prevState.lastResultEntities;
  } else if (opts.entities && opts.entities.length > 0) {
    nextEntities = opts.entities.slice(0, MAX_RESULT_ENTITIES).map(compactEntity);
    if (
      nextCtx.domain === "subject" &&
      nextCtx.semesterNumber === undefined &&
      nextEntities[0]?.sem !== undefined
    ) {
      nextCtx.semesterNumber = nextEntities[0].sem;
    }
  } else if (nextCtx.domain === "semester_catalogue" && opts.documentMatched) {
    const parsedSem = parseSemesterResultEntitiesFromAnswer(opts.answer);
    nextEntities = parsedSem ? parsedSem.entities.map(compactEntity) : [];
  } else if (opts.source && opts.documentMatched) {
    const kind: ResultEntityKind =
      nextCtx.domain === "regulation"
        ? "regulation_booklet"
        : nextCtx.domain === "notices"
          ? "notice_item"
          : nextCtx.domain === "academic_calendar"
            ? "calendar_row"
            : nextCtx.domain === "institutional_info"
              ? "institutional_page"
              : "subject_doc";
    nextEntities = [
      compactEntity(
        {
          index: 0,
          ...(nextCtx.subjectSection ? { section: nextCtx.subjectSection } : {}),
          kind,
          id: opts.source.id,
          reg: opts.source.regulation || nextCtx.regulation,
          prog: nextCtx.programme,
          dept: opts.source.department || nextCtx.department,
          ...(nextCtx.semesterNumber !== undefined ? { sem: nextCtx.semesterNumber } : {}),
          code: opts.source.subjectCode || nextCtx.subjectCode,
          title: opts.source.title,
          docType: opts.source.documentType,
          ...(opts.source.pdfUrl ? { pdfUrl: opts.source.pdfUrl } : {}),
          ...(opts.source.sourcePage ? { sourcePage: opts.source.sourcePage } : {}),
          ...(nextCtx.lastClause ? { clause: nextCtx.lastClause } : {}),
        },
        0,
      ),
    ];
  } else if (!res.topicSwitched && opts.status === "clarification_needed") {
    nextEntities = prevState.lastResultEntities;
  }

  const nextPending = inferPendingClarification(opts, nextCtx, nextTurn);
  const entityIds = nextEntities
    .slice(0, 5)
    .map((e) => e.id)
    .filter(Boolean);
  const nextHist: CompactTurnMeta[] = [
    ...prevState.conversationHistory,
    { turn: nextTurn, role: "user" as const, domain: nextCtx.domain },
    {
      turn: nextTurn,
      role: "assistant" as const,
      domain: nextCtx.domain,
      ...(entityIds.length > 0 ? { entityIds } : {}),
    },
  ].slice(-MAX_COMPACT_HISTORY);

  return {
    schemaVersion: "4.4.0",
    sessionId: prevState.sessionId,
    turnCount: nextTurn,
    activeContext: nextCtx,
    conversationHistory: nextHist,
    lastResultEntities: nextEntities.slice(0, MAX_RESULT_ENTITIES),
    pendingClarification: nextPending,
    summaryArchive: buildCompactSummaryArchive(nextCtx, nextTurn),
  };
}

export function buildSignedEnvelope(
  state: ConversationState,
  sessionId: string,
  ttlMs = DEFAULT_ENVELOPE_TTL_MS,
): SignedContextEnvelope {
  const sidHash = hashSessionId(sessionId);
  const exp = Date.now() + ttlMs;

  const baseState: ConversationState = {
    schemaVersion: "4.4.0",
    sessionId,
    turnCount: state.turnCount,
    activeContext: {
      ...state.activeContext,
      subjectTitle: scrubPotentialPii(state.activeContext.subjectTitle).slice(0, 120),
    },
    conversationHistory: state.conversationHistory.slice(-MAX_COMPACT_HISTORY),
    lastResultEntities: state.lastResultEntities.slice(0, MAX_RESULT_ENTITIES).map(compactEntity),
    pendingClarification: state.pendingClarification,
    ...(state.summaryArchive
      ? {
          summaryArchive: scrubPotentialPii(state.summaryArchive).slice(
            0,
            MAX_SUMMARY_ARCHIVE_CHARS,
          ),
        }
      : {}),
  };

  const signCandidate = (st: ConversationState): SignedContextEnvelope => {
    const payload = JSON.stringify(st);
    return {
      v: 1,
      sidHash,
      exp,
      state: st,
      sig: signContextPayload(payload),
    };
  };

  let candidate = signCandidate(baseState);
  if (Buffer.byteLength(JSON.stringify(candidate), "utf8") <= MAX_CONTEXT_ENVELOPE_BYTES) {
    return candidate;
  }

  // Step 1: Trim oldest conversationHistory metadata
  for (const histCap of [6, 2, 0]) {
    const trimmed: ConversationState = {
      ...candidate.state,
      conversationHistory: candidate.state.conversationHistory.slice(-histCap),
    };
    candidate = signCandidate(trimmed);
    if (Buffer.byteLength(JSON.stringify(candidate), "utf8") <= MAX_CONTEXT_ENVELOPE_BYTES) {
      return candidate;
    }
  }

  // Step 2: Trim tail result entities while keeping top entities
  for (const entCap of [15, 10, 5, 1, 0]) {
    const trimmed: ConversationState = {
      ...candidate.state,
      lastResultEntities: candidate.state.lastResultEntities.slice(0, entCap),
    };
    candidate = signCandidate(trimmed);
    if (Buffer.byteLength(JSON.stringify(candidate), "utf8") <= MAX_CONTEXT_ENVELOPE_BYTES) {
      return candidate;
    }
  }

  // Step 3: Trim summaryArchive and pendingClarification candidates if still over cap
  const minimalState: ConversationState = {
    schemaVersion: "4.4.0",
    sessionId,
    turnCount: candidate.state.turnCount,
    activeContext: candidate.state.activeContext,
    conversationHistory: [],
    lastResultEntities: [],
    pendingClarification: candidate.state.pendingClarification
      ? {
          kind: candidate.state.pendingClarification.kind,
          originalIntent: candidate.state.pendingClarification.originalIntent,
          partialContext: candidate.state.pendingClarification.partialContext,
          missingFields: candidate.state.pendingClarification.missingFields,
          askedAtTurn: candidate.state.pendingClarification.askedAtTurn,
        }
      : null,
  };
  return signCandidate(minimalState);
}
