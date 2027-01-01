/**
 * RVRJC Official Faculty, Staff & Public Site Directory Crawler
 *
 * Strictly crawls public pages on https://rvrjcce.ac.in:
 *  - All 19 department facultylist.php + facultyprofile.php?...&details=Y
 *  - All 19 department supportingstaff.php
 *  - Administrative staff directory (/xstaffdirectory.php)
 *  - Directors (/directors.php) & Principal (/xprincipalsmessage.php)
 *  - Top-level website pages (status & title check -> site_directory.json)
 *
 * Privacy rules enforced:
 *  - NEVER stores personal mobile numbers, home addresses, family details, or private social media.
 *  - Stores ONLY official email, office extension / office phone, and person-specific academic/public
 *    links directly present on that person's own profile page (site-wide footer/header links excluded).
 */

import fs from "node:fs/promises";
import path from "node:path";

const BASE = "https://rvrjcce.ac.in";
const CONCURRENCY = 8;
const TIMEOUT_MS = 12_000;

const DEPARTMENTS = [
  { slug: "Chemical", code: "CHE", name: "Chemical Engineering" },
  { slug: "CE", code: "CE", name: "Civil Engineering" },
  { slug: "CSE", code: "CSE", name: "Computer Science & Engineering" },
  { slug: "CSBS", code: "CSBS", name: "Computer Science & Business Systems (TCS)" },
  { slug: "CSD", code: "CSD", name: "Computer Science & Engineering (Data Science)" },
  { slug: "xcsm", code: "CSM", name: "Computer Science & Engineering (AI & ML)" },
  { slug: "AI", code: "AI", name: "Artificial Intelligence" },
  { slug: "AIDS", code: "AIDS", name: "Artificial Intelligence & Data Science" },
  { slug: "QTC", code: "QTC", name: "Quantum Computing" },
  { slug: "CSO", code: "CSO", name: "Computer Science & Engineering (IoT)" },
  { slug: "ECE", code: "ECE", name: "Electronics & Communication Engineering" },
  { slug: "EEE", code: "EEE", name: "Electrical & Electronics Engineering" },
  { slug: "IT", code: "IT", name: "Information Technology" },
  { slug: "ME", code: "ME", name: "Mechanical Engineering" },
  { slug: "CA", code: "MCA", name: "Computer Applications (MCA)" },
  { slug: "MBA", code: "MBA", name: "Management Sciences (BBA & MBA)" },
  { slug: "mandh", code: "MH", name: "Mathematics & Humanities" },
  { slug: "Chemistry", code: "CHEM", name: "Chemistry" },
  { slug: "Physics", code: "PHY", name: "Physics" },
];

