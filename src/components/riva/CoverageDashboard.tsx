import { useEffect, useState } from "react";
import { Database, Loader2, ShieldCheck } from "lucide-react";
import type { RivaStats } from "@/lib/riva-data";

export function CoverageDashboard() {
  const [stats, setStats] = useState<RivaStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/public/stats")
      .then((r) => r.json())
      .then((d: RivaStats & { ok?: boolean }) => {
        if (d.ok) setStats(d);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading institutional coverage census...
      </div>
    );
  }
  if (!stats) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Coverage statistics are not available yet.
      </div>
    );
  }

  const statCards = [
    ["Pages Crawled", `${stats.pages_ok} / ${stats.pages_visited}`, "Official HTML pages"],
    ["Discovered Docs", stats.total_catalogue_entries.toLocaleString(), "Total tracked records"],
    ["Unique Collected", stats.available_unique_files.toLocaleString(), `${stats.total_mb} MB preserved`],
    ["Verified Official", stats.verified_official.toLocaleString(), "Text + magic + URL verified"],
    ["Needs Review", stats.downloaded_unverified_needs_review.toLocaleString(), "Downloaded, unverified"],
    ["OCR Processed", stats.ocr_used.toLocaleString(), "Scanned PDFs & images"],
    ["Duplicates", stats.duplicates.toLocaleString(), "Deduplicated by SHA-256"],
    ["Notices Indexed", stats.notices_total.toLocaleString(), "Circulars & announcements"],
  ];

  const renderTable = (title: string, data: Record<string, number>) => (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <h3 className="mb-2.5 text-sm font-extrabold text-[#0d2a5c]">{title}</h3>
      <div className="space-y-1.5">
        {Object.entries(data).map(([k, v]) => {
          const max = Math.max(1, ...Object.values(data));
          const pct = Math.max(3, Math.round((v / max) * 100));
          return (
            <div key={k} className="grid grid-cols-12 items-center gap-2 text-xs">
              <span className="col-span-4 truncate font-semibold text-slate-700">{k}</span>
              <div className="col-span-6 h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-[#0d2a5c]" style={{ width: `${pct}%` }} />
              </div>
              <span className="col-span-2 text-right font-bold text-slate-900">
                {v.toLocaleString()}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-extrabold text-[#0d2a5c]">
          Institutional Coverage &amp; Verification Census
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Honest, machine-generated traceability report across all publicly accessible official
          RVRJC sources. Unavailable, broken, duplicate, and privacy-excluded items are never
          counted as collected.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {statCards.map(([label, val, sub]) => (
          <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              {label}
            </div>
            <div className="mt-1 text-2xl font-extrabold text-[#0d2a5c]">{val}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">{sub}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {renderTable("By Verification Status", stats.by_verification_status)}
        {renderTable("By Regulation", stats.by_regulation)}
        {renderTable("By Department", stats.by_department)}
        {renderTable("By Document Category", stats.by_category)}
        {renderTable("By File Format", stats.by_file_format)}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs">
          <div className="mb-2 flex items-center gap-1.5 text-sm font-extrabold text-[#0d2a5c]">
            <Database className="h-4 w-4" /> Knowledge Base Provenance
          </div>
          <dl className="space-y-2">
            <div>
              <dt className="font-bold text-slate-700">Active Layer (Additive)</dt>
              <dd className="text-slate-600">RIVA Institutional KB v4.0.0</dd>
            </div>
            <div>
              <dt className="font-bold text-slate-700">KB v4 SHA-256</dt>
              <dd className="break-all font-mono text-[10.5px] text-slate-600">
                {stats.kb_v4_sha256}
              </dd>
            </div>
            <div>
              <dt className="font-bold text-slate-700">Historical Canonical KB V3</dt>
              <dd className="text-slate-600">{stats.historical_kb_v3_ref} (preserved, never overwritten)</dd>
            </div>
            <div>
              <dt className="font-bold text-slate-700">Historical KB V3 SHA-256</dt>
              <dd className="break-all font-mono text-[10.5px] text-slate-600">
                {stats.historical_kb_v3_sha256}
              </dd>
            </div>
            <div>
              <dt className="flex items-center gap-1 font-bold text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" /> Unavailable / Excluded Transparency
              </dt>
              <dd className="text-slate-600">
                Broken links: {stats.broken_links} · Inaccessible: {stats.inaccessible} ·
                Unavailable: {stats.unavailable} · Privacy-excluded student/alumni lists:{" "}
                {stats.privacy_excluded}
              </dd>
            </div>
            <div>
              <dt className="font-bold text-slate-700">Generated At (UTC)</dt>
              <dd className="text-slate-600">{stats.generated_at_utc}</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
