/**
 * BEYU OS — governed one-time creation of the Health OS namespace base row
 * (`TDM_HEALTH_OS_BASE`, `health.beyu.co.tz`) in the production registry.
 *
 * WHY THIS SCRIPT EXISTS
 *   Migration 0082 canonicalised `*.beyuos.co.tz` → `*.beyu.co.tz` by UPDATE,
 *   and attempted to bootstrap the health OS base row through a gated INSERT
 *   that requires a `tenants.code = 'BEYU-HEALTH'` row. The minimal
 *   constitutional production foundation (npm run prepare:constitutional-foundation)
 *   deliberately creates only the enterprise tenant and the PLATFORM_ADMIN role
 *   — it is NOT the application seed — so the live production registry carried
 *   no BEYU-HEALTH tenant and the gated INSERT was a correct no-op.
 *
 *   The full application seed (`npm run seed`) is NOT an acceptable remedy for
 *   production: it additionally inserts thirteen fictional people with a shared
 *   password (and resets their credentials), fictional companies, TIN and
 *   registration numbers, fictional ownership structures and a fictional
 *   constitutional governance dataset. It exists for development and CI.
 *
 *   This script is the minimal, auditable counterpart: it creates ONLY the two
 *   missing tenant rows (BEYU-TZ country tenant, BEYU-HEALTH sector tenant, both
 *   with the same deterministic identities the application seed would use) and
 *   the one namespace base row the application registry requires before the
 *   Health mount will recognise `health.beyu.co.tz`. It creates NO user, NO
 *   credential, NO MFA material, NO role assignment, NO demo data and no
 *   unrelated reference data.
 *
 * WHAT IT DOES NOT DO
 *   - It does not create DNS records, certificates or Vercel domain mappings.
 *     Those are human-controlled platform steps; until they exist the hostname
 *     does not resolve, by design.
 *   - It does not VERIFY anything at runtime. The base row records
 *     status=ACTIVE with verification_state=DOCUMENTED and method
 *     PLATFORM_DEPLOYMENT_CONFIG — honest proof that a human operator configured
 *     the deployment platform, never a runtime-verified DNS fact.
 *   - It does not touch the Family Office capability base, any tenant binding,
 *     any legal entity, or any user.
 *
 * SAFETY MODEL
 *   - Admin DSN from BEYU_ADMIN_DATABASE_URL (fallback DATABASE_URL). Never the
 *     runtime role. Never printed.
 *   - Precondition (assert only, changed only by nothing here): the canonical
 *     constitutional foundation must already match (npm run
 *     prepare:constitutional-foundation).
 *   - Fail-closed on any identity/unique conflict: existing rows must match the
 *     canonical records field-for-field; a divergent existing row aborts the
 *     whole operation — nothing is patched, overwritten or adopted.
 *   - Idempotent: re-running recognises the prepared records and changes
 *     nothing; it reports what already existed.
 *   - Transactional with an advisory lock; audited (single audit event) when —
 *     and only when — this run actually creates something.
 *
 * USAGE (owner-run, against production; never a shared CI step)
 *   BEYU_NAMESPACE_BOOTSTRAP_ACK=PREPARE_HEALTH_OS_NAMESPACE \
 *   BEYU_ADMIN_DATABASE_URL=... npm run ops:prepare-namespace-base
 *
 * Read-only plan (rolls the transaction back, including the audit event):
 *   BEYU_ADMIN_DATABASE_URL=... npm run ops:prepare-namespace-base -- --dry-run
 */
import "dotenv/config";
import { fileURLToPath } from "node:url";
import { eq, sql } from "drizzle-orm";
import { adminDb, adminPool } from "../src/db/admin";
import * as s from "../src/db/schema";
import {
  assertCanonicalConstitutionalFoundation,
  CANONICAL_BOOTSTRAP_TENANT,
} from "../src/lib/bootstrap/foundation";
import { recordAuditTx, type Tx } from "../src/lib/audit";
import { ID_PREFIX, newId } from "../src/lib/ids";

type CanonicalTenant = {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly type: "COUNTRY" | "SECTOR";
  readonly parentTenantId: string;
  readonly countryCode: string;
};

// Re-exported from the shared production contract so the writer and the
// independent verifier assert the same canonical records.
import {
  CANONICAL_HEALTH_TENANT,
  CANONICAL_TZ_TENANT,
  HEALTH_OS_BASE_DOMAIN,
  HEALTH_OS_REGISTRY,
} from "../src/lib/health/production-contract";
export {
  CANONICAL_HEALTH_TENANT,
  CANONICAL_TZ_TENANT,
  HEALTH_OS_BASE_DOMAIN,
  HEALTH_OS_REGISTRY,
};

type Db = typeof adminDb;

function tenantConflict(tenant: CanonicalTenant, row: typeof s.tenants.$inferSelect): string | null {
  if (row.code !== tenant.code) return "code";
  if (row.name !== tenant.name) return "name";
  if (row.type !== tenant.type) return "type";
  if (row.parentTenantId !== tenant.parentTenantId) return "parentTenantId";
  if (row.countryCode !== tenant.countryCode) return "countryCode";
  if (row.status !== "ACTIVE") return "status";
  return null;
}

