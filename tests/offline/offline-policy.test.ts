import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AUTHORITATIVE_REVALIDATION_CHECKS,
  DEFAULT_OFFLINE_POLICY,
  OFFLINE_ACTIONS,
  describeOfflineCapability,
  evaluateOfflineActionClass,
  evaluateOfflineMutation,
  evaluateSyncConflict,
  findOfflineAction,
  type OfflineMutationRequest,
} from "../../src/lib/offline/policy";

/**
 * OFFLINE POLICY TESTS (OF1–OF8).
 *
 * Pure, database-free, clock-free (the caller supplies `now`). These assert the
 * institutional properties the transformation programme requires of offline
 * operation:
 *   • a prohibited action is refused even when every other condition is perfect,
 *   • an unclassified action is refused (fail-closed),
 *   • a provisional acceptance is never an authorization,
 *   • stale writes are surfaced, never merged,
 *   • and the existing Agriculture transport path still owns its own evidence.
 */

const NOW = "2026-12-24T12:00:00.000Z";

function request(overrides: Partial<OfflineMutationRequest> = {}): OfflineMutationRequest {
  return {
    actionId: "AGRICULTURE_HARVEST_OBSERVATION",
    principal: { userId: "USR_TEST", tenantId: "TEN_TEST", sessionValid: true },
    occurredAt: "2026-12-24T11:55:00.000Z",
    now: NOW,
    ...overrides,
  };
}

