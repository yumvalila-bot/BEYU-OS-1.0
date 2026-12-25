/**
 * Official WhatsApp Business conversational command interface (Swahili & English).
 *
 * Reuses BEYU OS's canonical Communications Platform (`src/lib/communications/`)
 * for provider neutrality, consent checks, template governance and simulated
 * adapters. No unofficial WhatsApp automation, no scraping, no credential storage.
 *
 * Supported commands:
 *   /menu       (alias: menu, orodha)
 *   /price      (alias: bei, price) [SKU or operator]
 *   /order      (alias: agiza, order) <SKU> [msisdn]
 *   /pay        (alias: lipa, pay) <orderNumber>
 *   /status     (alias: hali, status) <orderNumber>
 *   /help       (alias: msaada, help)
 *   /complaint  (alias: malalamiko, complaint) <description>
 */
import { maskMsisdn } from "./money";

export type SupportedLocale = "sw" | "en";

export type WhatsAppCommandKind =
  | "MENU"
  | "PRICE"
  | "ORDER"
  | "PAY"
  | "STATUS"
  | "HELP"
  | "COMPLAINT"
  | "UNKNOWN";

export interface ParsedWhatsAppCommand {
  kind: WhatsAppCommandKind;
  rawText: string;
  args: string[];
  localeHint: SupportedLocale;
}

const MAX_MESSAGE_LENGTH = 1000;

