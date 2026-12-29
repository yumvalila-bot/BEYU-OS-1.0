/**
 * Tenant-parent trigger coverage.
 *
 * Two defects are guarded here, both found by this spec before being fixed in
 * migration 057:
 *
 * 1. COVERAGE — migrations 029/030 attached `health.ensure_tenant_parent_match()`
 *    once, at that point in history. Every child table created afterwards
 *    (034–053: wards, beds, referrals, claims, imaging_studies, nursing_assignments,
 *    telehealth_*, ...) had no trigger at all.
 *
 * 2. SEMANTICS — the pre-057 function only inspected columns named `patient_id`
 *    and `parent_id`, so tables whose parent link uses another column name
 *    (invoice_items.invoice_id, beds.ward_id, ...) were unguarded even when the
 *    trigger was attached.
 *
 * The spec derives the required set from the live catalog, so a future migration
 * that adds a tenant-scoped FK without the guard fails here instead of shipping.
 */
import "reflect-metadata";
import * as fs from "fs";
import * as path from "path";
import { buildTestBed, MIG_DIR, TestBed } from "../../common/testing/test-bed";

const TENANT_A = "11111111-1111-1111-1111-111111111111";
const TENANT_B = "22222222-2222-2222-2222-222222222222";

/** Child tables with a single-column uuid FK into a tenant-scoped health parent. */
const REQUIRED_COVERAGE_SQL = `
  SELECT DISTINCT cls.relname AS tbl
    FROM pg_constraint con
    JOIN pg_class      cls ON cls.oid = con.conrelid
    JOIN pg_class      fc  ON fc.oid  = con.confrelid
    JOIN pg_namespace  ns  ON ns.oid  = cls.relnamespace
    JOIN pg_namespace  fns ON fns.oid = fc.relnamespace
   WHERE con.contype = 'f'
     AND ns.nspname  = 'health'
     AND fns.nspname = 'health'
     AND cls.relkind = 'r'
     AND EXISTS (
       SELECT 1 FROM pg_attribute pa
        WHERE pa.attrelid = fc.oid
          AND pa.attname  = 'tenant_id'
          AND pa.attnum   > 0
     )
     -- health.patients is the parent master, exempted by migration 027.
     AND cls.relname <> 'patients'
   ORDER BY 1`;

const COVERED_SQL = `
  SELECT c.relname AS tbl, t.tgname AS trigger_name, t.tgenabled
    FROM pg_trigger t
    JOIN pg_class     c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'health'
     AND t.tgname  = 'trg_' || c.relname || '_tenant_parent'
     AND NOT t.tgisinternal`;

function tablesCreatedFrom(migrationNumber: number): Set<string> {
  const out = new Set<string>();
  const files = fs
    .readdirSync(MIG_DIR)
    .filter((f) => f.endsWith(".up.sql"))
    .filter((f) => Number(f.slice(0, 3)) > migrationNumber)
    .sort();
  for (const f of files) {
    const sql = fs.readFileSync(path.join(MIG_DIR, f), "utf8");
    const re =
      /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?health\.([a-z0-9_]+)/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(sql))) out.add(m[1]);
  }
  return out;
}

