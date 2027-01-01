/**
 * RIVA Native Telugu Language Support Module (Five-Pillar Mission — Pillar 2)
 *
 * Supports four student input styles:
 *   1. English ("Explain R24 attendance rules.")
 *   2. Romanized Telugu / Tenglish ("R24 attendance rules cheppu.")
 *   3. Native Telugu script ("R24 హాజరు నియమాలను వివరించండి.")
 *   4. Mixed Telugu + English ("R24 attendance rules ని తెలుగులో explain చేయి.")
 *
 * Grounding invariants:
 *   - NEVER alters official academic codes (R20, R24, R26, CS215, CS221, ...),
 *     abbreviations (SGPA, CGPA, CIE, SEE, L/T/P), numerical values, clause numbers, or URLs.
 *   - NEVER classifies every Telugu-script query as institutional (general Telugu queries
 *     such as "రికర్షన్ అంటే ఏమిటి?" route to GENERAL; greetings route to fast path).
 *   - When effective response language is "en", existing English / Repair.7 outputs are
 *     returned 100% untouched.
 *   - For institutional responses in Telugu ("te"), official verified facts are preserved
 *     verbatim alongside natural Telugu framing and localized labels.
 */

export type DetectedLanguage = "en" | "tenglish" | "te" | "mixed_te_en" | "unknown";
export type ResponseLanguagePref = "auto" | "en" | "te" | "tenglish";
export type EffectiveLanguage = "en" | "te" | "tenglish";

export type LanguageDetectionResult = {
  detected: DetectedLanguage;
  scriptDetected: boolean;
  teluguCharCount: number;
  latinWordCount: number;
  explicitDirective?: EffectiveLanguage | undefined;
  directiveStripped: string;
};

export type TeluguBridgeResult = {
  bridgedQuery: string;
  hadTelugu: boolean;
  matchedTerms: number;
};

export type TeluguFastPath = {
  intentClass: "GREETING" | "CAPABILITY" | "THANKS" | "GOODBYE";
  answer: string;
  reason: string;
};

const TELUGU_SCRIPT_RE = /[\u0C00-\u0C7F]/g;
const TELUGU_CHAR_TEST_RE = /[\u0C00-\u0C7F]/;
const TELUGU_DIGITS = "౦౧౨౩౪౫౬౭౮౯";

// Explicit response-language directives (checked in Telugu, English, and Tenglish).
const DIR_TELUGU_RE =
  /(?:తెలుగు(?:లో|\s+భాషలో)?|\bin\s+telugu\b|\btelugu\s+(?:lo|please|pls|language|reply|answer|explain)\b|\breply\s+in\s+telugu\b|\brespond\s+in\s+telugu\b)/gi;
const DIR_TENGLISH_RE =
  /(?:\bin\s+tenglish\b|\btenglish\s+(?:lo|please|pls|reply|answer)\b|\broman(?:ized)?\s+telugu\b)/gi;
const DIR_ENGLISH_RE =
  /(?:ఇంగ్లీష్(?:లో)?|ఆంగ్లం(?:లో)?|\bin\s+english\b|\benglish\s+(?:lo|please|pls|reply|answer)\b|\breply\s+in\s+english\b)/gi;

// Romanized Telugu markers (kept conservative to avoid English false positives).
const TENGLISH_HINT_RE =
  /\b(cheppu|cheppandi|chepandi|kavali|kaavali|kavala|ivvu|ivvandi|chupinchu|chupinchandi|chupinchey|pampu|pampandi|ekkada|ekada|epudu|eppudu|entha|enta|enni|enno|emiti|enti|yenti|cheyi|cheyyi|cheyandi|chey|vaddu|kuda|kooda|matrame|gurinchi|gurunchi|nenu|naaku|mee|manaki|inka|telugu\s+lo|lo\s+cheppu|lo\s+explain|unna|undi|unnayi|unnay|unai|untundi|undali|undaali|ledu|levu|saripothunda|vachinda|raavali|rayali|chadavali|ardham|artham)\b/i;

// Tenglish -> retrieval-friendly normalized English bridge (preserves codes/numbers/regs verbatim).
// IMPORTANT: Keep Tenglish formatting markers (`table lo`, `numbers lo`, `bold ga`, `ivvu`, etc.)
// intact so `riva-nlu-normalize.ts` handles them accurately!
const TENGLISH_BRIDGE_PATTERNS: Array<[RegExp, string]> = [
  [/\benni\s+units?\s+(?:unnayi|unnay|unai|unna|untayi|undi)\b/gi, "units headings"],
  [/\blo\s+enni\s+units?\b/gi, "units headings"],
  [/\bhow\s+many\s+units?\b/gi, "units headings"],
  [/\bentha\s+(?:undali|undaali|kaavali|kavali)\b/gi, "requirement"],
  [/\b(?:attendance|attendence)\s+enta\b/gi, "attendance requirement"],
  [/\bsecond\s+unit\b/gi, "unit 2"],
  [/\bfirst\s+unit\b/gi, "unit 1"],
  [/\bthird\s+unit\b/gi, "unit 3"],
  [/\bfourth\s+unit\b/gi, "unit 4"],
  [/\bfifth\s+unit\b/gi, "unit 5"],
  [/\bsixth\s+unit\b/gi, "unit 6"],
  [/\b(?:cheyyi|chey)\b/gi, " "],
  [/\b(?:unnayi|unnay|unai|undali|undaali)\b/gi, " "],
];

