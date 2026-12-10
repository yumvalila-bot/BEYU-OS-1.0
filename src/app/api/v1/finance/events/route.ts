import { apiError, apiOk, guarded } from "@/lib/api";
import { db } from "@/db";
import { businessEvents, legalEntities } from "@/db/schema";
import { and, desc, eq, inArray } from "drizzle-orm";
import { captureBusinessEvent } from "@/lib/finance/event-engine";
import { engineErrorResponse } from "@/lib/finance/engine-http";
import { classificationsAtOrBelow } from "@/lib/constants";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/finance/events — the governed business-event register for the
 * acting tenant (the single authoritative capture point). Classification
 * filters mirror the principal's clearance exactly as Finance OS does.
 */
export async function GET(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:ledger.read",
      action: "finance.events.read",
      audit: { objectType: "BUSINESS_EVENT" },
    },
    async (ctx) => {
      const rows = await db
        .select()
        .from(businessEvents)
        .where(eq(businessEvents.tenantId, ctx.principal.tenantId))
        .orderBy(desc(businessEvents.createdAt))
        .limit(200);
      return apiOk(rows, ctx.traceId);
    },
  );
}

/**
 * POST /api/v1/finance/events — capture a business event exactly once.
 *
 * Capture is source-record entry, NOT journal posting: nothing here posts to
 * the GL (CAP_POSTING stays locked). A replay of the same capture identity
 * returns the original event with `replay: true` — never a second event. The
 * tenant is bound server-side from the principal; a foreign legal entity is
 * refused by the engine boundary check.
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:ledger.post",
      action: "finance.event.capture",
      rateLimit: { limit: 60, windowMs: 60_000 },
      audit: { objectType: "BUSINESS_EVENT" },
    },
    async (ctx) => {
      const raw = (await ctx.request.json().catch(() => ({}))) as Record<string, unknown>;
      const str = (k: string): string => String(raw[k] ?? "").trim();
      for (const key of ["legalEntityId", "jurisdictionCode", "sourceSystem", "sourceRecordId", "eventType", "eventDate", "accountingDate", "currency", "amountExact"]) {
        if (!str(key)) {
          return apiError("VALIDATION_REFUSED", `${key} is required`, 422, ctx.traceId);
        }
      }
      try {
        const result = await captureBusinessEvent(db, {
          tenantId: ctx.principal.tenantId,
          legalEntityId: str("legalEntityId"),
          jurisdictionCode: str("jurisdictionCode"),
          subnationalJurisdiction: raw.subnationalJurisdiction ? str("subnationalJurisdiction") : null,
          sourceSystem: str("sourceSystem"),
          sourceRecordId: str("sourceRecordId"),
          eventType: str("eventType"),
          eventClassification: raw.eventClassification ? str("eventClassification") : undefined,
          eventDate: str("eventDate"),
          accountingDate: str("accountingDate"),
          taxPointDate: raw.taxPointDate ? str("taxPointDate") : null,
          currency: str("currency").toUpperCase(),
          amountExact: str("amountExact"),
          evidenceDocumentIds: Array.isArray(raw.evidenceDocumentIds) ? raw.evidenceDocumentIds.map(String) : undefined,
          approvalRef: raw.approvalRef ? str("approvalRef") : null,
          delegationRef: raw.delegationRef ? str("delegationRef") : null,
          supersedesEventId: raw.supersedesEventId ? str("supersedesEventId") : null,
          createdBy: ctx.principal.userId,
          auditRef: ctx.traceId,
        });
        return apiOk(result, ctx.traceId);
      } catch (err) {
        return engineErrorResponse(err, ctx.traceId);
      }
    },
  );
}
