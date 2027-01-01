# RIVA — RVRJC Intelligent Virtual Assistant

Institution-specific academic AI assistant, strict regulation-aware document retrieval engine, searchable institutional document repository, notices archive, regulation calculators, and open-world learning prototype for **R.V.R. & J.C. College of Engineering (Autonomous), Chowdavaram, Guntur, Andhra Pradesh, India**.

- **Repository:** https://github.com/og197011/RIVA-Project
- **Upstream origin:** https://github.com/manigopal3578-sketch/rvrjc-assist-hub
- **Public Netlify URL:** https://riva-project.netlify.app/
- **Official College Website:** https://rvrjcce.ac.in
- **Active branch:** `ai-prototype` (builds on `Final Repair.7` / `deployment.7`)

## Architecture Overview (`ai-prototype`)

RIVA runs on **TanStack Start** (React 19 + Vite 8 + Tailwind CSS v4 + Nitro 3) with SSR (`src/server.ts`, `src/start.ts`) and serverless API endpoints under `src/routes/api/public/`.

### Open-World Hybrid Query Pipeline (`/api/public/ask`)

1. **Security & Dual-Layer Rate Limiting (`src/lib/riva-security.ts`):** HMAC-SHA256 signed `riva_sid` session cookie with campus-NAT-safe per-session/shared-IP limits, bounded in-memory bucket cap (`4,000`), input length caps, prompt-injection blocking, PII scrubbing, and official URL allowlisting.
2. **Conversational Fast Path & Hybrid Router (`src/lib/riva-query-router.ts`):**
   - Standalone greetings, capability/help, thanks, goodbyes, and brief acknowledgements resolve locally (`0` AI quota).
   - Real-time live-data queries (weather, live scores, current stock prices) abstain honestly (`0` AI calls).
   - Explicit RVRJC queries, regulations, subject codes, syllabi, calendars, notices, calculators, and active institutional follow-ups route to **`INSTITUTIONAL`** (strict deterministic retrieval).
   - Institutional + explanation/simplification overlays route to **`MIXED`** (verified official text preserved verbatim + validated, separated AI commentary).
   - All other general educational, programming, math, engineering, career-prep, and everyday questions route to **`GENERAL`** via the Model Gateway (returning `status: "ai_unavailable"` gracefully when no provider/key is configured).
3. **Deterministic Institutional Engine (`Final Repair.7` base):** Entity-protected NLU/Tenglish normalizer (`riva-nlu-normalize.ts`), 58-prefix intent parser (`riva-intent-v4.ts`, `riva-retrieval.ts`), context engine & identity guard (`riva-context.ts`, `riva-subject-aliases.ts`), answer contract engine (`riva-contract.ts`), 4-strategy zero-loss syllabus hierarchy parser (`riva-syllabus-parser.ts`), deterministic answerers (`riva-answerers.ts`), and `validateAndRepairResponse()` (`riva-quality.ts`).
4. **Provider-Independent Model Gateway (`src/lib/riva-ai.ts`):** Supports `none`, `gemini` (default `gemini-3.1-flash-lite` when `GEMINI_API_KEY` is set unless `RIVA_AI_PROVIDER=none`), `groq`, and `openai_compatible`. Includes bounded retries (`Retry-After`), sliding-window RPM/TPM/RPD tracking, a 15s circuit breaker, bounded multi-turn history, and grounding/identity-swap verification.
5. **Lazy Cached Data Layer (`src/lib/riva-data.ts`):** Deduplicated promise caches and indexed lookups over `public/data/*.json` (KB v4.0.0 indexes; ~16.92 MB total).

## API Endpoints

- `POST /api/public/ask` — Hybrid institutional + AI Q&A, multi-turn context, calculators, comparisons, and notices.
- `GET /api/public/documents` — Paginated institutional document repository search (`q`, `dept`, `reg`, `cat`, `type`, `fmt`, `status`, `avail`).
- `GET /api/public/notices` — Paginated notices & circulars archive separating publication dates from collection dates.
- `GET /api/public/stats` — Live coverage & verification census (`public/data/stats.json`).
- `GET|HEAD /api/public/pdf-preview` — SSRF-safe inline PDF preview proxy for `rvrjcce.ac.in`, `*.rvrjcce.ac.in`, and `courses.rvrjc.ac.in` (redirect re-validation up to 4 hops, `%PDF-` magic-byte check, 15s timeout, 25 MB cap).

