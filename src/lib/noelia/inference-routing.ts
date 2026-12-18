/**
 * NOELIA ADAPTIVE INFERENCE ROUTING — governed selection between approved
 * cloud providers, free-tier providers and optional local runtimes.
 *
 * PATTERN SOURCED FROM OpenJarvis (Apache-2.0) — architecture only, no code:
 *   - uniform engine abstraction with health() (docs/architecture/engine.md),
 *   - model catalog metadata: capability, context, resource needs
 *     (docs/architecture/intelligence.md),
 *   - heuristic routing over explicit candidate metadata with fallback chains.
 *
 * WHAT THIS IS NOT
 *   - NOT a second model gateway. This module only RANKS candidates that the
 *     governed model gateway (model-gateway.ts) already exposes; the gateway
 *     and the governed registry remain the sole authority for whether a
 *     provider may run at all.
 *   - NOT a cost authority. Zero-cost evaluation is delegated verbatim to
 *     zero-cost-policy.ts — unknown cost fails closed there and here.
 *
 * SELECTION ORDER (fail-closed at every step)
 *   registry approval → data-classification ceiling → zero-cost verdict →
 *   health → required capabilities → language → device resources →
 *   policy (cloud-first default, local/offline requirements) →
 *   deterministic preference → deterministic fallback to the governed
 *   deterministic analyst (providerId: null, DETERMINISTIC_FALLBACK).
 */

import { classificationRank, type Classification } from "@/lib/constants";
import {
  evaluateZeroCost,
  type ProviderCostDeclaration,
  type ZeroCostPolicyConfig,
} from "./zero-cost-policy";

export const INFERENCE_COMPLEXITIES = ["SIMPLE", "MODERATE", "COMPLEX"] as const;
export type InferenceTaskComplexity = (typeof INFERENCE_COMPLEXITIES)[number];

export type InferenceRequest = {
  taskId: string;
  complexity: InferenceTaskComplexity;
  /** Capabilities the task needs: CHAT, TOOLS, STREAMING, VISION, EMBEDDINGS… */
  requiredCapabilities: readonly string[];
  /** BCP-47 primary language of the request (e.g. "en", "sw"). */
  language: string;
  dataClassification: Classification;
  /** Policy: payload must execute on controlled/local hardware. */
  requiresLocalExecution?: boolean;
  /** Policy: no network egress at all (air-gapped / offline mode). */
  offlineRequired?: boolean;
  maxLatencyMs?: number;
};

export type InferenceCandidate = {
  providerId: string;
  providerName: string;
  kind: "CLOUD" | "LOCAL";
  /** Governed registry status. Only ACTIVE candidates may ever be selected. */
  registryStatus: "ACTIVE" | "INACTIVE" | "UNREGISTERED";
  /** Absent/undefined = unknown cost → blocked by zero-cost policy. */
  cost: ProviderCostDeclaration | null | undefined;
  capabilities: readonly string[];
  /** Highest data classification this provider may receive. */
  classificationCeiling: Classification;
  languages: readonly string[];
  health: "HEALTHY" | "DEGRADED" | "UNREACHABLE" | "UNKNOWN";
  estimatedLatencyMs: number | null;
  /** LOCAL candidates: hardware requirement. CLOUD: null. */
  resources: { ramGb: number; vramGb: number } | null;
};

export type InferenceEnvironment = {
  /** From resolveZeroCostPolicyConfig() — defaults to deny-everything. */
  policy: ZeroCostPolicyConfig;
  /** Device reality for local inference. */
  device: { availableRamGb: number; availableVramGb: number };
  /** Operator/user preference: local-first when a local runtime qualifies. */
  preferLocal?: boolean;
};

export type RouteRejection = {
  providerId: string;
  reason: string;
  detail: string;
};

export type InferenceRouteDecision = {
  taskId: string;
  providerId: string | null;
  providerName: string | null;
  mode: "CLOUD_PREFERRED" | "LOCAL_SELECTED" | "DETERMINISTIC_FALLBACK";
  /** Lower is better; null when nothing was eligible. */
  score: number | null;
  reasons: string[];
  rejections: RouteRejection[];
};

function languageFits(candidate: InferenceCandidate, language: string): boolean {
  const primary = language.toLowerCase().split("-")[0];
  return candidate.languages.some((tag) => {
    const t = tag.toLowerCase();
    return t === "*" || t === primary || t.split("-")[0] === primary;
  });
}

/**
 * Pure, deterministic route selection. Same inputs → same decision, so the
 * routing rationale is reproducible in audit and in tests.
 */
