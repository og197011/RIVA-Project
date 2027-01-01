import { useEffect, useState } from "react";
import { BookOpen, ExternalLink, Eye, Loader2, ShieldCheck } from "lucide-react";
import type { CatalogueItem } from "@/lib/riva-retrieval";
import type { PreviewMeta } from "@/components/riva/DocumentPreviewModal";

const DEPT_LIST = [
  ["CSE", "Computer Science & Engineering", "CSE"],
  ["CSM", "CSE (AI & Machine Learning)", "xcsm"],
  ["CSD", "CSE (Data Science)", "CSD"],
  ["CSO", "CSE (IoT)", "CSO"],
  ["CSBS", "CS & Business Systems", "CSBS"],
  ["AI", "Artificial Intelligence", "AI"],
  ["AIDS", "AI & Data Science", "AIDS"],
  ["QTC", "Quantum Computing", "QTC"],
  ["IT", "Information Technology", "IT"],
  ["ECE", "Electronics & Communication", "ECE"],
  ["EEE", "Electrical & Electronics", "EEE"],
  ["ME", "Mechanical Engineering", "ME"],
  ["CE", "Civil Engineering", "CE"],
  ["CHEMICAL", "Chemical Engineering", "Chemical"],
  ["MCA", "Computer Applications (MCA)", "CA"],
  ["MBA", "Management Sciences (MBA/BBA)", "MBA"],
];

const REGS = ["R26", "R25", "R24", "R21", "R20", "R18", "R16", "R12", "ALL"];

export function SyllabusExplorer({
  onPreviewUrl,
  onAskAbout,
}: {
  onPreviewUrl: (title: string, url: string, meta?: PreviewMeta) => void;
  onAskAbout: (prompt: string) => void;
}) {
  const [dept, setDept] = useState("CSE");
  const [reg, setReg] = useState("R24");
  const [items, setItems] = useState<CatalogueItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const selectedMeta = DEPT_LIST.find(([code]) => code === dept);

  useEffect(() => {
    let active = true;
    const ctrl = new AbortController();
    setLoading(true);
    const params = new URLSearchParams({
      cat: "syllabi",
      dept,
      avail: "available",
      limit: "100",
    });
    if (reg !== "ALL") params.set("reg", reg);
    fetch(`/api/public/documents?${params.toString()}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((d: { total?: number; items?: CatalogueItem[] }) => {
        if (active) {
          setItems(d.items ?? []);
          setTotal(d.total ?? 0);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      ctrl.abort();
    };
  }, [dept, reg]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-extrabold text-[#0d2a5c]">Syllabus &amp; Subject Explorer</h2>
        <p className="mt-1 text-sm text-slate-600">
          Pick your exact department and regulation to browse individual theory &amp; lab syllabus
          PDFs. RVRJC is autonomous — always check the regulation printed on your admission batch
          (R26, R25 PG, R24, R21 PG, R20, R18, R16, R12).
        </p>
      </div>

      {/* Controls */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-[#0d2a5c]">Department</label>
            <select
              value={dept}
              onChange={(e) => setDept(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold outline-none focus:border-[#0d2a5c]"
            >
              {DEPT_LIST.map(([code, name]) => (
                <option key={code} value={code}>
                  {code} — {name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[#0d2a5c]">Regulation</label>
            <div className="flex flex-wrap gap-1.5">
              {REGS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReg(r)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    reg === r
                      ? "bg-[#0d2a5c] text-white"
                      : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-[#e8f0fb]"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        </div>
        {selectedMeta && (
          <div className="mt-3 flex flex-wrap gap-2">
            <a
              href={`https://rvrjcce.ac.in/${selectedMeta[2]}/schemeandsyllabus.php`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#e2761b] px-3 py-1.5 text-xs font-bold text-white hover:brightness-95"
            >
              Official {dept} Scheme &amp; Syllabus Page <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <span className="inline-flex items-center text-xs font-semibold text-slate-600">
              {loading ? "Loading..." : `${total} collected syllabus files for ${dept}${reg !== "ALL" ? ` (${reg})` : ""}`}
            </span>
          </div>
        )}
      </div>

      {loading && (
        <div className="flex items-center justify-center py-10 text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading syllabi...
        </div>
      )}

      {!loading && items.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <BookOpen className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm font-bold text-slate-700">
            No individual syllabus PDFs collected for {dept} ({reg})
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Try switching to ALL regulations or opening the official department scheme &amp; syllabus
            page above (some older regulations are published only as combined booklets).
          </p>
        </div>
      )}

      {!loading && items.length > 0 && (
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 transition hover:border-[#c9d6ea]"
            >
              <div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold">
                  {item.reg && (
                    <span className="rounded bg-[#0d2a5c] px-1.5 py-0.5 text-white">
                      {item.reg}
                    </span>
                  )}
                  {item.code && (
                    <span className="rounded bg-orange-100 px-1.5 py-0.5 text-orange-900">
                      {item.code}
                    </span>
                  )}
                  <span
                    className={`rounded px-1.5 py-0.5 ${
                      item.lab ? "bg-indigo-100 text-indigo-800" : "bg-sky-100 text-sky-800"
                    }`}
                  >
                    {item.lab ? "LAB" : "THEORY"}
                  </span>
                  {item.sem && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">
                      Sem {item.sem}
                    </span>
                  )}
                  {item.grp && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">
                      {item.grp}
                    </span>
                  )}
                  {item.status === "verified_official" && (
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  )}
                </div>
                <div className="mt-1.5 text-xs font-bold leading-snug text-slate-900">
                  {item.title}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onPreviewUrl(item.title, item.url, {
                      ...(item.src ? { sourcePage: item.src } : {}),
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-[#e8f0fb] px-2.5 py-1 text-[11px] font-bold text-[#0d2a5c]"
                >
                  <Eye className="h-3 w-3" /> Preview
                </button>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0d2a5c] px-2.5 py-1 text-[11px] font-bold text-white"
                >
                  PDF <ExternalLink className="h-3 w-3" />
                </a>
                {item.reg && item.code && (
                  <button
                    type="button"
                    onClick={() =>
                      onAskAbout(`${item.reg} ${item.code} ${item.lab ? "lab" : "syllabus"}`)
                    }
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-[#0d2a5c] hover:bg-slate-50"
                  >
                    Ask RIVA
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
