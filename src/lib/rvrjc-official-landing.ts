export interface OfficialNavLink {
  label: string;
  href: string;
  dividerAfter?: boolean;
  external?: boolean;
}

export interface OfficialNavMenu {
  label: string;
  href?: string;
  items?: OfficialNavLink[];
}

export const RVRJC_BASE_URL = "https://rvrjcce.ac.in";

export const OFFICIAL_HEADER_BANNER = "/img/rvrjc-header-official.png";
export const OFFICIAL_HEADER_ANNUAL_GIF = "/img/official/annual-day-41.png";

export const OFFICIAL_NAV_ITEMS: OfficialNavMenu[] = [
  {
    label: "About RVRJC",
    items: [
      { label: "RVR & JC History", href: "https://rvrjcce.ac.in/xrvrjchistory.php" },
      { label: "Vision and Mission", href: "https://rvrjcce.ac.in/xmissionvision.php" },
      {
        label: "Accreditation & Affliation",
        href: "https://rvrjcce.ac.in/xaccreditationandaffliation.php",
      },
      {
        label: "Rankings & Recognitions",
        href: "https://rvrjcce.ac.in/xrankingsandrecognitions.php",
      },
      { label: "Principal's Message", href: "https://rvrjcce.ac.in/xprincipalsmessage.php" },
      { label: "Directors", href: "https://rvrjcce.ac.in/directors.php" },
      { label: "Campus Map", href: "https://rvrjcce.ac.in/xcampusmap.php" },
      { label: "Organizational Map", href: "https://rvrjcce.ac.in/xorganizationalmap.php" },
    ],
  },
  {
    label: "Management",
    items: [
      { label: "About NES", href: "https://rvrjcce.ac.in/xaboutnes.php" },
      { label: "Founders", href: "https://rvrjcce.ac.in/xfoundersofinstitute.php" },
      { label: "President's Message", href: "https://rvrjcce.ac.in/xpresidentsmessage.php" },
      { label: "Executive Body", href: "https://rvrjcce.ac.in/xexecutivebody.php" },
      { label: "Governing Body", href: "https://rvrjcce.ac.in/xgoverningbody.php" },
      {
        label: "Other Institutes under NES",
        href: "https://rvrjcce.ac.in/xneslistofinstitutes.php",
      },
    ],
  },
  {
    label: "Academics",
    items: [
      { label: "Programs Offered", href: "https://rvrjcce.ac.in/xcourses.php" },
      { label: "Fee structure", href: "https://rvrjcce.ac.in/xfeestructure.php" },
      { label: "Academic Calendars", href: "https://rvrjcce.ac.in/xacademiccalender.php" },
      { label: "Academic Regulations", href: "https://rvrjcce.ac.in/xacademicregulations.php" },
      { label: "Academic scholarship", href: "https://rvrjcce.ac.in/xscholarships.php" },
      { label: "Examination Section", href: "https://rvrjcce.ac.in/examcell" },
    ],
  },
  {
    label: "Departments",
    items: [
      { label: "Chemical Engineering", href: "https://rvrjcce.ac.in/Chemical" },
      { label: "Civil Engineering", href: "https://rvrjcce.ac.in/CE" },
      { label: "Computer Science & Engineering", href: "https://rvrjcce.ac.in/CSE" },
      {
        label: "Computer Science & Business Systems (TCS)",
        href: "https://rvrjcce.ac.in/CSBS",
      },
      {
        label: "Computer Science & Engineering (DS)",
        href: "https://rvrjcce.ac.in/CSD",
      },
      {
        label: "Computer Science & Engineering (AI & ML)",
        href: "https://rvrjcce.ac.in/xcsm",
      },
      { label: "Artificial Intelligence", href: "https://rvrjcce.ac.in/AI" },
      {
        label: "Artificial Intelligence & Data Science",
        href: "https://rvrjcce.ac.in/AIDS",
      },
      { label: "Quantum Computing", href: "https://rvrjcce.ac.in/QTC" },
      {
        label: "Computer Science & Engineering (IoT)",
        href: "https://rvrjcce.ac.in/CSO",
      },
      {
        label: "Electronics and Communication Engineering",
        href: "https://rvrjcce.ac.in/ECE",
      },
      {
        label: "Electrical and Electronics Engineering",
        href: "https://rvrjcce.ac.in/EEE",
      },
      { label: "Information Technology", href: "https://rvrjcce.ac.in/IT" },
      {
        label: "Mechanical Engineering",
        href: "https://rvrjcce.ac.in/ME",
        dividerAfter: true,
      },
      { label: "Computer Applications", href: "https://rvrjcce.ac.in/CA" },
      {
        label: "Management Sciences-BBA & MBA",
        href: "https://rvrjcce.ac.in/MBA",
        dividerAfter: true,
      },
      { label: "Mathematics and Humanities", href: "https://rvrjcce.ac.in/mandh" },
      { label: "Chemistry", href: "https://rvrjcce.ac.in/Chemistry" },
      { label: "Physics", href: "https://rvrjcce.ac.in/Physics" },
    ],
  },
  {
    label: "Campus Life",
    items: [
      {
        label: "SICO(Student Integrated Committee)",
        href: "https://rvrjcce.ac.in/sico/index.php",
      },
      { label: "Student Activities", href: "https://rvrjcce.ac.in/xstudentsactivities.php" },
      { label: "NCC", href: "https://rvrjcce.ac.in/NCC/xncc.php" },
      { label: "NSS", href: "https://rvrjcce.ac.in/NSS/index.php" },
      {
        label: "Sports Activites and Recreations",
        href: "https://rvrjcce.ac.in/xsportsactivities.php",
      },
      {
        label: "Student Organizations",
        href: "https://rvrjcce.ac.in/xstudentorganizations.php",
      },
    ],
  },
  {
    label: "R & D Cell",
    items: [
      { label: "About R & D Cell", href: "https://rvrjcce.ac.in/xaboutrndcell.php" },
      { label: "Policy & Facilities", href: "https://rvrjcce.ac.in/xrndpolicyfacilities.php" },
      { label: "Research Centers", href: "https://rvrjcce.ac.in/xresearchcenters.php" },
      { label: "Institute IRINS", href: "https://rvrjcce.irins.org/", external: true },
      { label: "Patents", href: "https://rvrjcce.ac.in/xpatents.php" },
      { label: "Sponsored Projects", href: "https://rvrjcce.ac.in/xsponsoredprojects.php" },
      { label: "Guides & Scholars", href: "https://rvrjcce.ac.in/xguidesnscholars.php" },
      { label: "Publications", href: "https://rvrjcce.ac.in/publications.php" },
    ],
  },
  { label: "Results", href: "https://rvrjcce.ac.in/xresults-new.php" },
  { label: "Placements", href: "https://rvrjcce.ac.in/xtrainingandplacements.php" },
  { label: "FeePayments", href: "https://rvrjcce.ac.in/xfeepayments.php" },
];

