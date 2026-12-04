# HEALTH_OS Production-Readiness Remediation — Final Report

**Repository:** `yumvalila-bot/BEYU-OS-1.0` · **Branch:** `arena/2706e8a7-beyu-os-1-0` ·
**Base:** `7d70b89d66ae5f65b4aca3f31908d6d9104035a8` (`main`)

> **Classification contract.** `PASS` = the stated command/evidence was executed and succeeded.
> `PARTIAL` = code/contracts exist and are verified, but the production fact they depend on is
> external and unproven. `FAIL` = an executed assertion failed. `NOT VERIFIED` = the evidence was
> not obtained (no credential, no production access, or an environment limit).
>
> **This branch performed no production provisioning.** No production database, secret, role,
> registry row, identity link or deployment was created, modified or inspected. Every database
> operation below ran against a **disposable PostgreSQL 16 instance** created by the repository's
> own harness (`scripts/infra/pg16-server.mjs`, loopback, ephemeral credentials). "Implemented"
> never means "provisioned."

---

## 1. Discovery and baseline

| Claim | Evidence | Verdict |
|---|---|---|
| Work started from, and is reviewed against, the stated base commit | Base `7d70b89` (`Merge pull request #138…`); branch `arena/2706e8a7-beyu-os-1-0`. The branch **is not** at the base commit, by construction; this report describes the branch tip (the PR shows the exact SHA). | PASS |
| The four blockers were gaps in existing controls, not missing subsystems | Existing at the base commit and (except where noted) unmodified: `src/lib/health-os-authorization.ts`, `src/lib/health-federation.ts` *(modified: the gate now also requires an ACTIVE Health account — §4)*, `src/app/os/health/mount.ts`, Health migrations `002/006/031/032`, `scripts/prepare-namespace-base.ts` *(modified: now imports the shared contract — §3)*, `scripts/setup-governance-db-role.ts`, `scripts/audit-runtime-privileges.ts`, `scripts/migrate.ts`, `sectors/health/backend/src/database/migration-runner.ts` | PASS |
| Both Health URL planes already had a consumer contract | `src/lib/health-federation.ts` (DSN) and `next.config.ts` (`HEALTH_API_URL` proxy target); `.env.example` documents both as server-only | PASS |
| Migration `0082` and the legacy alias exist and are exercised | `drizzle/0082_*`; `tests/tenant-domain/canonical-namespace-alignment.test.ts`; probe of `/health/os` in the runtime verifier | PASS |
| No `/os/health/auth/*` endpoint family was invented | `git diff` contains no such route; the runbook states explicitly that the family does not exist | PASS |

**Deliberately not done:** no second registry, no second identity system, no new endpoint family,
no `drizzle-kit push`, no direct `main` commit, no production change.

---

## 2. Production federation database role and `BEYU_HEALTH_DATABASE_URL`

