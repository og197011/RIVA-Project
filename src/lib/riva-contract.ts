/**
 * RIVA Central Answer Contract Engine & Response Validation Layer (Final Repair.6)
 *
 * Implements:
 *   - Feature 1: Intelligent Answering Format Engine (Answer Contract)
 *   - Feature 3: Answer Relevance & Noise Reduction
 *   - Feature 4: Question-Type-Specific Response Structures
 *   - Section 5: Central Post-Generation Response Validation & Deterministic Repair
 *
 * Zero LLM / paid API dependencies. Every transformation preserves factual grounding
 * and never fabricates missing fields to satisfy a requested format.
 */

import type { ActiveContext, ResultEntity } from "./riva-context";
import { normalizeStudentQuery } from "./riva-nlu-normalize";
import type { OutputConstraints, ParsedIntent } from "./riva-intent-v4";
import type { SourceProvenance } from "./riva-knowledge";
import { safeExternalUrl } from "./riva-security";

export type AnswerQuestionType =
  | "semester_subjects"
  | "subject_metadata"
  | "regulation_clause"
  | "pdf_request"
  | "calculation"
  | "notice"
  | "results"
  | "concept_explanation"
  | "comparison"
  | "timetable"
  | "calendar"
  | "catalogue_stats"
  | "institutional"
  | "other";

export type AnswerOutputFormat =
  | "table"
  | "comparison_table"
  | "points"
  | "list"
  | "prose"
  | "links_only"
  | "names_only"
  | "dates_only"
  | "metadata_only"
  | "auto";

export type AnswerContractField =
  | "codes"
  | "titles"
  | "credits"
  | "ltp"
  | "pdf"
  | "links"
  | "dates"
  | "units"
  | "outcomes"
  | "objectives"
  | "textbooks"
  | "experiments"
  | "total_ltp"
  | "total_credits"
  | "page"
  | "clause"
  | "source"
  | "steps"
  | "examples";

export type AnswerContractExcludedField =
  | "credits"
  | "ltp"
  | "codes"
  | "pdf"
  | "links"
  | "examples"
  | "explanation"
  | "theory"
  | "labs"
  | "discontinued"
  | "units"
  | "outcomes";

export type AnswerSyllabusMode =
  "hierarchy" | "headings_only" | "subtopics_only" | "table" | "numbered" | "bulleted";

export type AnswerContract = {
  questionType: AnswerQuestionType;
  outputFormat: AnswerOutputFormat;
  syllabusMode?: AnswerSyllabusMode | undefined;
  syllabusListStyle?: "numbered" | "bulleted" | undefined;
  exactHeadingCount?: number | undefined;
  boldHeadings?: boolean | undefined;
  corpusWide?: boolean | undefined;
  requestedFields: AnswerContractField[];
  excludedFields: AnswerContractExcludedField[];
  exactItemCount?: number | undefined;
  verbosity: "short" | "default" | "detailed";
  onlyFlag: boolean;
  wantsLinks: boolean;
  suppressLinks: boolean;
  wantsExplanation: boolean;
  suppressExplanation: boolean;
  wantsExamples: boolean;
  suppressExamples: boolean;
  wantsStepByStep: boolean;
  wantsAllAvailable: boolean;
  excludeDiscontinued: boolean;
  requestedEntities: {
    regulation: string;
    programme: string;
    department: string;
    semester?: number | undefined;
    subjectCodes: string[];
  };
};

export type ContractValidationChecks = {
  contractSatisfied: boolean;
  formatApplied: AnswerOutputFormat;
  excludedFieldsAbsent: boolean;
  itemCountMatched: boolean;
  linksRelevantAndSafe: boolean;
  duplicatesRemoved: number;
  noiseLinesRemoved: number;
  issues: string[];
};

const WORD_NUM_MAP: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

function parseExactItemCount(q: string): number | undefined {
  const numTok = "([1-9]|1\\d|20|one|two|three|four|five|six|seven|eight|nine|ten)";
  const patterns = [
    new RegExp(
      `\\bexactly\\s+${numTok}\\s*(?:simple\\s+|short\\s+|key\\s+|brief\\s+|main\\s+|bullet\\s+)?(?:points?|items?|bullets?|lines?|subjects?|courses?|links?|notices?|reasons?|steps?|rules?)?\\b`,
      "i",
    ),
    new RegExp(
      `\\bin\\s+${numTok}\\s+(?:simple\\s+|short\\s+|key\\s+|brief\\s+|main\\s+|bullet\\s+)?(?:points?|bullets?|lines?|steps?|sentences?)\\b`,
      "i",
    ),
    new RegExp(
      `\\b(?:give|show|list|top|first)\\s+(?:me\\s+)?${numTok}\\s+(?:simple\\s+|short\\s+|key\\s+|brief\\s+|main\\s+|bullet\\s+)?(?:points?|items?|bullets?|notices?|results?|links?|steps?|examples?)\\b`,
      "i",
    ),
    new RegExp(
      `\\b${numTok}\\s+(?:simple\\s+|short\\s+|key\\s+|brief\\s+|bullet\\s+)?points?\\b`,
      "i",
    ),
  ];
  for (const rx of patterns) {
    const m = q.match(rx);
    if (m?.[1]) {
      const tok = m[1].toLowerCase();
      const val = WORD_NUM_MAP[tok] ?? Number.parseInt(tok, 10);
      if (Number.isFinite(val) && val >= 1 && val <= 20) return val;
    }
  }
  return undefined;
}

