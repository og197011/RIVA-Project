import { createFileRoute } from "@tanstack/react-router";
import {
  getAcademicCalendars,
  getCatalogue,
  getCombinedSubjects,
  getCombinedSubjectsByRegCode,
  getFacultyDirectory,
  getNotices,
  getRegulationClauses,
  getRetrievalIndex,
  getSemesterCatalogue,
  getSemesterCoursesByCode,
  getSemesterCoursesByKey,
  getSemesterCoursesByRegCode,
  getSiteDirectory,
  getStats,
  getStructuredSyllabi,
  getStructuredSyllabiByRegCode,
  type AcademicCalendarRow,
  type SemesterCourseEntry,
} from "@/lib/riva-data";
import {
  parseStructuredIntent,
  type HighLevelIntent,
  type ParsedIntent,
} from "@/lib/riva-intent-v4";
import {
  answerAcademicCalendar,
  answerAllRegulations,
  answerCatalogueStats,
  answerCorpusWideSyllabus,
  answerExamTimetables,
  answerIndividualSubject,
  answerMiniAcademicQuestion,
  answerNavigationHelp,
  answerPluralEntityFollowup,
  answerRegulationClause,
  answerRegulationComparison,
  answerSemesterCatalogue,
  answerSyllabusStructured,
  buildProvenanceFromAnswer,
  buildResultEntitiesFromAnswer,
  detectSemesterBranch,
  tryAnswerSpecificFee,
} from "@/lib/riva-answerers";
import { normalizeStudentQuery } from "@/lib/riva-nlu-normalize";
import {
  buildAnswerContract,
  validateAndRepairResponse,
  type AnswerContract,
  type ContractValidationChecks,
} from "@/lib/riva-contract";
import {
  detectSubjectAliasMention,
  doesAliasMatchTitle,
  isCorpusWideSyllabusQuery,
} from "@/lib/riva-subject-aliases";
import {
  buildSignedEnvelope,
  commitTurnToState,
  createEmptyConversationState,
  isInstitutionalDomain,
  nextUnitAfter,
  parseSemesterResultEntitiesFromAnswer,
  resolveTurnContext,
  verifyOrRecoverState,
  type ActiveContext,
  type ConversationState,
  type PendingClarification,
  type ResultEntity,
  type SignedContextEnvelope,
  type TurnResolution,
} from "@/lib/riva-context";
import {
  answerCrossDocumentQuery,
  buildKbProvenance,
  detectSourceConflicts,
  enrichRegulationBooklet,
  resolveCatalogueConflict,
  type SourceConflict,
  type SourceProvenance,
} from "@/lib/riva-knowledge";
import {
  getAiConfig,
  runControlledAiSynthesis,
  runGeneralEducationalAnswer,
  runMixedGroundedExplanation,
  type AiChatMessage,
  type AiErrorCode,
  type AiProviderId,
  type AiTokenUsage,
  type GroundedEvidence,
} from "@/lib/riva-ai";
import {
  classifyQueryRoute,
  detectConversationalFastPath,
  type QueryRouteClass,
} from "@/lib/riva-query-router";
import {
  bridgeTeluguQueryToEnglish,
  bridgeTenglishQueryToEnglish,
  detectInputLanguage,
  detectTeluguFastPath,
  getLocalizedSystemMessage,
  localizeSuggestionLabel,
  normalizeLanguagePreference,
  resolveResponseLanguage,
  wrapInstitutionalAnswerInLanguage,
  type EffectiveLanguage,
  type ResponseLanguagePref,
} from "@/lib/riva-telugu";
import {
  CALC_DISCLAIMER,
  REGULATION_SPECS,
  calculateAttendance,
  calculateCgpa,
  calculateCie,
  calculateCreditProgress,
  calculateSeeTargets,
  calculateSgpa,
  convertCgpaToPercentage,
  type CalcRegulationId,
  type CalcResult,
} from "@/lib/riva-calculators";
import {
  splitCompoundQuestion,
  verifyResponseQuality,
  type AskQualityChecks,
} from "@/lib/riva-quality";
import {
  checkPrivacyOrCredentialRequest,
  tryAnswerFacultyQuery,
  tryAnswerSiteDirectoryQuery,
} from "@/lib/riva-faculty";
import {
  detectBranch,
  extractAllRegulations,
  extractSubjectCodes,
  normalizeRegulation,
  normalizeSubjectCode,
  runStrictAcademicRetrieval,
  type StrictRetrievalResult,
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
import { KB, type KbChunk } from "@/lib/rvrjc-kb";

export type { AskQualityChecks } from "@/lib/riva-quality";

export type AskRequestBody = {
  question?: string;
  query?: string;
  message?: string;
  history?: Array<{ role: "user" | "assistant"; text: string }>;
  contextEnvelope?: SignedContextEnvelope;
  reset?: boolean;
};

export type AskAiMeta = {
  usedAi: boolean;
  provider: AiProviderId;
  model?: string | undefined;
  queryClass?: QueryRouteClass | undefined;
  latencyMs?: number | undefined;
  errorCode?: AiErrorCode | undefined;
  fallbackReason?: string | undefined;
  usage?: AiTokenUsage | undefined;
};

export type AskFreshnessMeta = {
  datasetVerifiedDate?: string | undefined;
  kbVersion: string;
  publicationDate?: string | undefined;
  academicYear?: string | undefined;
  regulation?: string | undefined;
};

export type AskNluMeta = {
  confidenceLevel: "high" | "medium" | "low";
  confidenceScore: number;
  tenglishDetected: boolean;
  editsCount: number;
};

export type AskResponseBody = StrictRetrievalResult & {
  contextEnvelope?: SignedContextEnvelope | undefined;
  activeContext?: ActiveContext | undefined;
  provenance?: SourceProvenance[] | undefined;
  conflicts?: SourceConflict[] | undefined;
  followUpSuggestions?: string[] | undefined;
  qualityChecks?: AskQualityChecks | undefined;
  contract?: AnswerContract | undefined;
  validationChecks?: ContractValidationChecks | undefined;
  suppressLinks?: boolean | undefined;
  freshness?: AskFreshnessMeta | undefined;
  nluMeta?: AskNluMeta | undefined;
  aiMeta?: AskAiMeta | undefined;
};

/**
 * POST /api/public/ask (RIVA v4.4 — Final Repair.4)
 *
 * Layered, deterministic-first institutional assistant pipeline:
 *  1. Dual-layer rate limiting (with self-healed `sessionId`), 32 KB streaming body limit,
 *     600-char query validation, and prompt-injection blocking.
 *  2. Structured Conversation Context Engine (`riva-context.ts`): HMAC-signed 8 KB envelopes,
 *     stateless `history` fallback, reset handling, ordinals, singular/plural pronouns,
 *     corrections, topic switching, and transparent mini QA.
 *  3. Unified Institutional Knowledge & Source Provenance (`riva-knowledge.ts` + `riva-answerers.ts`):
 *     strict 5-tuple identity, 17-booklet clause page refs + `9.25` rejoining, conflict &
 *     missing-field transparency, and lazy dataset loading (`retrieval_index.json` skipped on fast paths).
 *  4. Controlled AI Layer (`riva-ai.ts`): default `"none"` deterministic fallback + post-generation
 *     grounding verification.
 *  5. Regulation-aware Student Calculators (`riva-calculators.ts`) + Quality Engine &
 *     Compound Multi-Part Question Splitter (`riva-quality.ts`).
 */

const STOP = new Set([
  "the",
  "a",
  "an",
  "is",
  "are",
  "was",
  "of",
  "for",
  "to",
  "in",
  "on",
  "at",
  "and",
  "or",
  "do",
  "does",
  "did",
  "how",
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
  "i",
  "my",
  "me",
  "can",
  "could",
  "should",
  "would",
  "please",
  "tell",
  "about",
  "there",
  "this",
  "that",
  "it",
  "be",
  "you",
  "your",
  "get",
  "find",
  "any",
  "much",
  "many",
  "bro",
  "sir",
  "pls",
  "plz",
  "give",
  "show",
  "need",
  "want",
  "know",
  "list",
  "official",
  "college",
  "info",
  "information",
  "details",
]);

function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s.&-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
}

function scoreKbChunk(question: string, chunk: KbChunk): number {
  const q = normalizeStudentQuery(question).normalized.toLowerCase();
  const qTokens = tokens(q);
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

  const denom = Math.min(6, Math.max(2.5, qTokens.length * 0.65));
  return rawScore / denom;
}

function contextBoostFromActive(chunk: KbChunk, ctx: ActiveContext): number {
  if (ctx.domain === "none") return 0;
  let b = 0;
  const text = `${chunk.answer} ${chunk.topic}`.toLowerCase();
  if (ctx.regulation && text.includes(ctx.regulation.toLowerCase())) b += 0.08;
  if (ctx.programme && text.includes(ctx.programme.toLowerCase())) b += 0.05;
  return b;
}

