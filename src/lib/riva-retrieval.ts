/**
 * RIVA Strict Institutional Retrieval Engine (v4.0 — additive, preserves historical v3.2.2 rules)
 *
 * NON-NEGOTIABLE IDENTITY RULE:
 *   Academic document identity = REGULATION + SUBJECT CODE + DOCUMENT TYPE
 *
 * RIVA NEVER silently substitutes:
 *   - One regulation for another (e.g. R24 for R20)
 *   - One subject code for another (e.g. CS215 for CS216)
 *   - Theory for laboratory (or vice versa)
 *   - Syllabus for question bank (or vice versa)
 *   - One department's subject for another department's subject
 */

import { normalizeStudentQuery } from "./riva-nlu-normalize";
import { sanitizeDocumentText, safeExternalUrl } from "./riva-security";
import { detectSubjectAliasMention } from "./riva-subject-aliases";

export type RetrievalDoc = {
  id: string;
  title: string;
  cat: string;
  type: string;
  dept: string;
  reg: string;
  year: string;
  sem: string;
  grp: string;
  code: string;
  lab: boolean;
  fmt: string;
  url: string;
  src: string;
  pubDate: string;
  status: string;
  credits: string;
  ltpc: string;
  units: string[];
  assessment?: { internal?: string; external?: string } | null;
  excerpt: string;
};

export type CatalogueItem = {
  id: string;
  title: string;
  dept: string;
  reg: string;
  year: string;
  sem: string;
  grp: string;
  code: string;
  cat: string;
  type: string;
  lab: boolean;
  fmt: string;
  url: string;
  src: string;
  pubDate: string;
  colDate: string;
  sha: string;
  size: number;
  status: string;
  avail: string;
  dupOf: string;
  ocr: boolean;
  credits: string;
  ltpc: string;
  usable: boolean;
};

export type NoticeItem = {
  id: string;
  title: string;
  department: string;
  regulation: string;
  academic_year: string;
  category: string;
  publication_date: string;
  collection_date: string;
  url: string;
  source_page: string;
  source_type: string;
  document_id?: string;
};

export type TurnMsg = {
  role: "user" | "assistant";
  text: string;
};

export type RetrievalStatus =
  | "ready"
  | "clarification_needed"
  | "no_matching_document"
  | "ambiguous"
  | "invalid_request"
  | "notice_results"
  | "comparison_ready"
  | "ai_unavailable";

export type StrictRetrievalResult = {
  schemaVersion: "4.0.0";
  ok: boolean;
  status: RetrievalStatus;
  query: string;
  answer: string;
  answerFound: boolean;
  documentMatched: boolean;
  clarification?: string;
  mode: "rvrjc" | "general";
  sourceLabel?: string;
  sourceUrl?: string;
  pdfUrl?: string;
  source?: {
    id: string;
    title: string;
    category: string;
    documentType: string;
    department: string;
    regulation: string;
    subjectCode: string;
    year: string;
    format: string;
    verificationStatus: string;
    publicationDate: string;
    pdfUrl: string;
    sourcePage: string;
  } | undefined;
  alternatives?: Array<{
    id: string;
    title: string;
    reg: string;
    dept: string;
    code: string;
    type: string;
    url: string;
    note: string;
  }>;
  notices?: NoticeItem[];
  comparedDocs?: Array<{
    id: string;
    title: string;
    reg: string;
    dept: string;
    code: string;
    type: string;
    credits: string;
    ltpc: string;
    units: string[];
    url: string;
  }>;
  assumptions?: string[];
  reason: string;
  confidence: number;
};

const CODE_PREFIX_ALIASES: Record<string, string> = {
  CSE: "CS",
  PE: "CSPE",
  SL: "CSSL",
};

const BRANCH_PATTERNS: Array<[string, RegExp]> = [
  ["CSBS", /\bcsbs\b|computer science (?:and|&) business(?: systems)?/i],
  ["CSD", /\bcsd\b|cse\s*\(\s*data science\s*\)|data science branch/i],
  ["CSM", /\bcsm\b|\baiml\b|ai\s*(?:and|&)\s*ml\b|artificial intelligence (?:and|&) machine learning/i],
  ["CSO", /\bcso\b|cse\s*\(\s*iot\s*\)|internet of things/i],
  ["AIDS", /\baids\b|\bai\s*(?:and|&)\s*ds\b|artificial intelligence (?:and|&) data science/i],
  ["QTC", /\bqtc\b|quantum computing/i],
  ["CSE", /\bcse\b|computer science(?: (?:and|&) engineering)?/i],
  ["CHEMICAL", /\bchemical\b|\bche\b/i],
  ["ECE", /\bece\b|electronics (?:and|&) communication/i],
  ["EEE", /\beee\b|electrical (?:and|&) electronics/i],
  ["MCA", /\bmca\b|computer applications/i],
  ["MBA", /\bmba\b/i],
  ["BBA", /\bbba\b/i],
  ["ME", /\bmechanical\b|\bmech\b/i],
  ["CE", /\bcivil\b/i],
  ["IT", /\binformation technology\b/i],
  ["AI", /\bartificial intelligence\b/i],
];

const STRICT_SHORT_BRANCHES: Array<[string, RegExp]> = [
  ["IT", /\b(?:R\s*-?\s*\d{2}\s+)?IT\b(?:\s+(?:branch|dept|department|syllabus|scheme|b\.?tech))|\b(?:for|in|of|dept|branch)\s+IT\b|\bR\s*-?\s*\d{2}\s+IT\b/i],
  ["ME", /\b(?:R\s*-?\s*\d{2}\s+)?ME\b(?:\s+(?:branch|dept|department|syllabus|scheme|b\.?tech))|\b(?:for|in|of|dept|branch)\s+ME\b|\bR\s*-?\s*\d{2}\s+ME\b/i],
  ["CE", /\b(?:R\s*-?\s*\d{2}\s+)?CE\b(?:\s+(?:branch|dept|department|syllabus|scheme|b\.?tech))|\b(?:for|in|of|dept|branch)\s+CE\b|\bR\s*-?\s*\d{2}\s+CE\b/i],
  ["AI", /\b(?:R\s*-?\s*\d{2}\s+)?AI\b(?:\s+(?:branch|dept|department|syllabus|scheme|b\.?tech))|\b(?:for|in|of|dept|branch)\s+AI\b|\bR\s*-?\s*\d{2}\s+AI\b/i],
];

const SUBJECT_ABBREVIATIONS = [
  "daa", "dld", "dbms", "os", "cn", "ds", "oops", "oop", "pps", "uhv", "dip",
  "beee", "dms", "wt", "se", "toc", "cd", "coa", "dsa", "ml", "dl", "nlp",
  "flat", "dsp", "vlsi", "emtl", "som", "fm", "dom", "kom", "thermo", "m1", "m2", "m3",
];

const MONTH_MAP: Record<string, string> = {
  january: "01", jan: "01", february: "02", feb: "02", march: "03", mar: "03",
  april: "04", apr: "04", may: "05", june: "06", jun: "06", july: "07", jul: "07",
  august: "08", aug: "08", september: "09", sep: "09", sept: "09",
  october: "10", oct: "10", november: "11", nov: "11", december: "12", dec: "12",
};

export function normalizeRegulation(text: string): string {
  const m = String(text ?? "").match(/\bR\s*[-_.]?\s*(\d{2})\b/i);
  return m?.[1] ? `R${m[1]}` : "";
}

export function extractAllRegulations(text: string): string[] {
  const seen = new Set<string>();
  const rx = /\bR\s*[-_.]?\s*(\d{2})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(String(text ?? ""))) !== null) {
    if (m[1]) seen.add(`R${m[1]}`);
  }
  return Array.from(seen);
}

