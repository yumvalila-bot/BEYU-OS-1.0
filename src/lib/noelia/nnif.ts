/**
 * NOELIA Neural Intelligence Framework (NNIF) — additive capability metadata.
 *
 * NNIF is infrastructure inside the canonical NOELIA identity. It does not
 * create a second provider gateway, HIVE runtime, authorization service, or
 * dispatch surface. The existing model gateway, HIVE boundary, lifecycle,
 * cognitive services, and tool registry remain authoritative.
 *
 * `rankApprovedCandidates` is deliberately a policy-constrained ranking helper:
 * callers must supply candidates already resolved by the governed model route.
 * It may exclude or rank those candidates, but it cannot approve a model or
 * make an otherwise unauthorized candidate executable.
 */

export type NNIFArchitectureStatus =
  | "IMPLEMENTED AND VERIFIED"
  | "IMPLEMENTED BUT INCOMPLETE"
  | "PARTIALLY IMPLEMENTED"
  | "DOCUMENTED ONLY"
  | "NOT IMPLEMENTED"
  | "NOT APPLICABLE"
  | "BLOCKED BY DEPENDENCY";

export type NNIFArchitecture = {
  readonly id: string;
  readonly name: string;
  readonly family: string;
  readonly status: NNIFArchitectureStatus;
  readonly evidence: readonly string[];
  readonly note: string;
};

/** Audited architecture inventory. A provider interface is not evidence that a model runs. */
export const NNIF_ARCHITECTURES: readonly NNIFArchitecture[] = [
  { id: "MLP", name: "Feed-forward / MLP", family: "analytical", status: "NOT IMPLEMENTED", evidence: ["src/lib/noelia/analytics-service.ts"], note: "Analytics services exist, but no verified neural MLP implementation was found." },
  { id: "CNN", name: "Convolutional Neural Network", family: "vision", status: "NOT IMPLEMENTED", evidence: ["src/lib/noelia/model-provider.ts"], note: "No CNN model or image inference adapter is registered." },
  { id: "RNN", name: "Recurrent Neural Network", family: "temporal", status: "NOT IMPLEMENTED", evidence: ["src/lib/noelia/cognitive/scenario-engine.ts"], note: "Scenario analysis is deterministic; no recurrent model was verified." },
  { id: "LSTM", name: "Long Short-Term Memory", family: "temporal", status: "NOT IMPLEMENTED", evidence: ["src/lib/noelia/cognitive/scenario-engine.ts"], note: "No LSTM execution path was found." },
  { id: "GRU", name: "Gated Recurrent Unit", family: "temporal", status: "NOT IMPLEMENTED", evidence: ["src/lib/noelia/cognitive/scenario-engine.ts"], note: "No GRU execution path was found." },
  { id: "TRANSFORMER", name: "Transformer", family: "language", status: "PARTIALLY IMPLEMENTED", evidence: ["src/lib/noelia/model-provider.ts", "src/lib/noelia/ollama-provider.ts", "src/lib/noelia/model-gateway.ts"], note: "The governed generative provider contract and optional Ollama adapter exist; no specific transformer model is asserted as installed or approved by this framework." },
  { id: "VIT", name: "Vision Transformer", family: "vision", status: "NOT IMPLEMENTED", evidence: ["src/lib/noelia/model-provider.ts"], note: "No verified vision model or visual request contract." },
  { id: "DIFFUSION", name: "Diffusion models", family: "generation", status: "NOT IMPLEMENTED", evidence: ["src/lib/noelia/model-provider.ts"], note: "No image/media generation adapter; generation must remain isolated from action authorization." },
  { id: "MOE", name: "Mixture of Experts", family: "routing", status: "NOT IMPLEMENTED", evidence: ["src/lib/noelia/model-gateway.ts", "src/lib/noelia/ai-platform.ts"], note: "Existing governed model routing is not neural sparse-expert routing." },
  { id: "GNN", name: "Graph Neural Network", family: "graph", status: "NOT IMPLEMENTED", evidence: ["src/lib/noelia/cognitive/knowledge-graph.ts"], note: "A permission-aware symbolic graph exists; no learned graph message-passing model exists." },
  { id: "SSM", name: "State Space Model", family: "temporal", status: "NOT IMPLEMENTED", evidence: ["src/lib/noelia/cognitive/scenario-engine.ts"], note: "No SSM implementation or benchmark was found." },
  { id: "MULTIMODAL", name: "Multimodal foundation models", family: "multimodal", status: "NOT IMPLEMENTED", evidence: ["src/lib/noelia/model-provider.ts"], note: "Provider metadata has modality fields, but no verified multimodal model or image/audio/video path was found." },
  { id: "RAG", name: "Retrieval-Augmented Generation", family: "retrieval", status: "IMPLEMENTED BUT INCOMPLETE", evidence: ["src/lib/noelia/knowledge-retrieval.ts", "src/lib/noelia/memory.ts", "src/lib/noelia/embeddings.ts"], note: "Governed hybrid retrieval and local lexical embeddings exist; neural semantic embeddings and reranking are not established here." },
  { id: "KNOWLEDGE_GRAPH", name: "Knowledge graph", family: "graph", status: "IMPLEMENTED AND VERIFIED", evidence: ["src/lib/noelia/cognitive/knowledge-graph.ts", "src/lib/noelia/cognitive/world-model.ts"], note: "Bounded, permission-aware relational graph and World Model queries; not a GNN." },
  { id: "NEURAL_SYMBOLIC", name: "Neural-symbolic reasoning", family: "reasoning", status: "PARTIALLY IMPLEMENTED", evidence: ["src/lib/noelia/cognitive/reasoning.ts", "src/lib/noelia/epistemics.ts", "src/lib/noelia/compliance-engine.ts"], note: "Explicit claims, epistemic states, rules and compliance controls coexist with model interfaces; a formal neural-symbolic model is not present." },
  { id: "CAUSAL", name: "Causal inference", family: "causal", status: "NOT IMPLEMENTED", evidence: ["src/lib/noelia/cognitive/scenario-engine.ts"], note: "Scenario simulation is not causal identification; no causal graph or validated estimator was found." },
] as const;

