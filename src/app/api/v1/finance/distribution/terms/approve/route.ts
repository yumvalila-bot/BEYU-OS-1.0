import { z } from "zod";
import { guarded, parseBody, withIdempotency } from "@/lib/api";
import { approveAgreementTerms } from "@/lib/finance/investment-waterfall";

export const dynamic = "force-dynamic";

const Schema = z.object({
  termsId: z.string().min(3),
  resolutionId: z.string().min(1).max(200),
  evidenceRef: z.string().min(1).max(200),
});

/**
 * POST /api/v1/finance/distribution/terms/approve
 * Activate a terms version (segregation of duties: the recorder cannot
 * approve). Only ACTIVE terms govern a distribution.
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:distribution.review",
      action: "finance.distribution.terms.approve",
      rateLimit: { limit: 30, windowMs: 60_000 },
      audit: { objectType: "INVESTMENT_AGREEMENT_TERMS" },
      databaseContext: "handler",
    },
    async (ctx) => {
      const body = await parseBody(ctx.request, Schema);
      return withIdempotency(ctx, "finance.distribution.terms.approve", body, async () => {
        const result = await approveAgreementTerms({
          termsId: body.termsId,
          approver: ctx.principal.userId,
          resolutionId: body.resolutionId,
          evidenceRef: body.evidenceRef,
        });
        return { status: 200, body: result };
      });
    },
  );
}
