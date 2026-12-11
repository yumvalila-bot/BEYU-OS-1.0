import { apiError } from "@/lib/api";
import type { NextResponse } from "next/server";
import { LegalRegistryError } from "@/lib/legal/errors";

/** Map a legal-registry domain refusal to its HTTP answer; null when not ours. */
export function legalRefusal(err: unknown, traceId: string): NextResponse | null {
  if (!(err instanceof LegalRegistryError)) return null;
  const status =
    err.code === "NOT_FOUND"
      ? 404
      : err.code === "CONFLICT" || err.code === "DUPLICATE_INVENTORY_ID"
        ? 409
        : err.code === "FORBIDDEN" || err.code === "CLASSIFICATION_DENIED" || err.code === "AUTHORITY_REQUIRED" || err.code === "MACHINE_INITIATED_REFUSED" || err.code === "TENANT_SCOPE_DENIED"
          ? 403
          : err.code === "VALIDATION_FAILED" || err.code === "REASON_REQUIRED" || err.code === "EVIDENCE_REQUIRED" || err.code === "INVALID_TRANSITION"
            ? 422
            : 400;
  return apiError(err.code, err.message, status, traceId, err.detail);
}
