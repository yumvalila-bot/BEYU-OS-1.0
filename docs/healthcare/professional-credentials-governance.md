# Healthcare professional credentials, competencies and CPD — HCM capability note

**Status: implemented locally and verified against an ephemeral local PostgreSQL 16
instance. NOT deployed. NOT production-verified. Not an external integration.**

This document records what migration 0105, the standards-register extension
(migration 0106) and the `/api/v1/hcm/*` surfaces do — and what they deliberately
do not do.

## What this is

The ONE register for regulated-professional credentials (registrations, licences,
certificates, qualifications) for BEYU professionals, sized for the healthcare case
first, plus assessed clinical competencies and continuing professional development
(CPD) records. It extends the existing HCM bounded context; there is no second
employee master, no healthcare-specific HRIS and no separate "credentials service".

- SQL: `drizzle/0105_hcm_professional_credentials.sql` (new tables
  `workforce_credentials`, `workforce_competencies`, `workforce_cpd_records`;
  ENABLE + FORCE RLS with tenant isolation; closed-vocabulary CHECK constraints;
  verification-evidence CHECK constraints).
- SQL: `drizzle/0107_workforce_credentials_entity_aware_rls.sql` (follow-up
  hardening): the three RLS policies are recreated entity-aware — a row is
  visible iff its recording tenant is in scope, its entity/employee is in scope
  via the already-entity-aware `employees` policy (the 0018 pattern), or
  `beyu_global_scope()`; the database backstop now enforces the same boundary
  the application enforces. No table, column, constraint or grant changes.
- Verification lifecycle is serialized at the database: the verify path locks
  the credential row (`SELECT … FOR UPDATE`) inside the audit transaction and
  guards the UPDATE with the pre-lock status, so two concurrent verifications
  cannot both succeed and the audit chain records exactly one SUCCESS.
- Reads honour clearance: `credentialNumber` is RESTRICTED — principals below
  RESTRICTED clearance receive the record with the number suppressed
  (compensation-precedent), identity and currency still visible.
- Schema mirror: `src/db/schema/workforce-credentials.ts` (barrel export from
  `src/db/schema.ts`).
- Service layer: `src/lib/hcm-credentials.ts` (pure evaluation functions
  `evaluateCredentialStatus`, `summarizeCredentialPosture`, `evaluateCpdStanding`,
  `canTransitionVerification`, `assertVerificationEvidence`, plus DB services
  `listWorkforceCredentials`, `credentialPosture`, `registerWorkforceCredential`,
  `verifyWorkforceCredential`, `recordWorkforceCompetency`, `recordCpdActivity`,
  `listWorkforceCompetencies`, `listCpdRecords`, `cpdStanding`).
- HTTP surface: `/api/v1/hcm/workforce-credentials` (GET list / GET posture / POST
  register), `/api/v1/hcm/workforce-credentials/verify` (POST),
  `/api/v1/hcm/competencies` (GET/POST), `/api/v1/hcm/cpd` (GET/POST /standing).
- Classification: credentials RESTRICTED; competencies and CPD CONFIDENTIAL.
  PDPA-2022 posture: minimum necessary fields, tenant isolation (RLS), audit on
  every write, aggregate posture reads carry no personal data.

## What this is not

- **It grants no clinical authority.** Practising authority derives from the
  issuing council (e.g. Medical Council of Tanganyika, Tanzania Nursing and
  Midwifery Council, Pharmacy Council of Tanzania, health laboratory and allied
  professional councils). BEYU records the *verification of the fact* of
  registration; it never confers the right to practise.
- **NOELIA cannot verify, grade or authorise.** There is deliberately no new
  NOELIA tool. `health.runtime.status` remains the only health runtime tool
  NOELIA holds (pinned by `agent-surface-guard`). Any future professional-register
  intelligence surface must go through the existing governed registration,
  permission and classification architecture — never a second identity and never
  an unreviewed write path.
- **Verification is evidence-backed or it does not exist.** The database CHECK
  rejects `VERIFIED` without `verified_at`, `verified_by`, `verification_method`
  and non-empty `verification_evidence`; the service additionally refuses future-
  dated or structurally incomplete evidence; failure outcomes
  (`VERIFICATION_FAILED`, `VERIFICATION_UNAVAILABLE`) are recorded as data, never
  dropped. SUPERSEDED is terminal. CPD rows may carry `verified=true` only with
  evidence; self-declared hours never satisfy a requirement — `evaluateCpdStanding`
  counts only verified hours toward `metOnVerifiedHours`.
- **No compliance claim is made.** Tanzanian health-professional regulation
  applies; this note is engineering documentation, not legal advice, and the
  register does not by itself make any BEYU facility compliant with any council,
  MoH, NHIF, TMDA or PDPA requirement. Where this document names a council, it
  does so as orientation only; authoritative scope is with the council itself.
- **Digital-health interoperability rows** (HL7 FHIR R4/R5, DICOM PS3, WHO ICD-11,
  ISO/IEC 27799:2016, WHO Global strategy on digital health 2020–2025) were seeded
  by migration 0106 as metadata-only references, all `NOT_VERIFIED` pending an
  independent official-source confirmation. They are pointers, not conformance
  evidence. SNOMED CT is deliberately absent pending licence diligence.

## Verification honesty gates (local, reproducible)

1. CHECK constraints proven live: `VERIFIED` without evidence → rejected;
   expires-before-issued → rejected; CPD hours ≤ 0 → rejected; CPD verified
   without evidence → rejected; non-vocabulary class → rejected.
2. RLS proven fail-closed: insert without tenant context → rejected; cross-tenant
   write → rejected; cross-tenant read returns zero rows; runtime role has
   SELECT/INSERT/UPDATE but **not DELETE** on `workforce_credentials`.
3. HTTP lifecycle proven end-to-end: register (201, UNVERIFIED) → verify without
   evidence (422) → verify with evidence (200, VERIFIED) → supersede (200) →
   verify after SUPERSEDED (409); CPD verified-without-evidence refused (422);
   competent listing works; CFO and unauthenticated callers refused (403/401).
4. Pure-logic suites: `tests/hcm/credentials.test.ts` pins the honesty contract
   of the evaluation functions; `tests/hcm/credentials-db.test.ts` (database-backed)
   pins register-lands-UNVERIFIED, atomic verify + single audit entry, the
   concurrent-verification race (exactly one winner), terminal SUPERSEDED,
   NOT_FOUND on unknown ids, sector read-only-write denial, entity-scope
   non-disclosure, and RESTRICTED credential-number suppression.
5. Runtime-role RLS proof: `tests/security/workforce-credentials-rls.test.ts`
   (migration 0107) shows a sector-context runtime role reads the shared-master
   register rows it is authorized for, a foreign-sector role reads none, and the
   runtime role cannot DELETE evidence rows.
6. `npm run migrate`, `npm run seed`, drift check, migration-integrity gates and
   the pinned standards/allowlist suites are green as recorded in the PR
   description.

SNOMED CT: pending. NHIF claims integration: pending. DHIS2/HIE connectivity:
pending external agreement. None of these are claimed.

## Standing instructions honoured

- ONE employee master (`people.employees`); this register references it by FK.
- Finance remains authoritative for financial truth; nothing here touches
  CAP_POSTING or ledgers.
- No new governance engine; credential writes are audited via the canonical
  `withAuditTransaction` hash-chained audit path.
- Runtime privilege classification extended (not weakened) in
  `scripts/runtime-privilege-allowlist.ts`; the canonical reconciliation was
  re-run against the local database.
