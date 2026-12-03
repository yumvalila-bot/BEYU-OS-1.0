#!/usr/bin/env tsx
/**
 * BEYU OS — governed BEYU-to-HEALTH identity-link activation/revocation.
 *
 * WHY A DEDICATED COMMAND, NOT AD-HOC SQL
 *   The root control plane's federation reader is deliberately read-only and
 *   the Health runtime is fenced from standalone identity authority. The one
 *   write that activates a federation link is therefore an owner-run,
 *   audited operation against the HEALTH database, after the canonical BEYU
 *   GlobalUserID has been proven against the root control plane.
 *
 * It uses the EXISTING `beyu_identity.beyu_identity_links` contract (Health
 * migrations 002/031) — no second identity system, no new endpoint family and
 * no session/MFA/authorization change. It never creates a Health user, tenant
 * membership, role, permission, credential, session, or canonical BEYU user.
 *
 * PREREQUISITES
 *   - root admin/migration DSN (canonical reads) — never the root runtime DSN;
 *   - Health admin/migration-owner DSN (the one write) — never the Health
 *     runtime or federation-reader DSN;
 *   - the Health user and ACTIVE membership must already exist, and the Health
 *     tenant's canonical `beyu_tenant_id` must equal the canonical user's
 *     active primary tenant;
 *   - `--linked-by` must be an ACTIVE canonical PLATFORM_ADMIN;
 *   - `--approval-ref` records the human change/approval reference.
 *
 * IDEMPOTENT / FAIL-CLOSED
 *   Same active pair → no change. A different pairing on either side → hard
 *   conflict. Reactivation of a revoked/expired pair requires `--reactivate`.
 *   Revocation preserves the row and its audit trail.
 *
 * USAGE
 *   BEYU_ADMIN_DATABASE_URL='<root admin DSN>' \
 *   BEYU_HEALTH_ADMIN_DATABASE_URL='<health migration-owner DSN>' \
 *   BEYU_HEALTH_IDENTITY_LINK_ACK=ACTIVATE_HEALTH_IDENTITY_LINK \
 *   BEYU_HEALTH_DATABASE_URL='<reader DSN>' \
 *   npm run identity:health-link -- \
 *     --beyu-user-id USR_... --health-user-id <uuid> \
 *     --health-tenant-id <uuid> --linked-by USR_... \
 *     --approval-ref CHG-2026-...
 *
 * Add `--revoke --reason "..."` to revoke; add `--reactivate` only after an
 * approved re-activation decision.
 */
import "dotenv/config";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { buildPgConnectionConfig } from "../../src/db/tls";
import { verifyReaderConnection } from "./lib/health-federation-role";

export const HEALTH_IDENTITY_LINK_ACK = "ACTIVATE_HEALTH_IDENTITY_LINK";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const USR = /^USR_[A-Za-z0-9_]+$/;

type Args = {
  beyuUserId: string;
  healthUserId: string;
  healthTenantId: string;
  linkedBy: string;
  approvalRef: string;
  reason: string;
  revoke: boolean;
  reactivate: boolean;
};

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