export function normalizeSubjectCode(raw: string): string {
  const clean = String(raw ?? "").toUpperCase().replace(/[\s\-_.\/]+/g, "");
  const m = clean.match(/^([A-Z]{2,6})(\d{1,3})([A-Z]?)$/);
  if (!m?.[1] || !m[2]) return clean;
  const prefix = CODE_PREFIX_ALIASES[m[1]] ?? m[1];
  const digits = String(parseInt(m[2], 10)).padStart(m[2].length === 3 ? 3 : m[2].length, "0");
  return `${prefix}${digits}${m[3] ?? ""}`;
}

export function extractSubjectCodes(text: string): Array<{ key: string; raw: string }> {
  const found = new Map<string, string>();
  // Covers all 58 official RVRJC subject-code prefixes (core, PE, OE, MR, EL, SL, MC, OL, PG)
  const rx =
    /\b(cael|cboe|cbpe|cbsl|cdoe|cdpe|cdsl|ceoe|cepe|cesl|chpe|chsl|cmmr|cmoe|cmpe|cmsl|cooe|cope|cosl|csoe|cspe|cssl|csmr|ecoe|ecpe|ecsl|ecmc|eeoe|eepe|eesl|fsmr|hsel|itoe|itpe|itsl|meoe|mepe|mesl|seel|vlel|vlmr|cse|cs|ece|ec|eee|ee|it|me|ce|ch|cb|cd|cm|co|ca|mb|ms|ai|ad|qt|qc|se|vl|ol|mc|pe|sl|bs|hs|es)\s*[-_.]?\s*(\d{1,3})([a-z]?)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(text)) !== null) {
    const letters = (m[1] ?? "").toUpperCase();
    const digits = m[2] ?? "";
    const suffix = (m[3] ?? "").toUpperCase();
    // Avoid false positives like "IT 2" or "ME 1" or "CS 1" or "SE 2"
    if (["CS", "CSE", "IT", "ME", "CE", "EC", "ECE", "EE", "EEE", "AI", "CH", "QC", "SE", "VL", "MS", "CA", "AD", "CB", "CD", "CM", "CO"].includes(letters) && digits.length < 3) {
      continue;
    }
    if (["PE", "SL", "MC", "OL", "ECMC", "ECSL", "CSPE", "CSSL", "CBPE", "CDPE", "CMPE", "COPE", "ECPE", "EEPE", "ITPE", "MEPE", "CEPE", "CHPE"].includes(letters) && digits.length > 2) continue;
    // Skip ordinary words like "CSOE" without digits (already required by \d{1,3}) or "MS 1" / "ES 2"
    if (["BS", "HS", "ES"].includes(letters) && digits.length < 3) continue;
    const raw = `${letters}${digits}${suffix}`;
    const key = normalizeSubjectCode(raw);
    if (!found.has(key)) found.set(key, raw);
  }
  return Array.from(found.entries()).map(([key, raw]) => ({ key, raw }));
}

export function detectBranch(text: string): string {
  for (const [code, rx] of BRANCH_PATTERNS) {
    if (rx.test(text)) return code;
  }
  for (const [code, rx] of STRICT_SHORT_BRANCHES) {
    if (rx.test(text)) return code;
  }
  return "";
}

export type RequestedDocType =
  | "question_bank"
  | "lab_syllabus"
  | "theory_syllabus"
  | "syllabus"
  | "curriculum"
  | "regulation"
  | "academic_calendar"
  | "exam_timetable"
  | "notice"
  | "any";

export function detectDocType(text: string): RequestedDocType {
  const q = String(text ?? "").toLowerCase();
  if (/\b(question\s*bank|model\s*questions?|model\s*papers?|question\s*papers?|previous\s*papers?|old\s*papers?|imp\s*questions?)\b/.test(q)) {
    return "question_bank";
  }
  if (/\b(lab|labs|laboratory|practical|practicals|experiments?)\b/.test(q)) {
    return "lab_syllabus";
  }
  if (/\b(academic\s*calendar|calendar|calender)\b/.test(q)) {
    return "academic_calendar";
  }
  if (/\b(exam\s*time\s*table|time\s*table|timetable|exam\s*schedule)\b/.test(q)) {
    return "exam_timetable";
  }
  if (/\b(scheme|curriculum|course\s*structure)\b/.test(q) && !/\bsyllabus\b/.test(q)) {
    return "curriculum";
  }
  if (/\b(regulation|regulations|regs?|sgpa|cgpa|grading|attendance|condonation|detention|promotion|credit\s*transfer|gap\s*year|malpractice|grace\s*marks)\b/.test(q)) {
    return "regulation";
  }
  if (/\b(theory)\b/.test(q)) {
    return "theory_syllabus";
  }
  if (/\b(syllabus|syllabi|course\s*outline|subject\s*outline|outline|units?|course\s*objectives?|course\s*outcomes?|text\s*books?|pdf|document)\b/.test(q)) {
    return "syllabus";
  }
  if (/\b(notice|notices|circular|circulars|notification|notifications|announcement|announcements|latest\s*news)\b/.test(q)) {
    return "notice";
  }
  return "any";
}

function docMatchesRequestedType(doc: { type: string; cat: string; lab: boolean; title: string }, reqType: RequestedDocType): boolean {
  const t = doc.type.toLowerCase();
  const c = doc.cat.toLowerCase();
  const titleL = doc.title.toLowerCase();
  if (reqType === "question_bank") {
    return t.includes("question") || titleL.includes("question bank") || titleL.includes("model question");
  }
  if (reqType === "lab_syllabus") {
    return doc.lab || /\blab(?:oratory)?\b/.test(t);
  }
  if (reqType === "theory_syllabus") {
    return (c === "syllabi" || t === "syllabus") && !doc.lab && !/\blab(?:oratory)?\b/.test(t);
  }
  if (reqType === "syllabus") {
    return c === "syllabi" || t.includes("syllabus");
  }
  if (reqType === "curriculum") {
    return c === "curriculum" || t.includes("curriculum") || t.includes("scheme");
  }
  if (reqType === "regulation") {
    return c === "regulations" || t.includes("regulation");
  }
  if (reqType === "academic_calendar") {
    return c === "academic_calendars" || t.includes("calendar");
  }
  if (reqType === "exam_timetable") {
    return t.includes("time table") || titleL.includes("time table") || titleL.includes("timetable");
  }
  return true;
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

function docProgramme(doc: { title: string; dept: string; url: string }): string {
  const s = `${doc.title} ${doc.dept} ${doc.url}`.toLowerCase();
  if (/\bbba\b/.test(s)) return "BBA";
  if (/\bmba\b/.test(s)) return "MBA";
  if (/\bmca\b/.test(s)) return "MCA";
  if (/m\.?tech/.test(s)) return "MTECH";
  if (/b\.?tech|-ug-/.test(s)) return "BTECH";
  return "";
}

function formatDocTypeLabel(rt: RequestedDocType): string {
  switch (rt) {
    case "question_bank": return "Question Bank";
    case "lab_syllabus": return "Laboratory Syllabus";
    case "theory_syllabus": return "Theory Syllabus";
    case "syllabus": return "Syllabus";
    case "curriculum": return "Curriculum / Scheme";
    case "regulation": return "Academic Regulation";
    case "academic_calendar": return "Academic Calendar";
    case "exam_timetable": return "Exam Time Table";
    default: return "Document";
  }
}

export function resolveMultiTurnQuery(question: string, history: TurnMsg[]): string {
  const q = question.trim();
  // Find if previous assistant turn was a clarification prompt
  let pendingClarification = "";
  let prevUserQ = "";
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i];
    if (!turn) continue;
    if (turn.role === "assistant" && !pendingClarification) {
      const tl = turn.text.toLowerCase();
      if (
        tl.includes("which regulation") ||
        tl.includes("which subject code") ||
        tl.includes("academic identifiers") ||
        tl.includes("which department")
      ) {
        pendingClarification = tl;
      } else {
        break;
      }
    } else if (turn.role === "user" && pendingClarification) {
      prevUserQ = turn.text;
      break;
    }
  }
  if (!pendingClarification || !prevUserQ) return q;
  // Combine only when current message looks like a short clarification reply
  const words = q.split(/\s+/).filter(Boolean).length;
  const hasReg = Boolean(normalizeRegulation(q));
  const hasCode = extractSubjectCodes(q).length > 0;
  const hasBranch = Boolean(detectBranch(q));
  if (words <= 6 && (hasReg || hasCode || hasBranch || /^\d{3}[a-z]?$/i.test(q))) {
    return `${prevUserQ} ${q}`.trim();
  }
  return q;
}

