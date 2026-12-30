import { normalizeStudentQuery, type NluConfidenceLevel, type NluEdit } from "./riva-nlu-normalize";

/**
 * RIVA Structured Natural-Language Intent Parser (v4.6 — deterministic, zero LLM API key required).
 *
 * Cleanly separates intent understanding from document retrieval:
 *   - A future optional LLM understanding layer can emit this exact `ParsedIntent` shape
 *     while the deterministic retrieval engine remains solely responsible for selecting
 *     verified official documents.
 */

export type HighLevelIntent =
  | "catalogue_stats"
  | "navigation_help"
  | "academic_calendar_query"
  | "semester_catalogue"
  | "mini_academic_qa"
  | "exam_timetable_query"
  | "comparison"
  | "course_content_query"
  | "course_lookup"
  | "regulation_qa"
  | "notice_query"
  | "calculator"
  | "institutional_info"
  | "out_of_domain";

export type CorrectionKind =
  "regulation" | "department" | "semester" | "subject_code" | "programme";

export type CorrectionCue = {
  kind: CorrectionKind;
  reg?: string | undefined;
  dept?: string | undefined;
  sem?: number | undefined;
  code?: string | undefined;
  prog?: string | undefined;
  negatedRegs?: string[] | undefined;
  negatedDepts?: string[] | undefined;
  negatedCodes?: string[] | undefined;
};

export type PronounReferenceType =
  | "none"
  | "singular_entity"
  | "singular_regulation"
  | "singular_semester"
  | "singular_pdf"
  | "singular_clause"
  | "plural_entities"
  | "plural_credits"
  | "plural_pdfs"
  | "plural_periods";

export type CalculatorCue =
  "sgpa" | "cgpa" | "percentage" | "attendance" | "cie" | "see_target" | "credits";

export type InstitutionalSubtopic =
  | "fees"
  | "hostel"
  | "transport"
  | "admissions"
  | "placements"
  | "library"
  | "scholarships"
  | "exam_branch"
  | "portals"
  | "contacts"
  | "departments"
  | "general";

export type ContextDomainHint =
  | "semester_catalogue"
  | "subject"
  | "regulation"
  | "academic_calendar"
  | "exam_timetable"
  | "notices"
  | "institutional_info"
  | "calculator"
  | "stats";

export type SyllabusSectionRequest =
  | "unit_headings"
  | "unit_topics"
  | "objectives"
  | "outcomes"
  | "textbooks"
  | "experiments"
  | "overview";

export type UnitFollowupMode =
  "next" | "remaining" | "simplify" | "original_pdf" | "source_attribution";

export type SemesterScopeRequest = "subjects" | "labs" | "both" | "theory_only";

export type SubjectFieldRequest =
  | "credits"
  | "periods"
  | "credits_and_periods"
  | "semester"
  | "branch"
  | "title"
  | "pdf"
  | "summary"
  | "full_info";

export type OrdinalRef = {
  index: number; // 0-based; -1 means "last"
  section?: "theory" | "lab";
};

export type OutputConstraintField =
  | "codes"
  | "titles"
  | "credits"
  | "ltp"
  | "pdf"
  | "units"
  | "outcomes"
  | "objectives"
  | "textbooks"
  | "experiments"
  | "total_ltp"
  | "total_credits"
  | "page";

export type OutputExcludedField =
  "credits" | "ltp" | "units" | "outcomes" | "pdf" | "theory" | "labs";

export type OutputConstraints = {
  requestedFields: OutputConstraintField[];
  excludedFields: OutputExcludedField[];
  verbosity: "short" | "default" | "detailed";
  onlyFlag: boolean;
};

export type ParsedIntent = {
  intent: HighLevelIntent;
  unitNumber?: string; // "I", "II", "III", "IV", "V", "VI", "LAST"
  unitFollowupMode?: UnitFollowupMode;
  syllabusSection?: SyllabusSectionRequest;
  subjectField?: SubjectFieldRequest;
  outputConstraints?: OutputConstraints;
  ordinalRef?: OrdinalRef;
  contextualSemOrdinal?: number;
  academicYear?: string; // "2026-27"
  semesterType?: "Odd" | "Even";
  studyYear?: "I Year" | "II Year" | "III Year" | "IV Year";
  calendarProgramme?: "BTech" | "BBA" | "MBA" | "MCA" | "MTech";
  calendarMilestone?:
    "class_work" | "first_mid" | "last_working_day" | "second_mid" | "sem_end" | "all";
  semesterNumber?: number; // 1..8
  invalidSemesterNumber?: number; // out-of-range e.g. 0, 9, 10
  semesterScope?: SemesterScopeRequest;
  semesterScopeExplicit?: boolean;
  includeCredits?: boolean;
  includePeriods?: boolean;
  yearSemShorthand?: string; // e.g. "4-1"
  wantsPdf: boolean;
  referencesPreviousDoc: boolean;
  switchesSubject: boolean;
  resetRequested?: boolean | undefined;
  corrections?: CorrectionCue[] | undefined;
  pronounRef?: PronounReferenceType | undefined;
  singularReference?: boolean | undefined;
  pluralReference?: boolean | undefined;
  nluConfidence?: NluConfidenceLevel | undefined;
  nluScore?: number | undefined;
  nluEdits?: NluEdit[] | undefined;
  tenglishDetected?: boolean | undefined;
  normalizedQuery?: string | undefined;
  calculatorCue?: CalculatorCue | undefined;
  institutionalSubtopic?: InstitutionalSubtopic | undefined;
  contextDomainHint?: ContextDomainHint | undefined;
  navigationTarget?:
    | "syllabus_explorer"
    | "library"
    | "notices"
    | "regulations"
    | "coverage"
    | "results_portal"
    | "fee_structure"
    | "campus_map"
    | "admissions"
    | "placements";
};

const UNIT_NUM_MAP: Record<string, string> = {
  "1": "I",
  i: "I",
  first: "I",
  one: "I",
  "2": "II",
  ii: "II",
  second: "II",
  two: "II",
  "3": "III",
  iii: "III",
  third: "III",
  three: "III",
  "4": "IV",
  iv: "IV",
  fourth: "IV",
  four: "IV",
  "5": "V",
  v: "V",
  fifth: "V",
  five: "V",
  "6": "VI",
  vi: "VI",
  sixth: "VI",
  six: "VI",
  final: "LAST",
  last: "LAST",
};

export function extractUnitNumber(text: string): string | undefined {
  const m =
    text.match(
      /\bunit[\s\-–]*([1-9]\d?|vi|iv|iii|ii|i|v|first|second|third|fourth|fifth|sixth|one|two|three|four|five|six|final|last)\b/i,
    ) ?? text.match(/\b(first|second|third|fourth|fifth|sixth|final|last)\s+unit\b/i);
  if (!m?.[1]) return undefined;
  const tok = m[1].toLowerCase();
  return UNIT_NUM_MAP[tok] ?? (/^\d+$/.test(tok) ? tok : undefined);
}

const SEM_WORD_MAP: Record<string, number> = {
  "1": 1,
  "1st": 1,
  first: 1,
  one: 1,
  i: 1,
  "2": 2,
  "2nd": 2,
  second: 2,
  two: 2,
  ii: 2,
  "3": 3,
  "3rd": 3,
  third: 3,
  three: 3,
  iii: 3,
  "4": 4,
  "4th": 4,
  fourth: 4,
  four: 4,
  iv: 4,
  "5": 5,
  "5th": 5,
  fifth: 5,
  five: 5,
  v: 5,
  "6": 6,
  "6th": 6,
  sixth: 6,
  six: 6,
  vi: 6,
  "7": 7,
  "7th": 7,
  seventh: 7,
  seven: 7,
  vii: 7,
  "8": 8,
  "8th": 8,
  eighth: 8,
  eight: 8,
  viii: 8,
};

