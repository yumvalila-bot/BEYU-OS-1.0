/**
 * BEYU OS — Device registration endpoint (X10THINK P0).
 *
 * POST /api/v1/devices/register — pair the CALLER'S OWN device with their one
 * canonical GlobalUserID. Online, authenticated, audited; a disconnected
 * device can never do this (`DEVICE_REGISTRATION_CHANGE` is PROHIBITED
 * offline). Trust confers no permission.
 *
 * Accepts the session cookie (web/PWA) or a Bearer token (Flutter/desktop) —
 * one canonical session infrastructure, two transports.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, apiOk } from "@/lib/api";
import { ID_PREFIX, newId } from "@/lib/ids";
import { DeviceRegistryError, DEVICE_PLATFORMS, registerDevice } from "@/lib/offline/device-registry";
import { resolveDeviceEndpointSession } from "@/lib/offline/device-session";
import { withDatabaseRlsContext } from "@/lib/tenant-scope";

export const dynamic = "force-dynamic";

const BODY = z.object({
  deviceName: z.string().min(1).max(120),
  platform: z.enum(DEVICE_PLATFORMS),
  /** Client-declared device material; stored ONLY as a SHA-256 hash. */
  fingerprint: z.string().min(16).max(512),
});

export async function POST(request: Request): Promise<NextResponse> {
  const traceId = newId(ID_PREFIX.event);

  const session = await resolveDeviceEndpointSession(request);
  if (!session) return apiError("UNAUTHORIZED", "Authentication required", 401, traceId);

  let body: z.infer<typeof BODY>;
  try {
    body = BODY.parse(await request.json());
  } catch {
    return apiError("VALIDATION_FAILED", "deviceName, platform and fingerprint are required.", 422, traceId);
  }

  try {
    const result = await withDatabaseRlsContext([session.tenantId], false, () =>
      registerDevice(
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
    return apiOk({ device: result.device, created: result.created }, traceId);
  } catch (error) {
    if (error instanceof DeviceRegistryError) {
      const status = error.code === "DEVICE_PREVIOUSLY_REVOKED" ? 403 : 422;
      return apiError(error.code, error.message, status, traceId);
    }
    return apiError("INTERNAL", "Device registration failed.", 500, traceId);
  }
}
