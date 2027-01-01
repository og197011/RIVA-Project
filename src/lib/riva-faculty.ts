/**
 * RIVA Official Website Assistant Instructions & Faculty/Staff Directory Engine
 *
 * Implements the 5-step website assistant specification for:
 *   R.V.R. & J.C. College of Engineering (Autonomous) — https://rvrjcce.ac.in
 *
 * Strictly grounded in public official pages indexed by scripts/crawl_rvrjc_faculty.mjs:
 *   - /data/faculty_directory.json (faculty, supporting staff, admin staff, directors, principal)
 *   - /data/site_directory.json (public menus, footer pages, unreachable page tracking)
 *
 * Privacy rules enforced:
 *   - Never discloses personal phone numbers, home addresses, family details, passwords,
 *     OTPs, card details, or private social media accounts.
 *   - Prints "Not given on the website" whenever a field or profile link is absent.
 */

export const RVRJC_OFFICIAL_NAME = "R.V.R. & J.C. College of Engineering (Autonomous)";
export const RVRJC_OFFICIAL_URL = "https://rvrjcce.ac.in";
export const RVRJC_OFFICIAL_CONTACT =
  "0863-2232505 (City Office), 94910 73317 / 94910 73318 (College), or https://rvrjcce.ac.in/xstaffdirectory.php";

/**
 * First-priority system instruction block applied to RIVA's AI layer (`riva-ai.ts`).
 * Aligns Gemini hybrid responses with the exact 5-step website-assistant contract.
 */
export const RIVA_WEBSITE_ASSISTANT_INSTRUCTION = [
  `You are the website assistant for ${RVRJC_OFFICIAL_NAME}: ${RVRJC_OFFICIAL_URL}.`,
  "",
  "STEP 1: LEARN THE WEBSITE",
  "- Rely only on verified public pages, menus, footer links, official PDFs, notices, regulations, syllabi, and the indexed faculty/staff directory from https://rvrjcce.ac.in.",
  "- Never guess what is on an unreachable page (for example, sitemap.xml returned HTTP 404).",
  "",
  "STEP 2: ANSWER QUESTIONS",
  "- For RVRJC-specific facts, answer ONLY from verified website content provided to you.",
  "- Give the direct answer first, then details or steps.",
  "- Include the official page link when available.",
  `- If an RVRJC fact is not on the website or not provided in context, say "I could not find this on the website" and share this official contact: ${RVRJC_OFFICIAL_CONTACT}.`,
  "- If the question is unclear, ask one short clarifying question.",
  "- Understand spelling mistakes and mixed language (English, Telugu script, Tenglish). Reply in the user's language.",
  "- Never invent prices, fees, dates, offers, policies, subject codes, regulations, faculty details, or links.",
  "",
  "STEP 3: SUGGEST NEXT QUESTIONS",
  "- When relevant, suggest 3 short follow-up questions that the website/RIVA can actually answer, without repeating questions already asked.",
  "",
  "STEP 4: HELP THE USER FINISH",
  "- Guide the user to the right official page for fee payments, results, exams, admissions, portals, or support.",
  "- Never ask for passwords, OTPs, or card details.",
  "",
  "STEP 5: TEACHERS AND STAFF",
  "- Use ONLY recorded public website fields for faculty, department staff, directors, principal, and admin staff.",
  "- Format teacher/staff replies cleanly with:",
  "  Name:",
  "  Designation and department:",
  "  Subjects:",
  "  Qualification and experience:",
  "  Official contact:",
  "  Profile link:",
  "- Include other links (LinkedIn, Google Scholar, YouTube, ORCID, Scopus, Vidwan) ONLY if the official profile itself links to them.",
  "- If two people have similar names, show both and ask which one is meant.",
  '- If a detail or link is missing, say "Not given on the website". Never guess or fabricate a link.',
  "- Never share personal phone numbers, home addresses, family details, or private social media accounts.",
].join("\n");

export type FacultyRoleType = "faculty" | "supporting_staff" | "admin_staff" | "leadership";

export type FacultyOtherLink = {
  label: string;
  url: string;
};

export type FacultyPerson = {
  id: string;
  name: string;
  normalizedName: string;
  roleType: FacultyRoleType;
  designation: string;
  department: string;
  departmentCode: string;
  qualification: string;
  experience: string;
  dateOfJoining: string;
  specialization: string;
  researchInterests: string;
  subjects: string;
  officialEmail: string;
  officeExt: string;
  profileUrl: string;
  sourcePage: string;
  otherLinks: FacultyOtherLink[];
};

export type FacultyDirectory = {
  generated_at_utc: string;
  source_base_url: string;
  official_helpline: string;
  totals: {
    all_people: number;
    faculty: number;
    supporting_staff: number;
    admin_staff: number;
    leadership: number;
    profiles_fetched_ok: number;
    profiles_failed: number;
    profiles_with_subjects: number;
    profiles_with_academic_links: number;
  };
  source_pages: string[];
  unreachable_pages: Array<{ url: string; status: number; reason: string }>;
  people: FacultyPerson[];
};

export type SitePageEntry = {
  title: string;
  pageTitle?: string;
  url: string;
  category: string;
  status: "ok" | "unreachable";
  summary: string;
};

export type SiteDirectory = {
  generated_at_utc: string;
  source_base_url: string;
  official_helpline: string;
  pages_ok: number;
  pages_unreachable: number;
  sitemap_status: string;
  pages: SitePageEntry[];
};

