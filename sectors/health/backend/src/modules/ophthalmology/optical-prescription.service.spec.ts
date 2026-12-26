import "reflect-metadata";
import {
  buildTestBed,
  TEST_ACTOR,
  TestBed,
} from "../../common/testing/test-bed";
import { OpticalPrescriptionRepository } from "./optical-prescription.repository";
import { OpticalPrescriptionService } from "./optical-prescription.service";
import { OphthalmologyRepository } from "./ophthalmology.repository";
import { OphthalmologyService } from "./ophthalmology.service";
import { SignaturesService } from "../records/signatures.service";
import { HcmAdapter } from "../../integrations/beyu/hcm/hcm.adapter";
import { CircuitBreaker } from "../integrations/circuit-breaker";
import { requestStorage } from "../../common/observability/correlation-id.middleware";

const FACILITY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PRACTITIONER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const DEVICE = "ffffffff-ffff-4fff-8fff-ffffffffffff";

function runFacility<T>(
  bed: TestBed,
  facility: string | null,
  fn: () => Promise<T>,
): Promise<T> {
  return new Promise((resolve, reject) =>
    requestStorage.run(
      {
        correlationId: "optical-spec",
        requestId: "optical-spec",
        startedAt: Date.now(),
        method: "TEST",
        path: "/",
        ip: "127.0.0.1",
      },
      () =>
        bed.tenantCtx.run(
          { ...TEST_ACTOR, facilityId: facility } as never,
          () => fn().then(resolve, reject),
        ),
    ),
  );
}

