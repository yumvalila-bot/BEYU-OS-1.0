/**
 * BEYU OS — Health OS Authorization Check
 *
 * Shared utility for checking if a canonical BEYU user has Health OS authorization.
 *
 * The canonical answer lives in the Health database
 * (`beyu_identity.beyu_identity_links`, created by Health migration 002; status
 * lifecycle by migration 031). The root control plane reads it through the
 * dedicated least-privilege federation reader (`src/lib/health-federation.ts`,
 * `BEYU_HEALTH_DATABASE_URL`, role `beyu_health_federation_reader` granted
 * `beyu_health_federation_read` — SELECT-only, subject to RLS; health migration
 * 032). It never touches the root database for this question: the root database
 * intentionally carries no `beyu_identity` schema.
 *
 * LIFECYCLE. Links carry `status` ∈ {active, revoked, expired} (Health migration
 * 031). Only `active` links authorize — the same rule the Health backend's own
 * bridge enforces (BeyuIdentityBridge.requireCanonicalLink). Revocation is a
 * status change, not a row delete, so a gate that ignores `status` would keep
 * authorizing revoked and expired identities. The predicate is part of the SQL
 * sent to the Health database — there is no application-side re-filter to drift.
 *
 * FAIL CLOSED, ALWAYS. Missing configuration, unreachable database, missing
 * table/role, or any query failure returns `AUTHORIZATION_SERVICE_UNAVAILABLE` —
 * never `true`. An absent link returns `NOT_LINKED`. Neither outcome confers
 * authority.
 */

import { findActiveFederationLink } from "@/lib/health-federation";

/** The only lifecycle status that authorizes (Health migration 031). */
export const ACTIVE_LINK_STATUS = "active";

// One sanitized process-level warning at most; never logs identifiers.
let warnedAuthorizationUnavailable = false;

export async function checkHealthOSAuthorization(beyuUserId: string): Promise<{
  authorized: boolean;
  sectorUserId?: string;
  linkedAt?: string;
  reason?: "NOT_LINKED" | "AUTHORIZATION_SERVICE_UNAVAILABLE";
}> {
  try {
    const link = await findActiveFederationLink(beyuUserId);

    if (!link) {
      return { authorized: false, reason: "NOT_LINKED" };
    }

    return {
      authorized: true,
      sectorUserId: link.globalUserId,
      linkedAt: link.linkedAt?.toISOString(),
    };
  } catch {
    // Health infrastructure is an availability fact, never evidence that the
    // identity is unlinked. Fail closed without logging query text, identifiers
    // or driver internals.
    if (!warnedAuthorizationUnavailable) {
      console.warn("Health OS authorization service unavailable; access is failing closed.");
      warnedAuthorizationUnavailable = true;
    }
    return { authorized: false, reason: "AUTHORIZATION_SERVICE_UNAVAILABLE" };
  }
}
