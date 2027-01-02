/**
 * BEYU OS — session resolution for the Device Trust endpoints (P0).
 *
 * Device pairing must work for BOTH canonical client families:
 *   - web/PWA surfaces authenticate with the session COOKIE
 *     (`resolvePrincipal`, the same resolver `guarded()` uses);
 *   - Flutter/desktop shells authenticate with a BEARER token issued by
 *     `/api/v1/auth/mobile/login` (the same canonical `sessions` row — one
 *     session infrastructure, two transports).
 *
 * This helper resolves EITHER transport against the ONE `sessions` table and
 * returns a minimal, server-resolved actor context. It never trusts a
 * client-declared tenant or user id, and it grants nothing: it only answers
 * "who is calling, in which tenant, and do they hold identity:user.manage".
 */
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { parties, sessions, tenants, users } from "@/db/schema";
import { can, clearanceForRoles, loadGrants, permissionsForRoles } from "@/lib/authz";
import { sha256 } from "@/lib/crypto";
import { resolvePrincipal } from "@/lib/session";

export type DeviceEndpointSession = {
  userId: string;
  tenantId: string;
  sessionId: string;
  mfaSatisfied: boolean;
  /** Whether the actor may administer OTHER users' devices. */
  canManageIdentity: boolean;
  clearance: string;
};

export async function resolveDeviceEndpointSession(request: Request): Promise<DeviceEndpointSession | null> {
  const authHeader = request.headers.get("authorization");

  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7);
    const [row] = await db
      .select({
        sessionId: sessions.id,
        userId: sessions.userId,
        tenantId: sessions.tenantId,
        mfaSatisfied: sessions.mfaSatisfied,
        userStatus: users.status,
        isServiceAccount: users.isServiceAccount,
        partyStatus: parties.status,
        tenantId2: tenants.id,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .innerJoin(parties, eq(parties.id, users.partyId))
      .innerJoin(tenants, eq(tenants.id, sessions.tenantId))
      .where(and(eq(sessions.tokenHash, sha256(token)), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date())))
      .limit(1);

    if (!row || row.userStatus !== "ACTIVE" || row.partyStatus !== "ACTIVE" || row.isServiceAccount) return null;

    const grants = await loadGrants(row.userId, row.tenantId);
    const roleCodes = [...new Set(grants.map((g) => g.code))];
    const permissions = permissionsForRoles(roleCodes);

    return {
      userId: row.userId,
      tenantId: row.tenantId,
      sessionId: row.sessionId,
      mfaSatisfied: row.mfaSatisfied,
      canManageIdentity: permissions.has("identity:user.manage"),
      clearance: clearanceForRoles(roleCodes),
    };
  }

  const principal = await resolvePrincipal();
  if (!principal) return null;
  return {
    userId: principal.userId,
    tenantId: principal.tenantId,
    sessionId: principal.sessionId,
    mfaSatisfied: principal.mfaSatisfied,
    canManageIdentity: can(principal, "identity:user.manage").allowed,
    clearance: principal.clearance,
  };
}
