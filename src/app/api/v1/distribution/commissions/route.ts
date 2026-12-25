import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { distributionCommissionPlans, distributionCommissions } from "@/db/schema";
import { guarded, apiOk, apiError } from "@/lib/api";
import {
  accrueCommissionForOrder,
  approveCommissionPlan,
  createCommissionPlan,
  reverseCommission,
} from "@/lib/distribution/service";

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("CREATE_PLAN"),
    legalEntityId: z.string().min(1),
    code: z.string().min(2).max(40),
    name: z.string().min(2).max(160),
    version: z.number().int().positive().optional(),
    ruleType: z.enum(["FIXED", "PERCENTAGE", "PRODUCT_SPECIFIC", "TIERED", "BONUS"]),
    agentTier: z.enum(["COMPANY_DIRECT", "MASTER_AGENT", "SUPER_AGENT", "AGENT"]).nullable().optional(),
    productId: z.string().nullable().optional(),
    currency: z.string().length(3),
    fixedAmountMinor: z.string().regex(/^\d+$/).optional(),
    rateBps: z.number().int().min(0).max(10_000).optional(),
    bonusThresholdUnits: z.number().int().positive().nullable().optional(),
    bonusAmountMinor: z.string().regex(/^\d+$/).optional(),
    effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  }),
  z.object({
    action: z.literal("ACCRUE"),
    orderId: z.string().min(1),
    agentId: z.string().min(1),
    planId: z.string().min(1),
    idempotencyKey: z.string().min(4).max(160),
    periodUnitsAchieved: z.number().int().nonnegative().optional(),
  }),
  z.object({
    action: z.literal("REVERSE"),
    commissionId: z.string().min(1),
    reason: z.string().min(3).max(300),
    idempotencyKey: z.string().min(4).max(160),
  }),
]);

const approveSchema = z.object({ planId: z.string().min(1) });

export async function GET(request: Request) {
  return guarded(
    request,
    { permission: "distribution:read", action: "DISTRIBUTION_COMMISSIONS_LIST", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const [plans, commissions] = await Promise.all([
        db.select().from(distributionCommissionPlans).where(eq(distributionCommissionPlans.tenantId, ctx.principal.tenantId)).orderBy(desc(distributionCommissionPlans.createdAt)),
        db.select().from(distributionCommissions).where(eq(distributionCommissions.tenantId, ctx.principal.tenantId)).orderBy(desc(distributionCommissions.createdAt)).limit(200),
      ]);
      return apiOk({ plans, commissions }, ctx.traceId, 200, ctx.correlationId);
    },
  );
}

export async function POST(request: Request) {
  return guarded(
    request,
    { permission: "distribution:commission.manage", action: "DISTRIBUTION_COMMISSION_MANAGE", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const body = postSchema.safeParse(await request.json());
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid commission payload", 422, ctx.traceId, body.error.flatten());
      const actor = { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId };
      if (body.data.action === "CREATE_PLAN") {
        const plan = await createCommissionPlan(actor, body.data);
        return apiOk({ plan }, ctx.traceId, 201, ctx.correlationId);
      }
      if (body.data.action === "ACCRUE") {
        const result = await accrueCommissionForOrder(actor, body.data);
        return apiOk(result, ctx.traceId, result.idempotentReplay ? 200 : 201, ctx.correlationId);
      }
      const reversal = await reverseCommission(actor, body.data);
      return apiOk({ reversal }, ctx.traceId, 201, ctx.correlationId);
    },
  );
}

export async function PATCH(request: Request) {
  return guarded(
    request,
    { permission: "distribution:commission.approve", action: "DISTRIBUTION_COMMISSION_PLAN_APPROVE", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const body = approveSchema.safeParse(await request.json());
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid commission plan approval payload", 422, ctx.traceId, body.error.flatten());
      const plan = await approveCommissionPlan(
        { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId },
        body.data.planId,
      );
      return apiOk({ plan }, ctx.traceId, 200, ctx.correlationId);
    },
  );
}
