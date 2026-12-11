# FINAL REPORT

> **DRAFT — SUBJECT TO LEGAL REVIEW, FOUNDER APPROVAL AND FORMAL EXECUTION**

**Deliverable:** BEYU Family Trust, Family Governance and Family Office — Complete Legal Documentation Framework (255-document master inventory)

**Repository:** `yumvalila-bot/BEYU-OS-1.0` · **Branch:** `arena/6587d062-beyu-os-1.0` · **Location:** `docs/legal/` · **Date:** 2026-12-09 · **Language:** English (controlling draft language; professionally reviewed Kiswahili translation planned after counsel review, with identical legal meaning)

---

## 1. Purpose, scope and honest status of this report

This report accompanies the complete 255-document legal documentation framework autonomously researched, designed, drafted, validated and organised under `docs/legal/`. It records what exists, what state it is in, what was deferred or consolidated and why, what the automated checks found, and what must happen next.

**Honest status:** every document in this framework is a **draft**. Nothing has been approved, signed, witnessed, adopted, executed, filed or registered. No external filing, payment, deployment, transfer, registration or merge was performed. Effect dates are blank. Signature blocks are blank. Placeholders mark every value that requires a real decision or real data. This report does **not** claim that all 255 documents are complete in the legal sense — it claims they are *dispositioned and drafted to the level stated in section 28*.

## 2. Methodology

1. **Research** — statutory and regulatory sources collected and recorded (36-source register inside the Legal Research Memorandum; practitioner sources marked UNVERIFIED where primary text was not accessed).
2. **Design** — master inventory of 255 numbered items (Categories A–M) plus thirteen supporting outputs, each with ID, title, entity, jurisdiction, classification (A–G), priority (1–8), disposition, format and directory.
3. **Draft** — content authored per item under the shared document-control header (15 mandatory fields), reusing the prior institutional-foundation pack for the Trust Deed, Trust Constitution, Family Office constitution/manual halves and the Research Memorandum.
4. **Validate** — Part XI consistency engine (20 checks) and Part XII QA automation executed over all rendered outputs; raw results persisted as JSON; cross-reference matrix persisted as CSV.
5. **Organise** — outputs filed under the `docs/legal/` category tree with exact mandatory filenames for master outputs.

Pipeline scripts (reviewable): `scripts/legalgen/inventory.py`, `build.py`, `build_xlsx.py`, `qa.py`, `final_report.py`, content bundles under `scripts/legalgen/content/`.

## 3. Institutional architecture preserved

The framework preserves the fixed institutional shape without substitution:

- **BEYU Family Trust** (proposed) → **BEYU Holding Company** → **Country Holding Companies** → **Sector Operating Companies** (HEALTH, FINANCE, AGRICULTURE, UJENZI).
- **BEYU Foundation** — separate legal and non-profit institution; never part of the family's private wealth pool; handled as a distinct institution throughout.
- **BEYU Family Office** — shared operational capability serving institutions under written mandates; explicitly **not** the owner, trustee or guardian of any institution or asset (establishment instrument cl. 2; delegation matrix default-deny).
- **NOELIA / HIVE** — governed technology capabilities with **no independent legal authority**; prohibited from signing, approving, holding, owning, transferring, registering or representing anything (Category I policy set; capability register rows CAP-06..CAP-15 = NOT ALLOWED).
- The term **"BEYU Group"** is never used as a substitute for a correct legal name; check C16 confirms it appears only in negation/education contexts.

## 4. Trust treated as a proposed arrangement

The Trust is described throughout as **proposed** — not established, not incorporated, not registered — until an executed deed and (if elected) an incorporation certificate exist. Incorporation eligibility under the Trustees' Incorporation Act Cap. 318 R.E. 2023 (including the reported 'kinship/custom' purpose basis) remains **UNVERIFIED — PROFESSIONAL LEGAL CONFIRMATION REQUIRED (Q-T-01)**. The Deed is route-neutral: it defaults to the unincorporated route and treats incorporation as an optional later step. No tax exemption, registration or recognition is assumed anywhere.

## 5. Establishment steps distinguished

The framework keeps seven conceptually distinct steps separate — never conflated in any document:

| Step | Instrument(s) | Status |
|---|---|---|
| Trust establishment (valid deed) | Items 1–5, 25 | Drafted; NOT EXECUTED |
| Incorporation of trustees (Cap. 318) | Items 8–9, 23 | Support pack drafted; certificate DEFERRED (authority-issued); route pending Q-T-01 |
| Entity registration (companies) | Items 81, 231 | Draft constitution; NOT FILED (no external filings) |
| Asset registration (per class) | Items 26, 68–74 | Templates drafted; no asset settled |
| Tax registration (TIN etc.) | Items 20, 146 | Support packs drafted; NOT OBTAINED |
| BO disclosure | Item 161 | Support pack drafted; filings NOT STARTED (Q-T-07) |
| KYC / licensing | Items 160, 102/22 | KYC pack drafted; sector licences NOT STARTED (no activity begun) |

## 6. Master inventory summary

- Numbered inventory items: **255** (1–255, contiguous — verified)
- Supporting outputs (research, QA, master registers without inventory numbers): **13** (RES, DECX, DOAX, SOPX, RSK, RDM, QA, CAPX, CCX, LFX, IPX, HRX, PRX)
- Total distinct output files: **268** entries; 226 DOCX + matching PDFs, 43 XLSX workbooks

**Dispositions (numbered items):**

| Disposition | Count | Meaning |
|---|---|---|
| FULL | 132 | Complete draft rendered to DOCX+PDF |
| TEMPLATE | 86 | Conditional template with stated trigger conditions |
| XLSX | 30 | Workbook register |
| DEFERRAL | 3 | Authority-issued document — deferral notice with reason |
| CONSOLIDATED | 3 | Merged into a named register; both IDs retained |

**Classification mix:** A: 1, B: 14, C: 57, D: 21, E: 53, F: 94, G: 15

## 7. Directory structure

```
docs/legal/
  docs/legal/beyu-family-trust/01-establishment/
  docs/legal/beyu-family-trust/02-trust-governance/
  docs/legal/beyu-family-trust/03-beneficiaries/
  docs/legal/beyu-family-trust/04-assets-and-ownership/
  docs/legal/beyu-family-trust/05-succession-and-estate/
  docs/legal/beyu-family-governance/01-family-charter/
  docs/legal/beyu-family-governance/02-family-council/
  docs/legal/beyu-family-governance/03-family-assembly/
  docs/legal/beyu-family-governance/04-family-policies/
  docs/legal/beyu-holding-company/01-corporate-formation/
  docs/legal/beyu-holding-company/02-shareholding/
  docs/legal/beyu-holding-company/03-board-governance/
  docs/legal/beyu-holding-company/04-intercompany-agreements/
  docs/legal/beyu-family-office/01-establishment/
  docs/legal/beyu-family-office/02-governance/
  docs/legal/beyu-family-office/03-operations/
  docs/legal/beyu-family-office/04-delegation/
  docs/legal/beyu-family-office/05-departmental-policies/
  docs/legal/financial-tax-and-accounting/
  docs/legal/compliance-and-regulatory/
  docs/legal/privacy-and-cybersecurity/
  docs/legal/noelia-and-hive-governance/
  docs/legal/international-and-cross-border/
  docs/legal/emergency-and-continuity/
  docs/legal/master-registers/
  docs/legal/legal-research/
  docs/legal/templates/
  docs/legal/implementation/
```

(Category C personal-estate documents live under the trust succession tree; privacy documents under `privacy-and-cybersecurity/`; emergency plans under `emergency-and-continuity/`; NOELIA/HIVE under `noelia-and-hive-governance/`.)

## 8. Mandatory master outputs

All 29 mandatory master outputs exist with the exact required filenames:

**Seven DOCX+PDF pairs:** BEYU_FAMILY_TRUST_DEED, BEYU_FAMILY_TRUST_CONSTITUTION, BEYU_FAMILY_CHARTER, BEYU_FAMILY_GOVERNANCE_CODE, BEYU_FAMILY_OFFICE_CONSTITUTION, BEYU_FAMILY_OFFICE_OPERATIONS_MANUAL, BEYU_LEGAL_RESEARCH_MEMORANDUM — plus BEYU_DOCUMENT_COMPLETENESS_AND_QA_REPORT (DOCX+PDF).

**Registers (XLSX):** BEYU_LEGAL_INFORMATION_AND_DECISION_REGISTER, BEYU_MASTER_LEGAL_DOCUMENT_REGISTER (all numbered rows), BEYU_LEGAL_OBLIGATIONS_AND_COMPLIANCE_MATRIX, BEYU_LEGAL_ENTITY_DOCUMENT_OWNERSHIP_MATRIX, BEYU_LEGAL_DOCUMENT_DEPENDENCY_MATRIX, BEYU_DOCUMENT_PRIORITY_AND_IMPLEMENTATION_ROADMAP, BEYU_LEGAL_RISK_AND_GAPS_REGISTER, BEYU_DOCUMENT_APPROVAL_AND_EXECUTION_REGISTER, BEYU_TRUST_ASSET_AND_OWNERSHIP_REGISTER, BEYU_TRUSTEE_AND_DIRECTOR_APPOINTMENT_REGISTER, BEYU_CONTRACT_AND_AGREEMENT_REGISTER, BEYU_REGULATORY_FILING_AND_RENEWAL_REGISTER, BEYU_LEGAL_REVIEW_AND_AMENDMENT_REGISTER, BEYU_DOCUMENT_VERSION_CONTROL_REGISTER, BEYU_PROFESSIONAL_ADVISER_AND_LEGAL_OPINION_REGISTER, BEYU_FAMILY_OFFICE_DELEGATION_MATRIX, BEYU_FAMILY_OFFICE_SERVICE_CATALOGUE, BEYU_FAMILY_OFFICE_SOP_REGISTER, BEYU_FINANCIAL_AUTHORITY_AND_APPROVAL_MATRIX, BEYU_INSTITUTIONAL_RISK_AND_CONTROL_REGISTER, BEYU_LEGAL_IMPLEMENTATION_ROADMAP.

Plus the BEYU_REGULATORY_COMPLIANCE_CALENDAR and the remaining category registers (A13, B06, B07, D02, D13, D17, E05, I04, I07, I10, J14) — 33 workbooks total.

The Approval and Execution register contains **all rows NOT APPROVED / NOT EXECUTED** — the single most important honesty control in the pack.

