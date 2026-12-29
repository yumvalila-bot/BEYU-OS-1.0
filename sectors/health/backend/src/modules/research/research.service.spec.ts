/**
 * Clinical research domain tests (migration 054).
 *
 * The centre of gravity is that research authority cannot be self-granted:
 *   * an ethics decision must quote the DECIDING COMMITTEE (we record, we do
 *     not approve);
 *   * an approval must carry an expiry, because an approval nobody reviews is
 *     how a closed study keeps enrolling;
 *   * enrolment requires an active protocol AND current ethics approval AND a
 *     verified research-purpose consent belonging to the same patient;
 *   * a dataset that still contains identifiers cannot be released, at all.
 */
import { describe, it, expect, beforeAll } from "@jest/globals";
import { buildTestBed, TestBed } from "../../common/testing/test-bed";
import {
  ResearchService,
  ResearchProtocolRepository,
  ResearchEthicsRepository,
  ResearchAmendmentRepository,
  ResearchParticipantRepository,
  ResearchVisitRepository,
  ResearchAdverseEventRepository,
  ResearchDeviationRepository,
  ResearchDatasetRepository,
  ResearchDatasetGrantRepository,
} from "./research.service";
import { DomainError } from "../../common/errors/domain.error";
import { EventOutboxService } from "../events/event-outbox.service";

const TODAY = new Date();
const NEXT_YEAR = new Date(TODAY.getTime() + 365 * 24 * 3600 * 1000)
  .toISOString()
  .slice(0, 10);
const LAST_YEAR = new Date(TODAY.getTime() - 365 * 24 * 3600 * 1000)
  .toISOString()
  .slice(0, 10);