describe("tenant-parent integrity", () => {
  let bed: TestBed;

  beforeAll(async () => {
    bed = await buildTestBed();
    await bed.conn.exec(
      `INSERT INTO beyu_identity.tenants (tenant_id, tenant_code, name, country_code, entity_code)
         VALUES ('${TENANT_B}','test-b','Test Tenant B','TZ','HOSP-2') ON CONFLICT DO NOTHING;
       INSERT INTO health.facilities
         (facility_id, tenant_id, entity_code, country_code, facility_code, facility_name, facility_type)
         VALUES ('aaaa1111-0000-4000-8000-000000000001','${TENANT_A}','HOSP-1','TZ','FAC-A','Facility A','hospital'),
                ('bbbb2222-0000-4000-8000-000000000002','${TENANT_B}','HOSP-2','TZ','FAC-B','Facility B','hospital')
         ON CONFLICT DO NOTHING;
       INSERT INTO health.wards (ward_id, tenant_id, facility_id, ward_code, name)
         VALUES ('aaaa2222-0000-4000-8000-0000000000a1','${TENANT_A}',
                 'aaaa1111-0000-4000-8000-000000000001','WARD-A','Ward A')
         ON CONFLICT DO NOTHING;
       INSERT INTO health.patients (patient_id, tenant_id, medical_record, given_name, family_name)
         VALUES ('aaaa3333-0000-4000-8000-0000000000a1','${TENANT_A}','MRN-XT-001','Cross','Patient')
         ON CONFLICT DO NOTHING;
       INSERT INTO health.invoices (invoice_id, tenant_id, invoice_no, patient_id)
         VALUES ('aaaa4444-0000-4000-8000-0000000000a1','${TENANT_A}','INV-XT-001',
                 'aaaa3333-0000-4000-8000-0000000000a1')
         ON CONFLICT DO NOTHING;`,
    );
  });

  afterAll(async () => {
    await bed.close();
  });

  describe("coverage", () => {
    it("attaches the guard to every tenant-scoped FK child table in health", async () => {
      const required: any[] = await bed.conn.query(REQUIRED_COVERAGE_SQL);
      const covered = new Set(
        (await bed.conn.query<any>(COVERED_SQL)).map((r) => r.tbl),
      );
      expect(required.length).toBeGreaterThan(20);
      expect(required.map((r) => r.tbl).filter((t) => !covered.has(t))).toEqual(
        [],
      );
    });

    it("keeps every guard enabled", async () => {
      const covered: any[] = await bed.conn.query(COVERED_SQL);
      expect(covered.filter((r) => r.tgenabled !== "O")).toEqual([]);
    });

    it("covers the tables created after migration 030 — the historical gap", async () => {
      const required = new Set(
        (await bed.conn.query<any>(REQUIRED_COVERAGE_SQL)).map((r) => r.tbl),
      );
      const covered = new Set(
        (await bed.conn.query<any>(COVERED_SQL)).map((r) => r.tbl),
      );
      const later = [...tablesCreatedFrom(30)].filter((t) => required.has(t));
      expect(later.length).toBeGreaterThan(0);
      expect(later.filter((t) => !covered.has(t))).toEqual([]);
    });

    it("keeps the guard function hardened and foreign-key aware", async () => {
      const rows: any[] = await bed.conn.query(
        `SELECT p.prosecdef,
                coalesce(array_to_string(p.proconfig, ','), '') AS config,
                p.prosrc
           FROM pg_proc p
           JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'health' AND p.proname = 'ensure_tenant_parent_match'`,
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].prosecdef).toBe(true);
      expect(rows[0].config).toContain("search_path");
      // The pre-057 body only looked at patient_id/parent_id; the fixed body
      // walks pg_constraint, so its source must reference the catalog.
      expect(rows[0].prosrc).toMatch(/pg_constraint/);
    });
  });

  describe("enforcement", () => {
    it("refuses a cross-tenant parent reference on a table created after 030 (beds → wards)", async () => {
      await expect(
        bed.conn.exec(
          `INSERT INTO health.beds (tenant_id, ward_id, bed_code)
           VALUES ('${TENANT_B}', 'aaaa2222-0000-4000-8000-0000000000a1', 'BED-XTB-1')`,
        ),
      ).rejects.toThrow(/cross-tenant reference/);
    });

    it("refuses a cross-tenant parent reference on a non-patient FK column (invoice_items → invoices)", async () => {
      // Migration 030's header claimed this was protected; the pre-057 function
      // never looked at invoice_id. This is the sharpest regression test.
      await expect(
        bed.conn.exec(
          `INSERT INTO health.invoice_items
             (tenant_id, invoice_id, description, qty, unit_price, line_total)
           VALUES ('${TENANT_B}', 'aaaa4444-0000-4000-8000-0000000000a1',
                   'consultation', 1, 1000, 1000)`,
        ),
      ).rejects.toThrow(/cross-tenant reference/);
    });

    it("refuses a cross-tenant patient reference through the generic pass", async () => {
      await expect(
        bed.conn.exec(
          `INSERT INTO health.invoices (tenant_id, invoice_no, patient_id)
           VALUES ('${TENANT_B}', 'INV-XTB-9', 'aaaa3333-0000-4000-8000-0000000000a1')`,
        ),
      ).rejects.toThrow(/cross-tenant reference/);
    });

    it("accepts a same-tenant reference (the guard is not over-strict)", async () => {
      await expect(
        bed.conn.exec(
          `INSERT INTO health.beds (tenant_id, ward_id, bed_code)
           VALUES ('${TENANT_A}', 'aaaa2222-0000-4000-8000-0000000000a1', 'BED-XTA-1')`,
        ),
      ).resolves.toBeUndefined();

      await expect(
        bed.conn.exec(
          `INSERT INTO health.invoice_items
             (tenant_id, invoice_id, description, qty, unit_price, line_total)
           VALUES ('${TENANT_A}', 'aaaa4444-0000-4000-8000-0000000000a1',
                   'consultation', 1, 1000, 1000)`,
        ),
      ).resolves.toBeUndefined();
    });

    it("still accepts rows whose parent link is null", async () => {
      await expect(
        bed.conn.exec(
          `INSERT INTO health.wards (tenant_id, facility_id, ward_code, name)
           VALUES ('${TENANT_B}', NULL, 'WARD-B-NOFAC', 'Ward B without facility')`,
        ),
      ).resolves.toBeUndefined();
    });
  });
});
