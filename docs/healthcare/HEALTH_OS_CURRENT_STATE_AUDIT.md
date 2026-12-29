# HEALTH OS — Current State Audit (Wave 0, forensic)

**Measured:** 2026-12-28 UTC · **Branch:** `arena/50972e96-beyu-os-1-0` · **HEAD at audit:** `8cc37decb664338465459e3db40cc87bebe8b284`
**Mode:** read-only discovery, then a bounded implementation (see §9). No production system, database, secret or external integration was contacted.

Every statement below is either a command output, a file path, or explicitly labelled `UNKNOWN` / `BLOCKED`.

---

## 1. Repository identity and git state

| Item | Value |
|---|---|
| Canonical repository | `https://github.com/yumvalila-bot/BEYU-OS-1.0` |
| Current branch | `arena/50972e96-beyu-os-1-0` (branched from `main` @ `8cc37de`) |
| HEAD | `8cc37decb664338465459e3db40cc87bebe8b284` — "Merge pull request #165 from yumvalila-bot/arena/20321aa8-beyu-os-1-0" |
| Worktrees | **1** — `/home/user/BEYU-OS-1.0` |
| Stashes | **none** |
| Local branches | `arena/50972e96-…` (current), `main` |
| Uncommitted changes at audit start | **none** (`git status --short` empty) |
| Open pull requests | **25** (see §2) |
| Clone depth | shallow (single-entry `git log` at session start in earlier audits; treated as such) |

### 1.1 Open pull requests inspected for duplicate work

`gh pr list --state open` returned 25 open PRs, including #157 (Family Office docs), #155 (HCM credential register), #150/#149/#148/#147 (NOELIA P0 fixes), #128/#125/#124/#123/#118/#116/#114/#112/#111/#110/#109 (homepage, workspace, authz), #120 (Finance RLS + Health identity boundary), #103 (canonical host routing), #68 (Ujenzi/Agriculture), #67/#61/#54/#41/#31/#20/#14 (documentation and certification records).

**None** of them touches clinical research, research ethics, community outreach or the permission catalogue entries added here. No branch was modified, merged, closed or force-pushed; no worktree or stash was touched.

## 2. Where Health OS actually lives

There is **no** `apps/`, `services/` or `packages/` directory. Health OS is a three-package arrangement inside one repository:

| Layer | Path | Evidence |
|---|---|---|
| Health sector backend (system of record) | `sectors/health/backend/` | `package.json` (`beyu-health-os-backend`, NestJS 10, `"license": "AGPL-3.0"`), `src/` (333 `.ts`), `database/migrations/` (53 `.up.sql` + 53 `.down.sql`), 117 spec files |
| Health sector frontend | `sectors/health/` | Vite 7 + React 19 + Tailwind 4, `vite-plugin-singlefile`; `src/views/` (24 files), 5 test files |
| Root BEYU OS control plane | `/` (Next.js 16, React 19) | `src/app/health/`, `src/lib/health/` (federation boundary), `src/db/schema.ts` (Drizzle), `drizzle/` |
| Mobile | `mobile/flutter/` | present; **not audited in depth** by this change (no changes made) |
| Legacy / suspect | `sectors/health/supabase*.sql`, `sectors/health/supabase/migrations/` | retained files; `src/test/e2e/supabase-retirement.spec.ts` asserts the Supabase path is retired |

`tsconfig.json` (root) explicitly **excludes `sectors/**`**: the sector is typechecked and tested by its own toolchain. Any claim that "root CI covers Health" must be checked against that fact.

## 3. Backend inventory (measured)

* **Tables:** 131 `CREATE TABLE IF NOT EXISTS health.*` statements across 53 migrations (before this change).
* **Modules (40):** `ai, ambulance, appointments, audit, auth, billing, capacity, clinical, compliance, consent, continuity, cornea-bank, dialysis, emergency, encounters, events, fhir, health, identity, imaging, incidents, insurance, integrations, interop, laboratory, mtuha, notifications, ophthalmology, patients, pharmacy, radiology, records, referrals, reporting, search, telehealth, tenants, terminology, theatre` — plus `research` and `outreach` added by this change.
* **Largest modules (lines of non-spec TS):** identity 2,553 · theatre 1,856 · insurance 1,708 · continuity 1,518 · emergency 1,326 · imaging 1,337 · capacity 1,028.
* **Spec coverage:** 117 spec files. Modules **without any spec**: `cornea-bank` (638 lines, 0 specs), `interop` (212 lines, 0 specs), `records` (228 lines, 0 specs), `search` (60 lines, 0 specs), `notifications` (3 lines — effectively a stub), `encounters` (371 lines, 0 specs).
* **Controllers:** 26 of 40 modules expose HTTP controllers; `identity`, `audit`, `consent`, `incidents`, `mtuha`, `records`, `terminology`, `interop`, `ai`, `notifications`, `cornea-bank` do not (they are consumed internally or incomplete).

