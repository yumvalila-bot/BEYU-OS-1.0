#!/usr/bin/env tsx
/**
 * BEYU OS — owner-run production password/login convergence for the Health
 * federation reader (Health migration 048 creates the role; this sets the
 * secret). It is the ONLY supported way to activate BEYU_HEALTH_DATABASE_URL.
 *
 * It never prints the password or a DSN. It does not touch the root registry,
 * Health runtime, migration-owner role, any identity link, or any clinical
 * table. It refuses to run without an explicit acknowledgement.
 *
 * USAGE (owner-run, after Health migration 048, against the HEALTH database):
 *   BEYU_HEALTH_ADMIN_DATABASE_URL=<health migration-owner DSN> \
 *   BEYU_HEALTH_FEDERATION_READER_PASSWORD=<generated >=32-char secret> \
 *   BEYU_HEALTH_FEDERATION_READER_ACK=PROVISION_HEALTH_FEDERATION_READER \
 *   npm run db:provision-health-federation-reader
 *
 * Optional independent read-back through the exact production DSN:
 *   BEYU_HEALTH_DATABASE_URL='<reader pooler DSN>' ... --probe-user-id USR_...
 *
 * Read-only plan (same owner DSN; no password required):
 *   npm run db:plan-health-federation-reader
 *
 * Contained rollback (NOLOGIN + revoke group, role and audit history retained):
 *   BEYU_HEALTH_FEDERATION_READER_ACK=... BEYU_HEALTH_REVOKE_REASON='INC-...' \
 *     npm run db:revoke-health-federation-reader
 */
import "dotenv/config";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { buildPgConnectionConfig } from "../../src/db/tls";
import {
  HEALTH_FEDERATION_READER_ACK,
  HEALTH_FEDERATION_READER_ROLE,
  HEALTH_FEDERATION_READ_GROUP,
  assertReaderRoleLeastPrivilege,
  readReaderRoleState,
  verifyReaderConnection,
} from "./lib/health-federation-role";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

function sanitizedFailure(error: unknown): string {
  // Keep only explicitly safe, pre-written failure messages and SQLSTATE-like
  // codes. A driver error may contain a host, username or DSN fragment.
  const message = error instanceof Error ? error.message : "";
  if (
    message.startsWith("Health migration 048 has not been applied:") ||
    message.startsWith("Reader role failed independent read-back:") ||
    message.startsWith("Reader DSN failed independent read-back:") ||
    message.startsWith("The admin connection must not authenticate as ") ||
    /^[A-Z0-9_]{3,80}$/.test(message)
  ) {
    return message;
  }
  const code = (error as { code?: unknown })?.code;
  return typeof code === "string" && /^[A-Z0-9_]+$/.test(code)
    ? code
    : "PROVISIONING_FAILED";
}

export async function planHealthFederationReader(env: NodeJS.ProcessEnv): Promise<{
  role: string;
  migrationApplied: boolean;
  roleState: unknown;
  intended: Record<string, unknown>;
  wouldChange: string[];
}> {
  const adminDsn = env.BEYU_HEALTH_ADMIN_DATABASE_URL;
  if (!adminDsn) throw new Error("BEYU_HEALTH_ADMIN_DATABASE_URL is required (migration-owner DSN).");
  const admin = buildPgConnectionConfig(adminDsn, "BEYU_HEALTH_ADMIN_DATABASE_URL");
  const client = new Client({
    connectionString: admin.connectionString,
    ssl: admin.ssl,
    application_name: "beyu-health-federation-planner",
    connectionTimeoutMillis: 10_000,
    statement_timeout: 5_000,
  });
  await client.connect();
  try {
    const state = await readReaderRoleState(client);
    const wouldChange: string[] = [];
    if (!state.exists) wouldChange.push("APPLY_HEALTH_MIGRATION_048_FIRST");
    else {
      if (!state.canLogin) wouldChange.push("ENABLE_LOGIN");
      if (state.super || state.createDb || state.createRole || state.replication || state.bypassRls) {
        wouldChange.push("REMOVE_ELEVATED_ATTRIBUTES");
      }
      if (!state.inherit) wouldChange.push("ENABLE_INHERIT_FOR_READ_GROUP");
      if (state.connectionLimit !== 5) wouldChange.push("SET_CONNECTION_LIMIT_5");
      if (!state.memberships.some((m) => m.role === HEALTH_FEDERATION_READ_GROUP && !m.adminOption)) {
        wouldChange.push("GRANT_READ_GROUP_WITHOUT_ADMIN_OPTION");
      }
      if (state.memberships.some((m) => m.role !== HEALTH_FEDERATION_READ_GROUP)) {
        wouldChange.push("REVOKE_UNEXPECTED_MEMBERSHIPS");
      }
      if (state.directTableGrants.length || state.directRoutineGrants.length || state.ownedObjects > 0) {
        wouldChange.push("REMOVE_DIRECT_GRANTS_AND_OWNERSHIP (manual review required)");
      }
      if (!state.hasPassword) wouldChange.push("SET_GENERATED_PASSWORD_FROM_SECRET_MANAGER");
    }
    return {
      role: HEALTH_FEDERATION_READER_ROLE,
      migrationApplied: state.exists,
      roleState: state,
      intended: {
        login: true,
        super: false,
        createDb: false,
        createRole: false,
        replication: false,
        bypassRls: false,
        inherit: true,
        connectionLimit: 5,
        membership: HEALTH_FEDERATION_READ_GROUP,
        directGrants: "NONE",
        ownership: "NONE",
        clinicalSchemaUsage: false,
      },
      wouldChange,
    };
  } finally {
    await client.end().catch(() => undefined);
  }
}

