import { apiError, apiOk, guarded } from "@/lib/api";
import { legalRegistrySummary } from "@/lib/legal/registry";
import { legalRefusal } from "../../_shared";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/legal/registry/summary?asOf=YYYY-MM-DD — dashboard counts plus
 * framework reconciliation (expected vs present vs missing inventory ids).
 */
export async function GET(request: Request) {
  return guarded(
    request,
    {
      permission: "documents:registry.read",
      action: "legal.registry.summary",
      audit: { objectType: "LEGAL_DOCUMENT" },
    },
    async (ctx) => {
      const q = new URL(request.url).searchParams;
      const asOf = q.get("asOf") ?? new Date().toISOString().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) {
        return apiError("VALIDATION_FAILED", "asOf must be YYYY-MM-DD.", 422, ctx.traceId);
      }
      try {
        const summary = await legalRegistrySummary(ctx.principal, asOf);
        return apiOk(summary, ctx.traceId);
      } catch (err) {
        const refusal = legalRefusal(err, ctx.traceId);
        if (refusal) return refusal;
        throw err;
      }
    },
  );
}