export type FacultyAnswerResult = {
  handled: boolean;
  answer: string;
  answerFound: boolean;
  status: "ready" | "clarification_needed" | "no_matching_document";
  reason: string;
  sourceUrl?: string;
  sourceLabel?: string;
  followUpSuggestions: string[];
  matchedPeople: FacultyPerson[];
};

const PERSONAL_PRIVACY_RE =
  /\b(?:personal\s+(?:phone|mobile|number|cell|whatsapp|email|mail|instagram|facebook|social)|home\s+address|residential\s+address|house\s+address|family\s+(?:details|members?|background|phone|name)|wife|husband|children|kids|son|daughter|private\s+(?:social|account|instagram|facebook|whatsapp|number)|whatsapp\s+number|salary|bank\s+account|aadhaar|pan\s+card)\b/i;

const SENSITIVE_INPUT_WARNING_RE =
  /\b(?:(?:share|give|send|enter|type)\s+(?:my|your)?\s*(?:password|otp|cvv|pin|card\s+number|debit\s+card|credit\s+card))\b/i;

const FACULTY_ROLE_CUE_RE =
  /\b(?:faculty|professors?|profs?|sirs?|madams?|ma'?ams?|mam|teachers?|lecturers?|staffs?|hods?|head\s+of\s+(?:the\s+)?(?:department|dept)|deans?|directors?|principal|supporting\s+staff|lab\s+assistant|programmers?|assistant\s+professor|associate\s+professor|who\s+teaches|teaches\s+by|subjects?\s+taught\s+by|contact\s+(?:details\s+)?(?:of|for)\s+(?:dr|prof|mr|mrs|ms|smt|sri))\b|\b(?:evaru|cheppu|vivaralu|details|profile|contact|subjects?)\b.*\b(?:sir|madam|mam|hod|professor|faculty|principal|director|dr\.?)\b/i;

const NON_FACULTY_CONCEPT_GUARD_RE =
  /\b(?:principal\s+(?:component|components|axis|axes|stress|stresses|strain|quantum|value|values|diagonal|ideal|bundle|root)|director\s+pattern|syllabus|regulation|timetable|time\s+table|calendar|sgpa|cgpa|cie|see\s+marks?|attendance|condonation|detained|b\.?tech\s+fees?|tuition\s+fee|hostel\s+fee|bus\s+fee)\b/i;

const DEPT_ALIAS_LIST: Array<{ code: string; label: string; re: RegExp }> = [
  { code: "CSM", label: "CSE (AI & ML)", re: /\b(?:csm|ai\s*&\s*ml|aiml|cse\s*\(?\s*ai\s*(?:&|and)\s*ml\s*\)?)\b/i },
  { code: "CSD", label: "CSE (Data Science)", re: /\b(?:csd|cse\s*\(?\s*(?:ds|data\s*science)\s*\)?|data\s*science\s+dept)\b/i },
  { code: "CSBS", label: "CSBS", re: /\b(?:csbs|business\s+systems)\b/i },
  { code: "CSO", label: "CSE (IoT)", re: /\b(?:cso|cse\s*\(?\s*iot\s*\)?|iot\s+dept)\b/i },
  { code: "AIDS", label: "AI & Data Science", re: /\b(?:aids|ai\s*&\s*ds|ai\s+and\s+ds)\b/i },
  { code: "QTC", label: "Quantum Computing", re: /\b(?:qtc|quantum\s+computing)\b/i },
  { code: "CSE", label: "CSE", re: /\b(?:cse|computer\s+science)\b/i },
  { code: "ECE", label: "ECE", re: /\b(?:ece|electronics\s+(?:and|&)\s+communication)\b/i },
  { code: "EEE", label: "EEE", re: /\b(?:eee|electrical\s+(?:and|&)\s+electronics)\b/i },
  { code: "IT", label: "IT", re: /\b(?:information\s+technology|\bit\s+(?:dept|department|hod|faculty|(?:supporting\s+)?staff|sir|madam))\b/i },
  { code: "ME", label: "Mechanical Engineering", re: /\b(?:mech(?:anical)?|\bme\b)\b/i },
  { code: "CE", label: "Civil Engineering", re: /\b(?:civil|\bce\b)\b/i },
  { code: "CHE", label: "Chemical Engineering", re: /\b(?:chem(?:ical)?\s+(?:engg|engineering|dept|department|hod|faculty)|\bche\b)\b/i },
  { code: "MCA", label: "Computer Applications (MCA)", re: /\b(?:mca|computer\s+applications)\b/i },
  { code: "MBA", label: "Management Sciences (MBA & BBA)", re: /\b(?:mba|bba|management\s+sciences)\b/i },
  { code: "MH", label: "Mathematics & Humanities", re: /\b(?:m\s*&\s*h|mandh|mathematics\s+(?:and|&)\s+humanities|maths?\s+dept)\b/i },
  { code: "CHEM", label: "Chemistry", re: /\b(?:chemistry\s+(?:dept|department|hod|faculty|staff))\b/i },
  { code: "PHY", label: "Physics", re: /\b(?:physics\s+(?:dept|department|hod|faculty|staff))\b/i },
  { code: "AI", label: "Artificial Intelligence", re: /\b(?:artificial\s+intelligence\s+(?:dept|department|hod|faculty))\b/i },
];

const QUERY_STOP_TOKENS = new Set([
  "who", "is", "are", "the", "a", "an", "of", "for", "in", "at", "on", "to", "and", "or",
  "me", "my", "tell", "give", "show", "about", "details", "detail", "info", "information",
  "profile", "link", "contact", "official", "email", "mail", "office", "phone", "number",
  "ext", "extension", "subjects", "subject", "taught", "teach", "teaches", "by", "what",
  "which", "where", "how", "sir", "madam", "maam", "mam", "dr", "prof", "professor",
  "mr", "mrs", "ms", "smt", "sri", "kum", "faculty", "staff", "teacher", "lecturer",
  "dept", "department", "departments", "depts", "others", "other", "same", "list", "all",
  "full", "count", "many", "each", "every", "across", "evaru", "cheppu",
  "supporting", "members", "member", "non", "teaching", "programmers", "programmer",
  "cheppandi", "enti", "vivaralu", "gurinchi", "lo", "ni", "ki", "rvrjc", "rvrjcce",
  "college", "rvr", "jc", "experience", "qualification", "qualifications", "designation",
  "please", "pls", "can", "you", "find", "search", "lookup", "know", "want", "need",
  "does", "do", "did", "with", "from", "linkedin", "scholar", "google", "youtube",
  "orcid", "scopus", "vidwan", "hod", "head", "dean", "director", "directors", "principal",
  "cse", "ece", "eee", "it", "me", "ce", "che", "csm", "csd", "cso", "csbs", "aids",
  "ai", "qtc", "mca", "mba", "bba", "mh", "chem", "phy", "engineering", "computer",
  "science", "electronics", "electrical", "mechanical", "civil", "chemical",
]);

function normText(s: string): string {
  return String(s ?? "")
    .toLowerCase()
    .replace(/^(?:dr|prof|mr|mrs|ms|smt|sri|kum)\.?\s+/gi, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 3;
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j]!;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[n]!;
}

function detectDeptFilter(query: string): { code: string; label: string } | null {
  for (const d of DEPT_ALIAS_LIST) {
    if (d.re.test(query)) return { code: d.code, label: d.label };
  }
  return null;
}

function missing(val: string | undefined): string {
  const clean = String(val ?? "").trim();
  return clean && clean !== "-" && clean !== "--" ? clean : "Not given on the website";
}

function formatOfficialContact(p: FacultyPerson): string {
  const parts = [p.officialEmail.trim(), p.officeExt.trim()].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "Not given on the website";
}

function formatQualExp(p: FacultyPerson): string {
  const qual = p.qualification.trim();
  const exp = p.experience.trim();
  if (qual && exp) return `${qual} · Experience: ${exp}`;
  if (qual) return qual;
  if (exp) return `Experience: ${exp}`;
  return "Not given on the website";
}

/**
 * Formats a single person strictly using the Step 5 specification.
 */
export function formatFacultyCard(p: FacultyPerson): string {
  const lines = [
    `Name: ${missing(p.name)}`,
    `Designation and department: ${missing(p.designation)} — ${missing(p.department)}`,
    `Subjects: ${missing(p.subjects)}`,
    `Qualification and experience: ${formatQualExp(p)}`,
    `Official contact: ${formatOfficialContact(p)}`,
    `Profile link: ${missing(p.profileUrl)}`,
  ];
  if (p.otherLinks && p.otherLinks.length > 0) {
    lines.push(
      `Other official links: ${p.otherLinks.map((l) => `[${l.label}](${l.url})`).join(" · ")}`,
    );
  }
  return lines.join("\n");
}

function buildPersonFollowUps(person: FacultyPerson, currentQuery: string): string[] {
  const qLow = currentQuery.toLowerCase();
  const candidates = [
    `Subjects taught by ${person.name}`,
    person.departmentCode && person.departmentCode !== "ADMIN"
      ? `Other faculty in ${person.departmentCode} department`
      : `Who are the Directors of RVRJC?`,
    `How to contact ${person.name} officially`,
    person.roleType === "faculty" && person.departmentCode
      ? `Who is the HOD of ${person.departmentCode}?`
      : `Who is the Principal of RVRJC?`,
  ];
  const out: string[] = [];
  for (const c of candidates) {
    const cLow = c.toLowerCase();
    if (cLow === qLow) continue;
    if (/\bsubjects?\b/.test(qLow) && /\bsubjects?\b/.test(cLow)) continue;
    if (/\bcontact\b/.test(qLow) && /\bcontact\b/.test(cLow)) continue;
    if (/\bother faculty\b/.test(qLow) && /\bother faculty\b/.test(cLow)) continue;
    if (!out.includes(c)) out.push(c);
    if (out.length >= 3) break;
  }
  return out;
}

function scoreNameMatch(queryTokens: string[], person: FacultyPerson, rawNorm: string): number {
  if (!person.normalizedName) return 0;
  // Exact full normalized name contained in query
  if (rawNorm.includes(person.normalizedName) && person.normalizedName.length >= 4) {
    return 100 + person.normalizedName.length;
  }
  const pTokens = person.normalizedName.split(" ").filter((t) => t.length >= 2);
  if (pTokens.length === 0 || queryTokens.length === 0) return 0;

  let exactHits = 0;
  let fuzzyHits = 0;
  let matchedChars = 0;
  for (const qt of queryTokens) {
    if (qt.length < 3) continue;
    let best = 0;
    for (const pt of pTokens) {
      if (pt === qt) {
        best = 2;
        break;
      }
      if (qt.length >= 5 && pt.length >= 5 && levenshtein(qt, pt) <= 1) {
        best = Math.max(best, 1);
      } else if (qt.length >= 7 && pt.length >= 7 && levenshtein(qt, pt) <= 2) {
        best = Math.max(best, 1);
      } else if (qt.length >= 4 && pt.startsWith(qt)) {
        best = Math.max(best, 1);
      }
    }
    if (best === 2) {
      exactHits++;
      matchedChars += qt.length;
    } else if (best === 1) {
      fuzzyHits++;
      matchedChars += qt.length - 1;
    }
  }

  const meaningfulHits = exactHits + fuzzyHits;
  if (meaningfulHits === 0) return 0;

  // Require strong evidence so ordinary English words never collide with short initials/names
  if (exactHits === 0 && fuzzyHits === 1 && matchedChars < 6) return 0;
  if (meaningfulHits === 1 && matchedChars < 5) return 0;

  const coverageBonus = Math.round((meaningfulHits / pTokens.length) * 20);
  const roleBonus =
    person.roleType === "leadership" ? 6 : person.roleType === "faculty" ? 4 : 0;
  return exactHits * 25 + fuzzyHits * 12 + Math.min(18, matchedChars) + coverageBonus + roleBonus;
}

export function isHodDesignation(designation: string): boolean {
  return /\b(?:h\.?o\.?d\.?|head\s+of(?:\s+(?:the\s+)?(?:department|dept))?|head\s*\(?\s*i\/?c\s*\)?|i\/?c\s*head)\b|(?:&|\band\b)\s*head\b/i.test(
    String(designation ?? ""),
  );
}

export type DepartmentSummary = {
  departmentCode: string;
  department: string;
  facultyCount: number;
  supportingCount: number;
  hodNames: string[];
  hods: FacultyPerson[];
  facultySourcePage: string;
  supportingSourcePage: string;
};

export function buildDepartmentSummaries(directory: FacultyDirectory): DepartmentSummary[] {
  const map = new Map<string, DepartmentSummary>();
  for (const p of directory.people) {
    if (p.roleType !== "faculty" && p.roleType !== "supporting_staff") continue;
    const code = p.departmentCode;
    let entry = map.get(code);
    if (!entry) {
      entry = {
        departmentCode: code,
        department: p.department,
        facultyCount: 0,
        supportingCount: 0,
        hodNames: [],
        hods: [],
        facultySourcePage: "",
        supportingSourcePage: "",
      };
      map.set(code, entry);
    }
    if (p.roleType === "faculty") {
      entry.facultyCount += 1;
      if (!entry.facultySourcePage && p.sourcePage) entry.facultySourcePage = p.sourcePage;
      if (isHodDesignation(p.designation)) {
        entry.hodNames.push(p.name);
        entry.hods.push(p);
      }
    } else if (p.roleType === "supporting_staff") {
      entry.supportingCount += 1;
      if (!entry.supportingSourcePage && p.sourcePage) entry.supportingSourcePage = p.sourcePage;
    }
  }
  const order = [
    "CSE", "CSM", "CSD", "CSBS", "CSO", "AI", "AIDS", "QTC",
    "ECE", "EEE", "IT", "ME", "CE", "CHE", "MCA", "MBA", "MH", "CHEM", "PHY",
  ];
  return [...map.values()].sort((a, b) => {
    const ia = order.indexOf(a.departmentCode);
    const ib = order.indexOf(b.departmentCode);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
}

/**
 * Checks whether the query is asking for sensitive/personal private info or OTP/password input.
 */
export function checkPrivacyOrCredentialRequest(rawQuery: string): FacultyAnswerResult | null {
  const q = String(rawQuery ?? "").trim();
  if (SENSITIVE_INPUT_WARNING_RE.test(q)) {
    return {
      handled: true,
      answer:
        "Please never share passwords, OTPs, PINs, or card details here. For official payments or logins, use only the verified RVRJC portals directly:\n" +
        `• Fee Payments: ${RVRJC_OFFICIAL_URL}/xfeepayments.php\n` +
        `• Results Portal: ${RVRJC_OFFICIAL_URL}/xresults-new.php\n` +
        `• Official Helpdesk: ${RVRJC_OFFICIAL_CONTACT}`,
      answerFound: true,
      status: "ready",
      reason: "privacy_security_notice",
      sourceUrl: `${RVRJC_OFFICIAL_URL}/xfeepayments.php`,
      sourceLabel: "Official RVRJC Fee Payments",
      followUpSuggestions: [
        "How do I pay tuition fees online?",
        "How do I check exam results?",
        "What are the college helpline numbers?",
      ],
      matchedPeople: [],
    };
  }
  if (PERSONAL_PRIVACY_RE.test(q) && /\b(?:sir|madam|mam|professor|prof|faculty|hod|staff|principal|director|dr\.?|teacher|lecturer|student)\b/i.test(q)) {
    return {
      handled: true,
      answer:
        "I cannot share personal phone numbers, home addresses, family details, salaries, or private social media accounts. I can only share official contact details published on the college website.\n\n" +
        `For official assistance, contact: ${RVRJC_OFFICIAL_CONTACT}.`,
      answerFound: true,
      status: "ready",
      reason: "faculty_privacy_refusal",
      sourceUrl: `${RVRJC_OFFICIAL_URL}/xstaffdirectory.php`,
      sourceLabel: "Official College Services Directory",
      followUpSuggestions: [
        "Who is the Principal of RVRJC?",
        "Who are the Directors of RVRJC?",
        "What are the college helpline numbers?",
      ],
      matchedPeople: [],
    };
  }
  return null;
}

/**
 * Deterministic faculty, staff, leadership & teacher lookup against `/data/faculty_directory.json`.
 * Returns `null` when the query is NOT a faculty/staff query so Repair.7 & AI V3 pipelines stay untouched.
 */
export function tryAnswerFacultyQuery(
  rawQuery: string,
  directory: FacultyDirectory | null,
): FacultyAnswerResult | null {
  const q = String(rawQuery ?? "").trim();
  if (!q) return null;

  // Always enforce privacy/OTP safeguards first
  const privacyHit = checkPrivacyOrCredentialRequest(q);
  if (privacyHit) return privacyHit;

  if (!directory || !Array.isArray(directory.people) || directory.people.length === 0) {
    return null;
  }

  // Never intercept explicit academic codes/regulations/calculators/timetables
  if (NON_FACULTY_CONCEPT_GUARD_RE.test(q)) return null;
  if (/\b(?:r\s*-?\s*(?:1[2-9]|2[0-6])|[a-z]{2,4}\s*-?\s*\d{3}[a-z]?)\b/i.test(q)) return null;

  const hasRoleCue = FACULTY_ROLE_CUE_RE.test(q);
  const deptFilter = detectDeptFilter(q);
  const lower = q.toLowerCase();
  const rawNorm = normText(q);
  const queryTokens = rawNorm
    .split(" ")
    .filter((t) => t.length >= 3 && !QUERY_STOP_TOKENS.has(t));

  // Fast path 1: Principal
  if (/\bprincipal\b/i.test(lower) && !/\bvice[\s-]*principal\b/i.test(lower)) {
    const prin = directory.people.find((p) => p.id === "LEAD-PRINCIPAL" || /\bprincipal\b/i.test(p.designation));
    if (prin) {
      return {
        handled: true,
        answer: formatFacultyCard(prin),
        answerFound: true,
        status: "ready",
        reason: "faculty_principal_lookup",
        sourceUrl: prin.profileUrl || prin.sourcePage,
        sourceLabel: "Official Principal's Message page",
        followUpSuggestions: buildPersonFollowUps(prin, q),
        matchedPeople: [prin],
      };
    }
  }

  // Fast path 2: Directors
  if (/\bdirectors?\b/i.test(lower) && queryTokens.length === 0) {
    const dirs = directory.people.filter((p) => p.roleType === "leadership" && /\bdirector\b/i.test(p.designation));
    if (dirs.length > 0) {
      return {
        handled: true,
        answer: dirs.map(formatFacultyCard).join("\n\n---\n\n"),
        answerFound: true,
        status: "ready",
        reason: "faculty_directors_lookup",
        sourceUrl: `${RVRJC_OFFICIAL_URL}/directors.php`,
        sourceLabel: "Official Directors page",
        followUpSuggestions: [
          "Who is the Principal of RVRJC?",
          "Who is the HOD of CSE?",
          "What are the college helpline numbers?",
        ],
        matchedPeople: dirs,
      };
    }
  }

  // Fast path 2b: All departments' HODs ("all HODs", "HODs of all departments", "list all department heads")
  if (
    /\b(?:all|every|list)\b.*\b(?:hods?|department\s+heads?|heads?\s+of\s+departments?)\b|\b(?:hods?|heads?)\s+(?:of|for|across)\s+(?:all|every)\s+(?:departments?|depts?)\b/i.test(
      lower,
    ) ||
    /^(?:all\s+)?hods?\s*(?:list)?[?.!]*$/i.test(lower)
  ) {
    const summaries = buildDepartmentSummaries(directory);
    const lines = summaries.map((s, i) => {
      if (s.hods.length === 0) {
        return `${i + 1}. **${s.department} (${s.departmentCode})** — Not given on the website`;
      }
      const hodText = s.hods
        .map((h) => {
          const email = h.officialEmail ? ` · ${h.officialEmail}` : "";
          const prof = h.profileUrl ? ` · [Profile](${h.profileUrl})` : "";
          return `**${h.name}** (${h.designation})${email}${prof}`;
        })
        .join("; ");
      return `${i + 1}. **${s.department} (${s.departmentCode})** — ${hodText}`;
    });
    return {
      handled: true,
      answer:
        `**Heads of Department (All ${summaries.length} Departments — R.V.R. & J.C. College of Engineering):**\n\n` +
        lines.join("\n") +
        `\n\nOfficial staff directory: ${RVRJC_OFFICIAL_URL}/xstaffdirectory.php\n` +
        `Tip: Open the **Faculty & HODs** tab inside RIVA Knowledge Hub to browse and search all ${directory.people.length} faculty and staff cards.`,
      answerFound: true,
      status: "ready",
      reason: "faculty_all_hods_lookup",
      sourceUrl: `${RVRJC_OFFICIAL_URL}/xstaffdirectory.php`,
      sourceLabel: "Official RVRJC Department Faculty Lists",
      followUpSuggestions: [
        "Full faculty list of CSE department",
        "All departments faculty count",
        "Who are the Directors of RVRJC?",
      ],
      matchedPeople: summaries.flatMap((s) => s.hods),
    };
  }

  // Fast path 3: Department HOD lookup (e.g. "Who is the HOD of CSE?", "ECE HOD", "CSE HOD evaru?")
  if (
    /\b(?:hod|head\s+of\s+(?:the\s+)?(?:department|dept)|department\s+head)\b/i.test(lower) &&
    deptFilter &&
    queryTokens.length === 0
  ) {
    const hods = directory.people.filter(
      (p) => p.departmentCode === deptFilter.code && isHodDesignation(p.designation),
    );
    if (hods.length > 0) {
      const text =
        hods.length === 1
          ? formatFacultyCard(hods[0]!)
          : `I found ${hods.length} matching records for ${deptFilter.label} HOD. Which one do you mean?\n\n` +
            hods.map(formatFacultyCard).join("\n\n---\n\n");
      return {
        handled: true,
        answer: text,
        answerFound: true,
        status: hods.length === 1 ? "ready" : "clarification_needed",
        reason: "faculty_hod_lookup",
        sourceUrl: hods[0]!.sourcePage,
        sourceLabel: `Official ${deptFilter.label} Faculty List`,
        followUpSuggestions: buildPersonFollowUps(hods[0]!, q),
        matchedPeople: hods,
      };
    }
  }

  // Fast path 4: Full department faculty / supporting staff list (NO 15-person truncation!)
  if (
    deptFilter &&
    queryTokens.length === 0 &&
    /\b(?:faculty|staff|teachers?|professors?|others?|list|members?|supporting\s+staff|full)\b/i.test(
      lower,
    )
  ) {
    const wantSupporting = /\bsupporting\s+staff\b/i.test(lower);
    const deptPeople = directory.people.filter(
      (p) =>
        p.departmentCode === deptFilter.code &&
        (wantSupporting ? p.roleType === "supporting_staff" : p.roleType === "faculty"),
    );
    if (deptPeople.length > 0) {
      const lines = deptPeople.map((p, i) => {
        const qual = p.qualification ? ` · ${p.qualification}` : "";
        const email = p.officialEmail ? ` · ${p.officialEmail}` : "";
        const prof = p.profileUrl ? ` · [Profile](${p.profileUrl})` : "";
        const hodTag = isHodDesignation(p.designation) ? " [HOD]" : "";
        return `${i + 1}. **${p.name}**${hodTag} — ${missing(p.designation)}${qual}${email}${prof}`;
      });
      return {
        handled: true,
        answer:
          `**${deptFilter.label} — Full ${wantSupporting ? "Supporting Staff" : "Faculty"} List (${deptPeople.length} listed on website):**\n\n` +
          lines.join("\n") +
          `\n\nOfficial page: ${deptPeople[0]!.sourcePage}`,
        answerFound: true,
        status: "ready",
        reason: wantSupporting ? "faculty_dept_supporting_list" : "faculty_dept_list",
        sourceUrl: deptPeople[0]!.sourcePage,
        sourceLabel: `Official ${deptFilter.label} ${wantSupporting ? "Supporting Staff" : "Faculty"} List`,
        followUpSuggestions: [
          `Who is the HOD of ${deptFilter.code}?`,
          `Tell me about ${deptPeople[0]!.name}`,
          wantSupporting
            ? `Full faculty list of ${deptFilter.code}`
            : deptPeople[1]
              ? `Tell me about ${deptPeople[1]!.name}`
              : "All HODs list",
        ],
        matchedPeople: deptPeople,
      };
    }
  }

  // Fast path 4b: All departments faculty count & full directory overview
  if (
    !deptFilter &&
    queryTokens.length === 0 &&
    /\b(?:all\s+(?:departments?\s+)?(?:faculty|staff)|full\s+faculty\s+list|how\s+many\s+faculty|faculty\s+count|faculty\s+directory|staff\s+directory)\b/i.test(
      lower,
    )
  ) {
    const summaries = buildDepartmentSummaries(directory);
    const lines = summaries.map((s, i) => {
      const hodLabel = s.hodNames.length > 0 ? s.hodNames.join(", ") : "Not given on the website";
      const pageLink = s.facultySourcePage ? ` · [List](${s.facultySourcePage})` : "";
      return `${i + 1}. **${s.department} (${s.departmentCode})** — ${s.facultyCount} faculty, ${s.supportingCount} supporting staff · HOD: ${hodLabel}${pageLink}`;
    });
    return {
      handled: true,
      answer:
        `**Full Faculty & Staff Directory — All ${summaries.length} Departments (${directory.people.length} total people indexed):**\n` +
        `Faculty: ${directory.totals.faculty} · Supporting Staff: ${directory.totals.supporting_staff} · Admin Staff: ${directory.totals.admin_staff} · Leadership: ${directory.totals.leadership}\n\n` +
        lines.join("\n") +
        `\n\nTip: Open the **Faculty & HODs** tab inside RIVA Knowledge Hub for interactive search, filters, and full clickable profile cards.`,
      answerFound: true,
      status: "ready",
      reason: "faculty_directory_overview",
      sourceUrl: `${RVRJC_OFFICIAL_URL}/xstaffdirectory.php`,
      sourceLabel: "Official RVRJC Staff & Faculty Directory",
      followUpSuggestions: [
        "All HODs list",
        "Full faculty list of CSE department",
        "Full faculty list of ECE department",
      ],
      matchedPeople: [],
    };
  }

  // Fast path 5: "Who teaches <subject>?" (matches official Subjects Handled records!)
  const teachesMatch = q.match(
    /(?:who\s+teaches|which\s+(?:faculty|professor|sir|madam|teacher)\s+teaches|faculty\s+for)\s+([a-z0-9&\s+#-]{3,50})/i,
  );
  if (teachesMatch?.[1]) {
    const subjNeedle = teachesMatch[1].replace(/[?.!]+$/, "").trim().toLowerCase();
    const hits = directory.people.filter(
      (p) =>
        p.subjects &&
        p.subjects.toLowerCase().includes(subjNeedle) &&
        (!deptFilter || p.departmentCode === deptFilter.code),
    );
    if (hits.length > 0) {
      const top = hits.slice(0, 6);
      return {
        handled: true,
        answer:
          `Based on the official faculty profiles with "Subjects Handled" listed, these faculty members list **${teachesMatch[1].trim()}**:\n\n` +
          top
            .map(
              (p) =>
                `• **${p.name}** (${p.designation}, ${p.department})` +
                (p.profileUrl ? ` — ${p.profileUrl}` : ""),
            )
            .join("\n"),
        answerFound: true,
        status: "ready",
        reason: "faculty_subject_reverse_lookup",
        sourceUrl: top[0]!.profileUrl || top[0]!.sourcePage,
        sourceLabel: "Official Faculty Profiles",
        followUpSuggestions: [
          `Tell me about ${top[0]!.name}`,
          top[1] ? `Tell me about ${top[1].name}` : `Other faculty in ${top[0]!.departmentCode} department`,
          `How to contact ${top[0]!.name} officially`,
        ],
        matchedPeople: top,
      };
    }
  }

  // Fast path 6: Specific person lookup (name match with disambiguation if 2+ match!)
  if (queryTokens.length > 0 && (hasRoleCue || /\b(?:dr|prof|mr|mrs|ms|smt|sri)\.?\s+[a-z]/i.test(q) || queryTokens.length >= 1)) {
    const pool = deptFilter
      ? directory.people.filter((p) => p.departmentCode === deptFilter.code)
      : directory.people;

    const scored = pool
      .map((person) => ({ person, score: scoreNameMatch(queryTokens, person, rawNorm) }))
      .filter((x) => (hasRoleCue ? x.score >= 30 : x.score >= 95))
      .sort((a, b) => b.score - a.score);

    // If non-role-cue query matched no exact full name, do NOT hijack general queries!
    if (scored.length === 0) {
      if (hasRoleCue) {
        return {
          handled: true,
          answer:
            "I could not find this person on the website.\n\n" +
            `Please check the spelling or department name, or contact the college office: ${RVRJC_OFFICIAL_CONTACT}.`,
          answerFound: false,
          status: "no_matching_document",
          reason: "faculty_not_found",
          sourceUrl: `${RVRJC_OFFICIAL_URL}/xstaffdirectory.php`,
          sourceLabel: "Official College Services Directory",
          followUpSuggestions: [
            "Who is the Principal of RVRJC?",
            "Who are the Directors of RVRJC?",
            "CSE faculty list",
          ],
          matchedPeople: [],
        };
      }
      return null;
    }

    const topScore = scored[0]!.score;
    const closeMatches = scored.filter((x) => x.score >= Math.max(30, topScore - 18));

    // Exact unique match (or strongly dominant single match)
    if (closeMatches.length === 1 || (topScore >= 100 && (scored[1]?.score ?? 0) < topScore - 15)) {
      const person = closeMatches[0]!.person;
      const askSubjectsOnly = /\b(?:subjects?\s+taught|which\s+subjects?|what\s+subjects?)\b/i.test(lower);
      const askContactOnly = /\b(?:how\s+to\s+contact|official\s+contact|email|office\s+ext)\b/i.test(lower);
      let lead = "";
      if (askSubjectsOnly) {
        lead = `Subjects listed for ${person.name}: ${missing(person.subjects)}\n\n`;
      } else if (askContactOnly) {
        lead = `Official contact for ${person.name}: ${formatOfficialContact(person)}\n\n`;
      }
      return {
        handled: true,
        answer: lead + formatFacultyCard(person),
        answerFound: true,
        status: "ready",
        reason: "faculty_profile_lookup",
        sourceUrl: person.profileUrl || person.sourcePage,
        sourceLabel: `Official profile — ${person.name}`,
        followUpSuggestions: buildPersonFollowUps(person, q),
        matchedPeople: [person],
      };
    }

    // Two or more similar names -> show them and ask which one is meant (Step 5!)
    const disambig = closeMatches.slice(0, 4).map((x) => x.person);
    const intro =
      disambig.length === 2
        ? "I found two people with similar names on the website. Which one do you mean?\n\n"
        : `I found ${disambig.length} people with similar names on the website. Which one do you mean?\n\n`;
    const ambigFollowUps = disambig
      .slice(0, 3)
      .map((p) => `Tell me about ${p.name} (${p.departmentCode})`);
    if (ambigFollowUps.length < 3 && disambig[0]) {
      const deptCode = disambig[0].departmentCode;
      const fallback =
        deptCode && deptCode !== "ADMIN"
          ? `Other faculty in ${deptCode} department`
          : "Who is the Principal of RVRJC?";
      if (!ambigFollowUps.includes(fallback)) ambigFollowUps.push(fallback);
    }
    return {
      handled: true,
      answer: intro + disambig.map(formatFacultyCard).join("\n\n---\n\n"),
      answerFound: true,
      status: "clarification_needed",
      reason: "faculty_ambiguous_name",
      sourceUrl: disambig[0]!.sourcePage,
      sourceLabel: "Official RVRJC Faculty Lists",
      followUpSuggestions: ambigFollowUps.slice(0, 3),
      matchedPeople: disambig,
    };
  }

  return null;
}

/**
 * Answers direct queries about top-level official RVRJC pages discovered in site_directory.json
 * (e.g., Vision & Mission, Founders, Governing Body, NES, NAAC, Patents, Research Centers, sitemap).
 * Never guesses unreachable page contents.
 */
export function tryAnswerSiteDirectoryQuery(
  rawQuery: string,
  siteDir: SiteDirectory | null,
): FacultyAnswerResult | null {
  if (!siteDir || !Array.isArray(siteDir.pages) || siteDir.pages.length === 0) return null;
  const q = String(rawQuery ?? "").trim();
  const lower = q.toLowerCase();

  if (/\bsitemap(\.xml)?\b/i.test(lower)) {
    return {
      handled: true,
      answer:
        `I could not open \`${RVRJC_OFFICIAL_URL}/sitemap.xml\` (${siteDir.sitemap_status}). ` +
        `I never guess what is on an unreachable page.\n\n` +
        `You can browse the verified official pages from the main menu or contact: ${RVRJC_OFFICIAL_CONTACT}.`,
      answerFound: false,
      status: "no_matching_document",
      reason: "site_page_unreachable",
      sourceUrl: RVRJC_OFFICIAL_URL,
      sourceLabel: "Official RVRJC Homepage",
      followUpSuggestions: [
        "Who is the Principal of RVRJC?",
        "What are the departments offered?",
        "What are the college helpline numbers?",
      ],
      matchedPeople: [],
    };
  }

  const pageTriggers: Array<{ re: RegExp; titleMatch: string }> = [
    { re: /\b(?:vision\s+and\s+mission|mission\s+and\s+vision|college\s+vision|college\s+mission)\b/i, titleMatch: "Vision and Mission" },
    { re: /\b(?:rvrjc\s+history|college\s+history|history\s+of\s+(?:rvrjc|the\s+college))\b/i, titleMatch: "RVR & JC History" },
    { re: /\b(?:about\s+nes|nagarjuna\s+education\s+society|other\s+institutes\s+under\s+nes)\b/i, titleMatch: "About NES" },
    { re: /\b(?:founders?\s+of\s+(?:rvrjc|the\s+college|institute)|who\s+founded\s+rvrjc)\b/i, titleMatch: "Founders" },
    { re: /\b(?:president'?s?\s+message|college\s+president)\b/i, titleMatch: "President's Message" },
    { re: /\b(?:executive\s+body)\b/i, titleMatch: "Executive Body" },
    { re: /\b(?:governing\s+body)\b/i, titleMatch: "Governing Body" },
    { re: /\b(?:organizational\s+map|org\s+chart|organization\s+structure)\b/i, titleMatch: "Organizational Map" },
    { re: /\b(?:rankings?\s+and\s+recognitions?|nirf\s+page|accreditation\s+and\s+affiliation)\b/i, titleMatch: "Rankings & Recognitions" },
    { re: /\b(?:research\s+centers?|r\s*&\s*d\s+cell|about\s+r\s*&\s*d)\b/i, titleMatch: "About R & D Cell" },
    { re: /\b(?:rvrjc\s+patents?|college\s+patents?)\b/i, titleMatch: "Patents" },
  ];

  for (const t of pageTriggers) {
    if (!t.re.test(lower)) continue;
    const hit = siteDir.pages.find((p) => p.title === t.titleMatch);
    if (!hit) continue;
    if (hit.status !== "ok") {
      return {
        handled: true,
        answer:
          `I could not open the official "${hit.title}" page (${hit.url}). ` +
          `I could not find this on the website right now. Official contact: ${RVRJC_OFFICIAL_CONTACT}.`,
        answerFound: false,
        status: "no_matching_document",
        reason: "site_page_unreachable",
        sourceUrl: hit.url,
        sourceLabel: hit.title,
        followUpSuggestions: [
          "What are the college helpline numbers?",
          "Who is the Principal of RVRJC?",
          "What departments are offered?",
        ],
        matchedPeople: [],
      };
    }
    const cleanSummary = hit.summary.replace(/\s+/g, " ").trim();
    return {
      handled: true,
      answer:
        `**${hit.title}** (${hit.category})\n\n` +
        (cleanSummary ? `${cleanSummary}...\n\n` : "") +
        `Official page: ${hit.url}`,
      answerFound: true,
      status: "ready",
      reason: "site_directory_lookup",
      sourceUrl: hit.url,
      sourceLabel: hit.title,
      followUpSuggestions: [
        "Who is the Principal of RVRJC?",
        "Who are the Directors of RVRJC?",
        "What are the college helpline numbers?",
      ],
      matchedPeople: [],
    };
  }

  return null;
}
