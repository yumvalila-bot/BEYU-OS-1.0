#!/usr/bin/env tsx
/**
 * BEYU OS — independent HEALTH_OS runtime readiness evidence.
 *
 * Read-only HTTP. It never sends a credential, follows a redirect, writes a
 * registry row, or touches a database. It proves, separately:
 *
 *   BEYU_HEALTH_DATABASE_URL  is a PostgreSQL DSN (shape only; the value is
 *                             never printed) — the secret is exercised by
 *                             `db:verify-health-federation-reader`;
 *   HEALTH_API_URL            is an HTTPS origin for the separate Health
 *                             backend — never a proxy or session bridge;
 *   the canonical public host serves root liveness, DB readiness, identity,
 *   and BOTH `/os/health` + `/health/os` behind the anonymous session gate;
 *   the Health backend has completed startup, its DB/ledger is current, and
 *   authentication is enforced.
 *
 * USAGE
 *   HEALTH_API_URL=https://health-api.example.tz \
 *     npm run verify:health-runtime -- --beyu https://health.beyu.co.tz
 *
 *   # pre-registration check of the public surface only:
 *   npm run verify:health-runtime -- --beyu https://health.beyu.co.tz --surface-only
 *
 *   # require the federated identity leg as well (RB-04 read-back):
 *   BEYU_HEALTH_DATABASE_URL='<reader DSN>' \
 *     npm run verify:health-runtime -- --beyu https://health.beyu.co.tz \
 *       --include-identity --probe-user-id USR_<canonical-id>
 *
 * FLAGS
 *   --surface-only        prove only the BEYU public surface (no backend leg).
 *   --include-identity    additionally require a live, independent identity
 *                         read-back through BEYU_HEALTH_DATABASE_URL. The
 *                         verdict reports PRESENT/ABSENT only — never an
 *                         identifier, a row or the DSN. Without this flag the
 *                         identity leg is NOT_REQUESTED, which is honest but is
 *                         never satisfiable by "the link probably exists".
 *   --probe-user-id USR_  the canonical subject the identity leg probes.
 *
 * Exit 0 only when every REQUIRED check passes. A network/TLS failure is
 * NOT_VERIFIED, never PASS.
 */
import "dotenv/config";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  assessHealthUrlSeparation,
  validateHealthApiOrigin,
  verifyBeyuHealthSurface,
  verifyHealthBackendRuntime,
  type ProbeVerdict,
} from "../../src/lib/health/runtime-config";
import { verifyReaderConnection } from "./lib/health-federation-role";

const here = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = resolve(here, "..", "..", "sectors", "health", "backend", "database", "migrations");

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

export function healthMigrationFingerprint(dir = MIGRATIONS_DIR): {
  count: number;
  fingerprint: string;
  latest: string;
} {
  const files = readdirSync(dir).filter((f) => f.endsWith(".up.sql")).sort();
  if (files.length === 0) throw new Error("HEALTH_MIGRATION_SOURCE_UNAVAILABLE");
  const checksums = files.map((file) =>
    createHash("sha256").update(readFileSync(join(dir, file), "utf8")).digest("hex"),
  );
  return {
    count: files.length,
    fingerprint: createHash("sha256").update(checksums.join("\n")).digest("hex"),
    latest: files[files.length - 1].replace(/\.up\.sql$/, ""),
  };
}

type Result = { id: string; verdict: ProbeVerdict; detail: Record<string, unknown> };

