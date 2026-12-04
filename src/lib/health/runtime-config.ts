/**
 * BEYU OS — Health production URL separation and runtime probe contract.
 *
 * TWO DIFFERENT URLS, TWO DIFFERENT TRUST BOUNDARIES
 *   BEYU_HEALTH_DATABASE_URL  PostgreSQL DSN for the Health federation reader.
 *                             It is a secret, server-only, TLS-verified and
 *                             never an HTTP runtime endpoint.
 *   HEALTH_API_URL            Optional HTTPS origin of the separately deployed
 *                             Health NestJS runtime. It is NOT a credential,
 *                             never a postgres DSN, and configuring it does not
 *                             create a proxy, a session bridge or a grant.
 *
 * They are validated independently so a database DSN can never be accepted as
 * the Health HTTP runtime (or the reverse). No value is returned to a browser.
 */
import { assertNodeTlsNotWeakened } from "@/db/tls";

export const HEALTH_DATABASE_URL_ENV = "BEYU_HEALTH_DATABASE_URL";
export const HEALTH_API_URL_ENV = "HEALTH_API_URL";
export const DEFAULT_HEALTH_OS_PUBLIC_ORIGIN = "https://health.beyu.co.tz";

export type UrlValidation =
  | { configured: false; ok: true }
  | { configured: true; ok: true; origin: string }
  | { configured: true; ok: false; reason: string };

function isLoopback(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

/**
 * Validate the Health HTTP runtime origin. HTTPS is mandatory outside
 * loopback development. Credentials, query strings, fragments and non-root
 * paths are rejected so a readiness probe cannot be redirected into an
 * attacker-selected path or carry userinfo.
 */
export function validateHealthApiOrigin(
  raw: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): UrlValidation {
  if (!raw || raw.trim() === "") return { configured: false, ok: true };
  assertNodeTlsNotWeakened(env);
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { configured: true, ok: false, reason: "HEALTH_API_URL_NOT_A_URL" };
  }
  const production = env.BEYU_ENV === "production" || env.NODE_ENV === "production";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && !production && isLoopback(url.hostname))) {
    return { configured: true, ok: false, reason: "HEALTH_API_URL_MUST_USE_HTTPS" };
  }
  if (url.username || url.password) {
    return { configured: true, ok: false, reason: "HEALTH_API_URL_MUST_NOT_EMBED_CREDENTIALS" };
  }
  if (url.search || url.hash) {
    return { configured: true, ok: false, reason: "HEALTH_API_URL_MUST_NOT_HAVE_QUERY_OR_FRAGMENT" };
  }
  if (url.pathname !== "/" && url.pathname !== "") {
    return { configured: true, ok: false, reason: "HEALTH_API_URL_MUST_BE_AN_ORIGIN" };
  }
  if (production && (isLoopback(url.hostname) || url.hostname === "0.0.0.0")) {
    return { configured: true, ok: false, reason: "HEALTH_API_URL_MUST_NOT_BE_LOOPBACK_IN_PRODUCTION" };
  }
  return { configured: true, ok: true, origin: url.origin };
}

/**
 * Validate the Health federation reader DSN without returning it. The DSN is a
 * secret; only a coarse status crosses this boundary.
 */
export function validateHealthDatabaseUrl(
  raw: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): { configured: boolean; ok: boolean; reason?: string } {
  if (!raw || raw.trim() === "") return { configured: false, ok: true };
  assertNodeTlsNotWeakened(env);
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { configured: true, ok: false, reason: "BEYU_HEALTH_DATABASE_URL_NOT_A_URL" };
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    return { configured: true, ok: false, reason: "BEYU_HEALTH_DATABASE_URL_MUST_BE_POSTGRES" };
  }
  if (!url.hostname || !url.username || !url.pathname || url.pathname === "/") {
    return { configured: true, ok: false, reason: "BEYU_HEALTH_DATABASE_URL_INCOMPLETE" };
  }
  // TLS verification is enforced by buildPgConnectionConfig at connection
  // time. This independent shape check prevents the HTTP runtime URL from
  // being substituted here.
  return { configured: true, ok: true };
}

export type HealthUrlSeparation = {
  ok: boolean;
  failures: string[];
  healthApi: { configured: boolean; ok: boolean; origin?: string; reason?: string };
  healthDatabase: { configured: boolean; ok: boolean; reason?: string };
};

/**
 * Validate both URLs in one call while keeping their contracts separate. If
 * both are configured, they must not be the same value and the HTTP origin
 * must not embed the database host/port as an HTTP endpoint by accident.
 */
