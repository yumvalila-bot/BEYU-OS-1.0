# HEALTH OS — Test Evidence

**Captured:** 2026-12-28 UTC, sandbox with **2 vCPU / 3.9 GB RAM / no swap**, Node **v22.22.3**, npm **10.9.8**, PostgreSQL semantics via **PGlite 0.2.x** (with the real-PostgreSQL path used where a spec requires `TEST_DATABASE_URL_SUPERUSER`).
Every command below was executed in this session. Failures are reproduced verbatim, not summarised away.

---

## 1. How the backend suite must be run in this environment

`npm test` (single process) is **OOM-killed** here:

```
$ cd sectors/health/backend && npm test -- --runInBand --silent
PASS … (170 suites' worth of output) …
Killed
EXIT=137
```

That is a **pre-existing environment limit** (each PGlite instance holds a database in memory; 117 spec files at once exceed 3.9 GB), not a test failure. The suite was therefore run in 6 deterministic shards:

```bash
cd sectors/health/backend
find src -name '*.spec.ts' | sort > /tmp/specs.txt
split -n l/6 -d /tmp/specs.txt /tmp/shard.
for i in 00 01 02 03 04 05; do
  NODE_OPTIONS=--max-old-space-size=2600 \
  node --experimental-vm-modules ./node_modules/jest/bin/jest.js \
    --runInBand --silent --runTestsByPath $(cat /tmp/shard.$i | tr '\n' ' ')
done
```

`--experimental-vm-modules` is mandatory (PGlite loads its WASM bundle via dynamic import; without the flag the run dies with `ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING_FLAG`).

## 2. Baseline — before any change

| Shard | Suites | Tests |
|---|---|---|
| 00 | 20 passed | 123 passed |
| 01 | 21 passed | 148 passed |
| 02 | 18 passed | 104 passed |
| 03 | 18 passed, 1 skipped | 175 passed, 5 skipped |
| 04 | 19 passed | 91 passed |
| 05 | 19 passed, 1 skipped | 110 passed, 10 skipped |
| **Total** | **115 passed / 2 skipped** | **751 passed / 0 failed / 15 skipped** |

Other baseline gates:

| Gate | Command | Result |
|---|---|---|
| Backend deps | `npm ci` | PASS (604 packages) |
| Backend typecheck | `npx tsc --noEmit -p tsconfig.json` | **PASS** (exit 0) |
| Health frontend deps | `npm ci` | PASS (157 packages) |
| Health frontend typecheck | `npm run typecheck` | **PASS** |
| Health frontend tests | `npm test` (vitest) | **PASS** — 5 files, 20 tests |
| Root deps | `npm ci` | PASS (544 packages) |
| Root typecheck | `NODE_OPTIONS=--max-old-space-size=2600 npx tsc --noEmit` | **FAIL — SIGABRT, exit 134 (OOM)** |
| Root health tests | `npx vitest run tests/health` | PASS — 2 files, 32 tests |
| Backend lint | `npx eslint "{src,apps,libs,test}/**/*.ts"` | **BLOCKED** — `ESLint: 8.57.1 … Cannot find package 'eslint' imported from /home/user/BEYU-OS-1.0/eslint.config.mjs`, and once the root is installed: *"all of the files matching the glob pattern … are ignored"* (root flat config ignores `sectors/**`) |

## 3. After the change — full regression

| Shard | Suites | Tests |
|---|---|---|
| 00 | 21 passed | 132 passed |
| 01 | 21 passed | 141 passed |
| 02 | 18 passed | 104 passed |
| 03 | 20 passed, 1 skipped | 184 passed, 5 skipped |
| 04 | 18 passed | 89 passed |
| 05 | 20 passed, 1 skipped | 151 passed, 10 skipped |
| **Total** | **118 passed / 2 skipped** | **801 passed / 0 failed / 15 skipped** |

Delta: **+3 suites, +50 tests, 0 regressions.** Backend `tsc --noEmit` after the change: **PASS**.

## 4. The 50 new tests

### `src/modules/research/research.service.spec.ts` — 25 tests, all passing
Draft + generated `RSP-` reference · unknown design rejected · approved protocol cannot be edited (must use an amendment) · exactly one audit entry per protocol mutation · ethics decision refused without the committee's own reference · approval refused without an expiry · decision recorded verbatim with reference/decided_at · enrolment refused with no ethics approval · enrolment refused with no linked consent · treatment-purpose consent refused as research consent · another patient's consent refused · **happy path enrolment** (and direct `screened → enrolled` refused by the state machine) · enrolment refused against an expired approval · withdrawal requires a reason, is dated, and never deletes the record · adverse event recorded with the investigator's judgement · invented severity/relatedness rejected · authority-report claim refused without a reference · AE linked to a participant of another protocol refused · deviation recorded, unknown category rejected · safety amendment bumps protocol version · identifiable dataset cannot be released · pseudonymized dataset releases only with current ethics · dataset access requires a released dataset, and revokes · board/ethics-currency expose no identity · domain errors are typed.

