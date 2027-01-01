/**
 * RIVA Quality Engine & Compound Multi-Part Question Splitter (v4.4 — R5)
 *
 * Responsibilities:
 *   1. `splitCompoundQuestion()` — splits safe multi-part compound queries (max 3 parts)
 *      ONLY when distinct independent intents/topics are joined, with strict single-intent
 *      "and" / "&" exclusion guards (SPEC §3.5).
 *   2. `generateFollowUpSuggestions()` — produces 2–4 concise, context-aware next prompts
 *      tailored to the active domain and returned entities.
 *   3. `verifyResponseQuality()` — validates non-empty grounded answers, strict identity
 *      consistency, safe official URLs, and citation presence when `documentMatched === true`.
 */

import type { ActiveContext, ResultEntity } from "./riva-context";
import { parseStructuredIntent, type HighLevelIntent, type ParsedIntent } from "./riva-intent-v4";
import type { SourceProvenance } from "./riva-knowledge";
import {
  detectBranch,
  extractAllRegulations,
  extractSubjectCodes,
  type StrictRetrievalResult,
} from "./riva-retrieval";
import { safeExternalUrl } from "./riva-security";

export type AskQualityChecks = {
  identityVerified: boolean;
  citationsPresent: boolean;
  compoundPartsCovered?: number | undefined;
  aiGrounded: boolean;
};

export type CompoundSplitResult = {
  isCompound: boolean;
  parts: string[];
  reason: string;
};

export type QualityVerifyOptions = {
  query: string;
  answer: string;
  answerFound: boolean;
  documentMatched: boolean;
  status: string;
  reason: string;
  activeContext?: ActiveContext | undefined;
  provenance?: SourceProvenance[] | undefined;
  sourceUrl?: string | undefined;
  pdfUrl?: string | undefined;
  source?: StrictRetrievalResult["source"] | undefined;
  aiMeta?:
    | {
        usedAi: boolean;
        provider: string;
        fallbackReason?: string | undefined;
      }
    | undefined;
  compoundPartsCovered?: number | undefined;
  intent?: HighLevelIntent | undefined;
  resultEntities?: ResultEntity[] | undefined;
  sameSemesterSubjects?:
    | Array<{ code: string; title: string; reg: string; dept: string; sem: number }>
    | undefined;
  availableUnits?: string[] | undefined;
};

export type QualityVerifyResult = {
  qualityChecks: AskQualityChecks;
  followUpSuggestions: string[];
};

const BACK_REFERENCE_RE =
  /\b(?:its|their|they|them|these|those|this|that|same|above|previous|former|latter)\b/i;

