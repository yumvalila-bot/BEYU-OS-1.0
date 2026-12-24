# BEYU ROLLBACK AND RECOVERY

**Base commit:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66` · **Branch:** `arena/27eca6bc-beyu-os-1-0` · **PR:** #161

## 1. What this branch changes (so rollback is bounded)

| Change | Type | Reversible without data loss |
|---|---|---|
| `src/lib/offline/policy.ts` (new, pure) | capability | Yes — delete the file |
| `src/lib/agriculture/index.ts` (one call to that policy) | enforcement | Yes — delete the import and 8 lines |
| `src/lib/noelia/{embedding-spaces,retrieval-core,retrieval-bench}.ts`, `analytics/forecasting.ts` (previous cycle) | capability | Yes — delete the files |
| `src/lib/noelia/knowledge-retrieval.ts` (space-scoped vector loading + reporting) | repair | Yes — restore from `92cea2c`; **this re-opens the cross-space defect** |
| `package.json` (+1 script line `eval:retrieval`) | dev tooling | Yes |
| Tests + docs | evidence | Yes |
| Database schema / migrations | **none** | Nothing to unwind |

No migration was written or applied. No production artefact was produced.

## 2. Rollback procedures

### 2.1 Whole-branch rollback (preferred, simplest)

```bash
git revert --no-edit <commit-sha>        # or revert the range
# no migration to reverse; no data repair required
```
If the branch was never merged, simply close PR #161 and delete the branch.

### 2.2 Surgical rollback (keep the rest)

1. Delete `src/lib/offline/policy.ts`, `tests/offline/`, and remove the
   `evaluateOfflineActionClass` import + guard from
   `src/lib/agriculture/index.ts` → Agriculture sync returns to its `92cea2c`
   behaviour (transport checks, replay, staleness, audit unchanged throughout).
2. Delete `src/lib/noelia/{embedding-spaces,retrieval-core,retrieval-bench}.ts`,
   `src/lib/noelia/analytics/`, `scripts/noelia/`, and restore
   `src/lib/noelia/knowledge-retrieval.ts` and `tests/noelia/knowledge-retrieval.test.ts`
   from the base commit.
3. Remove the `eval:retrieval` script from `package.json`.
4. `npm ci` is unnecessary — no dependency moved.

### 2.3 Partial capability disable (no code removal)

| Capability | Disable by |
|---|---|
| Offline action policy enforcement | Remove the single `evaluateOfflineActionClass` guard in `acceptSyncEnvelope` (transport checks remain) |
| Retrieval benchmark | Delete the `eval:retrieval` script line; the module is not imported by application code |
| Forecasting engine | Nothing to disable — it has no registry entry, no route and no executor |
| Embedding-space strictness | Revert `knowledge-retrieval.ts` only; **note this restores silent cross-space comparison** — record that if taken |

## 3. Recovery scenarios

| Scenario | Recovery |
|---|---|
| Sync accepted a provisional mutation in error | The envelope row is persisted with status + audit; reverse the domain effect through the domain's own governed action path — never by editing history |
| Sync rejected a legitimate offline capture as stale | Re-capture online; the rejected envelope is retained (`REJECTED_STALE`) for audit; no data was lost on the server |
| A device holds unreconciled mutations | They remain provisional and unaccepted; the reconciliation is human, and the conflict verdict (`CONFLICT_STALE_WRITE`) names the version gap |
| Retrieval returns unexpected results after the boundary change | Confirm `vectorSpace`/`excludedVectors` in the snapshot first: a foreign-space corpus is now *reported* rather than silently ignored — re-index with the active model, do not disable the guard |
| Forecast used in a decision and later contradicted | The engine labels output `PREDICTED` with its input period, method, horizon and backtest metrics; the audit trail is the record of who relied on it |

## 4. What cannot be recovered by rollback

* A consequential action that was wrongly committed **while the guard was absent** —
  rollback of code does not undo data effects; use the domain's governed reversal.
* Time spent: prior provisional captures refused under the new policy cannot be
  "un-refused"; they must be re-captured.

## 5. Post-rollback verification

```bash
npx vitest run tests/noelia tests/agriculture tests/offline   # expect the suites that still exist to pass
NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit
```
After a full revert, expect the `92cea2c` baseline: NOELIA 768 passed / 0 failed,
agriculture 74 passed / 0 failed, no `tests/offline` suite.