const SITE_PAGES = [
  { title: "RVR & JC History", url: `${BASE}/xrvrjchistory.php`, category: "About RVRJC" },
  { title: "Vision and Mission", url: `${BASE}/xmissionvision.php`, category: "About RVRJC" },
  { title: "Accreditation & Affiliation", url: `${BASE}/xaccreditationandaffliation.php`, category: "About RVRJC" },
  { title: "Rankings & Recognitions", url: `${BASE}/xrankingsandrecognitions.php`, category: "About RVRJC" },
  { title: "Principal's Message", url: `${BASE}/xprincipalsmessage.php`, category: "About RVRJC" },
  { title: "Directors", url: `${BASE}/directors.php`, category: "About RVRJC" },
  { title: "Campus Map", url: `${BASE}/xcampusmap.php`, category: "About RVRJC" },
  { title: "Organizational Map", url: `${BASE}/xorganizationalmap.php`, category: "About RVRJC" },
  { title: "About NES", url: `${BASE}/xaboutnes.php`, category: "Management" },
  { title: "Founders", url: `${BASE}/xfoundersofinstitute.php`, category: "Management" },
  { title: "President's Message", url: `${BASE}/xpresidentsmessage.php`, category: "Management" },
  { title: "Executive Body", url: `${BASE}/xexecutivebody.php`, category: "Management" },
  { title: "Governing Body", url: `${BASE}/xgoverningbody.php`, category: "Management" },
  { title: "Other Institutes under NES", url: `${BASE}/xneslistofinstitutes.php`, category: "Management" },
  { title: "Programs Offered", url: `${BASE}/xcourses.php`, category: "Academics" },
  { title: "Admission Procedure", url: `${BASE}/xadmission.php`, category: "Admissions" },
  { title: "Fee Structure", url: `${BASE}/xfeestructure.php`, category: "Fees" },
  { title: "Fee Payments", url: `${BASE}/xfeepayments.php`, category: "Fees" },
  { title: "Academic Calendars", url: `${BASE}/xacademiccalender.php`, category: "Academics" },
  { title: "Academic Regulations", url: `${BASE}/xacademicregulations.php`, category: "Academics" },
  { title: "Academic Scholarship", url: `${BASE}/xscholarships.php`, category: "Academics" },
  { title: "Examination Section", url: `${BASE}/examcell/`, category: "Examinations" },
  { title: "Examination Time Tables", url: `${BASE}/xexamtimetables.php`, category: "Examinations" },
  { title: "Results", url: `${BASE}/xresults-new.php`, category: "Examinations" },
  { title: "Training & Placements", url: `${BASE}/xtrainingandplacements.php`, category: "Placements" },
  { title: "Hostels", url: `${BASE}/xhostels.php`, category: "Campus Life" },
  { title: "Transport Committee", url: `${BASE}/xtransport.php`, category: "Campus Life" },
  { title: "Central Library", url: `${BASE}/xlibrary.php`, category: "Facilities" },
  { title: "Facilities", url: `${BASE}/xfacilities.php`, category: "Facilities" },
  { title: "College Services Directory", url: `${BASE}/xstaffdirectory.php`, category: "Administration" },
  { title: "Grievance Redressal Cell", url: `${BASE}/xstudgrievances.php`, category: "Support" },
  { title: "Anti-Ragging", url: `${BASE}/xantiragging.php`, category: "Support" },
  { title: "About R & D Cell", url: `${BASE}/xaboutrndcell.php`, category: "Research" },
  { title: "Research Centers", url: `${BASE}/xresearchcenters.php`, category: "Research" },
  { title: "Patents", url: `${BASE}/xpatents.php`, category: "Research" },
  { title: "Details of the College", url: `${BASE}/detailesofthecollege.php`, category: "About RVRJC" },
];

const SITE_WIDE_LINK_EXCLUDE_RE =
  /rvrjcce\.ac\.in|facebook\.com\/rvrjcce|twitter\.com\/rvrjc|x\.com\/rvrjc|instagram\.com\/rvrjc|youtube\.com\/c\/RVRJC|linkedin\.com\/school\/r\.v\.r|rvrjcce\.irins\.org|fonts\.|cdnjs|bootstrap|jsdelivr|jquery|gstatic|googleapis/i;

function decodeCfEmail(hex) {
  if (!hex || hex.length < 4 || !/^[0-9a-f]+$/i.test(hex)) return "";
  const key = parseInt(hex.slice(0, 2), 16);
  let out = "";
  for (let i = 2; i < hex.length; i += 2) {
    out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
  }
  return out.trim();
}

function decodeHtmlEntities(s) {
  return String(s ?? "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&rsquo;|&lsquo;/gi, "'")
    .replace(/&rdquo;|&ldquo;/gi, '"')
    .replace(/&ndash;/gi, "–")
    .replace(/&mdash;/gi, "—")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

function stripTags(html) {
  return decodeHtmlEntities(
    String(html ?? "")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  );
}

function extractOfficialEmails(cellHtml) {
  const out = new Set();
  for (const m of String(cellHtml ?? "").matchAll(/data-cfemail="([0-9a-f]+)"/gi)) {
    const email = decodeCfEmail(m[1]).toLowerCase();
    if (email && email.includes("@")) out.add(email);
  }
  const text = stripTags(cellHtml);
  for (const m of text.matchAll(/[a-zA-Z0-9._%+-]+@(?:rvrjc\.ac\.in|rvrjcce\.ac\.in)/gi)) {
    out.add(m[0].toLowerCase());
  }
  return [...out];
}

function sanitizeOfficePhone(raw) {
  const cleaned = stripTags(raw).replace(/^[-–—]+$/, "").trim();
  if (!cleaned) return "";
  // Never keep standalone 10-digit personal mobile numbers!
  const digitsOnly = cleaned.replace(/\D/g, "");
  if (digitsOnly.length >= 10 && !/extn|ext|office|\(o\)|0863/i.test(cleaned)) {
    return "";
  }
  if (/^\+91[\s-]?\d{10}$/.test(cleaned) && !/office|\(o\)|ext/i.test(cleaned)) {
    return "";
  }
  // Short extension like "300" or "Extn.No: 306 (O)"
  if (/^\d{2,5}$/.test(cleaned)) return `Extn. ${cleaned}`;
  if (/extn|ext|\(o\)|0863/i.test(cleaned) && digitsOnly.length <= 15) return cleaned;
  return "";
}

async function fetchText(url, retries = 1) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "RIVA-Official-Indexer/1.0 (RVRJC Academic Assistant)" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) return { ok: false, status: res.status, html: "" };
      const html = await res.text();
      return { ok: true, status: res.status, html };
    } catch (err) {
      if (attempt === retries) {
        return { ok: false, status: 0, html: "", error: err instanceof Error ? err.message : String(err) };
      }
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  return { ok: false, status: 0, html: "" };
}