export type NNIFRouteCandidate = {
  /** Canonical IDs from the existing model/provider registries. */
  modelId: string;
  providerId: string;
  capabilities: readonly string[];
  /** Facts from the trusted model registry and policy filter, not model output. */
  approved: boolean;
  registryAvailable: boolean;
  local: boolean;
  /** Numeric classification rank supplied by the canonical policy layer. */
  classificationCeiling: number;
  allowedResidencies: readonly string[];
  /** Measured or governed values. Unknown values use null, never a guess. */
  qualityScore: number | null;
  latencyMs: number | null;
  estimatedCostMicroUsd: number | null;
};

export type NNIFRoutePolicy = {
  requiredCapabilities: readonly string[];
  dataClassificationRank: number;
  dataResidency?: string | null;
  localOnly: boolean;
  preferLocal: boolean;
  maxLatencyMs?: number | null;
  maxCostMicroUsd?: number | null;
};

export type NNIFRouteDecision =
  | { decision: "SELECTED"; modelId: string; providerId: string; reasons: readonly string[] }
  | { decision: "NO_ELIGIBLE_MODEL"; reasons: readonly string[] };

/**
 * Rank only trusted candidates already filtered by the canonical model registry
 * and policy pathway. `registryAvailable` represents that persisted eligibility,
 * not a live network health probe. All hard privacy and availability constraints
 * are filters, never soft scores. No implicit provider fallback.
 */
/**
 * Specialised capabilities that the generic `governed-analysis` never implies:
 * only a model that declares them explicitly is a candidate.
 */
const EXPLICIT_ONLY_CAPABILITIES = new Set(["safety-classification"]);