export function parseWhatsAppCommand(rawInput: string, defaultLocale: SupportedLocale = "sw"): ParsedWhatsAppCommand {
  const rawText = rawInput.trim().slice(0, MAX_MESSAGE_LENGTH);
  if (!rawText) {
    return { kind: "MENU", rawText, args: [], localeHint: defaultLocale };
  }
  const tokens = rawText.split(/\s+/);
  const head = tokens[0].toLowerCase().replace(/^\//, "");
  const args = tokens.slice(1);

  switch (head) {
    case "menu":
    case "start":
    case "hi":
    case "hello":
      return { kind: "MENU", rawText, args, localeHint: "en" };
    case "orodha":
    case "habari":
    case "mambo":
      return { kind: "MENU", rawText, args, localeHint: "sw" };
    case "price":
    case "prices":
      return { kind: "PRICE", rawText, args, localeHint: "en" };
    case "bei":
      return { kind: "PRICE", rawText, args, localeHint: "sw" };
    case "order":
    case "buy":
      return { kind: "ORDER", rawText, args, localeHint: "en" };
    case "agiza":
    case "nunua":
      return { kind: "ORDER", rawText, args, localeHint: "sw" };
    case "pay":
      return { kind: "PAY", rawText, args, localeHint: "en" };
    case "lipa":
      return { kind: "PAY", rawText, args, localeHint: "sw" };
    case "status":
      return { kind: "STATUS", rawText, args, localeHint: "en" };
    case "hali":
      return { kind: "STATUS", rawText, args, localeHint: "sw" };
    case "help":
      return { kind: "HELP", rawText, args, localeHint: "en" };
    case "msaada":
      return { kind: "HELP", rawText, args, localeHint: "sw" };
    case "complaint":
    case "support":
      return { kind: "COMPLAINT", rawText, args, localeHint: "en" };
    case "malalamiko":
    case "tatizo":
      return { kind: "COMPLAINT", rawText, args, localeHint: "sw" };
    default:
      return { kind: "UNKNOWN", rawText, args: tokens, localeHint: defaultLocale };
  }
}

export interface WhatsAppReplyContext {
  brandName: string;
  slogan: string;
  locale: SupportedLocale;
  transactionalConsent: boolean;
  cataloguePreview?: Array<{ sku: string; name: string; priceDisplay: string }>;
  orderStatus?: { orderNumber: string; orderStatus: string; paymentStatus: string; fulfilmentStatus: string };
  supportCaseId?: string;
  createdOrderNumber?: string;
  isSimulated?: boolean;
}

export function renderWhatsAppReply(command: ParsedWhatsAppCommand, ctx: WhatsAppReplyContext): {
  text: string;
  requiresConsent: boolean;
  actionRequired: "NONE" | "CREATE_ORDER_DRAFT" | "INITIATE_PAYMENT_INSTRUCTIONS" | "OPEN_SUPPORT_CASE";
  sanitizedLogSummary: string;
} {
  const sw = ctx.locale === "sw";
  const simBanner = ctx.isSimulated ? (sw ? "\n[MAJARIBIO / SIMULATED]" : "\n[SIMULATED MODE]") : "";

  if (!ctx.transactionalConsent && (command.kind === "ORDER" || command.kind === "PAY")) {
    return {
      text: sw
        ? `${ctx.brandName}: Tafadhali thibitisha ridhaa yako ya ujumbe wa miamala kabla ya kuagiza au kulipa. Tuma /help kwa maelezo.`
        : `${ctx.brandName}: Please confirm transactional messaging consent before placing or paying for an order. Send /help for details.`,
      requiresConsent: true,
      actionRequired: "NONE",
      sanitizedLogSummary: `${command.kind} blocked — missing transactional consent`,
    };
  }

  switch (command.kind) {
    case "MENU":
      return {
        text: sw
          ? `${ctx.brandName} — ${ctx.slogan}\nChagua amri:\n/bei — Orodha ya vifurushi\n/agiza <SKU> <Namba> — Agiza\n/lipa <NambaYaOda> — Maelekezo ya malipo\n/hali <NambaYaOda> — Fuatilia oda\n/malalamiko <maelezo> — Huduma kwa wateja\n/msaada — Msaada${simBanner}`
          : `${ctx.brandName} — ${ctx.slogan}\nCommands:\n/price — View available bundles\n/order <SKU> <Number> — Create order\n/pay <OrderNumber> — Payment instructions\n/status <OrderNumber> — Check order status\n/complaint <details> — Customer support\n/help — Help${simBanner}`,
        requiresConsent: false,
        actionRequired: "NONE",
        sanitizedLogSummary: "MENU displayed",
      };
    case "PRICE": {
      const items = ctx.cataloguePreview ?? [];
      if (items.length === 0) {
        return {
          text: sw
            ? `${ctx.brandName}: Hakuna vifurushi vilivyoidhinishwa kwa sasa.${simBanner}`
            : `${ctx.brandName}: No approved bundles are currently available.${simBanner}`,
          requiresConsent: false,
          actionRequired: "NONE",
          sanitizedLogSummary: "PRICE empty catalogue",
        };
      }
      const lines = items.slice(0, 10).map((i) => `• ${i.sku} — ${i.name}: ${i.priceDisplay}`).join("\n");
      return {
        text: sw ? `${ctx.brandName} — Bei:\n${lines}${simBanner}` : `${ctx.brandName} — Prices:\n${lines}${simBanner}`,
        requiresConsent: false,
        actionRequired: "NONE",
        sanitizedLogSummary: `PRICE returned ${items.length} items`,
      };
    }
    case "ORDER": {
      const sku = command.args[0];
      const rawPhone = command.args[1];
      let masked = "";
      if (rawPhone) {
        try {
          masked = maskMsisdn(rawPhone);
        } catch {
          return {
            text: sw
              ? `Namba ya simu si sahihi. Tumia mfano: /agiza ${sku || "SKU"} 07XXXXXXXX`
              : `Invalid phone number format. Use: /order ${sku || "SKU"} 07XXXXXXXX`,
            requiresConsent: false,
            actionRequired: "NONE",
            sanitizedLogSummary: "ORDER invalid MSISDN",
          };
        }
      }
      if (!sku) {
        return {
          text: sw
            ? "Tafadhali taja SKU. Mfano: /agiza DH-VODA-1GB-D 07XXXXXXXX"
            : "Please specify a SKU. Example: /order DH-VODA-1GB-D 07XXXXXXXX",
          requiresConsent: false,
          actionRequired: "NONE",
          sanitizedLogSummary: "ORDER missing SKU",
        };
      }
      return {
        text: ctx.createdOrderNumber
          ? sw
            ? `Oda ${ctx.createdOrderNumber} imeundwa (${sku}${masked ? ` kwenda ${masked}` : ""}). Tuma /lipa ${ctx.createdOrderNumber} kupata maelekezo ya malipo.${simBanner}`
            : `Order ${ctx.createdOrderNumber} created (${sku}${masked ? ` for ${masked}` : ""}). Send /pay ${ctx.createdOrderNumber} for payment instructions.${simBanner}`
          : sw
            ? `Ombi la oda (${sku}) limepokelewa na linakaguliwa.${simBanner}`
            : `Order request (${sku}) received and pending validation.${simBanner}`,
        requiresConsent: false,
        actionRequired: "CREATE_ORDER_DRAFT",
        sanitizedLogSummary: `ORDER parsed sku=${sku} target=${masked || "self"}`,
      };
    }
    case "PAY":
      return {
        text: sw
          ? `Tafadhali tumia tu kumbukumbu rasmi ya malipo kutoka kwa mtoa huduma aliyeidhinishwa. Picha ya skrini HAITUMIKI kama uthibitisho wa malipo.${simBanner}`
          : `Use only the official payment reference from the authorized provider. Payment screenshots are NOT accepted as proof of payment.${simBanner}`,
        requiresConsent: false,
        actionRequired: "INITIATE_PAYMENT_INSTRUCTIONS",
        sanitizedLogSummary: `PAY instructions order=${command.args[0] ?? "missing"}`,
      };
    case "STATUS":
      if (!ctx.orderStatus) {
        return {
          text: sw
            ? `Oda haikupatikana. Hakikisha namba ya oda ni sahihi. Mfano: /hali ORD-123`
            : `Order not found. Please check your order number. Example: /status ORD-123`,
          requiresConsent: false,
          actionRequired: "NONE",
          sanitizedLogSummary: `STATUS not found ref=${command.args[0] ?? "missing"}`,
        };
      }
      return {
        text: sw
          ? `Oda ${ctx.orderStatus.orderNumber}: Hali=${ctx.orderStatus.orderStatus}, Malipo=${ctx.orderStatus.paymentStatus}, Utoaji=${ctx.orderStatus.fulfilmentStatus}.${simBanner}`
          : `Order ${ctx.orderStatus.orderNumber}: Status=${ctx.orderStatus.orderStatus}, Payment=${ctx.orderStatus.paymentStatus}, Fulfilment=${ctx.orderStatus.fulfilmentStatus}.${simBanner}`,
        requiresConsent: false,
        actionRequired: "NONE",
        sanitizedLogSummary: `STATUS lookup order=${ctx.orderStatus.orderNumber}`,
      };
    case "COMPLAINT":
      return {
        text: sw
          ? `Malalamiko yako yamepokelewa${ctx.supportCaseId ? ` (Kumb: ${ctx.supportCaseId})` : ""}. Timu yetu itawasiliana nawe.${simBanner}`
          : `Your complaint has been logged${ctx.supportCaseId ? ` (Ref: ${ctx.supportCaseId})` : ""}. Our support team will follow up.${simBanner}`,
        requiresConsent: false,
        actionRequired: "OPEN_SUPPORT_CASE",
        sanitizedLogSummary: `COMPLAINT logged case=${ctx.supportCaseId ?? "pending"}`,
      };
    case "HELP":
    case "UNKNOWN":
    default:
      return {
        text: sw
          ? `${ctx.brandName} Msaada: Tuma /orodha kuona amri zote, /bei kuona bei, au /malalamiko <maelezo> kupata msaada.${simBanner}`
          : `${ctx.brandName} Help: Send /menu for all commands, /price for bundles, or /complaint <details> for support.${simBanner}`,
        requiresConsent: false,
        actionRequired: "NONE",
        sanitizedLogSummary: `HELP/UNKNOWN command=${command.kind}`,
      };
  }
}
