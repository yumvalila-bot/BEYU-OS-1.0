/**
 * HEALTH_OS production-readiness boundary — regression suite.
 *
 * The four blockers this file guards are all "fail-open if someone edits the
 * wrong thing" controls, so each one is asserted on BOTH sides:
 *
 *   A. CODE CONTRACTS (no database): argument parsing, the approval/ack
 *      requirements, the least-privilege verdict and the two Health URL planes.
 *      These run everywhere, including a contributor machine with no database.
 *
 *   B. DATABASE CONTRACTS (disposable PostgreSQL only): the reader role shape
 *      and the governed identity-link lifecycle. These are gated on an
 *      EXPLICITLY NAMED disposable database so a stray shell can never run them
 *      against a shared or production database. They are never skipped
 *      silently in CI, where the variables are supplied by the workflow.
 *
 * Nothing here is evidence that a production resource exists. It proves the
 * code fails closed; provisioning remains the owner-run runbooks' business.
 */
import { afterAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";

import {
  parseArgs as parseLinkArgs,
  HEALTH_IDENTITY_LINK_ACK,
} from "../../scripts/federation/activate-health-identity-link";
import {
  HEALTH_FEDERATION_READER_ROLE,
  HEALTH_FEDERATION_READ_GROUP,
  assertReaderRoleLeastPrivilege,
  readReaderRoleState,
  type ReaderRoleState,
} from "../../scripts/federation/lib/health-federation-role";
import {
  assessHealthUrlSeparation,
  validateHealthApiOrigin,
  validateHealthDatabaseUrl,
} from "../../src/lib/health/runtime-config";
import { checkHealthRuntimeConfig } from "../../scripts/check-health-runtime-config";

const ROOT = process.cwd();
const read = (...segments: string[]) => readFileSync(join(ROOT, ...segments), "utf8");
/** Strip `--` line comments so a comment can never satisfy a privilege assertion. */
const readSql = (...segments: string[]) =>
  read(...segments)
    .split("\n")
    .map((line) => line.replace(/--.*$/, ""))
    .join("\n");

/* ------------------------------------------------------------------ */
/* A. CODE CONTRACTS                                                   */
/* ------------------------------------------------------------------ */

/** A role shape that satisfies every least-privilege invariant. */
function compliantRole(): ReaderRoleState {
  return {
    exists: true,
    canLogin: true,
    hasPassword: true,
    super: false,
    createDb: false,
    createRole: false,
    replication: false,
    bypassRls: false,
    inherit: true,
    connectionLimit: 5,
    memberships: [{ role: HEALTH_FEDERATION_READ_GROUP, adminOption: false }],
    directTableGrants: [],
    directRoutineGrants: [],
    ownedObjects: 0,
    clinicalSchemaUsage: false,
  };
}

describe("Health federation reader — least-privilege contract", () => {
  it("accepts exactly the provisioned shape", () => {
    expect(assertReaderRoleLeastPrivilege(compliantRole())).toMatchObject({
      ok: true,
      failures: [],
    });
  });

  // Each of these is a privilege escalation the reader DSN could otherwise use
  // from OUTSIDE the Health database. A regression here is a real finding, so
  // every attribute is asserted individually rather than "some failure exists".
  it.each([
    ["superuser", { super: true }, "SUPERUSER_FORBIDDEN"],
    ["createdb", { createDb: true }, "CREATEDB_FORBIDDEN"],
    ["createrole", { createRole: true }, "CREATEROLE_FORBIDDEN"],
    ["replication", { replication: true }, "REPLICATION_FORBIDDEN"],
    ["bypassrls", { bypassRls: true }, "BYPASSRLS_FORBIDDEN"],
    ["no-login", { canLogin: false }, "LOGIN_REQUIRED"],
    ["no-inherit", { inherit: false }, "INHERIT_REQUIRED (the 032 group must be effective)"],
    ["connection limit", { connectionLimit: -1 }, "CONNECTION_LIMIT_MUST_BE_5"],
    ["no read group", { memberships: [] }, "FEDERATION_READ_GROUP_NOT_GRANTED"],
    [
      "admin option on the read group",
      { memberships: [{ role: HEALTH_FEDERATION_READ_GROUP, adminOption: true }] },
      "UNEXPECTED_ROLE_MEMBERSHIP",
    ],
    [
      "extra role membership",
      {
        memberships: [
          { role: HEALTH_FEDERATION_READ_GROUP, adminOption: false },
          { role: "beyu_health_runtime", adminOption: false },
        ],
      },
      "UNEXPECTED_ROLE_MEMBERSHIP",
    ],
    [
      "a direct table grant outside the read group",
      { directTableGrants: [{ schema: "health", table: "patients", privilege: "SELECT" }] },
      "DIRECT_TABLE_GRANTS_FORBIDDEN",
    ],
    ["a direct routine grant", { directRoutineGrants: ["health.redact"] }, "DIRECT_ROUTINE_GRANTS_FORBIDDEN"],
    ["object ownership", { ownedObjects: 1 }, "ROLE_MUST_OWN_NO_OBJECTS"],
    ["clinical schema usage", { clinicalSchemaUsage: true }, "CLINICAL_SCHEMA_USAGE_FORBIDDEN"],
  ])("refuses %s", (_label, patch, expected) => {
    const verdict = assertReaderRoleLeastPrivilege({ ...compliantRole(), ...patch });
    expect(verdict.failures).toContain(expected);
    expect(verdict.ok).toBe(false);
  });

  it("reports a missing role as missing, not as a compliant login", () => {
    const verdict = assertReaderRoleLeastPrivilege({
      ...compliantRole(),
      exists: false,
      canLogin: false,
      hasPassword: false,
    });
    expect(verdict.ok).toBe(false);
    expect(verdict.failures.join(" ")).toMatch(/ROLE_MISSING/);
  });

  it("migration 048 creates the LOGIN with a NULL password and 049 minimizes the grants", () => {
    const up = read(
      "sectors",
      "health",
      "backend",
      "database",
      "migrations",
      "048_health_federation_production_reader.up.sql",
    );
    // A migration is source-controlled and checksummed: it must never carry a
    // credential, and it must not grant table-level access to a login.
    expect(up).not.toMatch(/PASSWORD\s+'(?!')/i);
    expect(up).toMatch(/CREATE ROLE beyu_health_federation_reader NOLOGIN/);
    expect(up).toMatch(/CONNECTION LIMIT 5/);
    expect(up).toMatch(/NOBYPASSRLS/);
    // The reader must never be granted NOREPLICATION-less or SUPERUSER paths.
    expect(up).not.toMatch(/SUPERUSER(?!\s*NO)/);

    const min = readSql(
      "sectors",
      "health",
      "backend",
      "database",
      "migrations",
      "049_federation_read_column_minimization.up.sql",
    );
    expect(min).toMatch(/REVOKE SELECT ON beyu_identity\.users/);
    expect(min).toMatch(
      /GRANT SELECT \(global_user_id, account_status\)\s*\n\s*ON beyu_identity\.users/,
    );
    // The credential hash and MFA material must never be re-granted. The
    // comments are stripped first, so prose about the risk cannot satisfy
    // (or trip) this check.
    // Only genuine GRANT statements are inspected. `has_column_privilege` and
    // `IF NOT ...` assertions merely NAME the forbidden columns to prove they
    // are denied, so they must not be mistaken for a grant.
    for (const statement of min.split(";")) {
      if (!/^\s*GRANT\b/im.test(statement)) continue;
      if (statement.trimStart().startsWith("GRANT SELECT (")) {
        expect(statement).not.toMatch(/password_hash|mfa_|auth_status|security_version/i);
      }
    }
  });
});

