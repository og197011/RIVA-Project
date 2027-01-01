import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Building2,
  Calendar,
  ChevronRight,
  ExternalLink,
  FileSearch,
  GraduationCap,
  HelpCircle,
  Home,
  IndianRupee,
  MapPin,
  Menu,
  MoreHorizontal,
  Scale,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { RivaAssistant } from "@/components/riva/RivaAssistant";
import { DocumentLibrary } from "@/components/riva/DocumentLibrary";
import { NoticesPanel } from "@/components/riva/NoticesPanel";
import { SyllabusExplorer } from "@/components/riva/SyllabusExplorer";
import { RegulationsTools } from "@/components/riva/RegulationsTools";
import { CoverageDashboard } from "@/components/riva/CoverageDashboard";
import {
  ApplyChecklistSection,
  CampusMapSection,
  InfoSection,
} from "@/components/riva/CampusSections";
import { OfficialLandingPage } from "@/components/riva/OfficialLandingPage";
import { FacultyDirectory } from "@/components/riva/FacultyDirectory";
import { DocumentPreviewModal, type PreviewMeta } from "@/components/riva/DocumentPreviewModal";
import { FAQ } from "@/lib/rvrjc-kb";
import type { RivaStats } from "@/lib/riva-data";
import type { NoticeItem } from "@/lib/riva-retrieval";

const PREVIEW_LABEL = (import.meta.env["VITE_RIVA_PREVIEW_LABEL"] as string | undefined) ?? "";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      {
        title: PREVIEW_LABEL
          ? `${PREVIEW_LABEL} | RIVA`
          : "RIVA — RVRJC Intelligent Virtual Assistant",
      },
      {
        name: "description",
        content:
          "Official-source institutional AI assistant and searchable document repository for R.V.R. & J.C. College of Engineering (Autonomous), Chowdavaram, Guntur.",
      },
      { property: "og:title", content: "RIVA — RVRJC Intelligent Virtual Assistant" },
      {
        property: "og:description",
        content:
          "Strict regulation-aware syllabus retrieval, official institutional document library, notices & circulars, and AI academic assistant for RVRJC.",
      },
    ],
  }),
  component: RivaApp,
});

type TabId =
  | "home"
  | "riva"
  | "assistant"
  | "library"
  | "syllabus"
  | "notices"
  | "regulations"
  | "admissions"
  | "apply"
  | "departments"
  | "faculty"
  | "portal"
  | "campusmap"
  | "faq"
  | "coverage"
  | "more";

const NAV_TABS: Array<{ id: TabId; label: string; icon: typeof Home }> = [
  { id: "riva", label: "RIVA Home", icon: Home },
  { id: "assistant", label: "Ask RIVA", icon: Bot },
  { id: "library", label: "Library", icon: FileSearch },
  { id: "syllabus", label: "Syllabus", icon: BookOpen },
  { id: "notices", label: "Notices", icon: Bell },
  { id: "regulations", label: "Regulations", icon: Scale },
  { id: "admissions", label: "Admissions", icon: Users },
  { id: "departments", label: "Departments", icon: Building2 },
  { id: "faculty", label: "Faculty & HODs", icon: GraduationCap },
  { id: "portal", label: "Portals", icon: IndianRupee },
  { id: "campusmap", label: "Campus Map", icon: MapPin },
  { id: "faq", label: "FAQ", icon: HelpCircle },
  { id: "coverage", label: "Coverage", icon: BarChart3 },
  { id: "more", label: "More", icon: MoreHorizontal },
];