export const OFFICIAL_MARQUEE_ITEMS: string[] = [
  "Swayam NPTEL IIT Madras recognized the college with 'AAA' Grade for the third time (National Level-Sixth Rank in the Country and First Rank in the State).",
  "One among top 100 private Engineering colleges in ARIIA Ranking in INDIA.",
  "The first Engineering College in the state with all eligible UG Programmes Accredited Seven times in 1998, 2002, 2007, 2012, 2017, 2021, 2022.",
];

export interface OfficialSlide {
  src: string;
  alt: string;
  fallback: string;
}

export const OFFICIAL_CAROUSEL_SLIDES: OfficialSlide[] = [
  {
    src: "https://drive.google.com/thumbnail?id=14S4tKl61RsxDzCE0lZgCBi1cgCWbiFZm&sz=w1600",
    alt: "RVR & JC Placements 2027 — Surya Tech Solutions & Sundram Fasteners",
    fallback: "/img/rvrjc-campus.jpeg",
  },
  {
    src: "/img/official/slides/tcs-group-2027.gif",
    alt: "739 Placements — TCS Outgoing Batch of 2026-2027",
    fallback: "/img/rvrjc-campus.jpeg",
  },
  {
    src: "/img/official/slides/mba-placements-25-27.jpg",
    alt: "Department of Management Sciences MBA Placement Success Celebration 2025-27",
    fallback: "/img/rvrjc-campus.jpeg",
  },
  {
    src: "/img/official/slides/placements-14-11-26.jpg",
    alt: "RVR & JC Placements 2026-27 Highlights",
    fallback: "/img/rvrjc-campus.jpeg",
  },
  {
    src: "https://drive.google.com/thumbnail?id=1v9SnXbuwd7FYLL2RatrUODp1Xlb1jpWl&sz=w1600",
    alt: "RVR & JC Placements 2027 — Laurus Labs & Bheema",
    fallback: "/img/rvrjc-campus.jpeg",
  },
  {
    src: "https://drive.google.com/thumbnail?id=1V2I-as5g0BBWMK-I3ihZ9qiJ45CyIFVP&sz=w1000",
    alt: "RVR & JC Placement Highlights — Slide 6",
    fallback: "/img/rvrjc-campus.jpeg",
  },
  {
    src: "https://drive.google.com/thumbnail?id=1g_BQK680t0EeD3JEtlY9B26NQNipak95&sz=w1000",
    alt: "RVR & JC Placement Highlights — Slide 7",
    fallback: "/img/rvrjc-campus.jpeg",
  },
  {
    src: "/img/official/slides/highest-package-26-27.gif",
    alt: "RVR & JC 2026-27 Highest Package",
    fallback: "/img/rvrjc-campus.jpeg",
  },
  {
    src: "https://drive.google.com/thumbnail?id=1z-Y6QPXo3NxIaN8MDGyu-f6E4N9e1b7c&sz=w1000",
    alt: "RVR & JC Placement Highlights — Slide 9",
    fallback: "/img/rvrjc-campus.jpeg",
  },
  {
    src: "https://drive.google.com/thumbnail?id=10rsj-2uzn02FkHqWEpIMPDSY4sObAeAT&sz=w1000",
    alt: "RVR & JC Placement Highlights — Slide 10",
    fallback: "/img/rvrjc-campus.jpeg",
  },
  {
    src: "https://drive.google.com/thumbnail?id=1HgQiXK8O_hKcxRBMU_Z8_yOQKmTZRupr&sz=w1000",
    alt: "RVR & JC Placement Highlights — Slide 11",
    fallback: "/img/rvrjc-campus.jpeg",
  },
];