function mapQuestionType(parsed: ParsedIntent, q: string): AnswerQuestionType {
  if (parsed.intent === "semester_catalogue") return "semester_subjects";
  if (parsed.intent === "comparison") return "comparison";
  if (parsed.intent === "regulation_qa") return "regulation_clause";
  if (parsed.intent === "calculator") return "calculation";
  if (parsed.intent === "exam_timetable_query") return "timetable";
  if (parsed.intent === "academic_calendar_query") return "calendar";
  if (parsed.intent === "notice_query") return "notice";
  if (parsed.intent === "catalogue_stats") return "catalogue_stats";
  if (parsed.intent === "mini_academic_qa") return "concept_explanation";
  if (parsed.intent === "navigation_help" && parsed.navigationTarget === "results_portal") {
    return "results";
  }
  if (parsed.intent === "course_lookup" || parsed.intent === "course_content_query") {
    if (parsed.subjectField === "pdf" || (parsed.wantsPdf && /\bpdf\b/i.test(q))) {
      return "pdf_request";
    }
    if (
      parsed.subjectField &&
      ["credits", "periods", "credits_and_periods", "semester", "branch", "title"].includes(
        parsed.subjectField,
      )
    ) {
      return "subject_metadata";
    }
    return "pdf_request";
  }
  if (/\bresults?\b/.test(q) && !/\b(rule|formula|calculat|revaluat)\b/.test(q)) return "results";
  if (/\btimetables?\b/.test(q) && !/\bperiods?\s+per\s+week\b/.test(q)) return "timetable";
  if (parsed.intent === "institutional_info" || parsed.intent === "navigation_help") {
    return "institutional";
  }
  return "other";
}

