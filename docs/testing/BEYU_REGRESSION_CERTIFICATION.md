# BEYU REGRESSION CERTIFICATION

**Base commit:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66` · **Branch:** `arena/27eca6bc-beyu-os-1-0` · **PR:** #161
**Environment:** Node 22.22.3 · npm 10.9.8 · PostgreSQL 16.14 (embedded harness, migrations to 0107, roles + seed applied) · 3.9 GB RAM · runtime role `beyu_runtime` (NOSUPERUSER/NOBYPASSRLS), test role `postgres`

Only executed results appear here. Anything not run is listed as `NOT TESTED` with
the reason. No test was deleted, skipped, weakened or mocked to obtain a pass.

## 1. Results

| Gate | Command | Result | Attribution |
|---|---|---|---|
| NOELIA suite (provisioned) | `npx vitest run tests/noelia` | **820 passed / 0 failed / 28 skipped** | baseline was 768/0; +52 from the previous cycle |
| Offline policy suite (new) | `npx vitest run tests/offline` | **24 passed / 0 failed** | new this cycle |
| Agriculture suite (regression after wiring the policy) | `npx vitest run tests/agriculture` | **74 passed / 0 failed / 15 skipped** (22 files) | proves the sync-envelope wiring changed no behaviour |
| Architecture / registry / security / authorization / tenant-isolation / system | targeted `vitest run` | 836 passed / **1 failed** / 32 skipped | the failure is `credential-history-scan` refusing a **shallow clone** (`fetch-depth: 0`) — environmental, pre-existing |
| Full suite with **no** database | `npm test` | 168 files / 743 tests failed (`DATABASE_URL is required`) | environmental; the default state of a bare checkout |
| Typecheck | `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit` | clean | exit 0 |
| Lint | `npx eslint <changed files>` | clean | no findings |
| Production build | `npm run build` | **NOT TESTED** — `next build` compiled (`✓ 37.3s`) then the in-build TypeScript step failed with **no diagnostic**; a concurrent `tsc` was OOM-killed. Sandbox has 3.9 GB RAM vs CI's 6144 MB heap | environmental; CI runs this gate on the PR |
| Retrieval evaluation | `npm run eval:retrieval` | runs; measured metrics recorded in `docs/noelia/X10THINK_TEST_EVIDENCE.md` §4 | — |
| Playwright / browser suite | — | **NOT TESTED** | no UI changed in this cycle; sandbox has no browser install |
| Flutter mobile suite | — | **NOT TESTED** | `mobile/` not built here |
| CI on PR #161 | GitHub Actions | partial at time of writing: committed-secret scan ✅, migration validation ✅, registry/route-policy/schema ✅, P3 release governance ✅, Vercel preview ✅; **Root BEYU OS PostgreSQL gate still running** | recorded as in-progress, not as passing |

## 2. Institutional regression checks

| Check | Method | Result |
|---|---|---|
| Family Trust / Holding / Country / OpCo hierarchy unchanged | diff inspection: no entity, equity or ownership file touched | PASS (no change) |
| Foundation independence | `FOUNDATION_GRANT_DECISION` PROHIBITED offline (test) + no Foundation code touched | PASS |
| Family Office is oversight, not ownership | no family-office file touched | PASS (no change) |
| Finance OS ledger integrity | no finance file touched; `FINANCIAL_POSTING` PROHIBITED offline (test) | PASS |
| CAP_POSTING fail-closed | no control-plane change; offline posting refused | PASS |
| HCM employee master | no HCM file touched | PASS (no change) |
| Health clinical authority | `CLINICAL_FINAL_DECISION` PROHIBITED offline (test) | PASS |
| NOELIA single identity / HIVE single orchestrator | no registry, brain-contract or orchestrator edit | PASS (no change) |
| AI cannot approve institutional decisions | no new tool/permission; offline approvals refused | PASS |
| A7 external execution prohibition | `EXTERNAL_EXECUTION_A7` PROHIBITED offline (test) | PASS |
| Audit integrity | audit chain suites pass; sync accept/reject/replay all audited | PASS |
| Tenant / legal-entity isolation | isolation suites pass; retrieval benchmark: 0 unauthorized retrievals | PASS |

## 3. Failure injection

| Scenario | Method | Result |
|---|---|---|
| Prohibited action attempted offline | unit tests | REFUSED as designed |
| Revoked device | unit test | REFUSED before action class |
| Expired / over-long offline authorization | unit tests | REFUSED |
| Clock skew / stale envelope | unit tests + existing agriculture stale test | REFUSED; `REJECTED_STALE` evidence preserved |
| Duplicate envelope | existing agriculture replay test | `DUPLICATE_REPLAY` → original outcome |
| Unversioned / stale write | unit tests | REFUSED, surfaced to human |
| Database unavailable | **NOT TESTED** in this cycle | would require fault injection at the harness level |
| Model/provider unavailable | covered by existing gateway suites (prior cycle) | degraded mode asserted there, not re-run here |
| Malicious file upload | **NOT TESTED** | no upload path changed |

## 4. Certification statement

* Existing BEYU functionality is **not** shown to be broken by this branch: the
  NOELIA, agriculture, architecture, authorization and isolation suites pass.
* This is **not** a security certification, **not** a production readiness
  certification, and **not** evidence of end-to-end functionality for any component
  marked `NOT TESTED` above.
* The production build gate is owned by CI; its result must be read from the PR, not
  from this document.