## Key UI Capabilities

- **Strict Academic Retrieval & Structured Output:** Dark-red academic subject headings, bold `<strong>` unit headings, filled (`•`) and nested hollow (`◦`) bullets, responsive tables, code fences, italics, minimal footer metadata, and collapsible corpus-wide outputs.
- **Universal In-App Document Preview (`DocumentPreviewModal.tsx`):** Converts Google Drive/Docs links to `/preview`, routes official RVRJC PDFs through `/api/public/pdf-preview` with `HEAD` preflight error handling, and always falls back to direct **Open / Download** and **Source Page** links.
- **Regulations & Calculators (`RegulationsTools.tsx`):** Regulation-aware SGPA, CGPA & %, CIE/SEE target, Attendance, and Credit/Calendar planning tools across official booklets (`R26`, `R25` PG, `R24`, `R21` PG, `R20`, `R18`, `R17` PG, `R16`, `R12`; no `R23` exists on `rvrjcce.ac.in`).
- **Portal Sections:** Document Library, Syllabus Explorer, Notices Archive, Coverage Dashboard, Campus/Admissions/Departments/Portals/Map/FAQ, and local-only (`localStorage`) history, saved answers, bookmarks, and feedback export.

## Known Deployment Notes

- **PDF Preview & Netlify Response Limits:** `pdf-preview.ts` currently buffers up to `25 MB` in memory. Across the 1,791 proxied PDFs in `document_catalogue.json`, median size is `~7.8 KB` and `1,754` (`97.9%`) are `<= 4.5 MB`; `31` exceed `6 MB` and `2` newsletters exceed `20 MB`. On Netlify, large buffered responses above platform limits (`6 MB` buffered / `20 MB` streamed) fall back to direct **Open / Download** links in `DocumentPreviewModal.tsx`.
- **Single-Instance In-Memory State:** Rate-limit buckets, AI quota counters, and circuit-breaker state live in process memory (reset on cold starts).
- **Pre-existing ESLint Debt:** `src/lib/riva-retrieval.ts` retains ~101 pre-existing Prettier/minor lint warnings left untouched to avoid unrelated churn.
- **Legacy Asset:** `public/rvrjc-assistant.html` remains in `public/` as a historical static asset.

## Local Development & Verification

Prerequisites: **Bun 1.5.0** (Node.js 22.x compatible).

```sh
bun install --frozen-lockfile
bun run dev
bunx tsc --noEmit
bun run build
```

Deterministic retrieval works locally without any `.env` file. See `.env.example` for optional server-side environment variables (`GEMINI_API_KEY`, `RIVA_SESSION_SECRET`, gateway tuning, and `BRANCH` preview labels). Never commit `.env` files or expose secrets.

Read-only data & link audit scripts:

```sh
node scripts/audit_data_completeness.mjs
node scripts/audit_syllabus_corpus.mjs
node scripts/check_link_health.mjs
```

## Asset, Branch & QA Preservation

- **Protected branches / PR:** `main`, `gemini_flash_lite_integration`, `deployment.2`–`deployment.7`, and PR #1 (`qa/root-cause-fixes`) are preserved untouched.
- **Historical n8n workflows:** `jsrtESRRDmjoBfcE` (baseline) and `uP8GT0GZSUiKs0ml` (candidate) — untouched.
- **Historical canonical KB V3:** `datasets/normalized_institutional_kb_v3.json` (SHA-256 `966f64425a3791d7feb6093caddc449f027a95c130d5ae71b17b845c3b4cee63`) — never overwritten.
- **Active knowledge layer:** Additive **RIVA Institutional KB v4.0.0** (`institutional_knowledge/metadata/` & `public/data/`; large raw binaries are `.gitignore`d).
- **QA evidence:** Local `RIVA_QA/` directory is preserved on disk and excluded from Git via `.gitignore`.
- **Netlify credit awareness:** Production deploys consume 15 credits each on the 300-credit/mo Free plan; branch/preview deploys cost 0 credits. Build config in `netlify.toml`: `bun run build`, `publish = "dist"`.