export function isNoticeQuery(q: string): boolean {
  const ql = q.toLowerCase();
  return (
    /\b(latest|recent|new)\s+(college\s+)?(notices?|circulars?|notifications?|announcements?|exam\s+notifications?|department\s+announcements?|news)\b/.test(ql) ||
    /\b(notices?|circulars?|notifications?|announcements?)\b/.test(ql) ||
    /\bpublished\s+(in|during)\b/.test(ql) ||
    /\b(show|find|list|get)\b.*\b(exam(?:ination)?\s+notifications?|admission\s+notifications?|scholarship\s+notices?|placement\s+notices?|holiday\s+notices?|academic\s+calendar)\b/.test(ql)
  );
}

export function filterNotices(
  notices: NoticeItem[],
  opts: {
    q?: string;
    dept?: string;
    reg?: string;
    cat?: string;
    month?: string; // "01".."12" or name
    year?: string;  // "2026"
    sort?: string;  // "newest" | "oldest"
  },
): NoticeItem[] {
  const qNorm = (opts.q ?? "").toLowerCase().trim();
  const rawTerms = qNorm
    .split(/\s+/)
    .filter(
      (w) =>
        w.length >= 2 &&
        ![
          "the",
          "and",
          "for",
          "all",
          "show",
          "give",
          "get",
          "find",
          "list",
          "latest",
          "recent",
          "new",
          "official",
          "links",
          "link",
          "pdf",
          "pdfs",
          "only",
          "notices",
          "notice",
          "notifications",
          "notification",
          "circulars",
          "circular",
          "announcements",
          "announcement",
          "published",
          "during",
          "from",
          "in",
          "of",
          "to",
          "me",
          "are",
          "last",
          "date",
        ].includes(w),
    );
  const semNumMap: Record<string, string[]> = {
    "1": ["sem-i", "i-sem", "1st", "first semester", "i/iv"],
    "2": ["sem-ii", "ii-sem", "2nd", "second semester"],
    "3": ["sem-iii", "iii-sem", "3rd", "third semester", "ii/iv"],
    "4": ["sem-iv", "iv-sem", "4th", "fourth semester"],
    "5": ["sem-v", "v-sem", "5th", "fifth semester", "iii/iv"],
    "6": ["sem-vi", "vi-sem", "6th", "sixth semester"],
    "7": ["sem-vii", "vii-sem", "7th", "seventh semester", "iv/iv"],
    "8": ["sem-viii", "viii-sem", "8th", "eighth semester"],
  };
  const qTerms = rawTerms.filter((t) => !/^(?:20\d{2}|r\d{2})$/i.test(t));
  const deptNorm = (opts.dept ?? "").toUpperCase().trim();
  const regNorm = normalizeRegulation(opts.reg ?? "");
  const catNorm = (opts.cat ?? "").toLowerCase().trim();
  const monthNorm = MONTH_MAP[(opts.month ?? "").toLowerCase().trim()] ?? (opts.month ?? "").padStart(2, "0");
  const yearNorm = (opts.year ?? "").trim();

  const filtered = notices.filter((n) => {
    if (deptNorm && deptNorm !== "ALL" && n.department.toUpperCase() !== deptNorm) return false;
    if (regNorm && n.regulation.toUpperCase() !== regNorm) return false;
    if (catNorm && catNorm !== "all" && n.category.toLowerCase() !== catNorm) return false;
    const dStr = `${n.publication_date} ${n.academic_year} ${n.title}`;
    if (yearNorm && !dStr.includes(yearNorm)) return false;
    if (opts.month && monthNorm && monthNorm !== "00") {
      const mNameMatches = Object.entries(MONTH_MAP)
        .filter(([, num]) => num === monthNorm)
        .map(([name]) => name);
      const pubL = n.publication_date.toLowerCase();
      const hitNum = new RegExp(`[-/.]${monthNorm}[-/.]|^\\d{4}-${monthNorm}-`).test(pubL);
      const hitName = mNameMatches.some((mn) => new RegExp(`\\b${mn}\\b`, "i").test(pubL));
      if (!hitNum && !hitName) return false;
    }
    if (qTerms.length > 0) {
      const hay = `${n.title} ${n.department} ${n.regulation} ${n.category} ${n.publication_date}`.toLowerCase();
      for (const t of qTerms) {
        if (t === "fee" || t === "fees") {
          if (!/\b(fee|fees|revaluat)/i.test(hay)) return false;
        } else if (t === "supply" || t === "supple" || t === "suppy") {
          if (!/\b(supple|supplementary)\b/i.test(hay)) return false;
        } else if (t === "reval") {
          if (!/\b(revaluat|reval)/i.test(hay)) return false;
        } else if (t === "tt" || t === "timetable") {
          if (!/\b(time\s*table|timetable|schedule)\b/i.test(hay)) return false;
        } else if (t === "mid" || t === "mids" || t === "sessional") {
          if (!/\b(mid|mids|sessional|internal)\b/i.test(hay)) return false;
        } else if (t === "exam" || t === "examination" || t === "exams") {
          if (
            n.category !== "examination" &&
            !/\b(exam|examination|revaluat|supple|regular|mid|time\s*table)\b/i.test(hay)
          ) {
            return false;
          }
        } else if (semNumMap[t]) {
          const hitSem =
            semNumMap[t]!.some((pat) => hay.includes(pat)) ||
            new RegExp(`\\bsem[-\\s]*[ivx, ]*\\b${t}\\b`, "i").test(hay);
          if (!hitSem) return false;
        } else if (!hay.includes(t)) {
          return false;
        }
      }
    }
    return true;
  });

  // Deduplicate identical URLs (prefer descriptive title over generic "View Notice")
  const seenUrl = new Map<string, NoticeItem>();
  const finalList: NoticeItem[] = [];
  for (const item of filtered) {
    const u = (item.url || "").trim();
    if (u && seenUrl.has(u)) {
      const prev = seenUrl.get(u)!;
      if (/^view notice$/i.test(prev.title.trim()) && !/^view notice$/i.test(item.title.trim())) {
        const idx = finalList.indexOf(prev);
        if (idx >= 0) finalList[idx] = item;
        seenUrl.set(u, item);
      }
      continue;
    }
    if (u) seenUrl.set(u, item);
    finalList.push(item);
  }

  const parseSortDate = (s: string): number => {
    if (!s) return 0;
    const iso = s.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (iso?.[1] && iso[2] && iso[3]) return Number(`${iso[1]}${iso[2].padStart(2, "0")}${iso[3].padStart(2, "0")}`);
    const dmy = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if (dmy?.[1] && dmy[2] && dmy[3]) return Number(`${dmy[3]}${dmy[2].padStart(2, "0")}${dmy[1].padStart(2, "0")}`);
    const dmony = s.match(/(\d{1,2})[-/\s]([a-z]+)[-/\s,]*(\d{4})/i);
    if (dmony?.[1] && dmony[2] && dmony[3]) {
      const mn = MONTH_MAP[dmony[2].toLowerCase()] ?? "00";
      return Number(`${dmony[3]}${mn}${dmony[1].padStart(2, "0")}`);
    }
    return 0;
  };

  finalList.sort((a, b) => {
    const da = parseSortDate(a.publication_date);
    const db = parseSortDate(b.publication_date);
    if (opts.sort === "oldest") {
      if (da === 0 && db === 0) return a.id.localeCompare(b.id);
      if (da === 0) return 1;
      if (db === 0) return -1;
      return da - db;
    }
    if (da !== db) return db - da;
    return b.collection_date.localeCompare(a.collection_date);
  });

  return finalList;
}