// Ordered multi-word / compound phrases FIRST, then single-word Telugu academic terms.
// Case-insensitive; Telugu tokens are matched with Unicode-safe boundaries (not ASCII `\b`).
const TELUGU_PHRASE_MAP: Array<[RegExp, string]> = [
  [/విద్యా\s*క్యాలెండర్(?:‌?ను|‌?ని|‌?లో)?/g, "academic calendar"],
  [/అకడమిక్\s*క్యాలెండర్(?:‌?ను|‌?ని|‌?లో)?/g, "academic calendar"],
  [/టైమ్\s*టేబుల్(?:‌?ను|‌?ని|‌?లో)?/g, "timetable"],
  [/సమయ\s*పట్టిక(?:ను|ని|లో)?/g, "timetable"],
  [/పరీక్ష(?:ల)?\s*(?:టైమ్\s*టేబుల్|సమయ\s*పట్టిక)(?:ను|ని|లో)?/g, "examination timetable"],
  [/పరీక్ష(?:ల)?\s*నోటీసు(?:లు|ల|ను|ని)?/g, "examination notices"],
  [/పరీక్ష(?:ల)?\s*ప్రకటనలు?/g, "examination notifications"],
  [/హాజరు\s*(?:నియమాలు|నియమాలను|నియమాల|నిబంధనలు|నిబంధనలను|రూల్స్)/g, "attendance rules"],
  [/ట్యూషన్\s*ఫీజు(?:లు|ల|ను|ని)?/g, "tuition fee"],
  [/పాస్\s*మార్కులు|ఉత్తీర్ణత\s*మార్కులు/g, "passing marks"],
  [/హాల్\s*టికెట్(?:లు|లను|ని)?/g, "hall ticket"],
  [/ముఖ్య\s*అంశాలు|ప్రధాన\s*అంశాలు|మెయిన్\s*హెడ్డింగ్స్/g, "main headings"],
  [/ఉప\s*అంశాలు|సబ్\s*టాపిక్స్/g, "subtopics"],
  [/పాఠ్య\s*ప్రణాళిక/g, "syllabus"],
  [/యూనిట్\s*హెడ్డింగ్స్/g, "unit headings"],
  [/గత\s*ప్రశ్నపత్రాలు|పాత\s*ప్రశ్నపత్రాలు/g, "previous question papers"],
  [/ప్రశ్న\s*బ్యాంక్/g, "question bank"],
  [/బోనఫైడ్\s*సర్టిఫికెట్/g, "bonafide certificate"],
  [/ప్లేస్‌?మెంట్\s*తయారీ|ఇంటర్వ్యూ\s*తయారీ/g, "placement preparation"],
  [/అంటే\s*ఏమిటి/g, "what is"],
  [/ఏ\s*ఏ\s*సబ్జెక్టులు|ఏమి\s*సబ్జెక్టులు/g, "subjects"],
  [/ఎన్ని\s*క్రెడిట్లు/g, "how many credits"],
  [/ఎంత\s*శాతం/g, "percentage"],
  [/మరియు|ఇంకా/g, "and"],
  [/ఎంత\s*ఉండాలి|ఎంత\s*అవసరం/g, "requirement"],
  [/ఎన్ని\s*యూనిట్లు\s*ఉన్నాయి|ఎన్ని\s*యూనిట్లు/g, "units headings"],
  [/ఫస్ట్\s*యూనిట్/g, "unit 1"],
  [/సెకండ్\s*యూనిట్/g, "unit 2"],
  [/థర్డ్\s*యూనిట్/g, "unit 3"],
  [/ఫోర్త్\s*యూనిట్/g, "unit 4"],
  [/ఫిఫ్త్\s*యూనిట్/g, "unit 5"],
  [/మొదటి\s*యూనిట్/g, "unit 1"],
  [/రెండవ\s*యూనిట్|రెండో\s*యూనిట్/g, "unit 2"],
  [/మూడవ\s*యూనిట్|మూడో\s*యూనిట్/g, "unit 3"],
  [/నాల్గవ\s*యూనిట్|నాలుగవ\s*యూనిట్|నాలుగో\s*యూనిట్/g, "unit 4"],
  [/ఐదవ\s*యూనిట్|ఐదో\s*యూనిట్/g, "unit 5"],
  [/ఆరవ\s*యూనిట్|ఆరో\s*యూనిట్/g, "unit 6"],
  [/మొదటి\s*సెమిస్టర్/g, "1st semester"],
  [/రెండవ\s*సెమిస్టర్|రెండో\s*సెమిస్టర్/g, "2nd semester"],
  [/మూడవ\s*సెమిస్టర్|మూడో\s*సెమిస్టర్/g, "3rd semester"],
  [/నాల్గవ\s*సెమిస్టర్|నాలుగవ\s*సెమిస్టర్|నాలుగో\s*సెమిస్టర్/g, "4th semester"],
  [/ఐదవ\s*సెమిస్టర్|ఐదో\s*సెమిస్టర్/g, "5th semester"],
  [/ఆరవ\s*సెమిస్టర్|ఆరో\s*సెమిస్టర్/g, "6th semester"],
  [/ఏడవ\s*సెమిస్టర్|ఏడో\s*సెమిస్టర్/g, "7th semester"],
  [/ఎనిమిదవ\s*సెమిస్టర్|ఎనిమిదో\s*సెమిస్టర్/g, "8th semester"],
  [/సులభంగా\s*(?:వివరించండి|వివరించు|చెప్పండి|చెప్పు)|సులువుగా\s*(?:వివరించండి|చెప్పండి)/g, "explain in simple language"],
  [/సంక్షిప్తంగా/g, "briefly"],
  [/పూర్తిగా/g, "complete"],
];

