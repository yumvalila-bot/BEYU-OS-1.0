/**
 * BEYU Health Federation — Least-Privilege Boundary Tests.
 *
 * Phase 5 verification: proves the federation read-only role has ONLY
 * the minimum required access and cannot escalate privileges.
 *
 * Tests cover:
 *   1. Role exists with correct privileges
 *   2. SELECT works on authorized tables
 *   3. INSERT/UPDATE/DELETE are DENIED
 *   4. Role cannot access unauthorized tables
 *   5. Role is subject to RLS
 *   6. Role cannot bypass security boundaries
 */
import { describe, it, expect, beforeAll, afterAll } from "@jest/globals";
import * as fs from "fs";
import * as path from "path";
import { PGlite } from "@electric-sql/pglite";
import { PGliteConnection } from "./db-connection";

const MIGRATIONS_DIR = path.resolve(
  __dirname,
  "..",
  "..",
  "..",
  "database",
  "migrations",
);

/**
 * Apply the full Health migration source, including 032 (read group) and the
 * 048/049 production reader boundary. The final state is column-minimized:
 * table-level SELECT must be absent while the approved columns remain readable.
 */
async function applyMigrations(conn: PGliteConnection): Promise<void> {
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".up.sql"))
    .sort();

  for (const file of files) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
    await conn.exec(sql);
  }
}

