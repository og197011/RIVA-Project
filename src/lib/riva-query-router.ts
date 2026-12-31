/**
 * RIVA Three-Way Query Router (AI Prototype)
 *
 * Routes each sanitized student query into one of three classes while preserving
 * Deployment.7's deterministic institutional retrieval engine as the sole authority
 * for college-specific records:
 *
 *   - "INSTITUTIONAL": Official RVRJC syllabi, regulations, calendars, exam timetables,
 *     notices, fees, contacts, calculators, repository stats, strict follow-ups, and
 *     non-educational out-of-domain queries (safe abstention). Never calls Gemini to
 *     invent or replace institutional records.
 *   - "GENERAL": General educational, CS, programming, debugging, math, engineering,
 *     AI/ML, science, career/placement-prep, and student-productivity questions (plus
 *     safe follow-ups inside an active general educational thread).
 *   - "MIXED": Requests combining an institutional reference (regulation, subject code,
 *     syllabus, clause, exam prep using syllabus) with a conceptual/simplification/study
 *     explanation overlay. Must run deterministic institutional retrieval FIRST and pass
 *     only verified retrieved data to Gemini as source-of-truth context.
 *
 * Note: Routing checks run primarily on the RAW sanitized query (before aggressive
 * institutional fuzzy-typo rewriting in `riva-nlu-normalize.ts`) so educational terms
 * like "Fourier transform", "object detection", "voltage regulator", "active recall
 * retention", or "recruiters notice" are never misrouted as "transport", "detention",
 * "regulation", or "notice".
 */

import type { ActiveContext, TurnResolution } from "./riva-context";
import type { ParsedIntent } from "./riva-intent-v4";
import { normalizeStudentQuery } from "./riva-nlu-normalize";
import { extractAllRegulations, extractSubjectCodes } from "./riva-retrieval";
import { detectSubjectAliasMention } from "./riva-subject-aliases";

export type QueryRouteClass = "INSTITUTIONAL" | "GENERAL" | "MIXED";

export type QueryRouteDecision = {
  queryClass: QueryRouteClass;
  reason: string;
  confidence: "high" | "medium";
  generalTopicHint?: string | undefined;
  skipAiOverlay?: boolean | undefined;
};

// Real-time / non-educational queries that must remain on RIVA's honest out-of-domain abstention.
const NON_EDUCATIONAL_OOD_RE =
  /\b(weather|forecast|temperature|rain|humidity|cricket\s+score|live\s+score|stock\s+price|share\s+price|bitcoin|crypto|movie\s+showtime|recipe|flight\s+status|horoscope|pm\s+of\s+india|president\s+of\s+usa)\b/i;

// Explicit institutional / RVRJC anchors that forbid routing to pure GENERAL.
// Guard "principal" so "principal component analysis" / "principal stress" stays educational.
const EXPLICIT_INSTITUTIONAL_ANCHOR_RE =
  /\b(rvrjc(?:ce)?|rvr\s*(?:&\s*jc)?|chowdavaram|guntur|tuition\s+fee|category[\s-]*[ab]|convener\s+quota|management\s+quota|hostel|mess\s+fee|bus\s+(?:fee|route|routes|pass)|transport\s+fee|eapcet|ecet|icet|pgecet|attendance(?:\s+rule|\s+shortage)?|condonation|detention|detained|readmission|supplementary\s+(?:exam|rule|fee)|revaluation|hall\s+ticket|malpractice|lateral[\s-]*entry|honou?rs?\s+degree|minor\s+degree|academic\s+calendar|exam(?:ination)?\s+time\s*table|time\s*table|circulars?|notifications?|jvd|vidya\s+deevena|fee\s+reimbursement|moodle|erp\s+portal|controller\s+of\s+examinations|exam\s+(?:cell|branch)|vice[\s-]*principal|dean|hod)\b|\bprincipal\b(?!\s+(?:component|components|axis|axes|stress|stresses|strain|quantum|value|values|diagonal|ideal|bundle|root))/i;