const TELUGU_WORD_MAP: Array<[RegExp, string]> = [
  [/అటెండెన్స్(?:‌?ను|‌?ని|‌?లో|‌?కి|‌?కు)?/g, "attendance"],
  [/హాజరు(?:ను|ని|లో|పై|కి|కు)?/g, "attendance"],
  [/నియమాలను|నియమాల|నియమాలు|నియమం|నిబంధనలను|నిబంధనల|నిబంధనలు|రూల్స్/g, "rules"],
  [/సిలబస్(?:‌?ను|‌?ని|‌?లో|‌?కి|‌?కు)?/g, "syllabus"],
  [/రెగ్యులేషన్లను|రెగ్యులేషన్ల|రెగ్యులేషన్లు|రెగ్యులేషన్(?:‌?ను|‌?ని|‌?లో)?/g, "regulations"],
  [/యూనిట్లను|యూనిట్ల|యూనిట్లు|యూనిట్(?:‌?ను|‌?ని|‌?లో)?/g, "unit"],
  [/సబ్జెక్టులను|సబ్జెక్టుల|సబ్జెక్టులు|సబ్జెక్ట్(?:‌?ను|‌?ని|‌?లో)?|పాఠ్యాంశాలు/g, "subjects"],
  [/సెమిస్టర్(?:‌?ను|‌?ని|‌?లో|‌?కి|‌?కు)?/g, "semester"],
  [/క్రెడిట్లను|క్రెడిట్ల|క్రెడిట్లు|క్రెడిట్/g, "credits"],
  [/ల్యాబ్స్|ల్యాబులు|ల్యాబ్(?:‌?ను|‌?ని|‌?లో)?|ప్రయోగశాల/g, "lab"],
  [/థియరీ/g, "theory"],
  [/పరీక్షలను|పరీక్షల|పరీక్షలు|పరీక్ష(?:ను|ని|లో)?/g, "examination"],
  [/క్యాలెండర్(?:‌?ను|‌?ని|‌?లో)?/g, "calendar"],
  [/నోటీసులను|నోటీసుల|నోటీసులు|నోటీసు|నోటీస్|ప్రకటనలను|ప్రకటనలు|సర్క్యులర్లు|సర్క్యులర్/g, "notices"],
  [/ఫలితాలను|ఫలితాలు/g, "results"],
  [/ఫీజులను|ఫీజుల|ఫీజులు|ఫీజు/g, "fee"],
  [/స్కాలర్‌?షిప్(?:‌?లు|‌?ను|‌?ని)?/g, "scholarship"],
  [/హాస్టల్(?:‌?లో|‌?కి|‌?కు|‌?ను)?/g, "hostel"],
  [/బస్సు(?:లు|ల|లో|ను)?|రవాణా/g, "bus"],
  [/ప్రవేశం|ప్రవేశాలు|అడ్మిషన్లు|అడ్మిషన్/g, "admission"],
  [/ప్లేస్‌?మెంట్లు|ప్లేస్‌?మెంట్స్|ప్లేస్‌?మెంట్/g, "placements"],
  [/విభాగం|డిపార్ట్‌?మెంట్/g, "department"],
  [/తాజా|కొత్త/g, "latest"],
  [/పోల్చండి|పోల్చు|పోలిక/g, "compare"],
  [/సప్లిమెంటరీ/g, "supplementary"],
  [/రీవాల్యుయేషన్/g, "revaluation"],
  [/కండోనేషన్/g, "condonation"],
  [/డిటెన్షన్/g, "detention"],
  [/సిఎస్ఇ|సీఎస్ఈ/g, "CSE"],
  [/ఈసీఈ|ఇసిఇ/g, "ECE"],
  [/ఈఈఈ|ఇఇఇ/g, "EEE"],
  [/మెకానికల్/g, "ME"],
  [/సివిల్/g, "CE"],
  [/కెమికల్/g, "CHEMICAL"],
  [/ఐటీ/g, "IT"],
  [/మొదటి/g, "1"],
  [/రెండవ|రెండో/g, "2"],
  [/మూడవ|మూడో/g, "3"],
  [/నాల్గవ|నాలుగవ|నాలుగో/g, "4"],
  [/ఐదవ|ఐదో/g, "5"],
  [/ఆరవ|ఆరో/g, "6"],
  [/మాత్రమే/g, "only"],
  [/లేకుండా/g, "without"],
  [/వివరించండి|వివరించు|చెప్పండి|చెప్పు|ఇవ్వండి|ఇవ్వు|చూపించండి|చూపించు|తెలియజేయండి|తెలపండి|చేయి|చేయండి|అందించు|అందించండి/g, ""],
  [/ఉన్నాయి|ఉంది|ఉండాలి|అవసరం/g, ""],
  [/ఏమిటి|ఏంటి|ఎంత|ఎన్ని|ఎక్కడ|ఎప్పుడు|ఎలా|ఎందుకు|ఉందా|ఉన్నాయా|కావాలి/g, ""],
  [/గురించి|యొక్క|కోసం|నుండి|నుంచి|ద్వారా|అనేది|అనే|లోపల|మధ్య|పై/g, " "],
  // Strip standalone Telugu case markers / postpositions left after English tokens
  [/(^|\s)(?:ని|ను|లో|కి|కు|తో|పై|గా|ఒక|ఆ|ఈ|నా|మా|మీ)(?=\s|$|[?.!,])/g, " "],
];

