import { describe, expect, it } from "vitest";
import {
  selectInferenceRoute,
  type InferenceCandidate,
  type InferenceEnvironment,
  type InferenceRequest,
} from "@/lib/noelia/inference-routing";
import type { ProviderCostDeclaration } from "@/lib/noelia/zero-cost-policy";

/**
 * Adaptive inference must reuse the governed gateway's rules: unknown cost
 * fails closed, classification ceilings hold, cloud-first by default, local
 * runtimes are optional and resource-checked, and nothing eligible falls
 * back to the deterministic BEYU analyst rather than an unapproved runtime.
 */

const LOCAL_FREE: ProviderCostDeclaration = {
  costClass: "LOCAL_FREE",
  deployment: "LOCAL",
  requiresPaymentDetails: false,
  canTransitionToPaid: false,
  reliesOnTrialCredits: false,
  humanVerified: false,
};

const VERIFIED_FREE_HOSTED: ProviderCostDeclaration = {
  costClass: "FREE_HOSTED",
  deployment: "REMOTE",
  requiresPaymentDetails: false,
  canTransitionToPaid: false,
  reliesOnTrialCredits: false,
  humanVerified: true,
};

const localCandidate: InferenceCandidate = {
  providerId: "ollama-local",
  providerName: "Local Ollama",
  kind: "LOCAL",
  registryStatus: "ACTIVE",
  cost: LOCAL_FREE,
  capabilities: ["CHAT"],
  classificationCeiling: "HIGHLY_RESTRICTED",
  languages: ["en", "sw"],
  health: "HEALTHY",
  estimatedLatencyMs: 900,
  resources: { ramGb: 8, vramGb: 4 },
};

const cloudCandidate: InferenceCandidate = {
  providerId: "free-hosted",
  providerName: "Verified Free Hosted",
  kind: "CLOUD",
  registryStatus: "ACTIVE",
  cost: VERIFIED_FREE_HOSTED,
  capabilities: ["CHAT", "STREAMING"],
  classificationCeiling: "CONFIDENTIAL",
  languages: ["en"],
  health: "HEALTHY",
  estimatedLatencyMs: 400,
  resources: null,
};

const unknownCostCandidate: InferenceCandidate = {
  providerId: "mystery-provider",
  providerName: "Mystery Provider",
  kind: "CLOUD",
  registryStatus: "ACTIVE",
  cost: null,
  capabilities: ["CHAT"],
  classificationCeiling: "HIGHLY_RESTRICTED",
  languages: ["en"],
  health: "HEALTHY",
  estimatedLatencyMs: 200,
  resources: null,
};

function request(overrides?: Partial<InferenceRequest>): InferenceRequest {
  return {
    taskId: "task-1",
    complexity: "MODERATE",
    requiredCapabilities: ["CHAT"],
    language: "en",
    dataClassification: "INTERNAL",
    ...overrides,
  };
}

function env(overrides?: Partial<InferenceEnvironment>): InferenceEnvironment {
  return {
    policy: { remoteInferenceEnabled: true, allowFreeHosted: true },
    device: { availableRamGb: 16, availableVramGb: 8 },
    ...overrides,
  };
}

