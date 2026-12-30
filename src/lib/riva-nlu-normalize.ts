/**
 * RIVA Entity-Protected Natural-Language Normalizer (Final Repair.6 — Feature 13)
 *
 * Integrated directly into the deterministic intent & retrieval pipeline
 * (`riva-intent-v4.ts`, `riva-retrieval.ts`, `riva-context.ts`, `riva-contract.ts`).
 *
 * Capabilities:
 *   1. Entity preservation shield — never corrupts subject codes (e.g. CS221, XX999),
 *      regulations (R24, R99), academic years (2026-27), L/T/P tuples (3/0/2), or numbers.
 *   2. Missing-space concatenation splitting (`r24cse`, `sem3`, `cs221syl`, `onlylabs`, ...).
 *   3. Context-aware student shorthand & voice-transcription normalization (`syl`, `subjs`,
 *      `cred`, `sem 3 res`, `cse 2-1 tt`, `exam timngs`, `notif`, `reval`, `suppy`, ...).
 *   4. Telugu-English mixed-language (Tenglish) action & constraint normalization
 *      (`cheppu`, `kavali`, `ivvu`, `pampu`, `chupinchu`, `ekkada`, `matrame`, `vaddu`, `kuda`).
 *   5. Controlled Damerau-Levenshtein + missing-vowel skeleton typo tolerance over
 *      canonical academic vocabulary (strict distance caps & abbreviation shields).
 *   6. Structured confidence telemetry (`high` / `medium` / `low` + exact edits applied).
 */

export type NluEditKind = "concat" | "shorthand" | "tenglish" | "voice" | "typo" | "vowel";

export type NluEdit = {
  from: string;
  to: string;
  kind: NluEditKind;
};

export type NluConfidenceLevel = "high" | "medium" | "low";

export type NormalizedQueryResult = {
  original: string;
  normalized: string;
  edits: NluEdit[];
  tenglishDetected: boolean;
  confidenceLevel: NluConfidenceLevel;
  confidenceScore: number;
  hasUncertainTypo: boolean;
};

