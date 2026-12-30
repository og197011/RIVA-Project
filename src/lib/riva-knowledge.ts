/**
 * RIVA Unified Institutional Knowledge, Source Provenance & Conflict Registry (v4.4).
 *
 * Connects official RVRJC datasets (`regulations_clauses`, `semester_catalogue`,
 * `syllabus_structured`, `combined_subjects_index`, `catalogue`, `notices`,
 * `academic_calendars`, `stats`, and `rvrjc-kb`) using lazy getters only
 * (NEVER eagerly loads `retrieval_index.json`), enforces strict 5-tuple identity:
 *   Regulation + Programme + Department + Subject Code + Document Type,
 * extracts regulation clause page references & rejoins split `9.25` clauses,
 * and surfaces explicit upstream source conflicts & missing fields honestly.
 */

import {
  getAcademicCalendars,
  getCatalogue,
  getCombinedSubjectsByRegCode,
  getNotices,
  getRegulationClauses,
  getSemesterCatalogue,
  getSemesterCoursesByKey,
  getSemesterCoursesByRegCode,
  getStructuredSyllabiByRegCode,
  type AcademicCalendarRow,
  type CombinedSubjectEntry,
  type RegulationBooklet,
  type RegulationClause,
  type SemesterCourseEntry,
  type StructuredSyllabus,
} from "./riva-data";
import {
  detectBranch,
  normalizeRegulation,
  normalizeSubjectCode,
  type CatalogueItem,
} from "./riva-retrieval";
import { safeExternalUrl } from "./riva-security";
import { KB, type KbChunk } from "./rvrjc-kb";

export type StrictIdentity = {
  regulation: string;
  programme: string;
  department: string;
  subjectCode: string;
  documentType: string;
};

export type ProvenanceDataset =
  | "regulations_clauses"
  | "semester_catalogue"
  | "syllabus_structured"
  | "combined_subjects_index"
  | "catalogue"
  | "retrieval_index"
  | "notices"
  | "academic_calendars"
  | "stats"
  | "rvrjc_kb";

export type SourceProvenance = {
  sourceId: string;
  dataset: ProvenanceDataset;
  title: string;
  identity: StrictIdentity;
  verificationStatus:
    "verified_official" | "downloaded_unverified" | "broken_link" | "duplicate" | "unavailable";
  clauseRef?: string | undefined;
  pageRef?: string | undefined;
  pdfUrl?: string | undefined;
  sourcePage?: string | undefined;
  publicationDate?: string | undefined;
  academicYear?: string | undefined;
  lastVerifiedDate?: string | undefined;
  documentVersion?: string | undefined;
};

export type SourceConflictKind =
  | "broken_and_available_duplicate_title"
  | "upstream_duplicate_stub"
  | "combined_vs_standalone_pdf"
  | "upstream_formula_typo"
  | "missing_official_field"
  | "multi_department_shared_code"
  | "legacy_vs_current_programme_list"
  | "internal_booklet_credit_conflict";

export type SourceConflict = {
  kind: SourceConflictKind;
  description: string;
  affectedSources: string[];
  resolutionPolicy: string;
};

/** Structural entity descriptor aligned with `SPEC.md` §3.1 `ResultEntity`. */
export type KnowledgeResultEntity = {
  index: number;
  section?: "theory" | "lab" | undefined;
  kind:
    | "semester_course"
    | "subject_doc"
    | "regulation_booklet"
    | "regulation_clause"
    | "calendar_row"
    | "notice_item"
    | "institutional_page";
  id: string;
  reg: string;
  prog: string;
  dept: string;
  sem?: number | undefined;
  code: string;
  title: string;
  docType: string;
  ltp?: string | undefined;
  credits?: string | undefined;
  pdfUrl?: string | undefined;
  sourcePage?: string | undefined;
  clause?: string | undefined;
};

export type EnrichedRegulationClause = RegulationClause & {
  pageRef?: string | undefined;
  pageNote?: "page_reference_unavailable_in_extracted_text" | undefined;
  rejoined925?: boolean | undefined;
};

export type EnrichedRegulationBooklet = Omit<RegulationBooklet, "clauses"> & {
  hasPageMarkers: boolean;
  pageMarkersCount: number;
  clauses: EnrichedRegulationClause[];
  conflicts: SourceConflict[];
};

const PAGE_MARKER_RX = /(M\.Tech\.\/Regulations\s+Page\s+(\d+)|Page\s+(\d+)\s*(?:\/|of)\s*(\d+))/gi;

const BOOKLETS_WITH_925_SPLIT = new Set([
  "R18:BTECH",
  "R16:BTECH",
  "R20:MCA",
  "R17:MCA",
  "R17:MBA",
  "R17:MTECH",
]);