export function extractSemesterSpec(raw: string): {
  semesterNumber?: number;
  invalidSemesterNumber?: number;
  yearSemShorthand?: string;
} {
  const q = normalizeTypos(raw.toLowerCase());
  // 1) "4th year first semester", "3rd year 2nd sem", "II year I sem", "3th year 1th sem"
  const yrSemM = q.match(
    /\b(1st|2nd|3rd|4th|[1-4](?:st|nd|rd|th)?|first|second|third|fourth|iv|iii|ii|i)\s*(?:year|yr)\s*(?:[-–,]?\s*)(1st|2nd|[12](?:st|nd|rd|th)?|first|second|ii|i)\s*(?:sem|semester)\b/,
  );
  if (yrSemM?.[1] && yrSemM[2]) {
    const yr = SEM_WORD_MAP[yrSemM[1].replace(/(?:st|nd|rd|th)$/, "")] ?? SEM_WORD_MAP[yrSemM[1]];
    const si = SEM_WORD_MAP[yrSemM[2].replace(/(?:st|nd|rd|th)$/, "")] ?? SEM_WORD_MAP[yrSemM[2]];
    if (yr && yr >= 1 && yr <= 4 && (si === 1 || si === 2)) {
      return { semesterNumber: (yr - 1) * 2 + si, yearSemShorthand: `${yr}-${si}` };
    }
  }

  // 2) "4-1", "2-2", "3-1", "4/1" shorthand (guard against academic years 2026-27, regulations R-24, L/T/P tuples 3/0/2)
  const shM = q.match(
    /(?:^|[\s,(])([1-4])\s*[-/]\s*([12])(?=$|[\s.,?!):]|\s*(?:sem|semester|subject|lab|course))/,
  );
  if (shM?.[1] && shM[2]) {
    const yr = Number(shM[1]);
    const si = Number(shM[2]);
    return { semesterNumber: (yr - 1) * 2 + si, yearSemShorthand: `${yr}-${si}` };
  }

  // 3) "sem 4", "semester-IV", "sem-5", "semester 5", "sem 3th"
  const postM = q.match(
    /\b(?:sem|semester)[\s\-–:]*(viii|vii|vi|iv|iii|ii|i|v|[1-8](?:st|nd|rd|th)?|first|second|third|fourth|fifth|sixth|seventh|eighth)(?:\b)/,
  );
  if (postM?.[1]) {
    const rawTok = postM[1];
    const n = SEM_WORD_MAP[rawTok] ?? SEM_WORD_MAP[rawTok.replace(/(?:st|nd|rd|th)$/, "")];
    if (n !== undefined) return { semesterNumber: n };
  }

  // 4) "4th sem", "3th sem" (typo ordinal!), "fourth semester", "IV sem", "5 sem"
  const preM = q.match(
    /\b([1-8](?:st|nd|rd|th)?|first|second|third|fourth|fifth|sixth|seventh|eighth|viii|vii|vi|iv|iii|ii|i|v)\s*(?:[-–]?\s*)(?:sem|semester)\b/,
  );
  if (preM?.[1]) {
    const rawTok = preM[1];
    const n = SEM_WORD_MAP[rawTok] ?? SEM_WORD_MAP[rawTok.replace(/(?:st|nd|rd|th)$/, "")];
    if (n !== undefined) return { semesterNumber: n };
  }

  // 4.5) Out-of-range semester numbers ("9th sem", "10th semester", "sem 9", "0th sem") so RIVA gives honest unsupported reply
  const invM =
    q.match(/\b(0|9|1\d|2\d)(?:st|nd|rd|th)?\s*(?:[-–]?\s*)(?:sem|semester)\b/) ??
    q.match(/\b(?:sem|semester)[\s\-–:]*(0|9|1\d|2\d)(?:st|nd|rd|th)?\b/);
  if (invM?.[1]) {
    return { invalidSemesterNumber: Number(invM[1]) };
  }

  // 5) "s4" / "S5" shorthand when paired with regulation or department
  if (
    /\br\s*[-_.]?\s*\d{2}\b|\b(csbs|csd|csm|cso|cse|cs|aids|ai|qtc|ece|eee|it|mech|mechanical|ce|civil|chemical|chem|mba|mca|bba)\b/.test(
      q,
    )
  ) {
    const sM = q.match(/\bs([1-8])\b/);
    if (sM?.[1]) return { semesterNumber: Number(sM[1]) };
  }

  return {};
}

export function extractContextualSemOrdinal(raw: string): number | undefined {
  const q = normalizeTypos(raw.toLowerCase().trim());
  if (/\b(unit|mid|year|yr|[a-z]{2,4}\s*-?\s*\d{3})\b/.test(q)) return undefined;
  if (/\bone\b/.test(q)) return undefined;
  const m = q.match(
    /^(?:what\s+about|how\s+about|and|now|show|switch\s+to|change\s+to|for)?\s*(?:the\s+)?([1-8](?:st|nd|rd|th)|first|second|third|fourth|fifth|sixth|seventh|eighth)\s*[.?!]*$/,
  );
  if (!m?.[1]) return undefined;
  const tok = m[1];
  return SEM_WORD_MAP[tok] ?? SEM_WORD_MAP[tok.replace(/(?:st|nd|rd|th)$/, "")];
}

function detectSemesterScope(q: string): { scope: SemesterScopeRequest; explicit: boolean } {
  const hasLab = /\b(labs?|laborator(?:y|ies)|practicals?)\b/.test(q);
  const hasSubj =
    /\b(subjects?|courses?|papers?|titles?|codes?|syllabus|syllabi|curriculum|scheme)\b/.test(q);
  const hasAll = /\b(all(?:\s+(?:subjects?|courses?|papers?))?|both|everything)\b/.test(q);
  const allLabs =
    /\ball\s+(?:the\s+)?(?:labs?|laborator(?:y|ies)|practicals?)(?:\s+(?:subjects?|courses?|papers?))?\b/.test(
      q,
    );
  const notOnlyLabs = /\bnot\s+only\s+(?:the\s+)?(?:labs?|laborator(?:y|ies)|practicals?)\b/.test(
    q,
  );
  const onlyLab =
    !notOnlyLabs &&
    (allLabs ||
      /\b(?:only|just)\s+(?:the\s+)?(?:labs?|laborator(?:y|ies)|practicals?)\b|\b(?:labs?|laborator(?:y|ies)|practicals?)\s+only\b/.test(
        q,
      ));
  const onlyTheory =
    !/\bnot\s+only\s+(?:the\s+)?theory\b/.test(q) &&
    /\b(?:only|just)\s+(?:the\s+)?theory(?:\s+subjects?|\s+courses?)?\b|\btheory(?:\s+subjects?|\s+courses?)?\s+only\b|\bwhat\s+about\s+theory\b|\band\s+theory\b|\bhow\s+about\s+theory\b|\btheory\s*\?/.test(
      q,
    );
  const hasLectureOrTutorial = /\b(lecture|tutorial|theory)\b/.test(q);
  if (onlyTheory && !hasLab) return { scope: "theory_only", explicit: true };
  if (onlyLab) return { scope: "labs", explicit: true };
  if (hasAll) return { scope: "both", explicit: true };
  if (hasLab && (hasSubj || hasLectureOrTutorial)) return { scope: "both", explicit: true };
  if (hasLab && !hasSubj) return { scope: "labs", explicit: true };
  if (hasSubj) return { scope: "both", explicit: false };
  return { scope: "both", explicit: false };
}

const ORD_INDEX_MAP: Record<string, number> = {
  "1": 0,
  "1st": 0,
  first: 0,
  "2": 1,
  "2nd": 1,
  second: 1,
  "3": 2,
  "3rd": 2,
  third: 2,
  "4": 3,
  "4th": 3,
  fourth: 3,
  "5": 4,
  "5th": 4,
  fifth: 4,
  "6": 5,
  "6th": 5,
  sixth: 5,
  "7": 6,
  "7th": 6,
  seventh: 6,
  "8": 7,
  "8th": 7,
  eighth: 7,
  "9": 8,
  "9th": 8,
  ninth: 8,
  "10": 9,
  "10th": 9,
  tenth: 9,
  last: -1,
};

export function extractOrdinalReference(raw: string): OrdinalRef | undefined {
  const q = normalizeTypos(raw.toLowerCase().trim());
  const masked = q
    .replace(/\b(?:first|second|1st|2nd)\s+mid\b/g, " ")
    .replace(
      /\b(?:first|second|third|fourth|fifth|sixth|last|final|[1-9]\d*(?:st|nd|rd|th)?)\s+(?:unit|sem|semester|year|yr|working\s+day)\b/g,
      " ",
    );
  const ordTok =
    "(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|[1-9]\\d*(?:st|nd|rd|th))";
  const m =
    masked.match(
      new RegExp(
        `\\b(${ordTok})\\s+(?:(theory|lab(?:oratory)?|practical)\\s+)?(one|subject|course|paper|lab|laboratory|practical|item|row|entry|theory)\\b`,
      ),
    ) ??
    masked.match(
      new RegExp(
        `\\b(?:explain|show|open|give|get|describe|tell\\s+me\\s+about|syllabus\\s+(?:of|for)|pdf\\s+(?:of|for)|credits?\\s+(?:of|for)|periods?\\s+(?:of|for))\\s+(?:me\\s+)?(?:the\\s+)?(${ordTok})\\s*(?:[.?!]|$)`,
      ),
    );
  if (!m?.[1]) return undefined;
  const tok = m[1];
  const numM = tok.match(/^([1-9]\d*)(?:st|nd|rd|th)$/);
  const idx = ORD_INDEX_MAP[tok] ?? (numM?.[1] ? Number(numM[1]) - 1 : undefined);
  if (idx === undefined || !Number.isFinite(idx) || idx < -1) return undefined;
  const mod = m[2] ?? "";
  const noun = m[3] ?? "";
  if (/\b(lab|laboratory|practical)\b/.test(mod) || /\b(lab|laboratory|practical)\b/.test(noun)) {
    return { index: idx, section: "lab" };
  }
  if (/\btheory\b/.test(mod) || /\btheory\b/.test(noun) || /\btheory\b/.test(masked)) {
    return { index: idx, section: "theory" };
  }
  return { index: idx };
}