function smallTalk(question: string): {
  intentClass: "GREETING" | "CAPABILITY" | "THANKS" | "GOODBYE" | "GENERAL_CONVERSATION";
  answer: string;
  reason: string;
} | null {
  return detectConversationalFastPath(question);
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

function resolveCalcRegulationId(
  reg: string,
  prog: string,
  query: string,
): {
  calcReg: CalcRegulationId;
  assumed: boolean;
} {
  const r = reg.toUpperCase();
  const p = prog.toUpperCase() || detectProgramme(query);
  if (r === "R26") return { calcReg: "R26_BTECH", assumed: false };
  if (r === "R24") return { calcReg: p === "BBA" ? "R24_BBA" : "R24_BTECH", assumed: false };
  if (r === "R20") return { calcReg: p === "MCA" ? "R20_MCA" : "R20_BTECH", assumed: false };
  if (r === "R18") return { calcReg: "R18_BTECH", assumed: false };
  if (r === "R16") return { calcReg: "R16_BTECH", assumed: false };
  if (r === "R12") return { calcReg: "R12_BTECH", assumed: false };
  if (r === "R25") return { calcReg: "R25_PG", assumed: false };
  if (r === "R21") return { calcReg: "R21_PG", assumed: false };
  if (r === "R17") return { calcReg: "R17_PG", assumed: false };
  return { calcReg: p === "BBA" ? "R24_BBA" : "R24_BTECH", assumed: true };
}

function formatCalcResultAnswer<T>(
  heading: string,
  res: CalcResult<T>,
  summaryLines: string[],
  assumedNote?: string,
): string {
  const lines: string[] = [
    `🧮 ${heading} (${REGULATION_SPECS[res.regulation].label})`,
    ...(assumedNote ? [`Note: ${assumedNote}`] : []),
    "",
    ...summaryLines,
    "",
    "Calculation Steps:",
    ...res.steps.map((s) => `• ${s.label}: ${s.formula} = ${s.result}`),
  ];
  if (res.warnings.length > 0) {
    lines.push("", "Important Notes / Warnings:");
    for (const w of res.warnings) lines.push(`• ${w}`);
  }
  if (res.clauseCitations.length > 0) {
    lines.push("", `Official Regulation Reference: ${res.clauseCitations.join("; ")}`);
  }
  lines.push("", res.disclaimer);
  return lines.join("\n");
}

function answerConversationalCalculator(
  question: string,
  parsed: ParsedIntent,
  reg: string,
  prog: string,
): DispatchOutcome {
  const cue = parsed.calculatorCue ?? "sgpa";
  const { calcReg, assumed } = resolveCalcRegulationId(reg, prog, question);
  const spec = REGULATION_SPECS[calcReg];
  const assumedNote = assumed
    ? `Regulation not specified; using ${spec.label} as default. Specify R26/R24/R20/R18/R16/R12/R25 PG/R21 PG/R20 MCA/R17 PG for exact regulation rules.`
    : undefined;
  const ql = question.toLowerCase();

  // 1) CGPA -> Percentage conversion
  if (cue === "percentage") {
    const cgpaM =
      ql.match(/\bcgpa\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\b/) ??
      ql.match(/\b(\d+(?:\.\d+)?)\s*cgpa\b/) ??
      ql.match(/\bconvert\s+(?:a\s+|my\s+)?(?:cgpa\s+(?:of\s+)?)?(\d+(?:\.\d+)?)\b/);
    const cgpaVal = cgpaM?.[1] ? Number.parseFloat(cgpaM[1]) : NaN;
    if (Number.isFinite(cgpaVal) && cgpaVal >= 0 && cgpaVal <= 10) {
      const calc = convertCgpaToPercentage(calcReg, cgpaVal);
      const summary = calc.value.supported
        ? [
            `• Input CGPA: ${calc.value.cgpa.toFixed(2)}`,
            `• Formula: ${calc.value.formulaText}`,
            `• Equivalent Percentage: ${calc.value.percentage?.toFixed(2)}%`,
          ]
        : [
            `• Input CGPA: ${calc.value.cgpa.toFixed(2)}`,
            `• Result: Unsupported (${calc.value.formulaText})`,
          ];
      return {
        payload: {
          schemaVersion: "4.1.0",
          ok: true,
          status: "ready",
          query: question,
          answer: formatCalcResultAnswer("CGPA to Percentage Estimate", calc, summary, assumedNote),
          answerFound: true,
          documentMatched: false,
          mode: "rvrjc",
          sourceLabel: "Regulations & Student Calculators",
          sourceUrl: "https://rvrjcce.ac.in/xacademicregulations.php",
          ...(assumedNote ? { assumptions: [assumedNote] } : {}),
          reason: "calculator_cgpa_percentage",
          confidence: 0.96,
        },
        entities: [],
        provenance: [],
        conflicts: [],
        allowAiSynthesis: false,
      };
    }
  }

  // 2) Attendance percentage / shortage / required classes
  if (cue === "attendance") {
    const fracM =
      ql.match(
        /\b(\d{1,4})\s+(?:attended\s+)?(?:classes?\s+)?(?:out\s+of|of|\/)\s*(\d{1,4})(?:\s+classes?)?\b/,
      ) ??
      ql.match(/\b(\d{1,4})\s*(?:out\s+of|\/)\s*(\d{1,4})\b/) ??
      ql.match(/\battended\s+(\d{1,4})[^0-9]{1,25}conducted\s+(\d{1,4})\b/);
    if (fracM?.[1] && fracM[2]) {
      const attended = Number.parseInt(fracM[1], 10);
      const conducted = Number.parseInt(fracM[2], 10);
      const pgVariant =
        prog === "MBA" ? "MBA" : prog === "MCA" ? "MCA" : prog === "MTECH" ? "MTECH" : undefined;
      const calc = calculateAttendance(
        calcReg,
        attended,
        conducted,
        pgVariant ? { pgProgramme: pgVariant } : undefined,
      );
      const v = calc.value;
      const statusLabel =
        v.status === "eligible"
          ? "Eligible (>=75%)"
          : v.status === "condonation_zone"
            ? "Medical Condonation Zone (65%–74.99%)"
            : v.status === "detention_risk"
              ? "Detention Risk (<65%)"
              : "No classes conducted";
      const summary = [
        `• Classes: ${v.attended} attended / ${v.conducted} conducted`,
        `• Estimated Attendance: ${v.percentage.toFixed(2)}% — ${statusLabel}`,
        ...(v.percentage >= 75
          ? [
              `• Safe buffer: ${v.safeBunkableAt75} additional classes can be missed while staying >=75%`,
            ]
          : [
              `• Consecutive classes needed to reach 75%: ${v.classesNeededFor75}`,
              `• Consecutive classes needed to reach 65% (condonation floor): ${v.classesNeededFor65}`,
            ]),
        ...(v.sessionalAttendanceMarks !== null
          ? [`• Attendance sessional marks slab: ${v.sessionalAttendanceMarks} / 5`]
          : []),
      ];
      return {
        payload: {
          schemaVersion: "4.1.0",
          ok: true,
          status: "ready",
          query: question,
          answer: formatCalcResultAnswer(
            "Attendance & Shortage Estimate",
            calc,
            summary,
            assumedNote,
          ),
          answerFound: true,
          documentMatched: false,
          mode: "rvrjc",
          sourceLabel: "Regulations & Student Calculators",
          sourceUrl: "https://rvrjcce.ac.in/xacademicregulations.php",
          ...(assumedNote ? { assumptions: [assumedNote] } : {}),
          reason: "calculator_attendance",
          confidence: 0.96,
        },
        entities: [],
        provenance: [],
        conflicts: [],
        allowAiSynthesis: false,
      };
    }
  }

  // 3) CIE / Internal Marks calculator
  if (cue === "cie") {
    const m1 = ql.match(/\bmid\s*1\s*(?:is|=|:)?\s*(\d+(?:\.\d+)?)\b/);
    const m2 = ql.match(/\bmid\s*2\s*(?:is|=|:)?\s*(\d+(?:\.\d+)?)\b/);
    if (m1?.[1] && m2?.[1]) {
      const assignM = ql.match(/\b(?:quiz(?:zes)?|assignments?)\s*(?:is|=|:)?\s*(\d+(?:\.\d+)?)\b/);
      const attM = ql.match(/\battendance\s*(?:is|=|:)?\s*(\d+(?:\.\d+)?)\s*%?/);
      const calc = calculateCie(calcReg, {
        mid1: Number.parseFloat(m1[1]),
        mid2: Number.parseFloat(m2[1]),
        ...(assignM?.[1] ? { assignmentOrQuiz: Number.parseFloat(assignM[1]) } : {}),
        ...(attM?.[1] ? { attendancePct: Number.parseFloat(attM[1]) } : {}),
      });
      const v = calc.value;
      const summary = [
        `• Estimated CIE: ${v.cieMarks.toFixed(2)} / ${v.cieMax} (${v.ciePct.toFixed(1)}%)`,
        `• Mid-Exam Component: ${v.midComponent.toFixed(2)} | Coursework/Quiz: ${v.otherComponent.toFixed(2)} | Attendance: ${v.attendanceComponent.toFixed(2)}`,
        `• SEE Eligibility Check (>=${spec.minCieEligibilityPct}%): ${v.eligibleForSee ? "Likely Eligible" : "Below 50% threshold"}`,
      ];
      return {
        payload: {
          schemaVersion: "4.1.0",
          ok: true,
          status: "ready",
          query: question,
          answer: formatCalcResultAnswer(
            "Internal Assessment (CIE) Estimate",
            calc,
            summary,
            assumedNote,
          ),
          answerFound: true,
          documentMatched: false,
          mode: "rvrjc",
          sourceLabel: "Regulations & Student Calculators",
          sourceUrl: "https://rvrjcce.ac.in/xacademicregulations.php",
          ...(assumedNote ? { assumptions: [assumedNote] } : {}),
          reason: "calculator_cie",
          confidence: 0.95,
        },
        entities: [],
        provenance: [],
        conflicts: [],
        allowAiSynthesis: false,
      };
    }
  }

  // 4) SEE target marks
  if (cue === "see_target") {
    const cieM = ql.match(/\b(?:cie|internal)\s*(?:is|of|=|:)?\s*(\d+(?:\.\d+)?)\b/);
    if (cieM?.[1]) {
      const isPractical = /\b(lab|practical)\b/.test(ql);
      const calc = calculateSeeTargets(
        calcReg,
        Number.parseFloat(cieM[1]),
        isPractical ? "practical" : "theory",
      );
      const summary = [
        `• Input CIE: ${calc.value.cieMarks} / ${calc.value.cieMax} (${calc.value.courseType})`,
        `• Minimum SEE pass marks: ${calc.value.minSeePassMarks} / ${calc.value.seeMax}`,
        ...calc.value.targets
          .slice(0, 6)
          .map(
            (t) =>
              `• Target Grade ${t.grade} (${t.points} GP, >=${t.requiredTotalMarks} total): ${t.achievable ? `Need ${t.minSeeNeeded}/${t.seeMax} in SEE` : t.note}`,
          ),
      ];
      return {
        payload: {
          schemaVersion: "4.1.0",
          ok: true,
          status: "ready",
          query: question,
          answer: formatCalcResultAnswer("SEE Target Marks Estimate", calc, summary, assumedNote),
          answerFound: true,
          documentMatched: false,
          mode: "rvrjc",
          sourceLabel: "Regulations & Student Calculators",
          sourceUrl: "https://rvrjcce.ac.in/xacademicregulations.php",
          ...(assumedNote ? { assumptions: [assumedNote] } : {}),
          reason: "calculator_see_target",
          confidence: 0.95,
        },
        entities: [],
        provenance: [],
        conflicts: [],
        allowAiSynthesis: false,
      };
    }
  }

  // 5) Credit progress
  if (cue === "credits") {
    const crM = ql.match(/\b(\d+(?:\.\d+)?)\s*credits?\b/);
    if (crM?.[1]) {
      const calc = calculateCreditProgress(calcReg, Number.parseFloat(crM[1]), {
        lateralEntry: /\blateral\b/.test(ql),
        honorsOrMinor: /\b(honors|minor)\b/.test(ql),
      });
      const v = calc.value;
      const summary = [
        `• Completed Credits: ${v.completedCredits} / ${v.targetCredits} (${v.progressPct.toFixed(1)}%)`,
        `• Remaining Credits: ${v.remainingCredits}`,
      ];
      return {
        payload: {
          schemaVersion: "4.1.0",
          ok: true,
          status: "ready",
          query: question,
          answer: formatCalcResultAnswer(
            "Degree Credit Progress Estimate",
            calc,
            summary,
            assumedNote,
          ),
          answerFound: true,
          documentMatched: false,
          mode: "rvrjc",
          sourceLabel: "Regulations & Student Calculators",
          sourceUrl: "https://rvrjcce.ac.in/xacademicregulations.php",
          ...(assumedNote ? { assumptions: [assumedNote] } : {}),
          reason: "calculator_credits",
          confidence: 0.95,
        },
        entities: [],
        provenance: [],
        conflicts: [],
        allowAiSynthesis: false,
      };
    }
  }

  // 6) Multi-semester CGPA / SGPA pairs if explicitly supplied, else transparent formula & interactive calculator guide
  const pairMatches = Array.from(
    ql.matchAll(/(\d+(?:\.\d+)?)\s*credits?\s*(?:with|at|@|:|-)?\s*(\d+(?:\.\d+)?)\s*(?:sgpa|gp)/g),
  );
  if (cue === "cgpa" && pairMatches.length >= 2) {
    const semInputs = pairMatches.map((m, i) => ({
      semester: `Sem ${i + 1}`,
      credits: Number.parseFloat(m[1]!),
      sgpa: Number.parseFloat(m[2]!),
    }));
    const calc = calculateCgpa(calcReg, semInputs);
    return {
      payload: {
        schemaVersion: "4.1.0",
        ok: true,
        status: "ready",
        query: question,
        answer: formatCalcResultAnswer(
          "Cumulative CGPA Estimate",
          calc,
          [
            `• Semesters Included: ${calc.value.semesterCount}`,
            `• Total Credits: ${calc.value.totalCredits}`,
            `• Estimated CGPA: ${calc.value.cgpa.toFixed(2)}`,
          ],
          assumedNote,
        ),
        answerFound: true,
        documentMatched: false,
        mode: "rvrjc",
        sourceLabel: "Regulations & Student Calculators",
        sourceUrl: "https://rvrjcce.ac.in/xacademicregulations.php",
        ...(assumedNote ? { assumptions: [assumedNote] } : {}),
        reason: "calculator_cgpa",
        confidence: 0.95,
      },
      entities: [],
      provenance: [],
      conflicts: [],
      allowAiSynthesis: false,
    };
  }

  // Fallback guide using verified regulation rules + sample SGPA step
  const sampleSgpa = calculateSgpa(calcReg, [
    { name: "Theory Course", credits: 3, grade: spec.gradeBands[0]?.grade ?? "A+" },
    { name: "Lab Course", credits: 1.5, grade: spec.gradeBands[1]?.grade ?? "A" },
  ]);
  const guideLines = [
    `🧮 ${spec.label} — Official Calculator Rules & Formulas`,
    ...(assumedNote ? [`Note: ${assumedNote}`] : []),
    "",
    `• CIE / SEE Split: ${spec.cieMax} CIE + ${spec.seeMax} SEE (min SEE pass: ${spec.theorySeePassPct}% theory / ${spec.practicalSeePassPct}% practical; min total pass: ${spec.totalPassPct}%)`,
    `• SGPA Formula: Σ(Ci × Gi) / Σ(Ci) (0-credit MC courses excluded)`,
    `• CGPA -> Percentage: ${
      spec.cgpaConversionKind === "times_9_25"
        ? "9.25 × CGPA"
        : spec.cgpaConversionKind === "unsupported_r12"
          ? "No official conversion formula in R12 booklet"
          : "(CGPA - 0.50) × 10"
    }`,
    `• Attendance Rule: >=${spec.aggregateAttendanceMinPct}% aggregate${spec.perSubjectAttendanceMinPct ? ` + >=${spec.perSubjectAttendanceMinPct}% per subject` : ""}; condonation floor ${spec.condonationFloorPct}%`,
    `• Degree Credits: ${spec.regularCredits}${spec.lateralCredits ? ` (${spec.lateralCredits} Lateral Entry)` : ""}${spec.honorsMinorExtraCredits ? ` + ${spec.honorsMinorExtraCredits} Honors/Minor` : ""}`,
    "",
    `Example Queries You Can Ask Here:`,
    `• "Convert 8.5 CGPA to percentage under ${spec.id.split("_")[0]}"`,
    `• "If I attended 42 out of 65 classes under ${spec.id.split("_")[0]}, how many more classes do I need for 75%?"`,
    `• Or open the **Regulations** tab for interactive SGPA, CGPA, CIE, SEE Target, Attendance, and Credit Plan calculators.`,
    "",
    `Official Regulation Citations: ${[spec.citations.grading, spec.citations.cgpaConversion, spec.citations.cie, spec.citations.attendance].join("; ")}`,
    "",
    CALC_DISCLAIMER,
  ];
  void sampleSgpa;
  return {
    payload: {
      schemaVersion: "4.1.0",
      ok: true,
      status: "ready",
      query: question,
      answer: guideLines.join("\n"),
      answerFound: true,
      documentMatched: false,
      mode: "rvrjc",
      sourceLabel: "Regulations & Student Calculators",
      sourceUrl: "https://rvrjcce.ac.in/xacademicregulations.php",
      ...(assumedNote ? { assumptions: [assumedNote] } : {}),
      reason: "calculator_guide",
      confidence: 0.92,
    },
    entities: [],
    provenance: [],
    conflicts: [],
    allowAiSynthesis: false,
  };
}

type DispatchOutcome = {
  payload: Record<string, unknown>;
  entities: ResultEntity[];
  provenance: SourceProvenance[];
  conflicts: SourceConflict[];
  unitExplained?: string | undefined;
  clauseCited?: string | undefined;
  pendingClarification?: PendingClarification | null | undefined;
  allowAiSynthesis: boolean;
  aiEvidence?: GroundedEvidence[] | undefined;
};

function filterMatchingCalendarRows(
  intent: ParsedIntent,
  reg: string,
  calendars: AcademicCalendarRow[],
): AcademicCalendarRow[] {
  let rows = calendars.slice();
  const ay = intent.academicYear ?? "2026-27";
  const ayMatches = rows.filter((r) => r.academic_year === ay);
  if (ayMatches.length > 0) rows = ayMatches;
  if (reg) {
    const rm = rows.filter((r) => r.regulation === reg);
    if (rm.length > 0) rows = rm;
  }
  if (intent.calendarProgramme) {
    const pm = rows.filter(
      (r) => r.programme.toLowerCase() === intent.calendarProgramme!.toLowerCase(),
    );
    if (pm.length > 0) rows = pm;
  }
  if (intent.studyYear) {
    const ym = rows.filter(
      (r) => r.year_of_study.toLowerCase() === intent.studyYear!.toLowerCase(),
    );
    if (ym.length > 0) rows = ym;
  }
  if (intent.semesterType) {
    const sm = rows.filter(
      (r) => r.semester_type.toLowerCase() === intent.semesterType!.toLowerCase(),
    );
    if (sm.length > 0) rows = sm;
  }
  return rows;
}

function resolveMatchedSemesterCourses(
  allEntries: SemesterCourseEntry[],
  reg: string,
  branch: string,
  explicitProg: string,
  sem: number | undefined,
): SemesterCourseEntry[] {
  if (!reg || !branch || sem === undefined) return [];
  const regEntries = allEntries.filter((e) => e.reg === reg && e.dept === branch);
  let targetProg = explicitProg;
  if (!targetProg) {
    if (branch === "MBA") targetProg = "MBA";
    else if (branch === "MCA") targetProg = "MCA";
    else {
      const progsForCombo = Array.from(new Set(regEntries.map((e) => e.prog)));
      if (progsForCombo.length === 1 && progsForCombo[0]) targetProg = progsForCombo[0];
      else if (progsForCombo.includes("BTECH")) targetProg = "BTECH";
      else targetProg = reg === "R25" ? "MTECH" : "BTECH";
    }
  }
  return regEntries.filter((e) => e.prog === targetProg && e.sem === sem);
}

async function dispatchSingleTurn(
  request: Request,
  question: string,
  history: TurnMsg[],
  resolution: TurnResolution,
): Promise<DispatchOutcome> {
  const parsed = resolution.nlu;
  const normQ = parsed.normalizedQuery ?? question;
  const rawRegs = extractAllRegulations(normQ);
  const rawCodes = extractSubjectCodes(normQ);

  // Early resolution error/clarification returns from M1 Context Engine
  if (
    resolution.kind === "source_attribution_no_doc" ||
    resolution.kind === "ordinal_empty_list" ||
    resolution.kind === "ordinal_out_of_range" ||
    resolution.kind === "pronoun_no_antecedent"
  ) {
    return {
      payload: {
        schemaVersion: "4.1.0",
        ok: true,
        status: "clarification_needed",
        query: question,
        clarification: resolution.clarificationMessage ?? resolution.errorMessage,
        answer: resolution.errorMessage ?? resolution.clarificationMessage ?? "",
        answerFound: false,
        documentMatched: false,
        mode: "rvrjc",
        reason: resolution.errorReason ?? "clarification_needed",
        confidence: 0,
      },
      entities: [],
      provenance: [],
      conflicts: [],
      allowAiSynthesis: false,
    };
  }

  // Plural pronoun resolution ("these", "those", "all of them", "their credits", "their PDFs", "their periods")
  if (
    resolution.kind === "pronoun_plural_resolved" &&
    resolution.resolvedEntities &&
    resolution.resolvedEntities.length > 0
  ) {
    const pluralAns = answerPluralEntityFollowup(question, resolution.resolvedEntities);
    return {
      payload: {
        schemaVersion: "4.1.0",
        ok: true,
        query: question,
        mode: "rvrjc",
        ...pluralAns,
      },
      entities: resolution.resolvedEntities,
      provenance: pluralAns.status === "ready" ? (pluralAns.provenance ?? []) : [],
      conflicts: pluralAns.status === "ready" ? (pluralAns.conflicts ?? []) : [],
      allowAiSynthesis: false,
    };
  }

  // Check conflicting / dual regulations for ONE explicit subject code
  const reg = resolution.resolvedRegulation;
  const codes = resolution.resolvedCodes;
  const branch = detectBranch(normQ);
  const prog = resolution.resolvedProgramme || detectProgramme(normQ);
  const explicitSemBranch = detectSemesterBranch(normQ);

  const nonNegRegs = rawRegs.filter(
    (r) =>
      !new RegExp(
        `\\b(?:not|never|don'?t\\s+(?:want|give|use)|avoid|except)\\s+(?:an?\\s+|the\\s+)?${r.toLowerCase()}\\b`,
        "i",
      ).test(question.toLowerCase()),
  );
  if (
    nonNegRegs.length >= 2 &&
    codes.length === 1 &&
    parsed.intent !== "navigation_help" &&
    parsed.intent !== "catalogue_stats"
  ) {
    const codeObj = codes[0]!;
    const isDual = /\b(and\s+also|both|don'?t\s+mix|side\s+by\s+side)\b/i.test(question);
    if (isDual) {
      const [catDual, stdDual, combDual] = await Promise.all([
        getCatalogue(request),
        getStructuredSyllabi(request),
        getCombinedSubjects(request),
      ]);
      const lines = [
        `📚 Separate Official Entries for ${codeObj.raw} (never mixed across regulations):`,
        "",
      ];
      for (const r of nonNegRegs) {
        const sHit = stdDual.find(
          (s) => s.reg === r && normalizeSubjectCode(s.code) === codeObj.key,
        );
        const cHit = combDual.find(
          (c) => c.reg === r && normalizeSubjectCode(c.code) === codeObj.key,
        );
        if (sHit)
          lines.push(`• ${r} (standalone PDF): ${sHit.title} — ${safeExternalUrl(sHit.url)}`);
        else if (cHit)
          lines.push(
            `• ${r} (combined booklet): ${cHit.code} — ${cHit.title} (${cHit.bookTitle}) — ${safeExternalUrl(cHit.url)}`,
          );
        else {
          const anyAvail = catDual.find(
            (c) =>
              c.avail === "available" &&
              c.reg === r &&
              normalizeSubjectCode(c.code) === codeObj.key,
          );
          lines.push(
            anyAvail
              ? `• ${r}: ${anyAvail.title} — ${safeExternalUrl(anyAvail.url)}`
              : `• ${r}: Not found in repository.`,
          );
        }
      }
      return {
        payload: {
          schemaVersion: "4.1.0",
          ok: true,
          status: "clarification_needed",
          query: question,
          answer: lines.join("\n"),
          clarification: `Listed separately by regulation (${nonNegRegs.join(", ")}). Ask for one regulation at a time for full PDF preview and unit details.`,
          answerFound: true,
          documentMatched: false,
          mode: "rvrjc",
          reason: "dual_regulation_listed_separately",
          confidence: 0.9,
        },
        entities: [],
        provenance: [],
        conflicts: [],
        allowAiSynthesis: false,
      };
    }
    return {
      payload: {
        schemaVersion: "4.1.0",
        ok: true,
        status: "clarification_needed",
        query: question,
        clarification: `Your request specifies conflicting regulations (${nonNegRegs.join(" vs ")}) for ${codeObj.raw}. Which single regulation do you need?`,
        answer: `Conflicting regulations detected (${nonNegRegs.join(" vs ")}) for ${codeObj.raw}. RIVA never silently picks one regulation over another — please clarify which single regulation you want.`,
        answerFound: false,
        documentMatched: false,
        mode: "rvrjc",
        reason: "conflicting_regulations_clarification",
        confidence: 0,
      },
      entities: [],
      provenance: [],
      conflicts: [],
      allowAiSynthesis: false,
    };
  }

  // Out-of-domain safe abstention (unsupported non-educational institutional request)
  if (parsed.intent === "out_of_domain" || resolution.kind === "out_of_domain") {
    return {
      payload: {
        schemaVersion: "4.1.0",
        ok: true,
        status: "no_matching_document",
        query: question,
        answer:
          "I can't check live or real-time information like weather, live scores, stock prices, or showtimes because I don't have live internet access.\n\n" +
          "I can help with RVRJC official info (syllabi, regulations, calendars, notices, fees) or general learning, coding, math, science, and placement prep.",
        answerFound: false,
        documentMatched: false,
        mode: "rvrjc",
        reason: "out_of_domain_abstention",
        confidence: 0,
      },
      entities: [],
      provenance: [],
      conflicts: [],
      allowAiSynthesis: false,
    };
  }

  // Catalogue / repository statistics
  if (parsed.intent === "catalogue_stats") {
    const [stats, catForStats] = await Promise.all([getStats(request), getCatalogue(request)]);
    const statsAns = answerCatalogueStats(question, stats, catForStats);
    const prov: SourceProvenance[] = statsAns.documentMatched
      ? [
          {
            sourceId: "RIVA-STATS",
            dataset: "stats",
            title: "RIVA Institutional Repository Census",
            identity: {
              regulation: "INSTITUTIONAL",
              programme: "ALL",
              department: "INSTITUTIONAL",
              subjectCode: "",
              documentType: "Repository Census",
            },
            verificationStatus: "verified_official",
            sourcePage: "https://rvrjcce.ac.in",
          },
        ]
      : [];
    return {
      payload: {
        schemaVersion: "4.1.0",
        ok: true,
        query: question,
        mode: "rvrjc",
        ...statsAns,
      },
      entities: [],
      provenance: prov,
      conflicts: [],
      allowAiSynthesis: false,
    };
  }

  // Navigation help
  if (parsed.intent === "navigation_help" && parsed.navigationTarget) {
    const navAns = answerNavigationHelp(parsed.navigationTarget, question);
    return {
      payload: {
        schemaVersion: "4.1.0",
        ok: true,
        query: question,
        mode: "rvrjc",
        ...navAns,
      },
      entities: [],
      provenance: [
        {
          sourceId: `NAV-${parsed.navigationTarget}`,
          dataset: "rvrjc_kb",
          title: navAns.sourceLabel,
          identity: {
            regulation: "INSTITUTIONAL",
            programme: "ALL",
            department: "INSTITUTIONAL",
            subjectCode: "",
            documentType: "Official Portal",
          },
          verificationStatus: "verified_official",
          sourcePage: navAns.sourceUrl,
        },
      ],
      conflicts: [],
      allowAiSynthesis: false,
    };
  }

  // Feature 6 (explicitly excluded): Honest faculty directory / cabin exclusion (zero invented names/rooms/contacts!)
  if (
    codes.length === 0 &&
    /\b(?:hod|faculty|professor|prof\.?|lecturer|teacher|staff)\b/i.test(question) &&
    /\b(?:room\s*(?:no|number)?|cabin|office|phone|mobile|contact|email|extension|desk|where\s+(?:is|sits?)|availability|timings?)\b/i.test(
      question,
    )
  ) {
    return {
      payload: {
        schemaVersion: "4.1.0",
        ok: true,
        status: "no_matching_document",
        query: question,
        answer:
          "Faculty directory details (names, cabin/room numbers, designations, contacts, and availability) are not included in RIVA yet. RIVA never invents faculty names or room numbers.\n\n" +
          "Please verify directly on the official department pages at https://rvrjcce.ac.in.",
        answerFound: false,
        documentMatched: false,
        mode: "rvrjc",
        sourceLabel: "Official RVRJC Website",
        sourceUrl: "https://rvrjcce.ac.in",
        reason: "faculty_directory_excluded",
        confidence: 0.95,
      },
      entities: [],
      provenance: [],
      conflicts: [],
      allowAiSynthesis: false,
    };
  }

  // Feature 1: Regulation comparison ("Compare R24 and R20", "Compare these two regulations in table format")
  if (parsed.intent === "comparison" && codes.length === 0 && rawRegs.length >= 2) {
    const comp = answerRegulationComparison(rawRegs[0]!, rawRegs[1]!, prog || "BTECH");
    return {
      payload: {
        schemaVersion: "4.1.0",
        ok: true,
        query: question,
        mode: "rvrjc",
        ...comp,
      },
      entities: [],
      provenance: comp.documentMatched
        ? [
            {
              sourceId: `REG-COMP-${rawRegs[0]}-${rawRegs[1]}`,
              dataset: "regulations_clauses",
              title: `${rawRegs[0]} vs ${rawRegs[1]} Official Regulations`,
              identity: {
                regulation: `${rawRegs[0]}/${rawRegs[1]}`,
                programme: prog || "BTECH",
                department: "INSTITUTIONAL",
                subjectCode: "",
                documentType: "Regulation Comparison",
              },
              verificationStatus: "verified_official",
              sourcePage: "https://rvrjcce.ac.in/xacademicregulations.php",
            },
          ]
        : [],
      conflicts: [],
      allowAiSynthesis: false,
    };
  }

  // Feature 1: List all available regulations (with honest note when excluding discontinued ones)
  if (
    parsed.intent === "regulation_qa" &&
    codes.length === 0 &&
    !reg &&
    /\b(?:all|available|list|show)\b/i.test(question) &&
    /\bregulations?\b/i.test(question)
  ) {
    const regBooklets = await getRegulationClauses(request);
    const excludeDisc = /\b(?:discontinued|obsolete|outdated|old|expired|active\s+only)\b/i.test(
      question,
    );
    const listAns = answerAllRegulations(regBooklets, { excludeDiscontinued: excludeDisc });
    return {
      payload: {
        schemaVersion: "4.1.0",
        ok: true,
        query: question,
        mode: "rvrjc",
        ...listAns,
      },
      entities: [],
      provenance: [
        {
          sourceId: "REG-ALL",
          dataset: "regulations_clauses",
          title: "All Official Academic Regulations",
          identity: {
            regulation: "ALL",
            programme: "ALL",
            department: "INSTITUTIONAL",
            subjectCode: "",
            documentType: "Regulation List",
          },
          verificationStatus: "verified_official",
          sourcePage: "https://rvrjcce.ac.in/xacademicregulations.php",
        },
      ],
      conflicts: [],
      allowAiSynthesis: false,
    };
  }

  // Short academic terminology questions (zero dataset fetch, preserves active context!)
  if (
    resolution.kind === "mini_qa_transparent" ||
    (parsed.intent === "mini_academic_qa" &&
      !resolution.forceSemesterFollowup &&
      codes.length === 0)
  ) {
    const miniAns = answerMiniAcademicQuestion(question);
    return {
      payload: {
        schemaVersion: "4.1.0",
        ok: true,
        query: question,
        mode: "rvrjc",
        ...miniAns,
      },
      entities: [],
      provenance: [],
      conflicts: [],
      allowAiSynthesis: false,
    };
  }

  // R4 Conversational Student Calculators (zero dataset fetch!)
  if (parsed.intent === "calculator" && codes.length === 0) {
    return answerConversationalCalculator(question, parsed, reg, prog);
  }

  // Academic Calendar structured lookup (loads only 26 KB academic_calendars.json!)
  const isCalendarTurn =
    parsed.intent === "academic_calendar_query" ||
    (/\bcalendar\b/i.test(question) &&
      !/\bexam(?:ination)?\s+time\s*table\b/i.test(question) &&
      codes.length === 0 &&
      (Boolean(parsed.semesterType) ||
        Boolean(parsed.studyYear) ||
        Boolean(parsed.calendarProgramme) ||
        Boolean(parsed.academicYear)));

  if (isCalendarTurn) {
    const calendars = await getAcademicCalendars(request);
    const effIntent: ParsedIntent = {
      ...parsed,
      ...(resolution.effectiveContext.academicYear && !parsed.academicYear
        ? { academicYear: resolution.effectiveContext.academicYear }
        : {}),
      ...(resolution.effectiveContext.semesterType && !parsed.semesterType
        ? { semesterType: resolution.effectiveContext.semesterType }
        : {}),
      ...(resolution.effectiveContext.studyYear && !parsed.studyYear
        ? {
            studyYear: resolution.effectiveContext.studyYear as NonNullable<
              ParsedIntent["studyYear"]
            >,
          }
        : {}),
    };
    const calAns = answerAcademicCalendar(question, effIntent, reg, calendars);
    const matchedRows = filterMatchingCalendarRows(effIntent, reg, calendars);
    const calEntities = calAns.documentMatched
      ? buildResultEntitiesFromAnswer({ kind: "calendar", rows: matchedRows })
      : [];
    const calProv = calAns.documentMatched
      ? buildProvenanceFromAnswer({ kind: "calendar", rows: matchedRows }, question)
      : { provenance: [], conflicts: [] };
    return {
      payload: {
        schemaVersion: "4.1.0",
        ok: true,
        query: question,
        mode: "rvrjc",
        ...calAns,
      },
      entities: calEntities,
      provenance: calProv.provenance,
      conflicts: calProv.conflicts,
      allowAiSynthesis: false,
    };
  }

  // Semester-wise subject & laboratory catalogue (lazy-loads only 496 KB semester_catalogue.json!)
  if (
    (parsed.intent === "semester_catalogue" || resolution.forceSemesterFollowup) &&
    codes.length === 0 &&
    !isCorpusWideSyllabusQuery(normQ)
  ) {
    const nonNegSemRegs = extractAllRegulations(question).filter(
      (r) =>
        !new RegExp(
          `\\b(?:not|never|don'?t\\s+(?:want|give|use)|avoid|except)\\s+(?:an?\\s+|the\\s+)?${r.toLowerCase()}\\b`,
          "i",
        ).test(question.toLowerCase()),
    );
    if (nonNegSemRegs.length >= 2) {
      return {
        payload: {
          schemaVersion: "4.1.0",
          ok: true,
          status: "clarification_needed",
          query: question,
          clarification: `Multiple regulations specified (${nonNegSemRegs.join(", ")}). Please ask for one regulation at a time.`,
          answer: `Please specify one regulation at a time (${nonNegSemRegs.join(", ")}). RIVA never mixes courses across regulations.`,
          answerFound: false,
          documentMatched: false,
          mode: "rvrjc",
          reason: "semester_catalogue_multiple_regulations",
          confidence: 0,
        },
        entities: [],
        provenance: [],
        conflicts: [],
        allowAiSynthesis: false,
      };
    }

    const semEntries = await getSemesterCatalogue(request);
    const effSem = resolution.resolvedSemesterNumber ?? parsed.semesterNumber;
    const effBranch = resolution.resolvedDepartment || explicitSemBranch.branch;
    const effScope = resolution.resolvedSemesterScope;
    const intentForSem: ParsedIntent =
      effSem !== undefined ? { ...parsed, semesterNumber: effSem } : parsed;

    const semAns = answerSemesterCatalogue(
      intentForSem,
      reg,
      effBranch,
      explicitSemBranch.multiple,
      prog,
      semEntries,
      { scopeOverride: effScope, constraints: parsed.outputConstraints },
    );

    let semEntities: ResultEntity[] = [];
    let semProv: SourceProvenance[] = [];
    let semConflicts: SourceConflict[] = [];
    if (semAns.documentMatched) {
      const matchedCourses = resolveMatchedSemesterCourses(
        semEntries,
        reg,
        effBranch,
        prog,
        effSem,
      );
      if (matchedCourses.length > 0) {
        semEntities = buildResultEntitiesFromAnswer({
          kind: "semester",
          courses: matchedCourses,
          scope: effScope,
        });
        const built = buildProvenanceFromAnswer(
          { kind: "semester", courses: matchedCourses, scope: effScope },
          question,
        );
        semProv = built.provenance;
        semConflicts = built.conflicts;
      } else {
        const parsedTable = parseSemesterResultEntitiesFromAnswer(semAns.answer);
        if (parsedTable) semEntities = parsedTable.entities;
      }
    }

    return {
      payload: {
        schemaVersion: "4.1.0",
        ok: true,
        query: question,
        mode: "rvrjc",
        ...semAns,
      },
      entities: semEntities,
      provenance: semProv,
      conflicts: semConflicts,
      allowAiSynthesis: false,
    };
  }

  // Examination Time Tables (loads only notices.json + academic_calendars.json!)
  if (parsed.intent === "exam_timetable_query") {
    const [notices, calendars] = await Promise.all([
      getNotices(request),
      getAcademicCalendars(request),
    ]);
    const examAns = answerExamTimetables(question, reg, branch, notices, calendars);
    const examNotices = examAns.notices ?? [];
    const examEntities = examAns.documentMatched
      ? buildResultEntitiesFromAnswer({ kind: "notices", items: examNotices })
      : [];
    const examProv = examAns.documentMatched
      ? buildProvenanceFromAnswer({ kind: "notices", items: examNotices }, question)
      : { provenance: [], conflicts: [] };
    return {
      payload: {
        schemaVersion: "4.1.0",
        ok: true,
        query: question,
        mode: "rvrjc",
        ...examAns,
      },
      entities: examEntities,
      provenance: examProv.provenance,
      conflicts: examProv.conflicts,
      allowAiSynthesis: false,
    };
  }

  // Regulation Clause QA (loads only 327 KB regulations_clauses.json!)
  if (
    (parsed.intent === "regulation_qa" || resolution.kind === "regulation_followup") &&
    codes.length === 0
  ) {
    const regBooklets = await getRegulationClauses(request);
    if (!reg) {
      const avail = Array.from(new Set(regBooklets.map((b) => b.reg)))
        .sort()
        .reverse();
      return {
        payload: {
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
        },
        entities: [],
        provenance: [],
        conflicts: [],
        allowAiSynthesis: false,
      };
    }

    // For bare format/length follow-ups ("in exactly 3 points", "short ga cheppu"),
    // retrieve the previous regulation topic from conversation history before applying the new format contract!
    let regLookupQuery = question;
    if (resolution.kind === "regulation_followup") {
      const strippedNorm = normQ
        .replace(/\b(?:cheppu|ivvu|chupinchu|pls|please)\b/gi, "")
        .replace(/[.!?]+$/, "")
        .replace(/\s+/g, " ")
        .trim();
      const isPureFormat =
        /^(?:in\s+)?(?:exactly\s+\d+\s+(?:points?|bullets?|lines?)|\d+\s+points?|briefly|short(?:ly)?|in\s+short|in\s+detail|in\s+points?|in\s+bullets?|as\s+a\s+table|in\s+table\s+format)$/i.test(
          strippedNorm,
        );
      if (isPureFormat) {
        const lastUserTopic = [...history]
          .reverse()
          .find(
            (h) =>
              h.role === "user" &&
              h.text.trim().toLowerCase() !== question.trim().toLowerCase() &&
              /\b(?:attendance|condonation|promotion|credits?|grading|sgpa|cgpa|exam|supply|supplementary|revaluation|recounting|cie|mid|marks|malpractice|detention|minimum|rule|rules)\b/i.test(
                h.text,
              ),
          );
        if (lastUserTopic) regLookupQuery = lastUserTopic.text;
      }
    }
    const regAns = answerRegulationClause(regLookupQuery, reg, prog, regBooklets);
    const matchedBook = regBooklets.find(
      (b) => b.reg === reg && (!prog || b.prog === prog || (prog === "" && b.prog === "BTECH")),
    );
    const regEntities: ResultEntity[] =
      regAns.documentMatched && matchedBook
        ? buildResultEntitiesFromAnswer({
            kind: "regulation",
            booklet: enrichRegulationBooklet(matchedBook),
          })
        : [];
    const regProv = regAns.status === "ready" ? regAns.provenance : [];
    const regConflicts = regAns.status === "ready" ? regAns.conflicts : [];
    const evidence: GroundedEvidence[] = regProv.map((p) => ({
      sourceId: p.sourceId,
      title: p.title,
      text: regAns.answer,
      regulation: p.identity.regulation,
      programme: p.identity.programme,
      clauseRef: p.clauseRef,
      pageRef: p.pageRef,
      url: p.pdfUrl ?? p.sourcePage,
    }));
    return {
      payload: {
        schemaVersion: "4.1.0",
        ok: true,
        query: question,
        mode: "rvrjc",
        ...regAns,
      },
      entities: regEntities,
      provenance: regProv,
      conflicts: regConflicts,
      clauseCited: regProv[0]?.clauseRef,
      allowAiSynthesis: Boolean(regAns.answerFound && regAns.documentMatched),
      aiEvidence: evidence,
    };
  }

  // Official syllabus source page URL lookup (e.g. "Give me R24 CSE syllabus source page URL")
  if (
    codes.length === 0 &&
    /\b(?:source\s+page|syllabus\s+page|scheme\s+and\s+syllabus(?:\s+page)?)\b/i.test(normQ)
  ) {
    const effDeptSrc = resolution.resolvedDepartment || explicitSemBranch.branch;
    const allStdSrc = await getStructuredSyllabi(request);
    const matchingSrc = allStdSrc.find(
      (s) =>
        (!reg || s.reg === reg) &&
        (!effDeptSrc || s.dept === effDeptSrc) &&
        Boolean(safeExternalUrl(s.src)),
    );
    const verifiedSrc =
      safeExternalUrl(matchingSrc?.src) ||
      (effDeptSrc && /^[A-Z&]+$/.test(effDeptSrc)
        ? `https://rvrjcce.ac.in/${encodeURIComponent(effDeptSrc)}/schemeandsyllabus.php`
        : "https://rvrjcce.ac.in/xacademicregulations.php");
    return {
      payload: {
        schemaVersion: "4.1.0",
        ok: true,
        status: "ready",
        query: question,
        answer: `Official ${[reg, effDeptSrc].filter(Boolean).join(" ")} Scheme & Syllabus source page:\n${verifiedSrc}`,
        answerFound: true,
        documentMatched: true,
        mode: "rvrjc",
        sourceLabel: `Official ${effDeptSrc || "RVRJC"} Syllabus Source Page`,
        sourceUrl: verifiedSrc,
        reason: "syllabus_source_page_matched",
        confidence: 0.96,
      },
      entities: [],
      provenance: [],
      conflicts: [],
      allowAiSynthesis: false,
    };
  }

  // Repair.7 Phase 2 / F9: Corpus-wide syllabus unit-heading queries (never ask for a single semester!)
  if (codes.length === 0 && isCorpusWideSyllabusQuery(normQ)) {
    const allStd = await getStructuredSyllabi(request);
    const effDept = resolution.resolvedDepartment || explicitSemBranch.branch;
    const preContract = buildAnswerContract(question, parsed);
    const corpAns = answerCorpusWideSyllabus(reg, effDept, allStd, {
      table: preContract.outputFormat === "table",
      ...(preContract.exactItemCount !== undefined ? { maxItems: preContract.exactItemCount } : {}),
    });
    return {
      payload: {
        schemaVersion: "4.1.0",
        ok: true,
        query: question,
        mode: "rvrjc",
        ...corpAns,
      },
      entities: [],
      provenance: corpAns.documentMatched
        ? [
            {
              sourceId: `CORPUS-${reg || "ALL"}-${effDept || "ALL"}`,
              dataset: "syllabus_structured",
              title: `${reg || "All Regulations"} ${effDept || "All Departments"} Structured Syllabus Corpus`,
              identity: {
                regulation: reg || "ALL",
                programme: prog || "ALL",
                department: effDept || "ALL",
                subjectCode: "",
                documentType: "Syllabus Corpus",
              },
              verificationStatus: "verified_official",
              sourcePage: corpAns.sourceUrl || "https://rvrjcce.ac.in/xacademicregulations.php",
            },
          ]
        : [],
      conflicts: [],
      allowAiSynthesis: false,
    };
  }

  // Repair.7 Phase 4: Alias-only subject resolution (e.g. "R24 DBMS Unit III", "DBMS Unit III" switched from CS221!)
  const aliasHit =
    codes.length === 0 &&
    parsed.intent !== "semester_catalogue" &&
    parsed.intent !== "regulation_qa" &&
    parsed.intent !== "notice_query" &&
    parsed.intent !== "academic_calendar_query" &&
    parsed.intent !== "calculator" &&
    parsed.intent !== "navigation_help" &&
    parsed.intent !== "mini_academic_qa"
      ? detectSubjectAliasMention(normQ)
      : null;

  const isQbLikeQuery =
    /\b(?:question\s*banks?|previous\s*(?:year\s*)?papers?|old\s*papers?|model\s*papers?|pyqs?|mid\s*papers?|sem(?:ester)?\s*papers?|question\s*papers?)\b/i.test(
      normQ,
    );
  if (aliasHit && reg && !isQbLikeQuery) {
    const allStd = await getStructuredSyllabi(request);
    const effDeptAlias = resolution.resolvedDepartment || explicitSemBranch.branch;
    const isLabAlias = /\b(lab|labs|laboratory|practical|practicals|experiments?)\b/i.test(normQ);
    let aliasCands = allStd.filter(
      (s) =>
        s.reg === reg &&
        (isLabAlias ? s.lab : !s.lab) &&
        doesAliasMatchTitle(aliasHit, s.title) &&
        (!effDeptAlias || s.dept === effDeptAlias),
    );
    // Prefer core non-elective syllabus when user didn't ask for open elective
    if (aliasCands.length > 1 && !/\belective\b/i.test(normQ)) {
      const coreOnly = aliasCands.filter(
        (s) => !/open\s+elective|CSOE/i.test(`${s.title} ${s.code}`),
      );
      if (coreOnly.length > 0) aliasCands = coreOnly;
    }

    if (aliasCands.length >= 1) {
      const preContract = buildAnswerContract(question, parsed);
      const reqUnitLabel =
        parsed.unitNumber === "LAST"
          ? aliasCands[0]!.units[aliasCands[0]!.units.length - 1]?.unit
          : parsed.unitNumber
            ? `UNIT ${parsed.unitNumber}`
            : undefined;
      const reqUnitIdx = reqUnitLabel
        ? aliasCands[0]!.units.findIndex((u) => u.unit === reqUnitLabel)
        : -1;
      const allSameUnitText =
        aliasCands.length === 1 ||
        (reqUnitLabel &&
          reqUnitIdx >= 0 &&
          new Set(
            aliasCands.map((c) =>
              (c.units.find((u) => u.unit === reqUnitLabel)?.topics ?? "")
                .replace(/\s+/g, "")
                .toLowerCase(),
            ),
          ).size === 1);

      if (allSameUnitText) {
        const chosen = aliasCands.find((c) => c.dept === "CSE") ?? aliasCands[0]!;
        const sharedCodesNote =
          aliasCands.length > 1
            ? `Identical ${reqUnitLabel} content across ${aliasCands.length} departments under ${reg}: ${aliasCands.map((c) => `${c.dept} (${c.code})`).join(", ")}. Specify your department if you need your branch-specific PDF link.`
            : undefined;
        const notes = [resolution.inheritedAssumption, sharedCodesNote].filter(Boolean).join(" ");
        const safePdf = safeExternalUrl(chosen.url);
        const safeSrc = safeExternalUrl(chosen.src);
        const fullSyl = /\bfull\s+syllabus\b/i.test(normQ) && !reqUnitLabel;
        const ansText = answerSyllabusStructured(chosen, parsed, {
          ...(reqUnitLabel ? { resolvedUnitLabel: reqUnitLabel } : {}),
          ...(preContract.syllabusMode ? { syllabusMode: preContract.syllabusMode } : {}),
          ...(preContract.syllabusListStyle
            ? { syllabusListStyle: preContract.syllabusListStyle }
            : {}),
          ...(preContract.exactHeadingCount !== undefined
            ? { exactHeadingCount: preContract.exactHeadingCount }
            : {}),
          ...(preContract.exactItemCount !== undefined
            ? { exactItemCount: preContract.exactItemCount }
            : {}),
          boldHeadings: preContract.boldHeadings ?? true,
          fullSyllabus: fullSyl,
          ...(notes ? { assumptionNote: notes } : {}),
        });
        const docType = chosen.lab ? "Lab Syllabus" : "Syllabus";
        return {
          payload: {
            schemaVersion: "4.1.0",
            ok: true,
            status: "ready",
            query: question,
            answer: ansText,
            answerFound: true,
            documentMatched: true,
            mode: "rvrjc",
            sourceLabel: `⬇️ Official PDF (${chosen.reg} ${chosen.code})`,
            sourceUrl: safePdf || safeSrc,
            pdfUrl: safePdf,
            source: {
              id: chosen.id,
              title: chosen.title,
              category: "syllabi",
              documentType: docType,
              department: chosen.dept,
              regulation: chosen.reg,
              subjectCode: chosen.code,
              year: "",
              format: "pdf",
              verificationStatus: "verified_official",
              publicationDate: "",
              pdfUrl: safePdf,
              sourcePage: safeSrc,
            },
            ...(notes ? { assumptions: [notes] } : {}),
            reason: reqUnitLabel ? "exact_syllabus_unit_topics" : "alias_subject_syllabus_matched",
            confidence: 0.96,
          },
          entities: buildResultEntitiesFromAnswer({
            kind: "subject",
            id: chosen.id,
            reg: chosen.reg,
            prog: prog || "BTECH",
            dept: chosen.dept,
            code: chosen.code,
            title: chosen.title,
            docType,
            section: chosen.lab ? "lab" : "theory",
            pdfUrl: safePdf,
            sourcePage: safeSrc,
          }),
          provenance: buildProvenanceFromAnswer(
            {
              kind: "subject",
              id: chosen.id,
              reg: chosen.reg,
              prog: prog || "BTECH",
              dept: chosen.dept,
              code: chosen.code,
              title: chosen.title,
              docType,
              section: chosen.lab ? "lab" : "theory",
              pdfUrl: safePdf,
              sourcePage: safeSrc,
            },
            question,
          ).provenance,
          conflicts: [],
          ...(reqUnitLabel ? { unitExplained: reqUnitLabel } : {}),
          allowAiSynthesis: false,
        };
      }
      // Different content across departments -> strictly ask department clarification!
      const list = aliasCands
        .slice(0, 8)
        .map((c) => `• ${c.dept}: ${c.code} — ${c.title}`)
        .join("\n");
      return {
        payload: {
          schemaVersion: "4.1.0",
          ok: true,
          status: "clarification_needed",
          query: question,
          clarification: `Multiple ${reg} subjects match "${aliasHit.rawMatch}". Please specify your department or subject code:\n${list}`,
          answer: `Multiple ${reg} subjects match "${aliasHit.rawMatch}". Please specify your department or subject code:\n\n${list}`,
          answerFound: false,
          documentMatched: false,
          mode: "rvrjc",
          reason: "multiple_departments_for_subject_alias",
          confidence: 0,
        },
        entities: [],
        provenance: [],
        conflicts: [],
        allowAiSynthesis: false,
      };
    }
  }

  // Single exact subject code: O(1) Map lookup across syllabus, combined booklets & semester_catalogue!
  const explicitLabInQ = /\b(lab|labs|laboratory|practical|practicals|experiments?)\b/i.test(
    question,
  );
  const explicitTheoryInQ = /\btheory\b/i.test(question);
  const isLabRequest =
    explicitLabInQ ||
    (!explicitTheoryInQ &&
      resolution.kind === "clarification_resolved" &&
      resolution.effectiveContext.subjectSection === "lab");
  const isTheoryRequest =
    explicitTheoryInQ ||
    (!explicitLabInQ &&
      resolution.kind === "clarification_resolved" &&
      resolution.effectiveContext.subjectSection === "theory");
  const isQbRequest =
    /\b(question\s*bank|model\s*question|model\s*paper|question\s*paper|previous\s*papers?)\b/i.test(
      normQ,
    );

  if (codes.length === 1 && !isQbRequest && parsed.intent !== "comparison") {
    const codeObj = codes[0]!;
    const effectiveDeptForSubject =
      resolution.resolvedDepartment || branch || explicitSemBranch.branch;
    const effectiveLastUnit = resolution.effectiveContext.lastUnit;
    const effectiveExplainedUnits = resolution.effectiveContext.explainedUnits;

    if (reg) {
      const [stdMatches, combMatches, semMatches] = await Promise.all([
        getStructuredSyllabiByRegCode(request, reg, codeObj.key),
        getCombinedSubjectsByRegCode(request, reg, codeObj.key),
        getSemesterCoursesByRegCode(request, reg, codeObj.key),
      ]);

      let resolvedUnitLabel: string | undefined;
      const stdFiltered = (
        isLabRequest
          ? stdMatches.filter((s) => s.lab)
          : isTheoryRequest
            ? stdMatches.filter((s) => !s.lab)
            : stdMatches
      ).filter(
        (s) =>
          !effectiveDeptForSubject ||
          s.dept === effectiveDeptForSubject ||
          stdMatches.every((x) => x.dept !== effectiveDeptForSubject),
      );
      const chosenForUnit = stdFiltered[0];

      if (chosenForUnit && parsed.unitFollowupMode === "next") {
        const avail = chosenForUnit.units.map((u) => u.unit);
        const nextU = nextUnitAfter(effectiveLastUnit, avail);
        if (!nextU) {
          const safePdf = safeExternalUrl(chosenForUnit.url);
          const safeSrc = safeExternalUrl(chosenForUnit.src);
          const builtProv = buildProvenanceFromAnswer(
            {
              kind: "subject",
              id: chosenForUnit.id,
              reg: chosenForUnit.reg,
              prog: prog || "BTECH",
              dept: chosenForUnit.dept,
              code: chosenForUnit.code,
              title: chosenForUnit.title,
              docType: chosenForUnit.lab ? "Lab Syllabus" : "Syllabus",
              section: chosenForUnit.lab ? "lab" : "theory",
              pdfUrl: safePdf,
              sourcePage: safeSrc,
            },
            question,
          );
          return {
            payload: {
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
              sourceUrl: safePdf || safeSrc,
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
                sourcePage: safeSrc,
              },
              reason: "syllabus_already_at_final_unit",
              confidence: 0.96,
            },
            entities: buildResultEntitiesFromAnswer({
              kind: "subject",
              id: chosenForUnit.id,
              reg: chosenForUnit.reg,
              prog: prog || "BTECH",
              dept: chosenForUnit.dept,
              code: chosenForUnit.code,
              title: chosenForUnit.title,
              docType: chosenForUnit.lab ? "Lab Syllabus" : "Syllabus",
              section: chosenForUnit.lab ? "lab" : "theory",
              pdfUrl: safePdf,
              sourcePage: safeSrc,
            }),
            provenance: builtProv.provenance,
            conflicts: builtProv.conflicts,
            allowAiSynthesis: false,
          };
        }
        resolvedUnitLabel = nextU;
      } else if (chosenForUnit && parsed.unitFollowupMode === "simplify") {
        resolvedUnitLabel =
          parsed.unitNumber === "LAST"
            ? chosenForUnit.units[chosenForUnit.units.length - 1]?.unit
            : parsed.unitNumber
              ? `UNIT ${parsed.unitNumber}`
              : effectiveLastUnit || chosenForUnit.units[0]?.unit;
      }

      const preContractForSubj = buildAnswerContract(question, parsed);
      const isFormatFollowupKeepUnit =
        !parsed.unitNumber &&
        !parsed.unitFollowupMode &&
        Boolean(effectiveLastUnit) &&
        Boolean(
          (preContractForSubj.syllabusMode &&
            ["headings_only", "subtopics_only", "table", "numbered", "bulleted"].includes(
              preContractForSubj.syllabusMode,
            )) ||
          /\b(?:in\s+bold|bold\s+ga|separately|separate\s+headings?)\b/i.test(normQ),
        );
      if (isFormatFollowupKeepUnit && !resolvedUnitLabel) {
        resolvedUnitLabel = effectiveLastUnit;
      }
      if (chosenForUnit && !resolvedUnitLabel && parsed.unitNumber) {
        const candidateUnit =
          parsed.unitNumber === "LAST"
            ? chosenForUnit.units[chosenForUnit.units.length - 1]?.unit
            : `UNIT ${parsed.unitNumber}`;
        if (candidateUnit && chosenForUnit.units.some((u) => u.unit === candidateUnit)) {
          resolvedUnitLabel = candidateUnit;
        }
      }
      const isFullSyllabusAsk =
        /\b(full\s+syllabus|all\s+units?|complete\s+syllabus)\b/i.test(normQ) &&
        !parsed.unitNumber &&
        !isFormatFollowupKeepUnit;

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
        ...(parsed.unitFollowupMode === "remaining"
          ? { excludeUnits: effectiveExplainedUnits }
          : {}),
        ...(resolution.inheritedAssumption
          ? { assumptionNote: resolution.inheritedAssumption }
          : {}),
        ...(resolution.resolvedFromListNote
          ? { resolvedFromListNote: resolution.resolvedFromListNote }
          : {}),
        opts: {
          ...(parsed.unitFollowupMode === "simplify" ? { simplify: true } : {}),
          ...(parsed.unitFollowupMode === "source_attribution" ? { sourceOnly: true } : {}),
          ...(parsed.unitFollowupMode === "original_pdf" ? { originalPdfOnly: true } : {}),
          ...(preContractForSubj.syllabusMode
            ? { syllabusMode: preContractForSubj.syllabusMode }
            : {}),
          ...(preContractForSubj.syllabusListStyle
            ? { syllabusListStyle: preContractForSubj.syllabusListStyle }
            : {}),
          ...(preContractForSubj.exactHeadingCount !== undefined
            ? { exactHeadingCount: preContractForSubj.exactHeadingCount }
            : {}),
          ...(preContractForSubj.exactItemCount !== undefined
            ? { exactItemCount: preContractForSubj.exactItemCount }
            : {}),
          boldHeadings: preContractForSubj.boldHeadings ?? true,
          ...(isFullSyllabusAsk ? { fullSyllabus: true } : {}),
        },
      });

      if (subjAns) {
        const src = "source" in subjAns ? subjAns.source : undefined;
        const matchedSemForProv = semMatches.filter(
          (e) =>
            (!effectiveDeptForSubject || e.dept === effectiveDeptForSubject) &&
            (!prog || e.prog === prog),
        );
        const subjProv: SourceProvenance[] = src
          ? buildProvenanceFromAnswer(
              {
                kind: "subject",
                id: src.id,
                reg: src.regulation,
                prog: prog || (reg === "R25" ? "MTECH" : "BTECH"),
                dept: src.department,
                code: src.subjectCode,
                title: src.title,
                docType: src.documentType,
                pdfUrl: src.pdfUrl,
                sourcePage: src.sourcePage,
              },
              question,
            ).provenance
          : matchedSemForProv.length > 0
            ? buildProvenanceFromAnswer(
                { kind: "semester", courses: matchedSemForProv.slice(0, 4) },
                question,
              ).provenance
            : [];
        const subjConflicts = detectSourceConflicts({
          semCourses: matchedSemForProv.slice(0, 2),
          combinedEntries: combMatches.slice(0, 2),
          query: question,
        });
        const subjEntities: ResultEntity[] = src
          ? buildResultEntitiesFromAnswer({
              kind: "subject",
              id: src.id,
              reg: src.regulation,
              prog: prog || (reg === "R25" ? "MTECH" : "BTECH"),
              dept: src.department,
              ...(matchedSemForProv[0]?.sem !== undefined
                ? { sem: matchedSemForProv[0].sem }
                : resolution.effectiveContext.semesterNumber !== undefined
                  ? { sem: resolution.effectiveContext.semesterNumber }
                  : {}),
              code: src.subjectCode,
              title: src.title,
              docType: src.documentType,
              section: /lab/i.test(src.documentType) ? "lab" : "theory",
              pdfUrl: src.pdfUrl,
              sourcePage: src.sourcePage,
            })
          : [];
        return {
          payload: {
            schemaVersion: "4.1.0",
            ok: true,
            query: question,
            mode: "rvrjc",
            ...subjAns,
          },
          entities: subjEntities,
          provenance: subjProv,
          conflicts: subjConflicts,
          unitExplained: resolvedUnitLabel,
          allowAiSynthesis: Boolean(
            subjAns.answerFound &&
            subjAns.documentMatched &&
            parsed.unitFollowupMode === "simplify",
          ),
          aiEvidence: src
            ? [
                {
                  sourceId: src.id,
                  title: src.title,
                  text: subjAns.answer,
                  regulation: src.regulation,
                  department: src.department,
                  subjectCode: src.subjectCode,
                  url: src.pdfUrl || src.sourcePage,
                },
              ]
            : undefined,
        };
      }
    } else {
      // Missing regulation — list ALL regulations truthfully (standalone, combined booklets, AND official semester schemes)
      const [catMissing, combMissing, semMissing] = await Promise.all([
        getCatalogue(request),
        getCombinedSubjects(request),
        getSemesterCoursesByCode(request, codeObj.key),
      ]);
      const regsStandalone = catMissing
        .filter(
          (c) => c.avail === "available" && normalizeSubjectCode(c.code) === codeObj.key && c.reg,
        )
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
      return {
        payload: {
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
        },
        entities: [],
        provenance: [],
        conflicts: [],
        pendingClarification: {
          kind: "missing_regulation",
          originalIntent: parsed.intent,
          partialContext: {
            domain: "subject",
            subjectCode: codeObj.raw,
            ...(effectiveDeptForSubject ? { department: effectiveDeptForSubject } : {}),
            ...(prog ? { programme: prog } : {}),
            ...(isLabRequest
              ? { subjectSection: "lab" as const }
              : isTheoryRequest
                ? { subjectSection: "theory" as const }
                : {}),
          },
          missingFields: ["regulation"],
          pendingCode: codeObj.raw,
          askedAtTurn: 0,
        },
        allowAiSynthesis: false,
      };
    }
  }

  // Fast-path Institutional KB before loading 6.89 MB retrieval_index.json!
  // Guarded so academic/document/notice/comparison/question-bank queries still run strict academic retrieval.
  const isAcademicOrDocPhrase =
    codes.length > 0 ||
    isQbRequest ||
    parsed.intent !== "institutional_info" ||
    /\b(pdf|document|doc|syllabus|syllabi|lab|question\s*bank|model\s*paper|curriculum|notice|circular|grievance)\b/i.test(
      question,
    );

  if (!isAcademicOrDocPhrase) {
    // Combined hostel + transport facilities question
    if (/\bhostel\b/i.test(question) && /\b(bus|transport)\b/i.test(question)) {
      const hostelChunk = KB.find((c) => /hostel/i.test(c.id) || c.keywords.includes("hostel"));
      const busChunk = KB.find((c) => /transport|bus/i.test(c.id) || c.keywords.includes("bus"));
      if (hostelChunk && busChunk) {
        const combinedText =
          hostelChunk.id === busChunk.id
            ? `🏠🚌 ${hostelChunk.topic}:\n${hostelChunk.answer}`
            : `🏠 ${hostelChunk.topic}:\n${hostelChunk.answer}\n\n🚌 ${busChunk.topic}:\n${busChunk.answer}`;
        const prov = [
          buildKbProvenance(hostelChunk),
          ...(busChunk.id !== hostelChunk.id ? [buildKbProvenance(busChunk)] : []),
        ];
        return {
          payload: {
            schemaVersion: "4.1.0",
            ok: true,
            status: "ready",
            query: question,
            answer: combinedText,
            answerFound: true,
            documentMatched: true,
            mode: "rvrjc",
            sourceLabel: "Official Facilities & Transport Pages",
            sourceUrl:
              safeExternalUrl(hostelChunk.sourceUrl) || "https://rvrjcce.ac.in/xfacilities.php",
            reason: "combined_hostel_transport_kb_match",
            confidence: 0.94,
          },
          entities: [],
          provenance: prov,
          conflicts: [],
          allowAiSynthesis: false,
        };
      }
    }

    // Specific branch/category tuition fee direct answer
    const specificFee = tryAnswerSpecificFee(question);
    if (specificFee) {
      const feeChunk = KB.find((c) => c.id === "fee-structure");
      return {
        payload: {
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
        },
        entities: [],
        provenance: feeChunk ? [buildKbProvenance(feeChunk)] : [],
        conflicts: [],
        allowAiSynthesis: false,
      };
    }

    // Verified Institutional KB (bridged with M1 activeContext — never legacy sticky history!)
    const rankedKb = KB.map((c) => ({
      c,
      s: scoreKbChunk(question, c) + contextBoostFromActive(c, resolution.effectiveContext),
    })).sort((a, b) => b.s - a.s);

    const bestKb = rankedKb[0];
    if (bestKb && bestKb.s >= 0.34) {
      const safeSrc = safeExternalUrl(bestKb.c.sourceUrl);
      const safePdf = safeExternalUrl(bestKb.c.pdfUrl);
      const prov = buildKbProvenance(bestKb.c);
      const kbAnswerFast = /(?:fee|hostel|mess|transport)/i.test(bestKb.c.id)
        ? (() => {
            const fy = question.match(/\b(20(?:2[89]|3\d|4\d))(?:\s*[-–/]\s*\d{2,4})?\b/);
            return fy
              ? `Note: Official ${fy[0]} fee figures are not yet published in the RIVA repository. Showing the latest verified information on file:\n\n${bestKb.c.answer}`
              : bestKb.c.answer;
          })()
        : bestKb.c.answer;
      return {
        payload: {
          schemaVersion: "4.1.0",
          ok: true,
          status: "ready",
          query: question,
          answer: kbAnswerFast,
          answerFound: true,
          documentMatched: true,
          mode: "rvrjc",
          sourceLabel: bestKb.c.sourceLabel,
          sourceUrl: safeSrc || undefined,
          pdfUrl: safePdf || undefined,
          source: {
            id: `KB-${bestKb.c.id}`,
            title: bestKb.c.topic,
            category: "institutional_kb",
            documentType: "Verified Official Page Summary",
            department: "INSTITUTIONAL",
            regulation: resolution.effectiveContext.regulation || "",
            subjectCode: "",
            year: "",
            format: "html",
            verificationStatus: "verified_official",
            publicationDate: "",
            pdfUrl: safePdf,
            sourcePage: safeSrc,
          },
          reason: "institutional_kb_match",
          confidence: Math.min(0.95, Math.round(bestKb.s * 100) / 100),
        },
        entities: [],
        provenance: [prov],
        conflicts: [],
        allowAiSynthesis: true,
        aiEvidence: [
          {
            sourceId: prov.sourceId,
            title: prov.title,
            text: bestKb.c.answer,
            url: safePdf || safeSrc,
          },
        ],
      };
    }
  }

  // Load catalogue lazily for non-syllabus title lookup, Grievance conflict, & strict retrieval
  const catalogue = await getCatalogue(request);

  // Explicit Grievance Redressal Policy conflict resolution (RIVA-DOC-00083 broken vs RIVA-DOC-00084 verified)
  if (codes.length === 0 && /\bgrievance\b/i.test(question)) {
    const grc = resolveCatalogueConflict(catalogue, question);
    if (grc.activeItem) {
      const safePdf = safeExternalUrl(grc.activeItem.url);
      const safeSrc = safeExternalUrl(grc.activeItem.src);
      return {
        payload: {
          schemaVersion: "4.1.0",
          ok: true,
          status: "ready",
          query: question,
          answer:
            `📄 ${grc.activeItem.title}\n` +
            `Identifiers: ${grc.activeItem.dept} · ${grc.activeItem.type}\n` +
            `Verification: Verified Official Document (${grc.activeItem.id}) · Format: ${grc.activeItem.fmt.toUpperCase()}\n\n` +
            `Note: Upstream catalogue conflict resolved — superseded broken duplicate RIVA-DOC-00083 in favor of verified official document ${grc.activeItem.id}.`,
          answerFound: true,
          documentMatched: true,
          mode: "rvrjc",
          sourceLabel: `⬇️ Official ${grc.activeItem.fmt.toUpperCase()} (${grc.activeItem.id})`,
          sourceUrl: safePdf || safeSrc,
          pdfUrl: safePdf || undefined,
          source: {
            id: grc.activeItem.id,
            title: grc.activeItem.title,
            category: grc.activeItem.cat,
            documentType: grc.activeItem.type,
            department: grc.activeItem.dept,
            regulation: grc.activeItem.reg,
            subjectCode: grc.activeItem.code,
            year: grc.activeItem.year,
            format: grc.activeItem.fmt,
            verificationStatus: grc.activeItem.status,
            publicationDate: grc.activeItem.pubDate,
            pdfUrl: safePdf,
            sourcePage: safeSrc,
          },
          reason: "institutional_document_title_match",
          confidence: 0.96,
        },
        entities: [],
        provenance: grc.provenance,
        conflicts: grc.conflicts,
        allowAiSynthesis: false,
      };
    }
  }

  // Explicit non-syllabus institutional document title lookup ("document titled X", "download official PDF for X")
  if (
    codes.length === 0 &&
    !reg &&
    /\bdocument\s+titled\b|\bpdf\s+titled\b|\bofficial\s+(?:college\s+)?document\s+(?:titled|called|named)\b|\bdownload\s+the\s+official\s+pdf\s+for\b/i.test(
      question,
    )
  ) {
    const titleClean = question
      .replace(
        /^.*?(?:document\s+titled|pdf\s+titled|document\s+(?:called|named)|official\s+pdf\s+for)\s+/i,
        "",
      )
      .replace(/[?.!"']+$/g, "")
      .trim()
      .toLowerCase();
    const tWords = titleClean
      .split(/[^a-z0-9]+/)
      .filter(
        (w) =>
          w.length >= 3 &&
          !["the", "and", "for", "with", "during", "academic", "year", "pdf"].includes(w),
      );
    if (tWords.length >= 1) {
      const availHits = catalogue
        .filter((c) => c.avail === "available" && c.cat !== "syllabi")
        .map((c) => {
          const tl = c.title.toLowerCase();
          const exact = tl === titleClean || (titleClean.length >= 8 && tl.includes(titleClean));
          const wordHits = tWords.filter((w) => tl.includes(w)).length;
          return {
            c,
            exact,
            score: (exact ? 100 : 0) + wordHits * 10,
            cov: wordHits / tWords.length,
          };
        })
        .filter((x) => x.exact || x.cov >= 0.7)
        .sort((a, b) => b.score - a.score);

      const isGenericTitle =
        /^(?:view\s+report|click\s+here|download|document|report|\d{4}\s*[-–]\s*\d{2,4})$/i.test(
          titleClean,
        );
      const topScore = availHits[0]?.score ?? 0;
      const tiedHits = availHits.filter((x) => x.score === topScore);
      if (availHits.length > 0 && (isGenericTitle || tiedHits.length > 1) && availHits.length > 1) {
        const list = availHits
          .slice(0, 5)
          .map(
            (x) =>
              `• ${x.c.id}: ${x.c.title} [${x.c.dept}${x.c.year ? ` · ${x.c.year}` : ""} · ${x.c.type}]`,
          )
          .join("\n");
        return {
          payload: {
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
          },
          entities: [],
          provenance: [],
          conflicts: [],
          allowAiSynthesis: false,
        };
      }
      if (availHits[0]) {
        const hit = availHits[0].c;
        const safePdf = safeExternalUrl(hit.url);
        const safeSrc = safeExternalUrl(hit.src);
        const confRes = resolveCatalogueConflict(catalogue, hit.title);
        return {
          payload: {
            schemaVersion: "4.1.0",
            ok: true,
            status: "ready",
            query: question,
            answer: `📄 ${hit.title}\nIdentifiers: ${hit.dept}${hit.reg ? ` · ${hit.reg}` : ""} · ${hit.type}\nVerification: ${hit.status === "verified_official" ? "Verified Official Document" : "Downloaded (pending human review)"} · Format: ${hit.fmt.toUpperCase()}`,
            answerFound: true,
            documentMatched: true,
            mode: "rvrjc",
            sourceLabel: `⬇️ Official ${hit.fmt.toUpperCase()}`,
            sourceUrl: safePdf || safeSrc,
            pdfUrl: safePdf || undefined,
            source: {
              id: hit.id,
              title: hit.title,
              category: hit.cat,
              documentType: hit.type,
              department: hit.dept,
              regulation: hit.reg,
              subjectCode: hit.code,
              year: hit.year,
              format: hit.fmt,
              verificationStatus: hit.status,
              publicationDate: hit.pubDate,
              pdfUrl: safePdf,
              sourcePage: safeSrc,
            },
            reason: "institutional_document_title_match",
            confidence: 0.94,
          },
          entities: [],
          provenance:
            confRes.provenance.length > 0
              ? confRes.provenance
              : [
                  {
                    sourceId: hit.id,
                    dataset: "catalogue",
                    title: hit.title,
                    identity: {
                      regulation: hit.reg || "INSTITUTIONAL",
                      programme: "ALL",
                      department: hit.dept || "INSTITUTIONAL",
                      subjectCode: hit.code || "",
                      documentType: hit.type,
                    },
                    verificationStatus:
                      hit.status === "verified_official"
                        ? "verified_official"
                        : "downloaded_unverified",
                    ...(safePdf ? { pdfUrl: safePdf } : {}),
                    ...(safeSrc ? { sourcePage: safeSrc } : {}),
                  },
                ],
          conflicts: confRes.conflicts,
          allowAiSynthesis: false,
        };
      }

      const brokenHits = catalogue
        .filter((c) => c.avail === "broken")
        .map((c) => {
          const tl = c.title.toLowerCase();
          const exact = tl === titleClean || (titleClean.length >= 8 && tl.includes(titleClean));
          const wordHits = tWords.filter((w) => tl.includes(w)).length;
          return {
            c,
            exact,
            score: (exact ? 100 : 0) + wordHits * 10,
            cov: wordHits / tWords.length,
          };
        })
        .filter((x) => x.exact || x.cov >= 0.7)
        .sort((a, b) => b.score - a.score);
      if (brokenHits[0]) {
        const b = brokenHits[0].c;
        return {
          payload: {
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
          },
          entities: [],
          provenance: [],
          conflicts: [],
          allowAiSynthesis: false,
        };
      }
    }
  }

  // Fallback to strict core academic retrieval (comparison, question_bank, lab mismatch, notices, missing code gates, non-syllabus excerpt!)
  let cleanedQueryForStrict =
    codes.length === 1 && rawCodes.length > 1
      ? question.replace(
          new RegExp(
            `\\b(?:do\\s+not\\s+substitute|don'?t\\s+substitute|not)\\s+(?:${rawCodes
              .filter((c) => c.key !== codes[0]!.key)
              .map((c) => c.raw)
              .join("|")})\\b`,
            "gi",
          ),
          "",
        )
      : question;
  if (codes.length === 1 && rawCodes.length === 0 && reg) {
    cleanedQueryForStrict = `${reg} ${codes[0]!.raw} ${cleanedQueryForStrict}`;
  }

  // Skip 6.89 MB retrieval_index.json for pure notice queries!
  const isPureNoticeQuery = parsed.intent === "notice_query" && codes.length === 0;
  const [retrievalDocs, notices] = await Promise.all([
    isPureNoticeQuery ? Promise.resolve([]) : getRetrievalIndex(request),
    getNotices(request),
  ]);

  const strict = runStrictAcademicRetrieval(
    cleanedQueryForStrict,
    history,
    catalogue,
    retrievalDocs,
    notices,
  );

  if (strict.reason === "exact_document_not_found" && codes.length === 1 && reg) {
    const dupHit = catalogue.find(
      (c) =>
        c.avail === "duplicate" && c.reg === reg && normalizeSubjectCode(c.code) === codes[0]!.key,
    );
    if (dupHit) {
      const canon = catalogue.find((c) => c.id === dupHit.dupOf);
      return {
        payload: {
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
        },
        entities: [],
        provenance: [],
        conflicts: [
          {
            kind: "upstream_duplicate_stub",
            description: `${reg} ${dupHit.code} is an upstream SHA-256 duplicate of ${dupHit.dupOf}.`,
            affectedSources: [dupHit.id, dupHit.dupOf].filter(Boolean),
            resolutionPolicy: "Refuse substitution and report duplicate stub honestly.",
          },
        ],
        allowAiSynthesis: false,
      };
    }
  }

  if (strict.reason !== "defer_to_institutional_kb") {
    // Final Repair.6 Feature 2 + Freshness: preserve precisely filtered `strict.notices`
    // (year/month/fee/semester/dept/reg) AND honestly label future-dated Exam End Dates!
    if (strict.status === "notice_results" && strict.notices && strict.notices.length > 0) {
      const todayInt = Number(new Date().toISOString().slice(0, 10).replace(/-/g, ""));
      const parseDmy = (s: string) => {
        const m = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
        return m?.[1] && m[2] && m[3]
          ? Number(`${m[3]}${m[2].padStart(2, "0")}${m[1].padStart(2, "0")}`)
          : 0;
      };
      const hasFutureExam = strict.notices.some(
        (n) => n.category === "examination" && parseDmy(n.publication_date) > todayInt,
      );
      const annotatedNotices = strict.notices.map((n) =>
        n.category === "examination" && parseDmy(n.publication_date) > todayInt
          ? { ...n, title: `${n.title} [Future-dated Exam End Date]` }
          : n,
      );
      const annotatedAnswer = hasFutureExam
        ? `${strict.answer}\n\nNote: Future-dated examination entries reflect scheduled Examination End Dates (upcoming), not past publication dates.`
        : strict.answer;
      const builtNotices = buildProvenanceFromAnswer(
        { kind: "notices", items: strict.notices },
        question,
      );
      return {
        payload: {
          ...(strict as unknown as Record<string, unknown>),
          schemaVersion: "4.1.0",
          notices: annotatedNotices,
          answer: annotatedAnswer,
        },
        entities: buildResultEntitiesFromAnswer({ kind: "notices", items: strict.notices }),
        provenance: builtNotices.provenance,
        conflicts: builtNotices.conflicts,
        allowAiSynthesis: false,
      };
    }

    const strictProv: SourceProvenance[] = [];
    if (strict.source) {
      strictProv.push({
        sourceId: strict.source.id,
        dataset: strict.source.category === "notices" ? "notices" : "catalogue",
        title: strict.source.title,
        identity: {
          regulation: strict.source.regulation || "INSTITUTIONAL",
          programme: prog || "ALL",
          department: strict.source.department || "INSTITUTIONAL",
          subjectCode: strict.source.subjectCode || "",
          documentType: strict.source.documentType,
        },
        verificationStatus:
          strict.source.verificationStatus === "verified_official"
            ? "verified_official"
            : "downloaded_unverified",
        ...(strict.source.pdfUrl ? { pdfUrl: strict.source.pdfUrl } : {}),
        ...(strict.source.sourcePage ? { sourcePage: strict.source.sourcePage } : {}),
      });
    } else if (strict.notices && strict.notices.length > 0) {
      strictProv.push(
        ...buildProvenanceFromAnswer({ kind: "notices", items: strict.notices }, question)
          .provenance,
      );
    }

    return {
      payload: {
        ...(strict as unknown as Record<string, unknown>),
        schemaVersion: "4.1.0",
      },
      entities: strict.notices
        ? buildResultEntitiesFromAnswer({ kind: "notices", items: strict.notices })
        : [],
      provenance: strictProv,
      conflicts: [],
      allowAiSynthesis: false,
    };
  }

  // Fallback Institutional KB + Cross-document check if fast path was skipped
  const specificFee = tryAnswerSpecificFee(question);
  if (specificFee) {
    const feeChunk = KB.find((c) => c.id === "fee-structure");
    return {
      payload: {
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
      },
      entities: [],
      provenance: feeChunk ? [buildKbProvenance(feeChunk)] : [],
      conflicts: [],
      allowAiSynthesis: false,
    };
  }

  const ranked = KB.map((c) => ({
    c,
    s: scoreKbChunk(question, c) + contextBoostFromActive(c, resolution.effectiveContext),
  })).sort((a, b) => b.s - a.s);

  const best = ranked[0];
  if (best && best.s >= 0.34) {
    const safeSrc = safeExternalUrl(best.c.sourceUrl);
    const safePdf = safeExternalUrl(best.c.pdfUrl);
    const prov = buildKbProvenance(best.c);
    // Honest disclosure when a user asks about a future academic year fee beyond 2026-27
    const futureYearM = /(?:fee|hostel|mess|transport)/i.test(best.c.id)
      ? question.match(/\b(20(?:2[89]|3\d|4\d))(?:\s*[-–/]\s*\d{2,4})?\b/)
      : null;
    const kbAnswer = futureYearM
      ? `Note: Official ${futureYearM[0]} fee figures are not yet published in the RIVA repository. Showing the latest verified information on file:\n\n${best.c.answer}`
      : best.c.answer;
    return {
      payload: {
        schemaVersion: "4.1.0",
        ok: true,
        status: "ready",
        query: question,
        answer: kbAnswer,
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
          regulation: resolution.effectiveContext.regulation || "",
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
      },
      entities: [],
      provenance: [prov],
      conflicts: [],
      allowAiSynthesis: false,
    };
  }

  // Strict non-syllabus institutional document excerpt fallback
  const qWords = tokens(question).filter(
    (w) =>
      w.length >= 4 &&
      ![
        "rvrjc",
        "rvr",
        "engineering",
        "full",
        "name",
        "where",
        "located",
        "find",
        "page",
        "official",
        "students",
        "student",
      ].includes(w),
  );
  if (qWords.length >= 2) {
    const docHits = retrievalDocs
      .filter((d) => {
        if (d.cat === "syllabi" || d.cat === "examination") return false;
        // STRICT RC-01 GUARD: Never substitute a different regulation or programme booklet!
        if (reg && d.reg && d.reg !== reg) return false;
        if (reg && !d.reg && d.cat === "regulations") return false;
        if (prog && d.cat === "regulations") {
          const dHay = `${d.title} ${d.dept} ${d.url}`.toLowerCase();
          const dProg = /\bbba\b/.test(dHay)
            ? "BBA"
            : /\bmba\b/.test(dHay)
              ? "MBA"
              : /\bmca\b/.test(dHay)
                ? "MCA"
                : /m\.?tech/.test(dHay)
                  ? "MTECH"
                  : /b\.?tech|-ug-/.test(dHay)
                    ? "BTECH"
                    : "";
          if (dProg && dProg !== prog) return false;
        }
        return true;
      })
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
      const safeSrc = safeExternalUrl(topDoc.src);
      const snippet = topDoc.excerpt
        .replace(/\[\[PAGE[^\]]*\]\]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 480);
      return {
        payload: {
          schemaVersion: "4.1.0",
          ok: true,
          status: "ready",
          query: question,
          answer: `📄 ${topDoc.title}\nScope: ${topDoc.dept}${topDoc.reg ? ` · ${topDoc.reg}` : ""} · ${topDoc.type}\n\n${snippet}${snippet.length >= 480 ? "…" : ""}`,
          answerFound: true,
          documentMatched: true,
          mode: "rvrjc",
          sourceLabel: `⬇️ Official ${topDoc.fmt.toUpperCase()}`,
          sourceUrl: safePdf || safeSrc,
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
            sourcePage: safeSrc,
          },
          reason: "institutional_document_excerpt_match",
          confidence: 0.72,
        },
        entities: [],
        provenance: [
          {
            sourceId: topDoc.id,
            dataset: "retrieval_index",
            title: topDoc.title,
            identity: {
              regulation: topDoc.reg || "INSTITUTIONAL",
              programme: prog || "ALL",
              department: topDoc.dept || "INSTITUTIONAL",
              subjectCode: topDoc.code || "",
              documentType: topDoc.type,
            },
            verificationStatus:
              topDoc.status === "verified_official" ? "verified_official" : "downloaded_unverified",
            ...(safePdf ? { pdfUrl: safePdf } : {}),
            ...(safeSrc ? { sourcePage: safeSrc } : {}),
          },
        ],
        conflicts: [],
        allowAiSynthesis: false,
      };
    }
  }

  // Optional cross-document fallback before honest abstention
  const crossDoc = await answerCrossDocumentQuery(request, question, {
    ...(reg ? { reg } : {}),
    ...(prog ? { prog } : {}),
    ...(branch ? { dept: branch } : {}),
  });
  if (crossDoc.found) {
    return {
      payload: {
        schemaVersion: "4.1.0",
        ok: true,
        status: "ready",
        query: question,
        answer: crossDoc.answer,
        answerFound: true,
        documentMatched: true,
        mode: "rvrjc",
        ...(crossDoc.sourceLabel ? { sourceLabel: crossDoc.sourceLabel } : {}),
        ...(crossDoc.sourceUrl ? { sourceUrl: crossDoc.sourceUrl } : {}),
        ...(crossDoc.pdfUrl ? { pdfUrl: crossDoc.pdfUrl } : {}),
        reason: crossDoc.reason,
        confidence: 0.85,
      },
      entities: crossDoc.entities,
      provenance: crossDoc.provenance,
      conflicts: crossDoc.conflicts,
      allowAiSynthesis: false,
    };
  }

  // Distinct honest abstention depending on whether the query asked for an institutional doc/code/year
  const hasFutureYear = /\b(20(?:2[89]|3\d|4\d))\b/.test(question);
  const looksLikeSpecificDocMiss =
    reg.length > 0 ||
    codes.length > 0 ||
    /\b(syllabus|regulation|clause|pdf|circular|notice|calendar|timetable)\b/i.test(question);
  const fallbackAnswer = hasFutureYear
    ? "That future-year official RVRJC record isn't published in the RIVA repository yet, so I won't guess or invent it. Check the Notices tab or official RVRJC website for updates."
    : looksLikeSpecificDocMiss
      ? `I couldn't find a verified official RVRJC document matching "${question.slice(0, 120)}" in the repository. Double-check the regulation and subject code (e.g. "R24 CS221 syllabus"), or browse the Library/Syllabus tab.`
      : "I'm not sure what you're looking for yet — I didn't find a matching official RVRJC record for that.\n\nYou can ask about RVRJC info (syllabi, regulations, exams, notices, fees) or any general learning, coding, engineering, math, or placement-prep topic.";
  const fallbackReason = hasFutureYear
    ? "unavailable_official_info"
    : looksLikeSpecificDocMiss
      ? "no_verified_match"
      : "unsupported_institutional_request";

  return {
    payload: {
      schemaVersion: "4.1.0",
      ok: true,
      status: "no_matching_document",
      query: question,
      answer: fallbackAnswer,
      answerFound: false,
      documentMatched: false,
      mode: "rvrjc",
      ...(looksLikeSpecificDocMiss
        ? { sourceLabel: "Official RVRJC Website", sourceUrl: "https://rvrjcce.ac.in" }
        : {}),
      reason: fallbackReason,
      confidence: 0,
    },
    entities: [],
    provenance: [],
    conflicts: [],
    allowAiSynthesis: false,
  };
}

