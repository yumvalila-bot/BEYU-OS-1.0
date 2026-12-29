/**
 * Cornea bank engine — tissue traceability and release safety.
 *
 * The engine is pure (no database, no clock): every transition returns a new
 * record with an appended, hash-chained event. These tests pin the safety
 * properties that a tissue bank cannot be wrong about:
 *   - no eligibility without consent and a complete negative screen panel;
 *   - no release by an automated/AI actor, an unauthorised role, or a person
 *     who processed or requested the tissue;
 *   - terminal states are absorbing;
 *   - the event chain is tamper-evident.
 */
import {
  Actor,
  CorneaBankError,
  REQUIRED_SCREENS,
  TERMINAL_STATUSES,
  TissueRecord,
  allocateTissue,
  assessEligibility,
  authorizeRetrieval,
  completeProcessing,
  disposeTissue,
  makeTissueId,
  quarantine,
  recallByDonor,
  recordConsent,
  recordFollowUp,
  recordScreen,
  recordTemperatureExcursion,
  recordTransplantation,
  registerDonor,
  rejectTissue,
  releaseTissue,
  requestRelease,
  storeTissue,
  submitForQualityReview,
  verifyHistory,
} from "./cornea-bank";

const TENANT = "11111111-1111-1111-1111-111111111111";
const AT = "2026-12-28T08:00:00.000Z";

function actor(over: Partial<Actor> = {}): Actor {
  return {
    actorId: "00000000-0000-0000-0000-0000000000a1",
    role: "cornea_bank_technician",
    tenantId: TENANT,
    facilityCode: "HNH-01",
    ...over,
  };
}

const technician = () =>
  actor({ actorId: "00000000-0000-0000-0000-0000000000a1" });
const qualityOfficer = () =>
  actor({
    actorId: "00000000-0000-0000-0000-0000000000b2",
    role: "cornea_bank_quality_officer",
  });

function donor(): TissueRecord {
  return registerDonor(
    { donorRef: "DONOR-PSEUDO-7", sequence: 42, at: AT },
    technician(),
  );
}

function withScreens(
  record: TissueRecord,
  results: Record<string, "NEGATIVE" | "REACTIVE" | "INDETERMINATE"> = {},
): TissueRecord {
  let r = recordConsent(record, technician(), AT);
  for (const screen of REQUIRED_SCREENS)
    r = recordScreen(
      r,
      technician(),
      AT,
      screen,
      results[screen] ?? "NEGATIVE",
    );
  return r;
}

function eligible(): TissueRecord {
  return assessEligibility(withScreens(donor()), technician(), AT);
}

/** Eligible tissue advanced to QUALITY_REVIEW, with processing/requesting actors. */
function atQualityReview(): TissueRecord {
  let r = authorizeRetrieval(eligible(), technician(), AT);
  r = completeProcessing(r, technician(), AT);
  r = storeTissue(r, technician(), AT, "FREEZER-A/SLOT-3");
  r = submitForQualityReview(r, technician(), AT);
  r = requestRelease(
    r,
    actor({ actorId: "00000000-0000-0000-0000-0000000000c3" }),
    AT,
  );
  return r;
}

function code(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    return e instanceof CorneaBankError ? e.code : `NOT_CORNEA_BANK_ERROR:${e}`;
  }
  return "NO_THROW";
}

