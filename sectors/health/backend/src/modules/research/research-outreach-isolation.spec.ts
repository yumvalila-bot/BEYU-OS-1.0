/**
 * Tenant isolation for the research (054) and outreach (055) domains.
 *
 * The rls-coverage-matrix spec proves the new tables HAVE a policy. This spec
 * proves the policy actually refuses the three things that hurt:
 *   1. a non-owner role acting in tenant B reading tenant A's research and
 *      outreach rows (zero rows, not an error);
 *   2. tenant B inserting a child row that points at tenant A's parent
 *      (the tenant-parent FK trigger from migration 029/030);
 *   3. tenant B updating tenant A's protocol (RLS WITH CHECK).
 *
 * Run as a NON-OWNER role: as the table owner, RLS is bypassed and the test
 * would pass no matter how wrong the policy was.
 */
import { describe, it, expect, beforeAll, afterEach } from "@jest/globals";
import * as fs from "fs";
import * as path from "path";
import { PGlite } from "@electric-sql/pglite";
import { PGliteConnection } from "../identity/db-connection";

const MIG = path.resolve(__dirname, "..", "..", "..", "database", "migrations");

const TENANT_A = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
const TENANT_B = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";
const USER_A = "11111111-1111-4111-1111-111111111111";
const PROTOCOL_A = "cccccccc-cccc-4ccc-cccc-cccccccccccc";
const PROGRAMME_A = "dddddddd-dddd-4ddd-dddd-dddddddddddd";
const SESSION_A = "eeeeeeee-eeee-4eee-eeee-eeeeeeeeeeee";
const PARTICIPANT_A = "ffffffff-ffff-4fff-ffff-ffffffffffff";

