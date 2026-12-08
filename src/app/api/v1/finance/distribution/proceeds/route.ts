import { z } from "zod";
import { guarded, parseBody, withIdempotency } from "@/lib/api";
import { recordRealizedProceeds } from "@/lib/finance/investment-waterfall";
import { requireEntityScope } from "../../cash/_lib";

export const dynamic = "force-dynamic";

const Schema = z.object({
  fundId: z.string().min(3),
  sourceKind: z.enum(["EXIT_EVENT", "DIVIDEND", "INTEREST", "RECAPITALISATION", "ASSET_SALE", "OTHER_REALIZED"]),
  sourceRef: z.string().min(1).max(200),
  currency: z.string().length(3),
  grossProceedsMinor: z.string().regex(/^\d{1,30}$/),
  permittedDeductionsMinor: z.string().regex(/^\d{1,30}$/).optional(),
  realizedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dataState: z.enum(["CALCULATED", "VERIFIED"]).optional(),
  idempotencyKey: z.string().min(3).max(200),
  evidenceRef: z.string().min(1).max(200),
});

/**
 * POST /api/v1/finance/distribution/proceeds
 * Record REALIZED eligible proceeds only (eligible = gross - permitted
 * deductions, recomputed and DB-checked). Unrealized valuation gains have no
 * input channel here. Idempotent on the tenant-unique key.
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:distribution.record",
      action: "finance.distribution.proceeds.record",
      rateLimit: { limit: 60, windowMs: 60_000 },
      audit: { objectType: "INVESTMENT_REALIZED_PROCEEDS" },
      databaseContext: "handler",
    },
    async (ctx) => {
      const body = await parseBody(ctx.request, Schema);
      return withIdempotency(ctx, "finance.distribution.proceeds.record", body, async () => {
        const result = await recordRealizedProceeds({
          ...body,
          permittedDeductionsMinor: body.permittedDeductionsMinor ?? "0",
          dataState: body.dataState ?? "CALCULATED",
          tenantId: ctx.principal.tenantId,
          recordedBy: ctx.principal.userId,
        });
        return { status: 200, body: result };
      });
    },
  );
}
