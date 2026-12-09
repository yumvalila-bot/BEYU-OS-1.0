import { apiError, apiOk, guarded } from "@/lib/api";
import { db } from "@/db";
import { familyOfficeDelegations } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { FamilyOfficeError, registerDelegation } from "@/lib/family/office/family-office-service";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/family-office/delegations — the task-delegation register for the
 * acting tenant. Every delegation carries source authority, explicit scope, a
 * period and a responsible person; revocation is always possible and recorded.
 */
export async function GET(request: Request) {
  return guarded(
    request,
    {
      permission: "familyoffice:task.read",
      action: "family.office.delegations.read",
      audit: { objectType: "FAMILY_OFFICE_DELEGATION" },
    },
    async (ctx) => {
      const rows = await db
        .select()
        .from(familyOfficeDelegations)
        .where(eq(familyOfficeDelegations.tenantId, ctx.principal.tenantId))
        .orderBy(desc(familyOfficeDelegations.createdAt))
        .limit(200);
      return apiOk(rows, ctx.traceId);
    },
  );
}

/**
 * POST /api/v1/family-office/delegations — record a delegation. Source, scope,
 * period and responsible person are mandatory (service-refused otherwise).
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "familyoffice:task.manage",
      action: "family.office.delegation.record",
      rateLimit: { limit: 10, windowMs: 60_000 },
      audit: { objectType: "FAMILY_OFFICE_DELEGATION" },
    },
    async (ctx) => {
      const raw = (await ctx.request.json().catch(() => ({}))) as Record<string, unknown>;
      try {
        const id = await registerDelegation(db, {
          tenantId: ctx.principal.tenantId,
          sourceAuthorityRef: String(raw.sourceAuthorityRef ?? ""),
          scopeText: String(raw.scopeText ?? ""),
          responsiblePartyId: String(raw.responsiblePartyId ?? ""),
          startsAt: String(raw.startsAt ?? ""),
          endsAt: String(raw.endsAt ?? ""),
          auditRef: ctx.traceId,
        });
        return apiOk({ id, status: "ACTIVE" }, ctx.traceId);
      } catch (err) {
        if (err instanceof FamilyOfficeError) {
          return apiError(err.code, err.message, 422, ctx.traceId);
        }
        throw err;
      }
    },
  );
}
