import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { distributionSettlements } from "@/db/schema";
import { guarded, apiOk, apiError } from "@/lib/api";
import { approveSettlement, prepareSettlement } from "@/lib/distribution/service";

const prepareSchema = z.object({
  legalEntityId: z.string().min(1),
  settlementType: z.enum(["AGENT_COMMISSION", "SUPPLIER_RECONCILIATION"]),
  agentId: z.string().nullable().optional(),
  supplierId: z.string().nullable().optional(),
  periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  currency: z.string().length(3),
  grossAmountMinor: z.string().regex(/^\d+$/),
  deductionsMinor: z.string().regex(/^\d+$/).optional(),
  evidenceRef: z.string().nullable().optional(),
  idempotencyKey: z.string().min(4).max(160),
  submit: z.boolean().optional(),
  isSimulated: z.boolean().optional(),
});

const approveSchema = z.object({ settlementId: z.string().min(1) });

export async function GET(request: Request) {
  return guarded(
    request,
    { permission: "distribution:read", action: "DISTRIBUTION_SETTLEMENTS_LIST", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const settlements = await db
        .select()
        .from(distributionSettlements)
        .where(eq(distributionSettlements.tenantId, ctx.principal.tenantId))
        .orderBy(desc(distributionSettlements.createdAt))
        .limit(100);
      return apiOk({ settlements }, ctx.traceId, 200, ctx.correlationId);
    },
  );
}

export async function POST(request: Request) {
  return guarded(
    request,
    { permission: "distribution:settlement.prepare", action: "DISTRIBUTION_SETTLEMENT_PREPARE", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const body = prepareSchema.safeParse(await request.json());
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid settlement payload", 422, ctx.traceId, body.error.flatten());
      const settlement = await prepareSettlement(
        { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId },
        body.data,
      );
      return apiOk({ settlement }, ctx.traceId, 201, ctx.correlationId);
    },
  );
}

export async function PATCH(request: Request) {
  return guarded(
    request,
    { permission: "distribution:settlement.approve", action: "DISTRIBUTION_SETTLEMENT_APPROVE", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const body = approveSchema.safeParse(await request.json());
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid settlement approval payload", 422, ctx.traceId, body.error.flatten());
      const settlement = await approveSettlement(
        { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId },
        body.data.settlementId,
      );
      return apiOk({ settlement }, ctx.traceId, 200, ctx.correlationId);
    },
  );
}
