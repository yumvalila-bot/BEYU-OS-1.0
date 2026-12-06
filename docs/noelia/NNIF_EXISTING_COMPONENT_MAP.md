# NNIF — Existing Component and Ownership Map

NNIF is an internal NOELIA intelligence infrastructure layer. Existing services remain canonical; this map is intended to prevent duplicate identity, HIVE, gateways, registries, memory, graph or authorization surfaces.

| Concern | Canonical existing component | Source / key interfaces | NNIF relationship and boundary |
|---|---|---|---|
| Identity | NOELIA canonical identity | `src/lib/noelia/canonical-identity.ts`; `src/lib/noelia/cognitive/brain-contracts.ts#NOELIA_CANONICAL_IDENTITY` | NNIF is not a persona or assistant. |
| Orchestration | HIVE | `src/lib/noelia/hive-runtime.ts`; `src/lib/noelia/cognitive/runtime.ts`; `src/lib/noelia/workflows.ts` | HIVE coordinates work, tools and execution. NNIF supplies intelligence metadata/ranking only. |
| Cognitive Core | Existing eight-brain cognitive services | `src/lib/noelia/cognitive/{brain-contracts,queen-bee,reasoning,runtime}.ts` | Reuse existing reasoning and structured claims; do not create another core. |
| Tool/capability registry | One governed registry | `src/lib/noelia/tool-registry.ts`; `src/lib/noelia/default-tools.ts#createDefaultNoeliaToolRegistry` | Existing count is 92 (`docs/noelia/NOELIA_CAPABILITY_INVENTORY.md`). New NNIF code adds no tools/capabilities. |
| Provider contract | Canonical provider interface | `src/lib/noelia/model-provider.ts#AIModelProvider`, `AIModelMetadata`, `AIModelCapabilities` | NNIF does not replace the interface or directly invoke arbitrary provider APIs. |
| Model gateway | Governed model gateway | `src/lib/noelia/model-gateway.ts#BeyuNoeliaModelGateway` | Existing gateway remains dispatch/execution authority. NNIF ranking helper operates only on already-approved candidates and cannot approve. |
| Deterministic provider | Canonical controlled model | `src/lib/noelia/model-provider.ts#BeyuDeterministicAnalystProvider`; model `MOD_NOELIA_DET`, provider `PROV_NOELIA_DET` | Deterministic baseline remains; do not claim it is a neural Transformer. |
| Local model adapter | Ollama | `src/lib/noelia/ollama-config.ts`; `src/lib/noelia/ollama-provider.ts#BeyuOllamaProvider`; `model-gateway.ts#defaultGovernedModelProviders` | Explicitly configured, local-only provider adapter. No automatic cloud fallback. Real runtime was not exercised here. |
| Hermes | Isolated restricted adapter | `src/lib/noelia/hermes-config.ts`; `src/lib/noelia/hermes-runtime.ts#BeyuNoeliaHermesAgentRuntime` | Preserve isolation. Hermes is not a general tool or fallback provider. |
| Model lifecycle/provenance | Existing lifecycle services | `src/lib/noelia/model-lifecycle.ts`; `src/lib/noelia/model-operations.ts`; `drizzle/0023`–`0025` | Model-card and approval lifecycle remains authoritative; NNIF cannot promote models. |
| Model health/resilience | Provider health and resilience | `src/lib/noelia/model-provider.ts`; `src/lib/noelia/resilience.ts` | Reuse reported health/circuit-breaker practices; do not introduce competing health database. |
| Context and knowledge retrieval | Existing RAG and retrieval | `src/lib/noelia/context-resolver.ts`; `src/lib/noelia/knowledge-retrieval.ts`; `knowledge-fabric.ts`; `memory.ts`; `embeddings.ts` | Reuse authorized retrieval; no bypass, duplicate index or unpermissioned context assembly. |
| Working/organizational memory | Existing governed memory services | `src/lib/noelia/memory.ts`; `src/lib/noelia/enterprise-memory.ts`; `src/lib/noelia/cognitive/decision-memory.ts` | Existing retention, scope and provenance rules remain in force. |
| World Model | Read-only institutional model | `src/lib/noelia/cognitive/world-model.ts#WorldModel`, `WorldModelQuery` | Query authorized source data; facts keep states/provenance; no authoritative write path. |
| Knowledge graph | Relational symbolic graph | `src/lib/noelia/cognitive/knowledge-graph.ts#neighbourhood`; `drizzle/0084_noelia_cognitive_core.sql` | Use existing PostgreSQL entity/edge sources, not a second graph DB. Not a GNN. |
| Council | Existing multi-perspective deliberation | `src/lib/noelia/cognitive/council.ts#planCouncil`, `synthesiseCouncil`; `cognitive/queen-bee.ts` | Advisory functions within one identity; evidence, dissent and human-review semantics preserved. |
| Evaluation | Existing model evaluation and red-team record service | `src/lib/noelia/evaluation-engine.ts#BeyuNoeliaEvaluationEngine`; `src/lib/noelia/cognitive/learning.ts` | Evaluations record evidence, never self-approve/promote. NNIF does not duplicate evaluation tables. |
| Observability | Existing metadata-only observability | `src/lib/noelia/observability.ts#BeyuNoeliaObservabilityService` | Reuse; default telemetry excludes prompts, outputs and retrieved document bodies. |
| Governance / approvals | Existing authorization, action and approval layers | `src/lib/noelia/governance.ts`; `actions.ts`; `human-approval.ts`; `execution-control.ts`; `src/lib/authz` | Models cannot authorize. Consequential actions continue through existing human approvals and controls. |
| User interface | Existing NOELIA console/command centre | `src/app/os/noelia/`; `docs/noelia/NOELIA_COMMAND_CENTRE.md` | No second dashboard was added; UI integration is deferred until real model/health data requirements are established. |
| NNIF additive metadata and ranking | Architecture descriptors and constrained ranking | `src/lib/noelia/nnif.ts#NNIF_ARCHITECTURES`, `rankApprovedCandidates`; integrated by `src/lib/noelia/ai-platform.ts#BeyuNoeliaAiPlatformService.route` | Ranks only candidates that have passed the route's canonical registry/approval/policy filters; no new runtime or provider registry. Registry active state is not live health evidence; gateway performs adapter checks before execution. |

## Capability count check

The canonical inventory document records 92 registered tool capabilities and `tests/noelia/agent-surface-guard.test.ts` freezes the names. Existing workforce profiles are 12 (`HIVE_WORKFORCE_PROFILES` and `tests/noelia/cognitive-workforce.test.ts`). NNIF architecture metadata is separate from the governed capability registry and must not be counted as a tool/capability.

## Key integration sequence

`Authorized human request → HIVE identity/authz/classification/policy checks → canonical model route applies kill-switch, approval, classification, residency and provider-registry filters → NNIF ranks only that already-filtered candidate set in the existing route → routing decision is recorded → existing gateway/provider validates model/provider and adapter execution conditions → existing cognitive synthesis and source-bound context → output/audit/observability → existing governed action/approval layer`.

The NNIF helper is a narrowing/ranking stage, never a grant stage. Candidate fields are built from trusted registry metadata, never model-generated text. The route's provider `active` flag is not a live network health probe; the current gateway enforces mounted-adapter/runtime checks at execution. If capability or policy constraints exclude all candidates, the route fails closed. No privacy or residency rule is relaxed.