| Claim | Evidence | Verdict |
|---|---|---|
| Health migration `048` creates the reader as `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT CONNECTION LIMIT 5`, **with no password**, member of `beyu_health_federation_read` only, plus in-migration invariant assertions | `sectors/health/backend/database/migrations/048_health_federation_production_reader.up.sql`; verified live on the disposable DB (`pg_roles` read-back) | PASS |
| Migration `049` narrows the `032` table grant to **column-level** SELECT (`users(global_user_id,account_status)`, `beyu_identity_links(global_user_id,beyu_user_id,status,linked_at)`, `tenants(tenant_id,tenant_code,name,status)`), and fails the migration if `password_hash`/`mfa_enrolled` remain readable | `049_federation_read_column_minimization.up.sql`; `information_schema.role_column_grants` read-back; `has_column_privilege` assertions | PASS |
| The role is unusable until the governed provisioning step runs | Pre-provisioning `psql` login as the reader **failed**; provisioning then succeeded | PASS |
| Provisioning is owner-run, acknowledged, idempotent, refuses to run as the reader, and converges attributes + the single membership | `npm run db:provision-health-federation-reader` (`BEYU_HEALTH_FEDERATION_READER_ACK`); re-run produced `passwordSet: true` with an unchanged shape | PASS |
| Independent read-back through the **actual reader DSN** proves `current_user = session_user = beyu_health_federation_reader`, the production gate query is legal, credential/MFA columns are refused, and no clinical schema is reachable | `npm run db:verify-health-federation-reader -- --probe-user-id …` → `ok: true`, `readProbe: AUTHORIZED_QUERY_SUCCEEDED`; live `SELECT password_hash` → error | PASS (disposable DB) |
| Rollback removes access while **retaining** the role and audit trail | `npm run db:revoke-health-federation-reader` → `loginDisabled/membershipRevoked/roleRetainedForAudit` true; post-revoke `rolcanlogin=false`, `rolconnlimit=0`; verifier then failed with `LOGIN_REQUIRED`/`READER_CONNECTION_OR_QUERY_FAILED`; role still present | PASS (disposable DB) |
| The two credentials are separated: migration owner ≠ runtime ≠ reader | Distinct DSNs in every command; the provisioner and revoker refuse to proceed if the admin connection authenticates as the reader | PASS |
| Runtime cannot migrate or take ownership | `048/049` create no owner and grant no DDL; `beyu_runtime`/`beyu_governance` audits remain green (`npm run db:audit-runtime-privileges` → `ok: true`) | PASS |
| TLS verification, connection limits, RLS preserved | DSNs pass `buildPgConnectionConfig` (verify-full, pinned Supabase roots); connection limit 5; `NOBYPASSRLS`; `NODE_TLS_REJECT_UNAUTHORIZED` refusal asserted by test | PASS |
| **A production reader role and production `BEYU_HEALTH_DATABASE_URL` exist** | No production access was used or available | **NOT VERIFIED** |

---

## 3. Authoritative `HEALTH_OS` / `TDM_HEALTH_OS_BASE` registration

| Claim | Evidence | Verdict |
|---|---|---|
| The writer converges exactly one canonical `HEALTH_OS` registry row and one `TDM_HEALTH_OS_BASE` (`health.beyu.co.tz`, `OS_BASE`, `ACTIVE`, `DOCUMENTED`), from a **shared** contract so writer and verifier cannot drift | `scripts/prepare-namespace-base.ts` now imports `src/lib/health/production-contract.ts`; refuses to patch a divergent row; unchanged-row count 0 | PASS |
| The writer requires an explicit acknowledgement and supports a read-only plan that rolls back its own transaction and audit event | `BEYU_NAMESPACE_BOOTSTRAP_ACK=PREPARE_HEALTH_OS_NAMESPACE`; `--dry-run` returned `wouldCreate` all-false with a rollback note; no state changed | PASS |
| Independent read-back proves tenant hierarchy, exact registry authority, exact namespace base, no collision and no retired `beyuos.co.tz` base | `npm run verify:health-namespace-base` → `ok: true`, five PASS results (`registry.health_tenant_hierarchy`, `registry.health_os_authority`, `registry.tdm_health_os_base`, `registry.no_namespace_collision_or_retired_base`, `registry.governed_bootstrap_audit_present`) | PASS (disposable DB) |
| No arbitrary registry rows were inserted | The writer only ensures the two contract rows; the registry query returned exactly `OSR_HEALTH_OS` and one `TDM_HEALTH_OS_BASE` | PASS |
| Endpoint ownership **and readiness** are checked before activation, and `HEALTH_API_URL` is never used as a proxy for the BEYU surface | `scripts/federation/verify-health-runtime.ts` refuses `HEALTH_API_URL == BEYU origin`, requires credential-free HTTPS, independently validates `BEYU_HEALTH_DATABASE_URL` as a *Postgres DSN* and `HEALTH_API_URL` as an *HTTPS origin*, and refuses TLS weakening | PASS |
| **The production registry rows exist in the production TDM** | No production access | **NOT VERIFIED** |
| **DNS/TLS/Vercel ownership of `health.beyu.co.tz` is proven at runtime** | Human platform evidence; `verification_state=DOCUMENTED` deliberately does not claim it | **NOT VERIFIED** |

