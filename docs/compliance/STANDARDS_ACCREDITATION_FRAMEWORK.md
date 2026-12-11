# BEYU OS — PART XVII: Healthcare Standards, NABH Accreditation & WHO Normative Frameworks

**Status:** implemented as a cross-cutting governance layer; every claim below is evidence-backed or explicitly marked NOT ASSESSED.
**Effective:** 2026-12-02
**Owner:** BEYU Governance (Compliance & Quality)
**Companion documents:** `docs/compliance/STANDARDS_ACCREDITATION_IMPLEMENTATION_REPORT.md` · `drizzle/0087_standards_accreditation_framework.sql` · `sectors/health/backend/database/migrations/047_health_standards_framework.up.sql`

---

## 1. Scope and purpose

This part extends the BEYU compliance architecture with the healthcare-specific assurance layer:

- **PART 44** — ISO standards (management-system and technical) adopted by BEYU OS.
- **PART 46** — ISO 7101:2023 healthcare organization management, and sector-relevant technical standards.
- **PART 51** — NABH (National Accreditation Board for Hospitals & Healthcare Providers, Quality Council of India) accreditation pathway.
- **PART 52** — NABH accreditation lifecycle (11 stages).
- **PART 53** — WHO normative guidance adopted through governance (never as legislation).
- **PART 55** — Standards crosswalk linking operational BEYU domains to every applicable layer.
- **PART 56** — Change monitoring for editions, transitions and amendments.
- **PART 57** — The seven HEALTH_OS quality/engagement assurance metrics (no composite score).

It does **not** restate legal force. Legal force derives only from applicable Tanzanian Mainland and
Zanzibar law, regulators, treaties and contracts. ISO certification, NABH accreditation and WHO
guidance status are recorded separately and are never conflated with legal compliance.

---

## 2. Non-negotiable layer separation

| Layer | What it is | What it is NOT |
| --- | --- | --- |
| **Tanzanian law & regulation** | Statutes, regulations, licensing and supervisory regimes (Mainland & Zanzibar). Binding when applicable. | A framework BEYU chooses to adopt. |
| **ISO standards** | Voluntary unless bound by law, regulator, contract or certification pursuit. Certification requires an accredited body. | Legal force; a substitute for TZ licensing; an internal checklist. |
| **NABH accreditation** | Voluntary Indian accreditation scheme (QCI). Hospital 6th Edition (Jan 2025): operating organisations with **>50 sanctioned inpatient beds**, whole-organisation. | Tanzanian law, licensing or registration; evidence of statutory compliance; automatic applicability. |
| **WHO normative guidance** | Evidence-informed guidance adopted through clinical governance. | Tanzanian legislation; a CAP for a statutory breach; mandatory unless domestically adopted in law/regulation. |

The framework refuses, by design:

- Representing WHO, ISO or NABH material as Tanzanian law.
- Claiming certification from internal implementation, mock audits or "alignment".
- Claiming accreditation without an independently verified NABH decision and current certificate.
- Combining the seven PART 57 metrics into any aggregate score.
- Displaying a default "compliant/met" state where no evidence exists.

---

## 3. Legal-force classification (10 source classes)

`standards_catalogue.source_class` / `standards_change_monitor` / compiled mirror `src/lib/standards/catalogue.ts`:

`STATUTORY_LAW` · `REGULATORY_REQUIREMENT` · `TREATY_OBLIGATION` · `ISO_STANDARD` ·
`NABH_ACCREDITATION` · `WHO_NORMATIVE_GUIDANCE` · `CONTRACTUAL_REQUIREMENT` ·
`INTERNAL_BEYU_POLICY` · `PROFESSIONAL_GUIDANCE` · `BEST_PRACTICE`

BIEG-FMT international-standards extension (migration 0089, metadata taxonomy
only — never a claim that any of these is law):
`IFRS_ACCOUNTING_STANDARD` · `IFRS_SME_STANDARD` · `PRINCIPLES_FRAMEWORK` ·
`GOVERNANCE_PRINCIPLES`

Legal-force classifications (binding determination): `BINDING_AS_LAW` · `BINDING_BY_REGULATOR` ·
`BINDING_BY_CONTRACT` · `BINDING_BY_LICENCE_CONDITION` · `BINDING_BY_CERTIFICATION_SCOPE` ·
`RECOMMENDED_GUIDANCE` · `VOLUNTARY_STANDARD` · `INFORMATIONAL_ONLY`.

ISO bindingness guard (`isoBindingBasis` in `src/lib/standards/guards.ts`): an ISO clause binds only when
a law, regulator, contract, licence condition or a recorded certification pursuit (scope-limited) exists —
recorded on the compliance record, independently verifiable.

