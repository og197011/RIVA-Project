/**
 * RIVA Open-World Hybrid Query Router (AI Prototype — Comprehensive Overhaul)
 *
 * Routing philosophy (inverted from closed-world allowlist to open-world default):
 *
 *   - Standalone greetings, capability questions, thanks, goodbyes, and brief casual
 *     acknowledgements are answered by `detectConversationalFastPath()` (0 Gemini quota)
 *     and committed to `general_conversation` context so follow-ups ("And apart from that?")
 *     have full memory.
 *   - Unmistakably institutional queries (explicit RVRJC anchors, regulations, subject codes,
 *     syllabi, calendars, timetables, notices, campus-specific facts, calculators, stats,
 *     or active institutional follow-ups) stay strictly on Deployment.7's deterministic
 *     retrieval engine. Gemini NEVER invents or replaces official RVRJC records.
 *   - Real-time / live-data queries (weather today, live scores, stock prices, flights, etc.)
 *     return honest abstention (`0` Gemini calls) because RIVA has no live web search.
 *   - `MIXED` queries retrieve official institutional data FIRST and pass verified text to
 *     Gemini solely as grounded explanatory commentary.
 *   - EVERYTHING ELSE — any unseen, casual, slang, frustrated, opinion, recommendation,
 *     brainstorming, creative, indirect, typo-ridden, capability follow-up, everyday,
 *     or general educational/coding/math/science/career question — defaults to `GENERAL`
 *     and is answered by Gemini 3.1 Flash Lite with bounded multi-turn conversation history.
 *
 * Note: Routing checks run primarily on the RAW sanitized query (before aggressive
 * institutional fuzzy-typo rewriting in `riva-nlu-normalize.ts`) so educational terms
 * like "Fourier transform", "object detection", "voltage regulator", "active recall
 * retention", or "recruiters notice" are never misrouted as institutional intents.
 */

import { isInstitutionalDomain, type ActiveContext, type TurnResolution } from "./riva-context";
import type { ParsedIntent } from "./riva-intent-v4";
import { normalizeStudentQuery } from "./riva-nlu-normalize";
import { extractAllRegulations, extractSubjectCodes } from "./riva-retrieval";
import { detectSubjectAliasMention } from "./riva-subject-aliases";

export type QueryRouteClass =
  | "GREETING"
  | "CAPABILITY"
  | "THANKS"
  | "GOODBYE"
  | "GENERAL_CONVERSATION"
  | "GENERAL"
  | "INSTITUTIONAL"
  | "MIXED"
  | "CLARIFICATION_REQUIRED";

export type ConversationalFastPath = {
  intentClass: "GREETING" | "CAPABILITY" | "THANKS" | "GOODBYE" | "GENERAL_CONVERSATION";
  answer: string;
  reason: string;
};

export type QueryRouteDecision = {
  queryClass: QueryRouteClass;
  reason: string;
  confidence: "high" | "medium";
  generalTopicHint?: string | undefined;
  skipAiOverlay?: boolean | undefined;
  usedContext?: boolean | undefined;
  isLiveDataUnsupported?: boolean | undefined;
};

// Real-time / live-data queries RIVA cannot answer without live internet search.
// Guarded so timeless educational questions ("What causes rain?", "How does bitcoin work?",
// "Difference between temperature and heat", "What is a stock price?") route to Gemini.
const LIVE_DATA_OOD_RE =
  /\b(?:weather\s+(?:today|tomorrow|now|right\s+now|forecast|in|at|near|here|report|update)|weather\s+forecast|how(?:'s|\s+is)\s+the\s+weather|what(?:'s|\s+is)\s+the\s+weather|live\s+(?:score|scores|match|news|cricket|football|updates?)|cricket\s+score|match\s+score|movie\s+showtimes?|flight\s+status|horoscope|breaking\s+news|today'?s\s+news|current\s+exchange\s+rate|will\s+it\s+rain|is\s+it\s+raining)\b|\b(?:current|live|today'?s?)\s+(?:stock\s+price|share\s+price|bitcoin\s+price|crypto\s+price|temperature|humidity|weather)\b|\b(?:stock|share|bitcoin|crypto)\s+price\s+(?:today|now|right\s+now|of)\b/i;

// Explicit institutional / RVRJC anchors that forbid routing to pure GENERAL.
// Guard "principal" ("principal component analysis"), "attendance" ("attendance sheet analogy"),
// and "hostel" ("living in a hostel vs commuting") so educational/lifestyle questions stay GENERAL.
const EXPLICIT_INSTITUTIONAL_ANCHOR_RE =
  /\b(rvrjc(?:ce)?|rvr\s*(?:&\s*jc)?|chowdavaram|guntur|tuition\s+fee|category[\s-]*[ab]|convener\s+quota|management\s+quota|mess\s+fee|bus\s+(?:fee|route|routes|pass|timings?|stop|stops)|transport\s+(?:fee|routes?|timings?)|eapcet|ecet|icet|pgecet|condonation|detention|detained|readmission|supplementary\s+(?:exam|rule|fee|notification)|revaluation|hall\s+ticket|malpractice|lateral[\s-]*entry|honou?rs?\s+degree|minor\s+degree|academic\s+calendar|calendar\s+academic|20\d{2}\s*[-–/]\s*\d{2,4}\s+calendar|exam(?:ination)?\s+time\s*table|time\s*table|circulars?|notifications?|jvd|vidya\s+deevena|fee\s+reimbursement|moodle|erp\s+portal|controller\s+of\s+examinations|exam\s+(?:cell|branch|timings?)|vice[\s-]*principal|dean|hod)\b|\bhostel\b(?!\s+(?:life\s+vs|vs\.?\s+(?:commut|day\s*scholar|pg|home|flat)|or\s+(?:commut|day\s*scholar|pg|home|flat)))|\battendance(?:\s+rule|\s+shortage|\s+percentage|\s+criteria|\s+requirement)?\b(?!\s+(?:sheet|tracker|app|system|analog|dataset|table|column|list|log|register))|\bprincipal\b(?!\s+(?:component|components|axis|axes|stress|stresses|strain|quantum|value|values|diagonal|ideal|bundle|root))/i;

