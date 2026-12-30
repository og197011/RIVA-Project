#!/usr/bin/env node
/**
 * RIVA Independent Official Link Health Monitor (Final Repair.6 — Feature 11)
 *
 * Strictly READ-ONLY QA utility. Never modifies production knowledge-base datasets.
 * Checks HTTP status, redirects, broken links, unexpected external destinations,
 * and PDF Content-Type validity with polite concurrency and spacing.
 *
 * Usage:
 *   node scripts/check_link_health.mjs --sample 25 --outDir RIVA_QA/repair6
 *   node scripts/check_link_health.mjs --category syllabi --sample 20 --outDir RIVA_QA/repair6
 */

import fs from "node:fs";
import path from "node:path";

const ALLOWED_HOSTS = new Set([
  "rvrjcce.ac.in",
  "www.rvrjcce.ac.in",
  "tandp.rvrjcce.ac.in",
  "drive.google.com",
  "docs.google.com",
  "maps.google.com",
  "www.google.com",
]);

function parseArgs(argv) {
  const out = {
    sample: 25,
    category: "all",
    concurrency: 3,
    delayMs: 250,
    timeoutMs: 10000,
    outDir: "RIVA_QA/repair6",
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === "--sample" && v) out.sample = Math.max(1, Math.min(200, Number(v) || 25));
    if (k === "--category" && v) out.category = String(v).toLowerCase();
    if (k === "--concurrency" && v) out.concurrency = Math.max(1, Math.min(4, Number(v) || 3));
    if (k === "--delayMs" && v) out.delayMs = Math.max(100, Number(v) || 250);
    if (k === "--timeoutMs" && v) out.timeoutMs = Math.max(2000, Number(v) || 10000);
    if (k === "--outDir" && v) out.outDir = String(v);
  }
  return out;
}

function readJsonArray(filePath, altKey) {
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
  if (Array.isArray(raw)) return raw;
  if (altKey && Array.isArray(raw[altKey])) return raw[altKey];
  if (Array.isArray(raw.items)) return raw.items;
  return [];
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function isExpectedHost(rawUrl) {
  try {
    const h = new URL(rawUrl).hostname.toLowerCase();
    return (
      ALLOWED_HOSTS.has(h) || h.endsWith(".rvrjcce.ac.in") || h.endsWith(".googleusercontent.com")
    );
  } catch {
    return false;
  }
}

async function checkOneUrl(entry, timeoutMs) {
  const started = Date.now();
  const result = {
    id: entry.id,
    source: entry.source,
    category: entry.category,
    title: entry.title.slice(0, 90),
    url: entry.url,
    expectPdf: entry.expectPdf,
    httpStatus: null,
    finalUrl: null,
    redirected: false,
    unexpectedHost: false,
    contentType: "",
    pdfValid: null,
    verdict: "UNKNOWN",
    latencyMs: 0,
    error: "",
  };

  let parsed;
  try {
    parsed = new URL(entry.url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      result.verdict = "UNSAFE_PROTOCOL";
      result.error = `Unsupported protocol: ${parsed.protocol}`;
      return result;
    }
  } catch {
    result.verdict = "MALFORMED_URL";
    result.error = "Invalid URL syntax";
    return result;
  }

  const doReq = async (method, range) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const headers = { "User-Agent": "RIVA-LinkHealthCheck/1.0 (read-only QA)" };
      if (range) headers["Range"] = range;
      const res = await fetch(entry.url, {
        method,
        redirect: "follow",
        signal: ctrl.signal,
        headers,
      });
      clearTimeout(timer);
      return res;
    } catch (err) {
      clearTimeout(timer);
      throw err;
    }
  };

  try {
    let res = await doReq("HEAD", null);
    if (res.status === 405 || res.status === 403 || res.status === 400 || res.status === 501) {
      res = await doReq("GET", "bytes=0-1023");
    }
    result.httpStatus = res.status;
    result.finalUrl = res.url || entry.url;
    result.redirected = result.finalUrl !== entry.url;
    result.unexpectedHost = !isExpectedHost(result.finalUrl);
    result.contentType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();

    if (res.status >= 400) {
      result.verdict = res.status === 404 || res.status === 410 ? "BROKEN_LINK" : "HTTP_ERROR";
    } else if (result.unexpectedHost) {
      result.verdict = "UNEXPECTED_EXTERNAL_DESTINATION";
    } else if (entry.expectPdf && !/drive\.google\.com/i.test(result.finalUrl)) {
      const looksPdf =
        result.contentType.includes("pdf") || result.contentType === "application/octet-stream";
      result.pdfValid = looksPdf;
      result.verdict = looksPdf ? "OK" : "INVALID_PDF_CONTENT_TYPE";
    } else {
      result.pdfValid = entry.expectPdf ? null : null;
      result.verdict = "OK";
    }
  } catch (err) {
    result.verdict = "NETWORK_OR_TIMEOUT";
    result.error =
      err?.name === "AbortError" ? `Timeout after ${timeoutMs}ms` : String(err?.message || err);
  }
  result.latencyMs = Date.now() - started;
  return result;
}