// Known short academic acronyms, branch codes, and category tags that MUST NEVER be fuzzy-rewritten.
const PROTECTED_TOKENS = new Set([
  "cse",
  "ece",
  "eee",
  "csd",
  "csm",
  "cso",
  "csbs",
  "aids",
  "qtc",
  "mba",
  "mca",
  "bba",
  "btech",
  "mtech",
  "mech",
  "chem",
  "civil",
  "hod",
  "sec",
  "mnc",
  "mc",
  "ltp",
  "cgpa",
  "sgpa",
  "cie",
  "cia",
  "see",
  "pdf",
  "pdfs",
  "doc",
  "docs",
  "ppt",
  "html",
  "css",
  "sql",
  "dbms",
  "coa",
  "toc",
  "dsp",
  "vlsi",
  "oop",
  "oops",
  "dsa",
  "daa",
  "dld",
  "dms",
  "nlp",
  "ml",
  "dl",
  "ai",
  "it",
  "me",
  "ce",
  "cs",
  "pe",
  "oe",
  "bs",
  "es",
  "hs",
  "pr",
  "pj",
  "sc",
  "sl",
  "uhv",
  "dip",
  "pps",
  "beee",
  "flat",
  "emtl",
  "som",
  "kom",
  "dom",
  "erp",
  "lms",
  "ug",
  "pg",
  "jvd",
  "odd",
  "even",
  "lab",
  "labs",
  "mid",
  "mids",
  "sem",
  "sems",
  "yr",
  "yrs",
  "all",
  "and",
  "for",
  "the",
  "are",
  "but",
  "not",
  "can",
  "how",
  "who",
  "why",
  "yes",
  "no",
  "one",
  "two",
  "six",
  "ten",
  "top",
  "new",
  "old",
  "fee",
  "fees",
  "bus",
  "gap",
  "gpa",
  "key",
  "its",
  "our",
  "any",
  "use",
  "get",
  "has",
  "was",
  "did",
  "you",
  "now",
  "off",
  "out",
  "put",
  "run",
  "see",
  "set",
  "six",
  "via",
  "row",
  "tab",
  "url",
  "urls",
  "csv",
  "json",
  "link",
  "links",
  "list",
  "name",
  "names",
  "date",
  "dates",
  "page",
  "pages",
  "only",
  "just",
  "both",
  "with",
  "from",
  "what",
  "when",
  "that",
  "this",
  "them",
  "they",
  "then",
  "than",
  "also",
  "more",
  "less",
  "most",
  "same",
  "last",
  "next",
  "back",
  "show",
  "give",
  "find",
  "send",
  "tell",
  "want",
  "need",
  "know",
  "have",
  "help",
  "info",
  "cell",
  "room",
  "exam",
  "exams",
  "unit",
  "units",
  "main",
  "heading",
  "headings",
  "subtopic",
  "subtopics",
  "bold",
  "separate",
  "separately",
  "numbered",
  "bulleted",
  "bullets",
  "column",
  "columns",
  "corpus",
  "knowledge",
  "base",
  "complete",
  "entire",
  "rdbms",
  "dti",
  "evs",
  "coi",
  "cns",
  "pass",
  "fail",
  "mark",
  "marks",
  "book",
  "books",
  "term",
  "year",
  "years",
  "work",
  "week",
  "rule",
  "rules",
  "code",
  "codes",
  "form",
  "forms",
  "hostel",
  "mess",
  "quiz",
  "bunk",
  "skip",
  "miss",
  "drop",
  "hide",
  "omit",
  "save",
  "open",
  "load",
  "mean",
  "means",
  "view",
  "file",
  "files",
  "type",
  "item",
  "items",
  "point",
  "points",
  "table",
  "short",
  "brief",
  "paper",
  "papers",
  "first",
  "third",
  "fifth",
  "sixth",
  "seven",
  "eight",
  "ninth",
  "tenth",
  "four",
  "five",
  "nine",
  "three",
  "minor",
  "honors",
  "honours",
  "active",
  "simple",
  "detail",
  "change",
  "switch",
  "ignore",
  "forget",
  "reset",
  "clear",
  "start",
  "fetch",
  "bring",
  "pull",
  "check",
  "about",
  "which",
  "where",
  "these",
  "those",
  "their",
  "there",
  "other",
  "above",
  "below",
  "after",
  "under",
  "since",
  "until",
  "while",
  "still",
  "sorry",
  "please",
  "thanks",
  "hello",
  "namaste",
  "supply",
  "supple",
  "grade",
  "grades",
  "title",
  "titles",
  "topic",
  "topics",
  "course",
  "courses",
  "branch",
  "theory",
  "credit",
  "credits",
  "period",
  "periods",
  "second",
  "fourth",
  "eighth",
  "latest",
  "recent",
  "notice",
  "notices",
  "result",
  "results",
  "portal",
  "portals",
  "campus",
  "routes",
  "route",
  "quota",
  "scheme",
  "manual",
  "model",
  "sample",
  "status",
  "broken",
  "online",
  "direct",
  "unique",
  "total",
  "count",
  "number",
  "reg",
  "res",
  "syl",
  "sub",
  "subj",
  "subjs",
  "cred",
  "creds",
  "tt",
  "att",
  "cal",
  "notif",
  "notifs",
  "reval",
  "cond",
  "dept",
  "depts",
  "semister",
  "semester",
  "syllabus",
  "rvrjc",
  "rvr",
  "rvrjcce",
  "guntur",
  "chowdavaram",
  "eapcet",
  "ecet",
  "icet",
  "pgecet",
  "mooc",
  "moocs",
  "nptel",
  "swayam",
  "regular",
  "revised",
  "lateral",
  "english",
  "telugu",
  "hindi",
  "stats",
  "study",
  "studying",
  "taught",
  "learn",
  "learning",
  "covers",
  "covered",
  "include",
  "included",
  "exclude",
  "excluding",
  "without",
  "except",
  "compare",
  "versus",
  "exact",
  "exactly",
  "steps",
  "step",
  "example",
  "examples",
  "single",
  "double",
  "full",
  "quick",
  "plain",
  "easy",
  "words",
  "word",
  "text",
  "list",
  "make",
  "keep",
  "stay",
  "take",
  "only",
  "very",
  "many",
  "much",
  "some",
  "each",
  "both",
  "such",
  "into",
  "over",
  "just",
  "like",
  "does",
  "will",
  "would",
  "could",
  "should",
  "might",
  "must",
  "been",
  "being",
  "were",
  "went",
  "came",
  "come",
  "done",
  "give",
  "gave",
  "given",
  "gets",
  "shows",
  "asks",
  "tells",
  "finds",
  "calls",
  "called",
  "named",
  "titled",
  "needs",
  "wants",
  "offers",
  "offered",
  "belongs",
  "listed",
  "linked",
  "posted",
  "issued",
  "valid",
  "wrong",
  "right",
  "found",
  "match",
  "broken",
  "empty",
  "local",
  "print",
  "notes",
  "note",
  "class",
  "classes",
  "hours",
  "hour",
  "value",
  "points",
  "ratio",
  "split",
  "score",
  "scores",
  "entry",
  "leave",
  "break",
  "rejoin",
  "guide",
  "sheet",
  "chart",
  "panel",
  "query",
  "error",
  "audit",
  "focus",
  "limit",
  "range",
  "order",
  "sort",
  "group",
  "index",
  "count",
  "batch",
  "phase",
  "round",
  "level",
  "layer",
  "state",
  "scope",
  "track",
  "block",
  "phone",
  "email",
  "login",
  "staff",
  "dean",
  "cabin",
  "desk",
  "office",
  "centre",
  "center",
  "library",
  "sports",
  "canteen",
  "girls",
  "boys",
  "wifi",
  "water",
  "january",
  "february",
  "march",
  "april",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "sept",
  "oct",
  "nov",
  "dec",
  "physics",
  "maths",
  "math",
  "statistics",
  "java",
  "python",
  "linux",
  "cloud",
  "data",
  "cyber",
  "iot",
  "robotics",
  "quantum",
  "operating",
  "database",
  "software",
  "networks",
  "network",
  "signals",
  "circuits",
  "control",
  "power",
  "thermal",
  "fluid",
  "design",
  "thinking",
  "business",
  "systems",
  "digital",
  "logic",
  "machine",
  "science",
  "artificial",
  "intelligence",
  "environmental",
  "constitution",
  "india",
  "ethics",
  "values",
  "management",
  "economics",
  "finance",
  "accounting",
  "marketing",
  "human",
  "weather",
  "cricket",
  "bitcoin",
  "crypto",
  "movie",
  "recipe",
  "stock",
  "price",
  "flight",
  "horoscope",
]);

