import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  BookMarked,
  Calculator,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileText,
  GraduationCap,
  Percent,
  Plus,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import type { CatalogueItem, NoticeItem } from "@/lib/riva-retrieval";
import {
  CALC_REGULATION_IDS,
  REGULATION_SPECS,
  calculateAttendance,
  calculateCgpa,
  calculateCie,
  calculateCreditProgress,
  calculateSeeTargets,
  calculateSgpa,
  convertCgpaToPercentage,
  type CalcRegulationId,
  type CalcResult,
} from "@/lib/riva-calculators";

const REG_QUICK_LINKS: Array<[string, string]> = [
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

type CompanionTab = "sgpa" | "cgpa" | "cie_see" | "attendance" | "planning" | "booklets";
type SgpaInputMode = "grade" | "marks" | "gp";

type CourseRow = {
  id: number;
  name: string;
  credits: string;
  grade: string;
  marks: string;
  gradePoint: string;
};

type SemesterRow = {
  id: number;
  semester: string;
  credits: string;
  sgpa: string;
};

const PLANNING_MILESTONES = [
  {
    stage: "Year 1 (Sem 1–2)",
    detail:
      "Complete foundational science/engineering core; maintain >=75% attendance and check Year 2 promotion rules.",
  },
  {
    stage: "Year 2 (Sem 3–4)",
    detail:
      "Check Honors / Minor eligibility (CGPA >= 8.0 / no backlogs up to Sem 3 per R24/R26 Cl. 15.1) and summer internship.",
  },
  {
    stage: "Year 3 (Sem 5–6)",
    detail:
      "Track Skill Enhancement Courses (SEC), MOOC credit transfers, and industry summer internship requirements.",
  },
  {
    stage: "Year 4 (Sem 7–8)",
    detail:
      "Complete final-semester internship/project work and verify full 160 (or 120 LE) + optional +20 Honors/Minor credits.",
  },
];

function ResultMetadataFooter<T>({ result }: { result: CalcResult<T> }) {
  return (
    <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-3">
      <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
        {result.disclaimer}
      </div>

      {result.warnings.length > 0 && (
        <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950">
          {result.warnings.map((w, idx) => (
            <div key={idx} className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {result.steps.length > 0 && (
        <details className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
          <summary className="cursor-pointer font-bold text-[#0d2a5c]">
            View Calculation Steps ({result.steps.length})
          </summary>
          <div className="mt-2 space-y-1.5 border-t border-slate-200 pt-2">
            {result.steps.map((s, idx) => (
              <div key={idx} className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold text-slate-700">{s.label}</span>
                <span className="text-slate-500">{s.formula}</span>
                <span className="font-bold text-[#0d2a5c]">{s.result}</span>
              </div>
            ))}
          </div>
        </details>
      )}

      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
        <span className="font-bold text-slate-600">Citations:</span>
        {result.clauseCitations.map((c) => (
          <span
            key={c}
            className="rounded-md bg-[#e8f0fb] px-2 py-0.5 font-semibold text-[#0d2a5c]"
          >
            {c}
          </span>
        ))}
      </div>
    </div>
  );
}

export function RegulationsTools({
  onPreviewUrl,
  onAskAbout,
}: {
  onPreviewUrl: (title: string, url: string) => void;
  onAskAbout: (prompt: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<CompanionTab>("sgpa");
  const [regulation, setRegulation] = useState<CalcRegulationId>("R24_BTECH");
  const [docs, setDocs] = useState<CatalogueItem[]>([]);
  const [calendarNotices, setCalendarNotices] = useState<NoticeItem[]>([]);

  // SGPA state
  const [sgpaMode, setSgpaMode] = useState<SgpaInputMode>("grade");
  const [courses, setCourses] = useState<CourseRow[]>([
    { id: 1, name: "Subject 1 (Theory)", credits: "3", grade: "A", marks: "84", gradePoint: "9" },
    { id: 2, name: "Subject 2 (Theory)", credits: "3", grade: "B", marks: "76", gradePoint: "8" },
    { id: 3, name: "Core Lab 1", credits: "1.5", grade: "A+", marks: "92", gradePoint: "10" },
  ]);

  // CGPA & % converter state
  const [semesters, setSemesters] = useState<SemesterRow[]>([
    { id: 1, semester: "Semester 1", credits: "20", sgpa: "8.45" },
    { id: 2, semester: "Semester 2", credits: "20.5", sgpa: "8.72" },
    { id: 3, semester: "Semester 3", credits: "21.5", sgpa: "8.90" },
  ]);
  const [manualCgpaInput, setManualCgpaInput] = useState("");

  // CIE & SEE target state
  const [mid1, setMid1] = useState("16");
  const [mid2, setMid2] = useState("14");
  const [assignOrQuiz, setAssignOrQuiz] = useState("6");
  const [assign2, setAssign2] = useState("9");
  const [quizMarks, setQuizMarks] = useState("4");
  const [cieAttendancePct, setCieAttendancePct] = useState("87");
  const [courseType, setCourseType] = useState<"theory" | "practical">("theory");

  // Attendance state
  const [attendedClasses, setAttendedClasses] = useState("68");
  const [conductedClasses, setConductedClasses] = useState("95");
  const [subAttended, setSubAttended] = useState("18");
  const [subConducted, setSubConducted] = useState("30");
  const [pgProgramme, setPgProgramme] = useState<"MBA" | "MTECH" | "MCA">("MBA");

  // Academic planning state
  const [completedCredits, setCompletedCredits] = useState("82");
  const [lateralEntry, setLateralEntry] = useState(false);
  const [honorsMinor, setHonorsMinor] = useState(false);

  useEffect(() => {
    fetch("/api/public/documents?cat=regulations&avail=available&limit=50")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items?: CatalogueItem[] } | null) => {
        if (d?.items) setDocs(d.items);
      })
      .catch(() => {});
    fetch("/api/public/notices?cat=academic_calendars&limit=6&sort=newest")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items?: NoticeItem[] } | null) => {
        if (d?.items) setCalendarNotices(d.items);
      })
      .catch(() => {});
  }, []);

  const spec = REGULATION_SPECS[regulation];

  const sgpaResult = useMemo(
    () =>
      calculateSgpa(
        regulation,
        courses.map((c) => {
          const credits = parseFloat(c.credits) || 0;
          if (sgpaMode === "marks") {
            return { name: c.name, credits, marks: parseFloat(c.marks) || 0 };
          }
          if (sgpaMode === "gp") {
            return { name: c.name, credits, gradePoint: parseFloat(c.gradePoint) || 0 };
          }
          return { name: c.name, credits, grade: c.grade };
        }),
      ),
    [regulation, courses, sgpaMode],
  );

  const cgpaResult = useMemo(
    () =>
      calculateCgpa(
        regulation,
        semesters.map((s) => ({
          semester: s.semester,
          credits: parseFloat(s.credits) || 0,
          sgpa: parseFloat(s.sgpa) || 0,
        })),
      ),
    [regulation, semesters],
  );

  const cgpaForConversion =
    manualCgpaInput.trim() !== "" ? parseFloat(manualCgpaInput) || 0 : cgpaResult.value.cgpa;

  const percentageResult = useMemo(
    () => convertCgpaToPercentage(regulation, cgpaForConversion),
    [regulation, cgpaForConversion],
  );

  const cieResult = useMemo(() => {
    const midMax =
      spec.cieScheme === "R25_R21_PG" || spec.cieScheme === "R20_MCA_R17_PG"
        ? 30
        : spec.cieScheme === "R26_BTECH" || spec.cieScheme === "R24_BBA"
          ? 20
          : 18;
    return calculateCie(regulation, {
      mid1: parseFloat(mid1) || 0,
      mid2: parseFloat(mid2) || 0,
      midMax,
      assignmentOrQuiz: parseFloat(assignOrQuiz) || 0,
      assignment2: parseFloat(assign2) || 0,
      quiz: parseFloat(quizMarks) || 0,
      attendancePct: parseFloat(cieAttendancePct) || 0,
    });
  }, [regulation, spec.cieScheme, mid1, mid2, assignOrQuiz, assign2, quizMarks, cieAttendancePct]);

  const seeTargetsResult = useMemo(
    () => calculateSeeTargets(regulation, cieResult.value.cieMarks, courseType),
    [regulation, cieResult.value.cieMarks, courseType],
  );

  const attendanceResult = useMemo(
    () =>
      calculateAttendance(
        regulation,
        parseInt(attendedClasses, 10) || 0,
        parseInt(conductedClasses, 10) || 0,
        {
          pgProgramme,
          ...(regulation === "R20_BTECH" || regulation === "R21_PG" || regulation === "R17_PG"
            ? {
                subjectAttended: parseInt(subAttended, 10) || 0,
                subjectConducted: parseInt(subConducted, 10) || 0,
              }
            : {}),
        },
      ),
    [regulation, attendedClasses, conductedClasses, subAttended, subConducted, pgProgramme],
  );

  const creditProgressResult = useMemo(
    () =>
      calculateCreditProgress(regulation, parseFloat(completedCredits) || 0, {
        lateralEntry,
        honorsOrMinor: honorsMinor,
        programmeVariant: pgProgramme,
      }),
    [regulation, completedCredits, lateralEntry, honorsMinor, pgProgramme],
  );

  const tabs: Array<{ id: CompanionTab; label: string; icon: typeof Calculator }> = [
    { id: "sgpa", label: "SGPA Estimator", icon: Calculator },
    { id: "cgpa", label: "CGPA & %", icon: Percent },
    { id: "cie_see", label: "CIE & SEE Targets", icon: Award },
    { id: "attendance", label: "Attendance", icon: ClipboardList },
    { id: "planning", label: "Credit & Calendar Plan", icon: CalendarCheck },
    { id: "booklets", label: "Official PDFs (17)", icon: BookMarked },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold text-[#0d2a5c]">
            Academic Regulations &amp; Student Calculators
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Regulation-aware estimators grounded in official RVRJC booklets (R26, R25 PG, R24, R21
            PG, R20, R18, R17 PG, R16, R12). No separate R23 booklet exists on RVRJC pages.
          </p>
        </div>

        <div className="shrink-0">
          <label
            htmlFor="calc-reg-select"
            className="mb-1 block text-[10.5px] font-bold uppercase tracking-wide text-slate-500"
          >
            Active Regulation
          </label>
          <select
            id="calc-reg-select"
            value={regulation}
            onChange={(e) => setRegulation(e.target.value as CalcRegulationId)}
            className="w-full rounded-xl border border-[#c9d6ea] bg-[#e8f0fb] px-3 py-2 text-xs font-extrabold text-[#0d2a5c] sm:w-60"
          >
            {CALC_REGULATION_IDS.map((id) => (
              <option key={id} value={id}>
                {REGULATION_SPECS[id].label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                active
                  ? "bg-[#0d2a5c] text-white shadow-xs"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: SGPA Estimator */}
      {activeTab === "sgpa" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-[#0d2a5c]">
                SGPA Estimator — {spec.label}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Pass threshold: {spec.totalPassPct}% aggregate ({spec.theorySeePassPct}% theory SEE
                / {spec.practicalSeePassPct}% practical SEE). Scale:{" "}
                {spec.gradeBands.map((b) => `${b.grade}(${b.points})`).join(", ")}.
              </p>
            </div>
            <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
              {(
                [
                  ["grade", "Letter Grade"],
                  ["marks", "Marks (0-100)"],
                  ["gp", "Grade Point"],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSgpaMode(m)}
                  className={`rounded-md px-2.5 py-1 transition ${
                    sgpaMode === m ? "bg-[#0d2a5c] text-white" : "text-slate-600"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 space-y-2">
            {courses.map((r) => (
              <div key={r.id} className="grid grid-cols-12 items-center gap-2">
                <input
                  aria-label="Course name"
                  value={r.name}
                  onChange={(e) =>
                    setCourses((prev) =>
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
                  max="12"
                  value={r.credits}
                  onChange={(e) =>
                    setCourses((prev) =>
                      prev.map((x) => (x.id === r.id ? { ...x, credits: e.target.value } : x)),
                    )
                  }
                  placeholder="Credits"
                  className="col-span-3 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                />
                {sgpaMode === "grade" && (
                  <select
                    aria-label="Letter grade"
                    value={r.grade}
                    onChange={(e) =>
                      setCourses((prev) =>
                        prev.map((x) => (x.id === r.id ? { ...x, grade: e.target.value } : x)),
                      )
                    }
                    className="col-span-3 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-bold text-[#0d2a5c]"
                  >
                    {spec.gradeBands.map((b) => (
                      <option key={b.grade} value={b.grade}>
                        {b.grade} ({b.points})
                      </option>
                    ))}
                  </select>
                )}
                {sgpaMode === "marks" && (
                  <input
                    aria-label="Total marks out of 100"
                    type="number"
                    min="0"
                    max="100"
                    value={r.marks}
                    onChange={(e) =>
                      setCourses((prev) =>
                        prev.map((x) => (x.id === r.id ? { ...x, marks: e.target.value } : x)),
                      )
                    }
                    placeholder="Marks /100"
                    className="col-span-3 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                  />
                )}
                {sgpaMode === "gp" && (
                  <input
                    aria-label="Grade point"
                    type="number"
                    min="0"
                    max="10"
                    step="1"
                    value={r.gradePoint}
                    onChange={(e) =>
                      setCourses((prev) =>
                        prev.map((x) => (x.id === r.id ? { ...x, gradePoint: e.target.value } : x)),
                      )
                    }
                    placeholder="GP (0-10)"
                    className="col-span-3 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                  />
                )}
                <button
                  type="button"
                  aria-label="Remove course"
                  onClick={() => setCourses((prev) => prev.filter((x) => x.id !== r.id))}
                  className="col-span-1 flex justify-center text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() =>
                setCourses((prev) => [
                  ...prev,
                  {
                    id: Date.now(),
                    name: `Course ${prev.length + 1}`,
                    credits: "3",
                    grade: spec.gradeBands[1]?.grade ?? "A",
                    marks: "82",
                    gradePoint: "9",
                  },
                ])
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-[#0d2a5c] hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" /> Add Course
            </button>

            <div className="rounded-xl bg-[#e8f0fb] px-4 py-2 text-right">
              <div className="text-[10.5px] font-bold text-slate-600">
                Counted Credits: {sgpaResult.value.totalCredits.toFixed(1)} · Passed:{" "}
                {sgpaResult.value.passedCredits.toFixed(1)}
              </div>
              <div className="text-lg font-extrabold text-[#0d2a5c]">
                Estimated SGPA: {sgpaResult.value.sgpa.toFixed(2)}
              </div>
            </div>
          </div>

          <ResultMetadataFooter result={sgpaResult} />
        </section>
      )}

      {/* Tab 2: Cumulative CGPA & Percentage Converter */}
      {activeTab === "cgpa" && (
        <div className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-extrabold text-[#0d2a5c]">
              Multi-Semester Cumulative CGPA — {spec.label}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Weighted across completed semesters: Σ(Semester Credits × SGPA) / Σ(Semester Credits).
            </p>

            <div className="mt-3 space-y-2">
              {semesters.map((s) => (
                <div key={s.id} className="grid grid-cols-12 items-center gap-2">
                  <input
                    aria-label="Semester label"
                    value={s.semester}
                    onChange={(e) =>
                      setSemesters((prev) =>
                        prev.map((x) => (x.id === s.id ? { ...x, semester: e.target.value } : x)),
                      )
                    }
                    className="col-span-5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    aria-label="Semester credits"
                    type="number"
                    step="0.5"
                    min="0"
                    max="40"
                    value={s.credits}
                    onChange={(e) =>
                      setSemesters((prev) =>
                        prev.map((x) => (x.id === s.id ? { ...x, credits: e.target.value } : x)),
                      )
                    }
                    placeholder="Credits"
                    className="col-span-3 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    aria-label="Semester SGPA"
                    type="number"
                    step="0.01"
                    min="0"
                    max="10"
                    value={s.sgpa}
                    onChange={(e) =>
                      setSemesters((prev) =>
                        prev.map((x) => (x.id === s.id ? { ...x, sgpa: e.target.value } : x)),
                      )
                    }
                    placeholder="SGPA"
                    className="col-span-3 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    aria-label="Remove semester"
                    onClick={() => setSemesters((prev) => prev.filter((x) => x.id !== s.id))}
                    className="col-span-1 flex justify-center text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() =>
                  setSemesters((prev) => [
                    ...prev,
                    {
                      id: Date.now(),
                      semester: `Semester ${prev.length + 1}`,
                      credits: "20",
                      sgpa: "8.50",
                    },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-[#0d2a5c] hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" /> Add Semester
              </button>
              <div className="rounded-xl bg-[#e8f0fb] px-4 py-2 text-right">
                <div className="text-[10.5px] font-bold text-slate-600">
                  Total Credits: {cgpaResult.value.totalCredits.toFixed(1)}
                </div>
                <div className="text-lg font-extrabold text-[#0d2a5c]">
                  Estimated CGPA: {cgpaResult.value.cgpa.toFixed(2)}
                </div>
              </div>
            </div>

            <ResultMetadataFooter result={cgpaResult} />
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-extrabold text-[#0d2a5c]">
              CGPA to Equivalent Percentage — {spec.label}
            </h3>
            <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <label
                  htmlFor="cgpa-override-input"
                  className="mb-1 block text-xs font-bold text-slate-700"
                >
                  CGPA (leave blank to use {cgpaResult.value.cgpa.toFixed(2)} above)
                </label>
                <input
                  id="cgpa-override-input"
                  type="number"
                  step="0.01"
                  min="0"
                  max="10"
                  value={manualCgpaInput}
                  onChange={(e) => setManualCgpaInput(e.target.value)}
                  placeholder={cgpaResult.value.cgpa.toFixed(2)}
                  className="w-48 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold text-[#0d2a5c]"
                />
              </div>

              <div className="rounded-xl bg-[#e8f0fb] px-4 py-2 text-right">
                <div className="text-[10.5px] font-bold text-slate-600">
                  {percentageResult.value.formulaText}
                </div>
                <div className="text-lg font-extrabold text-[#0d2a5c]">
                  {percentageResult.value.supported && percentageResult.value.percentage !== null
                    ? `${percentageResult.value.percentage.toFixed(2)}%`
                    : "Not Officially Published"}
                </div>
              </div>
            </div>
            <ResultMetadataFooter result={percentageResult} />
          </section>
        </div>
      )}

      {/* Tab 3: CIE & SEE Target Marks Estimator */}
      {activeTab === "cie_see" && (
        <div className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-extrabold text-[#0d2a5c]">
              Internal Assessment (CIE / Sessional) Estimator — {spec.label}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Max CIE: {spec.cieMax} · Max SEE: {spec.seeMax}. Automatically applies your
              regulation&apos;s exact mid-exam weightage and attendance slab.
            </p>

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Mid-1 Marks (out of{" "}
                  {spec.cieScheme === "R25_R21_PG" || spec.cieScheme === "R20_MCA_R17_PG"
                    ? 30
                    : spec.cieScheme === "R26_BTECH" || spec.cieScheme === "R24_BBA"
                      ? 20
                      : 18}
                  )
                </label>
                <input
                  type="number"
                  min="0"
                  max="30"
                  step="0.5"
                  value={mid1}
                  onChange={(e) => setMid1(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Mid-2 Marks</label>
                <input
                  type="number"
                  min="0"
                  max="30"
                  step="0.5"
                  value={mid2}
                  onChange={(e) => setMid2(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {spec.cieScheme === "R26_BTECH"
                    ? "TW / Skill / Assignments (/15)"
                    : spec.cieScheme === "R18_R16_BTECH" || spec.cieScheme === "R12_BTECH"
                      ? "Assignment 1 (/12)"
                      : spec.cieScheme === "R24_BBA"
                        ? "Seminar / Assignment (/5)"
                        : spec.cieScheme === "R25_R21_PG" || spec.cieScheme === "R20_MCA_R17_PG"
                          ? "Assignment / Seminar (/10)"
                          : "Quizzes / Assignments (/7)"}
                </label>
                <input
                  type="number"
                  min="0"
                  max="15"
                  step="0.5"
                  value={assignOrQuiz}
                  onChange={(e) => setAssignOrQuiz(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm"
                />
              </div>

              {spec.hasAttendanceSessionalMarks && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Subject Attendance (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    value={cieAttendancePct}
                    onChange={(e) => setCieAttendancePct(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm"
                  />
                </div>
              )}

              {(spec.cieScheme === "R18_R16_BTECH" || spec.cieScheme === "R12_BTECH") && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Assignment 2 (/12)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="12"
                      step="0.5"
                      value={assign2}
                      onChange={(e) => setAssign2(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">Quiz (/5)</label>
                    <input
                      type="number"
                      min="0"
                      max="5"
                      step="0.5"
                      value={quizMarks}
                      onChange={(e) => setQuizMarks(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#e8f0fb] px-4 py-3">
              <div className="text-xs font-bold text-slate-700">
                SEE Eligibility (&gt;=50% CIE):{" "}
                <span
                  className={cieResult.value.eligibleForSee ? "text-emerald-700" : "text-red-700"}
                >
                  {cieResult.value.eligibleForSee ? "Eligible" : "Below 50% Minimum"}
                </span>
              </div>
              <div className="text-lg font-extrabold text-[#0d2a5c]">
                Estimated CIE: {cieResult.value.cieMarks.toFixed(2)} / {cieResult.value.cieMax}
              </div>
            </div>

            <ResultMetadataFooter result={cieResult} />
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-[#0d2a5c]">
                  SEE Target Marks-to-Grade Estimator
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Using CIE {seeTargetsResult.value.cieMarks.toFixed(2)}/
                  {seeTargetsResult.value.cieMax}. Enforces SEE pass minimum (
                  {seeTargetsResult.value.minSeePassMarks}/{seeTargetsResult.value.seeMax}) and
                  total {spec.totalPassPct}/100.
                </p>
              </div>
              <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-bold">
                {(["theory", "practical"] as const).map((ct) => (
                  <button
                    key={ct}
                    type="button"
                    onClick={() => setCourseType(ct)}
                    className={`rounded-md px-3 py-1 capitalize ${
                      courseType === ct ? "bg-[#0d2a5c] text-white" : "text-slate-600"
                    }`}
                  >
                    {ct}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-[#0d2a5c] text-white">
                    <th className="px-3 py-2">Target Grade</th>
                    <th className="px-3 py-2">Grade Points</th>
                    <th className="px-3 py-2">Min Total (/100)</th>
                    <th className="px-3 py-2">
                      SEE Marks Needed (/{seeTargetsResult.value.seeMax})
                    </th>
                    <th className="px-3 py-2">Status / Rule Note</th>
                  </tr>
                </thead>
                <tbody>
                  {seeTargetsResult.value.targets.map((row, idx) => (
                    <tr key={row.grade} className={idx % 2 === 1 ? "bg-slate-50" : "bg-white"}>
                      <td className="px-3 py-2 font-extrabold text-[#0d2a5c]">{row.grade}</td>
                      <td className="px-3 py-2">{row.points}</td>
                      <td className="px-3 py-2">{row.requiredTotalMarks}</td>
                      <td className="px-3 py-2 font-bold">
                        {row.achievable ? `${row.minSeeNeeded} / ${row.seeMax}` : "Not reachable"}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ResultMetadataFooter result={seeTargetsResult} />
          </section>
        </div>
      )}

      {/* Tab 4: Attendance & Shortage Calculator */}
      {activeTab === "attendance" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-extrabold text-[#0d2a5c]">
            Attendance, Condonation &amp; Required Classes — {spec.label}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Calculates current percentage, 65%–74.99% medical condonation zone, consecutive classes
            needed to reach 75% / 65%, and safe miss buffer.
          </p>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Aggregate Classes Attended
              </label>
              <input
                type="number"
                min="0"
                value={attendedClasses}
                onChange={(e) => setAttendedClasses(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Aggregate Classes Conducted
              </label>
              <input
                type="number"
                min="0"
                value={conductedClasses}
                onChange={(e) => setConductedClasses(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm"
              />
            </div>

            {(regulation === "R20_BTECH" || regulation === "R21_PG" || regulation === "R17_PG") && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Lowest Subject Attended
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={subAttended}
                    onChange={(e) => setSubAttended(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Lowest Subject Conducted
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={subConducted}
                    onChange={(e) => setSubConducted(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm"
                  />
                </div>
              </>
            )}

            {(regulation === "R21_PG" || regulation === "R17_PG" || regulation === "R25_PG") && (
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">PG Programme</label>
                <select
                  value={pgProgramme}
                  onChange={(e) => setPgProgramme(e.target.value as "MBA" | "MTECH" | "MCA")}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-bold text-[#0d2a5c]"
                >
                  <option value="MBA">MBA</option>
                  <option value="MTECH">M.Tech</option>
                  <option value="MCA">MCA</option>
                </select>
              </div>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-[#e8f0fb] p-3">
              <div className="text-[11px] font-bold text-slate-600">Current Attendance</div>
              <div className="text-2xl font-extrabold text-[#0d2a5c]">
                {attendanceResult.value.status === "no_classes_conducted"
                  ? "N/A"
                  : `${attendanceResult.value.percentage.toFixed(2)}%`}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-bold text-slate-600">Eligibility Status</div>
              <div
                className={`mt-0.5 text-sm font-extrabold ${
                  attendanceResult.value.status === "eligible"
                    ? "text-emerald-700"
                    : attendanceResult.value.status === "condonation_zone"
                      ? "text-amber-700"
                      : "text-red-700"
                }`}
              >
                {attendanceResult.value.status === "eligible"
                  ? "Eligible (>= 75%)"
                  : attendanceResult.value.status === "condonation_zone"
                    ? "Medical Condonation Zone (65%–74.99%)"
                    : attendanceResult.value.status === "no_classes_conducted"
                      ? "No Classes Recorded"
                      : "Detention Risk (< 65%)"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-bold text-slate-600">
                {attendanceResult.value.percentage >= 75
                  ? "Safe Buffer (at 75%)"
                  : "Classes Needed to Recover"}
              </div>
              <div className="mt-0.5 text-sm font-extrabold text-[#0d2a5c]">
                {attendanceResult.value.percentage >= 75
                  ? `${attendanceResult.value.safeBunkableAt75} classes safe`
                  : `${attendanceResult.value.classesNeededFor75} for 75% (${attendanceResult.value.classesNeededFor65} for 65%)`}
              </div>
              {attendanceResult.value.sessionalAttendanceMarks !== null && (
                <div className="mt-1 text-[11px] text-slate-500">
                  Sessional weightage: {attendanceResult.value.sessionalAttendanceMarks}/5 marks
                </div>
              )}
            </div>
          </div>

          <ResultMetadataFooter result={attendanceResult} />
        </section>
      )}

      {/* Tab 5: Academic Planning View */}
      {activeTab === "planning" && (
        <div className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-2 text-[#0d2a5c]">
              <GraduationCap className="h-5 w-5" />
              <h3 className="text-sm font-extrabold">
                Degree Credit Progress Planner — {spec.label}
              </h3>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Credits Earned So Far
                </label>
                <input
                  type="number"
                  min="0"
                  max="260"
                  step="0.5"
                  value={completedCredits}
                  onChange={(e) => setCompletedCredits(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm"
                />
              </div>

              {(regulation === "R25_PG" || regulation === "R21_PG" || regulation === "R17_PG") && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    PG Programme
                  </label>
                  <select
                    aria-label="PG programme for credit target"
                    value={pgProgramme}
                    onChange={(e) => setPgProgramme(e.target.value as "MBA" | "MTECH" | "MCA")}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-bold text-[#0d2a5c]"
                  >
                    <option value="MBA">MBA</option>
                    <option value="MTECH">M.Tech</option>
                    <option value="MCA">MCA</option>
                  </select>
                </div>
              )}

              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800">
                <input
                  type="checkbox"
                  checked={lateralEntry}
                  onChange={(e) => setLateralEntry(e.target.checked)}
                />
                Lateral Entry (ECET) Track
              </label>

              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800">
                <input
                  type="checkbox"
                  checked={honorsMinor}
                  onChange={(e) => setHonorsMinor(e.target.checked)}
                />
                Include +20 Honors / Minor Credits
              </label>
            </div>

            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-[#0d2a5c]">
                <span>
                  {creditProgressResult.value.completedCredits} /{" "}
                  {creditProgressResult.value.targetCredits} Credits
                </span>
                <span>
                  {creditProgressResult.value.progressPct.toFixed(1)}% (
                  {creditProgressResult.value.remainingCredits} remaining)
                </span>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-[#0d2a5c] transition-all"
                  style={{ width: `${creditProgressResult.value.progressPct}%` }}
                />
              </div>
            </div>

            <ResultMetadataFooter result={creditProgressResult} />
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-extrabold text-[#0d2a5c]">
              Degree Milestone Checklist &amp; Official Academic Calendars
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {PLANNING_MILESTONES.map((m) => (
                <div
                  key={m.stage}
                  className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <div>
                    <div className="font-bold text-[#0d2a5c]">{m.stage}</div>
                    <div className="mt-0.5 text-slate-600">{m.detail}</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#0d2a5c]">
                  Latest Academic Calendar PDFs
                </span>
                <button
                  type="button"
                  onClick={() => onAskAbout("Academic Calendar 2026-27")}
                  className="text-xs font-bold text-[#0d2a5c] hover:underline"
                >
                  Ask RIVA for Odd/Even Dates →
                </button>
              </div>
              {calendarNotices.length > 0 ? (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {calendarNotices.map((cal) => (
                    <div
                      key={cal.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-800">{cal.title}</div>
                        <div className="text-[11px] text-slate-500">
                          {cal.regulation || "All"} ·{" "}
                          {cal.academic_year || cal.publication_date || cal.collection_date}
                        </div>
                      </div>
                      <a
                        href={cal.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#e8f0fb] px-2.5 py-1 font-bold text-[#0d2a5c] hover:bg-[#dbe7f8]"
                      >
                        PDF <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  ))}
                </div>
              ) : (
                <a
                  href="https://rvrjcce.ac.in/xacademiccalender.php"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-[#e8f0fb] px-3 py-1.5 text-xs font-bold text-[#0d2a5c]"
                >
                  Open Official Academic Calendars Page <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Tab 6: Official Regulation Booklets */}
      {activeTab === "booklets" && (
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
                  title,
                  reg: title.slice(0, 3),
                  url,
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
            {[
              "R24 B.Tech attendance rules",
              "R24 B.Tech SGPA and CGPA rules",
              "R20 B.Tech regulations",
              "R18 B.Tech CGPA percentage conversion",
            ].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onAskAbout(q)}
                className="rounded-full border border-[#c9d6ea] bg-[#e8f0fb] px-3 py-1 text-xs font-bold text-[#0d2a5c] hover:bg-[#dbe7f8]"
              >
                Ask RIVA: {q}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
