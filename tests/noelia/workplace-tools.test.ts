/**
 * X10THINK P5 — governed workplace adapters: draft-only, HIVE-only dispatch,
 * and no relaxation of the PROHIBITED offline registry.
 */
import { describe, expect, it } from "vitest";
import { createDefaultNoeliaToolRegistry } from "../../src/lib/noelia/default-tools";
import {
  INTERNAL_WORKPLACE_ADAPTER,
  WORKPLACE_DRAFT_KINDS,
  WORKPLACE_DRAFT_OFFLINE_ACTION,
  WorkplaceContractViolation,
  assertWorkplaceAdapterContract,
  composeWorkplaceDraft,
} from "../../src/lib/noelia/workplace/adapter-contract";
import { evaluateOfflineActionClass, findOfflineAction } from "../../src/lib/offline/policy";

describe("WP1 — the adapter contract refuses what must not exist", () => {
  it("accepts the shipped internal adapter", () => {
    expect(() => assertWorkplaceAdapterContract(INTERNAL_WORKPLACE_ADAPTER)).not.toThrow();
  });

  it("refuses an adapter that declares an external connection", () => {
    expect(() =>
      assertWorkplaceAdapterContract({ ...INTERNAL_WORKPLACE_ADAPTER, external: true }),
    ).toThrow(WorkplaceContractViolation);
  });

  it("refuses an adapter with no registry tool path", () => {
    expect(() =>
      assertWorkplaceAdapterContract({ ...INTERNAL_WORKPLACE_ADAPTER, toolNames: [] }),
    ).toThrow(WorkplaceContractViolation);
  });

  it("every draft kind maps to an OFFLINE_SAFE registry action", () => {
    for (const kind of WORKPLACE_DRAFT_KINDS) {
      const decision = evaluateOfflineActionClass(WORKPLACE_DRAFT_OFFLINE_ACTION[kind]);
      expect(decision.actionClass, kind).toBe("OFFLINE_SAFE");
    }
  });
});

describe("WP2 — draft composition is pure and provisional", () => {
  it("composes an email DRAFT whose own banner states that sending is prohibited offline", () => {
    const draft = composeWorkplaceDraft({ kind: "EMAIL", title: "Hello", body: "Draft body" });
    expect(draft.offlineActionId).toBe("EMAIL_DRAFT");
    expect(draft.offlineClass.actionClass).toBe("OFFLINE_SAFE");
    expect(draft.provisionalNotice).toMatch(/EXTERNAL_COMMUNICATION_SEND/);
    expect(draft.provisionalNotice).toMatch(/prohibited offline/i);
    expect(draft.payloadHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("hashing is deterministic for queue integrity", () => {
    const a = composeWorkplaceDraft({ kind: "NOTE", title: "T", body: "B" });
    const b = composeWorkplaceDraft({ kind: "NOTE", title: "T", body: "B" });
    expect(a.payloadHash).toBe(b.payloadHash);
  });
});

describe("WP3 — HIVE-only dispatch and no PROHIBITED relaxation", () => {
  const registry = createDefaultNoeliaToolRegistry();

  it("the workplace tools are registered in the ONE registry, sideEffects NONE", () => {
    for (const name of ["workplace.draft.compose", "workplace.offline.capability"]) {
      const definition = registry.definition(name);
      expect(definition, name).toBeTruthy();
      expect(definition?.metadata.sideEffects).toBe("NONE");
      expect(definition?.risk).toBe("LOW");
    }
  });

  it("NO workplace tool exists that could send, submit or externally execute content", () => {
    const names = registry.list().map((tool) => tool.name);
    const workplaceNames = names.filter((name) => name.startsWith("workplace."));
    expect(workplaceNames.sort()).toEqual(["workplace.draft.compose", "workplace.offline.capability"]);
    // And across the WHOLE registry no tool offers external execution/sending.
    const forbidden = names.filter((name) => /\bsend\b|external\.execute|communications\.send/i.test(name));
    expect(forbidden).toHaveLength(0);
  });

  it("EXTERNAL_COMMUNICATION_SEND and EXTERNAL_EXECUTION_A7 remain PROHIBITED offline", () => {
    for (const actionId of ["EXTERNAL_COMMUNICATION_SEND", "EXTERNAL_EXECUTION_A7"]) {
      const action = findOfflineAction(actionId);
      expect(action?.class, actionId).toBe("PROHIBITED");
      const decision = evaluateOfflineActionClass(actionId);
      expect(decision.allowed, actionId).toBe(false);
    }
  });

  it("the new draft actions did not displace or reclassify ANY previously prohibited action", () => {
    const stillProhibited = [
      "FINANCIAL_POSTING",
      "PAYMENT_AUTHORIZATION",
      "CAPITAL_ALLOCATION_APPROVAL",
      "GOVERNANCE_APPROVAL",
      "CLINICAL_FINAL_DECISION",
      "PRIVILEGED_IDENTITY_CHANGE",
      "DEVICE_REGISTRATION_CHANGE",
      "EXTERNAL_COMMUNICATION_SEND",
      "EXTERNAL_EXECUTION_A7",
      "ASSET_TRANSFER",
      "FOUNDATION_GRANT_DECISION",
    ];
    for (const actionId of stillProhibited) {
      expect(findOfflineAction(actionId)?.class, actionId).toBe("PROHIBITED");
    }
  });
});