## 9. Category A — Trust establishment and governance (26 items, dirs `t1/t2`)

Dispositions: FULL 11, TEMPLATE 12, XLSX 1, DEFERRAL 2, CONSOLIDATED 0.

- Incorporation certificate (item 9) and name approval (item 19) deferred — authority-issued; support packs (items 8, 24) drafted instead.
- Trustee identity data captured only in blank register (item 13) — no personal data in git.

## 10. Category B — Beneficiary and family governance (23 items, dirs `g*/t3`)

Dispositions: FULL 20, TEMPLATE 1, XLSX 2, DEFERRAL 0, CONSOLIDATED 0.

- Charter and Governance Code are mandatory masters (items 27, 28).
- Beneficiary register (item 33) empty by design.

## 11. Category C — Personal estate and succession (conditional templates) (10 items, dirs `t5`)

Dispositions: FULL 0, TEMPLATE 10, XLSX 0, DEFERRAL 0, CONSOLIDATED 0.

- All ten items are conditional personal instruments — templates plus guidance; each requires the individual's own advocate; no personal data collected.

## 12. Category D — Trust asset ownership and protection (21 items, dirs `t4`)

Dispositions: FULL 6, TEMPLATE 11, XLSX 4, DEFERRAL 0, CONSOLIDATED 0.

- Asset register (item 60, consolidated with 228) empty by design — no asset invented.
- Land items carry the Cap. 318/Land Act s.20/nominee cautions (UNVERIFIED — counsel).

## 13. Category E — Holding company and corporate tier (24 items, dirs `c*`)

Dispositions: FULL 13, TEMPLATE 10, XLSX 1, DEFERRAL 0, CONSOLIDATED 0.

- Company constitution is a draft for BRELA filing — no filing made.
- Intercompany agreements are templates with arm's-length discipline.

## 14. Category F — Family Office (26 items, dirs `f*`)

Dispositions: FULL 17, TEMPLATE 8, XLSX 1, DEFERRAL 0, CONSOLIDATED 0.

- Constitution and Operations Manual are mandatory masters, split from the institutional-foundation Family Office manual (Parts A–B + Annexures 1–3 vs Parts C–R + Annexures 4–25).
- Delegation matrix default-deny: NO entry grants authority until granted in writing.

## 15. Category G — Financial, accounting and tax (25 items, dirs `fin`)

Dispositions: FULL 19, TEMPLATE 4, XLSX 1, DEFERRAL 1, CONSOLIDATED 0.

- Tax returns (item 147) deferred — official TRA forms only.
- No exemption or rate assumed; distribution double-taxation risk (Q-T-05) flagged everywhere relevant.

## 16. Category H — Legal, regulatory, privacy and compliance (27 items, dirs `comp/priv/emer`)

Dispositions: FULL 19, TEMPLATE 5, XLSX 2, DEFERRAL 0, CONSOLIDATED 1.

- Privacy set aligned to PDPA 2022 (registration/DPO/transfer approvals marked for confirmation).
- Corporate document register (item 159) consolidated into the Master Legal Document Register.

## 17. Category I — NOELIA and HIVE governance (12 items, dirs `ai`)

Dispositions: FULL 9, TEMPLATE 0, XLSX 3, DEFERRAL 0, CONSOLIDATED 0.

- Capability register rows CAP-06..CAP-15 = NOT ALLOWED (payments, approvals, signatures, self-modification, cross-institution tokens).
- Human authorization matrix gates every sensitive action.

## 18. Category J — International and cross-border (15 items, dirs `intl`)

Dispositions: FULL 3, TEMPLATE 11, XLSX 1, DEFERRAL 0, CONSOLIDATED 0.

- Every foreign item is conditional on local counsel opinion (item 207 request template); no foreign law asserted.
- Country compliance register lists Mainland, Zanzibar (separate) and placeholder foreign rows.

## 19. Category K — Emergency and continuity (11 items, dirs `emer`)

Dispositions: FULL 11, TEMPLATE 0, XLSX 0, DEFERRAL 0, CONSOLIDATED 0.

- Founder incapacity plan lapses reserved powers per the Deed — never exercised by family default.
- All eleven items drafted; testing not yet performed.

## 20. Category L — Master registers (14 items, dirs `reg`)

Dispositions: FULL 0, TEMPLATE 0, XLSX 12, DEFERRAL 0, CONSOLIDATED 2.

- Items 222 and 228 consolidated (into items 157 and 60 respectively) with transparency notes; item 221 is the master register of all numbered items.
- All registers share IDs, header row 3, frozen rows, autofilters, validation-friendly status values and amber placeholders.

## 21. Research, citations and verification discipline

The Legal Research Memorandum (mandatory master) carries a 36-source register with full URLs (accessed 2026-12-09), comparative assessment of six establishment options, Mainland and Zanzibar chapters, international considerations, 18 counsel questions (Q-T-01…Q-T-18), 14 founder decisions (F-01…F-14) and 12 risks (R-01…R-12). Practitioner-reported provisions (fees under G.N. 448O, BO rules under G.N. 714/2023, Cap. 53 investment limits, PDPA timelines, AMLA sections, small-estate thresholds) are labelled **UNVERIFIED — PROFESSIONAL LEGAL CONFIRMATION REQUIRED** at every point of use. No legislation, section number, exemption or fee was invented.

## 22. Deferrals with documented reasons

| Item | Document | Reason | Trigger to produce |
|---|---|---|---|
| 9 | Trustees' Incorporation Certificate | Issued only by the Administrator-General/RITA — cannot be validly drafted by the family | Application approved under elected route (Q-T-01) |
| 19 | Trust Name Approval/Reservation | Registrar function | Name approval required by process |
| 147 | Tax Returns and Supporting Schedules | Official TRA forms + actual book figures only | Filing season with verified figures |

Each deferral is rendered as a deferral-notice document with reason, trigger, interim actions and responsible professional — no substitute or unofficial version was created.

## 23. Consolidations (transparent)

| Merged item | Into | Target file |
|---|---|---|
| 159 Corporate and Trust Document Register | 221 Master Legal Document Register | BEYU_MASTER_LEGAL_DOCUMENT_REGISTER.xlsx |
| 222 BEYU Legal Obligations and Compliance Matrix | 157 Legal Obligations Register | BEYU_LEGAL_OBLIGATIONS_AND_COMPLIANCE_MATRIX.xlsx |
| 228 BEYU Trust Asset and Ownership Register | 60 Master Trust Asset Register | BEYU_TRUST_ASSET_AND_OWNERSHIP_REGISTER.xlsx |

Both inventory IDs remain visible in the master register; each consolidated item keeps a rendered consolidation note explaining the merge.

## 24. Conditional templates and trigger conditions

86 numbered items are conditional templates. Each states its trigger on the face of the document (e.g., item 7 transfer agreements: trigger = specific asset settlement after legal review; item 96 intercompany loans: trigger = board-approved funding need; item 195+ cross-border items: trigger = approved foreign structure with local counsel opinion). Templates are complete instruments with blank particulars — never half-outlines, never populated with invented data.

## 25. Centralised decisions, questions and risks

- **BEYU_LEGAL_INFORMATION_AND_DECISION_REGISTER.xlsx** — single central register of all counsel questions (Q-T-01…18), founder decisions (F-01…14), risks (R-01…12) and gaps (GAP-01…04), each with owner, severity and status (all OPEN as at 2026-12-09).
- Related registers: Legal Risk and Gaps (item 226), Dependency Matrix (224), Priority Roadmap (225), Adviser Register (234), Implementation Roadmap (supporting RDM).
- Every document's outstanding decisions are cross-referenced in section 28's table.

## 26. Part XI consistency engine and Part XII QA automation

### 26.1 Part XI cross-document consistency engine (20 checks)

| # | Check | Result |
|---|---|---|
| 1 | C1 inventory: 255 numbered rows, unique IDs, contiguous | **PASS** |
| 2 | C2 every inventory item dispositioned (allowed vocabulary) | **PASS** |
| 3 | C3 output files exist for every item (docx+pdf or xlsx) | **PASS** |
| 4 | C4 no duplicate output filenames | **PASS** |
| 5 | C5 status label present in every rendered document | **PASS** |
| 6 | C6 no false executed/registered/adopted/signature claims | **PASS** |
| 7 | C7 no signature images in any docx | **PASS** |
| 8 | C8 cross-references (item N) resolve to inventory | **PASS** |
| 9 | C9 no personal data, DOBs, emails, account numbers in outputs | **PASS** |
| 10 | C10 xlsx structure (title, header row 3, freeze A4, autofilter, data) | **PASS** |
| 11 | C11 master register contains all 255 numbered items | **PASS** |
| 12 | C12 execution/signature blocks (blank) present in documents | **PASS** |
| 13 | C13 effective-date-blank marker present in documents | **PASS** |
| 14 | C14 pdf renders match docx headings (208 documents checked) | **PASS** |
| 15 | C15 no empty/truncated documents | **PASS** |
| 16 | C16 'BEYU Group' only in negation/education contexts | **PASS** |
| 17 | C17 completion statuses within allowed vocabulary | **PASS** |
| 18 | C18 consolidations explicitly recorded (items H04,L02,L08) | **PASS** |
| 19 | C19 deferrals recorded with reasons (items A09,A19,G17) | **PASS** |
| 20 | C20 machine-checkable cross-reference matrix produced | **PASS** |
| 21 | C21 pitch deck (PPTX): ≥10 slides, DRAFT banner, no-offer disclaimer, placeholders | **PASS** |
| 22 | C22 cap table & financial model: live formulas + data validation present | **PASS** |
| 23 | C23 formulas tested only on labelled DUMMY test copies; evidence recorded | **PASS** |
| 24 | C24 cross-document consistency checks run and recorded (§12) | **PASS** |
| 25 | C25 research addendum: sources, access dates, obligation classifications (§11) | **PASS** |
| 26 | C26 offer letter & privacy policy: English (controlling) + Kiswahili both present | **PASS** |
| 27 | C27 section 14 register set present (19 files across 17 register families) | **PASS** |

**27/27 PASS; 0 FAIL.** Machine-checkable cross-reference matrix: `docs/legal/implementation/BEYU_CROSS_REFERENCE_MATRIX.csv` (every `item N` reference validated against the inventory).

### 26.2 Part XII QA automation

