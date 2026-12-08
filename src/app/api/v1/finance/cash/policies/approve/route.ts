import { z } from "zod";
import { guarded, parseBody, withIdempotency } from "@/lib/api";
import { approveAllocationPolicy } from "@/lib/finance/cash-waterfall";

export const dynamic = "force-dynamic";

const Schema = z.object({
  policyId: z.string().min(3),
  resolutionId: z.string().min(1).max(200),
  evidenceRef: z.string().min(1).max(200),
});

/**
 * POST /api/v1/finance/cash/policies/approve
 * Approve a policy version. Segregation of duties: the creator cannot approve.
 * Approving a policy authorizes no payment.
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:cash.approve",
      action: "finance.cash.policy.approve",
      rateLimit: { limit: 30, windowMs: 60_000 },
      audit: { objectType: "CASH_ALLOCATION_POLICY" },
      databaseContext: "handler",
    },
    async (ctx) => {
      const body = await parseBody(ctx.request, Schema);
      return withIdempotency(ctx, "finance.cash.policy.approve", body, async () => {
        const result = await approveAllocationPolicy({
          policyId: body.policyId,
          approver: ctx.principal.userId,
          resolutionId: body.resolutionId,
          evidenceRef: body.evidenceRef,
        });
        return { status: 200, body: result };
      });
    },
  );
}