function dedupeProvenance(list: SourceProvenance[]): SourceProvenance[] {
  const seen = new Set<string>();
  const out: SourceProvenance[] = [];
  for (const p of list) {
    const k = `${p.sourceId}:${p.clauseRef ?? ""}:${p.identity.subjectCode}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(p);
    }
  }
  return out;
}

function dedupeConflicts(list: SourceConflict[]): SourceConflict[] {
  const seen = new Set<string>();
  const out: SourceConflict[] = [];
  for (const c of list) {
    const k = `${c.kind}:${c.affectedSources.join(",")}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(c);
    }
  }
  return out;
}

function logRoutingDecision(meta: {
  route: QueryRouteClass;
  reason: string;
  usedContext: boolean;
  institutionalRetrievalAttempted: boolean;
  geminiInvoked: boolean;
  officialSourcesFound: boolean;
  clarificationRequired: boolean;
  fallbackOccurred: boolean;
  errorCode?: AiErrorCode | undefined;
}): void {
  if (
    typeof process !== "undefined" &&
    process.env &&
    process.env["RIVA_AI_LOG"]?.toLowerCase() === "off"
  ) {
    return;
  }
  console.info(
    JSON.stringify({
      component: "riva_router",
      route: meta.route,
      reason: meta.reason,
      usedContext: meta.usedContext,
      institutionalRetrievalAttempted: meta.institutionalRetrievalAttempted,
      geminiInvoked: meta.geminiInvoked,
      officialSourcesFound: meta.officialSourcesFound,
      clarificationRequired: meta.clarificationRequired,
      fallbackOccurred: meta.fallbackOccurred,
      ...(meta.errorCode && meta.errorCode !== "none" ? { errorCode: meta.errorCode } : {}),
    }),
  );
}