async function ensureTenant(
  db: Pick<Db, "select" | "insert">,
  tenant: CanonicalTenant,
  label: string,
): Promise<boolean> {
  const byId = await db.select().from(s.tenants).where(eq(s.tenants.id, tenant.id)).limit(1);
  const byCode = await db.select().from(s.tenants).where(eq(s.tenants.code, tenant.code)).limit(1);

  const codeOwner = byCode[0];
  if (codeOwner && codeOwner.id !== tenant.id) {
    throw new Error(
      `Tenant code ${tenant.code} is already assigned to a different tenant (${codeOwner.id}). Refusing to proceed.`,
    );
  }

  const existing = byId[0];
  if (existing) {
    const conflict = tenantConflict(tenant, existing);
    if (conflict) {
      throw new Error(
        `Canonical ${label} tenant ${tenant.id} conflicts with the required record (field: ${conflict}). ` +
          `Refusing to patch an existing row. Reconcile the registry by hand under change control.`,
      );
    }
    return false;
  }

  await db.insert(s.tenants).values({
    id: tenant.id,
    code: tenant.code,
    name: tenant.name,
    type: tenant.type,
    parentTenantId: tenant.parentTenantId,
    countryCode: tenant.countryCode,
  });
  return true;
}

/**
 * The OS registry remains the single source of truth for what HEALTH_OS is.
 * The minimal production foundation intentionally does not seed the registry,
 * so this bootstrap creates exactly the canonical HEALTH_OS row when absent.
 * An existing row must match the application contract field-for-field; a
 * divergent registry is reconciled through change control, never patched here.
 */
async function ensureHealthOsRegistry(
  db: Pick<Db, "select" | "insert">,
): Promise<boolean> {
  const expected = HEALTH_OS_REGISTRY;
  const byId = await db.select().from(s.osRegistry).where(eq(s.osRegistry.id, expected.id)).limit(1);
  const byCode = await db.select().from(s.osRegistry).where(eq(s.osRegistry.code, expected.code)).limit(1);
  if (byCode[0] && byCode[0].id !== expected.id) {
    throw new Error(
      `OS registry code ${expected.code} is already assigned to a different row (${byCode[0].id}). Refusing to proceed.`,
    );
  }
  const existing = byId[0];
  if (existing) {
    const json = (value: unknown) => JSON.stringify(value);
    const matches =
      existing.code === expected.code &&
      existing.name === expected.name &&
      existing.kind === expected.kind &&
      existing.purpose === expected.purpose &&
      existing.ownerRole === expected.ownerRole &&
      existing.authorityScope === expected.authorityScope &&
      json(existing.dataAuthority) === json(expected.dataAuthority) &&
      json(existing.dependencies) === json(expected.dependencies) &&
      json(existing.apis) === json(expected.apis) &&
      json(existing.events) === json(expected.events) &&
      json(existing.complianceFrameworks) === json(expected.complianceFrameworks) &&
      existing.classification === expected.classification &&
      existing.lifecycle === expected.lifecycle;
    if (!matches) {
      throw new Error(
        `OS registry row ${expected.id} exists but diverges from the canonical HEALTH_OS contract. ` +
          `Refusing to patch an existing registry row. Reconcile it under change control.`,
      );
    }
    return false;
  }
  await db.insert(s.osRegistry).values({
    id: expected.id,
    code: expected.code,
    name: expected.name,
    kind: expected.kind,
    purpose: expected.purpose,
    ownerRole: expected.ownerRole,
    authorityScope: expected.authorityScope,
    dataAuthority: [...expected.dataAuthority],
    dependencies: [...expected.dependencies],
    apis: [...expected.apis],
    events: [...expected.events],
    complianceFrameworks: [...expected.complianceFrameworks],
    classification: expected.classification,
    lifecycle: expected.lifecycle,
  });
  return true;
}

export const NAMESPACE_BOOTSTRAP_ACK = "PREPARE_HEALTH_OS_NAMESPACE";

export type NamespaceBaseResult = {
  tzCreated: boolean;
  healthCreated: boolean;
  registryCreated: boolean;
  domainCreated: boolean;
};

class NamespaceBaseDryRun extends Error {
  constructor(readonly result: NamespaceBaseResult) {
    super("NAMESPACE_BASE_DRY_RUN_ROLLBACK");
  }
}