// Canonical academic vocabulary for safe Damerau-Levenshtein typo tolerance.
const CANONICAL_VOCAB: string[] = [
  "syllabus",
  "semester",
  "regulation",
  "regulations",
  "subject",
  "subjects",
  "credits",
  "periods",
  "timetable",
  "timetables",
  "results",
  "department",
  "departments",
  "examination",
  "examinations",
  "notification",
  "notifications",
  "circular",
  "circulars",
  "calendar",
  "laboratory",
  "laboratories",
  "practical",
  "practicals",
  "attendance",
  "condonation",
  "shortage",
  "detention",
  "promotion",
  "readmission",
  "supplementary",
  "revaluation",
  "assignment",
  "assignments",
  "curriculum",
  "objective",
  "objectives",
  "outcome",
  "outcomes",
  "textbook",
  "textbooks",
  "reference",
  "experiments",
  "percentage",
  "calculator",
  "calculate",
  "convert",
  "tuition",
  "admission",
  "admissions",
  "placement",
  "placements",
  "scholarship",
  "scholarships",
  "transport",
  "detailed",
  "comparison",
  "explanation",
  "explain",
  "briefly",
  "outline",
  "headings",
  "structure",
  "academic",
  "programme",
  "electronics",
  "electrical",
  "mechanical",
  "chemical",
  "engineering",
  "discontinued",
  "timings",
  "withdrawal",
  "registration",
  "internship",
  "malpractice",
  "sessional",
  "internal",
  "external",
];

// Explicit high-precision missing-vowel / heavy typo map (when edit distance > 2).
const EXACT_TYPO_MAP: Record<string, string> = {
  sylbs: "syllabus",
  sylabus: "syllabus",
  silabus: "syllabus",
  syallbus: "syllabus",
  syllabuss: "syllabus",
  syllbus: "syllabus",
  sylabuss: "syllabus",
  smstr: "semester",
  semstr: "semester",
  semster: "semester",
  semister: "semester",
  smester: "semester",
  semseter: "semester",
  semestr: "semester",
  semestar: "semester",
  smster1: "semester 1",
  regltn: "regulation",
  regulatn: "regulation",
  regualtion: "regulation",
  regulaton: "regulation",
  regualtions: "regulations",
  regulatons: "regulations",
  sbjct: "subject",
  sbjcts: "subjects",
  subect: "subject",
  subects: "subjects",
  subjets: "subjects",
  subejcts: "subjects",
  subjcts: "subjects",
  subjcets: "subjects",
  crdts: "credits",
  crdits: "credits",
  credts: "credits",
  credtis: "credits",
  crdeits: "credits",
  cerdits: "credits",
  crdt: "credit",
  credt: "credit",
  prds: "periods",
  peroids: "periods",
  periots: "periods",
  peiods: "periods",
  preriods: "periods",
  tmtbl: "timetable",
  tmetable: "timetable",
  timetabl: "timetable",
  timtable: "timetable",
  timetble: "timetable",
  timetabls: "timetables",
  tmngs: "timings",
  timngs: "timings",
  tming: "timings",
  rslt: "result",
  rslts: "results",
  reslts: "results",
  reslt: "result",
  resutls: "results",
  resluts: "results",
  dptmnt: "department",
  departmant: "department",
  departmnt: "department",
  deparment: "department",
  deptmnt: "department",
  exm: "exam",
  exms: "exams",
  examinaton: "examination",
  examintion: "examination",
  exmnation: "examination",
  exmination: "examination",
  notificaton: "notification",
  notfication: "notification",
  notifcation: "notification",
  notificatons: "notifications",
  notfications: "notifications",
  notifcations: "notifications",
  crculr: "circular",
  circulr: "circular",
  crculrs: "circulars",
  calender: "calendar",
  clndr: "calendar",
  calndr: "calendar",
  calndar: "calendar",
  lbrtry: "laboratory",
  labortory: "laboratory",
  laboratry: "laboratory",
  labratory: "laboratory",
  labrotory: "laboratory",
  laborotory: "laboratory",
  lbrtrs: "laboratories",
  prctcl: "practical",
  practicle: "practical",
  pratical: "practical",
  prctcls: "practicals",
  practicles: "practicals",
  praticals: "practicals",
  attndnc: "attendance",
  attendence: "attendance",
  atendence: "attendance",
  atendance: "attendance",
  attendanc: "attendance",
  attndnce: "attendance",
  cndntn: "condonation",
  condon: "condonation",
  condonaton: "condonation",
  condnaton: "condonation",
  shortge: "shortage",
  shrtage: "shortage",
  shrtge: "shortage",
  detentn: "detention",
  detntion: "detention",
  promotn: "promotion",
  promtion: "promotion",
  suppy: "supplementary",
  suply: "supplementary",
  suplmntry: "supplementary",
  suplementary: "supplementary",
  supplemntary: "supplementary",
  revaluaton: "revaluation",
  revluation: "revaluation",
  curriculam: "curriculum",
  curicullum: "curriculum",
  curriculumn: "curriculum",
  curclm: "curriculum",
  objctives: "objectives",
  objectivs: "objectives",
  objctive: "objective",
  outcoms: "outcomes",
  outcms: "outcomes",
  otcomes: "outcomes",
  textbok: "textbook",
  txtbook: "textbook",
  textboks: "textbooks",
  outlne: "outline",
  corse: "course",
  couses: "courses",
  courss: "courses",
  crse: "course",
  crses: "courses",
  tution: "tuition",
  tuiton: "tuition",
  admision: "admission",
  admisson: "admission",
  admsns: "admissions",
  plcmnt: "placement",
  placmnt: "placement",
  plcmnts: "placements",
  placmnts: "placements",
  schlrshp: "scholarship",
  scholrship: "scholarship",
  detaild: "detailed",
  dtld: "detailed",
  expalin: "explain",
  expln: "explain",
  brfly: "briefly",
  breifly: "briefly",
  cmpr: "compare",
  compar: "compare",
  exclud: "exclude",
  exlude: "exclude",
  withut: "without",
  wthout: "without",
  wout: "without",
  wth: "with",
  bth: "both",
  hdngs: "headings",
  tpcs: "topics",
  experimnts: "experiments",
  exprmnts: "experiments",
  calculte: "calculate",
  calclate: "calculate",
  calculatr: "calculator",
  prcntg: "percentage",
  percentge: "percentage",
  persentage: "percentage",
  elctrnics: "electronics",
  electrnics: "electronics",
  elctrcl: "electrical",
  mchncl: "mechanical",
  mechanicl: "mechanical",
  chmcl: "chemical",
  chemcal: "chemical",
  engnrg: "engineering",
  engg: "engineering",
  engneering: "engineering",
  acadmic: "academic",
  acdmc: "academic",
  discontnued: "discontinued",
  discontind: "discontinued",
  withdrwl: "withdrawal",
  registraton: "registration",
  internshp: "internship",
  malpractce: "malpractice",
};

