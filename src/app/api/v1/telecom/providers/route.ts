import { z } from "zod";
import { guarded, apiOk, apiError } from "@/lib/api";
import {
  ensureTelecomProviderCatalogue,
  getTelecomOverview,
  recordOperatorPolicy,
} from "@/lib/telecom/service";

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("INIT_CATALOGUE"),
    countryCode: z.string().length(2).optional(),
  }),
  z.object({
    action: z.literal("RECORD_POLICY"),
    countryCode: z.string().length(2),
    operatorCode: z.enum(["VODACOM_TZ", "AIRTEL_TZ", "YAS_TZ", "HALOTEL_TZ", "AGGREGATOR_TZ", "ALL_OPERATORS_EXAMPLE"]),
    ruleCode: z.string().min(2).max(60),
    ruleName: z.string().min(2).max(160),
    ruleValue: z.record(z.string(), z.unknown()),
    policyScope: z.enum(["CONSUMER_EXAMPLE", "COMMERCIAL_CONTRACT", "REGULATORY"]),
    sourceCitation: z.string().min(3).max(400),
    effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  }),
]);

export async function GET(request: Request) {
  return guarded(
    request,
    { permission: "telecom:read", action: "TELECOM_OVERVIEW_READ", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const overview = await getTelecomOverview(ctx.principal.tenantId);
      return apiOk(overview, ctx.traceId, 200, ctx.correlationId);
    },
  );
}

export async function POST(request: Request) {
  return guarded(
    request,
    { permission: "telecom:provider.manage", action: "TELECOM_PROVIDER_CONFIGURE", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const body = postSchema.safeParse(await request.json());
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid telecom config payload", 422, ctx.traceId, body.error.flatten());
      const actor = { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId };
      if (body.data.action === "INIT_CATALOGUE") {
        const inserted = await ensureTelecomProviderCatalogue(actor, body.data.countryCode ?? "TZ");
        return apiOk({ inserted }, ctx.traceId, 201, ctx.correlationId);
      }
      const policy = await recordOperatorPolicy(actor, body.data);
      return apiOk({ policy }, ctx.traceId, 201, ctx.correlationId);
    },
  );
}