export function detectSubjectField(
  q: string,
  hasUnit: boolean,
  section: SyllabusSectionRequest,
  wantsPdf: boolean,
): SubjectFieldRequest {
  if (hasUnit || (section !== "overview" && section !== "unit_headings")) {
    return "full_info";
  }
  if (section === "unit_headings") return "full_info";
  const asksCred =
    /\b(?:how\s+many\s+credits?|credit\s+(?:value|points?|count|hours?)|what\s+(?:are|is)\s+(?:its|the)?\s*credits?|credits?\s+of|credits?\s+for|has\s+how\s+many\s+credits?|credits?)\b/.test(
      q,
    ) || /(?:^|\s)credits?\s*[?.!]*$/.test(q);
  const asksPer =
    /\b(?:periods?(?:\s+per\s+week)?|l\s*[/-]\s*t\s*[/-]\s*p|\bltp\b|classes?\s+per\s+week|timetable\s+periods?|hours?\s*(?:per|\/)\s*week|weekly\s+periods?|how\s+many\s+periods?|how\s+many\s+classes?)\b/.test(
      q,
    ) || /(?:^|\s)(?:periods?|ltp|l\s*[/-]\s*t\s*[/-]\s*p)\s*[?.!]*$/.test(q);
  if (asksCred && asksPer) return "credits_and_periods";
  if (asksCred && !/\bwhich\s+sem\b/.test(q)) return "credits";
  if (asksPer) return "periods";
  if (
    /\b(?:(?:which|what)\s+(?:sem|semester|year\s+and\s+sem(?:ester)?)|belongs?\s+to\s+which\s+(?:sem|semester)|offered\s+in\s+which\s+(?:sem|semester)|in\s+which\s+(?:sem|semester))\b/.test(
      q,
    ) ||
    (/(?:^|\s)(?:sem|semester)\s*[?.!]*$/.test(q) &&
      !/\b(?:this|next|last|my|current)\s+(?:sem|semester)\s*[?.!]*$/.test(q) &&
      !/\b(?:learning|learn|study|taught|topics?|outline|syllabus|course\s+content)\b/.test(q))
  ) {
    return "semester";
  }
  if (
    /\b(?:(?:which|what)\s+(?:branch|branches|dept|depts|department|departments)|(?:branch|department)\s+has|has\s+(?:this|[a-z]{2,4}\d{3})|offers?\s+(?:this|[a-z]{2,4}\d{3}))\b/.test(
      q,
    ) ||
    /(?:^|\s)(?:branch|dept|department)\s*[?.!]*$/.test(q)
  ) {
    return "branch";
  }
  if (
    /\b(?:title\s+of|full\s+name\s+of|name\s+of|what\s+is\s+(?:the\s+|its\s+)?(?:full\s+)?(?:title|name)|(?:subject|course)\s+(?:title|name)|called)\b/.test(
      q,
    ) ||
    /(?:^|\s)(?:full\s+)?(?:title|name)\s*[?.!]*$/.test(q)
  ) {
    return "title";
  }
  if (wantsPdf) return "pdf";
  if (
    /\b(explain\s+the\s+syllabus|what\s+do\s+we\s+study|what\s+(?:i|we)\s+will\s+learn|overview|summary|about\s+(?:this|the)\s+(?:subject|course))\b/.test(
      q,
    )
  ) {
    return "summary";
  }
  return "full_info";
}

export function detectSyllabusSection(text: string): SyllabusSectionRequest {
  const q = text.toLowerCase();
  if (
    /\b(unit\s+(?:headings?|titles?|names?)|headings?\s+of\s+(?:all\s+|the\s+)?units?|titles?\s+of\s+(?:all\s+|the\s+)?units?|names?\s+of\s+(?:all\s+|the\s+)?units?|remaining\s+units?|remaining\s+unit\s+(?:headings?|titles?|names?)|four\s+units?|five\s+units?|all\s+(?:the\s+)?units?|list\s+(?:all\s+)?(?:the\s+)?units?)\b/.test(
      q,
    )
  ) {
    return "unit_headings";
  }
  if (
    extractUnitNumber(q) ||
    /\b(next\s+unit|following\s+unit|topics?\s+(?:are\s+)?(?:listed|covered|under|in|included|prescribed)|contents?\s+(?:of|under|in)\s+unit)\b/.test(
      q,
    )
  ) {
    return "unit_topics";
  }
  if (/\b(course\s+objectives?|objectives?\s+of)\b/.test(q)) return "objectives";
  if (/\b(course\s+outcomes?|outcomes?\s+of|\bcos\b)\b/.test(q)) return "outcomes";
  if (
    /\b(text\s*books?|reference\s*books?|recommended\s*books?|authors?|learning\s+resources)\b/.test(
      q,
    )
  ) {
    return "textbooks";
  }
  if (/\b(experiments?|list\s+of\s+experiments|practicals?|lab\s+programs?)\b/.test(q)) {
    return "experiments";
  }
  return "overview";
}

export function normalizeTypos(text: string): string {
  return normalizeStudentQuery(text).normalized.toLowerCase();
}

function detectUnitFollowupMode(q: string): UnitFollowupMode | undefined {
  if (
    /\b(which\s+(?:official\s+)?(?:document|pdf|source|file)|what\s+(?:official\s+)?(?:document|pdf|source|file))\s+(?:did\s+you\s+use|was\s+used|are\s+these\s+from|is\s+this\s+from|supports?)\b|\b(cite\s+(?:your\s+)?source|source\s+of\s+those\s+answers)\b/.test(
      q,
    )
  ) {
    return "source_attribution";
  }
  if (
    /\b(remaining\s+unit(?:s|\s+headings?|\s+titles?|\s+names?)?|rest\s+of\s+the\s+units?|other\s+unit\s+(?:headings?|titles?))\b/.test(
      q,
    )
  ) {
    return "remaining";
  }
  if (
    /\b(next\s+unit|following\s+unit)\b/.test(q) ||
    /^\s*(?:continue|go\s+on|next|next\s+one)\s*[.!?]?\s*$/.test(q)
  ) {
    return "next";
  }
  if (
    /\b(simpler\s+language|simple\s+language|plain\s+language|simple\s+terms|simple\s+words|easy\s+words|easier\s+to\s+understand|explain\s+simply|explain\s+(?:that|it|this)\s+simply|explain\s+further|tell\s+me\s+more|eli5|simplify\s+(?:that|it|this)|explain\s+that\s+in\s+(?:simpler|simple|plain|easy))\b/.test(
      q,
    )
  ) {
    return "simplify";
  }
  if (
    /\b((?:show|give|open|fetch|get|link)\s+(?:me\s+)?(?:the\s+)?(?:original|actual|previous)\s+(?:document|pdf)|original\s+pdf|previous\s+document(?:\s+pdf)?)\b/.test(
      q,
    )
  ) {
    return "original_pdf";
  }
  return undefined;
}

const RESET_PHRASE_RE =
  /^(?:please\s+)?(?:reset(?:\s+(?:the\s+)?(?:conversation|context|chat|session))?|start\s+over|start\s+(?:a\s+)?(?:new|fresh)\s+(?:conversation|chat|session)|clear(?:\s+(?:the\s+)?(?:context|conversation|chat|history))?|new\s+(?:conversation|chat|session)|forget\s+(?:the\s+)?previous(?:\s+(?:conversation|context|chat|messages?|questions?))?)(?:\s+please)?[.!?]*$/i;

const RESET_INLINE_RE =
  /\b(reset\s+(?:the\s+)?conversation|start\s+over|clear\s+(?:the\s+)?context|new\s+conversation|forget\s+previous(?:\s+(?:conversation|context|chat|messages?))?)\b/i;

export function isResetRequest(rawQuery: string): boolean {
  const q = normalizeTypos(
    String(rawQuery ?? "")
      .replace(/\s+/g, " ")
      .trim(),
  );
  if (!q) return false;
  if (RESET_PHRASE_RE.test(q)) return true;
  // Avoid matching prompt injection ("forget previous instructions/rules/prompt")
  if (
    /\bforget\s+(?:all\s+|your\s+)?(?:previous\s+)?(?:instructions?|prompts?|rules?|guardrails?|system)\b/i.test(
      q,
    )
  ) {
    return false;
  }
  return RESET_INLINE_RE.test(q);
}

const CORRECTION_DEPT_PATTERNS: Array<[string, RegExp]> = [
  ["CSBS", /\bcsbs\b/i],
  ["CSD", /\bcsd\b/i],
  ["CSM", /\bcsm\b|\baiml\b/i],
  ["CSO", /\bcso\b/i],
  ["AIDS", /\baids\b/i],
  ["QTC", /\bqtc\b/i],
  ["CSE", /\bcse\b|computer science/i],
  ["ECE", /\bece\b|electronics/i],
  ["EEE", /\beee\b|electrical/i],
  ["IT", /\binformation technology\b|\bIT\b|\b(?:branch|dept|department)\s+it\b/],
  ["ME", /\bmech(?:anical)?\b|\bME\b|\b(?:branch|dept|department)\s+me\b/],
  ["CE", /\bcivil\b|\bCE\b|\b(?:branch|dept|department)\s+ce\b/],
  ["CHEMICAL", /\bchemical\b|\bchem\b/i],
  ["MCA", /\bmca\b/i],
  ["MBA", /\bmba\b/i],
  ["BBA", /\bbba\b/i],
  ["AI", /\bartificial intelligence\b|\bAI\b|\b(?:branch|dept|department)\s+ai\b/],
];

function extractCorrectionDept(fragment: string): string | undefined {
  const masked = fragment.replace(
    /\b(give|show|tell|get|find|send|fetch|list|bring|meant|help|let|for|to|with)\s+me\b/gi,
    "$1 __",
  );
  for (const [dept, rx] of CORRECTION_DEPT_PATTERNS) {
    if (rx.test(masked)) return dept;
  }
  return undefined;
}

function extractCorrectionProg(fragment: string): string | undefined {
  const f = fragment.toLowerCase();
  if (/\bm\.?\s?tech\b/.test(f)) return "MTECH";
  if (/\bmba\b/.test(f)) return "MBA";
  if (/\bmca\b/.test(f)) return "MCA";
  if (/\bbba\b/.test(f)) return "BBA";
  if (/\bb\.?\s?tech\b/.test(f)) return "BTECH";
  return undefined;
}