type ParsedPageMarker = {
  page: number;
  total: number | undefined;
  isMtechStyle: boolean;
  hasTrailing: boolean;
};

function scanClauseMarkers(text: string): ParsedPageMarker[] {
  const found: ParsedPageMarker[] = [];
  PAGE_MARKER_RX.lastIndex = 0;
  let m: RegExpExecArray | null;
  const trimmedLen = text.trimEnd().length;
  while ((m = PAGE_MARKER_RX.exec(text)) !== null) {
    const page = Number(m[2] ?? m[3]);
    if (!Number.isFinite(page) || page <= 0) continue;
    const total = m[4] ? Number(m[4]) : undefined;
    const isMtechStyle = Boolean(m[2]);
    const hasTrailing = m.index + m[0].length < trimmedLen - 8;
    found.push({ page, total, isMtechStyle, hasTrailing });
  }
  return found;
}

/**
 * Parses sequential page markers across the 11/17 booklets in `regulations_clauses.json`
 * that carry them, and rejoins split `"9.25"` continuation clauses immediately following
 * `12.7` / `10.5` / `11.5` in R18 BTECH, R16 BTECH, R20 MCA, R17 MCA, R17 MBA, and R17 MTECH.
 */
export function enrichRegulationBooklet(booklet: RegulationBooklet): EnrichedRegulationBooklet {
  const rawClauses = booklet.clauses;
  const rawMarkers = rawClauses.map((c) => scanClauseMarkers(c.text));
  const pageMarkersCount = rawMarkers.reduce((acc, list) => acc + list.length, 0);
  const hasPageMarkers = pageMarkersCount > 0;

  let totalPages: number | undefined;
  let isMtechStyle = false;
  for (const list of rawMarkers) {
    for (const mk of list) {
      if (mk.total !== undefined) totalPages = mk.total;
      if (mk.isMtechStyle) isMtechStyle = true;
    }
  }

  // Filter out-of-order singleton page spikes (e.g. Clause 5.5 extracted out of page order)
  const inOrderEndMarkers: Array<ParsedPageMarker[] | null> = new Array(rawClauses.length).fill(
    null,
  );
  let maxSoFar = 0;
  for (let i = 0; i < rawClauses.length; i++) {
    const mks = rawMarkers[i] ?? [];
    if (mks.length === 0) continue;
    const first = mks[0];
    const last = mks[mks.length - 1];
    if (!first || !last) continue;
    let hasSmallerLater = false;
    for (let j = i + 1; j < rawClauses.length; j++) {
      const later = rawMarkers[j];
      if (later && later.length > 0 && later[0] && later[0].page < first.page) {
        hasSmallerLater = true;
        break;
      }
    }
    if (!hasSmallerLater && first.page >= maxSoFar) {
      inOrderEndMarkers[i] = mks;
      maxSoFar = last.page;
    }
  }

  const formatPageRange = (startPage: number, endPage: number): string => {
    const prefix = isMtechStyle ? "M.Tech./Regulations Page " : "Page ";
    const suffix = totalPages !== undefined ? `/${totalPages}` : "";
    return startPage === endPage
      ? `${prefix}${startPage}${suffix}`
      : `${prefix}${startPage}–${endPage}${suffix}`;
  };

  const pageMeta: Array<{
    pageRef?: string | undefined;
    pageNote?: "page_reference_unavailable_in_extracted_text" | undefined;
  }> = rawClauses.map((_, i) => {
    if (!hasPageMarkers) {
      return { pageNote: "page_reference_unavailable_in_extracted_text" };
    }
    const own = rawMarkers[i] ?? [];
    if (own.length > 0) {
      const first = own[0]!;
      const last = own[own.length - 1]!;
      const endPage =
        last.hasTrailing && (totalPages === undefined || last.page < totalPages)
          ? last.page + 1
          : last.page;
      return { pageRef: formatPageRange(first.page, endPage) };
    }
    let prevPage = 0;
    for (let k = i - 1; k >= 0; k--) {
      const mks = inOrderEndMarkers[k];
      if (mks && mks.length > 0) {
        prevPage = mks[mks.length - 1]!.page;
        break;
      }
    }
    let nextPage = totalPages ?? prevPage + 1;
    for (let k = i + 1; k < rawClauses.length; k++) {
      const mks = inOrderEndMarkers[k];
      if (mks && mks.length > 0) {
        nextPage = mks[0]!.page;
        break;
      }
    }
    const startPage = Math.max(1, prevPage === 0 ? 1 : prevPage + 1);
    const endPage = Math.max(startPage, nextPage);
    return { pageRef: formatPageRange(startPage, endPage) };
  });

  // Rejoin split "9.25" continuation clause immediately following 12.7 / 10.5 / 11.5
  const enrichedClauses: EnrichedRegulationClause[] = [];
  for (let i = 0; i < rawClauses.length; i++) {
    const curr = rawClauses[i]!;
    const meta = pageMeta[i] ?? {};
    const next = rawClauses[i + 1];
    if (
      next &&
      next.clause.trim() === "9.25" &&
      (curr.clause.trim() === "12.7" ||
        curr.clause.trim() === "10.5" ||
        curr.clause.trim() === "11.5") &&
      /Percentage\s+of\s+Marks\s*=\s*$/i.test(curr.text.trimEnd())
    ) {
      enrichedClauses.push({
        clause: curr.clause,
        text: `${curr.text.trimEnd()} 9.25 ${next.text.trimStart()}`,
        rejoined925: true,
        ...(meta.pageRef ? { pageRef: meta.pageRef } : {}),
        ...(meta.pageNote ? { pageNote: meta.pageNote } : {}),
      });
      i += 1; // Skip standalone "9.25" fragment
      continue;
    }
    // Also guard if "9.25" ever appeared standalone without matching above
    if (curr.clause.trim() === "9.25" && enrichedClauses.length > 0) {
      const prevEnriched = enrichedClauses[enrichedClauses.length - 1]!;
      if (/=\s*$/.test(prevEnriched.text.trimEnd())) {
        prevEnriched.text = `${prevEnriched.text.trimEnd()} 9.25 ${curr.text.trimStart()}`;
        prevEnriched.rejoined925 = true;
        continue;
      }
    }
    enrichedClauses.push({
      clause: curr.clause,
      text: curr.text,
      ...(meta.pageRef ? { pageRef: meta.pageRef } : {}),
      ...(meta.pageNote ? { pageNote: meta.pageNote } : {}),
    });
  }

  const conflicts: SourceConflict[] = [];
  const bookKey = `${booklet.reg.toUpperCase()}:${booklet.prog.toUpperCase()}`;
  if (bookKey === "R16:BTECH") {
    conflicts.push({
      kind: "internal_booklet_credit_conflict",
      description:
        "Official R16 B.Tech regulation PDF contains an internal credit discrepancy: Clause 5.1 states 189 total credits (with 54 lab/project credits) while Clause 12.1 states 160 credits.",
      affectedSources: [booklet.id, "Clause 5.1", "Clause 12.1"],
      resolutionPolicy:
        "Surface both verbatim clauses (Cl. 5.1: 189 credits vs Cl. 12.1: 160 credits) and advise confirming with the Examination Cell.",
    });
  }
  if (booklet.reg.toUpperCase() === "R25") {
    conflicts.push({
      kind: "upstream_formula_typo",
      description: `Official R25 ${booklet.prog} regulation PDF contains an upstream formula typo "(CGPA-0.50)x100" in Clause ${booklet.prog === "MTECH" ? "11.5" : "10.5"} (vs "(CGPA-0.50)x10" in R21 PG and R24/R26/R20 UG).`,
      affectedSources: [booklet.id, booklet.prog === "MTECH" ? "Clause 11.5" : "Clause 10.5"],
      resolutionPolicy:
        "Report the verbatim upstream clause text alongside an explicit formula-typo warning advising Examination Cell verification.",
    });
  }
  if (!hasPageMarkers) {
    conflicts.push({
      kind: "missing_official_field",
      description: `Extracted text for ${booklet.reg} ${booklet.prog} (${booklet.id}) contains 0 embedded PDF page markers.`,
      affectedSources: [booklet.id],
      resolutionPolicy:
        "Omit pageRef and return page_reference_unavailable_in_extracted_text without guessing page numbers.",
    });
  }
  if (BOOKLETS_WITH_925_SPLIT.has(bookKey)) {
    // Rejoined cleanly — no conflict emitted, metadata preserved on clause.
  }

  return {
    ...booklet,
    hasPageMarkers,
    pageMarkersCount,
    clauses: enrichedClauses,
    conflicts,
  };
}

