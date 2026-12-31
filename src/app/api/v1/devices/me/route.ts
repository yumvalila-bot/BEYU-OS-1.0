/**
 * BEYU OS — Own-device inventory endpoint (X10THINK P0).
 *
 * GET /api/v1/devices/me — the CALLER'S devices and trust states. Read-only;
 * never another user's devices, whatever the caller's role. Accepts the
 * session cookie or a Bearer token.
 */
import { NextResponse } from "next/server";
import { apiError, apiOk } from "@/lib/api";
import { ID_PREFIX, newId } from "@/lib/ids";
import { listOwnDevices } from "@/lib/offline/device-registry";
import { resolveDeviceEndpointSession } from "@/lib/offline/device-session";
import { withDatabaseRlsContext } from "@/lib/tenant-scope";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  const traceId = newId(ID_PREFIX.event);

  const session = await resolveDeviceEndpointSession(request);
  if (!session) return apiError("UNAUTHORIZED", "Authentication required", 401, traceId);

  const devices = await withDatabaseRlsContext([session.tenantId], false, () =>
    listOwnDevices({ tenantId: session.tenantId, userId: session.userId, traceId }),
  );

  return apiOk({ devices }, traceId);
}