export function selectInferenceRoute(
  request: InferenceRequest,
  candidates: readonly InferenceCandidate[],
  env: InferenceEnvironment,
): InferenceRouteDecision {
  const rejections: RouteRejection[] = [];
  const reasons: string[] = [];
  const requestRank = classificationRank(request.dataClassification);

  const eligible: Array<{ candidate: InferenceCandidate; score: number }> = [];

  for (const candidate of candidates) {
    const reject = (reason: string, detail: string): void => {
      rejections.push({ providerId: candidate.providerId, reason, detail });
    };

    // 1. Registry approval — only governed, ACTIVE models are candidates.
    if (candidate.registryStatus !== "ACTIVE") {
      reject("NOT_APPROVED", `Registry status is ${candidate.registryStatus}.`);
      continue;
    }

    // 2. Data classification ceiling — bytes never exceed the provider's rank.
    if (requestRank > classificationRank(candidate.classificationCeiling)) {
      reject(
        "CLASSIFICATION_EXCEEDED",
        `Request classification ${request.dataClassification} exceeds provider ceiling ${candidate.classificationCeiling}.`,
      );
      continue;
    }

    // 3. Zero-cost policy — UNKNOWN cost is DENIED upstream, by construction.
    const cost = evaluateZeroCost(candidate.cost ?? null, env.policy);
    if (!cost.allowed) {
      reject("COST_BLOCKED", `${cost.verdict}: ${cost.reason}`);
      continue;
    }

    // 4. Health.
    if (candidate.health === "UNREACHABLE") {
      reject("HEALTH_UNREACHABLE", "Provider reported unreachable.");
      continue;
    }

    // 5. Capabilities.
    const missing = request.requiredCapabilities.filter((cap) => !candidate.capabilities.includes(cap));
    if (missing.length > 0) {
      reject("CAPABILITY_MISSING", `Missing: ${missing.join(", ")}`);
      continue;
    }

    // 6. Language.
    if (!languageFits(candidate, request.language)) {
      reject("LANGUAGE_UNSUPPORTED", `No support declared for ${request.language}.`);
      continue;
    }

    // 7. Local device resources (cloud candidates carry null resources).
    if (candidate.kind === "LOCAL") {
      const need = candidate.resources;
      if (!need) {
        reject("RESOURCE_UNKNOWN", "Local candidate declares no resource requirement.");
        continue;
      }
      if (need.ramGb > env.device.availableRamGb || need.vramGb > env.device.availableVramGb) {
        reject(
          "RESOURCE_INSUFFICIENT",
          `Needs ${need.ramGb} GB RAM / ${need.vramGb} GB VRAM; device has ${env.device.availableRamGb} GB / ${env.device.availableVramGb} GB.`,
        );
        continue;
      }
    }

    // 8. Policy shape.
    if (candidate.kind === "CLOUD" && (env.policy.remoteInferenceEnabled !== true)) {
      // Zero-cost config: remote inference is off unless explicitly enabled.
      // (evaluateZeroCost already blocked cost classes; this is the policy
      //  switch that keeps ALL remote execution opt-in.)
      reject("CLOUD_DISABLED_BY_POLICY", "Remote inference is not explicitly enabled.");
      continue;
    }
    if (request.requiresLocalExecution && candidate.kind !== "LOCAL") {
      reject("LOCAL_REQUIRED_BY_POLICY", "Request requires local execution.");
      continue;
    }
    if (request.offlineRequired && candidate.kind !== "LOCAL") {
      reject("OFFLINE_REQUIRES_LOCAL", "Offline mode forbids network egress.");
      continue;
    }

    // Score: lower is better. Health and latency, then deterministic id tiebreak.
    const latency = candidate.estimatedLatencyMs ?? 5_000;
    const healthPenalty = candidate.health === "DEGRADED" ? 2_000 : candidate.health === "UNKNOWN" ? 1_000 : 0;
    const classPreference =
      request.requiresLocalExecution || request.offlineRequired || env.preferLocal === true
        ? candidate.kind === "LOCAL" ? -10_000 : 0
        : // Cloud-first development strategy; upgrade to local-first only for
          // classification at/above CONFIDENTIAL when a local runtime qualifies.
          requestRank >= classificationRank("CONFIDENTIAL")
          ? candidate.kind === "LOCAL" ? -5_000 : 0
          : candidate.kind === "CLOUD" ? -2_000 : 0;
    const score = latency + healthPenalty + classPreference;

    eligible.push({ candidate, score });
  }

  eligible.sort(
    (a, b) => a.score - b.score || a.candidate.providerId.localeCompare(b.candidate.providerId),
  );

  if (eligible.length === 0) {
    reasons.push("No eligible governed runtime; falling back to the deterministic BEYU analyst.");
    return {
      taskId: request.taskId,
      providerId: null,
      providerName: null,
      mode: "DETERMINISTIC_FALLBACK",
      score: null,
      reasons,
      rejections,
    };
  }

  const winner = eligible[0].candidate;
  reasons.push(
    `Selected ${winner.providerName} (${winner.kind}) — approval, classification, cost, health, capability, language and policy checks passed.`,
  );
  if (requestRank >= classificationRank("CONFIDENTIAL")) {
    reasons.push(`Classification ${request.dataClassification} ranked local execution higher.`);
  }
  return {
    taskId: request.taskId,
    providerId: winner.providerId,
    providerName: winner.providerName,
    mode: winner.kind === "LOCAL" ? "LOCAL_SELECTED" : "CLOUD_PREFERRED",
    score: eligible[0].score,
    reasons,
    rejections,
  };
}