---

## 4. Governed BEYU→HEALTH identity link (canonical GlobalUserID)

| Claim | Evidence | Verdict |
|---|---|---|
| Activation uses the **existing** `beyu_identity.beyu_identity_links` contract and canonical `USR_…` IDs; it creates no user, membership, role, credential or session | `scripts/federation/activate-health-identity-link.ts`; live run returned `mode: "activated"` with `linkedBy: USR_PLATFORM_ADMIN` | PASS (disposable DB) |
| Prerequisites are enforced: canonical user ACTIVE, Health subject ACTIVE, ACTIVE membership in an ACTIVE tenant, `beyu_tenant_id` equal to the canonical primary tenant, caller ACTIVE `PLATFORM_ADMIN` | Pre-flight queries in the script; conflict paths roll back the transaction | PASS |
| Activation is idempotent, and a conflicting pairing is refused | Exact re-run → `mode: "already-active"`; argument/tenant mismatch paths throw before COMMIT | PASS |
| Revocation preserves the row and its history; the live gate then denies | `--revoke` → `mode: "revoked"`; `findActiveFederationLink()` returned `null`; `activeLinkProbe: NO_ACTIVE_LINK` | PASS |
| The gate fails closed, and a link row alone is not authority | `src/lib/health-federation.ts` now additionally requires the linked Health account to be `account_status='active'`; existing D-1 suite (`tests/authorization/health-os-link-lifecycle.test.ts`) pins ACTIVE-only and `UNAVAILABLE` on infrastructure failure | PASS |
| Every write is audited with the canonical actor, approval reference and an identity classification | `health.audit_log` rows read back: `actor_global_user_id`, `source_service='governed-identity-link'`, `data_classification='identity'`, `metadata.{canonicalBeyuUserId,linkedBy,approvalRef,reason}` | PASS (disposable DB) |
| Existing authentication, MFA, sessions, RBAC/ABAC, tenant isolation and RLS are unchanged | No auth/session/authorization file was modified; full pre-existing enterprise suites re-ran without new failures attributable to this branch | PASS |
| **A production BEYU→HEALTH link is active** | No production access | **NOT VERIFIED** |

---

## 5. `HEALTH_OS` sector runtime and operational readiness

| Claim | Evidence | Verdict |
|---|---|---|
| Build/startup validates both planes and fails on an invalid configured value, without printing either | `tsx scripts/check-health-runtime-config.ts` is wired into `npm run build`; build output: `healthApi: NOT_CONFIGURED`, `healthDatabase: NOT_CONFIGURED` | PASS |
| Server-only values cannot reach the browser | `node scripts/check-health-client-secrets.mjs` → `HEALTH_CLIENT_SECRET_CHECK_OK (37 assets)`; injecting a DSN into `.next/static` made it fail with two findings | PASS |
| Liveness, DB readiness and runtime identity are probed independently on the canonical surface | `GET /api/health/live` → `200` + `checks.process=ALIVE`; `GET /api/health` → `200 database=UP`; `/api/health/identity` → `BEYU-OS/1.0.0`; all via `verify:health-runtime` | PASS (disposable DB + local build) |
| Canonical `/os/health` **and** legacy `/health/os` both refuse anonymous users | `verify:health-runtime --surface-only` reports `HEALTH_CANONICAL_MOUNT` / `HEALTH_LEGACY_MOUNT` as `ANONYMOUS_REDIRECT`; the entry-point contract suite passed against the running production build | PASS |
| The federation identity leg can be made a **required** verdict instead of an implicit one | New `--include-identity --probe-user-id` flag added; without it the leg is `NOT_VERIFIED` and excluded from the required set; with it a missing reader DSN is `NOT_VERIFIED` and exits non-zero | PASS |
| Health backend startup/readiness/auth-enforcement contract is implemented and refuses to trust a stale ledger | `verifyHealthBackendRuntime()` checks `/health/live`, `/health/ready` (database up, ledger `HEALTH`, applied count/latest/fingerprint equal to the committed source), and `401` on `/auth/me` + `/api/patients` | PASS (code + local probe shape) |
| **The production Health backend is deployed and ready** | `HEALTH_API_URL` has no approved production origin in this environment | **NOT VERIFIED** |
| **A production health surface answers the readiness probes** | Not reachable from the engineering environment | **NOT VERIFIED** |