// Telugu-English mixed-language (Tenglish) phrase/word normalizations.
const TENGLISH_MAP: Record<string, string> = {
  matrame: "only",
  mathrame: "only",
  maathrame: "only",
  matram: "only",
  vaddu: "without",
  voddu: "without",
  oddu: "without",
  kuda: "also",
  kooda: "also",
  kuuda: "also",
  ekkada: "where",
  ekada: "where",
  ekkad: "where",
  chinnaga: "briefly",
  vivaranga: "in detail",
  enti: "what",
  emit: "what",
  ela: "how",
  enni: "how many",
  epudu: "when",
  eppudu: "when",
};

const TENGLISH_DROP_VERBS = new Set([
  "cheppu",
  "cheppandi",
  "chep",
  "kavali",
  "kavale",
  "kavaali",
  "kavala",
  "ivvu",
  "ivvandi",
  "ivva",
  "pampu",
  "pampinchu",
  "pampandi",
  "pamp",
  "chupinchu",
  "chupiyyi",
  "chupi",
  "chupinchandi",
  "pettu",
  "pettandi",
  "undha",
  "unda",
  "unnaya",
  "unnayi",
  "unnaaya",
  "unnaayi",
  "telusu",
  "telusa",
]);

function isEntityToken(tok: string): boolean {
  const lower = tok.toLowerCase();
  // Regulations (R24, R-24, R99)
  if (/^r[-_.]?\d{2}$/.test(lower)) return true;
  // Subject codes (CS221, EC-213, MC2, PE1, CSPE1, XX999, CS221A)
  if (
    /^(?:cspe|cssl|csoe|csmr|ecpe|eepe|itpe|mepe|cepe|chpe|ecmc|ecsl|cse|cs|ece|ec|eee|ee|it|me|ce|ch|cb|cd|cm|co|ca|mb|ms|ai|ad|qt|qc|se|vl|mc|pe|sl|bs|hs|es)[-_.]?\d{1,3}[a-z]?$/.test(
      lower,
    )
  ) {
    return true;
  }
  // Generic alpha+digit codes (never alter unknown codes like XY123 or AB45!)
  if (/^[a-z]{2,5}[-_.]?\d{2,4}[a-z]?$/.test(lower)) return true;
  // Pure numbers, ordinals (1st, 3rd, 4th), year-sem (2-1, 4/1), academic years (2026-27), L/T/P (3/0/2)
  if (/^\d+(?:st|nd|rd|th)?$/.test(lower)) return true;
  if (/^\d+[-/]\d+(?:[-/]\d+)?$/.test(lower)) return true;
  if (/^\d+\.\d+$/.test(lower)) return true;
  // URLs or emails
  if (/^https?:\/\//.test(lower) || lower.includes("@") || lower.includes(".php")) return true;
  return false;
}

function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i]![0] = i;
  for (let j = 0; j <= n; j++) dp[0]![j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2]![j - 2]! + 1);
      }
      dp[i]![j] = val;
    }
  }
  return dp[m]![n]!;
}

function consonantSkeleton(s: string): string {
  return s.toLowerCase().replace(/[aeiouy]/g, "");
}

const CANONICAL_VOCAB_SET = new Set(CANONICAL_VOCAB);

const SKELETON_INDEX = new Map<string, string[]>();
for (const word of CANONICAL_VOCAB) {
  const sk = consonantSkeleton(word);
  if (sk.length >= 4) {
    const arr = SKELETON_INDEX.get(sk) ?? [];
    arr.push(word);
    SKELETON_INDEX.set(sk, arr);
  }
}

