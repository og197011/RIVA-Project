import { useState, type FormEvent } from "react";
import { ExternalLink, MapPin } from "lucide-react";

type Block = {
  t: string;
  rows: Array<[string, string]>;
  src: string;
  srcLabel: string;
};

type InfoPage = {
  h: string;
  p: string;
  photo: string;
  photoAlt: string;
  official: string;
  officialLabel: string;
  blocks: Block[];
};

const INFO_PAGES: Record<string, InfoPage> = {
  admissions: {
    h: "Admissions",
    p: "Admissions follow the rules and regulations of the Government of Andhra Pradesh. Admissions helpline: 94910 73318.",
    photo: "/img/admissions.jpg",
    photoAlt: "Admissions office — AP EAPCET/ECET counselling, Category-B and lateral entry.",
    official: "https://rvrjcce.ac.in/xadmission.php",
    officialLabel: "Go to Official Admissions Page",
    blocks: [
      {
        t: "Admission Process",
        rows: [
          [
            "Category-A — 70% of seats",
            "Centralized counselling conducted by the Convener, AP EAPCET, on rank basis",
          ],
          [
            "Category-B — 30% of seats",
            "Filled by the college on rank / merit order as per government directions; ratified by Govt. of A.P.",
          ],
          ["Minimum qualification", "10+2 with MPC or equivalent for B.Tech"],
          ["Lateral entry (10%)", "Second-year entry through AP ECET (diploma holders)"],
          ["Reservations", "Statutory reservations as per government norms"],
        ],
        src: "https://rvrjcce.ac.in/xadmission.php",
        srcLabel: "Official Admission Procedure",
      },
      {
        t: "Official Fee Structure (per year)",
        rows: [
          ["B.Tech Category-A (2026-27)", "Rs. 1,05,000 (fixed by Govt. of A.P.)"],
          [
            "B.Tech Category-B (2026-27 proposed)",
            "QTC Rs. 2,50,000 · AI/AIDS/CSE/CSM Rs. 2,00,000 · CSD Rs. 1,75,000 · IT & ECE Rs. 1,50,000 · EEE/ME/Chem/CE Rs. 75,000",
          ],
          ["BBA", "Category-A Rs. 21,000 (2026-27) · Category-B proposed Rs. 50,000"],
          ["M.Tech", "Rs. 90,000 · MBA & MCA Rs. 60,000 each"],
          ["Hostel (2026-27, optional)", "Rs. 48,000 + Rs. 4,000 refundable caution deposit"],
          ["Bus transport (optional)", "Guntur Rs. 13,500 · Chilakaluripet Rs. 15,000"],
        ],
        src: "https://rvrjcce.ac.in/xfeestructure.php",
        srcLabel: "Official Fee Structure",
      },
    ],
  },
  departments: {
    h: "Departments",
    p: "Every department maintains its own official page and scheme & syllabus archive on rvrjcce.ac.in.",
    photo: "/img/departments.jpg",
    photoAlt: "Departmental laboratories — engineering, computing and management programmes.",
    official: "https://rvrjcce.ac.in/xcourses.php",
    officialLabel: "Go to Official Programs Offered Page",
    blocks: [
      {
        t: "Engineering Departments (14)",
        rows: [
          ["CSE · CSE (AI & ML) · CSE (DS) · CSE (IoT)", "rvrjcce.ac.in/CSE · /xcsm · /CSD · /CSO"],
          ["CSBS (TCS) · AI · AI & Data Science · Quantum Computing", "/CSBS · /AI · /AIDS · /QTC"],
          ["IT · ECE · EEE", "/IT · /ECE · /EEE"],
          ["Mechanical · Civil · Chemical", "/ME · /CE · /Chemical"],
        ],
        src: "https://rvrjcce.ac.in/xcourses.php",
        srcLabel: "Official Programs Offered",
      },
      {
        t: "Management, Applications & Sciences",
        rows: [
          ["Computer Applications (MCA)", "rvrjcce.ac.in/CA"],
          ["Management Sciences (BBA & MBA)", "rvrjcce.ac.in/MBA"],
          ["Mathematics & Humanities · Physics · Chemistry", "/mandh · /Physics · /Chemistry"],
        ],
        src: "https://rvrjcce.ac.in/xstaffdirectory.php",
        srcLabel: "College Services Directory",
      },
    ],
  },
  portal: {
    h: "Student & Fee Portals",
    p: "Direct official portals operated by R.V.R. & J.C. College of Engineering and APSCHE.",
    photo: "/img/portal.jpg",
    photoAlt: "Fee payment counter and student portals.",
    official: "https://rvrjcce.ac.in/xfeepayments.php",
    officialLabel: "Official Fee Payments Page",
    blocks: [
      {
        t: "Online Fee Payment & Status",
        rows: [
          ["Tuition / common services fee", "rvrjcce.ac.in/tuitionfee/tuitionfee.php"],
          ["Examination fee", "rvrjcce.ac.in/examfee/examfee.php"],
          ["Bus fee", "rvrjcce.ac.in/busfee/busfee.php"],
          ["Payment status", "rvrjcce.ac.in/xonlinefeestatus.php"],
        ],
        src: "https://rvrjcce.ac.in/xfeepayments.php",
        srcLabel: "Official Fee Payments",
      },
      {
        t: "Academic & Examination Portals",
        rows: [
          ["Results Portal", "rvrjcce.ac.in/examcell/results/"],
          ["Examination Cell", "rvrjcce.ac.in/examcell/"],
          ["Moodle / LMS", "courses.rvrjc.ac.in/moodle/"],
          ["Training & Placement Portal", "tandp.rvrjcce.ac.in"],
          ["APSCHE CETs Counselling", "cets.apsche.ap.gov.in"],
          ["Grievance Redressal", "rvrjcce.ac.in/xstudgrievances.php"],
        ],
        src: "https://rvrjcce.ac.in/xwebportal.php",
        srcLabel: "Official Web Portal",
      },
    ],
  },
  more: {
    h: "Campus Facilities & Support",
    p: "Placements, hostels, library, transport, grievances, and official contact details.",
    photo: "/img/more.jpg",
    photoAlt: "Central library and campus facilities.",
    official: "https://rvrjcce.ac.in/xfacilities.php",
    officialLabel: "Official Facilities Page",
    blocks: [
      {
        t: "Training & Placement Cell",
        rows: [
          ["Placement portal", "tandp.rvrjcce.ac.in"],
          ["Ch. Srinivasa Rao (TPO)", "tpo@rvrjc.ac.in · +91 9491071947 / +91 9849958211"],
          ["Dr. K. Suresh Babu (Placement Officer)", "tpcell@rvrjc.ac.in · +91 9490750007"],
        ],
        src: "https://rvrjcce.ac.in/xtrainingandplacements.php",
        srcLabel: "Official Training & Placements",
      },
      {
        t: "Hostels, Library & Transport",
        rows: [
          ["Men's Hostel (on campus, ~1250)", "rvrjcce.ac.in/xmenshostel.php"],
          ["Women's Hostel (S.V.N. Colony, ~400)", "rvrjcce.ac.in/xwomenshostel.php"],
          [
            "First-Year Girls' Hostel (294, biometric)",
            "rvrjcce.ac.in/xgirlshostel.php · 0863-2244171",
          ],
          ["Central Library (8 AM – 9:30 PM)", "rvrjcce.ac.in/xlibrary.php"],
          ["Transport Committee", "rvrjcce.ac.in/xtransport.php"],
          ["Scholarships & Anti-Ragging", "/xscholarships.php · /xantiragging.php"],
        ],
        src: "https://rvrjcce.ac.in/xhostels.php",
        srcLabel: "Official Hostels Page",
      },
    ],
  },
};

