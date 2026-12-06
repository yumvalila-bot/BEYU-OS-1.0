import { describe, expect, it } from "vitest";
import { architectureStatusCounts, NNIF_ARCHITECTURES, rankApprovedCandidates, type NNIFRouteCandidate } from "@/lib/noelia/nnif";

const candidate = (overrides: Partial<NNIFRouteCandidate> = {}): NNIFRouteCandidate => ({
  modelId: "MOD_LOCAL",
  providerId: "PROV_LOCAL",
  capabilities: ["text.reasoning"],
  approved: true,
  registryAvailable: true,
  local: true,
  classificationCeiling: 2,
  allowedResidencies: ["TZ"],
  qualityScore: 0.75,
  latencyMs: 120,
  estimatedCostMicroUsd: 0,
  ...overrides,
});

const policy = { requiredCapabilities: ["text.reasoning"], dataClassificationRank: 2, dataResidency: "TZ", localOnly: false, preferLocal: false };

describe("NOELIA NNIF additive registry and constrained ranking", () => {
  it("describes architecture evidence without implying unsupported model execution", () => {
    expect(NNIF_ARCHITECTURES.some((entry) => entry.id === "TRANSFORMER" && entry.status === "PARTIALLY IMPLEMENTED")).toBe(true);
    expect(NNIF_ARCHITECTURES.some((entry) => entry.id === "GNN" && entry.status === "NOT IMPLEMENTED")).toBe(true);
    expect(architectureStatusCounts()["NOT IMPLEMENTED"]).toBeGreaterThan(0);
  });

  it("only ranks a candidate approved and available in the canonical registry", () => {
    expect(rankApprovedCandidates([candidate({ approved: false })], policy)).toMatchObject({ decision: "NO_ELIGIBLE_MODEL" });
    expect(rankApprovedCandidates([candidate({ registryAvailable: false })], policy)).toMatchObject({ decision: "NO_ELIGIBLE_MODEL" });
  });

  it("honors the existing generic governed-analysis capability without treating arbitrary values as wildcards", () => {
    expect(rankApprovedCandidates([candidate({ capabilities: ["governed-analysis"] })], {
      ...policy,
      requiredCapabilities: ["finance-intelligence"],
    })).toMatchObject({ decision: "SELECTED", modelId: "MOD_LOCAL" });
    expect(rankApprovedCandidates([candidate({ capabilities: ["*"] })], {
      ...policy,
      requiredCapabilities: ["finance-intelligence"],
    })).toMatchObject({ decision: "NO_ELIGIBLE_MODEL" });
  });

  it("does not allow a cloud candidate to bypass local-only privacy policy", () => {
    const result = rankApprovedCandidates([candidate({ modelId: "MOD_CLOUD", providerId: "PROV_CLOUD", local: false })], { ...policy, localOnly: true });
    expect(result).toMatchObject({ decision: "NO_ELIGIBLE_MODEL" });
  });

  it("enforces capability, classification, residency and strict resource ceilings", () => {
    const candidates = [
      candidate({ modelId: "MOD_WRONG_CAP", capabilities: ["text.summarize"] }),
      candidate({ modelId: "MOD_CLASS", classificationCeiling: 1 }),
      candidate({ modelId: "MOD_REGION", allowedResidencies: ["US"] }),
      candidate({ modelId: "MOD_LATENCY", latencyMs: 3000 }),
      candidate({ modelId: "MOD_OK" }),
    ];
    const result = rankApprovedCandidates(candidates, { ...policy, maxLatencyMs: 500 });
    expect(result).toMatchObject({ decision: "SELECTED", modelId: "MOD_OK" });
  });

  it("fails closed when a configured cost ceiling has no measured candidate cost", () => {
    expect(rankApprovedCandidates([candidate({ estimatedCostMicroUsd: null })], {
      ...policy,
      maxCostMicroUsd: 10,
    })).toMatchObject({ decision: "NO_ELIGIBLE_MODEL" });
  });

  it("uses evidence-based, deterministic ranking and exposes why", () => {
    const result = rankApprovedCandidates([
      candidate({ modelId: "MOD_CLOUD", local: false, qualityScore: 0.9 }),
      candidate({ modelId: "MOD_LOCAL", local: true, qualityScore: 0.9 }),
    ], { ...policy, preferLocal: true });
    expect(result).toMatchObject({ decision: "SELECTED", modelId: "MOD_LOCAL" });
    if (result.decision === "SELECTED") expect(result.reasons).toContain("RANKING_IS_NOT_AUTHORIZATION_OR_MODEL_APPROVAL");
  });

  it("fails closed on invalid policy and candidate telemetry", () => {
    expect(rankApprovedCandidates([candidate()], { ...policy, dataClassificationRank: Number.NaN })).toMatchObject({ decision: "NO_ELIGIBLE_MODEL" });
    expect(rankApprovedCandidates([candidate()], { ...policy, maxLatencyMs: Number.NaN })).toMatchObject({ decision: "NO_ELIGIBLE_MODEL" });
    expect(rankApprovedCandidates([candidate({ classificationCeiling: Number.NaN })], policy)).toMatchObject({ decision: "NO_ELIGIBLE_MODEL" });
    expect(rankApprovedCandidates([candidate({ latencyMs: Number.NaN })], { ...policy, maxLatencyMs: 1000 })).toMatchObject({ decision: "NO_ELIGIBLE_MODEL" });
  });
});