/**
 * Resolves known catalogue title conflicts (e.g. "The Grievance Redressal Policy":
 * RIVA-DOC-00083 broken `GRC%20Policy.pdf` vs RIVA-DOC-00084 verified `SGR%20policy.pdf`).
 * NEVER returns a broken link URL as `pdfUrl`.
 */
export function resolveCatalogueConflict(
  items: CatalogueItem[],
  titleOrQuery: string,
): {
  activeItem: CatalogueItem | null;
  conflicts: SourceConflict[];
  provenance: SourceProvenance[];
} {
  const ql = titleOrQuery.toLowerCase();
  const isGrievance = /\bgrievance\b|\bsgr\b|\bgrc\b/.test(ql);
  const matching = items.filter((it) =>
    isGrievance
      ? /grievance redressal policy/i.test(it.title) ||
        it.id === "RIVA-DOC-00083" ||
        it.id === "RIVA-DOC-00084"
      : it.title.toLowerCase() === ql,
  );

  if (matching.length === 0) {
    return { activeItem: null, conflicts: [], provenance: [] };
  }

  const available = matching.filter((m) => m.avail === "available");
  const broken = matching.filter((m) => m.avail === "broken" || m.status === "broken_link");
  const dups = matching.filter((m) => m.avail === "duplicate" || m.status === "duplicate");

  available.sort(
    (a, b) =>
      Number(b.status === "verified_official") - Number(a.status === "verified_official") ||
      a.id.localeCompare(b.id),
  );
  const activeItem = available[0] ?? null;
  const conflicts: SourceConflict[] = [];
  const provenance: SourceProvenance[] = [];

  if (activeItem && broken.length > 0) {
    const brokenIds = broken.map((b) => b.id);
    conflicts.push({
      kind: "broken_and_available_duplicate_title",
      description: `"${activeItem.title}" has both broken upstream link(s) (${brokenIds.join(", ")}, e.g. GRC%20Policy.pdf -> HTTP 404/broken) and verified official file ${activeItem.id}.`,
      affectedSources: [activeItem.id, ...brokenIds],
      resolutionPolicy: `Always surface ${activeItem.id} as the active official document and never emit broken link URLs.`,
    });
  } else if (dups.length > 0 && activeItem) {
    conflicts.push({
      kind: "upstream_duplicate_stub",
      description: `"${activeItem.title}" has SHA-256 duplicate record(s): ${dups.map((d) => d.id).join(", ")}.`,
      affectedSources: [activeItem.id, ...dups.map((d) => d.id)],
      resolutionPolicy: `Use canonical available record ${activeItem.id}.`,
    });
  }

  if (activeItem) {
    const safePdf = activeItem.avail === "available" ? safeExternalUrl(activeItem.url) : "";
    const safePage = safeExternalUrl(activeItem.src);
    provenance.push({
      sourceId: activeItem.id,
      dataset: "catalogue",
      title: activeItem.title,
      identity: {
        regulation: activeItem.reg || "INSTITUTIONAL",
        programme:
          activeItem.dept === "MBA" || activeItem.dept === "MCA" || activeItem.dept === "BBA"
            ? activeItem.dept
            : "ALL",
        department: activeItem.dept || "INSTITUTIONAL",
        subjectCode: activeItem.code || "",
        documentType: activeItem.type || activeItem.cat || "Institutional Document",
      },
      verificationStatus:
        activeItem.status === "verified_official" ? "verified_official" : "downloaded_unverified",
      ...(safePdf ? { pdfUrl: safePdf } : {}),
      ...(safePage ? { sourcePage: safePage } : {}),
      ...(activeItem.pubDate ? { publicationDate: activeItem.pubDate } : {}),
    });
  }

  return { activeItem, conflicts, provenance };
}

