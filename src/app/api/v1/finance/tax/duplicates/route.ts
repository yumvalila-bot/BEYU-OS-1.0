import { apiError, apiOk, guarded } from "@/lib/api";
import { db } from "@/db";
import { duplicateTaxReviews } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { detectDuplicateTaxCandidates, resolveDuplicateReview } from "@/lib/finance/tax-engine";
import { engineErrorResponse } from "@/lib/finance/engine-http";

export const dynamic = "force-dynamic";

const RESOLUTIONS = ["RESOLVED_DISTINCT", "RESOLVED_DUPLICATE", "ESCALATED"] as const;

/**
 * GET /api/v1/finance/tax/duplicates — the duplicate-exception queue. Every
 * row is an explainable suspicion awaiting authorized human resolution;
 * nothing here has deleted, merged or suppressed an obligation.
 */
export async function GET(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:tax.read",
      action: "finance.tax.duplicates.read",
      audit: { objectType: "DUPLICATE_TAX_REVIEW" },
    },
    async (ctx) => {
      const rows = await db
        .select()
        .from(duplicateTaxReviews)
        .where(eq(duplicateTaxReviews.tenantId, ctx.principal.tenantId))
        .orderBy(desc(duplicateTaxReviews.detectedAt))
        .limit(200);
      return apiOk(rows, ctx.traceId);
    },
  );
}

/**
 * POST /api/v1/finance/tax/duplicates — DETECT or RESOLVE (finance:tax.review).
 * Detection is explainable and non-destructive (amount/date similarity alone
 * never suppresses anything); resolution records who resolved it and why, and
 * both candidate obligations survive the decision either way.
 */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "finance:tax.review",
      action: "finance.tax.duplicates.act",
      rateLimit: { limit: 20, windowMs: 60_000 },
      audit: { objectType: "DUPLICATE_TAX_REVIEW" },
    },
    async (ctx) => {
      const raw = (await ctx.request.json().catch(() => ({}))) as Record<string, unknown>;
      const action = String(raw.action ?? "").trim();
      try {
        if (action === "DETECT") {
          const candidates = await detectDuplicateTaxCandidates(db, {
            tenantId: ctx.principal.tenantId,
            actorRef: ctx.principal.userId,
          });
          return apiOk({ candidates }, ctx.traceId);
        }
        if (action === "RESOLVE") {
          const resolution = String(raw.resolution ?? "") as (typeof RESOLUTIONS)[number];
          if (!RESOLUTIONS.includes(resolution)) {
            return apiError("VALIDATION_REFUSED", `unknown resolution ${resolution}`, 422, ctx.traceId);
          }
          const resolutionNote = String(raw.resolutionNote ?? "").trim();
          if (!resolutionNote) {
            return apiError("VALIDATION_REFUSED", "resolution requires why (resolutionNote)", 422, ctx.traceId);
          }
          await resolveDuplicateReview(db, {
            reviewId: String(raw.reviewId ?? "").trim(),
            tenantId: ctx.principal.tenantId,
            resolvedBy: ctx.principal.userId,
            resolution,
            resolutionNote,
            evidenceRefs: Array.isArray(raw.evidenceRefs) ? raw.evidenceRefs.map(String) : undefined,
          });
          return apiOk({ resolved: true, resolution }, ctx.traceId);
        }
        return apiError("VALIDATION_REFUSED", "action must be DETECT or RESOLVE", 422, ctx.traceId);
      } catch (err) {
        return engineErrorResponse(err, ctx.traceId);
      }
    },
  );
}