export type CampusUpdateTabId =
  | "latest-news"
  | "exam-schedules"
  | "exam-timetables"
  | "exam-results"
  | "placements-news";

export interface CampusUpdateEntry {
  title: string;
  href: string;
}

export interface CampusUpdateCategory {
  id: CampusUpdateTabId;
  label: string;
  heading: string;
  bg: string;
  badgeCount?: number;
  items: CampusUpdateEntry[];
  ctaLabel?: string;
  ctaHref?: string;
}

export const OFFICIAL_CAMPUS_UPDATES: CampusUpdateCategory[] = [
  {
    id: "latest-news",
    label: "Campus News",
    heading: "Campus News",
    bg: "#007bff",
    badgeCount: 1,
    items: [
      {
        title: "Notice Holiday on 01-01-2027",
        href: "https://drive.google.com/file/d/1yJWdgaOPsLJuOc5ZzBpSE2woF3sv_ZXy/view?usp=drive_link",
      },
    ],
    ctaLabel: "Previous Notifications",
    ctaHref: "https://rvrjcce.ac.in/xpreviousnotifications.php",
  },
  {
    id: "exam-schedules",
    label: "Examination News",
    heading: "Examination News",
    bg: "#28a745",
    badgeCount: 0,
    items: [],
  },
  {
    id: "exam-timetables",
    label: "Examination TimeTables",
    heading: "Upcoming Examination TimeTables",
    bg: "#00008b",
    badgeCount: 8,
    items: [
      {
        title: "Time-Table I-MBA II-Sem Supply. R25",
        href: "https://drive.google.com/file/d/1fQB-Es7fedVZhkvrlvntKGFs12Z2pWGS/view?usp=drive_link",
      },
      {
        title: "Time-Table I-MCA II-Sem Supply. R25",
        href: "https://drive.google.com/file/d/1jLGNTRJpryziES2hLwjR0hHv3e2fv40o/view?usp=drive_link",
      },
      {
        title: "Time-Table I-MBA I-Sem Reg & Supply. R25",
        href: "https://drive.google.com/file/d/1i7it0KZr-KU3ub1s4_Xk15u2dG4efar0/view?usp=drive_link",
      },
      {
        title: "Time-Table I-MCA I-Sem Reg. & Supply. R25",
        href: "https://drive.google.com/file/d/19FA9f5TB5jjj7BZKgAbD8VL6neOmxHXU/view?usp=drive_link",
      },
      {
        title: "Time-Table BBA Sem-II 1st Year Reg & Supply. R24",
        href: "https://drive.google.com/file/d/1TwfIv0FAu62u1AbrtAhXCgmnkji-u215/view?usp=drive_link",
      },
      {
        title: "Time-Table B.Tech Sem-II 1st Year R24 Supply.Exams.",
        href: "https://drive.google.com/file/d/1o1nzoazHMjjEycOMn-rCp-6aulb7WC3D/view?usp=drive_link",
      },
      {
        title: "Time-Table B.Tech Sem-I 1st Year R26 Regular Exams.",
        href: "https://drive.google.com/file/d/19oWWYPSDdc9LCJiK6BcCis2Dfgg5Ycyv/view?usp=drive_link",
      },
      {
        title: "Notice Time-Table II-Midterm Exams. I-B.Tech.,I-Sem R26",
        href: "https://drive.google.com/file/d/1PfSwTMAPZRE3h0REuc3LJCsUl0POph8Q/view?usp=drive_link",
      },
    ],
    ctaLabel: ">>>>  View More Details  >>>>",
    ctaHref: "https://rvrjcce.ac.in/xexamtimetables.php",
  },
  {
    id: "exam-results",
    label: "Examination Results",
    heading: "Examination Results",
    bg: "#dc3545",
    items: [
      {
        title: "Check Latest Examination Results Portal",
        href: "https://rvrjcce.ac.in/xresults-new.php",
      },
      {
        title: "Examination Cell Results Archive",
        href: "https://rvrjcce.ac.in/examcell/results/",
      },
    ],
  },
  {
    id: "placements-news",
    label: "Placements News",
    heading: "Placements News",
    bg: "#5433c4",
    badgeCount: 0,
    items: [],
  },
];

