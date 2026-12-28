# HEALTH OS — Capability Registry

**Measured:** 2026-12-28 UTC. Status vocabulary and method in [HEALTH_OS_CURRENT_STATE_AUDIT.md](./HEALTH_OS_CURRENT_STATE_AUDIT.md) §6.
**Rule applied:** a capability is `VERIFIED` only when it is traced UI → API → authorization → logic → persistence → audit → tests **and** an executed check exercises it. A migrated table alone is never a capability.

Column meanings: **UI** = sector frontend surface; **API** = HTTP controller route; **Logic** = service with business rules; **Persist** = migration + table(s); **Audit** = writes to the hash-chained audit log; **Tests** = spec files exercising it.

---

## 1. Platform foundations

| Capability | UI | API | Logic | Persist | Audit | Tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| Tenant isolation (RLS on every `health.*` table) | n/a | global | `common/db/*` | 003, 024, 026–030, 048–049 | yes | `rls-adversarial`, `rls-coverage-matrix`, `rls-phase12-matrix`, `rls-isolation` | **VERIFIED** | policies + non-owner adversarial specs |
| Permission catalogue ↔ DB parity | n/a | guards | `common/security/permissions.ts` | 001, 045, **056** | yes | `permission-catalogue-parity`, `permissions.guard`, `permissions` | **VERIFIED** | 2-way parity spec |
| Endpoint security tiering | n/a | all | `endpoint-tier.classification.ts` | n/a | n/a | `endpoint-tier-matrix`, `phase12-coverage` | **VERIFIED** | 323 endpoints, 0 implementable gaps (registry regenerated) |
| Tamper-evident audit chain | `AuditScreen` | internal | `audit.service.ts` | 006, 012, 019, 020 | is the audit | `audit-chain-integrity`, `audit-phase12` | **VERIFIED** | per-tenant hash chain |
| Governed outbox / events | n/a | `outbox-ops` | `modules/events` | 014, 022, 023 | yes | 4 specs | **VERIFIED** | at-least-once + DLQ |
| Identity federation to BEYU OS | n/a | bridge | `modules/identity`, `src/lib/health-federation.ts` | 002, 031, 046, 048, 049 | yes | 14 specs | **PARTIAL** — production reader provisioned but transport/credentials not exercised here | `scripts/federation/*` |
| Migration governance (ledger, fingerprint, roundtrip) | n/a | n/a | `database/migration-*` | 001…056 | n/a | `migrations`, `migrations-roundtrip`, `migration-ledger`, `migration-fingerprint` | **VERIFIED** | applies twice idempotently |

## 2. Clinical core

| Capability | Status | Notes / evidence |
|---|---|---|
| Patient registry (MRN, demographics, tenant scoping) | **VERIFIED** | `modules/patients` (409 lines + spec); `health.patients` (004) |
| Patient identity reconciliation / duplicate merge | **VERIFIED (first increment)** | `037` schema + `PatientMergeService`/`PatientMergeController` (5 routes, `patient:merge`, HCM + clinical-safety decorators) + 19 tests: propose → four-eyes review → execute → revert, with refusals for self-merge, cross-tenant, voided records, duplicate proposals, open encounters. Identifier **consolidation** and automatic duplicate **detection** are not implemented |
| Encounters | **PARTIAL — tested** | `modules/encounters` (371 lines) + `encounters.service.spec.ts` (13 tests); discharge/addendum workflow still incomplete |
| Clinical notes, problems, observations, allergies, medications | **PARTIAL** | `modules/clinical` (449 lines + spec); predecessor audit found `addProblem` audit was best-effort and observations/medications/allergies were unaudited — **not fixed here** |
| Signed records / amendments / addenda | **PARTIAL — tested** | `modules/records` (228 lines) + `records.spec.ts` (11 tests: legal-hold scope, signature provenance, payload never stored) |
| Consent management | **VERIFIED** | `modules/consent` + `health.consents` (009) + adversarial spec |
| FHIR R4 mapping/contract | **PARTIAL** | `modules/fhir` (627 lines + spec) maps canonical rows → FHIR; **no live server, no validation against HAPI profiles** |
| HL7 v2 parse | **PARTIAL** | `modules/interop/hl7v2` (parser spec exists) — **no controller** |
| DICOM metadata + DICOMweb | **PARTIAL** | `modules/interop/dicom` validator + `040_imaging_dicom`; **no PACS/storage engine** |

## 3. Hospital operations

