import { z } from "zod";
import { apiError, apiOk, guarded, parseBody } from "@/lib/api";
import {
  listWorkforceCredentials,
  credentialPosture,
  registerWorkforceCredential,
} from "@/lib/hcm-credentials";
import { HcmError } from "@/lib/hcm";
import { WORKFORCE_CREDENTIAL_CLASSES } from "@/db/schema";

export const dynamic = "force-dynamic";

/**
 * /api/v1/hcm/workforce-credentials — the ONE professional credential
 * register for regulated professions (healthcare first), extending the HCM
 * employee master. RESTRICTED personal data: tenant-scoped, RLS-isolated,
 * audited. MFA step-up required for writes (hcm:employee.manage is gated by
 * the capability itself; the guard resolves classification and enforcement).
 *
 * GET    — list credentials in the principal's authorized scope, or the
 *          aggregate (personal-data-free) posture when ?posture=1.
 * POST   — register a credential; it ALWAYS lands UNVERIFIED. No client may
 *          self-verify; verification goes through the /verify sub-resource
 *          with method + structured evidence.
 */

const registerSchema = z.object({
  employeeId: z.string().min(1),
  legalEntityId: z.string().min(1).nullish(),
  credentialClass: z.enum(WORKFORCE_CREDENTIAL_CLASSES),
  issuingAuthorityCode: z.string().trim().min(1).max(64),
  issuingAuthorityName: z.string().trim().min(1).max(255),
  credentialNumber: z.string().trim().min(1).max(128).nullish(),
  title: z.string().trim().min(1).max(255),
  specialty: z.string().trim().max(255).nullish(),
  issuedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  notes: z.string().max(4000).nullish(),
});

export async function GET(request: Request) {
  return guarded(
    request,
    {
      permission: "hcm:employee.read",
      action: "hcm.credential.read",
      audit: { objectType: "WORKFORCE_CREDENTIAL" },
    },
    async (ctx) => {
      const url = new URL(request.url);
      const asOf = url.searchParams.get("asOf") ?? undefined;
      const employeeId = url.searchParams.get("employeeId") ?? undefined;
      if (asOf !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(asOf)) {
        return apiError("INTEGRITY", "asOf must be an ISO date (YYYY-MM-DD).", 422, ctx.traceId);
      }
      const posture = url.searchParams.get("posture") === "1";
      try {
        if (posture) {
          return apiOk(await credentialPosture(ctx.principal, { asOf }), ctx.traceId);
        }
        return apiOk(await listWorkforceCredentials(ctx.principal, { asOf, employeeId }), ctx.traceId);
      } catch (err) {
        if (err instanceof HcmError) {
          return apiError(err.code, err.message, err.code === "DENIED" ? 403 : err.code === "NOT_FOUND" ? 404 : err.code === "INVALID_LIFECYCLE_TRANSITION" ? 409 : 422, ctx.traceId);
        }
        throw err;
      }
    },
  );
}

export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "hcm:employee.manage",
      action: "hcm.credential.register",
      rateLimit: { limit: 30, windowMs: 60_000 },
      audit: { objectType: "WORKFORCE_CREDENTIAL" },
    },
    async (ctx) => {
      const body = await parseBody(request, registerSchema);
      try {
        const result = await registerWorkforceCredential(ctx.principal, body);
        return apiOk(result, ctx.traceId, 201);
      } catch (err) {
        if (err instanceof HcmError) {
          const status = err.code === "DENIED" ? 403 : err.code === "NOT_FOUND" ? 404 : 422;
          return apiError(err.code, err.message, status, ctx.traceId);
        }
        throw err;
      }
    },
  );
}