const QUICK_ACTIONS = [
  {
    icon: BookOpen,
    title: "R24 CS215 syllabus",
    desc: "Exact regulation + code + document type retrieval",
    kind: "ask" as const,
  },
  {
    icon: Scale,
    title: "Regulations & Calculators",
    desc: "SGPA, CGPA, CIE/SEE, Attendance, Credit Plan & R26–R12 PDFs",
    kind: "tab" as const,
    target: "regulations" as TabId,
  },
  {
    icon: Calendar,
    title: "Academic Calendar",
    desc: "Odd & even semester dates and mid exam schedules",
    kind: "ask" as const,
  },
  {
    icon: Bell,
    title: "Exam Timetables & Notices",
    desc: "Latest exam notifications, timetables & announcements",
    kind: "tab" as const,
    target: "notices" as TabId,
  },
  {
    icon: IndianRupee,
    title: "Fees & Payment Portals",
    desc: "Official tuition, exam & bus fee gateways",
    kind: "tab" as const,
    target: "portal" as TabId,
  },
  {
    icon: GraduationCap,
    title: "Syllabus Explorer",
    desc: "Department & regulation-wise syllabus archive",
    kind: "tab" as const,
    target: "syllabus" as TabId,
  },
  {
    icon: Users,
    title: "All HODs & Faculty List",
    desc: "All 19 department HODs & 516 verified faculty/staff profiles",
    kind: "tab" as const,
    target: "faculty" as TabId,
  },
  {
    icon: FileSearch,
    title: "Document Library",
    desc: "Browse all verified official PDFs & docs",
    kind: "tab" as const,
    target: "library" as TabId,
  },
  {
    icon: Bot,
    title: "Ask RIVA Assistant",
    desc: "Multi-turn grounded academic & campus Q&A",
    kind: "tab" as const,
    target: "assistant" as TabId,
  },
];

const VERIFIED_STUDENT_SHORTCUTS = [
  { label: "Syllabus", kind: "tab" as const, target: "syllabus" as TabId },
  {
    label: "Semester Subjects",
    kind: "ask" as const,
    prompt: "R24 CSE 4th sem subjects",
  },
  {
    label: "Results",
    kind: "url" as const,
    url: "https://rvrjcce.ac.in/examcell/results/",
  },
  {
    label: "Timetables",
    kind: "ask" as const,
    prompt: "Latest examination timetables",
  },
  {
    label: "Academic Calendar",
    kind: "ask" as const,
    prompt: "Academic Calendar 2026-27",
  },
  {
    label: "Exam Notifications",
    kind: "ask" as const,
    prompt: "Latest examination notifications 2026",
  },
  { label: "Regulations", kind: "tab" as const, target: "regulations" as TabId },
  { label: "Official Documents", kind: "tab" as const, target: "library" as TabId },
  { label: "Notices", kind: "tab" as const, target: "notices" as TabId },
];