| Capability | Status | Notes |
|---|---|---|
| Appointments / scheduling | **VERIFIED** | `modules/appointments` + state machine + overlap checks |
| Admissions / beds / capacity / flow | **VERIFIED** | `modules/capacity` (1,028 lines + spec), `033_capacity_beds_patient_flow` |
| Emergency department + triage + resuscitation | **VERIFIED** | `modules/emergency` (1,326 lines + spec), `036` |
| Ambulance dispatch | **PARTIAL** | `modules/ambulance` (265 lines + spec); fleet admin only, no live dispatch transport |
| Theatre / surgery / checklists | **VERIFIED** | `modules/theatre` (1,856 lines + spec), `038` |
| Implant / sterilisation traceability | **PARTIAL** | tables exist; seed-to-implant trace not end-to-end tested |
| Nursing, observations, handover | **VERIFIED** | `041_workforce_nursing`, handover/task permissions, specs via `continuous`/`clinical` suites |
| Referrals (internal/external, consent-gated transport) | **VERIFIED** | `modules/referrals` (999 lines + spec), `035` |
| Care continuity, documents, follow-ups | **VERIFIED** | `modules/continuity` (1,518 lines + spec), `034` |
| Laboratory (orders → accession → result → verify) | **PARTIAL** | `modules/laboratory` (388 lines + spec); workflows exist; **no analyser/equipment interface** |
| Radiology | **PARTIAL** | `modules/radiology` (308 lines + spec); order/report workflows, no viewer |
| Pharmacy (catalogue, dispensing, batch/expiry) | **PARTIAL** | `modules/pharmacy` (382 lines + spec); controlled-drug accountability partial |
| Billing / invoices / payments | **PARTIAL** | `modules/billing` (488 lines + spec); posting boundary to Finance OS is fail-closed (CAP_POSTING) |
| Insurance / claims / RCM | **PARTIAL** | `modules/insurance` (1,708 lines + spec), `039`; NHIF integration **BLOCKED** (no authorised endpoint) |
| MTUHA reporting engine | **PARTIAL — SECURITY-RISK** | `modules/mtuha` (350 lines), `008`, `051`; engine swallows query failure and reports zeros (A7). Official indicator mapping **BLOCKED** |
| DHIS2 adapter | **BLOCKED** | registry contract only; no configured destination, no credentials, correctly disabled |
| Procurement / supply chain | **MISSING** | `po:approve` permission exists with nothing behind it; no requisition/PO/GRN/goods-receipt domain |
| Biomedical asset lifecycle | **MISSING** | no asset register, maintenance, calibration or downtime domain |
| Blood bank | **MISSING** | — (cornea bank exists as a specialty analogue) |
| Mortuary / medical waste | **MISSING** | — |

## 4. Specialty modules

| Module | Lines (non-spec) | Specs | Status |
|---|---|---|---|
| Ophthalmology / optometry | 1,619 | 4 (`ophthalmology.service`, `optometry.contract`, `optical-prescription`, `rls-isolation`) | **PARTIAL–VERIFIED**: exam, refraction versions (`050`), optical dispensing safety (`053`), cross-tenant integrity (`025`) |
| Cornea bank | 638 | **31** (in-suite) + 10 (root suite) | **PARTIAL — tested** |
| Dialysis | 292 | 1 | **PARTIAL** |
| Telehealth / governed virtual care | 213 | 1 (+`042` tables) | **PARTIAL** — external video adapter fail-closed |
| Patient portal | via `043` | covered by portal specs | **PARTIAL** |
| Other specialties (cardiology, oncology, paediatrics, mental health…) | — | — | **MISSING as distinct modules**; expressible through configurable clinical templates, which do not yet exist. Deliberately not faked |

## 5. Domains added by this change