/**
 * Inspects retrieved clause/scheme/catalogue context and returns explicit `SourceConflict[]`
 * for internal credit conflicts, upstream formula typos, missing L/T/P/credit/PDF fields,
 * combined-vs-standalone PDFs, and broken-vs-available catalogue entries.
 */
export function detectSourceConflicts(opts: {
  booklet?: RegulationBooklet | EnrichedRegulationBooklet;
  clauses?: Array<{ clause: string; text: string }>;
  semCourses?: SemesterCourseEntry[];
  combinedEntries?: CombinedSubjectEntry[];
  catalogueItems?: CatalogueItem[];
  query?: string;
}): SourceConflict[] {
  const conflicts: SourceConflict[] = [];
  const seen = new Set<string>();
  const pushUnique = (c: SourceConflict) => {
    const key = `${c.kind}:${c.affectedSources.join(",")}`;
    if (!seen.has(key)) {
      seen.add(key);
      conflicts.push(c);
    }
  };

  if (opts.booklet) {
    const enriched =
      "hasPageMarkers" in opts.booklet ? opts.booklet : enrichRegulationBooklet(opts.booklet);
    for (const c of enriched.conflicts) {
      if (
        c.kind === "internal_booklet_credit_conflict" &&
        opts.clauses &&
        opts.clauses.length > 0
      ) {
        const mentionsCredits = opts.clauses.some(
          (cl) => cl.clause === "5.1" || cl.clause === "12.1" || /\bcredits?\b/i.test(cl.text),
        );
        if (!mentionsCredits && !/\bcredits?\b/i.test(opts.query ?? "")) continue;
      }
      if (c.kind === "upstream_formula_typo" && opts.clauses && opts.clauses.length > 0) {
        const mentionsCgpa = opts.clauses.some(
          (cl) => cl.clause === "10.5" || cl.clause === "11.5" || /cgpa|percentage/i.test(cl.text),
        );
        if (!mentionsCgpa && !/\b(cgpa|percentage|conversion)\b/i.test(opts.query ?? "")) continue;
      }
      pushUnique(c);
    }
  }

  if (opts.semCourses && opts.semCourses.length > 0) {
    const missingLtp = opts.semCourses.filter((c) => !c.ltp);
    const missingCredits = opts.semCourses.filter((c) => !c.credits);
    const missingPdf = opts.semCourses.filter((c) => !c.hasPdf);

    if (missingLtp.length > 0) {
      pushUnique({
        kind: "missing_official_field",
        description: `${missingLtp.length} course(s) (${missingLtp
          .slice(0, 4)
          .map((x) => x.code || x.title)
          .join(
            ", ",
          )}) do not list L/T/P periods in the official scheme table (typical for internships, MOOCs, or dissertations).`,
        affectedSources: missingLtp
          .slice(0, 6)
          .map((x) => `${x.reg}:${x.dept}:${x.code || x.title}`),
        resolutionPolicy:
          "Display '—' / 'Unavailable in the official scheme table' without fabricating L/T/P values.",
      });
    }
    if (missingCredits.length > 0) {
      pushUnique({
        kind: "missing_official_field",
        description: `${missingCredits.length} course(s) (${missingCredits.map((x) => `${x.reg} ${x.code}`).join(", ")}) omit credit values in the official scheme table.`,
        affectedSources: missingCredits.map((x) => `${x.reg}:${x.dept}:${x.code}`),
        resolutionPolicy: "Report missing credit fields honestly without guessing.",
      });
    }
    if (missingPdf.length > 0) {
      pushUnique({
        kind: "missing_official_field",
        description: `${missingPdf.length} scheme course(s) in this selection do not have a standalone syllabus PDF published (scheme-only entries).`,
        affectedSources: missingPdf
          .slice(0, 6)
          .map((x) => `${x.reg}:${x.dept}:${x.code || x.title}`),
        resolutionPolicy:
          "Preserve scheme metadata and explicitly state when standalone PDFs are unavailable.",
      });
    }
  }

  if (opts.combinedEntries && opts.combinedEntries.length > 0) {
    for (const ce of opts.combinedEntries.slice(0, 2)) {
      pushUnique({
        kind: "combined_vs_standalone_pdf",
        description: `${ce.reg} ${ce.code} is published inside the combined official booklet "${ce.bookTitle}" rather than as a standalone single-subject PDF.`,
        affectedSources: [ce.docId, ce.code],
        resolutionPolicy:
          "Link to the official combined booklet PDF and disclose that it is a multi-subject booklet.",
      });
    }
  }

  if (opts.catalogueItems && opts.query && /\bgrievance\b|\bsgr\b|\bgrc\b/i.test(opts.query)) {
    const res = resolveCatalogueConflict(opts.catalogueItems, opts.query);
    for (const c of res.conflicts) pushUnique(c);
  }

  return conflicts;
}