const SINGLE_INTENT_EXCLUSION_PATTERNS: Array<[string, RegExp]> = [
  [
    "comparison_or_difference",
    /\b(?:compare|comparison|difference\s+between|versus|\bvs\.?\b|differ(?:ent)?\s+(?:from|between))\b/i,
  ],
  [
    "hostel_and_bus_combined",
    /\bhostel\b[^?!.;]{0,40}\b(?:bus|transport)\b|\b(?:bus|transport)\b[^?!.;]{0,40}\bhostel\b/i,
  ],
  [
    "attendance_and_condonation",
    /\battendance\b[^?!.;]{0,80}\b(?:condon(?:ation|ed)|medical|minimum\s+percentage)\b|\b(?:condon(?:ation|ed)|medical)\b[^?!.;]{0,80}\battendance\b/i,
  ],
  [
    "periods_and_credits",
    /\b(?:periods?|l\s*[/-]\s*t\s*[/-]\s*p|\bltp\b)\b[^?!.;]{0,20}\b(?:and|&)\b[^?!.;]{0,20}\bcredits?\b|\bcredits?\b[^?!.;]{0,20}\b(?:and|&)\b[^?!.;]{0,20}\b(?:periods?|l\s*[/-]\s*t\s*[/-]\s*p|\bltp\b)\b/i,
  ],
  [
    "subjects_and_labs_same_sem",
    /\b(?:theory|subjects?|courses?|papers?)\s+(?:and|&)\s+(?:labs?|laborator(?:y|ies)|practicals?)\b|\b(?:labs?|laborator(?:y|ies)|practicals?)\s+(?:and|&)\s+(?:theory|subjects?|courses?|papers?)\b/i,
  ],
  [
    "same_syllabus_sections",
    /\b(?:objectives?|outcomes?|units?|unit[\s-]*wise(?:\s+syllabus)?|headings?|topics?|text\s*books?|experiments?)\s+(?:and|&)\s+(?:course\s+)?(?:objectives?|outcomes?|units?|headings?|topics?|text\s*books?|experiments?|pdf)\b|\bsyllabus\s+(?:and|&)\s+(?:course\s+)?(?:outcomes?|objectives?|text\s*books?|units?)\b/i,
  ],
  [
    "promotion_detention_readmission",
    /\b(?:promotion|promoted|detention|detained)\b[^?!.;]{0,30}\b(?:promotion|promoted|detention|detained|readmission)\b/i,
  ],
  [
    "internal_and_external_marks",
    /\b(?:internal|sessional|cie)\b[^?!.;]{0,35}\b(?:external|see|end\s+exam(?:ination)?)\b|\b(?:external|see)\b[^?!.;]{0,35}\b(?:internal|sessional|cie)\b/i,
  ],
  [
    "ltp_and_period_words",
    /\blecture\s*,\s*tutorial\s+(?:and|&)\s+practical\b|\btutorial\s+(?:and|&)\s+practical\b|\btheory\s+(?:and|&)\s+practical\b/i,
  ],
  [
    "assessment_and_grading_pairs",
    /\b(?:assignment|assignments)\s+(?:and|&)\s+(?:quiz|quizzes|mid)\b|\b(?:grades?|grading)\b[^?!.;]{0,25}\b(?:credits?|sgpa|cgpa)\b|\bhonou?rs?\s+(?:and|&)\s+minor\b|\binternship\s+(?:and|&)\s+project\b|\bproject\s+(?:and|&)\s+internship\b/i,
  ],
  [
    "dept_and_sem_or_negated_fields",
    /\b(?:department|branch)\s+(?:and|&)\s+(?:semester|regulation)\b|\b(?:semester|regulation)\s+(?:and|&)\s+(?:department|branch)\b|\bwhich\s+(?:page|tab|section|link)\b|\bwithout\s+credits?\s+(?:and|&)\s+(?:l\s*[/-]\s*t\s*[/-]\s*p|ltp|periods?)\b|\bcredits?\s+(?:and|&)\s+(?:l\s*[/-]\s*t\s*[/-]\s*p|ltp)\b/i,
  ],
  [
    "registration_and_withdrawal",
    /\b(?:course\s+)?registration\s+(?:and|&)\s+(?:withdrawal|elective)\b|\bwithdrawal\s+(?:and|&)\s+registration\b/i,
  ],
  [
    "supplementary_and_eligibility",
    /\bsupplementary\b[^?!.;]{0,50}\beligib|\beligib[^?!.;]{0,50}\bsupplementary\b|\band\s+what\s+are\s+(?:the\s+)?(?:eligibility\s+)?conditions?\b/i,
  ],
  [
    "same_fee_categories",
    /\bcategory[\s-]*a\b[^?!.;]{0,30}\bcategory[\s-]*b\b|\bconvener\b[^?!.;]{0,30}\bmanagement\b/i,
  ],
  ["odd_and_even_calendar", /\bodd\b[^?!.;]{0,25}\beven\b|\beven\b[^?!.;]{0,25}\bodd\b/i],
  ["sgpa_and_cgpa", /\bsgpa\b[^?!.;]{0,20}\bcgpa\b|\bcgpa\b[^?!.;]{0,20}\bsgpa\b/i],
  [
    "syllabus_and_pdf_single",
    /\bsyllabus\s+(?:and|&)\s+(?:pdf|official\s+pdf|link)\b|\btitle\s+of\b[^?!.;]{0,60}\band\s+where\b/i,
  ],
  ["timetable_and_dates", /\btimetable\s+(?:and|&)\s+(?:its\s+)?dates?\b/i],
  ["dual_regulation_single_code", /\b(?:and\s+also|both|side\s+by\s+side|don'?t\s+mix)\b/i],
];

function classifyPartTopic(rawPart: string): {
  bucket: string;
  parsed: ParsedIntent;
  regs: string[];
  codes: Array<{ key: string; raw: string }>;
  branch: string;
  wordCount: number;
  isCalendarLike: boolean;
} {
  const clean = rawPart.trim().replace(/^[?.,!\s]+|[?.,!\s]+$/g, "");
  const parsed = parseStructuredIntent(clean);
  const regs = extractAllRegulations(clean);
  const codes = extractSubjectCodes(clean);
  const branch = detectBranch(clean);
  const wordCount = clean.split(/\s+/).filter(Boolean).length;

  const isCalendarLike =
    parsed.intent === "academic_calendar_query" ||
    (/\bcalendar\b/i.test(clean) &&
      codes.length === 0 &&
      (Boolean(parsed.semesterType) ||
        Boolean(parsed.studyYear) ||
        Boolean(parsed.calendarProgramme) ||
        Boolean(parsed.academicYear)));

  let bucket = `${parsed.intent}`;
  if (codes.length === 1 && codes[0]) {
    bucket = `subject:${codes[0].key}:${regs[0] ?? ""}`;
  } else if (isCalendarLike) {
    bucket = `calendar:${regs[0] ?? ""}:${parsed.semesterType ?? ""}`;
  } else if (parsed.intent === "institutional_info") {
    const cleanLower = clean.toLowerCase();
    if (/\b(hostel|mess|accommodation|room\s+rent)\b/.test(cleanLower)) {
      bucket = "inst:hostel";
    } else if (/\b(bus|buses|transport|route|routes)\b/.test(cleanLower)) {
      bucket = "inst:transport";
    } else {
      bucket = `inst:${parsed.institutionalSubtopic ?? "general"}`;
    }
  } else if (parsed.intent === "regulation_qa") {
    bucket = `regulation:${regs[0] ?? ""}`;
  } else if (parsed.intent === "semester_catalogue") {
    bucket = `semester:${regs[0] ?? ""}:${branch}:${parsed.semesterNumber ?? ""}`;
  } else if (parsed.intent === "calculator") {
    bucket = `calculator:${parsed.calculatorCue ?? "general"}`;
  }

  return { bucket, parsed, regs, codes, branch, wordCount, isCalendarLike };
}

/**
 * Splits safe compound multi-part questions (max 3 parts) ONLY when distinct
 * independent intents/topics are joined. Preserves single-intent "and" / "&" queries intact.
 */
export function splitCompoundQuestion(question: string): CompoundSplitResult {
  const clean = String(question ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean || clean.length < 10) {
    return { isCompound: false, parts: [clean], reason: "too_short" };
  }

  // 1) Explicit single-intent "and"/"&" exclusion guards
  for (const [guardName, rx] of SINGLE_INTENT_EXCLUSION_PATTERNS) {
    if (rx.test(clean)) {
      return { isCompound: false, parts: [clean], reason: `excluded:${guardName}` };
    }
  }

  // 2) Guard against multi-branch or multi-regulation single semester query ("R24 CSE and ECE 4th sem")
  const wholeRegs = Array.from(new Set(extractAllRegulations(clean)));
  const wholeParsed = parseStructuredIntent(clean);
  if (
    wholeParsed.intent === "semester_catalogue" &&
    (wholeRegs.length >= 2 ||
      /\b(?:cse|ece|eee|it|me|ce|csm|csd|cso|csbs|aids|ai|chemical|qtc)\s+(?:and|&)\s+(?:cse|ece|eee|it|me|ce|csm|csd|cso|csbs|aids|ai|chemical|qtc)\b/i.test(
        clean,
      ))
  ) {
    return { isCompound: false, parts: [clean], reason: "excluded:multi_branch_or_reg_semester" };
  }

  // 3) Tokenize only at top-level conjunction boundaries (never inside commas)
  const rawSegments = clean
    .split(/\s*(?:;\s*|\s+(?:and|&)\s+)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);

  if (rawSegments.length < 2 || rawSegments.length > 3) {
    return {
      isCompound: false,
      parts: [clean],
      reason: rawSegments.length > 3 ? "too_many_segments" : "single_segment",
    };
  }

  // 4) Never split if any trailing segment relies on a back-reference pronoun ("its", "their", "that")
  for (let i = 1; i < rawSegments.length; i++) {
    const seg = rawSegments[i]!;
    if (BACK_REFERENCE_RE.test(seg)) {
      return { isCompound: false, parts: [clean], reason: "excluded:back_reference_pronoun" };
    }
  }

  // 5) Validate each segment is an independent, meaningful question/topic
  const infos = rawSegments.map((seg) => classifyPartTopic(seg));

  if (
    infos[0]?.codes.length === 1 &&
    infos.every((i) => i.codes.length === 1 && i.codes[0]?.key === infos[0]?.codes[0]?.key)
  ) {
    return { isCompound: false, parts: [clean], reason: "excluded:multi_reg_same_code" };
  }

  for (const info of infos) {
    if (info.wordCount < 2 && info.codes.length === 0) {
      return { isCompound: false, parts: [clean], reason: "fragment_too_short" };
    }
    // Reject bare noun fragments like "medical condonation", "its dates", "bus", "periods"
    if (
      info.wordCount <= 2 &&
      info.codes.length === 0 &&
      info.regs.length === 0 &&
      info.parsed.intent === "institutional_info" &&
      info.parsed.institutionalSubtopic === "general"
    ) {
      return { isCompound: false, parts: [clean], reason: "non_independent_fragment" };
    }
    // Guard against splitting "Computer Science and Engineering" or "AI and ML" or "AI and Data Science"
    if (
      /\b(?:computer\s+science|electronics|electrical|artificial\s+intelligence|training|rules|terms)$/i.test(
        rawSegments[0]!,
      ) ||
      /^(?:engineering|communication|business|data\s+science|machine\s+learning|placements|regulations|conditions)\b/i.test(
        rawSegments[1]!,
      )
    ) {
      return { isCompound: false, parts: [clean], reason: "excluded:proper_noun_phrase" };
    }
  }

  // Ensure segments don't all collapse to the exact same topic bucket (unless distinct subject codes)
  const uniqueBuckets = new Set(infos.map((i) => i.bucket));
  if (uniqueBuckets.size < infos.length) {
    return { isCompound: false, parts: [clean], reason: "same_topic_bucket" };
  }

  // Ensure segments have clear independent domain/topic cues (avoid splitting single-sentence prose)
  const allIndependent = infos.every((info) => {
    if (info.codes.length >= 1) return true;
    if (info.isCalendarLike) return true;
    if (info.parsed.intent !== "institutional_info") return true;
    return info.bucket !== "inst:general";
  });
  if (!allIndependent) {
    return { isCompound: false, parts: [clean], reason: "ambiguous_part_intent" };
  }

  const normalizedParts = rawSegments.map((s) => s.replace(/^[?.,!\s]+|[,\s]+$/g, "").trim());
  return {
    isCompound: true,
    parts: normalizedParts,
    reason: "compound_distinct_intents",
  };
}

function expandSlashCodeTokens(rawCode: string): string[] {
  const clean = rawCode.toUpperCase().trim();
  if (!clean) return [];
  if (!clean.includes("/")) return [clean.replace(/[\s\-_.]+/g, "")];
  const m = clean.match(/^([A-Z/]+?)(\d{2,3}[A-Z]?)$/);
  if (!m?.[1] || !m[2]) return [clean.replace(/[\s\-_./]+/g, "")];
  return m[1]
    .split("/")
    .filter(Boolean)
    .map((p) => `${p}${m[2]}`);
}

/**
 * Generates up to 4 grounded, context-aware follow-up question suggestions tailored to the
 * current domain, active identifiers, verified same-semester sibling subjects, and real units.
 * Never returns generic low-value prompts ("Periods and credits?", "Course outcomes",
 * "Course objectives", "Which semester?", "Original PDF").
 */
export function generateFollowUpSuggestions(
  context: ActiveContext | undefined,
  intent: HighLevelIntent | undefined,
  answerFound: boolean,
  resultEntities?: ResultEntity[] | undefined,
  sameSemesterSubjects?:
    | Array<{ code: string; title: string; reg: string; dept: string; sem: number }>
    | undefined,
  availableUnits?: string[] | undefined,
): string[] {
  const domain = context?.domain ?? "none";
  const reg = context?.regulation || "R24";
  const dept =
    context?.department && context.department !== "INSTITUTIONAL" ? context.department : "CSE";
  const code = context?.subjectCode || "";

  const pushUnique = (list: string[], candidate: string) => {
    const clean = candidate.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!list.some((x) => x.toLowerCase() === key)) list.push(clean);
  };

  if (!answerFound) {
    if (domain === "subject" && code) {
      return [`R24 ${code} syllabus`, `R20 ${code} syllabus`, `${reg} ${dept} 3rd sem subjects`].slice(0, 4);
    }
    return [
      "R24 CSE 3rd sem subjects",
      "R24 CS215 syllabus",
      "R24 B.Tech attendance rules",
      "What is the B.Tech tuition fee?",
    ];
  }

  if (domain === "semester_catalogue") {
    const suggestions: string[] = [];
    if (resultEntities && resultEntities.length > 0) {
      for (const ent of resultEntities) {
        if (!ent.code) continue;
        const primaryCode = ent.code.includes("/") ? (expandSlashCodeTokens(ent.code)[0] ?? ent.code) : ent.code;
        pushUnique(suggestions, `${ent.reg || reg} ${primaryCode} syllabus`);
        if (suggestions.length >= 3) break;
      }
    }
    if (context?.semesterScope === "labs") {
      pushUnique(suggestions, "Only theory?");
    } else if (context?.semesterScope === "theory_only") {
      pushUnique(suggestions, "Only labs?");
    } else if (suggestions.length < 4) {
      pushUnique(suggestions, "Only labs?");
    }
    if (suggestions.length < 4) pushUnique(suggestions, `${reg} attendance rules`);
    return suggestions.slice(0, 4);
  }

  if (domain === "subject" && code) {
    const suggestions: string[] = [];
    const currentTokens = new Set(expandSlashCodeTokens(code));
    const currentUnit = (context?.lastUnit || "").toUpperCase().replace(/\s+/g, " ").trim();
    const realUnits = (availableUnits ?? []).map((u) => u.toUpperCase().replace(/\s+/g, " ").trim()).filter(Boolean);

    // Build verified sibling subjects from exact same (reg, dept, sem)
    const siblings: string[] = [];
    if (sameSemesterSubjects && sameSemesterSubjects.length > 0 && context?.semesterNumber) {
      for (const sib of sameSemesterSubjects) {
        if (sib.reg.toUpperCase() !== reg.toUpperCase()) continue;
        if (sib.dept.toUpperCase() !== dept.toUpperCase()) continue;
        if (sib.sem !== context.semesterNumber) continue;
        const sibTokens = expandSlashCodeTokens(sib.code);
        if (sibTokens.some((tok) => currentTokens.has(tok))) continue;
        const cleanCode = sib.code.includes("/") ? (sibTokens[0] ?? sib.code) : sib.code;
        if (!/^[A-Z]{2,5}\d{2,3}[A-Z]?$/i.test(cleanCode)) continue;
        pushUnique(siblings, `Explore ${sib.reg.toUpperCase()} ${cleanCode.toUpperCase()}`);
      }
    }

    // If student is inspecting a specific unit, blend unit/topic next-steps with verified siblings
    if (currentUnit && realUnits.length > 0) {
      const idx = realUnits.indexOf(currentUnit);
      if (idx >= 0 && idx + 1 < realUnits.length && realUnits[idx + 1]) {
        pushUnique(suggestions, `Show ${code} ${realUnits[idx + 1]}`);
      }
      pushUnique(suggestions, `Topics in ${code} ${currentUnit}`);
      for (const s of siblings) {
        if (suggestions.length >= 4) break;
        pushUnique(suggestions, s);
      }
    } else {
      // Subject overview -> prioritize up to 4 verified same-semester sibling subjects!
      for (const s of siblings) {
        if (suggestions.length >= 4) break;
        pushUnique(suggestions, s);
      }
      if (suggestions.length < 4 && realUnits.length > 0 && realUnits[0]) {
        pushUnique(suggestions, `Show ${code} ${realUnits[0]}`);
      }
      if (suggestions.length < 4 && realUnits.length > 1 && realUnits[1]) {
        pushUnique(suggestions, `Show ${code} ${realUnits[1]}`);
      }
    }

    if (suggestions.length === 0) {
      pushUnique(suggestions, `${reg} attendance rules`);
    }
    return suggestions.slice(0, 4);
  }

  if (domain === "regulation") {
    return [
      `${reg} SGPA & CGPA calculation`,
      `${reg} minimum credits for promotion`,
      `Convert 8.5 CGPA to percentage under ${reg}`,
      "Show latest examination notifications",
    ].slice(0, 4);
  }

  if (domain === "academic_calendar") {
    return [
      "Show latest examination notifications",
      `${reg} B.Tech II Year Even semester calendar`,
      `${reg} attendance rules`,
    ];
  }

  if (domain === "exam_timetable" || domain === "notices") {
    return [
      "Academic Calendar 2026-27",
      "Where can I check semester exam results?",
      "R24 B.Tech attendance rules",
    ];
  }

  if (domain === "calculator") {
    return [
      "Convert 8.5 CGPA to percentage under R24",
      "If I attended 42 out of 65 classes, how many more classes do I need for 75%?",
      "R24 B.Tech attendance rules",
    ];
  }

  if (domain === "general_educational") {
    return ["Give a simple example", "Explain step by step", "Summarize in 3 key points"];
  }

  if (domain === "general_conversation") {
    return [
      "R24 CS221 syllabus",
      "Explain recursion simply",
      "Write a Python binary search",
      "How to prepare for placements?",
    ];
  }

  if (intent === "catalogue_stats") {
    return [
      "PDFs grouped by regulation",
      "Available official PDFs for CSE department",
      "R24 CSE 3rd sem subjects",
    ];
  }

  return [
    "R24 CSE 3rd sem subjects",
    "R24 CS221 syllabus",
    "R24 B.Tech attendance rules",
    "What is the B.Tech tuition fee?",
  ];
}

/**
 * Validates groundedness, strict identity consistency, official URL safety, and
 * citation presence before returning an `/api/public/ask` response.
 */
export function verifyResponseQuality(opts: QualityVerifyOptions): QualityVerifyResult {
  const answerTrimmed = String(opts.answer ?? "").trim();
  let identityVerified = true;

  if (opts.answerFound && answerTrimmed.length === 0) {
    identityVerified = false;
  }

  // Verify all emitted URLs are safe official links and NEVER emit broken GRC%20Policy.pdf
  const urlsToCheck: string[] = [];
  if (opts.sourceUrl) urlsToCheck.push(opts.sourceUrl);
  if (opts.pdfUrl) urlsToCheck.push(opts.pdfUrl);
  if (opts.source?.pdfUrl) urlsToCheck.push(opts.source.pdfUrl);
  if (opts.source?.sourcePage) urlsToCheck.push(opts.source.sourcePage);
  for (const p of opts.provenance ?? []) {
    if (p.pdfUrl) urlsToCheck.push(p.pdfUrl);
    if (p.sourcePage) urlsToCheck.push(p.sourcePage);
  }
  for (const u of urlsToCheck) {
    if (!u) continue;
    if (/GRC%20Policy\.pdf/i.test(u) || !safeExternalUrl(u)) {
      identityVerified = false;
      break;
    }
  }

  // Verify strict identity alignment when single-document response matches active context
  if (
    identityVerified &&
    opts.documentMatched &&
    !opts.compoundPartsCovered &&
    opts.status !== "comparison_ready" &&
    opts.activeContext &&
    opts.source
  ) {
    const ctxReg = opts.activeContext.regulation;
    const srcReg = opts.source.regulation;
    if (ctxReg && srcReg && /^R\d{2}$/i.test(ctxReg) && /^R\d{2}$/i.test(srcReg)) {
      if (ctxReg.toUpperCase() !== srcReg.toUpperCase()) {
        identityVerified = false;
      }
    }
    const ctxCode = opts.activeContext.subjectCode;
    const srcCode = opts.source.subjectCode;
    if (
      opts.activeContext.domain === "subject" &&
      ctxCode &&
      srcCode &&
      !ctxCode.includes("/") &&
      !srcCode.includes("/")
    ) {
      const nCtx = ctxCode.toUpperCase().replace(/[\s\-_./]+/g, "");
      const nSrc = srcCode.toUpperCase().replace(/[\s\-_./]+/g, "");
      if (nCtx !== nSrc) {
        identityVerified = false;
      }
    }
  }

  const isGeneralEducational = opts.reason.startsWith("general_educational");
  const hasCitations =
    isGeneralEducational ||
    !opts.documentMatched ||
    (Array.isArray(opts.provenance) && opts.provenance.length > 0) ||
    Boolean(opts.sourceUrl || opts.pdfUrl || opts.source?.id);

  const aiGrounded = opts.aiMeta?.usedAi && !isGeneralEducational ? identityVerified : true;

  const qualityChecks: AskQualityChecks = {
    identityVerified,
    citationsPresent: hasCitations,
    ...(opts.compoundPartsCovered !== undefined
      ? { compoundPartsCovered: opts.compoundPartsCovered }
      : {}),
    aiGrounded,
  };

  const followUpSuggestions = generateFollowUpSuggestions(
    opts.activeContext,
    opts.intent,
    opts.answerFound,
    opts.resultEntities,
    opts.sameSemesterSubjects,
    opts.availableUnits,
  );

  return { qualityChecks, followUpSuggestions };
}
