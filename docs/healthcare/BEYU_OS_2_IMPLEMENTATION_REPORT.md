# BEYU OS 2.0 — Health implementation and verification report

**Date:** 2026-12-23 UTC. **Branch:** `arena/34eaab10-beyu-os-1-0`. **Base:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66`. This is an implementation and verification report, not regulatory certification or a production-readiness declaration. The separate [capability matrix](./BEYU_OS_2_CAPABILITY_MATRIX.md) preserves the 28-stage pre-implementation inventory.

## Delivered in the working branch

| Area | Change and evidence |
|---|---|
| Clinical EMR integrity | Problem, observation, medication and allergy writes now share a transaction with their audit events. Patient/encounter tenant consistency is checked; a failed audit rolls back the clinical write. The focused PGlite regression covers all four operations. |
| Structured optometry | Existing `health.eye_exams` is extended with facility attribution and structured findings. The contract validates laterality, acuity notation, original values, refraction, and dispensing measurements. Snellen conversions require calibrated chart/distance evidence and are never inferred from uncalibrated input. |
| Optical prescription lifecycle | Draft → reviewed → signed → issued; cancellation, explicit expiry and versioned amendments are supported. Signed clinical data is immutable in the database; amendments supersede the parent and start a new unsigned version. Signing requires a verified facility, HCM practitioner, registration and scope. Signature and audit writes share the transaction. |
| Optical dispensing | Issued signed prescriptions can dispense linked facility devices. Human verification, HCM optical scope, lot traceability, stock availability and expiry are checked. Stock decrement, dispensing record and audit are atomic; retries use an explicit tenant-scoped idempotency key. External device regulatory verification is not performed. |
| Facility boundary | Facility listing and audited membership assignment/revocation are available. The authenticated facility header is validated as a UUID and resolved server-side against tenant membership, legacy practitioner assignment or tenant-admin scope; explicit revoked/suspended membership overrides fallback access. Encounters, pharmacy and optical/reporting operations carry facility attribution. |
| Governed internal MTUHA | Real tenant/facility-scoped aggregates replace fabricated UI counts and form identifiers. The service explicitly returns `INTERNAL_BEYU`, incomplete mappings and `BLOCKED` submission. Snapshots are idempotent, hashed, immutable and governed through generation, validation, separate-human review/approval, locking, export reference and amendment. Manual submission reference recording does not contact government. Catalogue entries start unverified; verification cannot be granted through the registration API. |
| UI | Authenticated optometry/exam/prescription/dispensing and governed reporting screens replace the prior fake MTUHA data and OAuth/force-sync claims. Facility selection is scoped to the current session. The standalone Vite dev server proxies relative `/auth` and `/api` paths; root Next does not introduce an ungoverned Health proxy. |
| Migrations | Additive sector SQL: `050_optometry_prescription_versions`, `051_mtuha_governance_and_facility_reporting`, `052_facility_memberships`, `053_optical_dispensing_safety`, each with a scratch-only down migration. No migration was applied to a production database. |

## New/extended HTTP surface

The Nest backend is a separate sector service. Routes below are relative to that service; the standalone Health SPA uses relative `/api` paths.

| Method and path | Control/contract |
|---|---|
| `GET /api/facilities` | Authenticated; active tenant facilities visible to admins, or explicitly/legacy assigned facilities for other actors. |
| `POST /api/facilities/:id/memberships`; `PATCH /api/facilities/:id/memberships/:userId` | `tenant:admin`; audited status assignment/revocation. |
| `GET /api/eye-exams?patient_id=…`; `POST /api/eye-exams`; `POST /api/eye-exams/:id/sign` | Existing routes extended with facility-scoped listing and structured findings; signing retains note permission and HCM clinical gates. |
| `GET /api/optical-prescriptions?patient_id=…`; `GET /api/optical-prescriptions/:id?patient_id=…` | `phi:read` and patient-scoped consent. The patient ID must match the prescription. |
| `POST /api/optical-prescriptions`; `POST /api/optical-prescriptions/:id/{review,sign,issue,expire,cancel,amend}` | Existing permissions/HCM/clinical safety controls; signing additionally verifies practitioner registration and facility. |
| `GET /api/optical-prescriptions/devices` | `inventory:read`; returns available, non-expired facility stock with lot and quantity. |
| `GET /api/optical-prescriptions/dispenses/patient?patient_id=…`; `POST /api/optical-prescriptions/:id/dispense` | `phi:read`/`rx:dispense` plus consent; dispensing additionally requires HCM optical scope, explicit `dispensingVerified`, `prescriptionValid`, `deviceLinked`, `deviceTraceable`, `patient_id`, `device_id` and `idempotency_key`. The service independently verifies the database values and lot; client flags are not proof. |
| `GET /api/reporting/mtuha`; `GET /api/reporting/mtuha/submissions` | `report:read`; internal aggregates only. The legacy `/reporting` alias remains. |
| `POST /api/reporting/mtuha/snapshots`; `GET /api/reporting/mtuha/snapshots/:id`; `POST /api/reporting/mtuha/snapshots/:id/{transition,amend}` | `report:submit`/`report:read`; live government transition is explicitly blocked. |
| `GET /api/reporting/mtuha/catalogue`; `POST /api/reporting/mtuha/catalogue` | `report:read`/`tenant:admin`; registration is unverified and audited. |
| `POST /api/reporting/mtuha/mark-submitted` | `report:submit`; requires a manual reference. It records a human-reported reference only and never submits to government. |

## Verification

- Root: `NODE_OPTIONS=--max-old-space-size=3072 npm run typecheck` — passed.
- Root focused Vitest: Health schema, standalone-auth fence, Health replay and NOELIA healthcare — 59 passed, 3 skipped. The wider baseline that included HCM had 27 failures because `DATABASE_URL` was not supplied; live HCM remains unverified.
- Health backend: `npx tsc --noEmit --project tsconfig.json` — passed.
- Health backend: 117 suites were accounted for across split runs: 115 passed and 2 live integration suites were skipped because their required environment was absent (`events.integration.spec.ts` and `cross-os-identity-certification.spec.ts`). The single-process full run was killed after 96 passing suites and one endpoint-matrix failure; that failure was fixed by adding clinical-safety decorators, then the endpoint matrix and the 20 remaining suites were run separately. The two skipped suites account for 15 skipped tests. This is not a claim of one uninterrupted green full-suite command.
- Health frontend: `npm test` — 20 passed; `npm run typecheck` — passed; `npm run build` — passed (Vite production build).
- Migration roundtrip: clean apply, repeated apply and scratch rollback passed. SQL was exercised with PGlite; no production PostgreSQL migration was executed.
- Browser-driven/E2E UI and live government, HCM, Finance, and cross-OS integrations were not verified in this environment. Frontend tests use jsdom and are not represented as browser tests.

## Explicit blockers and boundaries

- **MTUHA / DHIS2:** Current official Mainland Tanzania and Zanzibar forms, indicator semantics, current versions, DHIS2 identifiers, credentials and submission authorization are not verified. The official Ministry 2019 HIS guidelines were consulted but do not establish current eye-health national mappings. No official identifiers or submission success are invented. The UI and backend explicitly report `BLOCKED`.
- **Finance:** Existing Finance integration remains `FINANCE_OS_EXTERNAL_BLOCKED` without configuration; transport is unimplemented. Optical stock is operational only and no financial posting, payment or parallel ledger was added.
- **HCM:** The local fallback verifies recorded tenant-bound practitioners and fails closed for expired, suspended, revoked or externally unverified credentials. Live HCM integration and external credential verification were not executed. PR #155 was inspected but not merged or cherry-picked.
- **NOELIA / HIVE:** Existing advisory and human-gated architecture is preserved. No A7 external execution, autonomous approval or paid fallback was added.
- **Scope still partial:** The 28-stage inventory also identifies retail POS, procurement, outreach/school programmes, offline clinical sync, full multilingual/accessibility certification, facility hierarchy UI and live interoperability as separate work; this patch does not claim them complete.
- **Git/production:** No commit, PR creation/change, push, merge, deployment, production migration or paid activation was performed. The initial clean branch was preserved; generated coverage artifacts were restored to their tracked state rather than committed.