export function buildKbProvenance(chunk: KbChunk): SourceProvenance {
  const safePage = safeExternalUrl(chunk.sourceUrl);
  const safePdf = safeExternalUrl(chunk.pdfUrl);
  return {
    sourceId: `KB-${chunk.id}`,
    dataset: "rvrjc_kb",
    title: chunk.topic,
    identity: {
      regulation: "INSTITUTIONAL",
      programme: "ALL",
      department: "INSTITUTIONAL",
      subjectCode: "",
      documentType: "Institutional Knowledge Page",
    },
    verificationStatus: "verified_official",
    ...(safePage ? { sourcePage: safePage } : {}),
    ...(safePdf ? { pdfUrl: safePdf } : {}),
  };
}

export type CrossDocumentResponse = {
  found: boolean;
  answer: string;
  identity: StrictIdentity;
  provenance: SourceProvenance[];
  conflicts: SourceConflict[];
  entities: KnowledgeResultEntity[];
  sourceLabel?: string | undefined;
  sourceUrl?: string | undefined;
  pdfUrl?: string | undefined;
  reason: string;
};

/**
 * Structured multi-source enrichment across official RVRJC datasets
 * (e.g., subject/semester + regulation attendance/grading/CGPA rules + academic calendar + institutional fees/links)
 * under strict (Regulation + Programme + Department + Subject Code + Document Type) identity.
 */
