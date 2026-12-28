# HEALTH OS — Executive Summary

**Date:** 2026-12-28 (UTC) · **Branch:** `arena/50972e96-beyu-os-1-0` · **Base commit:** `8cc37decb664338465459e3db40cc87bebe8b284` (merge of PR #165 on `main`)
**Scope of this change:** Wave 0 (forensic audit, open-source acquisition register) + a bounded first increment of Wave 9 (clinical research) and Wave 10 (community outreach).
**Verdict:** **CONDITIONALLY READY FOR HUMAN REVIEW.** Not production-ready; nothing here is a clinical or regulatory certification.

---

## 1. What the directive assumed, and what the repository actually contains

The initiating brief described a workspace monorepo (`apps/*`, `services/*`, `packages/*`) with a Vite web app, a Flutter mobile app, a NestJS gateway and Prisma/PostgreSQL, and asked for a gap analysis that assumed much of Health OS was missing.

That description is **not** what this repository contains today. Verified from the working tree:

| Assumed | Actual (verified 2026-12-28) |
|---|---|
| Workspace monorepo (`apps/`, `services/`, `packages/`) | **No such directories exist.** Three independent npm packages: root `next.config.ts` + `src/` (Next.js 16 control plane), `sectors/health/` (Vite/React 19 SPA), `sectors/health/backend/` (NestJS 10 + TypeORM-style repositories over raw SQL) |
| Prisma ORM | **Drizzle ORM** at the root (`src/db/schema.ts`, `drizzle/`); the Health sector uses **hand-written SQL migrations** (`sectors/health/backend/database/migrations/`, 53 → 56 files) and a repository layer |
| Health OS largely missing | **131 tables across 53 migrations, 333 backend TypeScript files, 40 modules, 117 test files.** Hospital operations, emergency, theatre, imaging/DICOM, insurance/RCM, workforce/nursing, patient portal, MTUHA reporting, FHIR/HL7v2/DICOM interop and NOELIA tooling already exist |
| Ophthalmology-dominated | Partly true historically: `ophthalmology` is the largest specialty module (2,206 lines, 4 specs). It is **not** the foundation; it is one module beside 39 others |
| Clinical research and community outreach are core domains | **Genuinely absent.** Zero tables, zero services, zero tests for either before this change. This was the single largest evidence-backed architectural gap against the BEYU Health OS definition |

Fabricating a greenfield plan over a mature codebase would have been the worst possible outcome. The audit therefore re-baselined the work.

## 2. Baseline established before any change

| Gate | Command | Result |
|---|---|---|
| Backend install | `npm ci` (sectors/health/backend) | PASS — 604 packages |
| Backend typecheck | `npx tsc --noEmit` | **PASS** (0 errors) |
| Backend tests | jest, 117 files | **751 passed / 0 failed / 15 skipped** when sharded in 6 groups; a single-process run is **OOM-killed (exit 137)** on this 4 GB sandbox — a pre-existing environment limit, not a test failure |
| Frontend install / typecheck / tests | `npm ci`, `npm run typecheck`, `npm test` | PASS / PASS / **20 passed** |
| Root install | `npm ci` | PASS — 544 packages |
| Root typecheck | `npx tsc --noEmit` | **FAIL — SIGABRT (exit 134), out of memory.** Pre-existing. **Repaired later in this PR**: the project needs ~3.2 GB, and `npm run typecheck` now pins that heap → PASS in 89 s |
| Root health tests | `npx vitest run tests/health` | PASS — 32 tests |
| Backend lint | `npx eslint …` | **BLOCKED — defective gate.** Flat-config auto-detection walked up to the root config; the package's own `.eslintrc.js` was never used. **Repaired later in this PR**: `ESLINT_USE_FLAT_CONFIG=false` → 1 real violation in 120 files, fixed; `npm run lint` now exits 0 |

Full commands, outputs and segmentation are in [HEALTH_OS_TEST_EVIDENCE.md](./HEALTH_OS_TEST_EVIDENCE.md).

## 3. What was built (and what was deliberately not)

The two missing first-class domains — **clinical research** and **community health outreach** — were implemented BEYU-native, reusing the existing `ResourceSpec`/`ResourceDomainService` kit, tenant RLS, audit chain, outbox and permission catalogue. No external engine was cloned, no second patient master, consent model, referral model, follow-up model or ledger was created.

* **Migrations 054–056**: 13 new tables (9 research, 4 outreach) with RLS, tenant-parent FK triggers, CHECK-enforced safety invariants, and 12 permissions + 3 roles seeded in parity with the TypeScript catalogue.
* **Modules**: `src/modules/research/` (1,706 lines incl. 2 specs) and `src/modules/outreach/` (979 lines incl. 1 spec), registered in `app.module.ts`.
* **Tests**: 50 new tests — 25 research, 19 outreach, 6 adversarial tenant-isolation tests run as a **non-owner** PostgreSQL role.
* **Full suite after commit 1: 801 passed / 0 failed / 15 skipped.** After the audit remediation (commit 2): 867. After closing the last two items (commit 3): **892 passed / 0 failed / 15 skipped** (907 collected) — 141 new tests in total, no regressions.

Hard rules now enforced **in the schema, not in prose**:

1. BEYU cannot approve research. An ethics decision must cite the deciding committee's own reference and an expiry date; enrolment fails closed without a current approval.
2. Enrolment requires protocol `active` **and** current ethics **and** a verified consent whose `purpose = 'research'` belonging to the same patient. Treatment consent is refused.
3. A research dataset with `deidentification = 'none'` cannot leave `draft`; release additionally requires current ethics and the `research:data_release` permission, which the researcher role does not hold.
4. A Foundation-owned outreach programme cannot be created or approved without the **Foundation's own** approval reference.
5. A screening finding cannot be recorded without captured consent (a refusal is recorded as `declined`).
6. Offline capture is honest: per-device `client_capture_id` convergence, and a session only reads `synced_at` after the upload actually happened.

## 4. Open-source acquisition outcome (verified against the GitHub API on 2026-12-28)

22 candidate repositories were queried; licences and maintenance state were read from the API and, where the API returned `NOASSERTION`, from the licences' own text.

* **Adopted: none.** No external engine was installed. The decisive reasons are evidence-based: BEYU already implements the capability (FHIR mapper, DICOM study registry, LIS/RIS workflows, MTUHA engine); the candidate licences are **incompatible with the sector's declared AGPL-3.0** for in-process reuse (OpenBoxes EPL-1.0, Orthanc GPL/AGPL-3.0, OpenEyes AGPL-3.0); or the candidate is not open source in the OSI sense (rPPG-Toolbox uses the Responsible AI Source Code License v1.1).
* **Adapter/reference only**: HAPI FHIR (Apache-2.0) as a conformance oracle for the existing mapper; OpenELIS-Global-2 (MPL-2.0) as an LIS benchmark; OHIF/Cornerstone3D (MIT) as viewer references at a process boundary; OpenBoxes and Orthanc strictly out-of-process.
* **Directive URL corrections**: `https://github.com/orthanc-server/orthanc` returned **HTTP 404** on 2026-12-28 (the org publishes AGPL/GPL-3.0 plugins and `orthanc-explorer-2`); the OpenEyes source of record is `AppertaFoundation/openeyes` (AGPL-3.0); OpenHIM is `jembi/openhim-core-js` (MPL-2.0).
* **Research-only**: Scientific Agent Skills and MedSci Skills (both MIT, verified) as *candidate* NOELIA research skills — none activated, because HIVE remains the sole orchestrator and no skill can be granted EHR access.

Details: [HEALTH_OS_OPEN_SOURCE_REGISTER.md](./HEALTH_OS_OPEN_SOURCE_REGISTER.md), [HEALTH_OS_LICENSE_REGISTER.md](./HEALTH_OS_LICENSE_REGISTER.md).

## 4.2 Closing the last two items (third commit)

The audit's remaining engineering items were patient merge/unmerge and the `search` module.

**P10 was not "untested" — it was unimplemented.** Migration 037 created `health.patient_merge_proposals` and `patient_identifiers`, the `admin` role was granted `patient:merge`, and no service, route or test referenced either table. A granted authority with no code. It now exists as `PatientMergeService` + 5 routes + 19 tests, with the safety rules enforced rather than documented: a proposer may not approve their own proposal; a merge requires an approved proposal; it is refused while either record has an open encounter; a cross-tenant patient is reported as `NOT_FOUND` so tenancy leaks nothing; and revert restores the record and is audited with the same weight as the merge.

**P1 was already correct.** `ClinicalService` audits all four clinical writes inside one transaction, and an existing spec already proved a failing audit rolls the clinical row back. The predecessor audit's claim describes older code; it is recorded as a correction, not "fixed".

**The `search` spec found a real defect on its first run (A13).** `SearchRepository` and four `PatientRepository` read paths filtered only by RLS; asserted under a superuser connection, a search returned **another tenant's patient**. Production runs as a non-owner role, so nothing exotic is needed to produce this — a `BYPASSRLS` role or one table with RLS disabled does it. Explicit tenant predicates were added to all five queries.

## 4.1 Audit remediation (second commit)

The audit's own ten findings were then closed rather than left as a hand-off. Three of them were **wrong as originally written**, and correcting them mattered more than fixing them:

| Finding | Reality found on remediation | Result |
|---|---|---|
| A3 tenant-parent trigger | Worse than reported: the guard function only inspected columns named `patient_id`/`parent_id`, so even tables that had the trigger were unprotected (030's header claimed `invoice_items.invoice_id` was covered — it was not). **54 tables had no guard at all.** | **Migration 057** generalises the function to walk the table's real foreign keys, re-runs the catalog sweep, and adds a spec that derives the required set from the live catalog so it cannot regress |
| A4 untested modules | `interop` had two specs and `cornea-bank` had 10 root-level vitest tests; only `encounters` and `records` were genuinely untested | 55 new in-suite tests (cornea bank 31, encounters 13, records 11) |
| A7 MTUHA reports zeros | Both paths already failed closed with `EXTERNAL_UNAVAILABLE`. Nothing caught them, so nothing proved it | 2 regression tests now drive a failing source through both paths |
| A1 / A2 gates | Not "impossible", just misconfigured / under-provisioned | Both gates now run and pass |
| A5 / A8 / A9 / A10 | True as stated | Stub module removed; demo-data badge in the app shell; root licence declared; stray `.sqlproj` directory removed |
| P10 patient merge | **Unimplemented**, not untested | Service + controller + 19 tests (four-eyes, open-encounter refusal, audited revert) |
| P1 clinical audit | **Already correct and already tested** | Corrected in the record; no code change |
| A13 (new) | Five PHI read paths relied on RLS alone | Explicit tenant predicates added |

The remediation also produced two findings of its own, both fixed: a legal-hold audit row was written with `resource_id = NULL` (so the trail did not link the hold it created), and the cornea-bank hash chain recorded a fictional genesis transition (`from: "DONOR"` instead of `null`).

## 5. What is explicitly still missing

Not claimed as done: research UI, outreach UI, MTUHA indicator mapping for outreach (BLOCKED on official forms), DHIS2 transport (BLOCKED), DICOM/PACS engine, procurement & biomedical asset domains, theatre→implant traceability gaps, offline mobile client, NOELIA research skills activation, and any production deployment. See [HEALTH_OS_GAP_ANALYSIS.md](./HEALTH_OS_GAP_ANALYSIS.md) and [HEALTH_OS_DEPLOYMENT_READINESS.md](./HEALTH_OS_DEPLOYMENT_READINESS.md).

## 6. Human decisions required before this can go further

1. **Research ethics authority**: confirm the actual committees and national approval chain in use (this change models them as external, named, and never self-issued).
2. **Licence strategy**: the sector declares AGPL-3.0; adopting any EPL-1.0/GPL code in-process is a legal decision, not an engineering one.
3. **Foundation separation**: confirm who may hold `foundation_approval_ref` and how it is evidenced.
4. **Outreach indicator mapping**: obtain current official MTUHA/DHIS2 definitions before any code maps an indicator.
5. ~~Root typecheck/OOM and backend lint gates~~ — **repaired in this PR** (see §4.1). What still needs an owner is the *institutional* half: the CMO's signature on the clinical safety case, a DPIA, and the regulatory verification listed in the Tanzania localisation document.
6. **Duplicate *detection***: the merge machinery now exists and is safe, but noticing that two records are the same person is still entirely human. That is the residual of CR-1, and it is a design problem, not a ticket.

Deliverable index: see [HEALTH_OS_IMPLEMENTATION_ROADMAP.md](./HEALTH_OS_IMPLEMENTATION_ROADMAP.md) §6.
