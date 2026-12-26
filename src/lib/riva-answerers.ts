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
import { normalizeTypos, type ParsedIntent } from "./riva-intent-v4";
import type { CatalogueItem, NoticeItem } from "./riva-retrieval";
import { detectBranch, normalizeRegulation } from "./riva-retrieval";
import { safeExternalUrl } from "./riva-security";

const REG_SYNONYMS: Record<string, string[]> = {
  attendance: ["attendance", "aggregate", "present", "shortage", "eligible", "condonation"],
  condonation: ["condonation", "condoned", "shortage", "medical", "65%", "10%", "principal"],
  medical: ["medical", "genuine", "condonation", "65%", "10%", "grounds", "shortage"],
  sgpa: ["sgpa", "semester grade point", "grade point", "weighted", "formula", "ci", "gi"],
  cgpa: ["cgpa", "cumulative grade point", "percentage", "conversion", "formula", "equivalent"],
  grading: ["grade", "grading", "letter grade", "outstanding", "grade point", "credits"],
  promotion: ["promotion", "promoted", "detained", "detention", "credits", "eligible", "next year"],
  credit: ["credit", "credits", "minimum credits", "degree", "award", "b.tech"],
  gap: ["gap year", "break", "rejoin", "readmission"],
  malpractice: ["malpractice", "punishment", "unfair means", "disqualif"],
  passing: ["pass", "passing", "minimum marks", "sessional", "external", "end exam"],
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
          "what", "which", "where", "when", "under", "does", "that", "this", "from", "with",
          "about", "the", "and", "for", "are", "can", "have", "has", "been", "how", "many",
          "much", "must", "shall", "will", "should", "btech", "tech", "ug", "pg", "r24",
          "r26", "r25", "r20", "r21", "r18", "r17", "r16", "r12", "regulation", "regulations",
          "rule", "rules", "pdf", "appear", "required", "require", "minimum", "is", "to", "in", "of",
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
      answer: "Repository statistics are not available right now. Check the Coverage tab for live status.",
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
  if (availPdfs.length > 0 && /\b(grouped\s+by\s+regulation|by\s+regulation|regulation[\s\-]*wise)\b/.test(ql)) {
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
      byCat.set(c.cat || "other_institutional_documents", (byCat.get(c.cat || "other_institutional_documents") ?? 0) + 1);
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
    /\b(category[\s\-]*wise|by\s+category|breakdown|what\s+(?:official\s+)?(?:pdf\s+)?documents?\s+can\s+i\s+(?:access|find|download|browse))\b/.test(
      ql,
    )
  ) {
    const byCat = new Map<string, number>();
    for (const c of availPdfs) {
      byCat.set(c.cat || "other_institutional_documents", (byCat.get(c.cat || "other_institutional_documents") ?? 0) + 1);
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
  if (stats && /\b(broken\s+links?|duplicates?|unverified|verified\s+official|unique\s+(?:official\s+)?(?:documents?|files?))\b/.test(ql)) {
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

export function answerNavigationHelp(target: NonNullable<ParsedIntent["navigationTarget"]>) {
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

export function answerAcademicCalendar(
  query: string,
  intent: ParsedIntent,
  reg: string,
  calendars: AcademicCalendarRow[],
) {
  let rows = calendars.slice();
  const ay = intent.academicYear ?? "2026-27";
  const ayMatches = rows.filter((r) => r.academic_year === ay);
  if (ayMatches.length > 0) rows = ayMatches;
  if (reg) {
    const rm = rows.filter((r) => r.regulation === reg);
    if (rm.length > 0) rows = rm;
  }
  if (intent.calendarProgramme) {
    const pm = rows.filter((r) => r.programme.toLowerCase() === intent.calendarProgramme!.toLowerCase());
    if (pm.length > 0) rows = pm;
  }
  if (intent.studyYear) {
    const ym = rows.filter((r) => r.year_of_study.toLowerCase() === intent.studyYear!.toLowerCase());
    if (ym.length > 0) rows = ym;
  }
  if (intent.semesterType) {
    const sm = rows.filter((r) => r.semester_type.toLowerCase() === intent.semesterType!.toLowerCase());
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
    lines.push("Note: These are academic-calendar dates. Subject-wise examination timetables are published separately by the Examination Cell.");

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
  const lines = [
    `📅 Official Academic Calendar (${ay}) — ${rows.length} matching entries:`,
    "",
  ];
  for (const r of top) {
    lines.push(
      `• ${r.regulation} ${r.programme} ${r.year_of_study} (${r.semester_type}): Class work ${r.class_work_start} · Mid-1 ${r.first_mid_start} · LWD ${r.last_working_day} · Mid-2 ${r.second_mid_start} · Sem-End ${r.sem_end_exams_start}`,
    );
  }
  if (!intent.semesterType || !intent.studyYear) {
    lines.push("");
    lines.push("Specify your regulation, programme, year, and Odd/Even semester for a single exact calendar PDF.");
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
  const todayInt = Number(new Date().toISOString().slice(0, 10).replace(/-/g, ""));
  // STRICTLY only examination notices/timetables — NEVER mix academic_calendars!
  let examItems = notices.filter(
    (n) =>
      n.category === "examination" &&
      /time[\s\-]?table|midterm|mid[\s\-]?term|exam/i.test(n.title),
  );
  if (reg) {
    const rf = examItems.filter((n) => n.regulation.toUpperCase() === reg.toUpperCase());
    if (rf.length > 0) examItems = rf;
  }
  if (branch && branch !== "INSTITUTIONAL") {
    const bf = examItems.filter(
      (n) => n.department === "INSTITUTIONAL" || n.department.toUpperCase() === branch.toUpperCase(),
    );
    if (bf.length > 0) examItems = bf;
  }

  // Separate current/recent (<= today) vs upcoming future-dated exam-end-dates!
  const withDt = examItems.map((n) => ({ n, dt: parseDmyDate(n.publication_date) }));
  withDt.sort((a, b) => b.dt - a.dt);

  const upcoming = withDt.filter((x) => x.dt > todayInt);
  const current = withDt.filter((x) => x.dt > 0 && x.dt <= todayInt);
  const pick = [...upcoming.slice(0, 4), ...current.slice(0, 4)].slice(0, 6);

  if (pick.length === 0) {
    return {
      status: "no_matching_document" as const,
      answer: `No official ${reg ? `${reg} ` : ""}examination timetable entries matched your request in the repository. Check the official Examination Time Tables page.`,
      answerFound: false,
      documentMatched: false,
      sourceLabel: "Official Examination Time Tables",
      sourceUrl: "https://rvrjcce.ac.in/xexamtimetables.php",
      reason: "no_exam_timetables_matched",
      confidence: 0,
    };
  }

  const lines = [
    `🗓️ Official Examination Time Tables${reg ? ` (${reg})` : ""} — separated from academic calendars:`,
    "",
  ];
  for (const { n, dt } of pick) {
    const flag = dt > todayInt ? " [Upcoming / Scheduled Exam End Date]" : " [Exam End Date]";
    lines.push(`• ${n.title.slice(0, 140)}${n.publication_date ? ` (${n.publication_date}${flag})` : ""}`);
  }
  const latestCal = calendars.find((c) => (!reg || c.regulation === reg) && c.academic_year === "2026-27");
  if (latestCal) {
    lines.push("");
    lines.push("Note: Dates printed on xexamtimetables.php are Examination End Dates (not publication dates). Academic calendars are listed separately under the Calendar/Syllabus tabs.");
  }

  return {
    status: "notice_results" as const,
    answer: lines.join("\n"),
    answerFound: true,
    documentMatched: true,
    notices: pick.map((x) => ({
      ...x.n,
      title:
        x.dt > todayInt
          ? `${x.n.title} [Scheduled Exam End Date — future-dated]`
          : x.n.title,
    })),
    sourceLabel: "Official Examination Time Tables",
    sourceUrl: "https://rvrjcce.ac.in/xexamtimetables.php",
    reason: "exam_timetables_separated",
    confidence: 0.92,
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

  const book = cands[0]!;
  const safePdf = safeExternalUrl(book.url);
  const ql = normalizeTypos(query.toLowerCase());
  const isSpecificRuleQ =
    /\b(attendance|condon|medical|shortage|sgpa|cgpa|grade|grading|promot|detain|credit|gap|malpractice|pass|revaluat|minimum|percentage|how\s+many|can\s+i|eligible|what\s+is|rule)\b/.test(
      ql,
    );

  // Rank verbatim clauses strictly from this exact regulation booklet!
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
      // Extra boost when query explicitly asks about medical/condonation and clause matches both!
      if (/\b(medical|condon|shortage)\b/.test(ql) && /condonation|medical|65%/.test(tl)) s += 8;
      if (/\b(minimum\s+attendance|eligible.*exam|attendance\s+required)\b/.test(ql) && /75%|eligible/.test(tl)) s += 6;
      if (/\b(sgpa|cgpa|percentage|conversion)\b/.test(ql) && /sgpa|cgpa/.test(tl)) s += 6;
      if (/\b(promotion|promoted)\b/.test(ql) && /promotion|promoted/.test(tl)) s += 6;
      return { c, s };
    })
    .filter((x) => x.s >= 4)
    .sort((a, b) => b.s - a.s);

  const lines = [`📘 ${book.title}`, `Identifiers: ${book.reg} · ${book.prog} · Regulation · Verified Official PDF`, ""];

  if (isSpecificRuleQ && scoredClauses.length > 0) {
    // Include up to 2–3 highest-matching verbatim clauses (always including Clause 7.1 alongside 7.3 for attendance/medical questions!)
    const picked = scoredClauses.slice(0, 3).map((x) => x.c);
    if (/\battendance|medical|condon\b/.test(ql)) {
      const c71 = book.clauses.find((c) => c.clause === "7.1");
      if (c71 && !picked.some((p) => p.clause === "7.1")) picked.unshift(c71);
      const c73 = book.clauses.find((c) => c.clause === "7.3");
      if (c73 && /\b(medical|condon|below\s*75|shortage)\b/.test(ql) && !picked.some((p) => p.clause === "7.3")) {
        picked.splice(1, 0, c73);
      }
    }
    lines.push("Verbatim rule from official regulation PDF:");
    for (const cl of picked.slice(0, 3)) {
      lines.push(`• Clause ${cl.clause}: ${cl.text.slice(0, 480)}${cl.text.length > 480 ? "…" : ""}`);
    }
  } else {
    // Generic download / overview request
    const intro = book.clauses.slice(0, 2);
    lines.push(`Official ${book.reg} ${book.prog} Academic Regulations booklet (${book.clauses_count} clauses indexed).`);
    for (const cl of intro) {
      lines.push(`• Clause ${cl.clause}: ${cl.text.slice(0, 220)}${cl.text.length > 220 ? "…" : ""}`);
    }
    lines.push("Ask a specific rule question (e.g. attendance, medical condonation, SGPA/CGPA, promotion, credits) or open the PDF below.");
  }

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
      sourcePage: safeExternalUrl(book.src),
    },
    reason: isSpecificRuleQ && scoredClauses.length > 0 ? "regulation_clause_matched" : "regulation_doc_matched",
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
  out.push("Summary: Every item above comes directly from the official syllabus document (no outside topics added).");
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
    ...(opts.assumptionNote ? [`Note: ${opts.assumptionNote}`] : []),
    "",
  ];

  if (opts.sourceOnly) {
    lines.push("Official Document Used:");
    lines.push(`• Document ID: ${s.id}`);
    lines.push(`• Title: ${s.title}`);
    lines.push(`• Official PDF URL: ${s.url}`);
    if (s.src) lines.push(`• Source Page: ${s.src}`);
    lines.push(`• Verification Status: Verified Official Document (Regulation ${s.reg}, ${s.dept}, Code ${s.code})`);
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
  const requestedUnit =
    opts.resolvedUnitLabel ||
    (intent.unitNumber === "LAST"
      ? s.units[s.units.length - 1]?.unit
      : intent.unitNumber
        ? `UNIT ${intent.unitNumber}`
        : undefined);

  if (opts.simplify && requestedUnit) {
    const u = s.units.find((x) => x.unit === requestedUnit);
    if (u) {
      lines.push(...simplifyUnitGrounded(u));
      return lines.join("\n");
    }
  }

  if (opts.excludeUnits && opts.excludeUnits.length > 0 && intent.unitFollowupMode === "remaining") {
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
      lines.push(`${u.unit} — ${u.heading}`);
      lines.push(u.topics);
      return lines.join("\n");
    }
    lines.push(`${requestedUnit} was not found separately in the extracted text; showing available units:`);
  }

  if (section === "unit_headings" || section === "overview") {
    if (s.units.length > 0) {
      lines.push("Units & headings (from official syllabus PDF):");
      for (const u of s.units) {
        lines.push(`• ${u.unit}: ${u.heading}`);
      }
      if (section === "overview" && s.outcomes) {
        lines.push("");
        lines.push(`Course Outcomes: ${s.outcomes.slice(0, 320)}${s.outcomes.length > 320 ? "…" : ""}`);
      }
    } else if (s.experiments) {
      lines.push("Experiments / Practical Topics:");
      lines.push(s.experiments.slice(0, 900));
    } else if (s.objectives) {
      lines.push(`Course Objectives: ${s.objectives.slice(0, 600)}`);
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
  { match: /ai\s*(?:&|and)\s*ds|artificial intelligence\s*(?:&|and)\s*data science|\baids\b/i, label: "AI & Data Science", catB: "Rs. 2,00,000" },
  { match: /ai\s*(?:&|and)\s*ml|aiml|\bcsm\b/i, label: "CSE (AI & ML)", catB: "Rs. 2,00,000" },
  { match: /data science|\bcsd\b/i, label: "CSE (Data Science)", catB: "Rs. 1,75,000" },
  { match: /\bcse\b|computer science/i, label: "Computer Science & Engineering", catB: "Rs. 2,00,000" },
  { match: /\bartificial intelligence\b|\bai\b/i, label: "Artificial Intelligence (AI)", catB: "Rs. 2,00,000" },
  { match: /\bit\b|information technology/i, label: "Information Technology", catB: "Rs. 1,50,000" },
  { match: /\bece\b|electronics/i, label: "Electronics & Communication Engineering", catB: "Rs. 1,50,000" },
  { match: /\beee\b|electrical/i, label: "Electrical & Electronics Engineering", catB: "Rs. 75,000" },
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
  const catBOnly = /category[\s\-]*b|management\s+quota/i.test(ql);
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

function formatSemCourseTable(courses: SemesterCourseEntry[]): string[] {
  const rows = [
    "| Code | Subject Title | Periods/Week (L/T/P) | Credits |",
    "|---|---|---|---|",
  ];
  for (const c of courses) {
    const codeLabel = c.code ? c.code : "—";
    const ltpLabel = c.ltp ? c.ltp : "—";
    const credLabel = c.credits ? c.credits : "—";
    const safeTitle = c.title.replace(/\|/g, "/");
    rows.push(`| ${codeLabel} | ${safeTitle} | ${ltpLabel} | ${credLabel} |`);
  }
  return rows;
}

function sortSectionCourses(list: SemesterCourseEntry[]): SemesterCourseEntry[] {
  // Preserve official scheme sequence while placing mandatory (MC/MNC) & uncoded courses at the END!
  return list.slice().sort((a, b) => Number(a.isTrailing) - Number(b.isTrailing));
}

export function answerMiniAcademicQuestion(rawQuery: string) {
  const q = rawQuery.toLowerCase().replace(/\s+/g, " ").trim();

  // 1) Dynamic L/T/P tuple parser: e.g. "What does 3/0/2 mean?", "3-1-0", "0/0/4"
  const tupM = q.match(/\b(\d{1,2})\s*[/\-]\s*(\d{1,2})\s*[/\-]\s*(\d{1,2})\b/);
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
  if (/\bl\s*[/\-]\s*t\s*[/\-]\s*p\b|\bltp\b|\bl\s+t\s+p\b/.test(q)) {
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

  // 3) Difference between lecture, tutorial, and practical periods
  if (/\b(lecture|tutorial|practical)\b/.test(q) && /\b(difference|vs\.?|versus|compare|between|period|periods|hour|hours)\b/.test(q)) {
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

  // 6) Credits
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
    [/\besc?\b/, "ES / ESC — Engineering Sciences (foundational engineering & programming courses)."],
    [/\bhsc?\b/, "HS / HSC — Humanities and Social Sciences (English, UHV, Design Thinking, Management)."],
    [/\bpc\b/, "PC — Professional Core (compulsory branch-specific subjects and core labs)."],
    [/\bpe\b/, "PE — Professional Elective (branch-specific elective subjects chosen from a pool)."],
    [/\boe\b/, "OE — Open Elective (interdisciplinary electives offered by other departments)."],
    [/\b(pr|pj)\b/, "PR / PJ — Project / Internship / Term Paper / Dissertation."],
    [/\bsc\b/, "SC — Skill Oriented Course (R20 practical skill course)."],
    [/\bmoocs?\b/, "MOOCs — Massive Open Online Courses (approved self-study online electives such as SWAYAM/NPTEL)."],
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
    ["CSM", /\bcsm\b|\baiml\b|ai\s*(?:and|&)\s*ml\b|artificial intelligence (?:and|&) machine learning/i],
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
    ["ME", /\bmech(?:anical)?\b|\b(?:r\s*-?\s*\d{2}\s+)me\b|\b(?:for|in|of|branch|dept|department)\s+me\b|\bme\b(?=\s+(?:sem|semester|semister|branch|dept|department|[1-4]-[12]|\d(?:st|nd|rd|th)?\s+(?:sem|semester|year)))/i],
    ["CE", /\bcivil\b|\b(?:r\s*-?\s*\d{2}\s+)ce\b|\b(?:for|in|of|branch|dept|department)\s+ce\b|\bce\b(?=\s+(?:sem|semester|semister|branch|dept|department|[1-4]-[12]|\d(?:st|nd|rd|th)?\s+(?:sem|semester|year)))/i],
    ["IT", /\binformation technology\b|\b(?:r\s*-?\s*\d{2}\s+)it\b|\b(?:for|in|of|branch|dept|department)\s+it\b|\bit\b(?=\s+(?:sem|semester|semister|branch|dept|department|[1-4]-[12]|\d(?:st|nd|rd|th)?\s+(?:sem|semester|year)))/i],
    ["AI", /\bartificial intelligence\b|\b(?:r\s*-?\s*\d{2}\s+)ai\b|\b(?:for|in|of|branch|dept|department)\s+ai\b|\bai\b(?=\s+(?:sem|semester|semister|branch|dept|department|[1-4]-[12]|\d(?:st|nd|rd|th)?\s+(?:sem|semester|year)))/i],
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
) {
  const sem = intent.semesterNumber;
  const scope = intent.semesterScope ?? "subjects";
  const showTable = Boolean(intent.includeCredits || intent.includePeriods);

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

  // Ask ONLY for the missing required parameter(s)!
  const missing: string[] = [];
  if (!reg) missing.push("regulation (e.g. R26, R24, R20, or R25 PG)");
  if (!branch) missing.push("department (e.g. CSE, ECE, EEE, IT, ME, CE, CSBS, CSD, CSM, CSO, AI, AIDS, Chemical, QTC, MBA, MCA)");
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
      const availRegs = Array.from(new Set(allEntries.filter((e) => e.dept === branch).map((e) => `${e.reg}${e.prog === "MTECH" ? " (M.Tech)" : ""}`))).sort().reverse();
      if (reg === "R25" && explicitProg === "BTECH") {
        hint = " R25 is published for PG programmes (M.Tech, MCA, MBA); B.Tech uses R26, R24, or R20.";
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
  const srcPage = safeExternalUrl(semCourses[0]?.sourcePage) || "https://rvrjcce.ac.in/xacademicregulations.php";

  const renderSection = (heading: string, list: SemesterCourseEntry[]) => {
    lines.push(heading);
    if (showTable) lines.push(...formatSemCourseTable(list));
    else for (const c of list) lines.push(formatSemCourseBullet(c));
  };

  const lines: string[] = [headerLabel, ""];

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
  } else if (scope === "theory_only" || scope === "subjects") {
    if (theory.length === 0) {
      return {
        status: "no_matching_document" as const,
        answer: `Verified ${reg} ${progLabel}${branch} Semester ${sem} theory subject information is currently unavailable.`,
        answerFound: false,
        documentMatched: false,
        sourceLabel: `Official ${reg} ${branch} Scheme & Syllabus`,
        sourceUrl: srcPage,
        reason: scope === "theory_only" ? "semester_catalogue_theory_unavailable" : "semester_catalogue_subjects_unavailable",
        confidence: 0.9,
      };
    }
    renderSection("Theory Subjects", theory);
  } else {
    // "both": ALWAYS strictly Theory Subjects + Laboratories (no extra headings!)
    if (theory.length > 0) {
      renderSection("Theory Subjects", theory);
      lines.push("");
    }
    if (labs.length > 0) {
      renderSection("Laboratories", labs);
    } else {
      lines.push("Laboratories");
      lines.push(`Verified ${reg} ${progLabel}${branch} Semester ${sem} laboratory information is currently unavailable.`);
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
    reason: "semester_catalogue_matched",
    confidence: 0.99,
  };
}