---

## 4. Standards catalogue (28 rows, migration 0087 seeds)

The compiled mirror `src/lib/standards/catalogue.ts` and the SQL seed are pinned by
`tests/compliance/standards-framework.test.ts` — the two cannot silently disagree. Every row carries:
`verification_status` (VERIFIED / PARTIALLY_VERIFIED / NOT_VERIFIED), a dated verification note stating
exactly what was checked, and a source URL with `2026-12-02` access date. Unverified rows are never
presented as confirmed. **No ISO/NABH copyrighted text is reproduced anywhere.**

Verification convention:
- **VERIFIED** — rows confirmed against the official source on 2026-12-02: the four WHO entries, ISO 9001:2026 (iso.org news 2026-09-16), ISO 14001:2026 (iso.org news 2026-04-15), ISO 37301:2021 (stage 90.93 confirmed 2026-08-03, Amd 1:2024 free), ISO 7101:2023 (stage 60.60), and NABH-HOSP-6E (official 6th Edition PDF read 2026-12-02; effective 2025-01-01; >50 sanctioned inpatient beds; whole organisation; 639 OEs incl. 105 Core; ISBN 978-81-965264-9-8; certificate validity four years).
- **PARTIALLY_VERIFIED** — ISO/NABH rows confirmed via secondary reporting and/or official document previews; must be re-confirmed on iso.org / nabh.co before certification decisions.
- **NOT_VERIFIED** — plausible but unconfirmed (e.g. ISO 31000:2018, ISO 50001:2018, ISO 26000:2010, ISO 20400:2017, ISO 41001:2018, ISO 13485:2016, ISO 35001:2019).

### 4.1 ISO — management-system and technical (certifiable unless marked guidance)

| Code | Edition (as seeded) | Status |
| --- | --- | --- |
| ISO 9001:2026 | published 2026-09-16; transition to 2029-09-30 | PARTIALLY_VERIFIED |
| ISO 14001:2026 | published 2026-04-15; 2015 withdrawn | PARTIALLY_VERIFIED |
| ISO 37301:2021 + Amd 1:2024 | stage 90.93 in 2026 review | PARTIALLY_VERIFIED |
| ISO 19011:2026 | published 2026-05-27; guidance, not certifiable | PARTIALLY_VERIFIED |
| ISO/IEC 27001:2022 + Amd 1:2024 | no ISO/IEC 27001:2026 exists | PARTIALLY_VERIFIED |
| ISO 22301:2019 + Amd 1:2024 | revision in development, not published | PARTIALLY_VERIFIED |
| ISO 45001:2018 + Amd 1:2024 | DIS revision must NOT be treated as published | PARTIALLY_VERIFIED |
| ISO 55001:2024 | published 2024-07 | PARTIALLY_VERIFIED |
| ISO/IEC 42001:2023 | first edition, 60.60 | PARTIALLY_VERIFIED |
| ISO/IEC 27701:2025 | standalone PIMS, published 2025-10-14 | PARTIALLY_VERIFIED |
| ISO 22000:2018 + Amd 1:2024 | confirmed 2023 | PARTIALLY_VERIFIED |
| ISO 37001:2025 | Amd 1:2024 withdrawn; IAF MD 30 transition 2027-02-28 | PARTIALLY_VERIFIED |
| ISO 31000:2018 | guidelines, not certifiable | NOT_VERIFIED |
| ISO 26000:2010 | guidance, not certifiable | NOT_VERIFIED |
| ISO 50001:2018 | energy management | NOT_VERIFIED |
| ISO 37002:2021 | whistleblowing guidelines | NOT_VERIFIED |
| ISO 45003:2021 | psychosocial risks guidelines | NOT_VERIFIED |
| ISO 20400:2017 | sustainable procurement guidance | NOT_VERIFIED |
| ISO 41001:2018 | facility management | NOT_VERIFIED |
| ISO 7101:2023 | **healthcare organization management** | PARTIALLY_VERIFIED |
| ISO 15189:2022 | medical laboratories (where labs exist) | PARTIALLY_VERIFIED |
| ISO 13485:2016 | medical-device scope only | NOT_VERIFIED |
| ISO 35001:2019 | biorisk (where exposure exists) | NOT_VERIFIED |

### 4.2 NABH — National Accreditation Board for Hospitals & Healthcare Providers (QCI, India)

**NABH is not Tanzanian law and never substitutes for it.** It is a voluntary accreditation scheme.

