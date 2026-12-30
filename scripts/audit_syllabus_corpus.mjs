#!/usr/bin/env node
/**
 * RIVA Universal Syllabus Corpus Audit (Final Repair.7 — Phase 2.5)
 *
 * Inspects EVERY document in `syllabus_structured.json`, `combined_subjects_index.json`,
 * and cross-checks syllabus coverage against `catalogue.json`.
 * Strictly READ-ONLY on official datasets. Outputs full evidence under `RIVA_QA/repair7/`.
 */

import fs from "node:fs";
import path from "node:path";
import { parseUnitStructure } from "../src/lib/riva-syllabus-parser.ts";

const REPO = process.cwd();
const DATA = path.join(REPO, "public", "data");
const OUT = path.join(REPO, "RIVA_QA", "repair7");
fs.mkdirSync(OUT, { recursive: true });

const std = JSON.parse(fs.readFileSync(path.join(DATA, "syllabus_structured.json"), "utf8"));
const comb = JSON.parse(fs.readFileSync(path.join(DATA, "combined_subjects_index.json"), "utf8"));
const cat = JSON.parse(fs.readFileSync(path.join(DATA, "catalogue.json"), "utf8"));
const catArr = Array.isArray(cat) ? cat : cat.items || [];

const byKind = {};
const byReg = {};
const ambiguousUnits = [];
const seamUnits = [];
const docAudits = [];

let totalUnits = 0;
let totalMainHeadings = 0;
let totalSubtopics = 0;
let totalNested = 0;

for (const s of std) {
  const regKey = s.reg || "UNKNOWN";
  byReg[regKey] = byReg[regKey] ?? {
    docs: 0,
    withUnits: 0,
    labs: 0,
    units: 0,
    headings: 0,
    subtopics: 0,
    nested: 0,
  };
  byReg[regKey].docs++;
  if (s.lab) byReg[regKey].labs++;
  if (s.units && s.units.length > 0) byReg[regKey].withUnits++;

  const unitSummaries = [];
  for (const u of s.units || []) {
    totalUnits++;
    byReg[regKey].units++;
    const parsed = parseUnitStructure({ unit: u.unit, heading: u.heading, topics: u.topics });
    byKind[parsed.structureKind] = (byKind[parsed.structureKind] ?? 0) + 1;
    const hCount = parsed.sections.length;
    const stCount = parsed.sections.reduce((acc, sec) => acc + sec.subtopics.length, 0);
    const nCount = parsed.sections.reduce(
      (acc, sec) => acc + sec.subtopics.reduce((a2, st) => a2 + (st.children?.length ?? 0), 0),
      0,
    );
    totalMainHeadings += hCount;
    totalSubtopics += stCount;
    totalNested += nCount;
    byReg[regKey].headings += hCount;
    byReg[regKey].subtopics += stCount;
    byReg[regKey].nested += nCount;

    if (parsed.splitSeams.length > 0) {
      seamUnits.push({
        id: s.id,
        reg: s.reg,
        dept: s.dept,
        code: s.code,
        unit: u.unit,
        seams: parsed.splitSeams,
      });
    }
    if (
      parsed.ambiguities.some(
        (a) =>
          !a.startsWith("concatenated_seam_separated") && !a.startsWith("raw_heading_truncated"),
      )
    ) {
      ambiguousUnits.push({
        id: s.id,
        reg: s.reg,
        dept: s.dept,
        code: s.code,
        unit: u.unit,
        structureKind: parsed.structureKind,
        ambiguities: parsed.ambiguities,
      });
    }
    unitSummaries.push({
      unit: u.unit,
      structureKind: parsed.structureKind,
      headings: hCount,
      subtopics: stCount,
      nested: nCount,
      seams: parsed.splitSeams.length,
      ambiguities: parsed.ambiguities,
    });
  }
  docAudits.push({
    id: s.id,
    reg: s.reg,
    dept: s.dept,
    code: s.code,
    sem: s.sem,
    lab: Boolean(s.lab),
    title: s.title,
    url: s.url,
    unitCount: unitSummaries.length,
    hasObjectives: Boolean(s.objectives),
    hasOutcomes: Boolean(s.outcomes),
    hasTextbooks: Boolean(s.textbooks),
    hasExperiments: Boolean(s.experiments),
    units: unitSummaries,
  });
}

// Combined booklet audit
const combByReg = {};
let combWithUnits = 0;
for (const c of comb) {
  const rk = c.reg || "UNKNOWN";
  combByReg[rk] = combByReg[rk] ?? { entries: 0, hasUnits: 0 };
  combByReg[rk].entries++;
  if (c.has_units) {
    combByReg[rk].hasUnits++;
    combWithUnits++;
  }
}

const catSyllabi = catArr.filter((c) => c.cat === "syllabi");
const catSyllabiAvail = catSyllabi.filter((c) => c.avail === "available");

// Spot-check CS221 Unit I & DBMS CS223 Unit III reference outputs
const cs221 = std.find((s) => s.reg === "R24" && /CS221/i.test(s.code));
const cs223 = std.find((s) => s.reg === "R24" && /CS223/i.test(s.code));
const refCs221 = cs221 ? parseUnitStructure(cs221.units[0]) : null;
const refCs223 = cs223 ? parseUnitStructure(cs223.units[2]) : null;