export async function revokeHealthFederationReader(env: NodeJS.ProcessEnv): Promise<{
  role: string;
  loginDisabled: true;
  membershipRevoked: true;
  roleRetainedForAudit: true;
  reason: string;
}> {
  const adminDsn = env.BEYU_HEALTH_ADMIN_DATABASE_URL;
  if (!adminDsn) throw new Error("BEYU_HEALTH_ADMIN_DATABASE_URL is required (migration-owner DSN).");
  if (env.BEYU_HEALTH_FEDERATION_READER_ACK !== HEALTH_FEDERATION_READER_ACK) {
    throw new Error(`Set BEYU_HEALTH_FEDERATION_READER_ACK=${HEALTH_FEDERATION_READER_ACK} after reading the rollback runbook.`);
  }
  const reason = env.BEYU_HEALTH_REVOKE_REASON ?? "";
  if (reason.length < 8 || reason.length > 200 || /[\r\n]/.test(reason)) {
    throw new Error("BEYU_HEALTH_REVOKE_REASON must be 8..200 printable characters.");
  }
  const admin = buildPgConnectionConfig(adminDsn, "BEYU_HEALTH_ADMIN_DATABASE_URL");
  const client = new Client({
    connectionString: admin.connectionString,
    ssl: admin.ssl,
    application_name: "beyu-health-federation-revoker",
    connectionTimeoutMillis: 10_000,
    statement_timeout: 10_000,
  });
  await client.connect();
  try {
    const actor = await client.query("SELECT current_user AS role, session_user AS session_role");
    if (
      actor.rows[0]?.role === HEALTH_FEDERATION_READER_ROLE ||
      actor.rows[0]?.session_role === HEALTH_FEDERATION_READER_ROLE
    ) {
      throw new Error("The admin connection must not authenticate as the federation reader.");
    }
    const before = await readReaderRoleState(client);
    if (!before.exists) throw new Error("HEALTH_FEDERATION_READER_ROLE_MISSING");
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('BEYU_HEALTH_FEDERATION_READER'))");
    await client.query(`REVOKE ${HEALTH_FEDERATION_READ_GROUP} FROM ${HEALTH_FEDERATION_READER_ROLE}`);
    await client.query(
      `ALTER ROLE ${HEALTH_FEDERATION_READER_ROLE} WITH NOLOGIN CONNECTION LIMIT 0`,
    );
    await client.query(
      `COMMENT ON ROLE ${HEALTH_FEDERATION_READER_ROLE} IS 'DISABLED by governed rollback. Production federation read access is revoked; rotate/remove the provisioned secret under change control.'`,
    );
    await client.query("COMMIT");
    return {
      role: HEALTH_FEDERATION_READER_ROLE,
      loginDisabled: true,
      membershipRevoked: true,
      roleRetainedForAudit: true,
      reason,
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw new Error(sanitizedFailure(error));
  } finally {
    await client.end().catch(() => undefined);
  }
}