export const OFFICIAL_FEE_SCHEDULES: CampusUpdateEntry[] = [
  {
    title: "Notice Revaluation Fee BTech-sem-III [2nd yr] [R24] regular & supple",
    href: "https://drive.google.com/file/d/1zrLqVpTK1P1sfmfXvnrWRN74M-VxEHS3/view?usp=drive_link",
  },
];

export const OFFICIAL_OVERVIEW_STATS = [
  {
    id: "placements",
    target: 3300,
    label: "Placements in last 3 years",
    bg: "#00BFA6",
  },
  {
    id: "companies",
    target: 200,
    label: "Companies visited to campus",
    bg: "#FF6F61",
  },
  {
    id: "package",
    target: 25,
    label: "Highest LPA in last 3 years",
    bg: "#c33764",
  },
  {
    id: "faculty",
    target: 350,
    label: "Faculty Count",
    bg: "#1d2671",
  },
] as const;

const RECRUITER_LOGO_FILES = [
  "3.png",
  "COGNIZANT.png",
  "DataEconomy.png",
  "TCS.png",
  "This.png",
  "accenture.png",
  "bajaj finserv.png",
  "blaize.png",
  "brillio.png",
  "byjus.png",
  "capgemini.png",
  "darwinbox.png",
  "deccan.png",
  "epam.png",
  "flipkart.png",
  "funnl.png",
  "hcltech.png",
  "hetero.png",
  "hexaware.png",
  "hyundai.png",
  "infosys.png",
  "instruments india.png",
  "jsw.png",
  "keka.png",
  "kobelco.png",
  "laurus labs.png",
  "medha.png",
  "miracle.png",
  "moschip.png",
  "msno.png",
  "quinbay.png",
  "ramco.png",
  "riktam.png",
  "rinex.png",
  "soctronics.png",
  "sonata.png",
  "standard.png",
  "tech mahindra.png",
  "virtusa.png",
  "wayfair.png",
];

export const OFFICIAL_RECRUITER_LOGOS = RECRUITER_LOGO_FILES.map((file) => ({
  name: file.replace(/\.png$/i, ""),
  src: `/img/official/logos/${file.toLowerCase().replace(/ /g, "-")}`,
}));

export interface CampusLifeCard {
  title: string;
  desc: string;
  image: string;
  alt: string;
  href: string;
  cta: string;
}

export const OFFICIAL_CAMPUS_LIFE_CARDS: CampusLifeCard[] = [
  {
    title: "National Cadet Corps (NCC)",
    desc: "NCC offers students a vibrant opportunity to develop leadership and discipline through military-style training.",
    image: "/img/official/campus-life/ncc.jpg",
    alt: "National Cadet Corps (NCC)",
    href: "https://rvrjcce.ac.in/NCC/xncc.php",
    cta: "View more",
  },
  {
    title: "National Service Scheme (NSS)",
    desc: "Join NSS to be part of a movement aimed at building a better society through community service and social work.",
    image: "/img/official/campus-life/nss.png",
    alt: "National Service Scheme (NSS)",
    href: "https://rvrjcce.ac.in/NSS/index.php",
    cta: "View More",
  },
  {
    title: "Cultural Club",
    desc: "Showcase your talents in drama, and art with the vibrant activities of the Cultural Club! Join us for exciting events .",
    image: "/img/official/campus-life/culturals.jpg",
    alt: "Cultural Club",
    href: "https://rvrjcce.ac.in/sico/index.php",
    cta: "View More",
  },
];

