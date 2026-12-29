import { guarded, apiOk } from "@/lib/api";
import { getCommerceExecutiveOverview } from "@/lib/commerce/service";

export async function GET(request: Request) {
  return guarded(
    request,
    { permission: "commerce:read", action: "COMMERCE_OVERVIEW_READ", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const overview = await getCommerceExecutiveOverview(ctx.principal.tenantId);
      return apiOk(overview, ctx.traceId, 200, ctx.correlationId, ctx.causationId);
    },
  );
}
