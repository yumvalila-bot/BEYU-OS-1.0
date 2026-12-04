#!/usr/bin/env tsx
/**
 * BEYU OS — independent read-back of the HEALTH_OS namespace registration.
 *
 * Read-only. It answers "did the governed writer actually produce the exact
 * canonical registry state, and is the public endpoint that state describes
 * alive and gated?" without trusting the writer's own success message.
 *
 * USAGE
 *   BEYU_ADMIN_DATABASE_URL='<root admin/migration DSN>' \
 *     npm run verify:health-namespace-base
 *
 *   # include independent TLS/endpoint/session-gate proof:
 *   BEYU_ADMIN_DATABASE_URL='<root admin/migration DSN>' \
 *     npm run verify:health-namespace-base -- --surface https://health.beyu.co.tz
 *
 * Exit 0 only when every required assertion passes. Missing configuration is
 * NOT_VERIFIED, never PASS.
 */
import "dotenv/config";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { buildPgConnectionConfig } from "../../src/db/tls";
import {
  CANONICAL_HEALTH_TENANT,
  CANONICAL_TZ_TENANT,
  HEALTH_OS_BASE_DOMAIN,
  HEALTH_OS_REGISTRY,
} from "../../src/lib/health/production-contract";
import { verifyBeyuHealthSurface, type ProbeVerdict } from "../../src/lib/health/runtime-config";

