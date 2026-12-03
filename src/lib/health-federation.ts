/**
 * BEYU OS — least-privilege READ path into the Health database (federation gate).
 *
 * WHY THIS EXISTS
 *   The Health sector owns its own database. The canonical BEYU control plane
 *   must answer exactly one question about it — "is this canonical BEYU user
 *   linked, and is the link ACTIVE?" — without ever reading clinical data, and
 *   without ever holding Health write authority. This module is the ONE
 *   connection that answers that question:
 *
 *   - A dedicated login role (`beyu_health_federation_reader`) granted ONLY
 *     `beyu_health_federation_read` (health migration 032): SELECT on
 *     `beyu_identity.users`, `beyu_identity.beyu_identity_links`,
 *     `beyu_identity.tenants` and EXECUTE on `tenant_matches_boundary`.
 *     NO writes; subject to RLS; cannot see any clinical table (schema is
 *     not granted).
 *   - The connection string comes from `BEYU_HEALTH_DATABASE_URL` — server-only,
 *     never `NEXT_PUBLIC_*`, never committed. Missing/unset ⇒ every caller
 *     of this module MUST fail closed (see health-os-authorization.ts).
 *
 * FAILURE SEMANTICS
 *   Any error — missing configuration, unreachable database, authentication
 *   failure, query error, malformed row — throws. Callers map that to their
 *   fail-closed outcome. Nothing in here ever returns "authorized".
 *
 * OPERATIONAL NOTES
 *   - `beyu_identity_links.status = 'active'` is the ONLY authorizing state
 *     (Health migration 031: active | revoked | expired).
 *   - The query is single-row, parameterized and bounded (`LIMIT 1`,
 *     `statement_timeout`), suitable for a request-path authorization check.
 *   - The linked Health account must itself be `account_status='active`.
 *     A revoked link OR a disabled/suspended sector account denies; a link
 *     row alone is not authority. The canonical BEYU account is independently
 *     required to be ACTIVE by the caller's session resolution, and the
 *     Health backend re-checks canonical status on login/refresh/request.
 *   - No PHI is reachable: no clinical table is queried, selected, joined or
 *     logged. Identifiers are never logged.
 */
import { Pool } from "pg";
import { buildPgConnectionConfig } from "@/db/tls";

export type HealthFederationLink = {
  globalUserId: string;
  status: string;
  linkedAt: Date;
};

// Cache the pool across invocations on this Node process (Vercel reuses the
// container; the pool is small by design). Never created at import time.
declare global {
  var __beyuHealthFederationPool: Pool | undefined;
}

function federationPool(): Pool {
  const existing = globalThis.__beyuHealthFederationPool;
  if (existing) return existing;
  const url = process.env.BEYU_HEALTH_DATABASE_URL;
  if (!url) {
    // Fail closed, in the caller's terms (callers catch and refuse).
    throw new Error("Health federation reader is not configured");
  }
  const { connectionString, ssl } = buildPgConnectionConfig(url, "BEYU_HEALTH_DATABASE_URL");
  const created = new Pool({
    connectionString,
    ssl,
    max: 3,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 5_000,
  });
  globalThis.__beyuHealthFederationPool = created;
  return created;
}

/**
 * Return the ACTIVE federation link for a canonical BEYU user id, or `null`
 * when none exists. Throws on any infrastructure failure — the caller must
 * treat a throw as "unavailable" (fail closed), never as "linked".
 */
export async function findActiveFederationLink(
  beyuUserId: string,
): Promise<HealthFederationLink | null> {
  const result = await federationPool().query(
    `SELECT global_user_id, status, linked_at
       FROM beyu_identity.beyu_identity_links
      WHERE beyu_user_id = $1
        AND status = 'active'
        AND EXISTS (
          SELECT 1
            FROM beyu_identity.users u
           WHERE u.global_user_id = beyu_identity_links.global_user_id
             AND u.account_status = 'active'
        )
      LIMIT 1`,
    [beyuUserId],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    globalUserId: row.global_user_id as string,
    status: row.status as string,
    linkedAt: row.linked_at as Date,
  };
}
