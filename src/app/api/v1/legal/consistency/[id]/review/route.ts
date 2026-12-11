import { z } from "zod";
import { apiOk, guarded, parseBody } from "@/lib/api";
import { recordConsistencyReview } from "@/lib/legal/consistency";
import { legalRefusal } from "../../../_shared";

export const dynamic = "force-dynamic";

const ReviewSchema = z.object({
  status: z.enum(["CONSISTENT", "INCONSISTENT", "REVIEW_REQUIRED", "NOT_VERIFIED"]),
  reviewNotes: z.string().trim().max(4000).nullish(),
  initiatedBy: z.enum(["HUMAN", "MACHINE"]).optional(),
  machineInitiated: z.boolean().optional(),
});

/**
 * POST /api/v1/legal/consistency/[id]/review — a human records a consistency
 * verdict. Machine-initiated CONSISTENT/INCONSISTENT verdicts are refused in
 * the service; AI may propose findings, never verify them.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return guarded(
    request,
    {
      permission: "contracts:manage",
      action: "legal.consistency.review",
      rateLimit: { limit: 30, windowMs: 60_000 },
      audit: { objectType: "SMART_CONTRACT_LEGAL_LINK", objectId: id },
    },
    async (ctx) => {
      try {
        const body = await parseBody(request, ReviewSchema);
        const result = await recordConsistencyReview(
          ctx.principal,
          { linkId: id, ...body },
          { traceId: ctx.traceId, ipAddress: ctx.ip, userAgent: ctx.userAgent },
        );
        return apiOk(result, ctx.traceId);
      } catch (err) {
        const refusal = legalRefusal(err, ctx.traceId);
        if (refusal) return refusal;
        throw err;
      }
    },
  );
}