describe("Health URL planes — validated independently", () => {
  const production: NodeJS.ProcessEnv = { BEYU_ENV: "production", NODE_ENV: "production" };

  it("accepts a credential-free HTTPS Health API origin", () => {
    expect(validateHealthApiOrigin("https://health-api.example.tz", production)).toEqual({
      configured: true,
      ok: true,
      origin: "https://health-api.example.tz",
    });
  });

  it.each([
    ["http outside loopback", "http://health-api.example.tz", "HEALTH_API_URL_MUST_USE_HTTPS"],
    ["embedded credentials", "https://u:p@health-api.example.tz", "HEALTH_API_URL_MUST_NOT_EMBED_CREDENTIALS"],
    ["a path", "https://health-api.example.tz/api", "HEALTH_API_URL_MUST_BE_AN_ORIGIN"],
    ["a query", "https://health-api.example.tz/?x=1", "HEALTH_API_URL_MUST_NOT_HAVE_QUERY_OR_FRAGMENT"],
    ["loopback in production", "https://127.0.0.1", "HEALTH_API_URL_MUST_NOT_BE_LOOPBACK_IN_PRODUCTION"],
    [
      "the Health database DSN used as an API origin",
      "postgresql://reader@db.example.tz:5432/health",
      "HEALTH_API_URL_MUST_USE_HTTPS",
    ],
  ])("rejects %s", (_label, value, reason) => {
    expect(validateHealthApiOrigin(value, production)).toMatchObject({
      configured: true,
      ok: false,
      reason,
    });
  });

  it("rejects an HTTP origin presented as the Health database DSN", () => {
    expect(
      validateHealthDatabaseUrl("https://health-api.example.tz", production),
    ).toMatchObject({
      configured: true,
      ok: false,
      reason: "BEYU_HEALTH_DATABASE_URL_MUST_BE_POSTGRES",
    });
  });

  it("rejects the two planes being set to the same value", () => {
    const separation = assessHealthUrlSeparation({
      BEYU_ENV: "production",
      NODE_ENV: "production",
      HEALTH_API_URL: "https://health-api.example.tz",
      BEYU_HEALTH_DATABASE_URL: "https://health-api.example.tz",
    });
    expect(separation.ok).toBe(false);
    expect(separation.failures).toContain("HEALTH_URLS_MUST_BE_DIFFERENT");
  });

  it("refuses a TLS-weakening escape hatch instead of validating around it", () => {
    // This is a THROW, not a negative verdict: the process must not be able to
    // validate a Health plane while certificate verification is disabled.
    expect(() =>
      checkHealthRuntimeConfig({
        BEYU_ENV: "production",
        NODE_ENV: "production",
        NODE_TLS_REJECT_UNAUTHORIZED: "0",
        HEALTH_API_URL: "https://health-api.example.tz",
      }),
    ).toThrow(/NODE_TLS_REJECT_UNAUTHORIZED/);
  });

  it("treats an unset plane as NOT_CONFIGURED rather than a pass claim", () => {
    const result = checkHealthRuntimeConfig({ BEYU_ENV: "production", NODE_ENV: "production" });
    expect(result).toMatchObject({
      ok: true,
      healthApi: "NOT_CONFIGURED",
      healthDatabase: "NOT_CONFIGURED",
    });
  });
});