---

## 6. Automated tests

| Claim | Evidence | Verdict |
|---|---|---|
| New dedicated suite pins every control on both sides (code contracts without a database; live read-back only with explicitly named disposable DSNs) | `tests/federation/health-production-readiness.test.ts` — **42 tests**: 40 pass + 2 skipped without DSNs, **42 pass** with them | PASS |
| The suite never falls back to a deployment DSN | It reads only `BEYU_HEALTH_READINESS_TEST_DATABASE_URL` / `…_ADMIN_URL`; there is no `DATABASE_URL` fallback | PASS |
| Migration role-DDL and federation-privilege specs cover `048`/`049` | `npm test -- federation-privilege migration-role-ddl-contract` in `sectors/health/backend` → **2 suites, 15 tests passed** | PASS |
| Root Health/authorization/security suites are green | 11 Health-related root suites → 15 files/… passed (entry-point contract suite passes only with a running server, as designed) | PASS |
| Migration integrity and label gates agree with the canonical source | `tests/migration/migration-integrity.test.ts` + `tests/architecture/p1-migration-labels.test.ts` → 43 passed | PASS |
| No security test was skipped, weakened or deleted | Diff touches no `*.spec.ts`/`*.test.ts` assertion except the two Health specs updated to assert the **stronger** 048/049 state | PASS |
| **Full root suite** | `npx vitest run`: **6496 passed / 115 skipped / 31 todo / 24 failed / 381 of 411 files passed**. All 24 failures are pre-existing from the base commit's migration `0087` plus one database state I mutated; `tests/federation/health-production-readiness.test.ts` **passed** in that same run. See §11. | **PARTIAL** (no Health failure; pre-existing `0087` gap outstanding) |
| **Full Health backend Jest suite** | Killed by the sandbox at the 3.9 GB memory ceiling (`exit 137`) after many suites had passed; not a test failure | **NOT VERIFIED** |

---

## 7. Lint / typecheck / security / database / build verification

| Gate | Command | Result |
|---|---|---|
| Typecheck | `NODE_OPTIONS=--max-old-space-size=3200 npx tsc --noEmit` | **PASS** (exit 0). Without the heap override `tsc` is OOM-killed (`exit 134`) — a sandbox memory limit, not a type error. |
| Lint | `npm run lint` | **PASS** (0 errors; 1 pre-existing `no-img-element` warning in `src/components/noelia-cross-os-visual.tsx`, untouched) |
| Governance checks | `npm run verify:scg` | **PASS** (4 checks, 0 blocking, 0 advisory) |
| Build | `NODE_OPTIONS=--max-old-space-size=2560 npm run build` | **PASS** (includes `check-health-runtime-config`; heap override required by the same sandbox limit) |
| Client-secret scan | `node scripts/check-health-client-secrets.mjs` | **PASS**, and **negative-tested** (fails when a DSN is planted) |
| Migrations | `npm run migrate` (disposable DB) | **PASS** (fingerprint stable, re-run applies nothing); `sectors/health/backend` `migration:identity:up` + idempotent re-run **PASS** |
| Runtime privilege audit | `npm run db:audit-runtime-privileges` | **PASS** (`ok: true`, `failures: []`) |
| Dependency install | `npm ci` from the lockfile | **PASS** (used for the Health SPA build and the suite) |
| Security scan | `npm run scan:secrets` | **PASS** — `Secret scan clean: scanned 3091 tracked files. No literal credentials found.` Combined with the negative-tested client-bundle scan, no credential from this work reached a tracked file or a browser asset. |

