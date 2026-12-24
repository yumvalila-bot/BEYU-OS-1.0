# NOELIA / HIVE CAPABILITY RECONCILIATION

**Base commit:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66` · **Branch:** `arena/27eca6bc-beyu-os-1-0`

Reconciliation of the programme's expected intelligence capabilities against what
the repository actually implements. The repository is authoritative; no capability
was renamed, duplicated or invented to match external terminology.

Status: `VERIFIED` (source + passing tests, runtime not exercised) · `IMPLEMENTED`
(source + tests) · `PARTIAL` · `PROTOTYPE` · `MISSING` · `DUPLICATED` · `DISABLED` ·
`UNVERIFIED`.

| Capability | Implementation (exact path) | Status | Evidence / limit |
|---|---|---|---|
| Single AI identity | `src/lib/noelia/cognitive/brain-contracts.ts` (`NOELIA_CANONICAL_IDENTITY`) | VERIFIED | `tests/noelia/cognitive-core` |
| Eight brains (Executive, Institutional, Knowledge, Analytical, Operational, Learning, Collective, Personal Context) | same file (`NOELIA_BRAIN_IDS`, `NOELIA_BRAINS`) | VERIFIED | declarations only — brains cannot execute |
| Sole orchestrator | `hive-runtime.ts` → `tool-registry.ts` | VERIFIED | single dispatch point; every call re-checks authorization |
| Specialist workforce | `cognitive/workforce.ts` | VERIFIED | `cognitive-workforce` suite |
| Capability/tool registry | `default-tools.ts` + `tool-registry.ts` | VERIFIED | **no tool added this cycle** |
| Model gateway + provider independence | `model-gateway.ts`, `model-provider.ts`, `inference-routing.ts` | IMPLEMENTED | live provider `UNVERIFIED` |
| Local runtime adapter (Ollama) | `ollama-provider.ts`, `ollama-config.ts` | IMPLEMENTED | **live inference NOT TESTED** (no endpoint/model) |
| Model registry / lifecycle / operations | `model-lifecycle.ts`, `model-operations.ts` | IMPLEMENTED | registry read-only for runtime role |
| Cost governance | `zero-cost-policy.ts` | VERIFIED | `UNKNOWN` blocked; no paid fallback |
| Memory (institutional/enterprise/personal) | `memory.ts`, `enterprise-memory.ts`, `personalization.ts`, `context-resolver.ts` | IMPLEMENTED | separation tested |
| Retrieval | `knowledge-retrieval.ts` (+ `retrieval-core.ts`) | IMPLEMENTED | lexical+trigram+lexical-vector; pgvector absent |
| Embedding spaces | `embedding-spaces.ts` | IMPLEMENTED (this branch) | prevents cross-model comparison |
| Retrieval evaluation | `retrieval-bench.ts` | IMPLEMENTED (this branch) | approximation; disclosed |
| World model | `cognitive/world-model.ts` | IMPLEMENTED | temporal relationships PARTIAL |
| Knowledge graph | `cognitive/knowledge-graph.ts` | IMPLEMENTED | relational, no graph DB |
| Decision memory | `cognitive/decision-memory.ts` | IMPLEMENTED | AI cannot write decisions |
| Council | `cognitive/council.ts` | IMPLEMENTED | PR #148 owns this file — untouched |
| Scenario simulation | `cognitive/scenario-engine.ts` | IMPLEMENTED | `SIMULATION` literal |
| Learning / golden cases | `cognitive/learning.ts` | IMPLEMENTED | no autonomous mutation |
| Forecasting | `analytics/forecasting.ts` | IMPLEMENTED (this branch) | advisory; **not wired to registry by design** |
| Planning / reasoning | `cognitive/reasoning.ts`, `brain-contracts` planning | IMPLEMENTED | bounded; no autonomous execution |
| AI decisions audit | `ai_decisions` + audit chain | VERIFIED | audit on every route |
| Voice (VAD, turn assembly, spoken budget) | `voice/*` | IMPLEMENTED (prior cycle) | engines not installed |
| Multimodal gateway | `multimodal/*` | IMPLEMENTED (prior cycle) | permissions module present |
| Vision / OCR | — | **MISSING** | deferred |
| Computer use | — | **MISSING** | deferred; would need sandbox + allowlist |
| Second assistant / persona | — | **ABSENT (correct)** | any such addition is REJECTED |
| Second orchestrator | — | **ABSENT (correct)** | Temporal/LangGraph rejected |

## Decisions taken

| Candidate | Decision | Reason |
|---|---|---|
| Ollama (runtime) | **KEEP** (already integrated) | No new runtime needed; live verification requires hardware |
| GPT-OSS 120B, Qwen, Gemma | **DEFER** | Hardware infeasible here (3.9 GB RAM sandbox); no download authorized; benchmark template written |
| Promptfoo / Ragas / DSPy / MLflow | **REJECT** | Duplicate the in-repo evaluator; DSPy-style self-optimisation is ungoverned |
| Temporal / LangGraph | **REJECT** | Would be a competing orchestrator |
| Hindsight | **REJECT** | Competing memory system |
| OPA | **REJECT** | Competing policy authority |

## Governance invariants verified unchanged

* NOELIA remains advisory; it cannot become trustee, director, signatory, approver,
  clinician or institutional authority.
* A7 external execution remains prohibited (`EXTERNAL_EXECUTION_A7` is also
  PROHIBITED offline by the new policy).
* AI cannot modify its own permissions, prompts as policy, or approval requirements.
* Personal and institutional workspaces remain separated.
* Evidence labels (`RECORDED / DERIVED / ESTIMATED / SIMULATED / PREDICTED /
  UNAVAILABLE`) are preserved and used by the new forecasting engine.
