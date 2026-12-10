import { z } from "zod";
import { guarded, parseBody, withIdempotency } from "@/lib/api";
import { recordCashFlowEvent } from "@/lib/finance/cash-waterfall";
import { requireEntityScope } from "../_lib";

export const dynamic = "force-dynamic";

const Schema = z.object({
  legalEntityId: z.string().min(3),
  currency: z.string().length(3),
  direction: z.enum(["INFLOW", "OUTFLOW"]),
  flowKind: z.enum([
    "CUSTOMER_RECEIPT",
    "RECEIVABLES_COLLECTION",
    "OPERATING_RECEIPT",
    "FINANCING_PROCEEDS",
    "CAPITAL_CONTRIBUTION",
    "INVESTMENT_PROCEEDS",
    "INTERCOMPANY_RECEIPT_APPROVED",
    "ASSET_DISPOSAL",
    "OTHER_AUTHORIZED_RECEIPT",
    "AUTHORIZED_PAYMENT",
  ]),
  amountMinor: z.string().regex(/^\d{1,30}$/),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  idempotencyKey: z.string().min(3).max(200),
  sourceSystem: z.string().min(1).max(100),
  sourceRef: z.string().max(200).nullable().optional(),
  sourceEventId: z.string().max(200).nullable().optional(),
  correlationId: z.string().max(200).nullable().optional(),
  evidenceRef: z.string().min(1).max(200),
});

/**
 * POST /api/v1/finance/cash/events
 * Recognize an ACTUAL cash flow event. Duplicate recognition is structurally
 * impossible (tenant-unique idempotency key). Revenue-shaped kinds can never
 * carry capital/financing semantics and vice versa (DB CHECK).
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:cash.record",
      action: "finance.cash.event.record",
      rateLimit: { limit: 60, windowMs: 60_000 },
      audit: { objectType: "CASH_FLOW_EVENT" },
      databaseContext: "handler",
    },
    async (ctx) => {
      const body = await parseBody(ctx.request, Schema);
      const scopeError = requireEntityScope(ctx, body.legalEntityId);
      if (scopeError) return scopeError;
      return withIdempotency(ctx, "finance.cash.event.record", body, async () => {
        const result = await recordCashFlowEvent({
          ...body,
          sourceRef: body.sourceRef ?? null,
          sourceEventId: body.sourceEventId ?? null,
          correlationId: body.correlationId ?? null,
          tenantId: ctx.principal.tenantId,
          recognizedBy: ctx.principal.userId,
        });
        return { status: 200, body: result };
      });
    },
  );
}
