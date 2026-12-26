/**
 * POST /api/v1/agriculture/livestock/events
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/api";
import { recordLivestockEvent } from "@/lib/agriculture";
import { agriActor, agriErrorResponse } from "@/lib/agriculture/http";
import { recordLivestockEventSchema } from "@/lib/agriculture/validation";

export async function POST(request: NextRequest) {
  return guarded(
    request,
    {
      permission: "agriculture:data.manage",
      action: "agriculture.livestock.events.record",
      rateLimit: { limit: 60, windowMs: 60_000 },
      audit: { objectType: "AGRICULTURE_LIVESTOCK_EVENT" },
    },
    async (ctx) => {
      try {
        const parsed = recordLivestockEventSchema.parse(await request.json());
        const result = await recordLivestockEvent({ tenantId: ctx.principal.tenantId, ...parsed }, agriActor(ctx));
        return NextResponse.json(result, { status: 201 });
      } catch (err) {
        return agriErrorResponse(err, ctx.traceId);
      }
    },
  );
}
