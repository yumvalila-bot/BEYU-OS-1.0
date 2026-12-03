#!/usr/bin/env tsx
/**
 * BEYU OS — independent, read-only verification of the Health federation
 * reader role and (optionally) the exact BEYU_HEALTH_DATABASE_URL secret.
 *
 * This is the read-back half of the DB-role/secret runbooks. It never changes
 * a role, a password, a row, or a registry entry. It can be run after
 * provisioning, after a deployment, and during an incident.
 *
 * USAGE:
 *   BEYU_HEALTH_ADMIN_DATABASE_URL='<health migration-owner DSN>' \
 *     npm run db:verify-health-federation-reader
 *
 *   # additionally connect through the production secret, read-only:
 *   BEYU_HEALTH_DATABASE_URL='<reader DSN>' \
 *     npm run db:verify-health-federation-reader -- --probe-user-id USR_...
 */
import "dotenv/config";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { buildPgConnectionConfig } from "../../src/db/tls";
import {
  HEALTH_FEDERATION_READER_ROLE,
  assertReaderRoleLeastPrivilege,
  readReaderRoleState,
  verifyReaderConnection,
} from "./lib/health-federation-role";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

export async function verifyHealthFederationReader(env: NodeJS.ProcessEnv): Promise<{
  ok: boolean;
  failures: string[];
  role: unknown;
  readerConnection: unknown;
}> {
  const failures: string[] = [];
  let role: unknown = null;
  const adminDsn = env.BEYU_HEALTH_ADMIN_DATABASE_URL;
  if (!adminDsn) {
    failures.push("BEYU_HEALTH_ADMIN_DATABASE_URL_REQUIRED");
  } else {
    const admin = buildPgConnectionConfig(adminDsn, "BEYU_HEALTH_ADMIN_DATABASE_URL");
    const client = new Client({
      connectionString: admin.connectionString,
      ssl: admin.ssl,
      application_name: "beyu-health-federation-verifier",
      connectionTimeoutMillis: 10_000,
      statement_timeout: 5_000,
    });
    try {
      await client.connect();
      const state = assertReaderRoleLeastPrivilege(await readReaderRoleState(client));
      if (!state.ok) failures.push(...state.failures);
      if (!state.state.hasPassword) failures.push("PASSWORD_NOT_PROVISIONED");
      role = state.state;
    } catch {
      failures.push("ADMIN_READ_BACK_FAILED");
    } finally {
      await client.end().catch(() => undefined);
    }
  }

  let readerConnection: unknown = "NOT_REQUESTED (set BEYU_HEALTH_DATABASE_URL for read-back)";
  if (env.BEYU_HEALTH_DATABASE_URL) {
    const verified = await verifyReaderConnection(
      env.BEYU_HEALTH_DATABASE_URL,
      arg("probe-user-id"),
    );
    if (!verified.ok) failures.push(...verified.failures);
    readerConnection = verified;
  } else {
    failures.push("BEYU_HEALTH_DATABASE_URL_NOT_PROVIDED_FOR_INDEPENDENT_READ_BACK");
  }

  return {
    ok: failures.length === 0,
    failures,
    role,
    readerConnection,
  };
}

async function main(): Promise<void> {
  const result = await verifyHealthFederationReader(process.env);
  console.log(JSON.stringify({ ...result, role: HEALTH_FEDERATION_READER_ROLE }, null, 2));
  if (!result.ok) process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(() => {
    console.error("VERIFICATION_FAILED");
    process.exit(1);
  });
}