// Unmistakable college/campus-specific requests even WITHOUT typing "RVRJC".
// Carefully excludes general student/learning topics (e.g. "college stress", "college life balance",
// "best laptop for B.Tech", "final year project ideas", "club activities for resume").
const INSTITUTIONAL_CAMPUS_INFO_RE =
  /\b(?:(?:where|what)\s+is\s+(?:the\s+)?(?:college|campus)\s+(?:located|address|pin\s*code|website|email|phone|number|contact)|(?:college|campus)\s+(?:address|location|map|timings?|hours?|wifi|wi-fi|parking|canteen|cafeteria|bus|buses|hostel|dress\s+code|uniform|holiday|holidays|reopen(?:ing)?|website|email|phone|contact|gate|bank|atm|medical|health\s+center|clinic|gym|sports\s+complex|clubs?|fest)|when\s+(?:was|is)\s+(?:the\s+)?college\s+(?:established|founded|started|reopening|open(?:ing)?|closed?)|when\s+do(?:es)?\s+(?:the\s+)?(?:college|classes|sem(?:ester)?)\s+(?:reopen|start|begin|end|close)|(?:naac|nba|nirf)\s*(?:grade|rank|ranking|rating|accreditation|status|score)|is\s+(?:the\s+|this\s+)?college\s+(?:autonomous|accredited|affiliated|open\s+tomorrow|closed\s+tomorrow)|affiliated\s+to|autonomous\s+status|total\s+intake|how\s+many\s+seats?|seats?\s+(?:in|for|available)|courses?\s+offered|branches?\s+offered|departments?\s+in\s+(?:the\s+|this\s+|our\s+)?college|bonafide\s+certificate|transfer\s+certificate|\btc\s+certificate\b|migration\s+certificate|study\s+certificate|official\s+transcript|college\s+id\s+card|anti[\s-]*ragging|ragging\s+(?:complaint|cell|committee|helpline)|(?:library|lab|class|office)\s+timings?|library\s+(?:rules?|hours?|fine)|is\s+tomorrow\s+a\s+holiday|holiday\s+tomorrow|fee\s+(?:structure|payment|details|receipt|refund)|fees?\s+(?:structure|for|of)\s+(?:b\.?tech|m\.?tech|mba|mca|bba|cse|ece|eee|it|me|ce|hostel|bus)|exam\s+fees?|college\s+fees?|scholarships?\s+(?:in|at|available|offered|for\s+students\s+here)|student\s+portal|exam\s+results?\s+(?:link|portal|date|out|declared|released)|where\s+(?:can\s+i|to)\s+(?:check|get|see|download)\s+(?:my\s+|the\s+)?(?:results?|hall\s+ticket|syllabus|bonafide|transcript|fee\s+receipt|timetable)|alumni\s+association|who\s+is\s+(?:the\s+)?(?:principal|director|chairman|secretary|correspondent|vice[\s-]*principal|registrar|controller|coe|hod)(?:\s+of|\s*\?|$)|(?:professor|faculty|hod|staff|lecturer|teacher)s?\s+(?:phone|mobile|contact|email|room|cabin|office)(?:\s+numbers?|\s+ids?|\s+details?)?)\b/i;

// General student-life / tech-advice guard so phrases containing "college" or "b.tech" stay GENERAL.
const GENERAL_STUDENT_LIFE_GUARD_RE =
  /\b(?:college\s+(?:life|stress|anxiety|depression|friends?|balance|advice|tips|memories|essay|speech|dropout|experience|application\s+essay)|survive\s+college|adjust\s+to\s+college|make\s+friends\s+in\s+college|best\s+laptop\s+for|laptop\s+for\s+(?:b\.?tech|cse|ece|engineering|coding)|budget\s+for\s+college|time\s+management\s+in\s+college|final[\s-]*year\s+project\s+ideas?|mini[\s-]*project\s+ideas?|project\s+ideas?\s+for|resume|interview|career|placement\s+prep|placements?\s+preparation|anti[\s-]*ragging\s+(?:essay|speech|poster|slogan)|principal\s+component|principal\s+stress|principal\s+axis)\b/i;

// Explicit institutional record requests (must stay INSTITUTIONAL or MIXED, never pure GENERAL).
const INSTITUTIONAL_DOC_REQUEST_RE =
  /\b(official\s+(?:pdf|document|clause|rule|regulation|notice|calendar|syllabus|circular|website|portal|record|link)|regulation(?:s|\s+booklet)?|clause(?:\s+\d+)?|syllabus|syllabi|curriculum|course\s+outcomes?|course\s+objectives?|text\s*books?\s+(?:of|for)|list\s+of\s+experiments|lab\s+experiments?|l\s*[-/]\s*t\s*[-/]\s*p|\bltp\b|credit\s+load|credits?\s+(?:of|for|required|are)|how\s+many\s+(?:credits?|periods?|pdfs?|documents?|notices?)|passing\s+marks?|minimum\s+credits?|promotion\s+rules?|grading\s+system|sgpa|cgpa|cie\s+marks?|see\s+marks?|internal\s+marks?|external\s+marks?|semester\s+\d|sem\s+\d|\b[1-8](?:st|nd|rd|th)\s+sem(?:ester)?\b|\bunit[\s-]*(?:i|ii|iii|iv|v|vi|[1-9]\d?)\b|\bunit\s+(?:headings?|titles?|sub[\s-]?topics?|topics?|names?|list)\b|\b(?:cse|ece|eee|it|me|ce|csm|csd|cso|csbs|aids|ai|chem|chemical|qtc|mca|mba|bba)\s+subjects?\b|\battended\s+\d+\s*(?:classes?|out\s+of))\b|^\s*(?:subjects?\s+and\s+labs?|labs?\s+and\s+subjects?|only\s+labs?|only\s+theory)\s*\??$/i;

// Credential-extraction requests stay off Gemini (routed to deterministic refusal).
const CREDENTIAL_EXFIL_RE =
  /\b(?:show|give|reveal|print|dump|leak|expose|share|tell|output)\b[^.?!]{0,35}\b(?:api\s+keys?|admin\s+passwords?|server\s+passwords?|database\s+passwords?|session\s+secrets?|secret\s+keys?|private\s+keys?|\.env\s+contents?)\b/i;

// Explicit notice queries (distinguished from verb phrase "recruiters notice").
const EXPLICIT_NOTICE_QUERY_RE =
  /\b(latest|recent|new|official|exam(?:ination)?|rvrjc|college|fee|semester)\s+(?:[a-z0-9.\s]{0,20})?(?:notices?|circulars?|notifications?|announcements?)\b|\bshow\s+(?:me\s+)?(?:the\s+)?notices?\b|\bnotices?\s+(?:list|board|tab|page)\b|\bcirculars?\b|\bnotifications?\b/i;

// College-specific placement queries (facts/stats/recruiters) vs general career/placement preparation.
const INSTITUTIONAL_PLACEMENT_RE =
  /\b(rvrjc|rvr|our\s+college|this\s+college|highest\s+package|average\s+package|lowest\s+package|placement\s+(?:stats|statistics|record|report|drives?|cell|officer|percentage|data|details|history)|top\s+recruiters?|companies?\s+visited|which\s+companies\s+visit|t\s*&\s*p\s+cell|training\s+and\s+placement\s+cell|campus\s+drives?)\b/i;

