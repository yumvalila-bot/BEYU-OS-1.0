import { apiError, apiOk, guarded } from "@/lib/api";
import { db } from "@/db";
import { transitionTaxEventStatus, type FilingStatus, type PaymentStatus } from "@/lib/finance/tax-engine";
import { engineErrorResponse } from "@/lib/finance/engine-http";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/finance/tax/events/:id/status — evidence-backed status moves.
 *
 * Capability by act (the existing tax authority classes — no new authority is
 * invented): recording a submission needs finance:tax.submit; recording
 * acceptance/rejection or confirmed settlement evidence needs
 * finance:tax.receipt; any other transition is a specialist review
 * (finance:tax.review). The engine independently refuses statuses that claim
 * filing or settlement without the evidence they name.
 */
export async function POST(request: Request, ctx2: { params: Promise<{ id: string }> }) {
  const { id } = await ctx2.params;
  return guarded(
    request,
    {
      permission: "finance:tax.review",
      action: "finance.tax.event.status",
      rateLimit: { limit: 60, windowMs: 60_000 },
      audit: { objectType: "TAX_EVENT", objectId: id },
    },
    async (ctx) => {
      const raw = (await ctx.request.json().catch(() => ({}))) as Record<string, unknown>;
      const filingStatus = raw.filingStatus ? String(raw.filingStatus) : undefined;
      const paymentStatus = raw.paymentStatus ? String(raw.paymentStatus) : undefined;
      const submits = filingStatus === "SUBMITTED";
      const receipts =
        filingStatus === "ACCEPTED" ||
        filingStatus === "REJECTED" ||
        filingStatus === "AMENDED" ||
        paymentStatus === "CONFIRMED_SETTLED";
      const needed = submits ? "finance:tax.submit" : receipts ? "finance:tax.receipt" : "finance:tax.review";
      const gate = await import("@/lib/authz").then((m) => m.can(ctx.principal, needed));
      if (!gate.allowed) {
        return apiError("PERMISSION_REFUSED", `this status change requires ${needed}`, 403, ctx.traceId);
      }
      try {
        await transitionTaxEventStatus(db, {
          taxEventId: id,
          tenantId: ctx.principal.tenantId,
          actorPartyId: ctx.principal.userId,
          filingStatus: filingStatus as FilingStatus | undefined,
          paymentStatus: paymentStatus as PaymentStatus | undefined,
          reconciliationStatus: raw.reconciliationStatus
            ? (String(raw.reconciliationStatus) as "UNRECONCILED" | "RECONCILED" | "DISPUTED")
            : undefined,
          reason: raw.reason ? String(raw.reason) : undefined,
          evidenceRef: raw.evidenceRef ? String(raw.evidenceRef) : undefined,
          statusInquiryRef: raw.statusInquiryRef ? String(raw.statusInquiryRef) : undefined,
        });
        return apiOk({ id, recorded: true }, ctx.traceId);
      } catch (err) {
        return engineErrorResponse(err, ctx.traceId);
      }
    },
  );
}