export const OFFICIAL_SPOTLIGHT_IMAGES = [
  {
    src: "/img/official/spotlight/rujangna-2025.jpg",
    alt: "Rujangna 2025",
  },
  {
    src: "/img/official/spotlight/40th-annual-day.jpg",
    alt: "40th Annual Day Celebrations",
  },
  {
    src: "/img/official/spotlight/idebootcamp.jpg",
    alt: "Inaugural Event of AICTE IDE Bootcamp",
  },
  {
    src: "/img/official/spotlight/campus-event-8.jpg",
    alt: "RVR & JC Campus Event",
  },
  {
    src: "/img/official/spotlight/tcs-leadership-visit.jpg",
    alt: "TCS Leadership Team Visited on 24-01-2025",
  },
];

export const OFFICIAL_HELPLINES = [
  {
    title: "City Centre, SVN Colony, Guntur:",
    value: "0863-2232505",
  },
  {
    title: "Examinations & Certificates:",
    value: "9985271179, 9966641530",
  },
  {
    title: "Fee Particulars / Accounts:",
    value: "9493239173, 9490032306",
  },
  {
    title: "Scholarships:",
    value: "8790413309, 7901493318",
  },
];

export interface FooterColumn {
  heading: string;
  links: Array<{ label: string; href: string }>;
}

