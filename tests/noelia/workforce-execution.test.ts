import { describe, expect, it } from "vitest";
import {
  HIVE_WORKFORCE_PROFILES,
  resolveWorkforceExecution,
  type WorkforceCapabilityIndex,
} from "@/lib/noelia/cognitive/workforce";

function index(names: string[], risk: "LOW" | "MEDIUM" | "HIGH" | null = "LOW"): WorkforceCapabilityIndex {
  const registered = new Set(names);
  return { registered, riskOf: (capability) => registered.has(capability) ? risk : null };
}

describe("bounded HIVE workforce capability execution resolution", () => {
  const financialAnalyst = HIVE_WORKFORCE_PROFILES.find((profile) => profile.code === "FINANCIAL_ANALYST")!;

  it("admits a declared, registered, low-risk capability held by the caller", () => {
    const capability = "finance.cash.position";
    const result = resolveWorkforceExecution(
      financialAnalyst.code,
      capability,
      [capability],
      index([capability]),
    );

    expect(result).toEqual({
      status: "READY",
      profile: financialAnalyst,
      capability,
      effectiveCapabilities: [capability],
    });
  });

  it("does not allow a profile to invoke a tool it does not declare", () => {
    const result = resolveWorkforceExecution(
      financialAnalyst.code,
      "knowledge.rag.search",
      ["knowledge.rag.search"],
      index(["knowledge.rag.search"]),
    );

    expect(result.status).toBe("CAPABILITY_NOT_DECLARED");
  });

  it("does not allow a capability the caller cannot reach", () => {
    const capability = "finance.cash.position";
    const result = resolveWorkforceExecution(
      financialAnalyst.code,
      capability,
      [],
      index([capability]),
    );

    expect(result.status).toBe("CAPABILITY_NOT_AUTHORIZED");
  });

  it("fails closed for unregistered capabilities and unknown risk", () => {
    const capability = "finance.cash.position";
    const missing = resolveWorkforceExecution(
      financialAnalyst.code,
      capability,
      [capability],
      index([]),
    );
    const unknownRisk = resolveWorkforceExecution(
      financialAnalyst.code,
      capability,
      [capability],
      { registered: new Set([capability]), riskOf: () => null },
    );

    expect(missing.status).toBe("CAPABILITY_NOT_AUTHORIZED");
    expect(unknownRisk.status).toBe("CAPABILITY_NOT_AUTHORIZED");
  });

  it("enforces the profile risk ceiling even when the caller holds a higher-risk tool", () => {
    const capability = "finance.cash.position";
    const result = resolveWorkforceExecution(
      financialAnalyst.code,
      capability,
      [capability],
      index([capability], "MEDIUM"),
    );

    expect(result.status).toBe("CAPABILITY_NOT_AUTHORIZED");
  });

  it("does not resolve a caller-provided profile name outside the canonical registry", () => {
    expect(resolveWorkforceExecution("UNREGISTERED_AGENT", "finance.cash.position", [], index([]))).toEqual({
      status: "PROFILE_UNKNOWN",
      profileCode: "UNREGISTERED_AGENT",
    });
  });
});
