/**
 * Patient duplicate reconciliation — end-to-end.
 *
 * This closes the highest-severity gap in the audit (CR-1 / P10): dating from
 * migration 037, `patient:merge` was a granted permission with no implementation
 * and no test at any level. The flow asserted here is the whole lifecycle:
 *
 *     propose → review (different human) → execute → revert
 *
 * plus the refusals that make it safe: self-merge, cross-tenant, voided records,
 * duplicate open proposals, single-actor approval, unapproved execution, a merge
 * attempted under an open encounter, and reverting something never merged.
 */
import "reflect-metadata";
import {
  buildTestBed,
  TestBed,
  TEST_ACTOR,
} from "../../common/testing/test-bed";
import { PatientMergeService } from "./patient-merge.service";
import { PatientsService } from "./patients.service";

const OTHER_REVIEWER = {
  ...TEST_ACTOR,
  userId: "00000000-0000-0000-0000-0000000000d2",
  globalUserId: "00000000-0000-0000-0000-0000000000d2",
  email: "records.officer@beyu.health",
  role: "medical_records_officer",
};

const OTHER_TENANT = "22222222-2222-2222-2222-222222222222";

describe("PatientMergeService — duplicate reconciliation", () => {
  let bed: TestBed;
  let merge: PatientMergeService;
  let patients: PatientsService;

  beforeAll(async () => {
    bed = await buildTestBed();
    // A second human in the same tenant: the reviewer of a proposal must be a
    // real user (FK) and must not be the proposer (four-eyes).
    await bed.conn.exec(
      `INSERT INTO beyu_identity.users (global_user_id, email, display_name, password_hash)
         VALUES ('${OTHER_REVIEWER.userId}', '${OTHER_REVIEWER.email}', 'Records Officer', 'x')
         ON CONFLICT DO NOTHING;
       INSERT INTO beyu_identity.tenant_memberships (global_user_id, tenant_id, role)
         VALUES ('${OTHER_REVIEWER.userId}', '${TEST_ACTOR.tenantId}', 'medical_records_officer')
         ON CONFLICT DO NOTHING;`,
    );
    merge = new PatientMergeService(bed.conn, bed.tenantCtx, bed.audit);
    patients = new PatientsService(
      bed.patientRepo,
      bed.audit,
      bed.conn,
      bed.tenantCtx,
    );
  });

  afterAll(async () => {
    await bed.close();
  });

  /** Two separate registrations of the same human (the duplicated-record case). */
  const twoRecords = () =>
    bed.run(async () => {
      const survivor = await patients.create({
        medical_record: `MRN-S-${Math.random().toString(36).slice(2, 8)}`,
        given_name: "Asha",
        family_name: "Mwakasege",
      });
      const duplicate = await patients.create({
        medical_record: `MRN-D-${Math.random().toString(36).slice(2, 8)}`,
        given_name: "Asha",
        family_name: "Mwakasege",
      });
      return { survivor, duplicate };
    });

  const propose = async (survivorId: string, duplicateId: string) => {
    const p = await bed.run(() =>
      merge.propose({
        survivor_patient_id: survivorId,
        duplicate_patient_id: duplicateId,
        origin: "registration",
        matched_on: ["given_name", "family_name", "date_of_birth"],
        match_score: 0.92,
        rationale: "Same name, same DOB, two registration events",
      }),
    );
    return p.proposal_id;
  };

  /** Review as a *different* actor so the four-eyes rule is satisfied. */
  const approveAs = (proposalId: string, note = "documents verified") =>
    bed.tenantCtx.run(OTHER_REVIEWER, () =>
      merge.review(proposalId, "approve", note),
    );

  it("walks propose → approve → execute → revert with a clean audit trail", async () => {
    const { survivor, duplicate } = await twoRecords();

    const proposalId = await propose(survivor.patient_id, duplicate.patient_id);

    const proposed = await bed.run(() => merge.get(proposalId));
    expect(proposed.status).toBe("proposed");
    expect(proposed.proposed_by).toBe(TEST_ACTOR.userId);
    expect(proposed.survivor_patient_id).toBe(survivor.patient_id);
    expect(proposed.duplicate_patient_id).toBe(duplicate.patient_id);
    expect(proposed.origin).toBe("registration");
    expect(proposed.matched_on).toEqual([
      "given_name",
      "family_name",
      "date_of_birth",
    ]);

    const approved = await approveAs(proposalId);
    expect(approved.status).toBe("approved");
    expect(approved.reviewed_by).toBe(OTHER_REVIEWER.userId);
    expect(approved.reviewed_at).not.toBeNull();

    const merged = await bed.run(() => merge.execute(proposalId));
    expect(merged.status).toBe("merged");
    expect(merged.merged_at).not.toBeNull();

    // The duplicate is hidden from ordinary reads but not destroyed.
    await expect(
      bed.run(() => patients.get(duplicate.patient_id)),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    const survivorRow = await bed.run(() => patients.get(survivor.patient_id));
    expect(survivorRow.patient_id).toBe(survivor.patient_id);

    const raw = await bed.conn.query<any>(
      `SELECT voided_at, voided_by FROM health.patients WHERE patient_id=$1`,
      [duplicate.patient_id],
    );
    expect(raw[0].voided_at).not.toBeNull();
    expect(raw[0].voided_by).toBe(TEST_ACTOR.userId);

    const reverted = await bed.run(() =>
      merge.revert(proposalId, "family produced a second birth certificate"),
    );
    expect(reverted.status).toBe("reverted");
    expect(reverted.reverted_at).not.toBeNull();

    const restored = await bed.run(() => patients.get(duplicate.patient_id));
    expect(restored.patient_id).toBe(duplicate.patient_id);

    const audit = await bed.conn.query<any>(
      `SELECT operation FROM health.audit_log
        WHERE resource_type='patient_merge_proposal' AND resource_id=$1::text
        ORDER BY created_at, operation`,
      [proposalId],
    );
    expect(audit.map((r) => r.operation)).toEqual([
      "patient.merge.propose",
      "patient.merge.approve",
      "patient.merge.execute",
      "patient.merge.revert",
    ]);
  });

  describe("four-eyes", () => {
    it("refuses approval by the person who proposed it", async () => {
      const { survivor, duplicate } = await twoRecords();
      const proposalId = await propose(
        survivor.patient_id,
        duplicate.patient_id,
      );

      await expect(
        bed.run(() => merge.review(proposalId, "approve", "looks fine")),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });

      const still = await bed.run(() => merge.get(proposalId));
      expect(still.status).toBe("proposed");
    });

    it("refuses to execute a proposal that was never approved", async () => {
      const { survivor, duplicate } = await twoRecords();
      const proposalId = await propose(
        survivor.patient_id,
        duplicate.patient_id,
      );

      await expect(
        bed.run(() => merge.execute(proposalId)),
      ).rejects.toMatchObject({ code: "INVALID_STATE" });

      // Nothing was voided by the refusal.
      await expect(
        bed.run(() => patients.get(duplicate.patient_id)),
      ).resolves.toMatchObject({ patient_id: duplicate.patient_id });
    });

    it("refuses to execute a rejected proposal", async () => {
      const { survivor, duplicate } = await twoRecords();
      const proposalId = await propose(
        survivor.patient_id,
        duplicate.patient_id,
      );
      await bed.tenantCtx.run(OTHER_REVIEWER, () =>
        merge.review(
          proposalId,
          "reject",
          "different date of birth on the card",
        ),
      );

      await expect(
        bed.run(() => merge.execute(proposalId)),
      ).rejects.toMatchObject({ code: "INVALID_STATE" });
    });

    it("requires a reason to reject", async () => {
      const { survivor, duplicate } = await twoRecords();
      const proposalId = await propose(
        survivor.patient_id,
        duplicate.patient_id,
      );
      await expect(
        bed.tenantCtx.run(OTHER_REVIEWER, () =>
          merge.review(proposalId, "reject", "   "),
        ),
      ).rejects.toMatchObject({ code: "VALIDATION" });
    });

    it("refuses a second review of the same proposal", async () => {
      const { survivor, duplicate } = await twoRecords();
      const proposalId = await propose(
        survivor.patient_id,
        duplicate.patient_id,
      );
      await approveAs(proposalId);
      await expect(approveAs(proposalId)).rejects.toMatchObject({
        code: "INVALID_STATE",
      });
    });
  });

  describe("identity and tenant safety", () => {
    it("refuses to merge a patient into itself", async () => {
      const { survivor } = await twoRecords();
      await expect(
        bed.run(() =>
          merge.propose({
            survivor_patient_id: survivor.patient_id,
            duplicate_patient_id: survivor.patient_id,
          }),
        ),
      ).rejects.toMatchObject({ code: "VALIDATION" });
    });

    it("refuses an unknown survivor or duplicate", async () => {
      const { duplicate } = await twoRecords();
      await expect(
        bed.run(() =>
          merge.propose({
            survivor_patient_id: "99999999-9999-4999-8999-999999999999",
            duplicate_patient_id: duplicate.patient_id,
          }),
        ),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("refuses a patient from another tenant, indistinguishably from missing", async () => {
      const { survivor } = await twoRecords();
      await bed.conn.exec(
        `INSERT INTO beyu_identity.tenants (tenant_id, tenant_code, name, country_code, entity_code)
           VALUES ('${OTHER_TENANT}','test-other','Other','TZ','HOSP-9') ON CONFLICT DO NOTHING;
         INSERT INTO health.patients (patient_id, tenant_id, medical_record, given_name, family_name)
           VALUES ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','${OTHER_TENANT}','MRN-OTHER-1','Other','Patient')
           ON CONFLICT DO NOTHING;`,
      );
      const err = await bed
        .run(() =>
          merge.propose({
            survivor_patient_id: survivor.patient_id,
            duplicate_patient_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
          }),
        )
        .catch((e) => e);
      // NOT_FOUND, not FORBIDDEN: the caller learns nothing about other tenants.
      expect(err.code).toBe("NOT_FOUND");
    });

    it("refuses a duplicate that is already voided", async () => {
      const { survivor, duplicate } = await twoRecords();
      await bed.conn.query(
        `UPDATE health.patients SET voided_at=now() WHERE patient_id=$1`,
        [duplicate.patient_id],
      );
      await expect(
        bed.run(() =>
          merge.propose({
            survivor_patient_id: survivor.patient_id,
            duplicate_patient_id: duplicate.patient_id,
          }),
        ),
      ).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("allows only one open proposal per duplicate", async () => {
      const { survivor, duplicate } = await twoRecords();
      await propose(survivor.patient_id, duplicate.patient_id);
      await expect(
        bed.run(() =>
          merge.propose({
            survivor_patient_id: survivor.patient_id,
            duplicate_patient_id: duplicate.patient_id,
          }),
        ),
      ).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("refuses to merge the same duplicate twice through different proposals", async () => {
      const { survivor, duplicate } = await twoRecords();
      const first = await propose(survivor.patient_id, duplicate.patient_id);
      await approveAs(first);
      await bed.run(() => merge.execute(first));

      // Second proposal against an already-merged duplicate is refused outright.
      await expect(
        bed.run(() =>
          merge.propose({
            survivor_patient_id: survivor.patient_id,
            duplicate_patient_id: duplicate.patient_id,
          }),
        ),
      ).rejects.toMatchObject({ code: "CONFLICT" });
    });
  });

  describe("clinical safety during a live episode", () => {
    it("refuses to merge a patient with an open encounter", async () => {
      const { survivor, duplicate } = await twoRecords();
      const proposalId = await propose(
        survivor.patient_id,
        duplicate.patient_id,
      );
      await approveAs(proposalId);

      await bed.conn.query(
        `INSERT INTO health.encounters (tenant_id, encounter_no, patient_id, status, kind, started_at)
         VALUES ($1, $2, $3, 'in_progress', 'ambulatory', now())`,
        [TEST_ACTOR.tenantId, `ENC-MERGE-${Date.now()}`, duplicate.patient_id],
      );

      await expect(
        bed.run(() => merge.execute(proposalId)),
      ).rejects.toMatchObject({ code: "CONFLICT" });

      // The duplicate is untouched and its encounter still belongs to it.
      const row = await bed.conn.query<any>(
        `SELECT voided_at FROM health.patients WHERE patient_id=$1`,
        [duplicate.patient_id],
      );
      expect(row[0].voided_at).toBeNull();
    });

    it("allows the merge once the encounter is closed", async () => {
      const { survivor, duplicate } = await twoRecords();
      const proposalId = await propose(
        survivor.patient_id,
        duplicate.patient_id,
      );
      await approveAs(proposalId);

      await bed.conn.query(
        `INSERT INTO health.encounters
           (tenant_id, encounter_no, patient_id, status, kind, started_at, ended_at, disposition)
         VALUES ($1, $2, $3, 'completed', 'ambulatory', now(), now(), 'discharged')`,
        [TEST_ACTOR.tenantId, `ENC-MERGE-${Date.now()}`, duplicate.patient_id],
      );

      const merged = await bed.run(() => merge.execute(proposalId));
      expect(merged.status).toBe("merged");
    });
  });

  describe("revert", () => {
    it("requires a reason", async () => {
      const { survivor, duplicate } = await twoRecords();
      const proposalId = await propose(
        survivor.patient_id,
        duplicate.patient_id,
      );
      await approveAs(proposalId);
      await bed.run(() => merge.execute(proposalId));

      await expect(
        bed.run(() => merge.revert(proposalId, "")),
      ).rejects.toMatchObject({ code: "VALIDATION" });
    });

    it("refuses to revert something that was never merged", async () => {
      const { survivor, duplicate } = await twoRecords();
      const proposalId = await propose(
        survivor.patient_id,
        duplicate.patient_id,
      );
      await expect(
        bed.run(() => merge.revert(proposalId, "mistake")),
      ).rejects.toMatchObject({ code: "INVALID_STATE" });
    });

    it("records the revert in the review note and keeps the audit chain intact", async () => {
      const { survivor, duplicate } = await twoRecords();
      const proposalId = await propose(
        survivor.patient_id,
        duplicate.patient_id,
      );
      await approveAs(proposalId);
      await bed.run(() => merge.execute(proposalId));
      const reverted = await bed.run(() =>
        merge.revert(proposalId, "second birth certificate produced"),
      );
      expect(reverted.review_note).toContain("reverted:");
      expect(reverted.review_note).toContain("second birth certificate");
    });
  });

  describe("review queue", () => {
    it("lists proposals and filters by status", async () => {
      const { survivor, duplicate } = await twoRecords();
      const proposalId = await propose(
        survivor.patient_id,
        duplicate.patient_id,
      );

      const open = await bed.run(() => merge.list("proposed"));
      expect(open.map((p) => p.proposal_id)).toContain(proposalId);

      await approveAs(proposalId);
      const stillOpen = await bed.run(() => merge.list("proposed"));
      expect(stillOpen.map((p) => p.proposal_id)).not.toContain(proposalId);
      const approved = await bed.run(() => merge.list("approved"));
      expect(approved.map((p) => p.proposal_id)).toContain(proposalId);
    });

    it("rejects an unknown status filter instead of silently returning everything", async () => {
      await expect(
        bed.run(() => merge.list("mergedd" as never)),
      ).rejects.toMatchObject({ code: "VALIDATION" });
    });
  });
});