// Explicit institutional record requests (must stay INSTITUTIONAL or MIXED, never pure GENERAL).
const INSTITUTIONAL_DOC_REQUEST_RE =
  /\b(official\s+(?:pdf|document|clause|rule|regulation|notice|calendar|syllabus|circular|website|portal|record|link)|regulation(?:s|\s+booklet)?|clause(?:\s+\d+)?|syllabus|syllabi|curriculum|course\s+outcomes?|course\s+objectives?|text\s*books?\s+(?:of|for)|list\s+of\s+experiments|lab\s+experiments?|l\s*[-/]\s*t\s*[-/]\s*p|\bltp\b|credit\s+load|credits?\s+(?:of|for|required|are)|how\s+many\s+(?:credits?|periods?|pdfs?|documents?|notices?)|passing\s+marks?|minimum\s+credits?|promotion\s+rules?|grading\s+system|sgpa|cgpa|cie\s+marks?|see\s+marks?|internal\s+marks?|external\s+marks?|semester\s+\d|sem\s+\d|\b[1-8](?:st|nd|rd|th)\s+sem(?:ester)?\b|\bunit[\s-]*(?:i|ii|iii|iv|v|vi|[1-9]\d?)\b|\battended\s+\d+\s*(?:classes?|out\s+of))/i;

// Explicit notice queries (distinguished from verb phrase "recruiters notice").
const EXPLICIT_NOTICE_QUERY_RE =
  /\b(latest|recent|new|official|exam(?:ination)?|rvrjc|college|fee|semester)\s+(?:[a-z0-9.\s]{0,20})?(?:notices?|circulars?|notifications?|announcements?)\b|\bshow\s+(?:me\s+)?(?:the\s+)?notices?\b|\bnotices?\s+(?:list|board|tab|page)\b|\bcirculars?\b|\bnotifications?\b/i;

// College-specific placement queries (facts/stats/recruiters) vs general career/placement preparation.
const INSTITUTIONAL_PLACEMENT_RE =
  /\b(rvrjc|rvr|our\s+college|this\s+college|highest\s+package|average\s+package|lowest\s+package|placement\s+(?:stats|statistics|record|report|drives?|cell|officer|percentage|data|details|history)|top\s+recruiters?|companies?\s+visited|which\s+companies\s+visit|t\s*&\s*p\s+cell|training\s+and\s+placement\s+cell|campus\s+drives?)\b/i;

const CAREER_PREP_RE =
  /\b(how\s+(?:should|can|do|to)\s+(?:i|we|students?)\s+prepare\s+for|prepare\s+for\s+(?:campus\s+|core\s+[a-z\s]{0,25})?placements?|placement\s+prep(?:aration)?|interview\s+(?:prep(?:aration)?|tips|questions?|rounds?)|coding\s+interview|technical\s+interview|hr\s+interview|managerial\s+interview|behavioral\s+interview|embedded\s+systems\s+interviews?|product[\s-]*based\s+vs\s+service[\s-]*based|interviewer|mock\s+interviews?|resume\s+(?:tips|writing|building|format|review)|fresher\s+resume|cv\s+(?:tips|writing)|cover\s+letter|aptitude\s+(?:prep(?:aration)?|tips|topics?|tests?)|group\s+discussion|\bgd\s+tips\b|dsa\s+roadmap|career\s+(?:advice|guidance|path|roadmap|options?)|internship\s+(?:prep(?:aration)?|tips|guide|roadmap|offers?)|get\s+an\s+internship|linkedin\s+profile|github\s+portfolio|competitive\s+programming|system\s+design\s+prep|leetcode|final[\s-]*year\s+project|what\s+projects\s+stand\s+out|networking\s+with\s+(?:engineers|alumni|professionals)|cybersecurity\s+entry[\s-]*level|how\s+to\s+get\s+(?:a\s+job|placed|an\s+internship)|soft\s+skills?|communication\s+skills?|public\s+speaking|fresher\s+job\s+offer)\b/i;

// Conceptual explanation / simplification / study-help overlay signals (used for MIXED and GENERAL).
const MIXED_OVERLAY_RE =
  /(?:\b(?:in\s+(?:simple|simpler|easy|plain|beginner[\s-]*friendly)\s+(?:language|terms|words|english)|easier\s+(?:language|terms|words|to\s+understand)|simply\s+explain|step[\s-]*by[\s-]*step|explain\s+(?:it\s+|this\s+|that\s+)?(?:in\s+simple|simply|with\s+(?:an?\s+)?examples?|for\s+beginners?|step[\s-]*by[\s-]*step)|eli5|help\s+me\s+(?:prepare|understand|study|learn|revise)|how\s+(?:should|can|do)\s+i\s+(?:study|prepare|learn|approach|revise)|study\s+(?:plan|tips|guide|strategy|notes)|exam\s+(?:prep(?:aration)?|tips|strategy)|teach\s+me|break\s+(?:it\s+|this\s+|that\s+|down\s+)?down|meaning\s+of\s+(?:this|that)\s+clause|summarize\s+and\s+explain|with\s+(?:real[\s-]*world\s+)?examples?)\b|(?<!not\s)\bsimply[.?!]*$)/i;