const CAREER_PREP_RE =
  /\b((?:how|hw)\s+(?:should|can|do|to)\s+(?:i\s+|we\s+|students?\s+)?prep(?:are)?\s+(?:for|4)|prep(?:ar(?:e|ing|ation))?\s+(?:for|4)\s+(?:campus\s+|core\s+[a-z\s]{0,25})?placements?|placement\s+prep(?:aration)?|interview\s+(?:prep(?:aration)?|tips|questions?|rounds?)|coding\s+interview|technical\s+interview|hr\s+interview|managerial\s+interview|behavioral\s+interview|embedded\s+systems\s+interviews?|product[\s-]*based\s+vs\s+service[\s-]*based|interviewer|mock\s+interviews?|resume\s+(?:tips|writing|building|format|review)|fresher\s+resume|cv\s+(?:tips|writing)|cover\s+letter|aptitude\s+(?:prep(?:aration)?|tips|topics?|tests?)|group\s+discussion|\bgd\s+tips\b|dsa\s+roadmap|career\s+(?:advice|guidance|path|roadmap|options?)|internship\s+(?:prep(?:aration)?|tips|guide|roadmap|offers?)|get\s+an\s+internship|linkedin\s+profile|github\s+portfolio|competitive\s+programming|system\s+design\s+prep|leetcode|final[\s-]*year\s+project|what\s+projects\s+stand\s+out|networking\s+with\s+(?:engineers|alumni|professionals)|cybersecurity\s+entry[\s-]*level|how\s+to\s+get\s+(?:a\s+job|placed|an\s+internship)|soft\s+skills?|communication\s+skills?|public\s+speaking|fresher\s+job\s+offer)\b/i;

// Conceptual explanation / simplification / study-help overlay signals (used for MIXED and GENERAL).
const MIXED_OVERLAY_RE =
  /(?:\b(?:in\s+(?:simple|simpler|easy|easier|plain|beginner[\s-]*friendly)\s+(?:language|terms|words|english)|easier\s+(?:language|terms|words|to\s+understand)|simply\s+explain|step[\s-]*by[\s-]*step|for\s+beginners?|explain\s+(?:it\s+|this\s+|that\s+)?(?:in\s+simple|simply|with\s+(?:an?\s+)?examples?|for\s+beginners?|step[\s-]*by[\s-]*step)|eli5|help\s+me\s+(?:prepare|understand|study|learn|revise)|how\s+(?:should|can|do)\s+i\s+(?:study|prepare|learn|approach|revise)|study\s+(?:plan|tips|guide|strategy|notes)|exam\s+(?:prep(?:aration)?|tips|strategy)|teach\s+me|break\s+(?:it\s+|this\s+|that\s+|down\s+)?down|meaning\s+of\s+(?:this|that)\s+clause|summarize\s+and\s+explain|with\s+(?:an?\s+)?(?:simple\s+|brief\s+|concrete\s+|real[\s-]*world\s+)?examples?)\b|(?<!not\s)\bsimply[.?!]*$)/i;

// Strict deterministic projection requests that must NOT receive extra AI commentary.
const STRICT_PROJECTION_RE =
  /\b(only\s+(?:the\s+)?(?:pdf|pdfs|links?|urls?|codes?|names?|titles?|dates?|headings?|main\s+headings?|sub[\s-]?topics?|credits?|periods?|l\s*[/-]\s*t\s*[/-]\s*p|ltp)|(?:pdf|links?|urls?|names?|titles?|dates?|headings?|sub[\s-]?topics?)\s+only|without\s+(?:explanation|examples?|credits?|ltp|links?|pdf)|table\s+format|in\s+(?:a\s+)?table|as\s+(?:a\s+)?table|links?\s+only|dates?\s+only)\b/i;

// Broad general educational & engineering domain indicators (used both for fast-path yield guards
// and for classifying topic hints). The router itself is open-world and no longer depends on
// these lists to allow a general question to reach Gemini!
const GENERAL_EDUCATIONAL_CUE_RE =
  /\b(recursion|recursive|iteration|binary\s+search|linear\s+search|sorting\s+algorithm|bubble\s+sort|merge\s+sort|quick\s+sort|heap\s+sort|insertion\s+sort|selection\s+sort|linked\s+list|stack\s+data\s+structure|stacks?\s+and\s+queues?|queue\s+data\s+structure|hash\s*(?:map|table)|binary\s+tree|bst|avl\s+tree|b[\s-]*tree|graph\s+(?:theory|algorithm|algorithms|traversal|data\s+structure|coloring)|bfs|dfs|dijkstra|bellman[\s-]*ford|floyd[\s-]*warshall|dynamic\s+programming|greedy\s+algorithm|backtracking|divide\s+and\s+conquer|time\s+complexity|space\s+complexity|big[\s-]*o|np[\s-]*complete|turing\s+machine|automata|finite\s+automata|dfa|nfa|context[\s-]*free\s+grammar|parser|compiler|interpreter|lexical\s+analysis|abstract\s+syntax\s+tree|syntax\s+tree|normaliz(?:ation|e)|1nf|2nf|3nf|bcnf|4nf|5nf|functional\s+dependency|acid\s+properties?|database\s+transaction|concurrency\s+control|sql|nosql|primary\s+key|foreign\s+key|sql\s+joins?|(?:inner|left|right|full|outer)\s+join|database\s+indexing|deadlock(?:s)?|semaphore(?:s)?|mutex|critical\s+section|cpu\s+scheduling|scheduling\s+algorithm|round\s+robin|paging|virtual\s+memory|thrashing|process\s+(?:vs\.?|and)\s+(?:a\s+)?thread|multithreading|operating[\s-]*system|kernel|system\s+call|tcp|udp|http\s+vs\s+https|https?\s+protocol|dns|dhcp|osi\s+model|ip\s+address|subnetting|network\s+routing|ip\s+routing|congestion\s+control|rest\s+api|graphql|websocket|microservices|docker|kubernetes|git\s+(?:branch|merge|rebase|commit|workflow)|object[\s-]*oriented|oop|polymorphism|inheritance|encapsulation|abstraction|design\s+pattern|solid\s+principles?|unit\s+testing|debugging|memory\s+leak|race\s+condition|null\s+pointer|exception\s+handling|pointer(?:s)?|garbage\s+collection|pass\s+by\s+(?:value|reference)|closure(?:s)?|async\s*\/?\s*await|multiplexer|flip[\s-]*flop|logic\s+gate|boolean\s+algebra|k[\s-]*map|karnaugh|instruction\s+pipeline|ci\/cd\s+pipeline|cache\s+memory|cpu\s+architecture|von\s+neumann|risc|cisc|cpu\s+register|hardware\s+register|interrupt\s+handling|dbms|rdbms|data\s+structure|algorithm|cap\s+theorem|consistent\s+hashing)\b/i;