export function InfoSection({
  id,
  onNavigate,
}: {
  id: keyof typeof INFO_PAGES;
  onNavigate?: (route: string) => void;
}) {
  const page = INFO_PAGES[id];
  if (!page) return null;
  return (
    <div className="space-y-4">
      <figure className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <img src={page.photo} alt={page.photoAlt} className="h-44 w-full object-cover sm:h-56" />
        <figcaption className="border-t border-slate-100 px-3 py-2 text-xs text-slate-600">
          {page.photoAlt}
        </figcaption>
      </figure>
      <div>
        <h2 className="text-xl font-extrabold text-[#0d2a5c]">{page.h}</h2>
        <p className="mt-1 text-sm text-slate-600">{page.p}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a
            href={page.official}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d2a5c] px-4 py-2 text-xs font-bold text-white hover:bg-[#091f45]"
          >
            {page.officialLabel} <ExternalLink className="h-3.5 w-3.5" />
          </a>
          {id === "admissions" && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate("apply")}
              className="rounded-xl bg-[#e2761b] px-4 py-2 text-xs font-bold text-white hover:brightness-95"
            >
              Admission Checklist Helper
            </button>
          )}
          {id === "more" && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate("campusmap")}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-[#0d2a5c] hover:bg-slate-50"
            >
              Campus Map &amp; Directions
            </button>
          )}
        </div>
      </div>
      {page.blocks.map((b) => (
        <section key={b.t} className="rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="mb-2.5 text-sm font-extrabold text-[#0d2a5c]">{b.t}</h3>
          <dl className="divide-y divide-slate-100">
            {b.rows.map(([k, v]) => (
              <div key={k} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:gap-4">
                <dt className="text-xs font-bold text-slate-800 sm:w-2/5">{k}</dt>
                <dd className="break-words text-xs text-slate-600 sm:w-3/5">{v}</dd>
              </div>
            ))}
          </dl>
          <a
            href={b.src}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex items-center gap-1 rounded-lg bg-[#e8f0fb] px-3 py-1.5 text-xs font-bold text-[#0d2a5c] hover:bg-[#dbe7f8]"
          >
            {b.srcLabel} <ExternalLink className="h-3 w-3" />
          </a>
        </section>
      ))}
    </div>
  );
}

