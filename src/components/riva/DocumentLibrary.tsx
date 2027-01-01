import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  FileText,
  Filter,
  Loader2,
  Search,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";
import type { CatalogueItem } from "@/lib/riva-retrieval";
import type { PreviewMeta } from "@/components/riva/DocumentPreviewModal";

const DEPTS = [
  "ALL", "CSE", "CSM", "CSD", "CSO", "CSBS", "AI", "AIDS", "QTC",
  "IT", "ECE", "EEE", "ME", "CE", "CHEMICAL", "MCA", "MBA", "BBA",
  "M&H", "BASIC_SCIENCES", "PHYSICS", "CHEMISTRY", "INSTITUTIONAL",
];

const REGS = ["ALL", "R26", "R25", "R24", "R21", "R20", "R18", "R17", "R16", "R12", "UNSPECIFIED"];

const CATS = [
  "all", "syllabi", "regulations", "curriculum", "academic_calendars",
  "examination", "notices", "circulars", "admissions", "placements",
  "faculty", "facilities", "forms", "other_institutional_documents",
];

const STATUSES = [
  ["all", "All statuses"],
  ["verified_official", "Verified Official"],
  ["downloaded_unverified", "Downloaded (Needs Review)"],
  ["duplicate", "Duplicate"],
  ["inaccessible", "Inaccessible / Restricted"],
  ["broken_link", "Broken Link (404)"],
  ["unavailable", "Unavailable"],
  ["skipped_privacy_review", "Privacy Excluded"],
];

const FORMATS = ["all", "pdf", "docx", "doc", "xlsx", "xls", "html", "jpg", "jpeg", "png", "gdrive"];

type ApiRes = {
  ok: boolean;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  items: CatalogueItem[];
};

function statusBadge(status: string) {
  switch (status) {
    case "verified_official":
      return { label: "Verified", cls: "bg-emerald-100 text-emerald-800" };
    case "downloaded_unverified":
      return { label: "Unverified", cls: "bg-amber-100 text-amber-800" };
    case "duplicate":
      return { label: "Duplicate", cls: "bg-slate-200 text-slate-700" };
    case "broken_link":
      return { label: "Broken Link", cls: "bg-red-100 text-red-800" };
    case "inaccessible":
      return { label: "Inaccessible", cls: "bg-rose-100 text-rose-800" };
    case "skipped_privacy_review":
      return { label: "Privacy Excluded", cls: "bg-purple-100 text-purple-800" };
    default:
      return { label: "Unavailable", cls: "bg-slate-100 text-slate-600" };
  }
}