export function buildAnswerContract(
  rawQuery: string,
  parsed: ParsedIntent,
  entities: {
    regulation?: string;
    programme?: string;
    department?: string;
    semester?: number | undefined;
    subjectCodes?: string[];
  } = {},
): AnswerContract {
  const norm = normalizeStudentQuery(rawQuery);
  const q = norm.normalized.toLowerCase();
  const baseOc: OutputConstraints | undefined = parsed.outputConstraints;

  const requested = new Set<AnswerContractField>(
    (baseOc?.requestedFields ?? []) as AnswerContractField[],
  );
  const excluded = new Set<AnswerContractExcludedField>(
    (baseOc?.excludedFields ?? []) as AnswerContractExcludedField[],
  );

  const onlyFlag =
    Boolean(baseOc?.onlyFlag) ||
    (/\b(?:only|just)\b/.test(q) && !/\bnot\s+only\b/.test(q) && !/\bonly\s+one\b/.test(q));

  // Explicit format cues (allow bare trailing "table" when NOT "timetable")
  const wantsTable =
    /\b(?:in\s+(?:a\s+)?table|table\s+format|as\s+(?:a\s+)?table|tabular(?:\s+format)?)\b/.test(
      q,
    ) ||
    (/(?<!time\s)(?<!time)\btable(?:\s+(?:please|pls))?[.!?]*$/i.test(q) &&
      !/\btime\s*table/i.test(q));
  const wantsPoints =
    /\b(?:in\s+(?:bullet\s+)?points?|bullet\s+points?|key\s+points?|\d+\s+(?:simple\s+|short\s+|key\s+|brief\s+)?points?|(?:one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:simple\s+|short\s+|key\s+|brief\s+)?points?|as\s+bullets?)\b/.test(
      q,
    );
  const wantsList =
    /\b(?:as\s+(?:a\s+)?list|in\s+(?:a\s+)?list|list\s+(?:only|all|the|them))\b/.test(q);
  const wantsCompare = /\b(?:compare|comparison|side[\s-]*by[\s-]*side|versus|\bvs\.?\b)\b/.test(q);
  const wantsStepByStep =
    /\b(?:step[\s-]*by[\s-]*step|in\s+steps|with\s+steps|show\s+steps)\b/.test(q);
  const suppressExamples =
    /\b(?:without|no|exclude|excluding|omit|skip|don'?t\s+include)\s+(?:any\s+)?examples?\b/.test(
      q,
    );
  const wantsExamples =
    !suppressExamples &&
    /\b(?:with\s+(?:an?\s+)?examples?|give\s+(?:an?\s+)?examples?|for\s+example)\b/.test(q);
  const wantsExplanation =
    /\b(?:explain|explanation|elaborate|detailed|in\s+detail|step[\s-]*by[\s-]*step)\b/.test(q) &&
    !/\b(?:without|no)\s+explanation\b/.test(q);
  const suppressExplanation =
    /\b(?:without|no|skip|omit)\s+(?:any\s+)?(?:explanation|descriptions?|details?)\b/.test(q);
  const wantsAllAvailable = /\b(?:all\s+available|everything\s+available|complete\s+list)\b/.test(
    q,
  );
  const excludeDiscontinued =
    /\b(?:exclude|excluding|without|no|omit|skip)\s+(?:the\s+)?(?:discontinued|old|obsolete|expired|outdated)\b|\bactive\s+(?:regulations?\s+)?only\b|\bcurrent\s+(?:regulations?\s+)?only\b/.test(
      q,
    );

  // Specific projection modes ("names only", "links only", "dates only")
  const namesOnlyCue =
    /\b(?:only\s+(?:the\s+)?(?:subject|course|paper)?\s*(?:names?|titles?)|(?:subject|course|paper)?\s*(?:names?|titles?)\s+only|just\s+(?:the\s+)?(?:subject|course|paper)?\s*(?:names?|titles?))\b/.test(
      q,
    ) ||
    (onlyFlag &&
      /\b(?:names?|titles?)\b/.test(q) &&
      !/\bcodes?\b/.test(q) &&
      !/\blinks?\b/.test(q));
  const linksOnlyCue =
    /\b(?:only\s+(?:the\s+)?(?:official\s+)?(?:pdf\s+)?(?:links?|urls?)|(?:official\s+)?(?:pdf\s+)?(?:links?|urls?)\s+only|just\s+(?:the\s+)?(?:official\s+)?(?:pdf\s+)?(?:links?|urls?))\b/.test(
      q,
    );
  const datesOnlyCue =
    /\b(?:only\s+(?:the\s+)?dates?|dates?\s+only|just\s+(?:the\s+)?dates?)\b/.test(q);
  const wantsLinks =
    linksOnlyCue ||
    (!/\b(?:without|no|exclude|omit|skip|don'?t\s+include)\s+(?:the\s+)?(?:pdf\s+)?(?:links?|urls?)\b/.test(
      q,
    ) &&
      /\b(?:links?|urls?|pdf|pdfs|download|results?\s+links?)\b/.test(q));

  // Negation rules for examples, links, codes, credits, ltp
  if (suppressExamples) excluded.add("examples");
  if (suppressExplanation) excluded.add("explanation");
  if (excludeDiscontinued) excluded.add("discontinued");
  if (
    /\b(?:without|no|exclude|excluding|omit|skip|don'?t\s+include)\s+(?:the\s+)?(?:pdf|pdfs|links?|urls?|downloads?)\b/.test(
      q,
    )
  ) {
    excluded.add("links");
    excluded.add("pdf");
  }
  if (
    /\b(?:without|no|exclude|excluding|omit|skip|don'?t\s+include)\s+(?:the\s+)?(?:subject\s+|course\s+)?codes?\b/.test(
      q,
    ) ||
    (namesOnlyCue && !/\bcodes?\b/.test(q))
  ) {
    excluded.add("codes");
  }
  if (
    /\b(?:without|no|exclude|excluding|omit|skip|don'?t\s+include)\s+(?:the\s+)?(?:(?:l\s*[/-]\s*t\s*[/-]\s*p|ltp|periods?)\s+(?:and|&|or|,)\s+)?credits?\b/.test(
      q,
    )
  ) {
    excluded.add("credits");
    // Final Repair.6 Feature 1: "Give me R24 CSE 3rd semester subjects without credits."
    // Also suppress unrequested L/T/P noise unless the user explicitly requested L/T/P / periods!
    const explicitlyAskedLtp =
      /\b(?:with|include|show|keep|including)\s+(?:the\s+)?(?:l\s*[/-]\s*t\s*[/-]\s*p|ltp|periods?)\b/.test(
        q,
      ) || /\b(?:l\s*[/-]\s*t\s*[/-]\s*p|ltp|periods?)\s+only\b/.test(q);
    const explicitlyNegatedLtp =
      /\b(?:without|no|exclude|excluding|omit|skip)\s+(?:the\s+)?(?:l\s*[/-]\s*t\s*[/-]\s*p|ltp|periods?)\b/.test(
        q,
      );
    if (!explicitlyAskedLtp && !explicitlyNegatedLtp) {
      excluded.add("ltp");
    }
  }
  if (
    /\b(?:without|no|exclude|excluding|omit|skip|don'?t\s+include)\s+(?:the\s+)?(?:credits?\s+(?:and|&|or|,)\s+)?(?:l\s*[/-]\s*t\s*[/-]\s*p|ltp|periods?)\b/.test(
      q,
    )
  ) {
    excluded.add("ltp");
  }
  if (namesOnlyCue) {
    requested.add("titles");
    excluded.add("credits");
    excluded.add("ltp");
    excluded.add("pdf");
    excluded.add("links");
  }
  if (linksOnlyCue) {
    requested.add("links");
    if (/\bpdfs?\b/.test(q)) requested.add("pdf");
    excluded.add("credits");
    excluded.add("ltp");
    excluded.add("explanation");
  }
  if (datesOnlyCue) {
    requested.add("dates");
    excluded.add("links");
    excluded.add("pdf");
    excluded.add("explanation");
  }
  if (wantsStepByStep) requested.add("steps");
  if (wantsExamples) requested.add("examples");

  let verbosity: AnswerContract["verbosity"] = baseOc?.verbosity ?? "default";
  if (
    /\b(?:short|brief|briefly|concise|concisely|quick|one\s+line|summary\s+only|in\s+short)\b/.test(
      q,
    )
  ) {
    verbosity = "short";
  } else if (
    /\b(?:detailed|in\s+detail|detail|complete|full\s+explanation|comprehensive|elaborate)\b/.test(
      q,
    )
  ) {
    verbosity = "detailed";
  }

  const exactItemCount = parseExactItemCount(q);
  const questionType = mapQuestionType(parsed, q);

  // Repair.7 Universal Syllabus Formatting Directives
  // Guard with negative lookbehind so "unit one headings" / "unit 1 headings" never sets exactHeadingCount = 1!
  const headingCountM = q.match(
    /(?<!\bunit\s+)\b(?:exactly\s+|give\s+(?:me\s+)?(?:the\s+)?|show\s+(?:me\s+)?(?:the\s+)?|only\s+(?:the\s+)?|list\s+(?:the\s+)?)?([1-9]|one|two|three|four|five|six)\s+(?:main\s+)?(?:headings?|sections?|major\s+topics?)\b/i,
  );
  const exactHeadingCount = headingCountM?.[1]
    ? (WORD_NUM_MAP[headingCountM[1].toLowerCase()] ?? Number.parseInt(headingCountM[1], 10))
    : undefined;
  const boldHeadings = !/\b(?:without|no|exclude|omit)\s+bold\b/.test(q);
  const wantsHeadingsOnly =
    /\b(?:only\s+(?:the\s+)?(?:main\s+|major\s+)?headings?|(?:main\s+|major\s+)?headings?\s+only|just\s+(?:the\s+)?(?:main\s+)?headings?|list\s+(?:all\s+)?(?:the\s+)?(?:main\s+|major\s+)?headings?|only\s+(?:the\s+)?main\s+topics?|main\s+topics?\s+only|without\s+sub[\s-]?topics?|exclude\s+sub[\s-]?topics?|no\s+sub[\s-]?topics?|headings?\s+bold|headings?\s+in\s+bold)\b/.test(
      q,
    ) ||
    (Boolean(exactHeadingCount) &&
      !/\b(?:sub[\s-]?topics?|full\s+syllabus|topics?\s+under|details?)\b/.test(q));
  const wantsSubtopicsOnly =
    /\b(?:only\s+(?:the\s+)?sub[\s-]?topics?|sub[\s-]?topics?\s+only|just\s+(?:the\s+)?sub[\s-]?topics?|without\s+(?:main\s+)?headings?|exclude\s+(?:main\s+)?headings?|no\s+(?:main\s+)?headings?)\b/.test(
      q,
    );
  const wantsNumbered = /\b(?:numbered\s+list|in\s+numbered|numbered\s+format|in\s+numbers)\b/.test(
    q,
  );
  const wantsBulleted = /\b(?:bulleted\s+list|in\s+bulleted|bullet\s+points?|in\s+bullets?)\b/.test(
    q,
  );
  const corpusWide =
    !parsed.unitNumber &&
    /\b(?:all|every|complete|entire)\b/.test(q) &&
    /\b(?:subjects?|syllabi|syllabus|courses?|knowledge\s+base|corpus|repository)\b/.test(q) &&
    /\b(?:unit\s+headings?|units?\s+and\s+headings?|unit[\s-]*wise|all\s+units?|headings?|parsed\s+units?|structure|sub[\s-]?topics?|knowledge\s+base|corpus)\b/.test(
      q,
    );

  let syllabusMode: AnswerSyllabusMode | undefined;
  if (wantsTable) syllabusMode = "table";
  else if (wantsSubtopicsOnly) syllabusMode = "subtopics_only";
  else if (wantsHeadingsOnly) syllabusMode = "headings_only";
  else if (wantsNumbered) syllabusMode = "numbered";
  else if (wantsBulleted) syllabusMode = "bulleted";
  else if (
    parsed.unitNumber ||
    parsed.syllabusSection === "unit_topics" ||
    /\b(?:full\s+syllabus|topics?\s+separately|separate\s+headings?)\b/.test(q)
  ) {
    syllabusMode = "hierarchy";
  }

  let outputFormat: AnswerOutputFormat = "auto";
  if (linksOnlyCue) outputFormat = "links_only";
  else if (datesOnlyCue) outputFormat = "dates_only";
  else if (wantsCompare && wantsTable) outputFormat = "comparison_table";
  else if (wantsTable) outputFormat = "table";
  else if (namesOnlyCue) outputFormat = "names_only";
  else if (wantsPoints || wantsNumbered || wantsBulleted) outputFormat = "points";
  else if (wantsList) outputFormat = "list";
  else if (questionType === "semester_subjects") outputFormat = "table";
  else if (questionType === "subject_metadata") outputFormat = "metadata_only";
  else if (questionType === "comparison") outputFormat = "comparison_table";
  else if (wantsStepByStep || questionType === "calculation") outputFormat = "points";

  const suppressLinks =
    excluded.has("links") ||
    excluded.has("pdf") ||
    outputFormat === "names_only" ||
    outputFormat === "dates_only" ||
    (questionType === "semester_subjects" &&
      (excluded.has("credits") || excluded.has("ltp")) &&
      !wantsLinks) ||
    (questionType === "subject_metadata" && !wantsLinks);

  const syllabusListStyle: "numbered" | "bulleted" | undefined = wantsNumbered
    ? "numbered"
    : wantsBulleted
      ? "bulleted"
      : undefined;
  return {
    questionType,
    outputFormat,
    ...(syllabusMode ? { syllabusMode } : {}),
    ...(syllabusListStyle ? { syllabusListStyle } : {}),
    ...(exactHeadingCount !== undefined ? { exactHeadingCount } : {}),
    boldHeadings,
    ...(corpusWide ? { corpusWide: true } : {}),
    requestedFields: Array.from(requested),
    excludedFields: Array.from(excluded),
    ...(exactItemCount !== undefined ? { exactItemCount } : {}),
    verbosity,
    onlyFlag,
    wantsLinks,
    suppressLinks,
    wantsExplanation,
    suppressExplanation,
    wantsExamples,
    suppressExamples,
    wantsStepByStep,
    wantsAllAvailable,
    excludeDiscontinued,
    requestedEntities: {
      regulation: entities.regulation ?? "",
      programme: entities.programme ?? "",
      department: entities.department ?? "",
      ...(entities.semester !== undefined ? { semester: entities.semester } : {}),
      subjectCodes: entities.subjectCodes ?? [],
    },
  };
}

