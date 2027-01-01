import type { CatalogueItem, NoticeItem, RetrievalDoc } from "./riva-retrieval";
import type { FacultyDirectory, SiteDirectory } from "./riva-faculty";

export type RivaStats = {
  generated_at_utc: string;
  kb_v4_sha256: string;
  historical_kb_v3_ref: string;
  historical_kb_v3_sha256: string;
  historical_kb_v3_status: string;
  total_discovered_candidates: number;
  total_catalogue_entries: number;
  available_unique_files: number;
  duplicates: number;
  broken_links: number;
  inaccessible: number;
  unavailable: number;
  privacy_excluded: number;
  parsed_usable_text: number;
  verified_official: number;
  downloaded_unverified_needs_review: number;
  ocr_used: number;
  notices_total: number;
  pages_visited: number;
  pages_ok: number;
  pages_failed: number;
  total_mb: number;
  by_department: Record<string, number>;
  by_regulation: Record<string, number>;
  by_category: Record<string, number>;
  by_file_format: Record<string, number>;
  by_verification_status: Record<string, number>;
};

export type RegulationClause = { clause: string; text: string };
export type RegulationBooklet = {
  id: string;
  title: string;
  reg: string;
  prog: string;
  url: string;
  src: string;
  clauses_count: number;
  clauses: RegulationClause[];
};

export type SyllabusUnit = { unit: string; heading: string; topics: string };
export type StructuredSyllabus = {
  id: string;
  reg: string;
  dept: string;
  code: string;
  lab: boolean;
  title: string;
  url: string;
  src: string;
  sem: string;
  grp: string;
  ltpc: string;
  credits: string;
  units: SyllabusUnit[];
  objectives: string;
  outcomes: string;
  textbooks: string;
  experiments: string;
};

export type CombinedSubjectEntry = {
  code: string;
  rawCode: string;
  reg: string;
  dept: string;
  title: string;
  lab: boolean;
  docId: string;
  bookTitle: string;
  url: string;
  src: string;
  has_units: boolean;
  snippet: string;
};

export type AcademicCalendarRow = {
  academic_year: string;
  regulation: string;
  level: string;
  programme: string;
  year_of_study: string;
  semester_type: string;
  class_work_start: string;
  first_mid_start: string;
  last_working_day: string;
  second_mid_start: string;
  sem_end_exams_start: string;
  pdf_url: string;
  source_page: string;
};

export type SemesterCourseType =
  | "theory"
  | "lab"
  | "integrated"
  | "sec"
  | "project"
  | "mandatory"
  | "moocs"
  | "activity";

export type SemesterCourseEntry = {
  reg: string;
  prog: string;
  dept: string;
  sem: number;
  code: string;
  title: string;
  l: number;
  t: number;
  p: number;
  ltp: string;
  credits: string;
  category: string;
  courseType: SemesterCourseType;
  section: "theory" | "lab";
  isTrailing: boolean;
  hasPdf: boolean;
  pdfUrl: string;
  sourcePage: string;
};

let cachedCatalogue: CatalogueItem[] | null = null;
let cachedCataloguePromise: Promise<CatalogueItem[]> | null = null;
let cachedRetrieval: RetrievalDoc[] | null = null;
let cachedRetrievalPromise: Promise<RetrievalDoc[]> | null = null;
let cachedNotices: NoticeItem[] | null = null;
let cachedNoticesPromise: Promise<NoticeItem[]> | null = null;
let cachedStats: RivaStats | null = null;
let cachedStatsPromise: Promise<RivaStats | null> | null = null;
let cachedRegClauses: RegulationBooklet[] | null = null;
let cachedRegClausesPromise: Promise<RegulationBooklet[]> | null = null;
let cachedSyllabi: StructuredSyllabus[] | null = null;
let cachedSyllabiPromise: Promise<StructuredSyllabus[]> | null = null;
let cachedSyllabiByRC: Map<string, StructuredSyllabus[]> | null = null;
let cachedCombined: CombinedSubjectEntry[] | null = null;
let cachedCombinedPromise: Promise<CombinedSubjectEntry[]> | null = null;
let cachedCombinedByRC: Map<string, CombinedSubjectEntry[]> | null = null;
let cachedCalendars: AcademicCalendarRow[] | null = null;
let cachedCalendarsPromise: Promise<AcademicCalendarRow[]> | null = null;
let cachedSemCat: SemesterCourseEntry[] | null = null;
let cachedSemCatPromise: Promise<SemesterCourseEntry[]> | null = null;
let cachedSemCatByKey: Map<string, SemesterCourseEntry[]> | null = null;
let cachedSemCatByRegCode: Map<string, SemesterCourseEntry[]> | null = null;
let cachedSemCatByCode: Map<string, SemesterCourseEntry[]> | null = null;
let cachedFacultyDir: FacultyDirectory | null = null;
let cachedFacultyDirPromise: Promise<FacultyDirectory | null> | null = null;
let cachedSiteDir: SiteDirectory | null = null;
let cachedSiteDirPromise: Promise<SiteDirectory | null> | null = null;