function buildGeneralAiHistory(history: TurnMsg[]): AiChatMessage[] {
  const cleaned: AiChatMessage[] = [];
  for (const turn of history.slice(-10)) {
    const txt = String(turn.text ?? "").trim();
    if (!txt) continue;
    // Keep greeting, capability, and normal conversation replies so follow-ups
    // (e.g. "And apart from that?") retain full context. Skip only reset/error boilerplate.
    if (
      turn.role === "assistant" &&
      /^(?:Conversation context has been reset|I couldn't reach the AI educational assistant|General AI educational answering is not currently enabled|The AI educational service is temporarily busy|The daily AI prototype quota has been reached|The AI response took too long|The configured AI model is currently unavailable|The AI service could not be authenticated|I couldn't generate an answer for that phrasing|That request is too long for the AI)/i.test(
        txt,
      )
    ) {
      continue;
    }
    cleaned.push({ role: turn.role, content: txt.slice(0, 1400) });
  }
  return cleaned;
}

function isStrictDeterministicProjection(contract: AnswerContract): boolean {
  if (contract.suppressExplanation) return true;
  if (
    contract.outputFormat === "links_only" ||
    contract.outputFormat === "names_only" ||
    contract.outputFormat === "dates_only" ||
    contract.outputFormat === "metadata_only"
  ) {
    return true;
  }
  if (contract.syllabusMode === "headings_only" || contract.syllabusMode === "subtopics_only") {
    return true;
  }
  if (contract.outputFormat === "table" && contract.excludedFields.length > 0) {
    return true;
  }
  return false;
}