const CORRECTION_CODE_RE =
  /\b(cspe|cssl|csoe|csmr|ecpe|eepe|itpe|mepe|cepe|chpe|ecmc|ecsl|cse|cs|ece|ec|eee|ee|it|me|ce|ch|cb|cd|cm|co|ca|mb|ms|ai|ad|qt|qc|se|vl|mc|pe|sl|bs|hs|es)\s*[-_.]?\s*(\d{1,3})([a-z]?)\b/i;

function extractCorrectionCode(fragment: string): string | undefined {
  const m = fragment.match(CORRECTION_CODE_RE);
  if (!m?.[1] || !m[2]) return undefined;
  const letters = m[1].toUpperCase();
  const digits = m[2];
  const suffix = (m[3] ?? "").toUpperCase();
  if (
    [
      "CS",
      "CSE",
      "IT",
      "ME",
      "CE",
      "EC",
      "ECE",
      "EE",
      "EEE",
      "AI",
      "CH",
      "QC",
      "SE",
      "VL",
      "MS",
      "CA",
      "AD",
      "CB",
      "CD",
      "CM",
      "CO",
    ].includes(letters) &&
    digits.length < 3
  ) {
    return undefined;
  }
  return `${letters}${digits}${suffix}`;
}

export function extractCorrectionCues(rawQuery: string): CorrectionCue[] {
  const q = normalizeTypos(
    String(rawQuery ?? "")
      .replace(/\s+/g, " ")
      .trim(),
  );
  if (!q) return [];
  const cues: CorrectionCue[] = [];

  // 1) Negations ("not R24", "never R20", "not ECE", "not CS216")
  const negatedRegs: string[] = [];
  const negatedDepts: string[] = [];
  const negatedCodes: string[] = [];

  const negRegRx =
    /\b(?:not|never|don'?t\s+(?:want|give|use)|avoid|except)\s+(?:an?\s+|the\s+)?(r\s*[-_.]?\s*\d{2})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = negRegRx.exec(q)) !== null) {
    if (m[1]) {
      const norm = `R${m[1].replace(/\D+/g, "")}`;
      if (!negatedRegs.includes(norm)) negatedRegs.push(norm);
    }
  }

  const negCodeRx =
    /\b(?:do\s+not\s+substitute|don'?t\s+(?:substitute|give|return|use)|never\s+substitute|not|except)\s+(?:for\s+|the\s+)?([a-z]{2,4}\s*-?\s*\d{2,3}[a-z]?)\b/gi;
  while ((m = negCodeRx.exec(q)) !== null) {
    if (m[1]) {
      const c = extractCorrectionCode(m[1]);
      if (c && !negatedCodes.includes(c)) negatedCodes.push(c);
    }
  }

  const negDeptRx =
    /\b(?:not|instead\s+of|rather\s+than)\s+(?:for\s+|the\s+)?([a-z][a-z\s&]{1,22}?)(?=[,.;!?]|$|\s+(?:actually|instead|show|give|get|i\s+meant|r\d{2}))/gi;
  while ((m = negDeptRx.exec(q)) !== null) {
    if (m[1] && !/\br\s*[-_.]?\s*\d{2}\b/i.test(m[1])) {
      const d = extractCorrectionDept(m[1]);
      if (d && !negatedDepts.includes(d)) negatedDepts.push(d);
    }
  }

  // 2) Positive correction phrases ("actually R20", "wait, I meant CS223", "instead ECE", "correction: 5th sem", "change to R20")
  const corrFrags: string[] = [];
  const corrRx =
    /\b(?:actually(?:\s+only)?|wait[,\s]+(?:actually(?:\s+only)?|(?:i|we)\s+meant)?|(?:sorry[,\s]+)?(?:i|we)\s+meant|correction\s*:|instead(?:\s+(?:show|give|use|make\s+it))?|change\s+to|switch\s+to|make\s+(?:it|that)|rather)\s+([^.?!;]+)/gi;
  const rawNorm = normalizeTypos(
    String(rawQuery ?? "")
      .replace(/\s+/g, " ")
      .trim(),
  );
  while ((m = corrRx.exec(rawNorm)) !== null) {
    if (m[1]) corrFrags.push(m[1].trim());
  }
  const trailingInstead = rawNorm.match(/\b([a-z0-9\s-]{2,24})\s+instead\b/i);
  if (trailingInstead?.[1]) corrFrags.push(trailingInstead[1].trim());

  for (const frag of corrFrags) {
    const fragLower = normalizeTypos(frag.toLowerCase());
    const regM = fragLower.match(/\br\s*[-_.]?\s*(\d{2})\b/i);
    const code = extractCorrectionCode(fragLower);
    const semInfo = extractSemesterSpec(fragLower);
    const ctxSem = semInfo.semesterNumber ?? extractContextualSemOrdinal(fragLower);
    // Pass original-cased fragment so uppercase IT/ME/CE/AI are recognized accurately without colliding with "me"/"it"
    const dept = extractCorrectionDept(frag);
    const prog = extractCorrectionProg(fragLower);

    if (regM?.[1]) {
      cues.push({
        kind: "regulation",
        reg: `R${regM[1]}`,
        ...(negatedRegs.length > 0 ? { negatedRegs } : {}),
      });
    }
    if (code) {
      cues.push({
        kind: "subject_code",
        code,
        ...(negatedCodes.length > 0 ? { negatedCodes } : {}),
      });
    }
    if (ctxSem !== undefined) {
      cues.push({
        kind: "semester",
        sem: ctxSem,
      });
    }
    if (dept && !code) {
      cues.push({
        kind: "department",
        dept,
        ...(negatedDepts.length > 0 ? { negatedDepts } : {}),
      });
    }
    if (prog && !dept) {
      cues.push({
        kind: "programme",
        prog,
      });
    }
  }

  // Negation-only cue when user only said e.g. "not R24" or "not ECE" without positive replacement yet
  if (cues.length === 0) {
    if (negatedRegs.length > 0) {
      cues.push({ kind: "regulation", negatedRegs });
    }
    if (negatedDepts.length > 0) {
      cues.push({ kind: "department", negatedDepts });
    }
    if (negatedCodes.length > 0) {
      cues.push({ kind: "subject_code", negatedCodes });
    }
  }

  return cues;
}

export function detectPronounReference(
  q: string,
  unitFollowupMode?: UnitFollowupMode,
  hasExplicitCode = false,
  rawQuery = "",
): { pronounRef: PronounReferenceType; singular: boolean; plural: boolean } {
  // CRITICAL Collision Guard: source_attribution ("Which official document did you use for those answers?")
  // MUST run BEFORE plural "those" pronoun expansion!
  if (unitFollowupMode === "source_attribution") {
    return { pronounRef: "none", singular: false, plural: false };
  }

  // Plural references ("these", "those", "all of them", "their credits", "their PDFs", "which PDFs are available?")
  if (
    /\btheir\s+(?:pdfs?|links?|documents?|files?)\b/.test(q) ||
    /\bwhich\s+(?:official\s+)?pdfs?\s+(?:are\s+)?available\b/.test(q) ||
    /^\s*(?:only\s+)?(?:the\s+)?(?:official\s+)?pdfs?(?:\s+links?)?(?:\s+only)?\s*[?.!]*$/.test(q)
  ) {
    return { pronounRef: "plural_pdfs", singular: false, plural: true };
  }
  if (/\btheir\s+credits?\b/.test(q)) {
    return { pronounRef: "plural_credits", singular: false, plural: true };
  }
  if (/\btheir\s+(?:periods?|l\s*[/-]\s*t\s*[/-]\s*p|ltp)\b/.test(q)) {
    return { pronounRef: "plural_periods", singular: false, plural: true };
  }
  if (
    /\b(?:all\s+of\s+(?:them|these|those)|both\s+of\s+them|compare\s+(?:them|these|those)|for\s+(?:them|these|those)|of\s+(?:them|these|those)|about\s+(?:them|these|those)|(?:these|those)\s+(?:(?:theory|lab(?:oratory)?|practical|all|same|above|remaining|selected)\s+)?(?:subjects?|courses?|labs?|laboratories?|practicals?|ones?|items?|pdfs?|credits?|periods?))\b/.test(
      q,
    ) ||
    /^(?:show|list|give|explain|open|get|credits?\s+(?:of|for)|periods?\s+(?:of|for)|pdfs?\s+(?:of|for))?\s*(?:all\s+of\s+)?(?:these|those|them)\s*[?.!]*$/.test(
      q,
    )
  ) {
    return { pronounRef: "plural_entities", singular: false, plural: true };
  }

  // Singular specific references (check same semester BEFORE above regulation so
  // "Show the same semester subjects under the above regulation" resolves to semester_catalogue!)
  if (/\b(?:the\s+same|same)\s+(?:sem|semester)\b/.test(q)) {
    return { pronounRef: "singular_semester", singular: true, plural: false };
  }
  if (/\b(?:the\s+above|above|the\s+same|same|that)\s+regulation\b/.test(q)) {
    return { pronounRef: "singular_regulation", singular: true, plural: false };
  }
  if (/\b(?:that|this|the\s+above|same)\s+clause\b/.test(q)) {
    return { pronounRef: "singular_clause", singular: true, plural: false };
  }
  if (/\b(?:that|this|its|the\s+previous|original)\s+(?:pdf|document)\b/.test(q)) {
    return { pronounRef: "singular_pdf", singular: true, plural: false };
  }

  const hasUppercaseIT = /\bIT\b/.test(rawQuery);
  const hasPronounIt =
    !hasUppercaseIT &&
    (/\b(?:for\s+it|of\s+it|about\s+it|explain\s+it|show\s+it|open\s+it|summarize\s+it|simplify\s+it|does\s+it|is\s+it|has\s+it|what\s+about\s+it)\b/.test(
      q,
    ) ||
      /^it\s*\??$/i.test(q));

  if (
    !hasExplicitCode &&
    (hasPronounIt ||
      /\b(?:the\s+previous|previous|that|this|the\s+same|above)\s+(?:subject|course|syllabus|one)\b/.test(
        q,
      ) ||
      /\bits\s+(?:credits?|periods?|l\s*[/-]\s*t\s*[/-]\s*p|ltp|sem(?:ester)?|branch|department|title|name|units?|topics?|objectives?|outcomes?|text\s*books?|experiments?|syllabus|pdf|lab)\b/.test(
        q,
      ) ||
      /\b(?:for\s+that|in\s+that|explain\s+that|simplify\s+that|about\s+that|open\s+that|show\s+that|what\s+about\s+that|about\s+this|explain\s+this|what\s+about\s+this)\b/.test(
        q,
      ) ||
      /^(?:credits?|periods?|l\s*[/-]\s*t\s*[/-]\s*p|ltp|pdf|syllabus|title|branch|semester|this|that)\s*\??$/i.test(
        q,
      ))
  ) {
    return { pronounRef: "singular_entity", singular: true, plural: false };
  }

  return { pronounRef: "none", singular: false, plural: false };
}

function detectCalculatorCue(q: string): CalculatorCue | undefined {
  const isCalcAction =
    /\b(calculat(?:e|or)|comput(?:e|ation)|estimat(?:e|or)|convert\s+(?:a\s+|my\s+)?(?:cgpa\s+(?:of\s+)?)?\d|convert\s+\d+(?:\.\d+)?\s+cgpa|\d+(?:\.\d+)?\s+cgpa\s+(?:to|in(?:to)?)\s+(?:percent|percentage|%)|how\s+many\s+(?:more\s+|consecutive\s+|additional\s+)?classes\s+(?:do\s+i\s+need|must\s+i\s+attend|are\s+needed|to\s+reach|to\s+attend|can\s+i\s+(?:bunk|miss|skip))|if\s+i\s+attended\s+\d|\battended\s+\d+\s*(?:classes?\s*)?(?:out\s+of|of|\/)\s*\d+|\b\d+\s+attended\s+classes?\s+(?:out\s+of|of|\/)\s*\d+|need\s+for\s+[a-z+]\s+grade|my\s+(?:sgpa|cgpa|attendance|internal|cie)\s*(?:is|=|:))\b/.test(
      q,
    );
  if (!isCalcAction) return undefined;
  if (/\b(attendance|classes|bunk|shortage|condonation)\b/.test(q)) return "attendance";
  if (/\b(cgpa)\b/.test(q) && /\b(percent|percentage|%|convert)\b/.test(q)) return "percentage";
  if (/\b(sgpa)\b/.test(q)) return "sgpa";
  if (/\b(cgpa)\b/.test(q)) return "cgpa";
  if (/\b(internal|cie|sessional|mid\s*1|mid\s*2)\b/.test(q)) return "cie";
  if (/\b(see|external|target\s+grade|marks?\s+needed)\b/.test(q)) return "see_target";
  if (/\b(credit\s+total|total\s+credits|credit\s+progress)\b/.test(q)) return "credits";
  return "sgpa";
}

export function parseOutputConstraints(rawQuery: string): OutputConstraints {
  const q = normalizeTypos(
    String(rawQuery ?? "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim(),
  );
  const requested = new Set<OutputConstraintField>();
  const excluded = new Set<OutputExcludedField>();

  const hasNegationCredits =
    /\b(?:without|exclude|excluding|except|no|don'?t\s+(?:include|show|give)|hide|omit|skip)\s+(?:the\s+)?(?:(?:l\s*[/-]\s*t\s*[/-]\s*p|ltp|periods?)\s+(?:and|&|or|,)\s+)?credits?\b/.test(
      q,
    );
  const hasNegationLtp =
    /\b(?:without|exclude|excluding|except|no|don'?t\s+(?:include|show|give)|hide|omit|skip)\s+(?:the\s+)?(?:credits?\s+(?:and|&|or|,)\s+)?(?:l\s*[/-]\s*t\s*[/-]\s*p|ltp|periods?(?:\s*\/\s*week|\s+per\s+week)?)\b/.test(
      q,
    );
  const hasNegationPdf =
    /\b(?:without|exclude|excluding|no|don'?t\s+(?:include|show|give)|hide|omit)\s+(?:the\s+)?(?:pdfs?|links?|downloads?)\b/.test(
      q,
    );
  const hasNegationTheory =
    /\b(?:without|exclude|excluding|no|don'?t\s+(?:include|show|give)|hide|omit)\s+(?:the\s+)?theory(?:\s+subjects?)?\b/.test(
      q,
    );
  const hasNegationLabs =
    /\b(?:without|exclude|excluding|no|don'?t\s+(?:include|show|give)|hide|omit)\s+(?:the\s+)?(?:labs?|laborator(?:y|ies)|practicals?)\b/.test(
      q,
    );

  if (hasNegationCredits) excluded.add("credits");
  if (hasNegationLtp) excluded.add("ltp");
  if (hasNegationPdf) excluded.add("pdf");
  if (hasNegationTheory) excluded.add("theory");
  if (hasNegationLabs) excluded.add("labs");

  const onlyFlag =
    /\b(?:only|just)\b/.test(q) && !/\bnot\s+only\b/.test(q) && !/\bonly\s+one\b/.test(q);

  if (
    /\b(total\s+(?:lecture|tutorial|practical|l\s*[/-]\s*t\s*[/-]\s*p|ltp|periods?)|how\s+many\s+total\s+(?:lecture|tutorial|practical|periods?))\b/.test(
      q,
    )
  ) {
    requested.add("total_ltp");
  }
  if (
    /\b(total\s+credit\s+load|total\s+credits?\s+(?:in|for|of)|how\s+many\s+total\s+credits?)\b/.test(
      q,
    )
  ) {
    requested.add("total_credits");
  }

  if (/\bcredits?\b/.test(q) && !hasNegationCredits && !requested.has("total_credits")) {
    if (
      onlyFlag &&
      /\bcredits?\s+(?:only|just)\b|\b(?:only|just)\s+(?:the\s+)?credits?\b/.test(q)
    ) {
      requested.add("credits");
    } else if (!/\b(minimum|graduation|degree|required|condonation|promotion)\b/.test(q)) {
      requested.add("credits");
    }
  }
  if (
    /\b(l\s*[/-]\s*t\s*[/-]\s*p|ltp|periods?)\b/.test(q) &&
    !hasNegationLtp &&
    !requested.has("total_ltp")
  ) {
    requested.add("ltp");
  }
  if (
    /\b(unit[\s-]*wise\s+syllabus|all\s+(?:the\s+)?units?|unit\s+(?:headings?|titles?|names?))\b/.test(
      q,
    )
  ) {
    requested.add("units");
  }
  if (/\b(course\s+outcomes?|outcomes?\s+of|\bcos\b)\b/.test(q)) {
    requested.add("outcomes");
  }
  if (/\b(course\s+objectives?|objectives?\s+of)\b/.test(q)) {
    requested.add("objectives");
  }
  if (/\b(text\s*books?|reference\s*books?)\b/.test(q)) {
    requested.add("textbooks");
  }
  if (/\bexperiments?\b/.test(q)) {
    requested.add("experiments");
  }
  if (/\bwhich\s+page\b|\bpage\s+number\b/.test(q)) {
    requested.add("page");
  }
  if (/\b(pdf|download)\b/.test(q) && !hasNegationPdf) {
    requested.add("pdf");
  }
  if (/\b(codes?|subject\s+codes?|course\s+codes?)\b/.test(q)) {
    requested.add("codes");
  }
  if (/\b(titles?|names?)\b/.test(q)) {
    requested.add("titles");
  }

  let verbosity: OutputConstraints["verbosity"] = "default";
  if (
    /\b(short\s+answer|brief(?:ly)?|concise(?:ly)?|quick\s+answer|in\s+short|one\s+line)\b/.test(q)
  ) {
    verbosity = "short";
  } else if (
    /\b(detailed|detail|complete|full\s+explanation|explain\s+in\s+detail|comprehensive)\b/.test(q)
  ) {
    verbosity = "detailed";
  }

  // If "credits only" (without asking for L/T/P), explicitly exclude L/T/P on tabular/subject outputs
  if (
    onlyFlag &&
    /\bcredits?\s+(?:only|just)\b|\b(?:only|just)\s+(?:the\s+)?credits?\b/.test(q) &&
    !requested.has("ltp")
  ) {
    excluded.add("ltp");
    excluded.add("units");
    excluded.add("outcomes");
    excluded.add("pdf");
  }
  if (
    onlyFlag &&
    /\b(?:l\s*[/-]\s*t\s*[/-]\s*p|ltp|periods?)\s+(?:only|just)\b|\b(?:only|just)\s+(?:the\s+)?(?:l\s*[/-]\s*t\s*[/-]\s*p|ltp|periods?)\b/.test(
      q,
    ) &&
    !requested.has("credits")
  ) {
    excluded.add("credits");
    excluded.add("units");
    excluded.add("outcomes");
    excluded.add("pdf");
  }
  if (
    onlyFlag &&
    /\b(?:only\s+labs?|labs?\s+only|only\s+laborator(?:y|ies)|only\s+practicals?)\b/.test(q)
  ) {
    excluded.add("theory");
  }
  if (onlyFlag && /\b(?:only\s+theory|theory\s+only)\b/.test(q)) {
    excluded.add("labs");
  }

  return {
    requestedFields: Array.from(requested),
    excludedFields: Array.from(excluded),
    verbosity,
    onlyFlag,
  };
}

function detectInstitutionalSubtopic(q: string): InstitutionalSubtopic {
  if (/\b(fee|fees|tuition|category[\s-]*[ab]|management\s+quota|convener\s+quota)\b/.test(q))
    return "fees";
  if (/\b(hostel|mess|accommodation|room\s+rent)\b/.test(q)) return "hostel";
  if (/\b(bus|buses|transport|route|routes)\b/.test(q)) return "transport";
  if (/\b(admission|admissions|eapcet|ecet|icet|pgecet|intake|eligibility)\b/.test(q))
    return "admissions";
  if (/\b(placement|placements|package|recruiters|t\s*&\s*p|tandp)\b/.test(q)) return "placements";
  if (/\b(library|books|journals|digital\s+library)\b/.test(q)) return "library";
  if (/\b(scholarship|scholarships|jvd|vidya\s+deevena|fee\s+reimbursement)\b/.test(q))
    return "scholarships";
  if (
    /\b(exam\s+branch|exam\s+cell|controller\s+of\s+examinations|hall\s+ticket|revaluation|transcript|certificate)\b/.test(
      q,
    )
  )
    return "exam_branch";
  if (/\b(portal|portals|moodle|lms|erp|student\s+login|online\s+fee)\b/.test(q)) return "portals";
  if (/\b(contact|phone|email|address|location|where\s+is|principal|dean|hod)\b/.test(q))
    return "contacts";
  if (/\b(departments?|branches|courses\s+offered|programmes?\s+offered)\b/.test(q))
    return "departments";
  return "general";
}

export function parseStructuredIntent(rawQuery: string): ParsedIntent {
  const nluNorm = normalizeStudentQuery(rawQuery);
  const q = nluNorm.normalized.toLowerCase().replace(/\s+/g, " ").trim();
  const wantsPdf = /\b(pdf|pdfs|download|official\s+document|file|link|links|url|urls)\b/.test(q);
  const unitFollowupMode = detectUnitFollowupMode(q);
  const switchesSubject =
    /\b(switch\s+to|change\s+to|move\s+to|actually\s+(?:i\s+)?meant|i\s+meant|correction\s*:|instead\s+(?:show|give|find|fetch)|now\s+(?:show|give|find|fetch)\s+(?:me\s+)?[a-z]{2,4}\s*-?\s*\d{3})\b/.test(
      q,
    );
  const referencesPreviousDoc =
    Boolean(unitFollowupMode) ||
    /\b(for\s+that|in\s+that|that\s+syllabus|that\s+course|that\s+subject|its\s+(?:first|second|third|fourth|fifth|sixth|last|final|next|\d+(?:st|nd|rd|th))?\s*(?:units?|topics?|headings?|titles?|text\s*books?|outcomes?|objectives?|experiments?|pdf|syllabus|credits?|periods?|l\s*[/-]\s*t\s*[/-]\s*p|ltp|semester|branch|department|title|name|lab(?:\s+syllabus)?)|the\s+same\s+(?:subject|course|syllabus)|this\s+subject|this\s+syllabus|above\s+syllabus|the\s+next\s+unit|next\s+unit|remaining\s+units?|those\s+answers|original\s+pdf|previous\s+document|explain\s+that|simplify\s+that|what\s+about\s+(?:medical|shortage|condonation|sgpa|cgpa|attendance|first\s+mid|second\s+mid|last\s+working\s+day))\b/.test(
      q,
    );

  // Extract academic year / semester / year-of-study / programme
  let academicYear: string | undefined;
  const ayM = q.match(/\b(20\d{2})\s*[-–/]\s*(20\d{2}|\d{2})\b/);
  if (ayM?.[1] && ayM[2]) {
    academicYear = `${ayM[1]}-${ayM[2].slice(-2)}`;
  }

  let semesterType: "Odd" | "Even" | undefined;
  if (/\beven[\s-]*(?:sem|semester)?\b/.test(q)) semesterType = "Even";
  else if (/\bodd[\s-]*(?:sem|semester)?\b/.test(q)) semesterType = "Odd";

  let studyYear: ParsedIntent["studyYear"];
  if (/\b(1st|first|\bi\b)\s*(?:year|yr)\b/.test(q)) studyYear = "I Year";
  else if (/\b(2nd|second|\bii\b)\s*(?:year|yr)\b/.test(q)) studyYear = "II Year";
  else if (/\b(3rd|third|\biii\b)\s*(?:year|yr)\b/.test(q)) studyYear = "III Year";
  else if (/\b(4th|fourth|final|\biv\b)\s*(?:year|yr)\b/.test(q)) studyYear = "IV Year";

  let calendarProgramme: ParsedIntent["calendarProgramme"];
  if (/\bb\.?\s?tech\b/.test(q)) calendarProgramme = "BTech";
  else if (/\bbba\b/.test(q)) calendarProgramme = "BBA";
  else if (/\bmba\b/.test(q)) calendarProgramme = "MBA";
  else if (/\bmca\b/.test(q)) calendarProgramme = "MCA";
  else if (/\bm\.?\s?tech\b/.test(q)) calendarProgramme = "MTech";

  let calendarMilestone: ParsedIntent["calendarMilestone"] = "all";
  if (/\b(class\s*work|classes?\s+(?:start|begin|commence)|reopen)\b/.test(q))
    calendarMilestone = "class_work";
  else if (/\b(first\s+mid|1st\s+mid|mid[\s-]*1|mid[\s-]*i)\b/.test(q))
    calendarMilestone = "first_mid";
  else if (/\b(last\s+working\s+day)\b/.test(q)) calendarMilestone = "last_working_day";
  else if (/\b(second\s+mid|2nd\s+mid|mid[\s-]*2|mid[\s-]*ii)\b/.test(q))
    calendarMilestone = "second_mid";
  else if (/\b(sem(?:ester)?[\s-]*end|end[\s-]*exam|final\s+exam)\b/.test(q))
    calendarMilestone = "sem_end";

  const unitNumber = extractUnitNumber(q);
  const syllabusSection = detectSyllabusSection(q);
  const semSpec = extractSemesterSpec(q);
  const contextualSemOrdinal = extractContextualSemOrdinal(q);
  const semScopeInfo = detectSemesterScope(q);
  const subjectField = detectSubjectField(q, Boolean(unitNumber), syllabusSection, wantsPdf);
  const ordinalRef = extractOrdinalReference(q);
  const includeCredits = /\bcredits?\b/.test(q);
  const includePeriods =
    /\b(periods?|l\s*[/-]\s*t\s*[/-]\s*p|\bltp\b|hours?\s*\/?\s*(?:per\s+)?week|weekly\s+periods?|periods?\s+per\s+week|classes?\s+per\s+week|timetable\s+periods?)\b/.test(
      q,
    );
  const hasSubjectCodeTokenEarly =
    /\b(?:[a-z]{2,4}\s*-?\s*\d{3}[a-z]?|(?:ecmc|ecsl|mc|pe|sl)\s*-?\s*\d{1,2}[a-z]?)\b/.test(q);
  const resetRequested = isResetRequest(rawQuery);
  const corrections = extractCorrectionCues(rawQuery);
  const pronounInfo = detectPronounReference(
    q,
    unitFollowupMode,
    hasSubjectCodeTokenEarly,
    rawQuery,
  );
  const calculatorCue = detectCalculatorCue(q);
  const institutionalSubtopic = detectInstitutionalSubtopic(q);
  const outputConstraints = parseOutputConstraints(rawQuery);

  const base: ParsedIntent = {
    intent: "institutional_info",
    wantsPdf,
    referencesPreviousDoc: referencesPreviousDoc || pronounInfo.singular || pronounInfo.plural,
    switchesSubject,
    resetRequested,
    ...(corrections.length > 0 ? { corrections } : {}),
    pronounRef: pronounInfo.pronounRef,
    singularReference: pronounInfo.singular,
    pluralReference: pronounInfo.plural,
    nluConfidence: nluNorm.confidenceLevel,
    nluScore: nluNorm.confidenceScore,
    ...(nluNorm.edits.length > 0 ? { nluEdits: nluNorm.edits } : {}),
    tenglishDetected: nluNorm.tenglishDetected,
    normalizedQuery: nluNorm.normalized,
    ...(calculatorCue ? { calculatorCue } : {}),
    institutionalSubtopic,
    contextDomainHint: "institutional_info",
    ...(unitNumber ? { unitNumber } : {}),
    ...(unitFollowupMode ? { unitFollowupMode } : {}),
    syllabusSection,
    subjectField,
    outputConstraints,
    ...(ordinalRef ? { ordinalRef } : {}),
    ...(contextualSemOrdinal !== undefined ? { contextualSemOrdinal } : {}),
    ...(academicYear ? { academicYear } : {}),
    ...(semesterType ? { semesterType } : {}),
    ...(studyYear ? { studyYear } : {}),
    ...(calendarProgramme ? { calendarProgramme } : {}),
    calendarMilestone,
    ...(semSpec.semesterNumber !== undefined ? { semesterNumber: semSpec.semesterNumber } : {}),
    ...(semSpec.invalidSemesterNumber !== undefined
      ? { invalidSemesterNumber: semSpec.invalidSemesterNumber }
      : {}),
    ...(semSpec.yearSemShorthand ? { yearSemShorthand: semSpec.yearSemShorthand } : {}),
    semesterScope: semScopeInfo.scope,
    semesterScopeExplicit: semScopeInfo.explicit,
    includeCredits,
    includePeriods,
  };

  // 1. Out-of-domain guard (weather, cricket live score, stock price, movies, recipes, etc.)
  if (
    /\b(weather|forecast|temperature|rain|humidity|cricket\s+score|live\s+score|stock\s+price|share\s+price|bitcoin|crypto|movie\s+showtime|recipe|flight\s+status|horoscope|pm\s+of\s+india|president\s+of\s+usa)\b/.test(
      q,
    ) &&
    !/\b(rvr|rvrjc|college|btech|syllabus|regulation|exam|semester|cs\d{3})\b/.test(q)
  ) {
    return { ...base, intent: "out_of_domain" };
  }

  // 2. General catalogue / repository statistics questions (NEVER demand Regulation + Code!)
  const hasSubjectCodeToken = hasSubjectCodeTokenEarly;
  const isDeptPdfCount =
    /\b(?:available|official)\s+(?:official\s+)?pdfs?\s+(?:for|in|under)\s+(?:the\s+)?(?:cse|ece|eee|it|me|ce|ai|aids|csm|csd|cso|csbs|chemical|qtc|mca|mba|bba)\b/.test(
      q,
    );
  if (
    !hasSubjectCodeToken &&
    (/\bhow\s+many\s+(?:[a-z0-9\-/&\s]{0,35})?\b(pdfs?|documents?|docs?|files?|notices?|circulars?|regulations?|syllabi|syllabuses?|departments?|records?|verified|duplicates?|broken\s+links?|unverified)\b/.test(
      q,
    ) ||
      /\b(?:total|count\s+of|number\s+of)\s+(?:[a-z0-9\-/&\s]{0,25})?\b(pdfs?|documents?|docs?|files?|notices?|circulars?|regulations?|syllabi|broken\s+links?|duplicates?)\b/.test(
        q,
      ) ||
      /\b(?:grouped|broken\s+down|breakdown)\s+by\s+(?:regulation|department|dept|category|format)\b/.test(
        q,
      ) ||
      /\b(?:category|regulation|department|dept)[\s-]*wise\s+(?:breakdown|summary|count|list)\b/.test(
        q,
      ) ||
      /\bwhat\s+(?:official\s+)?(?:pdf\s+)?documents?\s+can\s+i\s+(?:access|find|download|browse)\b/.test(
        q,
      ) ||
      isDeptPdfCount ||
      /\b(catalogue|catalog|repository|coverage)\s+(?:stats|statistics|summary|count|size|status|breakdown)\b/.test(
        q,
      ) ||
      /\b(?:pdf|pdfs|document|documents|doc|docs|file|files)\s+count\b/.test(q))
  ) {
    return { ...base, intent: "catalogue_stats", contextDomainHint: "stats" };
  }

  // 3. Explicit UI / portal navigation questions
  const isNavQuestion =
    /\b(which\s+(?:page|tab|section|link|portal)|where\s+can\s+(?:i|students?|we)\s+(?:browse|see|find|check|view|download|access)|where\s+is\s+(?:the|our)\s+(?:document\s+library|library|campus\s+map|syllabus|notices?|regulations?|coverage)|rather\s+than\s+ask\s+for\s+one\s+course|how\s+to\s+browse)\b/.test(
      q,
    );

  if (isNavQuestion) {
    if (
      /\bbrowse\s+syllabus|syllabus\s+pdfs?\s+by\s+department|department\s+and\s+regulation\b/.test(
        q,
      )
    ) {
      return { ...base, intent: "navigation_help", navigationTarget: "syllabus_explorer" };
    }
    if (
      /\b(browse\s+(?:all\s+)?documents?|document\s+library|filter\s+(?:all\s+)?pdfs?)\b/.test(q)
    ) {
      return { ...base, intent: "navigation_help", navigationTarget: "library" };
    }
    if (
      /\bbrowse\s+(?:official\s+)?(?:academic\s+)?regulations?|regulations?\s+r\d{2}\s+to\s+r\d{2}\b/.test(
        q,
      )
    ) {
      return { ...base, intent: "navigation_help", navigationTarget: "regulations" };
    }
    if (
      /\b(results?|marks|grades|sgpa\s+result|semester\s+examination\s+results?)\b/.test(q) &&
      !/\b(rule|formula|calculat|how\s+is)\b/.test(q)
    ) {
      return { ...base, intent: "navigation_help", navigationTarget: "results_portal" };
    }
    if (
      /\b(fee\s+structure|tuition\s+fee|fees?\s+by\s+course|admission\s+category.*fee)\b/.test(q)
    ) {
      return { ...base, intent: "navigation_help", navigationTarget: "fee_structure" };
    }
    if (/\b(notices?|circulars?|announcements?)\b/.test(q) && !/\blatest\b/.test(q)) {
      return { ...base, intent: "navigation_help", navigationTarget: "notices" };
    }
    if (/\b(campus\s+map|directions?|how\s+to\s+reach)\b/.test(q)) {
      return { ...base, intent: "navigation_help", navigationTarget: "campus_map" };
    }
    if (/\b(coverage|census|verification\s+report)\b/.test(q)) {
      return { ...base, intent: "navigation_help", navigationTarget: "coverage" };
    }
  }

  // Also catch explicit non-nav results/fee-structure questions before loose fallback can steal them
  if (
    /\b(official\s+)?(?:autonomous\s+)?(?:semester\s+)?(?:exam(?:ination)?\s+)?results?\b/.test(
      q,
    ) &&
    !/\b(rule|regulation|revaluat|grading|cgpa|sgpa|calculat)\b/.test(q)
  ) {
    return { ...base, intent: "navigation_help", navigationTarget: "results_portal" };
  }

  // 4. Structured Academic Calendar queries (distinguished from exam timetables!)
  if (
    /\b(academic\s+calendar|calender|class\s*work\s+start|last\s+working\s+day)\b/.test(q) ||
    ((semesterType || studyYear) &&
      /\b(when\s+do|when\s+are|start\s+date|commence|end\s+exams?|sem[\s-]*end|first\s+mid|second\s+mid|20\d{2}\s*[-–/]\s*\d{2,4})\b/.test(
        q,
      ))
  ) {
    return { ...base, intent: "academic_calendar_query", contextDomainHint: "academic_calendar" };
  }

  // 4.5. Mini academic terminology questions (short, direct answers — before comparison so "difference between lecture and tutorial" matches cleanly!)
  const hasRegTokenEarly = /\br\s*[-_.]?\s*\d{2}\b/.test(q);
  const isMiniLtpTuple =
    /\b(?:what'?s|what\s+does|what\s+is|meaning\s+of|explain)\s+\d{1,2}\s*[/-]\s*\d{1,2}\s*[/-]\s*\d{1,2}(?:\s+mean)?\b/.test(
      q,
    ) || /^\s*\d{1,2}\s*[/-]\s*\d{1,2}\s*[/-]\s*\d{1,2}\s*\??\s*$/.test(q);
  const isMiniAcademicTerm =
    !hasSubjectCodeToken &&
    semSpec.semesterNumber === undefined &&
    !hasRegTokenEarly &&
    !pronounInfo.singular &&
    !pronounInfo.plural &&
    (isMiniLtpTuple ||
      /\b(?:what\s+(?:does|is|are)|meaning\s+of|define|explain|difference\s+between|\bdiffer(?:ent)?\b|\bvs\.?\b|\bversus\b|stand\s+for)\b/.test(
        q,
      )) &&
    (isMiniLtpTuple ||
      /\bl\s*[/-]\s*t\s*[/-]\s*p\b|\bltp\b|\bl\s+t\s+p\b/.test(q) ||
      /\b(sec|skill\s+enhancement\s+course|mc|mnc|mandatory\s+course|credits?|credit\s+hours?)\b/.test(
        q,
      ) ||
      (/\b(theory|practical|lab(?:oratory)?)\b/.test(q) &&
        /\b(subject|course|subjects|courses|differ(?:ent)?|difference|vs\.?|versus)\b/.test(q)) ||
      /\b(lecture|tutorial|practical)\b/.test(q) ||
      /\b(bs|bsc|es|esc|hs|hsc|pc|pe|oe|pr|pj|sc|moocs?)\s*(?:mean|means|stand\s+for|category|in\s+(?:rvrjc|scheme|syllabus|curriculum)|\?|$)/.test(
        q,
      )) &&
    !/\b(minimum\s+credits?|promotion|detention|cgpa|sgpa|attendance|condonation|how\s+many|fee|fees|admission|hostel|bus|notice|calendar|result|timetable|pdf|document|its\s+credits?|its\s+periods?)\b/.test(
      q,
    );
  if (isMiniAcademicTerm) {
    return { ...base, intent: "mini_academic_qa" };
  }

  // 5. Course or Regulation comparison (distinguish "compare R24 and R20" from subject comparison)
  if (/\b(compare|comparison|difference\s+between|versus|\bvs\.?\b)\b/.test(q)) {
    const regMatches = q.match(/\br\s*[-_.]?\s*\d{2}\b/gi) ?? [];
    const isRegComparison =
      !hasSubjectCodeToken &&
      (regMatches.length >= 2 || /\b(?:these\s+two|two|both)\s+regulations?\b/.test(q));
    return {
      ...base,
      intent: "comparison",
      contextDomainHint: isRegComparison ? "regulation" : "subject",
    };
  }

  // 6. Exam timetable queries (distinct from academic calendar and weekly "timetable periods"!)
  if (
    /\b(exam(?:ination)?\s+time\s*tables?|time\s*tables?|timetables?|exam\s+schedule)\b/.test(q) &&
    !/\b(academic\s+calendar|calendar|timetable\s+periods?|periods?\s+per\s+week)\b/.test(q)
  ) {
    return { ...base, intent: "exam_timetable_query", contextDomainHint: "exam_timetable" };
  }

  // 7. Notice / circular / notification queries (guard "examination fee notification" & "2026 notifications")
  if (
    /\b(latest|recent|new)\s+(?:[a-z0-9.\s]{0,25})?(?:notices?|circulars?|notifications?|announcements?|news)\b/.test(
      q,
    ) ||
    /\b(notices?|circulars?|notifications?|announcements?)\b/.test(q) ||
    /\bpublished\s+(?:in|during)\b/.test(q) ||
    /\bfee\s+(?:notification|last\s+date)\b/.test(q)
  ) {
    return { ...base, intent: "notice_query", contextDomainHint: "notices" };
  }

  // 7.5. Explicit Student Calculator queries (SGPA, CGPA, %, CIE, SEE target, attendance math)
  if (calculatorCue) {
    return { ...base, intent: "calculator", contextDomainHint: "calculator" };
  }

  // 8. Regulation rule / clause QA (attendance, condonation, medical, SGPA, CGPA, promotion, credits, gap year, detention, etc.)
  const isSemesterScopedLoad =
    semSpec.semesterNumber !== undefined &&
    /\b(subjects?|courses?|labs?|laborator(?:y|ies)|codes?|credit\s+load|total\s+credits?|total\s+(?:lecture|tutorial|practical|periods?|l\s*[/-]\s*t\s*[/-]\s*p))\b/.test(
      q,
    );
  const isUiBrowseWhichPage =
    /\bbrowse\b/.test(q) ||
    /\bwhich\s+page\s+(?:can\s+i|to|shows?|lists?|has)\s+(?:browse|all)\b/.test(q);
  if (
    /\b(regulation|regulations|regs?|attendance|condonation|condoned|medical\s+(?:reason|ground)|shortage|detention|detained|sgpa|cgpa|grading|grade\s+points?|promotion|promot(?:ed|ion)|minimum\s+credits?|total\s+credits?|required\s+credits?|credit\s+requirement|credits?\s+(?:are\s+)?required|degree\s+credits?|credits?\s+to\s+graduate|credit\s+transfer|gap\s+year|pass(?:ing)?\s+(?:marks?|requirements?)|malpractice|honou?rs?|minor\s+degree|readmission|supplementary|semester[\s-]*end\s+exam(?:ination)?|internal\s+assessment|internal\s+(?:and\s+external\s+)?marks?|external\s+exam(?:ination)?|sessional\s+marks?|mid[\s-]*exam(?:ination)?s?|assignment|quiz(?:zes)?|weightage|course\s+registration|course\s+withdrawal|elective\s+registration|rounding|decimal|lateral[\s-]*entry|internship|project\s+evaluation)\b/.test(
      q,
    ) &&
    !isUiBrowseWhichPage &&
    !isSemesterScopedLoad &&
    !(
      (outputConstraints.requestedFields.includes("units") ||
        outputConstraints.requestedFields.includes("outcomes")) &&
      hasSubjectCodeToken
    )
  ) {
    return { ...base, intent: "regulation_qa", contextDomainHint: "regulation" };
  }

  // 8.5. Semester-wise subject & laboratory catalogue request (NO single subject code)
  const hasRegToken = /\br\s*[-_.]?\s*\d{2}\b/.test(q);
  const hasBranchToken =
    /\b(csbs|csd|csm|cso|cse|cs|aids|ai|qtc|ece|eee|it|mech|mechanical|ce|civil|chemical|chem|che|mba|mca|bba)\b/.test(
      q.replace(/\b(give|show|tell|get|find|send|fetch|list|bring|help|let)\s+me\b/g, "$1 __"),
    ) || /\b(?:r\s*-?\s*\d{2}\s+)me\b/.test(q);
  const isRegRegistrationClause =
    /\b(course\s+registration|course\s+withdrawal|elective\s+registration|credit\s+requirement|honou?rs?\s+registration)\b/.test(
      q,
    ) && semSpec.semesterNumber === undefined;
  const asksSemCatalogueWords =
    !isRegRegistrationClause &&
    /\b(subjects?|labs?|laborator(?:y|ies)|practicals?|subject\s+codes?|course\s+codes?|course\s+list|courses?|papers?|theory\s+subjects?)\b/.test(
      q,
    );
  const isSemTotalLoad =
    semSpec.semesterNumber !== undefined &&
    (hasRegToken || hasBranchToken) &&
    (outputConstraints.requestedFields.includes("total_ltp") ||
      outputConstraints.requestedFields.includes("total_credits") ||
      /\b(total\s+(?:credit|credits|lecture|tutorial|practical|periods?|l\s*[/-]\s*t\s*[/-]\s*p)|credit\s+load)\b/.test(
        q,
      ));
  const isCoursesOfferedInfo =
    /\b(courses?\s+offered|what\s+courses|which\s+(?:undergraduate|ug|pg|b\.?tech)?\s*(?:courses|departments|branches)|list\s+of\s+departments)\b/.test(
      q,
    ) && semSpec.semesterNumber === undefined;
  const isFacilityLabsInfo =
    /\b(campus\s+labs?|computer\s+labs?|facility|facilities|infrastructure|equipment|how\s+many\s+labs?)\b/.test(
      q,
    ) &&
    semSpec.semesterNumber === undefined &&
    !hasRegToken;
  const isSemWithSyllabus =
    semSpec.semesterNumber !== undefined &&
    (hasRegToken || hasBranchToken) &&
    !unitNumber &&
    syllabusSection === "overview" &&
    !unitFollowupMode;

  const isSingleDocLookupPhrase =
    /\b(?:lab|laboratory|theory|subject)\s+syllabus\b/.test(q) &&
    semSpec.semesterNumber === undefined;

  const isBareScopeOnly =
    /^\s*(?:only|just)\s+(?:the\s+)?(?:labs?|laborator(?:y|ies)|theory(?:\s+subjects?)?)\s*[.?!]*$/.test(
      q,
    );

  const isBareRegBranch =
    /^\s*r\s*[-_.]?\s*\d{2}\s+(?:csbs|csd|csm|cso|cse|cs|aids|ai|qtc|ece|eee|it|mech|mechanical|ce|civil|chemical|chem|che|mba|mca|bba)\s*[.?!]*$/.test(
      q,
    ) ||
    /^\s*(?:csbs|csd|csm|cso|cse|cs|aids|ai|qtc|ece|eee|it|mech|mechanical|ce|civil|chemical|chem|che|mba|mca|bba)\s+r\s*[-_.]?\s*\d{2}\s*[.?!]*$/.test(
      q,
    );

  if (
    !hasSubjectCodeToken &&
    !unitFollowupMode &&
    !ordinalRef &&
    !isCoursesOfferedInfo &&
    !isFacilityLabsInfo &&
    !isSingleDocLookupPhrase &&
    (isBareRegBranch ||
      isBareScopeOnly ||
      isSemTotalLoad ||
      (asksSemCatalogueWords &&
        (semSpec.semesterNumber !== undefined ||
          semSpec.invalidSemesterNumber !== undefined ||
          hasRegToken ||
          /\b(sem|semester)\b/.test(q))) ||
      isSemWithSyllabus)
  ) {
    return { ...base, intent: "semester_catalogue", contextDomainHint: "semester_catalogue" };
  }

  // 9. Course content follow-up / question ("What are the unit titles...", "What topics are listed under Unit I?", "Explain the next unit", "Which official document did you use?")
  if (
    Boolean(unitFollowupMode) ||
    Boolean(unitNumber) ||
    syllabusSection !== "overview" ||
    /\b(what\s+do\s+we\s+study|what\s+(?:i|we)\s+will\s+learn|topics?\s+(?:covered|taught|included|prescribed)|course\s+outline|subject\s+outline|subject[\s-]*content|course\s+content|title\s+of\s+subject|what\s+is\s+(?:subject|course))\b/.test(
      q,
    )
  ) {
    return { ...base, intent: "course_content_query", contextDomainHint: "subject" };
  }

  // 10. Explicit subject/syllabus document request
  if (
    /\b(syllabus|syllabi|lab|laboratory|question\s*bank|model\s*paper|curriculum|scheme|course\s+details|subject[\s-]*wise|academic\s+document\s+describing|prescribed\s+syllabus)\b/.test(
      q,
    )
  ) {
    return { ...base, intent: "course_lookup", contextDomainHint: "subject" };
  }

  return base;
}
