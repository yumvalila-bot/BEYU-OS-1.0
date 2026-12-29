import { guarded, apiOk } from "@/lib/api";
import { listCommerceEvidence } from "@/lib/commerce/service";

export async function GET(request: Request) {
  return guarded(
    request,
    { permission: "commerce:evidence.read", action: "COMMERCE_EVIDENCE_LIST", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const evidence = await listCommerceEvidence(ctx.principal.tenantId);
      return apiOk(
        {
          capPostingStatus: "LOCKED",
          journalsPosted: 0,
          evidence,
        },
        ctx.traceId,
        200,
        ctx.correlationId,
      );
    },
  );
}
