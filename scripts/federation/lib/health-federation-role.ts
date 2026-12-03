/**
 * BEYU OS — Health federation reader role evidence (read-only helpers).
 *
 * Shared by the owner-run provisioning command and the independent verifier.
 * Nothing in this module prints a DSN, password, role secret or query result
 * containing an identity. It reports role attributes, memberships and
 * privilege booleans only.
 */
import type { Client } from "pg";
import { buildPgConnectionConfig } from "../../../src/db/tls";

export const HEALTH_FEDERATION_READER_ROLE = "beyu_health_federation_reader";
export const HEALTH_FEDERATION_READ_GROUP = "beyu_health_federation_read";
export const HEALTH_FEDERATION_READER_ACK = "PROVISION_HEALTH_FEDERATION_READER";

/** The only relations the 032 group may read. */
export const FEDERATION_READ_RELATIONS = [
  "beyu_identity.users",
  "beyu_identity.beyu_identity_links",
  "beyu_identity.tenants",
] as const;

export type ReaderRoleState = {
  exists: boolean;
  canLogin: boolean;
  hasPassword: boolean;
  super: boolean;
  createDb: boolean;
  createRole: boolean;
  replication: boolean;
  bypassRls: boolean;
  inherit: boolean;
  connectionLimit: number;
  memberships: Array<{ role: string; adminOption: boolean }>;
  directTableGrants: Array<{ schema: string; table: string; privilege: string }>;
  directRoutineGrants: string[];
  ownedObjects: number;
  clinicalSchemaUsage: boolean;
};

export type ReaderRoleVerdict = {
  ok: boolean;
  failures: string[];
  state: ReaderRoleState;
};

/** Read the role's complete privilege shape. Never reads the password hash. */
export async function readReaderRoleState(client: Client): Promise<ReaderRoleState> {
  const role = await client.query(
    `SELECT rolname,
            rolcanlogin,
            rolpassword IS NOT NULL AS has_password,
            rolsuper,
            rolcreatedb,
            rolcreaterole,
            rolreplication,
            rolbypassrls,
            rolinherit,
            rolconnlimit
       FROM pg_roles
      WHERE rolname = $1`,
    [HEALTH_FEDERATION_READER_ROLE],
  );
  if (role.rows.length === 0) {
    return {
      exists: false,
      canLogin: false,
      hasPassword: false,
      super: false,
      createDb: false,
      createRole: false,
      replication: false,
      bypassRls: false,
      inherit: false,
      connectionLimit: -1,
      memberships: [],
      directTableGrants: [],
      directRoutineGrants: [],
      ownedObjects: 0,
      clinicalSchemaUsage: false,
    };
  }
  const r = role.rows[0];

  const memberships = await client.query(
    `SELECT granted.rolname AS role, m.admin_option
       FROM pg_auth_members m
       JOIN pg_roles member ON member.oid = m.member
       JOIN pg_roles granted ON granted.oid = m.roleid
      WHERE member.rolname = $1
      ORDER BY granted.rolname`,
    [HEALTH_FEDERATION_READER_ROLE],
  );
  // Read the TABLE-level ACL directly. `information_schema.role_table_grants`
  // also reports column-only grants, which would make the intentionally
  // minimized 049 state look like a broad direct table grant. `aclexplode`
  // on the relation ACL distinguishes the two.
  const directTables = await client.query(
    `SELECT n.nspname AS table_schema, c.relname AS table_name,
            privilege.privilege_type
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       CROSS JOIN LATERAL aclexplode(
         COALESCE(c.relacl, acldefault('r', c.relowner))
       ) AS privilege
       JOIN pg_roles grantee ON grantee.oid = privilege.grantee
      WHERE grantee.rolname = $1
        AND n.nspname NOT IN ('pg_catalog', 'information_schema')
      ORDER BY 1, 2, 3`,
    [HEALTH_FEDERATION_READER_ROLE],
  );
  const directRoutines = await client.query(
    `SELECT DISTINCT n.nspname || '.' || p.proname AS routine
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
       CROSS JOIN LATERAL aclexplode(
         COALESCE(p.proacl, acldefault('f', p.proowner))
       ) AS privilege
       JOIN pg_roles grantee ON grantee.oid = privilege.grantee
      WHERE grantee.rolname = $1
        AND n.nspname NOT IN ('pg_catalog', 'information_schema')
      ORDER BY 1`,
    [HEALTH_FEDERATION_READER_ROLE],
  );
  const owned = await client.query(
    `SELECT count(*)::int AS n
       FROM pg_class c
       JOIN pg_roles owner ON owner.oid = c.relowner
      WHERE owner.rolname = $1`,
    [HEALTH_FEDERATION_READER_ROLE],
  );
  const clinical = await client.query(
    `SELECT has_schema_privilege($1, 'health', 'USAGE') AS allowed`,
    [HEALTH_FEDERATION_READER_ROLE],
  );

  return {
    exists: true,
    canLogin: r.rolcanlogin,
    hasPassword: r.has_password,
    super: r.rolsuper,
    createDb: r.rolcreatedb,
    createRole: r.rolcreaterole,
    replication: r.rolreplication,
    bypassRls: r.rolbypassrls,
    inherit: r.rolinherit,
    connectionLimit: Number(r.rolconnlimit),
    memberships: memberships.rows.map((m) => ({
      role: m.role,
      adminOption: m.admin_option,
    })),
    directTableGrants: directTables.rows.map((g) => ({
      schema: g.table_schema,
      table: g.table_name,
      privilege: g.privilege_type,
    })),
    directRoutineGrants: directRoutines.rows.map((g) => g.routine),
    ownedObjects: Number(owned.rows[0]?.n ?? 0),
    clinicalSchemaUsage: clinical.rows[0]?.allowed === true,
  };
}

