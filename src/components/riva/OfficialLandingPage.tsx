import { useEffect, useRef, useState } from "react";
import {
  Award,
  Briefcase,
  Building2,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  GraduationCap,
  Home,
  Landmark,
  Menu,
  Microscope,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import {
  OFFICIAL_CAMPUS_LIFE_CARDS,
  OFFICIAL_CAMPUS_UPDATES,
  OFFICIAL_CAROUSEL_SLIDES,
  OFFICIAL_FEE_SCHEDULES,
  OFFICIAL_FOOTER_COLUMNS,
  OFFICIAL_HEADER_ANNUAL_GIF,
  OFFICIAL_HEADER_BANNER,
  OFFICIAL_HELPLINES,
  OFFICIAL_MARQUEE_ITEMS,
  OFFICIAL_NAV_ITEMS,
  OFFICIAL_OVERVIEW_STATS,
  OFFICIAL_RECRUITER_LOGOS,
  OFFICIAL_SOCIAL_LINKS,
  OFFICIAL_SPOTLIGHT_IMAGES,
  type CampusLifeCard,
  type CampusUpdateTabId,
} from "@/lib/rvrjc-official-landing";

interface OfficialLandingPageProps {
  onOpenRivaHub: () => void;
  previewLabel?: string;
}

function AnimatedCounter({ target }: { target: number }) {
  const [value, setValue] = useState(0);
  const [started, setStarted] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setStarted(true);
          observer.disconnect();
        }
      },
      { threshold: 0.4 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!started) return;
    let frame = 0;
    const totalFrames = 45;
    const timer = window.setInterval(() => {
      frame += 1;
      const progress = Math.min(1, frame / totalFrames);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(target * eased));
      if (progress >= 1) {
        setValue(target);
        window.clearInterval(timer);
      }
    }, 24);
    return () => window.clearInterval(timer);
  }, [started, target]);

  return (
    <div
      ref={ref}
      className="mt-1 text-4xl font-bold tracking-tight text-[#1d2671] tabular-nums"
    >
      {value}+
    </div>
  );
}

function SocialGlyph({ name }: { name: string }) {
  switch (name) {
    case "YouTube":
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
          <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31.3 31.3 0 0 0 0 12a31.3 31.3 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31.3 31.3 0 0 0 24 12a31.3 31.3 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z" />
        </svg>
      );
    case "Facebook":
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
          <path d="M13.5 22v-8.5h2.9l.4-3.3h-3.3V8.1c0-1 .3-1.6 1.7-1.6h1.8V3.5a24 24 0 0 0-2.6-.1c-2.6 0-4.3 1.6-4.3 4.4v2.4H7.2v3.3h2.9V22h3.4Z" />
        </svg>
      );
    case "X / Twitter":
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
          <path d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3l-4.9-6.5L6.4 22H3.3l7.3-8.3L.9 2h6.5l4.4 5.9L18.9 2Zm-1.1 18h1.7L6.3 3.9H4.5L17.8 20Z" />
        </svg>
      );
    case "Instagram":
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
          <path d="M12 2.2c3.2 0 3.6 0 4.9.1 1.2 0 1.8.2 2.2.4.6.2 1 .5 1.4.9.4.4.7.8.9 1.4.2.4.4 1 .4 2.2.1 1.3.1 1.7.1 4.9s0 3.6-.1 4.9c0 1.2-.2 1.8-.4 2.2-.2.6-.5 1-.9 1.4-.4.4-.8.7-1.4.9-.4.2-1 .4-2.2.4-1.3.1-1.7.1-4.9.1s-3.6 0-4.9-.1c-1.2 0-1.8-.2-2.2-.4a3.9 3.9 0 0 1-2.3-2.3c-.2-.4-.4-1-.4-2.2-.1-1.3-.1-1.7-.1-4.9s0-3.6.1-4.9c0-1.2.2-1.8.4-2.2.2-.6.5-1 .9-1.4.4-.4.8-.7 1.4-.9.4-.2 1-.4 2.2-.4 1.3-.1 1.7-.1 4.9-.1Zm0 1.8c-3.1 0-3.5 0-4.7.1-.9 0-1.4.2-1.7.3-.4.2-.7.4-1 .7-.3.3-.5.6-.7 1-.1.3-.3.8-.3 1.7-.1 1.2-.1 1.6-.1 4.7s0 3.5.1 4.7c0 .9.2 1.4.3 1.7.2.4.4.7.7 1 .3.3.6.5 1 .7.3.1.8.3 1.7.3 1.2.1 1.6.1 4.7.1s3.5 0 4.7-.1c.9 0 1.4-.2 1.7-.3.4-.2.7-.4 1-.7.3-.3.5-.6.7-1 .1-.3.3-.8.3-1.7.1-1.2.1-1.6.1-4.7s0-3.5-.1-4.7c0-.9-.2-1.4-.3-1.7a2.8 2.8 0 0 0-.7-1 2.8 2.8 0 0 0-1-.7c-.3-.1-.8-.3-1.7-.3-1.2-.1-1.6-.1-4.7-.1Zm0 3.1a4.9 4.9 0 1 1 0 9.8 4.9 4.9 0 0 1 0-9.8Zm0 8.1a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Zm6.2-8.3a1.1 1.1 0 1 1-2.3 0 1.1 1.1 0 0 1 2.3 0Z" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
          <path d="M6.9 8.5H3.5V20h3.4V8.5ZM5.2 3.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM20.5 13.4c0-3.4-1.8-5.2-4.6-5.2a4 4 0 0 0-3.5 1.9V8.5H9.1V20h3.4v-5.7c0-1.5.7-2.6 2.1-2.6s2 .9 2 2.6V20h3.4v-6.6Z" />
        </svg>
      );
  }
}