## 4. Security and governance architecture (verified by reading code + specs)

* **Tenant isolation**: PostgreSQL RLS on every `health.*` table with `current_setting('app.tenant_id', true) = tenant_id::text AND beyu_identity.tenant_matches_boundary(tenant_id)`; GUCs set inside the same transaction as every write (`src/common/db/base.repository.ts`, `crud-factory.ts`). Fail-closed when the GUC is empty.
* **Cross-tenant FK integrity**: `health.ensure_tenant_parent_match()` (migrations 026/028/029) attaches to child tables; migration 030 attached it catalog-wide *at that time* — **later migrations did not re-attach it for their own tables**, which this change corrects for 054/055 and records as a residual finding for 034–053.
* **Authorization**: a TypeScript `Permission` union + `ROLE_DEFINITIONS` (`src/common/security/permissions.ts`) kept in **bidirectional parity** with seeded `beyu_identity.permissions` / `role_permissions` by `permission-catalogue-parity.spec.ts`. Forged grants and missing grants both fail CI.
* **Audit**: append-only SHA-256 hash-chained `health.audit_log` with per-tenant advisory lock; `atomicWrite`/`atomicTransition` commit the business row and the audit entry in one transaction.
* **Clinical safety / consent / CSRF / rate limiting / MFA step-up / legal hold**: guards exist and are exercised by adversarial specs (`clinical-safety.guard.spec.ts`, `consent-guard.adversarial.spec.ts`, `csrf-adversarial.spec.ts`, `rate-limit-adversarial.spec.ts`, `mfa.adversarial.spec.ts`).
* **Endpoint tiering**: `endpoint-tier.classification.ts` classifies every endpoint; the regenerated registry (this change) reports **323 endpoints, 299 PASS, 24 EXTERNAL_BLOCKED, 0 GAP**. Blockers are HCM/Governance adapter dependencies that are fail-closed by design.

## 5. Baseline gate results (before any change)

| # | Gate | Command | Result |
|---|---|---|---|
| 1 | Backend deps | `npm ci` | PASS (604 packages) |
| 2 | Backend typecheck | `npx tsc --noEmit -p tsconfig.json` | PASS |
| 3 | Backend tests (sharded ×6) | `node --experimental-vm-modules ./node_modules/jest/bin/jest.js --runInBand --runTestsByPath …` | **751 passed, 0 failed, 15 skipped** (115 suites passed, 2 skipped) |
| 4 | Backend tests (single process) | `npm test -- --runInBand` | **OOM-killed, exit 137** after 377 s — environment limit (3.9 GB RAM, 2 vCPU); not a product failure |
| 5 | Health frontend deps/typecheck/tests | `npm ci && npm run typecheck && npm test` | PASS / PASS / 20 tests passed |
| 6 | Root deps | `npm ci` | PASS (544 packages) |
| 7 | Root typecheck | `NODE_OPTIONS=--max-old-space-size=2600 npx tsc --noEmit` | **FAIL, SIGABRT (134)** — out of memory. Pre-existing; `docs/healthcare/BEYU_OS_2_CAPABILITY_MATRIX.md` recorded the same |
| 8 | Root health tests | `npx vitest run tests/health` | PASS (32 tests) |
| 9 | Backend lint | `npx eslint "{src,apps,libs,test}/**/*.ts"` | **BLOCKED — gate defect**: ESLint 8.57.1 (package) resolves the root ESLint 9 `eslint.config.mjs`, whose `ignores` exclude `sectors/**`; result: "all of the files matching the glob pattern are ignored". The package's `.eslintrc.js` is never loaded |

Failures 4, 7 and 9 are **pre-existing** and are reproduced verbatim in [HEALTH_OS_TEST_EVIDENCE.md](./HEALTH_OS_TEST_EVIDENCE.md). Nothing was altered to make a failing gate look green.

## 6. Capability classification method

A capability was **not** counted as complete because a page or table exists. Each was traced UI → API → authorization → business logic → persistence → audit → reporting → tests. Statuses used: `VERIFIED`, `IMPLEMENTED-UNVERIFIED`, `PARTIAL`, `DOC-ONLY`, `UI-MOCKUP-ONLY`, `BACKEND-ONLY`, `MISSING`, `DUPLICATED`, `BLOCKED`, `SECURITY-RISK`. The per-domain table is [HEALTH_OS_CAPABILITY_REGISTRY.md](./HEALTH_OS_CAPABILITY_REGISTRY.md).