export function CampusMapSection() {
  return (
    <div className="space-y-4">
      <figure className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <img
          src="/img/campusmap.jpg"
          alt="Aerial view of RVR & JC campus at Chowdavaram, Guntur."
          className="h-44 w-full object-cover sm:h-56"
        />
        <figcaption className="border-t border-slate-100 px-3 py-2 text-xs text-slate-600">
          Chandramoulipuram, Chowdavaram, Guntur – 522 019, Andhra Pradesh · Ph: 94910 73317 / 94910
          73318
        </figcaption>
      </figure>
      <div>
        <h2 className="flex items-center gap-1.5 text-xl font-extrabold text-[#0d2a5c]">
          <MapPin className="h-5 w-5 text-[#e2761b]" /> Campus Map &amp; Directions
        </h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <a
            href="https://www.google.com/maps/dir/?api=1&destination=16.254766,80.325605"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#e2761b] px-4 py-2 text-xs font-bold text-white"
          >
            Get Directions <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <a
            href="https://rvrjcce.ac.in/xcampusmap.php"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d2a5c] px-4 py-2 text-xs font-bold text-white"
          >
            Official Campus Map Page <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <a
            href="https://rvrjcce.ac.in/xtransport.php"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-[#0d2a5c]"
          >
            Bus Routes <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
      <div className="aspect-[16/10] max-h-[420px] overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <iframe
          title="R.V.R. & J.C. College of Engineering on Google Maps"
          loading="lazy"
          className="h-full w-full border-0"
          referrerPolicy="no-referrer-when-downgrade"
          src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3830.331619006292!2d80.32332137517936!3d16.254765734444128!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3a4a76e740000001%3A0xc41c8498715c6da0!2sR.V.R.%20%26%20J.C.College%20of%20Engineering!5e0!3m2!1sen!2sin!4v1723996093411!5m2!1sen!2sin"
          allowFullScreen
        />
      </div>
    </div>
  );
}

const BRANCH_OPTS = [
  "CSE",
  "CSM (AI & ML)",
  "CSD (Data Science)",
  "CSO (IoT)",
  "CSBS",
  "AI",
  "AIDS",
  "QTC (Quantum Computing)",
  "IT",
  "ECE",
  "EEE",
  "ME",
  "CE",
  "Chemical",
  "MCA",
  "MBA",
  "BBA",
];

/** Safe React admission-routing helper (zero innerHTML, zero server PII storage). */
export function ApplyChecklistSection() {
  const [category, setCategory] = useState("Category-A (Convener Quota, AP EAPCET)");
  const [branch, setBranch] = useState("CSE");
  const [submitted, setSubmitted] = useState(false);

  const isCollegeRoute = category.startsWith("Category-B");
  const targetUrl = isCollegeRoute
    ? "https://rvrjcce.ac.in/xadmission.php"
    : "https://cets.apsche.ap.gov.in/";
  const targetLabel = isCollegeRoute
    ? "Official RVRJC Admissions Page"
    : "Official APSCHE CETs Counselling Portal";

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
  };

  return (
    <div className="space-y-4">
      <figure className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <img
          src="/img/apply.jpg"
          alt="Admission guidance checklist."
          className="h-44 w-full object-cover sm:h-52"
        />
        <figcaption className="border-t border-slate-100 px-3 py-2 text-xs text-slate-600">
          This helper stores no personal data on our servers and routes you directly to the official
          portal.
        </figcaption>
      </figure>
      <h2 className="text-xl font-extrabold text-[#0d2a5c]">
        Admission Route &amp; Document Checklist
      </h2>
      <form
        onSubmit={onSubmit}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-[#0d2a5c]">
              Admission Category
            </label>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setSubmitted(false);
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            >
              <option>Category-A (Convener Quota, AP EAPCET)</option>
              <option>Category-B (Management Quota)</option>
              <option>Lateral Entry (AP ECET)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[#0d2a5c]">Preferred Branch</label>
            <select
              value={branch}
              onChange={(e) => {
                setBranch(e.target.value);
                setSubmitted(false);
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            >
              {BRANCH_OPTS.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </div>
        </div>
        <button
          type="submit"
          className="rounded-xl bg-[#e2761b] px-4 py-2 text-xs font-bold text-white hover:brightness-95"
        >
          Show Required Route &amp; Documents
        </button>

        {submitted && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950">
            <div className="font-bold">
              Selected: {branch} · {category}
            </div>
            <ul className="mt-2 list-disc space-y-1 pl-4">
              <li>AP EAPCET / ECET rank card and hall ticket</li>
              <li>10+2 (MPC) or diploma marks memo &amp; SSC certificate</li>
              <li>Transfer Certificate (TC) &amp; study certificates (VI–XII)</li>
              <li>Caste / income certificates (if applicable), Aadhaar &amp; photos</li>
            </ul>
            <a
              href={targetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-1 rounded-lg bg-[#0d2a5c] px-3 py-1.5 font-bold text-white"
            >
              Open {targetLabel} <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        )}
      </form>
    </div>
  );
}
