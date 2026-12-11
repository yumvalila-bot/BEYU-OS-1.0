import { z } from "zod";
import { guarded, jsonSafePayload, parseBody, withIdempotency } from "@/lib/api";
import { runCashWaterfallService } from "@/lib/finance/cash-waterfall";
import { requireEntityScope } from "../_lib";

export const dynamic = "force-dynamic";

const Schema = z.object({
  legalEntityId: z.string().min(3),
  currency: z.string().length(3),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  policyId: z.string().min(3),
  runKind: z.enum(["ACTUAL_ALLOCATION", "FORECAST_PROJECTION"]),
});

/**
 * POST /api/v1/finance/cash/runs
 * Run the enterprise cash waterfall over ACTUAL registers under an APPROVED
 * policy version. Reproducible and traceable (engine version + input hash).
 * A run moves nothing and authorizes nothing.
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:cash.run",
      action: "finance.cash.run",
      rateLimit: { limit: 30, windowMs: 60_000 },
      audit: { objectType: "CASH_WATERFALL_RUN" },
      databaseContext: "handler",
    },
    async (ctx) => {
      const body = await parseBody(ctx.request, Schema);
      const scopeError = requireEntityScope(ctx, body.legalEntityId);
      if (scopeError) return scopeError;
      return withIdempotency(ctx, "finance.cash.run", body, async () => {
        const { id, result } = await runCashWaterfallService({
          ...body,
          tenantId: ctx.principal.tenantId,
          executedBy: ctx.principal.userId,
        });
        return { status: 200, body: { runId: id, ...((jsonSafePayload(result) as Record<string, unknown>)) } };
      });
    },
  );
}
