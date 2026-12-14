/** P0 remediation — private memory rules that need no database. */
import { describe, expect, it } from "vitest";
import { decideMemoryClassVisibility, memoryExceptionKey } from "@/lib/noelia/enterprise-memory";
import { persistedStepEvidence, redactMemoryPlan, redactMemoryStep } from "@/lib/noelia/memory-evidence";
import type { NoeliaAuthorizedScope } from "@/lib/noelia/types";

const scope = { enterprise: true, tenantIds: ["T1"], legalEntityIds: [], countryCodes: [] } as unknown as NoeliaAuthorizedScope;
const record = (over: Record<string, unknown> = {}) => ({
  tenantId: "T1",
  legalEntityId: null,
  countryCode: null,
  classification: "INTERNAL",
  status: "ACTIVE",
  effectiveFrom: "2026-01-01",
  expiresAt: null,
  ownerUserId: "OWNER",
  memoryClass: "USER",
  ...over,
});
const decide = (over: Record<string, unknown>, viewer: string, keys?: Set<string>) =>
  decideMemoryClassVisibility({ clearance: "HIGHLY_RESTRICTED" }, scope, record(over), "2026-06-01", viewer, keys);

describe("private memory visibility", () => {
  it("gives enterprise scope no access to another person's private memory", () => {
    for (const memoryClass of ["USER", "SESSION", "WORKING", "TASK"]) {
      expect(decide({ memoryClass }, "ADMIN").code).toBe("OWNER_DENIED");
      expect(decide({ memoryClass }, "OWNER").allowed).toBe(true);
    }
  });

  it("lets nobody read a private record that has no owner", () => {
    expect(decide({ ownerUserId: null }, "ADMIN").code).toBe("OWNER_DENIED");
  });

  it("honours only an exception for that owner in that tenant", () => {
    expect(decide({}, "GRANTEE", new Set([memoryExceptionKey("T1", "OWNER")])).allowed).toBe(true);
    expect(decide({}, "GRANTEE", new Set([memoryExceptionKey("T2", "OWNER")])).allowed).toBe(false);
    expect(decide({}, "GRANTEE", new Set([memoryExceptionKey("T1", "OTHER")])).allowed).toBe(false);
  });

  it("never returns personal-space memory, even to its owner or a grantee", () => {
    const keys = new Set([memoryExceptionKey("T1", "OWNER")]);
    expect(decide({ memorySpace: "PERSONAL" }, "OWNER").code).toBe("PERSONAL_SPACE_DENIED");
    expect(decide({ memorySpace: "PERSONAL" }, "GRANTEE", keys).code).toBe("PERSONAL_SPACE_DENIED");
  });

  it("leaves shared institutional memory readable within scope", () => {
    expect(decide({ memoryClass: "ENTERPRISE" }, "ADMIN").allowed).toBe(true);
  });
});

describe("saved workflow evidence for memory steps", () => {
  const output = {
    headline: "1 record",
    findings: [{ label: "USER memory · M1", value: "private text", kind: "FACT" as const, status: "OBSERVED" as const }],
    metadata: { records: [{ id: "M1", memoryClass: "USER", classification: "INTERNAL", content: "private text" }] },
    confidence: 0.7,
  };

  it("saves record ids and labels, never memory text", () => {
    const saved = persistedStepEvidence("memory.read", output);
    expect(JSON.stringify(saved)).not.toContain("private text");
    expect(JSON.stringify(saved)).toContain("M1");
  });

  it("removes memory inputs and results for anyone but the requester", () => {
    const step = { toolName: "memory.write", input: { content: "private text" }, output: { memoryId: "M1" }, observations: {} };
    expect(JSON.stringify(redactMemoryStep(step))).not.toContain("private text");
    const plan = [
      { toolName: "memory.read", input: { query: "private text" } },
      { toolName: "finance.cash.position", input: { asOf: "x" } },
    ];
    expect(redactMemoryPlan(plan)).toEqual([{ toolName: "memory.read", input: {} }, plan[1]]);
  });
});
