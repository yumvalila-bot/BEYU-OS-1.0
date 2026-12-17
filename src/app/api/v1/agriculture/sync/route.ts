/** POST /api/v1/agriculture/sync — idempotent offline envelope ingest */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/api";
import { acceptSyncEnvelope } from "@/lib/agriculture";
import { agriActor, agriErrorResponse } from "@/lib/agriculture/http";
import { agricultureSyncRequestSchema } from "@/lib/agriculture/validation";

export async function POST(request: NextRequest) {
  return guarded(
    request,
    {
      permission: "agriculture:data.manage",
      action: "agriculture.sync.accept",
      rateLimit: { limit: 120, windowMs: 60_000 },
      audit: { objectType: "AGRICULTURE_SYNC_ENVELOPE" },
    },
    async (ctx) => {
      try {
        const parsed = agricultureSyncRequestSchema.parse(await request.json());
        const result = await acceptSyncEnvelope({ tenantId: ctx.principal.tenantId, ...parsed }, agriActor(ctx));
        return NextResponse.json(result, { status: result.replay ? 200 : 201 });
      } catch (err) {
        return agriErrorResponse(err, ctx.traceId);
      }
    },
  );
}