// Telugu script institutional anchors (for router accuracy without catching general Telugu questions).
export const TELUGU_INSTITUTIONAL_ANCHOR_RE =
  /(?:అటెండెన్స్|హాజరు|సిలబస్|పాఠ్య\s*ప్రణాళిక|రెగ్యులేషన్|నోటీసు|నోటీస్|ప్రకటనలు|సర్క్యులర్|టైమ్\s*టేబుల్|సమయ\s*పట్టిక|క్యాలెండర్|ఫీజు|స్కాలర్‌?షిప్|హాస్టల్|బస్సు|రవాణా|కండోనేషన్|డిటెన్షన్|సప్లిమెంటరీ|రీవాల్యుయేషన్|హాల్\s*టికెట్|అడ్మిషన్|ప్రవేశం|క్రెడిట్|సెమిస్టర్|యూనిట్|సబ్జెక్ట్|సబ్జెక్టు|ల్యాబ్|ఫలితాలు)/;

const TELUGU_GREETING_RE =
  /^\s*(?:నమస్కారం|నమస్తే|హలో|హాయ్|శుభోదయం|శుభ\s*మధ్యాహ్నం|శుభ\s*సాయంత్రం)(?:\s+(?:రివా|మిత్రమా|సర్|మేడమ్|బ్రదర్|అన్న))?\s*[!?.]*\s*$/;
const TELUGU_THANKS_RE =
  /^\s*(?:ధన్యవాదాలు|ధన్యవాదం|థాంక్స్|చాలా\s*ధన్యవాదాలు|మంచిది\s+ధన్యవాదాలు|సహాయానికి\s*ధన్యవాదాలు)\s*[!?.]*\s*$/;
const TELUGU_GOODBYE_RE =
  /^\s*(?:బై|వీడ్కోలు|వెళ్ళి\s*వస్తాను|మళ్ళీ\s*కలుద్దాం|శుభరాత్రి)\s*[!?.]*\s*$/;
const TELUGU_CAPABILITY_RE =
  /^\s*(?:మీరు\s+ఏమి\s+చేయగలరు|నీవు\s+ఏమి\s+చేయగలవు|నువ్వు\s+ఏం\s+చేయగలవు|రివా\s+అంటే\s+ఏమిటి|సహాయం\s*కావాలి|సహాయం|మీరు\s+ఎవరు)\s*[?!.]*\s*$/;

export function normalizeTeluguDigits(text: string): string {
  return String(text ?? "").replace(/[\u0C66-\u0C6F]/g, (ch) => {
    const idx = TELUGU_DIGITS.indexOf(ch);
    return idx >= 0 ? String(idx) : ch;
  });
}

export function normalizeLanguagePreference(raw: unknown): ResponseLanguagePref {
  if (typeof raw !== "string") return "auto";
  const v = raw.trim().toLowerCase();
  if (v === "en" || v === "english") return "en";
  if (v === "te" || v === "telugu") return "te";
  if (v === "tenglish" || v === "roman_telugu") return "tenglish";
  return "auto";
}

/**
 * Detects input language and explicit response-language directives without misclassifying
 * mixed Telugu-English or non-institutional Telugu queries.
 */
export function detectInputLanguage(rawQuery: string): LanguageDetectionResult {
  const raw = String(rawQuery ?? "").trim();
  if (!raw) {
    return {
      detected: "unknown",
      scriptDetected: false,
      teluguCharCount: 0,
      latinWordCount: 0,
      directiveStripped: "",
    };
  }

  let explicitDirective: EffectiveLanguage | undefined;
  if (DIR_TENGLISH_RE.test(raw)) {
    explicitDirective = "tenglish";
  } else if (DIR_TELUGU_RE.test(raw)) {
    explicitDirective = "te";
  } else if (DIR_ENGLISH_RE.test(raw)) {
    explicitDirective = "en";
  }
  DIR_TELUGU_RE.lastIndex = 0;
  DIR_TENGLISH_RE.lastIndex = 0;
  DIR_ENGLISH_RE.lastIndex = 0;

  const directiveStripped = raw
    .replace(DIR_TENGLISH_RE, " ")
    .replace(DIR_TELUGU_RE, " ")
    .replace(DIR_ENGLISH_RE, " ")
    .replace(/\s+/g, " ")
    .trim();

  const teluguMatches = raw.match(TELUGU_SCRIPT_RE);
  const teluguCharCount = teluguMatches ? teluguMatches.length : 0;
  const scriptDetected = teluguCharCount > 0;
  const latinWords = raw.match(/[a-zA-Z]{2,}/g) ?? [];
  const latinWordCount = latinWords.length;

  // Check if non-Latin, non-Telugu script (e.g. Hindi/Tamil/Chinese) with no English words
  // eslint-disable-next-line no-control-regex
  const otherLetters = raw.replace(/[\u0C00-\u0C7F\x00-\x7F\s]/g, "").replace(/[^\p{L}]/gu, "");

  let detected: DetectedLanguage;
  if (scriptDetected && latinWordCount > 0) {
    detected = "mixed_te_en";
  } else if (scriptDetected) {
    detected = "te";
  } else if (latinWordCount === 0) {
    detected = otherLetters.length > 0 ? "unknown" : "unknown";
  } else if (TENGLISH_HINT_RE.test(raw)) {
    detected = "tenglish";
  } else {
    detected = "en";
  }

  return {
    detected,
    scriptDetected,
    teluguCharCount,
    latinWordCount,
    ...(explicitDirective ? { explicitDirective } : {}),
    directiveStripped,
  };
}

