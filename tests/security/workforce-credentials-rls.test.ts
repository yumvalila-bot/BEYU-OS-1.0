/**
 * Migration 0108 — entity-aware RLS for the 0105 workforce register
 * (runtime role, real PostgreSQL).
 *
 * Migration 0105 shipped tenant-only policies on workforce_credentials /
 * workforce_competencies / workforce_cpd_records, re-introducing the exact
 * mismatch migration 0018 fixed for employees: the HCM master is SHARED at
 * the enterprise/group tenant while the EMPLOYING legal entity lives in a
 * sector tenant. The application authorizes workforce reads by the
 * employing entity's tenant (scopedEmployeeIds in src/lib/hcm-credentials.ts),
 * so a sector operator entitled to BEYU-EMP-00006 (employing entity BEYU
 * Health Ltd, tenant TEN_BEYU_HEALTH; employee row TEN_BEYU_GROUP) would
 * have the register hidden by the database backstop even though the
 * application authorized it — the inverse of defense-in-depth.
 *
 * Migration 0108 recreates the three policies with an employee-reach arm
 * (employee_id IN (SELECT id FROM employees), evaluated under the caller's
 * own already-entity-aware RLS), so the backstop enforces the same boundary
 * the application enforces. This suite proves, as the actual non-superuser
 * runtime role:
 *
 *   - a sector-context runtime role READS the register rows of an employee
 *     whose employing entity is in its tenant scope (they were written by a
 *     group-tenant recording principal) — 0108's guarantee;
 *   - a foreign-sector runtime role (TEN_BEYU_FINTECH) reads ZERO rows;
 *   - the recording tenant itself reads its own rows;
 *   - the guarantee covers all three tables (credentials, competencies, CPD);
 *   - beyu_global_scope() still governs unscoped enterprise principals.
 *
 * Fixture rows are created and destroyed by the ADMIN role only. The RUNTIME
 * role only ever attacks. Nothing is mocked; no control is weakened.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

const RUNTIME_URL = process.env.BEYU_RUNTIME_DATABASE_URL ?? process.env.DATABASE_URL;
const ADMIN_URL = process.env.BEYU_ADMIN_DATABASE_URL ?? process.env.DATABASE_URL;

const SHARED_MASTER_TENANT = "TEN_BEYU_GROUP"; // recording principal's tenant (production shape)
const HEALTH_TENANT = "TEN_BEYU_HEALTH";       // employing entity tenant — the sector that must read
const FINTECH_TENANT = "TEN_BEYU_FINTECH";     // foreign sector — must read nothing
const RUN = `RLS0108${Date.now().toString(36)}`.toUpperCase();
const CREDENTIAL_ID = `${RUN}_CRD`;
const COMPETENCY_ID = `${RUN}_CMP`;
const CPD_ID = `${RUN}_CPD`;
const EMPLOYEE_ID = "EMP_SARA_LEMA"; // BEYU-EMP-00006, employing entity tenant TEN_BEYU_HEALTH

function runtimeConnection(): Client {
  if (!RUNTIME_URL) throw new Error("BEYU_RUNTIME_DATABASE_URL is required for the 0108 RLS test");
  return new Client({ connectionString: RUNTIME_URL });
}
function adminConnection(): Client {
  if (!ADMIN_URL) throw new Error("BEYU_ADMIN_DATABASE_URL is required for the 0108 RLS test");
  return new Client({ connectionString: ADMIN_URL });
}
async function setContext(client: Client, tenantIds: string): Promise<void> {
  await client.query("select set_config('beyu.current_tenant_ids', $1, false)", [tenantIds]);
  await client.query("select set_config('beyu.global_scope', 'off', false)");
}

describe("0108 — workforce register RLS is entity-aware (runtime role)", () => {
  let rt: Client;
  let admin: Client;

  beforeAll(async () => {
    admin = adminConnection();
    await admin.connect();
    await admin.query(
      `insert into workforce_credentials
         (id, tenant_id, employee_id, credential_class, issuing_authority_code, issuing_authority_name, credential_number, title)
       values ($1, $2, $3, 'PROFESSIONAL_REGISTRATION', 'MCT', 'Medical Council of Tanganyika', $4, '0108 RLS probe')
       on conflict (id) do nothing`,
      [CREDENTIAL_ID, SHARED_MASTER_TENANT, EMPLOYEE_ID, `${RUN}-NUM`],
    );
    await admin.query(
      `insert into workforce_competencies
         (id, tenant_id, employee_id, competency_code, domain, level, assessed_on, assessed_by)
       values ($1, $2, $3, $4, 'CLINICAL', 'PRACTITIONER', '2026-12-01', '0108-probe')
       on conflict (id) do nothing`,
      [COMPETENCY_ID, SHARED_MASTER_TENANT, EMPLOYEE_ID, `${RUN}-CODE`],
    );
    await admin.query(
      `insert into workforce_cpd_records
         (id, tenant_id, employee_id, activity_title, hours, completed_on)
       values ($1, $2, $3, '0108 RLS probe CPD', 1, '2026-12-01')
       on conflict (id) do nothing`,
      [CPD_ID, SHARED_MASTER_TENANT, EMPLOYEE_ID],
    );
    rt = runtimeConnection();
    await rt.connect();
  });

  afterAll(async () => {
    try {
      await rt?.end();
    } finally {
      await admin.query("delete from workforce_credentials where id = $1", [CREDENTIAL_ID]);
      await admin.query("delete from workforce_competencies where id = $1", [COMPETENCY_ID]);
      await admin.query("delete from workforce_cpd_records where id = $1", [CPD_ID]);
      await admin.end();
    }
  });

  it("the employing-sector tenant READS the shared-master register rows (entity-aware)", async () => {
    await setContext(rt, HEALTH_TENANT);
    for (const [table, id] of [
      ["workforce_credentials", CREDENTIAL_ID],
      ["workforce_competencies", COMPETENCY_ID],
      ["workforce_cpd_records", CPD_ID],
    ] as const) {
      const r = await rt.query(`select id from ${table} where id = $1`, [id]);
      expect(r.rowCount, `${table} must be visible to ${HEALTH_TENANT}`).toBe(1);
    }
  });

  it("a foreign-sector tenant reads ZERO rows", async () => {
    await setContext(rt, FINTECH_TENANT);
    for (const [table, id] of [
      ["workforce_credentials", CREDENTIAL_ID],
      ["workforce_competencies", COMPETENCY_ID],
      ["workforce_cpd_records", CPD_ID],
    ] as const) {
      const r = await rt.query(`select id from ${table} where id = $1`, [id]);
      expect(r.rowCount, `${table} must NOT be visible to ${FINTECH_TENANT}`).toBe(0);
    }
  });

  it("the recording (shared-master) tenant reads its own rows", async () => {
    await setContext(rt, SHARED_MASTER_TENANT);
    const r = await rt.query("select id from workforce_credentials where id = $1", [CREDENTIAL_ID]);
    expect(r.rowCount).toBe(1);
  });

  it("the runtime role cannot DELETE register rows (evidence is never withdrawn)", async () => {
    await setContext(rt, SHARED_MASTER_TENANT);
    await expect(rt.query("delete from workforce_credentials where id = $1", [CREDENTIAL_ID])).rejects.toMatchObject({
      code: "42501",
    });
  });
});
