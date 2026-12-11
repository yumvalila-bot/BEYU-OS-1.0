/**
 * Shared guards for the two waterfall route families: tenant pinning (a
 * request never supplies its own tenant) and legal-entity scope checks.
 */
import { apiError } from "@/lib/api";
import type { HandlerContext } from "@/lib/api";

export function requireEntityScope(
  ctx: HandlerContext,
  legalEntityId: string,
): ReturnType<typeof apiError> | null {
  if (ctx.principal.entityScope.length > 0 && !ctx.principal.entityScope.includes(legalEntityId)) {
    return apiError(
      "NOT_FOUND",
      "Resource not found within your authorised entity scope.",
      404,
      ctx.traceId,
    );
  }
  return null;
}
