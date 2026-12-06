# NNIF — Architecture Decisions and Technology Assessment

**Decision date:** 2026-12-06
**Scope:** Additive NOELIA intelligence infrastructure in BEYU OS 1.0.
**Status:** Accepted for review; implementation is partial, no production activation.

## ADR-01 — NNIF is a capability layer inside NOELIA, not a new runtime

**Decision.** Use `src/lib/noelia/nnif.ts` for architecture metadata and bounded candidate ranking. Preserve one NOELIA identity and existing HIVE, Cognitive Core, model gateway/provider contracts, lifecycle, tool registry, World Model, graph, memory, Council and approvals.

**Context/evidence.** `src/lib/noelia/hive-runtime.ts`, `model-gateway.ts`, `model-provider.ts`, `model-lifecycle.ts`, `cognitive/brain-contracts.ts`, `cognitive/world-model.ts`, `cognitive/knowledge-graph.ts`, `cognitive/council.ts` and `default-tools.ts` already implement these boundaries. Rebuilding them would create duplicate authority and service surfaces.

**Consequences.** NNIF does not dispatch tools, approve models, write databases, create capabilities, or expose a new API. Its rank helper can only filter/rank a candidate list supplied by existing trusted policy/routing code.

## ADR-02 — Eligibility filters are hard gates, not ranking preferences

**Decision.** Model approval, health, declared capability, classification ceiling, residency, local-only policy and configured latency/cost ceilings must pass before ranking. Missing measurements fail a configured resource limit. Ranking cannot become permission or approval.

**Context.** Cloud fallback that ignores confidentiality/data residency would be a governance bypass. A numerical score must not override mandatory policy. The new function returns `NO_ELIGIBLE_MODEL` if no candidate meets constraints and has no fallback behavior.

**Consequences.** Callers must build candidate metadata from trusted registries/health and preserve the existing gateway's authorization. A model-generated statement is never an eligibility fact.

## ADR-03 — Reuse PostgreSQL and existing registry/data services

**Decision.** No NNIF tables, migrations, provider duplication, graph database or extra dependencies in this increment.

**Context.** Existing model/provider/lifecycle/evaluation/observability/knowledge/graph records and RLS/migration conventions exist. No newly required durable entity was demonstrated that could not use a canonical service.

**Consequences.** Future stateful features require schema gap evidence, RLS design, deletion/retention requirements, migration tests and an explicit ADR before persistence.

## ADR-04 — Architecture names are not implementation proof

**Decision.** Publish status plus source evidence for each architecture. Transformer status is only partial because provider contracts and optional Ollama exist but no architecture-specific model is asserted as installed/approved. Symbolic Knowledge Graph is not GNN; rule/model combination is not a formal neural-symbolic model; deterministic scenarios are not causal inference.

**Consequences.** Model-specific status upgrades require an executable adapter/model, lifecycle approval, tests, card/provenance and task-appropriate evaluation evidence.

## ADR-05 — Do not add ML frameworks or models until workload evidence justifies them

**Decision.** No automatic downloads or PyTorch/ONNX/transformers/graph/vision/time-series library dependency. Use existing provider abstraction for approved future adapters and deterministic contract fixtures for tests.

**Rationale.** Current constrained Android hardware, runtime constraints, model license/provenance, data residency and operational costs are not sufficiently characterized for a specific model. A framework dependency without a task benchmark adds cost and attack surface without a measured capability gain.

## Technology assessment and references

This is an architecture-level screening, not a live model/provider comparison. The papers listed are foundational technical references for future evaluation; no model was fetched or tested. Licenses and model cards are model-specific and must be checked before adopting weights; paper citations do not grant model-use rights.

| Technology | Potential NOELIA value / alternative | Fit, risk, cost and complexity | Decision / measurable entry criterion |
|---|---|---|---|
| Transformer | Text/context processing; current provider interface is reusable. Foundational reference: Vaswani et al., “Attention Is All You Need” (2017), [arXiv:1706.03762](https://arxiv.org/abs/1706.03762). | Inference cost/context and model supply-chain; local CPU limitations. Existing Ollama adapter provides an opt-in transport, not a model guarantee. | Keep adapter ready. Adopt only model with approved card and golden-case task accuracy, latency, memory and privacy evidence. |
| ViT / vision-language | Image/document understanding. Dosovitskiy et al., “An Image is Worth 16x16 Words” (2020), [arXiv:2010.11929](https://arxiv.org/abs/2010.11929). | Image payload, CPU/GPU memory, sensitive data and labeling. No image contract exists. | Defer until a governed image use case and deterministic permission tests exist. |
| Sparse MoE | Capacity/compute tradeoff via specialist experts. Fedus et al., “Switch Transformers” (2021), [arXiv:2101.03961](https://arxiv.org/abs/2101.03961). | Expert routing, capacity balancing, model deployment complexity. Not equivalent to selecting among governed providers. | Do not label candidate ranking as MoE; evaluate only where measured compute/quality supports it. |
| SSM | Efficient long sequence/event workloads. Gu and Dao, “Mamba” (2023), [arXiv:2312.00752](https://arxiv.org/abs/2312.00752). | Kernel/hardware/model-specific benefit; no time-series workload benchmark currently proves advantage. | Benchmark against current transformer and classical temporal baseline before integration. |
| GNN | Learned node/edge prediction could complement organizational/supply graphs. Hamilton et al., “Inductive Representation Learning on Large Graphs” (2017), [arXiv:1706.02216](https://arxiv.org/abs/1706.02216). | Existing relational graph is authoritative; training on it raises privacy and inference explanation risks. | Keep graph symbolic; only add after permission-cleared labels, held-out baseline and explainability exist. |
| Diffusion | Optional image/media creation. Ho et al., “Denoising Diffusion Probabilistic Models” (2020), [arXiv:2006.11239](https://arxiv.org/abs/2006.11239). | Large resource footprint, generated-output provenance and media policy; no core reasoning role. | Defer; separate media provider, generated marking and review policy required. |
| RAG | Grounded answers with authorized evidence. Lewis et al., “Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks” (2020), [arXiv:2005.11401](https://arxiv.org/abs/2005.11401). | Existing hybrid permission-aware retrieval is present; neural embeddings/reranking remain unverified. | Optimize existing system on recall/precision and permission-leakage benchmark before adding an encoder. |
| Neural-symbolic | Combine learned hypotheses with explicit facts/rules. | Existing epistemics, compliance and Council provide explicit controls, but no formal neuro-symbolic engine. | Keep policy/rules authoritative; every neural suggestion must remain distinguishable from verified facts. |
| Causal models | Scenario/counterfactual support beyond correlation. | Strong assumptions, domain validation and confounding risks; existing scenarios are not causal. | No causal claims absent validated DAG/assumptions and domain-held-out validation. |
| Federated learning | Reduce centralization for distributed data. | Requires client coordination, privacy accounting, poisoning defenses and operations not present. | Defer until a lawful multi-party training objective and threat model exist. |
| Quantization/distillation | Reduce memory/latency for on-device execution. | Benefits and quality tradeoffs are model/device-specific; Ollama can run local models but no device benchmark here. | Record benchmark for specific model/quantization/device; no blanket support claim. |
| RL/preferences | Optimize from human preference. | Reward hacking, sensitive feedback, unsafe self-optimization. Existing correction workflow is reviewed, not self-training. | Offline-only proposal with approved data and human release gate; no autonomous policy/code update. |

## Rollback and operational posture

The addition is source-only and has no database migration, production configuration, provider activation, model download, credential or deployment change. Reverting the additive module/test/docs removes the increment without data rollback. Do not enable a new provider or policy based solely on this code review.