export function assessHealthUrlSeparation(
  env: NodeJS.ProcessEnv = process.env,
): HealthUrlSeparation {
  const rawApi = env[HEALTH_API_URL_ENV];
  const rawDb = env[HEALTH_DATABASE_URL_ENV];
  const api = validateHealthApiOrigin(rawApi, env);
  const db = validateHealthDatabaseUrl(rawDb, env);
  const failures: string[] = [];
  if (!api.ok) failures.push(api.reason);
  if (!db.ok) failures.push(db.reason ?? "BEYU_HEALTH_DATABASE_URL_INVALID");
  if (api.configured && db.configured && rawApi === rawDb) {
    failures.push("HEALTH_URLS_MUST_BE_DIFFERENT");
  }
  if (api.configured && api.ok && db.configured && db.ok) {
    const dbUrl = new URL(rawDb!);
    const apiUrl = new URL(api.origin);
    if (apiUrl.hostname === dbUrl.hostname && apiUrl.port === dbUrl.port) {
      failures.push("HEALTH_API_URL_MUST_NOT_TARGET_THE_DATABASE_SOCKET");
    }
  }
  return {
    ok: failures.length === 0,
    failures,
    healthApi: api.configured
      ? { configured: true, ok: api.ok, origin: api.ok ? api.origin : undefined, reason: api.ok ? undefined : api.reason }
      : { configured: false, ok: true },
    healthDatabase: { configured: db.configured, ok: db.ok, reason: db.reason },
  };
}

/** Shared HTTP probe settings. No credentials, cookies or redirects. */
export const HEALTH_HTTP_PROBE = {
  timeoutMs: 10_000,
  headers: {
    accept: "application/json",
    "user-agent": "BEYU-Health-Readiness-Probe/1.0",
  },
} as const;

export type ProbeVerdict = "PASS" | "FAIL" | "NOT_VERIFIED";

export type HttpProbeResult = {
  verdict: ProbeVerdict;
  status: number | null;
  detail: Record<string, unknown>;
};

/**
 * GET an endpoint without following redirects or weakening TLS. `fetch`
 * verifies the certificate chain and hostname using the platform trust store;
 * `assertNodeTlsNotWeakened` refuses the process-level escape hatches first.
 */