| Capability | UI | API | Logic | Persist | Audit | Tests | Status |
|---|---|---|---|---|---|---|---|
| Research protocol lifecycle | — | `POST/GET/PATCH api/research/protocols`, `/transition` | `research.service.ts` | `054` `research_protocols` | yes | `research.service.spec` (25) | **BACKEND-VERIFIED, UI MISSING** |
| Research ethics recording (external authority) | — | `protocols/:id/ethics`, `ethics/:id/decision` | same | `research_ethics_submissions` | yes | 4 tests | **BACKEND-VERIFIED** |
| Protocol amendments | — | `protocols/:id/amendments`, `amendments/:id/approve` | same | `research_protocol_amendments` | yes | 1 test | **BACKEND-VERIFIED** |
| Study participants + consent gate | — | `protocols/:id/participants`, `participants/:id/consent|enrol|withdraw` | same | `research_participants` | yes | 8 tests | **BACKEND-VERIFIED** |
| Protocol visits | — | `participants/:id/visits`, `visits/:id/complete` | same | `research_visits` | yes | (covered indirectly) | **PARTIAL** — no dedicated visit test |
| Adverse events + authority-report reference | — | `protocols/:id/adverse-events`, `adverse-events/:id/authority-report` | same | `research_adverse_events` | yes | 4 tests | **BACKEND-VERIFIED** |
| Protocol deviations | — | `protocols/:id/deviations` | same | `research_protocol_deviations` | yes | 1 test | **BACKEND-VERIFIED** |
| Research datasets + access grants | — | `protocols/:id/datasets`, `datasets/:id/release|grants`, `grants/:id/revoke` | same | `research_datasets`, `research_dataset_grants` | yes | 4 tests | **BACKEND-VERIFIED** — **no extraction/de-identification pipeline** |
| Research portfolio board / ethics currency | — | `board`, `ethics-currency` | same | read-only | no (read) | 1 test | **BACKEND-VERIFIED** |
| Outreach programmes (incl. Foundation independence) | — | `POST/GET api/outreach/programmes`, `/approve`, `/transition` | `outreach.service.ts` | `055` `outreach_programmes` | yes | 7 tests | **BACKEND-VERIFIED, UI MISSING** |
| Outreach sites (privacy-bounded geography) | — | `programmes/:id/sites` | same | `outreach_sites` | yes | 1 test | **BACKEND-VERIFIED** |
| Field sessions | — | `programmes/:id/sessions`, `sessions/:id/transition` | same | `outreach_sessions` | yes | 2 tests | **BACKEND-VERIFIED** |
| Screenings + consent + referral linkage | — | `sessions/:id/screenings`, `screenings/:id/verify|referral` | same | `outreach_screenings` (FK → `health.referrals`, `health.followups`) | yes | 5 tests | **BACKEND-VERIFIED** |
| Offline batch sync (device idempotency) | — | `sessions/:id/sync` | same | unique index `uq_outreach_screening_capture` | yes | 2 tests | **BACKEND-VERIFIED** — no mobile client exists |
| Outreach delivery + follow-up-gap views | — | `programmes/:id/board`, `/follow-up-gap` | same | read-only joins | no | 1 test | **BACKEND-VERIFIED** |
| Cross-domain tenant isolation for 054/055 | — | n/a | RLS + tenant-parent triggers | `054`, `055` | n/a | `research-outreach-isolation` (6) | **VERIFIED** (non-owner role) |

## 6. Intelligence, integrations, engagement

| Capability | Status | Notes |
|---|---|---|
| NOELIA AI governance (tool registry, cost classes, human review) | **PARTIAL** | `modules/ai` (244 lines + fail-closed spec), `044_noelia_operational_tools`; **no route into research or outreach** (by design) |
| HIVE orchestration | **EXTERNAL / NOT IN THIS REPO** | consumed through BEYU OS; no competing orchestrator created |
| Finance OS posting (CAP_POSTING) | **BLOCKED** | adapters fail-closed; no production posting |
| HCM credential verification | **PARTIAL** | `integrations/beyu/hcm` + guard; PR #155 outstanding elsewhere |
| Payments (M-Pesa / Airtel / bank) | **MISSING** | no SANDBOX adapter either; directive forbids activation without authorisation |
| Patient portal | **PARTIAL** | `043`, `portal:*` permissions; release gated by `portal:release` |
| Public health surveillance | **PARTIAL** | `ph:*` permissions; MTUHA engine is the only reporting path |
| Accessibility / Kiswahili localisation | **UNKNOWN / UNVERIFIED** | frontend tests cover rendering only; no a11y or i18n suite executed |

## 7. Frontend capability honesty

`sectors/health/src/data/mock.ts` supplies static figures to dashboards (`12.4k`, `42`, `127` per the predecessor audit). The new research and outreach capabilities have **no UI at all** — which is stated plainly here rather than satisfied with a placeholder screen. Wave 9/10 UI is listed in the roadmap, not claimed.

## Revision log

| Date | Change |
|---|---|
| 2026-12-28 | Initial measurement (post research/outreach increment). |
| 2026-12-28 | Audit remediation: cornea bank, encounters and records gained in-suite specs (55 tests); `notifications` stub removed; tenant-parent guard generalised (migration 057) and covered by 9 catalog-derived tests. The earlier "0 specs" row for cornea bank was measured from a non-recursive listing — corrected here. |