export function rankApprovedCandidates(
  candidates: readonly NNIFRouteCandidate[],
  policy: NNIFRoutePolicy,
): NNIFRouteDecision {
  if (
    !Number.isFinite(policy.dataClassificationRank) || policy.dataClassificationRank < 0 ||
    (policy.dataResidency != null && !policy.dataResidency.trim()) ||
    (policy.maxLatencyMs != null && (!Number.isFinite(policy.maxLatencyMs) || policy.maxLatencyMs < 0)) ||
    (policy.maxCostMicroUsd != null && (!Number.isFinite(policy.maxCostMicroUsd) || policy.maxCostMicroUsd < 0))
  ) {
    return { decision: "NO_ELIGIBLE_MODEL", reasons: ["INVALID_ROUTING_POLICY"] };
  }
  const eligible = candidates.filter((candidate) => {
    if (!candidate.approved || !candidate.registryAvailable) return false;
    if (!Number.isFinite(candidate.classificationCeiling) || candidate.classificationCeiling < 0) return false;
    if (candidate.latencyMs != null && (!Number.isFinite(candidate.latencyMs) || candidate.latencyMs < 0)) return false;
    if (candidate.estimatedCostMicroUsd != null && (!Number.isFinite(candidate.estimatedCostMicroUsd) || candidate.estimatedCostMicroUsd < 0)) return false;
    if (policy.localOnly && !candidate.local) return false;
    if (candidate.classificationCeiling < policy.dataClassificationRank) return false;
    if (policy.dataResidency != null && !candidate.allowedResidencies.includes(policy.dataResidency)) return false;
    // `governed-analysis` is the existing registry's explicit generic
    // capability. It is intentionally distinct from arbitrary wildcard values.
    if (!policy.requiredCapabilities.every((capability) =>
      candidate.capabilities.includes(capability) ||
      (!EXPLICIT_ONLY_CAPABILITIES.has(capability) && candidate.capabilities.includes("governed-analysis")),
    )) return false;
    if (policy.maxLatencyMs != null && (candidate.latencyMs == null || candidate.latencyMs > policy.maxLatencyMs)) return false;
    if (policy.maxCostMicroUsd != null && (candidate.estimatedCostMicroUsd == null || candidate.estimatedCostMicroUsd > policy.maxCostMicroUsd)) return false;
    return true;
  });
  if (eligible.length === 0) {
    return {
      decision: "NO_ELIGIBLE_MODEL",
      reasons: ["NO_APPROVED_REGISTRY_AVAILABLE_CANDIDATE_MEETS_CAPABILITY_PRIVACY_RESIDENCY_AND_BUDGET"],
    };
  }
  const score = (candidate: NNIFRouteCandidate): number => {
    const quality = candidate.qualityScore == null || !Number.isFinite(candidate.qualityScore)
      ? 0
      : Math.max(0, Math.min(1, candidate.qualityScore));
    const localBonus = policy.preferLocal && candidate.local ? 0.05 : 0;
    const latencyPenalty = candidate.latencyMs == null ? 0 : Math.min(candidate.latencyMs, 60_000) / 60_000 * 0.02;
    return quality + localBonus - latencyPenalty;
  };
  const selected = [...eligible].sort((a, b) =>
    score(b) - score(a) || a.modelId.localeCompare(b.modelId) || a.providerId.localeCompare(b.providerId),
  )[0];
  return {
    decision: "SELECTED",
    modelId: selected.modelId,
    providerId: selected.providerId,
    reasons: [
      "CANDIDATE_PREAPPROVED_BY_CANONICAL_GOVERNANCE",
      "CAPABILITY_PRIVACY_RESIDENCY_AND_BUDGET_FILTERS_PASSED",
      policy.preferLocal && selected.local ? "LOCAL_PREFERENCE_SATISFIED" : "RANKED_BY_AVAILABLE_QUALITY_AND_LATENCY_EVIDENCE",
      "RANKING_IS_NOT_AUTHORIZATION_OR_MODEL_APPROVAL",
    ],
  };
}

export function architectureStatusCounts(): Record<NNIFArchitectureStatus, number> {
  const counts: Record<NNIFArchitectureStatus, number> = {
    "IMPLEMENTED AND VERIFIED": 0,
    "IMPLEMENTED BUT INCOMPLETE": 0,
    "PARTIALLY IMPLEMENTED": 0,
    "DOCUMENTED ONLY": 0,
    "NOT IMPLEMENTED": 0,
    "NOT APPLICABLE": 0,
    "BLOCKED BY DEPENDENCY": 0,
  };
  for (const architecture of NNIF_ARCHITECTURES) counts[architecture.status] += 1;
  return counts;
}
