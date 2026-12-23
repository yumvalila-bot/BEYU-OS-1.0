import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { commerceCustomers } from "@/db/schema";
import { guarded, apiOk, apiError } from "@/lib/api";
import { formatMoneyDisplay, hashMsisdn } from "@/lib/commerce/money";
import {
  getOrderStatusSummaryByNumber,
  listProductsWithSpecs,
} from "@/lib/commerce/service";
import {
  parseWhatsAppCommand,
  renderWhatsAppReply,
} from "@/lib/commerce/whatsapp-commands";

const webhookSchema = z.object({
  fromMsisdn: z.string().min(9).max(20),
  messageText: z.string().min(1).max(1000),
  locale: z.enum(["sw", "en"]).optional(),
  brandName: z.string().max(120).optional(),
  slogan: z.string().max(160).optional(),
  isSimulated: z.boolean().optional(),
});

/**
 * Official WhatsApp Business conversational command endpoint (authenticated adapter surface).
 * Uses consent check + MSISDN hashing + Swahili/English command routing.
 * Does NOT call any external Meta/WhatsApp API without approved credentials/provider setup.
 */
export async function POST(request: Request) {
  return guarded(
    request,
    { permission: "commerce:order.create", action: "COMMERCE_WHATSAPP_COMMAND", classification: "CONFIDENTIAL" },
    async (ctx) => {
      const body = webhookSchema.safeParse(await request.json());
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid WhatsApp command payload", 422, ctx.traceId, body.error.flatten());

      const msisdnHash = hashMsisdn(body.data.fromMsisdn, ctx.principal.tenantId);
      const [customer] = await db
        .select()
        .from(commerceCustomers)
        .where(and(eq(commerceCustomers.tenantId, ctx.principal.tenantId), eq(commerceCustomers.msisdnHash, msisdnHash)))
        .limit(1);

      const parsed = parseWhatsAppCommand(
        body.data.messageText,
        body.data.locale ?? (customer?.preferredLanguage === "en" ? "en" : "sw"),
      );

      let cataloguePreview: Array<{ sku: string; name: string; priceDisplay: string }> | undefined;
      if (parsed.kind === "PRICE") {
        const products = await listProductsWithSpecs(ctx.principal.tenantId);
        cataloguePreview = products
          .filter((p) => p.status === "ACTIVE" && p.approvalStatus === "APPROVED")
          .slice(0, 10)
          .map((p) => ({
            sku: p.sku,
            name: p.name,
            priceDisplay: formatMoneyDisplay(BigInt(p.retailPriceMinor), p.currency),
          }));
      }

      let orderStatus = null;
      if (parsed.kind === "STATUS" && parsed.args[0]) {
        orderStatus = await getOrderStatusSummaryByNumber(ctx.principal.tenantId, parsed.args[0]);
      }

      const reply = renderWhatsAppReply(parsed, {
        brandName: body.data.brandName ?? "DATA HARAKA TZ",
        slogan: body.data.slogan ?? "DATA POPOTE, MUDA WOWOTE",
        locale: parsed.localeHint,
        transactionalConsent: Boolean(customer?.transactionalConsent),
        cataloguePreview,
        orderStatus: orderStatus ?? undefined,
        isSimulated: body.data.isSimulated ?? true,
      });

      return apiOk(
        {
          command: parsed.kind,
          locale: parsed.localeHint,
          reply: reply.text,
          requiresConsent: reply.requiresConsent,
          actionRequired: reply.actionRequired,
          sanitizedLogSummary: reply.sanitizedLogSummary,
          adapterMode: "SIMULATED_NO_EXTERNAL_SEND",
        },
        ctx.traceId,
        200,
        ctx.correlationId,
      );
    },
  );
}
