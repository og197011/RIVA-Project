/**
 * Generalized deterministic grounded answer builders for RIVA v4.1.
 * Every fact comes strictly from verified official RVRJC datasets or live-checked official pages.
 */
import type {
  AcademicCalendarRow,
  CombinedSubjectEntry,
  RegulationBooklet,
  RivaStats,
  SemesterCourseEntry,
  StructuredSyllabus,
} from "./riva-data";
import { REGULATION_SPECS, type CalcRegulationId } from "./riva-calculators";
import { normalizeTypos, type OutputConstraints, type ParsedIntent } from "./riva-intent-v4";
import { formatParsedUnit, parseUnitStructure, type UnitRenderMode } from "./riva-syllabus-parser";
import {
  detectSourceConflicts,
  enrichRegulationBooklet,
  type EnrichedRegulationBooklet,
  type EnrichedRegulationClause,
  type KnowledgeResultEntity,
  type SourceConflict,
  type SourceProvenance,
} from "./riva-knowledge";
import type { CatalogueItem, NoticeItem } from "./riva-retrieval";
import { detectBranch, normalizeRegulation } from "./riva-retrieval";
import { safeExternalUrl } from "./riva-security";

const REG_SYNONYMS: Record<string, string[]> = {
  attendance: ["attendance", "aggregate", "present", "shortage", "eligible", "condonation", "75%"],
  condonation: [
    "condonation",
    "condoned",
    "shortage",
    "medical",
    "65%",
    "10%",
    "principal",
    "ill health",
  ],
  medical: ["medical", "genuine", "condonation", "65%", "10%", "grounds", "shortage", "ill health"],
  sgpa: ["sgpa", "semester grade point", "grade point", "weighted", "formula", "ci", "gi"],
  cgpa: ["cgpa", "cumulative grade point", "percentage", "conversion", "formula", "equivalent"],
  grading: ["grade", "grading", "letter grade", "outstanding", "grade point", "credits"],
  grade: ["grade", "grading", "letter grade", "grade point", "sgpa", "cgpa"],
  promotion: ["promotion", "promoted", "detained", "detention", "credits", "eligible", "next year"],
  detention: [
    "detention",
    "detained",
    "shortage",
    "attendance",
    "readmission",
    "re-admitted",
    "credits",
  ],
  detained: ["detention", "detained", "shortage", "attendance", "readmission", "re-admitted"],
  readmission: ["readmission", "re-admitted", "re-admission", "detained", "rejoin", "break"],
  credit: ["credit", "credits", "minimum credits", "degree", "award", "register and secure"],
  gap: ["gap year", "break", "rejoin", "readmission"],
  malpractice: ["malpractice", "punishment", "unfair means", "disqualif"],
  passing: ["pass", "passing", "minimum marks", "sessional", "external", "end exam"],
  internal: ["internal", "sessional", "continuous", "cie", "cia", "mid", "40", "30"],
  external: ["external", "semester end", "see", "end examination", "60", "70"],
  sessional: ["sessional", "internal", "continuous", "cie", "mid", "assignment", "attendance"],
  cie: ["cie", "cia", "sessional", "internal", "continuous", "mid"],
  mid: ["mid", "midterm", "mid-term", "sessional", "assignment", "quiz"],
  assignment: ["assignment", "quiz", "objective", "mid", "sessional", "tutorial", "continuous"],
  quiz: ["quiz", "assignment", "objective", "mid", "sessional", "continuous"],
  weightage: ["weightage", "marks", "distribution", "sessional", "evaluated", "percent"],
  supplementary: [
    "supplementary",
    "re-register",
    "failed",
    "backlog",
    "unsatisfactory",
    "grade 'f'",
    "grade 'u'",
  ],
  semester: ["semester end", "end examination", "see", "supplementary", "eligible"],
  registration: ["register", "registration", "moocs", "elective", "honors", "minor", "enrolled"],
  withdrawal: ["withdraw", "withdrawal", "cancelled", "drop", "discontinue", "grade 'w'"],
  elective: ["elective", "open elective", "professional elective", "moocs", "credit transfer"],
  rounding: ["round", "rounded", "rounding", "decimal", "fraction", "nearest", "two decimal"],
  decimal: ["decimal", "round", "rounded", "rounding", "two decimal", "fraction"],
  internship: ["internship", "summer internship", "industry", "project", "report", "seminar"],
  project: ["project", "supervisor", "seminar", "report", "viva", "dissertation"],
  lateral: ["lateral", "lateral entry", "diploma", "120", "160"],
  honors: ["honors", "honours", "minor", "additional credits", "cgpa"],
  honours: ["honors", "honours", "minor", "additional credits", "cgpa"],
  minor: ["minor", "honors", "honours", "additional credits", "cgpa"],
};

function expandRegQueryTerms(q: string): string[] {
  const base = q
    .toLowerCase()
    .replace(/[^a-z0-9%\s]/g, " ")
    .split(/\s+/)
    .filter(
      (w) =>
        w.length >= 2 &&
        ![
          "what",
          "which",
          "where",
          "when",
          "under",
          "does",
          "that",
          "this",
          "from",
          "with",
          "about",
          "the",
          "and",
          "for",
          "are",
          "can",
          "have",
          "has",
          "been",
          "how",
          "many",
          "much",
          "must",
          "shall",
          "will",
          "should",
          "btech",
          "tech",
          "ug",
          "pg",
          "r24",
          "r26",
          "r25",
          "r20",
          "r21",
          "r18",
          "r17",
          "r16",
          "r12",
          "regulation",
          "regulations",
          "rule",
          "rules",
          "pdf",
          "appear",
          "required",
          "require",
          "minimum",
          "is",
          "to",
          "in",
          "of",
        ].includes(w),
    );
  const expanded = new Set(base);
  for (const w of base) {
    for (const [k, syns] of Object.entries(REG_SYNONYMS)) {
      if (w.startsWith(k) || k.startsWith(w)) {
        for (const s of syns) expanded.add(s);
      }
    }
  }
  return Array.from(expanded);
}

const CAT_LABELS: Record<string, string> = {
  syllabi: "syllabi (Academic Syllabi)",
  examination: "examination (Time Tables & Exam Cell)",
  circulars: "circulars (Official Circulars)",
  faculty: "faculty (Faculty Profiles & Resources)",
  academic_calendars: "academic_calendars (Academic Calendars)",
  placements: "placements (Training & Placements)",
  facilities: "facilities (Labs & Campus Facilities)",
  forms: "forms (Student Forms & Downloads)",
  regulations: "regulations (Academic Regulation Booklets)",
  notices: "notices (Announcements & Notices)",
  curriculum: "curriculum (Programme Schemes)",
  admissions: "admissions (Admission Docs)",
  other_institutional_documents: "other_institutional_documents (Institutional Docs)",
};

export function answerCatalogueStats(
  query: string,
  stats: RivaStats | null,
  catalogue: CatalogueItem[] = [],
) {
  if (!stats && catalogue.length === 0) {
    return {
      status: "no_matching_document" as const,
      answer:
        "Repository statistics are not available right now. Check the Coverage tab for live status.",
      answerFound: false,
      documentMatched: false,
      reason: "stats_unavailable",
    };
  }

  const ql = query.toLowerCase();
  const availPdfs = catalogue.filter((c) => c.avail === "available" && c.fmt === "pdf");
  const totalPdfs = availPdfs.length > 0 ? availPdfs.length : (stats?.by_file_format["pdf"] ?? 0);
  const targetReg = normalizeRegulation(query);
  const targetDept = detectBranch(query);

  // 1) Grouped by regulation (e.g. "PDFs grouped by regulation")
  if (
    availPdfs.length > 0 &&
    /\b(grouped\s+by\s+regulation|by\s+regulation|regulation[\s-]*wise)\b/.test(ql)
  ) {
    const byReg = new Map<string, number>();
    for (const c of availPdfs) {
      const k = c.reg || "UNSPECIFIED";
      byReg.set(k, (byReg.get(k) ?? 0) + 1);
    }
    const sorted = Array.from(byReg.entries()).sort((a, b) => b[1] - a[1]);
    const lines = [
      `📊 Available Official PDFs Grouped by Regulation (${totalPdfs.toLocaleString()} total available PDFs):`,
      "",
      ...sorted.map(([r, n]) => `• ${r}: ${n.toLocaleString()} PDFs`),
      "",
      `Note: "UNSPECIFIED" covers institutional circulars, faculty profiles, placements, facilities, forms, and exam notices that apply across regulations.`,
    ];
    return {
      status: "ready" as const,
      answer: lines.join("\n"),
      answerFound: true,
      documentMatched: true,
      sourceLabel: "Open Coverage Census",
      sourceUrl: "https://rvrjcce.ac.in",
      reason: "catalogue_pdfs_by_regulation",
      confidence: 0.99,
    };
  }

  // 2) Regulation + category count (e.g. "How many R24 academic syllabus PDFs are available?")
  if (availPdfs.length > 0 && targetReg && /\bsyllab/i.test(ql)) {
    const regPdfs = availPdfs.filter((c) => c.reg === targetReg);
    const regSyll = regPdfs.filter((c) => c.cat === "syllabi");
    const byDept = new Map<string, number>();
    for (const c of regSyll) {
      byDept.set(c.dept || "INSTITUTIONAL", (byDept.get(c.dept || "INSTITUTIONAL") ?? 0) + 1);
    }
    const topDepts = Array.from(byDept.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([d, n]) => `${d}: ${n}`)
      .join(", ");
    const lines = [
      `📊 Official ${targetReg} Academic Syllabus PDFs Available: ${regSyll.length.toLocaleString()} PDFs`,
      "",
      `• ${targetReg} syllabus PDFs: ${regSyll.length.toLocaleString()}`,
      `• Total ${targetReg} PDFs across all categories: ${regPdfs.length.toLocaleString()} (includes regulations, academic calendars, examination & curriculum PDFs)`,
      ...(topDepts ? [`• Top departments (${targetReg} syllabi): ${topDepts}`] : []),
      "",
      `Open the Syllabus tab and select ${targetReg} to browse and download them.`,
    ];
    return {
      status: "ready" as const,
      answer: lines.join("\n"),
      answerFound: true,
      documentMatched: true,
      sourceLabel: "Open Coverage Census",
      sourceUrl: "https://rvrjcce.ac.in",
      reason: "catalogue_regulation_syllabus_count",
      confidence: 0.99,
    };
  }

  // 3) Department-specific PDF count & breakdown (e.g. "available official PDFs for the CSE department")
  if (availPdfs.length > 0 && targetDept && targetDept !== "INSTITUTIONAL" && !targetReg) {
    const deptPdfs = availPdfs.filter((c) => c.dept === targetDept);
    const byCat = new Map<string, number>();
    for (const c of deptPdfs) {
      byCat.set(
        c.cat || "other_institutional_documents",
        (byCat.get(c.cat || "other_institutional_documents") ?? 0) + 1,
      );
    }
    const sortedCats = Array.from(byCat.entries()).sort((a, b) => b[1] - a[1]);
    const lines = [
      `📊 Available Official PDFs for ${targetDept} Department: ${deptPdfs.length.toLocaleString()} PDFs`,
      "",
      ...sortedCats.map(([cat, n]) => `• ${CAT_LABELS[cat] ?? cat}: ${n.toLocaleString()}`),
      "",
      `Open the Library tab and filter Department = ${targetDept} to browse and download every ${targetDept} PDF.`,
    ];
    return {
      status: "ready" as const,
      answer: lines.join("\n"),
      answerFound: true,
      documentMatched: true,
      sourceLabel: "Open Document Library",
      sourceUrl: "https://rvrjcce.ac.in",
      reason: "catalogue_department_pdf_breakdown",
      confidence: 0.98,
    };
  }

  // 4) Category-wise breakdown (e.g. "What official PDF documents can I access through RIVA? Give me a category-wise breakdown.")
  if (
    availPdfs.length > 0 &&
    /\b(category[\s-]*wise|by\s+category|breakdown|what\s+(?:official\s+)?(?:pdf\s+)?documents?\s+can\s+i\s+(?:access|find|download|browse))\b/.test(
      ql,
    )
  ) {
    const byCat = new Map<string, number>();
    for (const c of availPdfs) {
      byCat.set(
        c.cat || "other_institutional_documents",
        (byCat.get(c.cat || "other_institutional_documents") ?? 0) + 1,
      );
    }
    const sortedCats = Array.from(byCat.entries()).sort((a, b) => b[1] - a[1]);
    const lines = [
      `📊 Official PDF Documents Available in RIVA — Category-wise Breakdown (${totalPdfs.toLocaleString()} total PDFs):`,
      "",
      ...sortedCats.map(([cat, n]) => `• ${CAT_LABELS[cat] ?? cat}: ${n.toLocaleString()} PDFs`),
      "",
      `Use the Library tab to filter by category, regulation, department, format, or subject code.`,
    ];
    return {
      status: "ready" as const,
      answer: lines.join("\n"),
      answerFound: true,
      documentMatched: true,
      sourceLabel: "Open Document Library",
      sourceUrl: "https://rvrjcce.ac.in",
      reason: "catalogue_category_pdf_breakdown",
      confidence: 0.99,
    };
  }

  // 4.5) Specific repository status/integrity counts (broken links, duplicates, unverified, verified)
  if (
    stats &&
    /\b(broken\s+links?|duplicates?|unverified|verified\s+official|unique\s+(?:official\s+)?(?:documents?|files?))\b/.test(
      ql,
    )
  ) {
    const lines = [
      `📊 RIVA Catalogue Verification & Status Counts:`,
      ``,
      `• Verified official files: ${stats.verified_official.toLocaleString()}`,
      `• Downloaded, unverified (needs human review): ${stats.downloaded_unverified_needs_review.toLocaleString()}`,
      `• Total unique official files across all formats: ${stats.available_unique_files.toLocaleString()}`,
      `• Official PDF documents available: ${totalPdfs.toLocaleString()} PDFs`,
      `• Duplicate files detected (SHA-256): ${stats.duplicates.toLocaleString()}`,
      `• Broken upstream links recorded (404/410): ${stats.broken_links.toLocaleString()}`,
      `• Total tracked catalogue entries: ${stats.total_catalogue_entries.toLocaleString()}`,
    ];
    return {
      status: "ready" as const,
      answer: lines.join("\n"),
      answerFound: true,
      documentMatched: true,
      sourceLabel: "Open Coverage Census",
      sourceUrl: "https://rvrjcce.ac.in",
      reason: "catalogue_status_counts",
      confidence: 0.99,
    };
  }

  // 4.6) Specific category PDF count (e.g. "How many examination PDF documents...", "official circular PDFs")
  const catKeywords: Array<[string, RegExp]> = [
    ["examination", /\bexam(?:ination)?\b/],
    ["circulars", /\bcirculars?\b/],
    ["regulations", /\bregulations?\b/],
    ["academic_calendars", /\bcalendars?\b/],
    ["placements", /\bplacements?\b/],
    ["facilities", /\bfacilities\b/],
    ["forms", /\bforms?\b/],
    ["notices", /\bnotices?\b/],
    ["curriculum", /\bcurriculum\b/],
    ["admissions", /\badmissions?\b/],
  ];
  if (availPdfs.length > 0 && !targetReg && /\bhow\s+many\b|\bnumber\s+of\b|\btotal\b/.test(ql)) {
    const hitCat = catKeywords.find(([, rx]) => rx.test(ql));
    if (hitCat) {
      const [catKey] = hitCat;
      const count = availPdfs.filter((c) => c.cat === catKey).length;
      return {
        status: "ready" as const,
        answer: `📊 Official ${CAT_LABELS[catKey] ?? catKey} PDFs available in RIVA: ${count.toLocaleString()} PDFs (out of ${totalPdfs.toLocaleString()} total available PDFs).\n\nOpen the Library tab and filter Category = ${catKey} to browse and download them.`,
        answerFound: true,
        documentMatched: true,
        sourceLabel: "Open Document Library",
        sourceUrl: "https://rvrjcce.ac.in",
        reason: "catalogue_single_category_pdf_count",
        confidence: 0.99,
      };
    }
  }

  // 5) Default total summary (e.g. "How many official PDF documents are currently available in RIVA?")
  const regCount = stats
    ? Object.keys(stats.by_regulation).filter((r) => r !== "UNSPECIFIED").length
    : new Set(availPdfs.map((c) => c.reg).filter(Boolean)).size;
  const deptCount = stats
    ? Object.keys(stats.by_department).length
    : new Set(availPdfs.map((c) => c.dept).filter(Boolean)).size;

  const lines = [
    `📊 RIVA Institutional Repository Statistics:`,
    ``,
    `• Official PDF documents available (unique, magic-verified): ${totalPdfs.toLocaleString()} PDFs`,
    ...(stats
      ? [
          `• Total unique official files across all formats: ${stats.available_unique_files.toLocaleString()} (${stats.total_mb} MB)`,
          `• Verified official (usable text + consistent metadata): ${stats.verified_official.toLocaleString()}`,
          `• Downloaded, pending human review: ${stats.downloaded_unverified_needs_review.toLocaleString()}`,
          `• OCR-processed (scanned PDFs & notice images): ${stats.ocr_used.toLocaleString()}`,
          `• Official notices, circulars & calendars indexed: ${stats.notices_total.toLocaleString()}`,
        ]
      : []),
    `• Regulations covered: ${regCount} (R26, R25 PG, R24, R21 PG, R20, R18, R17 PG, R16, R12)`,
    `• Departments / units covered: ${deptCount}`,
    ...(stats
      ? [
          `• Total tracked catalogue entries: ${stats.total_catalogue_entries.toLocaleString()} (includes ${stats.duplicates.toLocaleString()} duplicates, ${stats.broken_links.toLocaleString()} broken links, ${stats.privacy_excluded.toLocaleString()} privacy-excluded student/alumni records)`,
        ]
      : []),
    ``,
    `Open the Coverage tab for full breakdowns and KB integrity hashes.`,
  ];

  return {
    status: "ready" as const,
    answer: lines.join("\n"),
    answerFound: true,
    documentMatched: true,
    sourceLabel: "Open Coverage Census",
    sourceUrl: "https://rvrjcce.ac.in",
    reason: "catalogue_stats_answered",
    confidence: 0.99,
  };
}

