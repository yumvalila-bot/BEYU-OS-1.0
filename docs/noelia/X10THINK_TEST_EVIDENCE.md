# X10THINK — TEST EVIDENCE

**Baseline commit:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66`
**Branch tested:** `arena/27eca6bc-beyu-os-1-0`
**Date:** 2026-12-24 (UTC)
**Environment:** Node 22.22.3 · npm 10.9.8 · PostgreSQL 16.14 (repo's embedded harness) · `beyu_runtime` NOSUPERUSER/NOBYPASSRLS runtime role · `postgres` test role · migrations 0108 applied · roles + seed applied

Everything in this document was executed. Nothing is inferred from intent, and
nothing that could not be executed is reported as passing. The two commands that
matter are reproduced verbatim, together with the failures observed *before* the
environment was provisioned, because those failures are the default state of a
bare checkout and are not product defects.

---

## 1. Environment provisioning (executed, in order)

```
npm ci
npm run pg16:start                     # disposable PostgreSQL 16 cluster in ./pgdata
BEYU_ADMIN_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/beyu_os npm run migrate
npx tsx scripts/setup-db-role.ts
npm run db:setup-governance-role
npm run seed
```

`npm run migrate` applied the full migration set (through `0107_agriculture_foundation_force_rls.sql`,
fingerprint `8bd261036fc74096da561ca26749f2ec`). No production database was
involved at any point.

---

## 2. Baseline (commit `92cea2c`, before any change)

### 2.1 Unprovisioned environment — failures recorded, not hidden

| Command | Result |
|---|---|
| `npm test` (no `DATABASE_URL`) | 457 files: **168 failed / 223 passed / 66 skipped**; tests **743 failed / 4246 passed / 2156 skipped / 31 todo**. Root cause in every sampled failure: `DATABASE_URL is required`. Duration 376 s. |
| `npx vitest run tests/noelia` (migrated, **not** role-provisioned or seeded) | 64 files: **19 failed / 41 passed / 4 skipped**; tests **77 failed / 653 passed / 66 skipped**. |

### 2.2 Provisioned environment — the true baseline

```
npx vitest run tests/noelia --reporter=json
```

| Metric | Value |
|---|---|
| Test files | 228 |
| **Passed** | **768** |
| **Failed** | **0** |
| Skipped | 28 |
| Duration | ~68 s |

This is the baseline this programme is measured against. It is green **only** with
migrations + roles + seed applied.

---

## 3. After the change (this branch)

### 3.1 NOELIA suite

```
npx vitest run tests/noelia --reporter=json
```

| Metric | Baseline `92cea2c` | After | Delta |
|---|---|---|---|
| Test files reported | 228 | 251 | +23 |
| Passed | 768 | **820** | **+52** |
| Failed | 0 | **0** | 0 |
| Skipped | 28 | 28 | 0 |
| Duration | ~68 s | ~63 s | — |

The 52 new passing tests are exactly:

| File | Cases | What it proves |
|---|---|---|
| `tests/noelia/embedding-spaces.test.ts` | 14 | ES1–ES6: registry contents, comparability rule, guarded comparison returning `null`, exclusion accounting, adapter registration rules, non-overclaiming description |
| `tests/noelia/retrieval-bench.test.ts` | 11 | RB1–RB5: exact metric arithmetic, tenant isolation, determinism, bounds, degradation direction, attributable gains |
| `tests/noelia/forecasting.test.ts` | 24 | FC1–FC8: hand-checked method values, PREDICTED labelling, refusals, backtest baseline parity, **leakage proof**, interval basis, improvement gate, determinism |
| `tests/noelia/knowledge-retrieval.test.ts` (new §R7) | 3 | DB-backed: a real foreign-model row is excluded and reported; only the active space is scored; the active space is named |

### 3.2 Broader regression (architecture, registry, security, authorization, tenant isolation, system)

```
npx vitest run tests/architecture tests/registry tests/security tests/authorization tests/tenant-isolation tests/system
```

| Metric | Result |
|---|---|
| Test files | 226 |
| Passed | 836 |
| **Failed** | **1** |
| Skipped | 32 |

The single failure:

| File | Test | Cause | Attribution |
|---|---|---|---|
| `tests/security/credential-history-scan.test.ts` | "passes on current history" | `::error::Shallow checkout: a history scan requires the reviewed history (fetch-depth: 0). Refusing to guess.` | **PRE-EXISTING / environmental.** This sandbox holds a depth-1 clone; CI checks out with `fetch-depth: 0`. The scanner correctly refuses to scan a grafted history. Not caused by this branch — the failure text is the scanner's own guard, not a credential finding. |

### 3.3 Static gates

| Gate | Command | Result |
|---|---|---|
| Typecheck | `NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit` | **clean**, exit 0 (default heap OOMs at ~1.9 GB — the 6144 MB budget is the one CI already pins) |
| Lint | `npx eslint <all changed source, script and test files>` | **clean** |
| Retrieval evaluation | `npm run eval:retrieval` | runs, prints measured metrics (see §4) |

### 3.4 Not run — and therefore not claimed

| Item | Status | Reason |
|---|---|---|
| Live Ollama / local model inference | **NOT_RUN** | No Ollama endpoint or model in this sandbox. Gateway contract tests pass; that is not live inference. |
| pgvector / ANN retrieval | **NOT_RUN (BLOCKED)** | Extension unavailable on this PostgreSQL build; code degrades and says so. |
| `next build` / production bundle | **NOT_RUN** | Not required to validate pure engines; CI owns it. |
| Playwright browser suite | **NOT_RUN** | No browser UI was changed by this cycle. |
| GitHub CI | **NOT_RUN** | Runs on GitHub after the PR opens. |
| Production verification of any kind | **NOT_RUN** | Prohibited by the programme. |

---

## 4. Measured retrieval benchmark (executed, recorded)

```
npm run eval:retrieval
```

Deterministic, offline, synthetic corpus `synthetic-institutional-v1` (5 queries, k=5):

| Vector candidate scope | recall@5 | precision@5 | MRR | Verdict | Unauthorized retrievals | Cross-tenant candidates excluded |
|---|---|---|---|---|---|---|
| `TEXT_MATCHED` (production parity) | 80.0 % | 80.0 % | 80.0 % | `NO_MEASURABLE_DIFFERENCE` | **0** | 11 |
| `ALL_AUTHORIZED` (wider channel) | 80.0 % | **30.0 %** | 80.0 % | `NO_MEASURABLE_DIFFERENCE` | **0** | 11 |

Interpretation, stated plainly:

* At production candidate scope the lexical vector channel **adds no recall** over a
  stemmed lexical baseline. This is the honest baseline any neural adapter must beat.
* Widening the candidate set does not help and **costs 50 points of precision** —
  low-similarity documents are served. The harness reports the dilution instead of
  presenting the gain.
* On a two-document synonym fixture the wider channel *appears* to improve recall
  (0 → 1). The test asserts that the hit arises from character n-gram overlap
  (`disorder`/`documented`), NOT from knowing `kidney ≈ renal`, and that the report
  carries the "not a neural encoder" limitation. That gain must never be quoted as
  semantic recall.
* Cross-tenant content was never retrieved in any configuration.

These numbers are the benchmark's output, not a claim about production `ts_rank`
ranking. See the report's own `limitations`.

---

## 5. Security assertions exercised by the new tests

| Assertion | Test | Result |
|---|---|---|
| A vector from another space is never scored | `embedding-spaces.test.ts` ES3, `knowledge-retrieval.test.ts` R7 | PASS |
| Cross-space comparison returns `null` (never a number) | ES2/ES3 | PASS |
| Equal width ≠ comparable space | ES2 | PASS |
| Foreign-model rows are reported, not silently dropped | R7 + E4 | PASS |
| Re-registering a space at a different width is refused | ES5 | PASS |
| Cross-tenant documents never reach a result set | RB2 | PASS |
| An empty expectation scores 0 recall, never 1 | RB1 | PASS |
| Forecasting refuses rather than inventing data | FC3 | PASS |
| No future data influences a forecast (leakage proof) | FC5 | PASS |
| Results contain no clock/timestamp (determinism) | RB4, FC8 | PASS |
| Planner/executor authority unchanged | no registry, tool or brain-reach edits | verified by diff |

Synthetic data only. No institutional corpus, personal record, clinical record or
financial record was used in any fixture.
