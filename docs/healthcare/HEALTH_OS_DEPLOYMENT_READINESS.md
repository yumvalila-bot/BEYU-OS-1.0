# HEALTH OS — Deployment Readiness

**Verdict: NOT READY FOR PRODUCTION. CONDITIONALLY READY FOR HUMAN REVIEW.**
*(Second commit: the two broken CI gates and the tenant-parent integrity gap were closed. Third commit: patient merge implemented and tested; `search` tested; five PHI read paths hardened. What remains is institutional — clinical sign-off, DPIA, regulatory verification, a restore drill — and duplicate detection. No gate is failing.)*
No deployment was performed. No production database, secret, DNS record, Vercel setting, environment variable, payment gateway or auth setting was touched. No production migration was run.

---

## 1. Readiness matrix

| Dimension | State | Evidence | Blocker for production? |
|---|---|---|---|
| Code compiles (sector) | **PASS** | `tsc --noEmit` exit 0 | No |
| Test suite (sector) | **PASS** | 892 passed / 0 failed / 15 skipped (907 collected, 6 shards) | No |
| Migrations additive + reversible | **PASS** | `migrations.spec`, `migrations-roundtrip`; 054/055/056 each have `.down.sql` | No |
| RLS coverage on new tables | **PASS** | `rls-coverage-matrix` + non-owner adversarial spec | No |
| Permission parity | **PASS** | `permission-catalogue-parity` | No |
| Endpoint security classification | **PASS** | 323 endpoints, 0 implementable gaps | No |
| Frontend builds | **PASS** (pre-change) | `tsc` + vitest 20/20; no frontend code changed | No |
| Lint gate | **PASS** | `npm run lint` → 0 problems in 120 files (A1 fixed) | No |
| Root typecheck | **PASS** | `npm run typecheck` (3200 MB heap) → exit 0 in 89 s (A2 fixed) | No |
| Clinical sign-off | **ABSENT** | no clinician has signed the safety case | **Yes — absolute** |
| Regulatory verification | **ABSENT** | every TZ item `UNVERIFIED` | **Yes — absolute** |
| Data-protection impact assessment | **ABSENT** | none on file | **Yes** |
| Backup/restore drill | **ABSENT** | no evidence of a restore test | **Yes** |
| Penetration test | **ABSENT** | none | **Yes** |
| Monitoring/alerting for the new domains | **ABSENT** | outbox monitoring exists; no domain alerts | Recommended |
| UI for the new domains | **ABSENT** | backend-only | Not for API use; yes for clinical use |
| Offline client | **ABSENT** | server contract only | Not for online use |
| Licensing of the sector (AGPL-3.0) confirmed by counsel | **UNVERIFIED** | declared in `package.json` only | **Yes — legal** |

## 2. What "conditionally ready for human review" means here

A reviewer can safely:

1. Read the diff: 3 migrations (+downs), 2 modules (service/controller/module), one additive helper (`ResourceKit.newReference`), one permission-catalogue extension, `app.module.ts` wiring, 3 spec files, 20 documents, regenerated coverage artefacts.
2. Run the suite using the documented sharding and reproduce 801/0/15.
3. Inspect the invariants in SQL (13 tables, `CHECK` list in the domain model).
4. Re-run the isolation spec as a non-owner role.
5. Merge or reject **without** any production effect: nothing here deploys itself, and the two new modules add routes but change no existing route's behaviour.

A reviewer cannot conclude: that the sector is clinically validated, that Tanzania regulatory obligations are met, that the offline story works in the field, or that the platform is ready for patients.

## 3. Pre-merge checklist (this change)

- [x] Branch is the session branch `arena/50972e96-beyu-os-1-0`; no force-push; no direct push to `main`
- [x] Existing branches, PRs, worktrees and stashes untouched (25 open PRs inspected, none duplicated)
- [x] Additive migrations only; no historical migration edited
- [x] No secret, credential, DNS, Vercel, payment or auth configuration touched
- [x] No paid service or dependency activated
- [x] Tests added and executed; failures disclosed
- [x] Documentation states limitations rather than aspirations
- [ ] Human review of the clinical safety case (CMO) — **outstanding**
- [ ] Legal review of AGPL-3.0 posture — **outstanding**
- [ ] Legal/regulatory verification of TZ items — **outstanding**

## 4. Pre-deployment checklist (not satisfied today)

1. ~~Fix A1 (lint) and A2 (root typecheck)~~ — **done**: both gates run and pass.
2. ~~Migration 057: re-attach the tenant-parent trigger catalog-wide and prove it per table~~ — **done**: 9 coverage/enforcement tests, incl. non-patient FK columns.
3. ~~Close or formally accept **CR-1 / P10** (patient merge)~~ — **done**: the merge capability now exists with four-eyes review, open-encounter refusal and an audited revert (19 tests); `search` is tested (6) and its RLS-only read path fixed (A13). The residual of CR-1 is duplicate **detection**, which stays human.
4. ~~Fix MTUHA zero-on-failure~~ — **done**: both paths fail closed and now have regression tests. Remaining: **no verified official MTUHA indicator set**, so no MTUHA report may be submitted for a real facility.
5. Clinical safety case signed by the CMO; DPIA completed; retention policy decided.
6. Restore drill executed and evidenced; monitoring/alerting defined for research and outreach events.
7. Ethics authority naming confirmed; `research:ethics` / `research:data_release` holders named per facility.
8. Foundation approval-reference custody defined by the Foundation itself.
9. Staging deployment with synthetic data only; then a controlled pilot with explicit institutional authorisation.
10. Only then: production migration, with a reviewed recovery plan (the `.down.sql` files exist, which is necessary but not sufficient). **Note on 057's down**: it drops the canonical triggers so the historical rollback chain can complete — a partial rollback must re-apply idempotent migration 030 immediately.

## 5. Rollback position

* Code: revert the merge commit; the modules are additive and register no shared provider state.
* Schema: `054`, `055`, `056` each ship a `.down.sql` that drops only their own objects (children first) and, for 056, deletes only the grants/permissions/roles it created and only if unreferenced.
* Data: research/outreach tables are new, so a down-migration destroys only data created by the new capability. **That is still production data loss** — a down-migration is not a business rollback; a restore from backup is. No restore drill has been evidenced.
* Migration **057** is behavioural, not additive: its `down.sql` restores the pre-057 function body **and drops the canonical tenant-parent triggers** (required, or 026's historical `DROP FUNCTION` fails). Rolling back 057 alone therefore leaves tables 001–033 unguarded until `030_add_tenant_fk_integrity_triggers.up.sql` is re-applied. That instruction is in the down file itself.
* Nothing outside `sectors/health/backend` and `docs/healthcare` is affected.

## 6. Honest statement

The strongest true sentence available today is: *"Two first-class clinical domains were added with enforced governance invariants, the full sector suite passes with 50 new tests, and everything that remains is written down."* It is **not** "Health OS is ready".