function splitConcatenations(raw: string, edits: NluEdit[]): string {
  let s = raw;
  const patterns: Array<[RegExp, string]> = [
    // R24CSE -> R24 CSE, R24CS221 -> R24 CS221, R24sem3 -> R24 sem 3
    [
      /\b(r\d{2})(csbs|csd|csm|cso|cse|aids|ece|eee|mech|chem|civil|mba|mca|bba|it|me|ce|ai)\b/gi,
      "$1 $2",
    ],
    [/\b(r\d{2})((?:cs|ec|ee|it|me|ce|cb|cd|cm|co|ai|ad|mc|pe|sl)\d{1,3}[a-z]?)\b/gi, "$1 $2"],
    [/\b(r\d{2})(sem(?:ester)?[1-8]?)\b/gi, "$1 $2"],
    [/\b(cse|ece|eee|it|me|ce|csbs|csd|csm|cso|aids|mba|mca|bba)(\d[-/]\d)\b/gi, "$1 $2"],
    [/\b(sem(?:ester)?)([1-8](?:st|nd|rd|th)?)\b/gi, "$1 $2"],
    [/\b([1-8](?:st|nd|rd|th))(sem(?:ester)?)\b/gi, "$1 $2"],
    [/\b([1-4]-[12])(tt|timetable|results?|res|syllabus|syl|subjects?|labs?)\b/gi, "$1 $2"],
    [/\b([a-z]{2,4}\d{2,3}[a-z]?)(syl(?:labus)?|pdf|lab|credits?|creds?|ltp|notes?)\b/gi, "$1 $2"],
    [/\b(only)(labs?|theory|names?|links?|dates?|credits?|codes?|pdf|pdfs)\b/gi, "$1 $2"],
    [
      /\b(no|without|exclude)(credits?|ltp|labs?|theory|links?|pdfs?|examples?|codes?)\b/gi,
      "$1 $2",
    ],
    [/\b(sub(?:ject)?)(names?|codes?|list|creds?|credits?|syl(?:labus)?)\b/gi, "$1 $2"],
    [/\b(lab)(list|subjects?|syllabus|pdfs?)\b/gi, "$1 $2"],
    [
      /\b(exam)(timetables?|timetable|notices?|notifications?|fees?|fee|results?|cell)\b/gi,
      "$1 $2",
    ],
    [/\b(academic)(calendars?|calendar|regulations?|regulation)\b/gi, "$1 $2"],
    [/\b(fee)(structure|last|notice|receipt|portal)\b/gi, "$1 $2"],
    [
      /\b(sem(?:ester)?)([1-8])(res(?:ults?)?|syl(?:labus)?|subjects?|labs?|tt|timetable)\b/gi,
      "$1 $2 $3",
    ],
  ];

  for (const [rx, rep] of patterns) {
    const next = s.replace(rx, (match, ...args) => {
      const replacement = rep.replace(/\$(\d)/g, (_, idx) => String(args[Number(idx) - 1] ?? ""));
      if (match.toLowerCase() !== replacement.toLowerCase()) {
        edits.push({ from: match, to: replacement, kind: "concat" });
      }
      return replacement;
    });
    s = next;
  }
  return s;
}