export function parseArgs(argv: string[] = process.argv):
  | { ok: true; value: Args }
  | { ok: false; error: string } {
  const get = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i > -1 ? argv[i + 1] : undefined;
  };
  const beyuUserId = get("beyu-user-id") ?? "";
  const healthUserId = get("health-user-id") ?? "";
  const healthTenantId = get("health-tenant-id") ?? "";
  const linkedBy = get("linked-by") ?? "";
  const approvalRef = get("approval-ref") ?? "";
  const reason = get("reason") ?? "governed identity-link activation";
  const revoke = argv.includes("--revoke");
  const reactivate = argv.includes("--reactivate");

  if (!USR.test(beyuUserId)) return { ok: false, error: "BEYU_USER_ID_MUST_BE_CANONICAL_USR_ID" };
  if (!UUID.test(healthUserId)) return { ok: false, error: "HEALTH_USER_ID_MUST_BE_UUID" };
  if (!UUID.test(healthTenantId)) return { ok: false, error: "HEALTH_TENANT_ID_MUST_BE_UUID" };
  if (!USR.test(linkedBy)) return { ok: false, error: "LINKED_BY_MUST_BE_CANONICAL_USR_ID" };
  if (approvalRef.length < 8 || approvalRef.length > 160 || /[\r\n]/.test(approvalRef)) {
    return { ok: false, error: "APPROVAL_REF_REQUIRED_8_TO_160_PRINTABLE_CHARS" };
  }
  if (reason.length > 300 || /[\r\n]/.test(reason)) {
    return { ok: false, error: "REASON_TOO_LONG_OR_MULTILINE" };
  }
  if (revoke && reactivate) return { ok: false, error: "REVOKE_AND_REACTIVATE_ARE_MUTUALLY_EXCLUSIVE" };
  return {
    ok: true,
    value: { beyuUserId, healthUserId, healthTenantId, linkedBy, approvalRef, reason, revoke, reactivate },
  };
}

type CanonicalIdentity = {
  id: string;
  status: string;
  party_status: string;
  primary_tenant_id: string;
  tenant_status: string;
};

type HealthSubject = {
  global_user_id: string;
  account_status: string;
  tenant_id: string;
  tenant_status: string;
  beyu_tenant_id: string | null;
  membership_status: string;
  country_code: string | null;
  entity_code: string | null;
};

async function assertCanonicalAdmin(client: Client, userId: string): Promise<void> {
  const result = await client.query(
    `SELECT 1
       FROM users u
       JOIN parties p ON p.id = u.party_id
      WHERE u.id = $1
        AND u.status = 'ACTIVE'
        AND p.status = 'ACTIVE'
        AND EXISTS (
          SELECT 1
            FROM role_assignments ra
            JOIN roles r ON r.id = ra.role_id
           WHERE ra.user_id = u.id
             AND r.code = 'PLATFORM_ADMIN'
             AND ra.effective_from <= CURRENT_DATE
             AND (ra.effective_to IS NULL OR ra.effective_to >= CURRENT_DATE)
        )
      LIMIT 1`,
    [userId],
  );
  if (result.rows.length !== 1) throw new Error("LINKED_BY_MUST_BE_ACTIVE_CANONICAL_PLATFORM_ADMIN");
}

async function readCanonical(client: Client, userId: string): Promise<CanonicalIdentity> {
  const result = await client.query(
    `SELECT u.id, u.status, p.status AS party_status,
            u.primary_tenant_id, t.status AS tenant_status
       FROM users u
       JOIN parties p ON p.id = u.party_id
       JOIN tenants t ON t.id = u.primary_tenant_id
      WHERE u.id = $1
      LIMIT 1`,
    [userId],
  );
  const row = result.rows[0] as CanonicalIdentity | undefined;
  if (!row) throw new Error("CANONICAL_BEYU_USER_NOT_FOUND");
  if (row.status !== "ACTIVE" || row.party_status !== "ACTIVE" || row.tenant_status !== "ACTIVE") {
    throw new Error("CANONICAL_BEYU_USER_NOT_ACTIVE");
  }
  return row;
}