function scoreExcerpt(text: string, queryTerms: string[]): number {
  const tl = text.toLowerCase();
  let s = 0;
  for (const t of queryTerms) {
    const rx = new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "gi");
    const count = (tl.match(rx) ?? []).length;
    if (count > 0) s += 1 + Math.min(Math.log2(count), 3);
  }
  return s;
}

function buildDocSummaryAnswer(doc: RetrievalDoc, query: string): string {
  const { text: safeExcerpt } = sanitizeDocumentText(doc.excerpt);
  const lines: string[] = [];
  const badgeParts = [doc.reg, doc.dept !== "INSTITUTIONAL" ? doc.dept : "", doc.code, doc.type].filter(Boolean);
  lines.push(`📄 ${doc.title}`);
  lines.push(`Identifiers: ${badgeParts.join(" · ")}${doc.sem ? ` · Semester ${doc.sem}` : ""}${doc.grp ? ` · ${doc.grp}` : ""}`);
  if (doc.ltpc || doc.credits) {
    lines.push(`Structure: ${doc.ltpc ? `L-T-P-C ${doc.ltpc}` : ""}${doc.ltpc && doc.credits ? " · " : ""}${doc.credits ? `Credits: ${doc.credits}` : ""}`);
  }
  if (doc.assessment?.internal || doc.assessment?.external) {
    lines.push(`Assessment: ${doc.assessment.internal ? `Internal ${doc.assessment.internal}` : ""}${doc.assessment.internal && doc.assessment.external ? " / " : ""}${doc.assessment.external ? `External ${doc.assessment.external}` : ""}`);
  }
  if (doc.pubDate) lines.push(`Published: ${doc.pubDate}`);
  lines.push(`Verification: ${doc.status === "verified_official" ? "Verified Official Document" : "Downloaded (Pending Review)"} · Format: ${doc.fmt.toUpperCase()}`);
  lines.push("");

  // Show units or most relevant passage from the extracted excerpt
  if (doc.units && doc.units.length > 0 && /syllabus|unit|topic|course|pdf|what|cover/i.test(query)) {
    lines.push("Units / Sections detected:");
    for (const u of doc.units.slice(0, 6)) {
      lines.push(`• ${u.slice(0, 140)}`);
    }
  } else {
    const qTerms = query
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !["what", "which", "where", "when", "does", "that", "this", "from", "with", "about", "syllabus", "regulation", "regulations", "rules", "btech", "pdf", "show", "give", "find"].includes(w));
    const paragraphs = safeExcerpt.split(/\n{1,}/).map((p) => p.trim()).filter((p) => p.length >= 30 && !p.startsWith("[[PAGE"));
    const best =
      qTerms.length > 0
        ? paragraphs
            .map((p) => ({ p, s: scoreExcerpt(p, qTerms) }))
            .sort((a, b) => b.s - a.s)
            .slice(0, 4)
            .filter((x) => x.s > 0)
            .map((x) => x.p)
        : paragraphs.slice(0, 3);
    const chosen = best.length > 0 ? best : paragraphs.slice(0, 3);
    if (chosen.length > 0) {
      lines.push("Excerpt from official document:");
      for (const p of chosen) {
        lines.push(`• ${p.slice(0, 260)}`);
      }
    }
  }
  return lines.join("\n").slice(0, 1600);
}

function toSource(doc: RetrievalDoc): StrictRetrievalResult["source"] {
  const safePdf = safeExternalUrl(doc.url);
  const safePage = safeExternalUrl(doc.src);
  return {
    id: doc.id,
    title: doc.title,
    category: doc.cat,
    documentType: doc.type,
    department: doc.dept,
    regulation: doc.reg,
    subjectCode: doc.code,
    year: doc.year,
    format: doc.fmt,
    verificationStatus: doc.status,
    publicationDate: doc.pubDate,
    pdfUrl: safePdf,
    sourcePage: safePage,
  };
}

function baseResult(query: string, overrides: Partial<StrictRetrievalResult>): StrictRetrievalResult {
  return {
    schemaVersion: "4.0.0",
    ok: true,
    status: "no_matching_document",
    query,
    answer: "",
    answerFound: false,
    documentMatched: false,
    mode: "rvrjc",
    reason: "",
    confidence: 0,
    ...overrides,
  };
}

