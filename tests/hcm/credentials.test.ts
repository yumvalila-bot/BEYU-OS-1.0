/**
 * HCM PROFESSIONAL CREDENTIALS (migration 0105) — pure honesty-gate tests.
 *
 * The DB-integrity guarantees (VERIFIED-requires-evidence CHECK, CPD
 * verified-requires-evidence CHECK, date-order CHECK, RLS fail-closed,
 * runtime role DELETE withheld) are enforced by PostgreSQL and were verified
 * against a live local database during implementation. These unit tests pin
 * the complementary pure-logic contract so the two layers cannot silently
 * disagree:
 *
 *   * an unverified credential is never presented as current;
 *   * an expired credential is never presented as current;
 *   * VERIFICATION_FAILED is never masked as merely pending;
 *   * SUPERSEDED is terminal;
 *   * self-declared CPD hours never satisfy a requirement; only VERIFIED
 *     hours do;
 *   * verification evidence must name source, checkedOn (not future),
 *     checkedBy and reference — or the write is refused by the service.
 */
import { describe, expect, it } from "vitest";
import {
  CREDENTIAL_EXPIRY_WARNING_DAYS,
  assertVerificationEvidence,
  assertVerificationTransition,
  canTransitionVerification,
  evaluateCpdStanding,
  evaluateCredentialStatus,
  isExpiringWithin,
  summarizeCredentialPosture,
} from "@/lib/hcm-credentials";
import { HcmError } from "@/lib/hcm";

const TODAY = "2026-12-15";

describe("evaluateCredentialStatus — the register can never overstate currency", () => {
  it("VERIFIED, unexpired and outside the window reads CURRENT", () => {
    expect(evaluateCredentialStatus({ verificationStatus: "VERIFIED", expiresOn: "2027-06-30", today: TODAY })).toBe("CURRENT");
  });
  it("VERIFIED within the warning window reads EXPIRING_SOON", () => {
    const soon = "2027-01-15";
    expect(isExpiringWithin(soon, CREDENTIAL_EXPIRY_WARNING_DAYS, TODAY)).toBe(true);
    expect(evaluateCredentialStatus({ verificationStatus: "VERIFIED", expiresOn: soon, today: TODAY })).toBe("EXPIRING_SOON");
  });
  it("VERIFIED expiring exactly on the last warning day reads EXPIRING_SOON", () => {
    const edge = new Date("2026-12-15T00:00:00Z");
    edge.setUTCDate(edge.getUTCDate() + CREDENTIAL_EXPIRY_WARNING_DAYS);
    const edgeIso = edge.toISOString().slice(0, 10);
    expect(evaluateCredentialStatus({ verificationStatus: "VERIFIED", expiresOn: edgeIso, today: TODAY })).toBe("EXPIRING_SOON");
  });
  it("VERIFIED one day past the window reads CURRENT", () => {
    const past = new Date("2026-12-15T00:00:00Z");
    past.setUTCDate(past.getUTCDate() + CREDENTIAL_EXPIRY_WARNING_DAYS + 1);
    expect(evaluateCredentialStatus({ verificationStatus: "VERIFIED", expiresOn: past.toISOString().slice(0, 10), today: TODAY })).toBe("CURRENT");
  });
  it("an expired VERIFIED credential reads EXPIRED — never CURRENT", () => {
    expect(evaluateCredentialStatus({ verificationStatus: "VERIFIED", expiresOn: "2026-12-01", today: TODAY })).toBe("EXPIRED");
  });
  it("expiry outranks everything except SUPERSEDED/VERIFICATION_FAILED ordering", () => {
    expect(evaluateCredentialStatus({ verificationStatus: "UNVERIFIED", expiresOn: "2026-12-01", today: TODAY })).toBe("EXPIRED");
  });
  it("VERIFICATION_FAILED always reads VERIFICATION_FAILED, never pending silence", () => {
    expect(evaluateCredentialStatus({ verificationStatus: "VERIFICATION_FAILED", expiresOn: null, today: TODAY })).toBe("VERIFICATION_FAILED");
    expect(evaluateCredentialStatus({ verificationStatus: "VERIFICATION_FAILED", expiresOn: "2027-06-01", today: TODAY })).toBe("VERIFICATION_FAILED");
  });
  it("SUPERSEDED is terminal and outranks dates", () => {
    expect(evaluateCredentialStatus({ verificationStatus: "SUPERSEDED", expiresOn: "2027-06-01", today: TODAY })).toBe("SUPERSEDED");
  });
  it("UNVERIFIED without expiry reads UNVERIFIED; VERIFICATION_UNAVAILABLE stays honest", () => {
    expect(evaluateCredentialStatus({ verificationStatus: "UNVERIFIED", expiresOn: null, today: TODAY })).toBe("UNVERIFIED");
    expect(evaluateCredentialStatus({ verificationStatus: "VERIFICATION_UNAVAILABLE", expiresOn: null, today: TODAY })).toBe("VERIFICATION_UNAVAILABLE");
  });
});

