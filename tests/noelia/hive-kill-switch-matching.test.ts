import { describe, expect, it } from "vitest";
import { hiveKillSwitchApplies } from "@/lib/noelia/hive-runtime";
import { principal } from "./fixtures";

const context = {
  principal: principal({ tenantId: "TENANT_A" }),
  modelId: "MODEL_A",
  providerId: "PROVIDER_A",
  capability: "analysis.review",
  task: "summarize",
  osId: "BEYU_HEALTH",
};
const now = new Date("2026-12-06T12:00:00.000Z");

function entry(overrides: Partial<{
  targetType: string;
  targetRef: string;
  tenantId: string | null;
  expiresAt: Date | null;
  deactivatedAt: Date | null;
}> = {}) {
  return {
    targetType: "MODEL",
    targetRef: "MODEL_A",
    tenantId: null,
    expiresAt: null,
    deactivatedAt: null,
    ...overrides,
  };
}

describe("HIVE kill-switch matching", () => {
  it("matches the target only under its declared switch type", () => {
    expect(hiveKillSwitchApplies(entry(), context, now)).toBe(true);
    expect(hiveKillSwitchApplies(entry({ targetType: "TASK", targetRef: "MODEL_A" }), context, now)).toBe(false);
    expect(hiveKillSwitchApplies(entry({ targetType: "TASK", targetRef: "summarize" }), context, now)).toBe(true);
    expect(hiveKillSwitchApplies(entry({ targetType: "PROVIDER", targetRef: "*" }), context, now)).toBe(true);
  });

  it("applies global and matching-tenant switches, never another tenant's scoped switch", () => {
    expect(hiveKillSwitchApplies(entry({ tenantId: null }), context, now)).toBe(true);
    expect(hiveKillSwitchApplies(entry({ tenantId: "TENANT_A" }), context, now)).toBe(true);
    expect(hiveKillSwitchApplies(entry({ tenantId: "TENANT_B" }), context, now)).toBe(false);
    expect(hiveKillSwitchApplies(entry({ targetType: "TENANT", targetRef: "TENANT_A" }), context, now)).toBe(true);
    expect(hiveKillSwitchApplies(entry({ targetType: "TENANT", targetRef: "TENANT_B" }), context, now)).toBe(false);
  });

  it("does not treat expired or deactivated switches as active", () => {
    expect(hiveKillSwitchApplies(entry({ expiresAt: new Date(now.getTime() - 1) }), context, now)).toBe(false);
    expect(hiveKillSwitchApplies(entry({ expiresAt: now }), context, now)).toBe(false);
    expect(hiveKillSwitchApplies(entry({ expiresAt: new Date(now.getTime() + 1) }), context, now)).toBe(true);
    expect(hiveKillSwitchApplies(entry({ deactivatedAt: new Date(now.getTime() - 1) }), context, now)).toBe(false);
  });

  it("honors the canonical NOELIA identity switch", () => {
    expect(hiveKillSwitchApplies(entry({ targetType: "AI_IDENTITY", targetRef: "AII_NOELIA" }), context, now)).toBe(true);
    expect(hiveKillSwitchApplies(entry({ targetType: "AI_IDENTITY", targetRef: "OTHER" }), context, now)).toBe(false);
  });
});
