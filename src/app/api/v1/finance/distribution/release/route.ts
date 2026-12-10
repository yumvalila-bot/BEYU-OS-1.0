import { z } from "zod";
import { guarded, parseBody, withIdempotency } from "@/lib/api";
import { releaseDistributionRun } from "@/lib/finance/investment-waterfall";

export const dynamic = "force-dynamic";

const Schema = z.object({
  runId: z.string().min(3),
  releaseRef: z.string().min(1).max(200),
});

/**
 * POST /api/v1/finance/distribution/release
 * Release a distribution for execution. Requires the full six-role quorum of
 * APPROVED reviews by six DISTINCT principals. Release writes distribution
 * registers, append-only capital-account movements and cash obligations — it
 * posts no journal and moves no money (CAP_POSTING stays locked).
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:distribution.release",
      action: "finance.distribution.release",
      rateLimit: { limit: 30, windowMs: 60_000 },
      audit: { objectType: "INVESTMENT_DISTRIBUTION_RUN" },
      databaseContext: "handler",
    },
    async (ctx) => {
      const body = await parseBody(ctx.request, Schema);
      return withIdempotency(ctx, "finance.distribution.release", body, async () => {
        const result = await releaseDistributionRun({
          runId: body.runId,
          releasedBy: ctx.principal.userId,
          releaseRef: body.releaseRef,
        });
        return {
          status: 200,
          body: {
            ...result,
            boundary: "Release wrote registers and cash obligations only — no journal, no payment.",
          },
        };
      });
    },
  );
}