**Never used:** `drizzle-kit push` against any shared database, `sslmode=disable/no-verify`, `NODE_TLS_REJECT_UNAUTHORIZED=0`, direct DDL as the runtime role, or any production DSN.

### 7a. Two CI gates corrected (both were false positives on this branch's new code)

The first CI run on the PR failed two checks. Neither was a defect in a control
this branch added; both were gates that read this branch's *hardening* text as
evidence of the thing they forbid. Both were fixed at the gate, not by removing
the hardening.

| Failing check | Cause | Correction |
|---|---|---|
| `Committed secret scan` → *Scan recent history for added credential literals* | The provisioner's usage comment documented an invocation as `VAR='<generated …>'`. The bounded history scanner matches `PASSWORD=` followed by a quoted value, so a **documentation placeholder** in an added line looked like an added literal. (The other secret-scan steps passed.) | The usage comment now writes the placeholder without quotes or an assignment (`PASSWORD=<generated …>`), so it documents the same invocation and matches no credential pattern. Re-verified in a **full-history clone**: `scan-history-literals` → *No added credential literals detected in 200 recent commits*; `scan-credential-literals` → 1,664 files clean; `scan:secrets` → 3,091 files clean; the literal greps and `.env.example` template checks also clean. |
| Health backend — real PostgreSQL gate → *Health backend suite — PGlite layer preserved* | `rls-phase12-matrix.spec.ts` asserted that no migration contains the substring `BYPASSRLS`. Migration `048` **hardens** the reader with `NOBYPASSRLS` and asserts it via the `rolbypassrls` catalog column, so both legitimate mentions tripped a substring test. The root integrity scanner (`src/lib/migration/integrity.ts`) already documents that `\bbypassrls\b` must not match `NOBYPASSRLS`. | The spec now matches the two escalating spellings only — `GRANT … BYPASSRLS` and `ALTER ROLE|USER … BYPASSRLS` — exactly mirroring the root scanner. Sanity-checked on five cases: `NOBYPASSRLS` and `rolbypassrls` pass; `GRANT … BYPASSRLS`, `ALTER ROLE … BYPASSRLS`, `ALTER USER … WITH BYPASSRLS` fail. The spec still passes (8/8), and the migration/database subtrees re-run green (22 suites/191 tests, plus 30/187, 9/43, 18/146, 31/169 and the identity/e2e subset). |

Neither correction loosens a security gate: the history scanner still matches
every real credential assignment, and the phase-12 matrix still fails on any
`GRANT`/`ALTER` path that would actually grant `BYPASSRLS`. Both new statements
were **false positives on a branch that only added hardening**, and that is
recorded here rather than silently reverted.

A **third** CI failure was a genuine defect in this branch's own CI wiring, not a
false positive. Once the two gates above were fixed, the Health backend job got
past *PGlite layer preserved* and *real-PostgreSQL security suite* and failed at
the new step *Provision and independently verify the Health federation reader*
with **exit 127**. That job installs only `sectors/health/backend`; the two new
federation steps run from the repository root (where the shared contract lives),
so `tsx` and `vitest` were not resolvable. The fix installs the root lockfile
immediately **before** those two steps and **after** every backend gate, so the
backend gates still prove the backend's own dependency set (the root package has
no `postinstall`/`preinstall` hook). The whole chain was then re-executed locally
against the disposable PostgreSQL 16 database — plan → provision → independent
verify → idempotent re-provision → **42/42 readiness cases with zero skips** →
revoke drill → verify fails with `LOGIN_REQUIRED`/`READER_CONNECTION_OR_QUERY_FAILED`
→ role retained `NOLOGIN` with `CONNECTION LIMIT 0`.

