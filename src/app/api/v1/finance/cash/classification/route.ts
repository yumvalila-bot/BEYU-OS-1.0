import { z } from "zod";
import { apiOk, guarded, jsonSafePayload } from "@/lib/api";
import { cashClassificationReport } from "@/lib/finance/cash-waterfall";
import { requireEntityScope } from "../_lib";

export const dynamic = "force-dynamic";

const Schema = z.object({
  legalEntityId: z.string().min(3),
  currency: z.string().length(3),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

/**
 * GET /api/v1/finance/cash/classification?legalEntityId&currency&asOf
 * The §4.1 figures: bank-reported vs GL cash, reconciled vs unreconciled,
 * restricted/unrestricted/committed/operating-reserve, opening cash and
 * available liquidity — each derived from classified positions with source
 * and evidence on every balance.
 */
export async function GET(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:cash.read",
      action: "finance.cash.classification",
      rateLimit: { limit: 120, windowMs: 60_000 },
      audit: { objectType: "CASH_POSITION" },
      databaseContext: "handler",
    },
    async (ctx) => {
      const url = new URL(ctx.request.url);
      const body = Schema.parse({
        legalEntityId: url.searchParams.get("legalEntityId") ?? "",
        currency: url.searchParams.get("currency") ?? "",
        asOf: url.searchParams.get("asOf") ?? "",
      });
      const scopeError = requireEntityScope(ctx, body.legalEntityId);
      if (scopeError) return scopeError;
      const report = await cashClassificationReport({
        tenantId: ctx.principal.tenantId,
        ...body,
      });
      return apiOk(jsonSafePayload(report), ctx.traceId);
    },
  );
}