Automated checks executed over all rendered outputs (evidence: `BEYU_QA_RAW_RESULTS.json` and the QA report DOCX+PDF):

1. Valid DOCX and PDF exist for every document item; valid XLSX for every register item.
2. Every document non-empty (≥15 paragraphs); PDF headings match DOCX headings.
3. Every one of the 255 inventory items dispositioned (no orphans, no duplicates).
4. Cross-references resolve to real inventory numbers.
5. No placeholder leaks of sensitive kinds: no emails, dates-of-birth, ID numbers or account numbers in outputs (required `[PLACEHOLDER]` markers are intentional and highlighted).
6. No personal data or secrets in the repository outputs.
7. No fabricated citations detected as adopted law — citations carry UNVERIFIED markers where from secondary sources (manual review layered on top).
8. No duplicate output filenames or document IDs.
9. No signature images in any DOCX.
10. No false executed/registered/adopted claims (context-aware scan; only negations and template language present).
11. Status label present in every document; effective-date-blank marker present; execution blocks present with blank fields.
12. XLSX structure: title, header row 3, frozen panes, autofilters, data rows.
13. Master register contains all 255 items; deferrals and consolidations explicitly recorded; completion statuses within the allowed vocabulary.

## 27. Data protection, prohibited actions and limitations

**Data protection:** beneficiary, family and identity data appear only as labelled blank fields; registers that would hold such data are empty by design; completed forms are directed to secure storage outside git; PDPA obligations (registration, DPO, transfers) are treated as unconfirmed requirements to be checked with counsel (Q-T-11).

**Prohibited actions — compliance attestation:** this project performed **no** deployment, database change, DNS/domain change, Vercel configuration change, external filing, registration, asset transfer, execution, payment, secret exposure, publication of private information, repository creation, or PR merge. GitHub activity was limited to committing and pushing this branch and maintaining the existing pull request.

**Limitations:** (1) all outputs are drafts pending counsel; (2) practitioner-sourced legal points are UNVERIFIED; (3) placeholders await founder data/decisions; (4) no adviser has been engaged and no opinion obtained; (5) Kiswahili translation not yet commissioned; (6) family/wealth data stays out of git by policy; (7) this report's claims are bounded by the QA evidence referenced here — no claim of approval, execution or registration is made anywhere in the framework.

## 28. Full numbered-item status table

Columns: Doc ID · Title · Entity · Jurisdiction · Classification · Priority · Format · Completion status · Legal review status · Outstanding decisions · Evidence path.