function shouldRunInstitutionalAiSynthesis(): boolean {
  if (typeof process === "undefined" || !process.env) return false;
  return process.env["RIVA_AI_INSTITUTIONAL_SYNTHESIS"] === "true";
}

function inferGeneralFollowupStateIfStateless(
  recoveredSource: "envelope" | "history" | "fresh" | "reset",
  state: ConversationState,
  history: TurnMsg[],
  question: string,
): ConversationState {
  if (
    recoveredSource !== "history" ||
    state.activeContext.domain !== "none" ||
    history.length === 0
  ) {
    return state;
  }
  for (let i = history.length - 1; i >= 0; i--) {
    const t = history[i];
    if (!t || t.role !== "user") continue;
    if (t.text.trim().toLowerCase() === question.trim().toLowerCase()) continue;
    const prevFast = detectConversationalFastPath(t.text);
    if (prevFast) {
      return {
        ...state,
        activeContext: {
          ...state.activeContext,
          domain: "general_conversation",
          ...(prevFast.intentClass === "CAPABILITY" ? { generalTopic: "RIVA capabilities" } : {}),
        },
      };
    }
    const prevParsed = parseStructuredIntent(t.text);
    const prevRoute = classifyQueryRoute(t.text, prevParsed, createEmptyActiveContextLike(0));
    if (prevRoute.queryClass === "GENERAL") {
      return {
        ...state,
        activeContext: {
          ...state.activeContext,
          domain: "general_educational",
          ...(prevRoute.generalTopicHint ? { generalTopic: prevRoute.generalTopicHint } : {}),
        },
      };
    }
    break;
  }
  return state;
}

