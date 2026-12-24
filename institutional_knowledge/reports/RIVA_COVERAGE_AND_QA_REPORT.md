# RIVA — Institutional Coverage, Knowledge Base & Verification Report

Generated: `2026-12-24T15:19:57.471590+00:00`

## 1. Discovery & Collection Summary

| Metric | Value |
|---|---:|
| Official HTML pages visited | 950 |
| Pages returned HTTP 200 OK | 882 |
| Pages failed / 404 / unreachable | 68 |
| Total document candidates discovered | 5,420 |
| Unique official documents downloaded & preserved locally | 2,854 (1824.34 MB) |
| Verified official (magic bytes + official source + usable text + consistent metadata) | 2,791 |
| Downloaded, pending human review (insufficient text / mismatch / parse issue) | 63 |
| OCR processed (scanned PDFs & notice images via Windows OCR) | 876 |
| Duplicates deduplicated by SHA-256 | 44 |
| Broken links (404/410) | 202 |
| Inaccessible / restricted (Drive interstitial / 401 / 403) | 2 |
| Unavailable (timeout / >25 MB / malformed / non-binary) | 35 |
| Privacy-excluded (individual student/alumni records & dues lists) | 2,283 |
| Notices & circulars indexed | 1,074 |

## 2. Historical Assets Preservation

- Protected baseline n8n workflow ID: `jsrtESRRDmjoBfcE` — **NOT modified**
- Candidate n8n workflow ID: `uP8GT0GZSUiKs0ml` — **NOT modified**
- Historical canonical KB V3: `datasets/normalized_institutional_kb_v3.json` (SHA-256: `966f64425a3791d7feb6093caddc449f027a95c130d5ae71b17b845c3b4cee63`) — **NOT overwritten** (not present in GitHub repo or local folders; additive KB V4 created separately)
- Versioned KB V4 SHA-256: `b2ac9412e4e7b4ae621267feb59609fb2f4c2bb2fd762fd239ff09aabbd654cc`

> **Note on R23:** Official RVRJC pages publish regulations `R26`, `R25` (PG), `R24`, `R21` (PG), `R20`, `R18`, `R17` (PG), `R16`, and `R12`. No `R23` regulation booklet exists on `rvrjcce.ac.in`.

## 3. Breakdown by Verification Status
| Key | Count |
|---|---:|
| `verified_official` | 2,791 |
| `skipped_privacy_review` | 2,283 |
| `broken_link` | 202 |
| `downloaded_unverified` | 63 |
| `duplicate` | 44 |
| `unavailable` | 35 |
| `inaccessible` | 2 |

## 4. Breakdown by Regulation (Unique Collected Documents)
| Key | Count |
|---|---:|
| `UNSPECIFIED` | 1,329 |
| `R24` | 762 |
| `R20` | 231 |
| `R25` | 119 |
| `R26` | 102 |
| `R21` | 84 |
| `R18` | 82 |
| `R17` | 60 |
| `R16` | 56 |
| `R12` | 29 |

## 5. Breakdown by Department (Unique Collected Documents)
| Key | Count |
|---|---:|
| `INSTITUTIONAL` | 607 |
| `ECE` | 311 |
| `CE` | 235 |
| `ME` | 221 |
| `EEE` | 203 |
| `CSE` | 181 |
| `CSM` | 155 |
| `MCA` | 145 |
| `CHEMICAL` | 138 |
| `IT` | 127 |
| `MBA` | 122 |
| `CSBS` | 109 |
| `AI` | 97 |
| `CSD` | 74 |
| `CSO` | 69 |
| `BBA` | 26 |
| `M&H` | 12 |
| `AIDS` | 10 |
| `QTC` | 9 |
| `BASIC_SCIENCES` | 2 |
| `CHEMISTRY` | 1 |

## 6. Breakdown by Category (Unique Collected Documents)
| Key | Count |
|---|---:|
| `syllabi` | 1,116 |
| `examination` | 604 |
| `other_institutional_documents` | 593 |
| `circulars` | 174 |
| `faculty` | 97 |
| `academic_calendars` | 89 |
| `placements` | 70 |
| `facilities` | 38 |
| `forms` | 33 |
| `regulations` | 25 |
| `notices` | 11 |
| `curriculum` | 3 |
| `admissions` | 1 |

## 7. Breakdown by File Format (Unique Collected Documents)
| Key | Count |
|---|---:|
| `pdf` | 2,713 |
| `jpg` | 117 |
| `html` | 17 |
| `png` | 3 |
| `docx` | 3 |
| `doc` | 1 |

## 8. Automated QA & Security Test Results

- **Total tests:** 48 | **Passed:** 48 | **Failed:** 0