function collectCandidates(repoRoot, categoryFilter) {
  const dataDir = path.join(repoRoot, "public", "data");
  const seen = new Set();
  const candidates = [];

  const add = (item) => {
    if (!item.url || seen.has(item.url)) return;
    if (categoryFilter !== "all" && item.category.toLowerCase() !== categoryFilter) return;
    seen.add(item.url);
    candidates.push(item);
  };

  // Core official portal pages (always high value)
  const corePages = [
    {
      id: "PORTAL-HOME",
      source: "core",
      category: "portal",
      title: "RVRJC Official Website",
      url: "https://rvrjcce.ac.in",
      expectPdf: false,
    },
    {
      id: "PORTAL-REGS",
      source: "core",
      category: "regulations",
      title: "Official Academic Regulations",
      url: "https://rvrjcce.ac.in/xacademicregulations.php",
      expectPdf: false,
    },
    {
      id: "PORTAL-CAL",
      source: "core",
      category: "academic_calendars",
      title: "Official Academic Calendars",
      url: "https://rvrjcce.ac.in/xacademiccalender.php",
      expectPdf: false,
    },
    {
      id: "PORTAL-TT",
      source: "core",
      category: "examination",
      title: "Official Exam Time Tables",
      url: "https://rvrjcce.ac.in/xexamtimetables.php",
      expectPdf: false,
    },
    {
      id: "PORTAL-RES",
      source: "core",
      category: "results",
      title: "Official Autonomous Results",
      url: "https://rvrjcce.ac.in/examcell/results/",
      expectPdf: false,
    },
    {
      id: "PORTAL-FEE",
      source: "core",
      category: "fees",
      title: "Official Fee Structure",
      url: "https://rvrjcce.ac.in/xfeestructure.php",
      expectPdf: false,
    },
  ];
  for (const p of corePages) add(p);

  const regs = readJsonArray(path.join(dataDir, "regulations_clauses.json"), "booklets");
  for (const b of regs.slice(0, 6)) {
    add({
      id: b.id || `${b.reg}-${b.prog}`,
      source: "regulations_clauses",
      category: "regulations",
      title: b.title || `${b.reg} ${b.prog}`,
      url: b.url,
      expectPdf: true,
    });
  }

  const cals = readJsonArray(path.join(dataDir, "academic_calendars.json"), "calendars");
  for (const r of cals.filter((x) => x.academic_year === "2026-27").slice(0, 6)) {
    add({
      id: `CAL-${r.regulation}-${r.programme}-${r.semester_type}`,
      source: "academic_calendars",
      category: "academic_calendars",
      title: `${r.regulation} ${r.programme} ${r.year_of_study} (${r.semester_type})`,
      url: r.pdf_url,
      expectPdf: true,
    });
  }

  const cat = readJsonArray(path.join(dataDir, "catalogue.json"), "items").filter(
    (c) => c.avail === "available" && c.url,
  );
  for (const c of cat.filter((x) => x.cat === "syllabi" && x.reg === "R24").slice(0, 8)) {
    add({
      id: c.id,
      source: "catalogue",
      category: "syllabi",
      title: c.title || c.id,
      url: c.url,
      expectPdf: c.fmt === "pdf",
    });
  }

  const notices = readJsonArray(path.join(dataDir, "notices.json"), "items").filter((n) => n.url);
  for (const n of notices.filter((x) => /time\s*table|fee/i.test(x.title)).slice(0, 8)) {
    add({
      id: n.id,
      source: "notices",
      category: n.category || "notices",
      title: n.title || n.id,
      url: n.url,
      expectPdf: /\.pdf(\?|$)/i.test(n.url),
    });
  }

  return candidates;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const repoRoot = process.cwd();
  const candidates = collectCandidates(repoRoot, args.category).slice(0, args.sample);
  const results = [];
  let cursor = 0;

  async function worker() {
    while (cursor < candidates.length) {
      const idx = cursor++;
      const entry = candidates[idx];
      if (!entry) break;
      const res = await checkOneUrl(entry, args.timeoutMs);
      results[idx] = res;
      if (args.delayMs > 0) await sleep(args.delayMs);
    }
  }

  await Promise.all(Array.from({ length: Math.min(args.concurrency, candidates.length) }, worker));

  const counts = {};
  for (const r of results) {
    counts[r.verdict] = (counts[r.verdict] ?? 0) + 1;
  }

  const outDir = path.resolve(repoRoot, args.outDir);
  fs.mkdirSync(outDir, { recursive: true });
  const payload = {
    checkedAtUtc: new Date().toISOString(),
    readOnly: true,
    categoryFilter: args.category,
    totalChecked: results.length,
    summary: counts,
    redirectedCount: results.filter((r) => r.redirected).length,
    unexpectedHostCount: results.filter((r) => r.unexpectedHost).length,
    results,
  };
  fs.writeFileSync(path.join(outDir, "link_health_results.json"), JSON.stringify(payload, null, 2));

  const md = [
    "# RIVA Independent Link Health Monitor Report",
    "",
    `- **Checked (UTC):** ${payload.checkedAtUtc}`,
    `- **Mode:** Read-only (no KB files modified)`,
    `- **Category Filter:** \`${payload.categoryFilter}\``,
    `- **Total URLs Checked:** ${payload.totalChecked}`,
    `- **Redirected:** ${payload.redirectedCount} | **Unexpected External Hosts:** ${payload.unexpectedHostCount}`,
    `- **Summary:** ${Object.entries(counts)
      .map(([k, v]) => `${k}: ${v}`)
      .join(" · ")}`,
    "",
    "| ID | Category | HTTP | Content-Type | Verdict | Redirected | Latency | URL |",
    "|---|---|---:|---|---|---|---:|---|",
    ...results.map(
      (r) =>
        `| ${r.id} | ${r.category} | ${r.httpStatus ?? "—"} | ${r.contentType || "—"} | ${r.verdict} | ${r.redirected ? "Yes" : "No"} | ${r.latencyMs}ms | ${r.url} |`,
    ),
    "",
  ].join("\n");
  fs.writeFileSync(path.join(outDir, "REPAIR6_LINK_HEALTH_REPORT.md"), md);
  console.log(JSON.stringify({ total: results.length, summary: counts, outDir }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
