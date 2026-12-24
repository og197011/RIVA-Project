# RIVA — RVRJC Intelligent Virtual Assistant

Institution-specific academic AI assistant, strict regulation-aware document retrieval engine, searchable institutional document repository, and notices archive for **R.V.R. & J.C. College of Engineering (Autonomous), Chowdavaram, Guntur, Andhra Pradesh, India**.

- **Repository:** https://github.com/og197011/RIVA-Project
- **Upstream origin:** https://github.com/manigopal3578-sketch/rvrjc-assist-hub
- **Public Netlify URL:** https://riva-project.netlify.app/
- **Official College Website:** https://rvrjcce.ac.in

## Key Capabilities

- **Strict Academic Document Retrieval (`Regulation + Subject Code + Document Type`)**
  - Standardizes formatting (`R-24 CS-215 syllabus`, `CS215 R24 PDF`, `R24 CS215 syllabus`) without ever modifying identifiers.
  - Never silently substitutes `R24` for `R20`, `CS215` for `CS216`, Theory for Laboratory, Syllabus for Question Bank, or one department for another.
  - Requests clarification when identifiers are missing (`CS215 syllabus`, `R24 syllabus`, `DAA syllabus`) and supports multi-turn resolution.
  - Supports course comparisons, academic regulation queries, SGPA/CGPA guidance, and prompt-injection defense.
- **Institutional Document Library (`/api/public/documents`)**
  - Server-side paginated search and filtering by exact subject code, regulation (`R26`, `R25`, `R24`, `R21`, `R20`, `R18`, `R17`, `R16`, `R12`), department (all 14+ engineering departments, MCA, MBA, BBA, basic sciences, institutional), category, file format, and verification status.
  - Inline preview modal + direct official download + source-page traceability + SHA-256 checksums.
- **Notices & Circulars Archive (`/api/public/notices`)**
  - Filter by keyword, department, regulation, category, month, year, and publication-date sort order.
  - Separates actual publication dates from collection dates.
- **Live Coverage & Verification Census (`/api/public/stats`)**
  - Transparent breakdown of verified official, unverified (needs review), duplicate, broken, inaccessible, unavailable, and privacy-excluded records.
- **Security Hardening**
  - Per-IP sliding-window rate limiting, input validation & length caps, safe official URL allowlist, `X-Content-Type-Options: nosniff` / `Referrer-Policy` headers, prompt-injection blocking & document-text sanitization, and React JSX auto-escaping (removed legacy `innerHTML` sinks).
  - No hardcoded secrets or dead webhook URLs in frontend or backend code.

## Historical Assets Preservation

- Protected baseline n8n workflow: `jsrtESRRDmjoBfcE` (untouched)
- Candidate n8n workflow: `uP8GT0GZSUiKs0ml` (untouched)
- Historical canonical KB V3: `datasets/normalized_institutional_kb_v3.json` (SHA-256 `966f64425a3791d7feb6093caddc449f027a95c130d5ae71b17b845c3b4cee63`) — never overwritten.
- Active knowledge layer: additive, versioned **RIVA Institutional KB v4.0.0** (`institutional_knowledge/metadata/` & `public/data/`).

## Local Development & Build

```sh
npm install
npm run dev
npm run build
```

See `.env.example` for optional server-side environment variables.

## Deployment (Netlify)

This project is a TanStack Start (React 19 + Vite + Nitro) full-stack application with SSR and serverless API routes (`/api/public/ask`, `/api/public/documents`, `/api/public/notices`, `/api/public/stats`). Static assets in `public/img/` replace the broken legacy Lovable `/__l5e/` asset references.