/**
 * Fail-closed least-privilege assertion. Provisioning must converge to this
 * shape; the independent verifier must observe it before the root secret is
 * configured.
 */
export function assertReaderRoleLeastPrivilege(state: ReaderRoleState): ReaderRoleVerdict {
  const failures: string[] = [];
  if (!state.exists) failures.push("ROLE_MISSING (apply Health migration 048 first)");
  if (state.exists) {
    if (!state.canLogin) failures.push("LOGIN_REQUIRED");
    if (state.super) failures.push("SUPERUSER_FORBIDDEN");
    if (state.createDb) failures.push("CREATEDB_FORBIDDEN");
    if (state.createRole) failures.push("CREATEROLE_FORBIDDEN");
    if (state.replication) failures.push("REPLICATION_FORBIDDEN");
    if (state.bypassRls) failures.push("BYPASSRLS_FORBIDDEN");
    if (!state.inherit) failures.push("INHERIT_REQUIRED (the 032 group must be effective)");
    if (state.connectionLimit !== 5) failures.push("CONNECTION_LIMIT_MUST_BE_5");
    const unexpected = state.memberships.filter(
      (m) => m.role !== HEALTH_FEDERATION_READ_GROUP || m.adminOption,
    );
    if (unexpected.length > 0) failures.push("UNEXPECTED_ROLE_MEMBERSHIP");
    if (!state.memberships.some((m) => m.role === HEALTH_FEDERATION_READ_GROUP)) {
      failures.push("FEDERATION_READ_GROUP_NOT_GRANTED");
    }
    if (state.directTableGrants.length > 0) failures.push("DIRECT_TABLE_GRANTS_FORBIDDEN");
    if (state.directRoutineGrants.length > 0) failures.push("DIRECT_ROUTINE_GRANTS_FORBIDDEN");
    if (state.ownedObjects > 0) failures.push("ROLE_MUST_OWN_NO_OBJECTS");
    if (state.clinicalSchemaUsage) failures.push("CLINICAL_SCHEMA_USAGE_FORBIDDEN");
  }
  return { ok: failures.length === 0, failures, state };
}

/**
 * Connect as the actual reader DSN and prove the effective session shape.
 * Returns booleans only; never returns a row, identifier or secret.
 */
