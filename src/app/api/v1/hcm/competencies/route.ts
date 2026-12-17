import { z } from "zod";
import { apiError, apiOk, guarded, parseBody } from "@/lib/api";
import { listWorkforceCompetencies, recordWorkforceCompetency } from "@/lib/hcm-credentials";
import { HcmError } from "@/lib/hcm";
import { COMPETENCY_DOMAINS, COMPETENCY_LEVELS } from "@/db/schema";

export const dynamic = "force-dynamic";

/**
 * /api/v1/hcm/competencies — assessed professional competencies for employees
 * in the principal's authorized scope. CONFIDENTIAL personal data.
 *
 * GET  — list assessments (optional ?employeeId=).
 * POST — record an assessment; reassessment is a NEW row, never an edit.
 */

const recordSchema = z.object({
  employeeId: z.string().min(1),
  competencyCode: z.string().trim().min(1).max(64),
  domain: z.enum(COMPETENCY_DOMAINS),
  level: z.enum(COMPETENCY_LEVELS),
  assessedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  assessedBy: z.string().trim().min(1).max(255),
  evidenceRef: z.string().trim().max(512).nullish(),
  notes: z.string().max(4000).nullish(),
});

export async function GET(request: Request) {
  const url = new URL(request.url);
  const employeeId = url.searchParams.get("employeeId") ?? undefined;
  return guarded(
    request,
    {
      permission: "hcm:employee.read",
      action: "hcm.competency.read",
      audit: { objectType: "WORKFORCE_COMPETENCY" },
    },
    async (ctx) => {
      try {
        return apiOk(await listWorkforceCompetencies(ctx.principal, { employeeId }), ctx.traceId);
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
      action: "hcm.competency.record",
      rateLimit: { limit: 60, windowMs: 60_000 },
      audit: { objectType: "WORKFORCE_COMPETENCY" },
    },
    async (ctx) => {
      const body = await parseBody(request, recordSchema);
      try {
        return apiOk(await recordWorkforceCompetency(ctx.principal, body), ctx.traceId, 201);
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