/**
 * Resolves effective output language cleanly:
 *   1. Explicit in-query directive ("in Telugu", "తెలుగులో", "in English", "in Tenglish")
 *   2. UI selector (when not "auto")
 *   3. Telugu-script / mixed input -> "te" (natural match to user's script)
 *   4. Sticky conversation preference (only for short follow-ups that don't switch script!)
 *   5. Default -> "en" (NEVER forces Telugu on English users)
 */
export function resolveResponseLanguage(opts: {
  detection: LanguageDetectionResult;
  uiPref: ResponseLanguagePref;
  contextPreferred?: EffectiveLanguage | undefined;
  isShortFollowup?: boolean | undefined;
}): {
  effective: EffectiveLanguage;
  stickyToSave: EffectiveLanguage | undefined;
  source: "explicit_directive" | "ui_selector" | "detected_input" | "context_sticky" | "default_en";
} {
  const { detection, uiPref, contextPreferred, isShortFollowup } = opts;

  if (detection.explicitDirective) {
    return {
      effective: detection.explicitDirective,
      stickyToSave: detection.explicitDirective,
      source: "explicit_directive",
    };
  }
  if (uiPref !== "auto") {
    return {
      effective: uiPref,
      stickyToSave: uiPref,
      source: "ui_selector",
    };
  }
  if (detection.detected === "te" || detection.detected === "mixed_te_en") {
    return {
      effective: "te",
      stickyToSave: "te",
      source: "detected_input",
    };
  }
  if (detection.detected === "tenglish") {
    // Preserve existing Repair.6/7 English output for Tenglish unless user explicitly asked for Tenglish,
    // while keeping English academic formatting clean and unchanged.
    return {
      effective: contextPreferred === "tenglish" ? "tenglish" : "en",
      stickyToSave: contextPreferred === "tenglish" ? "tenglish" : undefined,
      source: contextPreferred === "tenglish" ? "context_sticky" : "default_en",
    };
  }
  if (contextPreferred && contextPreferred !== "en" && isShortFollowup) {
    return {
      effective: contextPreferred,
      stickyToSave: contextPreferred,
      source: "context_sticky",
    };
  }
  return {
    effective: "en",
    stickyToSave: detection.detected === "en" ? "en" : undefined,
    source: "default_en",
  };
}

/**
 * Deterministically bridges Telugu-script academic/campus queries to normalized English tokens
 * so existing Repair.7 intent parsing, context resolution, and exact document retrieval work
 * unchanged — while preserving ALL codes, regulations, abbreviations, and numbers verbatim.
 */
export function bridgeTeluguQueryToEnglish(rawQuery: string): TeluguBridgeResult {
  const raw = normalizeTeluguDigits(String(rawQuery ?? "").trim());
  if (!TELUGU_CHAR_TEST_RE.test(raw)) {
    return { bridgedQuery: raw, hadTelugu: false, matchedTerms: 0 };
  }

  let out = raw;
  // Remove explicit language directives first so they don't pollute search terms
  out = out.replace(DIR_TENGLISH_RE, " ").replace(DIR_TELUGU_RE, " ").replace(DIR_ENGLISH_RE, " ");
  DIR_TELUGU_RE.lastIndex = 0;
  DIR_TENGLISH_RE.lastIndex = 0;
  DIR_ENGLISH_RE.lastIndex = 0;

  let matchedTerms = 0;

  // Separate Telugu postpositions glued directly onto English/alphanumeric tokens (e.g. "CS215లో", "R24కి", "rulesని")
  out = out.replace(
    /([A-Za-z0-9])(ని|ను|లో|కి|కు|తో|పై|గా|లు|ల)(?=\s|$|[?.!,])/g,
    "$1 ",
  );

  for (const [rx, replacement] of TELUGU_PHRASE_MAP) {
    if (rx.test(out)) {
      rx.lastIndex = 0;
      out = out.replace(rx, ` ${replacement} `);
      matchedTerms++;
    }
    rx.lastIndex = 0;
  }

  for (const [rx, replacement] of TELUGU_WORD_MAP) {
    if (rx.test(out)) {
      rx.lastIndex = 0;
      out = out.replace(rx, ` ${replacement} `);
      matchedTerms++;
    }
    rx.lastIndex = 0;
  }

  out = out
    .replace(/\s+/g, " ")
    .replace(/\s+([?.!,])/g, "$1")
    .trim();

  // If the entire query was unrecognized Telugu (e.g. "రికర్షన్ అంటే ఏమిటి?" -> "what is రికర్షన్?"),
  // preserve original Telugu text for GENERAL AI routing instead of returning empty/broken text.
  if (!out || out.replace(/[?.!,\s]+/g, "").length < 2) {
    return { bridgedQuery: raw, hadTelugu: true, matchedTerms };
  }

  return { bridgedQuery: out, hadTelugu: true, matchedTerms };
}

/**
 * Checks whether the bridged query still contains untranslated Telugu content words
 * (strong signal for general educational Telugu questions like "రికర్షన్ అంటే ఏమిటి?").
 */