type Result = { id: string; verdict: ProbeVerdict; detail: Record<string, unknown> };

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export async function verifyHealthNamespaceBase(
  env: NodeJS.ProcessEnv = process.env,
  surfaceOrigin?: string,
): Promise<{ ok: boolean; results: Result[] }> {
  const results: Result[] = [];
  const add = (id: string, pass: boolean, detail: Record<string, unknown>, missing = false) => {
    results.push({ id, verdict: pass ? "PASS" : missing ? "NOT_VERIFIED" : "FAIL", detail });
  };

  const adminDsn = env.BEYU_ADMIN_DATABASE_URL;
  if (!adminDsn) {
    add("registry.connection", false, { reason: "BEYU_ADMIN_DATABASE_URL_REQUIRED" }, true);
  } else {
    const admin = buildPgConnectionConfig(adminDsn, "BEYU_ADMIN_DATABASE_URL");
    const client = new Client({
      connectionString: admin.connectionString,
      ssl: admin.ssl,
      application_name: "beyu-health-namespace-verifier",
      connectionTimeoutMillis: 10_000,
      statement_timeout: 5_000,
    });
    try {
      await client.connect();

      const tenants = await client.query(
        `SELECT id, code, name, type, parent_tenant_id, country_code, status
           FROM tenants
          WHERE id = ANY($1::text[]) OR code = ANY($2::text[])
          ORDER BY code`,
        [
          [CANONICAL_TZ_TENANT.id, CANONICAL_HEALTH_TENANT.id],
          [CANONICAL_TZ_TENANT.code, CANONICAL_HEALTH_TENANT.code],
        ],
      );
      const byCode = new Map(tenants.rows.map((r) => [r.code, r]));
      const tz = byCode.get(CANONICAL_TZ_TENANT.code);
      const health = byCode.get(CANONICAL_HEALTH_TENANT.code);
      const tenantOk =
        tenants.rows.length === 2 &&
        tz?.id === CANONICAL_TZ_TENANT.id &&
        tz?.name === CANONICAL_TZ_TENANT.name &&
        tz?.type === CANONICAL_TZ_TENANT.type &&
        tz?.parent_tenant_id === CANONICAL_TZ_TENANT.parentTenantId &&
        tz?.country_code === CANONICAL_TZ_TENANT.countryCode &&
        tz?.status === "ACTIVE" &&
        health?.id === CANONICAL_HEALTH_TENANT.id &&
        health?.name === CANONICAL_HEALTH_TENANT.name &&
        health?.type === CANONICAL_HEALTH_TENANT.type &&
        health?.parent_tenant_id === CANONICAL_HEALTH_TENANT.parentTenantId &&
        health?.country_code === CANONICAL_HEALTH_TENANT.countryCode &&
        health?.status === "ACTIVE";
      add("registry.health_tenant_hierarchy", tenantOk, {
        expected: [CANONICAL_TZ_TENANT.code, CANONICAL_HEALTH_TENANT.code],
        observedCount: tenants.rows.length,
      });

      const registry = await client.query(
        `SELECT id, code, name, kind, purpose, owner_role, authority_scope,
                data_authority, dependencies, apis, events,
                compliance_frameworks, classification, lifecycle
           FROM os_registry
          WHERE id = $1 OR code = $2`,
        [HEALTH_OS_REGISTRY.id, HEALTH_OS_REGISTRY.code],
      );
      const r = registry.rows[0];
      const registryOk =
        registry.rows.length === 1 &&
        r?.id === HEALTH_OS_REGISTRY.id &&
        r?.code === HEALTH_OS_REGISTRY.code &&
        r?.name === HEALTH_OS_REGISTRY.name &&
        r?.kind === HEALTH_OS_REGISTRY.kind &&
        r?.purpose === HEALTH_OS_REGISTRY.purpose &&
        r?.owner_role === HEALTH_OS_REGISTRY.ownerRole &&
        r?.authority_scope === HEALTH_OS_REGISTRY.authorityScope &&
        sameJson(r?.data_authority, HEALTH_OS_REGISTRY.dataAuthority) &&
        sameJson(r?.dependencies, HEALTH_OS_REGISTRY.dependencies) &&
        sameJson(r?.apis, HEALTH_OS_REGISTRY.apis) &&
        sameJson(r?.events, HEALTH_OS_REGISTRY.events) &&
        sameJson(r?.compliance_frameworks, HEALTH_OS_REGISTRY.complianceFrameworks) &&
        r?.classification === HEALTH_OS_REGISTRY.classification &&
        r?.lifecycle === HEALTH_OS_REGISTRY.lifecycle;
      add("registry.health_os_authority", registryOk, {
        expected: { id: HEALTH_OS_REGISTRY.id, kind: HEALTH_OS_REGISTRY.kind, lifecycle: "ACTIVE" },
        observedCount: registry.rows.length,
      });

      const domains = await client.query(
        `SELECT id, tenant_id, os, hostname, domain_type, status,
                verification_state, verification_method, classification,
                entity_id, country_code, registered_by
           FROM tenant_domains
          WHERE id = $1 OR hostname = $2`,
        [HEALTH_OS_BASE_DOMAIN.id, HEALTH_OS_BASE_DOMAIN.hostname],
      );
      const d = domains.rows[0];
      const domainOk =
        domains.rows.length === 1 &&
        d?.id === HEALTH_OS_BASE_DOMAIN.id &&
        d?.tenant_id === HEALTH_OS_BASE_DOMAIN.tenantId &&
        d?.os === HEALTH_OS_BASE_DOMAIN.os &&
        d?.hostname === HEALTH_OS_BASE_DOMAIN.hostname &&
        d?.domain_type === HEALTH_OS_BASE_DOMAIN.domainType &&
        d?.status === HEALTH_OS_BASE_DOMAIN.status &&
        d?.verification_state === HEALTH_OS_BASE_DOMAIN.verificationState &&
        d?.verification_method === HEALTH_OS_BASE_DOMAIN.verificationMethod &&
        d?.classification === HEALTH_OS_BASE_DOMAIN.classification &&
        d?.entity_id === null &&
        d?.country_code === null &&
        d?.registered_by === HEALTH_OS_BASE_DOMAIN.registeredBy;
      add("registry.tdm_health_os_base", domainOk, {
        expected: {
          id: HEALTH_OS_BASE_DOMAIN.id,
          hostname: HEALTH_OS_BASE_DOMAIN.hostname,
          type: HEALTH_OS_BASE_DOMAIN.domainType,
        },
        observedCount: domains.rows.length,
      });

      const collisions = await client.query(
        `SELECT count(*)::int AS n
           FROM tenant_domains
          WHERE (hostname = $1 AND id <> $2)
             OR (id = $2 AND hostname <> $1)
             OR (hostname IN ('health.beyuos.co.tz', 'familyoffice.beyuos.co.tz')
                 AND domain_type IN ('OS_BASE', 'CAPABILITY_BASE'))`,
        [HEALTH_OS_BASE_DOMAIN.hostname, HEALTH_OS_BASE_DOMAIN.id],
      );
      add(
        "registry.no_namespace_collision_or_retired_base",
        collisions.rows[0]?.n === 0,
        { offendingRows: collisions.rows[0]?.n ?? null },
      );

      const audit = await client.query(
        `SELECT count(*)::int AS n
           FROM audit_log
          WHERE action = 'bootstrap.namespace_base.prepared'
            AND object_id = $1
            AND outcome = 'SUCCESS'`,
        [HEALTH_OS_BASE_DOMAIN.id],
      );
      const auditCount = Number(audit.rows[0]?.n ?? 0);
      const auditRequired = env.BEYU_EXPECT_NAMESPACE_BOOTSTRAP_AUDIT === "1";
      add(
        "registry.governed_bootstrap_audit_present",
        auditRequired ? auditCount >= 1 : true,
        {
          successfulBootstrapEvents: auditCount,
          requiredByCaller: auditRequired,
          note: auditRequired
            ? "production bootstrap must have emitted exactly one create-run audit event"
            : "seed/migration-created registries do not emit the bootstrap event; set BEYU_EXPECT_NAMESPACE_BOOTSTRAP_AUDIT=1 after the owner-run bootstrap",
        },
      );
    } catch {
      add("registry.read_back", false, { reason: "REGISTRY_READ_BACK_FAILED" });
    } finally {
      await client.end().catch(() => undefined);
    }
  }

  if (surfaceOrigin) {
    let valid = false;
    try {
      const url = new URL(surfaceOrigin);
      valid = url.protocol === "https:" && url.pathname === "/" && !url.username && !url.search && !url.hash;
    } catch {
      valid = false;
    }
    if (!valid) {
      add("surface.configuration", false, { reason: "SURFACE_ORIGIN_MUST_BE_CREDENTIAL_FREE_HTTPS_ORIGIN" });
    } else {
      for (const check of await verifyBeyuHealthSurface(surfaceOrigin.replace(/\/+$/, ""))) {
        add(`surface.${String(check.detail.check).toLowerCase()}`, check.verdict === "PASS", {
          ...check.detail,
          httpStatus: check.status,
          probeVerdict: check.verdict,
        });
      }
    }
  }

  return { ok: results.every((r) => r.verdict === "PASS"), results };
}

async function main(): Promise<void> {
  const surface = arg("surface");
  const { ok, results } = await verifyHealthNamespaceBase(process.env, surface);
  console.log(JSON.stringify({ ok, surface: surface ?? "NOT_REQUESTED", results }, null, 2));
  if (!ok) process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(() => {
    console.error("NAMESPACE_VERIFICATION_FAILED");
    process.exit(1);
  });
}