export async function probeJson(
  url: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<
  | { status: number; json: unknown; location: string | null }
  | { status: 0; error: string; location: null }
> {
  assertNodeTlsNotWeakened(env);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HEALTH_HTTP_PROBE.timeoutMs);
  try {
    const response = await fetch(url, {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
      headers: HEALTH_HTTP_PROBE.headers,
    });
    const text = await response.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return {
      status: response.status,
      json,
      // Exposed for the mount-gate check only. The probe never follows it.
      location: response.headers.get("location"),
    };
  } catch (error) {
    return {
      status: 0,
      error: error instanceof Error && error.name === "AbortError" ? "TIMEOUT" : "NETWORK_OR_TLS_FAILURE",
      location: null,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** BEYU liveness/readiness and runtime identity on the canonical public host. */
export async function verifyBeyuHealthSurface(origin: string): Promise<HttpProbeResult[]> {
  const results: HttpProbeResult[] = [];
  const live = await probeJson(`${origin}/api/health/live`);
  const liveOk =
    live.status === 200 &&
    isRecord(live.json) &&
    live.json.ok === true &&
    isRecord(live.json.checks) &&
    live.json.checks.process === "ALIVE";
  results.push({
    verdict: liveOk ? "PASS" : live.status === 0 ? "NOT_VERIFIED" : "FAIL",
    status: live.status || null,
    detail: { check: "BEYU_PROCESS_LIVENESS", observed: liveOk ? "ALIVE" : "UNEXPECTED" },
  });

  const ready = await probeJson(`${origin}/api/health`);
  const readyOk =
    ready.status === 200 &&
    isRecord(ready.json) &&
    ready.json.ok === true &&
    isRecord(ready.json.checks) &&
    ready.json.checks.database === "UP";
  results.push({
    verdict: readyOk ? "PASS" : ready.status === 0 ? "NOT_VERIFIED" : "FAIL",
    status: ready.status || null,
    detail: { check: "BEYU_DATABASE_READINESS", observed: readyOk ? "UP" : "UNEXPECTED" },
  });

  const identity = await probeJson(`${origin}/api/health/identity`);
  const identityOk =
    identity.status === 200 &&
    isRecord(identity.json) &&
    identity.json.ok === true &&
    isRecord(identity.json.identity) &&
    identity.json.identity.applicationVersion === "BEYU-OS/1.0.0" &&
    identity.json.identity.runtimeVersion === "BEYU-OS/1.0.0";
  results.push({
    verdict: identityOk ? "PASS" : identity.status === 0 ? "NOT_VERIFIED" : "FAIL",
    status: identity.status || null,
    detail: {
      check: "BEYU_RUNTIME_IDENTITY",
      observed: identityOk ? "BEYU-OS/1.0.0" : "UNEXPECTED",
    },
  });

  // The canonical mount and the compatibility alias must both enforce the
  // canonical session gate. A 200 document on an anonymous request would mean
  // the gate was lost; a 404 would mean the runtime route is not deployed.
  for (const [label, path] of [
    ["HEALTH_CANONICAL_MOUNT", "/os/health"],
    ["HEALTH_LEGACY_MOUNT", "/health/os"],
  ] as const) {
    const mount = await probeJson(`${origin}${path}`);
    // Fetch parses an empty 307 body as null. Accept only a redirect to the
    // canonical sign-in surface, not a rendered workspace.
    const location = mount.location;
    const safeTarget = location === "/" || location === "/health" || location === `${origin}/` || location === `${origin}/health`;
    const guarded =
      (mount.status === 307 || mount.status === 302 || mount.status === 303 || mount.status === 308) &&
      safeTarget;
    results.push({
      verdict: guarded ? "PASS" : mount.status === 0 ? "NOT_VERIFIED" : "FAIL",
      status: mount.status || null,
      detail: { check: label, observed: guarded ? "ANONYMOUS_REDIRECT" : "UNEXPECTED", location },
    });
  }
  return results;
}

/**
 * Verify the separately deployed Health backend's startup contract:
 * process liveness, DB + migration-ledger readiness, and authentication
 * enforcement. The migration fingerprint is supplied by the caller because it
 * comes from the committed Health migration source.
 */
export async function verifyHealthBackendRuntime(args: {
  origin: string;
  expectedMigrationCount: number;
  expectedMigrationFingerprint: string;
  expectedLatestMigration: string;
}): Promise<HttpProbeResult[]> {
  const results: HttpProbeResult[] = [];
  const live = await probeJson(`${args.origin}/health/live`);
  const liveOk =
    live.status === 200 &&
    isRecord(live.json) &&
    (live.json.status === "alive" || live.json.status === "ok");
  results.push({
    verdict: liveOk ? "PASS" : live.status === 0 ? "NOT_VERIFIED" : "FAIL",
    status: live.status || null,
    detail: { check: "HEALTH_BACKEND_STARTUP_LIVENESS", observed: liveOk ? "ALIVE" : "UNEXPECTED" },
  });

  const ready = await probeJson(`${args.origin}/health/ready`);
  const readyBody = ready.status === 200 && isRecord(ready.json) ? ready.json : null;
  const checks = readyBody && isRecord(readyBody.checks) ? readyBody.checks : null;
  const migrations = checks && isRecord(checks.migrations) ? checks.migrations : null;
  const database = checks && isRecord(checks.database) ? checks.database : null;
  const readyOk =
    ready.status === 200 &&
    readyBody?.status === "ready" &&
    database?.status === "up" &&
    migrations?.status === "up" &&
    migrations.ledger === "HEALTH" &&
    migrations.applied === args.expectedMigrationCount &&
    migrations.latest === args.expectedLatestMigration &&
    migrations.expected_fingerprint === args.expectedMigrationFingerprint &&
    migrations.ledger_fingerprint === args.expectedMigrationFingerprint;
  results.push({
    verdict: readyOk ? "PASS" : ready.status === 0 ? "NOT_VERIFIED" : "FAIL",
    status: ready.status || null,
    detail: {
      check: "HEALTH_BACKEND_DATABASE_AND_MIGRATION_READINESS",
      observed: readyOk ? "READY_CURRENT" : "NOT_READY_OR_STALE",
      expectedMigrationCount: args.expectedMigrationCount,
      expectedLatestMigration: args.expectedLatestMigration,
    },
  });

  for (const path of ["/auth/me", "/api/patients"]) {
    const guarded = await probeJson(`${args.origin}${path}`);
    results.push({
      verdict: guarded.status === 401 ? "PASS" : guarded.status === 0 ? "NOT_VERIFIED" : "FAIL",
      status: guarded.status || null,
      detail: {
        check: "HEALTH_BACKEND_AUTHENTICATION_ENFORCED",
        path,
        observed: guarded.status === 401 ? "UNAUTHENTICATED_DENIED" : "UNEXPECTED",
      },
    });
  }
  return results;
}