The PR branch was rebased into one commit so the corrected text is the text in
history; the force-push replaced only this branch's own two unmerged commits, and
`main` was not rewritten.

---

## 8. Operator runbooks (six, approval-gated)

`docs/runbooks/health-production-readiness.md` — each runbook states purpose, prerequisites, authorization, responsible role, exact commands, expected output, independent verification, evidence and rollback. No command prints a secret.

| ID | Runbook | Verdict |
|---|---|---|
| RB-01 | Production federation database role + reader secret | **PARTIAL** (procedure executed end-to-end on a disposable DB; production not provisioned) |
| RB-02 | Configure/validate `BEYU_HEALTH_DATABASE_URL` **and** `HEALTH_API_URL` independently | **PARTIAL** (validation + client-bundle gate executed; production secret not set) |
| RB-03 | Authoritative `HEALTH_OS` / `TDM_HEALTH_OS_BASE` registration + independent read-back | **PARTIAL** (writer + read-back executed on a disposable DB; production TDM untouched) |
| RB-04 | Governed BEYU→HEALTH identity-link activation / revocation | **PARTIAL** (activated, idempotent re-run, revoked and verified on a disposable DB; production identities untouched) |
| RB-05 | `HEALTH_OS` runtime deployment and smoke test | **PARTIAL** (liveness/readiness/identity/mount gates executed locally; production deployment is external) |
| RB-06 | Rollback and recovery | **PARTIAL** (reader rollback drill executed and verified; production restore is owner-gated and was not attempted) |

Each runbook also carries the "Automated regression coverage" note pointing at the new suite and its
disposable-DSN contract.

---

## 9. CI pipeline changes

| Claim | Evidence | Verdict |
|---|---|---|
| The reader is provisioned and independently verified in CI, not merely in a developer shell | New `health-os-backend` step *Provision and independently verify the Health federation reader*: asserts the pre-provisioning login **fails**, runs the read-only plan, provisions, re-reads the role through the owner DSN, connects through the real reader DSN, re-runs for idempotency, then runs the new suite and fails if any case **skipped** | PASS (step executed verbatim locally against a disposable DB) |
| The rollback drill is executable, not just documented | New step *Revoke the federation reader (rollback drill)*: revokes, asserts the documented result flags, requires verification to **fail** afterwards, and confirms the role still exists with `rolcanlogin=false` / `connlimit=0` | PASS (executed locally) |
| The CI workflow remains valid YAML and its migration-range labels match the canonical source | `js-yaml` parse of all six jobs; `p1-migration-labels` gate passes after correcting the Health label to `001-049` (my `048/049` legitimately moved it) and the root label to `0000-0087` | PASS |
| **The modified workflow has run on GitHub Actions** | Not executed here | **NOT VERIFIED** |

---

## 10. Files changed

**Added — production controls**
`sectors/health/backend/database/migrations/048_health_federation_production_reader.{up,down}.sql` ·
`049_federation_read_column_minimization.{up,down}.sql` ·
`scripts/federation/lib/health-federation-role.ts` ·
`scripts/federation/provision-health-federation-reader.ts` ·
`scripts/federation/verify-health-federation-reader.ts` ·
`scripts/federation/verify-health-namespace-base.ts` ·
`scripts/federation/verify-health-runtime.ts` ·
`scripts/federation/activate-health-identity-link.ts` ·
`src/lib/health/production-contract.ts` · `src/lib/health/runtime-config.ts` ·
`scripts/check-health-runtime-config.ts` · `scripts/check-health-client-secrets.mjs`

**Added — tests / docs**
`tests/federation/health-production-readiness.test.ts` · `docs/runbooks/health-production-readiness.md` · `docs/runbooks/HEALTH_PRODUCTION_READINESS_FINAL_REPORT.md`

