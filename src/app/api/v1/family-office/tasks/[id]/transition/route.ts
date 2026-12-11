import { apiError, apiOk, guarded } from "@/lib/api";
import { db } from "@/db";
import {
  FamilyOfficeError,
  TASK_STATUSES,
  transitionTask,
  type TaskStatus,
} from "@/lib/family/office/family-office-service";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/family-office/tasks/:id/transition — advance the task through
 * the governed lifecycle. Illegal transitions, missing authority references,
 * self-approval, missing legal payer and revoked delegations are refused by
 * the service (FamilyOfficeError) and mapped to honest HTTP statuses here.
 */
export async function POST(request: Request, ctx2: { params: Promise<{ id: string }> }) {
  const { id } = await ctx2.params;
  return guarded(
    request,
    {
      permission: "familyoffice:task.manage",
      action: "family.office.task.transition",
      rateLimit: { limit: 60, windowMs: 60_000 },
      audit: { objectType: "FAMILY_OFFICE_TASK_TRANSITION" },
    },
    async (ctx) => {
      const raw = (await ctx.request.json().catch(() => ({}))) as Record<string, unknown>;
      const toStatus = String(raw.toStatus ?? "") as TaskStatus;
      if (!TASK_STATUSES.includes(toStatus)) {
        return apiError("VALIDATION_REFUSED", `unknown toStatus ${toStatus}`, 422, ctx.traceId);
      }
      try {
        await transitionTask(db, {
          taskId: id,
          tenantId: ctx.principal.tenantId,
          toStatus,
          actorPartyId: ctx.principal.userId,
          note: raw.note ? String(raw.note) : undefined,
          evidenceRef: raw.evidenceRef ? String(raw.evidenceRef) : undefined,
          authorityRef: raw.authorityRef ? String(raw.authorityRef) : undefined,
          approvedByPartyId: raw.approvedByPartyId ? String(raw.approvedByPartyId) : undefined,
          approvalRef: raw.approvalRef ? String(raw.approvalRef) : undefined,
          legalPayerEntityId: raw.legalPayerEntityId ? String(raw.legalPayerEntityId) : undefined,
          isExpense: Boolean(raw.isExpense),
        });
        return apiOk({ id, status: toStatus }, ctx.traceId);
      } catch (err) {
        if (err instanceof FamilyOfficeError) {
          const status =
            err.code === "ILLEGAL_TRANSITION" ? 409 :
            err.code === "BOUNDARY_REFUSED" || err.code === "SELF_APPROVAL_REFUSED" ? 403 : 422;
          return apiError(err.code, err.message, status, ctx.traceId);
        }
        throw err;
      }
    },
  );
}
