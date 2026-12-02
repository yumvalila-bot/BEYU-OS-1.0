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
 * USAGE (owner-run, against production)
 *   BEYU_ADMIN_DATABASE_URL=... npx tsx scripts/prepare-namespace-base.ts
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
import { fixedId, ID_PREFIX, newId } from "../src/lib/ids";

type CanonicalTenant = {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly type: "COUNTRY" | "SECTOR";
  readonly parentTenantId: string;
  readonly countryCode: string;
};

export const CANONICAL_TZ_TENANT: CanonicalTenant = {
  id: fixedId(ID_PREFIX.tenant, "BEYU_TZ"),
  code: "BEYU-TZ",
  name: "BEYU Tanzania Country Tenant",
  type: "COUNTRY" as const,
  parentTenantId: CANONICAL_BOOTSTRAP_TENANT.id,
  countryCode: "TZ",
};

export const CANONICAL_HEALTH_TENANT: CanonicalTenant = {
  id: fixedId(ID_PREFIX.tenant, "BEYU_HEALTH"),
  code: "BEYU-HEALTH",
  name: "BEYU Health OS Tenant",
  type: "SECTOR" as const,
  parentTenantId: CANONICAL_TZ_TENANT.id,
  countryCode: "TZ",
};

export const HEALTH_OS_BASE_DOMAIN = {
  id: fixedId(ID_PREFIX.tenantDomain, "HEALTH_OS_BASE"),
  tenantId: CANONICAL_HEALTH_TENANT.id,
  os: "HEALTH_OS",
  hostname: "health.beyu.co.tz",
  domainType: "OS_BASE" as const,
  status: "ACTIVE" as const,
  verificationState: "DOCUMENTED" as const,
  verificationMethod: "PLATFORM_DEPLOYMENT_CONFIG",
  verificationEvidence:
    "deployment-platform:DNS + Vercel domain configuration (human-controlled; docs/architecture/TENANT_DOMAIN_ARCHITECTURE.md)",
  registeredBy: "SEED/CONSTITUTIONAL_BOOTSTRAP",
  classification: "INTERNAL" as const,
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

export async function prepareNamespaceBase(
  database: Db = adminDb,
): Promise<{ tzCreated: boolean; healthCreated: boolean; domainCreated: boolean }> {
  // Precondition: the canonical enterprise foundation must already be present
  // and exact. This script never creates or repairs it.
  await assertCanonicalConstitutionalFoundation(database);

  return database.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const surface = rawTx as unknown as Pick<Db, "select" | "insert">;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('BEYU_OS_NAMESPACE_BASE'))`);

    const tzCreated = await ensureTenant(surface, CANONICAL_TZ_TENANT, "Tanzania country");
    const healthCreated = await ensureTenant(surface, CANONICAL_HEALTH_TENANT, "Health OS sector");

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

    if (tzCreated || healthCreated || domainCreated) {
      await recordAuditTx(tx, {
        actorType: "SERVICE",
        action: "bootstrap.namespace_base.prepared",
        objectType: "TENANT_DOMAIN",
        objectId: HEALTH_OS_BASE_DOMAIN.id,
        outcome: "SUCCESS",
        reason:
          "Minimal constitutional namespace prerequisites established for the Health OS namespace gate (migration 0082 follow-through)",
        authority: "OWNER_NAMESPACE_BASE_BOOTSTRAP",
        newValue: { tzCreated, healthCreated, domainCreated },
        traceId: newId(ID_PREFIX.event),
      });
    }

    return { tzCreated, healthCreated, domainCreated };
  });
}

async function main(): Promise<void> {
  const result = await prepareNamespaceBase();
  console.log(
    [
      "Health OS namespace base verified.",
      `  - BEYU-TZ country tenant: ${result.tzCreated ? "created" : "already present"}.`,
      `  - BEYU-HEALTH sector tenant: ${result.healthCreated ? "created" : "already present"}.`,
      `  - TDM_HEALTH_OS_BASE (health.beyu.co.tz, ACTIVE, DOCUMENTED): ${result.domainCreated ? "created" : "already present"}.`,
      "  - No user, credential, MFA material, role assignment or demo data was created.",
      "NEXT (human-controlled, out of scope here): DNS record, wildcard certificate and the",
      "Vercel domain mapping for health.beyu.co.tz. The registry row only lets the application",
      "RECOGNISE the namespace; until the platform steps exist the hostname does not resolve.",
      "verification_state=DOCUMENTED / method=PLATFORM_DEPLOYMENT_CONFIG records honestly that a",
      "human operator configured the deployment platform — it is NOT a runtime-verified DNS fact.",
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