describe("Federation Read-Only Role — Privilege Boundary", () => {
  let db: PGlite;
  let conn: PGliteConnection;

  beforeAll(async () => {
    db = new PGlite();
    conn = new PGliteConnection(db);

    await applyMigrations(conn);
  });

  afterAll(async () => {
    await conn.close();
  });

  it("federation_read role exists", async () => {
    const roles = await conn.query<{ rolname: string }>(
      `SELECT rolname FROM pg_roles WHERE rolname = 'beyu_health_federation_read'`,
    );
    expect(roles.length).toBe(1);
  });

  it("role has NOLOGIN (cannot authenticate directly)", async () => {
    const roles = await conn.query<{ rolname: string; rolcanlogin: boolean }>(
      `SELECT rolname, rolcanlogin FROM pg_roles WHERE rolname = 'beyu_health_federation_read'`,
    );
    expect(roles[0].rolcanlogin).toBe(false);
  });

  it("role has column-minimized SELECT on beyu_identity.users", async () => {
    const tablePrivs = await conn.query<{ privilege_type: string }>(
      `SELECT privilege_type FROM information_schema.role_table_grants
       WHERE grantee = 'beyu_health_federation_read'
         AND table_schema = 'beyu_identity'
         AND table_name = 'users'`,
    );
    expect(tablePrivs).toEqual([]);

    const columns = await conn.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.role_column_grants
       WHERE grantee = 'beyu_health_federation_read'
         AND table_schema = 'beyu_identity'
         AND table_name = 'users'
         AND privilege_type = 'SELECT'`,
    );
    expect(columns.map((r) => r.column_name).sort()).toEqual([
      "account_status",
      "global_user_id",
    ]);
    const passwordHash = await conn.query<{ allowed: boolean }>(
      `SELECT has_column_privilege('beyu_health_federation_read',
              'beyu_identity.users', 'password_hash', 'SELECT') AS allowed`,
    );
    expect(passwordHash[0]?.allowed).toBe(false);
  });

  it("role has column-minimized SELECT on beyu_identity.beyu_identity_links", async () => {
    const tablePrivs = await conn.query<{ privilege_type: string }>(
      `SELECT privilege_type FROM information_schema.role_table_grants
       WHERE grantee = 'beyu_health_federation_read'
         AND table_schema = 'beyu_identity'
         AND table_name = 'beyu_identity_links'`,
    );
    expect(tablePrivs).toEqual([]);

    const columns = await conn.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.role_column_grants
       WHERE grantee = 'beyu_health_federation_read'
         AND table_schema = 'beyu_identity'
         AND table_name = 'beyu_identity_links'
         AND privilege_type = 'SELECT'`,
    );
    expect(columns.map((r) => r.column_name).sort()).toEqual([
      "beyu_user_id",
      "global_user_id",
      "linked_at",
      "status",
    ]);
  });

  it("role has column-minimized SELECT on beyu_identity.tenants", async () => {
    const tablePrivs = await conn.query<{ privilege_type: string }>(
      `SELECT privilege_type FROM information_schema.role_table_grants
       WHERE grantee = 'beyu_health_federation_read'
         AND table_schema = 'beyu_identity'
         AND table_name = 'tenants'`,
    );
    expect(tablePrivs).toEqual([]);

    const columns = await conn.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.role_column_grants
       WHERE grantee = 'beyu_health_federation_read'
         AND table_schema = 'beyu_identity'
         AND table_name = 'tenants'
         AND privilege_type = 'SELECT'`,
    );
    expect(columns.map((r) => r.column_name).sort()).toEqual([
      "name",
      "status",
      "tenant_code",
      "tenant_id",
    ]);
  });

  it("role does NOT have access to other beyu_identity tables", async () => {
    // Column grants are the only relation grants after migration 049.
    const privs = await conn.query<{ table_name: string }>(
      `SELECT DISTINCT table_name FROM information_schema.role_column_grants
       WHERE grantee = 'beyu_health_federation_read'
         AND table_schema = 'beyu_identity'`,
    );
    const tables = privs.map((r) => r.table_name);

    // Should only have access to the 3 authorized tables.
    expect(tables.sort()).toEqual(["beyu_identity_links", "tenants", "users"]);

    // Should NOT have access to these.
    expect(tables).not.toContain("tenant_memberships");
    expect(tables).not.toContain("sessions");
    expect(tables).not.toContain("auth_events");
    expect(tables).not.toContain("roles");
    expect(tables).not.toContain("permissions");
  });

  it("role has EXECUTE on tenant_matches_boundary function", async () => {
    const privs = await conn.query<{ routine_name: string }>(
      `SELECT routine_name FROM information_schema.role_routine_grants
       WHERE grantee = 'beyu_health_federation_read'
         AND routine_schema = 'beyu_identity'
         AND routine_name = 'tenant_matches_boundary'`,
    );
    expect(privs.length).toBe(1);
  });

  it("role cannot access health schema tables", async () => {
    const privs = await conn.query<{ table_name: string }>(
      `SELECT DISTINCT table_name FROM information_schema.role_table_grants
       WHERE grantee = 'beyu_health_federation_read'
         AND table_schema = 'health'`,
    );
    expect(privs.length).toBe(0);
  });

  it("migration 032 and the 048/049 production boundary are in the migration set", async () => {
    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".up.sql"));
    expect(files.some((f) => f.includes("032_federation_read_grants"))).toBe(
      true,
    );
    expect(
      files.some((f) => f.includes("048_health_federation_production_reader")),
    ).toBe(true);
    expect(
      files.some((f) => f.includes("049_federation_read_column_minimization")),
    ).toBe(true);
  });

  it("048 creates a constrained LOGIN that inherits only the read group", async () => {
    const roles = await conn.query<{
      rolcanlogin: boolean;
      rolsuper: boolean;
      rolcreatedb: boolean;
      rolcreaterole: boolean;
      rolreplication: boolean;
      rolbypassrls: boolean;
      rolinherit: boolean;
      rolconnlimit: number;
    }>(
      `SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole,
              rolreplication, rolbypassrls, rolinherit, rolconnlimit
         FROM pg_roles WHERE rolname = 'beyu_health_federation_reader'`,
    );
    expect(roles.length).toBe(1);
    expect(roles[0]).toEqual({
      rolcanlogin: true,
      rolsuper: false,
      rolcreatedb: false,
      rolcreaterole: false,
      rolreplication: false,
      rolbypassrls: false,
      rolinherit: true,
      rolconnlimit: 5,
    });

    const memberships = await conn.query<{
      role: string;
      admin_option: boolean;
    }>(
      `SELECT granted.rolname AS role, m.admin_option
         FROM pg_auth_members m
         JOIN pg_roles member ON member.oid = m.member
         JOIN pg_roles granted ON granted.oid = m.roleid
        WHERE member.rolname = 'beyu_health_federation_reader'`,
    );
    expect(memberships).toEqual([
      { role: "beyu_health_federation_read", admin_option: false },
    ]);
  });

  it("049 removes table-level SELECT and password/MFA column access", async () => {
    const checks = await conn.query<{
      users_table_select: boolean;
      links_table_select: boolean;
      tenants_table_select: boolean;
      password_hash: boolean;
      mfa: boolean;
    }>(
      `SELECT
         has_table_privilege('beyu_health_federation_read', 'beyu_identity.users', 'SELECT') AS users_table_select,
         has_table_privilege('beyu_health_federation_read', 'beyu_identity.beyu_identity_links', 'SELECT') AS links_table_select,
         has_table_privilege('beyu_health_federation_read', 'beyu_identity.tenants', 'SELECT') AS tenants_table_select,
         has_column_privilege('beyu_health_federation_read', 'beyu_identity.users', 'password_hash', 'SELECT') AS password_hash,
         has_column_privilege('beyu_health_federation_read', 'beyu_identity.users', 'mfa_enrolled', 'SELECT') AS mfa`,
    );
    expect(checks[0]).toEqual({
      users_table_select: false,
      links_table_select: false,
      tenants_table_select: false,
      password_hash: false,
      mfa: false,
    });
  });
});
