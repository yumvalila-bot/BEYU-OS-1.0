/**
 * BEYU OS — Device revocation endpoint (X10THINK P0).
 *
 * POST /api/v1/devices/revoke — revoke a device and every outstanding offline
 * authorization it holds, atomically with the audit row. The owner may revoke
 * their own device; revoking ANOTHER user's device requires
 * `identity:user.manage`. Revocation history is never erased.
 *
 * A disconnected device cannot un-revoke itself: the registry is consulted on
 * the authoritative acceptance path, so a revoked device is refused on
 * reconnect — exactly the fail-closed gap the offline policy documents.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, apiOk } from "@/lib/api";
import { ID_PREFIX, newId } from "@/lib/ids";
import { DeviceRegistryError, revokeDevice } from "@/lib/offline/device-registry";
import { resolveDeviceEndpointSession } from "@/lib/offline/device-session";
import { withDatabaseRlsContext } from "@/lib/tenant-scope";

export const dynamic = "force-dynamic";

const BODY = z.object({
  deviceId: z.string().min(1).max(64),
  reason: z.string().min(1).max(500),
});

export async function POST(request: Request): Promise<NextResponse> {
  const traceId = newId(ID_PREFIX.event);

  const session = await resolveDeviceEndpointSession(request);
  if (!session) return apiError("UNAUTHORIZED", "Authentication required", 401, traceId);

  let body: z.infer<typeof BODY>;
  try {
    body = BODY.parse(await request.json());
  } catch {
    return apiError("VALIDATION_FAILED", "deviceId and reason are required.", 422, traceId);
  }

  try {
    const device = await withDatabaseRlsContext([session.tenantId], false, () =>
      revokeDevice(
        {
          tenantId: session.tenantId,
          userId: session.userId,
          traceId,
          ip: request.headers.get("x-forwarded-for"),
          userAgent: request.headers.get("user-agent"),
        },
        {
          deviceId: body.deviceId,
          reason: body.reason,
          // Server-resolved administrative capability — never a client claim.
          allowForeign: session.canManageIdentity,
        },
      ),
    );
    return apiOk({ device }, traceId);
  } catch (error) {
    if (error instanceof DeviceRegistryError) {
      const status = error.code === "DEVICE_NOT_FOUND" ? 404 : error.code === "DEVICE_NOT_OWNED" ? 403 : 422;
      return apiError(error.code, error.message, status, traceId);
    }
    return apiError("INTERNAL", "Device revocation failed.", 500, traceId);
  }
}