export function hasRemainingTeluguContent(bridgedQuery: string): boolean {
  return TELUGU_CHAR_TEST_RE.test(bridgedQuery);
}

/**
 * Standalone native-Telugu conversational fast path (0 Gemini quota).
 */
export function detectTeluguFastPath(
  rawQuery: string,
  effectiveLang: EffectiveLanguage,
): TeluguFastPath | null {
  const raw = String(rawQuery ?? "").trim();
  if (!raw || !TELUGU_CHAR_TEST_RE.test(raw)) return null;
  if (TELUGU_INSTITUTIONAL_ANCHOR_RE.test(raw) || /\b[rR]\s*\d{2}\b|\b[A-Za-z]{2,4}\d{2,3}\b/.test(raw)) {
    return null;
  }

  if (TELUGU_GREETING_RE.test(raw)) {
    return {
      intentClass: "GREETING",
      reason: "small_talk",
      answer:
        effectiveLang === "en"
          ? "Hello! I'm RIVA — your RVRJC college and learning assistant. You can ask me in English, Telugu, or Tenglish!"
          : "నమస్కారం! నేను RIVA — R.V.R. & J.C. College of Engineering సహాయకురాలిని. సిలబస్, రెగ్యులేషన్లు (R20/R24/R26), నోటీసులు, పరీక్షల వివరాలతో పాటు సాధారణ విద్యా ప్రశ్నలను కూడా తెలుగు, ఇంగ్లీష్ లేదా తెంగ్లిష్‌లో అడగవచ్చు.",
    };
  }
  if (TELUGU_CAPABILITY_RE.test(raw)) {
    return {
      intentClass: "CAPABILITY",
      reason: "small_talk",
      answer:
        effectiveLang === "en"
          ? "I can help with official RVRJC syllabi, regulations, notices, calendars, calculators, and general learning in English, Telugu, or Tenglish."
          : "నేను ఈ అంశాలలో సహాయం చేయగలను:\n\n" +
            "• **అధికారిక RVRJC సమాచారం:** సిలబస్, రెగ్యులేషన్లు (R20, R24, R26 మొదలైనవి), విద్యా క్యాలెండర్, నోటీసులు, టైమ్ టేబుల్, ఫీజు వివరాలు, SGPA/CGPA/హాజరు కాలిక్యులేటర్లు.\n" +
            "• **సాధారణ అభ్యసనం:** కోడింగ్, గణితం, ఇంజనీరింగ్ మరియు ఇంటర్వ్యూ తయారీ (AI ప్రొవైడర్ అందుబాటులో ఉన్నప్పుడు).\n\n" +
            "తెలుగు, ఇంగ్లీష్ లేదా తెంగ్లిష్‌లో ఏదైనా ప్రశ్న అడగండి!",
    };
  }
  if (TELUGU_THANKS_RE.test(raw)) {
    return {
      intentClass: "THANKS",
      reason: "small_talk",
      answer:
        effectiveLang === "en"
          ? "You're welcome! Feel free to ask anytime."
          : "మీకు స్వాగతం! మళ్ళీ ఏదైనా సహాయం కావాలంటే ఎప్పుడైనా అడగండి.",
    };
  }
  if (TELUGU_GOODBYE_RE.test(raw)) {
    return {
      intentClass: "GOODBYE",
      reason: "small_talk",
      answer:
        effectiveLang === "en"
          ? "Goodbye! All the best with your studies."
          : "వీడ్కోలు! మీ చదువులకు శుభాకాంక్షలు — మళ్ళీ ఎప్పుడైనా అడగండి.",
    };
  }
  return null;
}

export function getLocalizedSystemMessage(
  kind:
    | "ai_unavailable"
    | "prompt_injection_blocked"
    | "live_data_abstention"
    | "conversation_reset"
    | "no_verified_match",
  lang: EffectiveLanguage,
): string | null {
  if (lang === "en") return null;
  if (lang === "tenglish") {
    switch (kind) {
      case "ai_unavailable":
        return "Prasthutam general AI service ee server lo enabled ledu. Kaani official RVRJC info (syllabi, regulations, notices, calendars, calculators) anni normal ga work chestayi!";
      case "prompt_injection_blocked":
        return "Nenu verified official RVRJC documents nundi matrame answer ivvagalanu. Internal instructions ignore cheyadam leda secrets chupinchadam saadhyam kaadu.";
      case "live_data_abstention":
        return "Live weather, scores, stock prices lanti real-time internet data naa daggara ledu. Kaani RVRJC official info & academic help eppudaina adagavachu.";
      case "conversation_reset":
        return "Conversation context reset ayyindi. Kotha question adagandi — syllabus, regulations, notices, calendars, ledha calculators!";
      case "no_verified_match":
        return "Ee query ki verified official RVRJC record dorakaledu. Dayachesi exact regulation (R20/R24/R26) + subject code (udaharana: CS215) ivvandi.";
    }
  }
  switch (kind) {
    case "ai_unavailable":
      return "సాధారణ AI విద్యా సేవ ప్రస్తుతం ఈ సర్వర్‌లో అందుబాటులో లేదు. అయితే RVRJC అధికారిక సమాచారం (సిలబస్, రెగ్యులేషన్లు, నోటీసులు, క్యాలెండర్, కాలిక్యులేటర్లు) పూర్తిగా సాధారణంగా పనిచేస్తుంది.";
    case "prompt_injection_blocked":
      return "నేను ధృవీకరించబడిన అధికారిక RVRJC పత్రాల ఆధారంగా మాత్రమే సమాధానం ఇవ్వగలను. అంతర్గత సూచనలను దాటవేయడం లేదా రహస్య వివరాలను చూపడం సాధ్యం కాదు.";
    case "live_data_abstention":
      return "నాకు లైవ్ ఇంటర్నెట్ అందుబాటు లేనందున వాతావరణం, లైవ్ స్కోర్లు, స్టాక్ ధరలు వంటి తాజా సమాచారాన్ని చెప్పలేను. కానీ RVRJC అధికారిక సమాచారం కోసం నన్ను అడగవచ్చు.";
    case "conversation_reset":
      return "సంభాషణ సందర్భం (context) రీసెట్ చేయబడింది. ఇప్పుడు కొత్త ప్రశ్నను అడగవచ్చు — సిలబస్, రెగ్యులేషన్లు, నోటీసులు, క్యాలెండర్ లేదా కాలిక్యులేటర్లు.";
    case "no_verified_match":
      return "ఈ ప్రశ్నకు ధృవీకరించబడిన అధికారిక RVRJC పత్రం కనుగొనబడలేదు. దయచేసి ఖచ్చితమైన రెగ్యులేషన్ (ఉదా: R24) మరియు సబ్జెక్ట్ కోడ్ (ఉదా: CS215) ఇవ్వండి.";
  }
}

