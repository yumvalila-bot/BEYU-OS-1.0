/**
 * Encounters service — the episode of care state machine.
 *
 * The encounter is the join between a patient, a clinician and every clinical
 * artefact created during a visit, so these tests pin the rules that keep an
 * episode unambiguous:
 *   - an encounter starts `in_progress` and only one active encounter may exist
 *     for a given appointment;
 *   - a facility that is not the caller's verified facility is refused;
 *   - completion requires a known disposition and a live encounter;
 *   - completed/cancelled encounters are never silently reopened.
 */
import "reflect-metadata";
import { buildTestBed, TestBed } from "../../common/testing/test-bed";
import { DomainError } from "../../common/errors/domain.error";
import { EncounterRepository } from "./encounter.repository";
import { EncountersService } from "./encounters.service";

const MISSING_ID = "99999999-9999-4999-8999-999999999999";

describe("EncountersService", () => {
  let bed: TestBed;
  let repo: EncounterRepository;
  let service: EncountersService;
  let patientId: string;

  beforeAll(async () => {
    bed = await buildTestBed();
    repo = new EncounterRepository(bed.conn, bed.tenantCtx);
    service = new EncountersService(repo, bed.tenantCtx);
  });

  afterAll(async () => {
    await bed.close();
  });

  beforeEach(async () => {
    const p = await bed.seedPatient();
    patientId = p.patient_id;
  });

  const start = (over: Record<string, unknown> = {}) =>
    bed.run(() => service.start({ patient_id: patientId, ...over } as never));

  it("starts an encounter in progress with a generated encounter number", async () => {
    const e = await start({ kind: "emergency", chief_complaint: "eye pain" });
    expect(e.status).toBe("in_progress");
    expect(e.kind).toBe("emergency");
    expect(e.chief_complaint).toBe("eye pain");
    expect(e.encounter_no).toMatch(/^ENC-/);
    expect(e.patient_id).toBe(patientId);
    expect(e.ended_at).toBeNull();
    expect(e.created_by).toBe("00000000-0000-0000-0000-000000000001");
    expect(e.tenant_id).toBe("11111111-1111-1111-1111-111111111111");
  });

  it("defaults the encounter kind to ambulatory", async () => {
    const e = await start();
    expect(e.kind).toBe("ambulatory");
  });

  it("refuses a facility that is not the caller's verified facility", async () => {
    await expect(
      start({ facility_id: "77777777-7777-4777-8777-777777777777" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("refuses a second active encounter for the same appointment", async () => {
    const existing = await start();
    // The appointment FK is not seeded here; the conflict guard runs first, so
    // a stub repository returns the active encounter without touching the DB.
    const stubbed = new EncountersService(
      {
        findActiveByAppointment: async () => existing,
        create: async () => {
          throw new Error(
            "create must not be reached when a conflict is detected",
          );
        },
        findById: repo.findById.bind(repo),
        listForPatient: repo.listForPatient.bind(repo),
        complete: repo.complete.bind(repo),
        cancel: repo.cancel.bind(repo),
      } as unknown as EncounterRepository,
      bed.tenantCtx,
    );
    await expect(
      bed.run(() =>
        stubbed.start({
          patient_id: patientId,
          appointment_id: "88888888-8888-4888-8888-888888888888",
        }),
      ),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("returns a stored encounter and reports a missing one as NOT_FOUND", async () => {
    const e = await start();
    await expect(
      bed.run(() => service.get(e.encounter_id)),
    ).resolves.toMatchObject({
      encounter_id: e.encounter_id,
    });
    await expect(bed.run(() => service.get(MISSING_ID))).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("lists encounters for a patient without leaking other patients", async () => {
    const other = await bed.seedPatient();
    const mine = await start();
    await bed.run(() => service.start({ patient_id: other.patient_id }));

    const rows = await bed.run(() => service.forPatient(patientId));
    expect(rows.map((r) => r.encounter_id)).toEqual([mine.encounter_id]);
  });

  describe("completion", () => {
    it("completes with a valid disposition and stamps ended_at", async () => {
      const e = await start();
      const done = await bed.run(() =>
        service.complete(e.encounter_id, "discharged", "resolved keratitis"),
      );
      expect(done.status).toBe("completed");
      expect(done.disposition).toBe("discharged");
      expect(done.present_illness).toBe("resolved keratitis");
      expect(done.ended_at).not.toBeNull();
    });

    it("refuses an unknown disposition and names the allowed set", async () => {
      const e = await start();
      await expect(
        bed.run(() => service.complete(e.encounter_id, "went_home")),
      ).rejects.toMatchObject({ code: "VALIDATION" });
      await expect(
        bed.run(() => service.complete(e.encounter_id, "went_home")),
      ).rejects.toThrow(/discharged/);
    });

    it("refuses to complete an encounter twice", async () => {
      const e = await start();
      await bed.run(() => service.complete(e.encounter_id, "discharged"));
      await expect(
        bed.run(() => service.complete(e.encounter_id, "discharged")),
      ).rejects.toMatchObject({ code: "INVALID_STATE" });
    });

    it("accepts every documented terminal disposition", async () => {
      for (const disposition of [
        "discharged",
        "admitted",
        "referred",
        "died",
        "absconded",
        "ama",
      ]) {
        const e = await start();
        const done = await bed.run(() =>
          service.complete(e.encounter_id, disposition),
        );
        expect(done.disposition).toBe(disposition);
      }
    });

    it("refuses to complete an encounter that does not exist", async () => {
      await expect(
        bed.run(() => service.complete(MISSING_ID, "discharged")),
      ).rejects.toBeInstanceOf(DomainError);
    });
  });

  describe("cancellation", () => {
    it("cancels a live encounter and refuses a second cancellation", async () => {
      const e = await start();
      const cancelled = await bed.run(() => service.cancel(e.encounter_id));
      expect(cancelled.status).toBe("cancelled");
      expect(cancelled.ended_at).not.toBeNull();
      await expect(
        bed.run(() => service.cancel(e.encounter_id)),
      ).rejects.toMatchObject({
        code: "INVALID_STATE",
      });
    });

    it("refuses to cancel a completed encounter", async () => {
      const e = await start();
      await bed.run(() => service.complete(e.encounter_id, "discharged"));
      await expect(
        bed.run(() => service.cancel(e.encounter_id)),
      ).rejects.toMatchObject({
        code: "INVALID_STATE",
      });
    });
  });
});