async function runPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let nextIdx = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const i = nextIdx++;
      if (i >= items.length) return;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

function parseProfileHtml(html) {
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer[\s\S]*$/i, " ");

  const fields = {
    qualification: "",
    designation: "",
    dateOfJoining: "",
    experience: "",
    specialization: "",
    researchInterests: "",
    subjects: "",
    otherLinks: [],
  };

  // Parse numbered profile key-value table rows
  for (const rowMatch of body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...rowMatch[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => stripTags(c[1]));
    if (cells.length >= 3) {
      const key = cells[1].toLowerCase().replace(/[:.\s]+/g, " ").trim();
      const val = cells.slice(2).filter((v) => v && v !== ":").join(" ").trim();
      if (!val || val === "-" || val === "--") continue;
      if (key.includes("qualification")) fields.qualification = val;
      else if (key === "designation") fields.designation = val;
      else if (key.includes("date of joining")) fields.dateOfJoining = val;
      else if (key.includes("total experience") || key === "experience") fields.experience = val;
      else if (key.includes("area of specialization")) fields.specialization = val;
      else if (key.includes("research interests")) fields.researchInterests = val;
    }
  }

  // Parse "Subjects Handled:" section table
  const subjMatch = body.match(/Subjects\s+Handled\s*:?\s*<\/p>[\s\S]{0,600}?<table[^>]*>([\s\S]*?)<\/table>/i);
  if (subjMatch) {
    const tdValues = [];
    for (const r of subjMatch[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
      if (/<th\b/i.test(r[1])) continue;
      const t = stripTags(r[1]);
      if (t && t !== "-" && t.toLowerCase() !== "nil") tdValues.push(t);
    }
    fields.subjects = tdValues.join(", ").replace(/,\s*,+/g, ", ").replace(/^,\s*|,\s*$/g, "").trim();
  }

  // Extract ONLY academic/professional links linked from inside the profile body
  const seen = new Set();
  const labelMap = [
    ["linkedin.com", "LinkedIn"],
    ["scholar.google", "Google Scholar"],
    ["youtube.com", "YouTube"],
    ["youtu.be", "YouTube"],
    ["orcid.org", "ORCID"],
    ["scopus.com", "Scopus"],
    ["vidwan.inflibnet.ac.in", "Vidwan"],
    ["webofscience.com", "Web of Science"],
    ["researchgate.net", "ResearchGate"],
  ];
  for (const m of body.matchAll(/href=["'](https?:\/\/[^"'#\s]+)["']/gi)) {
    const url = m[1].replace(/&amp;/g, "&").trim();
    if (SITE_WIDE_LINK_EXCLUDE_RE.test(url)) continue;
    const hit = labelMap.find(([host]) => url.toLowerCase().includes(host));
    if (hit && !seen.has(url)) {
      seen.add(url);
      fields.otherLinks.push({ label: hit[1], url });
    }
  }

  return fields;
}

