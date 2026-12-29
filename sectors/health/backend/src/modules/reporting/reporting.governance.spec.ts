import "reflect-metadata";
import {
  buildTestBed,
  TEST_ACTOR,
  TestBed,
} from "../../common/testing/test-bed";
import { ReportingRepository } from "./reporting.repository";
import { ReportingService } from "./reporting.service";
import { requestStorage } from "../../common/observability/correlation-id.middleware";

const REVIEWER = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const APPROVER = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
function actor<T>(
  bed: TestBed,
  user: string,
  fn: () => Promise<T>,
): Promise<T> {
  return new Promise((resolve, reject) =>
    requestStorage.run(
      {
        correlationId: "report-spec",
        requestId: "report-spec",
        startedAt: Date.now(),
        method: "TEST",
        path: "/",
        ip: "127.0.0.1",
      },
      () =>
        bed.tenantCtx.run(
          { ...TEST_ACTOR, userId: user, globalUserId: user } as never,
          () => fn().then(resolve, reject),
        ),
    ),
  );
}

describe("Governed internal MTUHA reporting", () => {
  let bed: TestBed;
  let svc: ReportingService;
  beforeAll(async () => {
    bed = await buildTestBed();
    svc = new ReportingService(
      new ReportingRepository(bed.conn, bed.tenantCtx),
      bed.audit,
    );
    await bed.conn.exec(
      `INSERT INTO beyu_identity.users (global_user_id,email,display_name,password_hash) VALUES ('${REVIEWER}','reviewer@example.test','Reviewer','x'),('${APPROVER}','approver@example.test','Approver','x');`,
    );
  });
  afterAll(async () => {
    if (bed) await bed.close();
  });
  it("creates an idempotent immutable snapshot, enforces separate humans and keeps live submission blocked", () =>
    bed.run(async () => {
      const input = {
        period_start: "2026-01-01",
        period_end: "2026-02-01",
        jurisdiction: "MAINLAND_TZ",
      };
      const draft = await svc.createSnapshot(input);
      const again = await svc.createSnapshot(input);
      expect(again.report_id).toBe(draft.report_id);
      expect(draft.snapshot_hash).toMatch(/^[a-f0-9]{64}$/);
      expect(draft.workflow_status).toBe("draft");
      await svc.transitionSnapshot(draft.report_id, "generated");
      await svc.transitionSnapshot(draft.report_id, "validated");
      await expect(
        svc.transitionSnapshot(draft.report_id, "under_review"),
      ).rejects.toThrow(/different human/);
      await actor(bed, REVIEWER, () =>
        svc.transitionSnapshot(draft.report_id, "under_review"),
      );
      await expect(
        actor(bed, REVIEWER, () =>
          svc.transitionSnapshot(draft.report_id, "approved"),
        ),
      ).rejects.toThrow(/separate human/);
      await actor(bed, APPROVER, () =>
        svc.transitionSnapshot(draft.report_id, "approved"),
      );
      await svc.transitionSnapshot(draft.report_id, "locked");
      await expect(
        svc.transitionSnapshot(draft.report_id, "submitted"),
      ).rejects.toThrow(/Live government submission BLOCKED/);
      await expect(
        bed.conn.query(
          `UPDATE health.mtuha_reports SET snapshot='{}'::jsonb WHERE report_id=$1`,
          [draft.report_id],
        ),
      ).rejects.toThrow(/immutable/);
      const amended = await svc.amendSnapshot(
        draft.report_id,
        "Synthetic correction",
      );
      expect(amended.amendment_of).toBe(draft.report_id);
      expect(amended.workflow_status).toBe("draft");
    }));
  it("does not present unverified catalogue entries as official and rejects live mapping claims", () =>
    bed.run(async () => {
      const row = await svc.registerCatalogue({
        jurisdiction: "ZANZIBAR",
        scope: "NATIONAL",
        form_identifier: "SYNTHETIC-ONLY",
        form_title: "Synthetic reference",
      });
      expect(row.verification_status).toBe("UNVERIFIED");
      expect(await svc.catalogue("ZANZIBAR")).toHaveLength(1);
      await expect(
        svc.registerCatalogue({
          jurisdiction: "ZANZIBAR",
          form_identifier: "X",
          form_title: "X",
          verification_status: "VERIFIED",
        }),
      ).rejects.toThrow(/Verification/);
      await expect(
        svc.registerCatalogue({
          jurisdiction: "ZANZIBAR",
          scope: "NATIONAL",
          form_identifier: "SYNTHETIC-ONLY",
          form_title: "Duplicate",
        }),
      ).rejects.toThrow(/already exists/);
      const report = await svc.generatePeriodReport(
        "2026-02-01",
        "2026-03-01",
        { jurisdiction: "ZANZIBAR" },
      );
      expect(report.submission_status).toBe("BLOCKED");
      expect(report.mapping_status).toBe("incomplete");
    }));
});
