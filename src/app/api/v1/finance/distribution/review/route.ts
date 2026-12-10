import { z } from "zod";
import { guarded, parseBody, withIdempotency } from "@/lib/api";
import {
  DISTRIBUTION_REVIEW_ROLES,
  reviewDistributionRun,
  type DistributionReviewRole,
} from "@/lib/finance/investment-waterfall";

export const dynamic = "force-dynamic";

const Schema = z.object({
  runId: z.string().min(3),
  reviewRole: z.enum(DISTRIBUTION_REVIEW_ROLES),
  decision: z.enum(["APPROVED", "REJECTED", "CHANGES_REQUESTED"]),
  decisionRef: z.string().max(200).nullable().optional(),
  note: z.string().max(1000).nullable().optional(),
});

/**
 * POST /api/v1/finance/distribution/review
 * Record ONE governance review (Finance, Tax, Legal, Investment, Entity
 * Management or Treasury) of a distribution run. Maker-checker: the
 * calculator cannot review and one principal holds at most one review role
 * per run.
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:distribution.review",
      action: "finance.distribution.review",
      rateLimit: { limit: 60, windowMs: 60_000 },
      audit: { objectType: "INVESTMENT_DISTRIBUTION_RUN" },
      databaseContext: "handler",
    },
    async (ctx) => {
      const body = await parseBody(ctx.request, Schema);
      return withIdempotency(ctx, "finance.distribution.review", body, async () => {
        const result = await reviewDistributionRun({
          runId: body.runId,
          reviewRole: body.reviewRole as DistributionReviewRole,
          decision: body.decision,
          decidedBy: ctx.principal.userId,
          decisionRef: body.decisionRef ?? null,
          note: body.note ?? null,
        });
        return { status: 200, body: result };
      });
    },
  );
}