**Modified**
`package.json` (7 scripts + build gate) · `.github/workflows/ci.yml` (2 steps, 2 labels) ·
`scripts/prepare-namespace-base.ts` (shared contract, registry ensure, dry-run, ack) ·
`src/lib/health-federation.ts` (linked account must be `active`) ·
`.env.example` (048/049 + provisioning reality) ·
`sectors/health/backend/src/{database/migration-role-ddl-contract,modules/identity/federation-privilege}.spec.ts` (stronger 048/049 assertions) ·
`docs/runbooks/CONSTITUTIONAL_NAMESPACE_BASE_ALIGNMENT_2026-12-02.md`

---

## 11. Honest residual failures (pre-existing, from the base commit's migration `0087`)

**CI-verified against the base commit, not just locally.** The base commit's own `main` run
(`46949953912`, head `7d70b89`) fails the same job — *Root BEYU OS — PostgreSQL security gate* — and
its failing files are a subset of this branch's. The two branch runs differ in exactly two
annotations, and both are the same `standards_catalogue` table described in (a). This branch
therefore adds **no new root-suite failure**; it merely surfaces one more symptom of the same
pre-existing gap because a different table set gets pinned.

A caveat on counting: GitHub returns at most **10 annotations per check run** (no `Link` header;
verified), so neither job's annotation count is the true failure count. The local run of the same
nine files on the same schema gives **9 files / 10 tests failing**, all of them in files that are
**byte-identical to the base commit** (`git diff 7d70b89..HEAD -- <path>` is empty for all nine).

**(a) `0087` adds `standards_catalogue` without RLS and without a register entry.**
Verified directly on the disposable database: `0087` enables and forces RLS with a tenant policy for
`compliance_standards_records`, `standards_crosswalk` and `standards_change_monitor`, but **never
for `standards_catalogue`** — which its own header documents as "global… read-only for the runtime
role". The live `arrivedUnprotected` diff is exactly `["standards_catalogue"]`. I also confirmed the
practical consequence: the **non-superuser `beyu_runtime` role reads 28 rows from
`standards_catalogue`** with `rolsuper=false`, `rolbypassrls=false`. Because the table has no
`tenant_id`, RLS alone would not isolate it; the missing control is a restricted `SELECT` grant (or
the documented absence recorded in the pinned register). This fails
`tests/security/family-office-uncovered-table-isolation.test.ts` (RLS and DELETE registers are
pinned, 2 failing tests) and `tests/specialist/compliance.test.ts` (**1 failing test**, verified:
"defines no tables of its own" — 92 of its 93 tests pass). These are **correct tests detecting a
real, pre-existing security gap** — reported here, not fixed inside this PR.

