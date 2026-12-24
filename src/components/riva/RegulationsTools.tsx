import { useState } from "react";
import { Calculator, ExternalLink, FileText, Plus, ShieldCheck, Trash2 } from "lucide-react";
import type { CatalogueItem } from "@/lib/riva-retrieval";
import { useEffect } from "react";

const REG_QUICK_LINKS = [
  ["R26 UG Regulations", "https://rvrjcce.ac.in/files/R26-UG-Regulations.pdf"],
  ["R24 UG Regulations (B.Tech)", "https://rvrjcce.ac.in/files/R24-UG-Regulations.pdf"],
  ["R24 UG Regulations (BBA)", "https://rvrjcce.ac.in/files/R24-UG-Regulations-BBA.pdf"],
  ["R25 M.Tech Regulations", "https://rvrjcce.ac.in/files/R25-MTech-Regulations.pdf"],
  ["R25 MCA Regulations", "https://rvrjcce.ac.in/files/R25-MCA-Regulations.pdf"],
  ["R25 MBA Regulations", "https://rvrjcce.ac.in/files/R25-MBA-Regulations.pdf"],
  ["R21 M.Tech Regulations", "https://rvrjcce.ac.in/files/R21-M.Tech-Regulations.pdf"],
  ["R21 MCA Regulations", "https://rvrjcce.ac.in/files/R21-MCA-Regulations.pdf"],
  ["R21 MBA Regulations", "https://rvrjcce.ac.in/files/R21-REGULATIONS-MBA.pdf"],
  ["R20 UG Regulations", "https://rvrjcce.ac.in/files/R20-UG-Regulations.pdf"],
  ["R20 MCA Regulations", "https://rvrjcce.ac.in/files/R20-MCA-Regulations.pdf"],
  ["R18 UG Regulations", "https://rvrjcce.ac.in/files/R18-UG-Regulations.pdf"],
  ["R17 M.Tech Regulations", "https://rvrjcce.ac.in/files/R17-M.Tech-Regulations.pdf"],
  ["R17 MBA Regulations", "https://rvrjcce.ac.in/files/R17-MBA-Regulations.pdf"],
  ["R17 MCA Regulations", "https://rvrjcce.ac.in/files/R17-MCA-Regulations.pdf"],
  ["R16 UG Regulations", "https://rvrjcce.ac.in/files/R16-UG-Regulations.pdf"],
  ["R12 UG Regulations", "https://rvrjcce.ac.in/files/R12-UG-Regulations.pdf"],
];

type CourseRow = { id: number; name: string; credits: string; gradePoint: string };

