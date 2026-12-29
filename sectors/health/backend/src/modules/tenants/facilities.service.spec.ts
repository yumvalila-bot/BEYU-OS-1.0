import "reflect-metadata";
import {
  buildTestBed,
  TEST_ACTOR,
  TestBed,
} from "../../common/testing/test-bed";
import { FacilitiesRepository } from "./facilities.repository";
import { FacilitiesService } from "./facilities.service";
import { IdentityRepository } from "../identity/identity.repository";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

describe("Facility access (isolated PostgreSQL or PGlite)", () => {
  let bed: TestBed;
  let svc: FacilitiesService;
  let identity: IdentityRepository;
  beforeAll(async () => {
    bed = await buildTestBed();
    identity = new IdentityRepository(bed.conn);
    svc = new FacilitiesService(
      new FacilitiesRepository(bed.conn, bed.tenantCtx),
      bed.audit,
    );
    await bed.conn.exec(
      `INSERT INTO health.facilities (facility_id,tenant_id,entity_code,country_code,facility_code,facility_name,facility_type) VALUES ('${A}','${TEST_ACTOR.tenantId}','HOSP-1','TZ','FAC-A','A','optical'),('${B}','${TEST_ACTOR.tenantId}','HOSP-1','TZ','FAC-B','B','clinic');`,
    );
  });
  afterAll(async () => {
    if (bed) await bed.close();
  });
  it("lists tenant facilities for admin, scopes explicit assignment and revokes access", () =>
    bed.run(async () => {
      expect(await svc.list()).toHaveLength(2);
      expect(
        await identity.facilityAccess(
          TEST_ACTOR.tenantId,
          TEST_ACTOR.userId,
          B,
          true,
        ),
      ).toBe(true);
      await svc.assign(A, TEST_ACTOR.userId);
      expect(
        await identity.facilityAccess(
          TEST_ACTOR.tenantId,
          TEST_ACTOR.userId,
          A,
        ),
      ).toBe(true);
      expect(
        await identity.facilityAccess(
          TEST_ACTOR.tenantId,
          TEST_ACTOR.userId,
          B,
        ),
      ).toBe(false);
      await svc.assign(A, TEST_ACTOR.userId, "revoked");
      expect(
        await identity.facilityAccess(
          TEST_ACTOR.tenantId,
          TEST_ACTOR.userId,
          A,
        ),
      ).toBe(false);
      expect(
        await identity.facilityAccess(
          TEST_ACTOR.tenantId,
          TEST_ACTOR.userId,
          A,
          true,
        ),
      ).toBe(false);
      await expect(svc.assign(B, "not-a-uuid")).rejects.toThrow(/Facility/);
    }));
});