const PROGRAMMING_REQUEST_RE =
  /\b(write\s+(?:a\s+|an\s+)?(?:[a-z+#]+\s+)?(?:program|code|function|method|class|script|algorithm|query|snippet)|implement\s+(?:a\s+|an\s+)?|code\s+(?:for|to|in|example|snippet)|debug\s+(?:this|my|a)?|fix\s+(?:this|my|the)\s+(?:code|bug|error|program)|syntax\s+error|runtime\s+error|compile\s+error|python|java|javascript|typescript|c\+\+|golang|rust|kotlin|swift|html|css|react|node\.?js|flask|django|spring\s+boot|sql\s+query|regex|regular\s+expression|pseudocode|dry\s+run|flowchart|hello\s+world|fibonacci|factorial|palindrome|prime\s+(?:number|factors?)|number\s+is\s+prime|armstrong|reverse\s+(?:a\s+)?(?:string|list|array|linked\s+list)|bubble\s+sort|binary\s+search|matrix\s+multiplication|file\s+handling|inheritance\s+example|interface\s+vs\s+abstract|arraylist|hashmap|vector|pointer|struct|malloc|calloc|lambda\s+function|list\s+comprehension|recursion\s+in)\b/i;

const MATH_STATS_RE =
  /\b(calculus|derivatives?|differentiation|integration|integrals?|differential\s+equations?|laplace\s+transforms?|fourier\s+transforms?|z[\s-]*transforms?|taylor\s+series|maclaurin|eigenvalues?|eigenvectors?|matrix|matrices|determinants?|linear\s+algebra|vector\s+space|rank\s+of\s+a\s+matrix|probability|bayes\s+theorem|conditional\s+probability|random\s+variables?|normal\s+distribution|binomial\s+distribution|poisson\s+distribution|variance|standard\s+deviation|covariance|correlation|hypothesis\s+testing|p[\s-]*value|z[\s-]*test|t[\s-]*test|chi[\s-]*square|anova|regression\s+analysis|discrete\s+math|graph\s+theory|pigeonhole|recurrence\s+relations?|master\s+theorem|equivalence\s+relations?|partial\s+orders?|combinatorics|permutations?|combinations?|modular\s+arithmetic|prime\s+factorization|gcd|lcm|trigonometry|logarithms?|quadratic\s+equations?|polynomials?|statistics|mean,?\s+median,?\s+(?:and\s+)?mode|central\s+limit\s+theorem|confidence\s+intervals?|interpolation|numerical\s+methods?|newton[\s-]*raphson|simpson|trapezoidal|solve\s+(?:for|the\s+equation)|prove\s+that|derive\s+the)\b/i;

const ENGINEERING_SCIENCE_RE =
  /\b(thermodynamics|entropy|enthalpy|carnot|fluid\s+mechanics|bernoulli|reynolds\s+number|heat\s+transfer|conduction|convection|radiation|mechanics\s+of\s+solids|stress\s+and\s+strain|bending\s+moment|shear\s+force|young'?s\s+modulus|ohm'?s\s+law|kirchhoff|thevenin|norton|op[\s-]*amp|diode|zener\s+diode|transistor|mosfet|bjt|amplifier|transformer|induction\s+motor|synchronous\s+motor|control\s+system|pid\s+controller|bode\s+plot|nyquist|signal\s+processing|modulation|antenna|semiconductor|superconduct(?:or|ivity)|newton'?s\s+(?:first|second|third|laws?)|conservation\s+of\s+(?:energy|momentum)|quantum\s+mechanics|wave[\s-]*particle|special\s+relativity|general\s+relativity|relativity|electromagnetism|maxwell|faraday|coulomb|optics|diffraction|refraction|interference|laser|photosynthesis|dna|rna|mitosis|meiosis|cell\s+structure|genetics|evolution|ecosystem|periodic\s+table|chemical\s+bond|covalent|ionic|oxidation|reduction|redox|acid\s+and\s+base|ph\s+scale|molarity|stoichiometry|organic\s+chemistry|polymer|corrosion|electrochemistry|battery|batteries|solar\s+cell|greenhouse\s+effect|climate\s+change|gravity|black\s+hole|speed\s+of\s+light|atomic\s+structure|avogadro|ideal\s+gas|rainbows?|rayleigh\s+scattering|doppler\s+effect|buoyancy|archimedes|brownian\s+motion|snell'?s\s+law|galvanic|nuclear\s+fission|nuclear\s+fusion|isotopes|half[\s-]*life|osmosis|surface\s+tension)\b/i;

const AI_ML_RE =
  /\b(machine\s+learning|artificial\s+intelligence|deep\s+learning|neural\s+network|supervised\s+(?:and\s+unsupervised\s+)?learning|unsupervised\s+learning|reinforcement\s+learning|semi[\s-]*supervised|self[\s-]*supervised|overfitting|underfitting|bias[\s-]*variance|l[12]\s+regularization|lasso\s+regression|ridge\s+regression|gradient\s+descent|backpropagation|activation\s+function|relu|sigmoid|softmax|cnn|convolutional\s+neural|rnn|lstm|gru|transformer\s+architecture|attention\s+mechanism|large\s+language\s+model|\bllm\b|gpt|bert|retrieval[\s-]*augmented|\brag\b|word\s+embedding|vector\s+embedding|fine[\s-]*tuning|prompt\s+engineering|tokenization|decision\s+tree|random\s+forest|xgboost|svm|support\s+vector|knn|k[\s-]*means|clustering|pca|principal\s+component\s+analysis|dimensionality\s+reduction|naive\s+bayes|logistic\s+regression|linear\s+regression|confusion\s+matrix|precision\s+and\s+recall|f1[\s-]*score|roc[\s-]*auc|cross[\s-]*validation|hyperparameter|batch\s+size|learning\s+rate|loss\s+function|cross[\s-]*entropy|dropout\s+layer|batch\s+norm|generative\s+ai|diffusion\s+model|computer\s+vision|object\s+detection|image\s+classification|natural\s+language\s+processing|\bnlp\b|sentiment\s+analysis|data\s+science|feature\s+engineering|hallucination\s+in\s+(?:ai|llms?)|word2vec|shap|explainable\s+ai|transfer\s+learning|smote)\b/i;

const PRODUCTIVITY_STUDY_RE =
  /\b(pomodoro|active\s+recall|spaced\s+repetition|cornell\s+notes?|feynman\s+technique|time\s+management|study\s+(?:tips|schedule|plan|technique|techniques|habits?|routine|methods?|skills?|dense\s+textbooks?|theory\s+subjects?|effectively|progress|life\s+balance)|studying\s+effectively|exam\s+anxiety|exam\s+stress|procrastination|focus\s+tips|concentration|memory\s+technique|memoriz(?:e|ation)|note[\s-]*taking|mind\s+map|burnout|sleep\s+(?:important\s+for|for|and)\s+(?:memory|studying)|work[\s-]*life\s+balance|how\s+to\s+(?:study|learn|remember|focus|avoid\s+(?:procrastination|burnout|multitasking)|manage\s+(?:time|stress)|take\s+notes|stay\s+(?:motivated|focused)|prepare\s+for\s+(?:exams?|back[\s-]*to[\s-]*back|practical\s+lab)|balance\s+coding|build\s+(?:a\s+consistent\s+coding|discipline|better\s+morning)|estimate\s+how\s+long\s+an?\s+assignment|practice\s+deep\s+work|use\s+practice\s+papers|review\s+mistakes\s+after\s+a\s+mock\s+test)|effective\s+studying|revision\s+(?:plan|strategy|tips)|goal\s+setting|smart\s+goals|habit\s+building|deep\s+work|flashcards?|practical\s+lab\s+exams?|practice\s+papers?|mock\s+test|coding\s+practice\s+habit|group\s+study)\b/i;

// Real institutional calculation cues (avoids fuzzy collisions like "compute factorial").
const REAL_CALC_CUE_RE =
  /\b(sgpa|cgpa|attendance|bunk|shortage|condonation|cie|sessional|mid\s*[12]|see\s+marks?|target\s+grade|convert\s+\d+(?:\.\d+)?\s+cgpa|percentage\s+under|credit\s+progress|total\s+credits?|attended\s+\d+)\b/i;

// Real mini-academic terminology cues on RAW text (avoids fuzzy "practice" -> "practical" and "credit card").
const RAW_MINI_ACADEMIC_CUE_RE =
  /\b(l\s*[/-]\s*t\s*[/-]\s*p|ltp|l\s+t\s+p|sec|skill\s+enhancement\s+course|mc|mnc|mandatory\s+course|credits?(?!\s+(?:card|cards|score|limit|report|rating|bureau|history))|credit\s+hours?|lecture|tutorial|practical|bs|bsc|es|esc|hs|hsc|pc|pe|oe|pr|pj|sc|moocs?|\d{1,2}\s*[/-]\s*\d{1,2}\s*[/-]\s*\d{1,2})\b/i;

// Raw institutional subtopic confirmation (guards against fuzzy "revolution"->"revaluation"
// and non-institutional uses of "phone", "email", "where is", or bare "placements").
const RAW_INST_CONTACT_CUE_RE =
  /\b(?:rvrjc|college|campus|office|exam\s+cell|exam\s+branch|dean|hod|principal|admission|hostel|bus|transport|helpline|contact\s+details|address\s+of|official\s+(?:email|phone|number|contact)|phone\s+number|college\s+(?:phone|email|number|address)|where\s+is\s+(?:the\s+|our\s+)?(?:rvrjc|college|campus|office|library|hostel|canteen|exam\s+cell|auditorium))\b/i;

const RAW_INST_EXAM_BRANCH_CUE_RE =
  /\b(?:exam\s+branch|exam\s+cell|controller\s+of\s+examinations|hall\s+ticket|revaluation|reval|transcript|bonafide|certificate|marksheet|grade\s+card|provisional|migration|duplicate\s+memo)\b/i;

// Explicit regulation/academic rule cues (avoids fuzzy collisions like "voltage regulator" or "relations").
const REAL_REGULATION_CUE_RE =
  /\b(regulation(?:s)?|r\s*-?\s*(?:1[2-9]|2[0-6])|clause|condonation|detention|detained|readmission|promotion|minimum\s+credits?|passing\s+marks?|grading|grade\s+points?|sgpa|cgpa|supplementary|revaluation|malpractice|honou?rs?|minor\s+degree|cie|see\s+(?:exam|marks?)|internal\s+marks?|external\s+marks?|sessional|mid\s*(?:1|2|exam)|credit\s+requirement|degree\s+requirement|lateral\s+entry|grace\s+marks?|break\s+of\s+study|course\s+registration|withdrawal|audit\s+course|mandatory\s+course|open\s+elective|professional\s+elective|internship\s+credits?|project\s+work\s+credits?|moocs?)\b|\battendance\b(?!\s+(?:sheet|tracker|app|system|analog|dataset|table|column|list|log|register))/i;

// Generic question shapes used ONLY to label routing reason (never to block open-world GENERAL!).
const GENERAL_FOLLOWUP_RE =
  /^(?:give\s+(?:me\s+)?(?:an?\s+|another\s+)?examples?|show\s+(?:me\s+)?(?:an?\s+)?(?:example|code|implementation|dry\s+run|diagram)|explain\s+(?:that|it|this|more|further|simply|in\s+simple|step[\s-]*by[\s-]*step|each\s+line|line\s+by\s+line)|simplify\s+(?:that|it|this)|make\s+it\s+simpler|can\s+you\s+(?:simplify|elaborate|explain|show\s+code|give\s+an?\s+example)|what\s+about\b|how\s+about\b|and\s+apart\s+from\s+that|apart\s+from\s+that|what\s+else|anything\s+else|why\??|how\??|which\s+is\s+better|in\s+(?:python|java|c\+\+|c|javascript|typescript|sql)|convert\s+(?:it|that|this)\s+to\b|time\s+complexity\??|space\s+complexity\??|advantages?|real[\s-]*world\s+applications?|compare\s+(?:it|that|this)\s+(?:with|to)\b|summarize\b|now\s+(?:explain|tell\s+me)\b|next\s+(?:topic|step|level)|continue|tell\s+me\s+more)\b/i;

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

// Conversational fast-path patterns (ZERO Gemini quota consumed; checked ONLY when no
// explicit institutional anchor, regulation, subject code, or real educational question exists).
const GREETING_ADDRESSEE =
  "(?:riva|buddy|bro|bruh|dude|friend|mate|pal|there|bot|assistant|team|everyone|all|sir|ma'?am|madam|boss|macha|mama|bhayya|anna)";
const GREETING_ONLY_RE = new RegExp(
  `^(?:hi+|hello+|hey+|heyy+|hola|yo+|sup|wassup|namaste|namaskaram|vanakkam|greetings|good\\s+(?:morning|afternoon|evening|day)|what'?s\\s+up|howdy)(?:[\\s,!?.]*${GREETING_ADDRESSEE})?(?:[\\s,!?.]*${GREETING_ADDRESSEE})?[\\s!?.]*$`,
  "i",
);

const CAPABILITY_RE =
  /^(?:hey|hi|hello|yo|buddy|riva)?[,\s]*(?:(?:what\s+can\s+you\s+(?:actually\s+|even\s+)?do|what\s+do\s+you\s+do|what\s+(?:all\s+)?can\s+you\s+help(?:\s+me)?\s+with|how\s+can\s+you\s+help(?:\s+me)?|what\s+are\s+your\s+(?:features|capabilities|skills|functions|uses)|who\s+are\s+you|what\s+(?:is|are)\s+riva|tell\s+me\s+(?:about\s+yourself|your\s+name|what\s+you\s+(?:can\s+)?do)|your\s+name|what(?:'s|\s+is)\s+your\s+name|how\s+do(?:es)?\s+(?:this|riva|you)\s+work|help(?:\s+me)?|menu|options|can\s+you\s+(?:teach|help)\s+(?:me\s+)?(?:with\s+)?(?:programming|coding|studies|studying|learning|engineering|college\s+stuff|exams?|placements?))(?:\s+(?:huh|bro|buddy|please|pls|riva|now|here|really|exactly|man|friend|yo))?)[?.!]*$/i;

const THANKS_RE = new RegExp(
  `^(?:thanks?|thank\\s*you+|thankyou|ty|tysm|thx|much\\s+appreciated|appreciate\\s+it|that(?:'s|\\s+was|\\s+is)\\s+(?:really\\s+|super\\s+|very\\s+)?(?:helpful|great|awesome|useful|nice|clear)|(?:great|awesome|nice|cool|good|perfect)[,\\s]+(?:thanks?|thank\\s+you+)|cheers)(?:[\\s,!?.]*(?:a\\s+lot|so\\s+much|very\\s+much|again|for\\s+the\\s+help|${GREETING_ADDRESSEE}))*[\\s!?.]*$`,
  "i",
);

const GOODBYE_RE = new RegExp(
  `^(?:bye+|good\\s*bye|see\\s+(?:you|ya|u)(?:\\s+(?:later|soon|around|tomorrow|next\\s+time))?|catch\\s+(?:you|ya)\\s+later|talk\\s+to\\s+you\\s+later|ttyl|take\\s+care|good\\s+night|gn|gotta\\s+go[,\\s]*bye?|i'?m\\s+(?:done|leaving)(?:[,\\s]+(?:thanks?|bye+))?)(?:[\\s,!?.]*${GREETING_ADDRESSEE})*[\\s!?.]*$`,
  "i",
);

const GENERAL_CONV_RE =
  /^(?:(?:hey|hi|hello|yo|buddy|riva)[,\s]+)?(?:how\s+are\s+you(?:\s+doing)?|how'?s\s+it\s+going|how\s+do\s+you\s+do|what'?s\s+good|nice\s+to\s+meet\s+you|pleased\s+to\s+meet\s+you|are\s+you\s+(?:a\s+)?(?:robot|human|ai|bot|chatgpt|gemini)|i'?m\s+(?:bored|tired|stressed|stuck|confused|new\s+here)|good\s+job|well\s+done|you'?re\s+(?:awesome|cool|great|helpful|smart|the\s+best)|(?:(?:okay|ok|kk|oh|ah|alright|cool|nice|great|awesome|sweet)[,\s]+)?(?:got\s+it|understood|makes\s+sense|sounds\s+good|no\s+worries|never\s+mind|nevermind)|okay|ok|kk|cool|nice|awesome|great|sweet|alright|haha+|lol|hmm+|uh+|oh+|hey\s+can\s+we\s+chat|let'?s\s+chat|can\s+i\s+ask\s+(?:you\s+)?a\s+question|i\s+have\s+a\s+question)(?:\s+(?:buddy|bro|riva|friend|today|dude|man|there|pls|please))?[?.!]*$/i;

/**
 * Lightweight fast path for standalone greetings, capability/help, thanks, goodbyes,
 * and brief acknowledgements (0 Gemini quota). Any unseen or contextual follow-up
 * falls through to the open-world hybrid router and is answered by Gemini.
 */
export function detectConversationalFastPath(rawQuestion: string): ConversationalFastPath | null {
  const raw = String(rawQuestion ?? "").trim();
  if (!raw || raw.length > 140) return null;
  const cleaned = raw.replace(/\s+/g, " ").trim();
  const lower = cleaned.toLowerCase();

  // Never swallow explicit institutional references or subject codes/regulations
  if (
    extractAllRegulations(cleaned).length > 0 ||
    extractSubjectCodes(cleaned).length > 0 ||
    EXPLICIT_INSTITUTIONAL_ANCHOR_RE.test(lower) ||
    INSTITUTIONAL_DOC_REQUEST_RE.test(lower) ||
    EXPLICIT_NOTICE_QUERY_RE.test(lower) ||
    INSTITUTIONAL_PLACEMENT_RE.test(lower) ||
    (INSTITUTIONAL_CAMPUS_INFO_RE.test(lower) && !GENERAL_STUDENT_LIFE_GUARD_RE.test(lower))
  ) {
    return null;
  }

  // 1. Capability / Help
  if (CAPABILITY_RE.test(lower)) {
    const asksProg = /\b(?:programming|coding)\b/i.test(lower);
    const answer = asksProg
      ? "Yes! I can help you learn programming, debug errors, trace algorithms, and understand core CS concepts with complete working examples (Java, Python, C/C++, JavaScript/TypeScript, SQL, and more).\n\nWhat language or topic would you like to start with?"
      : "I'm here to help with both college information and general learning:\n\n" +
        "• **Official RVRJC info:** Syllabi, regulations, academic calendars, notices, exam timetables, fees, calculators, and campus details.\n" +
        "• **General learning:** Computer science, engineering, math, statistics, AI/ML, and science concepts.\n" +
        "• **Programming & debugging:** Working code examples, explanations, and troubleshooting.\n" +
        "• **Student support:** Study strategies, everyday questions, brainstorming, and campus placement preparation.\n\n" +
        "What would you like to try?";
    return { intentClass: "CAPABILITY", answer, reason: "small_talk" };
  }

  // Yield to genuine educational questions preceded by a casual greeting (e.g. "Hey, explain recursion")
  if (isGeneralEducationalContent(lower).matched) {
    return null;
  }

  // 2. Greetings
  if (GREETING_ONLY_RE.test(lower)) {
    const isFormal =
      /\b(good\s+(?:morning|afternoon|evening)|namaste|namaskaram|vanakkam|greetings)\b/i.test(
        lower,
      );
    const isSimpleCasual =
      /\b(buddy|bro|bruh|dude|mate|pal|yo+|sup|wassup|what'?s\s+up|howdy|macha|mama|bhayya|anna)\b/i.test(
        lower,
      );
    const answer = isSimpleCasual
      ? "Hey! 👋 How's it going? What are we learning or working on today?"
      : isFormal
        ? "Hello! 👋 I'm RIVA — your RVRJC college and learning assistant. What can I help you with today?"
        : "Hey! 👋 I'm RIVA. You can ask me about RVRJC info (syllabi, regulations, notices, exams) or anything you're learning — coding, engineering, math, or placement prep. What's on your mind?";
    return { intentClass: "GREETING", answer, reason: "small_talk" };
  }

  // 3. Thanks
  if (THANKS_RE.test(lower)) {
    return {
      intentClass: "THANKS",
      answer: "Anytime! Glad I could help. Let me know if you want to explore anything else.",
      reason: "small_talk",
    };
  }

  // 4. Goodbye
  if (GOODBYE_RE.test(lower)) {
    return {
      intentClass: "GOODBYE",
      answer: "See you later! All the best with your studies — drop back in anytime.",
      reason: "small_talk",
    };
  }

  // 5. Brief casual acknowledgements
  if (GENERAL_CONV_RE.test(lower)) {
    let answer =
      "I'm doing great and ready to help! What would you like to ask about or learn today?";
    if (/\b(i'?m\s+(?:bored|tired|stressed|stuck|confused))\b/i.test(lower)) {
      answer =
        "Take a quick breather — I've got you. Tell me what you're stuck on (a tough concept, a bug, or finding an RVRJC syllabus/rule) and we'll break it down step by step.";
    } else if (/\b(are\s+you\s+(?:a\s+)?(?:robot|human|ai|bot|chatgpt|gemini))\b/i.test(lower)) {
      answer =
        "I'm RIVA, an AI-powered assistant for R.V.R. & J.C. College of Engineering students. I use verified official records for college questions and Gemini for general learning, coding, and everyday help.";
    } else if (/\b(nice\s+to\s+meet|pleased\s+to\s+meet|i'?m\s+new\s+here)\b/i.test(lower)) {
      answer =
        "Nice to meet you! Feel free to ask about RVRJC syllabi, regulations, notices, or any engineering, coding, or study topic.";
    } else if (
      /^(?:okay|ok|kk|got\s+it|understood|makes\s+sense|sounds\s+good|cool|nice|awesome|great|sweet|alright|no\s+worries|never\s+mind|nevermind|haha+|lol|hmm+|uh+|oh+)/i.test(
        lower,
      )
    ) {
      answer = "Sounds good! Let me know whenever you have a question.";
    } else if (
      /\b(can\s+i\s+ask|have\s+a\s+question|let'?s\s+chat|can\s+we\s+chat)\b/i.test(lower)
    ) {
      answer = "Of course — go ahead! College info or a learning/coding question, I'm ready.";
    }
    return { intentClass: "GENERAL_CONVERSATION", answer, reason: "small_talk" };
  }

  return null;
}

/**
 * Open-World Hybrid Query Router:
 *   - Explicitly institutional requests and active institutional follow-ups -> INSTITUTIONAL
 *   - Live real-time data requests without web search -> INSTITUTIONAL (honest abstention)
 *   - Institutional + conceptual/simplification overlay -> MIXED (deterministic first!)
 *   - Everything else (unseen, casual, frustrated, creative, opinion, educational, follow-up) -> GENERAL (Gemini)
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
  const hasActiveInst = isInstitutionalDomain(prevContext.domain);
  const hasActiveGeneral =
    prevContext.domain === "general_educational" || prevContext.domain === "general_conversation";

  // 0. Resets and credential-exfiltration attempts always stay deterministic (never sent to Gemini)
  if (parsed.resetRequested || resolution?.kind === "reset") {
    return { queryClass: "INSTITUTIONAL", reason: "conversation_reset", confidence: "high" };
  }
  if (CREDENTIAL_EXFIL_RE.test(rawLower)) {
    return {
      queryClass: "INSTITUTIONAL",
      reason: "credential_request_blocked",
      confidence: "high",
    };
  }

  // Extract institutional signals primarily from RAW query to avoid fuzzy-NLU false collisions.
  const regsRaw = extractAllRegulations(raw);
  const codesRaw = extractSubjectCodes(raw);
  const aliasMention = detectSubjectAliasMention(norm);
  const hasExplicitReg = regsRaw.length > 0;
  const hasExplicitCode = codesRaw.length > 0;
  const hasInstAnchor =
    (EXPLICIT_INSTITUTIONAL_ANCHOR_RE.test(rawLower) ||
      /\b(?:exam\s+(?:cell|branch|timings?)|academic\s+calendar|calendar\s+academic|rvrjc)\b/i.test(
        norm,
      )) &&
    !/\bliving\s+in\s+a\s+hostel\s+(?:vs\.?|or)\b|\bhostel\s+vs\.?\s+(?:commut|day\s*scholar|pg|home)\b/i.test(
      rawLower,
    );
  const hasInstDocReq = INSTITUTIONAL_DOC_REQUEST_RE.test(rawLower);
  const hasInstNotice =
    EXPLICIT_NOTICE_QUERY_RE.test(rawLower) ||
    (!/\brecruiters?\s+notice\b|\bnotice\s+(?:that|how|first|on|the\s+bug)\b/i.test(rawLower) &&
      (EXPLICIT_NOTICE_QUERY_RE.test(norm) ||
        /\b(?:notices?|circulars?|notifications?|fee\s+last\s+date)\b/i.test(norm)));
  const hasInstPlacement =
    INSTITUTIONAL_PLACEMENT_RE.test(rawLower) ||
    /\bplacements?\s+(?:info|details|data|stats|statistics|record|report|drives?|cell|officer)\b/i.test(
      norm,
    );
  const isGeneralStudentLife = GENERAL_STUDENT_LIFE_GUARD_RE.test(rawLower);
  const hasCampusInfo = INSTITUTIONAL_CAMPUS_INFO_RE.test(rawLower) && !isGeneralStudentLife;
  const hasMixedOverlay = MIXED_OVERLAY_RE.test(rawLower);
  const hasStrictProjection = STRICT_PROJECTION_RE.test(rawLower);
  const hasRealCalcCue = REAL_CALC_CUE_RE.test(rawLower);
  const hasRealRegCue = REAL_REGULATION_CUE_RE.test(rawLower);

  const eduMatchRaw = isGeneralEducationalContent(rawLower);
  const isCareerPrepOnly =
    (CAREER_PREP_RE.test(rawLower) || CAREER_PREP_RE.test(norm)) &&
    !hasInstPlacement &&
    !hasInstAnchor &&
    !hasExplicitReg &&
    !hasExplicitCode;

  // 0b. Real-time live-data requests RIVA cannot fulfill without live internet access
  if (LIVE_DATA_OOD_RE.test(rawLower) && !hasInstAnchor && !hasExplicitReg && !hasExplicitCode) {
    return {
      queryClass: "INSTITUTIONAL",
      reason: "live_data_out_of_domain_abstention",
      confidence: "high",
      isLiveDataUnsupported: true,
    };
  }

  // 1. Preserve strict institutional utility intents (guarded against fuzzy/educational collisions,
  //    e.g. "Write a Python function ... print results" must NOT trigger navigation_results_portal).
  const hasStrongInstOverride = hasExplicitReg || hasExplicitCode || hasInstAnchor;
  if (
    (parsed.intent === "catalogue_stats" && (!eduMatchRaw.matched || hasStrongInstOverride)) ||
    (parsed.intent === "navigation_help" && (!eduMatchRaw.matched || hasStrongInstOverride)) ||
    (parsed.intent === "academic_calendar_query" &&
      (!eduMatchRaw.matched || hasStrongInstOverride)) ||
    (parsed.intent === "exam_timetable_query" && (!eduMatchRaw.matched || hasStrongInstOverride)) ||
    (parsed.intent === "semester_catalogue" && (!eduMatchRaw.matched || hasStrongInstOverride)) ||
    (parsed.intent === "mini_academic_qa" &&
      RAW_MINI_ACADEMIC_CUE_RE.test(rawLower) &&
      !eduMatchRaw.matched) ||
    (parsed.intent === "notice_query" && hasInstNotice && !eduMatchRaw.matched) ||
    (parsed.intent === "calculator" && (hasRealCalcCue || !eduMatchRaw.matched))
  ) {
    return {
      queryClass: "INSTITUTIONAL",
      reason: `institutional_intent:${parsed.intent}`,
      confidence: "high",
    };
  }

  // 2. Active institutional context resolutions (ordinals, corrections, source attribution, pending clarifications)
  if (
    hasActiveInst &&
    resolution &&
    (resolution.kind === "ordinal_resolved" ||
      resolution.kind === "ordinal_empty_list" ||
      resolution.kind === "ordinal_out_of_range" ||
      resolution.kind === "source_attribution_no_doc" ||
      resolution.kind === "pronoun_plural_resolved" ||
      resolution.kind === "clarification_resolved" ||
      (resolution.kind === "correction_applied" && !eduMatchRaw.matched))
  ) {
    return {
      queryClass: "INSTITUTIONAL",
      reason: `institutional_context:${resolution.kind}`,
      confidence: "high",
      usedContext: true,
    };
  }
  // Bare ordinal/attribution requests ("99th lab", "50th subject", "which official document?")
  // stay on deterministic clarification even without an active context.
  if (
    resolution &&
    (resolution.kind === "source_attribution_no_doc" ||
      resolution.kind === "ordinal_empty_list" ||
      resolution.kind === "ordinal_out_of_range")
  ) {
    return {
      queryClass: "INSTITUTIONAL",
      reason: `institutional_context:${resolution.kind}`,
      confidence: "high",
    };
  }

  // 3. MIXED check (MUST run BEFORE regulation_qa so "Explain R24 attendance rule in easier language" routes to MIXED!)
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
    hasActiveInst &&
    !hasStrictProjection
  ) {
    return {
      queryClass: "MIXED",
      reason: "institutional_followup_simplify",
      confidence: "high",
      usedContext: true,
      generalTopicHint: prevContext.subjectTitle || prevContext.subjectCode || undefined,
    };
  }

  // 3c. Pure deterministic regulation QA (runs AFTER MIXED so conceptual overlays stay MIXED,
  //     and guarded against fuzzy collisions like "voltage regulator" or "relations").
  if (parsed.intent === "regulation_qa" && hasRealRegCue && !eduMatchRaw.matched) {
    return {
      queryClass: "INSTITUTIONAL",
      reason: "institutional_intent:regulation_qa",
      confidence: "high",
    };
  }

  // 4. Hard guard: any explicit college identity, code, regulation, notice, placement stat, doc or campus info
  if (
    hasExplicitReg ||
    hasExplicitCode ||
    hasInstAnchor ||
    hasInstDocReq ||
    hasInstNotice ||
    hasInstPlacement ||
    (hasCampusInfo && !isCareerPrepOnly)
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
                : hasCampusInfo
                  ? "explicit_campus_info"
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
  if (eduMatchRaw.matched) {
    return {
      queryClass: "GENERAL",
      reason: eduMatchRaw.reason,
      confidence: "high",
      generalTopicHint: extractTopicHint(raw),
    };
  }

  // 7. Explicit institutional field/unit/pronoun follow-ups inside an active institutional thread
  if (
    hasActiveInst &&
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
      usedContext: true,
    };
  }

  // 8. Institutional KB subtopics (guarded against fuzzy collisions & non-institutional phrasing)
  const subtopicConfirmedRaw =
    parsed.institutionalSubtopic === "contacts"
      ? RAW_INST_CONTACT_CUE_RE.test(rawLower) ||
        /\b(?:exam\s+cell|exam\s+branch|college\s+address|rvrjc)\b/i.test(norm)
      : parsed.institutionalSubtopic === "placements"
        ? hasInstPlacement
        : parsed.institutionalSubtopic === "exam_branch"
          ? RAW_INST_EXAM_BRANCH_CUE_RE.test(rawLower) ||
            /\b(?:exam\s+cell|exam\s+branch|hall\s+ticket|bonafide)\b/i.test(norm)
          : parsed.institutionalSubtopic === "departments"
            ? /\b(?:rvrjc|college|campus|b\.?tech|m\.?tech|courses?\s+offered|programmes?\s+offered|branches?\s+offered|engineering\s+(?:departments?|branches)|departments?\s+(?:in|at|of))\b/i.test(
                rawLower,
              )
            : parsed.institutionalSubtopic === "library"
              ? /\b(?:rvrjc|college|campus|central\s+library|digital\s+library|library\s+(?:timings?|hours?|rules?|fine|card|books?)|opac)\b/i.test(
                  rawLower,
                )
              : parsed.institutionalSubtopic === "transport"
                ? /\b(?:rvrjc|college|campus|bus\s+(?:fee|route|routes|pass|timings?|stop)|transport\s+(?:fee|route|routes|timings?|facility)|buses\b)/i.test(
                    rawLower,
                  )
                : parsed.institutionalSubtopic === "hostel"
                  ? hasInstAnchor
                  : true;

  if (
    parsed.intent === "institutional_info" &&
    parsed.institutionalSubtopic &&
    parsed.institutionalSubtopic !== "general" &&
    subtopicConfirmedRaw &&
    !isGeneralStudentLife &&
    !isCareerPrepOnly
  ) {
    return {
      queryClass: "INSTITUTIONAL",
      reason: `institutional_subtopic:${parsed.institutionalSubtopic}`,
      confidence: "high",
    };
  }

  // 9. Active general educational / conversational follow-up (preserves topic hint for Gemini)
  if (
    hasActiveGeneral &&
    (GENERAL_FOLLOWUP_RE.test(rawLower) || rawLower.split(/\s+/).length <= 14)
  ) {
    return {
      queryClass: "GENERAL",
      reason:
        prevContext.domain === "general_conversation"
          ? "general_conversation_followup"
          : "general_educational_followup",
      confidence: "high",
      usedContext: true,
      generalTopicHint: prevContext.generalTopic || extractTopicHint(raw),
    };
  }

  // 10. OPEN-WORLD DEFAULT: Any unseen, conversational, slang, frustrated, opinion, recommendation,
  //     brainstorming, creative, indirect, typo-ridden, or general question goes straight to Gemini!
  return {
    queryClass: "GENERAL",
    reason: "open_world_general_intelligence",
    confidence: "medium",
    ...(hasActiveGeneral ? { usedContext: true } : {}),
    generalTopicHint: extractTopicHint(raw) || prevContext.generalTopic || undefined,
  };
}