export async function provisionHealthFederationReader(env: NodeJS.ProcessEnv): Promise<{
  role: string;
  passwordSet: true;
  roleState: unknown;
  readerConnection: unknown;
}> {
  const adminDsn = env.BEYU_HEALTH_ADMIN_DATABASE_URL;
  const password = env.BEYU_HEALTH_FEDERATION_READER_PASSWORD;
  if (!adminDsn) throw new Error("BEYU_HEALTH_ADMIN_DATABASE_URL is required (migration-owner DSN).");
  if (!password) throw new Error("BEYU_HEALTH_FEDERATION_READER_PASSWORD is required.");
  if (env.BEYU_HEALTH_FEDERATION_READER_ACK !== HEALTH_FEDERATION_READER_ACK) {
    throw new Error(`Set BEYU_HEALTH_FEDERATION_READER_ACK=${HEALTH_FEDERATION_READER_ACK} after reading the DB-role runbook.`);
  }
  if (password.length < 32 || password.length > 256 || password.includes("\u0000")) {
    throw new Error("BEYU_HEALTH_FEDERATION_READER_PASSWORD must be 32..256 characters and contain no NUL.");
  }
  if (password === HEALTH_FEDERATION_READER_ROLE) {
    throw new Error("BEYU_HEALTH_FEDERATION_READER_PASSWORD must not equal the role name.");
  }

  const admin = buildPgConnectionConfig(adminDsn, "BEYU_HEALTH_ADMIN_DATABASE_URL");
  const client = new Client({
    connectionString: admin.connectionString,
    ssl: admin.ssl,
    application_name: "beyu-health-federation-provisioner",
    connectionTimeoutMillis: 10_000,
    statement_timeout: 10_000,
  });
  await client.connect();
  try {
    const actor = await client.query("SELECT current_user AS role, session_user AS session_role");
    if (
      actor.rows[0]?.role === HEALTH_FEDERATION_READER_ROLE ||
      actor.rows[0]?.session_role === HEALTH_FEDERATION_READER_ROLE
    ) {
      throw new Error(
        `The admin connection must not authenticate as ${HEALTH_FEDERATION_READER_ROLE}; use the separate Health migration-owner DSN.`,
      );
    }
    const before = await readReaderRoleState(client);
    if (!before.exists) {
      throw new Error("Health migration 048 has not been applied: federation reader role is missing.");
    }

    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('BEYU_HEALTH_FEDERATION_READER'))");

    // Escape as a SQL literal via the driver; the value is never logged.
    const literal = client.escapeLiteral(password);
    await client.query(
      `ALTER ROLE ${HEALTH_FEDERATION_READER_ROLE} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 5 PASSWORD ${literal}`,
    );

    // Converge membership: revoke every unexpected/direct membership first,
    // then re-grant the one approved read-only group without admin option.
    for (const membership of before.memberships) {
      if (membership.role !== HEALTH_FEDERATION_READ_GROUP) {
        const quoted = (await client.query("SELECT quote_ident($1) AS ident", [membership.role])).rows[0].ident;
        await client.query(`REVOKE ${quoted} FROM ${HEALTH_FEDERATION_READER_ROLE}`);
      }
    }
    await client.query(`REVOKE ${HEALTH_FEDERATION_READ_GROUP} FROM ${HEALTH_FEDERATION_READER_ROLE}`);
    await client.query(`GRANT ${HEALTH_FEDERATION_READ_GROUP} TO ${HEALTH_FEDERATION_READER_ROLE}`);
    await client.query("COMMIT");

    const state = assertReaderRoleLeastPrivilege(await readReaderRoleState(client));
    if (!state.ok || !state.state.hasPassword) {
      throw new Error(`Reader role failed independent read-back: ${state.failures.join(", ") || "PASSWORD_NOT_SET"}`);
    }

    let readerConnection: unknown = "NOT_REQUESTED (set BEYU_HEALTH_DATABASE_URL for read-back)";
    const readerDsn = env.BEYU_HEALTH_DATABASE_URL;
    if (readerDsn) {
      const verified = await verifyReaderConnection(readerDsn, arg("probe-user-id"));
      if (!verified.ok) {
        throw new Error(`Reader DSN failed independent read-back: ${verified.failures.join(", ")}`);
      }
      readerConnection = verified;
    }
    return {
      role: HEALTH_FEDERATION_READER_ROLE,
      passwordSet: true,
      roleState: state.state,
      readerConnection,
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw new Error(sanitizedFailure(error));
  }
  finally {
    await client.end().catch(() => undefined);
  }
}

async function main(): Promise<void> {
  if (process.argv.includes("--plan")) {
    const plan = await planHealthFederationReader(process.env);
    console.log(JSON.stringify({ ok: true, dryRun: true, ...plan }, null, 2));
    return;
  }
  if (process.argv.includes("--revoke")) {
    const revoked = await revokeHealthFederationReader(process.env);
    console.log(JSON.stringify({ ok: true, ...revoked }, null, 2));
    return;
  }
  const result = await provisionHealthFederationReader(process.env);
  console.log(JSON.stringify({ ok: true, ...result }, null, 2));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(String(error instanceof Error ? error.message : error));
    process.exit(1);
  });
}