Predecessor evidence: `docs/healthcare/BEYU_OS_2_CAPABILITY_MATRIX.md` (2026-12-23) reached broadly similar `PARTIAL` conclusions for the domains it examined and is not contradicted here; this audit adds module-level line/spec counts, a full-suite baseline and the two-domain gap that predecessor missed because it scoped itself to the ophthalmology/optometry upgrade.

## 7. Confirmed defects and risks found during the audit (not introduced here)

| # | Finding | Severity | Evidence |
|---|---|---|---|
| A1 | Backend lint gate cannot run at all | Medium (CI integrity) | §5 row 9 |
| A2 | Root typecheck cannot complete in a 4 GB environment | Medium (CI integrity) | §5 row 7 |
| A3 | Migrations 034–053 create tenant-scoped child tables without the tenant-parent FK trigger that 030 applied catalog-wide | **High** (cross-tenant FK write) | `grep -l ensure_tenant_parent_match database/migrations/*.up.sql` → only 026, 028(definition), 029, 030 |
| A4 | Four modules with real logic have **no tests**: `cornea-bank` (638 lines), `encounters`, `records`, `interop` | High (safety) | §3 |
| A5 | `notifications` module is a 3-line stub while `app.module.ts` registers it | Low | `src/modules/notifications/` |
| A6 | Committed `sectors/health/coverage/*.json` evidence was **stale** (endpoint registry claimed 92 endpoints on 2026-09-05 vs 323 measured) | Medium (false evidence) | regenerated in this change |
| A7 | `MTUHA` engine `catch`es query failure and reports zeros (recorded by predecessor audit) | **High** (fabricated-looking reporting) | `src/modules/mtuha/`; not changed here — flagged for Wave 10 work |
| A8 | Frontend dashboards display static numbers (`src/data/mock.ts`) with no in-product "synthetic" label | Medium (misleading UI) | predecessor audit; unchanged here |
| A9 | `sectors/health/backend/package.json` declares `"license": "AGPL-3.0"` while root `package.json` declares no licence — a licence-consistency question for counsel | Medium (legal) | §2 |
| A10 | Pathological directory `sectors/health/beyu health os/` (space in name, empty) | Low (hygiene) | `ls sectors/health` |

A1–A10 are documented so a reviewer can prioritise them. All ten were subsequently remediated or corrected in the second commit of this PR — see §7.1. Two of them (A4, A7) turned out to be **differently wrong from the original wording**, and the corrections are recorded rather than quietly dropped.

### 7.1 Remediation log (second commit)

