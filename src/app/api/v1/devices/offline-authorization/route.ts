/**
 * BEYU OS — Offline authorization issuance endpoint (X10THINK P0).
 *
 * POST /api/v1/devices/offline-authorization — issue a ≤24h offline window for
 * the CALLER'S OWN TRUSTED device, scoped to OFFLINE_SAFE registry actions
 * only. The ceiling is clamped in code AND enforced by the 0109 database
 * CHECK constraint. Issuance happens online only and is audited atomically.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, apiOk } from "@/lib/api";
import { ID_PREFIX, newId } from "@/lib/ids";
import { DeviceRegistryError, issueOfflineAuthorization } from "@/lib/offline/device-registry";
import { resolveDeviceEndpointSession } from "@/lib/offline/device-session";
import { withDatabaseRlsContext } from "@/lib/tenant-scope";

export const dynamic = "force-dynamic";

const BODY = z.object({
  deviceId: z.string().min(1).max(64),
  actionIds: z.array(z.string().min(1).max(120)).min(1).max(32),
  /** Optional; clamped to the 24h policy maximum either way. */
  requestedDurationMs: z.number().int().positive().optional(),
});

export async function POST(request: Request): Promise<NextResponse> {
  const traceId = newId(ID_PREFIX.event);

  const session = await resolveDeviceEndpointSession(request);
  if (!session) return apiError("UNAUTHORIZED", "Authentication required", 401, traceId);

  let body: z.infer<typeof BODY>;
  try {
    body = BODY.parse(await request.json());
  } catch {
    return apiError("VALIDATION_FAILED", "deviceId and at least one actionId are required.", 422, traceId);
  }

  try {
    const authorization = await withDatabaseRlsContext([session.tenantId], false, () =>
      issueOfflineAuthorization(
        {
          tenantId: session.tenantId,
          userId: session.userId,
          traceId,
          ip: request.headers.get("x-forwarded-for"),
          userAgent: request.headers.get("user-agent"),
        },
        body,
      ),
    );
    return apiOk({ authorization }, traceId);
  } catch (error) {
    if (error instanceof DeviceRegistryError) {
      const status =
        error.code === "DEVICE_NOT_FOUND" ? 404
        : error.code === "DEVICE_NOT_OWNED" ? 403
        : error.code === "DEVICE_NOT_TRUSTED" ? 403
        : 422;
      return apiError(error.code, error.message, status, traceId);
    }
    return apiError("INTERNAL", "Offline authorization issuance failed.", 500, traceId);
  }
}