Hospital Accreditation Standards, **6th Edition (January 2025)**, effective 2025-01-01, are the only
framework for new hospital applications:

- Eligibility: operating healthcare organisation with **>50 sanctioned inpatient beds**; whole-organisation.
- Structure: **10 chapters — AAC, COP, MOM, PRE, IPC, PSQ, ROM, FMS, HRM, IMS · 100 standards · 639 objective elements (105 Core, 457 Commitment, 60 Achievement, 17 Excellence)**.
- 5th Edition (651 OEs, 102 Core) closed to new applicants.
- Counts cross-confirmed 2026-12-02 by multiple independent sources; the official PDF itself was not
  was read 2026-12-02 — element text remains copyrighted and is imported only through the governed import path.
- Smaller/specialised providers: use the applicable NABH programme (entry-level/SHCO tiers and specialty
  programmes) or record NABH as NOT APPLICABLE. Confirm every programme and edition with NABH before reliance.
- Not Tanzania licensing; not a proxy for clinical outcomes by itself.

### 4.3 WHO normative guidance (guidance only)

- **WHO Global Patient Safety Action Plan 2021–2030** (ISBN 978-92-4-003270-5; WHA72.6 → WHA74 adoption) — VERIFIED.
- **WHO Global Action Plan & Monitoring Framework on IPC 2024–2030** (WHA77(9), May 2024) — VERIFIED.
- **WHO Medication Without Harm** (Bonn 2017) — VERIFIED.
- **WHO/UNICEF WASH Global Framework for Action 2024–2030** (ISBN 978-92-4-009536-6) — VERIFIED.

None of these is Tanzanian law. Adoption requires an approved governance/clinical decision, evidence,
a named deciding authority and a review date (enforced by CHECK in `health.who_framework_adoptions`).

---

## 5. NABH accreditation lifecycle (PART 52.5)

Eleven recorded stages; no software auto-advance; each stage is a human/evidence gate:

`ELIGIBILITY_ASSESSMENT → GAP_ASSESSMENT → IMPLEMENTATION → INTERNAL_AUDIT → CORRECTIVE_ACTION → MANAGEMENT_REVIEW → APPLICATION → EXTERNAL_ASSESSMENT → ACCREDITATION_DECISION → SURVEILLANCE → RENEWAL_OR_RECERTIFICATION`

Enforced in `health.nabh_assessment_events`:

- `decision = ACCREDITED` requires `certificate_reference`, `verified_by`, `verified_at`.
- Hospital 6th Edition rows require `sanctioned_beds > 50`.
- RLS tenant isolation; down migration refuses to run on populated tables.

Eligibility logic (`nabhHospitalScopeCheck`): beds unknown → UNKNOWN_ELIGIBILITY; ≤50 → the hospital
programme does NOT automatically apply; >50 → MAY apply, confirm with NABH. Either way, software never decides.

---

## 6. Crosswalk (PART 55 / PART 42.5) and change monitoring (PART 56 / PART 49)

`STANDARDS_CROSSWALK` (12 rows, compiled mirror + `standards_crosswalk` table) maps operational domains
(Quality & Safety, Clinical Governance, Pharmacy, Laboratory, Facility Safety, Information Security,
AI Governance, HR/Workforce, Procurement, Environmental, Privacy, Waste/Biosafety) to the applicable
layers with an explicit `legal_requirement` note flagging verification with Legal — **every mapping is
marked verify**, none may be read as a concluded legal determination.

`standards_change_monitor` records edition/amendment transitions (e.g. ISO 9001:2015→2026,
ISO 37001:2016→2025, ISO 27701:2019→2025, NABH 5th→6th, ISO/IEC 27001 Amd 1:2024) with
`watch_status`, `change_summary`, `transition_deadline` and verification notes. Verified against
ISO/NABH sources on 2026-12-02; unverified items re-verified on schedule.

Child employment and WASH rows are explicitly present: child-labour prohibition is a **statutory floor**
and may never be waived, downgraded or offset by a softer voluntary framework row.

---

## 7. Seven HEALTH_OS assurance metrics (PART 57) — never combined

`QS-LEGAL-COMPLIANCE` · `QS-ISO-IMPLEMENTATION` · `QS-ISO-CERTIFICATION` · `QS-NABH-READINESS` ·
`QS-NABH-STATUS` · `QS-WHO-ADOPTION` · `QS-INTERNAL-POLICY`

- Exactly seven, individually owned (`CHIEF_RISK_COMPLIANCE`, `QUALITY_MANAGER`, `HEALTH_OS_QUALITY_LEAD`,
  `CLINICAL_GOVERNANCE_COMMITTEE`).
