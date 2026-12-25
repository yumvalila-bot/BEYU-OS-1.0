# X10THINK — ZERO-COST REGISTER

**Baseline:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66` · **Branch:** `arena/27eca6bc-beyu-os-1-0`

This register records the financial impact of this programme, verified from the
diff rather than from intent. The canonical policy remains
`src/lib/noelia/zero-cost-policy.ts`; this document does not restate or reinterpret
it.

---

## 1. Compliance statement

| Requirement | Result | Evidence |
|---|---|---|
| $0 additional software subscriptions | **Satisfied** | `package.json` `dependencies`/`devDependencies` unchanged; `package-lock.json` unchanged |
| $0 paid AI APIs | **Satisfied** | No provider client added; no endpoint called |
| $0 paid inference | **Satisfied** | All new code is arithmetic and string processing |
| $0 paid vector databases | **Satisfied** | Vector storage remains the existing `noelia_knowledge_embeddings` table |
| $0 paid memory services | **Satisfied** | No memory service added; Hindsight rejected |
| $0 paid graph databases | **Satisfied** | Relational World Model unchanged; Graphiti/AGE rejected |
| $0 paid monitoring services | **Satisfied** | No telemetry pipeline added; MLflow/OTel collector rejected |
| $0 paid evaluation services | **Satisfied** | Evaluation is in-repo and deterministic |
| $0 mandatory commercial SaaS | **Satisfied** | No new service of any kind |
| $0 mandatory cloud provisioning | **Satisfied** | No infrastructure change |
| $0 credit-card trials | **Satisfied** | No account created; `TRIAL` remains blocked by policy |
| $0 automatic paid fallback | **Satisfied** | No fallback path added; if a local model is unavailable the engines refuse or degrade, they never substitute a paid provider |
| No automatic model downloads | **Satisfied** | No model referenced or fetched |

---

## 2. Cost classification of everything touched

| Component | Classification | Note |
|---|---|---|
| `src/lib/noelia/embedding-spaces.ts` | `LOCAL_FREE` | Pure TypeScript; no weights, no network |
| `src/lib/noelia/retrieval-core.ts` | `LOCAL_FREE` | Pure TypeScript |
| `src/lib/noelia/retrieval-bench.ts` | `LOCAL_FREE` | Uses the existing in-repo lexical embedder |
| `src/lib/noelia/analytics/forecasting.ts` | `LOCAL_FREE` | Pure arithmetic |
| `src/lib/noelia/knowledge-retrieval.ts` (modified) | `LOCAL_FREE` | One additional grouped `count(*)` per retrieval when the vector channel runs |
| `scripts/noelia/retrieval-benchmark.ts` | `LOCAL_FREE` | Local CLI |
| Tests / docs | `LOCAL_FREE` | No runtime cost |

No component introduced by this programme can transition to `PAID`: there is no
billing relationship, no provider client, no account and no credential.

---

## 3. Runtime cost actually introduced

| Dimension | Change | Assessment |
|---|---|---|
| Storage | **0 bytes** | No new table, column, index or migration. Vectors continue in the existing table. |
| RAM | Negligible | The benchmark holds a handful of synthetic documents; the forecasting engine holds one numeric array. |
| CPU | Negligible | Backtests are bounded (≤12 folds, ≤60 steps). |
| Network | **0 requests** | No outbound call was added anywhere. |
| Additional DB work | One grouped `count(*)` per hybrid retrieval, over the same authorized candidate set the vector channel already reads | Bounded by the same row-set and RLS predicates; no full-table scan, no new join |
| GPU | None | No requirement |
| Model downloads | None | None referenced |
| Mobile bundle | Unchanged for the app | The engines are server-side modules; nothing was imported into a client bundle |
| Recurring cost | **$0** | Nothing billable was added |

### 3.1 The one honesty caveat, preserved

`ZERO_COST_ATTESTATION` in `zero-cost-policy.ts` states `accountBillingVerified:
false` and `existingInfrastructureCostStatus: "NOT_INSPECTED"`. That remains true:
this programme certifies that **it added no cost**, not that the platform's hosting
bill is zero. Any surface that renders "zero cost" must keep rendering that
limitation.

---

## 4. Existing cost controls — verified untouched

| Control | Path | Status |
|---|---|---|
| Fail-closed cost verdict (`UNKNOWN` → denied) | `zero-cost-policy.ts` | unchanged |
| Remote inference default-off | `BEYU_ALLOW_REMOTE_AI_INFERENCE` default false | unchanged |
| FREE_HOSTED requires human verification + explicit authorization | `zero-cost-policy.ts` | unchanged |
| No paid fallback when local inference fails | provider gateway | unchanged |
| `TRIAL` / `PAID` blocked | `zero-cost-policy.ts` | unchanged |
| CAP_POSTING remains fail-closed | finance control plane | untouched by this programme |
