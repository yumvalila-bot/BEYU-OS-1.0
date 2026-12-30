import { z } from "zod";
import { apiError, apiOk, guarded, parseBody } from "@/lib/api";
import { listCpdRecords, cpdStanding, recordCpdActivity } from "@/lib/hcm-credentials";
import { HcmError } from "@/lib/hcm";

export const dynamic = "force-dynamic";

/**
 * /api/v1/hcm/cpd — continuing professional development records for employees
 * in the principal's authorized scope. CONFIDENTIAL personal data.
 *
 * GET              — list CPD records (?employeeId=), or per-employee standing
 *                    when ?standing=1&year=YYYY&requiredHours=N (VERIFIED hours
 *                    govern: self-declared hours never satisfy a requirement).
 * POST             — record an activity. verified=true is refused without a
 *                    structured evidence object (source, checkedOn not in the
 *                    future, checkedBy, reference).
 */

const evidenceSchema = z.object({
  source: z.string().trim().min(1).max(255),
  checkedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkedBy: z.string().trim().min(1).max(255),
  reference: z.string().trim().min(1).max(512),
  outcome: z.string().trim().max(512).optional(),
});

const recordSchema = z.object({
  employeeId: z.string().min(1),
  activityTitle: z.string().trim().min(1).max(255),
  provider: z.string().trim().max(255).nullish(),
  professionalBody: z.string().trim().max(128).nullish(),
  hours: z.number().finite().positive().max(200),
  completedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  evidenceRef: z.string().trim().max(512).nullish(),
  verified: z.boolean().optional(),
  verificationEvidence: evidenceSchema.optional(),
});

export async function GET(request: Request) {
  return guarded(
    request,
    {
      permission: "hcm:employee.read",
      action: "hcm.cpd.read",
      audit: { objectType: "WORKFORCE_CPD_RECORD" },
    },
    async (ctx) => {
      const url = new URL(request.url);
      const employeeId = url.searchParams.get("employeeId") ?? undefined;
      const standing = url.searchParams.get("standing") === "1";
      const year = url.searchParams.get("year") ?? String(new Date().getUTCFullYear());
      const requiredHours = Number(url.searchParams.get("requiredHours") ?? "0");
      if (standing) {
        if (!/^\d{4}$/.test(year)) {
          return apiError("INTEGRITY", "year must be YYYY.", 422, ctx.traceId);
        }
        if (!(requiredHours > 0)) {
          return apiError("INTEGRITY", "standing requires requiredHours > 0.", 422, ctx.traceId);
        }
      }
      try {
        if (standing) {
          return apiOk(await cpdStanding(ctx.principal, { year, requiredHours }), ctx.traceId);
        }
        return apiOk(await listCpdRecords(ctx.principal, { employeeId }), ctx.traceId);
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
      action: "hcm.cpd.record",
      rateLimit: { limit: 60, windowMs: 60_000 },
      audit: { objectType: "WORKFORCE_CPD_RECORD" },
    },
    async (ctx) => {
      const body = await parseBody(request, recordSchema);
      try {
        return apiOk(await recordCpdActivity(ctx.principal, body), ctx.traceId, 201);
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