export function RegulationsTools({
  onPreviewUrl,
  onAskAbout,
}: {
  onPreviewUrl: (title: string, url: string) => void;
  onAskAbout: (prompt: string) => void;
}) {
  const [docs, setDocs] = useState<CatalogueItem[]>([]);
  const [rows, setRows] = useState<CourseRow[]>([
    { id: 1, name: "Subject 1", credits: "3", gradePoint: "9" },
    { id: 2, name: "Subject 2", credits: "3", gradePoint: "8" },
    { id: 3, name: "Lab 1", credits: "1.5", gradePoint: "10" },
  ]);

  useEffect(() => {
    fetch("/api/public/documents?cat=regulations&avail=available&limit=50")
      .then((r) => r.json())
      .then((d: { items?: CatalogueItem[] }) => setDocs(d.items ?? []))
      .catch(() => {});
  }, []);

  const totalCredits = rows.reduce((sum, r) => sum + (parseFloat(r.credits) || 0), 0);
  const weighted = rows.reduce(
    (sum, r) => sum + (parseFloat(r.credits) || 0) * (parseFloat(r.gradePoint) || 0),
    0,
  );
  const sgpa = totalCredits > 0 ? weighted / totalCredits : 0;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-extrabold text-[#0d2a5c]">Academic Regulations &amp; SGPA Tool</h2>
        <p className="mt-1 text-sm text-slate-600">
          Direct official regulation booklets published by R.V.R. &amp; J.C. College of Engineering
          (Autonomous). Note: RVRJC publishes R26, R25 (PG), R24, R21 (PG), R20, R18, R17 (PG), R16,
          and R12 regulations (no separate R23 regulation booklet exists on official RVRJC pages).
        </p>
      </div>

      {/* Collected Regulations */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-[#0d2a5c]">
            Official Regulation PDFs ({docs.length || REG_QUICK_LINKS.length})
          </h3>
          <a
            href="https://rvrjcce.ac.in/xacademicregulations.php"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-bold text-[#0d2a5c] hover:underline"
          >
            Official Regulations Page <ExternalLink className="h-3 w-3" />
          </a>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {(docs.length > 0
            ? docs.map((d) => ({
                key: d.id,
                title: d.title,
                reg: d.reg,
                url: d.url,
                verified: d.status === "verified_official",
              }))
            : REG_QUICK_LINKS.map(([title, url], i) => ({
                key: String(i),
                title: title!,
                reg: title!.slice(0, 3),
                url: url!,
                verified: true,
              }))
          ).map((item) => (
            <div
              key={item.key}
              className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="rounded bg-[#0d2a5c] px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {item.reg || "REG"}
                  </span>
                  {item.verified && <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />}
                </div>
                <div className="mt-1 truncate text-xs font-bold text-slate-900">{item.title}</div>
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => onPreviewUrl(item.title, item.url)}
                  className="rounded-md bg-white p-1.5 text-[#0d2a5c] ring-1 ring-slate-200 hover:bg-[#e8f0fb]"
                  title="Preview PDF"
                >
                  <FileText className="h-3.5 w-3.5" />
                </button>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-md bg-[#0d2a5c] p-1.5 text-white hover:bg-[#091f45]"
                  title="Open Official PDF"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {["R24 B.Tech attendance rules", "R24 B.Tech SGPA and CGPA rules", "R20 B.Tech regulations"].map(
            (q) => (
              <button
                key={q}
                type="button"
                onClick={() => onAskAbout(q)}
                className="rounded-full border border-[#c9d6ea] bg-[#e8f0fb] px-3 py-1 text-xs font-bold text-[#0d2a5c] hover:bg-[#dbe7f8]"
              >
                Ask RIVA: {q}
              </button>
            ),
          )}
        </div>
      </div>

      {/* Interactive SGPA Calculator */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-2 text-[#0d2a5c]">
          <Calculator className="h-5 w-5" />
          <h3 className="text-sm font-extrabold">Credit-Weighted SGPA Estimator</h3>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          General weighted-average formula: Σ(Credits × Grade Point) / Σ(Credits). Always confirm
          exact grade-point mappings and rounding rules in your batch&apos;s official regulation PDF
          above (R26 / R24 / R20 / R18).
        </p>

        <div className="mt-3 space-y-2">
          {rows.map((r) => (
            <div key={r.id} className="grid grid-cols-12 items-center gap-2">
              <input
                aria-label="Course name"
                value={r.name}
                onChange={(e) =>
                  setRows((prev) =>
                    prev.map((x) => (x.id === r.id ? { ...x, name: e.target.value } : x)),
                  )
                }
                className="col-span-5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
              />
              <input
                aria-label="Credits"
                type="number"
                step="0.5"
                min="0"
                max="10"
                value={r.credits}
                onChange={(e) =>
                  setRows((prev) =>
                    prev.map((x) => (x.id === r.id ? { ...x, credits: e.target.value } : x)),
                  )
                }
                placeholder="Credits"
                className="col-span-3 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
              />
              <input
                aria-label="Grade point"
                type="number"
                step="1"
                min="0"
                max="10"
                value={r.gradePoint}
                onChange={(e) =>
                  setRows((prev) =>
                    prev.map((x) => (x.id === r.id ? { ...x, gradePoint: e.target.value } : x)),
                  )
                }
                placeholder="GP (0-10)"
                className="col-span-3 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                aria-label="Remove row"
                onClick={() => setRows((prev) => prev.filter((x) => x.id !== r.id))}
                className="col-span-1 flex justify-center text-slate-400 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() =>
              setRows((prev) => [
                ...prev,
                { id: Date.now(), name: `Subject ${prev.length + 1}`, credits: "3", gradePoint: "8" },
              ])
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-[#0d2a5c] hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" /> Add Course
          </button>
          <div className="rounded-xl bg-[#e8f0fb] px-4 py-2 text-right">
            <div className="text-[10.5px] font-bold text-slate-600">
              Total Credits: {totalCredits.toFixed(1)}
            </div>
            <div className="text-lg font-extrabold text-[#0d2a5c]">
              SGPA: {sgpa.toFixed(2)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