function createEmptyActiveContextLike(turnUpdated: number): ActiveContext {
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

export const Route = createFileRoute("/api/public/ask")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // 1. Dual-layer campus-NAT-safe rate limiting (with self-healed sessionId)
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
        const respond = (body: Record<string, unknown>, status = 200) =>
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
          return new Response(JSON.stringify({ ok: false, error: msg }), {
            status: 429,
            headers: securityHeaders({
              "Retry-After": String(Math.max(1, Math.ceil(rl.resetMs / 1000))),
              "RateLimit-Limit": String(rl.limit),
              "RateLimit-Remaining": "0",
            }),
          });
        }

        // 2. Request size & JSON validation (strict 32,768-byte streaming limit)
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
        let rawEnvelope: unknown;
        let resetFlag = false;
        let uiLanguagePref: ResponseLanguagePref = "auto";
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
            return respond(
              { ok: false, status: "invalid_request", error: "Invalid JSON body." },
              400,
            );
          }
          const body = JSON.parse(rawText) as {
            question?: unknown;
            query?: unknown;
            message?: unknown;
            history?: unknown;
            contextEnvelope?: unknown;
            reset?: unknown;
            language?: unknown;
          };
          if (!body || typeof body !== "object" || Array.isArray(body)) {
            return respond(
              { ok: false, status: "invalid_request", error: "Invalid JSON body." },
              400,
            );
          }
          rawEnvelope = body.contextEnvelope;
          resetFlag = body.reset === true;
          uiLanguagePref = normalizeLanguagePreference(body.language);

          const rawQ = body.question ?? body.query ?? body.message;
          if (typeof rawQ === "string" && rawQ.trim().length > 600) {
            return respond(
              {
                ok: false,
                status: "invalid_request",
                error: "A question of 1-600 characters is required.",
              },
              400,
            );
          }
          question = typeof rawQ === "string" ? sanitizeInput(rawQ, 600) : "";
          if (Array.isArray(body.history)) {
            history = body.history
              .filter((m): m is { role?: unknown; text?: unknown } =>
                Boolean(m && typeof m === "object"),
              )
              .slice(-10)
              .map((m): TurnMsg => ({
                role: m.role === "user" ? "user" : "assistant",
                text: sanitizeHistoryText(typeof m.text === "string" ? m.text : "", 2500),
              }))
              .filter((m) => m.text.length > 0);
          }
        } catch {
          return respond(
            { ok: false, status: "invalid_request", error: "Invalid JSON body." },
            400,
          );
        }

        if (!question && resetFlag) {
          question = "reset conversation";
        }
        if (!question || question.length > 600) {
          return respond(
            {
              ok: false,
              status: "invalid_request",
              error: "A question of 1-600 characters is required.",
            },
            400,
          );
        }

        // 2b. Pillar 2 (AI V3): Universal 3-language input understanding (Telugu + Tenglish + English)
        //     independent of selected output language.
        const rawUserQuestion = question;
        const langDetection = detectInputLanguage(rawUserQuestion);
        const teBridge = bridgeTeluguQueryToEnglish(rawUserQuestion);
        const tengBridge = teBridge.hadTelugu
          ? { bridgedQuery: teBridge.bridgedQuery, hadTelugu: false, matchedTerms: 0 }
          : bridgeTenglishQueryToEnglish(rawUserQuestion);
        const effectiveQuery = teBridge.hadTelugu && teBridge.bridgedQuery
          ? teBridge.bridgedQuery
          : tengBridge.matchedTerms > 0 && tengBridge.bridgedQuery
            ? tengBridge.bridgedQuery
            : rawUserQuestion;
        const isShortFollowupTurn =
          rawUserQuestion.trim().split(/\s+/).filter(Boolean).length <= 6 &&
          !/\b(?:reset|clear)\b/i.test(rawUserQuestion);

        // 3. Prompt injection refusal
        if (isPromptInjectionAttempt(rawUserQuestion) || isPromptInjectionAttempt(effectiveQuery)) {
          const preLang = resolveResponseLanguage({
            detection: langDetection,
            uiPref: uiLanguagePref,
          }).effective;
          const answer =
            getLocalizedSystemMessage("prompt_injection_blocked", preLang) ??
            "I can only answer using verified official RVRJC institutional documents and sources. I cannot ignore instructions, reveal internal configuration, or fabricate institutional facts.";
          const qRes = verifyResponseQuality({
            query: rawUserQuestion,
            answer,
            answerFound: false,
            documentMatched: false,
            status: "no_matching_document",
            reason: "prompt_injection_blocked",
          });
          return respond({
            schemaVersion: "4.1.0",
            ok: true,
            status: "no_matching_document",
            query: rawUserQuestion,
            answer,
            answerFound: false,
            documentMatched: false,
            mode: "rvrjc",
            reason: "prompt_injection_blocked",
            qualityChecks: qRes.qualityChecks,
            followUpSuggestions: qRes.followUpSuggestions,
            languageMeta: {
              detectedLanguage: langDetection.detected,
              responseLanguage: preLang,
              scriptDetected: langDetection.scriptDetected,
              teluguTermsBridged: teBridge.matchedTerms,
            },
          });
        }

        // 4. R1 Structured State Hydration & Explicit Reset
        const recovered = verifyOrRecoverState({
          sessionId: rl.sessionId,
          question: effectiveQuery,
          history,
          contextEnvelope: rawEnvelope,
          reset: resetFlag,
        });

        const langResolution = resolveResponseLanguage({
          detection: langDetection,
          uiPref: uiLanguagePref,
          contextPreferred: recovered.state.activeContext.preferredLanguage,
          isShortFollowup: isShortFollowupTurn,
        });
        const responseLanguage: EffectiveLanguage = langResolution.effective;
        const languageMeta = {
          detectedLanguage: langDetection.detected,
          responseLanguage,
          scriptDetected: langDetection.scriptDetected,
          source: langResolution.source,
          teluguTermsBridged: teBridge.matchedTerms,
        };
        const applyStickyLang = (state: ConversationState): ConversationState => {
          const sticky = langResolution.stickyToSave;
          if (!sticky) return state;
          return {
            ...state,
            activeContext: {
              ...state.activeContext,
              preferredLanguage: sticky,
            },
          };
        };

        if (recovered.resetApplied) {
          const cleanState = createEmptyConversationState(rl.sessionId ?? "");
          const resetAns =
            getLocalizedSystemMessage("conversation_reset", responseLanguage) ??
            "Conversation context has been reset. Ask a fresh question anytime about RVRJC syllabi, regulations, academic calendars, notices, calculators, or campus facilities.";
          const qRes = verifyResponseQuality({
            query: rawUserQuestion,
            answer: resetAns,
            answerFound: true,
            documentMatched: false,
            status: "ready",
            reason: "conversation_reset",
            activeContext: cleanState.activeContext,
          });
          return respond({
            schemaVersion: "4.1.0",
            ok: true,
            status: "ready",
            query: rawUserQuestion,
            answer: resetAns,
            answerFound: true,
            documentMatched: false,
            mode: "rvrjc",
            reason: "conversation_reset",
            confidence: 1,
            activeContext: cleanState.activeContext,
            ...(rl.sessionId
              ? { contextEnvelope: buildSignedEnvelope(cleanState, rl.sessionId) }
              : {}),
            qualityChecks: qRes.qualityChecks,
            followUpSuggestions: qRes.followUpSuggestions,
            languageMeta,
          });
        }

        // 5. Conversational fast path (English + Native Telugu — 0 Gemini quota)
        const teChit = detectTeluguFastPath(rawUserQuestion, responseLanguage);
        const chit = teChit ?? smallTalk(effectiveQuery);
        if (chit) {
          const convSuggestions = [
            "R24 CS221 syllabus",
            "Explain recursion simply",
            "Write a Java prime check program",
            "R24 B.Tech attendance rules",
          ];
          const shouldRecordConvContext =
            chit.intentClass === "CAPABILITY" ||
            ((chit.intentClass === "GREETING" || chit.intentClass === "GENERAL_CONVERSATION") &&
              !isInstitutionalDomain(recovered.state.activeContext.domain));
          const chitStateBase: ConversationState = shouldRecordConvContext
            ? {
                ...recovered.state,
                turnCount: recovered.state.turnCount + 1,
                activeContext: {
                  ...createEmptyActiveContextLike(recovered.state.turnCount + 1),
                  domain: "general_conversation",
                  ...(chit.intentClass === "CAPABILITY"
                    ? { generalTopic: "RIVA capabilities" }
                    : recovered.state.activeContext.generalTopic
                      ? { generalTopic: recovered.state.activeContext.generalTopic }
                      : {}),
                },
                conversationHistory: [
                  ...recovered.state.conversationHistory,
                  {
                    turn: recovered.state.turnCount + 1,
                    role: "user" as const,
                    domain: "general_conversation" as const,
                  },
                  {
                    turn: recovered.state.turnCount + 1,
                    role: "assistant" as const,
                    domain: "general_conversation" as const,
                  },
                ].slice(-12),
                lastResultEntities: [],
                pendingClarification: null,
              }
            : recovered.state;
          const chitState = applyStickyLang(chitStateBase);

          logRoutingDecision({
            route: chit.intentClass,
            reason: chit.reason,
            usedContext: false,
            institutionalRetrievalAttempted: false,
            geminiInvoked: false,
            officialSourcesFound: false,
            clarificationRequired: false,
            fallbackOccurred: false,
          });
          const qRes = verifyResponseQuality({
            query: rawUserQuestion,
            answer: chit.answer,
            answerFound: true,
            documentMatched: false,
            status: "ready",
            reason: chit.reason,
            activeContext: chitState.activeContext,
          });
          return respond({
            schemaVersion: "4.1.0",
            ok: true,
            status: "ready",
            query: rawUserQuestion,
            answer: chit.answer,
            answerFound: true,
            documentMatched: false,
            mode: "general",
            reason: chit.reason,
            suppressLinks: true,
            activeContext: chitState.activeContext,
            ...(rl.sessionId
              ? { contextEnvelope: buildSignedEnvelope(chitState, rl.sessionId) }
              : {}),
            qualityChecks: qRes.qualityChecks,
            followUpSuggestions:
              chit.intentClass === "GOODBYE" || chit.intentClass === "THANKS"
                ? []
                : convSuggestions,
            languageMeta,
            aiMeta: {
              usedAi: false,
              provider: "none",
              queryClass: chit.intentClass,
              fallbackReason: "conversational_fast_path",
            },
          });
        }

        // Keep downstream institutional retrieval using `effectiveQuery` (equals `rawUserQuestion`
        // for English/Tenglish; bridged English tokens + preserved codes/digits for Telugu script).
        question = effectiveQuery;

        // 6. R1 Turn Context Resolution + Three-Way Query Router (INSTITUTIONAL | GENERAL | MIXED)
        const baseState = inferGeneralFollowupStateIfStateless(
          recovered.source,
          recovered.state,
          history,
          question,
        );
        const parsed = parseStructuredIntent(question);
        const resolution = resolveTurnContext(baseState, question, parsed);

        // 6a. Website-Assistant Privacy/Credential Safeguard + Faculty/Staff & Site Directory Lookup
        // Runs BEFORE the open-world router so Step 5 teacher/staff details & Step 1 site pages
        // answer deterministically with official website records (0 Gemini quota, never guesses).
        const privacyGuard = checkPrivacyOrCredentialRequest(rawUserQuestion);
        const shouldCheckDirectory =
          Boolean(privacyGuard) ||
          /\b(?:faculty|professors?|profs?|sirs?|madams?|ma'?ams?|mam|teachers?|lecturers?|staffs?|hods?|head\s+of|department\s+heads?|deans?|directors?|principal|supporting\s+staff|programmers?|who\s+teaches|full\s+faculty|all\s+departments?\s+(?:faculty|staff|hods?)|dr\.?\s+[a-z]+|prof\.?\s+[a-z]+|mr\.?\s+[a-z]+|mrs\.?\s+[a-z]+|ms\.?\s+[a-z]+|smt\.?\s+[a-z]+|sri\.?\s+[a-z]+|sitemap|vision\s+and\s+mission|mission\s+and\s+vision|college\s+history|rvrjc\s+history|about\s+nes|nagarjuna\s+education\s+society|founders?\s+of|president'?s?\s+message|executive\s+body|governing\s+body|organizational\s+map|rankings?\s+and\s+recognitions?|research\s+centers?|r\s*&\s*d\s+cell|rvrjc\s+patents?|college\s+patents?)\b/i.test(
            question,
          ) ||
          /\b(?:evaru|cheppu|vivaralu)\b/i.test(rawUserQuestion);

        if (shouldCheckDirectory) {
          const [facultyDir, siteDir] = privacyGuard
            ? [null, null]
            : await Promise.all([
                getFacultyDirectory(request),
                getSiteDirectory(request),
              ]);
          const dirHit =
            privacyGuard ??
            tryAnswerFacultyQuery(question, facultyDir) ??
            tryAnswerSiteDirectoryQuery(question, siteDir);

          if (dirHit) {
            const localizedDirAnswer =
              responseLanguage === "en"
                ? dirHit.answer
                : wrapInstitutionalAnswerInLanguage(dirHit.answer, responseLanguage, {
                    status: dirHit.status,
                  });
            const nextDirState = applyStickyLang(
              commitTurnToState(baseState, {
                question: rawUserQuestion,
                resolution: {
                  ...resolution,
                  effectiveContext: {
                    ...createEmptyActiveContextLike(baseState.turnCount + 1),
                    domain: "institutional_info",
                  },
                  resolvedRegulation: "",
                  resolvedProgramme: "",
                  resolvedDepartment:
                    dirHit.matchedPeople[0]?.departmentCode &&
                    dirHit.matchedPeople[0].departmentCode !== "ADMIN"
                      ? dirHit.matchedPeople[0].departmentCode
                      : "",
                  resolvedCodes: [],
                  topicSwitched: baseState.activeContext.domain !== "institutional_info",
                  preserveActiveContext: false,
                  forceSemesterFollowup: false,
                },
                answer: dirHit.answer,
                answerFound: dirHit.answerFound,
                documentMatched: Boolean(dirHit.sourceUrl),
                status: dirHit.status,
                reason: dirHit.reason,
                pendingClarification: null,
              }),
            );
            const dirFollowUps = dirHit.followUpSuggestions.slice(0, 3);
            const dirProvenance: SourceProvenance[] = dirHit.sourceUrl
              ? [
                  {
                    sourceId: `DIR-${dirHit.reason}`,
                    dataset: "rvrjc_kb",
                    title: dirHit.sourceLabel ?? "Official RVRJC Website",
                    identity: {
                      regulation: "",
                      programme: "",
                      department:
                        dirHit.matchedPeople[0]?.departmentCode ?? "",
                      subjectCode: "",
                      documentType: dirHit.reason,
                    },
                    verificationStatus: "verified_official",
                    sourcePage: dirHit.sourceUrl,
                  },
                ]
              : [];
            return respond({
              schemaVersion: "4.1.0",
              ok: true,
              status: dirHit.status,
              query: rawUserQuestion,
              answer: localizedDirAnswer,
              answerFound: dirHit.answerFound,
              documentMatched: Boolean(dirHit.sourceUrl),
              mode: "rvrjc",
              reason: dirHit.reason,
              confidence: dirHit.answerFound ? 0.96 : 0,
              ...(dirHit.sourceUrl ? { sourceUrl: dirHit.sourceUrl } : {}),
              ...(dirHit.sourceLabel ? { sourceLabel: dirHit.sourceLabel } : {}),
              ...(dirProvenance.length > 0 ? { provenance: dirProvenance } : {}),
              activeContext: nextDirState.activeContext,
              ...(rl.sessionId
                ? { contextEnvelope: buildSignedEnvelope(nextDirState, rl.sessionId) }
                : {}),
              followUpSuggestions: dirFollowUps,
              followUpItems: dirFollowUps.map((s) => ({
                label: localizeSuggestionLabel(s, responseLanguage),
                prompt: s,
              })),
              languageMeta,
              aiMeta: {
                usedAi: false,
                provider: "none",
                queryClass: "INSTITUTIONAL",
                fallbackReason: dirHit.reason,
              },
            });
          }
        }

        const routeDecision = classifyQueryRoute(
          question,
          parsed,
          baseState.activeContext,
          resolution,
        );

        // 6b. GENERAL Educational Path (Gemini Model Gateway — NEVER alters or fabricates official RVRJC records)
        if (routeDecision.queryClass === "GENERAL") {
          const aiHistory = buildGeneralAiHistory(
            history.filter(
              (h) =>
                !(
                  h.role === "user" &&
                  h.text.trim().toLowerCase() === rawUserQuestion.trim().toLowerCase()
                ),
            ),
          );
          const eduRes = await runGeneralEducationalAnswer({
            question: rawUserQuestion,
            history: aiHistory,
            topicHint: routeDecision.generalTopicHint,
            responseLanguage,
          });
          const aiMeta: AskAiMeta = {
            usedAi: eduRes.usedAi,
            provider: eduRes.provider,
            queryClass: "GENERAL",
            ...(eduRes.model ? { model: eduRes.model } : {}),
            latencyMs: eduRes.latencyMs,
            ...(eduRes.errorCode !== "none" ? { errorCode: eduRes.errorCode } : {}),
            ...(eduRes.fallbackReason ? { fallbackReason: eduRes.fallbackReason } : {}),
            ...(eduRes.usage ? { usage: eduRes.usage } : {}),
          };

          const generalReason = eduRes.ok
            ? "general_educational_ai_answered"
            : "general_educational_ai_unavailable";
          // Never conflate a temporary Gemini/provider outage with a missing official RVRJC document!
          const generalStatus = eduRes.ok ? "ready" : "ai_unavailable";
          const nextGeneralDomain =
            routeDecision.reason === "general_conversation_followup"
              ? ("general_conversation" as const)
              : ("general_educational" as const);
          logRoutingDecision({
            route: "GENERAL",
            reason: routeDecision.reason,
            usedContext: Boolean(routeDecision.usedContext) || aiHistory.length > 0,
            institutionalRetrievalAttempted: false,
            geminiInvoked: true,
            officialSourcesFound: false,
            clarificationRequired: false,
            fallbackOccurred: !eduRes.ok,
            errorCode: eduRes.errorCode,
          });
          const generalResolution: TurnResolution = {
            ...resolution,
            effectiveContext: {
              ...createEmptyActiveContextLike(baseState.turnCount + 1),
              domain: nextGeneralDomain,
              ...(routeDecision.generalTopicHint
                ? { generalTopic: routeDecision.generalTopicHint }
                : {}),
            },
            resolvedRegulation: "",
            resolvedProgramme: "",
            resolvedDepartment: "",
            resolvedCodes: [],
            topicSwitched: baseState.activeContext.domain !== nextGeneralDomain,
            preserveActiveContext: false,
            forceSemesterFollowup: false,
          };

          const generalAnswerText = eduRes.ok
            ? eduRes.text
            : (getLocalizedSystemMessage("ai_unavailable", responseLanguage) ?? eduRes.text);
          const nextState = applyStickyLang(
            commitTurnToState(baseState, {
              question: rawUserQuestion,
              resolution: generalResolution,
              answer: generalAnswerText,
              answerFound: eduRes.ok,
              documentMatched: false,
              status: generalStatus,
              reason: generalReason,
              pendingClarification: null,
            }),
          );

          const contract = buildAnswerContract(question, parsed, {});
          const repaired = validateAndRepairResponse({
            question,
            contract,
            answer: generalAnswerText,
            answerFound: eduRes.ok,
            documentMatched: false,
            status: generalStatus,
            reason: generalReason,
            activeContext: nextState.activeContext,
          });
          const nluMeta: AskNluMeta = {
            confidenceLevel: parsed.nluConfidence ?? "high",
            confidenceScore: parsed.nluScore ?? 0.98,
            tenglishDetected: Boolean(parsed.tenglishDetected),
            editsCount: parsed.nluEdits?.length ?? 0,
          };
          const qRes = verifyResponseQuality({
            query: rawUserQuestion,
            answer: repaired.answer,
            answerFound: eduRes.ok,
            documentMatched: false,
            status: generalStatus,
            reason: generalReason,
            activeContext: nextState.activeContext,
            aiMeta,
            intent: parsed.intent,
          });

          return respond({
            schemaVersion: "4.1.0",
            ok: true,
            status: generalStatus,
            query: rawUserQuestion,
            answer: repaired.answer,
            answerFound: eduRes.ok,
            documentMatched: false,
            mode: "general",
            reason: generalReason,
            confidence: eduRes.ok ? 0.9 : 0,
            activeContext: nextState.activeContext,
            ...(rl.sessionId
              ? { contextEnvelope: buildSignedEnvelope(nextState, rl.sessionId) }
              : {}),
            followUpSuggestions: eduRes.ok ? qRes.followUpSuggestions : [],
            followUpItems: eduRes.ok
              ? qRes.followUpSuggestions.map((s) => ({
                  label: localizeSuggestionLabel(s, responseLanguage),
                  prompt: s,
                }))
              : [],
            qualityChecks: qRes.qualityChecks,
            contract,
            validationChecks: repaired.validationChecks,
            suppressLinks: true,
            nluMeta,
            languageMeta,
            aiMeta,
          });
        }

        // 6c. Direct honest abstention for live/real-time queries (0 Gemini calls, no fallback drift)
        if (routeDecision.isLiveDataUnsupported) {
          const liveAns =
            getLocalizedSystemMessage("live_data_abstention", responseLanguage) ??
            "I can't check live or real-time information like weather, live scores, stock prices, or showtimes because I don't have live internet access.\n\n" +
              "I can help with RVRJC official info (syllabi, regulations, calendars, notices, fees) or general learning, coding, math, science, and placement prep.";
          logRoutingDecision({
            route: "INSTITUTIONAL",
            reason: routeDecision.reason,
            usedContext: false,
            institutionalRetrievalAttempted: false,
            geminiInvoked: false,
            officialSourcesFound: false,
            clarificationRequired: false,
            fallbackOccurred: false,
          });
          const qRes = verifyResponseQuality({
            query: question,
            answer: liveAns,
            answerFound: false,
            documentMatched: false,
            status: "no_matching_document",
            reason: "out_of_domain_abstention",
            activeContext: baseState.activeContext,
          });
          return respond({
            schemaVersion: "4.1.0",
            ok: true,
            status: "no_matching_document",
            query: question,
            answer: liveAns,
            answerFound: false,
            documentMatched: false,
            mode: "rvrjc",
            reason: "out_of_domain_abstention",
            confidence: 0,
            activeContext: baseState.activeContext,
            ...(rl.sessionId
              ? { contextEnvelope: buildSignedEnvelope(baseState, rl.sessionId) }
              : {}),
            qualityChecks: qRes.qualityChecks,
            followUpSuggestions: qRes.followUpSuggestions,
            aiMeta: {
              usedAi: false,
              provider: "none",
              queryClass: "INSTITUTIONAL",
              fallbackReason: "live_data_out_of_domain_abstention",
            },
          });
        }

        // 7. R5 Compound Multi-Part Question Dispatch (only for distinct independent institutional intents)
        const canCheckCompound =
          routeDecision.queryClass === "INSTITUTIONAL" &&
          !isCorpusWideSyllabusQuery(normalizeStudentQuery(question).normalized) &&
          resolution.kind !== "reset" &&
          resolution.kind !== "out_of_domain" &&
          resolution.kind !== "source_attribution_no_doc" &&
          resolution.kind !== "ordinal_resolved" &&
          resolution.kind !== "ordinal_empty_list" &&
          resolution.kind !== "ordinal_out_of_range" &&
          resolution.kind !== "pronoun_singular_resolved" &&
          resolution.kind !== "pronoun_plural_resolved" &&
          resolution.kind !== "pronoun_no_antecedent" &&
          resolution.kind !== "clarification_resolved";

        const compoundSplit = canCheckCompound
          ? splitCompoundQuestion(question)
          : { isCompound: false, parts: [question], reason: "skipped_contextual_turn" };

        if (compoundSplit.isCompound && compoundSplit.parts.length >= 2) {
          const partResults: Array<{ part: string; out: DispatchOutcome }> = [];
          for (const part of compoundSplit.parts.slice(0, 3)) {
            const subParsed = parseStructuredIntent(part);
            const subRes = resolveTurnContext(
              createEmptyConversationState(rl.sessionId ?? ""),
              part,
              subParsed,
            );
            const out = await dispatchSingleTurn(request, part, [], subRes);
            partResults.push({ part, out });
          }

          const sections = partResults.map(
            ({ part, out }, idx) =>
              `${idx + 1}. ${part}\n${String(out.payload["answer"] ?? "").trim()}`,
          );
          const mergedAnswer = sections.join("\n\n");
          const allProvenance = dedupeProvenance(partResults.flatMap((r) => r.out.provenance));
          const allConflicts = dedupeConflicts(partResults.flatMap((r) => r.out.conflicts));
          const allEntities = partResults.flatMap((r) => r.out.entities).slice(0, 25);
          const anyFound = partResults.some((r) => Boolean(r.out.payload["answerFound"]));
          const anyMatched = partResults.some((r) => Boolean(r.out.payload["documentMatched"]));
          const primaryPart =
            partResults.find((r) => Boolean(r.out.payload["documentMatched"])) ??
            partResults.find((r) => Boolean(r.out.payload["sourceUrl"])) ??
            partResults[0];
          const primaryPayload = primaryPart?.out.payload ?? {};

          const compoundOutcome: Record<string, unknown> = {
            schemaVersion: "4.1.0",
            ok: true,
            status: anyMatched || anyFound ? "ready" : "no_matching_document",
            query: question,
            answer: mergedAnswer,
            answerFound: anyFound,
            documentMatched: anyMatched,
            mode: "rvrjc",
            ...(typeof primaryPayload["sourceLabel"] === "string"
              ? { sourceLabel: primaryPayload["sourceLabel"] }
              : {}),
            ...(typeof primaryPayload["sourceUrl"] === "string"
              ? { sourceUrl: primaryPayload["sourceUrl"] }
              : {}),
            ...(typeof primaryPayload["pdfUrl"] === "string"
              ? { pdfUrl: primaryPayload["pdfUrl"] }
              : {}),
            ...(primaryPayload["source"] ? { source: primaryPayload["source"] } : {}),
            reason: "compound_multi_part_resolved",
            confidence: anyFound ? 0.92 : 0,
            ...(allProvenance.length > 0 ? { provenance: allProvenance } : {}),
            ...(allConflicts.length > 0 ? { conflicts: allConflicts } : {}),
          };

          const committedCompound: ConversationState = {
            ...commitTurnToState(recovered.state, {
              question,
              resolution,
              answer: mergedAnswer,
              answerFound: anyFound,
              documentMatched: anyMatched,
              status: String(compoundOutcome["status"]),
              reason: "compound_multi_part_resolved",
              entities: allEntities,
            }),
          };

          const qRes = verifyResponseQuality({
            query: question,
            answer: mergedAnswer,
            answerFound: anyFound,
            documentMatched: anyMatched,
            status: String(compoundOutcome["status"]),
            reason: "compound_multi_part_resolved",
            activeContext: committedCompound.activeContext,
            provenance: allProvenance,
            sourceUrl:
              typeof compoundOutcome["sourceUrl"] === "string"
                ? compoundOutcome["sourceUrl"]
                : undefined,
            pdfUrl:
              typeof compoundOutcome["pdfUrl"] === "string" ? compoundOutcome["pdfUrl"] : undefined,
            aiMeta: { usedAi: false, provider: "none", fallbackReason: "compound_deterministic" },
            compoundPartsCovered: partResults.length,
            intent: parsed.intent,
            resultEntities: committedCompound.lastResultEntities,
          });

          return respond({
            ...compoundOutcome,
            activeContext: committedCompound.activeContext,
            ...(rl.sessionId
              ? { contextEnvelope: buildSignedEnvelope(committedCompound, rl.sessionId) }
              : {}),
            followUpSuggestions: qRes.followUpSuggestions,
            qualityChecks: qRes.qualityChecks,
            aiMeta: {
              usedAi: false,
              provider: "none",
              fallbackReason: "compound_deterministic",
            },
          });
        }

        // 8. Standard Single-Turn Deterministic Institutional Dispatch
        //    (Also runs FIRST for MIXED queries so official data is always retrieved before Gemini.)
        const outcome = await dispatchSingleTurn(request, question, history, resolution);
        const payload = outcome.payload;
        let finalAnswer = String(payload["answer"] ?? "");

        const preContract = buildAnswerContract(question, parsed, {
          regulation: resolution.resolvedRegulation,
          programme: resolution.resolvedProgramme,
          department: resolution.resolvedDepartment,
          ...(resolution.resolvedSemesterNumber !== undefined
            ? { semester: resolution.resolvedSemesterNumber }
            : {}),
          subjectCodes: resolution.resolvedCodes.map((c) => c.raw),
        });

        // 9. Controlled AI Layer:
        //    - MIXED: Retrieve official record FIRST; if verified & found, append clearly separated
        //      Gemini educational commentary while preserving the official text verbatim.
        //      If retrieval failed, NEVER ask Gemini to guess college-specific info.
        //    - INSTITUTIONAL: Strictly deterministic by default (Deployment.7 protection).
        //      Optional rewrite runs ONLY when RIVA_AI_INSTITUTIONAL_SYNTHESIS === "true".
        const aiCfg = getAiConfig();
        let aiMeta: AskAiMeta = {
          usedAi: false,
          provider: "none",
          queryClass:
            routeDecision.queryClass === "MIXED"
              ? "MIXED"
              : payload["status"] === "clarification_needed"
                ? "CLARIFICATION_REQUIRED"
                : "INSTITUTIONAL",
          fallbackReason: aiCfg.enabled ? "deterministic_institutional" : "provider_disabled",
        };
        let mixedReasonOverride: string | undefined;

        if (routeDecision.queryClass === "MIXED") {
          const retrievalSucceeded =
            Boolean(payload["answerFound"]) &&
            payload["status"] !== "clarification_needed" &&
            payload["status"] !== "no_matching_document";

          const isUnpublishedFutureYear =
            finalAnswer.startsWith("Note: Official ") && finalAnswer.includes("not yet published");

          if (!retrievalSucceeded) {
            aiMeta = {
              usedAi: false,
              provider: aiCfg.provider,
              queryClass: "MIXED",
              ...(aiCfg.model ? { model: aiCfg.model } : {}),
              fallbackReason: "institutional_retrieval_failed_no_ai_guess",
            };
          } else if (isUnpublishedFutureYear) {
            aiMeta = {
              usedAi: false,
              provider: aiCfg.provider,
              queryClass: "MIXED",
              ...(aiCfg.model ? { model: aiCfg.model } : {}),
              fallbackReason: "future_year_unavailable_no_ai_guess",
            };
          } else if (isStrictDeterministicProjection(preContract) || routeDecision.skipAiOverlay) {
            aiMeta = {
              usedAi: false,
              provider: aiCfg.provider,
              queryClass: "MIXED",
              ...(aiCfg.model ? { model: aiCfg.model } : {}),
              fallbackReason: "format_projection_preserved",
            };
          } else if (!aiCfg.enabled) {
            aiMeta = {
              usedAi: false,
              provider: aiCfg.provider,
              queryClass: "MIXED",
              fallbackReason: aiCfg.provider === "none" ? "provider_disabled" : "missing_api_key",
            };
          } else {
            const mixedEvidence: GroundedEvidence[] =
              outcome.aiEvidence && outcome.aiEvidence.length > 0
                ? outcome.aiEvidence
                : outcome.provenance.map((p) => ({
                    sourceId: p.sourceId,
                    title: p.title,
                    text: finalAnswer.slice(0, 1200),
                    regulation: p.identity.regulation,
                    programme: p.identity.programme,
                    department: p.identity.department,
                    subjectCode: p.identity.subjectCode,
                    clauseRef: p.clauseRef,
                    pageRef: p.pageRef,
                    url: p.pdfUrl ?? p.sourcePage,
                  }));

            const mixedRes = await runMixedGroundedExplanation({
              question: rawUserQuestion,
              officialText: finalAnswer,
              evidence: mixedEvidence,
              responseLanguage,
            });
            finalAnswer = mixedRes.text;
            payload["answer"] = finalAnswer;
            aiMeta = {
              usedAi: mixedRes.usedAi,
              provider: mixedRes.provider,
              queryClass: "MIXED",
              ...(mixedRes.model ? { model: mixedRes.model } : {}),
              latencyMs: mixedRes.latencyMs,
              ...(mixedRes.errorCode !== "none" ? { errorCode: mixedRes.errorCode } : {}),
              ...(mixedRes.fallbackReason ? { fallbackReason: mixedRes.fallbackReason } : {}),
              ...(mixedRes.usage ? { usage: mixedRes.usage } : {}),
            };
            if (mixedRes.usedAi) {
              mixedReasonOverride = `mixed_grounded_ai_explanation:${String(payload["reason"] ?? "")}`;
            }
          }
        } else if (
          shouldRunInstitutionalAiSynthesis() &&
          outcome.allowAiSynthesis &&
          outcome.aiEvidence &&
          outcome.aiEvidence.length > 0
        ) {
          const synth = await runControlledAiSynthesis({
            question,
            deterministicDraft: finalAnswer,
            evidence: outcome.aiEvidence,
          });
          finalAnswer = synth.text;
          aiMeta = {
            usedAi: synth.usedAi,
            provider: synth.provider,
            queryClass: "INSTITUTIONAL",
            ...(synth.model ? { model: synth.model } : {}),
            ...(synth.latencyMs !== undefined ? { latencyMs: synth.latencyMs } : {}),
            ...(synth.errorCode ? { errorCode: synth.errorCode } : {}),
            ...(synth.fallbackReason ? { fallbackReason: synth.fallbackReason } : {}),
            ...(synth.usage ? { usage: synth.usage } : {}),
          };
          payload["answer"] = finalAnswer;
        }

        // 10. Commit Turn to Structured State & Sign <= 8 KB Context Envelope
        const sourceForCommit =
          payload["source"] && typeof payload["source"] === "object"
            ? (payload["source"] as {
                id: string;
                title: string;
                category: string;
                documentType: string;
                department: string;
                regulation: string;
                subjectCode: string;
                pdfUrl: string;
                sourcePage: string;
              })
            : undefined;

        const nextState = commitTurnToState(baseState, {
          question,
          resolution,
          answer: finalAnswer,
          answerFound: Boolean(payload["answerFound"]),
          documentMatched: Boolean(payload["documentMatched"]),
          status: String(payload["status"] ?? "no_matching_document"),
          reason: String(payload["reason"] ?? ""),
          ...(typeof payload["clarification"] === "string"
            ? { clarification: payload["clarification"] }
            : {}),
          ...(outcome.entities.length > 0 ? { entities: outcome.entities } : {}),
          ...(sourceForCommit ? { source: sourceForCommit } : {}),
          ...(outcome.unitExplained ? { unitExplained: outcome.unitExplained } : {}),
          ...(outcome.clauseCited ? { clauseCited: outcome.clauseCited } : {}),
          ...(outcome.pendingClarification !== undefined
            ? { pendingClarification: outcome.pendingClarification }
            : {}),
        });

        // 11. Final Repair.6 Central Answer Contract Validation & Deterministic Repair
        const statsForFresh = await getStats(request).catch(() => null);
        const datasetVerifiedDate = statsForFresh?.generated_at_utc
          ? statsForFresh.generated_at_utc.slice(0, 10)
          : undefined;
        const contract = preContract;
        const repairReason = mixedReasonOverride ?? String(payload["reason"] ?? "");
        const repaired = validateAndRepairResponse({
          question,
          contract,
          answer: finalAnswer,
          answerFound: Boolean(payload["answerFound"]),
          documentMatched: Boolean(payload["documentMatched"]),
          status: String(payload["status"] ?? ""),
          reason: repairReason,
          sourceUrl: typeof payload["sourceUrl"] === "string" ? payload["sourceUrl"] : undefined,
          pdfUrl: typeof payload["pdfUrl"] === "string" ? payload["pdfUrl"] : undefined,
          provenance: outcome.provenance,
          entities: nextState.lastResultEntities,
          activeContext: nextState.activeContext,
        });
        const verifiedProv = repaired.provenance?.map((p) => ({
          ...p,
          ...(datasetVerifiedDate ? { lastVerifiedDate: datasetVerifiedDate } : {}),
          documentVersion: "kb_v4",
        }));
        const firstPubDate =
          (sourceForCommit as { publicationDate?: string } | undefined)?.publicationDate ||
          verifiedProv?.find((p) => p.publicationDate)?.publicationDate ||
          undefined;
        const firstAcadYear = verifiedProv?.find((p) => p.academicYear)?.academicYear || undefined;
        const freshness: AskFreshnessMeta = {
          kbVersion: "kb_v4",
          ...(datasetVerifiedDate ? { datasetVerifiedDate } : {}),
          ...(firstPubDate ? { publicationDate: firstPubDate } : {}),
          ...(firstAcadYear ? { academicYear: firstAcadYear } : {}),
          ...(nextState.activeContext.regulation
            ? { regulation: nextState.activeContext.regulation }
            : {}),
        };
        const nluMeta: AskNluMeta = {
          confidenceLevel: parsed.nluConfidence ?? "high",
          confidenceScore: parsed.nluScore ?? 0.98,
          tenglishDetected: Boolean(parsed.tenglishDetected),
          editsCount: parsed.nluEdits?.length ?? 0,
        };

        // 12. R5/AI-V3 Quality Verification Gate & Dynamic Same-Semester Suggestions
        let sameSemesterSubjects:
          | Array<{ code: string; title: string; reg: string; dept: string; sem: number }>
          | undefined;
        let availableUnits: string[] | undefined;
        if (nextState.activeContext.domain === "subject" && nextState.activeContext.subjectCode) {
          const sReg = sourceForCommit?.regulation || nextState.activeContext.regulation;
          const sCode = sourceForCommit?.subjectCode || nextState.activeContext.subjectCode;
          const sDept =
            sourceForCommit?.department && sourceForCommit.department !== "INSTITUTIONAL"
              ? sourceForCommit.department
              : nextState.activeContext.department;
          const sProg = nextState.activeContext.programme || "BTECH";
          if (sReg && sCode) {
            const matchedSyllabi = await getStructuredSyllabiByRegCode(request, sReg, sCode).catch(
              () => [],
            );
            const bestSyl =
              matchedSyllabi.find((x) => !sDept || x.dept.toUpperCase() === sDept.toUpperCase()) ??
              matchedSyllabi[0];
            if (bestSyl?.units && bestSyl.units.length > 0) {
              availableUnits = bestSyl.units.map((u) => u.unit);
            }
            const verifiedSem =
              nextState.activeContext.semesterNumber ??
              (bestSyl?.sem ? Number.parseInt(bestSyl.sem, 10) : undefined);
            if (verifiedSem && Number.isInteger(verifiedSem) && sDept && sDept !== "INSTITUTIONAL") {
              const sibRows = await getSemesterCoursesByKey(
                request,
                sReg,
                sProg,
                sDept,
                verifiedSem,
              ).catch(() => []);
              if (sibRows.length > 0) {
                if (nextState.activeContext.semesterNumber === undefined) {
                  nextState.activeContext.semesterNumber = verifiedSem;
                }
                sameSemesterSubjects = sibRows
                  .filter((r) => Boolean(r.code && r.title))
                  .map((r) => ({
                    code: r.code,
                    title: r.title,
                    reg: r.reg,
                    dept: r.dept,
                    sem: r.sem,
                  }));
              }
            }
          }
        }

        const qRes = verifyResponseQuality({
          query: question,
          answer: repaired.answer,
          answerFound: Boolean(payload["answerFound"]),
          documentMatched: Boolean(payload["documentMatched"]),
          status: String(payload["status"] ?? ""),
          reason: String(payload["reason"] ?? ""),
          activeContext: nextState.activeContext,
          provenance: verifiedProv,
          sourceUrl: repaired.sourceUrl,
          pdfUrl: repaired.pdfUrl,
          source: sourceForCommit as StrictRetrievalResult["source"],
          aiMeta,
          intent: parsed.intent,
          resultEntities: nextState.lastResultEntities,
          ...(sameSemesterSubjects ? { sameSemesterSubjects } : {}),
          ...(availableUnits ? { availableUnits } : {}),
        });

        const localizedAnswer =
          responseLanguage === "en"
            ? repaired.answer
            : wrapInstitutionalAnswerInLanguage(repaired.answer, responseLanguage, {
                status: String(payload["status"] ?? ""),
                regulation:
                  sourceForCommit?.regulation || nextState.activeContext.regulation || undefined,
                subjectCode:
                  sourceForCommit?.subjectCode || nextState.activeContext.subjectCode || undefined,
                department:
                  sourceForCommit?.department || nextState.activeContext.department || undefined,
                unit: outcome.unitExplained || nextState.activeContext.lastUnit || undefined,
              });
        const finalPayload: Record<string, unknown> = {
          ...payload,
          query: rawUserQuestion,
          answer: localizedAnswer,
        };
        if (repaired.suppressLinks) {
          delete finalPayload["sourceUrl"];
          delete finalPayload["pdfUrl"];
        } else {
          if (repaired.sourceUrl) finalPayload["sourceUrl"] = repaired.sourceUrl;
          if (repaired.pdfUrl) finalPayload["pdfUrl"] = repaired.pdfUrl;
        }

        const finalStateWithLang = applyStickyLang(nextState);

        logRoutingDecision({
          route: aiMeta.queryClass ?? routeDecision.queryClass,
          reason: routeDecision.reason,
          usedContext: Boolean(routeDecision.usedContext),
          institutionalRetrievalAttempted: true,
          geminiInvoked: Boolean(
            aiMeta.usedAi || (aiMeta.errorCode && aiMeta.errorCode !== "none"),
          ),
          officialSourcesFound: Boolean(payload["documentMatched"] || payload["answerFound"]),
          clarificationRequired: payload["status"] === "clarification_needed",
          fallbackOccurred: Boolean(aiMeta.errorCode && aiMeta.errorCode !== "none"),
          errorCode: aiMeta.errorCode,
        });

        const finalSuggestions = repaired.suppressLinks ? [] : qRes.followUpSuggestions;
        const finalFollowUpItems = finalSuggestions.map((s) => ({
          label: localizeSuggestionLabel(s, responseLanguage),
          prompt: s,
        }));

        return respond({
          ...finalPayload,
          activeContext: finalStateWithLang.activeContext,
          ...(rl.sessionId
            ? { contextEnvelope: buildSignedEnvelope(finalStateWithLang, rl.sessionId) }
            : {}),
          ...(verifiedProv && verifiedProv.length > 0 ? { provenance: verifiedProv } : {}),
          ...(outcome.conflicts.length > 0 ? { conflicts: outcome.conflicts } : {}),
          followUpSuggestions: finalSuggestions,
          followUpItems: finalFollowUpItems,
          qualityChecks: qRes.qualityChecks,
          contract,
          validationChecks: repaired.validationChecks,
          suppressLinks: repaired.suppressLinks,
          freshness,
          nluMeta,
          languageMeta,
          aiMeta,
        });
      },
    },
  },
});
