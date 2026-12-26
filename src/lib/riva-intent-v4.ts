/**
 * RIVA Structured Natural-Language Intent Parser (v4.1 — deterministic, zero LLM API key required).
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
  | "institutional_info"
  | "out_of_domain";

export type SyllabusSectionRequest =
  | "unit_headings"
  | "unit_topics"
  | "objectives"
  | "outcomes"
  | "textbooks"
  | "experiments"
  | "overview";

export type UnitFollowupMode =
  | "next"
  | "remaining"
  | "simplify"
  | "original_pdf"
  | "source_attribution";

export type SemesterScopeRequest = "subjects" | "labs" | "both" | "theory_only";

export type ParsedIntent = {
  intent: HighLevelIntent;
  unitNumber?: string; // "I", "II", "III", "IV", "V", "VI", "LAST"
  unitFollowupMode?: UnitFollowupMode;
  syllabusSection?: SyllabusSectionRequest;
  academicYear?: string; // "2026-27"
  semesterType?: "Odd" | "Even";
  studyYear?: "I Year" | "II Year" | "III Year" | "IV Year";
  calendarProgramme?: "BTech" | "BBA" | "MBA" | "MCA" | "MTech";
  calendarMilestone?: "class_work" | "first_mid" | "last_working_day" | "second_mid" | "sem_end" | "all";
  semesterNumber?: number; // 1..8
  semesterScope?: SemesterScopeRequest;
  includeCredits?: boolean;
  includePeriods?: boolean;
  yearSemShorthand?: string; // e.g. "4-1"
  wantsPdf: boolean;
  referencesPreviousDoc: boolean;
  switchesSubject: boolean;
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
  "1": "I", i: "I", first: "I", one: "I",
  "2": "II", ii: "II", second: "II", two: "II",
  "3": "III", iii: "III", third: "III", three: "III",
  "4": "IV", iv: "IV", fourth: "IV", four: "IV",
  "5": "V", v: "V", fifth: "V", five: "V",
  "6": "VI", vi: "VI", sixth: "VI", six: "VI",
  final: "LAST", last: "LAST",
};

export function extractUnitNumber(text: string): string | undefined {
  const m =
    text.match(/\bunit[\s\-–]*([1-6]|vi|iv|iii|ii|i|v|first|second|third|fourth|fifth|sixth|one|two|three|four|five|six|final|last)\b/i) ??
    text.match(/\b(first|second|third|fourth|fifth|sixth|final|last)\s+unit\b/i);
  if (!m?.[1]) return undefined;
  return UNIT_NUM_MAP[m[1].toLowerCase()];
}

const SEM_WORD_MAP: Record<string, number> = {
  "1": 1, "1st": 1, first: 1, one: 1, i: 1,
  "2": 2, "2nd": 2, second: 2, two: 2, ii: 2,
  "3": 3, "3rd": 3, third: 3, three: 3, iii: 3,
  "4": 4, "4th": 4, fourth: 4, four: 4, iv: 4,
  "5": 5, "5th": 5, fifth: 5, five: 5, v: 5,
  "6": 6, "6th": 6, sixth: 6, six: 6, vi: 6,
  "7": 7, "7th": 7, seventh: 7, seven: 7, vii: 7,
  "8": 8, "8th": 8, eighth: 8, eight: 8, viii: 8,
};

export function extractSemesterSpec(raw: string): {
  semesterNumber?: number;
  yearSemShorthand?: string;
} {
  const q = raw.toLowerCase();
  // 1) "4th year first semester", "3rd year 2nd sem", "II year I sem"
  const yrSemM = q.match(
    /\b(1st|2nd|3rd|4th|first|second|third|fourth|iv|iii|ii|i|[1-4])\s*(?:year|yr)\s*(?:[-–,]?\s*)(1st|2nd|first|second|ii|i|[12])\s*(?:sem|semester|semister)\b/,
  );
  if (yrSemM?.[1] && yrSemM[2]) {
    const yr = SEM_WORD_MAP[yrSemM[1]];
    const si = SEM_WORD_MAP[yrSemM[2]];
    if (yr && yr >= 1 && yr <= 4 && (si === 1 || si === 2)) {
      return { semesterNumber: (yr - 1) * 2 + si, yearSemShorthand: `${yr}-${si}` };
    }
  }

  // 2) "4-1", "2-2", "3-1" shorthand (guard against academic years like 2026-27 or regulations like R-24)
  const shM = q.match(/(?:^|\s)([1-4])\s*[-/]\s*([12])(?=\s|$|[.,?!]|\s*(?:sem|semester|subject|lab|course))/);
  if (shM?.[1] && shM[2]) {
    const yr = Number(shM[1]);
    const si = Number(shM[2]);
    return { semesterNumber: (yr - 1) * 2 + si, yearSemShorthand: `${yr}-${si}` };
  }

  // 3) "sem 4", "semester-IV", "sem-5", "semester 5"
  const postM = q.match(/\b(?:sem|semester|semister)[\s\-–:]*(viii|vii|vi|iv|iii|ii|i|v|[1-8]|first|second|third|fourth|fifth|sixth|seventh|eighth)(?:\b)/);
  if (postM?.[1]) {
    const n = SEM_WORD_MAP[postM[1]];
    if (n !== undefined) return { semesterNumber: n };
  }

  // 4) "4th sem", "fourth semester", "IV sem", "5 sem"
  const preM = q.match(/\b(1st|2nd|3rd|4th|5th|6th|7th|8th|first|second|third|fourth|fifth|sixth|seventh|eighth|viii|vii|vi|iv|iii|ii|i|v|[1-8])\s*(?:[-–]?\s*)(?:sem|semester|semister)\b/);
  if (preM?.[1]) {
    const n = SEM_WORD_MAP[preM[1]];
    if (n !== undefined) return { semesterNumber: n };
  }

  return {};
}

function detectSemesterScope(q: string): SemesterScopeRequest {
  const hasLab = /\b(labs?|laborator(?:y|ies)|practicals?)\b/.test(q);
  const hasSubj = /\b(subjects?|courses?|papers?|titles?|codes?|syllabus|syllabi|curriculum|scheme)\b/.test(q);
  const hasTheoryOnly = /\b(?:only\s+)?theory(?:\s+subjects?|\s+courses?)?\b/.test(q);
  if (hasTheoryOnly && !hasLab) return "theory_only";
  if (hasLab && hasSubj) return "both";
  if (hasLab && !hasSubj) return "labs";
  return "subjects";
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
  if (/\b(text\s*books?|reference\s*books?|recommended\s*books?|authors?|learning\s+resources)\b/.test(q)) {
    return "textbooks";
  }
  if (/\b(experiments?|list\s+of\s+experiments|practicals?|lab\s+programs?)\b/.test(q)) {
    return "experiments";
  }
  return "overview";
}

export function normalizeTypos(text: string): string {
  return text
    .replace(/\batend[ae]nce\b|\battendence\b/g, "attendance")
    .replace(/\bshortge\b|\bshrtage\b/g, "shortage")
    .replace(/\bcondon\b(?=\s|$|[?.!,])/g, "condonation")
    .replace(/\bsylabus\b|\bsilabus\b|\bsyallbus\b|\bsyllabuss\b/g, "syllabus")
    .replace(/\btimetabl\b/g, "timetable")
    .replace(/\bcalender\b/g, "calendar")
    .replace(/\btextbok\b/g, "textbook")
    .replace(/\boutlne\b/g, "outline")
    .replace(/\bcorse\b/g, "course")
    .replace(/\bregulatn\b/g, "regulation");
}

function detectUnitFollowupMode(q: string): UnitFollowupMode | undefined {
  if (
    /\b(which\s+(?:official\s+)?(?:document|pdf|source|file)|what\s+(?:official\s+)?(?:document|pdf|source|file))\s+(?:did\s+you\s+use|was\s+used|are\s+these\s+from|is\s+this\s+from|supports?)\b|\b(cite\s+(?:your\s+)?source|source\s+of\s+those\s+answers)\b/.test(
      q,
    )
  ) {
    return "source_attribution";
  }
  if (/\b(remaining\s+unit(?:s|\s+headings?|\s+titles?|\s+names?)?|rest\s+of\s+the\s+units?|other\s+unit\s+(?:headings?|titles?))\b/.test(q)) {
    return "remaining";
  }
  if (/\b(next\s+unit|following\s+unit)\b/.test(q) || /^\s*(?:continue|go\s+on|next|next\s+one)\s*[.!?]?\s*$/.test(q)) {
    return "next";
  }
  if (
    /\b(simpler\s+language|simple\s+language|plain\s+language|simple\s+terms|simple\s+words|easy\s+words|easier\s+to\s+understand|explain\s+simply|explain\s+(?:that|it|this)\s+simply|explain\s+further|tell\s+me\s+more|eli5|simplify\s+(?:that|it|this)|explain\s+that\s+in\s+(?:simpler|simple|plain|easy))\b/.test(
      q,
    )
  ) {
    return "simplify";
  }
  if (/\b((?:show|give|open|fetch|get|link)\s+(?:me\s+)?(?:the\s+)?(?:original|actual|previous)\s+(?:document|pdf)|original\s+pdf|previous\s+document(?:\s+pdf)?)\b/.test(q)) {
    return "original_pdf";
  }
  return undefined;
}

export function parseStructuredIntent(rawQuery: string): ParsedIntent {
  const q = normalizeTypos(rawQuery.toLowerCase().replace(/\s+/g, " ").trim());
  const wantsPdf = /\b(pdf|download|official\s+document|file|link)\b/.test(q);
  const unitFollowupMode = detectUnitFollowupMode(q);
  const switchesSubject =
    /\b(switch\s+to|change\s+to|move\s+to|actually\s+(?:i\s+)?meant|i\s+meant|correction\s*:|instead\s+(?:show|give|find|fetch)|now\s+(?:show|give|find|fetch)\s+(?:me\s+)?[a-z]{2,4}\s*-?\s*\d{3})\b/.test(
      q,
    );
  const referencesPreviousDoc =
    Boolean(unitFollowupMode) ||
    /\b(for\s+that|in\s+that|that\s+syllabus|that\s+course|that\s+subject|its\s+(?:first|second|third|fourth|fifth|sixth|last|final|next|\d+(?:st|nd|rd|th))?\s*(?:units?|topics?|headings?|titles?|text\s*books?|outcomes?|objectives?|experiments?|pdf|syllabus|lab(?:\s+syllabus)?)|the\s+same\s+(?:subject|course|syllabus)|this\s+subject|this\s+syllabus|above\s+syllabus|the\s+next\s+unit|next\s+unit|remaining\s+units?|those\s+answers|original\s+pdf|previous\s+document|explain\s+that|simplify\s+that|what\s+about\s+(?:medical|shortage|condonation|sgpa|cgpa|attendance|first\s+mid|second\s+mid|last\s+working\s+day))\b/.test(
      q,
    );

  // Extract academic year / semester / year-of-study / programme
  let academicYear: string | undefined;
  const ayM = q.match(/\b(20\d{2})\s*[-–/]\s*(20\d{2}|\d{2})\b/);
  if (ayM?.[1] && ayM[2]) {
    academicYear = `${ayM[1]}-${ayM[2].slice(-2)}`;
  }

  let semesterType: "Odd" | "Even" | undefined;
  if (/\beven[\s\-]*(?:sem|semester)?\b/.test(q)) semesterType = "Even";
  else if (/\bodd[\s\-]*(?:sem|semester)?\b/.test(q)) semesterType = "Odd";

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
  if (/\b(class\s*work|classes?\s+(?:start|begin|commence)|reopen)\b/.test(q)) calendarMilestone = "class_work";
  else if (/\b(first\s+mid|1st\s+mid|mid[\s\-]*1|mid[\s\-]*i)\b/.test(q)) calendarMilestone = "first_mid";
  else if (/\b(last\s+working\s+day)\b/.test(q)) calendarMilestone = "last_working_day";
  else if (/\b(second\s+mid|2nd\s+mid|mid[\s\-]*2|mid[\s\-]*ii)\b/.test(q)) calendarMilestone = "second_mid";
  else if (/\b(sem(?:ester)?[\s\-]*end|end[\s\-]*exam|final\s+exam)\b/.test(q)) calendarMilestone = "sem_end";

  const unitNumber = extractUnitNumber(q);
  const syllabusSection = detectSyllabusSection(q);
  const semSpec = extractSemesterSpec(q);
  const semesterScope = detectSemesterScope(q);
  const includeCredits = /\bcredits?\b/.test(q);
  const includePeriods = /\b(periods?|l\s*[/\-]\s*t\s*[/\-]\s*p|\bltp\b|hours?\s*\/?\s*(?:per\s+)?week|weekly\s+periods?|periods?\s+per\s+week)\b/.test(q);

  const base: ParsedIntent = {
    intent: "institutional_info",
    wantsPdf,
    referencesPreviousDoc,
    switchesSubject,
    ...(unitNumber ? { unitNumber } : {}),
    ...(unitFollowupMode ? { unitFollowupMode } : {}),
    syllabusSection,
    ...(academicYear ? { academicYear } : {}),
    ...(semesterType ? { semesterType } : {}),
    ...(studyYear ? { studyYear } : {}),
    ...(calendarProgramme ? { calendarProgramme } : {}),
    calendarMilestone,
    ...(semSpec.semesterNumber !== undefined ? { semesterNumber: semSpec.semesterNumber } : {}),
    ...(semSpec.yearSemShorthand ? { yearSemShorthand: semSpec.yearSemShorthand } : {}),
    semesterScope,
    includeCredits,
    includePeriods,
  };

  // 1. Out-of-domain guard (weather, cricket live score, stock price, movies, recipes, etc.)
  if (
    /\b(weather|forecast|temperature|rain|humidity|cricket\s+score|live\s+score|stock\s+price|share\s+price|bitcoin|crypto|movie\s+showtime|recipe|flight\s+status|horoscope|pm\s+of\s+india|president\s+of\s+usa)\b/.test(q) &&
    !/\b(rvr|rvrjc|college|btech|syllabus|regulation|exam|semester|cs\d{3})\b/.test(q)
  ) {
    return { ...base, intent: "out_of_domain" };
  }

  // 2. General catalogue / repository statistics questions (NEVER demand Regulation + Code!)
  const hasSubjectCodeToken = /\b[a-z]{2,4}\s*-?\s*\d{3}[a-z]?\b/.test(q);
  const isDeptPdfCount =
    /\b(?:available|official)\s+(?:official\s+)?pdfs?\s+(?:for|in|under)\s+(?:the\s+)?(?:cse|ece|eee|it|me|ce|ai|aids|csm|csd|cso|csbs|chemical|qtc|mca|mba|bba)\b/.test(
      q,
    );
  if (
    !hasSubjectCodeToken &&
    (/\bhow\s+many\s+(?:[a-z0-9\-/&\s]{0,35})?\b(pdfs?|documents?|docs?|files?|notices?|circulars?|regulations?|syllabi|syllabuses?|departments?|records?|verified|duplicates?|broken\s+links?|unverified)\b/.test(q) ||
      /\b(?:total|count\s+of|number\s+of)\s+(?:[a-z0-9\-/&\s]{0,25})?\b(pdfs?|documents?|docs?|files?|notices?|circulars?|regulations?|syllabi|broken\s+links?|duplicates?)\b/.test(q) ||
      /\b(?:grouped|broken\s+down|breakdown)\s+by\s+(?:regulation|department|dept|category|format)\b/.test(q) ||
      /\b(?:category|regulation|department|dept)[\s\-]*wise\s+(?:breakdown|summary|count|list)\b/.test(q) ||
      /\bwhat\s+(?:official\s+)?(?:pdf\s+)?documents?\s+can\s+i\s+(?:access|find|download|browse)\b/.test(q) ||
      isDeptPdfCount ||
      /\b(catalogue|catalog|repository|coverage)\s+(?:stats|statistics|summary|count|size|status|breakdown)\b/.test(q))
  ) {
    return { ...base, intent: "catalogue_stats" };
  }

  // 3. Explicit UI / portal navigation questions
  const isNavQuestion =
    /\b(which\s+(?:page|tab|section|link|portal)|where\s+can\s+(?:i|students?|we)\s+(?:browse|see|find|check|view|download|access)|where\s+is\s+(?:the|our)\s+(?:document\s+library|library|campus\s+map|syllabus|notices?|regulations?|coverage)|rather\s+than\s+ask\s+for\s+one\s+course|how\s+to\s+browse)\b/.test(q);

  if (isNavQuestion) {
    if (/\bbrowse\s+syllabus|syllabus\s+pdfs?\s+by\s+department|department\s+and\s+regulation\b/.test(q)) {
      return { ...base, intent: "navigation_help", navigationTarget: "syllabus_explorer" };
    }
    if (/\b(browse\s+(?:all\s+)?documents?|document\s+library|filter\s+(?:all\s+)?pdfs?)\b/.test(q)) {
      return { ...base, intent: "navigation_help", navigationTarget: "library" };
    }
    if (/\bbrowse\s+(?:official\s+)?(?:academic\s+)?regulations?|regulations?\s+r\d{2}\s+to\s+r\d{2}\b/.test(q)) {
      return { ...base, intent: "navigation_help", navigationTarget: "regulations" };
    }
    if (/\b(results?|marks|grades|sgpa\s+result|semester\s+examination\s+results?)\b/.test(q) && !/\b(rule|formula|calculat|how\s+is)\b/.test(q)) {
      return { ...base, intent: "navigation_help", navigationTarget: "results_portal" };
    }
    if (/\b(fee\s+structure|tuition\s+fee|fees?\s+by\s+course|admission\s+category.*fee)\b/.test(q)) {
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
  if (/\b(official\s+)?(?:autonomous\s+)?(?:semester\s+)?(?:exam(?:ination)?\s+)?results?\b/.test(q) && !/\b(rule|regulation|revaluat|grading|cgpa|sgpa)\b/.test(q)) {
    return { ...base, intent: "navigation_help", navigationTarget: "results_portal" };
  }

  // 4. Structured Academic Calendar queries (distinguished from exam timetables!)
  if (
    /\b(academic\s+calendar|calender|class\s*work\s+start|last\s+working\s+day)\b/.test(q) ||
    ((semesterType || studyYear) && /\b(when\s+do|when\s+are|start\s+date|commence|end\s+exams?|sem[\s\-]*end|first\s+mid|second\s+mid|20\d{2}\s*[-–/]\s*\d{2,4})\b/.test(q))
  ) {
    return { ...base, intent: "academic_calendar_query" };
  }

  // 4.5. Mini academic terminology questions (short, direct answers — before comparison so "difference between lecture and tutorial" matches cleanly!)
  const hasRegTokenEarly = /\br\s*[-_.]?\s*\d{2}\b/.test(q);
  const isMiniLtpTuple = /\b(?:what\s+does|what\s+is|meaning\s+of|explain)\s+\d{1,2}\s*[/\-]\s*\d{1,2}\s*[/\-]\s*\d{1,2}(?:\s+mean)?\b/.test(q) || /^\s*\d{1,2}\s*[/\-]\s*\d{1,2}\s*[/\-]\s*\d{1,2}\s*\??\s*$/.test(q);
  const isMiniAcademicTerm =
    !hasSubjectCodeToken &&
    semSpec.semesterNumber === undefined &&
    !hasRegTokenEarly &&
    (
      isMiniLtpTuple ||
      /\b(?:what\s+(?:does|is|are)|meaning\s+of|define|explain|difference\s+between|\bvs\.?\b|\bversus\b)\b/.test(q)
    ) &&
    (
      isMiniLtpTuple ||
      /\bl\s*[/\-]\s*t\s*[/\-]\s*p\b|\bltp\b|\bl\s+t\s+p\b/.test(q) ||
      /\b(sec|skill\s+enhancement\s+course|mc|mnc|mandatory\s+course|credits?)\b/.test(q) ||
      /\b(theory\s+(?:subject|course)|practical\s+(?:subject|course)|lab(?:oratory)?\s+(?:subject|course))\b/.test(q) ||
      /\b(lecture|tutorial|practical)\s*(?:period|periods|hour|hours|and|vs\.?|versus|mean)\b/.test(q) ||
      /\b(bs|bsc|es|esc|hs|hsc|pc|pe|oe|pr|pj|sc|moocs?)\s*(?:mean|means|stand\s+for|category|\?|$)/.test(q)
    ) &&
    !/\b(minimum\s+credits?|promotion|detention|cgpa|sgpa|attendance|condonation|how\s+many|fee|fees|admission|hostel)\b/.test(q);
  if (isMiniAcademicTerm) {
    return { ...base, intent: "mini_academic_qa" };
  }

  // 5. Course comparison
  if (/\b(compare|comparison|difference\s+between|versus|\bvs\.?\b)\b/.test(q)) {
    return { ...base, intent: "comparison" };
  }

  // 6. Exam timetable queries (distinct from academic calendar!)
  if (/\b(exam(?:ination)?\s+time\s*tables?|time\s*tables?|timetables?|exam\s+schedule)\b/.test(q) && !/\b(academic\s+calendar|calendar)\b/.test(q)) {
    return { ...base, intent: "exam_timetable_query" };
  }

  // 7. Notice / circular / notification queries
  if (
    /\b(latest|recent|new)\s+(?:[a-z0-9.\s]{0,25})?(?:notices?|circulars?|notifications?|announcements?|news)\b/.test(q) ||
    /\b(notices?|circulars?|notifications?|announcements?)\b/.test(q) ||
    /\bpublished\s+(?:in|during)\b/.test(q)
  ) {
    return { ...base, intent: "notice_query" };
  }

  // 8. Regulation rule / clause QA (attendance, condonation, medical, SGPA, CGPA, promotion, credits, gap year, detention, etc.)
  if (
    /\b(regulation|regulations|regs?|attendance|condonation|condoned|medical\s+(?:reason|ground)|shortage|detention|detained|sgpa|cgpa|grading|grade\s+point|promotion|promot(?:ed|ion)|minimum\s+credits?|credit\s+transfer|gap\s+year|pass(?:ing)?\s+marks?|malpractice|honors|minor\s+degree|readmission|supplementary\s+rule)\b/.test(q) &&
    !/\b(browse|which\s+page)\b/.test(q) &&
    !(semSpec.semesterNumber !== undefined && /\b(subjects?|courses?|labs?|laborator(?:y|ies)|codes?)\b/.test(q))
  ) {
    return { ...base, intent: "regulation_qa" };
  }

  // 8.5. Semester-wise subject & laboratory catalogue request (NO single subject code)
  const hasRegToken = /\br\s*[-_.]?\s*\d{2}\b/.test(q);
  const hasBranchToken =
    /\b(csbs|csd|csm|cso|cse|cs|aids|ai|qtc|ece|eee|it|mech|mechanical|ce|civil|chemical|chem|che|mba|mca|bba)\b/.test(
      q.replace(/\b(give|show|tell|get|find|send|fetch|list|bring)\s+me\b/g, "$1 __"),
    ) || /\b(?:r\s*-?\s*\d{2}\s+)me\b/.test(q);
  const asksSemCatalogueWords =
    /\b(subjects?|labs?|laborator(?:y|ies)|subject\s+codes?|course\s+codes?|course\s+list|theory\s+subjects?)\b/.test(q);
  const isCoursesOfferedInfo =
    /\b(courses?\s+offered|what\s+courses|which\s+(?:undergraduate|ug|pg|b\.?tech)?\s*(?:courses|departments|branches)|list\s+of\s+departments)\b/.test(q) &&
    semSpec.semesterNumber === undefined;
  const isFacilityLabsInfo =
    /\b(campus\s+labs?|computer\s+labs?|facility|facilities|infrastructure|equipment|how\s+many\s+labs?)\b/.test(q) &&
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

  if (
    !hasSubjectCodeToken &&
    !unitFollowupMode &&
    !isCoursesOfferedInfo &&
    !isFacilityLabsInfo &&
    !isSingleDocLookupPhrase &&
    (
      (asksSemCatalogueWords && (semSpec.semesterNumber !== undefined || hasRegToken || /\b(sem|semester|semister)\b/.test(q))) ||
      isSemWithSyllabus
    )
  ) {
    return { ...base, intent: "semester_catalogue" };
  }

  // 9. Course content follow-up / question ("What are the unit titles...", "What topics are listed under Unit I?", "Explain the next unit", "Which official document did you use?")
  if (
    Boolean(unitFollowupMode) ||
    Boolean(unitNumber) ||
    syllabusSection !== "overview" ||
    /\b(what\s+do\s+we\s+study|what\s+(?:i|we)\s+will\s+learn|topics?\s+(?:covered|taught|included|prescribed)|course\s+outline|subject\s+outline|subject[\s\-]*content|course\s+content|title\s+of\s+subject|what\s+is\s+(?:subject|course))\b/.test(
      q,
    )
  ) {
    return { ...base, intent: "course_content_query" };
  }

  // 10. Explicit subject/syllabus document request
  if (
    /\b(syllabus|syllabi|lab|laboratory|question\s*bank|model\s*paper|curriculum|scheme|course\s+details|subject[\s\-]*wise|academic\s+document\s+describing|prescribed\s+syllabus)\b/.test(
      q,
    )
  ) {
    return { ...base, intent: "course_lookup" };
  }

  return base;
}