export async function verifyReaderConnection(
  dsn: string,
  probeBeyuUserId?: string,
): Promise<{ ok: boolean; failures: string[]; details: Record<string, unknown> }> {
  const failures: string[] = [];
  const cfg = buildPgConnectionConfig(dsn, "BEYU_HEALTH_DATABASE_URL");
  const { Client } = await import("pg");
  const client = new Client({
    connectionString: cfg.connectionString,
    ssl: cfg.ssl,
    application_name: "beyu-health-federation-reader-verifier",
    connectionTimeoutMillis: 10_000,
    statement_timeout: 5_000,
  });
  try {
    await client.connect();
    const identity = await client.query(
      `SELECT current_user AS current_user, session_user AS session_user`,
    );
    if (identity.rows[0]?.current_user !== HEALTH_FEDERATION_READER_ROLE) {
      failures.push("DSN_AUTHENTICATES_AS_WRONG_ROLE");
    }

    const privileges = await client.query(
      `SELECT
         has_column_privilege(current_user, 'beyu_identity.users', 'global_user_id', 'SELECT') AS users_global_id_select,
         has_column_privilege(current_user, 'beyu_identity.users', 'account_status', 'SELECT') AS users_status_select,
         has_column_privilege(current_user, 'beyu_identity.beyu_identity_links', 'beyu_user_id', 'SELECT') AS links_beyu_user_select,
         has_column_privilege(current_user, 'beyu_identity.beyu_identity_links', 'status', 'SELECT') AS links_status_select,
         has_column_privilege(current_user, 'beyu_identity.tenants', 'tenant_id', 'SELECT') AS tenants_select,
         has_column_privilege(current_user, 'beyu_identity.users', 'password_hash', 'SELECT') AS password_hash_select,
         has_column_privilege(current_user, 'beyu_identity.users', 'mfa_enrolled', 'SELECT') AS mfa_select,
         has_table_privilege(current_user, 'beyu_identity.users', 'INSERT') AS users_insert,
         has_table_privilege(current_user, 'beyu_identity.beyu_identity_links', 'INSERT') AS links_insert,
         has_table_privilege(current_user, 'beyu_identity.tenants', 'UPDATE') AS tenants_update,
         has_schema_privilege(current_user, 'health', 'USAGE') AS clinical_usage,
         has_function_privilege(current_user, 'beyu_identity.tenant_matches_boundary(uuid)', 'EXECUTE') AS boundary_execute`,
    );
    const p = privileges.rows[0];
    for (const [key, label] of [
      ["users_global_id_select", "USERS_GLOBAL_ID_SELECT_REQUIRED"],
      ["users_status_select", "USERS_STATUS_SELECT_REQUIRED"],
      ["links_beyu_user_select", "LINKS_BEYU_USER_SELECT_REQUIRED"],
      ["links_status_select", "LINKS_STATUS_SELECT_REQUIRED"],
      ["tenants_select", "TENANTS_SELECT_REQUIRED"],
      ["boundary_execute", "BOUNDARY_EXECUTE_REQUIRED"],
    ] as const) {
      if (p?.[key] !== true) failures.push(label);
    }
    for (const [key, label] of [
      ["password_hash_select", "PASSWORD_HASH_SELECT_FORBIDDEN"],
      ["mfa_select", "MFA_COLUMN_SELECT_FORBIDDEN"],
      ["users_insert", "USERS_INSERT_FORBIDDEN"],
      ["links_insert", "LINKS_INSERT_FORBIDDEN"],
      ["tenants_update", "TENANTS_UPDATE_FORBIDDEN"],
      ["clinical_usage", "CLINICAL_SCHEMA_USAGE_FORBIDDEN"],
    ] as const) {
      if (p?.[key] !== false) failures.push(label);
    }

    // The query the production gate actually executes must be legal for this
    // role. No row is returned to the caller and no identifier is printed.
    await client.query(
      `SELECT global_user_id, status, linked_at
         FROM beyu_identity.beyu_identity_links
        WHERE beyu_user_id = $1
          AND status = 'active'
        LIMIT 1`,
      [probeBeyuUserId ?? "USR_READER_PRIVILEGE_PROBE_NO_SUCH_IDENTITY"],
    );

    let probe: string | null = null;
    if (probeBeyuUserId) {
      const result = await client.query(
        `SELECT 1 AS present
           FROM beyu_identity.beyu_identity_links l
          WHERE l.beyu_user_id = $1
            AND l.status = 'active'
            AND EXISTS (
              SELECT 1 FROM beyu_identity.users u
               WHERE u.global_user_id = l.global_user_id
                 AND u.account_status = 'active'
            )
          LIMIT 1`,
        [probeBeyuUserId],
      );
      probe = result.rows.length === 1 ? "ACTIVE_LINK_PRESENT" : "NO_ACTIVE_LINK";
    }
    return {
      ok: failures.length === 0,
      failures,
      details: {
        currentUser: identity.rows[0]?.current_user ?? null,
        sessionUser: identity.rows[0]?.session_user ?? null,
        readProbe: "AUTHORIZED_QUERY_SUCCEEDED",
        activeLinkProbe: probe,
      },
    };
  } catch {
    // No driver message: it can include hosts, user names or DSN fragments.
    failures.push("READER_CONNECTION_OR_QUERY_FAILED");
    return { ok: false, failures, details: {} };
  } finally {
    await client.end().catch(() => undefined);
  }
}
