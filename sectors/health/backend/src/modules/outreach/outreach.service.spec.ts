/**
 * Community outreach domain tests (migration 055).
 *
 * The centre of gravity is that outreach produces trustworthy numbers WITHOUT
 * becoming an identity or a money system:
 *   * a Foundation programme cannot be created or approved without the
 *     Foundation's own reference (institutional independence);
 *   * a screening finding cannot be recorded without consent (a refusal can);
 *   * a claimed referral must resolve to a real referral row for the same
 *     patient;
 *   * an offline batch converges on retry instead of duplicating a person's
 *     result, and reports its own rejections honestly.
 */
import { describe, it, expect, beforeAll } from "@jest/globals";
import { buildTestBed, TestBed } from "../../common/testing/test-bed";
import {
  OutreachService,
  OutreachProgrammeRepository,
  OutreachSiteRepository,
  OutreachSessionRepository,
  OutreachScreeningRepository,
} from "./outreach.service";
import { EventOutboxService } from "../events/event-outbox.service";

describe("OutreachService", () => {
  let bed: TestBed;
  let svc: OutreachService;

  beforeAll(async () => {
    bed = await buildTestBed();
    const events = new EventOutboxService(bed.conn, bed.tenantCtx);
    svc = new OutreachService(
      bed.conn,
      bed.tenantCtx,
      bed.audit,
      events,
      new OutreachProgrammeRepository(bed.conn, bed.tenantCtx),
      new OutreachSiteRepository(bed.conn, bed.tenantCtx),
      new OutreachSessionRepository(bed.conn, bed.tenantCtx),
      new OutreachScreeningRepository(bed.conn, bed.tenantCtx),
    );
  });

  const programme = async (extra: Record<string, unknown> = {}) =>
    (await svc.createProgramme({
      name: "Mwanza school eye-health screening",
      programme_type: "eye_health",
      sponsor_type: "foundation",
      ...extra,
    })) as any;

  const approvedProgramme = async (extra: Record<string, unknown> = {}) => {
    const p = await programme({
      foundation_approval_ref: "BEYU-FDN/2026/OUT-014",
      ...extra,
    });
    await svc.approveProgramme(p.programme_id);
    await svc.transitionProgramme(p.programme_id, "active");
    return (await svc.getProgramme(p.programme_id)) as any;
  };

  const session = async (
    programmeId: string,
    extra: Record<string, unknown> = {},
  ) =>
    (await svc.createSession(programmeId, {
      session_date: new Date().toISOString().slice(0, 10),
      services_offered: ["visual acuity", "refraction"],
      ...extra,
    })) as any;

  const referral = async (patientId: string) => {
    const rows = await bed.conn.query(
      `INSERT INTO health.referrals (tenant_id, referral_no, patient_id, to_specialty, reason)
       VALUES ($1, $2, $3, 'ophthalmology', 'screening referral') RETURNING referral_id`,
      [bed.tenantCtx.tenantId(), `REF-TEST-${Date.now()}`, patientId],
    );
    return String((rows as any[])[0].referral_id);
  };

  // ── programmes ────────────────────────────────────────────────────────────
  it("creates a proposed programme with a generated OTP reference", () =>
    bed.run(async () => {
      const p = await programme({
        foundation_approval_ref: "BEYU-FDN/2026/OUT-001",
      });
      expect(p.status).toBe("proposed");
      expect(p.programme_no).toMatch(/^OTP-/);
      expect(p.approved_at).toBeNull();
    }));

  it("refuses a Foundation programme with no Foundation approval reference", () =>
    bed.run(async () => {
      await expect(programme({ foundation_programme: true })).rejects.toThrow(
        /Foundation/i,
      );
    }));

  it("refuses an unknown programme type", () =>
    bed.run(async () => {
      await expect(programme({ programme_type: "astrology" })).rejects.toThrow(
        /programme_type/,
      );
    }));

  it("approves a programme through the governed route and stamps the approver", () =>
    bed.run(async () => {
      const p = await programme({
        foundation_approval_ref: "BEYU-FDN/2026/OUT-002",
      });
      const approved = (await svc.approveProgramme(p.programme_id)) as any;
      expect(approved.status).toBe("approved");
      expect(approved.approved_at).toBeTruthy();
      expect(approved.approved_by).toBe(bed.tenantCtx.require().userId);
    }));

  it("refuses to reach `approved` through a status transition", () =>
    bed.run(async () => {
      const p = await programme({
        foundation_approval_ref: "BEYU-FDN/2026/OUT-003",
      });
      await expect(
        svc.transitionProgramme(p.programme_id, "approved"),
      ).rejects.toThrow(/separate governed action/);
    }));

  it("records one audit entry for the approval act", () =>
    bed.run(async () => {
      const p = await programme({
        foundation_approval_ref: "BEYU-FDN/2026/OUT-004",
      });
      await svc.approveProgramme(p.programme_id);
      const rows = (await bed.conn.query(
        `SELECT operation FROM health.audit_log
          WHERE resource_type = 'outreach_programme' AND resource_id = $1`,
        [p.programme_id],
      )) as any[];
      expect(rows.map((r) => r.operation)).toContain(
        "outreach_programme.approve",
      );
    }));

  // ── sites ─────────────────────────────────────────────────────────────────
  it("refuses precise coordinates unless the precision is declared", () =>
    bed.run(async () => {
      const p = await programme({
        foundation_approval_ref: "BEYU-FDN/2026/OUT-005",
      });
      await expect(
        svc.createSite(String(p.programme_id), {
          name: "Nyamagana primary school",
          geo_precision: "ward",
          latitude: -2.5164,
          longitude: 32.9175,
        }),
      ).rejects.toThrow(/precise coordinates/);
      const ok = (await svc.createSite(String(p.programme_id), {
        name: "Nyamagana primary school",
        region: "Mwanza",
        district: "Nyamagana",
        ward: "Pamba",
        geo_precision: "ward",
      })) as any;
      expect(ok.site_id).toBeTruthy();
      expect(ok.latitude).toBeNull();
    }));

  // ── sessions ──────────────────────────────────────────────────────────────
  it("refuses a session on a programme that is not yet approved", () =>
    bed.run(async () => {
      const p = await programme({
        foundation_approval_ref: "BEYU-FDN/2026/OUT-006",
      });
      await expect(session(String(p.programme_id))).rejects.toThrow(
        /requires an approved programme/,
      );
    }));

  it("creates a planned session on an active programme", () =>
    bed.run(async () => {
      const p = await approvedProgramme({
        foundation_approval_ref: "BEYU-FDN/2026/OUT-007",
      });
      const s = await session(String(p.programme_id));
      expect(s.status).toBe("planned");
      expect(s.session_no).toMatch(/^OTS-/);
      expect(s.capture_mode).toBe("online");
    }));

  // ── screenings ────────────────────────────────────────────────────────────
  it("refuses a screening finding without captured consent", () =>
    bed.run(async () => {
      const p = await approvedProgramme({
        foundation_approval_ref: "BEYU-FDN/2026/OUT-008",
      });
      const s = await session(String(p.programme_id));
      await expect(
        svc.recordScreening(String(s.session_id), {
          participant_ref: "P-001",
          screening_type: "visual acuity",
          result_classification: "abnormal",
        }),
      ).rejects.toThrow(/consent_captured/);
    }));

  it("records a refusal as `declined` without inventing a finding", () =>
    bed.run(async () => {
      const p = await approvedProgramme({
        foundation_approval_ref: "BEYU-FDN/2026/OUT-009",
      });
      const s = await session(String(p.programme_id));
      const declined = (await svc.recordScreening(String(s.session_id), {
        participant_ref: "P-002",
        screening_type: "visual acuity",
        result_classification: "declined",
        consent_captured: false,
      })) as any;
      expect(declined.result_classification).toBe("declined");
      expect(declined.consent_captured).toBe(false);
      expect(declined.screening_no).toMatch(/^OSC-/);
    }));

  it("refuses a screening that identifies nobody", () =>
    bed.run(async () => {
      const p = await approvedProgramme({
        foundation_approval_ref: "BEYU-FDN/2026/OUT-010",
      });
      const s = await session(String(p.programme_id));
      await expect(
        svc.recordScreening(String(s.session_id), {
          screening_type: "visual acuity",
          result_classification: "normal",
          consent_captured: true,
        }),
      ).rejects.toThrow(/participant reference/);
    }));

  it("records an identified screening against the canonical patient", () =>
    bed.run(async () => {
      const p = await approvedProgramme({
        foundation_approval_ref: "BEYU-FDN/2026/OUT-011",
      });
      const s = await session(String(p.programme_id));
      const patient = await bed.seedPatient();
      const sc = (await svc.recordScreening(String(s.session_id), {
        patient_id: patient.patient_id,
        screening_type: "visual acuity",
        result_classification: "normal",
        consent_captured: true,
      })) as any;
      expect(sc.patient_id).toBe(patient.patient_id);
      expect(sc.recorded_by).toBe(bed.tenantCtx.require().userId);
      expect(sc.status).toBe("recorded");
    }));

  it("converges on a retried capture with the same client_capture_id", () =>
    bed.run(async () => {
      const p = await approvedProgramme({
        foundation_approval_ref: "BEYU-FDN/2026/OUT-012",
      });
      const s = await session(String(p.programme_id), {
        capture_mode: "offline_deferred",
      });
      const first = (await svc.recordScreening(String(s.session_id), {
        participant_ref: "P-010",
        screening_type: "visual acuity",
        result_classification: "abnormal",
        consent_captured: true,
        client_capture_id: "dev-7-capture-1",
      })) as any;
      const retry = (await svc.recordScreening(String(s.session_id), {
        participant_ref: "P-010",
        screening_type: "visual acuity",
        result_classification: "abnormal",
        consent_captured: true,
        client_capture_id: "dev-7-capture-1",
      })) as any;
      expect(retry.screening_id).toBe(first.screening_id);
      expect(first.offline_captured).toBe(true);
      const count = (await bed.conn.query(
        `SELECT count(*)::int AS n FROM health.outreach_screenings WHERE session_id = $1`,
        [s.session_id],
      )) as any[];
      expect(count[0].n).toBe(1);
    }));

  // ── referral linkage ──────────────────────────────────────────────────────
  it("links a screening to a real referral for the same patient", () =>
    bed.run(async () => {
      const p = await approvedProgramme({
        foundation_approval_ref: "BEYU-FDN/2026/OUT-013",
      });
      const s = await session(String(p.programme_id));
      const patient = await bed.seedPatient();
      const sc = (await svc.recordScreening(String(s.session_id), {
        patient_id: patient.patient_id,
        screening_type: "visual acuity",
        result_classification: "abnormal",
        consent_captured: true,
      })) as any;
      const ref = await referral(patient.patient_id);
      const linked = (await svc.linkReferral(
        String(sc.screening_id),
        ref,
      )) as any;
      expect(linked.referral_id).toBe(ref);
      expect(linked.referred).toBe(true);
      expect(linked.result_classification).toBe("referred");
    }));

  it("refuses a referral that belongs to another patient", () =>
    bed.run(async () => {
      const p = await approvedProgramme({
        foundation_approval_ref: "BEYU-FDN/2026/OUT-014",
      });
      const s = await session(String(p.programme_id));
      const patientA = await bed.seedPatient();
      const patientB = await bed.seedPatient();
      const sc = (await svc.recordScreening(String(s.session_id), {
        patient_id: patientA.patient_id,
        screening_type: "refraction",
        result_classification: "abnormal",
        consent_captured: true,
      })) as any;
      const wrong = await referral(patientB.patient_id);
      await expect(
        svc.linkReferral(String(sc.screening_id), wrong),
      ).rejects.toThrow(/different patient/);
    }));

  // ── offline batch ─────────────────────────────────────────────────────────
  it("applies, dedupes and rejects honestly in one offline batch", () =>
    bed.run(async () => {
      const p = await approvedProgramme({
        foundation_approval_ref: "BEYU-FDN/2026/OUT-015",
      });
      const s = await session(String(p.programme_id), {
        capture_mode: "offline_deferred",
      });
      const batch = [
        {
          client_capture_id: "b-1",
          participant_ref: "P-100",
          screening_type: "visual acuity",
          result_classification: "normal",
          consent_captured: true,
        },
        {
          client_capture_id: "b-2",
          participant_ref: "P-101",
          screening_type: "visual acuity",
          result_classification: "abnormal",
          consent_captured: false, // rejected: no consent
        },
        {
          // rejected: no client_capture_id
          participant_ref: "P-102",
          screening_type: "visual acuity",
          result_classification: "normal",
          consent_captured: true,
        },
      ];
      const first = (await svc.syncSession(
        String(s.session_id),
        batch as any,
      )) as any;
      expect(first.applied).toBe(1);
      expect(first.rejected).toBe(2);
      expect(first.duplicates).toBe(0);

      // Re-upload the same batch: the applied item is now a duplicate.
      const second = (await svc.syncSession(
        String(s.session_id),
        batch as any,
      )) as any;
      expect(second.applied).toBe(0);
      expect(second.duplicates).toBe(1);

      const sessionRow = (await bed.conn.query(
        `SELECT synced_at, capture_mode FROM health.outreach_sessions WHERE session_id = $1`,
        [s.session_id],
      )) as any[];
      expect(sessionRow[0].synced_at).toBeTruthy();
      expect(sessionRow[0].capture_mode).toBe("offline_deferred");
    }));

  it("refuses an empty offline batch", () =>
    bed.run(async () => {
      const p = await approvedProgramme({
        foundation_approval_ref: "BEYU-FDN/2026/OUT-016",
      });
      const s = await session(String(p.programme_id));
      await expect(svc.syncSession(String(s.session_id), [])).rejects.toThrow(
        /at least one captured item/,
      );
    }));

  // ── views ─────────────────────────────────────────────────────────────────
  it("reports delivery counts for a programme without exposing identity", () =>
    bed.run(async () => {
      const p = await approvedProgramme({
        foundation_approval_ref: "BEYU-FDN/2026/OUT-017",
      });
      const s = await session(String(p.programme_id));
      await svc.recordScreening(String(s.session_id), {
        participant_ref: "P-200",
        screening_type: "visual acuity",
        result_classification: "normal",
        consent_captured: true,
      });
      const board = (await svc.programmeBoard(String(p.programme_id))) as any[];
      expect(board.length).toBe(1);
      expect(board[0].screenings).toBe(1);
      expect(board[0].referral_unlinked).toBe(0);
      const keys = Object.keys(board[0]);
      expect(keys.some((k) => /name|mrn|patient_name/.test(k))).toBe(false);
      // Follow-up gap is a queryable view (empty here: nothing asked for recall).
      const gaps = (await svc.followUpGap(String(p.programme_id))) as any[];
      expect(Array.isArray(gaps)).toBe(true);
    }));
});