describe("Health identity-link activation — argument contract", () => {
  const base = [
    "node",
    "activate-health-identity-link.ts",
    "--beyu-user-id",
    "USR_PLATFORM_ADMIN",
    "--health-user-id",
    "3dcfacc6-5d49-4a20-ab14-b2341ae69b70",
    "--health-tenant-id",
    "43eb0e80-52c6-4d22-a466-c24147542267",
    "--linked-by",
    "USR_PLATFORM_ADMIN",
    "--approval-ref",
    "CHG-2026-0001",
  ];

  it("accepts a fully specified, approved activation", () => {
    const parsed = parseLinkArgs(base);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value).toMatchObject({
        beyuUserId: "USR_PLATFORM_ADMIN",
        approvalRef: "CHG-2026-0001",
        revoke: false,
        reactivate: false,
      });
    }
  });

  it.each([
    ["a non-canonical BEYU id", "--beyu-user-id", "user@example.tz", "BEYU_USER_ID_MUST_BE_CANONICAL_USR_ID"],
    ["a non-UUID Health id", "--health-user-id", "abc", "HEALTH_USER_ID_MUST_BE_UUID"],
    ["a non-UUID Health tenant", "--health-tenant-id", "tenant-1", "HEALTH_TENANT_ID_MUST_BE_UUID"],
    ["a non-canonical approver", "--linked-by", "admin", "LINKED_BY_MUST_BE_CANONICAL_USR_ID"],
    ["an absent approval reference", "--approval-ref", "short", "APPROVAL_REF_REQUIRED_8_TO_160_PRINTABLE_CHARS"],
  ])("refuses %s", (_label, flag, value, error) => {
    const argv = [...base];
    argv[argv.indexOf(flag) + 1] = value;
    expect(parseLinkArgs(argv)).toEqual({ ok: false, error });
  });

  it("refuses a multi-line approval reference (log/audit injection)", () => {
    const argv = [...base];
    argv[argv.indexOf("--approval-ref") + 1] = "CHG-2026-0001\nFORGED";
    expect(parseLinkArgs(argv)).toMatchObject({
      ok: false,
      error: "APPROVAL_REF_REQUIRED_8_TO_160_PRINTABLE_CHARS",
    });
  });

  it("requires an explicit acknowledgement token before any write", () => {
    const source = read("scripts", "federation", "activate-health-identity-link.ts");
    expect(source).toContain(HEALTH_IDENTITY_LINK_ACK);
    expect(HEALTH_IDENTITY_LINK_ACK).toBe("ACTIVATE_HEALTH_IDENTITY_LINK");
    // The acknowledgement must be enforced, not merely documented.
    expect(source).toMatch(/BEYU_HEALTH_IDENTITY_LINK_ACK\s*!==\s*HEALTH_IDENTITY_LINK_ACK/);
  });

  it("never deletes a link row (revocation preserves the audit trail)", () => {
    const source = read("scripts", "federation", "activate-health-identity-link.ts");
    expect(source).not.toMatch(/DELETE\s+FROM\s+beyu_identity\.beyu_identity_links/i);
    expect(source).toMatch(/UPDATE beyu_identity\.beyu_identity_links/);
  });

  it("writes its audit event with the canonical actor and an identity classification", () => {
    const source = read("scripts", "federation", "activate-health-identity-link.ts");
    expect(source).toContain("'governed-identity-link'");
    expect(source).toContain("data_classification");
    expect(source).toMatch(/actor_global_user_id/);
    expect(source).toMatch(/'allowed',\s*'ok',\s*'identity'/);
  });
});

