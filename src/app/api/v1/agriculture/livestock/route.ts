/**
 * GET  /api/v1/agriculture/livestock
 * POST /api/v1/agriculture/livestock
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/api";
import { createHerd, listHerds } from "@/lib/agriculture";
import { agriActor, agriErrorResponse, visibleAgricultureItems } from "@/lib/agriculture/http";
import { createHerdSchema } from "@/lib/agriculture/validation";

export async function GET(request: NextRequest) {
  return guarded(
    request,
    {
      permission: "agriculture:data.read",
      action: "agriculture.livestock.list",
      rateLimit: { limit: 120, windowMs: 60_000 },
      audit: { objectType: "AGRICULTURE_LIVESTOCK_HERD" },
    },
    async (ctx) => {
      const farmId = request.nextUrl.searchParams.get("farmId") ?? undefined;
      return NextResponse.json({ herds: visibleAgricultureItems(await listHerds(ctx.principal.tenantId, farmId), ctx.principal.clearance) });
    },
  );
}

export async function POST(request: NextRequest) {
  return guarded(
    request,
    {
      permission: "agriculture:data.manage",
      action: "agriculture.livestock.create",
      rateLimit: { limit: 60, windowMs: 60_000 },
      audit: { objectType: "AGRICULTURE_LIVESTOCK_HERD" },
    },
    async (ctx) => {
      try {
        const parsed = createHerdSchema.parse(await request.json());
        const result = await createHerd({ tenantId: ctx.principal.tenantId, ...parsed }, agriActor(ctx));
        return NextResponse.json(result, { status: 201 });
      } catch (err) {
        return agriErrorResponse(err, ctx.traceId);
      }
    },
  );
}
