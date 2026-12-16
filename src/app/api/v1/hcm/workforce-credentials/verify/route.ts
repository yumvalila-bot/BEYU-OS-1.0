import { z } from "zod";
import { apiError, apiOk, guarded, parseBody } from "@/lib/api";
import { verifyWorkforceCredential } from "@/lib/hcm-credentials";
import { HcmError } from "@/lib/hcm";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/hcm/workforce-credentials/verify
 *
 * Record a verification outcome against an existing credential — including
 * verification FAILURE, which is data, not silence. VERIFIED requires a
 * closed verification_method and a structured evidence object (source,
 * checkedOn not in the future, checkedBy, reference): enforced here, in the
 * service and by the database CHECK constraint. No client may self-verify
 * credentials on the register path; this is the only verification path.
 */

const evidenceSchema = z.object({
  source: z.string().trim().min(1).max(255),
  checkedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkedBy: z.string().trim().min(1).max(255),
  reference: z.string().trim().min(1).max(512),
  outcome: z.string().trim().max(512).optional(),
});

const verifySchema = z.object({
  credentialId: z.string().min(1),
  outcome: z.enum(["VERIFIED", "VERIFICATION_FAILED", "VERIFICATION_UNAVAILABLE", "SUPERSEDED"]),
  method: z.enum(["PRIMARY_SOURCE_VERIFICATION", "REGISTRY_LOOKUP", "EVIDENCE_REVIEW"]).optional(),
  evidence: evidenceSchema,
});

export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "hcm:employee.manage",
      action: "hcm.credential.verify",
      rateLimit: { limit: 30, windowMs: 60_000 },
      audit: { objectType: "WORKFORCE_CREDENTIAL" },
    },
    async (ctx) => {
      const body = await parseBody(request, verifySchema);
      try {
        const result = await verifyWorkforceCredential(ctx.principal, body.credentialId, {
          outcome: body.outcome,
          method: body.method,
          evidence: body.evidence,
        });
        return apiOk(result, ctx.traceId);
      } catch (err) {
        if (err instanceof HcmError) {
          const status =
            err.code === "DENIED" ? 403
            : err.code === "NOT_FOUND" ? 404
            : err.code === "INVALID_LIFECYCLE_TRANSITION" ? 409
            : 422;
          return apiError(err.code, err.message, status, ctx.traceId);
        }
        throw err;
      }
    },
  );
}
