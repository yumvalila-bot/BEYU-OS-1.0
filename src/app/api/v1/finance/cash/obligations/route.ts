import { z } from "zod";
import { guarded, parseBody, withIdempotency } from "@/lib/api";
import { recordCashObligation } from "@/lib/finance/cash-waterfall";
import { requireEntityScope } from "../_lib";

export const dynamic = "force-dynamic";

const Schema = z.object({
  legalEntityId: z.string().min(3),
  currency: z.string().length(3),
  obligationKind: z.enum([
    "STATUTORY_TAX",
    "PAYROLL",
    "ESSENTIAL_OPERATIONS",
    "SUPPLIER_CREDITOR",
    "DEBT_SERVICE",
    "MINIMUM_LIQUIDITY_RESERVE",
    "WORKING_CAPITAL",
    "CAPITAL_EXPENDITURE",
    "INTERCOMPANY_FUNDING",
    "DISTRIBUTION",
    "OTHER",
  ]),
  amountMinor: z.string().regex(/^\d{1,30}$/),
  incurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sourceSystem: z.string().max(100).nullable().optional(),
  sourceRef: z.string().max(200).nullable().optional(),
  evidenceRef: z.string().min(1).max(200),
});

/**
 * POST /api/v1/finance/cash/obligations
 * Incur a known cash obligation. Settling is a separate action; incurring
 * authorizes no payment.
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:cash.record",
      action: "finance.cash.obligation.incur",
      rateLimit: { limit: 60, windowMs: 60_000 },
      audit: { objectType: "CASH_OBLIGATION" },
      databaseContext: "handler",
    },
    async (ctx) => {
      const body = await parseBody(ctx.request, Schema);
      const scopeError = requireEntityScope(ctx, body.legalEntityId);
      if (scopeError) return scopeError;
      return withIdempotency(ctx, "finance.cash.obligation.incur", body, async () => {
        const result = await recordCashObligation({
          ...body,
          sourceSystem: body.sourceSystem ?? null,
          sourceRef: body.sourceRef ?? null,
          tenantId: ctx.principal.tenantId,
          createdBy: ctx.principal.userId,
        });
        return { status: 200, body: result };
      });
    },
  );
}
