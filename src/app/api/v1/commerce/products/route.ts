import { z } from "zod";
import { guarded, apiOk, apiError } from "@/lib/api";
import { can } from "@/lib/authz";
import {
  approveAndActivateProduct,
  createProductDraft,
  getProductVersionHistory,
  listProductsWithSpecs,
  reviseProductPrice,
} from "@/lib/commerce/service";

const createProductSchema = z.object({
  legalEntityId: z.string().min(1),
  sku: z.string().min(2).max(60),
  name: z.string().min(2).max(160),
  description: z.string().max(1000).optional(),
  category: z.string().min(2).max(80),
  productType: z.enum(["PHYSICAL", "DIGITAL", "SERVICE", "TELECOM_BUNDLE"]),
  supplierId: z.string().nullable().optional(),
  countryCode: z.string().length(2),
  currency: z.string().length(3),
  wholesaleCostMinor: z.string().regex(/^\d+$/),
  retailPriceMinor: z.string().regex(/^\d+$/),
  agentPriceMinor: z.string().regex(/^\d+$/).nullable().optional(),
  promoPriceMinor: z.string().regex(/^\d+$/).nullable().optional(),
  minMarginBps: z.number().int().min(-10_000).max(9_999).optional(),
  maxDiscountBps: z.number().int().min(0).max(10_000).optional(),
  fulfilmentMethod: z.enum(["PHYSICAL_DELIVERY", "DIGITAL_API", "MANUAL_ASSISTED", "TELECOM_API", "SELF_SERVICE"]),
  taxClassification: z.string().max(80).optional(),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  isSimulated: z.boolean().optional(),
  telecomSpec: z
    .object({
      operatorCode: z.enum(["VODACOM_TZ", "AIRTEL_TZ", "YAS_TZ", "HALOTEL_TZ", "OTHER_AUTHORIZED"]),
      bundleSizeValue: z.string().regex(/^\d+(\.\d{1,2})?$/),
      bundleUnit: z.enum(["MB", "GB", "UNITS"]),
      validityLabel: z.enum(["DAILY", "WEEKLY", "MONTHLY", "EMERGENCY", "STUDENT", "BUSINESS", "CUSTOM"]),
      validityHours: z.number().int().positive(),
      eligibleCustomerCategories: z.array(z.string()).optional(),
      supplierSkuRef: z.string().nullable().optional(),
    })
    .optional(),
});

const patchProductSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("APPROVE"),
    productId: z.string().min(1),
    approvalRef: z.string().min(2).max(120),
  }),
  z.object({
    action: z.literal("REVISE_PRICE"),
    productId: z.string().min(1),
    wholesaleCostMinor: z.string().regex(/^\d+$/),
    retailPriceMinor: z.string().regex(/^\d+$/),
    agentPriceMinor: z.string().regex(/^\d+$/).nullable().optional(),
    promoPriceMinor: z.string().regex(/^\d+$/).nullable().optional(),
    changeReason: z.string().min(3).max(300),
  }),
]);

export async function GET(request: Request) {
  return guarded(
    request,
    { permission: "commerce:read", action: "COMMERCE_PRODUCTS_LIST", classification: "INTERNAL" },
    async (ctx) => {
      const url = new URL(request.url);
      const historyFor = url.searchParams.get("historyFor");
      if (historyFor) {
        const versions = await getProductVersionHistory(ctx.principal.tenantId, historyFor);
        return apiOk({ productId: historyFor, versions }, ctx.traceId, 200, ctx.correlationId);
      }
      const products = await listProductsWithSpecs(ctx.principal.tenantId);
      return apiOk({ products }, ctx.traceId, 200, ctx.correlationId);
    },
  );
}

export async function POST(request: Request) {
  return guarded(
    request,
    { permission: "commerce:catalogue.manage", action: "COMMERCE_PRODUCT_CREATE", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const body = createProductSchema.safeParse(await request.json());
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid product payload", 422, ctx.traceId, body.error.flatten());
      const product = await createProductDraft(
        { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId },
        body.data,
      );
      return apiOk({ product }, ctx.traceId, 201, ctx.correlationId);
    },
  );
}

export async function PATCH(request: Request) {
  return guarded(
    request,
    { permission: "commerce:read", action: "COMMERCE_PRODUCT_MUTATION", classification: "CONFIDENTIAL" },
    async (ctx) => {
      let raw: unknown;
      try {
        raw = await request.json();
      } catch {
        return apiError("INVALID_JSON", "Request body must be valid JSON", 400, ctx.traceId);
      }
      const body = patchProductSchema.safeParse(raw);
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid product action payload", 422, ctx.traceId, body.error.flatten());
      const requiredPermission =
        body.data.action === "APPROVE" ? "commerce:catalogue.approve" : "commerce:catalogue.manage";
      const decision = can(ctx.principal, requiredPermission, {
        classification: "CONFIDENTIAL",
        tenantId: ctx.principal.tenantId,
      });
      if (!decision.allowed) {
        return apiError("FORBIDDEN", decision.reason, 403, ctx.traceId);
      }
      if (body.data.action === "APPROVE") {
        const product = await approveAndActivateProduct(
          { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId },
          { productId: body.data.productId, approvalRef: body.data.approvalRef },
        );
        return apiOk({ product }, ctx.traceId, 200, ctx.correlationId);
      }
      const product = await reviseProductPrice(
        { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId },
        body.data,
      );
      return apiOk({ product }, ctx.traceId, 200, ctx.correlationId);
    },
  );
}