describe("summarizeCredentialPosture — aggregate only, no personal data", () => {
  it("counts every effective status bucket exactly once", () => {
    const rows = [
      { verificationStatus: "VERIFIED", expiresOn: "2027-06-30" },       // current
      { verificationStatus: "VERIFIED", expiresOn: "2027-01-10" },       // expiring soon
      { verificationStatus: "VERIFIED", expiresOn: "2026-01-01" },       // expired
      { verificationStatus: "UNVERIFIED", expiresOn: null },             // unverified
      { verificationStatus: "VERIFICATION_FAILED", expiresOn: null },    // failed
      { verificationStatus: "VERIFICATION_UNAVAILABLE", expiresOn: null },// unavailable
      { verificationStatus: "SUPERSEDED", expiresOn: null },             // superseded
    ];
    expect(summarizeCredentialPosture(rows, TODAY)).toEqual({
      total: 7,
      current: 1,
      expiringSoon: 1,
      expired: 1,
      unverified: 1,
      verificationFailed: 1,
      verificationUnavailable: 1,
      superseded: 1,
    });
  });
  it("an empty register is a zero posture, not an error", () => {
    expect(summarizeCredentialPosture([], TODAY).total).toBe(0);
  });
});

describe("evaluateCpdStanding — only VERIFIED hours satisfy a requirement", () => {
  const rec = (hours: number, verified: boolean, completedOn = "2026-03-01") => ({ hours, verified, completedOn });
  it("self-declared hours alone never meet the requirement", () => {
    const standing = evaluateCpdStanding([rec(40, false)], { year: "2026", requiredHours: 20 });
    expect(standing.totalHours).toBe(40);
    expect(standing.verifiedHours).toBe(0);
    expect(standing.metOnVerifiedHours).toBe(false);
    expect(standing.metOnTotalHours).toBe(true); // visible, never treated as satisfaction
  });
  it("verified hours satisfy the requirement", () => {
    const standing = evaluateCpdStanding([rec(12, true), rec(10, false)], { year: "2026", requiredHours: 10 });
    expect(standing.verifiedHours).toBe(12);
    expect(standing.metOnVerifiedHours).toBe(true);
  });
  it("records outside the policy year are ignored", () => {
    const standing = evaluateCpdStanding([rec(30, true, "2025-11-01")], { year: "2026", requiredHours: 10 });
    expect(standing.totalHours).toBe(0);
  });
  it("rejects a malformed policy instead of silently passing", () => {
    expect(() => evaluateCpdStanding([], { year: "26", requiredHours: 10 })).toThrow(HcmError);
    expect(() => evaluateCpdStanding([], { year: "2026", requiredHours: 0 })).toThrow(HcmError);
  });
});

describe("verification lifecycle — SUPERSEDED is terminal, transitions are closed", () => {
  it("a verification can be recorded from UNVERIFIED", () => {
    expect(canTransitionVerification("UNVERIFIED", "VERIFIED")).toBe(true);
    expect(canTransitionVerification("UNVERIFIED", "VERIFICATION_FAILED")).toBe(true);
    expect(canTransitionVerification("UNVERIFIED", "VERIFICATION_UNAVAILABLE")).toBe(true);
  });
  it("VERIFIED cannot spring directly back to UNVERIFIED (consistency over convenience)", () => {
    expect(canTransitionVerification("VERIFIED", "UNVERIFIED")).toBe(false);
    expect(() => assertVerificationTransition("VERIFIED", "UNVERIFIED")).toThrow(HcmError);
  });
  it("a VERIFIED credential may fail re-verification (facts change) and may be superseded", () => {
    expect(canTransitionVerification("VERIFIED", "VERIFICATION_FAILED")).toBe(true);
    expect(canTransitionVerification("VERIFIED", "SUPERSEDED")).toBe(true);
  });
  it("SUPERSEDED admits no further transitions", () => {
    for (const target of ["UNVERIFIED", "VERIFIED", "VERIFICATION_FAILED", "VERIFICATION_UNAVAILABLE", "SUPERSEDED"] as const) {
      expect(canTransitionVerification("SUPERSEDED", target)).toBe(false);
    }
  });
});

describe("assertVerificationEvidence — no evidence, no verification", () => {
  it("accepts a complete evidence object", () => {
    const e = assertVerificationEvidence({ source: "MCT registry", checkedOn: "2026-12-10", checkedBy: "hcm.officer", reference: "REG-2026-0001" }, TODAY);
    expect(e.source).toBe("MCT registry");
    expect(e.checkedOn).toBe("2026-12-10");
  });
  it("rejects malformed evidence payloads", () => {
    const malformed: Array<[string, unknown]> = [
      ["empty object", {}],
      ["missing keys", { source: "x" }],
      ["blank source", { source: "  ", checkedOn: "2026-12-10", checkedBy: "u", reference: "r" }],
      ["missing checkedBy", { source: "x", checkedOn: "2026-12-10", reference: "r" }],
    ];
    for (const [label, evidence] of malformed) {
      expect(() => assertVerificationEvidence(evidence as never, TODAY), label).toThrow(HcmError);
    }
  });
  it("a future checkedOn is refused — evidence cannot predate the check", () => {
    expect(() =>
      assertVerificationEvidence({ source: "x", checkedOn: "2026-12-20", checkedBy: "u", reference: "r" }, TODAY),
    ).toThrow(HcmError);
  });
  it("a non-object evidence payload is refused", () => {
    expect(() => assertVerificationEvidence(null as never, TODAY)).toThrow(HcmError);
    expect(() => assertVerificationEvidence("string" as never, TODAY)).toThrow(HcmError);
  });
});