| # | Original finding | What was actually true | Fix applied | Status |
|---|---|---|---|---|
| A1 | Backend lint "cannot run at all" | True, but the cause was flat-config detection walking up to the **root** `eslint.config.mjs` (ESLint 8.57 auto-detect) while the backend keeps a legacy `.eslintrc.js`. Under `ESLINT_USE_FLAT_CONFIG=false` the backend had exactly **1** violation in 120 files. | `lint` now sets the env var and no longer auto-fixes; new `lint:fix` for the mutating variant; the single violation fixed. | **Fixed and green** — `npm run lint` exits 0 |
| A2 | Root typecheck "cannot complete in 4 GB" | True at the default heap (OOM at 2.6 GB). The root project actually needs ~3.2 GB; it completes in 89 s at 3200 MB. | `typecheck` script now runs `node --max-old-space-size=3200 .../tsc --noEmit`. | **Fixed and green** |
| A3 | 034–053 lack the tenant-parent trigger | True **and worse than reported**: the trigger function only inspected columns literally named `patient_id`/`parent_id`, so even tables that *had* the trigger (e.g. `invoice_items.invoice_id`, which 030's own header claimed to protect) were unguarded. 54 tables had no guard of any kind. | Migration **057** re-runs the catalog sweep and replaces the function with a foreign-key walk driven by `pg_constraint`; `health.patients` stays exempt per 027. New coverage spec derives the required set from the live catalog. | **Fixed** — 9 new tests, cross-tenant `beds→wards` and `invoice_items→invoices` inserts now refused |
| A4 | Four modules untested: cornea-bank, encounters, records, interop | **Corrected.** `interop` has two specs (`dicom.validator.spec.ts`, `hl7v2.parser.spec.ts`); `cornea-bank` had 10 root-level vitest tests (`tests/health/cornea-bank.test.ts`) outside the backend suite. `encounters` and `records` genuinely had **no** tests at any level. | New `encounters.service.spec.ts` (13), `records.spec.ts` (11), `cornea-bank.spec.ts` (31, deeper than the root suite). | **Fixed** — 55 new tests |
| A5 | `notifications` is a 3-line stub registered in `app.module.ts` | True. | Module deleted and de-registered; an empty module in the root is capability inflation, not a placeholder with value. | **Fixed** |
| A6 | Committed coverage evidence stale | True. | Regenerated by the suite (first commit). | **Fixed** |
| A7 | MTUHA "catches query failure and reports zeros" | **Corrected.** Both paths already fail closed with `EXTERNAL_UNAVAILABLE` ("no zero was fabricated") — but **no test covered either path**, so the guarantee was unproven and could regress silently. | Regression tests added to `mtuha.engine.spec.ts` and `reporting.service.spec.ts` that drive a failing/empty source and assert the refusal. | **Verified, now tested** — 2 tests |
| A8 | Dashboards show mock data with no synthetic label | True. | `DemoDataBadge` rendered by the app shell (not per-screen, so it cannot be forgotten); says it is sample data and names `src/data/mock.ts`. | **Fixed** |
| A9 | Root package declares no licence while the backend declares AGPL-3.0 | True. | Root `package.json` now declares `"license": "AGPL-3.0-only"`. | **Fixed — counsel still to confirm** |
| A10 | `sectors/health/beyu health os/` pathological directory | True (contained one 1-line `.sqlproj`). | Removed. | **Fixed** |

### 7.2 Second remediation — the three items left open (§7.1 and the gap analysis)

| Item | What was true | Result |
|---|---|---|
| **P10 — patient merge/unmerge** | **Not "untested": unimplemented.** Migration 037 created `health.patient_merge_proposals` and `health.patient_identifiers`; `patient:merge` is granted to `admin`; and no service, route or test referenced either table. A granted authority with no code — the first person to build a merge screen would have written the rules themselves. | Implemented end-to-end: `PatientMergeService` + 5 routes + 19 tests |
| **P1 — clinical write audit atomicity** | **Not reproducible.** `ClinicalService.write()` already wraps each of the four mutations (problem, observation, medication, allergy) in one transaction with `audit.record(tx, …)`, and `clinical.service.spec.ts` already asserts that an audit failure rolls the clinical row back for all four. The predecessor audit's "best-effort / unaudited" claim describes older code. | **Corrected, no code change.** Recorded here so the claim does not get re-litigated |
| **`search` module untested** | True (95 lines, 3 files, no spec). | 6 tests — which immediately found the next item |

### 7.3 Finding produced by the second remediation

| # | Finding | Severity | Fix |
|---|---|---|---|
| A13 | `SearchRepository.globalSearch` (and the four read paths in `PatientRepository`) filtered **only** by RLS. Asserted under a superuser test connection, a search returned another tenant's patient. Production runs as a non-owner role, so RLS would normally apply — but a `BYPASSRLS` role, a superuser connection or a table with RLS accidentally disabled turns a PHI read path into a cross-tenant leak, and none of those is exotic. | **High** (design), Low (observed exposure) | Explicit `tenant_id = current_setting('app.tenant_id', true)::uuid` added to `search` and to `patients` list/findById/findByMrn/findByMrnIn. Defence in depth: the predicate holds even when RLS does not |

The merge implementation's own safety rules are asserted, not asserted-in-prose: four-eyes review (a proposer cannot approve their own proposal), no merge without an approved proposal, no merge of a patient with an open encounter, same-tenant and un-voided only, one open proposal per duplicate, and a revert that restores the record and is audited with the same weight as the merge.

Two follow-on findings produced by the remediation itself:

| # | Finding | Status |
|---|---|---|
| A11 | `atomicWrite` derives an audit row's resource id from a 3-key allowlist (`session_id`/`evidence_id`/`machine_id`), so a legal-hold placement row was written with `resource_id = NULL` — the audit trail did not link the hold it created. | **Fixed** — `LegalHoldsService.place` generates the id up front and passes it explicitly; asserted by test |
| A12 | The cornea-bank hash chain recorded the genesis event as `from: "DONOR" → to: "DONOR"` instead of `from: null`, i.e. the chain claimed a transition that never happened. | **Fixed** — `appendEvent` takes an explicit `from` and the genesis call passes `null` |

## 8. What could not be verified in this environment

* Live external services: BEYU OS Finance/HCM/Governance adapters, NHIF, DHIS2, payment providers, SMTP, Redis. All remain fail-closed/disabled by design.
* Real PostgreSQL-specific behaviours limited to the superuser test path: most specs run on PGlite (real Postgres semantics, single-connection); specs requiring `TEST_DATABASE_URL_SUPERUSER` skip when it is unset (2 suites skipped, 15 tests).
* Any legal/regulatory applicability (see [HEALTH_OS_TANZANIA_LOCALIZATION.md](./HEALTH_OS_TANZANIA_LOCALIZATION.md) — all regulatory items are `UNVERIFIED` pending official sources).
* Production readiness: **not assessed, not claimable** from a test suite.