export function answerNavigationHelp(
  target: NonNullable<ParsedIntent["navigationTarget"]>,
  rawQuery = "",
) {
  const ql = normalizeTypos(rawQuery.toLowerCase());
  if (target === "results_portal") {
    const specificSemM =
      ql.match(/\b(?:sem|semester)[\s\-–]*([1-8])\b/) ??
      ql.match(/\b([1-8])(?:st|nd|rd|th)?\s*(?:sem|semester)\b/) ??
      ql.match(/\b([1-4])\s*[-/]\s*([12])\b/);
    const specificRegM = ql.match(/\b(r\s*[-_.]?\s*\d{2})\b/i);
    const wantsRegNo = /\b(reg(?:ister)?\s*(?:no|number)|roll\s*(?:no|number))\b/.test(ql);
    if (specificSemM || specificRegM || wantsRegNo) {
      const semDesc = specificSemM?.[2]
        ? `${specificSemM[1]}-${specificSemM[2]}`
        : specificSemM?.[1]
          ? `Semester ${specificSemM[1]}`
          : "";
      const regDesc = specificRegM?.[1]
        ? specificRegM[1].toUpperCase().replace(/[^A-Z0-9]/g, "")
        : "";
      const scope = [regDesc, semDesc].filter(Boolean).join(" ") || "your requested batch";
      const targetUrl = wantsRegNo
        ? "https://rvrjcce.ac.in/examcell/results/regnoresultsR.php"
        : "https://rvrjcce.ac.in/examcell/results/";
      const label = wantsRegNo
        ? "Official Register-Number Results Lookup"
        : "Official Batch-Wise Autonomous Results Portal";
      return {
        status: "ready" as const,
        answer:
          `Individual ${scope} result PDF/batch links are not individually indexed in RIVA's static repository because the Examination Cell hosts them dynamically.\n\n` +
          `Most relevant official link:\n• ${label}: ${targetUrl}`,
        answerFound: true,
        documentMatched: true,
        sourceLabel: label,
        sourceUrl: targetUrl,
        reason: "results_portal_specific_scope",
        confidence: 0.9,
      };
    }
  }

  const map: Record<
    NonNullable<ParsedIntent["navigationTarget"]>,
    { answer: string; label: string; url: string }
  > = {
    syllabus_explorer: {
      answer:
        "Use the **Syllabus** tab (Syllabus Explorer) in this app to browse official syllabus PDFs by **Department and Regulation** (R26, R25 PG, R24, R21 PG, R20, R18, R16, R12) without asking for one course at a time.\n\n" +
        "• In-app: open the **Syllabus** tab (route `#/syllabus`) or **Document Library** (`#/library`) to filter by department, regulation, category, and format.\n" +
        "• Official source: each department also publishes its complete scheme & syllabus at `rvrjcce.ac.in/<DEPT>/schemeandsyllabus.php`.",
      label: "Official Academic Regulations & Syllabus",
      url: "https://rvrjcce.ac.in/xacademicregulations.php",
    },
    library: {
      answer:
        "Use the **Library** tab (Document Library, route `#/library`) to search and filter all collected RVRJC official documents by exact subject code, regulation, department, category, file format, and verification status.",
      label: "Official RVRJC Website",
      url: "https://rvrjcce.ac.in",
    },
    notices: {
      answer:
        "Use the **Notices** tab (`#/notices`) to search, filter (by department, regulation, category, month, year), and sort official examination notifications, academic calendars, circulars, and announcements.",
      label: "Official RVRJC Notices",
      url: "https://rvrjcce.ac.in/index.php",
    },
    regulations: {
      answer:
        "Use the **Regulations** tab (`#/regulations`) to preview and download official regulation booklets (R26, R25 PG, R24, R21 PG, R20, R18, R17 PG, R16, R12) and use the SGPA estimator.",
      label: "Official Academic Regulations",
      url: "https://rvrjcce.ac.in/xacademicregulations.php",
    },
    coverage: {
      answer:
        "Use the **Coverage** tab (`#/coverage`) to inspect live counts of discovered, collected, verified, OCR-processed, duplicate, broken, inaccessible, and privacy-excluded records plus KB hashes.",
      label: "Official RVRJC Website",
      url: "https://rvrjcce.ac.in",
    },
    results_portal: {
      answer:
        "Official autonomous semester examination results (including R24 B.Tech results) are published by the Examination Cell on these official portals:\n\n" +
        "• Batch-wise / Examination-wise Autonomous Results: https://rvrjcce.ac.in/examcell/results/\n" +
        "• Register-number-wise Results: https://rvrjcce.ac.in/examcell/results/regnoresultsR.php\n" +
        "• Consolidated Results Page: https://rvrjcce.ac.in/xresults-new.php\n\n" +
        "Select your regulation/examination batch or enter your register number to view your official marks and grades.",
      label: "Open Official Results Portal",
      url: "https://rvrjcce.ac.in/examcell/results/",
    },
    fee_structure: {
      answer:
        "The official 2026-27 fee structure by course and admission category (Category-A Convener Quota & Category-B Management Quota proposed fees, plus BBA, M.Tech, MBA, MCA, hostel & bus) is published on the official Fee Structure page:\n\n" +
        "• Official Fee Structure (2026-27): https://rvrjcce.ac.in/xfeestructure.php\n" +
        "• Tuition fee payment gateway: https://rvrjcce.ac.in/tuitionfee/tuitionfee.php\n" +
        "• Payment status check: https://rvrjcce.ac.in/xonlinefeestatus.php\n\n" +
        "Quick summary (2026-27): B.Tech Category-A is Rs. 1,05,000/yr; Category-B ranges from Rs. 75,000 to Rs. 2,50,000/yr depending on branch (Quantum Computing Rs. 2,50,000; AI/AI&DS/CSE/CSM Rs. 2,00,000; CSD Rs. 1,75,000; IT/ECE Rs. 1,50,000; EEE/ME/Chem/CE Rs. 75,000); BBA Category-A Rs. 21,000 / Category-B Rs. 50,000.",
      label: "Official Fee Structure (2026-27)",
      url: "https://rvrjcce.ac.in/xfeestructure.php",
    },
    campus_map: {
      answer:
        "Open the **Campus Map** tab (`#/campusmap`) for the interactive Google Maps location, directions (16.254766, 80.325605), and bus routes.",
      label: "Official Campus Map Page",
      url: "https://rvrjcce.ac.in/xcampusmap.php",
    },
    admissions: {
      answer:
        "Open the **Admissions** tab (`#/admissions`) for Category-A (70% AP EAPCET), Category-B (30% Management), and Lateral Entry (10% AP ECET) procedures and official links.",
      label: "Official Admission Procedure",
      url: "https://rvrjcce.ac.in/xadmission.php",
    },
    placements: {
      answer:
        "Official placement drives and registration are managed at http://tandp.rvrjcce.ac.in and https://rvrjcce.ac.in/xtrainingandplacements.php.",
      label: "Official Training & Placements",
      url: "https://rvrjcce.ac.in/xtrainingandplacements.php",
    },
  };

  const hit = map[target];
  return {
    status: "ready" as const,
    answer: hit.answer.replace(/\*\*/g, ""),
    answerFound: true,
    documentMatched: true,
    sourceLabel: hit.label,
    sourceUrl: hit.url,
    reason: `navigation_${target}`,
    confidence: 0.96,
  };
}

export function answerAllRegulations(
  booklets: RegulationBooklet[],
  opts: { excludeDiscontinued?: boolean } = {},
) {
  const uniqueRegs = new Map<string, { reg: string; progs: string[]; count: number }>();
  for (const b of booklets) {
    const entry = uniqueRegs.get(b.reg) ?? { reg: b.reg, progs: [], count: 0 };
    if (!entry.progs.includes(b.prog)) entry.progs.push(b.prog);
    entry.count++;
    uniqueRegs.set(b.reg, entry);
  }
  const sorted = Array.from(uniqueRegs.values()).sort((a, b) => {
    const na = Number(a.reg.slice(1));
    const nb = Number(b.reg.slice(1));
    return nb - na;
  });
  const lines = [
    `Official Academic Regulations Indexed in RIVA (${sorted.length} regulations, ${booklets.length} booklets):`,
    "",
    "| Regulation | Programmes | Booklets |",
    "|---|---|---|",
    ...sorted.map((r) => `| ${r.reg} | ${r.progs.sort().join(", ")} | ${r.count} |`),
  ];
  if (opts.excludeDiscontinued) {
    lines.push(
      "",
      'Note: RIVA\'s official regulation metadata does not include a formal "discontinued" status flag, so no regulation has been omitted by guesswork. Recent regulations in active 2026-27 academic calendars are R26, R25 PG, R24, R21 PG, and R20; older archived booklets are R18, R17 PG, R16, and R12.',
    );
  }
  return {
    status: "ready" as const,
    answer: lines.join("\n"),
    answerFound: true,
    documentMatched: true,
    sourceLabel: "Official Academic Regulations",
    sourceUrl: "https://rvrjcce.ac.in/xacademicregulations.php",
    reason: opts.excludeDiscontinued
      ? "all_regulations_discontinued_unflagged"
      : "all_regulations_listed",
    confidence: 0.96,
  };
}

function mapRegProgToCalcId(reg: string, prog: string): CalcRegulationId | null {
  const r = reg.toUpperCase();
  const p = prog.toUpperCase();
  if (r === "R26") return "R26_BTECH";
  if (r === "R24") return p === "BBA" ? "R24_BBA" : "R24_BTECH";
  if (r === "R20") return p === "MCA" ? "R20_MCA" : "R20_BTECH";
  if (r === "R18") return "R18_BTECH";
  if (r === "R16") return "R16_BTECH";
  if (r === "R12") return "R12_BTECH";
  if (r === "R25") return "R25_PG";
  if (r === "R21") return "R21_PG";
  if (r === "R17") return "R17_PG";
  return null;
}

export function answerRegulationComparison(regA: string, regB: string, prog = "BTECH") {
  const idA = mapRegProgToCalcId(regA, prog);
  const idB = mapRegProgToCalcId(regB, prog);
  if (!idA || !idB) {
    return {
      status: "no_matching_document" as const,
      answer: `Official comparison data is unavailable for ${[regA, regB].filter((r) => !mapRegProgToCalcId(r, prog)).join(" and ")}. Supported regulations: R26, R25 PG, R24, R21 PG, R20, R18, R17 PG, R16, R12.`,
      answerFound: false,
      documentMatched: false,
      sourceLabel: "Official Academic Regulations",
      sourceUrl: "https://rvrjcce.ac.in/xacademicregulations.php",
      reason: "regulation_comparison_unavailable",
      confidence: 0,
    };
  }
  const a = REGULATION_SPECS[idA];
  const b = REGULATION_SPECS[idB];
  const fmtCgpa = (k: string) =>
    k === "times_9_25"
      ? "9.25 x CGPA"
      : k === "unsupported_r12"
        ? "Not published in booklet"
        : "(CGPA - 0.50) x 10";
  const rows: Array<[string, string, string]> = [
    ["CIE / SEE Split", `${a.cieMax} / ${a.seeMax}`, `${b.cieMax} / ${b.seeMax}`],
    [
      "Min SEE Pass (Theory / Lab)",
      `${a.theorySeePassPct}% / ${a.practicalSeePassPct}%`,
      `${b.theorySeePassPct}% / ${b.practicalSeePassPct}%`,
    ],
    ["Min Total Pass Marks", `${a.totalPassPct}%`, `${b.totalPassPct}%`],
    [
      "Min Aggregate Attendance",
      `${a.aggregateAttendanceMinPct}%`,
      `${b.aggregateAttendanceMinPct}%`,
    ],
    ["Condonation Floor", `${a.condonationFloorPct}%`, `${b.condonationFloorPct}%`],
    ["CGPA to Percentage Formula", fmtCgpa(a.cgpaConversionKind), fmtCgpa(b.cgpaConversionKind)],
    ["Regular Credits Required", `${a.regularCredits}`, `${b.regularCredits}`],
    [
      "Lateral Entry Credits",
      a.lateralCredits ? `${a.lateralCredits}` : "N/A",
      b.lateralCredits ? `${b.lateralCredits}` : "N/A",
    ],
    [
      "Honors / Minor Extra Credits",
      a.honorsMinorExtraCredits ? `+${a.honorsMinorExtraCredits}` : "Not applicable",
      b.honorsMinorExtraCredits ? `+${b.honorsMinorExtraCredits}` : "Not applicable",
    ],
  ];
  const lines = [
    `Regulation Comparison: ${a.label} vs ${b.label}`,
    "",
    `| Feature | ${a.label} | ${b.label} |`,
    "|---|---|---|",
    ...rows.map(([feat, va, vb]) => `| ${feat} | ${va} | ${vb} |`),
    "",
    `Sources: ${a.citations.grading}; ${b.citations.grading}.`,
  ];
  return {
    status: "comparison_ready" as const,
    answer: lines.join("\n"),
    answerFound: true,
    documentMatched: true,
    sourceLabel: "Official Academic Regulations",
    sourceUrl: "https://rvrjcce.ac.in/xacademicregulations.php",
    reason: "regulation_comparison_ready",
    confidence: 0.96,
  };
}

export function answerAcademicCalendar(
  query: string,
  intent: ParsedIntent,
  reg: string,
  calendars: AcademicCalendarRow[],
) {
  let rows = calendars.slice();
  const ay = intent.academicYear ?? "2026-27";
  const ayMatches = rows.filter((r) => r.academic_year === ay);
  if (intent.academicYear && ayMatches.length === 0) {
    rows = [];
  } else if (ayMatches.length > 0) {
    rows = ayMatches;
  }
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

  if (rows.length === 0) {
    return {
      status: "no_matching_document" as const,
      answer: `No matching official academic calendar entry was found for ${[ay, reg, intent.calendarProgramme, intent.studyYear, intent.semesterType].filter(Boolean).join(" · ")}. Check the official Academic Calendars page for all archived schedules.`,
      answerFound: false,
      documentMatched: false,
      sourceLabel: "Official Academic Calendars",
      sourceUrl: "https://rvrjcce.ac.in/xacademiccalender.php",
      reason: "calendar_row_not_found",
      confidence: 0,
    };
  }

  if (rows.length === 1) {
    const r = rows[0]!;
    const safePdf = safeExternalUrl(r.pdf_url) || "https://rvrjcce.ac.in/xacademiccalender.php";
    const lines = [
      `📅 Official Academic Calendar ${r.academic_year}: ${r.regulation} ${r.programme} ${r.year_of_study} (${r.semester_type} Semester)`,
      "",
    ];
    if (intent.calendarMilestone === "sem_end") {
      lines.push(`Semester-end examinations start date: ${r.sem_end_exams_start}`);
      lines.push("");
    } else if (intent.calendarMilestone === "class_work") {
      lines.push(`Class work start date: ${r.class_work_start}`);
      lines.push("");
    } else if (intent.calendarMilestone === "first_mid") {
      lines.push(`First mid exam start date: ${r.first_mid_start}`);
      lines.push("");
    } else if (intent.calendarMilestone === "second_mid") {
      lines.push(`Second mid exam start date: ${r.second_mid_start}`);
      lines.push("");
    } else if (intent.calendarMilestone === "last_working_day") {
      lines.push(`Last working day: ${r.last_working_day}`);
      lines.push("");
    }
    lines.push(`• Class work starts: ${r.class_work_start}`);
    lines.push(`• First mid exams: ${r.first_mid_start}`);
    lines.push(`• Last working day: ${r.last_working_day}`);
    lines.push(`• Second mid exams: ${r.second_mid_start}`);
    lines.push(`• Semester-end exams start: ${r.sem_end_exams_start}`);
    lines.push("");
    lines.push(`Official PDF: ${safePdf}`);
    lines.push("");
    lines.push(
      "Note: These are academic-calendar dates. Subject-wise examination timetables are published separately by the Examination Cell.",
    );

    return {
      status: "ready" as const,
      answer: lines.join("\n"),
      answerFound: true,
      documentMatched: true,
      sourceLabel: `⬇️ Official ${r.regulation} ${r.programme} ${r.year_of_study} ${r.semester_type} Calendar PDF`,
      sourceUrl: safePdf,
      pdfUrl: safePdf,
      reason: "exact_academic_calendar_row",
      confidence: 0.98,
    };
  }

  // Multiple rows match: present clean structured list instead of guessing the wrong semester!
  const top = rows.slice(0, 8);
  const lines = [`📅 Official Academic Calendar (${ay}) — ${rows.length} matching entries:`, ""];
  for (const r of top) {
    lines.push(
      `• ${r.regulation} ${r.programme} ${r.year_of_study} (${r.semester_type}): Class work ${r.class_work_start} · Mid-1 ${r.first_mid_start} · LWD ${r.last_working_day} · Mid-2 ${r.second_mid_start} · Sem-End ${r.sem_end_exams_start}`,
    );
  }
  if (!intent.semesterType || !intent.studyYear) {
    lines.push("");
    lines.push(
      "Specify your regulation, programme, year, and Odd/Even semester for a single exact calendar PDF.",
    );
  }
  return {
    status: "ready" as const,
    answer: lines.join("\n"),
    answerFound: true,
    documentMatched: true,
    sourceLabel: "Official Academic Calendars Page",
    sourceUrl: `https://rvrjcce.ac.in/xacademiccalender.php?pacadyear=${ay}`,
    reason: "academic_calendar_filtered_list",
    confidence: 0.9,
  };
}

function parseDmyDate(s: string): number {
  const m = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (!m?.[1] || !m[2] || !m[3]) return 0;
  return Number(`${m[3]}${m[2].padStart(2, "0")}${m[1].padStart(2, "0")}`);
}

