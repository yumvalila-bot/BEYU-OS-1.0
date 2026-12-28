/**
 * Global search — tenant-scoped, voided-aware.
 *
 * The search module was the last module in the sector with logic and no test.
 * It is small, but it reads patient demographics, so what matters is not that
 * `ILIKE` works: it is that a search cannot see another tenant's patients, and
 * cannot surface a patient that has been voided (e.g. merged into a survivor —
 * see `patient-merge.service.spec.ts`).
 */
import "reflect-metadata";
import {
  buildTestBed,
  TestBed,
  TEST_ACTOR,
} from "../../common/testing/test-bed";
import { PatientsService } from "../patients/patients.service";
import { SearchRepository } from "./search.repository";
import { SearchService } from "./search.service";

const OTHER_TENANT = "22222222-2222-2222-2222-222222222222";

describe("SearchService — patient lookup", () => {
  let bed: TestBed;
  let search: SearchService;
  let patients: PatientsService;

  beforeAll(async () => {
    bed = await buildTestBed();
    patients = new PatientsService(
      bed.patientRepo,
      bed.audit,
      bed.conn,
      bed.tenantCtx,
    );
    search = new SearchService(new SearchRepository(bed.conn, bed.tenantCtx));

    await bed.run(() =>
      patients.create({
        medical_record: "MRN-SEARCH-001",
        given_name: "Neema",
        family_name: "Kigoda",
        phone: "+255754000111",
      }),
    );
    await bed.run(() =>
      patients.create({
        medical_record: "MRN-SEARCH-002",
        given_name: "Baraka",
        family_name: "Mushi",
        phone: "+255754000222",
      }),
    );
  });

  afterAll(async () => {
    await bed.close();
  });

  const q = (term: string, limit?: number) =>
    bed.run(() => search.search(term, limit));

  it("finds a patient by family name, given name, MRN fragment and phone", async () => {
    for (const term of ["Kigoda", "Neema", "SEARCH-001", "754000111"]) {
      const rows = await q(term);
      expect(rows.map((r: any) => r.label)).toContain("Neema Kigoda");
    }
  });

  it("is case-insensitive and matches partial terms", async () => {
    const rows = await q("kig");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]).toMatchObject({ type: "patient" });
  });

  it("returns nothing for a term that matches nobody, rather than everything", async () => {
    await expect(q("zzz-no-such-patient")).resolves.toEqual([]);
  });

  it("excludes voided patients", async () => {
    const before = await q("Mushi");
    expect(before.length).toBe(1);

    await bed.conn.query(
      `UPDATE health.patients SET voided_at = now() WHERE medical_record = 'MRN-SEARCH-002'`,
    );

    await expect(q("Mushi")).resolves.toEqual([]);
  });

  it("cannot see another tenant's patients", async () => {
    await bed.conn.exec(
      `INSERT INTO beyu_identity.tenants (tenant_id, tenant_code, name, country_code, entity_code)
         VALUES ('${OTHER_TENANT}','test-search-other','Other','TZ','HOSP-9') ON CONFLICT DO NOTHING;
       INSERT INTO health.patients (patient_id, tenant_id, medical_record, given_name, family_name)
         VALUES ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','${OTHER_TENANT}','MRN-OTHER-9','Faraja','Nyoni')
         ON CONFLICT DO NOTHING;`,
    );

    await expect(q("Nyoni")).resolves.toEqual([]);
    expect(TEST_ACTOR.tenantId).not.toBe(OTHER_TENANT);
  });

  it("clamps the limit instead of trusting the caller", async () => {
    const rows = await q("a", 10_000);
    expect(rows.length).toBeLessThanOrEqual(100);
  });
});
