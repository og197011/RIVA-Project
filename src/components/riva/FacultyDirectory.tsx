import { useEffect, useMemo, useState } from "react";
import {
  Bot,
  Building2,
  Crown,
  ExternalLink,
  GraduationCap,
  LayoutGrid,
  List,
  Mail,
  Phone,
  Search,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import {
  isHodDesignation,
  type DepartmentSummary,
  type FacultyPerson,
} from "@/lib/riva-faculty";

type FacultyApiResponse = {
  ok: boolean;
  generated_at_utc: string;
  official_helpline: string;
  totals: {
    all_people: number;
    faculty: number;
    supporting_staff: number;
    admin_staff: number;
    leadership: number;
    profiles_fetched_ok: number;
    profiles_with_subjects: number;
  };
  departmentHods: DepartmentSummary[];
  people: FacultyPerson[];
};

type RoleFilter = "all" | "hod" | "faculty" | "supporting_staff" | "admin_staff" | "leadership";

function safeUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export function FacultyDirectory({ onAskAbout }: { onAskAbout: (prompt: string) => void }) {
  const [data, setData] = useState<FacultyApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [deptFilter, setDeptFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [showHodShowcase, setShowHodShowcase] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/public/faculty")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d: FacultyApiResponse) => {
        if (!active) return;
        if (d?.ok) setData(d);
        else setError("Faculty directory is currently unavailable.");
      })
      .catch(() => {
        if (active) setError("Could not load faculty directory. Please try again.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const hodCount = useMemo(() => {
    if (!data) return 0;
    return data.departmentHods.filter((d) => d.hods.length > 0).length;
  }, [data]);

  const uniqueHodPeopleCount = useMemo(() => {
    if (!data) return 0;
    return data.people.filter((p) => p.roleType === "faculty" && isHodDesignation(p.designation))
      .length;
  }, [data]);

  const filteredPeople = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.people.filter((p) => {
      if (deptFilter !== "ALL" && p.departmentCode !== deptFilter) return false;
      if (roleFilter === "hod") {
        if (!(p.roleType === "faculty" && isHodDesignation(p.designation))) return false;
      } else if (roleFilter !== "all" && p.roleType !== roleFilter) {
        return false;
      }
      if (!q) return true;
      const hay = `${p.name} ${p.designation} ${p.department} ${p.departmentCode} ${p.qualification} ${p.subjects} ${p.researchInterests} ${p.officialEmail}`.toLowerCase();
      return hay.includes(q);
    });
  }, [data, deptFilter, roleFilter, search]);

  const deptOptions = useMemo(() => {
    if (!data) return [];
    return [
      ...data.departmentHods.map((d) => ({
        code: d.departmentCode,
        label: `${d.departmentCode} — ${d.department} (${d.facultyCount + d.supportingCount})`,
      })),
      {
        code: "ADMIN",
        label: `ADMIN — Leadership & Administrative Office (${data.totals.admin_staff + data.totals.leadership})`,
      },
    ];
  }, [data]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-36 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center text-sm text-amber-900">
        {error ?? "Faculty directory unavailable."}
      </div>
    );
  }

  const verifiedDate = data.generated_at_utc ? data.generated_at_utc.slice(0, 10) : "";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-[#0d2a5c]">
            All Departments — HODs &amp; Full Faculty Directory
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Verified public records from{" "}
            <a
              href="https://rvrjcce.ac.in/xstaffdirectory.php"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#0d5bd8] underline underline-offset-2 hover:text-[#083e99]"
            >
              rvrjcce.ac.in
            </a>{" "}
            across all <strong>{data.departmentHods.length}</strong> departments — official contact
            details only (no personal mobile numbers).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-800">
            <ShieldCheck className="h-3.5 w-3.5" />
            Verified {verifiedDate}
          </span>
          <button
            type="button"
            onClick={() => onAskAbout("All HODs list")}
            className="inline-flex items-center gap-1 rounded-full bg-[#0d2a5c] px-3 py-1 text-white transition hover:bg-[#091f45]"
          >
            <Bot className="h-3.5 w-3.5" /> Ask RIVA: All HODs
          </button>
        </div>
      </div>

      {/* Live Totals Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
          <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
            Total Indexed
          </div>
          <div className="mt-0.5 text-xl font-extrabold text-[#0d2a5c]">
            {data.totals.all_people}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
          <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
            Dept HODs
          </div>
          <div className="mt-0.5 text-xl font-extrabold text-[#e2761b]">
            {hodCount} / {data.departmentHods.length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
          <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
            Faculty Profiles
          </div>
          <div className="mt-0.5 text-xl font-extrabold text-[#0d2a5c]">
            {data.totals.profiles_fetched_ok}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
          <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
            Supporting Staff
          </div>
          <div className="mt-0.5 text-xl font-extrabold text-emerald-700">
            {data.totals.supporting_staff}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
          <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
            Admin &amp; Leadership
          </div>
          <div className="mt-0.5 text-xl font-extrabold text-[#0d2a5c]">
            {data.totals.admin_staff + data.totals.leadership}
          </div>
        </div>
      </div>

      {/* All 19 Departments — HODs Showcase */}
      <section className="rounded-2xl border border-[#c9d6ea] bg-[#f4f8ff] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Crown className="h-4 w-4 text-[#e2761b]" />
            <h3 className="text-sm font-extrabold uppercase tracking-wide text-[#0d2a5c]">
              Heads of Department — All {data.departmentHods.length} Departments
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setShowHodShowcase((v) => !v)}
            className="text-xs font-bold text-[#0d2a5c] hover:underline"
          >
            {showHodShowcase ? "Hide HOD Grid" : "Show HOD Grid"}
          </button>
        </div>

        {showHodShowcase && (
          <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.departmentHods.map((dept) => {
              const hod = dept.hods[0];
              const profUrl = safeUrl(hod?.profileUrl || dept.facultySourcePage);
              return (
                <div
                  key={dept.departmentCode}
                  className="flex flex-col rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs transition hover:border-[#0d2a5c]/40 hover:shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-[#e8f0fb] px-2.5 py-0.5 text-[10.5px] font-extrabold text-[#0d2a5c]">
                      {dept.departmentCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDeptFilter(dept.departmentCode);
                        setRoleFilter("faculty");
                        setSearch("");
                        document
                          .getElementById("riva-full-faculty-list")
                          ?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }}
                      className="text-[11px] font-bold text-[#0d5bd8] hover:underline"
                    >
                      {dept.facultyCount} faculty · {dept.supportingCount} staff →
                    </button>
                  </div>

                  <div className="mt-2 text-[11px] font-medium text-slate-500">
                    {dept.department}
                  </div>

                  {hod ? (
                    <>
                      <div className="mt-1 text-sm font-extrabold text-slate-900">{hod.name}</div>
                      <div className="text-[11.5px] font-medium text-[#e2761b]">
                        {hod.designation}
                      </div>
                      {hod.qualification && (
                        <div className="mt-0.5 text-[11px] text-slate-600">
                          {hod.qualification}
                        </div>
                      )}
                      <div className="mt-2 space-y-1 text-[11.5px]">
                        {hod.officialEmail ? (
                          <a
                            href={`mailto:${hod.officialEmail}`}
                            className="flex items-center gap-1.5 truncate font-medium text-[#0d5bd8] underline underline-offset-2 hover:text-[#083e99]"
                          >
                            <Mail className="h-3 w-3 shrink-0" />
                            <span className="truncate">{hod.officialEmail}</span>
                          </a>
                        ) : (
                          <div className="text-slate-400">Official email: Not given on website</div>
                        )}
                        {hod.officeExt && (
                          <div className="flex items-center gap-1.5 text-slate-700">
                            <Phone className="h-3 w-3 shrink-0" />
                            {hod.officeExt}
                          </div>
                        )}
                      </div>
                      <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
                        {profUrl && (
                          <a
                            href={profUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full border border-[#c9d6ea] bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-[#0d2a5c] hover:bg-[#e8f0fb]"
                          >
                            Profile <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => onAskAbout(`${hod.name} details`)}
                          className="inline-flex items-center gap-1 rounded-full bg-[#0d2a5c] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#091f45]"
                        >
                          <Bot className="h-3 w-3" /> Ask RIVA
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="mt-2 text-xs text-slate-500">Not given on the website</div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Full Interactive Faculty & Staff Browser */}
      <section id="riva-full-faculty-list" className="scroll-mt-24 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-lg font-extrabold text-[#0d2a5c]">
            <Users className="h-5 w-5" />
            Full Faculty &amp; Staff List ({filteredPeople.length} shown)
          </h3>
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-bold transition ${
                viewMode === "cards"
                  ? "bg-[#0d2a5c] text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-bold transition ${
                viewMode === "table"
                  ? "bg-[#0d2a5c] text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <List className="h-3.5 w-3.5" /> Table
            </button>
          </div>
        </div>

        {/* Role filter pills */}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["all", `All (${data.totals.all_people})`],
              ["hod", `HODs (${uniqueHodPeopleCount})`],
              ["faculty", `Faculty (${data.people.filter((p) => p.roleType === "faculty").length})`],
              ["supporting_staff", `Supporting Staff (${data.totals.supporting_staff})`],
              ["admin_staff", `Admin Staff (${data.totals.admin_staff})`],
              ["leadership", `Leadership (${data.totals.leadership})`],
            ] as Array<[RoleFilter, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setRoleFilter(id)}
              className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                roleFilter === id
                  ? "border-[#0d2a5c] bg-[#0d2a5c] text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:border-[#0d2a5c]/40 hover:bg-slate-50"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Search + Department dropdown */}
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, department, designation, subject, qualification, or email..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0d2a5c] focus:outline-none"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="relative sm:w-80">
            <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              aria-label="Filter by department"
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm font-medium text-slate-800 focus:border-[#0d2a5c] focus:outline-none"
            >
              <option value="ALL">All 19 Departments + Admin</option>
              {deptOptions.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Active filter clear bar */}
        {(deptFilter !== "ALL" || roleFilter !== "all" || search) && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span>
              Showing <strong>{filteredPeople.length}</strong> of {data.totals.all_people} records
            </span>
            <button
              type="button"
              onClick={() => {
                setDeptFilter("ALL");
                setRoleFilter("all");
                setSearch("");
              }}
              className="font-bold text-[#0d5bd8] hover:underline"
            >
              Reset filters
            </button>
          </div>
        )}

        {/* Empty state */}
        {filteredPeople.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
            No matching faculty or staff found. Try clearing your search or choosing another
            department. Official helpline: <strong>{data.official_helpline}</strong>.
          </div>
        ) : viewMode === "cards" ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {filteredPeople.map((p) => {
              const hodBadge = p.roleType === "faculty" && isHodDesignation(p.designation);
              const profUrl = safeUrl(p.profileUrl);
              const srcUrl = safeUrl(p.sourcePage);
              return (
                <article
                  key={p.id}
                  className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-[#c9d6ea] hover:shadow-sm"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-[#e8f0fb] px-2.5 py-0.5 text-[10.5px] font-extrabold text-[#0d2a5c]">
                      {p.departmentCode}
                    </span>
                    {hodBadge && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-extrabold text-amber-900">
                        <Crown className="h-3 w-3" /> HOD
                      </span>
                    )}
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                      {p.roleType.replace("_", " ")}
                    </span>
                  </div>

                  <h4 className="mt-2 text-[15px] font-extrabold text-slate-900">{p.name}</h4>
                  <div className="text-xs font-semibold text-[#0d2a5c]">
                    {p.designation || "Not given on the website"}
                  </div>
                  <div className="text-[11.5px] text-slate-500">{p.department}</div>

                  {(p.qualification || p.experience) && (
                    <div className="mt-2 flex items-start gap-1.5 text-[11.5px] text-slate-700">
                      <GraduationCap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span>
                        {p.qualification || "Not given"}
                        {p.experience ? ` · ${p.experience}` : ""}
                      </span>
                    </div>
                  )}

                  {p.subjects && (
                    <div className="mt-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11.5px] leading-snug text-slate-700">
                      <strong className="text-slate-900">Subjects:</strong> {p.subjects}
                    </div>
                  )}

                  <div className="mt-2.5 space-y-1 text-[11.5px]">
                    {p.officialEmail && (
                      <a
                        href={`mailto:${p.officialEmail}`}
                        className="flex items-center gap-1.5 font-medium text-[#0d5bd8] underline underline-offset-2 hover:text-[#083e99] break-all"
                      >
                        <Mail className="h-3.5 w-3.5 shrink-0" />
                        <span>{p.officialEmail}</span>
                      </a>
                    )}
                    {p.officeExt && (
                      <div className="flex items-center gap-1.5 text-slate-700">
                        <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span>{p.officeExt}</span>
                      </div>
                    )}
                  </div>

                  {p.otherLinks && p.otherLinks.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {p.otherLinks.map((lnk) => {
                        const safe = safeUrl(lnk.url);
                        if (!safe) return null;
                        return (
                          <a
                            key={lnk.url}
                            href={safe}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10.5px] font-semibold text-[#0d5bd8] hover:border-[#0d5bd8]/40 hover:bg-[#eef4ff]"
                          >
                            {lnk.label} <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        );
                      })}
                    </div>
                  )}

                  <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
                    {profUrl ? (
                      <a
                        href={profUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-[#c9d6ea] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0d2a5c] hover:bg-[#e8f0fb]"
                      >
                        Official Profile <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : srcUrl ? (
                      <a
                        href={srcUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-[#c9d6ea] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0d2a5c] hover:bg-[#e8f0fb]"
                      >
                        Dept Page <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onAskAbout(`${p.name} details`)}
                      className="inline-flex items-center gap-1 rounded-full bg-[#0d2a5c] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#091f45]"
                    >
                      <Bot className="h-3 w-3" /> Ask RIVA
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">#</th>
                  <th className="px-3 py-2.5">Name</th>
                  <th className="px-3 py-2.5">Dept</th>
                  <th className="px-3 py-2.5">Designation</th>
                  <th className="px-3 py-2.5">Qualification</th>
                  <th className="px-3 py-2.5">Official Contact</th>
                  <th className="px-3 py-2.5">Links</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPeople.map((p, idx) => {
                  const profUrl = safeUrl(p.profileUrl);
                  const srcUrl = safeUrl(p.sourcePage);
                  const hodBadge = p.roleType === "faculty" && isHodDesignation(p.designation);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 text-slate-500">{idx + 1}</td>
                      <td className="px-3 py-2.5 font-bold text-slate-900">
                        {p.name}{" "}
                        {hodBadge && (
                          <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                            HOD
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-[#0d2a5c]">
                        {p.departmentCode}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{p.designation || "—"}</td>
                      <td className="px-3 py-2.5 text-slate-600">{p.qualification || "—"}</td>
                      <td className="px-3 py-2.5">
                        {p.officialEmail ? (
                          <a
                            href={`mailto:${p.officialEmail}`}
                            className="font-medium text-[#0d5bd8] underline hover:text-[#083e99]"
                          >
                            {p.officialEmail}
                          </a>
                        ) : (
                          <span className="text-slate-400">Not given</span>
                        )}
                        {p.officeExt ? (
                          <div className="text-[11px] text-slate-500">{p.officeExt}</div>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {(profUrl || srcUrl) && (
                            <a
                              href={profUrl || srcUrl || "#"}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 font-bold text-[#0d5bd8] hover:underline"
                            >
                              {profUrl ? "Profile" : "Page"} <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => onAskAbout(`${p.name} details`)}
                            className="rounded-full bg-[#0d2a5c] px-2 py-0.5 text-[10.5px] font-bold text-white hover:bg-[#091f45]"
                          >
                            Ask
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
