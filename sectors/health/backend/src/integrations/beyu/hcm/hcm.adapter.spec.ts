import "reflect-metadata";
import {
  buildTestBed,
  TEST_ACTOR,
  TestBed,
} from "../../../common/testing/test-bed";
import { HcmAdapter } from "./hcm.adapter";
import { CircuitBreaker } from "../../../modules/integrations/circuit-breaker";

const B = "22222222-2222-4222-8222-222222222222";
const P = "33333333-3333-4333-8333-333333333333";

describe("HCM local fallback (tenant and expiry)", () => {
  let bed: TestBed;
  let hcm: HcmAdapter;
  beforeAll(async () => {
    bed = await buildTestBed();
    hcm = new HcmAdapter(
      bed.conn,
      bed.tenantCtx,
      new CircuitBreaker(bed.conn, bed.tenantCtx),
      { get: () => undefined } as never,
      bed.audit,
    );
    await bed.conn.exec(
      `INSERT INTO beyu_identity.tenants (tenant_id,tenant_code,name) VALUES ('${B}','hcm-b','HCM B'); INSERT INTO health.practitioners (practitioner_id,tenant_id,global_user_id,full_name,cadre,license_number,license_status,verification_status,license_expiry_date,employment_status,scope_of_practice) VALUES ('${P}','${B}','${TEST_ACTOR.userId}','Synthetic B','doctor','SYNTHETIC-B','verified','verified','2099-01-01','active',ARRAY['note:sign']);`,
    );
  });
  afterAll(async () => {
    if (bed) await bed.close();
  });
  it("does not select another tenant's practitioner", () =>
    bed.run(async () => {
      const result = await hcm.authorizeClinicalActor({
        action: "note.sign",
        facilityId: null,
        requiredScope: ["note:sign"],
      });
      expect(result.authorized).toBe(false);
      expect(result.record.practitionerId).toBeNull();
    }));
  it("marks a locally verified but expired credential unverified and denies signing", () =>
    bed.run(async () => {
      await bed.conn.query(
        `INSERT INTO health.practitioners (tenant_id,global_user_id,full_name,cadre,license_number,license_status,verification_status,license_expiry_date,employment_status,scope_of_practice) VALUES ($1,$2,'Synthetic A','doctor','SYNTHETIC-A','verified','verified','2000-01-01','active',ARRAY['note:sign'])`,
        [TEST_ACTOR.tenantId, TEST_ACTOR.userId],
      );
      const result = await hcm.authorizeClinicalActor({
        action: "note.sign",
        facilityId: null,
        requiredScope: ["note:sign"],
      });
      expect(result.authorized).toBe(false);
      expect(result.record.licenceState).toBe("expired");
      expect(result.record.credentialStatus).toBe("unverified");
    }));
});
