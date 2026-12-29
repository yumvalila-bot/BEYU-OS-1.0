import { describe, it, expect } from "vitest";
import {
  CorneaBankError,
  REQUIRED_SCREENS,
  allocateTissue,
  assessEligibility,
  authorizeRetrieval,
  completeProcessing,
  disposeTissue,
  makeTissueId,
  quarantine,
  recordConsent,
  recordFollowUp,
  recordScreen,
  recordTemperatureExcursion,
  recordTransplantation,
  recallByDonor,
  registerDonor,
  releaseTissue,
  requestRelease,
  storeTissue,
  submitForQualityReview,
  verifyHistory,
  type Actor,
  type TissueRecord,
} from "../../sectors/health/backend/src/modules/cornea-bank/cornea-bank";

const AT = "2026-12-23T10:00:00.000Z";
const staff = (actorId: string, role: string, tenantId = "tenant-1"): Actor => ({
  actorId,
  role,
  tenantId,
  facilityCode: "HNH-01",
});
const nurse = staff("user-nurse", "nurse");
const tech = staff("user-tech", "lab_technician");
const qualityOfficer = staff("user-quality", "cornea_bank_quality_officer");
const requester = staff("user-requester", "surgeon");

function eligible(): TissueRecord {
  let r = registerDonor({ donorRef: "DONOR-REF-001", sequence: 42, at: AT }, nurse);
  r = recordConsent(r, nurse, AT);
  for (const s of REQUIRED_SCREENS) r = recordScreen(r, tech, AT, s, "NEGATIVE");
  return assessEligibility(r, qualityOfficer, AT);
}

function atQualityReview(): TissueRecord {
  let r = eligible();
  r = authorizeRetrieval(r, nurse, AT);
  r = completeProcessing(r, tech, AT);
  r = storeTissue(r, tech, AT, "freezer-A-03");
  return submitForQualityReview(r, tech, AT);
}

describe("cornea-bank domain core", () => {
  it("generates deterministic PHI-free tissue ids with checksum", () => {
    expect(makeTissueId("HNH-01", 42)).toMatch(/^CB-HNH-01-[0-9A-Z]{6}-[0-9A-F]{4}$/);
    expect(makeTissueId("HNH-01", 42)).toBe(makeTissueId("hnh-01", 42));
    expect(makeTissueId("HNH-01", 43)).not.toBe(makeTissueId("HNH-01", 42));
  });

  it("walks the full governed lifecycle to follow-up with a valid hash chain", () => {
    let r = atQualityReview();
    r = requestRelease(r, requester, AT);
    r = releaseTissue(r, qualityOfficer, AT);
    r = allocateTissue(r, requester, AT, "RECIPIENT-REF-009");
    r = recordTransplantation(r, requester, AT);
    r = recordFollowUp(r, nurse, AT);
    expect(r.status).toBe("FOLLOW_UP");
    expect(verifyHistory(r)).toBe(true);
    expect(r.history.length).toBeGreaterThanOrEqual(13);
  });

  it("detects tampering with the history chain", () => {
    const r = atQualityReview();
    const tampered = { ...r, history: r.history.map((e) => ({ ...e })) };
    tampered.history[0]!.detail = { donorRef: "FORGED" };
    expect(verifyHistory(tampered)).toBe(false);
  });

  it("blocks eligibility when consent is missing or screens are incomplete", () => {
    const noConsent = registerDonor({ donorRef: "D-2", sequence: 1, at: AT }, nurse);
    expect(() => assessEligibility(noConsent, qualityOfficer, AT)).toThrowError(CorneaBankError);

    let r = recordConsent(noConsent, nurse, AT);
    expect(() => assessEligibility(r, qualityOfficer, AT)).toThrowError(/Missing required screens/);
  });

  it("quarantines tissue with a reactive screen instead of making it eligible", () => {
    let r = recordConsent(registerDonor({ donorRef: "D-3", sequence: 2, at: AT }, nurse), nurse, AT);
    for (const s of REQUIRED_SCREENS)
      r = recordScreen(r, tech, AT, s, s === "HIV" ? "REACTIVE" : "NEGATIVE");
    r = assessEligibility(r, qualityOfficer, AT);
    expect(r.status).toBe("QUARANTINED");
  });

  it("never releases by automated, AI, unauthorized, or non-independent actors", () => {
    const r = requestRelease(atQualityReview(), requester, AT);
    expect(() => releaseTissue(r, staff("SYSTEM", "system"), AT)).toThrowError(/automated or AI/);
    expect(() => releaseTissue(r, staff("noelia", "ai"), AT)).toThrowError(/automated or AI/);
    expect(() => releaseTissue(r, nurse, AT)).toThrowError(/may not release/);
    // processing actor (tech) is also not in the authorized release roles
    expect(() => releaseTissue(r, tech, AT)).toThrowError(/may not release/);
    // independent authorized human succeeds
    expect(releaseTissue(r, qualityOfficer, AT).status).toBe("RELEASE");
  });

  it("rejects cross-tenant transitions", () => {
    const r = registerDonor({ donorRef: "D-4", sequence: 3, at: AT }, nurse);
    expect(() => recordConsent(r, staff("x", "nurse", "tenant-2"), AT)).toThrowError(/tenant/);
  });

  it("forces quarantine on temperature excursion and blocks disposal from storage", () => {
    const stored = storeTissue(completeProcessing(authorizeRetrieval(eligible(), nurse, AT), tech, AT), tech, AT, "freezer-A-01");
    const q = recordTemperatureExcursion(stored, tech, AT, { observedC: -70, expectedC: -80 });
    expect(q.status).toBe("QUARANTINED");
    expect(() => disposeTissue(stored, qualityOfficer, AT, "expired")).toThrowError(/QUARANTINED or REJECTED/);
    expect(disposeTissue(q, qualityOfficer, AT, "quality_failure").status).toBe("DISPOSED");
  });

  it("recall quarantines all non-terminal tissues of the donor only", () => {
    const a = eligible();
    const b = atQualityReview();
    const other = registerDonor({ donorRef: "OTHER", sequence: 9, at: AT }, nurse);
    const recalled = recallByDonor([a, b, other], a.donorRef, qualityOfficer, AT);
    expect(recalled[0]?.status).toBe("QUARANTINED");
    expect(recalled[1]?.status).toBe("QUARANTINED");
    expect(recalled[2]?.status).toBe("DONOR");
  });

  it("does not mutate input records and forbids duplicate screen records", () => {
    const r0 = recordConsent(registerDonor({ donorRef: "D-5", sequence: 5, at: AT }, nurse), nurse, AT);
    const r1 = recordScreen(r0, tech, AT, "HIV", "NEGATIVE");
    expect(r0.screens).toHaveLength(0);
    expect(r1.screens).toHaveLength(1);
    expect(() => recordScreen(r1, tech, AT, "HIV", "NEGATIVE")).toThrowError(/already recorded/);
    expect(() => quarantine(r0, nurse, AT, "manual_hold")).not.toThrow();
  });
});