export async function answerCrossDocumentQuery(
  request: Request,
  rawQuery: string,
  hints: {
    reg?: string;
    prog?: string;
    dept?: string;
    sem?: number;
    code?: string;
  } = {},
): Promise<CrossDocumentResponse> {
  const q = rawQuery.trim();
  const ql = q.toLowerCase();
  const reg = normalizeRegulation(q) || hints.reg || "";
  const dept = detectBranch(q) || hints.dept || "";
  const code = hints.code || "";
  const prog =
    hints.prog ||
    (/\bm\.?\s?tech\b/i.test(ql)
      ? "MTECH"
      : /\bmba\b/i.test(ql)
        ? "MBA"
        : /\bmca\b/i.test(ql)
          ? "MCA"
          : /\bbba\b/i.test(ql)
            ? "BBA"
            : reg === "R25"
              ? "MTECH"
              : "BTECH");

  const identity: StrictIdentity = {
    regulation: reg || "INSTITUTIONAL",
    programme: prog || "ALL",
    department: dept || "INSTITUTIONAL",
    subjectCode: code || "",
    documentType: "Cross-Document Enrichment",
  };

  const provenance: SourceProvenance[] = [];
  const conflicts: SourceConflict[] = [];
  const entities: KnowledgeResultEntity[] = [];
  const sections: string[] = [];

  // Load only the lightweight indexed datasets needed (NEVER retrieval_index.json!)
  const [booklets, calendars, catalogue] = await Promise.all([
    reg ? getRegulationClauses(request) : Promise.resolve([]),
    /\b(calendar|class\s*work|mid|exam|sem\b|semester)\b/i.test(ql)
      ? getAcademicCalendars(request)
      : Promise.resolve([]),
    /\bgrievance\b|\bpolicy\b/i.test(ql) ? getCatalogue(request) : Promise.resolve([]),
  ]);

  // 1) Grievance / Catalogue conflict check
  if (catalogue.length > 0 && /\bgrievance\b/i.test(ql)) {
    const grc = resolveCatalogueConflict(catalogue, q);
    if (grc.activeItem) {
      const safePdf = safeExternalUrl(grc.activeItem.url);
      const safeSrc = safeExternalUrl(grc.activeItem.src);
      sections.push(
        `Official Grievance Redressal Policy (${grc.activeItem.id}):\n` +
          `• Title: ${grc.activeItem.title}\n` +
          `• Official PDF: ${safePdf}\n` +
          `• Source Page: ${safeSrc}`,
      );
      provenance.push(...grc.provenance);
      conflicts.push(...grc.conflicts);
      entities.push({
        index: entities.length,
        kind: "institutional_page",
        id: grc.activeItem.id,
        reg: "INSTITUTIONAL",
        prog: "ALL",
        dept: "INSTITUTIONAL",
        code: "",
        title: grc.activeItem.title,
        docType: grc.activeItem.type,
        pdfUrl: safePdf,
        sourcePage: safeSrc,
      });
    }
  }

  // 2) Subject enrichment across syllabus_structured + combined_subjects + semester_catalogue
  if (reg && code) {
    const codeKey = normalizeSubjectCode(code);
    const [stdList, combList, semList] = await Promise.all([
      getStructuredSyllabiByRegCode(request, reg, codeKey),
      getCombinedSubjectsByRegCode(request, reg, codeKey),
      getSemesterCoursesByRegCode(request, reg, codeKey),
    ]);
    const semMatch = (dept ? semList.find((s) => s.dept === dept) : undefined) ?? semList[0];
    const stdMatch = (dept ? stdList.find((s) => s.dept === dept) : undefined) ?? stdList[0];
    const combMatch = (dept ? combList.find((c) => c.dept === dept) : undefined) ?? combList[0];

    if (semMatch || stdMatch || combMatch) {
      const effDept =
        semMatch?.dept || stdMatch?.dept || combMatch?.dept || dept || "INSTITUTIONAL";
      const effTitle = semMatch?.title || stdMatch?.title || combMatch?.title || code;
      const effPdf = safeExternalUrl(
        stdMatch?.url || combMatch?.url || (semMatch?.hasPdf ? semMatch.pdfUrl : ""),
      );
      const effSrc = safeExternalUrl(semMatch?.sourcePage || stdMatch?.src || combMatch?.src);
      sections.push(
        `Course Record (${reg} · ${effDept} · ${code}):\n` +
          `• Title: ${effTitle}\n` +
          (semMatch
            ? `• Semester ${semMatch.sem} · L/T/P: ${semMatch.ltp || "—"} · Credits: ${semMatch.credits || "—"}\n`
            : "") +
          `• Official Link: ${effPdf || effSrc || "https://rvrjcce.ac.in/xacademicregulations.php"}`,
      );
      provenance.push({
        sourceId: stdMatch?.id || combMatch?.docId || `SEM-${reg}-${prog}-${effDept}-${codeKey}`,
        dataset: stdMatch
          ? "syllabus_structured"
          : combMatch
            ? "combined_subjects_index"
            : "semester_catalogue",
        title: effTitle,
        identity: {
          regulation: reg,
          programme: semMatch?.prog || prog,
          department: effDept,
          subjectCode: semMatch?.code || stdMatch?.code || code,
          documentType: semMatch?.section === "lab" ? "Lab Syllabus" : "Syllabus",
        },
        verificationStatus: "verified_official",
        ...(effPdf ? { pdfUrl: effPdf } : {}),
        ...(effSrc ? { sourcePage: effSrc } : {}),
      });
      conflicts.push(
        ...detectSourceConflicts({
          ...(semMatch ? { semCourses: [semMatch] } : {}),
          ...(combMatch ? { combinedEntries: [combMatch] } : {}),
          query: q,
        }),
      );
    }
  } else if (reg && dept && hints.sem !== undefined) {
    const semRows = await getSemesterCoursesByKey(request, reg, prog, dept, hints.sem);
    if (semRows.length > 0) {
      const srcPage = safeExternalUrl(semRows[0]?.sourcePage);
      sections.push(
        `Scheme Summary (${reg} ${prog} ${dept} Semester ${hints.sem}):\n` +
          `• Total courses: ${semRows.length} (${semRows.filter((r) => r.section === "theory").length} theory, ${semRows.filter((r) => r.section === "lab").length} lab/practical)`,
      );
      provenance.push({
        sourceId: `SEM-${reg}-${prog}-${dept}-S${hints.sem}`,
        dataset: "semester_catalogue",
        title: `${reg} ${prog} ${dept} Semester ${hints.sem} Scheme`,
        identity: {
          regulation: reg,
          programme: prog,
          department: dept,
          subjectCode: "",
          documentType: "Semester Scheme",
        },
        verificationStatus: "verified_official",
        ...(srcPage ? { sourcePage: srcPage } : {}),
      });
      conflicts.push(...detectSourceConflicts({ semCourses: semRows, query: q }));
    }
  }

  // 3) Regulation rule enrichment (attendance / grading / CGPA)
  if (reg && booklets.length > 0) {
    const book =
      booklets.find((b) => b.reg === reg && b.prog === prog) ?? booklets.find((b) => b.reg === reg);
    if (book) {
      const enriched = enrichRegulationBooklet(book);
      const wantAttend = /\b(attendance|condon|medical|shortage|eligible)\b/i.test(ql);
      const wantGrade = /\b(sgpa|cgpa|grade|grading|percentage|pass|marks|credit)\b/i.test(ql);
      const matchedClauses = enriched.clauses.filter((cl) => {
        if (
          wantAttend &&
          (cl.clause === "7.1" || cl.clause === "7.3" || /attendance|condonation/i.test(cl.text))
        ) {
          return true;
        }
        if (wantGrade && /\b(sgpa|cgpa|percentage|credit)\b/i.test(cl.text)) {
          return true;
        }
        return false;
      });
      const picked = matchedClauses.slice(0, 2);
      if (picked.length > 0) {
        const safePdf = safeExternalUrl(enriched.url);
        sections.push(
          `Regulation Rules (${enriched.reg} ${enriched.prog}):\n` +
            picked
              .map(
                (cl) =>
                  `• Clause ${cl.clause}${cl.pageRef ? ` (${cl.pageRef})` : ""}: ${cl.text.slice(0, 340)}${cl.text.length > 340 ? "…" : ""}`,
              )
              .join("\n"),
        );
        for (const cl of picked) {
          provenance.push({
            sourceId: enriched.id,
            dataset: "regulations_clauses",
            title: enriched.title,
            identity: {
              regulation: enriched.reg,
              programme: enriched.prog,
              department: "INSTITUTIONAL",
              subjectCode: "",
              documentType: "Regulation",
            },
            verificationStatus: "verified_official",
            clauseRef: cl.clause,
            ...(cl.pageRef ? { pageRef: cl.pageRef } : {}),
            ...(safePdf ? { pdfUrl: safePdf } : {}),
          });
        }
        conflicts.push(...detectSourceConflicts({ booklet: enriched, clauses: picked, query: q }));
      }
    }
  }

  // 4) Academic Calendar enrichment
  if (calendars.length > 0) {
    const calProg = prog === "BTECH" ? "BTech" : prog === "MTECH" ? "MTech" : prog;
    const calHits = calendars.filter(
      (c: AcademicCalendarRow) =>
        c.academic_year === "2026-27" &&
        (!reg || c.regulation === reg) &&
        (!calProg || c.programme.toLowerCase() === calProg.toLowerCase()),
    );
    const chosenCal = calHits[0];
    if (chosenCal) {
      const safePdf = safeExternalUrl(chosenCal.pdf_url);
      const safeSrc = safeExternalUrl(chosenCal.source_page);
      sections.push(
        `Academic Calendar (${chosenCal.academic_year} ${chosenCal.regulation} ${chosenCal.programme} ${chosenCal.year_of_study} ${chosenCal.semester_type}):\n` +
          `• Class work starts: ${chosenCal.class_work_start} · Mid-1: ${chosenCal.first_mid_start} · Mid-2: ${chosenCal.second_mid_start} · Sem-End: ${chosenCal.sem_end_exams_start}`,
      );
      provenance.push({
        sourceId: `CAL-${chosenCal.academic_year}-${chosenCal.regulation}-${chosenCal.programme}-${chosenCal.year_of_study}-${chosenCal.semester_type}`,
        dataset: "academic_calendars",
        title: `${chosenCal.academic_year} ${chosenCal.regulation} ${chosenCal.programme} ${chosenCal.year_of_study} (${chosenCal.semester_type}) Calendar`,
        identity: {
          regulation: chosenCal.regulation,
          programme: prog,
          department: "INSTITUTIONAL",
          subjectCode: "",
          documentType: "Academic Calendar",
        },
        verificationStatus: "verified_official",
        academicYear: chosenCal.academic_year,
        ...(safePdf ? { pdfUrl: safePdf } : {}),
        ...(safeSrc ? { sourcePage: safeSrc } : {}),
      });
    }
  }

  // 5) Institutional KB enrichment (fee / hostel / transport / scholarship / exam branch / portal)
  if (
    /\b(fee|hostel|bus|transport|scholarship|exam\s*branch|portal|library|placement|contact)\b/i.test(
      ql,
    )
  ) {
    const kbMatches: KbChunk[] = [];
    for (const chunk of KB) {
      if (chunk.keywords.some((kw) => ql.includes(kw))) {
        kbMatches.push(chunk);
      }
    }
    for (const km of kbMatches.slice(0, 2)) {
      sections.push(`${km.topic}:\n${km.answer.slice(0, 420)}${km.answer.length > 420 ? "…" : ""}`);
      provenance.push(buildKbProvenance(km));
    }
  }

  if (sections.length === 0) {
    return {
      found: false,
      answer: "",
      identity,
      provenance: [],
      conflicts: [],
      entities: [],
      reason: "cross_document_no_match",
    };
  }

  const primaryProv = provenance[0];
  return {
    found: true,
    answer: sections.join("\n\n"),
    identity,
    provenance,
    conflicts,
    entities,
    ...(primaryProv ? { sourceLabel: primaryProv.title } : {}),
    ...(primaryProv?.pdfUrl || primaryProv?.sourcePage
      ? { sourceUrl: primaryProv.pdfUrl ?? primaryProv.sourcePage }
      : {}),
    ...(primaryProv?.pdfUrl ? { pdfUrl: primaryProv.pdfUrl } : {}),
    reason: "cross_document_enriched",
  };
}