### `src/modules/outreach/outreach.service.spec.ts` — 19 tests, all passing
Proposed programme + `OTP-` reference · Foundation programme refused without the Foundation's reference · unknown programme type rejected · governed approval stamps approver · `approved` unreachable via transition · approval audited · precise coordinates refused unless declared · session refused on an unapproved programme · session created on an active programme · finding refused without consent · refusal recorded as `declined` · screening with no reference refused · identified screening recorded against the canonical patient · **retried capture converges** (1 row, not 2) · referral linked for the same patient · referral for another patient refused · **offline batch applies 1 / rejects 2 honestly, then reports the applied item as a duplicate on re-upload** · empty batch refused · board counts without identity + follow-up gap queryable.

### `src/modules/research/research-outreach-isolation.spec.ts` — 6 tests, all passing
Run as a **NOLOGIN non-owner role** (`rls_research`) — as the owner, RLS is bypassed and a broken policy would pass:
tenant A reads its own rows · **tenant B reads zero** research/outreach rows · empty tenant GUC fails closed · tenant B **cannot insert** a participant referencing tenant A's protocol · tenant B **cannot insert** a screening referencing tenant A's session · tenant B **cannot update** tenant A's protocol (0 rows).

## 5. Gates re-run specifically after the change

| Gate | File | Result |
|---|---|---|
| Migrations apply cleanly, twice (idempotent) | `src/database/migrations.spec.ts` | PASS |
| Migration roundtrip (up/down) | `src/database/migrations-roundtrip.spec.ts` | PASS |
| **Every `health.*` table has RLS + ≥1 policy** | `src/modules/identity/rls-coverage-matrix.spec.ts` | PASS — covers all 13 new tables |
| Permission catalogue ↔ DB parity (bidirectional) | `src/common/security/permission-catalogue-parity.spec.ts` | PASS — 12 new permissions, 3 new roles, 15 new grants all consistent |
| Least-privilege invariants (trustee read-only, pharmacy≠prescriber) | `src/common/security/permissions.spec.ts` | PASS |
| Endpoint security tier matrix | `src/common/security/endpoint-tier-matrix.spec.ts` | PASS — **323 endpoints, 299 PASS, 24 EXTERNAL_BLOCKED, 0 GAP** |
| CSRF route inventory (no unlisted `@Public` mutation) | `src/common/security/csrf-route-inventory.spec.ts` | PASS |
| Application boots with the two new modules wired | `src/test/e2e/app-boot.spec.ts` | PASS |

## 6. What was **not** run, and why

| Not run | Reason |
|---|---|
| Backend lint | Gate is broken (A1) — recorded, not fixed |
| Root `tsc --noEmit` | OOM in this sandbox (A2) |
| Playwright browser suite (`npm run test:browser`) | No browser provisioned in this environment |
| `npm run verify`, `npm run certify`, `npm run sbom`, `npm run scan:secrets` | Certification/deploy tooling; not required for this change and would imply deployment intent |
| Live integration tests against BEYU OS / HCM / Finance / DHIS2 / NHIF | No peers, no credentials, and none authorised |
| Real PostgreSQL multi-connection concurrency (`TEST_DATABASE_URL_SUPERUSER`) | 2 suites / 15 tests **skipped** by design when the variable is unset |
| Performance under production volume | Only the existing `performance.spec.ts` thresholds (PGlite) ran |
| Accessibility / Kiswahili coverage | No such suite exists |

## 7. Evidence artefacts regenerated by the run

`sectors/health/coverage/*.json` are committed by the repository and are written by the specs. They were **stale** before this change (endpoint registry: 92 endpoints, dated 2026-09-05) and are now regenerated to **323 endpoints** with the new modules included. This is the only place in the diff where non-source files changed; the diff is large because the previous artefacts predated several merged waves.

## 8. Honest summary

* 801 tests pass; 15 are skipped by design; **0 fail**.
* 50 new tests target the invariants that matter (ethics authority, consent gating, dataset release, Foundation independence, offline idempotency, tenant isolation).
* Two pre-existing gates (lint, root typecheck) are broken in this environment and are **not** claimed as passing.
* No test was added to paper over a defect: three real defects were found by the new tests during development (silent column-dropping on `insert()`, missing reference generation on `insertWith()`, a synchronous throw defeating `rejects`), and each was **fixed in the source**, not in the assertion.
