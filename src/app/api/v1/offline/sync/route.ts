/**
 * BEYU OS — Offline sync acceptance gate (X10THINK P0/P1).
 *
 * POST /api/v1/offline/sync — the PREFLIGHT acceptance gate for a device's
 * provisional mutation queue. For each queued envelope it:
 *
 *   1. resolves the device's trust from the AUTHORITATIVE registry
 *      (`deviceRevoked` is never a client claim),
 *   2. loads the device's CURRENT offline authorization window,
 *   3. evaluates `evaluateOfflineMutation` — closed registry, PROHIBITED
 *      refused, staleness/clock-skew/queue-depth enforced,
 *   4. returns a per-envelope verdict plus the revalidation contract.
 *
 * WHAT THIS ENDPOINT IS NOT: it commits NOTHING. An ACCEPTED verdict means
 * "this envelope may now be presented to its domain's own authenticated,
 * tenant-scoped, audited endpoint" (e.g. the Agriculture sync envelope). No
 * synchronization engine authorizes a business transaction — that remains the
 * domain workflow's job, with every AUTHORITATIVE_REVALIDATION_CHECK.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, apiOk } from "@/lib/api";
import { recordAudit } from "@/lib/audit";
import { ID_PREFIX, newId } from "@/lib/ids";
import { getDeviceTrust } from "@/lib/offline/device-registry";
import { resolveDeviceEndpointSession } from "@/lib/offline/device-session";
import { AUTHORITATIVE_REVALIDATION_CHECKS, evaluateOfflineMutation } from "@/lib/offline/policy";
import { withDatabaseRlsContext } from "@/lib/tenant-scope";

export const dynamic = "force-dynamic";

const ENVELOPE = z.object({
  envelopeId: z.string().min(1).max(128),
  actionId: z.string().min(1).max(120),
  occurredAt: z.string().min(1).max(64),
  expectedRecordVersion: z.number().int().nullable(),
  payloadHash: z.string().regex(/^[0-9a-f]{64}$/),
  offlineAuthorizationId: z.string().min(1).max(64).nullable(),
});

const BODY = z.object({
  deviceId: z.string().min(1).max(64),
  mutations: z.array(ENVELOPE).min(1).max(500),
});

export async function POST(request: Request): Promise<NextResponse> {
  const traceId = newId(ID_PREFIX.event);

  const session = await resolveDeviceEndpointSession(request);
  if (!session) return apiError("UNAUTHORIZED", "Authentication required", 401, traceId);

  let body: z.infer<typeof BODY>;
  try {
    body = BODY.parse(await request.json());
  } catch {
    return apiError("VALIDATION_FAILED", "deviceId and a non-empty mutations array are required.", 422, traceId);
  }

  const result = await withDatabaseRlsContext([session.tenantId], false, async () => {
    const trust = await getDeviceTrust(session.tenantId, body.deviceId);
    const now = new Date().toISOString();

    const verdicts = body.mutations.map((mutation) => {
      const decision = evaluateOfflineMutation({
        actionId: mutation.actionId,
        principal: { userId: session.userId, tenantId: session.tenantId, sessionValid: true },
        deviceId: body.deviceId,
        // Authoritative registry answer — an unknown device counts as revoked.
        deviceRevoked: trust.revoked || !trust.exists,
        offlineAuthorization: trust.activeAuthorization
          ? { issuedAt: trust.activeAuthorization.issuedAt, expiresAt: trust.activeAuthorization.expiresAt }
          : null,
        queueDepth: body.mutations.length,
        occurredAt: mutation.occurredAt,
        now,
      });

      // The declared window must BE the registry's window: an envelope that
      // names a different authorization than the device's current one is
      // refused rather than trusted.
      const authorizationMismatch =
        decision.allowed &&
        mutation.offlineAuthorizationId !== null &&
        mutation.offlineAuthorizationId !== (trust.activeAuthorization?.id ?? null);

      // The action must be inside the issued scope, not merely OFFLINE_SAFE.
      const outsideScope =
        decision.allowed &&
        trust.activeAuthorization !== null &&
        !trust.activeAuthorization.scopeActionIds.includes(mutation.actionId);

      if (authorizationMismatch || outsideScope) {
        return {
          envelopeId: mutation.envelopeId,
          actionId: mutation.actionId,
          accepted: false,
          verdict: "DENIED_MISSING_CONTEXT" as const,
          reason: authorizationMismatch ? "OFFLINE_AUTHORIZATION_MISMATCH" : "ACTION_OUTSIDE_AUTHORIZED_SCOPE",
          explanation: authorizationMismatch
            ? "The envelope declares an offline authorization that is not the device's current window."
            : "The action is not inside the scope the offline authorization was issued for.",
          revalidation: AUTHORITATIVE_REVALIDATION_CHECKS,
        };
      }

      return {
        envelopeId: mutation.envelopeId,
        actionId: mutation.actionId,
        accepted: decision.allowed,
        verdict: decision.verdict,
        reason: decision.reason,
        explanation: decision.explanation,
        revalidation: decision.revalidation,
      };
    });

    const acceptedCount = verdicts.filter((v) => v.accepted).length;

    await recordAudit({
      tenantId: session.tenantId,
      actorUserId: session.userId,
      action: "OFFLINE_SYNC_PREFLIGHT",
      objectType: "DEVICE",
      objectId: body.deviceId,
      outcome: acceptedCount > 0 ? "SUCCESS" : "DENIED",
      reason: acceptedCount === verdicts.length ? "ALL_ACCEPTED" : `REFUSED:${verdicts.length - acceptedCount}`,
      newValue: {
        presented: verdicts.length,
        accepted: acceptedCount,
        refused: verdicts.length - acceptedCount,
      },
      traceId,
      ipAddress: request.headers.get("x-forwarded-for"),
      userAgent: request.headers.get("user-agent"),
    });

    return {
      deviceId: body.deviceId,
      deviceTrust: { exists: trust.exists, trustStatus: trust.trustStatus, revoked: trust.revoked },
      verdicts,
      commitContract:
        "An accepted envelope must still be presented to its domain's own authenticated endpoint; this gate commits nothing.",
    };
  });

  return apiOk(result, traceId);
}