/** Lazily checks whether notices dataset has a matching official announcement for a regulation/department. */
export async function getLatestNoticeProvenance(
  request: Request,
  opts: { reg?: string; dept?: string; category?: string } = {},
): Promise<SourceProvenance[]> {
  const notices = await getNotices(request);
  const filtered = notices.filter(
    (n) =>
      (!opts.reg || n.regulation === opts.reg) &&
      (!opts.dept || n.department === opts.dept) &&
      (!opts.category || n.category === opts.category),
  );
  return filtered.slice(0, 3).map((n) => {
    const safePdf = safeExternalUrl(n.url);
    const safePage = safeExternalUrl(n.source_page);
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
      ...(safePage ? { sourcePage: safePage } : {}),
      ...(n.publication_date ? { publicationDate: n.publication_date } : {}),
      ...(n.academic_year ? { academicYear: n.academic_year } : {}),
    };
  });
}

/** Returns summary of official semester catalogue coverage without scanning `retrieval_index.json`. */
export async function getSemesterCoverageSummary(request: Request): Promise<{
  totalRows: number;
  combosCount: number;
  missingLtpCount: number;
  missingCreditsCount: number;
  schemeOnlyNoPdfCount: number;
}> {
  const rows = await getSemesterCatalogue(request);
  const combos = new Set(rows.map((r) => `${r.reg}:${r.prog}:${r.dept}:${r.sem}`));
  return {
    totalRows: rows.length,
    combosCount: combos.size,
    missingLtpCount: rows.filter((r) => !r.ltp).length,
    missingCreditsCount: rows.filter((r) => !r.credits).length,
    schemeOnlyNoPdfCount: rows.filter((r) => !r.hasPdf).length,
  };
}
