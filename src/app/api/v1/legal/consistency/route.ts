import { z } from "zod";
import { apiOk, guarded, parseBody } from "@/lib/api";
import { createConsistencyLink, readConsistencyLinks } from "@/lib/legal/consistency";
import { legalRefusal } from "../_shared";

export const dynamic = "force-dynamic";

const CreateLinkSchema = z.object({
  smartContractId: z.string().trim().min(1).max(100),
  legalDocumentId: z.string().trim().min(1).max(100),
  agreementVersion: z.string().trim().min(1).max(40),
  clauseRefs: z.array(z.string().trim().min(1).max(200)).max(200).optional(),
  executableFunctions: z.array(z.string().trim().min(1).max(200)).max(200).optional(),
  parameterBindings: z
    .array(z.object({ clause: z.string().trim().min(1).max(200), function: z.string().trim().min(1).max(200), parameter: z.string().trim().min(1).max(200) }))
    .max(200)
    .optional(),
  expectedEventsOutcomes: z.array(z.string().trim().min(1).max(300)).max(200).optional(),
  exceptions: z.array(z.string().trim().min(1).max(300)).max(200).optional(),
  manualIntervention: z.array(z.string().trim().min(1).max(300)).max(200).optional(),
  legalLimitations: z.array(z.string().trim().min(1).max(300)).max(200).optional(),
  securityAssumptions: z.array(z.string().trim().min(1).max(300)).max(200).optional(),
  unimplementedProvisions: z.array(z.string().trim().min(1).max(300)).max(200).optional(),
});

/** GET /api/v1/legal/consistency — legal-to-code consistency links (filters optional). */
export async function GET(request: Request) {
  return guarded(
    request,
    {
      permission: "contracts:read",
      action: "legal.consistency.read",
      audit: { objectType: "SMART_CONTRACT_LEGAL_LINK" },
    },
    async (ctx) => {
      const q = new URL(request.url).searchParams;
      try {
        const result = await readConsistencyLinks(ctx.principal, {
          legalDocumentId: q.get("legalDocumentId"),
          smartContractId: q.get("smartContractId"),
          status: q.get("status"),
        });
        return apiOk(result, ctx.traceId);
      } catch (err) {
        const refusal = legalRefusal(err, ctx.traceId);
        if (refusal) return refusal;
        throw err;
      }
    },
  );
}

/** POST /api/v1/legal/consistency — link a legal instrument version to a smart contract (NOT_VERIFIED until a human reviews). */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "contracts:manage",
      action: "legal.consistency.create",
      rateLimit: { limit: 30, windowMs: 60_000 },
      audit: { objectType: "SMART_CONTRACT_LEGAL_LINK" },
    },
    async (ctx) => {
      try {
        const body = await parseBody(request, CreateLinkSchema);
        const result = await createConsistencyLink(ctx.principal, body, {
          traceId: ctx.traceId,
          ipAddress: ctx.ip,
          userAgent: ctx.userAgent,
        });
        return apiOk(result, ctx.traceId, 201);
      } catch (err) {
        const refusal = legalRefusal(err, ctx.traceId);
        if (refusal) return refusal;
        throw err;
      }
    },
  );
}