describe("Research & outreach tenant isolation (non-owner role)", () => {
  let owner: PGliteConnection;

  beforeAll(async () => {
    const db = new PGlite();
    owner = new PGliteConnection(db);
    for (const f of fs
      .readdirSync(MIG)
      .filter((x) => x.endsWith(".up.sql"))
      .sort()) {
      await owner.exec(fs.readFileSync(path.join(MIG, f), "utf8"));
    }
    await owner.exec(`
      INSERT INTO beyu_identity.users (global_user_id, email, display_name, password_hash)
        VALUES ('${USER_A}','iso@beyu.health','Iso','x');
      INSERT INTO beyu_identity.tenants (tenant_id, tenant_code, name, country_code, entity_code)
        VALUES ('${TENANT_A}','ta','Tenant A','TZ','HOSP-1'),
               ('${TENANT_B}','tb','Tenant B','TZ','HOSP-2');
      INSERT INTO beyu_identity.tenant_memberships (global_user_id, tenant_id, role)
        VALUES ('${USER_A}','${TENANT_A}','researcher');

      DROP ROLE IF EXISTS rls_research;
      CREATE ROLE rls_research NOLOGIN;
      GRANT USAGE ON SCHEMA health, beyu_identity TO rls_research;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA health TO rls_research;
      GRANT SELECT ON beyu_identity.tenants, beyu_identity.users,
                      beyu_identity.tenant_memberships TO rls_research;
    `);
    // Tenant A's research + outreach rows, written as the owner.
    await owner.exec(`
      INSERT INTO health.research_protocols
        (protocol_id, tenant_id, protocol_no, title, design, status, created_by, correlation_id)
      VALUES ('${PROTOCOL_A}','${TENANT_A}','RSP-ISO01','Isolation protocol',
              'observational','draft','${USER_A}','iso');

      INSERT INTO health.research_participants
        (participant_id, tenant_id, participant_no, participant_code, protocol_id, status, created_by, correlation_id)
      VALUES ('${PARTICIPANT_A}','${TENANT_A}','PST-ISO01','S-ISO-1','${PROTOCOL_A}',
              'screened','${USER_A}','iso');

      INSERT INTO health.outreach_programmes
        (programme_id, tenant_id, programme_no, name, programme_type, status, created_by, correlation_id)
      VALUES ('${PROGRAMME_A}','${TENANT_A}','OTP-ISO01','Isolation programme',
              'screening','proposed','${USER_A}','iso');

      INSERT INTO health.outreach_sessions
        (session_id, tenant_id, session_no, programme_id, session_date, status, created_by, correlation_id)
      VALUES ('${SESSION_A}','${TENANT_A}','OTS-ISO01','${PROGRAMME_A}', current_date,
              'planned','${USER_A}','iso');
    `);
  });

  afterEach(async () => {
    try {
      await owner.exec("RESET ROLE");
    } catch {
      /* ignore */
    }
  });

  const asTenant = async (tenant: string) => {
    await owner.exec("SET ROLE rls_research");
    // session-scoped (is_local = false): each statement below is its own
    // transaction, so a transaction-local setting would be gone by the time the
    // assertion runs and every count would be zero for the wrong reason.
    await owner.exec(
      `SELECT set_config('app.tenant_id', '${tenant}', false),
              set_config('app.country_code', 'TZ', false),
              set_config('app.entity_code', 'HOSP-1', false)`,
    );
  };

  it("tenant A sees its own research and outreach rows", async () => {
    await asTenant(TENANT_A);
    const r = await owner.query<{ protocols: number; programmes: number }>(
      `SELECT (SELECT count(*)::int FROM health.research_protocols) AS protocols,
              (SELECT count(*)::int FROM health.outreach_programmes) AS programmes`,
    );
    expect(r[0].protocols).toBeGreaterThan(0);
    expect(r[0].programmes).toBeGreaterThan(0);
  });

  it("tenant B sees ZERO research or outreach rows", async () => {
    await asTenant(TENANT_B);
    const r = await owner.query<{
      protocols: number;
      participants: number;
      programmes: number;
      sessions: number;
    }>(
      `SELECT (SELECT count(*)::int FROM health.research_protocols) AS protocols,
              (SELECT count(*)::int FROM health.research_participants) AS participants,
              (SELECT count(*)::int FROM health.outreach_programmes) AS programmes,
              (SELECT count(*)::int FROM health.outreach_sessions) AS sessions`,
    );
    expect(r[0]).toEqual({
      protocols: 0,
      participants: 0,
      programmes: 0,
      sessions: 0,
    });
  });

  it("an empty tenant GUC fails closed", async () => {
    await asTenant("");
    const r = await owner.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM health.research_protocols`,
    );
    expect(r[0].n).toBe(0);
  });

  it("tenant B cannot insert a participant into tenant A's protocol", async () => {
    await asTenant(TENANT_B);
    await expect(
      owner.exec(
        `INSERT INTO health.research_participants
           (tenant_id, participant_no, participant_code, protocol_id, status)
         VALUES ('${TENANT_B}','PST-X','S-X','${PROTOCOL_A}','screened')`,
      ),
    ).rejects.toThrow(/tenant|policy|permission/i);
  });

  it("tenant B cannot insert a screening into tenant A's session", async () => {
    await asTenant(TENANT_B);
    await expect(
      owner.exec(
        `INSERT INTO health.outreach_screenings
           (tenant_id, screening_no, session_id, participant_ref, screening_type, consent_captured)
         VALUES ('${TENANT_B}','OSC-X','${SESSION_A}','P-X','visual acuity', true)`,
      ),
    ).rejects.toThrow(/tenant|policy|permission/i);
  });

  it("tenant B cannot update tenant A's protocol", async () => {
    await asTenant(TENANT_B);
    const updated = await owner.query<{ protocol_id: string }>(
      `UPDATE health.research_protocols
          SET title = 'hijacked'
        WHERE protocol_id = '${PROTOCOL_A}'
      RETURNING protocol_id`,
    );
    expect(updated.length).toBe(0);
  });
});