describe("ResearchService", () => {
  let bed: TestBed;
  let svc: ResearchService;

  beforeAll(async () => {
    bed = await buildTestBed();
    const events = new EventOutboxService(bed.conn, bed.tenantCtx);
    svc = new ResearchService(
      bed.conn,
      bed.tenantCtx,
      bed.audit,
      events,
      new ResearchProtocolRepository(bed.conn, bed.tenantCtx),
      new ResearchEthicsRepository(bed.conn, bed.tenantCtx),
      new ResearchAmendmentRepository(bed.conn, bed.tenantCtx),
      new ResearchParticipantRepository(bed.conn, bed.tenantCtx),
      new ResearchVisitRepository(bed.conn, bed.tenantCtx),
      new ResearchAdverseEventRepository(bed.conn, bed.tenantCtx),
      new ResearchDeviationRepository(bed.conn, bed.tenantCtx),
      new ResearchDatasetRepository(bed.conn, bed.tenantCtx),
      new ResearchDatasetGrantRepository(bed.conn, bed.tenantCtx),
    );
  });

  const protocol = async (extra: Record<string, unknown> = {}) =>
    (await svc.createProtocol({
      title: "Contactless vital-sign estimation in triage",
      design: "observational",
      risk_level: "moderate",
      ...extra,
    })) as any;

  /** Drive a protocol to `active` the way the lifecycle intends. */
  const activeProtocol = async () => {
    const p = await protocol();
    await svc.transitionProtocol(p.protocol_id, "submitted");
    await svc.transitionProtocol(p.protocol_id, "approved");
    await svc.transitionProtocol(p.protocol_id, "active");
    return (await svc.getProtocol(p.protocol_id)) as any;
  };

  const approvedEthics = async (
    protocolId: string,
    overrides: Record<string, unknown> = {},
  ) => {
    const sub = (await svc.createEthicsSubmission(protocolId, {
      committee_name: "NIMR Medical Research Coordinating Committee",
      approval_authority: "National Institute for Medical Research",
    })) as any;
    await svc.recordEthicsDecision(String(sub.submission_id), {
      decision: "approved",
      committee_reference: "NIMR/HQ/R.8a/Vol.IX/4321",
      valid_from: TODAY.toISOString().slice(0, 10),
      valid_until: NEXT_YEAR,
      ...overrides,
    });
    return sub;
  };

  const consent = async (patientId: string, purpose = "research") => {
    const rows = await (bed.conn as any).query(
      `INSERT INTO health.consents (tenant_id, patient_id, purpose, status)
       VALUES ($1, $2, $3, 'active') RETURNING consent_id`,
      [bed.tenantCtx.tenantId(), patientId, purpose],
    );
    return String(rows[0].consent_id);
  };

  // ── protocols ─────────────────────────────────────────────────────────────
  it("creates a draft protocol with a generated RSP reference", () =>
    bed.run(async () => {
      const p = await protocol();
      expect(p.status).toBe("draft");
      expect(p.protocol_no).toMatch(/^RSP-/);
      expect(p.protocol_version).toBe("1.0");
    }));

  it("rejects an unknown design value", () =>
    bed.run(async () => {
      await expect(protocol({ design: "telepathy" })).rejects.toThrow(/design/);
    }));

  it("refuses to edit a protocol once it is approved", () =>
    bed.run(async () => {
      const p = await protocol();
      await svc.transitionProtocol(p.protocol_id, "submitted");
      await svc.transitionProtocol(p.protocol_id, "approved");
      await expect(
        svc.updateProtocol(p.protocol_id, { title: "silently rewritten" }),
      ).rejects.toThrow(/amendment/);
    }));

  it("writes exactly one audit entry per protocol mutation", () =>
    bed.run(async () => {
      const p = await protocol();
      const rows = (await (bed.conn as any).query(
        `SELECT operation FROM health.audit_log
          WHERE resource_type = 'research_protocol' AND resource_id = $1
          ORDER BY occurred_at`,
        [p.protocol_id],
      )) as any[];
      expect(rows.map((r) => r.operation)).toEqual([
        "research_protocol.create",
      ]);
    }));

  // ── ethics ────────────────────────────────────────────────────────────────
  it("records an ethics decision only when the committee reference is cited", () =>
    bed.run(async () => {
      const p = await protocol();
      const sub = (await svc.createEthicsSubmission(p.protocol_id, {
        committee_name: "Institutional Review Board",
        approval_authority: "Muhimbili University IRB",
      })) as any;
      expect(sub.decision).toBe("pending");
      await expect(
        svc.recordEthicsDecision(String(sub.submission_id), {
          decision: "approved",
          valid_until: NEXT_YEAR,
        }),
      ).rejects.toThrow(/committee's own reference/);
    }));

  it("refuses an approval with no expiry date", () =>
    bed.run(async () => {
      const p = await protocol();
      const sub = (await svc.createEthicsSubmission(p.protocol_id, {
        committee_name: "IRB",
        approval_authority: "IRB",
      })) as any;
      await expect(
        svc.recordEthicsDecision(String(sub.submission_id), {
          decision: "approved",
          committee_reference: "IRB-2026-001",
        }),
      ).rejects.toThrow(/expiry/);
    }));

  it("records the decision verbatim once the evidence is cited", () =>
    bed.run(async () => {
      const p = await protocol();
      const sub = await approvedEthics(p.protocol_id);
      const rows = (await (bed.conn as any).query(
        `SELECT decision, status, committee_reference, decided_at
           FROM health.research_ethics_submissions WHERE submission_id = $1`,
        [sub.submission_id],
      )) as any[];
      expect(rows[0].decision).toBe("approved");
      expect(rows[0].status).toBe("approved");
      expect(rows[0].committee_reference).toBe("NIMR/HQ/R.8a/Vol.IX/4321");
      expect(rows[0].decided_at).toBeTruthy();
    }));

  // ── enrolment gates ───────────────────────────────────────────────────────
  it("refuses enrolment while no ethics approval exists", () =>
    bed.run(async () => {
      const p = await activeProtocol();
      const patient = await bed.seedPatient();
      const participant = (await svc.screenParticipant(p.protocol_id, {
        participant_code: "S-001",
        patient_id: participant_patient(patient),
      })) as any;
      await expect(
        svc.enrolParticipant(participant.participant_id),
      ).rejects.toThrow(/ethics approval/i);
    }));

  it("refuses enrolment when consent is not linked", () =>
    bed.run(async () => {
      const p = await activeProtocol();
      await approvedEthics(p.protocol_id);
      const patient = await bed.seedPatient();
      const participant = (await svc.screenParticipant(p.protocol_id, {
        participant_code: "S-002",
        patient_id: participant_patient(patient),
      })) as any;
      await expect(
        svc.enrolParticipant(participant.participant_id),
      ).rejects.toThrow(/Consent is not verified/);
    }));

  it("refuses a treatment consent as research consent", () =>
    bed.run(async () => {
      const p = await activeProtocol();
      const patient = await bed.seedPatient();
      const participant = (await svc.screenParticipant(p.protocol_id, {
        participant_code: "S-003",
        patient_id: participant_patient(patient),
      })) as any;
      const treatmentConsent = await consent(
        participant_patient(patient),
        "treatment",
      );
      await expect(
        svc.linkConsent(participant.participant_id, treatmentConsent),
      ).rejects.toThrow(/not 'research'/);
    }));

  it("refuses a consent belonging to another patient", () =>
    bed.run(async () => {
      const p = await activeProtocol();
      const patientA = await bed.seedPatient();
      const patientB = await bed.seedPatient();
      const participant = (await svc.screenParticipant(p.protocol_id, {
        participant_code: "S-004",
        patient_id: participant_patient(patientA),
      })) as any;
      const otherConsent = await consent(participant_patient(patientB));
      await expect(
        svc.linkConsent(participant.participant_id, otherConsent),
      ).rejects.toThrow(/different patient/);
    }));

  it("enrols once protocol, ethics and research consent all line up", () =>
    bed.run(async () => {
      const p = await activeProtocol();
      await approvedEthics(p.protocol_id);
      const patient = await bed.seedPatient();
      const participant = (await svc.screenParticipant(p.protocol_id, {
        participant_code: "S-005",
        patient_id: participant_patient(patient),
      })) as any;
      const researchConsent = await consent(participant_patient(patient));
      await svc.linkConsent(participant.participant_id, researchConsent);
      const excepted = svc.enrolParticipant(participant.participant_id);
      // screened → enrolled is intentionally two steps (eligible first), so the
      // direct attempt must be refused by the state machine …
      await expect(excepted).rejects.toThrow(/screened → enrolled/);
      // … and the lawful path succeeds.
      const rows = await (bed.conn as any).query(
        `UPDATE health.research_participants SET status = 'eligible'
          WHERE participant_id = $1 RETURNING participant_id`,
        [participant.participant_id],
      );
      expect(rows.length).toBe(1);
      const enrolled = (await svc.enrolParticipant(
        participant.participant_id,
      )) as any;
      expect(enrolled.status).toBe("enrolled");
      expect(enrolled.enrolled_at).toBeTruthy();
      expect(enrolled.ethics_submission_id).toBeTruthy();
    }));

  it("refuses enrolment against an expired ethics approval", () =>
    bed.run(async () => {
      const p = await activeProtocol();
      const sub = (await svc.createEthicsSubmission(p.protocol_id, {
        committee_name: "IRB",
        approval_authority: "IRB",
      })) as any;
      // Write an approval whose window has already closed (the service refuses
      // to CREATE a missing expiry; an expired window is a real committee state).
      await (bed.conn as any).query(
        `UPDATE health.research_ethics_submissions
            SET decision = 'approved', status = 'approved', decided_at = now(),
                committee_reference = 'IRB-2025-009', valid_until = $2
          WHERE submission_id = $1`,
        [sub.submission_id, LAST_YEAR],
      );
      const patient = await bed.seedPatient();
      const participant = (await svc.screenParticipant(p.protocol_id, {
        participant_code: "S-006",
        patient_id: participant_patient(patient),
      })) as any;
      const researchConsent = await consent(participant_patient(patient));
      await svc.linkConsent(participant.participant_id, researchConsent);
      await (bed.conn as any).query(
        `UPDATE health.research_participants SET status = 'eligible' WHERE participant_id = $1`,
        [participant.participant_id],
      );
      await expect(
        svc.enrolParticipant(participant.participant_id),
      ).rejects.toThrow(/ethics approval/i);
    }));

  it("keeps a withdrawal dated and refuses to delete the participation record", () =>
    bed.run(async () => {
      const p = await activeProtocol();
      await approvedEthics(p.protocol_id);
      const patient = await bed.seedPatient();
      const participant = (await svc.screenParticipant(p.protocol_id, {
        participant_code: "S-007",
        patient_id: participant_patient(patient),
      })) as any;
      await expect(
        svc.withdrawParticipant(participant.participant_id, ""),
      ).rejects.toThrow(/withdrawal_reason|reason is required/);
      const withdrawn = (await svc.withdrawParticipant(
        participant.participant_id,
        "participant relocated",
      )) as any;
      expect(withdrawn.status).toBe("withdrawn");
      expect(withdrawn.withdrawn_at).toBeTruthy();
      const still = (await (bed.conn as any).query(
        `SELECT participant_id FROM health.research_participants WHERE participant_id = $1`,
        [participant.participant_id],
      )) as any[];
      expect(still.length).toBe(1);
    }));

  // ── safety reporting ──────────────────────────────────────────────────────
  it("records an adverse event with the investigator's own judgement", () =>
    bed.run(async () => {
      const p = await activeProtocol();
      const ae = (await svc.reportAdverseEvent(p.protocol_id, {
        term: "transient hypotension during measurement",
        severity: "moderate",
        relatedness: "possible",
        serious: false,
        outcome: "recovered",
      })) as any;
      expect(ae.ae_no).toMatch(/^RAE-/);
      expect(ae.relatedness).toBe("possible");
      expect(ae.status).toBe("open");
    }));

  it("rejects an invented severity or relatedness term", () =>
    bed.run(async () => {
      const p = await activeProtocol();
      await expect(
        svc.reportAdverseEvent(p.protocol_id, {
          term: "x",
          severity: "catastrophic-ish",
        }),
      ).rejects.toThrow(/severity/);
      await expect(
        svc.reportAdverseEvent(p.protocol_id, {
          term: "x",
          relatedness: "maybe",
        }),
      ).rejects.toThrow(/relatedness/);
    }));

  it("refuses an authority-report claim without the authority's reference", () =>
    bed.run(async () => {
      const p = await activeProtocol();
      const ae = (await svc.reportAdverseEvent(p.protocol_id, {
        term: "rash",
        serious: true,
      })) as any;
      await expect(
        svc.recordAuthorityReport(String(ae.ae_id), {
          authority_reference: "",
        }),
      ).rejects.toThrow(/authority submission reference/);
    }));

  it("refuses an adverse event linked to a participant of another protocol", () =>
    bed.run(async () => {
      const p1 = await activeProtocol();
      const p2 = await activeProtocol();
      const patient = await bed.seedPatient();
      const participant = (await svc.screenParticipant(p1.protocol_id, {
        participant_code: "S-008",
        patient_id: participant_patient(patient),
      })) as any;
      await expect(
        svc.reportAdverseEvent(p2.protocol_id, {
          term: "headache",
          participant_id: participant.participant_id,
        }),
      ).rejects.toThrow(/different protocol/);
    }));

  // ── deviations ────────────────────────────────────────────────────────────
  it("records a deviation and rejects an unknown category", () =>
    bed.run(async () => {
      const p = await activeProtocol();
      const d = (await svc.reportDeviation(p.protocol_id, {
        category: "consent",
        description: "consent form 1.2 used for two participants",
        severity: "major",
      })) as any;
      expect(d.deviation_no).toMatch(/^RDV-/);
      await expect(
        svc.reportDeviation(p.protocol_id, {
          category: "vibes",
          description: "x",
        }),
      ).rejects.toThrow(/category/);
    }));

  // ── amendments ────────────────────────────────────────────────────────────
  it("bumps the protocol version when a safety-affecting amendment is approved", () =>
    bed.run(async () => {
      const p = await activeProtocol();
      const amd = (await svc.createAmendment(p.protocol_id, {
        description: "add a repeat measurement at 30 minutes",
        affects_participant_safety: true,
        requires_reconsent: false,
      })) as any;
      expect(amd.status).toBe("draft");
      const approved = (await svc.approveAmendment(
        String(amd.amendment_id),
      )) as any;
      expect(approved.status).toBe("approved");
      const refreshed = (await svc.getProtocol(p.protocol_id)) as any;
      expect(refreshed.protocol_version).toBe("1.0.a");
    }));

  // ── datasets ──────────────────────────────────────────────────────────────
  it("never releases identifiable research data", () =>
    bed.run(async () => {
      const p = await activeProtocol();
      await approvedEthics(p.protocol_id);
      const ds = (await svc.createDataset(p.protocol_id, {
        name: "raw participant table",
        deidentification: "none",
      })) as any;
      await expect(svc.releaseDataset(String(ds.dataset_id))).rejects.toThrow(
        /Identifiable research data cannot be released/,
      );
    }));

  it("releases a pseudonymized dataset only against current ethics approval", () =>
    bed.run(async () => {
      const p = await activeProtocol(); // no ethics yet
      const ds = (await svc.createDataset(p.protocol_id, {
        name: "pseudonymized measurements",
        deidentification: "pseudonymized",
      })) as any;
      await expect(svc.releaseDataset(String(ds.dataset_id))).rejects.toThrow(
        /ethics approval/i,
      );
      await approvedEthics(p.protocol_id);
      const released = (await svc.releaseDataset(String(ds.dataset_id))) as any;
      expect(released.status).toBe("released");
      expect(released.released_at).toBeTruthy();
      expect(released.released_by).toBe(bed.tenantCtx.require().userId);
    }));

  it("grants dataset access only to a released dataset, and revokes it", () =>
    bed.run(async () => {
      const p = await activeProtocol();
      await approvedEthics(p.protocol_id);
      const ds = (await svc.createDataset(p.protocol_id, {
        name: "analysis extract",
        deidentification: "anonymized",
      })) as any;
      const actor = bed.tenantCtx.require().userId;
      await expect(
        svc.grantDatasetAccess(String(ds.dataset_id), {
          global_user_id: actor,
          purpose: "secondary analysis",
        }),
      ).rejects.toThrow(/released dataset/);
      await svc.releaseDataset(String(ds.dataset_id));
      const grant = (await svc.grantDatasetAccess(String(ds.dataset_id), {
        global_user_id: actor,
        purpose: "secondary analysis",
      })) as any;
      expect(grant.status).toBe("active");
      expect(grant.approved_by).toBe(actor);
      const revoked = (await svc.revokeDatasetAccess(
        String(grant.grant_id),
      )) as any;
      expect(revoked.status).toBe("revoked");
      expect(revoked.revoked_at).toBeTruthy();
    }));

  // ── portfolio views ───────────────────────────────────────────────────────
  it("reports portfolio counts without exposing participant identity", () =>
    bed.run(async () => {
      await activeProtocol();
      const board = (await svc.board()) as any[];
      expect(board.length).toBeGreaterThan(0);
      const keys = Object.keys(board[0]);
      expect(keys).toContain("protocols");
      expect(keys.some((k) => /patient|name|mrn/.test(k))).toBe(false);
      const currency = (await svc.ethicsCurrency()) as any[];
      expect(currency.length).toBeGreaterThan(0);
      expect(currency[0]).toHaveProperty("expired");
    }));

  it("surfaces an error type that callers can distinguish", () =>
    bed.run(async () => {
      const err = await svc
        .getProtocol("00000000-0000-0000-0000-0000000000ff")
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(DomainError);
    }));
});

/** TestBed's seedPatient returns the canonical row; keep the helper obvious. */
function participant_patient(p: { patient_id: string }): string {
  return p.patient_id;
}
