import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { distributionFloatAccounts, distributionFloatRequests } from "@/db/schema";
import { guarded, apiOk, apiError } from "@/lib/api";
import {
  createFloatAccount,
  decideFloatRequest,
  requestFloatOperation,
} from "@/lib/distribution/service";

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("CREATE_ACCOUNT"),
    legalEntityId: z.string().min(1),
    accountKind: z.enum(["SUPPLIER_PREPAID_CREDIT", "AGENT_OPERATIONAL_FLOAT"]),
    supplierId: z.string().nullable().optional(),
    agentId: z.string().nullable().optional(),
    currency: z.string().length(3),
    initialAvailableMinor: z.string().regex(/^\d+$/).optional(),
    lowThresholdMinor: z.string().regex(/^\d+$/).optional(),
    sourceReference: z.string().nullable().optional(),
    isSimulated: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("REQUEST_OP"),
    floatAccountId: z.string().min(1),
    requestType: z.enum(["REPLENISHMENT", "RESERVATION", "RELEASE", "ADJUSTMENT"]),
    currency: z.string().length(3),
    amountMinor: z.string().regex(/^[1-9]\d*$/),
    evidenceRef: z.string().nullable().optional(),
  }),
]);

const decideSchema = z.object({
  requestId: z.string().min(1),
  approve: z.boolean(),
});

export async function GET(request: Request) {
  return guarded(
    request,
    { permission: "distribution:read", action: "DISTRIBUTION_FLOAT_LIST", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const [accounts, requests] = await Promise.all([
        db.select().from(distributionFloatAccounts).where(eq(distributionFloatAccounts.tenantId, ctx.principal.tenantId)),
        db.select().from(distributionFloatRequests).where(eq(distributionFloatRequests.tenantId, ctx.principal.tenantId)).orderBy(desc(distributionFloatRequests.createdAt)).limit(100),
      ]);
      return apiOk(
        {
          boundaryNote: "Operational credit visibility only — NOT customer deposits or a competing wallet/ledger.",
          accounts,
          requests,
        },
        ctx.traceId,
        200,
        ctx.correlationId,
      );
    },
  );
}

export async function POST(request: Request) {
  return guarded(
    request,
    { permission: "distribution:float.request", action: "DISTRIBUTION_FLOAT_REQUEST", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const body = postSchema.safeParse(await request.json());
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid float payload", 422, ctx.traceId, body.error.flatten());
      const actor = { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId };
      if (body.data.action === "CREATE_ACCOUNT") {
        const account = await createFloatAccount(actor, body.data);
        return apiOk({ account }, ctx.traceId, 201, ctx.correlationId);
      }
      const floatRequest = await requestFloatOperation(actor, body.data);
      return apiOk({ floatRequest }, ctx.traceId, 201, ctx.correlationId);
    },
  );
}

export async function PATCH(request: Request) {
  return guarded(
    request,
    { permission: "distribution:float.approve", action: "DISTRIBUTION_FLOAT_DECIDE", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const body = decideSchema.safeParse(await request.json());
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid float decision payload", 422, ctx.traceId, body.error.flatten());
      const floatRequest = await decideFloatRequest(
        { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId },
        body.data,
      );
      return apiOk({ floatRequest }, ctx.traceId, 200, ctx.correlationId);
    },
  );
}
