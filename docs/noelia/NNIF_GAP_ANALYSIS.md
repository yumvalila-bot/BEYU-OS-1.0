# NNIF — Gap Analysis and Evidence-Led Roadmap

## Summary

The audit found a mature governed NOELIA platform, not a greenfield AI project. HIVE, one Cognitive Core, model/provider gateway, deterministic and optional local provider, model lifecycle, cognitive workforce, retrieval/memory, World Model, symbolic graph, Council, evaluation, observability and authorized console already exist. The principal gap is not lack of an abstract “framework”; it is lack of verified specialist neural model executions and model-specific evaluation evidence.

## Gaps by priority

| Priority | Gap | Existing foundation | Change delivered / next evidence | Security and measurable acceptance |
|---|---|---|---|---|
| P0 | Architecture inventory and truthful statuses | Existing providers, graph, RAG and cognitive services | Added `src/lib/noelia/nnif.ts` and `NNIF_ARCHITECTURE_MATRIX.md` with explicit statuses/evidence | Prevent architecture names/docs from being mistaken for installed models; registry status tests. |
| P0 | Ranking candidate models with privacy hard filters | Governed model gateway, model registry, provider health and Ollama local adapter | Added `rankApprovedCandidates`: filters pre-approved/healthy, capabilities, classification, residency, local-only and budgets; deterministic ranking with reasons | Tests prove no unapproved candidates, no cloud escape from local-only, no unmet scope/capability/resource limits; must never be treated as authorization. |
| P0 | Parallel NNIF service duplication | Canonical HIVE, gateway, lifecycle, registry, memory, graph and Council | Component map and ADRs explicitly reuse existing services; no DB/API/dependency changes | Tests/document guards assert canonical 92 capability inventory is untouched indirectly by no tool registration. |
| P1 | Model cards and exact lifecycle/report linkage | `model-lifecycle.ts`, `model-operations.ts`, model registry migrations | Reuse lifecycle and model provenance; no duplicate table. Extend model-card evidence only when approved model selection/use case exists. | Model cannot route until existing active/approved/evaluated policies hold; lifecycle test and audit evidence. |
| P1 | Task-aware model evaluation across modalities | `evaluation-engine.ts`, golden cases and cognitive learning | Existing evaluation is retained; no new scoring engine is invented. Add task-specific deterministic fixtures when a real architecture is integrated. | Compare against baseline on authorized dataset, report sample count and uncertainty; no self-promotion. |
| P1 | Neural semantic retrieval/reranking | Governed hybrid retrieval and local lexical encoder | Documented as incomplete; no neural model/ANN dependency added absent benchmark proof. | Measure recall@k, precision@k, source permission leakage=0, confidence calibration on authorized fixtures. |
| P2 | Specialized temporal/analytical inference (MLP/RNN/LSTM/GRU/SSM) | Analytics and scenario engine | No production model added; choose after actual task/data is scoped. | Baseline versus candidate accuracy/latency/CPU/RAM/cost and drift checks; predictions remain advisory. |
| P2 | Visual/audio/video processing and diffusion | Generic provider capability metadata only | No adapters or media routes; no evidence of approved model, hardware or privacy path. | End-to-end permission and retention tests plus model card and generated-output labeling. |
| P2 | MoE expert architecture and GNN | Existing model routing and symbolic graph | Keep semantics distinct. NNIF candidate ranking is not MoE; graph queries are not GNN. | Validate routing accuracy or graph prediction against baseline; keep model selection and graph facts source-grounded. |
| P3 | Causal, federated, RL/preference, self-supervised learning | Scenario simulation, human feedback and model lifecycle processes | Defer pending specific evidence, authorized dataset, governance, and reproducibility constraints. | Causal assumption validation; privacy/security and training-data provenance; human release gate; no self-modifying production. |
| P3 | Command Centre additions | Existing NOELIA console and governance UI | No duplicate UI. No new views because no actual NNIF model fleet/health data source is introduced here. | Add role-aware, source-backed operational views with browser tests when data services are implemented. |

## Implementation boundaries

- No migrations/tables: existing model registry, provider registry, lifecycle, evaluation, telemetry, memory, graph and audit entities already serve these purposes; no unique NNIF persistent record was justified.
- No new endpoints: existing governed APIs and cognitive routes are sufficient for this additive service layer.
- No new npm dependencies: architectures are metadata/pluggable contracts; actual weights and ML runtimes are not installed automatically.
- No automatic model downloads, cloud fallback, provider registration, model activation, policy changes, or tools.
- No additional HIVE profiles or capabilities. Existing 12 advisory profiles and 92-capability registry remain canonical.
- No neural performance claims: no model benchmark ran in this environment.

## Acceptance of delivered increment

1. Matrix counts/IDs are represented by source constants and tested.
2. Candidate ranking accepts only candidates with trusted `approved` and `healthy` flags from the caller; non-approved candidates are excluded.
3. Data classification, residency, local-only, capability, latency, and cost are hard constraints. Missing resource evidence does not pass a configured budget.
4. Result reasons disclose that ranking is not authorization or model approval.
5. Empty eligibility returns a structured fail-closed decision, with no implicit fallback.
6. Existing HIVE/gateway/lifecycle/action/approval components remain unchanged and authoritative.

## Outstanding implementation requirements

The broad NNIF program is not complete. It still needs model-specific approved cards, a real adaptive router integration behind the existing gateway, local/cloud model contract tests per provider, measured resources on supported hardware, benchmark suites per task, privacy and red-team testing for future multimodal/RAG ingestion, and role-aware UI only after operational data is available. The current increment includes a constrained ranking helper called from the existing canonical model-selection route after its existing registry and governance filters. Runtime health is not probed by that route; the execution gateway remains responsible for mounted-adapter checks and fail-closed execution. This is a reviewable partial NNIF foundation, not production readiness.
