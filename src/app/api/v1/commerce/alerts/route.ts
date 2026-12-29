import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { commerceAlerts } from "@/db/schema";
import { guarded, apiOk, apiError } from "@/lib/api";
import { disposeCommerceAlert } from "@/lib/commerce/service";

const disposeSchema = z.object({
  alertId: z.string().min(1),
  status: z.enum(["ACKNOWLEDGED", "RESOLVED", "DISMISSED"]),
});

export async function GET(request: Request) {
  return guarded(
    request,
    { permission: "commerce:read", action: "COMMERCE_ALERTS_LIST", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const alerts = await db
        .select()
        .from(commerceAlerts)
        .where(eq(commerceAlerts.tenantId, ctx.principal.tenantId))
        .orderBy(desc(commerceAlerts.createdAt))
        .limit(100);
      return apiOk({ alerts }, ctx.traceId, 200, ctx.correlationId);
    },
  );
}

export async function PATCH(request: Request) {
  return guarded(
    request,
    { permission: "commerce:alert.manage", action: "COMMERCE_ALERT_DISPOSE", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const body = disposeSchema.safeParse(await request.json());
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid alert disposition payload", 422, ctx.traceId, body.error.flatten());
      const alert = await disposeCommerceAlert(
        { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId },
        body.data,
      );
      return apiOk({ alert }, ctx.traceId, 200, ctx.correlationId);
    },
  );
}
