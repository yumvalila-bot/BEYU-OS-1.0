#!/usr/bin/env tsx
/**
 * Build/startup gate for the two Health URL planes.
 *
 * It validates independently:
 *   BEYU_HEALTH_DATABASE_URL — server-only PostgreSQL DSN, TLS policy enforced
 *                              by the shared pg connection builder;
 *   HEALTH_API_URL            — optional HTTPS origin of the Health backend.
 *
 * No value is printed. A missing optional URL is reported NOT_CONFIGURED; an
 * invalid configured URL fails the build. This is code/config evidence only,
 * never proof that either production resource exists.
 */
import "dotenv/config";
import { buildPgConnectionConfig } from "../src/db/tls";
import {
  assessHealthUrlSeparation,
  validateHealthApiOrigin,
  validateHealthDatabaseUrl,
} from "../src/lib/health/runtime-config";

export function checkHealthRuntimeConfig(env: NodeJS.ProcessEnv = process.env): {
  ok: boolean;
  healthApi: string;
  healthDatabase: string;
  failures: string[];
} {
  const separation = assessHealthUrlSeparation(env);
  const db = validateHealthDatabaseUrl(env.BEYU_HEALTH_DATABASE_URL, env);
  const api = validateHealthApiOrigin(env.HEALTH_API_URL, env);
  const failures = [...separation.failures];

  if (db.configured && db.ok) {
    try {
      // Shape and TLS policy only. Do not connect and do not return the DSN.
      buildPgConnectionConfig(env.BEYU_HEALTH_DATABASE_URL!, "BEYU_HEALTH_DATABASE_URL");
    } catch {
      failures.push("BEYU_HEALTH_DATABASE_URL_TLS_POLICY_REJECTED");
    }
  }

  return {
    ok: failures.length === 0,
    healthApi: api.configured ? (api.ok ? api.origin : "INVALID") : "NOT_CONFIGURED",
    healthDatabase: db.configured ? (db.ok ? "CONFIGURED" : "INVALID") : "NOT_CONFIGURED",
    failures,
  };
}

function main(): void {
  try {
    const result = checkHealthRuntimeConfig();
    console.log(
      JSON.stringify(
        {
          ok: result.ok,
          healthApi: result.healthApi,
          healthDatabase: result.healthDatabase,
          failures: result.failures,
          note: "NOT_CONFIGURED is honest evidence of an unprovisioned control plane, never a production PASS.",
        },
        null,
        2,
      ),
    );
    if (!result.ok) process.exit(1);
  } catch {
    console.error("HEALTH_RUNTIME_CONFIG_CHECK_FAILED");
    process.exit(1);
  }
}

if (process.argv[1]?.endsWith("check-health-runtime-config.ts")) main();