describe("OF1 — the registry is closed and fail-closed", () => {
  it("refuses an action that is not registered", () => {
    const decision = evaluateOfflineMutation(request({ actionId: "SOMETHING_NEW" }));
    expect(decision.allowed).toBe(false);
    expect(decision.verdict).toBe("DENIED_ACTION_UNREGISTERED");
    expect(decision.actionClass).toBeNull();
    expect(decision.explanation).toMatch(/treated as prohibited/i);
  });

  it("contains no duplicate action ids", () => {
    const ids = OFFLINE_ACTIONS.map((action) => action.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every entry names an institutional owner, a permission and a rationale", () => {
    for (const action of OFFLINE_ACTIONS) {
      expect(action.owner.length).toBeGreaterThan(0);
      expect(action.permission).toMatch(/:[\w.]+$/);
      expect(action.rationale.length).toBeGreaterThan(20);
    }
  });
});

describe("OF2 — consequential actions are prohibited regardless of freshness", () => {
  const prohibited = [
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

  it("refuses each of them with a prohibited verdict, on a perfectly fresh request", () => {
    for (const actionId of prohibited) {
      const decision = evaluateOfflineMutation(request({ actionId }));
      expect(decision.allowed, actionId).toBe(false);
      expect(decision.verdict, actionId).toBe("DENIED_ACTION_PROHIBITED");
      expect(decision.actionClass, actionId).toBe("PROHIBITED");
    }
  });

  it("still refuses them when a valid offline authorization is present", () => {
    const decision = evaluateOfflineMutation(
      request({
        actionId: "FINANCIAL_POSTING",
        offlineAuthorization: { issuedAt: "2026-12-24T11:00:00.000Z", expiresAt: "2026-12-24T23:00:00.000Z" },
      }),
    );
    expect(decision.allowed).toBe(false);
    expect(decision.verdict).toBe("DENIED_ACTION_PROHIBITED");
    // CAP_POSTING cannot be reached by presenting a window.
    expect(decision.explanation).toMatch(/Finance OS/);
  });

  it("covers the Foundation boundary explicitly", () => {
    const decision = evaluateOfflineActionClass("FOUNDATION_GRANT_DECISION");
    expect(decision.allowed).toBe(false);
    expect(decision.explanation).toMatch(/own lawful authority/i);
  });
});

describe("OF3 — a provisional acceptance is never an authorization", () => {
  it("allows an offline-safe action but marks it provisional and lists revalidation", () => {
    const decision = evaluateOfflineMutation(request());
    expect(decision.allowed).toBe(true);
    expect(decision.verdict).toBe("ALLOWED_PROVISIONAL");
    expect(decision.actionClass).toBe("OFFLINE_SAFE");
    expect(decision.provisional).toBe(true);
    expect(decision.explanation).toMatch(/not an institutional record until/i);
    expect(decision.revalidation).toEqual(AUTHORITATIVE_REVALIDATION_CHECKS);
    // The full revalidation contract must include every check the programme names.
    for (const check of ["AUTHENTICATION", "PERMISSION", "TENANT_SCOPE", "LEGAL_ENTITY_SCOPE", "RECORD_VERSION", "APPROVAL_STATUS", "IDEMPOTENCY"] as const) {
      expect(decision.revalidation).toContain(check);
    }
  });

  it("returns the same (provisional) marker even on a denial, so callers cannot read it as approval", () => {
    const decision = evaluateOfflineMutation(request({ actionId: "FINANCIAL_POSTING" }));
    expect(decision.provisional).toBe(true);
    expect(decision.allowed).toBe(false);
  });
});

describe("OF4 — context, devices and authorization windows", () => {
  it("refuses without an authenticated, still-valid session context", () => {
    for (const principal of [
      { userId: null, tenantId: "TEN_TEST", sessionValid: true },
      { userId: "USR_TEST", tenantId: null, sessionValid: true },
      { userId: "USR_TEST", tenantId: "TEN_TEST", sessionValid: false },
    ]) {
      const decision = evaluateOfflineMutation(request({ principal }));
      expect(decision.allowed).toBe(false);
      expect(decision.verdict).toBe("DENIED_MISSING_CONTEXT");
    }
  });

  it("refuses a revoked device before considering the action class", () => {
    const decision = evaluateOfflineMutation(request({ deviceRevoked: true }));
    expect(decision.verdict).toBe("DENIED_DEVICE_REVOKED");
  });

  it("refuses an expired offline authorization and one that is too long", () => {
    const expired = evaluateOfflineMutation(
      request({ offlineAuthorization: { issuedAt: "2026-12-23T10:00:00.000Z", expiresAt: "2026-12-24T10:00:00.000Z" } }),
    );
    expect(expired.verdict).toBe("DENIED_OFFLINE_AUTHORIZATION_EXPIRED");

    const tooLong = evaluateOfflineMutation(
      request({ offlineAuthorization: { issuedAt: "2026-12-20T12:00:00.000Z", expiresAt: "2026-12-24T12:30:00.000Z" } }),
    );
    expect(tooLong.verdict).toBe("DENIED_OFFLINE_AUTHORIZATION_TOO_LONG");
  });

  it("accepts a valid, bounded offline authorization", () => {
    const decision = evaluateOfflineMutation(
      request({ offlineAuthorization: { issuedAt: "2026-12-24T06:00:00.000Z", expiresAt: "2026-12-25T06:00:00.000Z" } }),
    );
    expect(decision.allowed).toBe(true);
  });
});

describe("OF5 — time and queue limits mirror the existing Agriculture windows", () => {
  it("refuses skew and staleness at the documented boundaries", () => {
    const skewed = evaluateOfflineMutation(request({ occurredAt: "2026-12-24T12:30:00.000Z" }));
    expect(skewed.verdict).toBe("DENIED_CLOCK_SKEW");

    const stale = evaluateOfflineMutation(request({ occurredAt: "2026-12-10T12:00:00.000Z" }));
    expect(stale.verdict).toBe("DENIED_STALE");
    expect(stale.explanation).toMatch(/7-day offline window/);
  });

  it("uses the same numeric windows as the Agriculture envelope", () => {
    expect(DEFAULT_OFFLINE_POLICY.staleWindowMs).toBe(7 * 24 * 60 * 60 * 1000);
    expect(DEFAULT_OFFLINE_POLICY.maximumFutureClockSkewMs).toBe(5 * 60 * 1000);
  });

  it("refuses a device whose queue is beyond the policy limit", () => {
    const decision = evaluateOfflineMutation(request({ queueDepth: DEFAULT_OFFLINE_POLICY.maximumQueueDepth + 1 }));
    expect(decision.verdict).toBe("DENIED_QUEUE_LIMIT");
  });

  it("refuses an unparseable time rather than assuming freshness", () => {
    expect(evaluateOfflineMutation(request({ occurredAt: "not-a-time" })).verdict).toBe("DENIED_MISSING_CONTEXT");
    expect(evaluateOfflineMutation(request({ now: "not-a-time" })).verdict).toBe("DENIED_MISSING_CONTEXT");
  });
});

describe("OF6 — conflicts are surfaced, never merged silently", () => {
  it("returns DUPLICATE_REPLAY for an already-applied envelope", () => {
    const outcome = evaluateSyncConflict({
      envelopeId: "ENV_1",
      appliedEnvelopeIds: ["ENV_1"],
      expectedRecordVersion: 3,
      authoritativeRecordVersion: 3,
    });
    expect(outcome.verdict).toBe("DUPLICATE_REPLAY");
    expect(outcome.accepted).toBe(false);
  });

  it("refuses an unversioned write instead of assuming last-write-wins", () => {
    const outcome = evaluateSyncConflict({
      envelopeId: "ENV_2",
      appliedEnvelopeIds: [],
      expectedRecordVersion: null,
      authoritativeRecordVersion: 4,
    });
    expect(outcome.verdict).toBe("REJECT_UNVERSIONED_WRITE");
    expect(outcome.explanation).toMatch(/silent overwrite/i);
  });

  it("reports a stale write when the authoritative record moved on", () => {
    const outcome = evaluateSyncConflict({
      envelopeId: "ENV_3",
      appliedEnvelopeIds: [],
      expectedRecordVersion: 2,
      authoritativeRecordVersion: 5,
    });
    expect(outcome.verdict).toBe("CONFLICT_STALE_WRITE");
    expect(outcome.accepted).toBe(false);
    expect(outcome.explanation).toContain("version 5");
  });

  it("accepts only a non-replay write against the current version", () => {
    const outcome = evaluateSyncConflict({
      envelopeId: "ENV_4",
      appliedEnvelopeIds: ["ENV_OTHER"],
      expectedRecordVersion: 5,
      authoritativeRecordVersion: 5,
    });
    expect(outcome.verdict).toBe("ACCEPT");
    expect(outcome.accepted).toBe(true);
  });
});

describe("OF7 — the existing Agriculture transport path keeps its own evidence", () => {
  const source = readFileSync(resolve(process.cwd(), "src/lib/agriculture/index.ts"), "utf8");

  it("asks the canonical policy about the action class", () => {
    expect(source).toMatch(/evaluateOfflineActionClass\("AGRICULTURE_HARVEST_OBSERVATION"\)/);
    expect(source).toMatch(/@\/lib\/offline\/policy/);
  });

  it("does not duplicate the staleness or replay logic that the domain already owns", () => {
    // The domain's REJECTED_STALE row and idempotent replay remain its own; the
    // policy call must not shadow them with a second time comparison.
    expect(source).toMatch(/status: "REJECTED_STALE"/);
    expect(source).toMatch(/syncReplayResult/);
    expect(source).not.toMatch(/DENIED_STALE/);
  });

  it("the registered harvest action is OFFLINE_SAFE and resolves", () => {
    const action = findOfflineAction("AGRICULTURE_HARVEST_OBSERVATION");
    expect(action?.class).toBe("OFFLINE_SAFE");
    expect(action?.permission).toBe("agriculture:data.manage");
  });
});

describe("OF8 — the capability description cannot overclaim", () => {
  it("reports PARTIAL and states the honest limits of each implemented capability", () => {
    const description = describeOfflineCapability();
    expect(description.status).toBe("PARTIAL");
    // X10THINK P0–P2: these capabilities now exist in the repository —
    // migration 0109 (device registry), src/lib/offline/client (encrypted
    // provisional store) and public/sw.js (tenant-free shell, flagged off).
    expect(description.serviceWorker).toBe(true);
    expect(description.localDatabase).toBe(true);
    expect(description.deviceRegistry).toBe(true);
    expect(description.policyRegistry).toBe(true);
    expect(description.prohibitedCount).toBeGreaterThanOrEqual(10);
    expect(description.notes.join(" ")).toMatch(/Remote revocation cannot reach a disconnected device/i);
    // Existence must never be read as blanket coverage: each capability note
    // carries its limit, and the overall status stays PARTIAL.
    expect(description.notes.join(" ")).toMatch(/never touches \/api\//i);
    expect(description.notes.join(" ")).toMatch(/key is destroyed on logout/i);
    expect(description.notes.join(" ")).toMatch(/online-only acts/i);
    expect(description.notes.join(" ")).toMatch(/does not by itself make any client offline-capable/i);
  });
});