// Strict deterministic projection requests that must NOT receive extra AI commentary.
const STRICT_PROJECTION_RE =
  /\b(only\s+(?:the\s+)?(?:pdf|pdfs|links?|urls?|codes?|names?|titles?|dates?|headings?|main\s+headings?|sub[\s-]?topics?|credits?|periods?|l\s*[/-]\s*t\s*[/-]\s*p|ltp)|(?:pdf|links?|urls?|names?|titles?|dates?|headings?|sub[\s-]?topics?)\s+only|without\s+(?:explanation|examples?|credits?|ltp|links?|pdf)|table\s+format|in\s+(?:a\s+)?table|as\s+(?:a\s+)?table|links?\s+only|dates?\s+only)\b/i;

// Broad general educational & engineering domain indicators.
const GENERAL_EDUCATIONAL_CUE_RE =
  /\b(recursion|recursive|iteration|binary\s+search|linear\s+search|sorting\s+algorithm|bubble\s+sort|merge\s+sort|quick\s+sort|heap\s+sort|insertion\s+sort|selection\s+sort|linked\s+list|stack\s+data\s+structure|stacks?\s+and\s+queues?|queue\s+data\s+structure|hash\s*(?:map|table)|binary\s+tree|bst|avl\s+tree|b[\s-]*tree|graph\s+(?:theory|algorithm|algorithms|traversal|data\s+structure|coloring)|bfs|dfs|dijkstra|bellman[\s-]*ford|floyd[\s-]*warshall|dynamic\s+programming|greedy\s+algorithm|backtracking|divide\s+and\s+conquer|time\s+complexity|space\s+complexity|big[\s-]*o|np[\s-]*complete|turing\s+machine|automata|finite\s+automata|dfa|nfa|context[\s-]*free\s+grammar|parser|compiler|interpreter|lexical\s+analysis|abstract\s+syntax\s+tree|syntax\s+tree|normaliz(?:ation|e)|1nf|2nf|3nf|bcnf|4nf|5nf|functional\s+dependency|acid\s+properties?|database\s+transaction|concurrency\s+control|sql|nosql|primary\s+key|foreign\s+key|sql\s+joins?|(?:inner|left|right|full|outer)\s+join|database\s+indexing|deadlock(?:s)?|semaphore(?:s)?|mutex|critical\s+section|cpu\s+scheduling|scheduling\s+algorithm|round\s+robin|paging|virtual\s+memory|thrashing|process\s+(?:vs\.?|and)\s+(?:a\s+)?thread|multithreading|operating[\s-]*system|kernel|system\s+call|tcp|udp|http\s+vs\s+https|https?\s+protocol|dns|dhcp|osi\s+model|ip\s+address|subnetting|network\s+routing|ip\s+routing|congestion\s+control|rest\s+api|graphql|websocket|microservices|docker|kubernetes|git\s+(?:branch|merge|rebase|commit|workflow)|object[\s-]*oriented|oop|polymorphism|inheritance|encapsulation|abstraction|design\s+pattern|solid\s+principles?|unit\s+testing|debugging|memory\s+leak|race\s+condition|null\s+pointer|exception\s+handling|pointer(?:s)?|garbage\s+collection|pass\s+by\s+(?:value|reference)|closure(?:s)?|async\s*\/?\s*await|multiplexer|flip[\s-]*flop|logic\s+gate|boolean\s+algebra|k[\s-]*map|karnaugh|instruction\s+pipeline|ci\/cd\s+pipeline|cache\s+memory|cpu\s+architecture|von\s+neumann|risc|cisc|cpu\s+register|hardware\s+register|interrupt\s+handling|dbms|rdbms|data\s+structure|algorithm|cap\s+theorem|consistent\s+hashing)\b/i;