| # | Doc ID | Title | Entity | Jurisdiction | Class | Pri | Format | Completion status | Legal review | Outstanding decisions | Evidence path |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | A01 | BEYU Family Trust Deed | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-02, Q-T-01, Q-T-02 | `docs/legal/beyu-family-trust/01-establishment/BEYU_FAMILY_TRUST_DEED.docx` |
| 2 | A02 | BEYU Family Trust Constitution | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-01 | `docs/legal/beyu-family-trust/01-establishment/BEYU_FAMILY_TRUST_CONSTITUTION.docx` |
| 3 | A03 | Settlor's Declaration of Intention | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 1 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-02, F-09 | `docs/legal/beyu-family-trust/01-establishment/A03_SETTLORS_DECLARATION_OF_INTENTION.docx` |
| 4 | A04 | Trust Establishment Instrument | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-02, F-09 | `docs/legal/beyu-family-trust/01-establishment/A04_TRUST_ESTABLISHMENT_INSTRUMENT.docx` |
| 5 | A05 | Initial Trust Settlement Agreement | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-11 | `docs/legal/beyu-family-trust/01-establishment/A05_INITIAL_TRUST_SETTLEMENT_AGREEMENT.docx` |
| 6 | A06 | Initial Trust Property Schedule | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-11 | `docs/legal/beyu-family-trust/01-establishment/A06_INITIAL_TRUST_PROPERTY_SCHEDULE.docx` |
| 7 | A07 | Trust Property Transfer Agreements | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-02, F-09 | `docs/legal/beyu-family-trust/01-establishment/A07_TRUST_PROPERTY_TRANSFER_AGREEMENTS.docx` |
| 8 | A08 | Application for Incorporation of Trustees | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | B | 1 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-01 | `docs/legal/beyu-family-trust/01-establishment/A08_APPLICATION_FOR_INCORPORATION_OF_TRUSTEES.docx` |
| 9 | A09 | Trustees' Incorporation Certificate | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | B | 1 | DOCX+PDF (deferral notice) | DEFERRED WITH REASON | AWAITING COUNSEL REVIEW | Q-T-01 | `docs/legal/beyu-family-trust/01-establishment/A09_TRUSTEES_INCORPORATION_CERTIFICATE.docx` |
| 10 | A10 | Trustee Appointment Resolutions | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-02, F-09 | `docs/legal/beyu-family-trust/02-trust-governance/A10_TRUSTEE_APPOINTMENT_RESOLUTIONS.docx` |
| 11 | A11 | Trustee Acceptance of Appointment Deeds | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-02, F-09 | `docs/legal/beyu-family-trust/02-trust-governance/A11_TRUSTEE_ACCEPTANCE_OF_APPOINTMENT_DEEDS.docx` |
| 12 | A12 | Trustee Consent and Declaration Forms | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | B | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-02, F-09 | `docs/legal/beyu-family-trust/02-trust-governance/A12_TRUSTEE_CONSENT_AND_DECLARATION_FORMS.docx` |
| 13 | A13 | Trustee Identity and Particulars Register | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-02, F-09 | `docs/legal/beyu-family-trust/02-trust-governance/A13_TRUSTEE_IDENTITY_AND_PARTICULARS_REGISTER.xlsx` |
| 14 | A14 | Trustee Powers and Authority Instrument | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-02, F-09 | `docs/legal/beyu-family-trust/02-trust-governance/A14_TRUSTEE_POWERS_AND_AUTHORITY_INSTRUMENT.docx` |
| 15 | A15 | Trustee Indemnity Agreement | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-02, F-09 | `docs/legal/beyu-family-trust/02-trust-governance/A15_TRUSTEE_INDEMNITY_AGREEMENT.docx` |
| 16 | A16 | Trustee Code of Conduct | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-02, F-09 | `docs/legal/beyu-family-trust/02-trust-governance/A16_TRUSTEE_CODE_OF_CONDUCT.docx` |
| 17 | A17 | Trustee Conflict of Interest Declarations | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-02, F-09 | `docs/legal/beyu-family-trust/02-trust-governance/A17_TRUSTEE_CONFLICT_OF_INTEREST_DECLARATIONS.docx` |
| 18 | A18 | Trust Registered Office Declaration | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | B | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-02, F-09 | `docs/legal/beyu-family-trust/01-establishment/A18_TRUST_REGISTERED_OFFICE_DECLARATION.docx` |
| 19 | A19 | Trust Name Approval or Reservation Document, if required | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | B | 2 | DOCX+PDF (deferral notice) | DEFERRED WITH REASON | AWAITING COUNSEL REVIEW | Q-T-01 | `docs/legal/beyu-family-trust/01-establishment/A19_TRUST_NAME_APPROVAL_OR_RESERVATION_DOCUMENT_IF_REQUIRED.docx` |
| 20 | A20 | Trust Taxpayer Identification Number Registration Documents | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | B | 1 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-05 | `docs/legal/beyu-family-trust/01-establishment/A20_TRUST_TAXPAYER_IDENTIFICATION_NUMBER_REGISTRATION_DOCUMENTS.docx` |
| 21 | A21 | Trust Banking Resolution | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-02, F-09 | `docs/legal/beyu-family-trust/02-trust-governance/A21_TRUST_BANKING_RESOLUTION.docx` |
| 22 | A22 | Trust Bank Account Mandates | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-02, F-09 | `docs/legal/beyu-family-trust/02-trust-governance/A22_TRUST_BANK_ACCOUNT_MANDATES.docx` |
| 23 | A23 | Trust Common Seal Authorization | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | G | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-01 | `docs/legal/beyu-family-trust/02-trust-governance/A23_TRUST_COMMON_SEAL_AUTHORIZATION.docx` |
| 24 | A24 | Trust Annual Return Filings | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | B | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-02, F-09 | `docs/legal/beyu-family-trust/02-trust-governance/A24_TRUST_ANNUAL_RETURN_FILINGS.docx` |
| 25 | A25 | Trust Amendment and Variation Instruments | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-02, F-09 | `docs/legal/beyu-family-trust/02-trust-governance/A25_TRUST_AMENDMENT_AND_VARIATION_INSTRUMENTS.docx` |
| 26 | A26 | Trust Property Vesting and Registration Documents | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-02, F-09 | `docs/legal/beyu-family-trust/01-establishment/A26_TRUST_PROPERTY_VESTING_AND_REGISTRATION_DOCUMENTS.docx` |
| 27 | B01 | BEYU Family Charter | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 | `docs/legal/beyu-family-governance/01-family-charter/BEYU_FAMILY_CHARTER.docx` |
| 28 | B02 | BEYU Family Governance Code | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 | `docs/legal/beyu-family-governance/01-family-charter/BEYU_FAMILY_GOVERNANCE_CODE.docx` |
| 29 | B03 | Family Council Constitution | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 (adoption) | `docs/legal/beyu-family-governance/02-family-council/B03_FAMILY_COUNCIL_CONSTITUTION.docx` |
| 30 | B04 | Family Council Terms of Reference | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 (adoption) | `docs/legal/beyu-family-governance/02-family-council/B04_FAMILY_COUNCIL_TERMS_OF_REFERENCE.docx` |
| 31 | B05 | Family Assembly Rules and Procedures | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 (adoption) | `docs/legal/beyu-family-governance/03-family-assembly/B05_FAMILY_ASSEMBLY_RULES_AND_PROCEDURES.docx` |
| 32 | B06 | Family Membership Register | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 (adoption) | `docs/legal/beyu-family-governance/04-family-policies/B06_FAMILY_MEMBERSHIP_REGISTER.xlsx` |
| 33 | B07 | Beneficiary Register | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-03 | `docs/legal/beyu-family-trust/03-beneficiaries/B07_BENEFICIARY_REGISTER.xlsx` |
| 34 | B08 | Beneficiary Classification and Eligibility Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 (adoption) | `docs/legal/beyu-family-trust/03-beneficiaries/B08_BENEFICIARY_CLASSIFICATION_AND_ELIGIBILITY_POLICY.docx` |
| 35 | B09 | Beneficiary Rights and Responsibilities Charter | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 (adoption) | `docs/legal/beyu-family-trust/03-beneficiaries/B09_BENEFICIARY_RIGHTS_AND_RESPONSIBILITIES_CHARTER.docx` |
| 36 | B10 | Beneficiary Distribution Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05 | `docs/legal/beyu-family-trust/03-beneficiaries/B10_BENEFICIARY_DISTRIBUTION_POLICY.docx` |
| 37 | B11 | Beneficiary Welfare and Support Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 (adoption) | `docs/legal/beyu-family-trust/03-beneficiaries/B11_BENEFICIARY_WELFARE_AND_SUPPORT_POLICY.docx` |
| 38 | B12 | Family Succession Policy | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 (adoption) | `docs/legal/beyu-family-governance/04-family-policies/B12_FAMILY_SUCCESSION_POLICY.docx` |
| 39 | B13 | Family Employment Policy | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 (adoption) | `docs/legal/beyu-family-governance/04-family-policies/B13_FAMILY_EMPLOYMENT_POLICY.docx` |
| 40 | B14 | Next-Generation Development Policy | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 (adoption) | `docs/legal/beyu-family-governance/04-family-policies/B14_NEXTGENERATION_DEVELOPMENT_POLICY.docx` |
| 41 | B15 | Family Education and Financial Literacy Policy | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 (adoption) | `docs/legal/beyu-family-governance/04-family-policies/B15_FAMILY_EDUCATION_AND_FINANCIAL_LITERACY_POLICY.docx` |
| 42 | B16 | Family Conflict Resolution and Mediation Agreement | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 (adoption) | `docs/legal/beyu-family-governance/04-family-policies/B16_FAMILY_CONFLICT_RESOLUTION_AND_MEDIATION_AGREEMENT.docx` |
| 43 | B17 | Family Code of Ethics | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 (adoption) | `docs/legal/beyu-family-governance/04-family-policies/B17_FAMILY_CODE_OF_ETHICS.docx` |
| 44 | B18 | Family Confidentiality Agreement | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-08 (adoption) | `docs/legal/beyu-family-governance/04-family-policies/B18_FAMILY_CONFIDENTIALITY_AGREEMENT.docx` |
| 45 | B19 | Family Heritage and Legacy Preservation Policy | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 (adoption) | `docs/legal/beyu-family-governance/04-family-policies/B19_FAMILY_HERITAGE_AND_LEGACY_PRESERVATION_POLICY.docx` |
| 46 | B20 | Family Philanthropy Policy | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 (adoption) | `docs/legal/beyu-family-governance/04-family-policies/B20_FAMILY_PHILANTHROPY_POLICY.docx` |
| 47 | B21 | Family Emergency and Incapacity Governance Policy | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 (adoption) | `docs/legal/beyu-family-governance/04-family-policies/B21_FAMILY_EMERGENCY_AND_INCAPACITY_GOVERNANCE_POLICY.docx` |
| 48 | B22 | Family Governance Meeting Procedures | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 (adoption) | `docs/legal/beyu-family-governance/04-family-policies/B22_FAMILY_GOVERNANCE_MEETING_PROCEDURES.docx` |
| 49 | B23 | Family Governance Dispute Resolution Agreement | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-08 (adoption) | `docs/legal/beyu-family-governance/04-family-policies/B23_FAMILY_GOVERNANCE_DISPUTE_RESOLUTION_AGREEMENT.docx` |
| 50 | C01 | Individual Family Member Wills | Individual family member (personal) | Tanzania (Mainland); Zanzibar and foreign law where the asset/person so requires | C | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-12 | `docs/legal/beyu-family-trust/05-succession-and-estate/C01_INDIVIDUAL_FAMILY_MEMBER_WILLS.docx` |
| 51 | C02 | Testamentary Guardianship Documents, where applicable | Individual family member (personal) | Tanzania (Mainland); Zanzibar and foreign law where the asset/person so requires | C | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-12 | `docs/legal/beyu-family-trust/05-succession-and-estate/C02_TESTAMENTARY_GUARDIANSHIP_DOCUMENTS_WHERE_APPLICABLE.docx` |
| 52 | C03 | Powers of Attorney, where legally available | Individual family member (personal) | Tanzania (Mainland); Zanzibar and foreign law where the asset/person so requires | C | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-12 | `docs/legal/beyu-family-trust/05-succession-and-estate/C03_POWERS_OF_ATTORNEY_WHERE_LEGALLY_AVAILABLE.docx` |
| 53 | C04 | Personal Estate Planning Declarations | Individual family member (personal) | Tanzania (Mainland); Zanzibar and foreign law where the asset/person so requires | C | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-12 | `docs/legal/beyu-family-trust/05-succession-and-estate/C04_PERSONAL_ESTATE_PLANNING_DECLARATIONS.docx` |
| 54 | C05 | Personal Asset and Liability Statements | Individual family member (personal) | Tanzania (Mainland); Zanzibar and foreign law where the asset/person so requires | C | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-12 | `docs/legal/beyu-family-trust/05-succession-and-estate/C05_PERSONAL_ASSET_AND_LIABILITY_STATEMENTS.docx` |
| 55 | C06 | Personal Succession Instructions | Individual family member (personal) | Tanzania (Mainland); Zanzibar and foreign law where the asset/person so requires | C | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-12 | `docs/legal/beyu-family-trust/05-succession-and-estate/C06_PERSONAL_SUCCESSION_INSTRUCTIONS.docx` |
| 56 | C07 | Incapacity and Emergency Representation Documents | Individual family member (personal) | Tanzania (Mainland); Zanzibar and foreign law where the asset/person so requires | C | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-12 | `docs/legal/beyu-family-trust/05-succession-and-estate/C07_INCAPACITY_AND_EMERGENCY_REPRESENTATION_DOCUMENTS.docx` |
| 57 | C08 | Estate Administration Instructions | Individual family member (personal) | Tanzania (Mainland); Zanzibar and foreign law where the asset/person so requires | C | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-12 | `docs/legal/beyu-family-trust/05-succession-and-estate/C08_ESTATE_ADMINISTRATION_INSTRUCTIONS.docx` |
| 58 | C09 | Business Succession Agreements | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-12 | `docs/legal/beyu-family-trust/05-succession-and-estate/C09_BUSINESS_SUCCESSION_AGREEMENTS.docx` |
| 59 | C10 | Family Inheritance Planning Agreements | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-12 | `docs/legal/beyu-family-trust/05-succession-and-estate/C10_FAMILY_INHERITANCE_PLANNING_AGREEMENTS.docx` |
| 60 | D01 | Master Trust Asset Register | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 1 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-11 | `docs/legal/beyu-family-trust/04-assets-and-ownership/BEYU_TRUST_ASSET_AND_OWNERSHIP_REGISTER.xlsx` |
| 61 | D02 | Trust Asset Ownership Verification Register | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-11 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D02_TRUST_ASSET_OWNERSHIP_VERIFICATION_REGISTER.xlsx` |
| 62 | D03 | Trust Asset Valuation Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-11 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D03_TRUST_ASSET_VALUATION_POLICY.docx` |
| 63 | D04 | Trust Investment Policy Statement | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D04_TRUST_INVESTMENT_POLICY_STATEMENT.docx` |
| 64 | D05 | Trust Investment Mandates | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-05, F-11 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D05_TRUST_INVESTMENT_MANDATES.docx` |
| 65 | D06 | Trust Investment Management Agreements | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-05, F-11 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D06_TRUST_INVESTMENT_MANAGEMENT_AGREEMENTS.docx` |
| 66 | D07 | Trust Custody Agreements | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-05, F-11 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D07_TRUST_CUSTODY_AGREEMENTS.docx` |
| 67 | D08 | Trust Property Management Agreements | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-05, F-11 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D08_TRUST_PROPERTY_MANAGEMENT_AGREEMENTS.docx` |
| 68 | D09 | Real Estate Title and Ownership Documents | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-08 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D09_REAL_ESTATE_TITLE_AND_OWNERSHIP_DOCUMENTS.docx` |
| 69 | D10 | Land and Property Transfer Instruments | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-08 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D10_LAND_AND_PROPERTY_TRANSFER_INSTRUMENTS.docx` |
| 70 | D11 | Share Transfer Agreements | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-05, F-11 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D11_SHARE_TRANSFER_AGREEMENTS.docx` |
| 71 | D12 | Share Certificates | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-05, F-11 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D12_SHARE_CERTIFICATES.docx` |
| 72 | D13 | Securities Ownership Register | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-11 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D13_SECURITIES_OWNERSHIP_REGISTER.xlsx` |
| 73 | D14 | Intellectual Property Assignment Agreements | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-05, F-11 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D14_INTELLECTUAL_PROPERTY_ASSIGNMENT_AGREEMENTS.docx` |
| 74 | D15 | Intellectual Property Licensing Agreements | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-05, F-11 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D15_INTELLECTUAL_PROPERTY_LICENSING_AGREEMENTS.docx` |
| 75 | D16 | Insurance Policies and Certificates | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | G | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-05, F-11 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D16_INSURANCE_POLICIES_AND_CERTIFICATES.docx` |
| 76 | D17 | Asset Encumbrance and Security Register | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-11 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D17_ASSET_ENCUMBRANCE_AND_SECURITY_REGISTER.xlsx` |
| 77 | D18 | Related-Party Transaction Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-11 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D18_RELATEDPARTY_TRANSACTION_POLICY.docx` |
| 78 | D19 | Trust Asset Disposal Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-11 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D19_TRUST_ASSET_DISPOSAL_POLICY.docx` |
| 79 | D20 | Trust Asset Acquisition Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-11 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D20_TRUST_ASSET_ACQUISITION_POLICY.docx` |
| 80 | D21 | Trust Asset Protection and Risk Management Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-11 | `docs/legal/beyu-family-trust/04-assets-and-ownership/D21_TRUST_ASSET_PROTECTION_AND_RISK_MANAGEMENT_POLICY.docx` |
| 81 | E01 | BEYU Holding Company Memorandum and Articles of Association | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | B | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-07, Q-T-14 | `docs/legal/beyu-holding-company/01-corporate-formation/E01_BEYU_HOLDING_COMPANY_MEMORANDUM_AND_ARTICLES_OF_ASSOCIATION.docx` |
| 82 | E02 | BEYU Holding Company Shareholders' Agreement | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/02-shareholding/E02_BEYU_HOLDING_COMPANY_SHAREHOLDERS_AGREEMENT.docx` |
| 83 | E03 | Share Subscription Agreements | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/02-shareholding/E03_SHARE_SUBSCRIPTION_AGREEMENTS.docx` |
| 84 | E04 | Share Transfer Agreements | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/02-shareholding/E04_SHARE_TRANSFER_AGREEMENTS.docx` |
| 85 | E05 | Shareholders' Register | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/02-shareholding/E05_SHAREHOLDERS_REGISTER.xlsx` |
| 86 | E06 | Shareholders' Reserved Matters Agreement | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-06 | `docs/legal/beyu-holding-company/02-shareholding/E06_SHAREHOLDERS_RESERVED_MATTERS_AGREEMENT.docx` |
| 87 | E07 | Corporate Governance Code | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/03-board-governance/E07_CORPORATE_GOVERNANCE_CODE.docx` |
| 88 | E08 | Board of Directors Charter | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/03-board-governance/E08_BOARD_OF_DIRECTORS_CHARTER.docx` |
| 89 | E09 | Board Committee Terms of Reference | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/03-board-governance/E09_BOARD_COMMITTEE_TERMS_OF_REFERENCE.docx` |
| 90 | E10 | Director Appointment Agreements | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/03-board-governance/E10_DIRECTOR_APPOINTMENT_AGREEMENTS.docx` |
| 91 | E11 | Director Service Agreements | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/03-board-governance/E11_DIRECTOR_SERVICE_AGREEMENTS.docx` |
| 92 | E12 | Director Conflict of Interest Declarations | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/03-board-governance/E12_DIRECTOR_CONFLICT_OF_INTEREST_DECLARATIONS.docx` |
| 93 | E13 | Corporate Ethics and Conduct Policy | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/03-board-governance/E13_CORPORATE_ETHICS_AND_CONDUCT_POLICY.docx` |
| 94 | E14 | Corporate Dividend Policy | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/03-board-governance/E14_CORPORATE_DIVIDEND_POLICY.docx` |
| 95 | E15 | Capital Allocation Policy | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/03-board-governance/E15_CAPITAL_ALLOCATION_POLICY.docx` |
| 96 | E16 | Intercompany Loan Agreements | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/04-intercompany-agreements/E16_INTERCOMPANY_LOAN_AGREEMENTS.docx` |
| 97 | E17 | Intercompany Service Agreements | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/04-intercompany-agreements/E17_INTERCOMPANY_SERVICE_AGREEMENTS.docx` |
| 98 | E18 | Intercompany Management Agreements | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/04-intercompany-agreements/E18_INTERCOMPANY_MANAGEMENT_AGREEMENTS.docx` |
| 99 | E19 | Related-Party Transaction Agreements | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/04-intercompany-agreements/E19_RELATEDPARTY_TRANSACTION_AGREEMENTS.docx` |
| 100 | E20 | Corporate Guarantee and Security Approval Policy | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/04-intercompany-agreements/E20_CORPORATE_GUARANTEE_AND_SECURITY_APPROVAL_POLICY.docx` |
| 101 | E21 | Country Holding Company Governance Framework | BEYU Holding Company / corporate tier | Per country (Mainland Tanzania and Zanzibar treated separately) | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/03-board-governance/E21_COUNTRY_HOLDING_COMPANY_GOVERNANCE_FRAMEWORK.docx` |
| 102 | E22 | Sector Operating Company Governance Framework | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/03-board-governance/E22_SECTOR_OPERATING_COMPANY_GOVERNANCE_FRAMEWORK.docx` |
| 103 | E23 | Corporate Succession Policy | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/03-board-governance/E23_CORPORATE_SUCCESSION_POLICY.docx` |
| 104 | E24 | Corporate Records and Statutory Register Policy | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-06, F-07 | `docs/legal/beyu-holding-company/03-board-governance/E24_CORPORATE_RECORDS_AND_STATUTORY_REGISTER_POLICY.docx` |
| 105 | F01 | BEYU Family Office Establishment Instrument | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04 | `docs/legal/beyu-family-office/01-establishment/F01_BEYU_FAMILY_OFFICE_ESTABLISHMENT_INSTRUMENT.docx` |
| 106 | F02 | BEYU Family Office Constitution | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04 | `docs/legal/beyu-family-office/01-establishment/BEYU_FAMILY_OFFICE_CONSTITUTION.docx` |
| 107 | F03 | BEYU Family Office Operations Manual | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/01-establishment/BEYU_FAMILY_OFFICE_OPERATIONS_MANUAL.docx` |
| 108 | F04 | Family Office Governance Charter | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/02-governance/F04_FAMILY_OFFICE_GOVERNANCE_CHARTER.docx` |
| 109 | F05 | Family Office Service Agreement | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-04 | `docs/legal/beyu-family-office/02-governance/F05_FAMILY_OFFICE_SERVICE_AGREEMENT.docx` |
| 110 | F06 | Family Office Delegation of Authority Agreement | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04 | `docs/legal/beyu-family-office/04-delegation/F06_FAMILY_OFFICE_DELEGATION_OF_AUTHORITY_AGREEMENT.docx` |
| 111 | F07 | Family Office Service Catalogue | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/03-operations/BEYU_FAMILY_OFFICE_SERVICE_CATALOGUE.xlsx` |
| 112 | F08 | Family Office Organizational Structure | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/03-operations/F08_FAMILY_OFFICE_ORGANIZATIONAL_STRUCTURE.docx` |
| 113 | F09 | Family Office Departmental Terms of Reference | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/03-operations/F09_FAMILY_OFFICE_DEPARTMENTAL_TERMS_OF_REFERENCE.docx` |
| 114 | F10 | Family Office Staff Employment Agreements | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-16 | `docs/legal/beyu-family-office/03-operations/F10_FAMILY_OFFICE_STAFF_EMPLOYMENT_AGREEMENTS.docx` |
| 115 | F11 | Family Office Staff Code of Conduct | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/03-operations/F11_FAMILY_OFFICE_STAFF_CODE_OF_CONDUCT.docx` |
| 116 | F12 | Family Office Non-Disclosure Agreements | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/03-operations/F12_FAMILY_OFFICE_NONDISCLOSURE_AGREEMENTS.docx` |
| 117 | F13 | Family Office Adviser Engagement Agreements | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/03-operations/F13_FAMILY_OFFICE_ADVISER_ENGAGEMENT_AGREEMENTS.docx` |
| 118 | F14 | Family Office Banking and Payment Mandates | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/03-operations/F14_FAMILY_OFFICE_BANKING_AND_PAYMENT_MANDATES.docx` |
| 119 | F15 | Family Office Procurement Policy | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/05-departmental-policies/F15_FAMILY_OFFICE_PROCUREMENT_POLICY.docx` |
| 120 | F16 | Family Office Expense Management Policy | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/05-departmental-policies/F16_FAMILY_OFFICE_EXPENSE_MANAGEMENT_POLICY.docx` |
| 121 | F17 | Family Office Investment Administration Policy | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/05-departmental-policies/F17_FAMILY_OFFICE_INVESTMENT_ADMINISTRATION_POLICY.docx` |
| 122 | F18 | Family Office Wealth Management and Planning Policy | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/05-departmental-policies/F18_FAMILY_OFFICE_WEALTH_MANAGEMENT_AND_PLANNING_POLICY.docx` |
| 123 | F19 | Family Office Business Development Policy | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/05-departmental-policies/F19_FAMILY_OFFICE_BUSINESS_DEVELOPMENT_POLICY.docx` |
| 124 | F20 | Family Office Lifestyle Management Policy | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/05-departmental-policies/F20_FAMILY_OFFICE_LIFESTYLE_MANAGEMENT_POLICY.docx` |
| 125 | F21 | Family Office Philanthropy Coordination Policy | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/05-departmental-policies/F21_FAMILY_OFFICE_PHILANTHROPY_COORDINATION_POLICY.docx` |
| 126 | F22 | Family Office Complaints and Grievance Policy | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/05-departmental-policies/F22_FAMILY_OFFICE_COMPLAINTS_AND_GRIEVANCE_POLICY.docx` |
| 127 | F23 | Family Office Professional Indemnity Insurance Documents | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | G | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/05-departmental-policies/F23_FAMILY_OFFICE_PROFESSIONAL_INDEMNITY_INSURANCE_DOCUMENTS.docx` |
| 128 | F24 | Family Office Vendor and Service Provider Agreements | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/05-departmental-policies/F24_FAMILY_OFFICE_VENDOR_AND_SERVICE_PROVIDER_AGREEMENTS.docx` |
| 129 | F25 | Family Office Property Management Mandates | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/05-departmental-policies/F25_FAMILY_OFFICE_PROPERTY_MANAGEMENT_MANDATES.docx` |
| 130 | F26 | Family Office Reporting and Performance Framework | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04, F-12 | `docs/legal/beyu-family-office/05-departmental-policies/F26_FAMILY_OFFICE_REPORTING_AND_PERFORMANCE_FRAMEWORK.docx` |
| 131 | G01 | Trust Financial Management Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-12 | `docs/legal/financial-tax-and-accounting/G01_TRUST_FINANCIAL_MANAGEMENT_POLICY.docx` |
| 132 | G02 | Trust Accounting Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-12 | `docs/legal/financial-tax-and-accounting/G02_TRUST_ACCOUNTING_POLICY.docx` |
| 133 | G03 | Trust Chart of Accounts | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-12 | `docs/legal/financial-tax-and-accounting/G03_TRUST_CHART_OF_ACCOUNTS.docx` |
| 134 | G04 | Trust Accounting Procedures Manual | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-12 | `docs/legal/financial-tax-and-accounting/G04_TRUST_ACCOUNTING_PROCEDURES_MANUAL.docx` |
| 135 | G05 | Annual Trust Budget | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-05 | `docs/legal/financial-tax-and-accounting/G05_ANNUAL_TRUST_BUDGET.docx` |
| 136 | G06 | Trust Financial Approval Matrix | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05 | `docs/legal/financial-tax-and-accounting/BEYU_FINANCIAL_AUTHORITY_AND_APPROVAL_MATRIX.xlsx` |
| 137 | G07 | Trust Treasury Management Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-12 | `docs/legal/financial-tax-and-accounting/G07_TRUST_TREASURY_MANAGEMENT_POLICY.docx` |
| 138 | G08 | Trust Banking and Cash Management Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-12 | `docs/legal/financial-tax-and-accounting/G08_TRUST_BANKING_AND_CASH_MANAGEMENT_POLICY.docx` |
| 139 | G09 | Payment Authorization Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-12 | `docs/legal/financial-tax-and-accounting/G09_PAYMENT_AUTHORIZATION_POLICY.docx` |
| 140 | G10 | Investment Accounting Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-12 | `docs/legal/financial-tax-and-accounting/G10_INVESTMENT_ACCOUNTING_POLICY.docx` |
| 141 | G11 | Distribution Accounting Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-12 | `docs/legal/financial-tax-and-accounting/G11_DISTRIBUTION_ACCOUNTING_POLICY.docx` |
| 142 | G12 | Financial Reporting Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-12 | `docs/legal/financial-tax-and-accounting/G12_FINANCIAL_REPORTING_POLICY.docx` |
| 143 | G13 | External Audit Engagement Agreement | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-05, F-12 | `docs/legal/financial-tax-and-accounting/G13_EXTERNAL_AUDIT_ENGAGEMENT_AGREEMENT.docx` |
| 144 | G14 | Internal Audit Charter | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-12 | `docs/legal/financial-tax-and-accounting/G14_INTERNAL_AUDIT_CHARTER.docx` |
| 145 | G15 | Tax Compliance Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-05 | `docs/legal/financial-tax-and-accounting/G15_TAX_COMPLIANCE_POLICY.docx` |
| 146 | G16 | Tax Registration and Identification File | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | B | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | F-05, F-12 | `docs/legal/financial-tax-and-accounting/G16_TAX_REGISTRATION_AND_IDENTIFICATION_FILE.docx` |
| 147 | G17 | Tax Returns and Supporting Schedules | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | B | 2 | DOCX+PDF (deferral notice) | DEFERRED WITH REASON | AWAITING COUNSEL REVIEW | Q-T-05 | `docs/legal/financial-tax-and-accounting/G17_TAX_RETURNS_AND_SUPPORTING_SCHEDULES.docx` |
| 148 | G18 | Tax Residency Assessment Documents | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | G | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-05 | `docs/legal/financial-tax-and-accounting/G18_TAX_RESIDENCY_ASSESSMENT_DOCUMENTS.docx` |
| 149 | G19 | Transfer Pricing Policy, where applicable | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | G | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-05 | `docs/legal/financial-tax-and-accounting/G19_TRANSFER_PRICING_POLICY_WHERE_APPLICABLE.docx` |
| 150 | G20 | Intercompany Reconciliation Policy | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-12 | `docs/legal/financial-tax-and-accounting/G20_INTERCOMPANY_RECONCILIATION_POLICY.docx` |
| 151 | G21 | Consolidated Financial Reporting Policy | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-12 | `docs/legal/financial-tax-and-accounting/G21_CONSOLIDATED_FINANCIAL_REPORTING_POLICY.docx` |
| 152 | G22 | Financial Fraud Prevention Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-12 | `docs/legal/financial-tax-and-accounting/G22_FINANCIAL_FRAUD_PREVENTION_POLICY.docx` |
| 153 | G23 | Financial Risk Management Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-12 | `docs/legal/financial-tax-and-accounting/G23_FINANCIAL_RISK_MANAGEMENT_POLICY.docx` |
| 154 | G24 | Procurement and Expenditure Control Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-12 | `docs/legal/financial-tax-and-accounting/G24_PROCUREMENT_AND_EXPENDITURE_CONTROL_POLICY.docx` |
| 155 | G25 | Financial Records Retention Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-05, F-12 | `docs/legal/financial-tax-and-accounting/G25_FINANCIAL_RECORDS_RETENTION_POLICY.docx` |
| 156 | H01 | Legal and Regulatory Compliance Policy | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/compliance-and-regulatory/H01_LEGAL_AND_REGULATORY_COMPLIANCE_POLICY.docx` |
| 157 | H02 | Legal Obligations Register | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-07 | `docs/legal/compliance-and-regulatory/BEYU_LEGAL_OBLIGATIONS_AND_COMPLIANCE_MATRIX.xlsx` |
| 158 | H03 | Regulatory Compliance Calendar | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/compliance-and-regulatory/BEYU_REGULATORY_COMPLIANCE_CALENDAR.xlsx` |
| 159 | H04 | Corporate and Trust Document Register | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | consolidated (no separate file) | CONSOLIDATED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/master-registers/BEYU_MASTER_LEGAL_DOCUMENT_REGISTER.xlsx` |
| 160 | H05 | Know Your Customer Documentation | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | B | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/compliance-and-regulatory/H05_KNOW_YOUR_CUSTOMER_DOCUMENTATION.docx` |
| 161 | H06 | Beneficial Ownership Disclosure Documents, where applicable | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | B | 1 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-07, Q-T-14 | `docs/legal/compliance-and-regulatory/H06_BENEFICIAL_OWNERSHIP_DISCLOSURE_DOCUMENTS_WHERE_APPLICABLE.docx` |
| 162 | H07 | Anti-Money Laundering and Counter-Terrorist Financing Policy, where applicable | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | G | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06 | `docs/legal/compliance-and-regulatory/H07_ANTIMONEY_LAUNDERING_AND_COUNTERTERRORIST_FINANCING_POLICY_WHERE_APPLI.docx` |
| 163 | H08 | Sanctions Screening Policy | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/compliance-and-regulatory/H08_SANCTIONS_SCREENING_POLICY.docx` |
| 164 | H09 | Anti-Bribery and Anti-Corruption Policy | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/compliance-and-regulatory/H09_ANTIBRIBERY_AND_ANTICORRUPTION_POLICY.docx` |
| 165 | H10 | Whistleblowing Policy | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/compliance-and-regulatory/H10_WHISTLEBLOWING_POLICY.docx` |
| 166 | H11 | Investigation and Disciplinary Procedures | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/compliance-and-regulatory/H11_INVESTIGATION_AND_DISCIPLINARY_PROCEDURES.docx` |
| 167 | H12 | Data Protection and Privacy Policy | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | A | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-11 | `docs/legal/privacy-and-cybersecurity/H12_DATA_PROTECTION_AND_PRIVACY_POLICY.docx` |
| 168 | H13 | Data Processing Agreements | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/privacy-and-cybersecurity/H13_DATA_PROCESSING_AGREEMENTS.docx` |
| 169 | H14 | Personal Data Consent and Authorization Forms | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/privacy-and-cybersecurity/H14_PERSONAL_DATA_CONSENT_AND_AUTHORIZATION_FORMS.docx` |
| 170 | H15 | Data Retention and Disposal Policy | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/privacy-and-cybersecurity/H15_DATA_RETENTION_AND_DISPOSAL_POLICY.docx` |
| 171 | H16 | Data Breach Response Plan | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/privacy-and-cybersecurity/H16_DATA_BREACH_RESPONSE_PLAN.docx` |
| 172 | H17 | Cybersecurity Policy | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/privacy-and-cybersecurity/H17_CYBERSECURITY_POLICY.docx` |
| 173 | H18 | Information Security Policy | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/privacy-and-cybersecurity/H18_INFORMATION_SECURITY_POLICY.docx` |
| 174 | H19 | Information Classification Policy | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/privacy-and-cybersecurity/H19_INFORMATION_CLASSIFICATION_POLICY.docx` |
| 175 | H20 | Confidentiality and Records Management Policy | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/compliance-and-regulatory/H20_CONFIDENTIALITY_AND_RECORDS_MANAGEMENT_POLICY.docx` |
| 176 | H21 | Cross-Border Data Transfer Agreements, where applicable | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | G | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-11 | `docs/legal/privacy-and-cybersecurity/H21_CROSSBORDER_DATA_TRANSFER_AGREEMENTS_WHERE_APPLICABLE.docx` |
| 177 | H22 | Digital Signature and Electronic Records Policy | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/privacy-and-cybersecurity/H22_DIGITAL_SIGNATURE_AND_ELECTRONIC_RECORDS_POLICY.docx` |
| 178 | H23 | Access Control and Information Authorization Policy | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/privacy-and-cybersecurity/H23_ACCESS_CONTROL_AND_INFORMATION_AUTHORIZATION_POLICY.docx` |
| 179 | H24 | Business Continuity Plan | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/emergency-and-continuity/H24_BUSINESS_CONTINUITY_PLAN.docx` |
| 180 | H25 | Disaster Recovery Plan | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/emergency-and-continuity/H25_DISASTER_RECOVERY_PLAN.docx` |
| 181 | H26 | Risk Management Policy | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/compliance-and-regulatory/H26_RISK_MANAGEMENT_POLICY.docx` |
| 182 | H27 | Insurance and Claims Management Policy | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-06, Q-T-11, Q-T-14 | `docs/legal/compliance-and-regulatory/H27_INSURANCE_AND_CLAIMS_MANAGEMENT_POLICY.docx` |
| 183 | I01 | NOELIA AI Governance Policy | NOELIA / HIVE (capability, not a legal person) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04 | `docs/legal/noelia-and-hive-governance/I01_NOELIA_AI_GOVERNANCE_POLICY.docx` |
| 184 | I02 | NOELIA Human Oversight and Approval Policy | NOELIA / HIVE (capability, not a legal person) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04 | `docs/legal/noelia-and-hive-governance/I02_NOELIA_HUMAN_OVERSIGHT_AND_APPROVAL_POLICY.docx` |
| 185 | I03 | NOELIA Data Access and Confidentiality Policy | NOELIA / HIVE (capability, not a legal person) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04 | `docs/legal/noelia-and-hive-governance/I03_NOELIA_DATA_ACCESS_AND_CONFIDENTIALITY_POLICY.docx` |
| 186 | I04 | NOELIA Delegated Capability Register | NOELIA / HIVE (capability, not a legal person) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04 | `docs/legal/noelia-and-hive-governance/I04_NOELIA_DELEGATED_CAPABILITY_REGISTER.xlsx` |
| 187 | I05 | NOELIA Audit and Activity Logging Policy | NOELIA / HIVE (capability, not a legal person) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04 | `docs/legal/noelia-and-hive-governance/I05_NOELIA_AUDIT_AND_ACTIVITY_LOGGING_POLICY.docx` |
| 188 | I06 | HIVE Agent Governance and Control Policy | NOELIA / HIVE (capability, not a legal person) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04 | `docs/legal/noelia-and-hive-governance/I06_HIVE_AGENT_GOVERNANCE_AND_CONTROL_POLICY.docx` |
| 189 | I07 | AI Risk Assessment Register | NOELIA / HIVE (capability, not a legal person) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04 | `docs/legal/noelia-and-hive-governance/I07_AI_RISK_ASSESSMENT_REGISTER.xlsx` |
| 190 | I08 | Automated Decision-Making Policy | NOELIA / HIVE (capability, not a legal person) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04 | `docs/legal/noelia-and-hive-governance/I08_AUTOMATED_DECISIONMAKING_POLICY.docx` |
| 191 | I09 | Digital Records Integrity Policy | NOELIA / HIVE (capability, not a legal person) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04 | `docs/legal/noelia-and-hive-governance/I09_DIGITAL_RECORDS_INTEGRITY_POLICY.docx` |
| 192 | I10 | Human Authorization and Escalation Matrix | NOELIA / HIVE (capability, not a legal person) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04 | `docs/legal/noelia-and-hive-governance/I10_HUMAN_AUTHORIZATION_AND_ESCALATION_MATRIX.xlsx` |
| 193 | I11 | AI Incident and Error Reporting Procedure | NOELIA / HIVE (capability, not a legal person) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04 | `docs/legal/noelia-and-hive-governance/I11_AI_INCIDENT_AND_ERROR_REPORTING_PROCEDURE.docx` |
| 194 | I12 | AI Model and Provider Risk Assessment Policy | NOELIA / HIVE (capability, not a legal person) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-04 | `docs/legal/noelia-and-hive-governance/I12_AI_MODEL_AND_PROVIDER_RISK_ASSESSMENT_POLICY.docx` |
| 195 | J01 | International Investment Policy | BEYU Family Trust | Cross-border — per jurisdiction (see document) | E | 5 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-05 | `docs/legal/international-and-cross-border/J01_INTERNATIONAL_INVESTMENT_POLICY.docx` |
| 196 | J02 | Cross-Border Asset Ownership Agreements | BEYU Family Trust | Cross-border — per jurisdiction (see document) | C | 5 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-05 (situs) | `docs/legal/international-and-cross-border/J02_CROSSBORDER_ASSET_OWNERSHIP_AGREEMENTS.docx` |
| 197 | J03 | Foreign Subsidiary Shareholders' Agreements | BEYU Holding Company / corporate tier | Cross-border — per jurisdiction (see document) | C | 6 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-05 (situs) | `docs/legal/international-and-cross-border/J03_FOREIGN_SUBSIDIARY_SHAREHOLDERS_AGREEMENTS.docx` |
| 198 | J04 | International Investment Management Agreements | BEYU Family Trust | Cross-border — per jurisdiction (see document) | C | 6 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-05 (situs) | `docs/legal/international-and-cross-border/J04_INTERNATIONAL_INVESTMENT_MANAGEMENT_AGREEMENTS.docx` |
| 199 | J05 | International Banking and Custody Agreements | BEYU Family Trust | Cross-border — per jurisdiction (see document) | C | 6 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-05 (situs) | `docs/legal/international-and-cross-border/J05_INTERNATIONAL_BANKING_AND_CUSTODY_AGREEMENTS.docx` |
| 200 | J06 | International Tax Compliance Framework | Multiple BEYU institutions | Cross-border — per jurisdiction (see document) | G | 5 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-05 (situs) | `docs/legal/international-and-cross-border/J06_INTERNATIONAL_TAX_COMPLIANCE_FRAMEWORK.docx` |
| 201 | J07 | Double Taxation Treaty Assessment Documents | Multiple BEYU institutions | Cross-border — per jurisdiction (see document) | G | 6 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-05 | `docs/legal/international-and-cross-border/J07_DOUBLE_TAXATION_TREATY_ASSESSMENT_DOCUMENTS.docx` |
| 202 | J08 | Foreign Property Ownership Documents | BEYU Family Trust | Cross-border — per jurisdiction (see document) | C | 6 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-05 (situs) | `docs/legal/international-and-cross-border/J08_FOREIGN_PROPERTY_OWNERSHIP_DOCUMENTS.docx` |
| 203 | J09 | International Intellectual Property Agreements | BEYU Family Trust | Cross-border — per jurisdiction (see document) | C | 7 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-05 (situs) | `docs/legal/international-and-cross-border/J09_INTERNATIONAL_INTELLECTUAL_PROPERTY_AGREEMENTS.docx` |
| 204 | J10 | Foreign Exchange Risk Management Policy | Multiple BEYU institutions | Cross-border — per jurisdiction (see document) | F | 5 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-05 (situs) | `docs/legal/international-and-cross-border/J10_FOREIGN_EXCHANGE_RISK_MANAGEMENT_POLICY.docx` |
| 205 | J11 | Cross-Border Data Processing Agreements | Multiple BEYU institutions | Cross-border — per jurisdiction (see document) | G | 6 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-05 (situs) | `docs/legal/international-and-cross-border/J11_CROSSBORDER_DATA_PROCESSING_AGREEMENTS.docx` |
| 206 | J12 | International Dispute Resolution Agreements | Multiple BEYU institutions | Cross-border — per jurisdiction (see document) | C | 6 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-05 (situs) | `docs/legal/international-and-cross-border/J12_INTERNATIONAL_DISPUTE_RESOLUTION_AGREEMENTS.docx` |
| 207 | J13 | Foreign Jurisdiction Legal Opinions | Multiple BEYU institutions | Cross-border — per jurisdiction (see document) | G | 6 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | — (trigger-based) | `docs/legal/international-and-cross-border/J13_FOREIGN_JURISDICTION_LEGAL_OPINIONS.docx` |
| 208 | J14 | Country-Specific Legal Compliance Registers | Multiple BEYU institutions | Cross-border — per jurisdiction (see document) | F | 6 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | Q-T-05 (situs) | `docs/legal/international-and-cross-border/J14_COUNTRYSPECIFIC_LEGAL_COMPLIANCE_REGISTERS.xlsx` |
| 209 | J15 | International Estate and Succession Planning Documents | Individual family member (personal) | Tanzania (Mainland); Zanzibar and foreign law where the asset/person so requires | C | 7 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | Q-T-05 (situs) | `docs/legal/international-and-cross-border/J15_INTERNATIONAL_ESTATE_AND_SUCCESSION_PLANNING_DOCUMENTS.docx` |
| 210 | K01 | Founder Incapacity and Continuity Plan | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-10 | `docs/legal/emergency-and-continuity/K01_FOUNDER_INCAPACITY_AND_CONTINUITY_PLAN.docx` |
| 211 | K02 | Trustee Emergency Succession Plan | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-10 | `docs/legal/emergency-and-continuity/K02_TRUSTEE_EMERGENCY_SUCCESSION_PLAN.docx` |
| 212 | K03 | Trustee Removal and Replacement Procedure | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-10 | `docs/legal/emergency-and-continuity/K03_TRUSTEE_REMOVAL_AND_REPLACEMENT_PROCEDURE.docx` |
| 213 | K04 | Family Office Emergency Governance Protocol | BEYU Family Office | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-10 | `docs/legal/emergency-and-continuity/K04_FAMILY_OFFICE_EMERGENCY_GOVERNANCE_PROTOCOL.docx` |
| 214 | K05 | Family Crisis Management Plan | BEYU Family (family governance bodies) | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-10 | `docs/legal/emergency-and-continuity/K05_FAMILY_CRISIS_MANAGEMENT_PLAN.docx` |
| 215 | K06 | Beneficiary Emergency Assistance Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-10 | `docs/legal/emergency-and-continuity/K06_BENEFICIARY_EMERGENCY_ASSISTANCE_POLICY.docx` |
| 216 | K07 | Institutional Key-Person Risk Policy | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-10 | `docs/legal/emergency-and-continuity/K07_INSTITUTIONAL_KEYPERSON_RISK_POLICY.docx` |
| 217 | K08 | Trust Records Recovery Plan | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-10 | `docs/legal/emergency-and-continuity/K08_TRUST_RECORDS_RECOVERY_PLAN.docx` |
| 218 | K09 | Institutional Security and Protection Policy | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 4 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-10 | `docs/legal/emergency-and-continuity/K09_INSTITUTIONAL_SECURITY_AND_PROTECTION_POLICY.docx` |
| 219 | K10 | Emergency Financial Authorization Policy | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-10 | `docs/legal/emergency-and-continuity/K10_EMERGENCY_FINANCIAL_AUTHORIZATION_POLICY.docx` |
| 220 | K11 | Institutional Continuity and Succession Framework | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | E | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | F-10 | `docs/legal/emergency-and-continuity/K11_INSTITUTIONAL_CONTINUITY_AND_SUCCESSION_FRAMEWORK.docx` |
| 221 | L01 | BEYU Master Legal Document Register | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 1 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | — | `docs/legal/master-registers/BEYU_MASTER_LEGAL_DOCUMENT_REGISTER.xlsx` |
| 222 | L02 | BEYU Legal Obligations and Compliance Matrix | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | consolidated (no separate file) | CONSOLIDATED | AWAITING COUNSEL REVIEW | — | `docs/legal/compliance-and-regulatory/BEYU_LEGAL_OBLIGATIONS_AND_COMPLIANCE_MATRIX.xlsx` |
| 223 | L03 | BEYU Legal Entity Document Ownership Matrix | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | — | `docs/legal/master-registers/BEYU_LEGAL_ENTITY_DOCUMENT_OWNERSHIP_MATRIX.xlsx` |
| 224 | L04 | BEYU Legal Document Dependency Matrix | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | — | `docs/legal/master-registers/BEYU_LEGAL_DOCUMENT_DEPENDENCY_MATRIX.xlsx` |
| 225 | L05 | BEYU Document Priority and Implementation Roadmap | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | — | `docs/legal/master-registers/BEYU_DOCUMENT_PRIORITY_AND_IMPLEMENTATION_ROADMAP.xlsx` |
| 226 | L06 | BEYU Legal Risk and Gaps Register | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | — | `docs/legal/master-registers/BEYU_LEGAL_RISK_AND_GAPS_REGISTER.xlsx` |
| 227 | L07 | BEYU Document Approval and Execution Register | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | — | `docs/legal/master-registers/BEYU_DOCUMENT_APPROVAL_AND_EXECUTION_REGISTER.xlsx` |
| 228 | L08 | BEYU Trust Asset and Ownership Register | BEYU Family Trust | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 1 | consolidated (no separate file) | CONSOLIDATED | AWAITING COUNSEL REVIEW | — | `docs/legal/beyu-family-trust/04-assets-and-ownership/BEYU_TRUST_ASSET_AND_OWNERSHIP_REGISTER.xlsx` |
| 229 | L09 | BEYU Trustee and Director Appointment Register | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | — | `docs/legal/master-registers/BEYU_TRUSTEE_AND_DIRECTOR_APPOINTMENT_REGISTER.xlsx` |
| 230 | L10 | BEYU Contract and Agreement Register | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | — | `docs/legal/master-registers/BEYU_CONTRACT_AND_AGREEMENT_REGISTER.xlsx` |
| 231 | L11 | BEYU Regulatory Filing and Renewal Register | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | — | `docs/legal/master-registers/BEYU_REGULATORY_FILING_AND_RENEWAL_REGISTER.xlsx` |
| 232 | L12 | BEYU Legal Review and Amendment Register | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | — | `docs/legal/master-registers/BEYU_LEGAL_REVIEW_AND_AMENDMENT_REGISTER.xlsx` |
| 233 | L13 | BEYU Document Version Control Register | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | — | `docs/legal/master-registers/BEYU_DOCUMENT_VERSION_CONTROL_REGISTER.xlsx` |
| 234 | L14 | BEYU Professional Adviser and Legal Opinion Register | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | — | `docs/legal/master-registers/BEYU_PROFESSIONAL_ADVISER_AND_LEGAL_OPINION_REGISTER.xlsx` |
| 235 | M01 | Capital Contribution Agreement | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | — | `docs/legal/founders-and-equity/M01_CAPITAL_CONTRIBUTION_AGREEMENT.docx` |
| 236 | M02 | LLC Loan Agreement | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | — | `docs/legal/beyu-holding-company/04-intercompany-agreements/M02_LLC_LOAN_AGREEMENT.docx` |
| 237 | M03 | Founders Agreement | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 1 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | — | `docs/legal/founders-and-equity/M03_FOUNDERS_AGREEMENT.docx` |
| 238 | M04 | Incorporation Documents Package (Jurisdiction Checklist) | BEYU Holding Company / corporate tier | Per country (Mainland Tanzania and Zanzibar treated separately) | B | 1 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | — | `docs/legal/beyu-holding-company/01-corporate-formation/M04_INCORPORATION_DOCUMENTS_PACKAGE_JURISDICTION_CHECKLIST.docx` |
| 239 | M05 | Co-founder Exit Clause and Framework | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | — | `docs/legal/founders-and-equity/M05_COFOUNDER_EXIT_CLAUSE_AND_FRAMEWORK.docx` |
| 240 | M06 | Shareholders' Agreement | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 1 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | — | `docs/legal/founders-and-equity/M06_SHAREHOLDERS_AGREEMENT.docx` |
| 241 | M07 | BEYU Cap Table | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 1 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | — | `docs/legal/founders-and-equity/M07_BEYU_CAP_TABLE.xlsx` |
| 242 | M08 | Employee Share Option Plan (ESOP) | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | G | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | — | `docs/legal/founders-and-equity/M08_EMPLOYEE_SHARE_OPTION_PLAN_ESOP.docx` |
| 243 | M09 | Non-Disclosure Agreement (Mutual and One-Way) | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | — | `docs/legal/intellectual-property/M09_NONDISCLOSURE_AGREEMENT_MUTUAL_AND_ONEWAY.docx` |
| 244 | M10 | Non-Compete and Restrictive Covenants | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | — | `docs/legal/employment-and-people/M10_NONCOMPETE_AND_RESTRICTIVE_COVENANTS.docx` |
| 245 | M11 | Intellectual Property Assignment Agreement | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | D | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | — | `docs/legal/intellectual-property/M11_INTELLECTUAL_PROPERTY_ASSIGNMENT_AGREEMENT.docx` |
| 246 | M12 | Trademark and IP Protection Package | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | B | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | — | `docs/legal/intellectual-property/M12_TRADEMARK_AND_IP_PROTECTION_PACKAGE.docx` |
| 247 | M13 | Employment Contracts (Mainland Tanzania and Zanzibar) | Multiple BEYU institutions | Per country (Mainland Tanzania and Zanzibar treated separately) | C | 1 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | — | `docs/legal/employment-and-people/M13_EMPLOYMENT_CONTRACTS_MAINLAND_TANZANIA_AND_ZANZIBAR.docx` |
| 248 | M14 | Offer Letters (English and Kiswahili) | Multiple BEYU institutions | Per country (Mainland Tanzania and Zanzibar treated separately) | C | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | — | `docs/legal/employment-and-people/M14_OFFER_LETTERS_ENGLISH_AND_KISWAHILI.docx` |
| 249 | M15 | Human Resources Policies Manual | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | — | `docs/legal/employment-and-people/M15_HUMAN_RESOURCES_POLICIES_MANUAL.docx` |
| 250 | M16 | Terms of Service (Sector Schedules) | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | C | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | — | `docs/legal/website-and-digital/M16_TERMS_OF_SERVICE_SECTOR_SCHEDULES.docx` |
| 251 | M17 | Website Privacy Policy (English and Kiswahili) | Multiple BEYU institutions | Per country (Mainland Tanzania and Zanzibar treated separately) | F | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | — | `docs/legal/privacy-and-cybersecurity/M17_WEBSITE_PRIVACY_POLICY_ENGLISH_AND_KISWAHILI.docx` |
| 252 | M18 | Legal Compliance Package | Multiple BEYU institutions | Tanzania (Mainland); Zanzibar matters are non-union unless stated | F | 2 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | AWAITING COUNSEL REVIEW | — | `docs/legal/compliance-and-regulatory/M18_LEGAL_COMPLIANCE_PACKAGE.docx` |
| 253 | M19 | Investor Pitch Deck | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | G | 3 | PPTX | PPTX | AWAITING COUNSEL REVIEW | — | `docs/legal/investment-and-fundraising/M19_INVESTOR_PITCH_DECK.docx` |
| 254 | M20 | Financial Model | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | G | 3 | XLSX | DRAFTED — REVIEW REQUIRED | AWAITING COUNSEL REVIEW | — | `docs/legal/financial-tax-and-accounting/M20_FINANCIAL_MODEL.xlsx` |
| 255 | M21 | Conditional Term Sheet | BEYU Holding Company / corporate tier | Tanzania (Mainland); Zanzibar matters are non-union unless stated | G | 3 | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED (conditional) | AWAITING COUNSEL REVIEW | — | `docs/legal/investment-and-fundraising/M21_CONDITIONAL_TERM_SHEET.docx` |