async function readHealthSubject(
  client: Client,
  healthUserId: string,
  healthTenantId: string,
): Promise<HealthSubject> {
  const result = await client.query(
    `SELECT u.global_user_id, u.account_status,
            m.tenant_id, t.status AS tenant_status, t.beyu_tenant_id,
            m.status AS membership_status,
            t.country_code, t.entity_code
       FROM beyu_identity.users u
       JOIN beyu_identity.tenant_memberships m ON m.global_user_id = u.global_user_id
       JOIN beyu_identity.tenants t ON t.tenant_id = m.tenant_id
      WHERE u.global_user_id = $1::uuid
        AND m.tenant_id = $2::uuid
      LIMIT 1`,
    [healthUserId, healthTenantId],
  );
  const row = result.rows[0] as HealthSubject | undefined;
  if (!row) throw new Error("HEALTH_USER_OR_MEMBERSHIP_NOT_FOUND");
  if (row.account_status !== "active") throw new Error("HEALTH_USER_NOT_ACTIVE");
  if (row.tenant_status !== "active") throw new Error("HEALTH_TENANT_NOT_ACTIVE");
  if (row.membership_status !== "active") throw new Error("HEALTH_MEMBERSHIP_NOT_ACTIVE");
  if (!row.beyu_tenant_id) throw new Error("HEALTH_TENANT_NOT_BOUND_TO_CANONICAL_TENANT");
  return row;
}

