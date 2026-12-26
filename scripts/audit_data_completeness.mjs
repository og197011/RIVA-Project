#!/usr/bin/env node
/**
 * RIVA Data Completeness, URL Safety & Source-Conflict Audit (Final Repair.4)
 *
 * Audits all 9 production JSON datasets under `public/data/`:
 *  - Schema completeness & expected record counts
 *  - Official `rvrjcce.ac.in` & allowlisted URL safety (no malformed/javascript/untrusted URLs)
 *  - Regulation/programme coverage (17 booklets, 146 semester combos)
 *  - `hasPdf` / `pdfUrl` parity & missing scheme fields (`ltp`, `credits`)
 *  - `section` / `p > 0` consistency
 *  - Regulation page-reference coverage (11/17 with markers vs 6/17 without)
 *  - `9.25` split-clause rejoining across 6 booklets
 *  - Explicit source conflicts (R16 credit discrepancy, R25 CGPA typo, Grievance Redressal Policy)
 *
 * Prints structured JSON + readable summary and exits non-zero on any critical regression.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(REPO_ROOT, "public", "data");

const ALLOWED_EXTERNAL_HOSTS = new Set([
  "rvrjcce.ac.in",
  "courses.rvrjc.ac.in",
  "rvrjcce.irins.org",
  "cets.apsche.ap.gov.in",
  "drive.google.com",
  "docs.google.com",
]);

function isSafeOfficialUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim().replace(/ /g, "%20");
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const host = u.hostname.toLowerCase();
    return (
      host === "rvrjcce.ac.in" ||
      host.endsWith(".rvrjcce.ac.in") ||
      ALLOWED_EXTERNAL_HOSTS.has(host)
    );
  } catch {
    return false;
  }
}

function readJson(name) {
  const fullPath = path.join(DATA_DIR, name);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing dataset file: ${fullPath}`);
  }
  const stat = fs.statSync(fullPath);
  const data = JSON.parse(fs.readFileSync(fullPath, "utf8"));
  return { name, bytes: stat.size, data };
}

function auditUrls(records, fields, datasetName) {
  const unsafe = [];
  const hosts = {};
  let checked = 0;
  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    for (const f of fields) {
      const val = rec[f];
      if (!val) continue;
      checked++;
      if (!isSafeOfficialUrl(val)) {
        unsafe.push({
          dataset: datasetName,
          index: i,
          id: rec.id || rec.code || String(i),
          field: f,
          url: val,
        });
      } else {
        const h = new URL(val.trim().replace(/ /g, "%20")).hostname.toLowerCase();
        hosts[h] = (hosts[h] || 0) + 1;
      }
    }
  }
  return { checked, hosts, unsafeCount: unsafe.length, unsafeSample: unsafe.slice(0, 5) };
}

function main() {
  const errors = [];
  const warnings = [];

  const regFile = readJson("regulations_clauses.json");
  const semFile = readJson("semester_catalogue.json");
  const sylFile = readJson("syllabus_structured.json");
  const combFile = readJson("combined_subjects_index.json");
  const catFile = readJson("catalogue.json");
  const retFile = readJson("retrieval_index.json");
  const notFile = readJson("notices.json");
  const calFile = readJson("academic_calendars.json");
  const statsFile = readJson("stats.json");

  const regs = regFile.data;
  const sems = semFile.data;
  const syls = sylFile.data;
  const combs = combFile.data;
  const cat = catFile.data;
  const ret = retFile.data;
  const notices = notFile.data;
  const calendars = calFile.data;
  const stats = statsFile.data;

  // 1. Schema completeness across all 9 files
  if (!Array.isArray(regs) || regs.length !== 17) {
    errors.push(
      `Expected 17 regulation booklets in regulations_clauses.json, got ${Array.isArray(regs) ? regs.length : "non-array"}`,
    );
  }
  if (!Array.isArray(sems) || sems.length < 1200) {
    errors.push(
      `semester_catalogue.json schema/count regression: ${Array.isArray(sems) ? sems.length : "non-array"}`,
    );
  }
  if (!Array.isArray(syls) || syls.length < 900) {
    errors.push(
      `syllabus_structured.json schema/count regression: ${Array.isArray(syls) ? syls.length : "non-array"}`,
    );
  }
  if (!Array.isArray(combs) || combs.length < 2200) {
    errors.push(
      `combined_subjects_index.json schema/count regression: ${Array.isArray(combs) ? combs.length : "non-array"}`,
    );
  }
  if (!Array.isArray(cat) || cat.length < 5000) {
    errors.push(
      `catalogue.json schema/count regression: ${Array.isArray(cat) ? cat.length : "non-array"}`,
    );
  }
  if (!Array.isArray(ret) || ret.length < 2500) {
    errors.push(
      `retrieval_index.json schema/count regression: ${Array.isArray(ret) ? ret.length : "non-array"}`,
    );
  }
  if (!Array.isArray(notices) || notices.length < 1000) {
    errors.push(
      `notices.json schema/count regression: ${Array.isArray(notices) ? notices.length : "non-array"}`,
    );
  }
  if (!Array.isArray(calendars) || calendars.length < 40) {
    errors.push(
      `academic_calendars.json schema/count regression: ${Array.isArray(calendars) ? calendars.length : "non-array"}`,
    );
  }
  if (
    !stats ||
    typeof stats !== "object" ||
    !stats.kb_v4_sha256 ||
    !stats.historical_kb_v3_sha256
  ) {
    errors.push("stats.json missing expected provenance SHA-256 keys");
  }

  // Required keys spot-check
  const regKeysOk =
    Array.isArray(regs) &&
    regs.every(
      (b) =>
        b.id &&
        b.title &&
        b.reg &&
        b.prog &&
        Array.isArray(b.clauses) &&
        b.clauses.every((c) => c.clause !== undefined && typeof c.text === "string"),
    );
  if (!regKeysOk) errors.push("regulations_clauses.json has malformed booklet or clause entries");

  const semKeysOk =
    Array.isArray(sems) &&
    sems.every(
      (s) =>
        s.reg &&
        s.prog &&
        s.dept &&
        typeof s.sem === "number" &&
        typeof s.title === "string" &&
        (s.section === "theory" || s.section === "lab"),
    );
  if (!semKeysOk) errors.push("semester_catalogue.json has entries missing required schema fields");

  // 2. URL safety audit across all array datasets
  const urlAudits = {
    regulations_clauses: auditUrls(regs, ["url", "src"], "regulations_clauses.json"),
    semester_catalogue: auditUrls(sems, ["pdfUrl", "sourcePage"], "semester_catalogue.json"),
    syllabus_structured: auditUrls(syls, ["url", "src"], "syllabus_structured.json"),
    combined_subjects_index: auditUrls(combs, ["url", "src"], "combined_subjects_index.json"),
    catalogue: auditUrls(cat, ["url", "src"], "catalogue.json"),
    retrieval_index: auditUrls(ret, ["url", "src"], "retrieval_index.json"),
    notices: auditUrls(notices, ["url", "source_page"], "notices.json"),
    academic_calendars: auditUrls(calendars, ["pdf_url", "source_page"], "academic_calendars.json"),
  };
  for (const [ds, res] of Object.entries(urlAudits)) {
    if (res.unsafeCount > 0) {
      errors.push(
        `${ds} contains ${res.unsafeCount} unsafe/malformed URL(s): ${JSON.stringify(res.unsafeSample)}`,
      );
    }
  }

  // 3. Regulation & semester coverage
  const totalClauses = regs.reduce((sum, b) => sum + b.clauses.length, 0);
  const semCombos = new Set(sems.map((s) => `${s.reg}:${s.prog}:${s.dept}:${s.sem}`));
  if (semCombos.size !== 146) {
    warnings.push(
      `semester_catalogue.json combo count changed: expected 146, got ${semCombos.size}`,
    );
  }

  // 4. hasPdf / pdfUrl parity & missing scheme fields
  const hasPdfTrueNoUrl = sems.filter((s) => s.hasPdf && !s.pdfUrl);
  const hasPdfFalseWithUrl = sems.filter((s) => !s.hasPdf && Boolean(s.pdfUrl));
  if (hasPdfTrueNoUrl.length > 0 || hasPdfFalseWithUrl.length > 0) {
    errors.push(
      `hasPdf/pdfUrl parity broken: hasPdfTrueNoUrl=${hasPdfTrueNoUrl.length}, hasPdfFalseWithUrl=${hasPdfFalseWithUrl.length}`,
    );
  }
  const missingLtp = sems.filter((s) => !s.ltp);
  const missingCredits = sems.filter((s) => !s.credits);
  const noStandalonePdf = sems.filter((s) => !s.hasPdf);

  // 5. section / p > 0 consistency
  const theoryWithP = sems.filter((s) => s.section === "theory" && s.p > 0);
  const nonProjectLabWithZeroP = sems.filter(
    (s) => s.section === "lab" && s.p === 0 && s.courseType !== "project",
  );
  const projectLabWithZeroP = sems.filter(
    (s) => s.section === "lab" && s.p === 0 && s.courseType === "project",
  );
  if (theoryWithP.length > 0) {
    errors.push(`section/p consistency failure: ${theoryWithP.length} theory rows have p > 0`);
  }
  if (nonProjectLabWithZeroP.length > 0) {
    errors.push(
      `section/p consistency failure: ${nonProjectLabWithZeroP.length} non-project lab rows have p === 0`,
    );
  }

  // 6. 11/17 vs 6/17 regulation page-ref coverage
  const PAGE_MARKER_RX = /(M\.Tech\.\/Regulations\s+Page\s+\d+|Page\s+\d+\s*(?:\/|of)\s*\d+)/i;
  const bookletsWithMarkers = [];
  const bookletsWithoutMarkers = [];
  for (const b of regs) {
    const markerCount = b.clauses.filter((c) => PAGE_MARKER_RX.test(c.text)).length;
    if (markerCount > 0) bookletsWithMarkers.push(`${b.reg} ${b.prog}`);
    else bookletsWithoutMarkers.push(`${b.reg} ${b.prog}`);
  }
  if (bookletsWithMarkers.length !== 11 || bookletsWithoutMarkers.length !== 6) {
    errors.push(
      `Page-marker booklet split regression: expected 11 with / 6 without, got ${bookletsWithMarkers.length} with / ${bookletsWithoutMarkers.length} without`,
    );
  }

  // 7. 9.25 split clauses across 6 booklets
  const split925Booklets = [];
  for (const b of regs) {
    const idx = b.clauses.findIndex((c) => c.clause === "9.25");
    if (idx > 0) {
      const prev = b.clauses[idx - 1];
      const curr = b.clauses[idx];
      const joined = `${prev.text.trimEnd()} 9.25 ${curr.text.trimStart()}`;
      if (!/9\.25\s*x\s*CGPA/i.test(joined)) {
        errors.push(`9.25 split in ${b.reg} ${b.prog} did not rejoin cleanly into "9.25 x CGPA"`);
      }
      split925Booklets.push(`${b.reg} ${b.prog} (${prev.clause}+9.25)`);
    }
  }
  if (split925Booklets.length !== 6) {
    errors.push(`Expected 6 booklets with 9.25 split, found ${split925Booklets.length}`);
  }

  // 8. R16 credit conflict (5.1: 189 vs 12.1: 160)
  const r16Book = regs.find((b) => b.reg === "R16" && b.prog === "BTECH");
  const r16c51 = r16Book?.clauses.find((c) => c.clause === "5.1");
  const r16c121 = r16Book?.clauses.find((c) => c.clause === "12.1");
  const r16ConflictVerified = Boolean(
    r16c51 && /\b189\b/.test(r16c51.text) && r16c121 && /\b160\b/.test(r16c121.text),
  );
  if (!r16ConflictVerified) {
    errors.push("Expected R16 BTECH Clause 5.1 (189) vs 12.1 (160) conflict not found");
  }

  // 9. R25 PG upstream (CGPA-0.50)x100 typo
  const r25TypoBooklets = regs
    .filter((b) => b.reg === "R25" && b.clauses.some((c) => /\(CGPA-0\.50\)x100/i.test(c.text)))
    .map((b) => `${b.reg} ${b.prog}`);
  if (r25TypoBooklets.length !== 3) {
    errors.push(
      `Expected 3 R25 PG booklets with upstream (CGPA-0.50)x100 typo, found ${r25TypoBooklets.length}`,
    );
  }

  // 10. Grievance Redressal Policy conflict (RIVA-DOC-00083 broken vs RIVA-DOC-00084 available)
  const grcBroken = cat.find((c) => c.id === "RIVA-DOC-00083");
  const grcAvail = cat.find((c) => c.id === "RIVA-DOC-00084");
  const grievanceConflictVerified = Boolean(
    grcBroken &&
    grcBroken.avail === "broken" &&
    /GRC%20Policy\.pdf/i.test(grcBroken.url) &&
    grcAvail &&
    grcAvail.avail === "available" &&
    grcAvail.status === "verified_official" &&
    /SGR%20policy\.pdf/i.test(grcAvail.url),
  );
  if (!grievanceConflictVerified) {
    errors.push(
      "Expected Grievance Redressal Policy conflict (RIVA-DOC-00083 broken vs RIVA-DOC-00084 verified) not found",
    );
  }

  const report = {
    ok: errors.length === 0,
    auditedAtUtc: new Date().toISOString(),
    datasets: {
      regulations_clauses: { booklets: regs.length, clauses: totalClauses, bytes: regFile.bytes },
      semester_catalogue: { rows: sems.length, combos: semCombos.size, bytes: semFile.bytes },
      syllabus_structured: {
        rows: syls.length,
        emptyUnits: syls.filter((s) => !s.units || s.units.length === 0).length,
        bytes: sylFile.bytes,
      },
      combined_subjects_index: { rows: combs.length, bytes: combFile.bytes },
      catalogue: {
        rows: cat.length,
        available: cat.filter((c) => c.avail === "available").length,
        bytes: catFile.bytes,
      },
      retrieval_index: { rows: ret.length, bytes: retFile.bytes },
      notices: { rows: notices.length, bytes: notFile.bytes },
      academic_calendars: { rows: calendars.length, bytes: calFile.bytes },
      stats: {
        kb_v4_sha256: stats.kb_v4_sha256,
        historical_kb_v3_sha256: stats.historical_kb_v3_sha256,
        bytes: statsFile.bytes,
      },
    },
    urlSafety: Object.fromEntries(
      Object.entries(urlAudits).map(([k, v]) => [
        k,
        { checked: v.checked, unsafeCount: v.unsafeCount, hosts: v.hosts },
      ]),
    ),
    semesterParityAndConsistency: {
      hasPdfTrueNoUrl: hasPdfTrueNoUrl.length,
      hasPdfFalseWithUrl: hasPdfFalseWithUrl.length,
      missingLtpRows: missingLtp.length,
      missingCreditsRows: missingCredits.length,
      missingCreditsCodes: missingCredits.map((c) => `${c.reg}:${c.code}`),
      schemeOnlyNoPdfRows: noStandalonePdf.length,
      theoryWithPositiveP: theoryWithP.length,
      nonProjectLabWithZeroP: nonProjectLabWithZeroP.length,
      validProjectLabWithZeroP: projectLabWithZeroP.length,
    },
    regulationAudit: {
      bookletsWithPageMarkers: bookletsWithMarkers,
      bookletsWithoutPageMarkers: bookletsWithoutMarkers,
      split925Rejoined: split925Booklets,
    },
    sourceConflicts: {
      r16CreditConflict: r16ConflictVerified ? "Cl. 5.1 (189) vs Cl. 12.1 (160)" : "MISSING",
      r25FormulaTypoBooklets: r25TypoBooklets,
      grievanceRedressalPolicy: grievanceConflictVerified
        ? "RIVA-DOC-00083 (broken GRC%20Policy.pdf) vs RIVA-DOC-00084 (verified SGR%20policy.pdf)"
        : "MISSING",
    },
    warnings,
    errors,
  };

  console.log("=== RIVA DATA COMPLETENESS AUDIT SUMMARY ===");
  console.log(
    `Status: ${report.ok ? "PASS" : "FAIL"} (${errors.length} errors, ${warnings.length} warnings)`,
  );
  console.log(
    `Booklets: ${regs.length} (${totalClauses} clauses) | Page Markers: ${bookletsWithMarkers.length}/17 with, ${bookletsWithoutMarkers.length}/17 without`,
  );
  console.log(
    `9.25 Split Clauses Rejoined: ${split925Booklets.length}/6 (${split925Booklets.join(", ")})`,
  );
  console.log(
    `Semester Catalogue: ${sems.length} rows, ${semCombos.size} combos | hasPdf/pdfUrl parity errors: ${hasPdfTrueNoUrl.length + hasPdfFalseWithUrl.length}`,
  );
  console.log(
    `Scheme Missing Fields: ${missingLtp.length} missing L/T/P, ${missingCredits.length} missing credits (${report.semesterParityAndConsistency.missingCreditsCodes.join(", ")}), ${noStandalonePdf.length} without standalone PDF`,
  );
  console.log(
    `Section/P Consistency: theory(p>0)=${theoryWithP.length}, nonProjectLab(p=0)=${nonProjectLabWithZeroP.length}, validProjectLab(p=0)=${projectLabWithZeroP.length}`,
  );
  console.log(
    `Source Conflicts Verified: R16=${report.sourceConflicts.r16CreditConflict} | R25=${r25TypoBooklets.join(", ")} | Grievance=${report.sourceConflicts.grievanceRedressalPolicy}`,
  );
  console.log("\n=== STRUCTURED JSON REPORT ===");
  console.log(JSON.stringify(report, null, 2));

  if (!report.ok) {
    process.exitCode = 1;
  }
}

main();
