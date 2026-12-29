# X10THINK — GAP AND ADAPTER PLAN

**Audited commit:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66`
**Branch:** `arena/27eca6bc-beyu-os-1-0`
**Scope rule:** one consolidated programme on one branch. No other agent branch was
modified, rebased or force-pushed.

---

## 1. Overlap analysis against open work

Open pull requests observed at the start of this cycle (historical status, not
assumed current):

| PR | Title / subject | Overlap with this programme | Action |
|---|---|---|---|
| #144 | guarded Gemini, Groq, OpenRouter adapters | Provider gateway (adjacent, not overlapping) | not touched |
| #147 | tenant isolation for human stop controls | Execution control | not touched |
| #148 | council evidence integrity | Council | not touched — **conflicts possible if the Council is edited**; this cycle does not edit `council.ts` |
| #149 | private memory ownership | Personal context / memory | not touched |
| #150 | governed message drafting, second approver | Actions | not touched |
| #155 | HCM credential register | HCM (not intelligence) | not touched |
| #128, #157, #158, #159, #160 | homepage/commerce/cornea-bank/family-office visual & domain work | Not intelligence | not touched |
| #123, #124, #125, #114, #112, #111, #116, #118, #120 | homepage/authz/security/IA work | Not intelligence | not touched |

None of them owns this programme (retrieval evaluation, embedding-space
boundaries, deterministic forecasting). No existing branch was extended, and no
existing branch was created.

---

## 2. Gap → decision matrix

Decision vocabulary: **A** existing capability sufficient · **B** extension ·
**C** repair · **D** new implementation · **E** external library justified ·
**F** library unnecessary · **G** deferred.

| # | Gap (verified) | Decision | Canonical owner | Delivered |
|---|---|---|---|---|
| G1 | Stored vectors from different models could be compared, or silently dropped | **C repair** | `knowledge-retrieval.ts` | `embedding-spaces.ts` + SQL space predicates + exclusion reporting |
| G2 | No measurement of retrieval quality; "the vector channel helps" was prose | **D new** | new `retrieval-bench.ts` (evaluation only, never used by the app) | deterministic benchmark + `npm run eval:retrieval` |
| G3 | No forecasting, and no way to score one | **D new** | new `analytics/forecasting.ts` | 5 deterministic methods, rolling-origin backtest, improvement gate |
| G4 | Retrieval primitives (chunking, terms, fusion) trapped behind a DB import | **B extension** | `retrieval-core.ts` (pure), re-exported | allows benchmark/testing without a database |
| G5 | Temporal relationships in the World Model (start/end, supersession, historical queries) | **G deferred** | `cognitive/world-model.ts` | requires additive schema work + migration review; see §4 |
| G6 | pgvector / ANN index | **G deferred (BLOCKED)** | — | extension unavailable on this PostgreSQL build; enabling it in production is out of scope |
| G7 | Neural embedding adapter | **G deferred (contract only)** | `embedding-spaces.ts` registry | a space can be registered and benchmarked; no model, no download, no paid API |
| G8 | Document intelligence (PDF/OCR/tables) | **G deferred** | — | needs a heavy optional runtime; see §3 |
| G9 | Optimization (LP/MIP, portfolio) | **G deferred** | — | deterministic TS is sufficient for current use cases; no measured need yet |
| G10 | Offline queue / service worker / conflict handling | **G deferred** | — | absence of a service worker verified; requires a UX + sync design, not a library |
| G11 | Observability correlation IDs on the new engines | **G deferred** | `observability.ts` | engines are pure functions; they have no request context to correlate yet |
| G12 | Council evidence triangulation improvements | **G deferred (conflict risk)** | `cognitive/council.ts` | PR #148 owns this area |

---

## 3. External dependency register — every candidate rejected this cycle

No new runtime dependency was added to `package.json`. `dependencies` and
`devDependencies` are unchanged, and `package-lock.json` is untouched.

The rule applied: a dependency must solve a problem that cannot be solved by
extending what exists **and** must be justified by a measured gap. In every case
below, the gap was either closed in-repo or deferred — so adoption would have added
supply-chain surface, licence review and operational cost for no measured benefit.

| Candidate | Would solve | Licence observed (GitHub API, 2026-12-24) | Decision | Why not now |
|---|---|---|---|---|
| OR-Tools | LP/MIP scheduling, allocation | Apache-2.0 | F — unnecessary now | No measured optimization need; a solver also adds a native toolchain and a second scheduling authority next to HIVE. |
| Z3 | SMT constraint proofs | "Other" (NOASSERTION) | F + licence UNVERIFIED | Constraint checking is already deterministic policy code; SMT would add an unverified licence risk. |
| SciPy | statistical primitives | BSD-3-Clause | F | Required methods fit in ~200 lines of deterministic TypeScript (no BLAS, no process boundary). |
| PyPortfolioOpt | portfolio optimization | MIT | G | Capital-allocation advice is a governance decision; adding an optimizer would imply an authority BEYU has not granted. |
| StatsForecast | forecasting at scale | Apache-2.0 | F | Baseline methods implemented in TS; a Python service would break single-runtime deployment and offline parity. |
| PyMC | Bayesian inference | "Other" (NOASSERTION → Apache-2.0 per repo, UNVERIFIED) | G | Probabilistic modelling is not yet justified by a use case; MCMC cost on mobile/CPU-only hosts is unjustified. |
| SimPy | discrete-event simulation | MIT | F | `scenario-engine.ts` already provides deterministic, labelled simulation. |
| scikit-learn | ML baselines | BSD-3-Clause | F | Same reasoning as StatsForecast; also pulls a large numerical stack. |
| PyOD | anomaly detection | BSD-2-Clause | G | No labelled data; an unsupervised score presented as a finding would overclaim. |
| Graphiti | temporal knowledge graph | Apache-2.0 | F | World Model is relational and governed; Graphiti would need an LLM + graph backend, i.e. a second control plane and new cost surface. |
| Apache AGE | graph in PostgreSQL | Apache-2.0 | F | Requires a server extension; production extension changes are prohibited this cycle. |
| NetworkX | graph algorithms | "Other" (NOASSERTION → BSD-3-Clause, UNVERIFIED) | F | Bounded-depth relational traversal already exists; Python service would be a new runtime. |
| Ollama (client) | local LLM inference | MIT | Already integrated (prior cycle) | Not re-verified live this cycle; no model downloaded. |
| pgvector | ANN vector search | "Other" (PostgreSQL licence, UNVERIFIED) | G (BLOCKED) | Extension unavailable on the host; enabling it in production is out of scope. |
| Docling | PDF/layout parsing | MIT | G | Heavy optional runtime; no ingestion need demonstrated. |
| PaddleOCR | OCR | Apache-2.0 | G | Same; also large model downloads (prohibited without authorization). |
| Tesseract | OCR | Apache-2.0 | G | Same. |
| promptfoo | LLM eval harness | MIT | F | The repo already has a golden-case evaluation engine (`cognitive/learning.ts`); a second evaluator would duplicate it. |
| Ragas | RAG metrics | NOASSERTION (no SPDX detected) | F + licence UNVERIFIED | Metric maths needed (recall@k, MRR, leakage) is implemented directly and deterministically. |
| DSPy | prompt optimization | MIT | G | Prompt optimization without governance review is precisely what the programme forbids. |
| MLflow | experiment tracking | Apache-2.0 | F | Adds a tracking server; results are committed as test assertions instead. |
| OpenTelemetry collector | telemetry pipeline | Apache-2.0 | G | No paid observability is wanted; local diagnostics already exist in `observability.ts`. |
| PowerSync | offline sync service | Apache-2.0 | G | Requires a hosted/service component; mandatory hosted sync is prohibited by the zero-cost constitution. |
| Hindsight | memory service | NOASSERTION (no SPDX detected) | F | Would create a competing memory system; the programme forbids it. |
| CesiumJS | 3D/geospatial | Apache-2.0 | G | Spatial intelligence is out of these three work packages; bundle weight on a Galaxy A21s is a real constraint. |
| ComfyUI | generative media | **GPL-3.0** | Rejected on licence + cost | Copyleft and GPU-dependent — incompatible with the deployment profile. |
| faster-whisper / Silero VAD / Kokoro / OpenCV / SAM 2 | speech and vision | MIT / MIT / Apache-2.0 / Apache-2.0 / Apache-2.0 | G | Prior-cycle voice work exists; adding engines requires hardware verification that is unavailable here. |
| OPA | external policy engine | Apache-2.0 | F | A second policy authority. BEYU policy is canonical and already fail-closed. |

**Dependencies added: none. Paid services enabled: none. Model downloads: none.**

---

## 4. Deferred work register (with the precondition for each)

| Deferred item | Precondition before work starts |
|---|---|
| Temporal World Model relationships (G5) | Additive migration proposal + review; `start_date`/`end_date`/`recorded_at` semantics agreed with governance; historical-query tests. |
| Neural embedding space (G7) | An authorized locally hosted model; `registerEmbeddingSpace()` entry; benchmark must show measurable gain over the lexical baseline (currently **NO_MEASURABLE_DIFFERENCE**, see test evidence). |
| pgvector (G6) | Managed database that offers the extension; approved migration; re-index plan. Production extension changes are prohibited. |
| Document intelligence (G8) | Explicit file-type/size/malware policy, optional worker isolation, synthetic fixtures. |
| Offline queue (G10) | Service worker + IndexedDB design, action classification (which actions may never auto-execute), conflict-resolution rules, fresh-authorization revalidation. |
| Forecasting consumers (G3 follow-on) | Finance OS / Family Office figures wired through an authorized read path; forecasts must stay advisory and never post. |

---

## 5. Architecture decisions recorded this cycle

**ADR-X10-A — Vector spaces are a correctness boundary, not a configuration.**
A vector space is `(modelId, dimensions, encodingVersion)`. Comparison outside one
space returns `null`. Matching width is never sufficient. Rationale: silent
cross-space similarity is undetectable downstream and produces confident nonsense.

**ADR-X10-B — Retrieval quality is measured by a harness that cannot be imported by
application code.** `retrieval-bench.ts` approximates the SQL channels and says so;
production ranking remains owned by `knowledge-retrieval.ts`. Rationale: an
evaluation that shares code with the system under test can only prove consistency.

**ADR-X10-C — Forecasting must beat naive or be reported as not beating it.**
A method is recommended only when backtest MAE is at least 5% below the naive
baseline on the same folds. Rationale: complexity without measured gain is a
liability in a governed institution, and the naive baseline is the honest floor.

**ADR-X10-D — Forecasting is a pure engine, not a capability.** It is not wired into
the tool registry yet: wiring requires a governed read path for the series and an
audit trail for who asked for what horizon. Until then it cannot be invoked from
the runtime, which is the safe direction of failure.