const summary = {
  auditedAtUtc: new Date().toISOString(),
  catalogueSyllabiTracked: catSyllabi.length,
  catalogueSyllabiAvailable: catSyllabiAvail.length,
  standaloneDocsAudited: std.length,
  standaloneDocsWithUnits: std.filter((s) => (s.units || []).length > 0).length,
  standaloneDocsNoUnitsLabOrScheme: std.filter((s) => (s.units || []).length === 0).length,
  totalStandaloneUnits: totalUnits,
  totalMainHeadings,
  totalSubtopics,
  totalNestedSubtopics: totalNested,
  concatenatedSeamsSeparated: seamUnits.length,
  ambiguousUnitsNeedingReview: ambiguousUnits.length,
  combinedBookletEntriesAudited: comb.length,
  combinedBookletEntriesWithUnitsFlag: combWithUnits,
  byStructureKind: byKind,
  byRegulation: byReg,
  combinedByRegulation: combByReg,
};

fs.writeFileSync(
  path.join(OUT, "syllabus_corpus_audit.json"),
  JSON.stringify({ summary, seamUnits, ambiguousUnits, docAudits }, null, 2),
);

const auditMd = [
  "# RIVA Final Repair.7 — Universal Syllabus Corpus Audit",
  "",
  `- **Audited (UTC):** ${summary.auditedAtUtc}`,
  `- **Catalogue Syllabus Entries Tracked:** ${summary.catalogueSyllabiTracked} (${summary.catalogueSyllabiAvailable} available)`,
  `- **Standalone Structured Syllabi Inspected:** **${summary.standaloneDocsAudited}** (${summary.standaloneDocsWithUnits} with extracted units; ${summary.standaloneDocsNoUnitsLabOrScheme} lab/experiments/no-unit PDFs)`,
  `- **Combined Booklet Entries Inspected:** **${summary.combinedBookletEntriesAudited}** (${summary.combinedBookletEntriesWithUnitsFlag} flagged \`has_units=true\`; raw booklet snippets, not unit-array JSON)`,
  `- **Total Standalone Units Parsed:** **${summary.totalStandaloneUnits}**`,
  `- **Total Main Headings Identified:** **${summary.totalMainHeadings}**`,
  `- **Total Subtopics Identified:** **${summary.totalSubtopics}**`,
  `- **Total Nested Subtopics Identified:** **${summary.totalNestedSubtopics}**`,
  `- **Units With Concatenated Heading Seams Separated:** **${summary.concatenatedSeamsSeparated}**`,
  `- **Ambiguous / Long-Paragraph Units Flagged for Manual Review:** **${summary.ambiguousUnitsNeedingReview}**`,
  "",
  "> **Transparency note:** This audit inspects the full extracted structured datasets (`public/data/syllabus_structured.json` and `public/data/combined_subjects_index.json`). Raw PDF binaries (`1.8 GB` upstream) are not stored locally in this repo, so visual font-weight/boldness verification against original PDF pixels is documented as outside offline dataset inspection.",
  "",
  "## Structure Recognition Distribution (`2,810` Units)",
  "",
  "| Structure Kind | Units | Share |",
  "|---|---:|---:|",
  ...Object.entries(byKind)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `| \`${k}\` | ${v} | ${((v / totalUnits) * 100).toFixed(1)}% |`),
  "",
  "## Breakdown by Regulation (Standalone Structured Syllabi)",
  "",
  "| Regulation | Docs | With Units | Labs | Units | Main Headings | Subtopics | Nested |",
  "|---|---:|---:|---:|---:|---:|---:|---:|",
  ...Object.entries(byReg).map(
    ([r, v]) =>
      `| ${r} | ${v.docs} | ${v.withUnits} | ${v.labs} | ${v.units} | ${v.headings} | ${v.subtopics} | ${v.nested} |`,
  ),
  "",
  "## Breakdown by Regulation (Combined Booklet Entries)",
  "",
  "| Regulation | Entries | Flagged `has_units` |",
  "|---|---:|---:|",
  ...Object.entries(combByReg).map(([r, v]) => `| ${r} | ${v.entries} | ${v.hasUnits} |`),
  "",
  "## Sample Concatenated Seams Separated (First 15)",
  "",
  "| Doc ID | Reg | Code | Unit | Separated Seams |",
  "|---|---|---|---|---|",
  ...seamUnits
    .slice(0, 15)
    .map((x) => `| ${x.id} | ${x.reg} | ${x.code} | ${x.unit} | \`${x.seams.join(", ")}\` |`),
  "",
].join("\n");
fs.writeFileSync(path.join(OUT, "REPAIR7_SYLLABUS_CORPUS_AUDIT.md"), auditMd);

const headMd = [
  "# RIVA Final Repair.7 — Heading Recognition Verification Report",
  "",
  "## Reference Check 1 — R24 CS221 Unit I",
  "```json",
  JSON.stringify(refCs221?.sections, null, 2),
  "```",
  "",
  "## Reference Check 2 — R24 CS223 (DBMS) Unit III",
  `- **Seams separated:** \`${refCs223?.splitSeams.join(", ") || "none"}\``,
  "```json",
  JSON.stringify(refCs223?.sections, null, 2),
  "```",
  "",
  `## Ambiguous / Long Units Flagged (${ambiguousUnits.length})`,
  "",
  "| Doc ID | Reg | Code | Unit | Kind | Flags |",
  "|---|---|---|---|---|---|",
  ...ambiguousUnits
    .slice(0, 30)
    .map(
      (a) =>
        `| ${a.id} | ${a.reg} | ${a.code} | ${a.unit} | ${a.structureKind} | ${a.ambiguities.join("; ")} |`,
    ),
  "",
].join("\n");
fs.writeFileSync(path.join(OUT, "REPAIR7_HEADING_RECOGNITION_REPORT.md"), headMd);

console.log(JSON.stringify(summary, null, 2));
console.log("\nREF CS221 U1:", JSON.stringify(refCs221?.sections, null, 2));
console.log("\nREF CS223 U3:", JSON.stringify(refCs223?.sections, null, 2));