export function runStrictAcademicRetrieval(
  rawQuery: string,
  history: TurnMsg[],
  catalogue: CatalogueItem[],
  retrievalDocs: RetrievalDoc[],
  notices: NoticeItem[],
): StrictRetrievalResult {
  const resolvedQuery = normalizeStudentQuery(resolveMultiTurnQuery(rawQuery, history)).normalized;
  const ql = resolvedQuery.toLowerCase();
  const reg = normalizeRegulation(resolvedQuery);
  const codes = extractSubjectCodes(resolvedQuery);
  const branch = detectBranch(resolvedQuery);
  const prog = detectProgramme(resolvedQuery);
  const docType = detectDocType(resolvedQuery);

  const docsById = new Map<string, RetrievalDoc>();
  for (const d of retrievalDocs) docsById.set(d.id, d);

  // Merge available catalogue items (so even docs without extracted excerpt can be accurately reported!)
  const availableItems = catalogue.filter((c) => c.avail === "available");

  // ---------- 1. Course comparison ("compare R24 CS215 and R24 CS216") ----------
  if (/\b(compare|comparison|difference between|vs\.?|versus)\b/.test(ql) && codes.length >= 2) {
    if (!reg) {
      return baseResult(resolvedQuery, {
        status: "clarification_needed",
        clarification: `Please specify the regulation (e.g. R26, R24, R20, R18) for comparing ${codes.map((c) => c.raw).join(" and ")}.`,
        answer: `Which regulation should I use to compare ${codes.map((c) => c.raw).join(" and ")}? For example: "Compare R24 ${codes[0]?.raw ?? "CS215"} and R24 ${codes[1]?.raw ?? "CS216"}".`,
        reason: "regulation_missing_for_comparison",
      });
    }
    const found: RetrievalDoc[] = [];
    const missing: string[] = [];
    for (const c of codes.slice(0, 3)) {
      const m = retrievalDocs.find(
        (d) =>
          d.reg === reg &&
          normalizeSubjectCode(d.code) === c.key &&
          (d.cat === "syllabi" || d.type.toLowerCase().includes("syllabus")),
      );
      if (m) found.push(m);
      else missing.push(`${reg} ${c.raw}`);
    }
    if (missing.length > 0 && found.length === 0) {
      return baseResult(resolvedQuery, {
        status: "no_matching_document",
        answer: `I couldn't find official syllabus documents for ${missing.join(", ")} in the RIVA repository. RIVA never substitutes another regulation or subject code.`,
        reason: "comparison_docs_not_found",
      });
    }
    const lines = [`📊 Course Comparison (${reg}):`, ""];
    for (const d of found) {
      lines.push(`• ${d.code} — ${d.title}`);
      if (d.ltpc || d.credits) lines.push(`  Structure: ${d.ltpc ? `L-T-P-C ${d.ltpc}` : ""} ${d.credits ? `Credits: ${d.credits}` : ""}`.trim());
      if (d.units.length > 0) lines.push(`  Units: ${d.units.slice(0, 5).map((u) => u.slice(0, 60)).join(" | ")}`);
      lines.push(`  Official link: ${safeExternalUrl(d.url)}`);
    }
    if (missing.length > 0) {
      lines.push("");
      lines.push(`Not found in repository: ${missing.join(", ")} (no substitution made).`);
    }
    const first = found[0];
    return baseResult(resolvedQuery, {
      status: "comparison_ready",
      answer: lines.join("\n"),
      answerFound: found.length > 0,
      documentMatched: found.length > 0,
      comparedDocs: found.map((d) => ({
        id: d.id, title: d.title, reg: d.reg, dept: d.dept, code: d.code,
        type: d.type, credits: d.credits, ltpc: d.ltpc, units: d.units.slice(0, 5), url: safeExternalUrl(d.url),
      })),
      ...(first
        ? {
            source: toSource(first),
            sourceLabel: "⬇️ Official Source PDF",
            sourceUrl: safeExternalUrl(first.url),
            pdfUrl: safeExternalUrl(first.url),
          }
        : {}),
      reason: "comparison_resolved",
      confidence: missing.length === 0 ? 0.95 : 0.7,
    });
  }

  // ---------- 2. Notice & circular queries ----------
  if (isNoticeQuery(resolvedQuery) && codes.length === 0) {
    let catFilter = "";
    const hasFeeTerms = /\b(fee|fees|revaluat)/i.test(ql);
    if (hasFeeTerms) {
      catFilter = ""; // Fee notifications live in `notices`, not only `examination`
    } else if (/\bexam(?:ination)?\b/.test(ql)) catFilter = "examination";
    else if (/\badmission\b/.test(ql)) catFilter = "admissions";
    else if (/\bacademic\s+calendar|calendar\b/.test(ql)) catFilter = "academic_calendars";
    else if (/\bplacement\b/.test(ql)) catFilter = "placements";
    else if (/\bcircular|newsletter\b/.test(ql)) catFilter = "circulars";

    let monthFilter = "";
    for (const [mName, mNum] of Object.entries(MONTH_MAP)) {
      if (new RegExp(`\\b${mName}\\b`, "i").test(ql)) {
        monthFilter = mNum;
        break;
      }
    }
    const yrM = resolvedQuery.match(/\b(202[0-9])\b/);
    const yearFilter = yrM?.[1] ?? "";
    const keywordTokens: string[] = [];
    if (hasFeeTerms) keywordTokens.push("fee");
    if (/\brevaluat/i.test(ql)) keywordTokens.push("revaluation");
    if (/\bsuppl(?:y|e|ementary)?\b/i.test(ql)) keywordTokens.push("suppl");
    if (/\bregular\b/i.test(ql)) keywordTokens.push("regular");
    if (/\brevised\b/i.test(ql)) keywordTokens.push("revised");
    if (/\bbus\b|\btransport\b/i.test(ql)) keywordTokens.push("bus");
    if (/\bscholarship\b/i.test(ql)) keywordTokens.push("scholarship");
    if (/\bholiday\b/i.test(ql)) keywordTokens.push("holiday");
    const semNumM =
      ql.match(/\b(?:sem|semester)[\s\-–]*([1-8])\b/) ??
      ql.match(/\b([1-8])(?:st|nd|rd|th)?\s*(?:sem|semester)\b/);
    if (semNumM?.[1]) keywordTokens.push(semNumM[1]);

    const matchedNotices = filterNotices(notices, {
      q: keywordTokens.join(" "),
      dept: branch || "",
      reg,
      cat: catFilter,
      month: monthFilter,
      year: yearFilter,
      sort: "newest",
    });

    if (matchedNotices.length === 0) {
      return baseResult(resolvedQuery, {
        status: "no_matching_document",
        answer: `No official notices matched those filters${reg ? ` (${reg})` : ""}${branch ? ` (${branch})` : ""}${catFilter ? ` (${catFilter})` : ""}${monthFilter ? ` (month ${monthFilter})` : ""}${yearFilter ? ` (${yearFilter})` : ""}. Check the Notices tab or official RVRJC website for updates.`,
        sourceLabel: "Official RVRJC Homepage Notices",
        sourceUrl: "https://rvrjcce.ac.in/index.php",
        reason: "no_matching_notices",
      });
    }

    const top = matchedNotices.slice(0, 8);
    const lines = [
      `📢 Official RVRJC ${catFilter ? catFilter.replace(/_/g, " ") : "Notices & Circulars"} (${matchedNotices.length} found, showing latest ${top.length}):`,
      "",
    ];
    for (const n of top) {
      const dt = n.publication_date ? `Published: ${n.publication_date}` : `Collected: ${n.collection_date} (pub date not printed)`;
      lines.push(`• ${n.title.slice(0, 150)} [${n.department}${n.regulation ? ` · ${n.regulation}` : ""} · ${dt}]`);
    }
    lines.push("");
    lines.push("Open the Notices tab to filter, sort by date, and download official notices.");
    return baseResult(resolvedQuery, {
      status: "notice_results",
      answer: lines.join("\n"),
      answerFound: true,
      documentMatched: true,
      notices: top,
      sourceLabel: "Official Notices & Circulars",
      sourceUrl: safeExternalUrl(top[0]?.url) || "https://rvrjcce.ac.in/index.php",
      reason: "notices_matched",
      confidence: 0.9,
    });
  }

  // ---------- 3. Strict Academic Document Routing (REGULATION + SUBJECT CODE + DOC TYPE) ----------
  if (codes.length > 1) {
    return baseResult(resolvedQuery, {
      status: "ambiguous",
      clarification: `Your query mentions multiple subject codes (${codes.map((c) => c.raw).join(", ")}). Please ask about one subject code at a time, or say "Compare R24 ${codes[0]?.raw ?? ""} and R24 ${codes[1]?.raw ?? ""}".`,
      answer: `Please ask about one subject code at a time (found: ${codes.map((c) => c.raw).join(", ")}), or ask to compare them with explicit regulations.`,
      reason: "multiple_course_codes",
    });
  }

  if (codes.length === 1) {
    const codeObj = codes[0]!;
    const reqType: RequestedDocType = docType === "any" ? "syllabus" : docType;

    // HARD RULE: Subject code WITHOUT regulation MUST ask for regulation! Never substitute/guess!
    if (!reg) {
      const availableRegs = Array.from(
        new Set(
          availableItems
            .filter((c) => normalizeSubjectCode(c.code) === codeObj.key && c.reg)
            .map((c) => c.reg),
        ),
      ).sort();
      const availNote =
        availableRegs.length > 0
          ? ` Available regulations in our repository for ${codeObj.raw}: ${availableRegs.join(", ")}.`
          : "";
      const prompt = `Which regulation do you need for ${codeObj.raw} ${formatDocTypeLabel(reqType)}? (For example: R26, R24, R20, R18.)${availNote}`;
      return baseResult(resolvedQuery, {
        status: "clarification_needed",
        clarification: prompt,
        answer: prompt,
        reason: "regulation_required_for_subject_code",
      });
    }

    // Filter STRICTLY by REGULATION + SUBJECT CODE
    const regAndCode = availableItems.filter(
      (c) => c.reg === reg && normalizeSubjectCode(c.code) === codeObj.key,
    );

    // Filter further by DOCUMENT TYPE (Syllabus vs Lab Syllabus vs Question Bank vs Curriculum)
    const exact = regAndCode.filter((c) => docMatchesRequestedType(c, reqType));

    // Handle optional branch constraint
    let finalExact = exact;
    if (branch && exact.length > 1) {
      const bf = exact.filter((c) => c.dept === branch);
      if (bf.length > 0) finalExact = bf;
    }

    if (finalExact.length === 0) {
      // Explain honestly WITHOUT substituting!
      const otherTypes = regAndCode.map((c) => c.type);
      const otherRegs = Array.from(
        new Set(
          availableItems
            .filter((c) => normalizeSubjectCode(c.code) === codeObj.key && c.reg && c.reg !== reg)
            .map((c) => c.reg),
        ),
      ).sort();

      let msg = `No official ${reg} ${codeObj.raw} ${formatDocTypeLabel(reqType)} was found in the RIVA repository.`;
      if (otherTypes.length > 0) {
        msg += ` Note: ${reg} ${codeObj.raw} only has [${Array.from(new Set(otherTypes)).join(", ")}] — RIVA never substitutes a different document type.`;
      } else if (otherRegs.length > 0) {
        msg += ` Note: ${codeObj.raw} exists only under [${otherRegs.join(", ")}] — RIVA never substitutes another regulation for ${reg}.`;
      }
      return baseResult(resolvedQuery, {
        status: "no_matching_document",
        answer: msg,
        reason: otherTypes.length > 0 ? "document_type_mismatch_no_substitution" : otherRegs.length > 0 ? "regulation_mismatch_no_substitution" : "exact_document_not_found",
        alternatives: regAndCode.slice(0, 3).map((c) => ({
          id: c.id, title: c.title, reg: c.reg, dept: c.dept, code: c.code, type: c.type,
          url: safeExternalUrl(c.url), note: "Different document type — NOT used as answer",
        })),
      });
    }

    // Prefer verified_official with extracted text
    finalExact.sort((a, b) => {
      const av = a.status === "verified_official" ? 2 : 1;
      const bv = b.status === "verified_official" ? 2 : 1;
      if (av !== bv) return bv - av;
      const au = docsById.has(a.id) ? 1 : 0;
      const bu = docsById.has(b.id) ? 1 : 0;
      return bu - au;
    });

    const chosenItem = finalExact[0]!;
    const fullDoc = docsById.get(chosenItem.id);
    const safePdf = safeExternalUrl(chosenItem.url);
    const safePage = safeExternalUrl(chosenItem.src);

    if (fullDoc) {
      return baseResult(resolvedQuery, {
        status: "ready",
        answer: buildDocSummaryAnswer(fullDoc, resolvedQuery),
        answerFound: true,
        documentMatched: true,
        source: toSource(fullDoc),
        sourceLabel: safePdf ? `⬇️ Official ${chosenItem.fmt.toUpperCase()} (${chosenItem.reg} ${chosenItem.code})` : "Official RVRJC Source",
        sourceUrl: safePdf || safePage,
        pdfUrl: safePdf,
        reason: "exact_reg_code_type_match",
        confidence: 0.98,
      });
    }

    return baseResult(resolvedQuery, {
      status: "ready",
      answer: `📄 ${chosenItem.title}\nIdentifiers: ${chosenItem.reg} · ${chosenItem.dept} · ${chosenItem.code} · ${chosenItem.type}\nNote: The official document link is verified in the catalogue, though full text extraction is pending review.\nVerification: ${chosenItem.status} · Format: ${chosenItem.fmt.toUpperCase()}`,
      answerFound: true,
      documentMatched: true,
      source: {
        id: chosenItem.id,
        title: chosenItem.title,
        category: chosenItem.cat,
        documentType: chosenItem.type,
        department: chosenItem.dept,
        regulation: chosenItem.reg,
        subjectCode: chosenItem.code,
        year: chosenItem.year,
        format: chosenItem.fmt,
        verificationStatus: chosenItem.status,
        publicationDate: chosenItem.pubDate,
        pdfUrl: safePdf,
        sourcePage: safePage,
      },
      sourceLabel: `⬇️ Official ${chosenItem.fmt.toUpperCase()} (${chosenItem.reg} ${chosenItem.code})`,
      sourceUrl: safePdf || safePage,
      pdfUrl: safePdf,
      assumptions: ["Document metadata matched exactly; full text excerpt pending review."],
      reason: "exact_reg_code_type_metadata_match",
      confidence: 0.85,
    });
  }

  // ---------- 4. Academic Regulations / SGPA / CGPA / Grading / Attendance ----------
  if (docType === "regulation") {
    const regDocs = retrievalDocs.filter((d) => d.cat === "regulations" || d.type.toLowerCase() === "regulation");
    if (!reg) {
      const avail = Array.from(new Set(regDocs.map((d) => d.reg).filter(Boolean))).sort().reverse();
      return baseResult(resolvedQuery, {
        status: "clarification_needed",
        clarification: `Which regulation applies to your question? Available official regulation documents: ${avail.slice(0, 10).join(", ")}. (For example: "R24 B.Tech SGPA calculation" or "R20 attendance rules".)`,
        answer: `Which regulation do you need? Rules such as attendance, grading, SGPA/CGPA, and promotion differ by regulation.\n\nAvailable in our repository: ${avail.slice(0, 10).join(", ")}.\nExample: "R24 B.Tech attendance rules" or "R20 CGPA calculation".`,
        reason: "regulation_not_specified",
      });
    }
    let cands = regDocs.filter((d) => d.reg === reg);
    if (prog) {
      const pf = cands.filter((d) => docProgramme(d) === prog);
      if (pf.length > 0) cands = pf;
      else {
        return baseResult(resolvedQuery, {
          status: "no_matching_document",
          answer: `No official ${reg} ${prog} regulation document was found in the RIVA repository. RIVA does not substitute another regulation or programme.`,
          reason: "regulation_programme_not_found",
        });
      }
    } else {
      const btech = cands.filter((d) => docProgramme(d) === "BTECH");
      if (btech.length === 1) cands = btech;
      else if (cands.length > 1) {
        return baseResult(resolvedQuery, {
          status: "clarification_needed",
          clarification: `Multiple ${reg} regulation documents exist (${cands.map((d) => d.title).join(" | ")}). Please specify the programme (e.g. B.Tech, BBA, M.Tech, MCA, MBA).`,
          answer: `Multiple ${reg} regulation documents exist:\n${cands.map((d) => `• ${d.title}`).join("\n")}\n\nPlease specify the programme (e.g. B.Tech, BBA, M.Tech, MCA, MBA).`,
          reason: "multiple_programmes_for_regulation",
        });
      }
    }

    if (cands.length === 0) {
      return baseResult(resolvedQuery, {
        status: "no_matching_document",
        answer: `No official ${reg} academic regulation document was found in the RIVA repository. RIVA never substitutes another regulation.`,
        reason: "regulation_doc_not_found",
      });
    }
    const chosen = cands[0]!;
    const safePdf = safeExternalUrl(chosen.url);
    return baseResult(resolvedQuery, {
      status: "ready",
      answer: buildDocSummaryAnswer(chosen, resolvedQuery),
      answerFound: true,
      documentMatched: true,
      source: toSource(chosen),
      sourceLabel: `⬇️ Official ${chosen.reg} Regulations PDF`,
      sourceUrl: safePdf || safeExternalUrl(chosen.src),
      pdfUrl: safePdf,
      assumptions: !prog ? ["Programme assumed: B.Tech (UG) where applicable."] : [],
      reason: "regulation_doc_matched",
      confidence: 0.92,
    });
  }

  // ---------- 5. Missing Academic Identifiers Gate ("R24 syllabus", "DAA syllabus", "syllabus") ----------
  if (docType === "syllabus" || docType === "lab_syllabus" || docType === "theory_syllabus" || docType === "question_bank" || docType === "curriculum") {
    // Check if regulation is given without subject code
    const effBranch =
      branch || (/\bcs\b/i.test(resolvedQuery) && codes.length === 0 ? "CSE" : "");
    const stopTokens = new Set([
      "r26", "r25", "r24", "r23", "r22", "r21", "r20", "r18", "r17", "r16", "r12", "r",
      "syllabus", "syllabi", "lab", "labs", "laboratory", "theory", "pdf", "pdfs",
      "question", "bank", "model", "paper", "give", "show", "me", "the", "for", "of",
      "in", "need", "want", "find", "download", "get", "document", "docs", "doc", "file",
      "course", "courses", "subject", "subjects", "scheme", "curriculum", "all", "list",
      "do", "does", "did", "you", "your", "know", "have", "has", "had", "can", "could",
      "will", "would", "should", "may", "might", "is", "are", "was", "were", "be", "been",
      "there", "any", "some", "about", "tell", "please", "pls", "plz", "hi", "hello", "hey",
      "i", "am", "my", "we", "our", "available", "details", "detail", "info", "information",
      "codes", "code", "branch", "dept", "department", "sem", "semester", "please", "check",
      "cse", "ece", "eee", "it", "me", "ce", "ai", "aids", "csm", "csd", "cso", "csbs",
      "chemical", "qtc", "mca", "mba", "bba", "btech", "mtech", "ug", "pg",
      ...(effBranch === "CSE" ? ["cs"] : []),
    ]);
    const qTokens = resolvedQuery
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 0 && !stopTokens.has(w));

    const hasAbbrevOnly = qTokens.length === 1 && SUBJECT_ABBREVIATIONS.includes(qTokens[0] ?? "");

    if (reg && qTokens.length === 0) {
      const scopeLabel = effBranch ? `${reg} ${effBranch}` : reg;
      const exampleCode = effBranch === "ECE" ? "EC221" : "CS221";
      const prompt = effBranch
        ? `Which subject code or semester do you need for ${scopeLabel} ${formatDocTypeLabel(docType)}? For example: "${reg} ${effBranch} 4th sem subjects" or "${reg} ${exampleCode} syllabus".`
        : `Which subject code and department do you need for ${reg} ${formatDocTypeLabel(docType)}? (For example: "${reg} CS221 syllabus" or "${reg} CSE 4th sem subjects".)`;
      return baseResult(resolvedQuery, {
        status: "clarification_needed",
        clarification: prompt,
        answer: prompt,
        reason: "subject_code_required",
      });
    }

    if (!reg && (qTokens.length === 0 || hasAbbrevOnly || !branch)) {
      const hint = hasAbbrevOnly ? ` for "${qTokens[0]?.toUpperCase()}"` : "";
      const prompt = `Please provide the academic identifiers${hint}: Regulation + Subject Code + Document Type (for example: "R24 CS215 syllabus" or "R24 CS215 lab").`;
      return baseResult(resolvedQuery, {
        status: "clarification_needed",
        clarification: prompt,
        answer: prompt,
        reason: "academic_identifiers_required",
      });
    }

    if (reg && qTokens.length > 0) {
      // Try exact title-based matching STRICTLY within the specified regulation (+ optional branch)
      let cands = availableItems.filter(
        (c) => c.reg === reg && docMatchesRequestedType(c, docType) && (!branch || c.dept === branch),
      );
      const scored = cands
        .map((c) => {
          const t = `${c.title} ${c.code}`.toLowerCase();
          const hits = qTokens.filter((w) => new RegExp(`\\b${w}`, "i").test(t)).length;
          return { c, hits };
        })
        .filter((x) => x.hits === qTokens.length && x.hits > 0);

      // When user asks "<subject title> syllabus" without specifying "lab" or "elective", prefer the single core non-lab syllabus
      // (while exposing companion lab / open-elective PDFs clearly as non-substituted alternatives!)
      let resolvedScored = scored;
      let companionAlts: typeof scored = [];
      if (scored.length > 1 && docType === "syllabus") {
        const nonLab = scored.filter((x) => !x.c.lab);
        const labs = scored.filter((x) => x.c.lab);
        if (nonLab.length === 1) {
          resolvedScored = nonLab;
          companionAlts = labs;
        } else if (nonLab.length > 1 && !/\belective\b/i.test(resolvedQuery)) {
          const coreNonElective = nonLab.filter((x) => !/open\s+elective|honors|minor/i.test(x.c.title));
          if (coreNonElective.length === 1) {
            resolvedScored = coreNonElective;
            companionAlts = [...labs, ...nonLab.filter((x) => x !== coreNonElective[0])];
          }
        }
      }

      if (resolvedScored.length === 1) {
        const chosenItem = resolvedScored[0]!.c;
        const fullDoc = docsById.get(chosenItem.id);
        const safePdf = safeExternalUrl(chosenItem.url);
        if (fullDoc) {
          return baseResult(resolvedQuery, {
            status: "ready",
            answer: buildDocSummaryAnswer(fullDoc, resolvedQuery),
            answerFound: true,
            documentMatched: true,
            source: toSource(fullDoc),
            sourceLabel: `⬇️ Official ${chosenItem.fmt.toUpperCase()} (${chosenItem.reg} ${chosenItem.code || chosenItem.dept})`,
            sourceUrl: safePdf || safeExternalUrl(chosenItem.src),
            pdfUrl: safePdf,
            ...(companionAlts.length > 0
              ? {
                  alternatives: companionAlts.slice(0, 2).map((x) => ({
                    id: x.c.id, title: x.c.title, reg: x.c.reg, dept: x.c.dept, code: x.c.code, type: x.c.type,
                    url: safeExternalUrl(x.c.url), note: "Companion lab syllabus (NOT substituted)",
                  })),
                }
              : {}),
            reason: "reg_title_exact_match",
            confidence: 0.88,
          });
        }
      }
      if (scored.length > 1) {
        const list = scored.slice(0, 5).map((x) => `• ${x.c.title} [${x.c.dept}${x.c.code ? ` · ${x.c.code}` : ""}]`).join("\n");
        return baseResult(resolvedQuery, {
          status: "ambiguous",
          clarification: `Multiple ${reg} documents match "${resolvedQuery}". Please provide the exact subject code:\n${list}`,
          answer: `Multiple ${reg} documents match your request. Please specify the exact subject code and department:\n\n${list}`,
          alternatives: scored.slice(0, 3).map((x) => ({
            id: x.c.id, title: x.c.title, reg: x.c.reg, dept: x.c.dept, code: x.c.code, type: x.c.type,
            url: safeExternalUrl(x.c.url), note: "Candidate — confirm exact subject code",
          })),
          reason: "multiple_title_matches",
        });
      }
      return baseResult(resolvedQuery, {
        status: "no_matching_document",
        answer: `No official ${reg}${branch ? ` ${branch}` : ""} ${formatDocTypeLabel(docType)} matching "${qTokens.join(" ")}" was found in the RIVA repository. Try providing the exact subject code (e.g. "${reg} CS215 syllabus").`,
        reason: "no_reg_title_match",
      });
    }
  }

  // Fallback signal: let caller check institutional FAQ/KB chunks (fees, hostel, admissions, placements, etc.)
  return baseResult(resolvedQuery, {
    ok: false,
    status: "no_matching_document",
    answer: "",
    reason: "defer_to_institutional_kb",
  });
}

