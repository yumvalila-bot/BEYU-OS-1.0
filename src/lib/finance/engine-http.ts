import type { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { EventEngineError } from "@/lib/finance/event-engine";
import { TaxEngineError } from "@/lib/finance/tax-engine";

/**
 * Engine error → honest HTTP mapping for the Finance OS API surface.
 *
 * The engines refuse with typed codes (never silent); this maps them to
 * truthful statuses so a client can never mistake a refusal for success:
 * - authority/validation/evidence gaps are 422 (REQUIRES_AUTHORITY included —
 *   a rate or treatment was NOT invented),
 * - duplicate and illegal-transition refusals are 409,
 * - tenant/boundary refusals are 403,
 * - unknown references are 404.
 */
export function engineErrorResponse(
  err: unknown,
  traceId: string,
  details?: Record<string, unknown>,
): NextResponse {
  if (err instanceof EventEngineError || err instanceof TaxEngineError) {
    const status =
      err.code === "DUPLICATE_REFUSED" ||
      err.code === "DUPLICATE_CLAIM_REFUSED" ||
      err.code === "ILLEGAL_TRANSITION"
        ? 409
        : err.code === "BOUNDARY_REFUSED"
          ? 403
          : err.code === "NOT_FOUND"
            ? 404
            : 422;
    return apiError(err.code, err.message, status, traceId, details);
  }
  return apiError("ENGINE_REFUSED", "the governed engine refused the operation", 500, traceId, details);
}
