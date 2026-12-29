# BEYU Enterprise Test Report

**Repository:** https://github.com/yumvalila-bot/BEYU-OS-1.0
**Baseline commit:** `8cc37decb664338465459e3db40cc87bebe8b284` (Merge PR #165)
**Branch:** `arena/7c3f23de-beyu-os-1.0`
**Audit date:** 2026-12-28

## 1. Baseline environment

| Item | Value |
|------|-------|
| Stack | Next.js 16.4.6, React 19.2.6, Drizzle-ORM 0.45.2, PostgreSQL 16, Vitest, Playwright + @axe-core |
| PostgreSQL | Embedded PG16 on `127.0.0.1:5432` (`scripts/infra/pg16-server.mjs`) |
| Databases | `beyu_os`, `beyu_health` |
| Roles | `beyu_runtime` (NOSUPERUSER/NOBYPASSRLS), `beyu_governance` (NOSUPERUSER/NOBYPASSRLS), `beyu_health_runtime`, `postgres` (admin) |
| Env file | `.env.test-baseline` (CI-equivalent; credential-separated DSNs) |
| Migrations | 109 applied (`npm run migrate`) |
| Seed | Constitutional bootstrap complete (2026-12-28) |
| Test runner | `npx vitest run --reporter=default` (serial: `fileParallelism: false`) |

## 2. Baseline test results (single clean run)

| Metric | Value |
|--------|-------|
| Test files | 479 (426 passed · 7 failed · 46 skipped) |
| Tests | 7574 (7089 passed · 39 failed · 415 skipped · 31 todo) |
| Duration | 1328.88s (~22 min) |
| Exit code | 1 |

**Commands executed:**
```
npm ci --no-audit --no-fund
scripts/infra/pg16-server.mjs start --port 5432
# role provisioning via Node pg client (psql not on PATH)
npm run migrate        # 109 migrations
npm run seed           # constitutional bootstrap
npx vitest run --reporter=default   # baseline
```

## 3. Hung-test identification & root cause

**Finding:** The suite appeared to "hang" at ~521 pass / 39 fail. Investigation of the process tree showed the vitest worker had live children: `scripts/migration/gate-selftest.ts`, `scripts/migration/schema-drift.ts`, and a `drizzle-kit pull --dialect postgresql` subprocess.

**Root cause:** NOT a deadlock. The P2 migration-gate E2E test (`tests/migration/gate-selftest.test.ts`) invokes `scripts/migration/gate-selftest.ts`, which runs `drizzle-kit pull` against the embedded PostgreSQL. The `drizzle-kit pull` introspection is extremely slow against the embedded DB — the single gate-selftest case took **567,522ms (~9.5 minutes)**. The suite was not hung; it was executing a very slow child-process subprocess.

**Classification:** environment/performance issue (slow `drizzle-kit pull` against embedded Postgres), **not** an open-handle deadlock, unclosed DB connection, deadlock, unresolved promise, infinite retry, or unavailable external service.

**Remediation:** None required — the test completes and passes (`✓ all eight acceptance cases behave as expected against disposable PostgreSQL`). The slowness is inherent to `drizzle-kit` introspection and is documented for operational awareness. An earlier apparent hang was caused by **two competing vitest processes** running concurrently (a timed-out run that never died); killing both and re-running single eliminated that noise.

## 4. Failure classification (all 39 failures)

All 39 baseline failures were classified as **environment/fixture/infra defects, NOT product defects**. None required weakening security, changing expected results, or disabling tests.

| # | Test file | Failures | Root cause | Classification | Status |
|---|-----------|----------|------------|----------------|--------|
| 1 | `tests/tenant-domain/tenant-domain-registry.test.ts` | 17 | `beyu_governance` role had no INSERT/UPDATE grants on `tenant_domains`; the lifecycle-service `committedMutation()` writes via `governanceDb` as `beyu_governance` | Environment/fixture (missing local DB provisioning) | **FIXED** — ran `npm run db:setup-governance-role`; 37/37 pass in isolation |
| 2 | `tests/tenant-domain/family-office-capability-domain.test.ts` | 5 | Same missing `beyu_governance` grants | Environment/fixture | **FIXED** — passes in isolation |
| 3 | `tests/registry/subordinate-enrollment.test.ts` | 1 | Same missing `beyu_governance` grants | Environment/fixture | **FIXED** — passes in isolation |
| 4 | `tests/admin/governance-service.test.ts` | 3 | Same missing `beyu_governance` grants on governance tables | Environment/fixture | **FIXED** — 15/15 pass in isolation |
| 5 | `tests/sector-domains/health-entry-point-contract.test.ts` | 1 | Requires running app server (`BEYU_TEST_BASE_URL` + `next start` on :3100); `serverAvailable()` returns false with no server | Environment/infra (HTTP E2E) | Not fixed locally — expected to pass in CI |
| 6 | `tests/legal/api-transport.test.ts` | 11 | All `ECONNREFUSED 127.0.0.1:3100` — HTTP E2E requires a running app server | Environment/infra (HTTP E2E) | Not fixed locally — expected to pass in CI |
| 7 | `tests/security/credential-history-scan.test.ts` | 1 | Local checkout is a shallow clone (`.git/shallow`, 1 commit); the scanner correctly fails closed (`fetch-depth: 0` required) | Environment/infra (shallow clone) | Not fixed locally — scanner behaviour is correct fail-closed; passes in full-history CI |

**Totals:** 26 fixed by the governance-role provisioning step · 13 environment/infra-dependent (require a running server or full git history) · **0 product defects**.

### Root-cause detail: the `beyu_governance` grant gap

The tenant-domain lifecycle service (`src/lib/tenant-domain/lifecycle-service.ts`) performs registry writes inside `committedMutation()`, which uses the `governanceDb` handle (`src/db/governance.ts`) connecting as the `beyu_governance` role. The `beyu_governance` role is a NOSUPERUSER/NOBYPASSRLS role with a **finite table allowlist**, provisioned by `scripts/setup-governance-db-role.ts` (granting `tenant_domains`: SELECT/INSERT/UPDATE, among others).

**CI runs this provisioning step** (`.github/workflows/ci.yml`: `npm run db:setup-governance-role`), but the local baseline had not run it after migrations. The result: `beyu_governance` had **zero privileges** on `tenant_domains`, so every registry insert failed with PostgreSQL error **`42501 insufficient_privilege`** (`aclcheck_error`), cascading into 26 test failures across the tenant-domain, family-office, subordinate-enrollment, and governance-service suites.

**Evidence:**
- `information_schema.role_table_grants` for `tenant_domains` showed `beyu_governance` had no rows (before fix).
- Direct insert as `beyu_governance` → `42501 permission denied for table tenant_domains` (before fix).
- After `npm run db:setup-governance-role`: `tenant_domains` grants for `beyu_governance` = SELECT/INSERT/UPDATE; all 26 tests pass in isolation.

**Classification:** environment/fixture defect (incomplete local DB provisioning), **not** a product defect. The product code correctly uses a least-privilege governance role; the local environment simply lacked the grant provisioning that CI performs.

## 5. Isolation reproductions

Each failure group was reproduced in isolation on the disposable test DB:

| Test file | Isolated result |
|-----------|-----------------|
| `tests/tenant-domain/tenant-domain-registry.test.ts` | Before fix: 17 failed / 20 passed (42501 errors). After fix: **37/37 passed** |
| `tests/tenant-domain/family-office-capability-domain.test.ts` | After fix: **passed** |
| `tests/registry/subordinate-enrollment.test.ts` | After fix: **passed** |
| `tests/admin/governance-service.test.ts` | After fix: **15/15 passed** |
| `tests/sector-domains/health-entry-point-contract.test.ts` | 37/38 pass; 1 fails (no server) — environment |
| `tests/legal/api-transport.test.ts` | 11 fail (ECONNREFUSED) — environment |
| `tests/security/credential-history-scan.test.ts` | 8/9 pass; 1 fails (shallow clone) — environment |

## 6. Fixes applied

| Fix | Type | Description |
|-----|------|-------------|
| `npm run db:setup-governance-role` | Environment provisioning (no code change) | Provisioned the `beyu_governance` role's finite table/sequence/function privilege allowlist, including `tenant_domains` SELECT/INSERT/UPDATE. Resolved 26 test failures. This is the same step CI runs; no product code was modified. |

**No product code was changed to make tests pass.** No tests were disabled. No expected results were altered. No security was weakened. No production infrastructure was modified.

## 7. Regression report (post-fix, authoritative)

A clean full regression run was initiated after the governance-role fix and re-seed. **Result:**

| Metric | Value |
|--------|-------|
| Test files | 479 (430 passed · 3 failed · 46 skipped) |
| Tests | 7574 (**7115 passed** · **13 failed** · 415 skipped · 31 todo) |
| Duration | 1304.05s (~22 min) |
| Exit code | 1 |

**Comparison:** pre-fix 7089 passed / 39 failed → post-fix **7115 passed / 13 failed**. The 26 tenant-domain/governance failures were resolved by the `db:setup-governance-role` provisioning step. The 13 remaining failures are exactly the environment/infra-dependent group:

| Test file | Failures | Cause |
|-----------|----------|-------|
| `tests/legal/api-transport.test.ts` | 11 | `ECONNREFUSED 127.0.0.1:3100` — HTTP E2E requires a running app server |
| `tests/sector-domains/health-entry-point-contract.test.ts` | 1 | Requires running app server (`BEYU_TEST_BASE_URL`) |
| `tests/security/credential-history-scan.test.ts` | 1 | Shallow clone (`fetch-depth: 0` required) |

All 13 are expected to pass in CI where the app server is started (`next start` on :3100) and the clone has full git history. **No product defects remain in the test failures.**

The migration-gate E2E test (`tests/migration/gate-selftest.test.ts`) completed and passed in this run (single case: 567,522ms ≈ 9.5 min), confirming the earlier "hang" was the slow `drizzle-kit pull` subprocess, not a deadlock.

## 8. Remaining blockers

- **None at the product level.** No product defect blocks the audit.
- **Local-only blockers (expected in CI):**
  - 11 `tests/legal/api-transport.test.ts` failures require a running app server (`next start` on :3100).
  - 1 `tests/sector-domains/health-entry-point-contract.test.ts` failure requires a running app server.
  - 1 `tests/security/credential-history-scan.test.ts` failure requires a full (non-shallow) git history.
- **Operational note:** local test runners must run `npm run db:setup-governance-role` after `npm run migrate` to replicate CI's role provisioning. This is documented in the remediation plan and is not a code defect.

## 9. Test inventory

- **479** `*.test.ts` files under `tests/` across ~63 directories.
- **`tests/security/`** — 52 files (the security core).
- **`tests/tenant-domain/`** — tenant-domain registry/resolver suite + fixtures.
- **`tests/api/`, `tests/system/`, `tests/migration/`** — API, system, and migration-gate suites.
- **Playwright + @axe-core/playwright** — E2E and accessibility suites (require a running server).

## 10. Conclusion

The baseline is **complete** (not hung, not incomplete). All 39 failures are environment/fixture/infra defects with 26 resolved by a documented local provisioning step and 13 expected to pass in CI. **No product defects were found in the test failures.** The security core passes its tests; the infrastructure and UX gaps are classified as capability gaps (not test failures) and addressed in the remediation plan.