/** Exact-identifier-first search for the Document Library browser API. */
export function searchCatalogue(
  items: CatalogueItem[],
  opts: {
    q?: string;
    dept?: string;
    reg?: string;
    cat?: string;
    type?: string;
    fmt?: string;
    status?: string;
    avail?: string;
    page?: number;
    limit?: number;
  },
): { total: number; page: number; limit: number; totalPages: number; items: CatalogueItem[] } {
  const qRaw = (opts.q ?? "").trim();
  const qNorm = qRaw.toLowerCase();
  const extractedCodes = qRaw ? extractSubjectCodes(qRaw) : [];
  const extractedCodeKeys = extractedCodes.map((c) => c.key);
  const qCodeNorm =
    extractedCodeKeys[0] ??
    (qRaw.length >= 3 && /^[a-z0-9\-_.\s]+$/i.test(qRaw) && !/\br\s*-?\s*\d{2}\b/i.test(qRaw)
      ? normalizeSubjectCode(qRaw)
      : "");
  const qRegInline = normalizeRegulation(qRaw);
  const qAlias = qRaw ? detectSubjectAliasMention(qRaw) : null;
  const DEPT_ALIAS_MAP: Record<string, string> = {
    mech: "ME",
    mechanical: "ME",
    civil: "CE",
    chem: "CHEMICAL",
    chemical: "CHEMICAL",
    aiml: "CSM",
    "ai&ml": "CSM",
    csm: "CSM",
    csd: "CSD",
    "data science": "CSD",
    cso: "CSO",
    iot: "CSO",
    csbs: "CSBS",
    aids: "AIDS",
    "ai&ds": "AIDS",
    cse: "CSE",
    "computer science": "CSE",
    ece: "ECE",
    electronics: "ECE",
    eee: "EEE",
    electrical: "EEE",
    it: "IT",
  };
  let qDeptAlias = "";
  let qDeptAliasPhrase = "";
  for (const [k, v] of Object.entries(DEPT_ALIAS_MAP)) {
    if (new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(qRaw)) {
      qDeptAlias = v;
      qDeptAliasPhrase = k;
      break;
    }
  }
  const deptF = (opts.dept ?? "").toUpperCase().trim();
  const regF = normalizeRegulation(opts.reg ?? "") || (opts.reg ?? "").toUpperCase().trim();
  const catF = (opts.cat ?? "").toLowerCase().trim();
  const typeF = (opts.type ?? "").toLowerCase().trim();
  const fmtF = (opts.fmt ?? "").toLowerCase().trim();
  const statusF = (opts.status ?? "").toLowerCase().trim();
  const availF = (opts.avail ?? "").toLowerCase().trim();

  const aliasStop = new Set(
    qAlias
      ? qAlias.rawMatch
          .toLowerCase()
          .split(/\s+/)
          .filter(Boolean)
      : [],
  );
  const codeStop = new Set(extractedCodes.map((c) => c.raw.toLowerCase()));
  const deptStop = new Set(qDeptAliasPhrase ? qDeptAliasPhrase.split(/\s+/).filter(Boolean) : []);
  const terms = qNorm
    .replace(/\br\s*-?\s*\d{2}\b/gi, " ")
    .split(/\s+/)
    .filter((w) => w.length > 0 && !aliasStop.has(w) && !codeStop.has(w));
  const aliasMatchedTerms = terms.filter((w) => !deptStop.has(w));

  const scored: Array<{ item: CatalogueItem; rank: number }> = [];
  for (const it of items) {
    if (deptF && deptF !== "ALL" && it.dept.toUpperCase() !== deptF) continue;
    if (regF && regF !== "ALL" && (regF === "UNSPECIFIED" ? Boolean(it.reg) : it.reg.toUpperCase() !== regF)) continue;
    if (catF && catF !== "all" && it.cat.toLowerCase() !== catF) continue;
    if (typeF && typeF !== "all" && !it.type.toLowerCase().includes(typeF)) continue;
    if (fmtF && fmtF !== "all" && it.fmt.toLowerCase() !== fmtF) continue;
    if (statusF && statusF !== "all" && it.status.toLowerCase() !== statusF) continue;
    if (availF && availF !== "all" && it.avail.toLowerCase() !== availF) continue;

    let rank = 0;
    if (qRaw) {
      const codeNorm = it.code ? normalizeSubjectCode(it.code) : "";
      const exactCode =
        Boolean(codeNorm) &&
        (extractedCodeKeys.includes(codeNorm) || (Boolean(qCodeNorm) && codeNorm === qCodeNorm));
      const hay = `${it.id} ${it.code} ${it.title} ${it.dept} ${it.reg} ${it.type} ${it.cat} ${it.url}`.toLowerCase();
      const aliasHit = qAlias
        ? qAlias.titleTerms.some((tt) => it.title.toLowerCase().includes(tt.toLowerCase()))
        : false;
      const deptAliasHit = Boolean(qDeptAlias && it.dept.toUpperCase() === qDeptAlias);

      if (exactCode) rank += 1000;
      else if (codeNorm && qCodeNorm && codeNorm.includes(qCodeNorm)) rank += 400;
      else if (extractedCodeKeys.length > 0) continue; // explicit subject code requested — never substitute!
      if (aliasHit) rank += 650;
      else if (qAlias && extractedCodeKeys.length === 0) continue; // explicit subject alias requested — never flood with unrelated docs!
      if (deptAliasHit) rank += 160;
      else if (qDeptAlias && extractedCodeKeys.length === 0 && !qAlias) continue;
      if (qRegInline && it.reg === qRegInline) rank += 220;
      else if (qRegInline && it.reg && it.reg !== qRegInline) continue; // strict regulation inline!
      if (qRegInline && !it.reg && !it.title.toUpperCase().includes(qRegInline)) continue;
      if (it.id.toLowerCase() === qNorm) rank += 900;

      const checkTerms = aliasHit || deptAliasHit ? aliasMatchedTerms : terms;
      if (checkTerms.length > 0) {
        const hits = checkTerms.filter((t) => hay.includes(t)).length;
        if (hits < checkTerms.length && !exactCode) continue;
        rank += hits * 20;
      } else if (!exactCode && !aliasHit && !deptAliasHit && !qRegInline) {
        continue;
      }
      if (it.title.toLowerCase().includes(qNorm)) rank += 120;
    }
    if (it.status === "verified_official") rank += 25;
    if (it.avail === "available") rank += 15;
    if (it.reg === "R26" || it.reg === "R24" || it.reg === "R20") rank += 5;
    scored.push({ item: it, rank });
  }

  scored.sort((a, b) => b.rank - a.rank || a.item.id.localeCompare(b.item.id));
  const limit = Math.min(100, Math.max(1, opts.limit ?? 24));
  const total = scored.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(totalPages, Math.max(1, opts.page ?? 1));
  const start = (page - 1) * limit;
  return {
    total,
    page,
    limit,
    totalPages,
    items: scored.slice(start, start + limit).map((s) => s.item),
  };
}