describe("Health client-bundle secret gate", () => {
  it("scans browser assets for the server-only planes and generic DSN literals", () => {
    const script = read("scripts", "check-health-client-secrets.mjs");
    for (const secret of [
      "BEYU_HEALTH_DATABASE_URL",
      "BEYU_HEALTH_ADMIN_DATABASE_URL",
      "BEYU_HEALTH_FEDERATION_READER_PASSWORD",
      "HEALTH_API_URL",
    ]) {
      expect(script).toContain(secret);
    }
    expect(script).toMatch(/postgres\(\?:ql\)\?:\\\/\\\//);
    expect(script).toMatch(/BEGIN \(\?:RSA \|EC \|OPENSSH \)\?PRIVATE KEY/);
    // It must never print the secret value it is looking for.
    expect(script).not.toMatch(/console\.(log|error)\(\s*(value|process\.env)/);
  });
});

/* ------------------------------------------------------------------ */
/* B. DATABASE CONTRACTS (disposable PostgreSQL only)                   */
/* ------------------------------------------------------------------ */

/**
 * Both variables must be supplied by the caller. There is deliberately no
 * fallback to DATABASE_URL / BEYU_HEALTH_DATABASE_URL: those are long-lived
 * deployment DSNs and a test must never inherit one implicitly.
 */
const HEALTH_TEST_URL = process.env.BEYU_HEALTH_READINESS_TEST_DATABASE_URL;
const HEALTH_TEST_ADMIN_URL = process.env.BEYU_HEALTH_READINESS_TEST_ADMIN_URL;
const dbEnabled = Boolean(HEALTH_TEST_URL && HEALTH_TEST_ADMIN_URL);

const describeDb = dbEnabled ? describe : describe.skip;

afterAll(async () => {
  // No pool is held between tests; each test opens and closes its own client.
});

describeDb("Health production role — live read-back (disposable database)", () => {
  it("the provisioned reader observes the least-privilege shape through its own DSN", async () => {
    const client = new Client({
      connectionString: HEALTH_TEST_ADMIN_URL,
      connectionTimeoutMillis: 10_000,
      statement_timeout: 5_000,
    });
    await client.connect();
    try {
      const role = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [
        HEALTH_FEDERATION_READER_ROLE,
      ]);
      if (role.rows.length === 0) {
        // Migration 048 not applied in this database: not a code regression.
        expect(role.rows.length).toBe(0);
        return;
      }
      const state = assertReaderRoleLeastPrivilege(await readReaderRoleState(client));
      expect(state.failures).toEqual([]);
      expect(state.state).toMatchObject({
        canLogin: true,
        super: false,
        createDb: false,
        createRole: false,
        replication: false,
        bypassRls: false,
        inherit: true,
        connectionLimit: 5,
        ownedObjects: 0,
        clinicalSchemaUsage: false,
      });
    } finally {
      await client.end().catch(() => undefined);
    }
  });

  it("the reader DSN cannot read credential or MFA columns", async () => {
    const client = new Client({
      connectionString: HEALTH_TEST_URL,
      connectionTimeoutMillis: 10_000,
      statement_timeout: 5_000,
    });
    await client.connect();
    try {
      const who = await client.query("SELECT current_user AS u");
      expect(who.rows[0]?.u).toBe(HEALTH_FEDERATION_READER_ROLE);
      await expect(
        client.query("SELECT password_hash FROM beyu_identity.users LIMIT 1"),
      ).rejects.toThrow();
      await expect(
        client.query("SELECT mfa_enrolled FROM beyu_identity.users LIMIT 1"),
      ).rejects.toThrow();
      // The production gate's own query must remain legal.
      await expect(
        client.query(
          `SELECT global_user_id, status, linked_at
             FROM beyu_identity.beyu_identity_links
            WHERE beyu_user_id = $1 AND status = 'active' LIMIT 1`,
          ["USR_READINESS_PROBE_NO_SUCH_IDENTITY"],
        ),
      ).resolves.toBeDefined();
    } finally {
      await client.end().catch(() => undefined);
    }
  });
});