export async function prepareNamespaceBase(
  database: Db = adminDb,
  options: { dryRun?: boolean } = {},
): Promise<NamespaceBaseResult> {
  // Precondition: the canonical enterprise foundation must already be present
  // and exact. This script never creates or repairs it.
  await assertCanonicalConstitutionalFoundation(database);

  return database.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const surface = rawTx as unknown as Pick<Db, "select" | "insert">;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('BEYU_OS_NAMESPACE_BASE'))`);

    const tzCreated = await ensureTenant(surface, CANONICAL_TZ_TENANT, "Tanzania country");
    const healthCreated = await ensureTenant(surface, CANONICAL_HEALTH_TENANT, "Health OS sector");
    const registryCreated = await ensureHealthOsRegistry(surface);

    // Namespace base row. Fail closed on ANY divergence — never patch a live
    // registry row from a bootstrap script.
    const byId = await tx.select().from(s.tenantDomains).where(eq(s.tenantDomains.id, HEALTH_OS_BASE_DOMAIN.id)).limit(1);
    const byHost = await tx.select().from(s.tenantDomains).where(eq(s.tenantDomains.hostname, HEALTH_OS_BASE_DOMAIN.hostname)).limit(1);

    const hostOwner = byHost[0];
    if (hostOwner && hostOwner.id !== HEALTH_OS_BASE_DOMAIN.id) {
      throw new Error(
        `Hostname ${HEALTH_OS_BASE_DOMAIN.hostname} is already registered to a different registry row (${hostOwner.id}). ` +
          `Refusing to proceed. Reconcile the registry by hand under change control.`,
      );
    }

    let domainCreated = false;
    const existingDomain = byId[0];
    if (existingDomain) {
      const expected = HEALTH_OS_BASE_DOMAIN;
      const matches =
        existingDomain.tenantId === expected.tenantId &&
        existingDomain.os === expected.os &&
        existingDomain.hostname === expected.hostname &&
        existingDomain.domainType === expected.domainType &&
        existingDomain.status === expected.status &&
        existingDomain.verificationState === expected.verificationState &&
        existingDomain.verificationMethod === expected.verificationMethod &&
        existingDomain.classification === expected.classification;
      if (!matches) {
        throw new Error(
          `Registry row ${HEALTH_OS_BASE_DOMAIN.id} exists but diverges from the canonical health OS base record. ` +
            `Refusing to patch it. Reconcile the registry by hand under change control.`,
        );
      }
    } else {
      await tx.insert(s.tenantDomains).values(HEALTH_OS_BASE_DOMAIN);
      domainCreated = true;
    }

    if (tzCreated || healthCreated || registryCreated || domainCreated) {
      await recordAuditTx(tx, {
        actorType: "SERVICE",
        action: "bootstrap.namespace_base.prepared",
        objectType: "TENANT_DOMAIN",
        objectId: HEALTH_OS_BASE_DOMAIN.id,
        outcome: "SUCCESS",
        reason:
          "Minimal constitutional namespace prerequisites established for the Health OS namespace gate (migration 0082 follow-through)",
        authority: "OWNER_NAMESPACE_BASE_BOOTSTRAP",
        newValue: { tzCreated, healthCreated, registryCreated, domainCreated },
        traceId: newId(ID_PREFIX.event),
      });
    }

    const result = { tzCreated, healthCreated, registryCreated, domainCreated };
    if (options.dryRun) throw new NamespaceBaseDryRun(result);
    return result;
  }).catch((error: unknown) => {
    // A dry run deliberately aborts its own transaction so neither registry
    // rows nor the audit event survive; the would-be result is returned for
    // the operator's read-only plan.
    if (error instanceof NamespaceBaseDryRun) return error.result;
    throw error;
  });
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes("--dry-run");
  if (!dryRun && process.env.BEYU_NAMESPACE_BOOTSTRAP_ACK !== NAMESPACE_BOOTSTRAP_ACK) {
    throw new Error(
      `Set BEYU_NAMESPACE_BOOTSTRAP_ACK=${NAMESPACE_BOOTSTRAP_ACK} after reading the namespace runbook.`,
    );
  }
  const result = await prepareNamespaceBase(adminDb, { dryRun });
  if (dryRun) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          dryRun: true,
          wouldCreate: {
            tz: result.tzCreated,
            healthTenant: result.healthCreated,
            healthOsRegistry: result.registryCreated,
            tdmHealthOsBase: result.domainCreated,
          },
          note: "Transaction and audit event were rolled back; no registry state changed.",
        },
        null,
        2,
      ),
    );
    return;
  }
  console.log(
    [
      "Health OS namespace base verified.",
      `  - BEYU-TZ country tenant: ${result.tzCreated ? "created" : "already present"}.`,
      `  - BEYU-HEALTH sector tenant: ${result.healthCreated ? "created" : "already present"}.`,
      `  - Canonical os_registry HEALTH_OS: ${result.registryCreated ? "created" : "already present and exact"}.`,
      `  - TDM_HEALTH_OS_BASE (health.beyu.co.tz, ACTIVE, DOCUMENTED): ${result.domainCreated ? "created" : "already present"}.`,
      "  - No user, credential, MFA material, role assignment, tenant binding or demo data was created.",
      "NEXT: run `npm run verify:health-namespace-base` for independent read-back and",
      "`npm run verify:health-runtime -- --surface-only` for TLS/endpoint/session-gate proof.",
      "DNS/TLS/Vercel mappings remain human-controlled platform facts. The row records",
      "verification_state=DOCUMENTED, never a runtime-verified DNS claim.",
    ].join("\n"),
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main()
    .catch((error) => {
      console.error(String(error instanceof Error ? error.message : error));
      process.exit(1);
    })
    .finally(() => adminPool.end());
}