const PROGRAMMING_REQUEST_RE =
  /\b(write\s+(?:a\s+|an\s+)?(?:[a-z+#]+\s+)?(?:program|code|function|method|class|script|algorithm|query|snippet)|implement\s+(?:a\s+|an\s+)?|code\s+(?:for|to|in|example|snippet)|debug\s+(?:this|my|a)?|fix\s+(?:this|my|the)\s+(?:code|bug|error|program)|syntax\s+error|runtime\s+error|compile\s+error|python|java|javascript|typescript|c\+\+|golang|rust|kotlin|swift|html|css|react|node\.?js|flask|django|spring\s+boot|sql\s+query|regex|regular\s+expression|pseudocode|dry\s+run|flowchart|hello\s+world|fibonacci|factorial|palindrome|prime\s+(?:number|factors?)|number\s+is\s+prime|armstrong|reverse\s+(?:a\s+)?(?:string|list|array|linked\s+list)|bubble\s+sort|binary\s+search|matrix\s+multiplication|file\s+handling|inheritance\s+example|interface\s+vs\s+abstract|arraylist|hashmap|vector|pointer|struct|malloc|calloc|lambda\s+function|list\s+comprehension|recursion\s+in)\b/i;

const MATH_STATS_RE =
  /\b(calculus|derivative|differentiation|integration|integral|differential\s+equation|laplace\s+transform|fourier\s+transform|z[\s-]*transform|taylor\s+series|maclaurin|eigenvalue|eigenvector|matrix|determinant|linear\s+algebra|vector\s+space|rank\s+of\s+a\s+matrix|probability|bayes\s+theorem|conditional\s+probability|random\s+variable|normal\s+distribution|binomial\s+distribution|poisson\s+distribution|variance|standard\s+deviation|covariance|correlation|hypothesis\s+testing|p[\s-]*value|z[\s-]*test|t[\s-]*test|chi[\s-]*square|anova|regression\s+analysis|discrete\s+math|graph\s+theory|pigeonhole|recurrence\s+relations?|master\s+theorem|equivalence\s+relations?|partial\s+orders?|combinatorics|permutation|combination|modular\s+arithmetic|prime\s+factorization|gcd|lcm|trigonometry|logarithm|quadratic\s+equation|polynomial|statistics|mean,?\s+median,?\s+(?:and\s+)?mode|central\s+limit\s+theorem|confidence\s+interval|interpolation|numerical\s+method|newton[\s-]*raphson|simpson|trapezoidal|solve\s+(?:for|the\s+equation)|prove\s+that|derive\s+the)\b/i;

const ENGINEERING_SCIENCE_RE =
  /\b(thermodynamics|entropy|enthalpy|carnot|fluid\s+mechanics|bernoulli|reynolds\s+number|heat\s+transfer|conduction|convection|radiation|mechanics\s+of\s+solids|stress\s+and\s+strain|bending\s+moment|shear\s+force|young'?s\s+modulus|ohm'?s\s+law|kirchhoff|thevenin|norton|op[\s-]*amp|diode|zener\s+diode|transistor|mosfet|bjt|amplifier|transformer|induction\s+motor|synchronous\s+motor|control\s+system|pid\s+controller|bode\s+plot|nyquist|signal\s+processing|modulation|antenna|semiconductor|superconduct(?:or|ivity)|newton'?s\s+(?:first|second|third|laws?)|conservation\s+of\s+(?:energy|momentum)|quantum\s+mechanics|wave[\s-]*particle|special\s+relativity|general\s+relativity|relativity|electromagnetism|maxwell|faraday|coulomb|optics|diffraction|refraction|interference|laser|photosynthesis|dna|rna|mitosis|meiosis|cell\s+structure|genetics|evolution|ecosystem|periodic\s+table|chemical\s+bond|covalent|ionic|oxidation|reduction|redox|acid\s+and\s+base|ph\s+scale|molarity|stoichiometry|organic\s+chemistry|polymer|corrosion|electrochemistry|battery|batteries|solar\s+cell|greenhouse\s+effect|climate\s+change|gravity|black\s+hole|speed\s+of\s+light|atomic\s+structure|avogadro|ideal\s+gas|rainbows?|rayleigh\s+scattering|doppler\s+effect|buoyancy|archimedes|brownian\s+motion|snell'?s\s+law|galvanic|nuclear\s+fission|nuclear\s+fusion|isotopes|half[\s-]*life|osmosis|surface\s+tension)\b/i;

const AI_ML_RE =
  /\b(machine\s+learning|artificial\s+intelligence|deep\s+learning|neural\s+network|supervised\s+(?:and\s+unsupervised\s+)?learning|unsupervised\s+learning|reinforcement\s+learning|semi[\s-]*supervised|self[\s-]*supervised|overfitting|underfitting|bias[\s-]*variance|l[12]\s+regularization|lasso\s+regression|ridge\s+regression|gradient\s+descent|backpropagation|activation\s+function|relu|sigmoid|softmax|cnn|convolutional\s+neural|rnn|lstm|gru|transformer\s+architecture|attention\s+mechanism|large\s+language\s+model|\bllm\b|gpt|bert|retrieval[\s-]*augmented|\brag\b|word\s+embedding|vector\s+embedding|fine[\s-]*tuning|prompt\s+engineering|tokenization|decision\s+tree|random\s+forest|xgboost|svm|support\s+vector|knn|k[\s-]*means|clustering|pca|principal\s+component\s+analysis|dimensionality\s+reduction|naive\s+bayes|logistic\s+regression|linear\s+regression|confusion\s+matrix|precision\s+and\s+recall|f1[\s-]*score|roc[\s-]*auc|cross[\s-]*validation|hyperparameter|batch\s+size|learning\s+rate|loss\s+function|cross[\s-]*entropy|dropout\s+layer|batch\s+norm|generative\s+ai|diffusion\s+model|computer\s+vision|object\s+detection|image\s+classification|natural\s+language\s+processing|\bnlp\b|sentiment\s+analysis|data\s+science|feature\s+engineering|hallucination\s+in\s+(?:ai|llms?)|word2vec|shap|explainable\s+ai|transfer\s+learning|smote)\b/i;

const PRODUCTIVITY_STUDY_RE =
  /\b(pomodoro|active\s+recall|spaced\s+repetition|cornell\s+notes?|feynman\s+technique|time\s+management|study\s+(?:tips|schedule|plan|technique|techniques|habits?|routine|methods?|skills?|dense\s+textbooks?|theory\s+subjects?|effectively|progress|life\s+balance)|studying\s+effectively|exam\s+anxiety|exam\s+stress|procrastination|focus\s+tips|concentration|memory\s+technique|memoriz(?:e|ation)|note[\s-]*taking|mind\s+map|burnout|sleep\s+(?:important\s+for|for|and)\s+(?:memory|studying)|work[\s-]*life\s+balance|how\s+to\s+(?:study|learn|remember|focus|avoid\s+(?:procrastination|burnout|multitasking)|manage\s+(?:time|stress)|take\s+notes|stay\s+(?:motivated|focused)|prepare\s+for\s+(?:exams?|back[\s-]*to[\s-]*back|practical\s+lab)|balance\s+coding|build\s+(?:a\s+consistent\s+coding|discipline|better\s+morning)|estimate\s+how\s+long\s+an?\s+assignment|practice\s+deep\s+work|use\s+practice\s+papers|review\s+mistakes\s+after\s+a\s+mock\s+test)|effective\s+studying|revision\s+(?:plan|strategy|tips)|goal\s+setting|smart\s+goals|habit\s+building|deep\s+work|flashcards?|practical\s+lab\s+exams?|practice\s+papers?|mock\s+test|coding\s+practice\s+habit|group\s+study)\b/i;

// Generic question shapes for open-ended conceptual prompts (only matched when NOT institutional).
const GENERIC_CONCEPT_QUESTION_RE =
  /^(?:explain|define|describe|teach\s+me|what\s+(?:is|are|causes?|projects?|questions?)|how\s+(?:does|do|is|can|should|to)|why\s+(?:is|are|do|does)|compare|what(?:'s|\s+is)\s+the\s+difference\s+between|difference\s+between|give\s+(?:me\s+)?an?\s+example|write\s+(?:a|an)|implement|help\s+me\s+understand|summarize|can\s+you\s+explain|differentiate\s+between|tips\s+for|list\s+the\s+(?:types|advantages|disadvantages|applications|properties|steps|differences))\b/i;

// General follow-up phrases inside an already-active general_educational thread.
const GENERAL_FOLLOWUP_RE =
  /^(?:give\s+(?:me\s+)?(?:an?\s+|another\s+)?examples?|show\s+(?:me\s+)?(?:an?\s+)?(?:example|code|implementation|dry\s+run|diagram)|explain\s+(?:that|it|this|more|further|simply|in\s+simple|step[\s-]*by[\s-]*step)|simplify\s+(?:that|it|this)|can\s+you\s+(?:simplify|elaborate|explain|show\s+code|give\s+an?\s+example)|what\s+about\s+[a-z0-9#+\s-]{1,40}|how\s+about\s+[a-z0-9#+\s-]{1,40}|why\??|how\??|in\s+(?:python|java|c\+\+|c|javascript|typescript|sql)|convert\s+(?:it|that|this)\s+to\s+(?:python|java|c\+\+|c|javascript|typescript)|time\s+complexity\??|space\s+complexity\??|advantages?\s*(?:and\s+disadvantages?)?\??|real[\s-]*world\s+applications?\??|compare\s+(?:it|that|this)\s+(?:with|to)\s+|summarize\s+(?:it|that|this|in\s+\d+\s+points)|now\s+explain\s+|next\s+(?:topic|step|level)|continue|tell\s+me\s+more)\b/i;

const REAL_CALC_CUE_RE =
  /\b(sgpa|cgpa|attendance|bunk|shortage|condonation|cie|sessional|mid\s*[12]|see\s+marks?|target\s+grade|convert\s+\d+(?:\.\d+)?\s+cgpa|percentage\s+under|credit\s+progress|total\s+credits?|attended\s+\d+)\b/i;

function extractTopicHint(question: string): string {
  return question
    .replace(
      /^(?:explain|define|describe|teach\s+me|what\s+is|what\s+are|write\s+a\s+program\s+to|help\s+me\s+understand)\s+(?:the\s+|a\s+|an\s+)?/i,
      "",
    )
    .replace(/[?.!]+$/, "")
    .trim()
    .slice(0, 72);
}

function isGeneralEducationalContent(q: string): { matched: boolean; reason: string } {
  if (CAREER_PREP_RE.test(q) && !INSTITUTIONAL_PLACEMENT_RE.test(q)) {
    return { matched: true, reason: "general_career_placement_prep" };
  }
  if (PROGRAMMING_REQUEST_RE.test(q)) {
    return { matched: true, reason: "general_programming_or_debugging" };
  }
  if (AI_ML_RE.test(q)) {
    return { matched: true, reason: "general_ai_ml_concept" };
  }
  if (GENERAL_EDUCATIONAL_CUE_RE.test(q)) {
    return { matched: true, reason: "general_cs_concept" };
  }
  if (MATH_STATS_RE.test(q)) {
    return { matched: true, reason: "general_math_stats" };
  }
  if (PRODUCTIVITY_STUDY_RE.test(q)) {
    return { matched: true, reason: "general_student_productivity" };
  }
  if (ENGINEERING_SCIENCE_RE.test(q)) {
    return { matched: true, reason: "general_engineering_or_science" };
  }
  return { matched: false, reason: "" };
}

/**
 * Classifies a student query into INSTITUTIONAL, GENERAL, or MIXED.
 * Conservative by design: any explicit college-specific reference stays on
 * deterministic institutional retrieval.
 */
export function classifyQueryRoute(
  rawQuestion: string,
  parsed: ParsedIntent,
  prevContext: ActiveContext,
  resolution?: TurnResolution,
): QueryRouteDecision {
  const raw = String(rawQuestion ?? "").trim();
  const rawLower = raw.toLowerCase();
  const norm = normalizeStudentQuery(raw).normalized.trim();

  // 0. Always keep resets and real-time non-educational out-of-domain queries on deterministic handling
  if (parsed.resetRequested || resolution?.kind === "reset") {
    return { queryClass: "INSTITUTIONAL", reason: "conversation_reset", confidence: "high" };
  }
  if (NON_EDUCATIONAL_OOD_RE.test(rawLower) && !EXPLICIT_INSTITUTIONAL_ANCHOR_RE.test(rawLower)) {
    return {
      queryClass: "INSTITUTIONAL",
      reason: "non_educational_out_of_domain_abstention",
      confidence: "high",
    };
  }

  // Extract institutional signals primarily from RAW query to avoid fuzzy-NLU false collisions.
  const regsRaw = extractAllRegulations(raw);
  const codesRaw = extractSubjectCodes(raw);
  const aliasMention = detectSubjectAliasMention(norm);
  const hasExplicitReg = regsRaw.length > 0;
  const hasExplicitCode = codesRaw.length > 0;
  const hasInstAnchor = EXPLICIT_INSTITUTIONAL_ANCHOR_RE.test(rawLower);
  const hasInstDocReq = INSTITUTIONAL_DOC_REQUEST_RE.test(rawLower);
  const hasInstNotice = EXPLICIT_NOTICE_QUERY_RE.test(rawLower);
  const hasInstPlacement = INSTITUTIONAL_PLACEMENT_RE.test(rawLower);
  const hasMixedOverlay = MIXED_OVERLAY_RE.test(rawLower);
  const hasStrictProjection = STRICT_PROJECTION_RE.test(rawLower);
  const hasRealCalcCue = REAL_CALC_CUE_RE.test(rawLower);

  const eduMatchRaw = isGeneralEducationalContent(rawLower);
  const isCareerPrepOnly =
    CAREER_PREP_RE.test(rawLower) &&
    !hasInstPlacement &&
    !hasInstAnchor &&
    !hasExplicitReg &&
    !hasExplicitCode;

  // 1. Always preserve strict institutional utility intents
  //    (guard calculator/notice_query against fuzzy or non-institutional false positives like "compute factorial" or "recruiters notice")
  if (
    parsed.intent === "catalogue_stats" ||
    parsed.intent === "navigation_help" ||
    parsed.intent === "academic_calendar_query" ||
    parsed.intent === "exam_timetable_query" ||
    parsed.intent === "semester_catalogue" ||
    parsed.intent === "mini_academic_qa" ||
    (parsed.intent === "notice_query" && hasInstNotice) ||
    (parsed.intent === "calculator" && (hasRealCalcCue || !eduMatchRaw.matched))
  ) {
    return {
      queryClass: "INSTITUTIONAL",
      reason: `institutional_intent:${parsed.intent}`,
      confidence: "high",
    };
  }

  // 2. Active institutional follow-ups (ordinals, source attribution, pending clarifications)
  if (
    resolution &&
    (resolution.kind === "ordinal_resolved" ||
      resolution.kind === "ordinal_empty_list" ||
      resolution.kind === "ordinal_out_of_range" ||
      resolution.kind === "source_attribution_no_doc" ||
      resolution.kind === "pronoun_plural_resolved" ||
      resolution.kind === "clarification_resolved")
  ) {
    return {
      queryClass: "INSTITUTIONAL",
      reason: `institutional_context:${resolution.kind}`,
      confidence: "high",
    };
  }

  // 3. MIXED check: explicit institutional entity/doc/rule + conceptual/simplification/study overlay
  const hasExplicitInstitutionalSubjectForMixed =
    hasExplicitReg ||
    hasExplicitCode ||
    hasInstAnchor ||
    hasInstDocReq ||
    (Boolean(aliasMention) &&
      /\b(syllabus|unit|exam(?:ination)?|prepare|study|topics?|course)\b/i.test(rawLower));

  if (
    hasExplicitInstitutionalSubjectForMixed &&
    hasMixedOverlay &&
    !hasStrictProjection &&
    !isCareerPrepOnly &&
    !/\b(my\s+attendance|classes\s+do\s+i\s+need)\b/i.test(rawLower)
  ) {
    return {
      queryClass: "MIXED",
      reason: "institutional_plus_educational_explanation",
      confidence: "high",
      generalTopicHint: extractTopicHint(raw),
    };
  }

  // 3b. Active institutional regulation/subject + explicit conceptual "simplify" follow-up
  if (
    parsed.unitFollowupMode === "simplify" &&
    !eduMatchRaw.matched &&
    prevContext.domain !== "none" &&
    prevContext.domain !== "general_educational" &&
    !hasStrictProjection
  ) {
    return {
      queryClass: "MIXED",
      reason: "institutional_followup_simplify",
      confidence: "high",
      generalTopicHint: prevContext.subjectTitle || prevContext.subjectCode || undefined,
    };
  }

  // 4. Hard guard: any remaining explicit college identity, code, regulation, notice, or institutional doc request
  if (
    hasExplicitReg ||
    hasExplicitCode ||
    hasInstAnchor ||
    hasInstDocReq ||
    hasInstNotice ||
    hasInstPlacement
  ) {
    return {
      queryClass: "INSTITUTIONAL",
      reason: hasExplicitReg
        ? "explicit_regulation"
        : hasExplicitCode
          ? "explicit_subject_code"
          : hasInstAnchor
            ? "explicit_rvrjc_anchor"
            : hasInstNotice
              ? "explicit_notice_query"
              : hasInstPlacement
                ? "institutional_placement_query"
                : "institutional_document_request",
      confidence: "high",
      ...(hasStrictProjection ? { skipAiOverlay: true } : {}),
    };
  }

  // 5. General career & placement preparation (must beat institutional_subtopic === "placements")
  if (isCareerPrepOnly) {
    return {
      queryClass: "GENERAL",
      reason: "general_career_placement_prep",
      confidence: "high",
      generalTopicHint: extractTopicHint(raw),
    };
  }

  // 6. Explicit general educational / CS / programming / math / AI-ML / engineering / science / productivity
  //    (checked against RAW query so fuzzy NLU words like "detection"->"detention" or "Fourier transform"->"transport" cannot steal it!)
  if (eduMatchRaw.matched) {
    return {
      queryClass: "GENERAL",
      reason: eduMatchRaw.reason,
      confidence: "high",
      generalTopicHint: extractTopicHint(raw),
    };
  }

  // 7. Explicit subject/regulation follow-ups inside an active institutional thread
  if (
    prevContext.domain !== "none" &&
    prevContext.domain !== "general_educational" &&
    (parsed.unitNumber ||
      parsed.unitFollowupMode ||
      parsed.syllabusSection !== "overview" ||
      parsed.subjectField === "credits" ||
      parsed.subjectField === "periods" ||
      parsed.subjectField === "credits_and_periods" ||
      parsed.subjectField === "semester" ||
      parsed.subjectField === "branch" ||
      parsed.subjectField === "title" ||
      parsed.subjectField === "pdf" ||
      resolution?.kind === "pronoun_singular_resolved" ||
      resolution?.kind === "subject_followup" ||
      resolution?.kind === "semester_followup" ||
      resolution?.kind === "regulation_followup")
  ) {
    return {
      queryClass: "INSTITUTIONAL",
      reason: "active_institutional_followup",
      confidence: "high",
    };
  }

  // 8. Conversation continuity inside an active general_educational thread
  if (prevContext.domain === "general_educational") {
    const looksLikeInstitutionalSwitch =
      /\b(fees?|hostel|bus|transport|admissions?|campus\s+map|library\s+timings|scholarships?|results?|contacts?|departments?|branches|courses\s+offered|how\s+many\s+pdfs|syllabus|regulation)\b/i.test(
        rawLower,
      );

    if (!looksLikeInstitutionalSwitch) {
      if (GENERAL_FOLLOWUP_RE.test(rawLower) || GENERIC_CONCEPT_QUESTION_RE.test(rawLower)) {
        return {
          queryClass: "GENERAL",
          reason: "general_educational_followup",
          confidence: "high",
          generalTopicHint: prevContext.generalTopic || extractTopicHint(raw),
        };
      }
      if (
        rawLower.split(/\s+/).filter(Boolean).length <= 8 &&
        /\b(2nf|3nf|1nf|bcnf|4nf|5nf|example|code|why|how|more|simpler|summary|steps|pros|cons|difference)\b/i.test(
          rawLower,
        )
      ) {
        return {
          queryClass: "GENERAL",
          reason: "general_educational_short_followup",
          confidence: "medium",
          generalTopicHint: prevContext.generalTopic || extractTopicHint(raw),
        };
      }
    }
  }

  // 9. Keep institutional KB subtopics strictly deterministic
  if (
    parsed.intent === "institutional_info" &&
    parsed.institutionalSubtopic &&
    parsed.institutionalSubtopic !== "general"
  ) {
    return {
      queryClass: "INSTITUTIONAL",
      reason: `institutional_subtopic:${parsed.institutionalSubtopic}`,
      confidence: "high",
    };
  }

  // 10. Open-ended general conceptual question with zero institutional signals
  if (
    !hasInstAnchor &&
    !hasInstDocReq &&
    (!parsed.institutionalSubtopic || parsed.institutionalSubtopic === "general") &&
    GENERIC_CONCEPT_QUESTION_RE.test(rawLower) &&
    !/\b(college|campus|department|branch|faculty|hod|principal|dean|address|located|established|affiliation|autonomous|accredited|naac|nba|nirf|courses?\s+offered|intake|seats?|website|email|phone|number|bus|hostel|mess|canteen|library|lab|sports|club|placement|alumni|uniform|ragging|timing|holiday|vacation|leave|bonafide|tc|migration|transcript|certificate|id\s+card|wifi|parking|bank|atm)\b/i.test(
      rawLower,
    )
  ) {
    return {
      queryClass: "GENERAL",
      reason: "general_open_ended_educational",
      confidence: "medium",
      generalTopicHint: extractTopicHint(raw),
    };
  }

  // Default: safe deterministic institutional path (zero unintended Gemini calls)
  return {
    queryClass: "INSTITUTIONAL",
    reason: "default_deterministic_institutional",
    confidence: "medium",
  };
}
