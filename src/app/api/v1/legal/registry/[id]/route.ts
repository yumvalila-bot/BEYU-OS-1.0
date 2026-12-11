import { apiOk, guarded } from "@/lib/api";
import { readLegalDocument } from "@/lib/legal/registry";
import { legalRefusal } from "../../_shared";

export const dynamic = "force-dynamic";

/** GET /api/v1/legal/registry/[id] — one registry row with its transition history. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return guarded(
    request,
    {
      permission: "documents:registry.read",
      action: "legal.registry.read",
      audit: { objectType: "LEGAL_DOCUMENT", objectId: id },
    },
    async (ctx) => {
      try {
        const result = await readLegalDocument(ctx.principal, id);
        return apiOk(result, ctx.traceId);
      } catch (err) {
        const refusal = legalRefusal(err, ctx.traceId);
        if (refusal) return refusal;
        throw err;
      }
    },
  );
}
