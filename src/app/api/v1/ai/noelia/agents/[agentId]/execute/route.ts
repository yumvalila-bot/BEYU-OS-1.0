import { z } from "zod";
import { apiError, apiOk, guarded, parseBody } from "@/lib/api";
import { resolveNoeliaAuthorizedScope } from "@/lib/noelia/scope-service";
import { createDefaultNoeliaToolRegistry } from "@/lib/noelia/default-tools";
import { resolveWorkforceExecution, type WorkforceCapabilityIndex } from "@/lib/noelia/cognitive/workforce";

export const dynamic = "force-dynamic";

const ExecuteSchema = z.object({
  capability: z.string().trim().min(1).max(120),
  input: z.unknown(),
}).strict();

/**
 * POST /api/v1/ai/noelia/agents/[agentId]/execute
 *
 * Executes exactly one capability that the canonical HIVE profile declares,
 * then delegates authority, input/output validation, timeout and execution to
 * the existing NoeliaToolRegistry. This is not a free-form agent loop or model
 * call: a profile cannot select an undeclared tool or widen caller authority.
 */
export async function POST(request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = await params;

  return guarded(
    request,
    {
      permission: "ai:noelia.query",
      action: "ai.noelia.workforce.execute",
      rateLimit: { limit: 20, windowMs: 60_000 },
      audit: { objectType: "AI_DECISION", objectId: agentId },
    },
    async (ctx) => {
      const body = await parseBody(ctx.request, ExecuteSchema);
      const profileCode = agentId.toUpperCase();
      const scope = await resolveNoeliaAuthorizedScope(ctx.principal);
      const registry = createDefaultNoeliaToolRegistry();
      const toolContext = {
        principal: ctx.principal,
        traceId: ctx.traceId,
        target: {
          tenantId: ctx.principal.tenantId,
          legalEntityId: null,
          countryCode: null,
        },
        scope,
      };
      const authorizedCapabilities = registry.authorizedToolNames(toolContext);
      const registered = registry.list().filter((tool) => tool.registered);
      const registeredNames = new Set(registered.map((tool) => tool.name));
      const capabilityIndex: WorkforceCapabilityIndex = {
        registered: registeredNames,
        riskOf: (capability) => {
          const definition = registry.definition(capability);
          return definition?.risk ?? null;
        },
      };
      const resolution = resolveWorkforceExecution(
        profileCode,
        body.capability,
        authorizedCapabilities,
        capabilityIndex,
      );

      if (resolution.status === "PROFILE_UNKNOWN") {
        return apiError("WORKFORCE_PROFILE_NOT_FOUND", "The requested HIVE profile does not exist.", 404, ctx.traceId);
      }
      if (resolution.status === "CAPABILITY_NOT_DECLARED") {
        return apiError(
          "WORKFORCE_CAPABILITY_NOT_DECLARED",
          "The requested capability is not declared by this HIVE profile.",
          403,
          ctx.traceId,
        );
      }
      if (resolution.status === "CAPABILITY_NOT_AUTHORIZED") {
        return apiError(
          "WORKFORCE_CAPABILITY_DENIED",
          "The requested capability is outside this profile's caller-authorized reach.",
          403,
          ctx.traceId,
        );
      }

      const result = await registry.invoke(
        resolution.capability,
        { ...toolContext, authorizedCapabilities },
        body.input,
      );
      if (!result.allowed) {
        const status = result.decision.code === "INPUT_INVALID" || result.decision.code === "OUTPUT_INVALID" ? 422 : 403;
        return apiError(result.decision.code, result.decision.reason, status, ctx.traceId);
      }

      return apiOk(
        {
          profile: {
            id: resolution.profile.code,
            title: resolution.profile.title,
            brain: resolution.profile.brain,
          },
          capability: resolution.capability,
          executionMode: "GOVERNED_TOOL",
          modelUsed: false,
          effectiveCapabilities: resolution.effectiveCapabilities,
          result: result.output,
        },
        ctx.traceId,
      );
    },
  );
}
