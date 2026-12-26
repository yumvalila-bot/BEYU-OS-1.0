# X10THINK — BRAIN UPGRADE MATRIX

**Baseline:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66` · **Branch:** `arena/27eca6bc-beyu-os-1-0`

One identity (NOELIA), one orchestrator (HIVE), eight governed capability domains.
No brain was added, removed or reordered. No second registry, gateway, memory store,
policy engine or graph was created. Nothing in this matrix grants a new authority:
capability reach is an intersection with the caller's authorized tools, as before.

---

## 1. What each brain gained

| # | Brain | Canonical owner | Change in this cycle | Authority boundary |
|---|---|---|---|---|
| 01 | EXECUTIVE | `cognitive/brain-contracts.ts` (declaration), `cognitive/scenario-engine.ts` | None directly. Enabler only: the new forecasting engine gives Executive-facing analysis a deterministic way to produce a *PREDICTED* figure that is scored against naive — but it is **not** wired into the registry, so no brain can invoke it yet. | ADVISORY, unchanged |
| 02 | INSTITUTIONAL | `cognitive/world-model.ts`, `cognitive/decision-memory.ts`, `cognitive/knowledge-graph.ts` | None. Temporal relationship modelling deferred (gap plan G5). | READ_ONLY, unchanged |
| 03 | KNOWLEDGE | `knowledge-retrieval.ts`, `knowledge-indexer.ts`, `embeddings.ts`, **new** `embedding-spaces.ts`, **new** `retrieval-core.ts` | **Substantive.** The vector channel now scores inside exactly one embedding space; foreign-space rows are reported (`excludedVectors`) instead of being silently dropped or silently compared; the active space is named in every snapshot. Retrieval primitives were extracted to a DB-free module so they can be evaluated and tested without a database. | READ_ONLY, unchanged |
| 04 | ANALYTICAL | `cognitive/scenario-engine.ts`, **new** `analytics/forecasting.ts` | **New capability surface (engine-level).** Deterministic forecasting with rolling-origin backtesting, MASE against a naive baseline, empirical residual intervals, and refusal on insufficient/flat/non-finite series. Advisory only; cannot post, allocate or instruct Finance OS. | ADVISORY, unchanged |
| 05 | OPERATIONAL | `hive-runtime.ts`, `workflows.ts`, `scheduler-service.ts` | None. No competing workflow engine introduced; SimPy/OR-Tools/Temporal/LangGraph all rejected (gap plan §3). | unchanged |
| 06 | LEARNING | `cognitive/learning.ts` (golden cases, regression, corrections) | **Evaluation extended outside the LLM plane:** `retrieval-bench.ts` measures retrieval (recall@k, precision@k, MRR, unauthorized retrieval rate) deterministically; the forecasting engine self-scores against naive. No autonomous learning, no self-approval, no policy mutation. Promptfoo/Ragas/DSPy/MLflow rejected as duplicative or ungoverned. | unchanged boundaries |
| 07 | COLLECTIVE | `cognitive/council.ts` | None — PR #148 owns this file; editing it would risk a semantic merge conflict. Evidence-triangulation improvements deferred. | ADVISORY, unchanged |
| 08 | PERSONAL_CONTEXT | `personalization.ts`, `context-resolver.ts`, memory modules | None. Personal/enterprise separation untouched; no cross-boundary promotion introduced. | unchanged |

---

## 2. Capability registry impact

| Question | Answer |
|---|---|
| Were tools added to `default-tools.ts`? | **No.** No new capability was registered, so no new permission, approver role or audit contract was created. |
| Were brain `capabilityReach` lists edited? | **No.** Reach remains a maximum, intersected with authorization at dispatch. |
| Does anything new execute through HIVE? | **No.** The two new engines are pure functions with no executor, no side effects and no registry entry. They cannot be invoked by a model, a tool or an endpoint. |
| Does this widen NOELIA's authority in any way? | **No.** No new permission code, no new approver, no A7 external execution, no self-elevation path. |
| Does it create a competing anything? | **No** — see the independent review section of `X10THINK_IMPLEMENTATION_REPORT.md`. |

---

## 3. Epistemic labels, preserved and used

The engines do not introduce a parallel vocabulary. They reuse the existing one and
add nothing to it:

| Label | Where it appears in the new code |
|---|---|
| `RECORDED` / `ESTIMATED` / `SIMULATED` / `UNKNOWN` | `ForecastRequest.inputProvenance`, propagated into assumptions |
| `PREDICTED` | `ForecastResult.resultClass` (literal type) and every `ForecastOutput.value` |
| `SIMULATED` | unchanged (`scenario-engine.ts`) |
| `UNAVAILABLE` | forecasting refuses rather than emitting a zero; retrieval reports `excludedVectors` rather than an empty channel |

A forecast can never be rendered as a record: `resultClass` is a literal, the output
is documented as advisory, and no code path writes it to a ledger table.

---

## 4. Known limits of the changed brains (stated, not hidden)

1. **KNOWLEDGE** — the vector channel remains *lexical*. The benchmark measured
   **NO_MEASURABLE_DIFFERENCE** in recall against a stemmed lexical baseline at
   production candidate scope, and demonstrated that widening the candidate set
   *lowers precision*. No semantic claim is made anywhere in the code or the UI.
2. **ANALYTICAL** — forecasting is univariate and deterministic. It does not model
   covariates, regime changes or events. Backtest folds on short series are few and
   indicative only.
3. **LEARNING** — the benchmark is an approximation of the SQL channels; it can
   compare channel sets, but it cannot certify production ranking.