/**
 * Normalizes Romanized Telugu (Tenglish) spelling variants and question phrasing into
 * retrieval-friendly English tokens while preserving subject codes, regulations, numbers,
 * and technical nouns verbatim. Used alongside Telugu-script bridging so input understanding
 * stays independent of the selected output language.
 */
export function bridgeTenglishQueryToEnglish(rawQuery: string): TeluguBridgeResult {
  const raw = String(rawQuery ?? "").trim();
  if (!raw || !TENGLISH_HINT_RE.test(raw)) {
    return { bridgedQuery: raw, hadTelugu: false, matchedTerms: 0 };
  }
  let out = raw;
  out = out.replace(DIR_TENGLISH_RE, " ").replace(DIR_TELUGU_RE, " ").replace(DIR_ENGLISH_RE, " ");
  DIR_TELUGU_RE.lastIndex = 0;
  DIR_TENGLISH_RE.lastIndex = 0;
  DIR_ENGLISH_RE.lastIndex = 0;
  let matchedTerms = 0;
  for (const [rx, replacement] of TENGLISH_BRIDGE_PATTERNS) {
    if (rx.test(out)) {
      rx.lastIndex = 0;
      out = out.replace(rx, ` ${replacement} `);
      matchedTerms++;
    }
    rx.lastIndex = 0;
  }
  out = out
    .replace(/\s+/g, " ")
    .replace(/\s+([?.!,])/g, "$1")
    .trim();
  if (!out) return { bridgedQuery: raw, hadTelugu: false, matchedTerms };
  return { bridgedQuery: out, hadTelugu: false, matchedTerms };
}

/**
 * Localizes follow-up suggestion display labels to the active output language while
 * keeping executable prompts grounded and clean.
 */
export function localizeSuggestionLabel(prompt: string, lang: EffectiveLanguage): string {
  const p = String(prompt ?? "").trim();
  if (!p || lang === "en") return p;

  const exploreMatch = p.match(/^(?:Explore\s+)?(?:(R\d{2})\s+)?([A-Z]{2,5}\d{2,3}[A-Z]?)(?:\s+syllabus)?$/i);
  if (exploreMatch?.[2]) {
    const code = exploreMatch[2].toUpperCase();
    const reg = exploreMatch[1] ? `${exploreMatch[1].toUpperCase()} ` : "";
    return lang === "te"
      ? `${reg}${code} సిలబస్ చూడండి`
      : `${reg}${code} syllabus chudandi`;
  }

  const unitMatch = p.match(/^(?:Show\s+)?(?:([A-Z]{2,5}\d{2,3}[A-Z]?)\s+)?UNIT\s+(I|II|III|IV|V|VI)$/i);
  if (unitMatch?.[2]) {
    const code = unitMatch[1] ? `${unitMatch[1].toUpperCase()} ` : "";
    return lang === "te"
      ? `${code}యూనిట్ ${unitMatch[2].toUpperCase()}`
      : `${code}UNIT ${unitMatch[2].toUpperCase()} chudandi`;
  }

  const topicsMatch = p.match(/^Topics\s+in\s+(?:([A-Z]{2,5}\d{2,3}[A-Z]?)\s+)?UNIT\s+(I|II|III|IV|V|VI)$/i);
  if (topicsMatch?.[2]) {
    const code = topicsMatch[1] ? `${topicsMatch[1].toUpperCase()} ` : "";
    return lang === "te"
      ? `${code}యూనిట్ ${topicsMatch[2].toUpperCase()} అంశాలు`
      : `${code}UNIT ${topicsMatch[2].toUpperCase()} topics`;
  }

  if (/attendance rules/i.test(p)) {
    const reg = p.match(/\b(R\d{2})\b/i)?.[1]?.toUpperCase() ?? "R24";
    return lang === "te" ? `${reg} హాజరు నియమాలు` : `${reg} attendance rules`;
  }
  if (/SGPA.*CGPA/i.test(p)) {
    const reg = p.match(/\b(R\d{2})\b/i)?.[1]?.toUpperCase() ?? "R24";
    return lang === "te" ? `${reg} SGPA/CGPA గణన` : `${reg} SGPA/CGPA calculation`;
  }
  if (/minimum credits/i.test(p)) {
    const reg = p.match(/\b(R\d{2})\b/i)?.[1]?.toUpperCase() ?? "R24";
    return lang === "te" ? `${reg} ప్రమోషన్ క్రెడిట్లు` : `${reg} promotion credits`;
  }
  if (/simple example/i.test(p)) {
    return lang === "te" ? "సులభమైన ఉదాహరణ ఇవ్వండి" : "Simple example ivvu";
  }
  if (/step by step/i.test(p)) {
    return lang === "te" ? "దశలవారీగా వివరించండి" : "Step by step explain cheyyi";
  }
  if (/3 key points/i.test(p)) {
    return lang === "te" ? "3 ముఖ్య అంశాలు" : "3 key points lo cheppu";
  }
  if (/only labs/i.test(p)) {
    return lang === "te" ? "ల్యాబ్‌లు మాత్రమే" : "Labs matrame";
  }
  if (/only theory/i.test(p)) {
    return lang === "te" ? "థియరీ మాత్రమే" : "Theory matrame";
  }
  if (/all subjects/i.test(p)) {
    return lang === "te" ? "అన్ని సబ్జెక్టులు" : "All subjects chupinchu";
  }
  if (/academic calendar/i.test(p)) {
    return lang === "te" ? "విద్యా క్యాలెండర్ 2026-27" : "Academic Calendar 2026-27";
  }
  if (/examination notifications/i.test(p)) {
    return lang === "te" ? "తాజా పరీక్షల నోటీసులు" : "Latest exam notices";
  }
  return p;
}

