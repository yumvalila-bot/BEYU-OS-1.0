import { z } from "zod";
import { guarded, apiOk, apiError } from "@/lib/api";
import {
  createCommerceOrder,
  getOrderDetail,
  listOrdersForTenant,
  transitionOrderLifecycle,
} from "@/lib/commerce/service";

const createOrderSchema = z.object({
  legalEntityId: z.string().min(1),
  brandId: z.string().nullable().optional(),
  idempotencyKey: z.string().min(4).max(160),
  customerId: z.string().min(1),
  agentId: z.string().nullable().optional(),
  productId: z.string().min(1),
  recipientMsisdn: z.string().min(9).max(20),
  quantity: z.number().int().positive().max(1000).optional(),
  tier: z.enum(["RETAIL", "AGENT", "PROMO"]).optional(),
  requestedDiscountMinor: z.string().regex(/^\d+$/).optional(),
  paymentFeeMinor: z.string().regex(/^\d+$/).optional(),
  taxMinor: z.string().regex(/^\d+$/).optional(),
  commissionMinor: z.string().regex(/^\d+$/).optional(),
  channel: z.enum(["PORTAL", "AGENT_PORTAL", "WHATSAPP", "API", "BACKOFFICE", "USSD_FUTURE"]).optional(),
  isRecurring: z.boolean().optional(),
  overrideApprovalRef: z.string().nullable().optional(),
  isSimulated: z.boolean().optional(),
});

const transitionSchema = z.object({
  orderId: z.string().min(1),
  axis: z.enum(["ORDER", "PAYMENT", "FULFILMENT"]),
  toStatus: z.string().min(2).max(40),
  reason: z.string().max(400).optional(),
  paymentTransactionId: z.string().nullable().optional(),
  paymentReference: z.string().nullable().optional(),
  providerReference: z.string().nullable().optional(),
});

export async function GET(request: Request) {
  return guarded(
    request,
    { permission: "commerce:read", action: "COMMERCE_ORDERS_LIST", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const url = new URL(request.url);
      const orderId = url.searchParams.get("orderId");
      if (orderId) {
        const detail = await getOrderDetail(ctx.principal.tenantId, orderId);
        if (!detail) return apiError("NOT_FOUND", "Order not found", 404, ctx.traceId);
        return apiOk(detail, ctx.traceId, 200, ctx.correlationId);
      }
      const orders = await listOrdersForTenant(ctx.principal.tenantId, {
        agentId: url.searchParams.get("agentId") ?? undefined,
        status: url.searchParams.get("status") ?? undefined,
      });
      return apiOk({ orders }, ctx.traceId, 200, ctx.correlationId);
    },
  );
}

export async function POST(request: Request) {
  return guarded(
    request,
    { permission: "commerce:order.create", action: "COMMERCE_ORDER_CREATE", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const body = createOrderSchema.safeParse(await request.json());
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid order payload", 422, ctx.traceId, body.error.flatten());
      const result = await createCommerceOrder(
        { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId },
        body.data,
      );
      return apiOk(result, ctx.traceId, result.idempotentReplay ? 200 : 201, ctx.correlationId);
    },
  );
}

export async function PATCH(request: Request) {
  return guarded(
    request,
    { permission: "commerce:order.manage", action: "COMMERCE_ORDER_TRANSITION", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const body = transitionSchema.safeParse(await request.json());
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid order transition payload", 422, ctx.traceId, body.error.flatten());
      const order = await transitionOrderLifecycle(
        { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId },
        body.data,
      );
      return apiOk({ order }, ctx.traceId, 200, ctx.correlationId);
    },
  );
}