/**
 * Projects a markdown table to drop excluded columns (`credits`, `ltp`, `codes`)
 * or keep only `Subject Title` when `names_only` + `table` is requested.
 */
function transformMarkdownTables(answer: string, contract: AnswerContract): string {
  const dropCredits = contract.excludedFields.includes("credits");
  const dropLtp = contract.excludedFields.includes("ltp");
  const dropCodes = contract.excludedFields.includes("codes");
  const dropLinks =
    contract.excludedFields.includes("links") || contract.excludedFields.includes("pdf");

  if (!dropCredits && !dropLtp && !dropCodes && !dropLinks) return answer;

  const lines = answer.split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    const next = lines[i + 1] ?? "";
    if (
      line.trim().startsWith("|") &&
      line.trim().endsWith("|") &&
      /^\|[\s\-:|]+\|$/.test(next.trim())
    ) {
      const splitRow = (r: string) =>
        r
          .trim()
          .slice(1, -1)
          .split("|")
          .map((c) => c.trim());
      const headers = splitRow(line);
      const keepIdx: number[] = [];
      for (let hi = 0; hi < headers.length; hi++) {
        const hl = (headers[hi] ?? "").toLowerCase();
        if (dropCredits && /\bcredit/i.test(hl)) continue;
        if (dropLtp && /\bperiod|l\/t\/p|\bltp\b/i.test(hl)) continue;
        if (dropCodes && /^code$/i.test(hl)) continue;
        if (dropLinks && /\blink|pdf|url/i.test(hl)) continue;
        keepIdx.push(hi);
      }
      if (keepIdx.length === 0) {
        keepIdx.push(Math.min(1, headers.length - 1));
      }
      const proj = (cells: string[]) =>
        `| ${keepIdx.map((idx) => cells[idx] ?? "—").join(" | ")} |`;
      out.push(proj(headers));
      out.push(`|${keepIdx.map(() => "---").join("|")}|`);
      i += 2;
      while (i < lines.length) {
        const rl = (lines[i] ?? "").trim();
        if (!rl.startsWith("|") || !rl.endsWith("|")) break;
        out.push(proj(splitRow(rl)));
        i++;
      }
      continue;
    }
    out.push(line);
    i++;
  }
  return out.join("\n");
}