function parseHashRoute(): TabId {
  if (typeof window === "undefined") return "home";
  const h = window.location.hash.replace(/^#\/?/, "").toLowerCase();
  if (h === "calculators") return "regulations";
  const valid = NAV_TABS.map((t) => t.id).concat(["home", "apply"]);
  return valid.includes(h as TabId) ? (h as TabId) : "home";
}

function RivaApp() {
  const [tab, setTab] = useState<TabId>("home");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [queuedPrompt, setQueuedPrompt] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    title: string;
    url: string;
    page?: number | undefined;
    sourcePage?: string | undefined;
  } | null>(null);
  const [stats, setStats] = useState<RivaStats | null>(null);
  const [latestNotices, setLatestNotices] = useState<NoticeItem[]>([]);

  useEffect(() => {
    setTab(parseHashRoute());
    const onHash = () => setTab(parseHashRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    fetch("/api/public/stats")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: (RivaStats & { ok?: boolean }) | null) => {
        if (d?.ok) setStats(d);
      })
      .catch(() => {});
    fetch("/api/public/notices?limit=5&sort=newest")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { ok?: boolean; items?: NoticeItem[] } | null) => {
        if (d?.ok && d.items) setLatestNotices(d.items);
      })
      .catch(() => {});
  }, []);

  const navigate = (next: TabId | string) => {
    const id = next as TabId;
    setTab(id);
    setDrawerOpen(false);
    if (typeof window !== "undefined") {
      window.location.hash = `#/${id}`;
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const askRiva = (prompt: string) => {
    setQueuedPrompt(prompt);
    if (tab !== "assistant") setChatOpen(true);
  };

  const openPreview = (title: string, url: string, meta?: PreviewMeta) =>
    setPreview({
      title,
      url,
      ...(meta?.page !== undefined ? { page: meta.page } : {}),
      ...(meta?.sourcePage ? { sourcePage: meta.sourcePage } : {}),
    });

  return (
    <div className="min-h-screen bg-[#f6f8fb] text-slate-900">
      {tab === "home" ? (
        <OfficialLandingPage
          onOpenRivaHub={() => navigate("riva")}
          previewLabel={PREVIEW_LABEL}
        />
      ) : (
        <div className="mx-auto min-h-screen max-w-[1120px] bg-white shadow-xs">
          {/* Preview Environment Banner (only rendered when VITE_RIVA_PREVIEW_LABEL is set) */}
          {PREVIEW_LABEL && (
            <div
              data-testid="preview-banner"
              className="bg-[#e2761b] px-4 py-1 text-center text-[11px] font-extrabold tracking-wide text-white"
            >
              {PREVIEW_LABEL}
            </div>
          )}

          {/* Top Institutional Identity Bar + Switch back to Official Website Screen */}
          <div className="bg-[#0d2a5c] px-4 py-1.5 text-white/90">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-medium">
                RIVA — RVRJC Intelligent Virtual Assistant · Official-Source Institutional
                Repository (Not replacing rvrjcce.ac.in)
              </span>
              <button
                type="button"
                onClick={() => navigate("home")}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/30 bg-white/10 px-2.5 py-0.5 font-bold text-white transition hover:bg-white/20"
              >
                <Home className="h-3 w-3" /> Official Site View
              </button>
            </div>
          </div>

          {/* Header */}
          <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2.5">
            <button
              type="button"
              onClick={() => navigate("riva")}
              className="flex min-w-0 items-center gap-2.5 text-left"
            >
            <img
              src="/img/rvrjc-crest.png"
              alt="R.V.R. & J.C. College of Engineering crest"
              className="h-11 w-11 shrink-0 rounded-full border border-slate-200 bg-[#e8f0fb] object-cover"
            />
            <div className="min-w-0">
              <div className="truncate text-[15px] font-extrabold leading-tight text-[#0d2a5c]">
                R.V.R. &amp; J.C.
              </div>
              <div className="truncate text-[10.5px] font-extrabold tracking-wide text-[#0d2a5c]">
                COLLEGE OF ENGINEERING
              </div>
              <div className="text-[9.5px] font-bold text-[#e2761b]">(AUTONOMOUS) · RIVA</div>
            </div>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate("library")}
              className="hidden items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-bold text-[#0d2a5c] hover:bg-[#e8f0fb] sm:inline-flex"
            >
              <FileSearch className="h-3.5 w-3.5" /> Library
            </button>
            <button
              type="button"
              onClick={() => setChatOpen(true)}
              className="hidden items-center gap-1.5 rounded-full bg-[#0d2a5c] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#091f45] sm:inline-flex"
            >
              <Bot className="h-3.5 w-3.5" /> Ask RIVA
            </button>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg p-2 text-[#0d2a5c] hover:bg-slate-100"
            >
              <Menu className="h-6 w-6" />
            </button>
          </div>
        </header>

        {/* Hero (RIVA Home only for crisp focus) */}
        {tab === "riva" && (
          <div className="relative h-52 w-full overflow-hidden bg-[#0d2a5c] sm:h-64">
            <img
              src="/img/rvrjc-campus.jpeg"
              alt="R.V.R. & J.C. College of Engineering main building"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#091f45]/85 via-[#091f45]/35 to-transparent" />
            <div className="absolute bottom-0 left-0 right-0 p-4 text-white sm:p-6">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold backdrop-blur-xs">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                Regulation-Aware Grounded Retrieval
              </div>
              <h1 className="mt-1.5 text-xl font-extrabold leading-tight sm:text-2xl">
                RIVA — Institutional Knowledge Base &amp; AI Assistant
              </h1>
              <p className="mt-1 max-w-2xl text-xs text-white/85 sm:text-sm">
                Search official syllabi, regulations, exam timetables, academic calendars, and
                notices across all RVRJC departments.
              </p>
            </div>
          </div>
        )}

        {/* Sticky Secondary Nav */}
        <nav
          aria-label="Primary navigation"
          className="sticky top-0 z-20 flex gap-0.5 overflow-x-auto border-b border-slate-200 bg-white px-2"
        >
          {NAV_TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => navigate(t.id)}
                className={`flex shrink-0 flex-col items-center gap-1 border-b-[3px] px-3 py-2.5 text-[11px] font-bold transition ${
                  active
                    ? "border-[#0d2a5c] text-[#0d2a5c]"
                    : "border-transparent text-slate-500 hover:text-[#0d2a5c]"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Main View */}
        <main className="px-4 py-6 pb-24 sm:px-6">
          {tab === "riva" && (
            <div className="space-y-6">
              {/* Live Stats Strip */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
                    Unique Official Docs
                  </div>
                  <div className="mt-0.5 text-xl font-extrabold text-[#0d2a5c]">
                    {stats ? stats.available_unique_files.toLocaleString() : "—"}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
                    Verified Official
                  </div>
                  <div className="mt-0.5 text-xl font-extrabold text-emerald-700">
                    {stats ? stats.verified_official.toLocaleString() : "—"}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
                    Notices Indexed
                  </div>
                  <div className="mt-0.5 text-xl font-extrabold text-[#0d2a5c]">
                    {stats ? stats.notices_total.toLocaleString() : "—"}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
                    Regulations Covered
                  </div>
                  <div className="mt-0.5 text-xl font-extrabold text-[#e2761b]">
                    {stats
                      ? Object.keys(stats.by_regulation).filter((r) => r !== "UNSPECIFIED").length
                      : "—"}
                  </div>
                </div>
              </div>

              {/* Verified Student Shortcuts */}
              <section className="rounded-2xl border border-[#c9d6ea] bg-[#f4f8ff] p-3.5">
                <div className="mb-2 text-[11px] font-extrabold uppercase tracking-wide text-[#0d2a5c]">
                  Verified Student Shortcuts
                </div>
                <div className="flex flex-wrap gap-2">
                  {VERIFIED_STUDENT_SHORTCUTS.map((sc) =>
                    sc.kind === "url" ? (
                      <a
                        key={sc.label}
                        href={sc.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-[#c9d6ea] bg-white px-3 py-1.5 text-xs font-bold text-[#0d2a5c] transition hover:bg-[#e8f0fb]"
                      >
                        {sc.label}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <button
                        key={sc.label}
                        type="button"
                        onClick={() =>
                          sc.kind === "tab" ? navigate(sc.target) : askRiva(sc.prompt)
                        }
                        className="rounded-full border border-[#c9d6ea] bg-white px-3 py-1.5 text-xs font-bold text-[#0d2a5c] transition hover:bg-[#e8f0fb]"
                      >
                        {sc.label}
                      </button>
                    ),
                  )}
                </div>
              </section>

              {/* Quick Actions */}
              <section>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-lg font-extrabold text-[#0d2a5c]">Quick Actions</h2>
                  <button
                    type="button"
                    onClick={() => navigate("coverage")}
                    className="text-xs font-bold text-[#0d2a5c] hover:underline"
                  >
                    View Coverage Census →
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {QUICK_ACTIONS.map((qa) => {
                    const Icon = qa.icon;
                    return (
                      <button
                        key={qa.title}
                        type="button"
                        onClick={() =>
                          qa.kind === "tab" && qa.target ? navigate(qa.target) : askRiva(qa.title)
                        }
                        className="flex flex-col items-start gap-2 rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-[#c9d6ea] hover:shadow-sm"
                      >
                        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#e8f0fb] text-[#0d2a5c]">
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="text-sm font-bold text-slate-900">{qa.title}</span>
                        <span className="text-xs leading-snug text-slate-500">{qa.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Latest Official Notices Preview */}
              {latestNotices.length > 0 && (
                <section>
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-lg font-extrabold text-[#0d2a5c]">
                      Latest Official Notices
                    </h2>
                    <button
                      type="button"
                      onClick={() => navigate("notices")}
                      className="text-xs font-bold text-[#0d2a5c] hover:underline"
                    >
                      All Notices →
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                    {latestNotices.map((n) => (
                      <a
                        key={n.id}
                        href={n.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-start justify-between gap-3 px-4 py-3 transition hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900">
                            {n.title.slice(0, 140)}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {n.department}
                            {n.regulation ? ` · ${n.regulation}` : ""} ·{" "}
                            {n.publication_date
                              ? `Published: ${n.publication_date}`
                              : `Collected: ${n.collection_date}`}
                          </div>
                        </div>
                        <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0d2a5c]" />
                      </a>
                    ))}
                  </div>
                </section>
              )}

              {/* Common Student Questions */}
              <section>
                <h2 className="mb-3 text-lg font-extrabold text-[#0d2a5c]">
                  Common Student Questions
                </h2>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {FAQ.slice(0, 8).map((item) => (
                    <button
                      key={item.question}
                      type="button"
                      onClick={() => askRiva(item.question)}
                      className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-left transition hover:border-[#c9d6ea]"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#e8f0fb] text-xs font-extrabold text-[#0d2a5c]">
                        ?
                      </span>
                      <span className="flex-1 text-xs font-semibold text-slate-800">
                        {item.question}
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                    </button>
                  ))}
                </div>
              </section>
            </div>
          )}

          {tab === "assistant" && (
            <div className="space-y-3">
              <div>
                <h2 className="text-xl font-extrabold text-[#0d2a5c]">
                  RIVA AI Academic Assistant
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Strictly grounded retrieval using{" "}
                  <strong>Regulation + Subject Code + Document Type</strong>. Supports multi-turn
                  clarification, course comparisons, regulations, and latest official notices.
                </p>
              </div>
              <RivaAssistant
                inline
                open
                onOpenChange={setChatOpen}
                queuedPrompt={queuedPrompt}
                onQueuedPromptConsumed={() => setQueuedPrompt(null)}
                onPreviewUrl={openPreview}
              />
            </div>
          )}

          {tab === "library" && <DocumentLibrary onPreviewUrl={openPreview} onAskAbout={askRiva} />}
          {tab === "syllabus" && (
            <SyllabusExplorer onPreviewUrl={openPreview} onAskAbout={askRiva} />
          )}
          {tab === "notices" && <NoticesPanel onPreviewUrl={openPreview} />}
          {tab === "regulations" && (
            <RegulationsTools onPreviewUrl={openPreview} onAskAbout={askRiva} />
          )}
          {tab === "admissions" && <InfoSection id="admissions" onNavigate={navigate} />}
          {tab === "apply" && <ApplyChecklistSection />}
          {tab === "departments" && <InfoSection id="departments" onNavigate={navigate} />}
          {tab === "faculty" && <FacultyDirectory onAskAbout={askRiva} />}
          {tab === "portal" && <InfoSection id="portal" onNavigate={navigate} />}
          {tab === "campusmap" && <CampusMapSection />}
          {tab === "coverage" && <CoverageDashboard />}
          {tab === "more" && <InfoSection id="more" onNavigate={navigate} />}

          {tab === "faq" && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-extrabold text-[#0d2a5c]">
                  Frequently Asked Questions
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Tap any question to ask RIVA and get a grounded answer linked to the official
                  RVRJC source.
                </p>
              </div>
              <div className="space-y-2">
                {FAQ.map((item) => (
                  <button
                    key={item.question}
                    type="button"
                    onClick={() => askRiva(item.question)}
                    className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left transition hover:border-[#c9d6ea]"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#e8f0fb] text-xs font-extrabold text-[#0d2a5c]">
                      ?
                    </span>
                    <span className="flex-1 text-xs font-semibold text-slate-800 sm:text-sm">
                      {item.question}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </main>

        {/* Footer */}
        <footer className="border-t border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
          <div>
            <strong>RIVA — RVRJC Intelligent Virtual Assistant</strong> · R.V.R. &amp; J.C. College
            of Engineering (Autonomous), Chandramoulipuram, Chowdavaram, Guntur – 522 019.
          </div>
          <div className="mt-1">
            Official college website:{" "}
            <a
              href="https://rvrjcce.ac.in"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[#0d2a5c] hover:underline"
            >
              https://rvrjcce.ac.in
            </a>{" "}
            · Every document links directly to its verified official source.
          </div>
        </footer>
      </div>
      )}

      {/* Mobile Navigation Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#091f45]/45">
          <div className="h-full w-72 overflow-y-auto bg-white p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="text-xs font-extrabold tracking-widest text-[#0d2a5c]">
                RIVA MENU
              </span>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setDrawerOpen(false)}
                className="rounded-md p-1 text-slate-600 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-1">
              {NAV_TABS.map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => navigate(t.id)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-semibold ${
                      tab === t.id
                        ? "bg-[#e8f0fb] text-[#0d2a5c]"
                        : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {t.label}
                  </button>
                );
              })}
              <a
                href="https://rvrjcce.ac.in"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 flex items-center gap-2 rounded-lg border border-[#c9d6ea] px-3 py-2 text-xs font-bold text-[#0d2a5c]"
              >
                Official rvrjcce.ac.in <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Persistent Floating RIVA Assistant (hidden on inline assistant tab) */}
      {tab !== "assistant" && (
        <RivaAssistant
          open={chatOpen}
          onOpenChange={setChatOpen}
          queuedPrompt={queuedPrompt}
          onQueuedPromptConsumed={() => setQueuedPrompt(null)}
          onPreviewUrl={openPreview}
        />
      )}

      {/* Document Preview Modal */}
      {preview && (
        <DocumentPreviewModal
          title={preview.title}
          url={preview.url}
          page={preview.page}
          sourcePage={preview.sourcePage}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
}
