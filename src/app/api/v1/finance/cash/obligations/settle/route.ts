import { z } from "zod";
import { guarded, parseBody, withIdempotency } from "@/lib/api";
import { settleCashObligation } from "@/lib/finance/cash-waterfall";

export const dynamic = "force-dynamic";

const Schema = z.object({
  obligationId: z.string().min(3),
  amountMinor: z.string().regex(/^\d{1,30}$/),
});

/**
 * POST /api/v1/finance/cash/obligations/settle
 * Partial settlement accumulates and can never exceed the obligation amount.
 * Recording a settlement is bookkeeping — the payment itself stays behind the
 * payments/authorization boundary.
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:cash.record",
      action: "finance.cash.obligation.settle",
      rateLimit: { limit: 60, windowMs: 60_000 },
      audit: { objectType: "CASH_OBLIGATION" },
      databaseContext: "handler",
    },
    async (ctx) => {
      const body = await parseBody(ctx.request, Schema);
      return withIdempotency(ctx, "finance.cash.obligation.settle", body, async () => {
        const result = await settleCashObligation({
          obligationId: body.obligationId,
          amountMinor: body.amountMinor,
          actor: ctx.principal.userId,
        });
        return { status: 200, body: result };
      });
    },
  );
}