/**
 * Grounded Telugu / Tenglish wrapper for deterministic institutional responses.
 * Preserves EVERY verified English code, number, regulation, clause, official text, and URL
 * 100% verbatim while presenting readable localized framing and labels.
 */
export function wrapInstitutionalAnswerInLanguage(
  officialAnswer: string,
  lang: EffectiveLanguage,
  meta: {
    status?: string | undefined;
    regulation?: string | undefined;
    subjectCode?: string | undefined;
    department?: string | undefined;
    unit?: string | undefined;
  } = {},
): string {
  if (lang === "en" || !officialAnswer.trim()) return officialAnswer;

  if (lang === "tenglish") {
    const idParts = [
      meta.regulation,
      meta.subjectCode,
      meta.department && meta.department !== "INSTITUTIONAL" ? meta.department : "",
      meta.unit ? `Unit ${meta.unit}` : "",
    ].filter(Boolean);
    const idNote = idParts.length > 0 ? ` (${idParts.join(" · ")})` : "";
    const tenHeader =
      meta.status === "clarification_needed"
        ? `**Clarification kavali:** Exact official RVRJC info kosam kinda details confirm cheyyandi.`
        : meta.status === "no_matching_document"
          ? `**Official record dorakaledu:** Verified info lenappudu nenu guess cheyanu. Exact status kinda undi:`
          : `**Verified official RVRJC info${idNote}** — codes, numbers & values exact ga unchamu:`;
    return `${tenHeader}\n\n${officialAnswer}`;
  }

  // Native Telugu framing ("te") — NEVER mutates numbers, codes, URLs, or official quotes.
  const details: string[] = [];
  if (meta.regulation) details.push(`రెగ్యులేషన్: **${meta.regulation}**`);
  if (meta.subjectCode) details.push(`సబ్జెక్ట్ కోడ్: **${meta.subjectCode}**`);
  if (meta.department && meta.department !== "INSTITUTIONAL") {
    details.push(`విభాగం: **${meta.department}**`);
  }
  if (meta.unit) details.push(`యూనిట్: **${meta.unit}**`);

  let header: string;
  if (meta.status === "clarification_needed") {
    header =
      "**స్పష్టీకరణ అవసరం:** ఖచ్చితమైన అధికారిక సమాచారం కోసం దయచేసి క్రింది వివరాలను తెలియజేయండి.";
  } else if (meta.status === "no_matching_document") {
    header =
      "**అధికారిక పత్రం కనుగొనబడలేదు:** ధృవీకరించని సమాచారాన్ని నేను ఊహించి చెప్పను. అధికారిక స్థితి క్రింద ఇవ్వబడింది:";
  } else {
    header =
      "**అధికారిక RVRJC సమాచారం** (కోడ్‌లు, సంఖ్యలు, రెగ్యులేషన్ విలువలు మార్చబడలేదు):" +
      (details.length > 0 ? `\n${details.join(" · ")}` : "");
  }

  // Bilingual labels WITHOUT altering values, codes, dates, or URLs.
  const localizedBody = officialAnswer
    .replace(/^UNIT\s+(I|II|III|IV|V|VI)(?=\s|$|—|–|-)/gm, "UNIT $1 (యూనిట్ $1)")
    .replace(/\bSemester:\s*/g, "Semester (సెమిస్టర్): ")
    .replace(/\bPeriods\/Week \(L\/T\/P\):\s*/g, "Periods/Week (L/T/P) (వారానికి పీరియడ్లు): ")
    .replace(/\bOfficial PDF:\s*/g, "Official PDF (అధికారిక PDF): ")
    .replace(/\bCredits:\s*/g, "Credits (క్రెడిట్లు): ");

  return `${header}\n\n${localizedBody}`;
}