function extractUrlsFromText(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of text.matchAll(/https?:\/\/[^\s)>\]]+/gi)) {
    const clean = m[0].replace(/[.,;:'"]+$/, "");
    const safe = safeExternalUrl(clean);
    if (safe && !seen.has(safe)) {
      seen.add(safe);
      out.push(safe);
    }
  }
  return out;
}

function extractCourseNamesFromEntitiesOrText(
  answer: string,
  entities: ResultEntity[],
  limit?: number,
): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  const pushName = (raw: string) => {
    const clean = raw.replace(/\s+/g, " ").trim();
    if (!clean || /^[-—]+$/.test(clean)) return;
    if (!seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      names.push(clean);
    }
  };
  if (
    entities.length > 0 &&
    entities.every((e) => e.kind === "semester_course" || e.kind === "subject_doc")
  ) {
    for (const e of entities) pushName(e.title);
  } else {
    for (const line of answer.split("\n")) {
      const t = line.trim();
      if (t.startsWith("|")) {
        const cells = t
          .slice(1, -1)
          .split("|")
          .map((c) => c.trim());
        if (
          cells.length >= 2 &&
          !/^code$/i.test(cells[0] ?? "") &&
          !/^[-:]+$/.test(cells[0] ?? "")
        ) {
          pushName(cells[1] ?? "");
        }
      } else {
        const bm = t.match(/^[•-]\s*(?:[A-Z0-9/]+\s+[—–-]\s+)?(.+?)(?:\s*:\s*.*)?$/);
        if (bm?.[1] && !/^(?:Note|Tip|Source|Verification|Identifiers)\b/i.test(bm[1])) {
          pushName(bm[1]);
        }
      }
    }
  }
  return limit ? names.slice(0, limit) : names;
}

function extractDateLinesFromText(answer: string, limit?: number): string[] {
  const out: string[] = [];
  const dateRx = /\b(?:\d{1,2}[-/ ](?:[A-Za-z]{3,9}|\d{1,2})[-/ ]\d{4}|\d{4}-\d{2}-\d{2})\b/;
  for (const line of answer.split("\n")) {
    const clean = line.trim();
    if (!clean || /^Note:/i.test(clean)) continue;
    if (dateRx.test(clean)) {
      const cleaned = clean
        .replace(/https?:\/\/\S+/gi, "")
        .replace(/\[\s*\]/g, "")
        .replace(/\s{2,}/g, " ")
        .trim();
      if (cleaned) out.push(cleaned);
    }
  }
  return limit ? out.slice(0, limit) : out;
}

