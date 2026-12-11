import { apiError, apiOk, guarded } from "@/lib/api";
import { db } from "@/db";
import { FamilyOfficeError, revokeDelegation } from "@/lib/family/office/family-office-service";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/family-office/delegations/:id/revoke — the revocation path is
 * part of every delegation: when, who and why are mandatory and recorded.
 */
export async function POST(request: Request, ctx2: { params: Promise<{ id: string }> }) {
  const { id } = await ctx2.params;
  return guarded(
    request,
    {
      permission: "familyoffice:task.manage",
      action: "family.office.delegation.revoke",
      rateLimit: { limit: 10, windowMs: 60_000 },
      audit: { objectType: "FAMILY_OFFICE_DELEGATION" },
    },
    async (ctx) => {
      const raw = (await ctx.request.json().catch(() => ({}))) as Record<string, unknown>;
      try {
        await revokeDelegation(db, id, {
          revokedByPartyId: String(raw.revokedByPartyId ?? ctx.principal.userId),
          revocationReason: String(raw.revocationReason ?? ""),
        });
        return apiOk({ id, status: "REVOKED" }, ctx.traceId);
      } catch (err) {
        if (err instanceof FamilyOfficeError) {
          return apiError(err.code, err.message, 422, ctx.traceId);
        }
        throw err;
      }
    },
  );
}
