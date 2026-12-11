import { z } from "zod";
import { apiOk, guarded, parseBody, withIdempotency } from "@/lib/api";
import { LEGAL_LIFECYCLE_STATES } from "@/lib/legal/lifecycle";
import { transitionLegalDocument } from "@/lib/legal/registry";
import { legalRefusal } from "../../../_shared";

export const dynamic = "force-dynamic";

const TransitionSchema = z.object({
  to: z.enum(LEGAL_LIFECYCLE_STATES),
  reason: z.string().trim().min(5).max(2000),
  evidenceRefs: z.array(z.string().trim().min(1).max(200)).max(50).optional(),
  authorityRef: z.string().trim().max(200).nullish(),
  actionCode: z.string().trim().max(40).nullish(),
  initiatedBy: z.enum(["HUMAN", "MACHINE"]).optional(),
  machineInitiated: z.boolean().optional(),
  correlationId: z.string().trim().max(100).nullish(),
});

/**
 * POST /api/v1/legal/registry/[id]/transition — move a document along its
 * lifecycle. Consequential targets additionally require `contracts:authority`
 * and refuse machine-initiated requests (enforced in the service; the guarded
 * layer already demanded `documents:registry.manage`).
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return guarded(
    request,
    {
      permission: "documents:registry.manage",
      action: "legal.registry.transition",
      rateLimit: { limit: 60, windowMs: 60_000 },
      audit: { objectType: "LEGAL_DOCUMENT_TRANSITION", objectId: id },
      // Release the authorization transaction before the handler: the handler
      // claims its Idempotency-Key outside any request transaction.
      databaseContext: "handler",
    },
    async (ctx) => {
      try {
        const body = await parseBody(request, TransitionSchema);
        // Replay protection for lifecycle moves: the same Idempotency-Key with
        // the same payload returns the original transition result instead of
        // re-executing; a reused key with a different payload is refused (409).
        return await withIdempotency(
          ctx,
          "legal.registry.transition",
          { registryId: id, ...body },
          async () => {
            const result = await transitionLegalDocument(
              ctx.principal,
              { registryId: id, ...body },
              { traceId: ctx.traceId, ipAddress: ctx.ip, userAgent: ctx.userAgent },
            );
            return { status: 201, body: result };
          },
        );
      } catch (err) {
        const refusal = legalRefusal(err, ctx.traceId);
        if (refusal) return refusal;
        throw err;
      }
    },
  );
}