async function loadPublicJson<T>(request: Request, path: string): Promise<T | null> {
  try {
    const url = new URL(path, request.url);
    const res = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return (await res.json()) as T;
  } catch {
    // Fall through to filesystem fallback for Node runtime / test harness
  }

  try {
    const fsMod = await import("node:fs/promises");
    const pathMod = await import("node:path");
    const filePath = pathMod.join(process.cwd(), "public", path.replace(/^\//, ""));
    const raw = await fsMod.readFile(filePath, "utf-8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function getCatalogue(request: Request): Promise<CatalogueItem[]> {
  if (cachedCatalogue) return Promise.resolve(cachedCatalogue);
  if (cachedCataloguePromise) return cachedCataloguePromise;
  cachedCataloguePromise = loadPublicJson<CatalogueItem[]>(request, "/data/catalogue.json")
    .then((data) => {
      if (Array.isArray(data) && data.length > 0) {
        cachedCatalogue = data;
        return data;
      }
      return [];
    })
    .finally(() => {
      if (!cachedCatalogue) cachedCataloguePromise = null;
    });
  return cachedCataloguePromise;
}

export function getRetrievalIndex(request: Request): Promise<RetrievalDoc[]> {
  if (cachedRetrieval) return Promise.resolve(cachedRetrieval);
  if (cachedRetrievalPromise) return cachedRetrievalPromise;
  cachedRetrievalPromise = loadPublicJson<RetrievalDoc[]>(request, "/data/retrieval_index.json")
    .then((data) => {
      if (Array.isArray(data) && data.length > 0) {
        cachedRetrieval = data;
        return data;
      }
      return [];
    })
    .finally(() => {
      if (!cachedRetrieval) cachedRetrievalPromise = null;
    });
  return cachedRetrievalPromise;
}

export function getNotices(request: Request): Promise<NoticeItem[]> {
  if (cachedNotices) return Promise.resolve(cachedNotices);
  if (cachedNoticesPromise) return cachedNoticesPromise;
  cachedNoticesPromise = loadPublicJson<NoticeItem[]>(request, "/data/notices.json")
    .then((data) => {
      if (Array.isArray(data) && data.length > 0) {
        cachedNotices = data;
        return data;
      }
      return [];
    })
    .finally(() => {
      if (!cachedNotices) cachedNoticesPromise = null;
    });
  return cachedNoticesPromise;
}

export function getStats(request: Request): Promise<RivaStats | null> {
  if (cachedStats) return Promise.resolve(cachedStats);
  if (cachedStatsPromise) return cachedStatsPromise;
  cachedStatsPromise = loadPublicJson<RivaStats>(request, "/data/stats.json")
    .then((data) => {
      if (data && typeof data === "object") {
        cachedStats = data;
        return data;
      }
      return null;
    })
    .finally(() => {
      if (!cachedStats) cachedStatsPromise = null;
    });
  return cachedStatsPromise;
}

export function getRegulationClauses(request: Request): Promise<RegulationBooklet[]> {
  if (cachedRegClauses) return Promise.resolve(cachedRegClauses);
  if (cachedRegClausesPromise) return cachedRegClausesPromise;
  cachedRegClausesPromise = loadPublicJson<RegulationBooklet[]>(request, "/data/regulations_clauses.json")
    .then((data) => {
      if (Array.isArray(data) && data.length > 0) {
        cachedRegClauses = data;
        return data;
      }
      return [];
    })
    .finally(() => {
      if (!cachedRegClauses) cachedRegClausesPromise = null;
    });
  return cachedRegClausesPromise;
}

function normKey(reg: string, code: string): string {
  return `${reg.toUpperCase()}:${code.toUpperCase().replace(/[\s\-_./]+/g, "")}`;
}

export function getStructuredSyllabi(request: Request): Promise<StructuredSyllabus[]> {
  if (cachedSyllabi) return Promise.resolve(cachedSyllabi);
  if (cachedSyllabiPromise) return cachedSyllabiPromise;
  cachedSyllabiPromise = loadPublicJson<StructuredSyllabus[]>(request, "/data/syllabus_structured.json")
    .then((data) => {
      if (Array.isArray(data) && data.length > 0) {
        cachedSyllabi = data;
        const idx = new Map<string, StructuredSyllabus[]>();
        for (const s of data) {
          const k = normKey(s.reg, s.code);
          const arr = idx.get(k);
          if (arr) arr.push(s);
          else idx.set(k, [s]);
        }
        cachedSyllabiByRC = idx;
        return data;
      }
      return [];
    })
    .finally(() => {
      if (!cachedSyllabi) cachedSyllabiPromise = null;
    });
  return cachedSyllabiPromise;
}

export async function getStructuredSyllabiByRegCode(
  request: Request,
  reg: string,
  codeKey: string,
): Promise<StructuredSyllabus[]> {
  await getStructuredSyllabi(request);
  return cachedSyllabiByRC?.get(normKey(reg, codeKey)) ?? [];
}

export function getCombinedSubjects(request: Request): Promise<CombinedSubjectEntry[]> {
  if (cachedCombined) return Promise.resolve(cachedCombined);
  if (cachedCombinedPromise) return cachedCombinedPromise;
  cachedCombinedPromise = loadPublicJson<CombinedSubjectEntry[]>(request, "/data/combined_subjects_index.json")
    .then((data) => {
      if (Array.isArray(data) && data.length > 0) {
        cachedCombined = data;
        const idx = new Map<string, CombinedSubjectEntry[]>();
        for (const c of data) {
          const k = normKey(c.reg, c.code);
          const arr = idx.get(k);
          if (arr) arr.push(c);
          else idx.set(k, [c]);
        }
        cachedCombinedByRC = idx;
        return data;
      }
      return [];
    })
    .finally(() => {
      if (!cachedCombined) cachedCombinedPromise = null;
    });
  return cachedCombinedPromise;
}

export async function getCombinedSubjectsByRegCode(
  request: Request,
  reg: string,
  codeKey: string,
): Promise<CombinedSubjectEntry[]> {
  await getCombinedSubjects(request);
  return cachedCombinedByRC?.get(normKey(reg, codeKey)) ?? [];
}

export function getAcademicCalendars(request: Request): Promise<AcademicCalendarRow[]> {
  if (cachedCalendars) return Promise.resolve(cachedCalendars);
  if (cachedCalendarsPromise) return cachedCalendarsPromise;
  cachedCalendarsPromise = loadPublicJson<AcademicCalendarRow[]>(request, "/data/academic_calendars.json")
    .then((data) => {
      if (Array.isArray(data) && data.length > 0) {
        cachedCalendars = data;
        return data;
      }
      return [];
    })
    .finally(() => {
      if (!cachedCalendars) cachedCalendarsPromise = null;
    });
  return cachedCalendarsPromise;
}

function expandSemCodes(rawCode: string): string[] {
  const clean = rawCode.toUpperCase().trim();
  if (!clean) return [];
  if (!clean.includes("/")) return [clean];
  const m = clean.match(/^([A-Z/]+?)(\d{2,3}[A-Z]?)$/);
  if (!m?.[1] || !m[2]) return [clean];
  const prefixes = m[1].split("/").filter(Boolean);
  return prefixes.length > 0 ? prefixes.map((p) => `${p}${m[2]}`) : [clean];
}

export function getSemesterCatalogue(request: Request): Promise<SemesterCourseEntry[]> {
  if (cachedSemCat) return Promise.resolve(cachedSemCat);
  if (cachedSemCatPromise) return cachedSemCatPromise;
  cachedSemCatPromise = loadPublicJson<SemesterCourseEntry[]>(request, "/data/semester_catalogue.json")
    .then((data) => {
      if (Array.isArray(data) && data.length > 0) {
        cachedSemCat = data;
        const idx = new Map<string, SemesterCourseEntry[]>();
        const rcIdx = new Map<string, SemesterCourseEntry[]>();
        const cIdx = new Map<string, SemesterCourseEntry[]>();
        const pushMap = (map: Map<string, SemesterCourseEntry[]>, k: string, entry: SemesterCourseEntry) => {
          const arr = map.get(k);
          if (arr) arr.push(entry);
          else map.set(k, [entry]);
        };
        for (const e of data) {
          const k = `${e.reg.toUpperCase()}:${e.prog.toUpperCase()}:${e.dept.toUpperCase()}:${e.sem}`;
          pushMap(idx, k, e);
          if (e.code) {
            const expanded = expandSemCodes(e.code);
            // Put exact code matches ahead of slash-shared constituent aliases
            for (const c of expanded) {
              const nk = c.toUpperCase().replace(/[\s\-_./]+/g, "");
              pushMap(rcIdx, `${e.reg.toUpperCase()}:${nk}`, e);
              pushMap(cIdx, nk, e);
            }
          }
        }
        // Sort exact code entries ahead of slash-delimited shared entries
        for (const [key, arr] of rcIdx.entries()) {
          const target = key.split(":")[1] ?? "";
          arr.sort((a, b) => Number(a.code.includes("/")) - Number(b.code.includes("/")) || Number(a.code.toUpperCase() !== target) - Number(b.code.toUpperCase() !== target));
        }
        for (const [target, arr] of cIdx.entries()) {
          arr.sort((a, b) => Number(a.code.includes("/")) - Number(b.code.includes("/")) || Number(a.code.toUpperCase() !== target) - Number(b.code.toUpperCase() !== target));
        }
        cachedSemCatByKey = idx;
        cachedSemCatByRegCode = rcIdx;
        cachedSemCatByCode = cIdx;
        return data;
      }
      return [];
    })
    .finally(() => {
      if (!cachedSemCat) cachedSemCatPromise = null;
    });
  return cachedSemCatPromise;
}

export async function getSemesterCoursesByKey(
  request: Request,
  reg: string,
  prog: string,
  dept: string,
  sem: number,
): Promise<SemesterCourseEntry[]> {
  await getSemesterCatalogue(request);
  return cachedSemCatByKey?.get(`${reg.toUpperCase()}:${prog.toUpperCase()}:${dept.toUpperCase()}:${sem}`) ?? [];
}

export async function getSemesterCoursesByRegCode(
  request: Request,
  reg: string,
  codeKey: string,
): Promise<SemesterCourseEntry[]> {
  await getSemesterCatalogue(request);
  return cachedSemCatByRegCode?.get(normKey(reg, codeKey)) ?? [];
}

export async function getSemesterCoursesByCode(
  request: Request,
  codeKey: string,
): Promise<SemesterCourseEntry[]> {
  await getSemesterCatalogue(request);
  const nk = codeKey.toUpperCase().replace(/[\s\-_./]+/g, "");
  return cachedSemCatByCode?.get(nk) ?? [];
}

export function getFacultyDirectory(request: Request): Promise<FacultyDirectory | null> {
  if (cachedFacultyDir) return Promise.resolve(cachedFacultyDir);
  if (cachedFacultyDirPromise) return cachedFacultyDirPromise;
  cachedFacultyDirPromise = loadPublicJson<FacultyDirectory>(
    request,
    "/data/faculty_directory.json",
  )
    .then((data) => {
      if (data && Array.isArray(data.people) && data.people.length > 0) {
        cachedFacultyDir = data;
        return data;
      }
      return null;
    })
    .finally(() => {
      if (!cachedFacultyDir) cachedFacultyDirPromise = null;
    });
  return cachedFacultyDirPromise;
}

export function getSiteDirectory(request: Request): Promise<SiteDirectory | null> {
  if (cachedSiteDir) return Promise.resolve(cachedSiteDir);
  if (cachedSiteDirPromise) return cachedSiteDirPromise;
  cachedSiteDirPromise = loadPublicJson<SiteDirectory>(request, "/data/site_directory.json")
    .then((data) => {
      if (data && Array.isArray(data.pages) && data.pages.length > 0) {
        cachedSiteDir = data;
        return data;
      }
      return null;
    })
    .finally(() => {
      if (!cachedSiteDir) cachedSiteDirPromise = null;
    });
  return cachedSiteDirPromise;
}