export function OfficialLandingPage({
  onOpenRivaHub,
  previewLabel,
}: OfficialLandingPageProps) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState<string | null>(null);
  const [slideIndex, setSlideIndex] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const [activeUpdateTab, setActiveUpdateTab] = useState<CampusUpdateTabId>("latest-news");
  const [lightboxImage, setLightboxImage] = useState<{ src: string; alt: string } | null>(null);
  const [campusLifeOffset, setCampusLifeOffset] = useState(0);

  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (carouselPaused) return;
    const id = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % OFFICIAL_CAROUSEL_SLIDES.length);
    }, 5000);
    return () => window.clearInterval(id);
  }, [carouselPaused]);

  useEffect(() => {
    const onDocClick = (event: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenMenu(null);
        setLightboxImage(null);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const currentSlide = OFFICIAL_CAROUSEL_SLIDES[slideIndex] ?? OFFICIAL_CAROUSEL_SLIDES[0]!;
  const currentUpdate =
    OFFICIAL_CAMPUS_UPDATES.find((c) => c.id === activeUpdateTab) ?? OFFICIAL_CAMPUS_UPDATES[0]!;

  const orderedCampusLife: CampusLifeCard[] = [
    OFFICIAL_CAMPUS_LIFE_CARDS[campusLifeOffset % OFFICIAL_CAMPUS_LIFE_CARDS.length],
    OFFICIAL_CAMPUS_LIFE_CARDS[(campusLifeOffset + 1) % OFFICIAL_CAMPUS_LIFE_CARDS.length],
    OFFICIAL_CAMPUS_LIFE_CARDS[(campusLifeOffset + 2) % OFFICIAL_CAMPUS_LIFE_CARDS.length],
  ].filter((item): item is CampusLifeCard => item !== undefined);

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-white text-slate-900">
      {/* Preview banner when set */}
      {previewLabel && (
        <div
          data-testid="preview-banner"
          className="bg-[#e2761b] px-4 py-1 text-center text-[11px] font-extrabold tracking-wide text-white"
        >
          {previewLabel}
        </div>
      )}

      {/* Slim dual-screen switcher strip (keeps official banner & global RIVA button untouched) */}
      <div className="bg-[#002244] px-3 py-1 text-white">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="font-medium text-white/85">
            R.V.R. &amp; J.C. College of Engineering (Autonomous) · Official Website View
          </span>
          <div className="flex items-center gap-1.5">
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-semibold text-[#ffd700]">
              Official Site
            </span>
            <button
              type="button"
              onClick={onOpenRivaHub}
              className="inline-flex items-center gap-1 rounded-full bg-[#e2761b] px-2.5 py-0.5 font-bold text-white transition hover:bg-[#cf6712]"
            >
              <Sparkles className="h-3 w-3" />
              Open RIVA Knowledge Hub
            </button>
          </div>
        </div>
      </div>

      {/* White College Header Banner (exact official layout + 41st Annual Day badge) */}
      <header className="w-full bg-white py-2">
        <div className="mx-auto max-w-[1320px] px-3 sm:px-4">
          <div className="flex flex-col items-center justify-between gap-2 md:flex-row">
            <div className="w-full md:w-[85%]">
              <img
                src={OFFICIAL_HEADER_BANNER}
                alt="R.V.R. & J.C. College of Engineering (Autonomous) — EAPCET Code: RVJC"
                className="mx-auto h-auto max-h-[120px] w-full object-contain md:mx-0"
              />
            </div>
            <div className="flex w-full justify-center md:w-[15%] md:justify-end">
              <img
                src={OFFICIAL_HEADER_ANNUAL_GIF}
                alt="41st Annual Day Celebrations"
                className="h-auto max-h-[94px] w-auto rounded-md object-contain shadow-xs"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
            </div>
          </div>
        </div>
      </header>

      {/* Sticky Royal-Blue Navigation Bar (#00509e) */}
      <nav
        ref={navRef}
        aria-label="Official college navigation"
        className="sticky top-0 z-40 w-full bg-[#00509e] shadow-md"
      >
        <div className="mx-auto flex max-w-[1320px] items-center justify-between px-3 sm:px-4">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            aria-label="Home"
            className="flex h-11 items-center px-2 text-white transition hover:text-[#ffd700] lg:hidden"
          >
            <Home className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setMobileNavOpen((prev) => !prev)}
            aria-label="Toggle navigation"
            className="flex h-11 items-center gap-1.5 rounded px-2 text-sm font-semibold text-white hover:bg-white/10 lg:hidden"
          >
            {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            <span>Menu</span>
          </button>

          {/* Desktop menu bar */}
          <ul className="hidden w-full items-center justify-center gap-0.5 lg:flex xl:gap-1">
            <li className="shrink-0">
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
                aria-label="Home"
                className="flex h-11 items-center px-2 text-white transition hover:text-[#ffd700] xl:px-3"
              >
                <Home className="h-4 w-4" />
              </button>
            </li>
            {OFFICIAL_NAV_ITEMS.map((item) => {
              const hasDropdown = Boolean(item.items?.length);
              const isOpen = openMenu === item.label;
              if (!hasDropdown) {
                return (
                  <li key={item.label} className="shrink-0">
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex h-11 items-center whitespace-nowrap px-2 text-[13.5px] font-medium text-white transition hover:text-[#ffd700] xl:px-3 xl:text-[14.5px]"
                    >
                      {item.label}
                    </a>
                  </li>
                );
              }
              return (
                <li
                  key={item.label}
                  className="relative shrink-0"
                  onMouseEnter={() => setOpenMenu(item.label)}
                  onMouseLeave={() => setOpenMenu((cur) => (cur === item.label ? null : cur))}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenMenu((cur) => (cur === item.label ? null : item.label))}
                    className="flex h-11 items-center gap-0.5 whitespace-nowrap px-2 text-[13.5px] font-medium text-white transition hover:text-[#ffd700] xl:gap-1 xl:px-3 xl:text-[14.5px]"
                  >
                    <span>{item.label}</span>
                    <ChevronDown className="h-3.5 w-3.5 opacity-90" />
                  </button>
                  {isOpen && (
                    <ul className="absolute left-0 top-full z-50 max-h-[75vh] min-w-[235px] overflow-y-auto border border-slate-200 bg-white py-1.5 shadow-xl">
                      {item.items?.map((sub) => (
                        <li key={sub.label}>
                          <a
                            href={sub.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setOpenMenu(null)}
                            className="block whitespace-nowrap px-4 py-1.5 text-[13.5px] text-slate-900 transition hover:bg-slate-100 hover:text-[#170872]"
                          >
                            {sub.label}
                          </a>
                          {sub.dividerAfter && <hr className="my-1 border-slate-200" />}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </div>

        {/* Mobile menu dropdown */}
        {mobileNavOpen && (
          <div className="max-h-[72vh] overflow-y-auto border-t border-white/15 bg-[#004080] px-3 py-2 lg:hidden">
            {OFFICIAL_NAV_ITEMS.map((item) => {
              const hasDropdown = Boolean(item.items?.length);
              if (!hasDropdown) {
                return (
                  <a
                    key={item.label}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block rounded px-3 py-2 text-sm font-medium text-white hover:bg-white/10"
                  >
                    {item.label}
                  </a>
                );
              }
              const expanded = mobileExpanded === item.label;
              return (
                <div key={item.label} className="border-b border-white/10 last:border-b-0">
                  <button
                    type="button"
                    onClick={() => setMobileExpanded((cur) => (cur === item.label ? null : item.label))}
                    className="flex w-full items-center justify-between rounded px-3 py-2 text-left text-sm font-medium text-white hover:bg-white/10"
                  >
                    <span>{item.label}</span>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`}
                    />
                  </button>
                  {expanded && (
                    <ul className="mb-2 space-y-0.5 rounded bg-white py-1.5">
                      {item.items?.map((sub) => (
                        <li key={sub.label}>
                          <a
                            href={sub.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block px-4 py-1.5 text-[13px] text-slate-900 hover:bg-slate-100"
                          >
                            {sub.label}
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </nav>

      {/* Scrolling Ticker Banner (blue-to-crimson gradient) */}
      <div
        className="rvrjc-marquee-wrapper w-full overflow-hidden py-1.5 text-white"
        style={{
          background:
            "linear-gradient(90deg, #003399 0%, #1d2671 45%, #8e1e47 76%, #d31d38 100%)",
        }}
      >
        <div className="rvrjc-marquee-track text-[13.5px] font-bold tracking-[0.01em]">
          {[0, 1].map((dup) => (
            <div key={dup} className="flex shrink-0 items-center" aria-hidden={dup === 1}>
              {OFFICIAL_MARQUEE_ITEMS.map((text, idx) => (
                <span key={`${dup}-${idx}`} className="mx-10 whitespace-nowrap">
                  {text}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Placement & Campus Hero Carousel (11 slides) */}
      <section
        aria-label="Campus highlights carousel"
        className="relative w-full bg-white"
        onMouseEnter={() => setCarouselPaused(true)}
        onMouseLeave={() => setCarouselPaused(false)}
      >
        <div className="relative mx-auto flex min-h-[220px] w-full items-center justify-center overflow-hidden bg-white sm:min-h-[340px] md:h-[420px]">
          <img
            key={currentSlide.src}
            src={currentSlide.src}
            alt={currentSlide.alt}
            onError={(e) => {
              if (e.currentTarget.src !== window.location.origin + currentSlide.fallback) {
                e.currentTarget.src = currentSlide.fallback;
              }
            }}
            className="h-auto max-h-[420px] w-full object-contain"
          />

          <button
            type="button"
            aria-label="Previous slide"
            onClick={() =>
              setSlideIndex(
                (prev) =>
                  (prev - 1 + OFFICIAL_CAROUSEL_SLIDES.length) % OFFICIAL_CAROUSEL_SLIDES.length,
              )
            }
            className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/25 text-white transition hover:bg-black/50"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>

          <button
            type="button"
            aria-label="Next slide"
            onClick={() => setSlideIndex((prev) => (prev + 1) % OFFICIAL_CAROUSEL_SLIDES.length)}
            className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/25 text-white transition hover:bg-black/50"
          >
            <ChevronRight className="h-6 w-6" />
          </button>

          {/* Bottom slide indicators (flat translucent bars matching official site) */}
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5">
            {OFFICIAL_CAROUSEL_SLIDES.map((s, idx) => (
              <button
                key={s.src}
                type="button"
                aria-label={`Slide ${idx + 1}`}
                aria-current={idx === slideIndex ? "true" : undefined}
                onClick={() => setSlideIndex(idx)}
                className={`h-[3px] transition-all ${
                  idx === slideIndex ? "w-7 bg-white shadow-xs" : "w-5 bg-white/50 hover:bg-white/80"
                }`}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Leading Engineering Institution + 4 Cards */}
      <section id="institution-overview" className="w-full bg-[#f8f9fa] py-12">
        <div className="mx-auto grid max-w-[1320px] grid-cols-1 items-stretch gap-6 px-4 lg:grid-cols-2">
          {/* Left video column */}
          <div className="flex flex-col rounded-lg bg-white p-6 shadow-lg transition hover:-translate-y-0.5 hover:shadow-xl">
            <h2 className="mb-3 text-[1.75rem] font-medium text-[#dc3545]">
              Leading Engineering Institution
            </h2>
            <p className="mb-4 text-[15px] text-slate-800">
              Blending academic innovation with engineering excellence for a transformative
              educational experience.
            </p>
            <div className="relative z-0 isolate aspect-video w-full overflow-hidden rounded bg-black">
              <iframe
                src="https://www.youtube.com/embed/Hyz2dol9DfM"
                title="R.V.R. & J.C. College of Engineering Tour"
                className="h-full w-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            </div>
            <div className="mt-4 text-center">
              <a
                href="https://rvrjcce.ac.in/ximages/New%20Brochure.pdf"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block rounded-md bg-[#198754] px-5 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-[#157347]"
              >
                Explore Brochure
              </a>
            </div>
          </div>

          {/* Right 2x2 info cards */}
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div className="flex flex-col items-center justify-center rounded-lg bg-white p-6 text-center shadow-lg transition hover:-translate-y-1 hover:shadow-xl">
              <Landmark className="mb-3 h-9 w-9 text-[#007bff]" />
              <h3 className="mb-2 text-xl font-semibold text-black">Admissions</h3>
              <p className="mb-4 text-sm leading-relaxed text-slate-700">
                Join a community of innovators and gain access to top-tier education.
              </p>
              <a
                href="https://rvrjcce.ac.in/xadmission.php"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-auto inline-block rounded border border-[#0d6efd] px-4 py-1.5 text-sm font-medium text-[#0d6efd] transition hover:bg-[#0d6efd] hover:text-white"
              >
                View More &gt;&gt;
              </a>
            </div>

            <div className="flex flex-col items-center justify-center rounded-lg bg-white p-6 text-center shadow-lg transition hover:-translate-y-1 hover:shadow-xl">
              <Building2 className="mb-3 h-9 w-9 text-[#5433c4]" />
              <h3 className="mb-2 text-xl font-semibold text-black">Hostels</h3>
              <p className="mb-4 text-sm leading-relaxed text-slate-700">
                Access premium accommodations and networking opportunities for professional growth.
              </p>
              <a
                href="https://rvrjcce.ac.in/xhostels.php"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-auto inline-block rounded border border-[#0d6efd] px-4 py-1.5 text-sm font-medium text-[#0d6efd] transition hover:bg-[#0d6efd] hover:text-white"
              >
                View More &gt;&gt;
              </a>
            </div>

            <div className="flex flex-col items-center justify-center rounded-lg bg-white p-6 text-center shadow-lg transition hover:-translate-y-1 hover:shadow-xl">
              <Microscope className="mb-3 h-9 w-9 text-[#28a745]" />
              <h3 className="mb-2 text-xl font-semibold text-black">Programs Offered</h3>
              <p className="mb-4 text-sm leading-relaxed text-slate-700">UG and PG Programs</p>
              <a
                href="https://rvrjcce.ac.in/xcourses.php"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-auto inline-block rounded border border-[#0d6efd] px-4 py-1.5 text-sm font-medium text-[#0d6efd] transition hover:bg-[#0d6efd] hover:text-white"
              >
                View More &gt;&gt;
              </a>
            </div>

            <div className="flex flex-col items-center justify-center rounded-lg bg-white p-6 text-center shadow-lg transition hover:-translate-y-1 hover:shadow-xl">
              <Users className="mb-3 h-9 w-9 text-[#dc3545]" />
              <h3 className="mb-2 text-xl font-semibold text-black">RJ E-Nest (i-TBI)</h3>
              <p className="mb-4 text-sm leading-relaxed text-slate-700">
                Engage in a vibrant campus life filled with opportunities.
              </p>
              <div className="mt-auto flex flex-wrap justify-center gap-2">
                <a
                  href="https://rj-e-nest.vercel.app/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block rounded border border-[#0d6efd] px-4 py-1.5 text-sm font-medium text-[#0d6efd] transition hover:bg-[#0d6efd] hover:text-white"
                >
                  View More
                </a>
                <a
                  href="https://rvrjcce.ac.in/RJNetITBIBrochure.pdf"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block rounded border border-[#0d6efd] px-4 py-1.5 text-sm font-medium text-[#0d6efd] transition hover:bg-[#0d6efd] hover:text-white"
                >
                  Brochure
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Campus Updates Section */}
      <section className="w-full bg-[#F5F5F5] py-10">
        <div className="mx-auto max-w-[1320px] px-4 text-center">
          <h2 className="rvrjc-section-header">Campus Updates</h2>

          <div className="mb-6 flex flex-wrap justify-center gap-3">
            {OFFICIAL_CAMPUS_UPDATES.map((cat) => {
              const active = activeUpdateTab === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveUpdateTab(cat.id)}
                  style={{ backgroundColor: cat.bg }}
                  className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-white transition ${
                    active
                      ? "shadow-md ring-2 ring-black/15 ring-offset-1"
                      : "opacity-95 hover:opacity-100 hover:shadow-xs"
                  }`}
                >
                  <span>{cat.label}</span>
                  {cat.badgeCount !== undefined && (
                    <span className="rounded bg-white/20 px-1.5 py-0.5 text-xs font-bold leading-none">
                      {cat.badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-6 text-left shadow-xs">
            <h3 className="mb-4 text-center text-xl font-semibold text-slate-900">
              {currentUpdate.heading}
            </h3>
            {currentUpdate.items.length > 0 ? (
              <ul className="divide-y divide-slate-200">
                {currentUpdate.items.map((entry) => (
                  <li key={entry.title} className="flex items-center gap-2.5 py-2.5">
                    {currentUpdate.id === "exam-timetables" ? (
                      <Calendar className="h-4 w-4 shrink-0 text-slate-700" />
                    ) : (
                      <FileText className="h-4 w-4 shrink-0 text-slate-700" />
                    )}
                    <a
                      href={entry.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-medium text-[#0d6efd] hover:underline"
                    >
                      {entry.title}
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-4 text-center text-sm text-slate-500">
                No new announcements currently posted under {currentUpdate.label}.
              </p>
            )}

            {currentUpdate.ctaLabel && currentUpdate.ctaHref && (
              <div className="mt-4 text-center">
                <a
                  href={currentUpdate.ctaHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-block rounded border border-[#0d6efd] px-4 py-1.5 text-xs font-medium transition hover:bg-[#0d6efd] hover:text-white ${
                    currentUpdate.id === "exam-timetables" ? "text-[#dc3545]" : "text-[#0d6efd]"
                  }`}
                >
                  {currentUpdate.ctaLabel}
                </a>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Fee Payments Section */}
      <section className="w-full bg-[#F5F5F5] pb-12 pt-4">
        <div className="mx-auto max-w-[1320px] px-4 text-center">
          <h2 className="rvrjc-section-header">Fee Payments</h2>
          <p className="mb-6 text-base text-slate-800">
            Secure and convenient fee payment options. Select from the categories below to proceed
            with your payment.
          </p>

          <div className="mx-auto mb-6 flex max-w-4xl flex-col items-center justify-center gap-4 md:flex-row">
            <a
              href="https://rvrjcce.ac.in/examfee/examfee.php"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full max-w-[230px] rounded-full bg-[#007bff] px-5 py-2.5 text-center text-[15.5px] font-medium text-white shadow-xs transition hover:brightness-95"
            >
              Examination Fee
            </a>
            <a
              href="https://rvrjcce.ac.in/tuitionfee/tuitionfee.php"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full max-w-[330px] rounded-full bg-[#28a745] px-6 py-2.5 text-center text-[15.5px] font-medium text-white shadow-xs transition hover:brightness-95"
            >
              Tuition Fee &amp; Common Services Fee
            </a>
            <a
              href="https://rvrjcce.ac.in/busfee/busfee.php"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full max-w-[230px] rounded-full bg-[#dc3545] px-5 py-2.5 text-center text-[15.5px] font-medium text-white shadow-xs transition hover:brightness-95"
            >
              Bus Charges Fee
            </a>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-6 text-left shadow-xs">
            <h3 className="mb-3 text-center text-xl font-semibold text-slate-900">
              Fee Payment Schedules
            </h3>
            <ul className="divide-y divide-slate-200">
              {OFFICIAL_FEE_SCHEDULES.map((item) => (
                <li key={item.title} className="flex items-center gap-2.5 py-2">
                  <Calendar className="h-4 w-4 shrink-0 text-slate-700" />
                  <a
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-medium text-[#0d6efd] hover:underline"
                  >
                    {item.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Campus Overview Counters + Scrolling Recruiter Logos */}
      <section className="w-full bg-[#F5F5F5] pb-10 pt-4">
        <div className="mx-auto max-w-[1320px] px-4 text-center">
          <h2 className="rvrjc-section-header">Campus Overview</h2>

          <div className="mt-6 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {OFFICIAL_OVERVIEW_STATS.map((stat) => (
              <div key={stat.id} className="flex flex-col items-center">
                <div
                  className="mb-3 flex h-20 w-20 items-center justify-center rounded-full text-white shadow-sm"
                  style={{ backgroundColor: stat.bg }}
                >
                  {stat.id === "placements" && <GraduationCap className="h-10 w-10" />}
                  {stat.id === "companies" && <Briefcase className="h-10 w-10" />}
                  {stat.id === "package" && <Award className="h-10 w-10" />}
                  {stat.id === "faculty" && <Users className="h-10 w-10" />}
                </div>
                <AnimatedCounter target={stat.target} />
                <p className="mt-1 text-sm font-medium text-slate-800">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Continuous Recruiter Logos Marquee */}
        <div className="rvrjc-logos-wrapper mt-10 w-full overflow-hidden border-y border-slate-200 bg-white py-5">
          <div className="rvrjc-logos-track gap-12 px-6">
            {[0, 1].map((dup) => (
              <div key={dup} className="flex shrink-0 items-center gap-12" aria-hidden={dup === 1}>
                {OFFICIAL_RECRUITER_LOGOS.map((logo) => (
                  <img
                    key={`${dup}-${logo.name}`}
                    src={logo.src}
                    alt={logo.name}
                    className="h-12 w-auto max-w-[140px] object-contain"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Campus life Section */}
      <section className="w-full bg-white py-12">
        <div className="mx-auto max-w-[1320px] px-4 text-center">
          <h2 className="rvrjc-section-header">Campus life</h2>

          <div className="relative mt-6">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {orderedCampusLife.map((card) => (
                <div
                  key={card.title}
                  className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs transition hover:shadow-md"
                >
                  <img
                    src={card.image}
                    alt={card.alt}
                    className="h-56 w-full object-cover"
                    onError={(e) => {
                      e.currentTarget.src = "/img/rvrjc-campus.jpeg";
                    }}
                  />
                  <div className="flex flex-1 flex-col items-center p-5 text-center">
                    <h3 className="mb-2 text-lg font-semibold text-slate-900">{card.title}</h3>
                    <p className="mb-4 flex-1 text-sm leading-relaxed text-slate-700">
                      {card.desc}
                    </p>
                    <a
                      href={card.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded bg-[#0d6efd] px-4 py-1.5 text-sm font-medium text-white transition hover:bg-[#0b5ed7]"
                    >
                      {card.cta}
                    </a>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              aria-label="Previous campus life slide"
              onClick={() =>
                setCampusLifeOffset(
                  (prev) =>
                    (prev - 1 + OFFICIAL_CAMPUS_LIFE_CARDS.length) %
                    OFFICIAL_CAMPUS_LIFE_CARDS.length,
                )
              }
              className="mt-4 inline-flex items-center gap-1 rounded px-3 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 md:hidden"
            >
              <ChevronLeft className="h-4 w-4" /> Previous
            </button>
            <button
              type="button"
              aria-label="Next campus life slide"
              onClick={() =>
                setCampusLifeOffset((prev) => (prev + 1) % OFFICIAL_CAMPUS_LIFE_CARDS.length)
              }
              className="ml-2 mt-4 inline-flex items-center gap-1 rounded px-3 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 md:hidden"
            >
              Next <ChevronRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              aria-label="Previous campus life cards"
              onClick={() =>
                setCampusLifeOffset(
                  (prev) =>
                    (prev - 1 + OFFICIAL_CAMPUS_LIFE_CARDS.length) %
                    OFFICIAL_CAMPUS_LIFE_CARDS.length,
                )
              }
              className="absolute -left-2 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/80 text-slate-600 shadow hover:bg-white md:flex"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              aria-label="Next campus life cards"
              onClick={() =>
                setCampusLifeOffset((prev) => (prev + 1) % OFFICIAL_CAMPUS_LIFE_CARDS.length)
              }
              className="absolute -right-2 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/80 text-slate-600 shadow hover:bg-white md:flex"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </div>
      </section>

      {/* RVRJC Spotlight Gallery + Featured Video */}
      <section className="w-full bg-white pb-12 pt-2">
        <div className="mx-auto max-w-[1320px] px-4 text-center">
          <h2 className="rvrjc-section-header">RVRJC Spotlight</h2>

          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 md:grid-cols-3">
            {OFFICIAL_SPOTLIGHT_IMAGES.map((img) => (
              <button
                key={img.src}
                type="button"
                onClick={() => setLightboxImage(img)}
                className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs transition hover:shadow-md"
              >
                <img
                  src={img.src}
                  alt={img.alt}
                  loading="lazy"
                  className="h-[230px] w-full object-cover"
                  onError={(e) => {
                    e.currentTarget.src = "/img/rvrjc-campus.jpeg";
                  }}
                />
              </button>
            ))}
          </div>

          <div className="relative z-0 isolate mx-auto mt-8 max-w-[420px] overflow-hidden rounded-lg border border-slate-200 shadow-sm">
            <div className="relative aspect-video w-full bg-black">
              <iframe
                src="https://www.youtube.com/embed/0TeIcoXAwJ0"
                title="RVR & JC Spotlight Innovation Video"
                className="h-full w-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          </div>
        </div>
      </section>

      {/* Helpline Numbers Box */}
      <section className="w-full bg-white pb-10">
        <div className="mx-auto max-w-[1320px] px-4">
          <div className="rounded-lg border border-slate-800 bg-white p-5">
            <h2 className="mb-3 text-center text-xl font-semibold text-[#0d6efd]">
              Helpline Numbers
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {OFFICIAL_HELPLINES.map((help) => (
                <div
                  key={help.title}
                  className="flex flex-col justify-center rounded-md border border-slate-800 bg-white p-4 text-center"
                >
                  <h3 className="text-[14.5px] font-semibold text-[#0d6efd]">{help.title}</h3>
                  <p className="mt-1.5 text-[15px] text-slate-900">{help.value}</p>
                </div>
              ))}
            </div>
            <p className="mt-4 text-center text-[15px] text-[#0d6efd]">
              In case the students are unable to contact the above phone numbers, they may contact:{" "}
              <strong>Director - F&amp;A:</strong> 9849519932, <strong>Principal:</strong>{" "}
              9866281628 or the concerned HOD
            </p>
          </div>
        </div>
      </section>

      {/* Official Deep-Navy Footer (#003366 with gold headings) */}
      <footer className="w-full bg-[#003366] pb-8 pt-12 text-white">
        <div className="mx-auto max-w-[1320px] px-4">
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {OFFICIAL_FOOTER_COLUMNS.map((col) => (
              <div key={col.heading}>
                <h3 className="mb-3 text-lg font-semibold text-[#ffd700]">{col.heading}</h3>
                <ul className="space-y-1.5">
                  {col.links.map((link) => (
                    <li key={link.label}>
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[14px] leading-snug text-white transition hover:text-[#ffd700] hover:underline"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <hr className="my-8 border-white/40" />

          <div className="grid grid-cols-1 items-start gap-8 md:grid-cols-12">
            {/* College logo + social icons */}
            <div className="flex flex-col items-center md:col-span-2">
              <img
                src="/img/official/rvrjc-crest-transparent.png"
                alt="College Logo"
                className="mb-4 h-24 w-24 object-contain"
              />
              <div className="flex items-center gap-3.5">
                {OFFICIAL_SOCIAL_LINKS.map((s) => (
                  <a
                    key={s.name}
                    href={s.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={s.name}
                    className="text-white transition hover:text-[#ffd700]"
                  >
                    <SocialGlyph name={s.name} />
                  </a>
                ))}
              </div>
            </div>

            {/* College Address */}
            <div className="md:col-span-3">
              <h3 className="mb-2 text-lg font-semibold text-[#ffd700]">College Address</h3>
              <p className="text-[14px] leading-relaxed text-white">
                R.V.R. &amp; J.C. College of Engineering,
                <br />
                Chandramoulipuram,
                <br />
                Chowdavaram,
                <br />
                GUNTUR-522 019,
                <br />
                Andhra Pradesh :: India
                <br />
                Ph: 94910 73317 &amp; 94910 73318
              </p>
            </div>

            {/* City Office */}
            <div className="md:col-span-3">
              <h3 className="mb-2 text-lg font-semibold text-[#ffd700]">City Office</h3>
              <p className="text-[14px] leading-relaxed text-white">
                R.V.R. &amp; J.C.CoE City Office,
                <br />
                Opposite Chinmaya Vidyalaya,
                <br />
                S.V.N. Colony,
                <br />
                GUNTUR-522 006
                <br />
                Andhra Pradesh :: India
                <br />
                Ph: 0863-2232505(O)
                <br />
                Fax: 0863-2350343
              </p>
            </div>

            {/* Locate Us Map */}
            <div className="md:col-span-4">
              <h3 className="mb-2 text-lg font-semibold text-[#ffd700] md:text-right">
                Locate Us
              </h3>
              <div className="relative z-0 isolate h-[200px] w-full overflow-hidden rounded bg-white">
                <iframe
                  title="R.V.R. & J.C. College of Engineering Location Map"
                  src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3830.331619006292!2d80.32332137517936!3d16.254765734444128!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3a4a76e740000001%3A0xc41c8498715c6da0!2sR.V.R.%20%26%20J.C.College%20of%20Engineering!5e0!3m2!1sen!2sin!4v1723996093411!5m2!1sen!2sin"
                  width="100%"
                  height="200"
                  className="block h-full w-full border-0"
                  loading="lazy"
                  allowFullScreen
                />
              </div>
            </div>
          </div>

          <div className="mt-10 text-center text-sm text-white/95">
            &copy; 2024 RVR &amp; JC College of Engineering. All Rights Reserved.
          </div>
        </div>
      </footer>

      {/* Spotlight image lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightboxImage(null)}
        >
          <button
            type="button"
            aria-label="Close image preview"
            onClick={() => setLightboxImage(null)}
            className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
          >
            <X className="h-6 w-6" />
          </button>
          <img
            src={lightboxImage.src}
            alt={lightboxImage.alt}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] max-w-[92vw] rounded-lg object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
