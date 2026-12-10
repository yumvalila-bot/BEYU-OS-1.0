import { apiError, apiOk, guarded } from "@/lib/api";
import { db } from "@/db";
import { familyOfficeTasks } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { TASK_KINDS, type TaskKind } from "@/lib/family/office/family-office-service";
import { randomUUID } from "node:crypto";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/family-office/tasks — the governed Family Office task register
 * for the acting tenant. Coordination only: the Family Office never owns Trust
 * or company assets.
 */
export async function GET(request: Request) {
  return guarded(
    request,
    {
      permission: "familyoffice:task.read",
      action: "family.office.tasks.read",
      audit: { objectType: "FAMILY_OFFICE_TASK" },
    },
    async (ctx) => {
      const rows = await db
        .select()
        .from(familyOfficeTasks)
        .where(eq(familyOfficeTasks.tenantId, ctx.principal.tenantId))
        .orderBy(desc(familyOfficeTasks.createdAt))
        .limit(200);
      return apiOk(rows, ctx.traceId);
    },
  );
}

/**
 * POST /api/v1/family-office/tasks — REQUEST a task. The lifecycle is
 * service-mediated from here (CLASSIFY → … → CLOSED); creation alone grants
 * nothing. Expense tasks must name their legal payer explicitly — there is no
 * default payer and the Trust is never auto-charged.
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "familyoffice:task.manage",
      action: "family.office.task.request",
      rateLimit: { limit: 30, windowMs: 60_000 },
      audit: { objectType: "FAMILY_OFFICE_TASK" },
    },
    async (ctx) => {
      const raw = (await ctx.request.json().catch(() => ({}))) as Record<string, unknown>;
      const taskKind = String(raw.taskKind ?? "STANDARD") as TaskKind;
      if (!TASK_KINDS.includes(taskKind)) {
        return apiError("VALIDATION_REFUSED", `unknown taskKind ${taskKind}`, 422, ctx.traceId);
      }
      const title = String(raw.title ?? "").trim();
      const description = String(raw.description ?? "").trim();
      if (!title || !description) {
        return apiError("VALIDATION_REFUSED", "title and description are required", 422, ctx.traceId);
      }
      const isExpense = Boolean(raw.isExpense);
      const legalPayerEntityId = raw.legalPayerEntityId ? String(raw.legalPayerEntityId) : null;
      if (isExpense && !legalPayerEntityId) {
        return apiError(
          "PAYER_REQUIRED",
          "an expense task must name the correct legal payer entity; the Trust is never auto-charged",
          422,
          ctx.traceId,
        );
      }
      const id = `fot_${randomUUID().slice(0, 12)}`;
      const now = new Date().toISOString();
      await db.insert(familyOfficeTasks).values({
        id,
        tenantId: ctx.principal.tenantId,
        taskKind,
        status: "REQUEST",
        priority: String(raw.priority ?? "NORMAL"),
        title,
        description,
        classification: String(raw.classification ?? "INTERNAL"),
        requesterPartyId: ctx.principal.userId,
        legalPayerEntityId,
        auditRef: ctx.traceId,
        createdAt: now,
        updatedAt: now,
      });
      return apiOk({ id, status: "REQUEST" }, ctx.traceId);
    },
  );
}
