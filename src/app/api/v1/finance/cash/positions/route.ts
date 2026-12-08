import { z } from "zod";
import { guarded, parseBody, withIdempotency } from "@/lib/api";
import { recordCashPosition } from "@/lib/finance/cash-waterfall";
import { requireEntityScope } from "../_lib";

export const dynamic = "force-dynamic";

const Schema = z.object({
  legalEntityId: z.string().min(3),
  currency: z.string().length(3),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sourceType: z.enum(["BANK_REPORTED", "GL"]),
  sourceRef: z.string().min(1).max(200),
  amountMinor: z.string().regex(/^\d{1,30}$/),
  availabilityKind: z.enum(["UNRESTRICTED", "RESTRICTED", "COMMITTED", "OPERATING_RESERVE"]),
  restrictionRef: z.string().max(200).nullable().optional(),
  reconciliationStatus: z.enum(["RECONCILED", "UNRECONCILED"]),
  evidenceRef: z.string().min(1).max(200),
});

/**
 * POST /api/v1/finance/cash/positions
 * Record a classified cash balance pointing at its source of truth. Idempotent
 * on (entity, currency, asOf, sourceType, sourceRef). Recording never moves money.
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:cash.record",
      action: "finance.cash.position.record",
      rateLimit: { limit: 60, windowMs: 60_000 },
      audit: { objectType: "CASH_POSITION" },
      databaseContext: "handler",
    },
    async (ctx) => {
      const body = await parseBody(ctx.request, Schema);
      const scopeError = requireEntityScope(ctx, body.legalEntityId);
      if (scopeError) return scopeError;
      return withIdempotency(ctx, "finance.cash.position.record", body, async () => {
        const result = await recordCashPosition({
          ...body,
          restrictionRef: body.restrictionRef ?? null,
          tenantId: ctx.principal.tenantId,
          recordedBy: ctx.principal.userId,
        });
        return { status: 200, body: result };
      });
    },
  );
}