describe("Optical prescription lifecycle (isolated PostgreSQL or PGlite)", () => {
  let bed: TestBed;
  let svc: OpticalPrescriptionService;
  let exams: OphthalmologyService;
  let hcm: HcmAdapter;
  beforeAll(async () => {
    bed = await buildTestBed();
    await bed.conn
      .exec(`INSERT INTO health.facilities (facility_id,tenant_id,entity_code,country_code,facility_code,facility_name,facility_type) VALUES ('${FACILITY}','${TEST_ACTOR.tenantId}','HOSP-1','TZ','OPT-A','Optical A','optical'),('${OTHER}','${TEST_ACTOR.tenantId}','HOSP-1','TZ','OPT-B','Optical B','optical');
      INSERT INTO health.practitioners (practitioner_id,tenant_id,global_user_id,full_name,cadre,license_number,licensing_authority,license_status,verification_status,scope_of_practice,facility_ids,employment_status) VALUES ('${PRACTITIONER}','${TEST_ACTOR.tenantId}','${TEST_ACTOR.userId}','Synthetic Optometrist','optometrist','SYNTHETIC-LICENSE','TEST','verified','verified',ARRAY['ophthalmology:sign','note:sign','rx:prescribe','clinical:write','optical:dispense'],ARRAY['${FACILITY}'::uuid],'active');`);
    await bed.conn.exec(
      `INSERT INTO health.optical_devices (device_id,tenant_id,facility_id,sku,device_type,lot_number,quantity_on_hand) VALUES ('${DEVICE}','${TEST_ACTOR.tenantId}','${FACILITY}','TEST-FRAME','frame','LOT-SYNTHETIC',3);`,
    );
    hcm = new HcmAdapter(
      bed.conn,
      bed.tenantCtx,
      new CircuitBreaker(bed.conn, bed.tenantCtx),
      { get: () => undefined } as never,
      bed.audit,
    );
    svc = new OpticalPrescriptionService(
      new OpticalPrescriptionRepository(bed.conn, bed.tenantCtx),
      bed.audit,
      bed.tenantCtx,
      new SignaturesService(bed.conn, bed.tenantCtx, bed.audit),
      hcm,
    );
    exams = new OphthalmologyService(
      new OphthalmologyRepository(bed.conn, bed.tenantCtx),
      bed.audit,
      bed.conn,
      bed.tenantCtx,
    );
  });
  afterAll(async () => {
    if (bed) await bed.close();
  });
  it("signs atomically with verified HCM, preserves the snapshot and permits a versioned amendment", () =>
    runFacility(bed, FACILITY, async () => {
      const p = await bed.seedPatient();
      const exam = await exams.addExam({
        patient_id: p.patient_id,
        laterality_focus: "bilateral",
        structured_findings: {
          acuity: [
            {
              eye: "OD",
              test: "distance",
              correction: "unaided",
              mode: "monocular",
              notation: "snellen_metres",
              original: "6/6",
              chartCalibrated: true,
              testingDistance: 6,
              distanceUnit: "m",
              lettersMissed: 0,
            },
          ],
        },
      });
      const draft = await svc.create({
        patient_id: p.patient_id,
        eye_exam_id: (exam as any).exam_id,
        prescription_type: "spectacle",
        rx_od_sph: -1,
        clinical_data: { dispensing: { monocularPdOd: 31 } },
      });
      expect(draft.workflow_status).toBe("draft");
      expect(draft.facility_id).toBe(FACILITY);
      await expect(svc.sign(draft.prescription_id)).rejects.toThrow(/reviewed/);
      await svc.review(draft.prescription_id);
      const signed = await svc.sign(draft.prescription_id);
      expect(signed.workflow_status).toBe("signed");
      expect(signed.signature_id).toBeTruthy();
      expect(signed.prescriber_id).toBe(PRACTITIONER);
      expect((signed.signed_payload as any).professionalRegistration).toBe(
        "SYNTHETIC-LICENSE",
      );
      await expect(svc.sign(draft.prescription_id)).rejects.toThrow(/reviewed/);
      const issued = await svc.issue(draft.prescription_id);
      expect(issued.workflow_status).toBe("issued");
      const amended = await svc.amend(draft.prescription_id, {
        reason: "Synthetic correction",
        rx_od_sph: -1.25,
      });
      expect(amended.version).toBe(2);
      expect(amended.amendment_of).toBe(draft.prescription_id);
      expect(amended.signature_id).toBeNull();
      expect((await svc.get(draft.prescription_id)).workflow_status).toBe(
        "superseded",
      );
      await expect(
        bed.conn.query(
          `UPDATE health.ophthalmic_prescriptions SET diagnosis='changed' WHERE prescription_id=$1`,
          [draft.prescription_id],
        ),
      ).rejects.toThrow(/immutable/);
    }));
  it("refuses signing without facility and rejects cross-facility access", () =>
    runFacility(bed, FACILITY, async () => {
      const p = await bed.seedPatient();
      const draft = await svc.create({
        patient_id: p.patient_id,
        prescription_type: "contact_lens",
      });
      await expect(
        runFacility(bed, OTHER, () => svc.get(draft.prescription_id)),
      ).rejects.toThrow(/Facility mismatch/);
      await expect(
        runFacility(bed, null, () => svc.get(draft.prescription_id)),
      ).resolves.toBeTruthy();
      await expect(
        runFacility(bed, null, async () => {
          const row = await svc.create({
            patient_id: p.patient_id,
            prescription_type: "spectacle",
          });
          await svc.review(row.prescription_id);
          return svc.sign(row.prescription_id);
        }),
      ).rejects.toThrow(/facility context/);
    }));
  it("expires only signed or issued prescriptions after their UTC expiry date", () =>
    runFacility(bed, FACILITY, async () => {
      const p = await bed.seedPatient();
      const draft = await svc.create({
        patient_id: p.patient_id,
        prescription_type: "spectacle",
        expires_at: "2000-01-01",
      });
      await expect(svc.expire(draft.prescription_id)).rejects.toThrow(
        /not eligible/,
      );
      await svc.review(draft.prescription_id);
      await svc.sign(draft.prescription_id);
      await expect(svc.issue(draft.prescription_id)).rejects.toThrow(/expired/);
      const expired = await svc.expire(draft.prescription_id);
      expect(expired.workflow_status).toBe("expired");
      expect((await svc.expire(draft.prescription_id)).workflow_status).toBe(
        "expired",
      );
      await expect(
        svc.create({
          patient_id: p.patient_id,
          prescription_type: "spectacle",
          expires_at: "2026-02-30",
        }),
      ).rejects.toThrow(/ISO date/);
    }));
  it("dispenses a signed issued prescription once and decrements traceable optical stock atomically", () =>
    runFacility(bed, FACILITY, async () => {
      const p = await bed.seedPatient();
      const draft = await svc.create({
        patient_id: p.patient_id,
        prescription_type: "spectacle",
      });
      const input = {
        device_id: DEVICE,
        idempotency_key: "optical-spec-dispense",
        quantity: 2,
        dispensingVerified: true,
        patient_id: p.patient_id,
      };
      await expect(svc.dispense(draft.prescription_id, input)).rejects.toThrow(
        /issued, signed/,
      );
      await svc.review(draft.prescription_id);
      await svc.sign(draft.prescription_id);
      await svc.issue(draft.prescription_id);
      const dispensed = await svc.dispense(draft.prescription_id, input);
      expect(dispensed.quantity).toBe(2);
      expect(dispensed.lot_number).toBe("LOT-SYNTHETIC");
      expect(
        (await svc.dispense(draft.prescription_id, input)).dispensing_id,
      ).toBe(dispensed.dispensing_id);
      await expect(
        svc.dispense(draft.prescription_id, {
          ...input,
          idempotency_key: "other",
          quantity: 2,
        }),
      ).rejects.toThrow(/Insufficient/);
      const stock = await bed.conn.query<{ quantity_on_hand: number }>(
        `SELECT quantity_on_hand FROM health.optical_devices WHERE device_id=$1`,
        [DEVICE],
      );
      expect(stock[0].quantity_on_hand).toBe(1);
      expect(await svc.listDispenses(p.patient_id)).toHaveLength(1);
    }));
  it("rejects an exam belonging to another patient and spoofed prescriber", () =>
    runFacility(bed, FACILITY, async () => {
      const a = await bed.seedPatient();
      const b = await bed.seedPatient();
      const exam = await exams.addExam({ patient_id: a.patient_id });
      await expect(
        svc.create({
          patient_id: b.patient_id,
          eye_exam_id: (exam as any).exam_id,
          prescription_type: "spectacle",
        }),
      ).rejects.toThrow(/Eye exam/);
      await expect(
        svc.create({
          patient_id: a.patient_id,
          prescription_type: "spectacle",
          prescriber_id: PRACTITIONER,
        }),
      ).rejects.toThrow(/server controlled/);
    }));
});
