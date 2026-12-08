import { z } from "zod";
import { guarded, parseBody, withIdempotency } from "@/lib/api";
import { authorizeCashRun } from "@/lib/finance/cash-waterfall";

export const dynamic = "force-dynamic";

const Schema = z.object({
  runId: z.string().min(3),
  resolutionId: z.string().min(1).max(200),
});

/**
 * POST /api/v1/finance/cash/runs/approve
 * Approve a waterfall run as a governed decision. The approval is NOT a
 * payment authorization and posts no journal (CAP_POSTING stays locked).
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:cash.approve",
      action: "finance.cash.run.approve",
      rateLimit: { limit: 30, windowMs: 60_000 },
      audit: { objectType: "CASH_WATERFALL_RUN" },
      databaseContext: "handler",
    },
    async (ctx) => {
      const body = await parseBody(ctx.request, Schema);
      return withIdempotency(ctx, "finance.cash.run.approve", body, async () => {
        const result = await authorizeCashRun({
          runId: body.runId,
          approver: ctx.principal.userId,
          resolutionId: body.resolutionId,
        });
        return { status: 200, body: result };
      });
    },
  );
}