async function audit(
  client: Client,
  input: {
    tenantId: string;
    entityCode: string | null;
    countryCode: string | null;
    operation: string;
    healthUserId: string;
    actorHealthUserId: string;
    beyuUserId: string;
    linkedBy: string;
    approvalRef: string;
    reason: string;
    before: unknown;
    after: unknown;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO health.audit_log (
       tenant_id, entity_code, country_code, actor_global_user_id,
       correlation_id, operation, resource_type, resource_id,
       before_snapshot, after_snapshot, metadata, source_service,
       auth_decision, result_status, data_classification
     ) VALUES (
       $1::uuid, $2, $3, $4::uuid, $5, $6, 'BEYU_IDENTITY_LINK', $7,
       $8::jsonb, $9::jsonb, $10::jsonb, 'governed-identity-link',
       'allowed', 'ok', 'identity'
     )`,
    [
      input.tenantId,
      input.entityCode,
      input.countryCode,
      input.actorHealthUserId,
      input.approvalRef,
      input.operation,
      input.healthUserId,
      JSON.stringify(input.before),
      JSON.stringify(input.after),
      JSON.stringify({
        canonicalBeyuUserId: input.beyuUserId,
        linkedBy: input.linkedBy,
        approvalRef: input.approvalRef,
        reason: input.reason,
      }),
    ],
  );
}

export type IdentityLinkResult = {
  ok: true;
  mode: "activated" | "already-active" | "reactivated" | "revoked";
  beyuUserId: string;
  healthUserId: string;
  healthTenantId: string;
  linkedBy: string;
  approvalRef: string;
  independentReader?: unknown;
};

export async function activateHealthIdentityLink(
  env: NodeJS.ProcessEnv,
  args: Args,
): Promise<IdentityLinkResult> {
  if (env.BEYU_HEALTH_IDENTITY_LINK_ACK !== HEALTH_IDENTITY_LINK_ACK) {
    throw new Error(`Set BEYU_HEALTH_IDENTITY_LINK_ACK=${HEALTH_IDENTITY_LINK_ACK} after reading the identity-activation runbook.`);
  }
  const rootDsn = env.BEYU_ADMIN_DATABASE_URL;
  const healthDsn = env.BEYU_HEALTH_ADMIN_DATABASE_URL;
  if (!rootDsn) throw new Error("BEYU_ADMIN_DATABASE_URL is required (root canonical read DSN).");
  if (!healthDsn) throw new Error("BEYU_HEALTH_ADMIN_DATABASE_URL is required (Health migration-owner DSN).");

  const rootCfg = buildPgConnectionConfig(rootDsn, "BEYU_ADMIN_DATABASE_URL");
  const healthCfg = buildPgConnectionConfig(healthDsn, "BEYU_HEALTH_ADMIN_DATABASE_URL");
  const root = new Client({
    connectionString: rootCfg.connectionString,
    ssl: rootCfg.ssl,
    application_name: "beyu-health-link-canonical-verifier",
    connectionTimeoutMillis: 10_000,
    statement_timeout: 10_000,
  });
  const health = new Client({
    connectionString: healthCfg.connectionString,
    ssl: healthCfg.ssl,
    application_name: "beyu-health-link-governed-writer",
    connectionTimeoutMillis: 10_000,
    statement_timeout: 10_000,
  });

  await root.connect();
  await health.connect();
  try {
    const healthActor = await health.query("SELECT current_user AS role");
    if (["beyu_health_federation_reader", "beyu_health_runtime"].includes(healthActor.rows[0]?.role)) {
      throw new Error("HEALTH_LINK_WRITE_MUST_USE_THE_SEPARATE_MIGRATION_OWNER_DSN");
    }

    await assertCanonicalAdmin(root, args.linkedBy);
    const canonical = await readCanonical(root, args.beyuUserId);
    const subject = await readHealthSubject(health, args.healthUserId, args.healthTenantId);
    if (subject.beyu_tenant_id !== canonical.primary_tenant_id) {
      throw new Error("CANONICAL_TENANT_BOUNDARY_MISMATCH");
    }

    await health.query("BEGIN");
    await health.query(
      "SELECT pg_advisory_xact_lock(hashtext('BEYU_HEALTH_IDENTITY_LINK'), hashtext($1))",
      [`${args.beyuUserId}:${args.healthUserId}`],
    );
    const existing = await health.query(
      `SELECT global_user_id, beyu_user_id, status, source, linked_by, linked_at
         FROM beyu_identity.beyu_identity_links
        WHERE global_user_id = $1::uuid OR beyu_user_id = $2
        FOR UPDATE`,
      [args.healthUserId, args.beyuUserId],
    );
    const rows = existing.rows as Array<{
      global_user_id: string;
      beyu_user_id: string;
      status: string;
      source: string;
      linked_by: string;
      linked_at: Date;
    }>;
    const samePair = rows.find(
      (r) => r.global_user_id === args.healthUserId && r.beyu_user_id === args.beyuUserId,
    );
    const conflicting = rows.find(
      (r) => !(r.global_user_id === args.healthUserId && r.beyu_user_id === args.beyuUserId),
    );
    if (conflicting) {
      throw new Error("IDENTITY_LINK_PAIRING_CONFLICT");
    }

    let mode: IdentityLinkResult["mode"];
    if (args.revoke) {
      if (!samePair || samePair.status !== "active") {
        throw new Error("ACTIVE_IDENTITY_LINK_NOT_FOUND_FOR_REVOCATION");
      }
      await health.query(
        `UPDATE beyu_identity.beyu_identity_links
            SET status = 'revoked', revoked_at = now(), revoked_by = $2
          WHERE global_user_id = $1::uuid`,
        [args.healthUserId, args.linkedBy],
      );
      await audit(health, {
        tenantId: args.healthTenantId,
        entityCode: subject.entity_code,
        countryCode: subject.country_code,
        operation: "identity_link.revoked",
        healthUserId: args.healthUserId,
        actorHealthUserId: args.healthUserId,
        beyuUserId: args.beyuUserId,
        linkedBy: args.linkedBy,
        approvalRef: args.approvalRef,
        reason: args.reason,
        before: { status: samePair.status, source: samePair.source, linkedBy: samePair.linked_by },
        after: { status: "revoked", revokedBy: args.linkedBy },
      });
      mode = "revoked";
    } else if (samePair?.status === "active") {
      mode = "already-active";
      await health.query("ROLLBACK");
      return {
        ok: true,
        mode,
        beyuUserId: args.beyuUserId,
        healthUserId: args.healthUserId,
        healthTenantId: args.healthTenantId,
        linkedBy: args.linkedBy,
        approvalRef: args.approvalRef,
      };
    } else if (samePair) {
      if (!args.reactivate) throw new Error("IDENTITY_LINK_REACTIVATION_REQUIRES_EXPLICIT_FLAG");
      await health.query(
        `UPDATE beyu_identity.beyu_identity_links
            SET status = 'active', linked_by = $2, linked_at = now(),
                source = 'governed-activation', revoked_at = NULL, revoked_by = NULL
          WHERE global_user_id = $1::uuid`,
        [args.healthUserId, args.linkedBy],
      );
      await audit(health, {
        tenantId: args.healthTenantId,
        entityCode: subject.entity_code,
        countryCode: subject.country_code,
        operation: "identity_link.reactivated",
        healthUserId: args.healthUserId,
        actorHealthUserId: args.healthUserId,
        beyuUserId: args.beyuUserId,
        linkedBy: args.linkedBy,
        approvalRef: args.approvalRef,
        reason: args.reason,
        before: { status: samePair.status, source: samePair.source, linkedBy: samePair.linked_by },
        after: { status: "active", linkedBy: args.linkedBy },
      });
      mode = "reactivated";
    } else {
      await health.query(
        `INSERT INTO beyu_identity.beyu_identity_links
           (global_user_id, beyu_user_id, beyu_party_id, linked_by, status, source)
         VALUES ($1::uuid, $2, NULL, $3, 'active', 'governed-activation')`,
        [args.healthUserId, args.beyuUserId, args.linkedBy],
      );
      await audit(health, {
        tenantId: args.healthTenantId,
        entityCode: subject.entity_code,
        countryCode: subject.country_code,
        operation: "identity_link.activated",
        healthUserId: args.healthUserId,
        actorHealthUserId: args.healthUserId,
        beyuUserId: args.beyuUserId,
        linkedBy: args.linkedBy,
        approvalRef: args.approvalRef,
        reason: args.reason,
        before: null,
        after: { status: "active", linkedBy: args.linkedBy, source: "governed-activation" },
      });
      mode = "activated";
    }

    const readBack = await health.query(
      `SELECT status, source, linked_by
         FROM beyu_identity.beyu_identity_links
        WHERE global_user_id = $1::uuid AND beyu_user_id = $2`,
      [args.healthUserId, args.beyuUserId],
    );
    const expected = args.revoke ? "revoked" : "active";
    if (
      readBack.rows[0]?.status !== expected ||
      (!args.revoke && readBack.rows[0]?.source !== "governed-activation")
    ) {
      throw new Error("IDENTITY_LINK_READ_BACK_MISMATCH");
    }
    await health.query("COMMIT");

    let independentReader: unknown = "NOT_REQUESTED (set BEYU_HEALTH_DATABASE_URL for gate read-back)";
    if (env.BEYU_HEALTH_DATABASE_URL && !args.revoke) {
      const reader = await verifyReaderConnection(env.BEYU_HEALTH_DATABASE_URL, args.beyuUserId);
      if (!reader.ok || reader.details.activeLinkProbe !== "ACTIVE_LINK_PRESENT") {
        throw new Error(`INDEPENDENT_READER_GATE_READ_BACK_FAILED:${reader.failures.join(",")}`);
      }
      independentReader = reader;
    }

    return {
      ok: true,
      mode,
      beyuUserId: args.beyuUserId,
      healthUserId: args.healthUserId,
      healthTenantId: args.healthTenantId,
      linkedBy: args.linkedBy,
      approvalRef: args.approvalRef,
      independentReader,
    };
  } catch (error) {
    await health.query("ROLLBACK").catch(() => undefined);
    const message = error instanceof Error ? error.message : "";
    if (/^[A-Z0-9_]{3,100}(?::[A-Z0-9_,]+)?$/.test(message)) throw new Error(message);
    throw new Error("IDENTITY_LINK_OPERATION_FAILED");
  } finally {
    await root.end().catch(() => undefined);
    await health.end().catch(() => undefined);
  }
}

async function main(): Promise<void> {
  const parsed = parseArgs();
  if (!parsed.ok) {
    console.error(parsed.error);
    process.exit(2);
  }
  const result = await activateHealthIdentityLink(process.env, parsed.value);
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(String(error instanceof Error ? error.message : error));
    process.exit(1);
  });
}