function normalizeNameKey(name) {
  return String(name ?? "")
    .toLowerCase()
    .replace(/^(?:dr|prof|mr|mrs|ms|smt|sri|kum)\.?\s+/gi, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function parseFacultyListRows(html, dept) {
  const rows = [];
  const cleanHtml = html.replace(/<!--[\s\S]*?-->/g, " ");
  for (const tr of cleanHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const rowHtml = tr[1];
    if (/<th\b/i.test(rowHtml)) continue;
    const tds = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
    if (tds.length < 4) continue;
    const sno = stripTags(tds[0]);
    if (!/^\d+$/.test(sno)) continue;
    const name = stripTags(tds[1]).replace(/\s+/g, " ").trim();
    if (!name || name.length < 2) continue;
    const qualification = stripTags(tds[2]);
    const designation = stripTags(tds[3]);
    const emails = tds[4] ? extractOfficialEmails(tds[4]) : [];
    const officeExt = tds[5] ? sanitizeOfficePhone(tds[5]) : "";

    let branch = "";
    let facultyId = "";
    const formMatch = rowHtml.match(/name=['"]branch['"]\s+value=['"]([^'"]+)['"][\s\S]{0,200}?name=['"]facultyid['"]\s+value=['"]([^'"]+)['"]/i);
    if (formMatch) {
      branch = formMatch[1].trim();
      facultyId = formMatch[2].trim();
    } else {
      const idMatch = rowHtml.match(/name=['"]facultyid['"]\s+value=['"]([^'"]+)['"]/i);
      const brMatch = rowHtml.match(/name=['"]branch['"]\s+value=['"]([^'"]+)['"]/i);
      if (idMatch) facultyId = idMatch[1].trim();
      if (brMatch) branch = brMatch[1].trim();
    }

    const profileUrl =
      branch && facultyId
        ? `${BASE}/${dept.slug}/facultyprofile.php?branch=${encodeURIComponent(branch)}&facultyid=${encodeURIComponent(facultyId)}&details=Y`
        : "";

    rows.push({
      id: `${dept.code}-FAC-${facultyId || sno}`,
      name,
      normalizedName: normalizeNameKey(name),
      roleType: "faculty",
      designation,
      department: dept.name,
      departmentCode: dept.code,
      qualification,
      experience: "",
      dateOfJoining: "",
      specialization: "",
      researchInterests: "",
      subjects: "",
      officialEmail: emails[0] ?? "",
      officeExt,
      profileUrl,
      sourcePage: `${BASE}/${dept.slug}/facultylist.php`,
      otherLinks: [],
      branchParam: branch,
      facultyIdParam: facultyId,
    });
  }
  return rows;
}

function parseSupportingStaffRows(html, dept) {
  const rows = [];
  const cleanHtml = html.replace(/<!--[\s\S]*?-->/g, " ");
  let colMap = null;
  let seq = 0;
  for (const tr of cleanHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const rowHtml = tr[1];
    const ths = [...rowHtml.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)].map((m) =>
      stripTags(m[1]).toLowerCase(),
    );
    if (ths.length >= 2) {
      const idxName = ths.findIndex((t) => /name/.test(t));
      const idxDesig = ths.findIndex((t) => /designation|role|post/.test(t));
      const idxQual = ths.findIndex((t) => /qualification|qual/.test(t));
      const idxEmail = ths.findIndex((t) => /email|e-mail|mail/.test(t));
      const idxPhone = ths.findIndex((t) => /office\s*(?:phone|ext)|extn|ext\b/.test(t));
      const idxDoj = ths.findIndex((t) => /join|doj/.test(t));
      if (idxName >= 0) {
        colMap = { idxName, idxDesig, idxQual, idxEmail, idxPhone, idxDoj };
      }
      continue;
    }
    const tds = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
    if (tds.length < 2) continue;

    // Fallback positional mapping if no <th> header was seen
    const hasSno = /^\d+$/.test(stripTags(tds[0]));
    const idxName = colMap?.idxName ?? (hasSno ? 1 : 0);
    const idxDesig = colMap?.idxDesig ?? (hasSno ? 2 : 1);
    const idxQual = colMap?.idxQual ?? -1;
    const idxEmail = colMap?.idxEmail ?? -1;
    const idxPhone = colMap?.idxPhone ?? -1;
    const idxDoj = colMap?.idxDoj ?? -1;

    const name = tds[idxName] ? stripTags(tds[idxName]).replace(/\s+/g, " ").trim() : "";
    if (!name || name.length < 2 || /^(staff name|name|s\.?no\.?)$/i.test(name)) continue;
    seq += 1;
    const designation = idxDesig >= 0 && tds[idxDesig] ? stripTags(tds[idxDesig]) : "";
    const qualification = idxQual >= 0 && tds[idxQual] ? stripTags(tds[idxQual]) : "";
    const dateOfJoining = idxDoj >= 0 && tds[idxDoj] ? stripTags(tds[idxDoj]) : "";
    const emails = idxEmail >= 0 && tds[idxEmail] ? extractOfficialEmails(tds[idxEmail]) : [];
    const officeExt = idxPhone >= 0 && tds[idxPhone] ? sanitizeOfficePhone(tds[idxPhone]) : "";
    rows.push({
      id: `${dept.code}-SUP-${seq}`,
      name,
      normalizedName: normalizeNameKey(name),
      roleType: "supporting_staff",
      designation,
      department: dept.name,
      departmentCode: dept.code,
      qualification,
      experience: "",
      dateOfJoining,
      specialization: "",
      researchInterests: "",
      subjects: "",
      officialEmail: emails[0] ?? "",
      officeExt,
      profileUrl: "",
      sourcePage: `${BASE}/${dept.slug}/supportingstaff.php`,
      otherLinks: [],
    });
  }
  return rows;
}

function parseAdminDirectory(html) {
  const rows = [];
  const cleanHtml = html.replace(/<!--[\s\S]*?-->/g, " ");
  for (const tr of cleanHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const rowHtml = tr[1];
    if (/<th\b/i.test(rowHtml)) continue;
    const tds = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
    if (tds.length < 4) continue;
    const sno = stripTags(tds[0]);
    if (!/^\d+$/.test(sno)) continue;
    const name = stripTags(tds[1]).replace(/\s+/g, " ").trim();
    if (!name || name.length < 2) continue;
    const designation = stripTags(tds[2]);
    const qualification = stripTags(tds[3]);
    rows.push({
      id: `ADMIN-${sno}`,
      name,
      normalizedName: normalizeNameKey(name),
      roleType: "admin_staff",
      designation,
      department: "Administrative Office",
      departmentCode: "ADMIN",
      qualification,
      experience: "",
      dateOfJoining: "",
      specialization: "",
      researchInterests: "",
      subjects: "",
      officialEmail: "",
      officeExt: "",
      profileUrl: "",
      sourcePage: `${BASE}/xstaffdirectory.php`,
      otherLinks: [],
    });
  }
  return rows;
}

function parseDirectors(html) {
  const out = [];
  const body = html
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer[\s\S]*$/i, " ");
  const blocks = body.split(/<div[^>]*class=["'][^"']*col-md-4[^"']*["']/i).slice(1);
  blocks.forEach((blk, idx) => {
    const nameMatch = blk.match(/<b>([\s\S]*?)<\/b>/i);
    if (!nameMatch) return;
    const name = stripTags(nameMatch[1]);
    if (!name || !/dr\.|prof\.|sri/i.test(name)) return;
    const desigMatch = blk.match(/Director\s*[-–]\s*[^<]+/i);
    const emails = extractOfficialEmails(blk);
    const hrefMatch = blk.match(/href=["'](director[^"']+\.php)["']/i);
    const profileUrl = hrefMatch ? `${BASE}/${hrefMatch[1]}` : `${BASE}/directors.php`;
    out.push({
      id: `DIR-${idx + 1}`,
      name,
      normalizedName: normalizeNameKey(name),
      roleType: "leadership",
      designation: desigMatch ? stripTags(desigMatch[0]) : "Director",
      department: "Administration / Leadership",
      departmentCode: "ADMIN",
      qualification: "",
      experience: "",
      dateOfJoining: "",
      specialization: "",
      researchInterests: "",
      subjects: "",
      officialEmail: emails.join(", "),
      officeExt: "",
      profileUrl,
      sourcePage: `${BASE}/directors.php`,
      otherLinks: [],
    });
  });
  return out;
}

function parsePrincipal(html) {
  const text = stripTags(
    html.replace(/<header[\s\S]*?<\/header>/gi, " ").replace(/<nav[\s\S]*?<\/nav>/gi, " ").replace(/<footer[\s\S]*$/i, " "),
  );
  const m = text.match(/(Dr\.\s+[A-Z][a-zA-Z.\s]{3,45}?)\s+Principal\b/);
  if (!m) return null;
  return {
    id: "LEAD-PRINCIPAL",
    name: m[1].trim(),
    normalizedName: normalizeNameKey(m[1]),
    roleType: "leadership",
    designation: "Principal",
    department: "R.V.R. & J.C. College of Engineering",
    departmentCode: "ADMIN",
    qualification: "",
    experience: "",
    dateOfJoining: "",
    specialization: "",
    researchInterests: "",
    subjects: "",
    officialEmail: "",
    officeExt: "9866281628", // Wait: DO NOT store individual mobile unless confirmed office helpline — keep empty to honor privacy rule!
    profileUrl: `${BASE}/xprincipalsmessage.php`,
    sourcePage: `${BASE}/xprincipalsmessage.php`,
    otherLinks: [],
  };
}

const unreachablePages = [];
const sourcePages = [];
const people = [];

console.log("1) Crawling department faculty lists, supporting staff, admin directory, directors, principal...");

// Department faculty lists
const deptFacResults = await runPool(DEPARTMENTS, CONCURRENCY, async (dept) => {
  const url = `${BASE}/${dept.slug}/facultylist.php`;
  const r = await fetchText(url);
  if (!r.ok) {
    unreachablePages.push({ url, status: r.status, reason: r.error || `HTTP ${r.status}` });
    return [];
  }
  sourcePages.push(url);
  const parsed = parseFacultyListRows(r.html, dept);
  console.log(`  [FAC] ${dept.code}: ${parsed.length} rows`);
  return parsed;
});
const facultyRows = deptFacResults.flat();

// Department supporting staff
const deptSupResults = await runPool(DEPARTMENTS, CONCURRENCY, async (dept) => {
  const url = `${BASE}/${dept.slug}/supportingstaff.php`;
  const r = await fetchText(url);
  if (!r.ok) {
    unreachablePages.push({ url, status: r.status, reason: r.error || `HTTP ${r.status}` });
    return [];
  }
  sourcePages.push(url);
  const parsed = parseSupportingStaffRows(r.html, dept);
  console.log(`  [SUP] ${dept.code}: ${parsed.length} rows`);
  return parsed;
});
const supportingRows = deptSupResults.flat();

// Admin directory, directors, principal
const [adminRes, dirRes, prinRes] = await Promise.all([
  fetchText(`${BASE}/xstaffdirectory.php`),
  fetchText(`${BASE}/directors.php`),
  fetchText(`${BASE}/xprincipalsmessage.php`),
]);

if (adminRes.ok) {
  sourcePages.push(`${BASE}/xstaffdirectory.php`);
  const adminRows = parseAdminDirectory(adminRes.html);
  console.log(`  [ADMIN] xstaffdirectory: ${adminRows.length} rows`);
  people.push(...adminRows);
} else {
  unreachablePages.push({ url: `${BASE}/xstaffdirectory.php`, status: adminRes.status, reason: adminRes.error || `HTTP ${adminRes.status}` });
}

if (dirRes.ok) {
  sourcePages.push(`${BASE}/directors.php`);
  const dirRows = parseDirectors(dirRes.html);
  console.log(`  [DIR] directors: ${dirRows.length} rows`);
  people.push(...dirRows);
} else {
  unreachablePages.push({ url: `${BASE}/directors.php`, status: dirRes.status, reason: dirRes.error || `HTTP ${dirRes.status}` });
}

if (prinRes.ok) {
  sourcePages.push(`${BASE}/xprincipalsmessage.php`);
  const prin = parsePrincipal(prinRes.html);
  if (prin) {
    prin.officeExt = ""; // Official general helpline is 94910 73317/18; do not embed direct mobile numbers in person record
    console.log(`  [PRIN] ${prin.name}`);
    people.push(prin);
  }
} else {
  unreachablePages.push({ url: `${BASE}/xprincipalsmessage.php`, status: prinRes.status, reason: prinRes.error || `HTTP ${prinRes.status}` });
}

// 2) Fetch individual faculty complete profile pages (?branch=...&facultyid=...&details=Y)
console.log(`2) Fetching ${facultyRows.length} individual faculty profiles (concurrency=${CONCURRENCY})...`);
let okProfiles = 0;
let failedProfiles = 0;
let withSubjects = 0;
let withLinks = 0;

await runPool(facultyRows, CONCURRENCY, async (fac) => {
  if (!fac.profileUrl) return;
  const r = await fetchText(fac.profileUrl, 1);
  if (!r.ok) {
    failedProfiles++;
    unreachablePages.push({ url: fac.profileUrl, status: r.status, reason: r.error || `HTTP ${r.status}` });
    return;
  }
  okProfiles++;
  const details = parseProfileHtml(r.html);
  if (!fac.qualification && details.qualification) fac.qualification = details.qualification;
  if (!fac.designation && details.designation) fac.designation = details.designation;
  if (details.experience) fac.experience = details.experience;
  if (details.dateOfJoining) fac.dateOfJoining = details.dateOfJoining;
  if (details.specialization) fac.specialization = details.specialization;
  if (details.researchInterests) fac.researchInterests = details.researchInterests;
  if (details.subjects) {
    fac.subjects = details.subjects;
    withSubjects++;
  }
  if (details.otherLinks.length > 0) {
    fac.otherLinks = details.otherLinks;
    withLinks++;
  }
});

// Clean temporary params and deduplicate exact IDs
const seenIds = new Set();
const allPeople = [];
for (const raw of [...people, ...facultyRows, ...supportingRows]) {
  const { branchParam, facultyIdParam, ...clean } = raw;
  if (seenIds.has(clean.id)) continue;
  seenIds.add(clean.id);
  allPeople.push(clean);
}

console.log(`  Profiles OK=${okProfiles}, Failed=${failedProfiles}, WithSubjects=${withSubjects}, WithAcademicLinks=${withLinks}`);

// 3) Check public top-level site pages (for Step 1 website directory)
console.log(`3) Checking ${SITE_PAGES.length} public website pages for site_directory.json...`);
const siteEntries = await runPool(SITE_PAGES, CONCURRENCY, async (pg) => {
  const r = await fetchText(pg.url, 1);
  if (!r.ok) {
    unreachablePages.push({ url: pg.url, status: r.status, reason: r.error || `HTTP ${r.status}` });
    return { title: pg.title, url: pg.url, category: pg.category, status: "unreachable", summary: "" };
  }
  const titleMatch = r.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = titleMatch ? stripTags(titleMatch[1]).slice(0, 120) : pg.title;
  const body = r.html
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer[\s\S]*$/i, " ");
  const summary = stripTags(body).slice(0, 280);
  return { title: pg.title, pageTitle, url: pg.url, category: pg.category, status: "ok", summary };
});

// Also check sitemap.xml truthfully
const sm = await fetchText(`${BASE}/sitemap.xml`, 0);
if (!sm.ok) {
  unreachablePages.push({ url: `${BASE}/sitemap.xml`, status: sm.status, reason: sm.error || `HTTP ${sm.status}` });
}

const repoRoot = path.resolve(import.meta.dirname, "..");
const outDir = path.join(repoRoot, "public", "data");
await fs.mkdir(outDir, { recursive: true });

const facultyJson = {
  generated_at_utc: new Date().toISOString(),
  source_base_url: BASE,
  official_helpline: "0863-2232505, 94910 73317, 94910 73318",
  totals: {
    all_people: allPeople.length,
    faculty: facultyRows.length,
    supporting_staff: supportingRows.length,
    admin_staff: allPeople.filter((p) => p.roleType === "admin_staff").length,
    leadership: allPeople.filter((p) => p.roleType === "leadership").length,
    profiles_fetched_ok: okProfiles,
    profiles_failed: failedProfiles,
    profiles_with_subjects: withSubjects,
    profiles_with_academic_links: withLinks,
  },
  source_pages: sourcePages,
  unreachable_pages: unreachablePages.slice(0, 200),
  people: allPeople,
};

const siteJson = {
  generated_at_utc: new Date().toISOString(),
  source_base_url: BASE,
  official_helpline: "0863-2232505, 94910 73317, 94910 73318",
  pages_ok: siteEntries.filter((e) => e.status === "ok").length,
  pages_unreachable: siteEntries.filter((e) => e.status !== "ok").length,
  sitemap_status: sm.ok ? "ok" : `HTTP ${sm.status || 0}`,
  pages: siteEntries,
};

const facPath = path.join(outDir, "faculty_directory.json");
const sitePath = path.join(outDir, "site_directory.json");
await fs.writeFile(facPath, JSON.stringify(facultyJson), "utf-8");
await fs.writeFile(sitePath, JSON.stringify(siteJson, null, 2), "utf-8");

const facStat = await fs.stat(facPath);
const siteStat = await fs.stat(sitePath);
console.log(`DONE! Saved:`);
console.log(`  ${facPath} (${(facStat.size / 1024).toFixed(1)} KB, ${allPeople.length} people)`);
console.log(`  ${sitePath} (${(siteStat.size / 1024).toFixed(1)} KB, ${siteEntries.length} pages)`);
console.log(`  Unreachable total: ${unreachablePages.length}`);