export const OFFICIAL_FOOTER_COLUMNS: FooterColumn[] = [
  {
    heading: "Quick Links",
    links: [
      { label: "Online Payments", href: "https://rvrjcce.ac.in/xfeepayments.php" },
      { label: "News Letters", href: "https://rvrjcce.ac.in/xnewsletters.php" },
      { label: "Alumni", href: "https://alumni.rvrjcce.ac.in/" },
      { label: "Central Library", href: "https://rvrjcce.ac.in/xlibrary.php" },
      { label: "Moodle/LMS", href: "http://courses.rvrjc.ac.in/moodle/" },
      { label: "Placement Portal", href: "http://tandp.rvrjcce.ac.in/" },
      {
        label: "Grievance Redressal Cell",
        href: "https://rvrjcce.ac.in/xstudgrievances.php",
      },
      {
        label: "Social Protection Cell",
        href: "https://rvrjcce.ac.in/xsocialprotectioncell.php",
      },
      { label: "Transport Committee", href: "https://rvrjcce.ac.in/xtransport.php" },
      {
        label: "Internal Committee/ Internal Complaints Committee",
        href: "https://rvrjcce.ac.in/xicicc.php",
      },
      {
        label: "ECO Friendly Practices",
        href: "https://rvrjcce.ac.in/files/Ecofriendly_Practices_Write_Up_KS.pdf",
      },
      {
        label: "Extra Curricular & Co-Curricular Activities",
        href: "https://rvrjcce.ac.in/sico/index.php",
      },
      { label: "Photo Gallery", href: "https://rvrjcce.ac.in/xgallery.php" },
      { label: "Feedback", href: "https://rvrjcce.ac.in/xfeedback.php" },
    ],
  },
  {
    heading: "Quick Information",
    links: [
      { label: "Best Practices", href: "https://rvrjcce.ac.in/xbestpractices.php" },
      { label: "Web Studio", href: "https://rvrjcce.ac.in/xwebstudio.php" },
      { label: "Web Portal", href: "https://rvrjcce.ac.in/xwebportal.php" },
      { label: "Facilities", href: "https://rvrjcce.ac.in/xfacilities.php" },
      {
        label: "Training & Placements",
        href: "https://rvrjcce.ac.in/xtrainingandplacements.php",
      },
      { label: "Career Guidance Cell", href: "https://rvrjcce.ac.in/xcgc_about.php" },
      { label: "Anti-Ragging", href: "https://rvrjcce.ac.in/xantiragging.php" },
      { label: "Examination Section", href: "https://rvrjcce.ac.in/examcell/" },
      {
        label: "Student Wellness Centre",
        href: "https://rvrjcce.ac.in/studentwellnesscenter/Project-SWC",
      },
      {
        label: "Swayam-NPTEL Local Chaapter",
        href: "https://rvrjcce.ac.in/xswayamnptel.php",
      },
      { label: "AICTE-PRERANA", href: "https://rvrjcce.ac.in/xaicteprerana.php" },
      {
        label: "ISTE chapter and ISTE Student chapter",
        href: "https://rvrjcce.ac.in/xisteyogameditation.php",
      },
      { label: "IEEE Student Branch", href: "https://rvrjcce.ac.in/IEEE" },
      {
        label: "Code of Conduct",
        href: "https://rvrjcce.ac.in/files/CODE-OF-CONDUCT-2018.pdf",
      },
      {
        label: "College Services Directory",
        href: "https://rvrjcce.ac.in/xstaffdirectory.php",
      },
    ],
  },
  {
    heading: "Important Links",
    links: [
      { label: "AICTE Approvals", href: "https://rvrjcce.ac.in/xAICTE.php" },
      { label: "NAAC Reports", href: "https://rvrjcce.ac.in/xnaac.php" },
      {
        label: "Autonomous Order",
        href: "https://rvrjcce.ac.in/files/AUTONOMOUS%20LETTER_UGC_17032024180546.PDF",
      },
      { label: "NBA Orders", href: "https://rvrjcce.ac.in/xNBA.php" },
      {
        label: "Audited Financial Statements",
        href: "https://rvrjcce.ac.in/xauditedfinancial.php",
      },
      {
        label: "EPFO",
        href: "https://rvrjcce.ac.in/files/EPFO-FORM-5A_RVRJCCE.pdf",
      },
      {
        label: "Internal Quality Assurance Cell (IQAC)",
        href: "https://rvrjcce.ac.in/xiqac.php",
      },
      {
        label: "National Institutional Ranking Framework (NIRF)-2026",
        href: "https://rvrjcce.ac.in/xnirf-2024.php",
      },
      {
        label: "ISO 21001:2018 Certification",
        href: "https://rvrjcce.ac.in/xisocertification.php",
      },
      {
        label: "Mandatory Disclosure",
        href: "https://rvrjcce.ac.in/files/MANDATORY%20DISCLOSURE%20AS%20ON%2001-02-2026.pdf",
      },
      {
        label: "Institute Level Committees",
        href: "https://rvrjcce.ac.in/xcommittees/xcommittee.php",
      },
      {
        label: "Details of the college",
        href: "https://rvrjcce.ac.in/detailesofthecollege.php",
      },
    ],
  },
  {
    heading: "Research & Innovations",
    links: [
      { label: "R & D Cell", href: "https://rvrjcce.ac.in/xaboutresearch.php" },
      { label: "RJ E-NEST (iTBI)", href: "https://rvrjcce.ac.in/rjenest" },
      { label: "AICTE-IDEA Lab", href: "https://rvrjcce.ac.in/aicteidealab" },
      {
        label: "Institution's Innovation Council (IIC)",
        href: "https://rvrjcce.ac.in/xiic.php",
      },
      {
        label: "Innoforge: Ideate & Prototype Club",
        href: "https://rvrjcce.ac.in/xinnoforgeobjectives.php",
      },
      { label: "SMART INDIA HACKATHON (SIH)", href: "https://rvrjcce.ac.in/xsih.php" },
      {
        label: "CLUB SAPPHIRE (AICTE-SPICES)",
        href: "https://rvrjcce.ac.in/ClubSapphire",
      },
      {
        label: "Skill Development Center",
        href: "https://rvrjcce.ac.in/xaboutapssdc.php",
      },
      { label: "EDC Cell", href: "https://rvrjcce.ac.in/xemdcell.php" },
      {
        label: "IIT Bombay Remote Centre",
        href: "https://rvrjcce.ac.in/xiitbombayremotecentre.php",
      },
    ],
  },
];

export const OFFICIAL_SOCIAL_LINKS = [
  { name: "YouTube", href: "https://www.youtube.com/c/RVRJCCollegeofEngineering" },
  { name: "Facebook", href: "https://www.facebook.com/rvrjcce.official" },
  { name: "X / Twitter", href: "https://x.com/rvrjc_official" },
  { name: "Instagram", href: "https://www.instagram.com/rvrjcce.official/" },
  {
    name: "LinkedIn",
    href: "https://www.linkedin.com/school/r.v.r.-&-j.c.-college-of-engineering/",
  },
];
