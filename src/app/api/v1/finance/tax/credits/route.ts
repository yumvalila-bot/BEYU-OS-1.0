import { apiError, apiOk, guarded } from "@/lib/api";
import { db } from "@/db";
import { taxCreditClaims } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { claimTaxCredit, TaxEngineError, type ClaimTaxCreditInput } from "@/lib/finance/tax-engine";
import { engineErrorResponse } from "@/lib/finance/engine-http";

export const dynamic = "force-dynamic";

const CREDIT_KINDS = ["INPUT_VAT", "WITHHOLDING", "ADVANCE_TAX", "REFUND", "EXEMPTION_RELIEF", "OTHER"] as const;

/**
 * GET /api/v1/finance/tax/credits — the credits/withholding/reliefs register.
 * Gross vs withholding vs net vs expense vs recoverable stay distinct fields;
 * nothing here asserts that an amount is recoverable.
 */
export async function GET(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:tax.read",
      action: "finance.tax.credits.read",
      audit: { objectType: "TAX_CREDIT_CLAIM" },
    },
    async (ctx) => {
      const rows = await db
        .select()
        .from(taxCreditClaims)
        .where(eq(taxCreditClaims.tenantId, ctx.principal.tenantId))
        .orderBy(desc(taxCreditClaims.createdAt))
        .limit(200);
      return apiOk(rows, ctx.traceId);
    },
  );
}

/**
 * POST /api/v1/finance/tax/credits — claim a credit/withholding/relief once
 * per (taxpayer, kind, originating obligation, period). A second claim is
 * refused with the first claim's identity (409) — never merged, never
 * silently allowed. Without eligibility evidence the claim is preserved as a
 * DRAFT review object and the response carries REQUIRES_AUTHORITY.
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:tax.assess",
      action: "finance.tax.credit.claim",
      rateLimit: { limit: 30, windowMs: 60_000 },
      audit: { objectType: "TAX_CREDIT_CLAIM" },
    },
    async (ctx) => {
      const raw = (await ctx.request.json().catch(() => ({}))) as Record<string, unknown>;
      const str = (k: string): string => String(raw[k] ?? "").trim();
      const creditKind = str("creditKind") as ClaimTaxCreditInput["creditKind"];
      if (!CREDIT_KINDS.includes(creditKind)) {
        return apiError("VALIDATION_REFUSED", `unknown creditKind ${creditKind}`, 422, ctx.traceId);
      }
      for (const key of ["legalEntityId", "originTaxEventId", "reportingPeriodRef", "claimedAmountExact", "currency", "basisText"]) {
        if (!str(key)) {
          return apiError("VALIDATION_REFUSED", `${key} is required`, 422, ctx.traceId);
        }
      }
      try {
        const result = await claimTaxCredit(db, {
          tenantId: ctx.principal.tenantId,
          legalEntityId: str("legalEntityId"),
          creditKind,
          originTaxEventId: str("originTaxEventId"),
          reportingPeriodRef: str("reportingPeriodRef"),
          claimedAmountExact: str("claimedAmountExact"),
          currency: str("currency").toUpperCase(),
          basisText: str("basisText"),
          eligibilityRuleRef: raw.eligibilityRuleRef ? str("eligibilityRuleRef") : null,
          authorityRef: raw.authorityRef ? str("authorityRef") : null,
          certificateRef: raw.certificateRef ? str("certificateRef") : null,
          evidenceDocumentIds: Array.isArray(raw.evidenceDocumentIds) ? raw.evidenceDocumentIds.map(String) : undefined,
          createdBy: ctx.principal.userId,
          auditRef: ctx.traceId,
        });
        return apiOk(result, ctx.traceId);
      } catch (err) {
        if (err instanceof TaxEngineError && err.code === "REQUIRES_AUTHORITY") {
          // The DRAFT review object was preserved; surface its identity so the
          // exception queue can pick it up — the refusal itself is honest.
          return apiError("REQUIRES_AUTHORITY", err.message, 422, ctx.traceId);
        }
        return engineErrorResponse(err, ctx.traceId);
      }
    },
  );
}