describe("cornea bank engine", () => {
  describe("identity and traceability", () => {
    it("registers a donor as a DONOR record with a genesis-linked first event", () => {
      const r = donor();
      expect(r.status).toBe("DONOR");
      expect(r.history).toHaveLength(1);
      expect(r.history[0].type).toBe("DONOR_REGISTERED");
      expect(r.history[0].from).toBeNull();
      expect(r.history[0].prevHash).toBe("0".repeat(64));
      expect(r.history[0].to).toBe("DONOR");
      expect(r.tenantId).toBe(TENANT);
      expect(verifyHistory(r)).toBe(true);
    });

    it("derives a deterministic, PHI-free tissue id from facility + sequence", () => {
      const a = makeTissueId("hnh-01", 42);
      const b = makeTissueId("HNH-01", 42);
      expect(a).toBe(b);
      expect(a).toMatch(/^CB-HNH-01-[0-9A-Z]{6}-[0-9A-F]{4}$/);
      expect(makeTissueId("HNH-01", 43)).not.toBe(a);
      expect(a).not.toContain("DONOR-PSEUDO-7");
    });

    it("refuses an empty or over-long donor reference", () => {
      expect(
        code(() =>
          registerDonor({ donorRef: "", sequence: 1, at: AT }, technician()),
        ),
      ).toBe("INVALID_TRANSITION");
      expect(
        code(() =>
          registerDonor(
            { donorRef: "x".repeat(65), sequence: 1, at: AT },
            technician(),
          ),
        ),
      ).toBe("INVALID_TRANSITION");
    });

    it("rejects an actor from another tenant on every mutating step", () => {
      const other = actor({ tenantId: "22222222-2222-2222-2222-222222222222" });
      expect(code(() => recordConsent(donor(), other, AT))).toBe(
        "TENANT_MISMATCH",
      );
      expect(code(() => quarantine(donor(), other, AT, "reason"))).toBe(
        "TENANT_MISMATCH",
      );
      expect(code(() => releaseTissue(atQualityReview(), other, AT))).toBe(
        "TENANT_MISMATCH",
      );
    });

    it("does not mutate the input record (append-only, not in-place)", () => {
      const r = donor();
      const after = recordConsent(r, technician(), AT);
      expect(r.status).toBe("DONOR");
      expect(r.history).toHaveLength(1);
      expect(after.history).toHaveLength(2);
    });

    it("builds a tamper-evident chain and detects an edited event", () => {
      const r = atQualityReview();
      expect(verifyHistory(r)).toBe(true);

      const tampered: TissueRecord = {
        ...r,
        history: r.history.map((e, i) =>
          i === 2
            ? {
                ...e,
                detail: { screen: "HIV", result: "NEGATIVE", injected: true },
              }
            : e,
        ),
      };
      expect(verifyHistory(tampered)).toBe(false);

      const reordered: TissueRecord = {
        ...r,
        history: [r.history[1], r.history[0], ...r.history.slice(2)],
      };
      expect(verifyHistory(reordered)).toBe(false);
    });
  });

  describe("consent and screening", () => {
    it("requires status DONOR before consent can be recorded", () => {
      const consented = recordConsent(donor(), technician(), AT);
      expect(consented.status).toBe("CONSENT");
      expect(consented.consent).toMatchObject({
        recorded: true,
        recordedAt: AT,
      });
      expect(code(() => recordConsent(consented, technician(), AT))).toBe(
        "INVALID_TRANSITION",
      );
    });

    it("requires status CONSENT before a screen can be recorded", () => {
      expect(
        code(() => recordScreen(donor(), technician(), AT, "HIV", "NEGATIVE")),
      ).toBe("INVALID_TRANSITION");
    });

    it("refuses to overwrite a recorded screen (corrections need a new record)", () => {
      const r = recordScreen(
        recordConsent(donor(), technician(), AT),
        technician(),
        AT,
        "HIV",
        "NEGATIVE",
      );
      expect(
        code(() => recordScreen(r, technician(), AT, "HIV", "REACTIVE")),
      ).toBe("INVALID_TRANSITION");
    });

    it("fail-closes eligibility when consent was never recorded", () => {
      // Forged boundary state: CONSENT status with no consent payload.
      const forged: TissueRecord = {
        ...donor(),
        status: "CONSENT",
        consent: null,
      };
      expect(code(() => assessEligibility(forged, technician(), AT))).toBe(
        "CONSENT_REQUIRED",
      );
    });

    it("names every missing screen rather than advancing", () => {
      let r = recordConsent(donor(), technician(), AT);
      r = recordScreen(r, technician(), AT, "HIV", "NEGATIVE");
      r = recordScreen(r, technician(), AT, "HBV", "NEGATIVE");
      try {
        assessEligibility(r, technician(), AT);
        throw new Error("expected refusal");
      } catch (e) {
        expect(e).toBeInstanceOf(CorneaBankError);
        const err = e as CorneaBankError;
        expect(err.code).toBe("SCREEN_MISSING");
        expect(err.message).toContain("HCV");
        expect(err.message).toContain("SYPHILIS");
        expect(err.message).toContain("HTLV");
        expect(err.message).not.toContain("HIV,");
      }
    });

    it.each(["REACTIVE", "INDETERMINATE"] as const)(
      "quarantines instead of clearing eligibility on a %s screen",
      (result) => {
        const r = assessEligibility(
          withScreens(donor(), { HCV: result }),
          technician(),
          AT,
        );
        expect(r.status).toBe("QUARANTINED");
        expect(r.history[r.history.length - 1].detail).toMatchObject({
          reason: "reactive_or_indeterminate_screen",
        });
      },
    );

    it("clears eligibility only with consent plus a complete negative panel", () => {
      const r = eligible();
      expect(r.status).toBe("ELIGIBILITY");
      expect(r.screens).toHaveLength(REQUIRED_SCREENS.length);
      expect(verifyHistory(r)).toBe(true);
    });
  });

  describe("processing and quality release", () => {
    it("walks the full lifecycle without skipping a state", () => {
      let r = atQualityReview();
      r = releaseTissue(r, qualityOfficer(), AT);
      expect(r.status).toBe("RELEASE");
      r = allocateTissue(r, qualityOfficer(), AT, "RECIPIENT-REF-9");
      r = recordTransplantation(r, qualityOfficer(), AT);
      r = recordFollowUp(r, qualityOfficer(), AT);

      expect(r.status).toBe("FOLLOW_UP");
      expect(r.history.map((e) => e.to)).toEqual([
        "DONOR",
        "CONSENT",
        "CONSENT",
        "CONSENT",
        "CONSENT",
        "CONSENT",
        "CONSENT",
        "ELIGIBILITY",
        "RETRIEVAL",
        "PROCESSING",
        "STORAGE",
        "QUALITY_REVIEW",
        "QUALITY_REVIEW",
        "RELEASE",
        "ALLOCATION",
        "TRANSPLANTATION",
        "FOLLOW_UP",
      ]);
      expect(verifyHistory(r)).toBe(true);
    });

    it("refuses to skip a state (storage before processing)", () => {
      const r = authorizeRetrieval(eligible(), technician(), AT);
      expect(code(() => storeTissue(r, technician(), AT, "FREEZER-A"))).toBe(
        "INVALID_TRANSITION",
      );
    });

    it("requires a storage location", () => {
      const r = completeProcessing(
        authorizeRetrieval(eligible(), technician(), AT),
        technician(),
        AT,
      );
      expect(code(() => storeTissue(r, technician(), AT, ""))).toBe(
        "INVALID_TRANSITION",
      );
    });

    it("forbids automated and AI actors from releasing tissue", () => {
      const r = atQualityReview();
      for (const actorId of [
        "SYSTEM",
        "hive",
        "ai:noelia-1",
        "noelia",
        "automated",
      ]) {
        expect(
          code(() =>
            releaseTissue(
              r,
              actor({ actorId, role: "cornea_bank_quality_officer" }),
              AT,
            ),
          ),
        ).toBe("AUTOMATED_RELEASE_FORBIDDEN");
      }
    });

    it("forbids release by a role without release authority", () => {
      expect(
        code(() => releaseTissue(atQualityReview(), technician(), AT)),
      ).toBe("RELEASE_NOT_AUTHORIZED");
    });

    it("forbids release by the actor who processed the tissue", () => {
      let r = authorizeRetrieval(eligible(), technician(), AT);
      r = completeProcessing(r, qualityOfficer(), AT);
      r = storeTissue(r, technician(), AT, "FREEZER-A");
      r = submitForQualityReview(r, technician(), AT);
      expect(code(() => releaseTissue(r, qualityOfficer(), AT))).toBe(
        "RELEASE_REQUIRES_INDEPENDENT_HUMAN",
      );
    });

    it("forbids release by the actor who requested it", () => {
      expect(
        code(() =>
          releaseTissue(
            atQualityReview(),
            actor({
              actorId: "00000000-0000-0000-0000-0000000000c3",
              role: "eye_bank_director",
            }),
            AT,
          ),
        ),
      ).toBe("RELEASE_REQUIRES_INDEPENDENT_HUMAN");
    });

    it("allows an independent authorised human to release", () => {
      const r = releaseTissue(atQualityReview(), qualityOfficer(), AT);
      expect(r.status).toBe("RELEASE");
      expect(r.releasedBy).toBe("00000000-0000-0000-0000-0000000000b2");
      expect(r.history[r.history.length - 1].type).toBe("TISSUE_RELEASED");
    });

    it("requires the tissue to be in quality review before release", () => {
      expect(code(() => releaseTissue(eligible(), qualityOfficer(), AT))).toBe(
        "INVALID_TRANSITION",
      );
    });
  });

  describe("adverse events, rejection and disposal", () => {
    it("quarantines from any non-terminal state and demands a reason", () => {
      const r = quarantine(eligible(), technician(), AT, "packaging breach");
      expect(r.status).toBe("QUARANTINED");
      expect(code(() => quarantine(eligible(), technician(), AT, ""))).toBe(
        "INVALID_TRANSITION",
      );
    });

    it("treats a temperature excursion as an enforced quarantine, not advice", () => {
      const r = recordTemperatureExcursion(
        atQualityReview(),
        technician(),
        AT,
        { celsius: 12 },
      );
      expect(r.status).toBe("QUARANTINED");
      expect(r.history[r.history.length - 1].detail).toMatchObject({
        reason: "temperature_excursion",
      });
    });

    it("recalls only matching, non-terminal tissue for a donor", () => {
      const a = atQualityReview();
      const bTemplate = donor();
      const b = quarantine(
        { ...bTemplate, donorRef: "DONOR-OTHER" },
        technician(),
        AT,
        "unrelated",
      );
      const disposed = disposeTissue(
        rejectTissue(eligible(), technician(), AT, "stromal scar"),
        technician(),
        AT,
        "incinerated",
      );
      const [ra, rb, rd] = recallByDonor(
        [a, b, disposed],
        a.donorRef,
        technician(),
        AT,
      );

      expect(ra.status).toBe("QUARANTINED");
      expect(ra.history[ra.history.length - 1].detail).toMatchObject({
        reason: "donor_recall",
      });
      expect(rb.status).toBe("QUARANTINED");
      expect(rd.status).toBe("DISPOSED");
      expect(rd).toBe(disposed);
    });

    it("allows quality-review failure to reject, but not states with their own disposition paths", () => {
      // A tissue that fails quality review is rejected — that is the designed path.
      expect(
        rejectTissue(
          atQualityReview(),
          technician(),
          AT,
          "failed endothelial cell count",
        ),
      ).toMatchObject({ status: "REJECTED" });
      expect(
        code(() =>
          rejectTissue(
            quarantine(eligible(), technician(), AT, "x"),
            technician(),
            AT,
            "y",
          ),
        ),
      ).toBe("INVALID_TRANSITION");
      const released = releaseTissue(atQualityReview(), qualityOfficer(), AT);
      expect(code(() => rejectTissue(released, technician(), AT, "y"))).toBe(
        "INVALID_TRANSITION",
      );
    });

    it("requires a reason for rejection and disposal", () => {
      expect(code(() => rejectTissue(eligible(), technician(), AT, ""))).toBe(
        "INVALID_TRANSITION",
      );
      expect(
        code(() =>
          disposeTissue(
            quarantine(eligible(), technician(), AT, "x"),
            technician(),
            AT,
            "",
          ),
        ),
      ).toBe("INVALID_TRANSITION");
    });

    it("permits disposal only from QUARANTINED or REJECTED", () => {
      expect(code(() => disposeTissue(eligible(), technician(), AT, "x"))).toBe(
        "DISPOSAL_NOT_AUTHORIZED",
      );
      expect(
        disposeTissue(
          quarantine(eligible(), technician(), AT, "x"),
          technician(),
          AT,
          "incinerated",
        ).status,
      ).toBe("DISPOSED");
    });

    it("forbids automated disposal", () => {
      const q = quarantine(eligible(), technician(), AT, "x");
      expect(
        code(() =>
          disposeTissue(q, actor({ actorId: "ai:noelia" }), AT, "incinerated"),
        ),
      ).toBe("AUTOMATED_RELEASE_FORBIDDEN");
    });

    it("treats FOLLOW_UP and DISPOSED as absorbing states", () => {
      expect(TERMINAL_STATUSES.has("FOLLOW_UP")).toBe(true);
      let r = atQualityReview();
      r = releaseTissue(r, qualityOfficer(), AT);
      r = allocateTissue(r, qualityOfficer(), AT, "RECIPIENT-REF-9");
      r = recordTransplantation(r, qualityOfficer(), AT);
      r = recordFollowUp(r, qualityOfficer(), AT);
      expect(code(() => quarantine(r, technician(), AT, "late recall"))).toBe(
        "TERMINAL_STATE",
      );

      const disposed = disposeTissue(
        quarantine(eligible(), technician(), AT, "x"),
        technician(),
        AT,
        "incinerated",
      );
      expect(code(() => recordConsent(disposed, technician(), AT))).toBe(
        "TERMINAL_STATE",
      );
    });
  });
});