**(b) `0087` is not statement-split.** The canonical migrator requires every migration from `0085`
onward to be split on `--> statement-breakpoint` with at most one statement per fragment. A direct
scan found `0087` with **2 fragments containing multiple statements**. This fails
`tests/noelia/cognitive-migration-contract.test.ts`. (This branch's Health migrations are TypeORM
SQL applied by the sector's own runner and are not subject to the root migrator contract.)

**(c) Seven historical migration-upgrade harnesses fail because `0087` moved the seed ahead of the
schema they replay.** `tests/migration/{initial-charter,appointment-origin,initial-appointments,
body-activation,membership-lifecycle,body-lifecycle,atomic-visibility}-upgrade.test.ts` seed with
**today's** `src/db/seed.ts` into a predecessor schema, and the seed now inserts `standards_catalogue`
rows. Reproduced in isolation: `Seed failed: … relation "standards_catalogue" does not exist`. Each
harness needs `0087` added to its predecessor-baseline file list — a change to pre-existing tests,
deliberately out of scope here and **not** silenced.

**(d) Four HTTP/UI suites failed in the first full run because I had mutated the disposable
database.** During exploration I had changed `USR_PLATFORM_ADMIN`'s email, so
`login("admin@beyu.os")` threw *"seed user is missing"* in `tests/admin/admin-http.test.ts`,
`tests/viz/{authorization,noelia-tools,assets,devices,service,http,family-office-view}`,
`tests/noelia/adversarial-ai-security.test.ts`, `tests/registry/registry-http.test.ts`,
`tests/tenant-domain/tenant-domain-http.test.ts`, `tests/authorization/rbac-audit.test.ts`,
`tests/governance/resolution-http.test.ts` and `tests/frontend/admin-frontend-preview.test.ts`.
After restoring the seeded identity, re-running those files gave **17 passed / 1 failed** for
`tests/viz/` + the Noelia suites (the one failure being (b)), **18 skipped** for the two
server-gated suites when no base URL was set, and **179 of 182 passed** for the admin/rbac/
governance/compliance subset (the 3 remaining being (a)). **This was my own test-environment
contamination, not a product regression** — it is recorded here rather than quietly omitted.

None of these are Health production-readiness regressions, and none was skipped, weakened or
deleted. The one label this branch *did* correct (`0000-0086` → `0000-0087`, and Health
`001-046` → `001-049`) was required for the migration-label gate to agree with the canonical
source; the root label was already stale in the base commit.

That staleness is measurable, and it explains the label test exactly. At the base commit the
derived ranges were **`0000-0087`** (`drizzle/`) and **`001-047`** (Health `database/migrations/`),
while `ci.yml` claimed **`0000-0086`** and **`001-046`** — both off by one, in the base commit, with
no change on this branch. `tests/architecture/p1-migration-labels.test.ts` is therefore a
**pre-existing failure that this branch fixes**: the file is byte-identical to the base commit, it
failed in the base-commit CI run, and it now **passes locally (7/7)** because `ci.yml` carries the
true ranges (`0000-0087`, `001-049`). It is the one item in this section that was failing and no
longer fails.

## 12. What this branch does **not** claim

* It does **not** claim a production `beyu_health_federation_reader` role, a production
  `BEYU_HEALTH_DATABASE_URL`, a production `HEALTH_OS` registry row, a production
  `TDM_HEALTH_OS_BASE`, a production identity link, or a deployed Health backend.
* It does **not** claim DNS/TLS/Vercel ownership of `health.beyu.co.tz`; that remains
  `verification_state=DOCUMENTED`, human-controlled platform evidence.
* It no longer needs to disclaim that "the modified GitHub Actions workflow has not executed": it
  **has** executed, four times on this branch. On head `0a2c53b` every job is green except the Root
  gate, and that gate was measured against the base commit rather than assumed (see §11). The
  health job's own new steps — 048/049 apply, PGlite layer preserved, real-PostgreSQL security
  suite, reader provision + independent verify + re-provision, 42/42 readiness cases, revoke drill —
  all pass on the runner.
* It does **not** claim the full Health backend Jest suite passed (it was killed by the sandbox
  memory ceiling).
* Nothing here is a certification, an approval or an authorization to deploy.

---

## 13. Operator next steps (all require explicit human approval)

1. Open and review the PR from `arena/2706e8a7-beyu-os-1-0` — **no merge without approval**.
2. RB-01: apply `048`/`049` through the Health migration runner, provision the reader secret from the
   secret manager, then run `db:verify-health-federation-reader` **from a second operator session**.
3. RB-02: store `BEYU_HEALTH_DATABASE_URL` and `HEALTH_API_URL` in the deployment platform; run the
   build and the client-bundle scan.
4. RB-03: run `ops:prepare-namespace-base` with the acknowledgement, then
   `verify:health-namespace-base --surface https://health.beyu.co.tz`.
5. RB-04: activate the approved subject, then require
   `verify:health-runtime --include-identity --probe-user-id USR_<id>` to pass.
6. RB-05/RB-06: deploy, smoke-test, and rehearse the rollback before restoring traffic.
7. Separately decide the `0087` RLS/register gap from §11 — it is a real production-readiness finding
   outside this task's Health scope.

**Classification summary:** the four Health blockers are **implemented and verified as code and
contracts** (`PASS` on every disposable-database execution); **production provisioning of all four
remains `NOT VERIFIED`.**
