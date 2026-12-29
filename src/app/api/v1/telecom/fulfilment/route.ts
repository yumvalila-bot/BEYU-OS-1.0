import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { telecomFulfilmentRequests } from "@/db/schema";
import { guarded, apiOk, apiError } from "@/lib/api";
import { executeTelecomFulfilment } from "@/lib/telecom/service";

const executeSchema = z.object({
  orderId: z.string().min(1),
  providerCode: z.enum(["VODACOM_TZ", "AIRTEL_TZ", "YAS_TZ", "HALOTEL_TZ", "AGGREGATOR_TZ", "MOCK_TELECOM_SANDBOX"]),
  idempotencyKey: z.string().min(4).max(160),
  simulateOutcome: z.enum(["SUCCEEDED", "FAILED", "TIMEOUT_AMBIGUOUS", "DEGRADED"]).optional(),
});

export async function GET(request: Request) {
  return guarded(
    request,
    { permission: "telecom:read", action: "TELECOM_FULFILMENT_LIST", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const requests = await db
        .select()
        .from(telecomFulfilmentRequests)
        .where(eq(telecomFulfilmentRequests.tenantId, ctx.principal.tenantId))
        .orderBy(desc(telecomFulfilmentRequests.createdAt))
        .limit(100);
      return apiOk({ requests }, ctx.traceId, 200, ctx.correlationId);
    },
  );
}

export async function POST(request: Request) {
  return guarded(
    request,
    { permission: "telecom:fulfilment.execute", action: "TELECOM_FULFILMENT_EXECUTE", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const body = executeSchema.safeParse(await request.json());
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid fulfilment payload", 422, ctx.traceId, body.error.flatten());
      const outcome = await executeTelecomFulfilment(
        { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId },
        body.data,
      );
      return apiOk(outcome, ctx.traceId, outcome.idempotentReplay ? 200 : 201, ctx.correlationId);
    },
  );
}
