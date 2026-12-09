import { apiError, apiOk, guarded } from "@/lib/api";
import { db } from "@/db";
import { taxEvents } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { recordTaxEvent } from "@/lib/finance/tax-engine";
import { engineErrorResponse } from "@/lib/finance/engine-http";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/finance/tax/events — the jurisdiction-aware tax-event register.
 * Every row is a legally distinct obligation identity — a register update can
 * never create another one.
 */
export async function GET(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:tax.read",
      action: "finance.tax.events.read",
      audit: { objectType: "TAX_EVENT" },
    },
    async (ctx) => {
      const rows = await db
        .select()
        .from(taxEvents)
        .where(eq(taxEvents.tenantId, ctx.principal.tenantId))
        .orderBy(desc(taxEvents.createdAt))
        .limit(200);
      return apiOk(rows, ctx.traceId);
    },
  );
}

/**
 * POST /api/v1/finance/tax/events — record a draft tax event against an
 * approved business event. Rates and treatments are NEVER invented: without a
 * versioned rate rule or an explicit authority reference the call is refused
 * with REQUIRES_AUTHORITY (422) and no obligation row is created.
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:tax.assess",
      action: "finance.tax.event.record",
      rateLimit: { limit: 60, windowMs: 60_000 },
      audit: { objectType: "TAX_EVENT" },
    },
    async (ctx) => {
      const raw = (await ctx.request.json().catch(() => ({}))) as Record<string, unknown>;
      const str = (k: string): string => String(raw[k] ?? "").trim();
      for (const key of ["businessEventId", "legalEntityId", "jurisdictionCode", "taxType", "taxableEventClassification", "taxPointDate", "reportingPeriodRef", "taxBaseExact", "taxAmountExact", "currency"]) {
        if (!str(key)) {
          return apiError("VALIDATION_REFUSED", `${key} is required`, 422, ctx.traceId);
        }
      }
      if (!str("rateRuleId") && !str("authorityRef")) {
        return apiError(
          "REQUIRES_AUTHORITY",
          "no approved rule version or authority reference: rates and treatments are never invented",
          422,
          ctx.traceId,
        );
      }
      try {
        const result = await recordTaxEvent(db, {
          tenantId: ctx.principal.tenantId,
          businessEventId: str("businessEventId"),
          legalEntityId: str("legalEntityId"),
          jurisdictionCode: str("jurisdictionCode"),
          subnationalJurisdiction: raw.subnationalJurisdiction ? str("subnationalJurisdiction") : null,
          taxRegistrationRef: raw.taxRegistrationRef ? str("taxRegistrationRef") : null,
          taxType: str("taxType"),
          taxableEventClassification: str("taxableEventClassification"),
          taxPointDate: str("taxPointDate"),
          reportingPeriodRef: str("reportingPeriodRef"),
          taxBaseExact: str("taxBaseExact"),
          taxAmountExact: str("taxAmountExact"),
          currency: str("currency").toUpperCase(),
          rateRuleId: raw.rateRuleId ? str("rateRuleId") : null,
          rateRuleVersion: raw.rateRuleVersion ? Number(raw.rateRuleVersion) : null,
          authorityRef: raw.authorityRef ? str("authorityRef") : null,
          exemptionReliefBasis: (raw.exemptionReliefBasis as Record<string, unknown> | undefined) ?? null,
          withholdingRef: raw.withholdingRef ? str("withholdingRef") : null,
          certificateRef: raw.certificateRef ? str("certificateRef") : null,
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
