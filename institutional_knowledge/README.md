# RIVA Institutional Knowledge Repository

Structured, deduplicated, SHA-256 checksummed, and source-traceable repository for **R.V.R. & J.C. College of Engineering (Autonomous), Chowdavaram, Guntur**.

## Directory Structure

- `regulations/` — Official academic regulation booklets (R26, R25 PG, R24, R21 PG, R20, R18, R17 PG, R16, R12)
- `departments/` — Department-level documentation
- `syllabi/` — Individual subject theory & laboratory syllabi (`syllabus_header_template.php` PDFs & direct files)
- `curriculum/` — Scheme & curriculum structures
- `academic_calendars/` — Year-wise academic calendars
- `examination/` — Exam time tables, question papers, malpractice rules, exam cell documents
- `notices/` — Official student & institutional notices
- `circulars/` — Official circulars & newsletters (including OCR-processed image circulars)
- `admissions/` — Admission notifications & procedures
- `placements/` — Training & Placement Cell documents
- `faculty/` — Faculty documentation
- `facilities/` — Library, hostel, transport, and campus facility documentation
- `forms/` — Official forms and formats
- `other_institutional_documents/` — Governance, disclosures, accreditation, patents, brochures
- `metadata/` — `document_catalogue.json` (17-field catalogue), `notices_catalogue.json`, and `institutional_kb_v4.json` (local additive KB v4)
- `reports/` — Discovery census, download stats, extraction/KB stats, QA test results, and Markdown coverage report

## Historical Preservation Policy

- Protected baseline n8n workflow: `jsrtESRRDmjoBfcE` (untouched)
- Candidate n8n workflow: `uP8GT0GZSUiKs0ml` (untouched)
- Historical canonical KB V3: `datasets/normalized_institutional_kb_v3.json` (SHA-256 `966f64425a3791d7feb6093caddc449f027a95c130d5ae71b17b845c3b4cee63`) — never overwritten.

## Privacy & Git Hygiene

Individual student/alumni personal record files (e.g., internship certificate galleries, alumni contact lists, dues lists, student roll-number lists) are marked `skipped_privacy_review` in `metadata/document_catalogue.json` and excluded from download/publication. Large raw document binaries are kept locally and `.gitignore`d to stay within GitHub repository limits while every record preserves its exact official URL, source page, and SHA-256 checksum.