async function main(): Promise<void> {
  const surfaceOnly = process.argv.includes("--surface-only");
  const requireBackend = !surfaceOnly;
  const includeIdentity = process.argv.includes("--include-identity");
  const probeUserId = arg("probe-user-id");
  const bevuOrigin = (arg("beyu") ?? process.env.BEYU_HEALTH_OS_PUBLIC_ORIGIN ?? "https://health.beyu.co.tz").replace(/\/+$/, "");
  const backendRaw = arg("backend") ?? process.env.HEALTH_API_URL;
  const backend = validateHealthApiOrigin(backendRaw);
  const results: Result[] = [];

  const separation = assessHealthUrlSeparation(process.env);
  results.push({
    id: "health.url_separation",
    verdict: separation.ok ? "PASS" : "FAIL",
    detail: {
      failures: separation.failures,
      healthApi: separation.healthApi,
      healthDatabase: separation.healthDatabase,
    },
  });

  let bevuOriginValid = false;
  try {
    const parsed = new URL(bevuOrigin);
    bevuOriginValid =
      parsed.protocol === "https:" &&
      !parsed.username &&
      !parsed.password &&
      parsed.search === "" &&
      parsed.hash === "" &&
      parsed.pathname === "/";
  } catch {
    bevuOriginValid = false;
  }
  if (!bevuOriginValid) {
    results.push({
      id: "beyu.surface",
      verdict: "FAIL",
      detail: { reason: "BEYU_ORIGIN_MUST_BE_A_CREDENTIAL_FREE_HTTPS_ORIGIN" },
    });
  } else {
    for (const check of await verifyBeyuHealthSurface(bevuOrigin)) {
      results.push({
        id: `beyu.${String(check.detail.check).toLowerCase()}`,
        verdict: check.verdict,
        detail: { ...check.detail, httpStatus: check.status },
      });
    }
  }

  if (backendRaw && !backend.ok) {
    results.push({
      id: "health.backend.configuration",
      verdict: "FAIL",
      detail: { reason: backend.reason },
    });
  } else if (backend.configured && backend.ok) {
    if (bevuOriginValid && new URL(backend.origin).origin === new URL(bevuOrigin).origin) {
      results.push({
        id: "health.backend.configuration",
        verdict: "FAIL",
        detail: { reason: "HEALTH_API_URL_MUST_NOT_EQUAL_THE_BEYU_PUBLIC_ORIGIN" },
      });
    } else {
      const expected = healthMigrationFingerprint();
      const checks = await verifyHealthBackendRuntime({
        origin: backend.origin,
        expectedMigrationCount: expected.count,
        expectedMigrationFingerprint: expected.fingerprint,
        expectedLatestMigration: expected.latest,
      });
      for (const check of checks) {
        results.push({
          id: `health.${String(check.detail.check).toLowerCase()}`,
          verdict: check.verdict,
          detail: { ...check.detail, httpStatus: check.status },
        });
      }
    }
  } else if (requireBackend) {
    results.push({
      id: "health.backend.configuration",
      verdict: "NOT_VERIFIED",
      detail: {
        reason: "HEALTH_API_URL_NOT_CONFIGURED",
        effect: "The Health sector runtime has not been deployed/registered; Health sign-in remains unavailable.",
      },
    });
  }

  // Federation identity leg. This is the ONLY place the runtime verifier reads
  // a database, and it does so as the least-privilege reader. The read-back
  // reports whether an ACTIVE link exists for the canonical subject; it never
  // returns the Health GlobalUserID, a row, or the DSN.
  if (includeIdentity) {
    const readerDsn = process.env.BEYU_HEALTH_DATABASE_URL;
    if (!readerDsn) {
      results.push({
        id: "beyu.health_federation_identity_link",
        verdict: "NOT_VERIFIED",
        detail: {
          check: "HEALTH_FEDERATION_IDENTITY_LINK",
          reason: "BEYU_HEALTH_DATABASE_URL_NOT_CONFIGURED",
          effect: "The federation identity leg cannot be read back without the reader DSN.",
        },
      });
    } else {
      const verified = await verifyReaderConnection(readerDsn, probeUserId);
      results.push({
        id: "beyu.health_federation_identity_link",
        verdict: verified.ok ? "PASS" : "FAIL",
        detail: {
          check: "HEALTH_FEDERATION_IDENTITY_LINK",
          // PRESENT/ABSENT is a read-back, not an authorization decision: the
          // root Health mount still runs the canonical session gate.
          observed: verified.details.activeLinkProbe ?? "NOT_PROBED",
          failures: verified.failures,
        },
      });
    }
  } else {
    results.push({
      id: "beyu.health_federation_identity_link",
      verdict: "NOT_VERIFIED",
      detail: {
        check: "HEALTH_FEDERATION_IDENTITY_LINK",
        reason: "IDENTITY_LEG_NOT_REQUESTED",
        note: "Pass --include-identity --probe-user-id USR_... to require the read-back.",
      },
    });
  }

  const required = results.filter(
    (r) =>
      (requireBackend || !r.id.startsWith("health.backend")) &&
      // The identity leg is only load-bearing when explicitly requested.
      (r.id !== "beyu.health_federation_identity_link" || includeIdentity),
  );
  const ok = required.every((r) => r.verdict === "PASS");
  const summary = {
    ok,
    surfaceOnly,
    includeIdentity,
    beyuOrigin: bevuOriginValid ? new URL(bevuOrigin).origin : "INVALID",
    backendOrigin: backend.configured && backend.ok ? backend.origin : backend.configured ? "INVALID" : "NOT_CONFIGURED",
    results,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (!ok) process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(() => {
    console.error("HEALTH_RUNTIME_VERIFICATION_FAILED");
    process.exit(1);
  });
}