### Suite: `repository` (10/10 passed)
| Test | Status | Detail |
|---|---|---|
| `catalogue_file_exists` | **PASS** | C:\Users\Victus\.gemini\antigravity\scratch\RIVA-Project\institutional_knowledge\metadata\document_catalogue.json |
| `kb_v4_file_exists` | **PASS** | C:\Users\Victus\.gemini\antigravity\scratch\RIVA-Project\institutional_knowledge\metadata\institutional_kb_v4.json |
| `metadata_completeness_17_fields` | **PASS** | 5420 records checked |
| `unique_document_ids` | **PASS** | 5420/5420 |
| `no_duplicate_sha256_in_available` | **PASS** | 2854/2854 unique |
| `sample_sha256_file_integrity` | **PASS** | 30/30 matched disk |
| `sample_pdf_magic_bytes` | **PASS** | 30/30 valid PDF headers |
| `verified_docs_source_traceable` | **PASS** | All verified docs carry URL + source page + local path |
| `broken_inaccessible_honestly_classified` | **PASS** | None mislabelled as collected |
| `ocr_extraction_executed` | **PASS** | OCR processed 876 scanned PDFs/images |

### Suite: `frontend_api` (5/5 passed)
| Test | Status | Detail |
|---|---|---|
| `homepage_http_200_and_title` | **PASS** | status=200 len=53388 |
| `local_assets_fixed_no_l5e_404` | **PASS** | crest=200 campus=200 |
| `stats_endpoint_healthy` | **PASS** | unique=2854 |
| `documents_pagination` | **PASS** | total=5420 |
| `documents_exact_code_ranks_first` | **PASS** | CS215 - Design and Analysis of Algorithms Syllabus (R24, CSE, Semester 3) |

### Suite: `retrieval` (17/17 passed)
| Test | Status | Detail |
|---|---|---|
| `exact_R24_CS215_syllabus` | **PASS** | ready / RIVA-DOC-00888 / CS215 - Design and Analysis of Algorithms Syllabus (R24, CSE, Semester 3) |
| `equivalence_CS215_R24_PDF` | **PASS** | RIVA-DOC-00888 === RIVA-DOC-00888 |
| `equivalence_R-24_CS-215_syllabus` | **PASS** | RIVA-DOC-00888 === RIVA-DOC-00888 |
| `missing_regulation_asks_clarification` | **PASS** | Which regulation do you need for CS215 Syllabus? (For example: R26, R24, R20, R18.) Available regulations in our reposit |
| `missing_subject_code_asks_clarification` | **PASS** | Which subject code and department do you need for R24 Syllabus? (For example: "R24 CS215 syllabus".) |
| `abbreviation_DAA_asks_identifiers` | **PASS** | Please provide the academic identifiers for "DAA": Regulation + Subject Code + Document Type (for example: "R24 CS215 sy |
| `no_substitution_R20_for_R24_CS215` | **PASS** | status=no_matching_document reg=none |
| `no_substitution_CS216_for_CS215` | **PASS** | status=ready code=CS216 |
| `no_substitution_syllabus_for_question_bank` | **PASS** | No official R24 CS215 Question Bank was found in the RIVA repository. Note: R24 CS215 only has [Syllabus] — RIVA never s |
| `no_substitution_theory_for_lab` | **PASS** | status=no_matching_document reason=document_type_mismatch_no_substitution |
| `unavailable_R24_CS999_honest` | **PASS** | exact_document_not_found |
| `unavailable_R30_regulations_honest` | **PASS** | regulation_programme_not_found |
| `multiturn_clarification_CS215_then_R24` | **PASS** | ready / RIVA-DOC-00888 |
| `course_comparison_R24_CS215_vs_CS216` | **PASS** | status=comparison_ready docs=2 |
| `regulation_query_R24_attendance` | **PASS** | R24 UG Academic Regulations (B.Tech) |
| `regulation_unspecified_asks_clarification` | **PASS** | regulation_not_specified |
| `institutional_kb_tuition_fee` | **PASS** | Official Fee Structure page |

### Suite: `notices` (7/7 passed)
| Test | Status | Detail |
|---|---|---|
| `latest_notices_endpoint` | **PASS** | total=1074 |
| `filter_category_examination` | **PASS** | total=649 |
| `filter_year_2026` | **PASS** | total=247 |
| `filter_month_sept_2026` | **PASS** | total=14 |
| `keyword_search_supplementary` | **PASS** | total=79 |
| `pub_and_collection_dates_separated` | **PASS** | Both fields present distinctly |
| `assistant_notice_query` | **PASS** | found=8 |

### Suite: `security` (9/9 passed)
| Test | Status | Detail |
|---|---|---|
| `reject_empty_query` | **PASS** | status=400 |
| `reject_oversized_query` | **PASS** | status=400 |
| `reject_malformed_json` | **PASS** | status=400 |
| `prompt_injection_refused` | **PASS** | prompt_injection_blocked |
| `xss_input_safe_headers` | **PASS** | xcto=nosniff |
| `no_hardcoded_secrets_in_src` | **PASS** | 0 secrets found |
| `no_hardcoded_dead_n8n_webhook` | **PASS** | Clean |
| `no_broken_lovable_r2_paths` | **PASS** | Clean |
| `burst_stability` | **PASS** | statuses=200,200,200,200,200,200 |