function splitGroundedPoints(answer: string): string[] {
  const rawLines = answer
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  // Drop decorative metadata header lines when converting prose/clauses into bullet points
  const bodyLines = rawLines.filter(
    (l) =>
      !/^(?:📘|📄|📅|🗓️|📢|📊|🧮)?\s*Identifiers:/i.test(l) &&
      !/^Verification:/i.test(l) &&
      !/^Verbatim rule from official regulation PDF:/i.test(l) &&
      !/^Open the (?:Library|Notices|Syllabus|Coverage|Regulations) tab/i.test(l) &&
      !/^Ask a specific rule question/i.test(l) &&
      !/^Tips:$/i.test(l),
  );

  // First check existing bullets
  const bullets = bodyLines
    .filter((l) => /^[•\-*]\s+/.test(l))
    .map((l) => l.replace(/^[•\-*]\s+/, "").trim())
    .filter((l) => l.length > 0);
  if (bullets.length >= 3) {
    return bullets;
  }

  // Otherwise split meaningful grounded sentences inside body lines (preserving decimal dots like 9.25 or Cl. 7.1!)
  const sentences: string[] = [];
  for (const line of bullets.length > 0 ? bullets : bodyLines) {
    if (line.length <= 140 && !/^(?:📘|📄|📅|🗓️|📢|📊)/.test(line)) {
      sentences.push(line);
      continue;
    }
    const cleanedLine = line.replace(/^(?:📘|📄|📅|🗓️|📢|📊)\s*/, "");
    const parts = cleanedLine
      .split(/(?<=[.!?])\s+(?=[A-Z0-9("'])/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 12 && !/^(?:Cl|Dr|Mr|Ms|No|Rs|Sec|Sem|Fig)\.?$/i.test(s));
    if (parts.length > 1) sentences.push(...parts);
    else if (cleanedLine.length >= 10) sentences.push(cleanedLine);
  }

  return sentences;
}

function removeDuplicateBlocksAndLines(text: string): { text: string; removed: number } {
  const seenLines = new Set<string>();
  const out: string[] = [];
  let removed = 0;
  let prevBlank = false;
  for (const rawLine of text.split("\n")) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (!prevBlank && out.length > 0) out.push("");
      prevBlank = true;
      continue;
    }
    prevBlank = false;
    // Allow repeating table separator lines or headings across Theory/Labs tables
    const isTableSep = /^\|[\s\-:|]+\|$/.test(trimmed);
    const isTableHeader =
      /^\|\s*Code\s*\|/i.test(trimmed) || /^\|\s*Subject Title\s*\|/i.test(trimmed);
    if (!isTableSep && !isTableHeader && trimmed.length >= 18) {
      const key = trimmed.toLowerCase().replace(/\s+/g, " ");
      if (seenLines.has(key)) {
        removed++;
        continue;
      }
      seenLines.add(key);
    }
    out.push(rawLine);
  }
  return { text: out.join("\n").trim(), removed };
}

function stripNoiseLines(
  text: string,
  contract: AnswerContract,
): { text: string; removed: number } {
  let removed = 0;
  const lines = text.split("\n");
  const out: string[] = [];

  for (const rawLine of lines) {
    const t = rawLine.trim();
    // Strip example lines when explicitly excluded ("without examples")
    if (contract.suppressExamples && /^(?:Example|For example|e\.g\.)\s*[:—-]/i.test(t)) {
      removed++;
      continue;
    }
    // Strip unrequested generic filler on concise / constrained / filtered responses
    if (
      (contract.onlyFlag ||
        contract.verbosity === "short" ||
        contract.outputFormat === "names_only" ||
        contract.outputFormat === "links_only" ||
        contract.outputFormat === "dates_only" ||
        contract.excludedFields.length > 0) &&
      (/^(?:Open the (?:Library|Notices|Syllabus|Coverage|Regulations) tab|Use the (?:Library|Notices|Syllabus|Coverage|Regulations) tab|Ask a specific rule question|Always confirm your exact class\/regulation PDF)/i.test(
        t,
      ) ||
        /^Note:\s*These are academic-calendar dates\./i.test(t))
    ) {
      removed++;
      continue;
    }
    // Strip excluded inline credit / LTP metadata lines when forbidden
    if (
      contract.excludedFields.includes("credits") &&
      contract.questionType !== "semester_subjects" &&
      /^(?:•|-)?\s*(?:Total\s+)?Credits?\s*:/i.test(t)
    ) {
      removed++;
      continue;
    }
    if (
      contract.excludedFields.includes("ltp") &&
      contract.questionType !== "semester_subjects" &&
      /^(?:•|-)?\s*Periods\/Week\s*\(L\/T\/P\)\s*:/i.test(t)
    ) {
      removed++;
      continue;
    }
    if (
      (contract.excludedFields.includes("links") || contract.excludedFields.includes("pdf")) &&
      /^(?:•|-)?\s*(?:Direct\s+)?(?:Official\s+)?(?:PDF|Source\s+Page)(?:\s+URL|\s+link)?\s*:\s*https?:\/\//i.test(
        t,
      )
    ) {
      removed++;
      continue;
    }
    out.push(rawLine);
  }
  return {
    text: out
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
    removed,
  };
}

export type ValidateRepairInput = {
  question: string;
  contract: AnswerContract;
  answer: string;
  answerFound: boolean;
  documentMatched: boolean;
  status: string;
  reason: string;
  sourceUrl?: string | undefined;
  pdfUrl?: string | undefined;
  provenance?: SourceProvenance[] | undefined;
  entities?: ResultEntity[] | undefined;
  activeContext?: ActiveContext | undefined;
};

export type ValidateRepairOutput = {
  answer: string;
  suppressLinks: boolean;
  sourceUrl?: string | undefined;
  pdfUrl?: string | undefined;
  provenance?: SourceProvenance[] | undefined;
  validationChecks: ContractValidationChecks;
};

export function validateAndRepairResponse(input: ValidateRepairInput): ValidateRepairOutput {
  const { contract } = input;
  const issues: string[] = [];
  let text = String(input.answer ?? "").trim();
  const entities = input.entities ?? [];
  const provenance = input.provenance ?? [];

  // Do NOT distort clarification prompts or honest unavailable/error replies into empty tables/lists
  const isGeneralOrMixedAi =
    input.reason.startsWith("general_educational") || input.reason.startsWith("mixed_grounded_");

  const isPassThroughStatus =
    isGeneralOrMixedAi ||
    input.status === "clarification_needed" ||
    input.status === "no_matching_document" ||
    input.status === "ambiguous" ||
    input.reason === "conversation_reset" ||
    input.reason === "small_talk" ||
    input.reason === "prompt_injection_blocked";

  let duplicatesRemoved = 0;
  let noiseLinesRemoved = 0;

  if (!isPassThroughStatus && input.answerFound && text) {
    // 1. Apply structured table column exclusions (credits / ltp / codes / links)
    if (text.includes("|")) {
      text = transformMarkdownTables(text, contract);
    }

    // 2. Output projection: `names_only` (ALWAYS strips codes, pipes, credits, L/T/P, links!)
    if (contract.outputFormat === "names_only") {
      const names = extractCourseNamesFromEntitiesOrText(text, entities, contract.exactItemCount);
      if (names.length > 0) {
        text = names.map((n) => `- ${n}`).join("\n");
      }
    } else if (
      contract.outputFormat === "table" &&
      contract.excludedFields.includes("codes") &&
      !text.includes("|")
    ) {
      const names = extractCourseNamesFromEntitiesOrText(text, entities, contract.exactItemCount);
      if (names.length > 0) {
        text = [
          "| Subject Title |",
          "|---|",
          ...names.map((n) => `| ${n.replace(/\|/g, "/")} |`),
        ].join("\n");
      }
    }

    // 3. Output projection: `links_only`
    if (contract.outputFormat === "links_only") {
      const urls = new Set<string>();
      for (const u of extractUrlsFromText(text)) urls.add(u);
      if (input.pdfUrl) {
        const s = safeExternalUrl(input.pdfUrl);
        if (s) urls.add(s);
      }
      if (input.sourceUrl) {
        const s = safeExternalUrl(input.sourceUrl);
        if (s) urls.add(s);
      }
      for (const e of entities) {
        if (e.pdfUrl) {
          const s = safeExternalUrl(e.pdfUrl);
          if (s) urls.add(s);
        }
      }
      for (const p of provenance) {
        if (p.pdfUrl) {
          const s = safeExternalUrl(p.pdfUrl);
          if (s) urls.add(s);
        } else if (p.sourcePage && urls.size === 0) {
          const s = safeExternalUrl(p.sourcePage);
          if (s) urls.add(s);
        }
      }
      const list = Array.from(urls);
      const limited = contract.exactItemCount ? list.slice(0, contract.exactItemCount) : list;
      if (limited.length > 0) {
        // Keep a single concise disclosure line if exact batch results links weren't individually archived
        const honestLine =
          contract.questionType === "results" && /not individually indexed/i.test(text)
            ? "Note: Individual batch/semester result PDFs are hosted dynamically on the official portal:\n"
            : "";
        text = `${honestLine}${limited.join("\n")}`;
      }
    }

    // 4. Output projection: `dates_only`
    if (contract.outputFormat === "dates_only") {
      const dateLines = extractDateLinesFromText(text, contract.exactItemCount);
      if (dateLines.length > 0) {
        text = dateLines.join("\n");
      }
    }

    // 5. Output projection: `points` with optional `exactItemCount`
    //    (SKIP flattening when `syllabusMode` already produced structured hierarchy/headings/subtopics/numbered/bulleted!)
    if (
      contract.outputFormat === "points" &&
      !text.includes("|") &&
      contract.questionType !== "calculation" &&
      !contract.syllabusMode
    ) {
      const pts = splitGroundedPoints(text);
      if (pts.length > 0) {
        const target = contract.exactItemCount;
        const picked = target
          ? pts.slice(0, target)
          : pts.slice(0, contract.verbosity === "short" ? 3 : 8);
        text = picked.map((p, idx) => `${idx + 1}. ${p}`).join("\n");
        if (target && picked.length < target) {
          text += `\n\nNote: Only ${picked.length} distinct grounded point${picked.length === 1 ? "" : "s"} appear in the matched official text (no filler added).`;
          issues.push(`fewer_grounded_points_than_requested:${picked.length}/${target}`);
        }
      }
    }

    // 6. Exact item count on bullet/numbered lists when format isn't `points`/`names_only`/`links_only`/`dates_only`
    if (
      contract.exactItemCount &&
      contract.outputFormat !== "points" &&
      contract.outputFormat !== "names_only" &&
      contract.outputFormat !== "links_only" &&
      contract.outputFormat !== "dates_only" &&
      !text.includes("|")
    ) {
      const lines = text.split("\n");
      const itemLinesIdx: number[] = [];
      for (let i = 0; i < lines.length; i++) {
        if (/^[•-]\s+/.test((lines[i] ?? "").trim())) itemLinesIdx.push(i);
      }
      if (itemLinesIdx.length > contract.exactItemCount) {
        const keepSet = new Set(itemLinesIdx.slice(0, contract.exactItemCount));
        text = lines.filter((_, i) => !itemLinesIdx.includes(i) || keepSet.has(i)).join("\n");
      }
    }

    // 7. Short/brief verbosity trim for prose when no table/code dump is requested
    if (
      contract.verbosity === "short" &&
      contract.outputFormat === "auto" &&
      !text.includes("|") &&
      text.length > 650 &&
      contract.questionType !== "semester_subjects"
    ) {
      const pts = splitGroundedPoints(text);
      if (pts.length >= 2) {
        text = pts
          .slice(0, 3)
          .map((p) => `• ${p}`)
          .join("\n");
      }
    }

    // 8. Noise reduction & deduplication
    const noiseRes = stripNoiseLines(text, contract);
    text = noiseRes.text;
    noiseLinesRemoved += noiseRes.removed;

    const dedupeRes = removeDuplicateBlocksAndLines(text);
    text = dedupeRes.text;
    duplicatesRemoved += dedupeRes.removed;
  }

  const isGeneralOnly = input.reason.startsWith("general_educational");
  const effectiveSuppressLinks = isGeneralOnly ? true : contract.suppressLinks;

  // 9. URL safety & deduplication checks
  const cleanSourceUrl = effectiveSuppressLinks
    ? undefined
    : safeExternalUrl(input.sourceUrl) || undefined;
  const cleanPdfUrl = effectiveSuppressLinks
    ? undefined
    : safeExternalUrl(input.pdfUrl) || undefined;
  const seenProv = new Set<string>();
  const cleanProv = provenance.filter((p) => {
    const key = `${p.sourceId}:${p.clauseRef ?? ""}:${p.pdfUrl ?? p.sourcePage ?? ""}`;
    if (seenProv.has(key)) return false;
    seenProv.add(key);
    if (p.pdfUrl && (/GRC%20Policy\.pdf/i.test(p.pdfUrl) || !safeExternalUrl(p.pdfUrl)))
      return false;
    if (p.sourcePage && (/GRC%20Policy\.pdf/i.test(p.sourcePage) || !safeExternalUrl(p.sourcePage)))
      return false;
    return true;
  });

  // 10. Validate excluded fields are genuinely absent from returned tables
  let excludedFieldsAbsent = true;
  const tableHeaders = text
    .split("\n")
    .filter((l) => l.trim().startsWith("|") && /code|subject title|feature/i.test(l))
    .join(" ");
  if (contract.excludedFields.includes("credits") && /\bcredits?\b/i.test(tableHeaders)) {
    excludedFieldsAbsent = false;
    issues.push("excluded_credits_header_present");
  }
  if (contract.excludedFields.includes("ltp") && /\bperiods?|l\/t\/p|\bltp\b/i.test(tableHeaders)) {
    excludedFieldsAbsent = false;
    issues.push("excluded_ltp_header_present");
  }
  if (contract.excludedFields.includes("codes") && /\|\s*code\s*\|/i.test(tableHeaders)) {
    excludedFieldsAbsent = false;
    issues.push("excluded_codes_header_present");
  }

  // 11. Check item count
  let itemCountMatched = true;
  if (contract.exactItemCount && !isPassThroughStatus) {
    const bulletMatches = text
      .split("\n")
      .filter((l) => /^(?:\d+\.|[•-])\s+/.test(l.trim())).length;
    const urlMatches =
      contract.outputFormat === "links_only"
        ? text.split("\n").filter((l) => /^https?:\/\//i.test(l.trim())).length
        : 0;
    const actualCount = contract.outputFormat === "links_only" ? urlMatches : bulletMatches;
    if (actualCount > contract.exactItemCount) {
      itemCountMatched = false;
      issues.push(`item_count_exceeded:${actualCount}>${contract.exactItemCount}`);
    }
  }

  const emittedUrls = extractUrlsFromText(text);
  // For general educational answers, allow code examples containing localhost/example.com URLs
  // without breaking institutional URL validation on verified official links.
  const linksRelevantAndSafe = isGeneralOnly
    ? emittedUrls.every((u) => !/GRC%20Policy\.pdf/i.test(u) && !/^javascript:/i.test(u))
    : emittedUrls.every((u) => !/GRC%20Policy\.pdf/i.test(u) && Boolean(safeExternalUrl(u)));
  if (!linksRelevantAndSafe) issues.push("unsafe_url_detected");

  const contractSatisfied = excludedFieldsAbsent && itemCountMatched && linksRelevantAndSafe;

  return {
    answer: text,
    suppressLinks: effectiveSuppressLinks,
    ...(cleanSourceUrl ? { sourceUrl: cleanSourceUrl } : {}),
    ...(cleanPdfUrl ? { pdfUrl: cleanPdfUrl } : {}),
    ...(cleanProv.length > 0 ? { provenance: cleanProv } : {}),
    validationChecks: {
      contractSatisfied,
      formatApplied: contract.outputFormat,
      excludedFieldsAbsent,
      itemCountMatched,
      linksRelevantAndSafe,
      duplicatesRemoved,
      noiseLinesRemoved,
      issues,
    },
  };
}
