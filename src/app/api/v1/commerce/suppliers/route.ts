import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { commerceSuppliers } from "@/db/schema";
import { guarded, apiOk, apiError } from "@/lib/api";
import { createSupplier, verifySupplier } from "@/lib/commerce/service";

const createSchema = z.object({
  legalEntityId: z.string().min(1),
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(160),
  supplierType: z.enum(["TELECOM_OPERATOR", "AGGREGATOR", "WHOLESALER", "MANUFACTURER", "SERVICE_PROVIDER", "LOGISTICS"]),
  countryCode: z.string().length(2),
  contractRef: z.string().max(120).optional(),
  contractValidFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  contractValidTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  authorizedCategories: z.array(z.string()).optional(),
  isSimulated: z.boolean().optional(),
});

const verifySchema = z.object({
  supplierId: z.string().min(1),
  contractRef: z.string().min(2).max(120),
  contractValidFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  contractValidTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  activate: z.boolean().optional(),
});

export async function GET(request: Request) {
  return guarded(
    request,
    { permission: "commerce:read", action: "COMMERCE_SUPPLIERS_LIST", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const suppliers = await db
        .select()
        .from(commerceSuppliers)
        .where(eq(commerceSuppliers.tenantId, ctx.principal.tenantId))
        .orderBy(desc(commerceSuppliers.createdAt));
      return apiOk({ suppliers }, ctx.traceId, 200, ctx.correlationId);
    },
  );
}

export async function POST(request: Request) {
  return guarded(
    request,
    { permission: "commerce:supplier.manage", action: "COMMERCE_SUPPLIER_CREATE", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const body = createSchema.safeParse(await request.json());
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid supplier payload", 422, ctx.traceId, body.error.flatten());
      const supplier = await createSupplier(
        { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId },
        body.data,
      );
      return apiOk({ supplier }, ctx.traceId, 201, ctx.correlationId);
    },
  );
}

export async function PATCH(request: Request) {
  return guarded(
    request,
    { permission: "commerce:supplier.verify", action: "COMMERCE_SUPPLIER_VERIFY", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const body = verifySchema.safeParse(await request.json());
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid supplier verification payload", 422, ctx.traceId, body.error.flatten());
      const supplier = await verifySupplier(
        { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId },
        body.data,
      );
      return apiOk({ supplier }, ctx.traceId, 200, ctx.correlationId);
    },
  );
}
