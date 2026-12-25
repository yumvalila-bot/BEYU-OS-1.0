# X10THINK — REPOSITORY REALITY AUDIT

**Repository:** `yumvalila-bot/BEYU-OS-1.0` (canonical)
**Audited commit:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66` (`main`, merged PR #156)
**Audit date:** 2026-12-24 (UTC)
**Branch created from that commit:** `arena/27eca6bc-beyu-os-1-0`
**Programme:** X10THINK — Governed Zero-Cost Cognitive Intelligence Upgrade (second X10THINK cycle; the first delivered the multimodal/healthcare layer at `92cea2c`)

**Rule applied throughout this document:** every row records what was *inspected
and executed* in this environment. A capability is never marked verified because a
document says so. Where verification was impossible, the row says so and explains
why. Documentation is treated as a claim to be checked, not as evidence.

---

## 1. Environment actually used

| Item | Value |
|---|---|
| Node.js | 22.22.3 |
| npm | 10.9.8 |
| PostgreSQL | 16.14 (embedded harness `npm run pg16:start`, disposable cluster in `pgdata/`) |
| Database provisioning | `npm run migrate` (0108 migrations applied), `scripts/setup-db-role.ts`, `npm run db:setup-governance-role`, `npm run seed` |
| Runtime role | `beyu_runtime` (NOSUPERUSER, NOBYPASSRLS) via `DATABASE_URL` |
| Test role | `postgres` via `BEYU_TEST_DATABASE_URL` (as `.github/workflows/ci.yml` does) |
| Package manager / lockfile | npm + `package-lock.json` (unchanged by this programme) |
| Typecheck | `NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit` → **clean** |
| Lint | `npx eslint <changed files>` → **clean** |

Nothing in this audit touched a production database, production deployment,
DNS, Vercel configuration, billing or any secret. The PostgreSQL instance above is
a local disposable harness created by the repository's own script.

---

## 2. Baseline test evidence (before any change)

Command (same environment as §1):

```
npx vitest run tests/noelia --reporter=json
```

| Metric | Baseline at `92cea2c` |
|---|---|
| Test files reported by the runner | 228 |
| Tests passed | **768** |
| Tests failed | **0** |
| Tests skipped | 28 |
| Duration | ~68 s |

Two earlier runs are recorded here because they are the reason the baseline is
trustworthy rather than convenient:

1. `npm test` with **no** `DATABASE_URL` → 168 files failed / 743 tests failed
   (`DATABASE_URL is required`). Those failures are environmental, not product
   defects, and they are the default state of a bare checkout.
2. `npx vitest run tests/noelia` **before** running `scripts/setup-db-role.ts`,
   `db:setup-governance-role` and `seed` → 19 files failed. After provisioning and
   seeding, 0 failed.

Conclusion: the NOELIA suite is green at `92cea2c` **only** on a properly
provisioned PostgreSQL 16 with migrations, roles and seed applied. Any claim of
green CI that omits that context is not comparable.

---

## 3. Architecture discovered (verified in source)

| Layer | Canonical owner (verified path) | Status |
|---|---|---|
| Single AI identity | `src/lib/noelia/cognitive/brain-contracts.ts` → `NOELIA_CANONICAL_IDENTITY` | VERIFIED (source + tests) |
| Eight brains | `NOELIA_BRAIN_IDS` / `NOELIA_BRAINS` in the same file (EXECUTIVE, INSTITUTIONAL, KNOWLEDGE, ANALYTICAL, OPERATIONAL, LEARNING, COLLECTIVE, PERSONAL_CONTEXT) | VERIFIED |
| Sole orchestrator (HIVE) | `src/lib/noelia/hive-runtime.ts`, dispatch through `NoeliaToolRegistry` (`src/lib/noelia/tool-registry.ts`) | VERIFIED |
| Capability registry | `src/lib/noelia/default-tools.ts` (declaration + handler pairs) | VERIFIED; **no hardcoded count asserted here** |
| Workforce profiles | `src/lib/noelia/cognitive/workforce.ts` | VERIFIED |
| World model | `src/lib/noelia/cognitive/world-model.ts` (relational, no graph DB) | VERIFIED |
| Decision memory | `src/lib/noelia/cognitive/decision-memory.ts` (institution decisions ≠ AI decisions) | VERIFIED |
| Council | `src/lib/noelia/cognitive/council.ts` | VERIFIED |
| Scenario engine | `src/lib/noelia/cognitive/scenario-engine.ts` (deterministic, `resultClass: "SIMULATION"`) | VERIFIED |
| Learning/evaluation | `src/lib/noelia/cognitive/learning.ts` (golden cases, regression, correction proposals) | VERIFIED |
| Memory | `src/lib/noelia/memory.ts`, `enterprise-memory.ts`, `personalization.ts`, `context-resolver.ts` | VERIFIED |
| Knowledge retrieval | `src/lib/noelia/knowledge-retrieval.ts` (LEXICAL + FUZZY + VECTOR, RRF fusion) | VERIFIED |
| Knowledge indexer | `src/lib/noelia/knowledge-indexer.ts` ((source, chunk, model) idempotency, STALE marking) | VERIFIED |
| Embeddings | `src/lib/noelia/embeddings.ts` (`beyu-local-lexical-v1`, 256 dims) and `semantic-embeddings.ts` (`beyu-local-semantic-v1`, 64 dims) | VERIFIED |
| Zero-cost policy | `src/lib/noelia/zero-cost-policy.ts` (fail-closed; `UNKNOWN` is blocked) | VERIFIED |
| Provider gateway | `src/lib/noelia/model-gateway.ts`, `model-provider.ts`, `ollama-provider.ts`, `ollama-config.ts` | VERIFIED (source); **live inference NOT RUN** |
| Multimodal | `src/lib/noelia/multimodal/*`, `src/lib/noelia/voice/*` | VERIFIED as prior-cycle code |
| Observability | `src/lib/noelia/observability.ts` | VERIFIED |
| Database schema | `src/db/schema/noelia-cognitive.ts`, migrations `drizzle/**` (0108 max) | VERIFIED |
| CI | `.github/workflows/ci.yml` (PostgreSQL 16 service, runtime/test credential separation) | VERIFIED |

### 3.1 Duplicate-implementation check (performed before writing code)

Searched `src/lib/noelia`, `src/app/api/v1/ai` and `tests/noelia` for: `forecast`,
`backtest`, `benchmark`, `recall@`, `serviceWorker`, `indexedDB`, `temporal`,
`lineage`, `offline`.

| Candidate duplication risk | Finding |
|---|---|
| A second orchestrator | None found. HIVE/registry remains the only dispatch point. |
| A second model gateway | None found (`model-gateway` + providers only). |
| A second memory store | None found. `memory.ts` + `enterprise-memory.ts` + `noelia_*` tables remain canonical. |
| A second retrieval path | None found. `memory.ts#retrieveGovernedMemory` (canonical gate) + `knowledge-retrieval.ts` (hybrid channels) only. |
| Forecasting | **No forecasting or backtesting exists anywhere** (`grep -ril backtest src` → 0 hits). |
| Retrieval benchmarking | **No retrieval quality measurement exists** (`recall@` → 0 hits; `benchmark` only in unrelated contexts). |

---

## 4. Capability matrix

Status vocabulary is the programme's: `IMPLEMENTED_AND_TESTED`,
`IMPLEMENTED_UNVERIFIED`, `PARTIALLY_IMPLEMENTED`, `DECLARED_ONLY`, `MOCK_OR_STUB`,
`MISSING`, `DUPLICATE`, `INCOMPATIBLE`, `BLOCKED`, `NOT_APPLICABLE`.

| Capability | Canonical owner | Status at `92cea2c` | Evidence | This cycle |
|---|---|---|---|---|
| Eight brain contracts | `cognitive/brain-contracts.ts` | IMPLEMENTED_AND_TESTED | `tests/noelia/cognitive-core.test.ts`, `eight-brain-scenario.test.ts` | preserved, unchanged |
| HIVE single dispatch | `tool-registry.ts`, `hive-runtime.ts` | IMPLEMENTED_AND_TESTED | `cognitive-registry.test.ts`, `agent-surface-guard.test.ts` | preserved, unchanged |
| Zero-cost fail-closed | `zero-cost-policy.ts` | IMPLEMENTED_AND_TESTED | `zero-cost-*` suites | preserved, unchanged |
| World model (relational, epistemic states) | `cognitive/world-model.ts` | IMPLEMENTED_AND_TESTED | `cognitive-integration.test.ts` | unchanged |
| Temporal/historical world-model queries | `cognitive/world-model.ts` | PARTIALLY_IMPLEMENTED (`asOf` effective-date gating; no relationship start/end modelling) | source inspection | deferred (see gap plan) |
| Decision memory + supersession chain | `cognitive/decision-memory.ts` | IMPLEMENTED_AND_TESTED | `cognitive-core.test.ts` | unchanged |
| Council deliberation + dissent | `cognitive/council.ts` | IMPLEMENTED_AND_TESTED | `cognitive-sim-council-learning.test.ts` | unchanged |
| Lexical + fuzzy + vector retrieval | `knowledge-retrieval.ts` | IMPLEMENTED_AND_TESTED | `knowledge-retrieval.test.ts` (18 cases at baseline) | **extended** (embedding-space boundary) |
| Embedding-space compatibility enforcement | — | **MISSING** (see §5.1) | source inspection | **implemented + tested** |
| Retrieval quality measurement (recall@k, MRR, leakage) | — | **MISSING** | `grep` evidence | **implemented + tested** |
| Neural embedding adapter | `semantic-embeddings.ts` is LEARNED_SEMANTIC (PPMI+SVD), not neural | PARTIALLY_IMPLEMENTED (honest lexical/semantic distinction) | module docs + tests | **contract added** (`embedding-spaces.ts`); no neural model introduced |
| pgvector / ANN index | — | BLOCKED (extension unavailable on the host; documented) | `embeddings.ts` header, `describeRetrieval()` | BLOCKED (unchanged) |
| Forecasting of any kind | — | **MISSING** (§5.2) | `grep -ril backtest` → 0 | **implemented + tested** |
| Time-aware backtesting / leakage control | — | **MISSING** | `grep` evidence | **implemented + tested** |
| Scenario simulation (deterministic) | `cognitive/scenario-engine.ts` | IMPLEMENTED_AND_TESTED | `cognitive-simulation-*` | unchanged |
| Optimization (LP/MIP/portfolio) | — | MISSING | grep | deferred |
| OCR / PDF / document intelligence | — | MISSING (no parser dependency present) | `package.json` has no such dep | deferred |
| Local LLM inference verification | `ollama-provider.ts` | IMPLEMENTED_UNVERIFIED (no live model in this sandbox) | source + gateway tests | NOT_RUN (see §7) |
| Speech (VAD, transcript assembly) | `voice/*` | IMPLEMENTED_UNVERIFIED as prior-cycle code | prior report | unchanged |
| Offline/PWA sync | `public/manifest.webmanifest` only; agriculture has a sync route | PARTIALLY_IMPLEMENTED (no service worker, no offline queue) | grep | deferred (see gap plan) |
| Observability | `observability.ts` | IMPLEMENTED_UNVERIFIED | source | unchanged |
| Cost register / licence register | — | MISSING (prose only) | docs | **added** (`X10THINK_ZERO_COST_REGISTER.md`, `X10THINK_LICENSE_REGISTER.md`) |

---

## 5. Defects found in this audit

Both are real, both are in the knowledge/analytics plane, and both were verified
by reading the exact code paths before changing anything.

### 5.1 Cross-space vector comparison in the retrieval path (fixed)

`knowledge-retrieval.ts` (at `92cea2c`):

* `loadVectors()` selected `noelia_knowledge_embeddings` rows with **no predicate
  on `embedding_model_id` or `embedding_dimensions`** — the table is explicitly
  keyed `(source, chunk, embedding_model_id)`, so it may legally hold several
  models' vectors at once.
* The query vector was always computed with `embedLocal()` (lexical, 256 dims).
* `decodeVector(row.vector)` used the default `expectedDimensions = 256`.

Consequences, in order of severity:

1. **Silent cross-space comparison.** Any future model that also produced 256
   dimensions (a very common width) would decode successfully and be
   cosine-compared against a lexical query vector. The score would look valid and
   mean nothing. This is precisely what the programme forbids: *"Never compare
   vectors from incompatible embedding models or dimensions."*
2. **Silent drop.** A vector at any other width (for example the repo's own
   64-dimension `beyu-local-semantic-v1`) was discarded by `decodeVector` with no
   diagnostic. An empty vector channel caused by a model mismatch was
   indistinguishable from a corpus that had never been indexed.

Fix: `src/lib/noelia/embedding-spaces.ts` (space registry, comparability rule,
guarded comparison, exclusion assessment) plus SQL predicates and reporting in
`knowledge-retrieval.ts`. Rows from other spaces are now **counted and reported**
in `RetrievalSnapshot.excludedVectors`, and the active space is named in
`RetrievalSnapshot.vectorSpace` / `describeRetrieval()`.

Evidence: `tests/noelia/embedding-spaces.test.ts` (14 cases) and
`tests/noelia/knowledge-retrieval.test.ts` §"embedding space boundary (TEST R7)"
(3 DB-backed cases that write a real foreign-model row in a rolled-back
transaction).

### 5.2 No forecasting could be produced or defended (added)

`grep -ril "backtest" src tests` returned **zero** hits at `92cea2c`. The
repository had recorded figures, a scenario engine and post-hoc analytics, but
nothing that could produce a forecast and score it against its own history. Any
statement of the form "the platform forecasts cash flow" was unsupported by code.

Fix: `src/lib/noelia/analytics/forecasting.ts` — deterministic methods
(NAIVE, SEASONAL_NAIVE, DRIFT, SES, OLS_TREND), expanding-window rolling-origin
backtesting, MASE/MAE/RMSE, an explicit improvement gate against the naive
baseline, empirical residual intervals, and refusal (not guessing) on
insufficient/flat/non-finite series. Evidence: `tests/noelia/forecasting.test.ts`
(24 cases, including a future-perturbation leakage proof).

---

## 6. What this audit did **not** establish

| Question | Answer |
|---|---|
| Does local LLM inference work here? | **NOT RUN.** No Ollama endpoint or model in this sandbox. The gateway's unit/contract tests pass; that is not live verification. |
| Is pgvector available? | **No** — the host PostgreSQL 16.14 build has no pgvector; the code degrades and says so. |
| Does production retrieval rank as the benchmark does? | **No.** The benchmark's lexical channel is token overlap, not `ts_rank`. The DB-backed suite is the authority on real ranking. |
| Are the neural/multimodal/voice capabilities verified end-to-end? | **No.** They are prior-cycle implementations whose tests pass; no hardware, model or network path was exercised in this cycle. |
| Is CI green on this branch? | **NOT RUN.** CI runs on GitHub. Local evidence is recorded in `X10THINK_TEST_EVIDENCE.md`. |
| Are open PRs from other agents affected? | Not modified. PRs #144, #147, #148, #149, #150, #155, #158, #159, #160 are open and were **not** touched; none owns this programme (see gap plan §1). |

---

## 7. Duplication risks identified for the *next* cycle

1. **Two embedding identities already exist** (`beyu-local-lexical-v1` 256-dim,
   `beyu-local-semantic-v1` 64-dim). The new registry makes them coexist safely,
   but only one may ever be indexed into a given store slice per space. A future
   "enable the semantic model for retrieval" change must re-index, not mix.
2. **Retrieval scoring exists twice by necessity** — SQL channels in production,
   an approximation in the benchmark. The approximation is confined to
   `retrieval-bench.ts`, declared in `limitations`, and must never be imported by
   application code. This is recorded so it is not "fixed" by merging them.
3. **Forecasting must not grow a second home.** `analytics-service.ts` (post-hoc
   metrics) and `family/office/capital-wealth/*` (recorded cash-flow figures) must
   consume `analytics/forecasting.ts` rather than reimplementing trend maths.