- All start `NOT_ASSESSED` / null. `qualityMetricsUnassessed()` is the only sanctioned render state.
- There is **no combined score** — `noCombinedQualityScore()` exists only to refuse that request.
- The HEALTH_OS dashboard renders the register; it shows no fake percentages.

---

## 8. Guards (executable honesty rules)

`src/lib/standards/guards.ts` — all fail closed:

- `guardCertificationClaim` — requires certificate reference + independent verification timestamp + accredited certification body.
- `guardAccreditationClaim` — requires established facility eligibility + programme/edition + verified decision and certificate.
- `nabhHospitalScopeCheck` — bed-count-driven programme selection; never an automatic yes.
- `whoIsNotTanzanianLaw` — always refuses to represent WHO as legislation absent a specific domestic instrument.
- `isoBindingBasis` — ISO binds only through law/regulator/contract/certification pursuit.
- `refuseCombinedScore` — always refuses.
- `childProtectionFloor` — child-protection statutory floor is absolute.

Integrity tests pin every one of these behaviours.

---

## 9. Storage, privileges and migration discipline

Root (drizzle migration `0087_standards_accreditation_framework.sql`, journal idx 87):

- `standards_catalogue` — global reference; runtime-read-only classification (like `noelia_golden_cases`); governed-migration edits only.
- `compliance_standards_records` — per-entity implementation/certification evidence.
- `standards_crosswalk` — domain↔standard mapping with verification notes.
- `standards_change_monitor` — edition watch register.
- The three instance registers are NO_DELETE (accreditation/evidence ledger) per `scripts/runtime-privilege-allowlist.ts`.
- RLS enabled + forced; `beyu_tenant_ids()`/`beyu_global_scope()` policies; CHECK vocabularies pinned; statement-breakpoint discipline; 28-row seed + 7 QS metric definitions.

Health (`047_health_standards_framework.up/down.sql`, verified on embedded PostgreSQL/PGlite 2026-12-02):

- `health.healthcare_standards_profile` — facility-scoped standard profile; CHECK refuses `CERTIFIED` without verified certificate; RLS isolation.
- `health.nabh_assessment_events` — lifecycle + decision enforcement; RLS isolation.
- `health.who_framework_adoptions` — adoption decisions require evidence + authority + review date; RLS isolation.
- Down migration refuses to run on populated tables (evidence retention).

---

## 10. Verification status on 2026-12-02

| Item | Status |
| --- | --- |
| Migration 0087 authored, journal idx 87, integrity gate PASSED (DB-free) | ✓ |
| `scripts/runtime-privilege-allowlist.ts` classifications | ✓ (37 tests) |
| `tests/compliance/standards-framework.test.ts` | ✓ 29 tests |
| Health 047 migration round-trip on embedded PostgreSQL (PGlite) | ✓ 4 tests + guard behaviour verified live (5 CHECK refusals, 3 allowed inserts) |
| Drizzle schema compiles (`tsc --noEmit`) | ✓ |
| HEALTH_OS frontend typecheck + production build (new Quality tab + honest NABH screen) | ✓ |
| ISO row verification | 9001/14001/37301/7101 VERIFIED 2026-12-02; remaining rows PARTIALLY_VERIFIED / NOT_VERIFIED; nothing is claimed certified |
| NABH official 6th-Edition PDF | VERIFIED 2026-12-02 (scope/chapters/OE counts/ISBN confirmed on the official PDF); element text not reproduced |
| Any BEYU facility actually NABH-accredited / ISO-certified / WHO-adopted | **NONE — no assessment performed; dashboards show NOT ASSESSED** |

---

## 11. What MUST happen before any external claim

1. Legal determines applicability of Tanzanian instruments (Mainland/Zanzibar) with counsel; recorded in `compliance_standards_records` with source class STATUTORY_LAW/REGULATORY_REQUIREMENT.
2. Management decides which ISO standards BEYU adopts, with owner, basis and review date.
3. Internal implementation evidence is recorded; internal audits complete; management review performed.
4. Certification, if pursued, goes through an accredited certification body; certificates independently verified (reference + date) before any CERTIFIED state.
5. NABH pathway, if pursued per facility: eligibility confirmed with NABH (sanctioned beds; whole-organisation scope); lifecycle stages recorded with evidence; ACCREDITED only after verified NABH decision.
6. WHO frameworks, if adopted, pass through Clinical Governance with IPC/medical staff sign-off; adoption recorded with evidence + deciding authority + review date.
7. Only then may the seven PART 57 metrics move — independently, never combined — and only on recorded evidence.