**Supporting outputs (not numbered inventory items):**

| ID | Title | Format | Completion status | Evidence path |
|---|---|---|---|---|
| RES | BEYU Legal Research Memorandum | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | `docs/legal/legal-research/BEYU_LEGAL_RESEARCH_MEMORANDUM.docx` |
| DECX | Legal Information and Decision Register | XLSX | DRAFTED — REVIEW REQUIRED | `docs/legal/master-registers/BEYU_LEGAL_INFORMATION_AND_DECISION_REGISTER.xlsx` |
| DOAX | Family Office Delegation Matrix | XLSX | DRAFTED — REVIEW REQUIRED | `docs/legal/beyu-family-office/04-delegation/BEYU_FAMILY_OFFICE_DELEGATION_MATRIX.xlsx` |
| SOPX | Family Office SOP Register | XLSX | DRAFTED — REVIEW REQUIRED | `docs/legal/beyu-family-office/03-operations/BEYU_FAMILY_OFFICE_SOP_REGISTER.xlsx` |
| RSK | Institutional Risk and Control Register | XLSX | DRAFTED — REVIEW REQUIRED | `docs/legal/master-registers/BEYU_INSTITUTIONAL_RISK_AND_CONTROL_REGISTER.xlsx` |
| RDM | Legal Implementation Roadmap | XLSX | DRAFTED — REVIEW REQUIRED | `docs/legal/implementation/BEYU_LEGAL_IMPLEMENTATION_ROADMAP.xlsx` |
| QA | Document Completeness and QA Report | DOCX+PDF | DRAFTED — LEGAL REVIEW REQUIRED | `docs/legal/implementation/BEYU_DOCUMENT_COMPLETENESS_AND_QA_REPORT.docx` |
| CAPX | BEYU Cap Table and Option Register | XLSX | DRAFTED — REVIEW REQUIRED | `docs/legal/master-registers/CAPX_BEYU_CAP_TABLE_AND_OPTION_REGISTER.xlsx` |
| CCX | BEYU Capital Contribution Register | XLSX | DRAFTED — REVIEW REQUIRED | `docs/legal/master-registers/CCX_BEYU_CAPITAL_CONTRIBUTION_REGISTER.xlsx` |
| LFX | BEYU Loan and Financing Register | XLSX | DRAFTED — REVIEW REQUIRED | `docs/legal/master-registers/LFX_BEYU_LOAN_AND_FINANCING_REGISTER.xlsx` |
| IPX | BEYU Intellectual Property and Trademark Register | XLSX | DRAFTED — REVIEW REQUIRED | `docs/legal/intellectual-property/IPX_BEYU_INTELLECTUAL_PROPERTY_AND_TRADEMARK_REGISTER.xlsx` |
| HRX | BEYU Employee and HR Register | XLSX | DRAFTED — REVIEW REQUIRED | `docs/legal/employment-and-people/HRX_BEYU_EMPLOYEE_AND_HR_REGISTER.xlsx` |
| PRX | BEYU Privacy Processing Register | XLSX | DRAFTED — REVIEW REQUIRED | `docs/legal/privacy-and-cybersecurity/PRX_BEYU_PRIVACY_PROCESSING_REGISTER.xlsx` |

---

**End of FINAL REPORT.** DRAFT — SUBJECT TO LEGAL REVIEW, FOUNDER APPROVAL AND FORMAL EXECUTION

Regenerate with: `python3 scripts/legalgen/final_report.py` · Re-run QA with: `python3 scripts/legalgen/qa.py` · Rebuild all with: `python3 scripts/legalgen/build.py && python3 scripts/legalgen/build_xlsx.py`
