# RIVA Knowledge Base Guide (`ai-prototype`)

RIVA uses a **two-layer knowledge architecture** so official RVRJC facts remain strictly grounded and traceable while general learning questions can use the optional AI Model Gateway (`src/lib/riva-ai.ts`).

## 1. Curated Institutional Info Chunks (`src/lib/rvrjc-kb.ts`)

Static institutional Q&A chunks (fees, admissions, hostels, anti-ragging, contacts, FAQs) live in `src/lib/rvrjc-kb.ts` inside the `KB` array.

1. Open the official RVRJC deep-link page (e.g., `https://rvrjcce.ac.in/xfeestructure.php`) and copy only verified text.
2. Add an entry to `KB` in `src/lib/rvrjc-kb.ts`:

   ```ts
   {
     id: "anti-ragging",                       // unique, kebab-case
     topic: "Anti-Ragging",                    // short label shown in the UI
     keywords: ["ragging", "anti ragging", "committee", "complaint"],
     answer:
       "Paste verified text from the official page here.\n" +
       "Use \\n for line breaks and • for bullets.",
     sourceLabel: "Official Anti-Ragging page",
     sourceUrl: "https://rvrjcce.ac.in/xantiragging.php",   // deep link
   },
   ```

3. Keep one topic per chunk, include the academic year when applicable, and use specific keywords/phrases (multi-word phrases score higher).
4. Optionally add a tappable shortcut in the `FAQ` array at the bottom of `src/lib/rvrjc-kb.ts` (surfaced on the Home and FAQ tabs in `src/routes/index.tsx`).

> Note: `public/rvrjc-assistant.html` is a legacy static page preserved for history; the active UI is rendered by TanStack Start (`src/routes/index.tsx` and `src/components/riva/*`).

## 2. Structured Institutional KB v4.0.0 Indexes (`public/data/`)

Strict academic retrieval (`Regulation + Subject Code + Document Type`), semester catalogues, regulations clauses, academic calendars, notices, and document library search are powered by versioned JSON datasets loaded lazily and cached in `src/lib/riva-data.ts`:

| File | Purpose |
|---|---|
| `public/data/catalogue.json` | Document library search & metadata (5,420 candidates; 2,854 unique files) |
| `public/data/retrieval_index.json` | Indexed text snippets for strict retrieval |
| `public/data/syllabus_structured.json` | Structured syllabus units, outcomes, textbooks & experiments (985 docs) |
| `public/data/combined_subjects_index.json` | Combined-booklet subject index |
| `public/data/semester_catalogue.json` | Dual-table semester subjects, L/T/P & credits catalogue |
| `public/data/regulations_clauses.json` | Official regulation clauses (R26, R25 PG, R24, R21 PG, R20, R18, R17 PG, R16, R12) |
| `public/data/academic_calendars.json` | Structured academic calendar schedules |
| `public/data/notices.json` | Notices & circulars archive (publication vs. collection dates separated) |
| `public/data/stats.json` | Live verification & coverage census |

Full discovery metadata and verification reports live under `institutional_knowledge/metadata/` and `institutional_knowledge/reports/` (raw downloaded binaries and `institutional_kb_v4.json` are `.gitignore`d).

- **Historical KB V3 preservation:** Never overwrite `datasets/normalized_institutional_kb_v3.json` (SHA-256 `966f64425a3791d7feb6093caddc449f027a95c130d5ae71b17b845c3b4cee63`).
- **No `R23` booklet:** Official `rvrjcce.ac.in` pages publish `R26`, `R25` (PG), `R24`, `R21` (PG), `R20`, `R18`, `R17` (PG), `R16`, and `R12`. Never fabricate missing regulations.
- **Validation scripts:**
  ```sh
  node scripts/audit_data_completeness.mjs
  node scripts/audit_syllabus_corpus.mjs
  node scripts/check_link_health.mjs
  ```

## 3. Open-World AI Gateway Boundary

In `ai-prototype`, `src/lib/riva-query-router.ts` routes:
- **`INSTITUTIONAL`** queries exclusively to deterministic retrieval (`src/lib/rvrjc-kb.ts` + `public/data/*.json`). The AI model never replaces or invents official RVRJC records.
- **`MIXED`** queries to deterministic retrieval first, optionally appending separated AI commentary verified against identity swaps (`verifyMixedExplanationIdentity`).
- **`GENERAL`** queries (coding, math, science, engineering concepts, study/career prep, everyday help) to the configured provider in `src/lib/riva-ai.ts` (defaults to `none` locally when no key is set; returns `ai_unavailable` honestly).

## 4. Verification Smoke Test

With the local dev server running (`bun run dev`), test an institutional query via PowerShell or curl (example uses default Vite port or active dev URL):

```sh
curl -X POST http://localhost:5173/api/public/ask \
  -H "Content-Type: application/json" \
  -d '{"question":"R24 CS215 syllabus"}'
```

If an institutional question has no verified match, RIVA intentionally abstains or requests clarification instead of guessing — add verified official data rather than loosening retrieval rules.
