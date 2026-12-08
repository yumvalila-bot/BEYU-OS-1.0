import { z } from "zod";
import { guarded, parseBody, withIdempotency } from "@/lib/api";
import { createAllocationPolicy } from "@/lib/finance/cash-waterfall";
import type { AvailableLiquidityRule, CashObligationKind } from "@/lib/finance/cash-waterfall-core";
import { requireEntityScope } from "../_lib";

export const dynamic = "force-dynamic";

const StageSchema = z.object({
  sequence: z.number().int().min(1).max(100),
  stageCode: z.string().min(1).max(50),
  stageName: z.string().min(1).max(200),
  stageKind: z.enum([
    "STATUTORY_OBLIGATIONS",
    "PAYROLL_ESSENTIAL",
    "ESSENTIAL_OPERATIONS",
    "SUPPLIERS_CREDITORS",
    "DEBT_SERVICE",
    "MINIMUM_LIQUIDITY_RESERVE",
    "WORKING_CAPITAL",
    "CAPITAL_EXPENDITURE",
    "INTERCOMPANY_FUNDING",
    "AUTHORIZED_DISTRIBUTIONS",
    "CARRY_FORWARD",
  ]),
  coversKinds: z.array(z.string()).max(20),
  maxAllocationMinor: z.string().regex(/^\d{1,30}$/).nullable().optional(),
  minReserveFloorMinor: z.string().regex(/^\d{1,30}$/).nullable().optional(),
  percentageCapBps: z.number().int().min(0).max(10_000).nullable().optional(),
  eligibilityRef: z.string().max(200).nullable().optional(),
  legalOrContractualBasis: z.string().max(500).nullable().optional(),
  evidenceRef: z.string().max(200).nullable().optional(),
  mandatory: z.boolean(),
});

const Schema = z.object({
  legalEntityId: z.string().min(3).nullable().optional(),
  code: z.string().min(3).max(50),
  version: z.string().min(1).max(20),
  name: z.string().min(1).max(200),
  jurisdictionCode: z.string().min(2).max(50),
  currency: z.string().length(3),
  governingBasis: z.enum(["LAW", "AGREEMENT", "COVENANT", "ENTITY_POLICY"]),
  governingRef: z.string().min(1).max(200),
  availableLiquidityRule: z
    .object({
      requireReconciledOnly: z.boolean().optional(),
      includeAvailabilityKinds: z.array(z.string()).max(10).optional(),
    })
    .optional(),
  roundingPolicy: z.enum(["FLOOR", "HALF_AWAY_FROM_ZERO", "LARGEST_REMAINDER"]).optional(),
  residualStageCode: z.string().max(50).nullable().optional(),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  stages: z.array(StageSchema).min(1).max(20),
});

/**
 * POST /api/v1/finance/cash/policies
 * Create a DRAFT allocation policy. The stage order is governed DATA with its
 * governing basis (applicable law / agreement / covenant / approved entity
 * policy) recorded — never a hardcoded universal priority.
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:cash.policy",
      action: "finance.cash.policy.create",
      rateLimit: { limit: 30, windowMs: 60_000 },
      audit: { objectType: "CASH_ALLOCATION_POLICY" },
      databaseContext: "handler",
    },
    async (ctx) => {
      const body = await parseBody(ctx.request, Schema);
      if (body.legalEntityId) {
        const scopeError = requireEntityScope(ctx, body.legalEntityId);
        if (scopeError) return scopeError;
      }
      return withIdempotency(ctx, "finance.cash.policy.create", body, async () => {
        const result = await createAllocationPolicy({
          ...body,
          legalEntityId: body.legalEntityId ?? null,
          availableLiquidityRule: (body.availableLiquidityRule ?? {}) as AvailableLiquidityRule,
          roundingPolicy: body.roundingPolicy ?? "LARGEST_REMAINDER",
          residualStageCode: body.residualStageCode ?? null,
          effectiveTo: body.effectiveTo ?? null,
          stages: body.stages.map((s) => ({
            ...s,
            coversKinds: s.coversKinds as CashObligationKind[],
          })),
          tenantId: ctx.principal.tenantId,
          createdBy: ctx.principal.userId,
        });
        return { status: 200, body: result };
      });
    },
  );
}
