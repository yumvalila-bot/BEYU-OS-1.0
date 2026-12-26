import { z } from "zod";
import { guarded, apiOk, apiError } from "@/lib/api";
import { can } from "@/lib/authz";
import {
  getAgentPortalView,
  getDistributionOverview,
  onboardAgent,
  reparentAgent,
  verifyAgent,
} from "@/lib/distribution/service";

const onboardSchema = z.object({
  legalEntityId: z.string().min(1),
  agentCode: z.string().min(2).max(40),
  displayName: z.string().min(2).max(160),
  agentTier: z.enum(["COMPANY_DIRECT", "MASTER_AGENT", "SUPER_AGENT", "AGENT"]),
  parentAgentId: z.string().nullable().optional(),
  territoryId: z.string().nullable().optional(),
  userId: z.string().nullable().optional(),
  employeeId: z.string().nullable().optional(),
  contactMsisdn: z.string().min(9).max(20),
  contractRef: z.string().nullable().optional(),
  salesTargetMinor: z.string().regex(/^\d+$/).optional(),
  salesTargetUnits: z.number().int().nonnegative().optional(),
  currency: z.string().length(3).optional(),
  isSimulated: z.boolean().optional(),
});

const patchSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("VERIFY"), agentId: z.string().min(1), activate: z.boolean().optional() }),
  z.object({ action: z.literal("REPARENT"), agentId: z.string().min(1), newParentAgentId: z.string().nullable() }),
]);

export async function GET(request: Request) {
  return guarded(
    request,
    { permission: "distribution:read", action: "DISTRIBUTION_AGENTS_LIST", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const url = new URL(request.url);
      if (url.searchParams.get("scope") === "self") {
        const portal = await getAgentPortalView(ctx.principal.tenantId, ctx.principal.userId);
        return apiOk(portal, ctx.traceId, 200, ctx.correlationId);
      }
      const overview = await getDistributionOverview(ctx.principal.tenantId);
      return apiOk(overview, ctx.traceId, 200, ctx.correlationId);
    },
  );
}

export async function POST(request: Request) {
  return guarded(
    request,
    { permission: "distribution:agent.manage", action: "DISTRIBUTION_AGENT_ONBOARD", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const body = onboardSchema.safeParse(await request.json());
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid agent payload", 422, ctx.traceId, body.error.flatten());
      const agent = await onboardAgent(
        { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId },
        body.data,
      );
      return apiOk({ agent }, ctx.traceId, 201, ctx.correlationId);
    },
  );
}

export async function PATCH(request: Request) {
  return guarded(
    request,
    { permission: "distribution:read", action: "DISTRIBUTION_AGENT_MUTATION", classification: "CONFIDENTIAL" },
    async (ctx) => {
      let raw: unknown;
      try {
        raw = await request.json();
      } catch {
        return apiError("INVALID_JSON", "Request body must be valid JSON", 400, ctx.traceId);
      }
      const body = patchSchema.safeParse(raw);
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid agent action payload", 422, ctx.traceId, body.error.flatten());
      const requiredPermission =
        body.data.action === "VERIFY" ? "distribution:agent.verify" : "distribution:agent.manage";
      const decision = can(ctx.principal, requiredPermission, {
        classification: "CONFIDENTIAL",
        tenantId: ctx.principal.tenantId,
      });
      if (!decision.allowed) {
        return apiError("FORBIDDEN", decision.reason, 403, ctx.traceId);
      }
      const agent =
        body.data.action === "VERIFY"
          ? await verifyAgent(
              { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId },
              body.data,
            )
          : await reparentAgent(
              { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId },
              body.data,
            );
      return apiOk({ agent }, ctx.traceId, 200, ctx.correlationId);
    },
  );
}
