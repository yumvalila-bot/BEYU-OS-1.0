import { z } from "zod";
import { guarded, jsonSafePayload, parseBody, withIdempotency } from "@/lib/api";
import { calculateDistribution } from "@/lib/finance/investment-waterfall";
import { requireEntityScope } from "../../cash/_lib";

export const dynamic = "force-dynamic";

const Schema = z.object({
  fundId: z.string().min(3),
  legalEntityId: z.string().min(3).optional(),
  termsId: z.string().min(3),
  proceedsIds: z.array(z.string().min(3)).min(1).max(50),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

/**
 * POST /api/v1/finance/distribution/calculate
 * Calculate a distribution over one ACTIVE terms version and REALIZED
 * proceeds. The response is a CALCULATION ONLY — reaching an executed
 * distribution requires the six-role review quorum (a calculation is not a
 * payment authorization).
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:distribution.calculate",
      action: "finance.distribution.calculate",
      rateLimit: { limit: 30, windowMs: 60_000 },
      audit: { objectType: "INVESTMENT_DISTRIBUTION_RUN" },
      databaseContext: "handler",
    },
    async (ctx) => {
      const body = await parseBody(ctx.request, Schema);
      if (body.legalEntityId) {
        const scopeError = requireEntityScope(ctx, body.legalEntityId);
        if (scopeError) return scopeError;
      }
      return withIdempotency(ctx, "finance.distribution.calculate", body, async () => {
        const { runId, result } = await calculateDistribution({
          tenantId: ctx.principal.tenantId,
          fundId: body.fundId,
          termsId: body.termsId,
          proceedsIds: body.proceedsIds,
          asOf: body.asOf,
          calculatedBy: ctx.principal.userId,
        });
        return {
          status: 200,
          body: {
            runId,
            calculationOnly: true,
            authorizationNote: "A calculation is not a payment authorization.",
            ...((jsonSafePayload(result) as Record<string, unknown>)),
          },
        };
      });
    },
  );
}
