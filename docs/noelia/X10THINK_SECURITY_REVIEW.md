# X10THINK — SECURITY REVIEW

**Baseline:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66` · **Branch:** `arena/27eca6bc-beyu-os-1-0`

Scope: the three work packages delivered by this programme — the embedding-space
boundary, the retrieval benchmark, and the deterministic forecasting engine — plus
the refactor that extracted DB-free retrieval primitives. Everything else in the
NOELIA plane was deliberately left alone.

---

## 1. Threat-focused review of each change

### 1.1 `embedding-spaces.ts` + the retrieval vector channel

| Threat | Before | After | Verdict |
|---|---|---|---|
| **Cross-space similarity (integrity)** | Any stored vector at 256 dimensions was cosine-compared to a lexical query vector, regardless of `embedding_model_id` | SQL predicates on `embedding_model_id` **and** `embedding_dimensions`; `compareVectorsInSpace()` returns `null` outside one space | **Closed** |
| **Silent drop (observability / trust)** | Foreign-width rows vanished through `decodeVector` returning `null` | `countExcludedVectors()` groups them; `RetrievalSnapshot.excludedVectors` reports model, width, row count and reason | **Closed** |
| **Cross-tenant leakage** | Authorization gates applied in SQL before scoring | Unchanged, and the new `countExcludedVectors()` applies **the same** gates + join, so it cannot become a corpus-size side channel | **Preserved** (tested: R7, RB2) |
| **Injection** | Tenant ids bound as parameters via `inArray`; no interpolation | Unchanged; the new grouped query uses the same parameterized predicates; the one raw fragment compares a column to a bound parameter (`ne(...)`) | **Preserved** |
| **Privilege escalation via registration** | N/A | `registerEmbeddingSpace()` is metadata only; it grants no execution, no authorization and cannot change the active space. Re-registration with a different width/encoding/family is refused | **Bounded** |
| **Distance-metric overflow** | `cosineSimilarity` clamps to [0,1] | Unchanged | **Preserved** |
| **Malformed stored vector** | `decodeVector` returns `null` → skipped | Same, with the width now taken from the active space explicitly | **Preserved** |

### 1.2 `retrieval-bench.ts`

| Threat | Assessment |
|---|---|
| Being mistaken for the production ranker | Module is not imported by any application module (`grep` verified); it is imported only by its test and by `scripts/noelia/retrieval-benchmark.ts`. Its `limitations` array states the approximation explicitly. |
| Data exfiltration | Reads only in-process fixtures; no network, no DB. |
| Institutional data exposure in fixtures | All fixtures are synthetic and labelled `disclosure: "SYNTHETIC"`. |
| Benchmark gaming (declaring a win that isn't) | The verdict is computed from measured metrics only; `MATERIAL_DELTA` (1 pt) is documented; the harness is allowed to output `NO_MEASURABLE_DIFFERENCE` and does so at production parity. |
| Tenant isolation in evaluation | Candidates are filtered by `tenantId` **before** scoring, and unauthorized retrievals are counted separately from relevance. |

### 1.3 `analytics/forecasting.ts`

| Threat | Assessment |
|---|---|
| Fabricated data (missing → 0) | Nulls are counted and excluded, never interpolated; the limitation is emitted. |
| Undefined arithmetic | Non-finite inputs are refused outright. |
| Future-data leakage | Expanding-window origins with strict `0..t` / `t+1` split; proven by test FC5. |
| Forecast presented as a record | `resultClass` is the literal `"PREDICTED"`; limitations require it never be rendered as an actual or posted to a ledger. |
| Financial side effects | None. The module has no DB handle, no tool registration, no executor and no CAP_POSTING path. |
| Unbounded resource use | Horizon ≤ 60, folds ≤ 12, observations must be ≥ 8; all constants are fixed. |
| Calibrated-probability overclaim | Intervals are labelled `EMPIRICAL_RESIDUAL_QUANTILE` and the limitation says they are not calibrated probabilities. |
| Model / provider substitution | None possible: no provider is referenced. |

### 1.4 `retrieval-core.ts` extraction

Pure move of `fuseRanks`, `searchTerms`, `chunkText`, `RETRIEVAL_CHANNELS` and the
channel weights out of a DB-coupled module, with re-exports so every existing import
path is unchanged. Behaviour verified by the unchanged baseline tests
(`chunking and terms (unit)`, R1–R6) passing after the move.

---

## 2. Boundary verification (executed)

| Boundary | Assertion | Evidence |
|---|---|---|
| Tenant isolation in retrieval | Foreign-tenant document never returned, even when byte-identical | `retrieval-bench.test.ts` RB2 (PASS) |
| Tenant isolation in SQL | New grouped count re-applies authorization gates and the `knowledge_sources` join | code + R7 (PASS) |
| Classification ceiling | Unchanged; tests `authorization precedes scoring (TEST R4)` still pass | `knowledge-retrieval.test.ts` (PASS) |
| Foundation independence | Touched no Foundation/Family Office logic | diff review |
| Personal ↔ enterprise separation | No memory module changed | diff review |
| Tool authority | No tool registered, no permission code added, no approver changed | diff review |
| A7 external execution | Nothing executable was added | diff review |
| Secrets | No credential, DSN, key or token added; docs contain no secrets | `git diff` review + CI secret scan is unchanged and runs on the PR |
| Prompt injection | No model output path changed; no new untrusted content reaches a prompt | diff review |

---

## 3. Residual risks (accepted, documented)

1. **The benchmark can be over-read.** Mitigation: not imported by application code;
   explicit `limitations`; documented in three places; the test asserts the presence
   of the limitation strings.
2. **A future neural space could be registered carelessly.** Mitigation: registration
   cannot change an existing space; the weight licence must be recorded in
   `X10THINK_LICENSE_REGISTER.md` first; re-indexing is required; the benchmark must
   show a gain (today: none).
3. **`embedding_dimensions` is trusted from the row.** A row could lie about its
   width. Mitigation: `decodeVector` rejects a mismatched element count, and the width
   is also a SQL predicate, so a lying row is skipped rather than scored.
4. **The grouped exclusion count adds a query.** It runs only when the vector channel
   is attempted and only over the already-authorized candidate code set. If it ever
   becomes a hot path, the fix is to fold it into the existing statement — not to
   remove the reporting.

---

## 4. What this review did **not** test

| Item | Status |
|---|---|
| Live adversarial model / prompt-injection campaign | NOT_RUN (no model available) |
| Penetration test of the HTTP surface | NOT_RUN (no HTTP change) |
| RLS verification as the runtime role for the new query | **PARTIAL** — the R7 tests run under the privileged test role with tenant context, matching the existing suite's convention; the runtime-role RLS suite (`database-security`, `tenant-isolation`) passes but does not exercise the new grouped count specifically |
| Dependency CVE scan | NOT_RUN — no dependency was added |
| Production security posture | NOT_RUN (prohibited) |
