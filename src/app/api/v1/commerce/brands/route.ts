import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { commerceBrands } from "@/db/schema";
import { guarded, apiOk, apiError } from "@/lib/api";
import { registerCommerceBrand } from "@/lib/commerce/service";

const createBrandSchema = z.object({
  legalEntityId: z.string().min(1),
  code: z.string().min(2).max(40),
  brandName: z.string().min(2).max(160),
  slogan: z.string().max(200).optional(),
  countryCode: z.string().length(2),
  currency: z.string().length(3),
  timezone: z.string().max(80).optional(),
  taxJurisdiction: z.string().min(2).max(80),
  authorizedActivities: z.array(z.string()).optional(),
  operatingStatus: z.enum(["PRE_LAUNCH", "SIMULATION_ONLY", "ACTIVE", "SUSPENDED", "RETIRED"]).optional(),
  registrationStatus: z.enum(["PROPOSED", "INCORPORATION_PENDING", "REGISTERED", "ACTIVE", "SUSPENDED", "DISSOLVED"]).optional(),
  licensingStatus: z.enum(["PENDING_ASSESSMENT", "APPLICATION_SUBMITTED", "LICENSED", "EXEMPT_CONFIRMED", "NOT_AUTHORIZED"]).optional(),
  isSimulated: z.boolean().optional(),
});

export async function GET(request: Request) {
  return guarded(
    request,
    { permission: "commerce:read", action: "COMMERCE_BRANDS_LIST", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const rows = await db
        .select()
        .from(commerceBrands)
        .where(eq(commerceBrands.tenantId, ctx.principal.tenantId))
        .orderBy(desc(commerceBrands.createdAt));
      return apiOk({ brands: rows }, ctx.traceId, 200, ctx.correlationId);
    },
  );
}

export async function POST(request: Request) {
  return guarded(
    request,
    { permission: "commerce:brand.manage", action: "COMMERCE_BRAND_REGISTER", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const body = createBrandSchema.safeParse(await request.json());
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid brand payload", 422, ctx.traceId, body.error.flatten());
      const brand = await registerCommerceBrand(
        { tenantId: ctx.principal.tenantId, userId: ctx.principal.userId, correlationId: ctx.correlationId },
        body.data,
      );
      return apiOk({ brand }, ctx.traceId, 201, ctx.correlationId);
    },
  );
}