export function DocumentLibrary({
  onPreviewUrl,
  onAskAbout,
}: {
  onPreviewUrl: (title: string, url: string, meta?: PreviewMeta) => void;
  onAskAbout: (prompt: string) => void;
}) {
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("ALL");
  const [reg, setReg] = useState("ALL");
  const [cat, setCat] = useState("all");
  const [fmt, setFmt] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ApiRes | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: "20",
        });
        if (q.trim()) params.set("q", q.trim());
        if (dept !== "ALL") params.set("dept", dept);
        if (reg !== "ALL") params.set("reg", reg);
        if (cat !== "all") params.set("cat", cat);
        if (fmt !== "all") params.set("fmt", fmt);
        if (status !== "all") params.set("status", status);

        const res = await fetch(`/api/public/documents?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as ApiRes;
        if (active) setData(json);
      } catch (e) {
        if (active && (e as Error).name !== "AbortError") {
          setError("Could not load document catalogue. Please try again.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, dept, reg, cat, fmt, status, page]);

  const resetFilters = () => {
    setQ("");
    setDept("ALL");
    setReg("ALL");
    setCat("all");
    setFmt("all");
    setStatus("all");
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-extrabold text-[#0d2a5c]">Institutional Document Library</h2>
        <p className="mt-1 text-sm text-slate-600">
          Search across all collected official RVRJC documents by exact subject code, regulation,
          department, category, file format, or verification status. Paginated server-side for fast
          access.
        </p>
      </div>

      {/* Filters Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-col gap-3 md:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Search exact subject code (e.g. CS215, R24 CS215), title, or ID..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[#0d2a5c] focus:bg-white"
            />
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Filter className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          <select
            aria-label="Filter by department"
            value={dept}
            onChange={(e) => {
              setDept(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-[#0d2a5c]"
          >
            {DEPTS.map((d) => (
              <option key={d} value={d}>
                {d === "ALL" ? "All Departments" : d}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by regulation"
            value={reg}
            onChange={(e) => {
              setReg(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-[#0d2a5c]"
          >
            {REGS.map((r) => (
              <option key={r} value={r}>
                {r === "ALL" ? "All Regulations" : r}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by category"
            value={cat}
            onChange={(e) => {
              setCat(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-[#0d2a5c]"
          >
            {CATS.map((c) => (
              <option key={c} value={c}>
                {c === "all" ? "All Categories" : c.replace(/_/g, " ")}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by format"
            value={fmt}
            onChange={(e) => {
              setFmt(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-[#0d2a5c]"
          >
            {FORMATS.map((f) => (
              <option key={f} value={f}>
                {f === "all" ? "All Formats" : f.toUpperCase()}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by verification status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-[#0d2a5c]"
          >
            {STATUSES.map(([val, lbl]) => (
              <option key={val} value={val}>
                {lbl}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="font-semibold text-slate-500">Quick:</span>
          {["R24 CS215", "R26 CS111", "R24 Regulations", "R20 Regulations"].map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => {
                setQ(chip);
                setPage(1);
              }}
              className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-semibold text-[#0d2a5c] hover:bg-[#e8f0fb]"
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      {/* Results Header */}
      <div className="flex items-center justify-between text-xs text-slate-600">
        <span>
          {loading
            ? "Searching repository..."
            : data
              ? `Showing ${data.items.length} of ${data.total.toLocaleString()} matching records (page ${data.page} of ${data.totalPages})`
              : ""}
        </span>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {loading && !data && (
        <div className="flex items-center justify-center py-12 text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Loading institutional document catalogue...
        </div>
      )}

      {!loading && data && data.items.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <FileText className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm font-bold text-slate-700">No documents match your filters</p>
          <p className="mt-1 text-xs text-slate-500">
            RIVA never substitutes unrelated documents. Try clearing a filter or checking another
            regulation.
          </p>
        </div>
      )}

      {/* List */}
      <div className="space-y-2.5">
        {data?.items.map((doc) => {
          const badge = statusBadge(doc.status);
          const canOpen = doc.avail !== "privacy_excluded" && Boolean(doc.url);
          return (
            <div
              key={doc.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-[#c9d6ea] hover:shadow-xs"
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold">
                    <span className="font-mono text-slate-500">{doc.id}</span>
                    {doc.reg && (
                      <span className="rounded bg-[#0d2a5c] px-1.5 py-0.5 text-white">
                        {doc.reg}
                      </span>
                    )}
                    <span className="rounded bg-[#e8f0fb] px-1.5 py-0.5 text-[#0d2a5c]">
                      {doc.dept}
                    </span>
                    {doc.code && (
                      <span className="rounded bg-orange-100 px-1.5 py-0.5 text-orange-900">
                        {doc.code}
                      </span>
                    )}
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">
                      {doc.type}
                    </span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 uppercase text-slate-600">
                      {doc.fmt}
                    </span>
                    <span className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 ${badge.cls}`}>
                      {doc.status === "verified_official" && <ShieldCheck className="h-3 w-3" />}
                      {badge.label}
                    </span>
                    {doc.ocr && (
                      <span className="rounded bg-sky-100 px-1.5 py-0.5 text-sky-800">OCR</span>
                    )}
                  </div>
                  <h3 className="mt-1.5 text-sm font-bold text-slate-900">{doc.title}</h3>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                    {doc.sem && <span>Semester {doc.sem}</span>}
                    {doc.grp && <span>{doc.grp}</span>}
                    {doc.year && <span>AY {doc.year}</span>}
                    {doc.pubDate && <span>Published: {doc.pubDate}</span>}
                    <span>Collected: {doc.colDate}</span>
                    {doc.ltpc && <span>L-T-P-C: {doc.ltpc}</span>}
                    {doc.credits && <span>Credits: {doc.credits}</span>}
                    {doc.sha && <span className="font-mono">SHA-256: {doc.sha}…</span>}
                    {doc.dupOf && <span>Duplicate of {doc.dupOf}</span>}
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2 pt-1 sm:pt-0">
                  {canOpen && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          onPreviewUrl(doc.title, doc.url, {
                            ...(doc.src ? { sourcePage: doc.src } : {}),
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#e8f0fb] px-2.5 py-1.5 text-xs font-bold text-[#0d2a5c] hover:bg-[#dbe7f8]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Preview
                      </button>
                      <a
                        href={doc.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0d2a5c] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#091f45]"
                      >
                        Download
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </>
                  )}
                  {doc.reg && doc.code && doc.avail === "available" && (
                    <button
                      type="button"
                      onClick={() => onAskAbout(`${doc.reg} ${doc.code} ${doc.lab ? "lab" : "syllabus"}`)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-[#0d2a5c] hover:bg-slate-50"
                    >
                      Ask RIVA
                    </button>
                  )}
                  {doc.src && (
                    <a
                      href={doc.src}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-semibold text-slate-500 hover:text-[#0d2a5c] hover:underline"
                    >
                      Source page
                    </a>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pagination */}
      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#0d2a5c] disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" /> Prev
          </button>
          <span className="text-xs font-semibold text-slate-600">
            Page {data.page} / {data.totalPages}
          </span>
          <button
            type="button"
            disabled={page >= data.totalPages}
            onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#0d2a5c] disabled:opacity-40"
          >
            Next <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