describe("NOELIA adaptive inference routing", () => {
  it("selects the verified hosted provider cloud-first for routine internal work", () => {
    const decision = selectInferenceRoute(request(), [localCandidate, cloudCandidate], env());
    expect(decision.providerId).toBe("free-hosted");
    expect(decision.mode).toBe("CLOUD_PREFERRED");
    expect(decision.rejections).toHaveLength(0);
  });

  it("fails closed when the cost of a provider is unknown", () => {
    const decision = selectInferenceRoute(request(), [unknownCostCandidate], env());
    expect(decision.providerId).toBeNull();
    expect(decision.mode).toBe("DETERMINISTIC_FALLBACK");
    const rejection = decision.rejections.find((r) => r.providerId === "mystery-provider");
    expect(rejection?.reason).toBe("COST_BLOCKED");
    expect(rejection?.detail).toContain("DENIED_COST_UNKNOWN");
  });

  it("blocks cloud providers when remote inference is not enabled by policy", () => {
    const decision = selectInferenceRoute(
      request(),
      [cloudCandidate],
      env({ policy: { remoteInferenceEnabled: false, allowFreeHosted: false } }),
    );
    expect(decision.providerId).toBeNull();
    expect(decision.rejections[0].reason).toBe("COST_BLOCKED");
  });

  it("never routes above a provider's data-classification ceiling", () => {
    const decision = selectInferenceRoute(
      request({ dataClassification: "RESTRICTED" }),
      [cloudCandidate, localCandidate],
      env(),
    );
    expect(decision.providerId).toBe("ollama-local");
    const rejection = decision.rejections.find((r) => r.providerId === "free-hosted");
    expect(rejection?.reason).toBe("CLASSIFICATION_EXCEEDED");
  });

  it("routes confidential data to a local runtime when one qualifies", () => {
    const decision = selectInferenceRoute(
      request({ dataClassification: "CONFIDENTIAL" }),
      [localCandidate, cloudCandidate],
      env(),
    );
    expect(decision.providerId).toBe("ollama-local");
    expect(decision.mode).toBe("LOCAL_SELECTED");
  });

  it("honours offline mode: only local runtimes are eligible", () => {
    const decision = selectInferenceRoute(
      request({ offlineRequired: true }),
      [cloudCandidate],
      env(),
    );
    expect(decision.providerId).toBeNull();
    expect(decision.rejections[0].reason).toBe("OFFLINE_REQUIRES_LOCAL");
  });

  it("honours requiresLocalExecution even when a cloud provider is healthier", () => {
    const slowerLocal: InferenceCandidate = {
      ...localCandidate,
      estimatedLatencyMs: 3_000,
      health: "DEGRADED",
    };
    const decision = selectInferenceRoute(
      request({ requiresLocalExecution: true }),
      [cloudCandidate, slowerLocal],
      env(),
    );
    expect(decision.providerId).toBe("ollama-local");
    expect(decision.mode).toBe("LOCAL_SELECTED");
  });

  it("excludes local runtimes that do not fit device resources", () => {
    const hungry: InferenceCandidate = {
      ...localCandidate,
      providerId: "llamacpp-big",
      resources: { ramGb: 64, vramGb: 24 },
    };
    const decision = selectInferenceRoute(
      request({ requiresLocalExecution: true }),
      [hungry],
      env({ device: { availableRamGb: 16, availableVramGb: 8 } }),
    );
    expect(decision.providerId).toBeNull();
    expect(decision.rejections[0].reason).toBe("RESOURCE_INSUFFICIENT");
  });

  it("excludes unapproved, unreachable and capability-mismatched candidates", () => {
    const decision = selectInferenceRoute(
      request({ requiredCapabilities: ["VISION"] }),
      [
        { ...localCandidate, registryStatus: "INACTIVE", providerId: "inactive-model" },
        { ...cloudCandidate, health: "UNREACHABLE", providerId: "down-provider" },
        localCandidate,
      ],
      env(),
    );
    expect(decision.providerId).toBeNull();
    const reasons = decision.rejections.map((r) => r.reason);
    expect(reasons).toContain("NOT_APPROVED");
    expect(reasons).toContain("HEALTH_UNREACHABLE");
    expect(reasons).toContain("CAPABILITY_MISSING");
    expect(decision.mode).toBe("DETERMINISTIC_FALLBACK");
  });

  it("excludes providers without the requested language", () => {
    const decision = selectInferenceRoute(
      request({ language: "sw" }),
      [cloudCandidate],
      env(),
    );
    expect(decision.providerId).toBeNull();
    expect(decision.rejections[0].reason).toBe("LANGUAGE_UNSUPPORTED");
  });

  it("falls back to the deterministic analyst when nothing is eligible — never an unapproved runtime", () => {
    const decision = selectInferenceRoute(
      request({ dataClassification: "HIGHLY_RESTRICTED" }),
      [cloudCandidate],
      env(),
    );
    expect(decision.providerId).toBeNull();
    expect(decision.mode).toBe("DETERMINISTIC_FALLBACK");
    expect(decision.reasons.join(" ")).toContain("deterministic BEYU analyst");
  });

  it("is deterministic: identical inputs produce identical decisions", () => {
    const a = selectInferenceRoute(request(), [localCandidate, cloudCandidate], env());
    const b = selectInferenceRoute(request(), [localCandidate, cloudCandidate], env());
    expect(a).toEqual(b);
  });
});
