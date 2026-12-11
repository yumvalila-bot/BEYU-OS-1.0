import { z } from "zod";
import { guarded, parseBody, withIdempotency } from "@/lib/api";
import { recordAgreementTerms } from "@/lib/finance/investment-waterfall";
import { requireEntityScope } from "../../cash/_lib";

export const dynamic = "force-dynamic";

const TierSchema = z.object({
  sequence: z.number().int().min(1).max(50),
  tierKind: z.enum([
    "RETURN_OF_CAPITAL",
    "PREFERRED_RETURN",
    "GP_CATCH_UP",
    "CARRIED_INTEREST",
    "RESIDUAL",
    "ESCROW_HOLDBACK",
    "WITHHOLDING",
    "CLAWBACK_OFFSET",
    "OTHER_ENTITLEMENT",
  ]),
  tierName: z.string().min(1).max(200),
  beneficiaryClass: z.enum(["LP", "GP", "CO_INVESTOR", "ESCROW_AGENT", "TAX_AUTHORITY", "OTHER"]),
  beneficiaryPartyId: z.string().max(100).nullable().optional(),
  rateBps: z.number().int().min(0).max(10_000).nullable().optional(),
  fixedAmountMinor: z.string().regex(/^\d{1,30}$/).nullable().optional(),
  capMinor: z.string().regex(/^\d{1,30}$/).nullable().optional(),
  legalBasis: z.string().max(500).nullable().optional(),
  evidenceRef: z.string().max(200).nullable().optional(),
  mandatory: z.boolean().optional(),
});

const Schema = z.object({
  fundId: z.string().min(3),
  agreementRef: z.string().min(1).max(200),
  version: z.string().min(1).max(20),
  name: z.string().min(1).max(200),
  currency: z.string().length(3),
  preferredReturnBps: z.number().int().min(0).max(10_000).nullable().optional(),
  preferredCompounding: z.enum(["NONE", "SIMPLE", "COMPOUND_ANNUAL"]).optional(),
  catchUpBps: z.number().int().min(0).max(10_000).nullable().optional(),
  carryBps: z.number().int().min(0).max(10_000).nullable().optional(),
  escrowBps: z.number().int().min(0).max(10_000).nullable().optional(),
  roundingPolicy: z.enum(["FLOOR", "HALF_AWAY_FROM_ZERO", "LARGEST_REMAINDER"]).optional(),
  residualPolicy: z
    .enum(["RETURN_TO_LPS_PRO_RATA", "GP_RESIDUAL", "NAMED_RECIPIENT"])
    .optional(),
  residualRecipientPartyId: z.string().max(100).nullable().optional(),
  withholdingRule: z
    .array(
      z.object({
        scope: z.enum(["ALL", "LP_DISTRIBUTIONS", "PARTY"]),
        taxRuleId: z.string().min(3),
        basisNote: z.string().max(500).optional(),
      }),
    )
    .max(10)
    .optional(),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  legalBasis: z.string().max(500).nullable().optional(),
  tiers: z.array(TierSchema).min(1).max(20),
});

/**
 * POST /api/v1/finance/distribution/terms
 * Record versioned agreement terms FROM an approved agreement + evidence.
 * Every rate is a recorded fact — the engine holds no investor percentages.
 * A calculation is never a payment authorization.
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:distribution.record",
      action: "finance.distribution.terms.record",
      rateLimit: { limit: 30, windowMs: 60_000 },
      audit: { objectType: "INVESTMENT_AGREEMENT_TERMS" },
      databaseContext: "handler",
    },
    async (ctx) => {
      const body = await parseBody(ctx.request, Schema);
      return withIdempotency(ctx, "finance.distribution.terms.record", body, async () => {
        const result = await recordAgreementTerms({
          ...body,
          preferredCompounding: body.preferredCompounding ?? "NONE",
          effectiveTo: body.effectiveTo ?? null,
          withholdingRule: body.withholdingRule ?? [],
          tenantId: ctx.principal.tenantId,
          createdBy: ctx.principal.userId,
        });
        return { status: 200, body: result };
      });
    },
  );
}