export function answerExamTimetables(
  query: string,
  reg: string,
  branch: string,
  notices: NoticeItem[],
  calendars: AcademicCalendarRow[],
) {
  const ql = normalizeTypos(query.toLowerCase());
  const todayInt = Number(new Date().toISOString().slice(0, 10).replace(/-/g, ""));
  const asksTimetableSpecifically = /\btime[\s-]?tables?\b/.test(ql);
  const asksSupply = /\b(suppl(?:y|e|ementary)?)\b/.test(ql);
  const asksRegular = /\bregular\b/.test(ql);
  const asksRevised = /\brevised\b/.test(ql);
  const asksSessional = /\b(mid|midterm|sessional)\b/.test(ql);
  const semM =
    ql.match(/\b(?:sem|semester)[\s\-–]*([1-8])\b/) ??
    ql.match(/\b([1-8])(?:st|nd|rd|th)?\s*(?:sem|semester)\b/);
  const ysM = ql.match(/\b([1-4])\s*[-/]\s*([12])\b/);
  const targetSem = semM?.[1]
    ? Number(semM[1])
    : ysM?.[1] && ysM[2]
      ? (Number(ysM[1]) - 1) * 2 + Number(ysM[2])
      : undefined;

  const semMatchTokens: Record<number, string[]> = {
    1: ["first semester", "i-sem", "sem-i", "i/iv", "1-1"],
    2: ["second semester", "ii-sem", "sem-ii", "1-2"],
    3: ["third semester", "iii-sem", "sem-iii", "ii/iv", "2-1"],
    4: ["fourth semester", "iv-sem", "sem-iv", "2-2"],
    5: ["fifth semester", "v-sem", "sem-v", "iii/iv", "3-1"],
    6: ["sixth semester", "vi-sem", "sem-vi", "3-2"],
    7: ["seventh semester", "vii-sem", "sem-vii", "iv/iv", "4-1"],
    8: ["eighth semester", "viii-sem", "sem-viii", "4-2"],
  };

  // STRICTLY only examination notices/timetables — NEVER mix academic_calendars!
  let examItems = notices.filter(
    (n) =>
      n.category === "examination" &&
      (asksTimetableSpecifically
        ? /time[\s-]?table/i.test(n.title)
        : /time[\s-]?table|midterm|mid[\s-]*term|exam/i.test(n.title)),
  );
  if (reg) {
    examItems = examItems.filter((n) => n.regulation.toUpperCase() === reg.toUpperCase());
  }
  if (branch && branch !== "INSTITUTIONAL") {
    const exactDept = examItems.filter((n) => n.department.toUpperCase() === branch.toUpperCase());
    if (exactDept.length > 0) {
      examItems = exactDept;
    } else {
      // Do NOT dump unrelated departments (e.g., MBA/BBA/Chemical when student asked for CSE 2-1 timetable!)
      examItems = examItems.filter((n) => n.department === "INSTITUTIONAL");
    }
  }
  if (targetSem !== undefined) {
    const toks = semMatchTokens[targetSem] ?? [];
    examItems = examItems.filter((n) => {
      const tl = n.title.toLowerCase();
      return toks.some((t) => tl.includes(t));
    });
  }
  if (asksSupply) examItems = examItems.filter((n) => /suppl/i.test(n.title));
  if (asksRegular && !asksSupply) examItems = examItems.filter((n) => /regular/i.test(n.title));
  if (asksRevised) examItems = examItems.filter((n) => /revised/i.test(n.title));
  if (asksSessional) examItems = examItems.filter((n) => /sessional|mid/i.test(n.title));

  // Deduplicate by URL & keep meaningful titles
  const seenUrls = new Set<string>();
  const deduped: NoticeItem[] = [];
  for (const n of examItems) {
    const key = (n.url || n.id).trim();
    if (seenUrls.has(key)) continue;
    seenUrls.add(key);
    deduped.push(n);
  }

  // Separate current/recent (<= today) vs upcoming future-dated exam-end-dates!
  const withDt = deduped.map((n) => ({ n, dt: parseDmyDate(n.publication_date) }));
  withDt.sort((a, b) => b.dt - a.dt);

  const upcoming = withDt.filter((x) => x.dt > todayInt);
  const current = withDt.filter((x) => x.dt > 0 && x.dt <= todayInt);
  const undated = withDt.filter((x) => x.dt === 0);
  const pick = [...upcoming.slice(0, 4), ...current.slice(0, 4), ...undated.slice(0, 4)].slice(
    0,
    6,
  );

  if (pick.length === 0) {
    const scopeLabel = [
      reg,
      branch && branch !== "INSTITUTIONAL" ? branch : "",
      targetSem ? `Semester ${targetSem}` : "",
    ]
      .filter(Boolean)
      .join(" ");
    return {
      status: "no_matching_document" as const,
      answer: `No exact official examination timetable${scopeLabel ? ` for ${scopeLabel}` : ""} is indexed in the RIVA repository. RIVA does not substitute unrelated department timetables.\n\nParent page: https://rvrjcce.ac.in/xexamtimetables.php`,
      answerFound: false,
      documentMatched: false,
      sourceLabel: "Official Examination Time Tables",
      sourceUrl: "https://rvrjcce.ac.in/xexamtimetables.php",
      reason: "no_exam_timetables_matched",
      confidence: 0,
    };
  }

  const scopeHeader = [
    reg,
    branch && branch !== "INSTITUTIONAL" ? branch : "",
    targetSem ? `Semester ${targetSem}` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const lines = [
    `🗓️ Official Examination Time Tables${scopeHeader ? ` (${scopeHeader})` : ""}:`,
    "",
  ];
  for (const { n, dt } of pick) {
    const flag = dt > todayInt ? " [Scheduled Exam End Date]" : dt > 0 ? " [Exam End Date]" : "";
    const safeU = safeExternalUrl(n.url);
    lines.push(
      `• ${n.title.slice(0, 140)}${n.publication_date ? ` (${n.publication_date}${flag})` : ""}${safeU ? `\n  Link: ${safeU}` : ""}`,
    );
  }
  const latestCal = calendars.find(
    (c) => (!reg || c.regulation === reg) && c.academic_year === "2026-27",
  );
  if (latestCal && pick.some((x) => x.dt > 0)) {
    lines.push("");
    lines.push(
      "Note: Dates on xexamtimetables.php represent Examination End Dates, not publication dates.",
    );
  }

  return {
    status: "notice_results" as const,
    answer: lines.join("\n"),
    answerFound: true,
    documentMatched: true,
    notices: pick.map((x) => ({
      ...x.n,
      title: x.dt > todayInt ? `${x.n.title} [Scheduled Exam End Date — future-dated]` : x.n.title,
    })),
    sourceLabel: "Official Examination Time Tables",
    sourceUrl: safeExternalUrl(pick[0]?.n.url) || "https://rvrjcce.ac.in/xexamtimetables.php",
    reason: "exam_timetables_separated",
    confidence: 0.94,
  };
}

export function answerRegulationClause(
  query: string,
  reg: string,
  prog: string,
  booklets: RegulationBooklet[],
) {
  let cands = booklets.filter((b) => b.reg === reg);
  if (prog) {
    const pf = cands.filter((b) => b.prog === prog);
    if (pf.length > 0) cands = pf;
    else {
      return {
        status: "no_matching_document" as const,
        answer: `No official ${reg} ${prog} regulation booklet was found in the RIVA repository. RIVA never substitutes another regulation or programme.`,
        answerFound: false,
        documentMatched: false,
        reason: "regulation_programme_not_found",
        confidence: 0,
      };
    }
  } else {
    const btech = cands.filter((b) => b.prog === "BTECH");
    if (btech.length === 1) cands = btech;
  }

  if (cands.length === 0) {
    return {
      status: "no_matching_document" as const,
      answer: `No official ${reg} academic regulation booklet was found in the RIVA repository. RIVA never substitutes another regulation.`,
      answerFound: false,
      documentMatched: false,
      reason: "regulation_doc_not_found",
      confidence: 0,
    };
  }
  if (cands.length > 1) {
    return {
      status: "clarification_needed" as const,
      clarification: `Multiple ${reg} regulation booklets exist (${cands.map((b) => b.title).join(" | ")}). Please specify the programme (e.g. B.Tech, BBA, M.Tech, MCA, MBA).`,
      answer: `Multiple ${reg} regulation booklets exist:\n${cands.map((b) => `• ${b.title}`).join("\n")}\n\nPlease specify the programme (e.g. B.Tech, BBA, M.Tech, MCA, MBA).`,
      answerFound: false,
      documentMatched: false,
      reason: "multiple_programmes_for_regulation",
      confidence: 0,
    };
  }

  const rawBook = cands[0]!;
  const book = enrichRegulationBooklet(rawBook);
  const safePdf = safeExternalUrl(book.url);
  const safeSrc = safeExternalUrl(book.src);
  const ql = normalizeTypos(query.toLowerCase());
  const isPgBook = book.prog === "MBA" || book.prog === "MCA" || book.prog === "MTECH";
  const asksPgExcludedUgRule =
    isPgBook && /\b(lateral[\s-]*entry|honou?rs?(?:\s+degree)?|minor\s+degree)\b/.test(ql);
  const asksLegacyBtechNoHonors =
    book.prog === "BTECH" &&
    (book.reg === "R18" || book.reg === "R16" || book.reg === "R12") &&
    /\bhonou?rs?\b/.test(ql) &&
    /\bminor\b/.test(ql);
  const asksMissingElectiveRule =
    /\belective\b/.test(ql) && !book.clauses.some((c) => /\belective\b/i.test(c.text));
  if (asksPgExcludedUgRule || asksLegacyBtechNoHonors || asksMissingElectiveRule) {
    const featureLabel = asksMissingElectiveRule
      ? "elective registration"
      : asksLegacyBtechNoHonors
        ? "Honors / Minor degree credit requirements"
        : /\blateral/i.test(ql)
          ? "lateral-entry admission"
          : "Honors / Minor degree";
    const naMsg = asksMissingElectiveRule
      ? `Honest Note: No explicit ${featureLabel} clause is present in the extracted text of ${book.reg} ${book.prog}. Check the linked official PDF for any departmental curriculum notes.`
      : asksLegacyBtechNoHonors
        ? `Honest Note: ${featureLabel} are not specified in the ${book.reg} ${book.prog} regulation booklet (Honors / Minor degree programmes were introduced in later regulations such as R20, R24, and R26).`
        : `Honest Note: ${featureLabel} provisions apply to B.Tech (UG) programmes and are not applicable under ${book.reg} ${book.prog} (PG) regulations.`;
    const lines = [
      `📘 ${book.title}`,
      `Identifiers: ${book.reg} · ${book.prog} · Regulation · Verified Official PDF`,
      "",
      naMsg,
      ...(!book.hasPageMarkers
        ? [
            "",
            `Note: Page references are unavailable in extracted text for ${book.reg} ${book.prog} (page_reference_unavailable_in_extracted_text).`,
          ]
        : []),
    ];
    return {
      status: "ready" as const,
      answer: lines.join("\n"),
      answerFound: true,
      documentMatched: true,
      sourceLabel: `⬇️ Official ${book.reg} ${book.prog} Regulations PDF`,
      sourceUrl: safePdf,
      pdfUrl: safePdf,
      source: {
        id: book.id,
        title: book.title,
        category: "regulations",
        documentType: "Regulation",
        department: book.prog === "MTECH" ? "INSTITUTIONAL" : book.prog,
        regulation: book.reg,
        subjectCode: "",
        year: "",
        format: "pdf",
        verificationStatus: "verified_official",
        publicationDate: "",
        pdfUrl: safePdf,
        sourcePage: safeSrc,
      },
      provenance: [
        {
          sourceId: book.id,
          dataset: "regulations_clauses" as const,
          title: book.title,
          identity: {
            regulation: book.reg,
            programme: book.prog,
            department: book.prog === "MTECH" ? "INSTITUTIONAL" : book.prog,
            subjectCode: "",
            documentType: "Regulation",
          },
          verificationStatus: "verified_official" as const,
          ...(safePdf ? { pdfUrl: safePdf } : {}),
          ...(safeSrc ? { sourcePage: safeSrc } : {}),
        },
      ],
      conflicts: [],
      reason: "regulation_pg_ug_only_rule_not_applicable",
      confidence: 0.96,
    };
  }

  const isSpecificRuleQ =
    /\b(attendance|condon|medical|shortage|sgpa|cgpa|grade|grading|promot|detain|detention|readmi|credit|gap|malpractice|pass|revaluat|minimum|percentage|how\s+many|can\s+i|eligible|what\s+is|rule|internal|external|sessional|cie|mid|assignment|quiz|weightage|supplementary|semester[\s-]*end|registration|withdraw|elective|round|decimal|internship|project|lateral|honou?rs?|minor|which\s+page)\b/.test(
      ql,
    );
  const asksWhichPage = /\bwhich\s+page\b|\bpage\s+number\b/.test(ql);
  const isDegreeTotalQ =
    /\b(total|graduation|graduate|degree|completing|award\s+of|register\s+and\s+secure|required)\b/.test(
      ql,
    ) &&
    /\bcredits?\b/.test(ql) &&
    !/\bmoocs?\b|\bhonou?rs?\b|\bminor\b|\bpromot/i.test(ql);
  const isMarksSplitQ =
    /\b(internal|external|sessional|cie|cia|mid[\s-]*exam|midterm|assignment|quiz|40\s*\/?\s*60|30\s*\/?\s*70|marks?\s+(?:calculation|split|distribution|breakdown)|weightage)\b/.test(
      ql,
    );
  const isAttendanceQ = /\b(attendance|condon|medical|shortage|75%|65%)\b/.test(ql);
  const isDetentionQ = /\b(detain|detention|readmi|break\s+of\s+study)\b/.test(ql);
  const isSuppQ = /\b(supplementary|backlog|failed|re-register)\b/.test(ql);
  const isRoundingQ = /\b(round|rounding|decimal|fraction)\b/.test(ql);
  const isRegWithdrawQ =
    /\b(course\s+registration|course\s+withdrawal|elective\s+registration|withdraw)\b/.test(ql);
  const isPassReqQ = /\bpass(?:ing)?\s+(?:marks?|requirements?|criteria|conditions?)\b/.test(ql);

  // Rank verbatim clauses strictly from this exact regulation booklet (with rejoined 9.25 formulas)!
  const qTerms = expandRegQueryTerms(ql);
  const scoredClauses = book.clauses
    .map((c) => {
      const tl = c.text.toLowerCase();
      let s = 0;
      for (const t of qTerms) {
        if (tl.includes(t)) {
          s += t.includes("%") || /^\d+$/.test(t) ? 4 : t.length >= 6 ? 3 : 2;
        }
      }
      if (/\b(medical|condon|shortage)\b/.test(ql) && /condonation|medical|ill health|65%/.test(tl))
        s += 10;
      if (isAttendanceQ && /75%|eligible/.test(tl)) s += 8;
      if (
        isPassReqQ &&
        /conditions?\s+for\s+pass|shall\s+be\s+declared\s+to\s+have\s+passed|minimum\s+pass/i.test(
          tl,
        )
      )
        s += 18;
      if (isPassReqQ && /^10\.0$/.test(c.clause) && book.reg === "R12") s += 16;
      if (/\b(sgpa|cgpa|percentage|conversion)\b/.test(ql) && /sgpa|cgpa/.test(tl)) s += 8;
      if (/\b(promotion|promoted)\b/.test(ql) && /promotion|promoted/.test(tl)) s += 8;
      if (isDegreeTotalQ) {
        if (
          /register\s+and\s+secure\s+\d+|bachelor\s+of\s+(?:science|technology)|total\s+(?:number\s+of\s+)?credits|\b(160|189|218|120|142|102|95|87|82|74|68)\s*,?\s*credits?/i.test(
            tl,
          )
        ) {
          s += 18;
        }
        if (/\bmoocs?\b/.test(tl) && !/register\s+and\s+secure/i.test(tl)) {
          s -= 10;
        }
        if (/^(13\.2|13\.4|4\.3)/.test(c.clause) && !/register\s+and\s+secure/i.test(tl)) {
          s -= 8;
        }
      }
      if (isMarksSplitQ) {
        if (
          /(?:40|30)\s+sessional\s+marks|distribution\s+of\s+marks|continuous\s+assessments?|two\s+mid\s*term|sessional\s+marks\s+.*end\s+exam|continuous\s+internal\s+assessment|cia.*see/i.test(
            tl,
          )
        ) {
          s += 14;
        }
        if (
          /\b(assignment|quiz)\b/.test(ql) &&
          /\b(assignment|quiz|objective|tutorial)\b/.test(tl)
        ) {
          s += 10;
        }
      }
      if (isDetentionQ && /\b(detain|detention|re-?admi)/i.test(tl)) s += 12;
      if (
        isSuppQ &&
        /\b(supplementary|unsatisfactory|re-?register|failed|grade\s*['"]?[fuw])/i.test(tl)
      )
        s += 12;
      if (isRoundingQ && /\b(round|rounded|rounding|decimal|nearest)\b/i.test(tl)) s += 10;
      if (
        isRegWithdrawQ &&
        /\b(register\s+for|registration|withdraw|cancelled|elective)\b/i.test(tl)
      )
        s += 9;
      return { c, s };
    })
    .filter((x) => x.s >= 3)
    .sort((a, b) => b.s - a.s);

  const lines = [
    `📘 ${book.title}`,
    `Identifiers: ${book.reg} · ${book.prog} · Regulation · Verified Official PDF`,
    "",
  ];
  let pickedClauses: EnrichedRegulationClause[] = [];

  if (isSpecificRuleQ && scoredClauses.length > 0) {
    const picked = scoredClauses.slice(0, 3).map((x) => x.c);
    // Guarantee exact primary attendance & condonation clauses across ALL 17 booklets!
    if (isAttendanceQ) {
      const attClauseNums = ["7.1", "8.1", "6.1", "5.1"];
      const condClauseNums = ["7.3", "8.3", "6.2", "5.2", "8.2"];
      const cMain = attClauseNums
        .map((n) => book.clauses.find((c) => c.clause === n))
        .find((c) => c && /75%|attendance/i.test(c.text));
      if (cMain && !picked.some((p) => p.clause === cMain.clause)) picked.unshift(cMain);
      if (/\b(medical|condon|below\s*75|shortage|which\s+page)\b/.test(ql)) {
        const cCond = condClauseNums
          .map((n) => book.clauses.find((c) => c.clause === n))
          .find((c) => c && /condon|65%|10%|ill\s+health|medical/i.test(c.text));
        if (cCond && !picked.some((p) => p.clause === cCond.clause)) picked.splice(1, 0, cCond);
      }
    }
    // Guarantee degree-total credit clause (Cl. 5.1 / 4.1 / 11.0 / 23.4)
    if (isDegreeTotalQ) {
      const cTot =
        book.clauses.find(
          (c) =>
            /^(4\.1|5\.1|11\.0)$/.test(c.clause) &&
            /register\s+and\s+secure|\b(160|189|218|120|142|102|95|87|82|74|68)\b/i.test(c.text),
        ) ??
        book.clauses.find(
          (c) =>
            c.clause === "23.4" || /register\s+and\s+secure\s+\d+\s*,?\s*credits?/i.test(c.text),
        );
      if (cTot && !picked.some((p) => p.clause === cTot.clause)) picked.unshift(cTot);
    }
    // Guarantee CIE/SEE marks split clause (R26/R24 Cl.10.3, R20/R18/R16 Cl.6.1/6.2, R12 Cl.5.0/5.1, PG Cl.7.4/8.3)
    if (isMarksSplitQ) {
      const cMarks = book.clauses.find(
        (c) =>
          /^(10\.3|6\.1|6\.2|5\.0|5\.1|7\.4|8\.3)$/.test(c.clause) &&
          /(?:40|30)\s+(?:sessional\s+)?marks|distribution\s+of\s+marks|continuous\s+internal|two\s+mid/i.test(
            c.text,
          ),
      );
      if (cMarks && !picked.some((p) => p.clause === cMarks.clause)) picked.unshift(cMarks);
    }
    // Surface both conflicting credit clauses (5.1 & 12.1) for R16 BTECH credit queries
    if (book.reg === "R16" && book.prog === "BTECH" && /\bcredits?\b/.test(ql)) {
      const c51 = book.clauses.find((c) => c.clause === "5.1");
      const c121 = book.clauses.find((c) => c.clause === "12.1");
      if (c51 && !picked.some((p) => p.clause === "5.1")) picked.unshift(c51);
      if (c121 && !picked.some((p) => p.clause === "12.1")) picked.splice(1, 0, c121);
    }
    // Guarantee R12 Conditions for Pass clause (fixes P2 backlog Q778!)
    if (isPassReqQ && book.reg === "R12" && book.prog === "BTECH") {
      const c10 = book.clauses.find((c) => c.clause === "10.0");
      if (c10 && !picked.some((p) => p.clause === "10.0")) picked.unshift(c10);
    }
    pickedClauses = picked.slice(0, 3);
    if (asksWhichPage) {
      const pagesFound = Array.from(
        new Set(pickedClauses.map((cl) => cl.pageRef).filter((x): x is string => Boolean(x))),
      );
      if (pagesFound.length > 0) {
        lines.push(`Page Reference: ${pagesFound.join(", ")} (from extracted official PDF text)`);
        lines.push("");
      }
    }
    const isDetailed = /\b(detailed|in\s+detail|detail|comprehensive|elaborate)\b/.test(ql);
    const maxClauseChars = isDetailed ? 1400 : 700;
    lines.push("Verbatim rule from official regulation PDF:");
    for (const cl of pickedClauses) {
      const pgLabel = cl.pageRef ? ` (${cl.pageRef})` : "";
      lines.push(
        `• Clause ${cl.clause}${pgLabel}: ${cl.text.slice(0, maxClauseChars)}${cl.text.length > maxClauseChars ? "…" : ""}`,
      );
    }
    if (isDegreeTotalQ && (book.reg === "R26" || book.reg === "R24") && book.prog === "BTECH") {
      lines.push("");
      lines.push(
        `Verified Degree Credit Requirement (${book.reg} B.Tech): 160 credits for Regular B.Tech entry (120 credits for Lateral Entry; +20 additional credits for Honors / Minor degree; ref: ${book.reg} B.Tech Cl. 15.1, 23${book.reg === "R24" ? " & RIVA-DOC-00012 excerpt" : ""}). Note: the standalone 160-credit summary line is omitted from the extracted clause JSON; verify in the linked official PDF.`,
      );
    }
  } else {
    // Generic download / overview request
    pickedClauses = book.clauses.slice(0, 2);
    lines.push(
      `Official ${book.reg} ${book.prog} Academic Regulations booklet (${book.clauses_count} clauses indexed).`,
    );
    for (const cl of pickedClauses) {
      const pgLabel = cl.pageRef ? ` (${cl.pageRef})` : "";
      lines.push(
        `• Clause ${cl.clause}${pgLabel}: ${cl.text.slice(0, 220)}${cl.text.length > 220 ? "…" : ""}`,
      );
    }
    lines.push(
      "Ask a specific rule question (e.g. attendance, medical condonation, SGPA/CGPA, promotion, credits) or open the PDF below.",
    );
  }

  const conflicts = detectSourceConflicts({
    booklet: book,
    clauses: pickedClauses,
    query,
  });

  if (!book.hasPageMarkers) {
    lines.push("");
    lines.push(
      `Note: Page references are unavailable in extracted text for ${book.reg} ${book.prog} (page_reference_unavailable_in_extracted_text).`,
    );
  }
  for (const cf of conflicts) {
    if (cf.kind === "internal_booklet_credit_conflict" || cf.kind === "upstream_formula_typo") {
      lines.push("");
      lines.push(`Source conflict note: ${cf.description} (${cf.resolutionPolicy})`);
    }
  }

  const provenance: SourceProvenance[] = pickedClauses.map((cl) => ({
    sourceId: book.id,
    dataset: "regulations_clauses",
    title: book.title,
    identity: {
      regulation: book.reg,
      programme: book.prog,
      department: book.prog === "BTECH" || book.prog === "MTECH" ? "INSTITUTIONAL" : book.prog,
      subjectCode: "",
      documentType: "Regulation",
    },
    verificationStatus: "verified_official",
    clauseRef: cl.clause,
    ...(cl.pageRef ? { pageRef: cl.pageRef } : {}),
    ...(safePdf ? { pdfUrl: safePdf } : {}),
    ...(safeSrc ? { sourcePage: safeSrc } : {}),
  }));

  return {
    status: "ready" as const,
    answer: lines.join("\n"),
    answerFound: true,
    documentMatched: true,
    sourceLabel: `⬇️ Official ${book.reg} ${book.prog} Regulations PDF`,
    sourceUrl: safePdf,
    pdfUrl: safePdf,
    source: {
      id: book.id,
      title: book.title,
      category: "regulations",
      documentType: "Regulation",
      department: book.prog === "BTECH" || book.prog === "MTECH" ? "INSTITUTIONAL" : book.prog,
      regulation: book.reg,
      subjectCode: "",
      year: "",
      format: "pdf",
      verificationStatus: "verified_official",
      publicationDate: "",
      pdfUrl: safePdf,
      sourcePage: safeSrc,
    },
    provenance,
    conflicts,
    reason:
      isSpecificRuleQ && scoredClauses.length > 0
        ? "regulation_clause_matched"
        : "regulation_doc_matched",
    confidence: isSpecificRuleQ && scoredClauses.length > 0 ? 0.96 : 0.9,
  };
}

export type SyllabusAnswerOptions = {
  excludeUnits?: string[];
  simplify?: boolean;
  sourceOnly?: boolean;
  originalPdfOnly?: boolean;
  assumptionNote?: string;
  resolvedUnitLabel?: string;
  syllabusMode?: UnitRenderMode | undefined;
  syllabusListStyle?: "numbered" | "bulleted" | undefined;
  exactHeadingCount?: number | undefined;
  exactItemCount?: number | undefined;
  boldHeadings?: boolean | undefined;
  fullSyllabus?: boolean | undefined;
};

function simplifyUnitGrounded(unit: { unit: string; heading: string; topics: string }): string[] {
  // Strictly grounded plain-language organization of the official unit text (no invented facts).
  const chunks = unit.topics
    .split(/(?<=[.!?])\s+/)
    .map((x) => x.trim())
    .filter(Boolean);
  const out: string[] = [
    `${unit.unit} — Plain-Language Breakdown (grounded strictly in the official syllabus PDF):`,
    `Main focus: ${unit.heading}.`,
    "",
    `In simple terms, this unit walks through these key areas from the official syllabus:`,
  ];
  // Group by colon sections when available so students see clear topic-by-topic bullets
  const sections: Array<{ label: string; items: string }> = [];
  const rawSections = unit.topics.split(/(?:^|[.;])\s+(?=[A-Z][A-Za-z0-9 &/\-–']{2,52}:)/);
  for (const rs of rawSections) {
    const cm = rs.match(/^([A-Z][A-Za-z0-9 &/\-–']{2,52}):\s*(.+)$/);
    if (cm?.[1] && cm?.[2]) {
      sections.push({ label: cm[1].trim(), items: cm[2].trim() });
    }
  }
  if (sections.length > 0) {
    for (const sec of sections) {
      out.push(`• ${sec.label} — covers ${sec.items.replace(/\.$/, "")}.`);
    }
  } else {
    for (const c of chunks.slice(0, 5)) {
      out.push(`• ${c}`);
    }
  }
  out.push("");
  out.push(
    "Summary: Every item above comes directly from the official syllabus document (no outside topics added).",
  );
  return out;
}

export function answerSyllabusStructured(
  s: StructuredSyllabus,
  intent: ParsedIntent,
  opts: SyllabusAnswerOptions = {},
): string {
  const lines = [
    `📄 ${s.title}`,
    `Identifiers: ${[s.reg, s.dept, s.code, s.lab ? "Lab Syllabus" : "Syllabus", s.sem ? `Semester ${s.sem}` : "", s.grp].filter(Boolean).join(" · ")}`,
    `Verification: Verified Official Document · Format: PDF`,
    ...(s.sem && !opts.sourceOnly && !opts.originalPdfOnly ? [`Semester: ${s.sem}`] : []),
    ...(opts.assumptionNote ? [`Note: ${opts.assumptionNote}`] : []),
    "",
  ];

  if (opts.sourceOnly) {
    lines.push("Official Document Used:");
    lines.push(`• Document ID: ${s.id}`);
    lines.push(`• Title: ${s.title}`);
    lines.push(`• Official PDF URL: ${s.url}`);
    if (s.src) lines.push(`• Source Page: ${s.src}`);
    lines.push(
      `• Verification Status: Verified Official Document (Regulation ${s.reg}, ${s.dept}, Code ${s.code})`,
    );
    return lines.join("\n");
  }

  if (opts.originalPdfOnly) {
    lines.push("Original Official PDF:");
    lines.push(`• Direct PDF link: ${s.url}`);
    if (s.src) lines.push(`• Official source page: ${s.src}`);
    lines.push(`• Document ID: ${s.id}`);
    return lines.join("\n");
  }

  const section = intent.syllabusSection ?? "overview";
  const constraints = intent.outputConstraints;
  const wantsUnitsAndOutcomes = Boolean(
    constraints?.requestedFields.includes("units") &&
    constraints?.requestedFields.includes("outcomes"),
  );
  const requestedUnit =
    opts.resolvedUnitLabel ||
    (intent.unitNumber === "LAST"
      ? s.units[s.units.length - 1]?.unit
      : intent.unitNumber
        ? `UNIT ${intent.unitNumber}`
        : undefined);

  if (wantsUnitsAndOutcomes) {
    if (s.units.length > 0) {
      lines.push("Unit-wise Syllabus (from official syllabus PDF):");
      for (const u of s.units) {
        lines.push(`• ${u.unit}: ${u.heading}`);
        if (u.topics) {
          lines.push(`  ${u.topics.slice(0, 420)}${u.topics.length > 420 ? "…" : ""}`);
        }
      }
    } else if (s.experiments) {
      lines.push(
        "Note: This official syllabus PDF uses an experiments/practical structure rather than Units I–V.",
      );
      lines.push("Experiments / Practical Topics:");
      lines.push(s.experiments.slice(0, 900));
    } else {
      lines.push(
        "Note: Detailed unit headings are not extracted separately in RIVA for this official syllabus PDF. Open the official PDF below for full content.",
      );
    }
    lines.push("");
    if (s.outcomes) {
      lines.push("Course Outcomes:");
      lines.push(s.outcomes);
    } else {
      lines.push("Course Outcomes: Not separately extracted in the repository for this PDF.");
    }
    return lines.join("\n");
  }

  if (opts.simplify && requestedUnit) {
    const u = s.units.find((x) => x.unit === requestedUnit);
    if (u) {
      lines.push(...simplifyUnitGrounded(u));
      return lines.join("\n");
    }
  }

  if (
    opts.excludeUnits &&
    opts.excludeUnits.length > 0 &&
    intent.unitFollowupMode === "remaining"
  ) {
    const excl = new Set(opts.excludeUnits.map((u) => u.toUpperCase()));
    const remaining = s.units.filter((u) => !excl.has(u.unit.toUpperCase()));
    if (remaining.length > 0) {
      lines.push(`Remaining unit headings (excluding ${opts.excludeUnits.join(", ")}):`);
      for (const u of remaining) {
        lines.push(`• ${u.unit}: ${u.heading}`);
      }
      return lines.join("\n");
    }
    lines.push("All units in this syllabus have already been covered in this conversation:");
    for (const u of s.units) lines.push(`• ${u.unit}: ${u.heading}`);
    return lines.join("\n");
  }

  if ((section === "unit_topics" || opts.resolvedUnitLabel) && requestedUnit) {
    const u = s.units.find((x) => x.unit === requestedUnit);
    if (u) {
      const parsedUnit = parseUnitStructure(u);
      lines.push(
        formatParsedUnit(parsedUnit, {
          mode: opts.syllabusMode ?? "hierarchy",
          ...(opts.syllabusListStyle ? { listStyle: opts.syllabusListStyle } : {}),
          ...(opts.exactHeadingCount !== undefined
            ? { exactHeadingCount: opts.exactHeadingCount }
            : {}),
          ...(opts.exactItemCount !== undefined ? { exactItemCount: opts.exactItemCount } : {}),
          boldHeadings: opts.boldHeadings ?? true,
        }),
      );
      return lines.join("\n");
    }
    const unitList = s.units.map((u) => u.unit).join(", ");
    lines.push(
      `${requestedUnit} is not available in ${s.reg} ${s.code}. This syllabus only has ${s.units.length} unit${s.units.length === 1 ? "" : "s"} (${unitList}).`,
    );
    return lines.join("\n");
  }

  // Full syllabus hierarchy across all units when explicitly asked ("full syllabus", "all units" with detail/mode)
  if (
    s.units.length > 0 &&
    (opts.fullSyllabus ||
      (opts.syllabusMode &&
        ["subtopics_only", "table", "numbered", "bulleted"].includes(opts.syllabusMode) &&
        !requestedUnit))
  ) {
    for (let ui = 0; ui < s.units.length; ui++) {
      if (ui > 0) lines.push("");
      const parsedUnit = parseUnitStructure(s.units[ui]!);
      lines.push(
        formatParsedUnit(parsedUnit, {
          mode: opts.syllabusMode ?? "hierarchy",
          ...(opts.exactHeadingCount !== undefined
            ? { exactHeadingCount: opts.exactHeadingCount }
            : {}),
          ...(opts.exactItemCount !== undefined ? { exactItemCount: opts.exactItemCount } : {}),
          boldHeadings: opts.boldHeadings ?? true,
        }),
      );
    }
    return lines.join("\n");
  }

  if (section === "unit_headings" || section === "overview") {
    if (s.units.length > 0) {
      if (opts.syllabusMode === "table") {
        lines.push("| Unit | Main Headings |");
        lines.push("|---|---|");
        for (const u of s.units) {
          const pu = parseUnitStructure(u);
          const hs = pu.sections.map((sec, idx) => `${idx + 1}. ${sec.heading}`).join("; ");
          lines.push(`| **${u.unit}** | ${hs.replace(/\|/g, "/")} |`);
        }
      } else {
        lines.push("Units & headings (from official syllabus PDF):");
        for (const u of s.units) {
          const pu = parseUnitStructure(u);
          if (opts.syllabusMode === "headings_only") {
            const hLabel = pu.sections.map((sec) => sec.heading).join(" | ");
            lines.push(
              opts.boldHeadings !== false ? `• **${u.unit}:** ${hLabel}` : `• ${u.unit}: ${hLabel}`,
            );
          } else {
            lines.push(`• ${u.unit}: ${u.heading}`);
          }
        }
      }
    } else if (s.experiments) {
      lines.push("Experiments / Practical Topics:");
      lines.push(s.experiments.slice(0, 900));
    } else {
      lines.push(
        "Note: Detailed unit headings are not extracted separately for this official syllabus PDF. Open the official PDF for full content.",
      );
    }
    return lines.join("\n");
  }

  if (section === "objectives" && s.objectives) {
    lines.push("Course Objectives:");
    lines.push(s.objectives);
    return lines.join("\n");
  }
  if (section === "outcomes" && s.outcomes) {
    lines.push("Course Outcomes:");
    lines.push(s.outcomes);
    return lines.join("\n");
  }
  if (section === "textbooks" && s.textbooks) {
    lines.push("Textbooks:");
    lines.push(s.textbooks);
    return lines.join("\n");
  }
  if (section === "experiments" && s.experiments) {
    lines.push("List of Experiments:");
    lines.push(s.experiments);
    return lines.join("\n");
  }

  // Graceful fallback to unit headings if requested section is empty
  if (s.units.length > 0) {
    lines.push("Units & headings:");
    for (const u of s.units) lines.push(`• ${u.unit}: ${u.heading}`);
  }
  return lines.join("\n");
}

export function answerCombinedBookSubject(entry: CombinedSubjectEntry) {
  const safePdf = safeExternalUrl(entry.url);
  const lines = [
    `📘 ${entry.code} — ${entry.title} (${entry.reg}, ${entry.dept})`,
    `Identifiers: ${entry.reg} · ${entry.dept} · ${entry.code} · ${entry.lab ? "Lab Syllabus" : "Syllabus"}`,
    `Source Booklet: ${entry.bookTitle} (Official combined ${entry.reg} syllabus PDF — not a standalone single-subject PDF)`,
    "",
    `Snippet from official ${entry.reg} booklet:`,
    `• ${entry.snippet.slice(0, 420)}${entry.snippet.length > 420 ? "…" : ""}`,
  ];
  return {
    status: "ready" as const,
    answer: lines.join("\n"),
    answerFound: true,
    documentMatched: true,
    sourceLabel: `⬇️ Official ${entry.reg} ${entry.dept} Syllabus Booklet PDF`,
    sourceUrl: safePdf,
    pdfUrl: safePdf,
    source: {
      id: entry.docId,
      title: `${entry.code} - ${entry.title} (in ${entry.bookTitle})`,
      category: "syllabi",
      documentType: entry.lab ? "Lab Syllabus" : "Syllabus",
      department: entry.dept,
      regulation: entry.reg,
      subjectCode: entry.code,
      year: "",
      format: "pdf",
      verificationStatus: "verified_official",
      publicationDate: "",
      pdfUrl: safePdf,
      sourcePage: safeExternalUrl(entry.src),
    },
    assumptions: [
      `${entry.code} under ${entry.reg} is published inside the combined official ${entry.reg} ${entry.dept} scheme & syllabus PDF rather than as a standalone single-subject PDF.`,
    ],
    reason: "combined_booklet_exact_code_match",
    confidence: 0.92,
  };
}

const FEE_BRANCH_ROWS: Array<{ match: RegExp; label: string; catB: string }> = [
  { match: /quantum\s+computing|\bqtc\b/i, label: "Quantum Computing", catB: "Rs. 2,50,000" },
  {
    match: /ai\s*(?:&|and)\s*ds|artificial intelligence\s*(?:&|and)\s*data science|\baids\b/i,
    label: "AI & Data Science",
    catB: "Rs. 2,00,000",
  },
  { match: /ai\s*(?:&|and)\s*ml|aiml|\bcsm\b/i, label: "CSE (AI & ML)", catB: "Rs. 2,00,000" },
  { match: /data science|\bcsd\b/i, label: "CSE (Data Science)", catB: "Rs. 1,75,000" },
  {
    match: /\bcse\b|computer science/i,
    label: "Computer Science & Engineering",
    catB: "Rs. 2,00,000",
  },
  {
    match: /\bartificial intelligence\b|\bai\b/i,
    label: "Artificial Intelligence (AI)",
    catB: "Rs. 2,00,000",
  },
  {
    match: /\bit\b|information technology/i,
    label: "Information Technology",
    catB: "Rs. 1,50,000",
  },
  {
    match: /\bece\b|electronics/i,
    label: "Electronics & Communication Engineering",
    catB: "Rs. 1,50,000",
  },
  {
    match: /\beee\b|electrical/i,
    label: "Electrical & Electronics Engineering",
    catB: "Rs. 75,000",
  },
  { match: /\bmechanical\b|\bmech\b/i, label: "Mechanical Engineering", catB: "Rs. 75,000" },
  { match: /\bchemical\b/i, label: "Chemical Engineering", catB: "Rs. 75,000" },
  { match: /\bcivil\b/i, label: "Civil Engineering", catB: "Rs. 75,000" },
];

export function tryAnswerSpecificFee(query: string): string | null {
  const ql = query.toLowerCase();
  if (!/\b(fee|fees|tuition)\b/.test(ql)) return null;
  if (/\bbba\b/.test(ql)) {
    return "Official BBA Tuition Fee (2026-27, per year):\n• Category-A (Convener Quota): Rs. 21,000\n• Category-B (Management Quota, proposed): Rs. 50,000";
  }
  if (/\bm\.?\s?tech\b/.test(ql)) {
    return "Official M.Tech Tuition Fee (2026-27, per year):\n• All specializations (AI, AI & DS, Robotics & AI, Power Systems & Renewable Energy, Structural Engg., VLSI): Rs. 90,000";
  }
  if (/\b(mba|mca)\b/.test(ql)) {
    return "Official MBA & MCA Tuition Fee (2026-27, per year):\n• Category-A & Category-B (proposed): Rs. 60,000 per year each.";
  }
  const hit = FEE_BRANCH_ROWS.find((r) => r.match.test(ql));
  if (!hit) return null;
  const catBOnly = /category[\s-]*b|management\s+quota/i.test(ql);
  if (catBOnly) {
    return (
      `Official 2026-27 Proposed Category-B (Management Quota) Tuition Fee for B.Tech ${hit.label}: ${hit.catB} per year.\n\n` +
      `• For reference, B.Tech Category-A (Convener Quota, fixed by Govt. of A.P. for 2026-27) is Rs. 1,05,000 per year.\n` +
      `• Source: Official Fee Structure page (rvrjcce.ac.in/xfeestructure.php).`
    );
  }
  return (
    `Official 2026-27 Tuition Fee for B.Tech ${hit.label} (per year):\n` +
    `• Category-A (Convener Quota): Rs. 1,05,000 (fixed by Govt. of A.P. for 2026-27)\n` +
    `• Category-B (Management Quota, proposed): ${hit.catB}`
  );
}

function formatSemCourseBullet(c: SemesterCourseEntry): string {
  const codeLabel = c.code ? c.code : "Uncoded";
  return `- ${codeLabel} — ${c.title}`;
}

function formatSemCourseTable(
  courses: SemesterCourseEntry[],
  cols: { showLtp: boolean; showCredits: boolean } = { showLtp: true, showCredits: true },
): string[] {
  const headers = ["Code", "Subject Title"];
  if (cols.showLtp) headers.push("Periods/Week (L/T/P)");
  if (cols.showCredits) headers.push("Credits");
  const rows = [`| ${headers.join(" | ")} |`, `|${headers.map(() => "---").join("|")}|`];
  for (const c of courses) {
    const codeLabel = c.code ? c.code : "—";
    const safeTitle = c.title.replace(/\|/g, "/");
    const cells = [codeLabel, safeTitle];
    if (cols.showLtp) cells.push(c.ltp ? c.ltp : "—");
    if (cols.showCredits) cells.push(c.credits ? c.credits : "—");
    rows.push(`| ${cells.join(" | ")} |`);
  }
  return rows;
}

function computeSemesterTotals(courses: SemesterCourseEntry[]) {
  let sumL = 0;
  let sumT = 0;
  let sumP = 0;
  let ltpCount = 0;
  const missingLtp: string[] = [];

  let sumCredits = 0;
  let creditsCount = 0;
  let zeroCreditCourses = 0;
  const missingCredits: string[] = [];

  for (const c of courses) {
    const label = c.code || c.title;
    const m = c.ltp?.trim().match(/^(\d+)\/(\d+)\/(\d+)$/);
    if (m?.[1] && m[2] && m[3]) {
      sumL += Number(m[1]);
      sumT += Number(m[2]);
      sumP += Number(m[3]);
      ltpCount++;
    } else {
      missingLtp.push(label);
    }

    const cr = c.credits?.trim();
    if (cr && /^\d+(?:\.\d+)?$/.test(cr)) {
      const val = Number(cr);
      sumCredits += val;
      if (val === 0) zeroCreditCourses++;
      creditsCount++;
    } else {
      missingCredits.push(label);
    }
  }
  return {
    sumL,
    sumT,
    sumP,
    totalPeriods: sumL + sumT + sumP,
    ltpCount,
    missingLtp,
    sumCredits: Math.round(sumCredits * 100) / 100,
    creditsCount,
    zeroCreditCourses,
    missingCredits,
  };
}

function sortSectionCourses(list: SemesterCourseEntry[]): SemesterCourseEntry[] {
  // Preserve official scheme sequence while placing mandatory (MC/MNC) & uncoded courses at the END!
  return list.slice().sort((a, b) => Number(a.isTrailing) - Number(b.isTrailing));
}

export function answerMiniAcademicQuestion(rawQuery: string) {
  const q = rawQuery.toLowerCase().replace(/\s+/g, " ").trim();

  // 1) Dynamic L/T/P tuple parser: e.g. "What does 3/0/2 mean?", "3-1-0", "0/0/4"
  const tupM = q.match(/\b(\d{1,2})\s*[/-]\s*(\d{1,2})\s*[/-]\s*(\d{1,2})\b/);
  if (tupM?.[1] && tupM[2] && tupM[3]) {
    const l = Number(tupM[1]);
    const t = Number(tupM[2]);
    const p = Number(tupM[3]);
    if (l <= 30 && t <= 30 && p <= 30) {
      return {
        status: "ready" as const,
        answer: `${l}/${t}/${p} means ${l} lecture, ${t} tutorial, and ${p} practical period${p === 1 ? "" : "s"} per week.`,
        answerFound: true,
        documentMatched: false,
        reason: "mini_academic_ltp_tuple",
        confidence: 0.99,
      };
    }
  }

  // 2) L/T/P definition
  if (/\bl\s*[/-]\s*t\s*[/-]\s*p\b|\bltp\b|\bl\s+t\s+p\b/.test(q)) {
    return {
      status: "ready" as const,
      answer:
        "- L — Lecture periods per week.\n" +
        "- T — Tutorial periods per week.\n" +
        "- P — Practical periods per week.\n\n" +
        "Example: 3/0/2 means 3 lecture, 0 tutorial, and 2 practical periods per week.",
      answerFound: true,
      documentMatched: false,
      reason: "mini_academic_ltp",
      confidence: 0.99,
    };
  }

  // 3) Difference between theory & laboratory/practical subjects
  if (
    /\btheory\b/.test(q) &&
    /\b(lab|laboratory|practical)\b/.test(q) &&
    /\b(differ|different|difference|vs\.?|versus|compare|between)\b/.test(q)
  ) {
    return {
      status: "ready" as const,
      answer:
        "- Theory subject: Classroom lecture-based course focused on concepts and written exams (typically P = 0 in L/T/P, e.g., 3/0/0).\n" +
        "- Practical (laboratory) subject: Hands-on course involving experiments, coding, design, or workshop sessions (with P > 0, e.g., 0/0/3 or 1/0/2).",
      answerFound: true,
      documentMatched: false,
      reason: "mini_academic_theory_vs_lab",
      confidence: 0.98,
    };
  }

  // 3.5) Lecture, tutorial, and practical periods (individual or comparison)
  if (
    /\b(lecture|tutorial|practical)\b/.test(q) &&
    /\b(difference|differ|different|vs\.?|versus|compare|between)\b/.test(q)
  ) {
    if (/\blecture\b/.test(q) && /\btutorial\b/.test(q) && !/\bpractical\b/.test(q)) {
      return {
        status: "ready" as const,
        answer:
          "- Lecture (L): Regular classroom teaching of theory concepts.\n" +
          "- Tutorial (T): Guided problem-solving, exercises, and doubt-clearing sessions reinforcing lecture topics.",
        answerFound: true,
        documentMatched: false,
        reason: "mini_academic_lecture_vs_tutorial",
        confidence: 0.98,
      };
    }
    return {
      status: "ready" as const,
      answer:
        "- Lecture (L): Classroom teaching of theory concepts.\n" +
        "- Tutorial (T): Guided problem-solving and doubt-clearing sessions.\n" +
        "- Practical (P): Hands-on laboratory, coding, workshop, or drawing sessions.",
      answerFound: true,
      documentMatched: false,
      reason: "mini_academic_period_types",
      confidence: 0.98,
    };
  }
  if (/\blecture(?:\s+(?:period|hour))?\b/.test(q) && !/\b(tutorial|practical)\b/.test(q)) {
    return {
      status: "ready" as const,
      answer:
        "A lecture period (L) is a scheduled classroom session per week dedicated to teaching theory concepts.",
      answerFound: true,
      documentMatched: false,
      reason: "mini_academic_lecture",
      confidence: 0.98,
    };
  }
  if (/\btutorial(?:\s+(?:period|hour))?\b/.test(q) && !/\b(lecture|practical)\b/.test(q)) {
    return {
      status: "ready" as const,
      answer:
        "A tutorial period (T) is a scheduled guided problem-solving, exercise, and doubt-clearing session that reinforces lecture topics.",
      answerFound: true,
      documentMatched: false,
      reason: "mini_academic_tutorial",
      confidence: 0.98,
    };
  }
  if (/\bpractical\s+(?:period|hour)\b/.test(q) && !/\b(lecture|tutorial)\b/.test(q)) {
    return {
      status: "ready" as const,
      answer:
        "A practical period (P) is a scheduled hands-on laboratory, coding, workshop, or design session per week.",
      answerFound: true,
      documentMatched: false,
      reason: "mini_academic_practical",
      confidence: 0.98,
    };
  }

  // 4) SEC
  if (/\b(sec|skill\s+enhancement\s+course)\b/.test(q)) {
    return {
      status: "ready" as const,
      answer:
        "SEC — Skill Enhancement Course.\n" +
        "An official practical/application-oriented course focused on hands-on technical skills, tools, and industry readiness.",
      answerFound: true,
      documentMatched: false,
      reason: "mini_academic_sec",
      confidence: 0.98,
    };
  }

  // 5) MC / MNC
  if (/\b(mc|mnc|mandatory\s+course)\b/.test(q)) {
    return {
      status: "ready" as const,
      answer:
        "MC — Mandatory Course (MNC = Mandatory Non-Credit Course).\n" +
        "A required 0-credit course (for example, Constitution of India or Environmental Science) that students must complete alongside regular subjects.",
      answerFound: true,
      documentMatched: false,
      reason: "mini_academic_mc",
      confidence: 0.98,
    };
  }

  // 6) Credits / credit hour
  if (/\bcredit\s+hours?\b/.test(q)) {
    return {
      status: "ready" as const,
      answer:
        "A credit hour represents the weekly instructional weight of a course (lecture, tutorial, or practical hours) used to calculate credits for SGPA and CGPA.",
      answerFound: true,
      documentMatched: false,
      reason: "mini_academic_credits",
      confidence: 0.98,
    };
  }
  if (/\bcredits?\b/.test(q)) {
    return {
      status: "ready" as const,
      answer:
        "Credits measure the academic weight of a course based on its weekly teaching/practical hours.\n" +
        "They are used to compute SGPA and CGPA; mandatory courses (MC) carry 0 credits.",
      answerFound: true,
      documentMatched: false,
      reason: "mini_academic_credits",
      confidence: 0.98,
    };
  }

  // 7) Theory subject vs Practical / Lab subject
  if (/\btheory\s+(?:subject|course)\b/.test(q)) {
    return {
      status: "ready" as const,
      answer:
        "A theory subject is a lecture-based classroom course focused on concepts, derivations, and written examinations (typically P = 0 in L/T/P, e.g., 3/0/0).",
      answerFound: true,
      documentMatched: false,
      reason: "mini_academic_theory",
      confidence: 0.98,
    };
  }
  if (/\b(practical|lab|laboratory)\s+(?:subject|course)\b/.test(q)) {
    return {
      status: "ready" as const,
      answer:
        "A practical (laboratory) subject is a hands-on course involving experiments, coding, design, or workshop sessions (with P > 0 in L/T/P, e.g., 0/0/3 or 1/0/2).",
      answerFound: true,
      documentMatched: false,
      reason: "mini_academic_practical",
      confidence: 0.98,
    };
  }

  // 8) RVRJC Scheme category abbreviations
  const catDefs: Array<[RegExp, string]> = [
    [/\bbsc?\b/, "BS / BSC — Basic Sciences (Mathematics, Physics, Chemistry, Statistics)."],
    [
      /\besc?\b/,
      "ES / ESC — Engineering Sciences (foundational engineering & programming courses).",
    ],
    [
      /\bhsc?\b/,
      "HS / HSC — Humanities and Social Sciences (English, UHV, Design Thinking, Management).",
    ],
    [/\bpc\b/, "PC — Professional Core (compulsory branch-specific subjects and core labs)."],
    [
      /\bpe\b/,
      "PE — Professional Elective (branch-specific elective subjects chosen from a pool).",
    ],
    [/\boe\b/, "OE — Open Elective (interdisciplinary electives offered by other departments)."],
    [/\b(pr|pj)\b/, "PR / PJ — Project / Internship / Term Paper / Dissertation."],
    [/\bsc\b/, "SC — Skill Oriented Course (R20 practical skill course)."],
    [
      /\bmoocs?\b/,
      "MOOCs — Massive Open Online Courses (approved self-study online electives such as SWAYAM/NPTEL).",
    ],
  ];
  for (const [rx, def] of catDefs) {
    if (rx.test(q)) {
      return {
        status: "ready" as const,
        answer: def,
        answerFound: true,
        documentMatched: false,
        reason: "mini_academic_category",
        confidence: 0.96,
      };
    }
  }

  return {
    status: "ready" as const,
    answer:
      "- L — Lecture periods per week.\n" +
      "- T — Tutorial periods per week.\n" +
      "- P — Practical periods per week.",
    answerFound: true,
    documentMatched: false,
    reason: "mini_academic_ltp",
    confidence: 0.85,
  };
}

export function detectSemesterBranch(query: string): { branch: string; multiple: string[] } {
  // Mask common English pronouns ("give me", "show me", "tell me", "get me", "find me") before branch matching!
  let masked = query.replace(/\b(give|show|tell|get|find|send|fetch|list|bring)\s+me\b/gi, "$1 __");
  const matched: string[] = [];
  const checks: Array<[string, RegExp]> = [
    ["CSBS", /\bcsbs\b|computer science (?:and|&) business(?: systems)?/i],
    ["CSD", /\bcsd\b|cse\s*\(\s*data science\s*\)/i],
    [
      "CSM",
      /\bcsm\b|\baiml\b|ai\s*(?:and|&)\s*ml\b|artificial intelligence (?:and|&) machine learning/i,
    ],
    ["CSO", /\bcso\b|cse\s*\(\s*iot\s*\)|internet of things/i],
    ["AIDS", /\baids\b|\bai\s*(?:and|&)\s*ds\b|artificial intelligence (?:and|&) data science/i],
    ["QTC", /\bqtc\b|quantum computing/i],
    ["CSE", /\bcse\b|computer science(?: (?:and|&) engineering)?/i],
    ["CHEMICAL", /\bchemical\b|\bchem\b|\bche\b/i],
    ["ECE", /\bece\b|electronics (?:and|&) communication/i],
    ["EEE", /\beee\b|electrical (?:and|&) electronics/i],
    ["MCA", /\bmca\b|computer applications/i],
    ["MBA", /\bmba\b/i],
    ["BBA", /\bbba\b/i],
    [
      "ME",
      /\bmech(?:anical)?\b|\b(?:r\s*-?\s*\d{2}\s+)me\b|\b(?:for|in|of|branch|dept|department)\s+me\b|\bme\b(?=\s+(?:sem|semester|semister|branch|dept|department|[1-4]-[12]|\d(?:st|nd|rd|th)?\s+(?:sem|semester|year)))/i,
    ],
    [
      "CE",
      /\bcivil\b|\b(?:r\s*-?\s*\d{2}\s+)ce\b|\b(?:for|in|of|branch|dept|department)\s+ce\b|\bce\b(?=\s+(?:sem|semester|semister|branch|dept|department|[1-4]-[12]|\d(?:st|nd|rd|th)?\s+(?:sem|semester|year)))/i,
    ],
    [
      "IT",
      /\binformation technology\b|\b(?:r\s*-?\s*\d{2}\s+)it\b|\b(?:for|in|of|branch|dept|department)\s+it\b|\bit\b(?=\s+(?:sem|semester|semister|branch|dept|department|[1-4]-[12]|\d(?:st|nd|rd|th)?\s+(?:sem|semester|year)))/i,
    ],
    [
      "AI",
      /\bartificial intelligence\b|\b(?:r\s*-?\s*\d{2}\s+)ai\b|\b(?:for|in|of|branch|dept|department)\s+ai\b|\bai\b(?=\s+(?:sem|semester|semister|branch|dept|department|[1-4]-[12]|\d(?:st|nd|rd|th)?\s+(?:sem|semester|year)))/i,
    ],
  ];
  for (const [dept, rx] of checks) {
    if (rx.test(masked)) {
      matched.push(dept);
      masked = masked.replace(new RegExp(rx.source, "gi"), " ");
    }
  }
  // Safe official alias: RVRJC uses branch=cs for CSE (no standalone "CS" branch exists!)
  if (matched.length === 0 && /\bcs\b/i.test(masked) && !/\bcs\s*\d{3}\b/i.test(masked)) {
    matched.push("CSE");
  }
  if (matched.length === 0) {
    const std = detectBranch(masked);
    if (std && std !== "INSTITUTIONAL") matched.push(std);
  }
  return { branch: matched.length === 1 ? matched[0]! : "", multiple: matched };
}

export function answerSemesterCatalogue(
  intent: ParsedIntent,
  reg: string,
  branch: string,
  multipleBranches: string[],
  explicitProg: string,
  allEntries: SemesterCourseEntry[],
  opts: {
    scopeOverride?: "labs" | "both" | "theory_only" | "subjects";
    note?: string;
    constraints?: OutputConstraints | undefined;
  } = {},
) {
  const sem = intent.semesterNumber;
  const constraints = opts.constraints ?? intent.outputConstraints;
  const exclLtp = Boolean(constraints?.excludedFields.includes("ltp"));
  const exclCredits = Boolean(constraints?.excludedFields.includes("credits"));
  const exclTheory = Boolean(constraints?.excludedFields.includes("theory"));
  const exclLabs = Boolean(constraints?.excludedFields.includes("labs"));
  const wantsTotalLtp = Boolean(constraints?.requestedFields.includes("total_ltp"));
  const wantsTotalCredits = Boolean(constraints?.requestedFields.includes("total_credits"));
  const isShort = constraints?.verbosity === "short";
  // Final Repair.6 Feature 1: "without credits" also hides unrequested L/T/P unless explicitly requested!
  const hideUnrequestedLtp = exclCredits && !constraints?.requestedFields.includes("ltp");
  const showLtp = !exclLtp && !hideUnrequestedLtp;
  const showCredits = !exclCredits;

  let scope = opts.scopeOverride ?? intent.semesterScope ?? "both";
  if (exclTheory && !exclLabs && scope === "both") scope = "labs";
  if (exclLabs && !exclTheory && scope === "both") scope = "theory_only";
  const showTable = true;

  if (multipleBranches.length >= 2) {
    return {
      status: "clarification_needed" as const,
      clarification: `Multiple departments mentioned (${multipleBranches.join(", ")}). Please specify one department at a time.`,
      answer: `Please ask for one department at a time (${multipleBranches.join(", ")}).`,
      answerFound: false,
      documentMatched: false,
      reason: "semester_catalogue_multiple_branches",
      confidence: 0,
    };
  }

  if (intent.invalidSemesterNumber !== undefined) {
    const availForCombo = Array.from(
      new Set(
        allEntries
          .filter((e) => (!reg || e.reg === reg) && (!branch || e.dept === branch))
          .map((e) => e.sem),
      ),
    ).sort((a, b) => a - b);
    const hint =
      availForCombo.length > 0
        ? ` Available verified semesters: ${availForCombo.join(", ")}.`
        : " Standard programmes use Semesters 1 to 8.";
    return {
      status: "no_matching_document" as const,
      answer: `Semester ${intent.invalidSemesterNumber} is not a valid or supported semester${reg || branch ? ` for ${[reg, branch].filter(Boolean).join(" ")}` : ""}.${hint}`,
      answerFound: false,
      documentMatched: false,
      reason: "semester_catalogue_unsupported_semester",
      confidence: 0,
    };
  }

  // Ask ONLY for the missing required parameter(s)!
  const missing: string[] = [];
  if (!reg) missing.push("regulation (e.g. R26, R24, R20, or R25 PG)");
  if (!branch)
    missing.push(
      "department (e.g. CSE, ECE, EEE, IT, ME, CE, CSBS, CSD, CSM, CSO, AI, AIDS, Chemical, QTC, MBA, MCA)",
    );
  if (sem === undefined) missing.push("semester (e.g. 1st to 8th sem, or 2-2 / 3-1 / 4-1)");
  if (missing.length > 0) {
    return {
      status: "clarification_needed" as const,
      clarification: `Please specify the ${missing.join(" and ")}.`,
      answer: `Please specify the ${missing.join(" and ")}.`,
      answerFound: false,
      documentMatched: false,
      reason: "semester_catalogue_missing_identifier",
      confidence: 0,
    };
  }

  // Resolve programme strictly without mixing UG and PG!
  const regEntries = allEntries.filter((e) => e.reg === reg && e.dept === branch);
  let targetProg = explicitProg;
  if (!targetProg) {
    if (branch === "MBA") targetProg = "MBA";
    else if (branch === "MCA") targetProg = "MCA";
    else {
      const progsForCombo = Array.from(new Set(regEntries.map((e) => e.prog)));
      if (progsForCombo.length === 1) targetProg = progsForCombo[0]!;
      else if (progsForCombo.includes("BTECH")) targetProg = "BTECH";
      else if (progsForCombo.length > 1) {
        return {
          status: "clarification_needed" as const,
          clarification: `Multiple programmes exist for ${reg} ${branch} (${progsForCombo.join(", ")}). Please specify one.`,
          answer: `Multiple programmes exist for ${reg} ${branch} (${progsForCombo.join(", ")}). Please specify one.`,
          answerFound: false,
          documentMatched: false,
          reason: "semester_catalogue_multiple_programmes",
          confidence: 0,
        };
      } else {
        targetProg = reg === "R25" ? "MTECH" : "BTECH";
      }
    }
  }

  const deptProgEntries = regEntries.filter((e) => e.prog === targetProg);
  const availSems = Array.from(new Set(deptProgEntries.map((e) => e.sem))).sort((a, b) => a - b);
  const semCourses = deptProgEntries.filter((e) => e.sem === sem);

  const progLabel =
    targetProg === "MTECH" ? "M.Tech " : targetProg === "MBA" || targetProg === "MCA" ? "" : "";
  const headerLabel = `${reg} — ${progLabel}${branch} — Semester ${sem}`;

  if (semCourses.length === 0) {
    let hint = "";
    if (deptProgEntries.length === 0) {
      const availRegs = Array.from(
        new Set(
          allEntries
            .filter((e) => e.dept === branch)
            .map((e) => `${e.reg}${e.prog === "MTECH" ? " (M.Tech)" : ""}`),
        ),
      )
        .sort()
        .reverse();
      if (reg === "R25" && explicitProg === "BTECH") {
        hint =
          " R25 is published for PG programmes (M.Tech, MCA, MBA); B.Tech uses R26, R24, or R20.";
      } else if (availRegs.length > 0) {
        hint = ` Verified official semester catalogues for ${branch} are available for: ${availRegs.join(", ")}.`;
      }
    } else if (availSems.length > 0) {
      hint = ` Available verified semesters for ${reg} ${progLabel}${branch}: ${availSems.join(", ")}.`;
    }
    return {
      status: "no_matching_document" as const,
      answer: `Verified ${reg} ${progLabel}${branch} Semester ${sem} catalogue information is currently unavailable.${hint}`,
      answerFound: false,
      documentMatched: false,
      reason: "semester_catalogue_unavailable",
      confidence: 0,
    };
  }

  // Exactly TWO headings: Theory Subjects & Laboratories (grounded in official L/T/P & category).
  // Mandatory (MC/MNC) & uncoded courses are placed at the END of their respective section.
  const theory = sortSectionCourses(semCourses.filter((c) => c.section === "theory"));
  const labs = sortSectionCourses(semCourses.filter((c) => c.section === "lab"));
  const srcPage =
    safeExternalUrl(semCourses[0]?.sourcePage) || "https://rvrjcce.ac.in/xacademicregulations.php";

  const renderSection = (heading: string, list: SemesterCourseEntry[]) => {
    lines.push(heading);
    if (showTable) lines.push(...formatSemCourseTable(list, { showLtp, showCredits }));
    else for (const c of list) lines.push(formatSemCourseBullet(c));
  };

  const lines: string[] = [headerLabel, ...(opts.note ? [opts.note] : []), ""];

  // Computed Semester Totals (total_ltp / total_credits) derived strictly from official scheme rows
  if (wantsTotalLtp || wantsTotalCredits) {
    const scopeCourses =
      scope === "labs" ? labs : scope === "theory_only" ? theory : [...theory, ...labs];
    const totals = computeSemesterTotals(scopeCourses);
    if (wantsTotalLtp) {
      lines.push("Total Weekly Periods (L/T/P):");
      lines.push(`- Lecture (L): ${totals.sumL}`);
      lines.push(`- Tutorial (T): ${totals.sumT}`);
      lines.push(`- Practical (P): ${totals.sumP}`);
      lines.push(
        `- Total Periods/Week: ${totals.totalPeriods} (across ${totals.ltpCount} course${totals.ltpCount === 1 ? "" : "s"} with listed L/T/P)`,
      );
      if (totals.missingLtp.length > 0) {
        lines.push(
          `Note: ${totals.missingLtp.length} course(s) omit L/T/P in the official scheme table (${totals.missingLtp.join(", ")}).`,
        );
      }
      lines.push("");
    }
    if (wantsTotalCredits) {
      lines.push("Total Semester Credit Load:");
      lines.push(
        `- Total Credits: ${totals.sumCredits} (across ${totals.creditsCount} course${totals.creditsCount === 1 ? "" : "s"}${totals.zeroCreditCourses > 0 ? `, including ${totals.zeroCreditCourses} mandatory 0-credit course(s)` : ""})`,
      );
      if (totals.missingCredits.length > 0) {
        lines.push(
          `Note: ${totals.missingCredits.length} course(s) omit credits in the official scheme table (${totals.missingCredits.join(", ")}).`,
        );
      }
      lines.push("");
    }
    if (isShort) {
      return {
        status: "ready" as const,
        answer: lines.join("\n").trim(),
        answerFound: true,
        documentMatched: true,
        sourceLabel: `Official ${reg} ${progLabel}${branch} Scheme & Syllabus`,
        sourceUrl: srcPage,
        source: {
          id: `SEM-${reg}-${targetProg}-${branch}-S${sem}`,
          title: `${headerLabel} Official Scheme`,
          category: "curriculum",
          documentType: "Semester Scheme",
          department: branch,
          regulation: reg,
          subjectCode: "",
          year: "",
          format: "html",
          verificationStatus: "verified_official",
          publicationDate: "",
          pdfUrl: "",
          sourcePage: srcPage,
        },
        reason:
          wantsTotalLtp && wantsTotalCredits
            ? "semester_totals_ltp_and_credits"
            : wantsTotalLtp
              ? "semester_total_ltp"
              : "semester_total_credits",
        confidence: 0.99,
      };
    }
  }

  if (scope === "labs") {
    if (labs.length === 0) {
      return {
        status: "no_matching_document" as const,
        answer: `Verified ${reg} ${progLabel}${branch} Semester ${sem} laboratory information is currently unavailable.`,
        answerFound: false,
        documentMatched: false,
        sourceLabel: `Official ${reg} ${branch} Scheme & Syllabus`,
        sourceUrl: srcPage,
        reason: "semester_catalogue_labs_unavailable",
        confidence: 0.9,
      };
    }
    renderSection("Laboratories", labs);
  } else if (scope === "theory_only") {
    if (theory.length === 0) {
      return {
        status: "no_matching_document" as const,
        answer: `Verified ${reg} ${progLabel}${branch} Semester ${sem} theory subject information is currently unavailable.`,
        answerFound: false,
        documentMatched: false,
        sourceLabel: `Official ${reg} ${branch} Scheme & Syllabus`,
        sourceUrl: srcPage,
        reason: "semester_catalogue_theory_unavailable",
        confidence: 0.9,
      };
    }
    renderSection("Theory Subjects", theory);
  } else {
    // Default ("both" / "subjects"): ALWAYS strictly Theory Subjects + Laboratories tables (no extra headings!)
    if (theory.length > 0) {
      renderSection("Theory Subjects", theory);
      lines.push("");
    }
    if (labs.length > 0) {
      renderSection("Laboratories", labs);
    } else {
      lines.push("Laboratories");
      lines.push(
        `Verified ${reg} ${progLabel}${branch} Semester ${sem} laboratory information is currently unavailable.`,
      );
    }
  }

  return {
    status: "ready" as const,
    answer: lines.join("\n").trim(),
    answerFound: true,
    documentMatched: true,
    sourceLabel: `Official ${reg} ${progLabel}${branch} Scheme & Syllabus`,
    sourceUrl: srcPage,
    source: {
      id: `SEM-${reg}-${targetProg}-${branch}-S${sem}`,
      title: `${headerLabel} Official Scheme`,
      category: "curriculum",
      documentType: "Semester Scheme",
      department: branch,
      regulation: reg,
      subjectCode: "",
      year: "",
      format: "html",
      verificationStatus: "verified_official",
      publicationDate: "",
      pdfUrl: "",
      sourcePage: srcPage,
    },
    ...(opts.note ? { assumptions: [opts.note] } : {}),
    reason:
      wantsTotalLtp && wantsTotalCredits
        ? "semester_totals_ltp_and_credits"
        : wantsTotalLtp
          ? "semester_total_ltp"
          : wantsTotalCredits
            ? "semester_total_credits"
            : "semester_catalogue_matched",
    confidence: 0.99,
  };
}

function progDisplayName(prog: string): string {
  if (prog === "BTECH") return "B.Tech";
  if (prog === "MTECH") return "M.Tech";
  return prog || "B.Tech";
}

function formatLtpExplanation(ltp: string): string {
  const m = ltp.match(/^(\d+)\/(\d+)\/(\d+)$/);
  if (!m?.[1] || !m?.[2] || !m?.[3]) return ltp ? ltp : "Unavailable in the official scheme table";
  const l = Number(m[1]);
  const t = Number(m[2]);
  const p = Number(m[3]);
  return `${ltp} (${l} lecture, ${t} tutorial, and ${p} practical period${p === 1 ? "" : "s"} per week)`;
}

function expandCodeMatches(code: string, targetKey: string): boolean {
  const clean = code.toUpperCase().replace(/\s+/g, "");
  if (clean.replace(/[\s\-_./]+/g, "") === targetKey) return true;
  if (!clean.includes("/")) return false;
  const m = clean.match(/^([A-Z/]+?)(\d{2,3}[A-Z]?)$/);
  if (!m?.[1] || !m[2]) return false;
  return m[1].split("/").some((p) => `${p}${m[2]}` === targetKey);
}

export type IndividualSubjectInput = {
  reg: string;
  codeKey: string;
  codeRaw: string;
  branch: string;
  prog: string;
  intent: ParsedIntent;
  isLabRequest: boolean;
  isTheoryRequest: boolean;
  stdMatches: StructuredSyllabus[];
  combMatches: CombinedSubjectEntry[];
  semMatches: SemesterCourseEntry[];
  resolvedUnitLabel?: string;
  excludeUnits?: string[];
  assumptionNote?: string;
  resolvedFromListNote?: string;
  opts?: SyllabusAnswerOptions;
};

export function answerIndividualSubject(input: IndividualSubjectInput) {
  const { reg, codeKey, codeRaw, branch, prog, intent, isLabRequest, isTheoryRequest } = input;
  const field = intent.subjectField ?? "full_info";
  const section = intent.syllabusSection ?? "overview";
  const constraints = intent.outputConstraints;
  const wantsUnitsAndOutcomes = Boolean(
    constraints?.requestedFields.includes("units") &&
    constraints?.requestedFields.includes("outcomes"),
  );
  const onlyMetadataNoPdf = Boolean(
    !intent.wantsPdf &&
    (field === "credits" ||
      field === "periods" ||
      field === "credits_and_periods" ||
      field === "semester" ||
      field === "branch" ||
      field === "title"),
  );
  const isContentQuery =
    wantsUnitsAndOutcomes ||
    Boolean(intent.unitFollowupMode) ||
    Boolean(input.resolvedUnitLabel) ||
    Boolean(intent.unitNumber) ||
    (section !== "overview" && section !== "unit_headings");

  // 1) Filter strictly by lab/theory and explicit/inherited branch & programme (never cross-substitute!)
  let semCands = input.semMatches.filter((e) => !prog || e.prog === prog);
  let stdCands = input.stdMatches.slice();
  let combCands = input.combMatches.slice();

  if (isLabRequest) {
    semCands = semCands.filter((e) => e.section === "lab");
    stdCands = stdCands.filter((s) => s.lab);
    combCands = combCands.filter((c) => c.lab);
  } else if (isTheoryRequest) {
    semCands = semCands.filter((e) => e.section === "theory");
    stdCands = stdCands.filter((s) => !s.lab);
    combCands = combCands.filter((c) => !c.lab);
  }

  // If user requested lab (or theory) and NO matching doc exists at all, return null so strict refusal fires!
  if (
    (isLabRequest || isTheoryRequest) &&
    semCands.length === 0 &&
    stdCands.length === 0 &&
    combCands.length === 0
  ) {
    return null;
  }

  // Nothing found in any dataset -> return null so caller handles duplicate stubs / strict not-found
  if (semCands.length === 0 && stdCands.length === 0 && combCands.length === 0) {
    return null;
  }

  if (branch) {
    const semB = semCands.filter((e) => e.dept === branch);
    if (semB.length > 0) semCands = semB;
    const stdB = stdCands.filter((s) => s.dept === branch);
    if (stdB.length > 0) stdCands = stdB;
    else if (semB.length > 0 && semB[0]?.pdfUrl) {
      // Handle shared PDF URL (e.g., R24 CSD MC2 sharing AI's branch=cd PDF) strictly when URL matches!
      const sharedUrl = semB[0].pdfUrl;
      const stdShared = stdCands.filter((s) => s.url === sharedUrl);
      if (stdShared.length > 0) stdCands = stdShared;
    }
    const combB = combCands.filter((c) => c.dept === branch);
    if (combB.length > 0) combCands = combB;
  }

  // Prefer exact code matches over slash-shared aliases in semCands
  semCands.sort(
    (a, b) =>
      Number(a.code.includes("/")) - Number(b.code.includes("/")) ||
      Number(!expandCodeMatches(a.code, codeKey)) - Number(!expandCodeMatches(b.code, codeKey)),
  );
  combCands.sort(
    (a, b) => Number(b.has_units) - Number(a.has_units) || (a.dept === "CSE" ? -1 : 1),
  );

  const notes: string[] = [];
  if (input.resolvedFromListNote) notes.push(input.resolvedFromListNote);
  if (input.assumptionNote) notes.push(input.assumptionNote);

  const uniqueSemDepts = Array.from(new Set(semCands.map((e) => `${e.prog}:${e.dept}:${e.sem}`)));

  // 2) Handle shared codes across multiple departments (e.g., R24 MC2 in 12 depts across Sem 3 & Sem 4!)
  if (!branch && semCands.length > 1 && uniqueSemDepts.length > 1) {
    const distinctTitles = Array.from(new Set(semCands.map((e) => e.title.trim())));
    const distinctLtp = Array.from(new Set(semCands.map((e) => e.ltp.trim())));
    const distinctCred = Array.from(new Set(semCands.map((e) => e.credits.trim())));
    const codeLabel = semCands[0]?.code || codeRaw;
    const placements = semCands.map(
      (e) => `${progDisplayName(e.prog)} ${e.dept} — Semester ${e.sem}`,
    );

    if (field === "semester" || field === "branch") {
      const lines = [
        `${codeLabel} — ${distinctTitles.length === 1 ? distinctTitles[0] : "Shared Course"} (${reg})`,
        ...(notes.length > 0 ? notes : []),
        "",
        `${reg} ${codeLabel} is offered in multiple departments/semesters:`,
        ...placements.map((p) => `- ${p}`),
      ];
      return {
        status: "ready" as const,
        answer: lines.join("\n"),
        answerFound: true,
        documentMatched: true,
        sourceLabel: "Official Academic Regulations & Scheme",
        sourceUrl:
          safeExternalUrl(semCands[0]?.sourcePage) ||
          "https://rvrjcce.ac.in/xacademicregulations.php",
        ...(notes.length > 0 ? { assumptions: notes } : {}),
        reason: `subject_${field}_multi_department`,
        confidence: 0.96,
      };
    }

    if (
      (field === "credits" || field === "periods" || field === "title") &&
      distinctTitles.length === 1
    ) {
      if (field === "credits" && distinctCred.length === 1) {
        const credVal = distinctCred[0] || "Unavailable in the official scheme table";
        return {
          status: "ready" as const,
          answer: [
            `${codeLabel} — ${distinctTitles[0]} (${reg})`,
            ...(notes.length > 0 ? notes : []),
            "",
            `Credits: ${credVal}`,
            `Offered in: ${semCands.map((e) => `${e.dept} (Sem ${e.sem})`).join(", ")}`,
          ].join("\n"),
          answerFound: true,
          documentMatched: true,
          sourceLabel: "Official Academic Regulations & Scheme",
          sourceUrl:
            safeExternalUrl(semCands[0]?.sourcePage) ||
            "https://rvrjcce.ac.in/xacademicregulations.php",
          ...(notes.length > 0 ? { assumptions: notes } : {}),
          reason: "subject_credits_matched",
          confidence: 0.96,
        };
      }
      if (field === "periods" && distinctLtp.length === 1) {
        return {
          status: "ready" as const,
          answer: [
            `${codeLabel} — ${distinctTitles[0]} (${reg})`,
            ...(notes.length > 0 ? notes : []),
            "",
            `Periods/Week (L/T/P): ${formatLtpExplanation(distinctLtp[0] ?? "")}`,
            `Offered in: ${semCands.map((e) => `${e.dept} (Sem ${e.sem})`).join(", ")}`,
          ].join("\n"),
          answerFound: true,
          documentMatched: true,
          sourceLabel: "Official Academic Regulations & Scheme",
          sourceUrl:
            safeExternalUrl(semCands[0]?.sourcePage) ||
            "https://rvrjcce.ac.in/xacademicregulations.php",
          ...(notes.length > 0 ? { assumptions: notes } : {}),
          reason: "subject_periods_matched",
          confidence: 0.96,
        };
      }
      if (field === "title") {
        return {
          status: "ready" as const,
          answer: [
            `${codeLabel} — ${distinctTitles[0]} (${reg})`,
            ...(notes.length > 0 ? notes : []),
            `Offered in: ${semCands.map((e) => `${e.dept} (Sem ${e.sem})`).join(", ")}`,
          ].join("\n"),
          answerFound: true,
          documentMatched: true,
          sourceLabel: "Official Academic Regulations & Scheme",
          sourceUrl:
            safeExternalUrl(semCands[0]?.sourcePage) ||
            "https://rvrjcce.ac.in/xacademicregulations.php",
          ...(notes.length > 0 ? { assumptions: notes } : {}),
          reason: "subject_title_matched",
          confidence: 0.96,
        };
      }
    }

    // If user wants PDF or unit content AND multiple branches exist with different semester placements,
    // check first whether ALL structured docs share 100% identical units (e.g. R24 MC1 / MC2 across 11 depts).
    // If content differs (or PDF was explicitly asked with different PDFs), clarify branch!
    const distinctUrls = new Set(semCands.map((e) => e.pdfUrl).filter(Boolean));
    const allUnitsIdentical =
      stdCands.length >= 2 &&
      stdCands.every((c) => c.units.length > 0) &&
      new Set(
        stdCands.map((c) =>
          JSON.stringify(
            c.units.map((u) => `${u.unit}:${u.topics.replace(/\s+/g, "").toLowerCase()}`),
          ),
        ),
      ).size === 1;
    if (allUnitsIdentical && field !== "pdf") {
      notes.push(
        `Identical syllabus content across ${semCands.length} departments under ${reg}: ${semCands.map((e) => `${e.dept} (Sem ${e.sem})`).join(", ")}. Specify your department if you need your branch-specific PDF link.`,
      );
    } else if (
      distinctUrls.size > 1 &&
      (field === "pdf" || isContentQuery || field === "full_info" || field === "summary")
    ) {
      const optsList = semCands.map((e) => `${e.dept} (Sem ${e.sem})`).join(", ");
      return {
        status: "clarification_needed" as const,
        clarification: `${reg} ${codeLabel} appears in multiple departments with different semester placements: ${optsList}. Please specify your department (e.g. "${reg} CSE ${codeLabel}").`,
        answer: `${reg} ${codeLabel} (${distinctTitles.length === 1 ? distinctTitles[0] : "multiple titles"}) appears in multiple departments:\n\n${placements.map((p) => `- ${p}`).join("\n")}\n\nPlease specify your department so I return the exact PDF and semester details.`,
        answerFound: false,
        documentMatched: false,
        reason: "subject_multiple_departments_clarification",
        confidence: 0,
      };
    }
  }

  // Repair.7 Phase 4 CRITICAL IDENTITY GUARD: if multiple standalone syllabi match the same
  // reg + code (even within one dept, e.g. R20 OL1, R20 OL2, R20 CE315-NCOL1 vs CE315-CDOL1)
  // with DIFFERENT course titles, NEVER silently guess one!
  if (stdCands.length >= 2) {
    const cleanStdTitle = (t: string) =>
      t
        .replace(/^[A-Z0-9/-]+\s*[-–:]\s*/i, "")
        .replace(/\s+Syllabus\s*\([^)]*\)\s*$/i, "")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
    const distinctStdTitles = new Set(stdCands.map((s) => cleanStdTitle(s.title)));
    if (distinctStdTitles.size >= 2) {
      const list = stdCands
        .slice(0, 12)
        .map((s) => `- ${s.dept}: ${s.title}`)
        .join("\n");
      return {
        status: "clarification_needed" as const,
        clarification: `Multiple different ${reg} courses share code ${codeRaw}. Please specify your department or exact subject title:\n${list}`,
        answer: `Multiple different ${reg} courses share code ${codeRaw}:\n\n${list}\n\nPlease specify your department or exact subject title so I return the correct official syllabus.`,
        answerFound: false,
        documentMatched: false,
        reason: "multiple_subjects_share_code_clarification",
        confidence: 0,
      };
    }
  }

  // 3) Resolve single best authoritative records (same reg + code + dept)
  const chosenStd = stdCands[0];
  const chosenComb = combCands[0];
  const chosenSem = semCands.find((e) => chosenStd && e.dept === chosenStd.dept) ?? semCands[0];

  const effCode = chosenStd?.code || chosenSem?.code || chosenComb?.code || codeRaw;
  const effDept = chosenSem?.dept || chosenStd?.dept || chosenComb?.dept || branch;
  const effProg = chosenSem?.prog || (reg === "R25" ? "MTECH" : "BTECH");
  const effSem = chosenSem ? String(chosenSem.sem) : chosenStd?.sem || "";
  const effTitleRaw =
    chosenSem?.title ||
    (chosenStd
      ? chosenStd.title
          .replace(/^[A-Z0-9/]+\s*-\s*/i, "")
          .replace(/\s+Syllabus\s*\([^)]*\)\s*$/i, "")
      : chosenComb?.title || effCode);
  const effIsLab = chosenSem
    ? chosenSem.section === "lab"
    : Boolean(chosenStd?.lab ?? chosenComb?.lab);
  const effDocType = effIsLab ? "Lab Syllabus" : "Syllabus";
  const effLtp = chosenSem?.ltp || chosenStd?.ltpc || "";
  const effCredits = chosenSem?.credits || chosenStd?.credits || "";
  const effPdfUrl = safeExternalUrl(
    chosenStd?.url || chosenComb?.url || (chosenSem?.hasPdf ? chosenSem.pdfUrl : ""),
  );
  const effSrcPage = safeExternalUrl(chosenStd?.src || chosenSem?.sourcePage || chosenComb?.src);

  const sourceObj = {
    id:
      chosenStd?.id ||
      chosenComb?.docId ||
      `SEM-${reg}-${effProg}-${effDept}-S${effSem}-${effCode.replace(/[^A-Z0-9]/gi, "")}`,
    title:
      chosenStd?.title ||
      `${effCode} — ${effTitleRaw} (${reg}, ${effDept}${effSem ? `, Semester ${effSem}` : ""})`,
    category: effPdfUrl ? "syllabi" : "curriculum",
    documentType: effPdfUrl ? effDocType : "Semester Scheme",
    department: effDept,
    regulation: reg,
    subjectCode: effCode,
    year: "",
    format: effPdfUrl ? "pdf" : "html",
    verificationStatus: "verified_official",
    publicationDate: "",
    pdfUrl: effPdfUrl,
    sourcePage: effSrcPage,
  };

  const identityLine = `Identifiers: ${[reg, effDept, effCode, effDocType, effSem ? `Semester ${effSem}` : "", chosenStd?.grp || ""].filter(Boolean).join(" · ")}`;
  const shortHeader = `${effCode} — ${effTitleRaw} (${[reg, progDisplayName(effProg), effDept, effSem ? `Semester ${effSem}` : ""].filter(Boolean).join(" · ")})`;

  // 4) Concise single-field answers (no full syllabus dump!)
  if (!isContentQuery && field === "credits_and_periods") {
    const lines = [
      shortHeader,
      identityLine,
      ...(notes.length > 0 ? notes : []),
      "",
      `Periods/Week (L/T/P): ${effLtp ? formatLtpExplanation(effLtp) : "Unavailable in the official scheme table."}`,
      `Credits: ${effCredits || "Unavailable in the official scheme table."}`,
    ];
    return {
      status: "ready" as const,
      answer: lines.join("\n"),
      answerFound: true,
      documentMatched: true,
      sourceLabel: effPdfUrl
        ? `⬇️ Official PDF (${reg} ${effCode})`
        : `Official ${reg} ${effDept} Scheme & Syllabus`,
      sourceUrl: effPdfUrl || effSrcPage || "https://rvrjcce.ac.in/xacademicregulations.php",
      ...(effPdfUrl ? { pdfUrl: effPdfUrl } : {}),
      source: sourceObj,
      ...(notes.length > 0 ? { assumptions: notes } : {}),
      reason: "subject_credits_and_periods_matched",
      confidence: 0.99,
    };
  }

  if (!isContentQuery && field === "credits") {
    const isStrictOnly = Boolean(constraints?.onlyFlag || constraints?.verbosity === "short");
    const lines = isStrictOnly
      ? [
          `${effCode} — ${effTitleRaw}`,
          `Credits: ${effCredits || "Unavailable in the official scheme table."}`,
        ]
      : [
          shortHeader,
          identityLine,
          ...(notes.length > 0 ? notes : []),
          "",
          `Credits: ${effCredits || "Unavailable in the official scheme table."}`,
        ];
    return {
      status: "ready" as const,
      answer: lines.join("\n"),
      answerFound: true,
      documentMatched: true,
      sourceLabel: onlyMetadataNoPdf
        ? `Official ${reg} ${effDept} Scheme & Syllabus`
        : effPdfUrl
          ? `⬇️ Official PDF (${reg} ${effCode})`
          : `Official ${reg} ${effDept} Scheme & Syllabus`,
      sourceUrl: effSrcPage || "https://rvrjcce.ac.in/xacademicregulations.php",
      ...(!onlyMetadataNoPdf && effPdfUrl ? { pdfUrl: effPdfUrl } : {}),
      source: sourceObj,
      ...(notes.length > 0 ? { assumptions: notes } : {}),
      reason: "subject_credits_matched",
      confidence: 0.99,
    };
  }

  if (!isContentQuery && field === "periods") {
    const isStrictOnly = Boolean(constraints?.onlyFlag || constraints?.verbosity === "short");
    const lines = isStrictOnly
      ? [
          `${effCode} — ${effTitleRaw}`,
          `Periods/Week (L/T/P): ${effLtp || "Unavailable in the official scheme table."}`,
        ]
      : [
          shortHeader,
          identityLine,
          ...(notes.length > 0 ? notes : []),
          "",
          `Periods/Week (L/T/P): ${effLtp ? formatLtpExplanation(effLtp) : "Unavailable in the official scheme table."}`,
        ];
    return {
      status: "ready" as const,
      answer: lines.join("\n"),
      answerFound: true,
      documentMatched: true,
      sourceLabel: onlyMetadataNoPdf
        ? `Official ${reg} ${effDept} Scheme & Syllabus`
        : effPdfUrl
          ? `⬇️ Official PDF (${reg} ${effCode})`
          : `Official ${reg} ${effDept} Scheme & Syllabus`,
      sourceUrl: effSrcPage || "https://rvrjcce.ac.in/xacademicregulations.php",
      ...(!onlyMetadataNoPdf && effPdfUrl ? { pdfUrl: effPdfUrl } : {}),
      source: sourceObj,
      ...(notes.length > 0 ? { assumptions: notes } : {}),
      reason: "subject_periods_matched",
      confidence: 0.99,
    };
  }

  if (!isContentQuery && (field === "semester" || field === "branch")) {
    const lines = [
      `${effCode} — ${effTitleRaw}`,
      identityLine,
      ...(notes.length > 0 ? notes : []),
      "",
      `- Regulation: ${reg}`,
      `- Programme: ${progDisplayName(effProg)}`,
      `- Department: ${effDept}`,
      `- Semester: ${effSem || "Unavailable in verified scheme data"}`,
    ];
    return {
      status: "ready" as const,
      answer: lines.join("\n"),
      answerFound: true,
      documentMatched: true,
      sourceLabel: effPdfUrl
        ? `⬇️ Official PDF (${reg} ${effCode})`
        : `Official ${reg} ${effDept} Scheme & Syllabus`,
      sourceUrl: effPdfUrl || effSrcPage || "https://rvrjcce.ac.in/xacademicregulations.php",
      ...(effPdfUrl ? { pdfUrl: effPdfUrl } : {}),
      source: sourceObj,
      ...(notes.length > 0 ? { assumptions: notes } : {}),
      reason: field === "semester" ? "subject_semester_matched" : "subject_branch_matched",
      confidence: 0.99,
    };
  }

  if (!isContentQuery && field === "title") {
    const lines = [`${effCode} — ${effTitleRaw}`, identityLine, ...(notes.length > 0 ? notes : [])];
    return {
      status: "ready" as const,
      answer: lines.join("\n"),
      answerFound: true,
      documentMatched: true,
      sourceLabel: effPdfUrl
        ? `⬇️ Official PDF (${reg} ${effCode})`
        : `Official ${reg} ${effDept} Scheme & Syllabus`,
      sourceUrl: effPdfUrl || effSrcPage || "https://rvrjcce.ac.in/xacademicregulations.php",
      ...(effPdfUrl ? { pdfUrl: effPdfUrl } : {}),
      source: sourceObj,
      ...(notes.length > 0 ? { assumptions: notes } : {}),
      reason: "subject_title_matched",
      confidence: 0.99,
    };
  }

  // 5) Standalone structured syllabus match (enriched with official L/T/P, credits, semester, direct PDF, source page!)
  if (chosenStd) {
    const stdEnriched: StructuredSyllabus = {
      ...chosenStd,
      sem: effSem || chosenStd.sem,
      ltpc: effLtp || chosenStd.ltpc,
      credits: effCredits || chosenStd.credits,
    };

    if (
      !isContentQuery &&
      field === "pdf" &&
      !input.opts?.sourceOnly &&
      !input.opts?.originalPdfOnly
    ) {
      const lines = [
        `📄 ${effCode} — ${effTitleRaw}`,
        identityLine,
        `Verification: Verified Official Document · Format: PDF`,
        ...(notes.length > 0 ? notes : []),
        "",
        `- Regulation: ${reg}`,
        `- Programme: ${progDisplayName(effProg)}`,
        `- Department: ${effDept}`,
        `- Semester: ${effSem || "Unavailable"}`,
        `- Periods/Week (L/T/P): ${effLtp || "Unavailable"}`,
        `- Credits: ${effCredits || "Unavailable"}`,
        `- Direct Official PDF: ${effPdfUrl || "Currently unavailable"}`,
        ...(effSrcPage ? [`- Official Source Page: ${effSrcPage}`] : []),
      ];
      if (stdEnriched.units.length > 0) {
        lines.push("", "Units & headings (from official syllabus PDF):");
        for (const u of stdEnriched.units) lines.push(`• ${u.unit}: ${u.heading}`);
      }
      return {
        status: "ready" as const,
        answer: lines.join("\n"),
        answerFound: true,
        documentMatched: true,
        sourceLabel: `⬇️ Official PDF (${reg} ${effCode})`,
        sourceUrl: effPdfUrl || effSrcPage,
        pdfUrl: effPdfUrl,
        source: sourceObj,
        ...(notes.length > 0 ? { assumptions: notes } : {}),
        reason: "exact_reg_code_type_match",
        confidence: 0.99,
      };
    }

    const answerText = answerSyllabusStructured(stdEnriched, intent, {
      ...(input.resolvedUnitLabel ? { resolvedUnitLabel: input.resolvedUnitLabel } : {}),
      ...(input.excludeUnits ? { excludeUnits: input.excludeUnits } : {}),
      ...(input.opts?.simplify ? { simplify: true } : {}),
      ...(input.opts?.sourceOnly ? { sourceOnly: true } : {}),
      ...(input.opts?.originalPdfOnly ? { originalPdfOnly: true } : {}),
      ...(input.opts?.syllabusMode ? { syllabusMode: input.opts.syllabusMode } : {}),
      ...(input.opts?.syllabusListStyle ? { syllabusListStyle: input.opts.syllabusListStyle } : {}),
      ...(input.opts?.exactHeadingCount !== undefined
        ? { exactHeadingCount: input.opts.exactHeadingCount }
        : {}),
      ...(input.opts?.exactItemCount !== undefined
        ? { exactItemCount: input.opts.exactItemCount }
        : {}),
      ...(input.opts?.boldHeadings !== undefined ? { boldHeadings: input.opts.boldHeadings } : {}),
      ...(input.opts?.fullSyllabus ? { fullSyllabus: true } : {}),
      ...(notes.length > 0 ? { assumptionNote: notes.join(" ") } : {}),
    });

    // Inject verified Semester (if absent) + L/T/P + Credits right below Verification line on overview/summary responses
    let enrichedText = answerText;
    const verifiedSemVal = String(chosenSem?.sem ?? (stdEnriched.sem || "")).trim();
    const hasSemLine = /^Semester:\s*/m.test(answerText);
    if (
      (section === "overview" || field === "summary") &&
      !input.opts?.sourceOnly &&
      !input.opts?.originalPdfOnly &&
      ((verifiedSemVal && !hasSemLine) || effLtp || effCredits)
    ) {
      const metaParts = [
        ...(verifiedSemVal && !hasSemLine ? [`Semester: ${verifiedSemVal}`] : []),
        ...(effLtp || effCredits
          ? [`Periods/Week (L/T/P): ${effLtp || "Unavailable"} · Credits: ${effCredits || "Unavailable"}`]
          : []),
      ];
      enrichedText = answerText.replace(
        /(Verification: Verified Official Document · Format: PDF)/,
        `$1\n${metaParts.join(" · ")}`,
      );
    }

    return {
      status: "ready" as const,
      answer: enrichedText,
      answerFound: true,
      documentMatched: true,
      sourceLabel: `⬇️ Official PDF (${reg} ${effCode})`,
      sourceUrl: effPdfUrl || effSrcPage,
      pdfUrl: effPdfUrl,
      source: sourceObj,
      ...(notes.length > 0 ? { assumptions: notes } : {}),
      reason: intent.unitFollowupMode
        ? `exact_syllabus_followup_${intent.unitFollowupMode}`
        : section !== "overview"
          ? `exact_syllabus_${section}`
          : "exact_reg_code_type_match",
      confidence: 0.98,
    };
  }

  // 6) Combined booklet fallback (R20/R18/R16/R12/PG), enriched with semester_catalogue L/T/P & credits when available!
  if (chosenComb) {
    const baseComb = answerCombinedBookSubject(chosenComb);
    if (chosenSem || notes.length > 0) {
      const metaLines = [
        ...(chosenSem
          ? [
              `Semester: ${chosenSem.sem} · Periods/Week (L/T/P): ${effLtp || "Unavailable"} · Credits: ${effCredits || "Unavailable"}`,
            ]
          : []),
        ...(notes.length > 0 ? notes : []),
      ];
      const updated = baseComb.answer.replace(
        /(Source Booklet:[^\n]+)/,
        `$1\n${metaLines.join("\n")}`,
      );
      return {
        ...baseComb,
        answer: updated,
        source: { ...baseComb.source, ...(chosenSem ? { documentType: effDocType } : {}) },
        assumptions: [...(baseComb.assumptions ?? []), ...notes],
      };
    }
    return baseComb;
  }

  // 7) Catalogue-only course (verified in official scheme table, even when standalone/combined syllabus text is missing!)
  const lines = [
    `📄 ${effCode} — ${effTitleRaw}`,
    identityLine,
    `Verification: Verified Official Scheme Entry`,
    ...(notes.length > 0 ? notes : []),
    "",
    `- Regulation: ${reg}`,
    `- Programme: ${progDisplayName(effProg)}`,
    `- Department: ${effDept}`,
    `- Semester: ${effSem}`,
    `- Periods/Week (L/T/P): ${effLtp || "Unavailable"}`,
    `- Credits: ${effCredits || "Unavailable"}`,
    effPdfUrl
      ? `- Direct Official PDF: ${effPdfUrl}`
      : `- Individual Syllabus PDF: Currently unavailable in the RIVA repository.`,
    ...(effSrcPage ? [`- Official Source Page: ${effSrcPage}`] : []),
  ];
  if (isContentQuery) {
    lines.push(
      "",
      "Note: Detailed extracted unit/outcome text is not available for this course in RIVA yet. Use the official link above if available.",
    );
  }
  return {
    status: "ready" as const,
    answer: lines.join("\n"),
    answerFound: true,
    documentMatched: true,
    sourceLabel: effPdfUrl
      ? `⬇️ Official PDF (${reg} ${effCode})`
      : `Official ${reg} ${effDept} Scheme & Syllabus`,
    sourceUrl: effPdfUrl || effSrcPage || "https://rvrjcce.ac.in/xacademicregulations.php",
    ...(effPdfUrl ? { pdfUrl: effPdfUrl } : {}),
    source: sourceObj,
    ...(notes.length > 0 ? { assumptions: notes } : {}),
    reason: effPdfUrl
      ? "semester_catalogue_subject_with_pdf"
      : "semester_catalogue_subject_pdf_unavailable",
    confidence: 0.94,
  };
}

export function answerCorpusWideSyllabus(
  reg: string,
  dept: string,
  allStd: StructuredSyllabus[],
  opts: { table?: boolean; maxItems?: number } = {},
) {
  let matched = allStd.slice();
  if (reg) matched = matched.filter((s) => s.reg === reg);
  if (dept && dept !== "INSTITUTIONAL") matched = matched.filter((s) => s.dept === dept);

  const withUnits = matched.filter((s) => s.units.length > 0);
  const labOrNoUnits = matched.length - withUnits.length;

  if (matched.length === 0) {
    return {
      status: "no_matching_document" as const,
      answer: `No structured syllabus records matched ${[reg, dept].filter(Boolean).join(" ")}.`,
      answerFound: false,
      documentMatched: false,
      reason: "corpus_syllabus_not_found",
      confidence: 0,
    };
  }

  // Sort by semester then subject code cleanly
  withUnits.sort(
    (a, b) =>
      Number(a.sem || 99) - Number(b.sem || 99) ||
      a.reg.localeCompare(b.reg) ||
      a.dept.localeCompare(b.dept) ||
      a.code.localeCompare(b.code),
  );

  const scopeLabel = [
    reg || "All Regulations",
    dept && dept !== "INSTITUTIONAL" ? dept : "All Departments",
  ].join(" · ");
  const totalUnitsAll = withUnits.reduce((acc, s) => acc + s.units.length, 0);
  const cap = opts.maxItems ?? 40;
  const shown = withUnits.slice(0, cap);

  const lines: string[] = [
    `📚 Corpus-Wide Syllabus Unit Headings (${scopeLabel})`,
    `Coverage: ${withUnits.length} subjects with extracted units (${totalUnitsAll} units total; ${labOrNoUnits} lab/no-unit PDFs excluded from heading list).`,
    "",
  ];

  if (opts.table) {
    lines.push("| Code | Subject | Sem | Units & Main Headings |");
    lines.push("|---|---|---|---|");
    for (const s of shown) {
      const cleanTitle = s.title
        .replace(/^[A-Z0-9/]+\s*-\s*/i, "")
        .replace(/\s+Syllabus\s*\([^)]*\)\s*$/i, "")
        .replace(/\|/g, "/")
        .trim();
      const unitDesc = s.units
        .map((u) => {
          const pu = parseUnitStructure(u);
          return `${u.unit}: ${pu.sections.map((sec) => sec.heading).join("; ")}`;
        })
        .join(" | ")
        .replace(/\|/g, " / ");
      lines.push(`| ${s.code} | ${cleanTitle} | ${s.sem || "—"} | ${unitDesc} |`);
    }
  } else {
    for (const s of shown) {
      const cleanTitle = s.title
        .replace(/^[A-Z0-9/]+\s*-\s*/i, "")
        .replace(/\s+Syllabus\s*\([^)]*\)\s*$/i, "")
        .trim();
      lines.push(
        `**${s.code} — ${cleanTitle}** (${s.reg} · ${s.dept}${s.sem ? ` · Sem ${s.sem}` : ""})`,
      );
      for (const u of s.units) {
        const pu = parseUnitStructure(u);
        const heads = pu.sections.map((sec) => sec.heading).join(" | ");
        lines.push(`- ${u.unit}: ${heads}`);
      }
      lines.push("");
    }
  }

  if (withUnits.length > shown.length) {
    lines.push(
      `Note: Showing first ${shown.length} of ${withUnits.length} subjects with extracted units. Filter by regulation or department (e.g. "List all R24 CSE subjects with unit headings") to view specific subsets.`,
    );
  }

  return {
    status: "ready" as const,
    answer: lines.join("\n").trim(),
    answerFound: true,
    documentMatched: true,
    sourceLabel: `Official ${scopeLabel} Syllabus Repository`,
    sourceUrl: safeExternalUrl(shown[0]?.src) || "https://rvrjcce.ac.in/xacademicregulations.php",
    reason: "corpus_wide_syllabus_headings",
    confidence: 0.96,
  };
}

export type AnswerEntityBuildInput =
  | {
      kind: "semester";
      courses: SemesterCourseEntry[];
      scope?: "both" | "labs" | "theory_only" | "subjects";
    }
  | {
      kind: "subject";
      id: string;
      reg: string;
      prog: string;
      dept: string;
      sem?: number | undefined;
      code: string;
      title: string;
      docType: string;
      section?: "theory" | "lab" | undefined;
      ltp?: string | undefined;
      credits?: string | undefined;
      pdfUrl?: string | undefined;
      sourcePage?: string | undefined;
    }
  | {
      kind: "regulation";
      booklet: EnrichedRegulationBooklet;
      clauses?: EnrichedRegulationClause[] | undefined;
    }
  | {
      kind: "calendar";
      rows: AcademicCalendarRow[];
    }
  | {
      kind: "notices";
      items: NoticeItem[];
    };

/**
 * Builds structured `KnowledgeResultEntity[]` (exact shape of `SPEC.md` §3.1 `ResultEntity`)
 * from semester, subject, regulation, calendar, or notice answers.
 */
export function buildResultEntitiesFromAnswer(
  input: AnswerEntityBuildInput,
): KnowledgeResultEntity[] {
  if (input.kind === "semester") {
    const scope = input.scope ?? "both";
    const theory =
      scope === "labs"
        ? []
        : sortSectionCourses(input.courses.filter((c) => c.section === "theory"));
    const labs =
      scope === "theory_only"
        ? []
        : sortSectionCourses(input.courses.filter((c) => c.section === "lab"));
    const ordered = [...theory, ...labs];
    return ordered.slice(0, 25).map((c, idx) => {
      const safePdf = c.hasPdf ? safeExternalUrl(c.pdfUrl) : "";
      const safeSrc = safeExternalUrl(c.sourcePage);
      return {
        index: idx,
        section: c.section,
        kind: "semester_course" as const,
        id: `SEM-${c.reg}-${c.prog}-${c.dept}-S${c.sem}-${(c.code || String(idx)).replace(/[^A-Z0-9]/gi, "")}`,
        reg: c.reg,
        prog: c.prog,
        dept: c.dept,
        sem: c.sem,
        code: c.code,
        title: c.title,
        docType: c.section === "lab" ? "Lab Syllabus" : "Syllabus",
        ...(c.ltp ? { ltp: c.ltp } : {}),
        ...(c.credits ? { credits: c.credits } : {}),
        ...(safePdf ? { pdfUrl: safePdf } : {}),
        ...(safeSrc ? { sourcePage: safeSrc } : {}),
      };
    });
  }

  if (input.kind === "subject") {
    const safePdf = safeExternalUrl(input.pdfUrl);
    const safeSrc = safeExternalUrl(input.sourcePage);
    return [
      {
        index: 0,
        ...(input.section ? { section: input.section } : {}),
        kind: "subject_doc",
        id: input.id,
        reg: input.reg,
        prog: input.prog,
        dept: input.dept,
        ...(input.sem !== undefined ? { sem: input.sem } : {}),
        code: input.code,
        title: input.title,
        docType: input.docType,
        ...(input.ltp ? { ltp: input.ltp } : {}),
        ...(input.credits ? { credits: input.credits } : {}),
        ...(safePdf ? { pdfUrl: safePdf } : {}),
        ...(safeSrc ? { sourcePage: safeSrc } : {}),
      },
    ];
  }

  if (input.kind === "regulation") {
    const safePdf = safeExternalUrl(input.booklet.url);
    const safeSrc = safeExternalUrl(input.booklet.src);
    const list = input.clauses && input.clauses.length > 0 ? input.clauses : [];
    if (list.length > 0) {
      return list.slice(0, 10).map((cl, idx) => ({
        index: idx,
        kind: "regulation_clause" as const,
        id: `${input.booklet.id}:CL-${cl.clause}`,
        reg: input.booklet.reg,
        prog: input.booklet.prog,
        dept:
          input.booklet.prog === "BTECH" || input.booklet.prog === "MTECH"
            ? "INSTITUTIONAL"
            : input.booklet.prog,
        code: "",
        title: `${input.booklet.title} — Clause ${cl.clause}`,
        docType: "Regulation",
        clause: cl.clause,
        ...(safePdf ? { pdfUrl: safePdf } : {}),
        ...(safeSrc ? { sourcePage: safeSrc } : {}),
      }));
    }
    return [
      {
        index: 0,
        kind: "regulation_booklet",
        id: input.booklet.id,
        reg: input.booklet.reg,
        prog: input.booklet.prog,
        dept:
          input.booklet.prog === "BTECH" || input.booklet.prog === "MTECH"
            ? "INSTITUTIONAL"
            : input.booklet.prog,
        code: "",
        title: input.booklet.title,
        docType: "Regulation",
        ...(safePdf ? { pdfUrl: safePdf } : {}),
        ...(safeSrc ? { sourcePage: safeSrc } : {}),
      },
    ];
  }

  if (input.kind === "calendar") {
    return input.rows.slice(0, 15).map((r, idx) => {
      const safePdf = safeExternalUrl(r.pdf_url);
      const safeSrc = safeExternalUrl(r.source_page);
      return {
        index: idx,
        kind: "calendar_row" as const,
        id: `CAL-${r.academic_year}-${r.regulation}-${r.programme}-${r.year_of_study}-${r.semester_type}`,
        reg: r.regulation,
        prog: r.programme.toUpperCase(),
        dept: "INSTITUTIONAL",
        code: "",
        title: `${r.academic_year} ${r.regulation} ${r.programme} ${r.year_of_study} (${r.semester_type})`,
        docType: "Academic Calendar",
        ...(safePdf ? { pdfUrl: safePdf } : {}),
        ...(safeSrc ? { sourcePage: safeSrc } : {}),
      };
    });
  }

  return input.items.slice(0, 15).map((n, idx) => {
    const safePdf = safeExternalUrl(n.url);
    const safeSrc = safeExternalUrl(n.source_page);
    return {
      index: idx,
      kind: "notice_item" as const,
      id: n.id,
      reg: n.regulation || "INSTITUTIONAL",
      prog: "ALL",
      dept: n.department || "INSTITUTIONAL",
      code: "",
      title: n.title,
      docType: n.category || "Notice",
      ...(safePdf ? { pdfUrl: safePdf } : {}),
      ...(safeSrc ? { sourcePage: safeSrc } : {}),
    };
  });
}

/**
 * Builds structured `SourceProvenance[]` and `SourceConflict[]` for semester, subject,
 * regulation, calendar, or notice responses.
 */
export function buildProvenanceFromAnswer(
  input: AnswerEntityBuildInput,
  query = "",
): { provenance: SourceProvenance[]; conflicts: SourceConflict[] } {
  if (input.kind === "semester") {
    const first = input.courses[0];
    if (!first) return { provenance: [], conflicts: [] };
    const safeSrc = safeExternalUrl(first.sourcePage);
    return {
      provenance: [
        {
          sourceId: `SEM-${first.reg}-${first.prog}-${first.dept}-S${first.sem}`,
          dataset: "semester_catalogue",
          title: `${first.reg} ${first.prog} ${first.dept} Semester ${first.sem} Official Scheme`,
          identity: {
            regulation: first.reg,
            programme: first.prog,
            department: first.dept,
            subjectCode: "",
            documentType: "Semester Scheme",
          },
          verificationStatus: "verified_official",
          ...(safeSrc ? { sourcePage: safeSrc } : {}),
        },
      ],
      conflicts: detectSourceConflicts({ semCourses: input.courses, query }),
    };
  }

  if (input.kind === "subject") {
    const safePdf = safeExternalUrl(input.pdfUrl);
    const safeSrc = safeExternalUrl(input.sourcePage);
    return {
      provenance: [
        {
          sourceId: input.id,
          dataset: safePdf ? "syllabus_structured" : "semester_catalogue",
          title: input.title,
          identity: {
            regulation: input.reg,
            programme: input.prog,
            department: input.dept,
            subjectCode: input.code,
            documentType: input.docType,
          },
          verificationStatus: "verified_official",
          ...(safePdf ? { pdfUrl: safePdf } : {}),
          ...(safeSrc ? { sourcePage: safeSrc } : {}),
        },
      ],
      conflicts: [],
    };
  }

  if (input.kind === "regulation") {
    const safePdf = safeExternalUrl(input.booklet.url);
    const safeSrc = safeExternalUrl(input.booklet.src);
    const list =
      input.clauses && input.clauses.length > 0 ? input.clauses : input.booklet.clauses.slice(0, 2);
    return {
      provenance: list.map((cl) => ({
        sourceId: input.booklet.id,
        dataset: "regulations_clauses" as const,
        title: input.booklet.title,
        identity: {
          regulation: input.booklet.reg,
          programme: input.booklet.prog,
          department:
            input.booklet.prog === "BTECH" || input.booklet.prog === "MTECH"
              ? "INSTITUTIONAL"
              : input.booklet.prog,
          subjectCode: "",
          documentType: "Regulation",
        },
        verificationStatus: "verified_official" as const,
        clauseRef: cl.clause,
        ...(cl.pageRef ? { pageRef: cl.pageRef } : {}),
        ...(safePdf ? { pdfUrl: safePdf } : {}),
        ...(safeSrc ? { sourcePage: safeSrc } : {}),
      })),
      conflicts: detectSourceConflicts({ booklet: input.booklet, clauses: list, query }),
    };
  }

  if (input.kind === "calendar") {
    return {
      provenance: input.rows.slice(0, 8).map((r) => {
        const safePdf = safeExternalUrl(r.pdf_url);
        const safeSrc = safeExternalUrl(r.source_page);
        return {
          sourceId: `CAL-${r.academic_year}-${r.regulation}-${r.programme}-${r.year_of_study}-${r.semester_type}`,
          dataset: "academic_calendars" as const,
          title: `${r.academic_year} ${r.regulation} ${r.programme} ${r.year_of_study} (${r.semester_type})`,
          identity: {
            regulation: r.regulation,
            programme: r.programme.toUpperCase(),
            department: "INSTITUTIONAL",
            subjectCode: "",
            documentType: "Academic Calendar",
          },
          verificationStatus: "verified_official" as const,
          academicYear: r.academic_year,
          ...(safePdf ? { pdfUrl: safePdf } : {}),
          ...(safeSrc ? { sourcePage: safeSrc } : {}),
        };
      }),
      conflicts: [],
    };
  }

  return {
    provenance: input.items.slice(0, 8).map((n) => {
      const safePdf = safeExternalUrl(n.url);
      const safeSrc = safeExternalUrl(n.source_page);
      return {
        sourceId: n.id,
        dataset: "notices" as const,
        title: n.title,
        identity: {
          regulation: n.regulation || "INSTITUTIONAL",
          programme: "ALL",
          department: n.department || "INSTITUTIONAL",
          subjectCode: "",
          documentType: n.category || "Notice",
        },
        verificationStatus: "verified_official" as const,
        ...(safePdf ? { pdfUrl: safePdf } : {}),
        ...(safeSrc ? { sourcePage: safeSrc } : {}),
        ...(n.publication_date ? { publicationDate: n.publication_date } : {}),
        ...(n.academic_year ? { academicYear: n.academic_year } : {}),
      };
    }),
    conflicts: [],
  };
}

/**
 * Resolves plural entity follow-up queries ("these", "those", "all of them",
 * "their credits", "their periods", "their PDFs", "which ones are labs?")
 * strictly over the `ResultEntity[]` from the previous turn.
 */
export function answerPluralEntityFollowup(query: string, entities: KnowledgeResultEntity[]) {
  if (entities.length === 0) {
    return {
      status: "clarification_needed" as const,
      clarification:
        "There are no previous result items in this conversation yet. Ask about a semester, subject, or document first.",
      answer:
        "There is no active list of courses or documents from the previous turn to refer to. Please specify the regulation, department, semester, or subject code.",
      answerFound: false,
      documentMatched: false,
      reason: "plural_reference_no_entities",
      confidence: 0,
    };
  }

  const ql = normalizeTypos(query.toLowerCase());
  const wantsCredits = /\bcredits?\b/.test(ql) && !/\bwithout\s+credits?\b/.test(ql);
  const wantsPeriods =
    /\b(periods?|l\s*[/-]\s*t\s*[/-]\s*p|\bltp\b)\b/.test(ql) &&
    !/\bwithout\s+(?:periods?|l\s*[/-]\s*t\s*[/-]\s*p|\bltp\b)\b/.test(ql);
  const wantsPdfs = /\b(pdfs?|links?|urls?|downloads?)\b/.test(ql);
  const wantsNamesOnly =
    /\b(?:only\s+(?:the\s+)?(?:subject|course)?\s*(?:names?|titles?)|(?:subject|course)?\s*(?:names?|titles?)\s+only|just\s+(?:the\s+)?names?)\b/.test(
      ql,
    );
  const onlyLabs = /\b(labs?|laborator(?:y|ies)|practicals?)\b/.test(ql) && !/\btheory\b/.test(ql);
  const onlyTheory = /\btheory\b/.test(ql) && !/\b(labs?|practicals?)\b/.test(ql);

  let target = entities;
  if (onlyLabs) {
    const labs = entities.filter((e) => e.section === "lab" || /lab/i.test(e.docType));
    if (labs.length === 0) {
      return {
        status: "clarification_needed" as const,
        clarification: "No laboratory courses were listed in the previous message.",
        answer:
          "No laboratory courses were listed in the previous response to refer to. Ask for the semester subjects first (including labs) and I can list their details.",
        answerFound: false,
        documentMatched: false,
        reason: "plural_reference_no_matching_section",
        confidence: 0,
      };
    }
    target = labs;
  } else if (onlyTheory) {
    const theory = entities.filter((e) => e.section === "theory");
    if (theory.length === 0) {
      return {
        status: "clarification_needed" as const,
        clarification: "No theory subjects were listed in the previous message.",
        answer:
          "No theory subjects were listed in the previous response to refer to. Ask for the semester subjects first and I can list their details.",
        answerFound: false,
        documentMatched: false,
        reason: "plural_reference_no_matching_section",
        confidence: 0,
      };
    }
    target = theory;
  }

  const first = target[0]!;
  const headerCtx = [
    first.reg,
    first.dept !== "INSTITUTIONAL" ? first.dept : "",
    first.sem ? `Semester ${first.sem}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const lines: string[] = [
    `Details for ${target.length} item${target.length === 1 ? "" : "s"}${headerCtx ? ` (${headerCtx})` : ""}:`,
    "",
  ];

  let missingCreditsCount = 0;
  let missingLtpCount = 0;
  let missingPdfCount = 0;
  let numericCreditSum = 0;
  let hasNumericCredits = false;

  for (const e of target) {
    const label = e.code ? `${e.code} — ${e.title}` : e.title;
    if (wantsNamesOnly) {
      lines.push(`• ${e.title}`);
    } else if (wantsCredits && wantsPeriods) {
      const ltpVal = e.ltp || "Unavailable";
      const credVal = e.credits || "Unavailable";
      if (!e.ltp) missingLtpCount++;
      if (!e.credits) missingCreditsCount++;
      else if (/^\d+(?:\.\d+)?$/.test(e.credits)) {
        numericCreditSum += Number(e.credits);
        hasNumericCredits = true;
      }
      lines.push(`• ${label}: L/T/P = ${ltpVal} · Credits = ${credVal}`);
    } else if (wantsCredits) {
      const credVal = e.credits || "Unavailable in official scheme";
      if (!e.credits) missingCreditsCount++;
      else if (/^\d+(?:\.\d+)?$/.test(e.credits)) {
        numericCreditSum += Number(e.credits);
        hasNumericCredits = true;
      }
      lines.push(`• ${label}: ${credVal}`);
    } else if (wantsPeriods) {
      const ltpVal = e.ltp || "Unavailable in official scheme";
      if (!e.ltp) missingLtpCount++;
      lines.push(`• ${label}: ${ltpVal}`);
    } else if (wantsPdfs) {
      const pdf = safeExternalUrl(e.pdfUrl);
      if (!pdf) missingPdfCount++;
      lines.push(`• ${label}: ${pdf || "Standalone PDF unavailable (scheme-only entry)"}`);
    } else {
      const meta = [
        e.section === "lab" ? "Lab" : e.section === "theory" ? "Theory" : e.docType,
        e.ltp ? `L/T/P ${e.ltp}` : "",
        e.credits ? `${e.credits} cr` : "",
        e.pdfUrl ? "PDF available" : "",
      ]
        .filter(Boolean)
        .join(" · ");
      lines.push(`• ${label}${meta ? ` (${meta})` : ""}`);
    }
  }

  if (wantsCredits && hasNumericCredits && target.length > 1) {
    lines.push("");
    lines.push(
      `Total listed credits${missingCreditsCount > 0 ? " (excluding items with missing credits)" : ""}: ${numericCreditSum}`,
    );
  }

  const conflicts: SourceConflict[] = [];
  if (missingCreditsCount > 0 || missingLtpCount > 0 || (wantsPdfs && missingPdfCount > 0)) {
    conflicts.push({
      kind: "missing_official_field",
      description: `Some items in this selection omit official fields (${[
        missingCreditsCount > 0 ? `${missingCreditsCount} missing credits` : "",
        missingLtpCount > 0 ? `${missingLtpCount} missing L/T/P` : "",
        wantsPdfs && missingPdfCount > 0 ? `${missingPdfCount} without standalone PDF` : "",
      ]
        .filter(Boolean)
        .join(", ")}).`,
      affectedSources: target.slice(0, 8).map((e) => e.id),
      resolutionPolicy: "Report missing official fields honestly without fabrication.",
    });
  }

  const provenance: SourceProvenance[] = target.slice(0, 12).map((e) => {
    const safePdf = safeExternalUrl(e.pdfUrl);
    const safeSrc = safeExternalUrl(e.sourcePage);
    return {
      sourceId: e.id,
      dataset:
        e.kind === "semester_course"
          ? "semester_catalogue"
          : e.kind === "regulation_clause" || e.kind === "regulation_booklet"
            ? "regulations_clauses"
            : e.kind === "calendar_row"
              ? "academic_calendars"
              : e.kind === "notice_item"
                ? "notices"
                : "syllabus_structured",
      title: e.title,
      identity: {
        regulation: e.reg || "INSTITUTIONAL",
        programme: e.prog || "ALL",
        department: e.dept || "INSTITUTIONAL",
        subjectCode: e.code || "",
        documentType: e.docType,
      },
      verificationStatus: "verified_official",
      ...(e.clause ? { clauseRef: e.clause } : {}),
      ...(safePdf ? { pdfUrl: safePdf } : {}),
      ...(safeSrc ? { sourcePage: safeSrc } : {}),
    };
  });

  const firstPdf = target.map((e) => safeExternalUrl(e.pdfUrl)).find(Boolean) ?? "";
  const firstSrc = target.map((e) => safeExternalUrl(e.sourcePage)).find(Boolean) ?? "";

  return {
    status: "ready" as const,
    answer: lines.join("\n"),
    answerFound: true,
    documentMatched: true,
    sourceLabel: firstSrc
      ? `Official ${headerCtx || "RVRJC"} Source`
      : "Official RVRJC Scheme & Syllabus",
    sourceUrl: firstPdf || firstSrc || "https://rvrjcce.ac.in/xacademicregulations.php",
    ...(firstPdf ? { pdfUrl: firstPdf } : {}),
    provenance,
    conflicts,
    reason:
      wantsCredits && wantsPeriods
        ? "plural_entities_credits_and_periods"
        : wantsCredits
          ? "plural_entities_credits"
          : wantsPeriods
            ? "plural_entities_periods"
            : wantsPdfs
              ? "plural_entities_pdfs"
              : "plural_entities_summary",
    confidence: 0.96,
  };
}