function normalizeVoiceAndPhrases(raw: string, edits: NluEdit[]): string {
  let s = raw;
  const rules: Array<[RegExp, string, NluEditKind]> = [
    // Voice-transcription errors strictly in academic context
    [
      /\b(are|our|art)\s+(twenty[\s-]?four|24)\b(?=\s+(?:sem|semester|syl|syllabus|reg|regulation|b\.?tech|m\.?tech|mba|mca|bba|attendance|cse|ece|eee|it|me|ce|cs|sub|subject|[a-z]{2,4}\d{3}))/gi,
      "R24",
      "voice",
    ],
    [
      /\b(are|our|art)\s+(twenty|20)\b(?=\s+(?:sem|semester|syl|syllabus|reg|regulation|b\.?tech|m\.?tech|mba|mca|bba|attendance|cse|ece|eee|it|me|ce|cs|sub|subject|[a-z]{2,4}\d{3}))/gi,
      "R20",
      "voice",
    ],
    [
      /\b(are|our|art)\s+(twenty[\s-]?six|26)\b(?=\s+(?:sem|semester|syl|syllabus|reg|regulation|b\.?tech|m\.?tech|mba|mca|bba|attendance|cse|ece|eee|it|me|ce|cs|sub|subject|[a-z]{2,4}\d{3}))/gi,
      "R26",
      "voice",
    ],
    [/\b(sem|semester)\s+(won|one)\b/gi, "$1 1", "voice"],
    [/\b(sem|semester)\s+(too|two)\b/gi, "$1 2", "voice"],
    [/\b(sem|semester)\s+(tree|three)\b/gi, "$1 3", "voice"],
    [
      /\b(sem|semester)\s+(for|four)\b(?=$|[\s.,?!]|(?:res|result|results|syl|syllabus|sub|subj|subject|subjects|lab|labs|tt|timetable))/gi,
      "$1 4",
      "voice",
    ],
    [/\b(sill|sell|silly)\s+(bus|bass)\b/gi, "syllabus", "voice"],
    [/\btime\s+table\b/gi, "timetable", "shorthand"],
    [/\btime\s+tables\b/gi, "timetables", "shorthand"],
    [/\bexam\s+cel\b/gi, "exam cell", "typo"],
    [/\bcredits?\s+vaddu\b/gi, "without credits", "tenglish"],
    [/\bltp\s+vaddu\b/gi, "without ltp", "tenglish"],
    [/\bl\s*\/\s*t\s*\/\s*p\s+vaddu\b/gi, "without l/t/p", "tenglish"],
    [/\blabs?\s+vaddu\b/gi, "without labs", "tenglish"],
    [/\btheory\s+vaddu\b/gi, "without theory", "tenglish"],
    [/\bpdfs?\s+vaddu\b/gi, "without pdf", "tenglish"],
    [/\blinks?\s+vaddu\b/gi, "without links", "tenglish"],
    [/\bexamples?\s+vaddu\b/gi, "without examples", "tenglish"],
    [
      /\b((?:subject|course)\s+names?|pdf\s+links?|names?|titles?|links?|labs?|laboratories|theory|credits?|codes?|dates?|ltp|periods?)\s+(?:matrame|mathrame|maathrame)\b/gi,
      "only $1",
      "tenglish",
    ],
    [/\bcredits?\s+(?:kuda|kooda|kuuda)\b/gi, "include credits", "tenglish"],
    [/\blabs?\s+(?:kuda|kooda|kuuda)\b/gi, "include labs", "tenglish"],
    [/\bperiods?\s+(?:kuda|kooda|kuuda)\b/gi, "include periods", "tenglish"],
    [/\bltp\s+(?:kuda|kooda|kuuda)\b/gi, "include ltp", "tenglish"],
    // Multi-word phrasing shorthand & Repair.7 Tenglish formatting directives
    [/\bbold\s+ga\b/gi, "in bold", "tenglish"],
    [/\bseparate\s+ga\b/gi, "separately", "tenglish"],
    [/\bshort\s+ga\b/gi, "briefly", "tenglish"],
    [/\bclear\s+ga\b/gi, "clearly", "tenglish"],
    [/\btable\s+lo\b/gi, "in table format", "tenglish"],
    [/\bpoints?\s+lo\b/gi, "in points", "tenglish"],
    [/\bbullets?\s+lo\b/gi, "in bullet points", "tenglish"],
    [/\bnumbers?\s+lo\b/gi, "in numbered list", "tenglish"],
    [/\b([a-z0-9]+)\s+lo\s+(unit|u[1-6]|sem|semester)\b/gi, "$1 $2", "tenglish"],
    [/\bsub[\s-]?topics?\s+(?:matrame|mathrame|maathrame)\b/gi, "only subtopics", "tenglish"],
    [/\b(main\s+)?headings?\s+(?:matrame|mathrame|maathrame)\b/gi, "only $1headings", "tenglish"],
    [/\btopics?\s+(?:matrame|mathrame|maathrame)\b/gi, "only topics", "tenglish"],
    // Repair.7 Iteration 2 & 3: glued regulations/codes/units/branches, spoken regs, typos & Tenglish verbs
    [/\b(R\d{2})([A-Za-z]{2,}\d{0,3}[A-Za-z]?)\b/g, "$1 $2", "concat"],
    [/\b([A-Za-z]{2,4}\d{2,3}[A-Za-z]?)U([1-6])\b/gi, "$1 unit $2", "concat"],
    [
      /\b(CSE|ECE|EEE|IT|ME|CE|CSM|CSD|CSO|CSBS|AIDS|AI|MBA|MCA)(\d+(?:st|nd|rd|th))\b/gi,
      "$1 $2",
      "concat",
    ],
    [/\b([rR])\s+twenty\s+six\b/g, "R26", "voice"],
    [/\b([rR])\s+twenty\s+five\b/g, "R25", "voice"],
    [/\b([rR])\s+twenty\s+four\b/g, "R24", "voice"],
    [/\b([rR])\s+twenty\s+one\b/g, "R21", "voice"],
    [/\b([rR])\s+twenty\b/g, "R20", "voice"],
    [/\bdatabse\b/gi, "database", "typo"],
    [/\boperatng\b/gi, "operating", "typo"],
    [/\bartifical\b/gi, "artificial", "typo"],
    [/\bsoftwre\b/gi, "software", "typo"],
    [/\bsubt(?:opcs|pics|pcs|opics)\b/gi, "subtopics", "typo"],
    [/\b(?:hedings|headngs|headins|hdngs)\b/gi, "headings", "typo"],
    [/\b(?:withot|wthout|withut)\b/gi, "without", "typo"],
    [/\b(?:credts|crdts|credtis)\b/gi, "credits", "typo"],
    [/\b(?:tabulr|tble|tabl)\b/gi, "table", "typo"],
    [/\bunt\s+([1-6]|i{1,3}|iv|v|vi)\b/gi, "unit $1", "typo"],
    [/\blabratories\b/gi, "laboratories", "typo"],
    [/\bsemster\b/gi, "semester", "typo"],
    [/\b(?:subjcts|subjets|sbjcts)\b/gi, "subjects", "typo"],
    [/\btextboks\b/gi, "textbooks", "typo"],
    [/\boutcms\b/gi, "outcomes", "typo"],
    [/\bobjctives\b/gi, "objectives", "typo"],
    [/\bexperimnts\b/gi, "experiments", "typo"],
    [/\bsyllbs\b/gi, "syllabus", "typo"],
    [/\batendance\b/gi, "attendance", "typo"],
    [/\b([a-z0-9]+(?:\s+[a-z0-9]+)?)\s+\bu([1-6])\b/gi, "$1 unit $2", "shorthand"],
    [/\b(?:sub|subj|subjs|subs)\s+cred(?:s)?\b/gi, "subjects credits", "shorthand"],
    [/\b(?:sub|subj|subjs|subs)\s+names?\b/gi, "subject names", "shorthand"],
    [/\bfee\s+last\s+date\b/gi, "fee notification last date", "shorthand"],
    [/\b(?:no|dont|don't)\s+inc(?:lude)?\b/gi, "without", "shorthand"],
    [/\bw\/o\b/gi, "without", "shorthand"],
  ];

  for (const [rx, rep, kind] of rules) {
    s = s.replace(rx, (match, ...args) => {
      const replacement = rep.replace(/\$(\d)/g, (_, idx) => String(args[Number(idx) - 1] ?? ""));
      if (match.toLowerCase() !== replacement.toLowerCase()) {
        edits.push({ from: match, to: replacement, kind });
      }
      return replacement;
    });
  }
  return s;
}

function fuzzyMatchVocab(
  lower: string,
): { target: string; kind: NluEditKind; distance: number } | null {
  if (lower.length < 4 || PROTECTED_TOKENS.has(lower) || CANONICAL_VOCAB_SET.has(lower)) {
    return null;
  }

  // 1) Missing-vowel skeleton match (unique canonical match only)
  const hasLowVowels = (lower.match(/[aeiou]/g) ?? []).length <= 1;
  if (hasLowVowels && lower.length >= 4) {
    const sk = consonantSkeleton(lower);
    const hits = SKELETON_INDEX.get(sk);
    if (hits && hits.length === 1 && hits[0] && hits[0] !== lower) {
      return { target: hits[0], kind: "vowel", distance: 2 };
    }
  }

  // 2) Controlled Damerau-Levenshtein over CANONICAL_VOCAB
  const maxDist = lower.length <= 6 ? 1 : 2;
  let bestWord = "";
  let bestDist = maxDist + 1;
  let tie = false;

  for (const cand of CANONICAL_VOCAB) {
    if (Math.abs(cand.length - lower.length) > maxDist) continue;
    // First-character guard for short words (len <= 5) prevents overcorrection like "mark" -> "park"
    if (lower.length <= 5 && cand[0] !== lower[0]) continue;
    const d = damerauLevenshtein(lower, cand);
    if (d > 0 && d < bestDist) {
      bestDist = d;
      bestWord = cand;
      tie = false;
    } else if (d === bestDist && cand !== bestWord) {
      tie = true;
    }
  }

  if (bestWord && !tie && bestDist <= maxDist) {
    return { target: bestWord, kind: "typo", distance: bestDist };
  }
  return null;
}

export function normalizeStudentQuery(rawInput: string): NormalizedQueryResult {
  const original = String(rawInput ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!original) {
    return {
      original,
      normalized: "",
      edits: [],
      tenglishDetected: false,
      confidenceLevel: "low",
      confidenceScore: 0,
      hasUncertainTypo: false,
    };
  }

  const edits: NluEdit[] = [];
  let tenglishDetected = false;

  // Step 1: Split safe academic concatenations (preserves subject codes & regulations!)
  let working = splitConcatenations(original, edits);

  // Step 2: Voice-transcription, multi-word Tenglish constraints & multi-word shorthand
  const beforePhrases = edits.length;
  working = normalizeVoiceAndPhrases(working, edits);
  if (edits.slice(beforePhrases).some((e) => e.kind === "tenglish")) {
    tenglishDetected = true;
  }

  const lowerFull = working.toLowerCase();
  const hasAcademicContext =
    /\b(r\s*[-_.]?\s*\d{2}|sem|semester|b\.?tech|m\.?tech|mba|mca|bba|cse|ece|eee|it|me|ce|csbs|csd|csm|cso|aids|ai|chemical|qtc|exam|mid|supply|supple|regular|revised|1-1|1-2|2-1|2-2|3-1|3-2|4-1|4-2|1st|2nd|3rd|4th|5th|6th|7th|8th|attendance|medical|condonation|academic|20\d{2}|odd|even|fee|syllabus|lab)\b/.test(
      lowerFull,
    );

  // Step 3: Token-level entity-protected normalization
  const rawTokens = working.split(/\s+/);
  const outTokens: string[] = [];
  let uncertainCount = 0;

  for (let i = 0; i < rawTokens.length; i++) {
    const rawTok = rawTokens[i]!;
    const leadMatch = rawTok.match(/^([^a-zA-Z0-9/]+)?(.*?)([^a-zA-Z0-9]+)?$/);
    const lead = leadMatch?.[1] ?? "";
    const core = leadMatch?.[2] ?? rawTok;
    const trail = leadMatch?.[3] ?? "";
    const lower = core.toLowerCase();
    const prevLower = (rawTokens[i - 1] ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const nextLower = (rawTokens[i + 1] ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

    if (!core || isEntityToken(core)) {
      outTokens.push(rawTok);
      continue;
    }

    // Tenglish drop verbs ("cheppu", "kavali", "ivvu", "pampu", "chupinchu")
    if (TENGLISH_DROP_VERBS.has(lower)) {
      tenglishDetected = true;
      edits.push({ from: core, to: "", kind: "tenglish" });
      continue;
    }

    // Tenglish mapped constraint/question words ("matrame" -> "only", "vaddu" -> "without", "ekkada" -> "where")
    if (TENGLISH_MAP[lower]) {
      tenglishDetected = true;
      const rep = TENGLISH_MAP[lower]!;
      edits.push({ from: core, to: rep, kind: "tenglish" });
      outTokens.push(`${lead}${rep}${trail}`);
      continue;
    }

    // Explicit exact typo / missing-vowel map
    if (EXACT_TYPO_MAP[lower]) {
      const rep = EXACT_TYPO_MAP[lower]!;
      edits.push({ from: core, to: rep, kind: "typo" });
      outTokens.push(`${lead}${rep}${trail}`);
      continue;
    }

    // Context-aware shorthand expansions
    if (lower === "syl" || lower === "syll" || lower === "sylla") {
      edits.push({ from: core, to: "syllabus", kind: "shorthand" });
      outTokens.push(`${lead}syllabus${trail}`);
      continue;
    }
    if (lower === "subj" || lower === "subjs" || lower === "subs") {
      edits.push({ from: core, to: "subjects", kind: "shorthand" });
      outTokens.push(`${lead}subjects${trail}`);
      continue;
    }
    if (
      lower === "sub" &&
      hasAcademicContext &&
      !["category", "clause", "section", "point", "unit"].includes(nextLower)
    ) {
      edits.push({ from: core, to: "subject", kind: "shorthand" });
      outTokens.push(`${lead}subject${trail}`);
      continue;
    }
    if (lower === "cred" || lower === "creds") {
      edits.push({ from: core, to: "credits", kind: "shorthand" });
      outTokens.push(`${lead}credits${trail}`);
      continue;
    }
    if (lower === "notif" || lower === "notifs" || lower === "noti") {
      edits.push({ from: core, to: "notifications", kind: "shorthand" });
      outTokens.push(`${lead}notifications${trail}`);
      continue;
    }
    if (lower === "reval") {
      edits.push({ from: core, to: "revaluation", kind: "shorthand" });
      outTokens.push(`${lead}revaluation${trail}`);
      continue;
    }
    if (lower === "tt" && hasAcademicContext) {
      edits.push({ from: core, to: "timetable", kind: "shorthand" });
      outTokens.push(`${lead}timetable${trail}`);
      continue;
    }
    // Guard: "res" -> "results" ONLY in exam/semester/academic context (never in arbitrary English prose)
    if (lower === "res" && hasAcademicContext) {
      edits.push({ from: core, to: "results", kind: "shorthand" });
      outTokens.push(`${lead}results${trail}`);
      continue;
    }
    if (lower === "cal" && hasAcademicContext) {
      edits.push({ from: core, to: "calendar", kind: "shorthand" });
      outTokens.push(`${lead}calendar${trail}`);
      continue;
    }
    if (
      (lower === "att" || lower === "attend") &&
      (hasAcademicContext ||
        /\b(rule|rules|min|minimum|shortage|75|65|calc|percent|percentage|classes|%)\b/.test(
          `${prevLower} ${nextLower}`,
        ))
    ) {
      edits.push({ from: core, to: "attendance", kind: "shorthand" });
      outTokens.push(`${lead}attendance${trail}`);
      continue;
    }
    if (
      (lower === "cond" || lower === "condo") &&
      (hasAcademicContext || /\b(att|attendance|medical|fee|65|shortage)\b/.test(lowerFull))
    ) {
      edits.push({ from: core, to: "condonation", kind: "shorthand" });
      outTokens.push(`${lead}condonation${trail}`);
      continue;
    }
    // Guard: "reg" -> "regulation" only when NOT "reg no" / "reg number" / "reg exam" / "regular"
    if (
      lower === "reg" &&
      !["no", "num", "number", "id", "exam", "exams", "and", "or"].includes(nextLower) &&
      !["supply", "supple", "supplementary"].includes(prevLower) &&
      /\b(r\d{2}|btech|mtech|mba|mca|bba|rule|rules|attendance|cgpa|sgpa|which|what|all|compare)\b/.test(
        lowerFull,
      )
    ) {
      edits.push({ from: core, to: "regulation", kind: "shorthand" });
      outTokens.push(`${lead}regulation${trail}`);
      continue;
    }
    // Guard: "sem" stays "sem" (all downstream parsers already recognize "sem" + "semester"),
    // avoiding overcorrecting "sem" inside unexpected contexts!

    // Protected or already-known token -> leave untouched!
    if (PROTECTED_TOKENS.has(lower) || CANONICAL_VOCAB_SET.has(lower)) {
      outTokens.push(rawTok);
      continue;
    }

    // Controlled fuzzy match for remaining typos
    const fuzzy = fuzzyMatchVocab(lower);
    if (fuzzy) {
      if (fuzzy.distance >= 2) uncertainCount++;
      edits.push({ from: core, to: fuzzy.target, kind: fuzzy.kind });
      outTokens.push(`${lead}${fuzzy.target}${trail}`);
      continue;
    }

    outTokens.push(rawTok);
  }

  const normalized = outTokens
    .join(" ")
    .replace(/\s+([?.!,;:])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

  // Compute deterministic confidence score (1.0 clean exact, slight discount per fuzzy edit)
  let score = 0.98;
  for (const e of edits) {
    if (e.kind === "concat" || e.kind === "shorthand") score -= 0.02;
    else if (e.kind === "tenglish") score -= 0.03;
    else if (e.kind === "voice") score -= 0.05;
    else if (e.kind === "typo") score -= 0.04;
    else if (e.kind === "vowel") score -= 0.06;
  }
  if (uncertainCount >= 2) score -= 0.12;
  score = Math.max(0.35, Math.min(0.99, Math.round(score * 100) / 100));

  const confidenceLevel: NluConfidenceLevel =
    score >= 0.8 ? "high" : score >= 0.55 ? "medium" : "low";

  return {
    original,
    normalized: normalized || original,
    edits,
    tenglishDetected,
    confidenceLevel,
    confidenceScore: score,
    hasUncertainTypo: uncertainCount > 0,
  };
}
