import { useEffect, useState } from "react";
import {
  Bell,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Loader2,
  Search,
} from "lucide-react";
import type { PreviewMeta } from "@/components/riva/DocumentPreviewModal";
import type { NoticeItem } from "@/lib/riva-retrieval";

const DEPTS = [
  "ALL",
  "INSTITUTIONAL",
  "CSE",
  "ECE",
  "EEE",
  "IT",
  "ME",
  "CE",
  "CHEMICAL",
  "CSM",
  "CSD",
  "CSO",
  "CSBS",
  "AI",
  "AIDS",
  "QTC",
  "MCA",
  "MBA",
  "BBA",
];
const REGS = ["ALL", "R26", "R25", "R24", "R21", "R20", "R18", "R17", "R16", "R12"];
const CATS = [
  ["all", "All Categories"],
  ["examination", "Examinations"],
  ["academic_calendars", "Academic Calendars"],
  ["notices", "Notices"],
  ["circulars", "Circulars & Newsletters"],
  ["admissions", "Admissions"],
  ["placements", "Placements"],
];
const MONTHS = [
  ["", "All Months"],
  ["01", "Jan"],
  ["02", "Feb"],
  ["03", "Mar"],
  ["04", "Apr"],
  ["05", "May"],
  ["06", "Jun"],
  ["07", "Jul"],
  ["08", "Aug"],
  ["09", "Sep"],
  ["10", "Oct"],
  ["11", "Nov"],
  ["12", "Dec"],
];
const YEARS = ["", "2026", "2025", "2024", "2023", "2022", "2021", "2020", "2019", "2018"];

type ApiRes = {
  ok: boolean;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  items: NoticeItem[];
};

export function NoticesPanel({
  onPreviewUrl,
}: {
  onPreviewUrl?: ((title: string, url: string, meta?: PreviewMeta) => void) | undefined;
} = {}) {
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("ALL");
  const [reg, setReg] = useState("ALL");
  const [cat, setCat] = useState("all");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ApiRes | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page: String(page), limit: "20", sort });
        if (q.trim()) params.set("q", q.trim());
        if (dept !== "ALL") params.set("dept", dept);
        if (reg !== "ALL") params.set("reg", reg);
        if (cat !== "all") params.set("cat", cat);
        if (month) params.set("month", month);
        if (year) params.set("year", year);
        const res = await fetch(`/api/public/notices?${params.toString()}`, {
          signal: controller.signal,
        });
        if (res.ok && active) {
          setData((await res.json()) as ApiRes);
        }
      } catch {
        // ignore abort
      } finally {
        if (active) setLoading(false);
      }
    }, 150);
    return () => {
      active = false;
      clearTimeout(t);
      controller.abort();
    };
  }, [q, dept, reg, cat, month, year, sort, page]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-extrabold text-[#0d2a5c]">
          Notices, Circulars &amp; Notifications
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Filter official examination notifications, academic calendars, circulars, newsletters, and
          institutional notices. Publication dates are always shown separately from collection
          dates.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search notices by keyword (e.g. supplementary, holiday, R24, calendar)..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[#0d2a5c] focus:bg-white"
          />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <select
            aria-label="Department"
            value={dept}
            onChange={(e) => {
              setDept(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-semibold"
          >
            {DEPTS.map((d) => (
              <option key={d} value={d}>
                {d === "ALL" ? "All Depts" : d}
              </option>
            ))}
          </select>
          <select
            aria-label="Regulation"
            value={reg}
            onChange={(e) => {
              setReg(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-semibold"
          >
            {REGS.map((r) => (
              <option key={r} value={r}>
                {r === "ALL" ? "All Regs" : r}
              </option>
            ))}
          </select>
          <select
            aria-label="Category"
            value={cat}
            onChange={(e) => {
              setCat(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-semibold"
          >
            {CATS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <select
            aria-label="Month"
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-semibold"
          >
            {MONTHS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <select
            aria-label="Year"
            value={year}
            onChange={(e) => {
              setYear(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-semibold"
          >
            {YEARS.map((y) => (
              <option key={y} value={y}>
                {y || "All Years"}
              </option>
            ))}
          </select>
          <select
            aria-label="Sort order"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-semibold"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </div>
      </div>

      <div className="text-xs text-slate-600">
        {loading
          ? "Filtering notices..."
          : data
            ? `${data.total.toLocaleString()} official notices found`
            : ""}
      </div>

      {loading && !data && (
        <div className="flex items-center justify-center py-10 text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading notices...
        </div>
      )}

      <div className="space-y-2.5">
        {data?.items.map((n) => (
          <div
            key={n.id}
            className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-start sm:justify-between"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold">
                <span className="inline-flex items-center gap-1 rounded bg-[#e8f0fb] px-1.5 py-0.5 text-[#0d2a5c]">
                  <Bell className="h-3 w-3" /> {n.category.replace(/_/g, " ")}
                </span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">
                  {n.department}
                </span>
                {n.regulation && (
                  <span className="rounded bg-[#0d2a5c] px-1.5 py-0.5 text-white">
                    {n.regulation}
                  </span>
                )}
              </div>
              <h3 className="mt-1.5 text-sm font-bold text-slate-900">{n.title}</h3>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                  <Calendar className="h-3 w-3 text-[#e2761b]" />
                  {n.publication_date
                    ? `Published: ${n.publication_date}`
                    : "Publication date not printed on source"}
                </span>
                <span>Collected: {n.collection_date}</span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {n.url && onPreviewUrl && (
                <button
                  type="button"
                  onClick={() =>
                    onPreviewUrl(n.title, n.url, {
                      ...(n.source_page ? { sourcePage: n.source_page } : {}),
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0d2a5c] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#091f45]"
                >
                  <FileText className="h-3 w-3" /> Preview
                </button>
              )}
              {n.url && !onPreviewUrl && (
                <a
                  href={n.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0d2a5c] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#091f45]"
                >
                  Open <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {n.url && onPreviewUrl && (
                <a
                  href={n.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open official notice in new tab"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#0d2a5c] hover:text-[#0d2a5c]"
                >
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {n.source_page && n.source_page !== n.url && (
                <a
                  href={n.source_page}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-semibold text-slate-500 hover:text-[#0d2a5c] hover:underline"
                >
                  Source
                </a>
              )}
            </div>
          </div>
        ))}
      </div>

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
