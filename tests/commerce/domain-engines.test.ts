import { describe, expect, it } from "vitest";
import {
  applyBps,
  computeMarginBps,
  computeMarkupBps,
  computeOrderProfitBreakdown,
  formatMinorUnits,
  formatMoneyDisplay,
  getCurrencyExponent,
  hashMsisdn,
  maskMsisdn,
  parseMinorUnits,
} from "@/lib/commerce/money";
import { calculatePricingQuote, PricingPolicyError } from "@/lib/commerce/pricing";
import {
  assertFulfilmentTransition,
  assertOrderTransition,
  assertPaymentTransition,
  isCommissionEligibleOrder,
  OrderStateTransitionError,
} from "@/lib/commerce/state-machine";
import { DATA_HARAKA_ILLUSTRATIVE_SCENARIO, simulateCommerceScenario } from "@/lib/commerce/simulator";
import { buildExpiryAlert, buildFloatThresholdAlert } from "@/lib/commerce/alerts";
import { parseWhatsAppCommand, renderWhatsAppReply } from "@/lib/commerce/whatsapp-commands";

describe("Enterprise Commerce — exact monetary & privacy utilities", () => {
  it("uses canonical TZS exponent 0 and KES exponent 2, refusing unknown currencies", () => {
    expect(getCurrencyExponent("TZS")).toBe(0);
    expect(getCurrencyExponent("KES")).toBe(2);
    expect(() => getCurrencyExponent("XYZ")).toThrow(/Unsupported currency/);
    expect(formatMinorUnits(BigInt(1800000), "TZS")).toBe("1800000");
    expect(formatMoneyDisplay(BigInt(1800000), "TZS")).toBe("TZS 1,800,000");
    expect(formatMinorUnits(BigInt(12345), "KES")).toBe("123.45");
  });

  it("rejects floating-point minor units and computes honest markup vs margin bps", () => {
    expect(() => parseMinorUnits(12.34)).toThrow();
    expect(() => parseMinorUnits("100.50")).toThrow();
    expect(computeMarkupBps(BigInt(1000), BigInt(1250))).toBe(2500); // +25% markup
    expect(computeMarginBps(BigInt(1000), BigInt(1250))).toBe(2000); // 20% margin
    expect(computeMarkupBps(BigInt(0), BigInt(500))).toBeNull();
    expect(computeMarginBps(BigInt(500), BigInt(0))).toBeNull();
    expect(applyBps(BigInt(1500), 250)).toBe(BigInt(38)); // half-away-from-zero: 37.5 -> 38
  });

  it("computes exact order profit breakdown without float drift", () => {
    const b = computeOrderProfitBreakdown({
      unitPriceMinor: BigInt(1500),
      wholesaleCostMinor: BigInt(1300),
      quantity: 2,
      discountMinor: BigInt(100),
      paymentFeeMinor: BigInt(30),
      taxMinor: BigInt(20),
      commissionMinor: BigInt(100),
    });
    expect(b.grossRevenueMinor).toBe(BigInt(3000));
    expect(b.netRevenueMinor).toBe(BigInt(2900));
    expect(b.wholesaleCostMinor).toBe(BigInt(2600));
    expect(b.grossProfitMinor).toBe(BigInt(300));
    expect(b.contributionProfitMinor).toBe(BigInt(150));
  });

  it("normalizes, masks, and tenant-scopes MSISDN hashes without leaking plaintext", () => {
    const masked = maskMsisdn("0712345678");
    expect(masked).toBe("+255 *** *** 678");
    expect(masked).not.toContain("12345");
    const h1 = hashMsisdn("0712345678", "TNT-A");
    const h2 = hashMsisdn("+255 712 345 678", "TNT-A");
    const h3 = hashMsisdn("0712345678", "TNT-B");
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1).toHaveLength(64);
  });
});

describe("Enterprise Commerce — deterministic pricing engine", () => {
  const baseProduct = {
    id: "CPRD-1",
    sku: "DH-VODA-1GB-D",
    version: 1,
    currency: "TZS",
    wholesaleCostMinor: "1300",
    retailPriceMinor: "1500",
    agentPriceMinor: "1450",
    promoPriceMinor: "1400",
    minMarginBps: 500,
    maxDiscountBps: 1000,
    effectiveFrom: "2026-01-01",
    effectiveTo: "2026-12-31",
    status: "ACTIVE",
    approvalStatus: "APPROVED",
    taxClassification: "PENDING_TAX_ASSESSMENT",
  };

  it("computes deterministic quotes across tiers and enforces window/approval/status", () => {
    const q = calculatePricingQuote({ product: baseProduct, quantity: 10, tier: "AGENT", asOfDate: "2026-06-01" });
    expect(q.netRevenueMinor).toBe("14500");
    expect(q.grossProfitMinor).toBe("1500");
    expect(q.pricingEngineVersion).toBe("commerce-pricing-1.0.0");

    expect(() =>
      calculatePricingQuote({
        product: { ...baseProduct, status: "DRAFT" },
        quantity: 1,
        tier: "RETAIL",
        asOfDate: "2026-06-01",
      }),
    ).toThrow(PricingPolicyError);

    expect(() =>
      calculatePricingQuote({
        product: baseProduct,
        quantity: 1,
        tier: "RETAIL",
        asOfDate: "2027-01-02",
      }),
    ).toThrow(/not effective/);
  });

  it("blocks excessive discounts, below-floor margins, and negative margins without override", () => {
    expect(() =>
      calculatePricingQuote({
        product: baseProduct,
        quantity: 1,
        tier: "RETAIL",
        requestedDiscountMinor: "200", // > 10%
        asOfDate: "2026-06-01",
      }),
    ).toThrow(/max allowed discount/);

    expect(() =>
      calculatePricingQuote({
        product: { ...baseProduct, maxDiscountBps: 5000 },
        quantity: 1,
        tier: "RETAIL",
        requestedDiscountMinor: "300", // net 1200 < cost 1300
        asOfDate: "2026-06-01",
      }),
    ).toThrow(/Negative gross profit/);

    const overridden = calculatePricingQuote({
      product: { ...baseProduct, maxDiscountBps: 5000 },
      quantity: 1,
      tier: "RETAIL",
      requestedDiscountMinor: "300",
      asOfDate: "2026-06-01",
      allowBelowFloorOverride: true,
      overrideApprovalRef: "APR-CEO-001",
    });
    expect(overridden.negativeMargin).toBe(true);
    expect(overridden.overrideApplied).toBe(true);
  });
});

describe("Enterprise Commerce — 3-axis order lifecycle state machine", () => {
  it("blocks fulfilment before payment verification and completion without both", () => {
    expect(() =>
      assertFulfilmentTransition("NOT_STARTED", "PENDING", "PENDING"),
    ).toThrow(OrderStateTransitionError);

    expect(() =>
      assertOrderTransition("FULFILMENT_PROCESSING", "FULFILLED", {
        paymentStatus: "VERIFIED",
        fulfilmentStatus: "PROCESSING",
      }),
    ).toThrow(/both payment VERIFIED and fulfilment SUCCEEDED/);

    expect(() =>
      assertOrderTransition("DRAFT", "COMPLETED", {
        paymentStatus: "PENDING",
        fulfilmentStatus: "NOT_STARTED",
      }),
    ).toThrow(OrderStateTransitionError);
  });

  it("permits valid lifecycle and routes TIMEOUT_AMBIGUOUS strictly to MANUAL_REVIEW", () => {
    expect(() => assertPaymentTransition("PENDING", "INITIATED")).not.toThrow();
    expect(() => assertPaymentTransition("INITIATED", "VERIFIED")).not.toThrow();
    expect(() => assertFulfilmentTransition("TIMEOUT_AMBIGUOUS", "PENDING", "VERIFIED")).toThrow();
    expect(() => assertFulfilmentTransition("TIMEOUT_AMBIGUOUS", "MANUAL_REVIEW", "VERIFIED")).not.toThrow();
    expect(isCommissionEligibleOrder("FULFILLED", "VERIFIED", "SUCCEEDED")).toBe(true);
    expect(isCommissionEligibleOrder("CANCELLED", "REFUNDED", "CANCELLED")).toBe(false);
    expect(isCommissionEligibleOrder("PAYMENT_VERIFIED", "VERIFIED", "FAILED")).toBe(false);
  });
});

describe("Enterprise Commerce — simulator, alerts & WhatsApp commands", () => {
  it("reproduces illustrative DATA HARAKA TZ 30×10×200×30 = TZS 1,800,000 labelled SIMULATED", () => {
    const sim = simulateCommerceScenario(DATA_HARAKA_ILLUSTRATIVE_SCENARIO);
    expect(sim.epistemicLabel).toBe("SIMULATED");
    expect(sim.isSimulated).toBe(true);
    expect(sim.successfulOrders).toBe(9000);
    expect(sim.grossProfitBeforeCostsMinor).toBe("1800000");
    expect(sim.grossProfitBeforeCostsDisplay).toBe("TZS 1,800,000");
    expect(sim.netProfitMinor).toBe("1350000"); // 1,800,000 - (9000 * 50)
    expect(sim.targetAchieved).toBe(true);
  });

  it("generates deduplicated float threshold and expiry alerts", () => {
    const low = buildFloatThresholdAlert({
      accountId: "DFLT-1",
      accountKind: "AGENT_OPERATIONAL_FLOAT",
      availableMinor: BigInt(500),
      lowThresholdMinor: BigInt(1000),
      currency: "TZS",
    });
    expect(low?.dedupeKey).toBe("LOW_AGT_FLT:DFLT-1");
    expect(low?.alertType).toBe("LOW_OPERATIONAL_FLOAT");

    const exp = buildExpiryAlert({
      kind: "SUPPLIER_CONTRACT",
      entityId: "CSUP-1",
      label: "Test Contract",
      validToDate: "2026-12-28",
      todayDate: "2026-12-23",
    });
    expect(exp?.severity).toBe("CRITICAL");
  });

  it("parses Swahili & English WhatsApp commands and enforces transactional consent", () => {
    expect(parseWhatsAppCommand("/bei").kind).toBe("PRICE");
    expect(parseWhatsAppCommand("/agiza DH-VODA-1GB-D 0712345678").kind).toBe("ORDER");
    expect(parseWhatsAppCommand("/lipa ORD-123").kind).toBe("PAY");
    expect(parseWhatsAppCommand("/hali ORD-123").kind).toBe("STATUS");
    expect(parseWhatsAppCommand("/msaada").kind).toBe("HELP");
    expect(parseWhatsAppCommand("/malalamiko failed bundle").kind).toBe("COMPLAINT");

    const blocked = renderWhatsAppReply(parseWhatsAppCommand("/order DH-1 0712345678"), {
      brandName: "DATA HARAKA TZ",
      slogan: "DATA POPOTE, MUDA WOWOTE",
      locale: "en",
      transactionalConsent: false,
      isSimulated: true,
    });
    expect(blocked.requiresConsent).toBe(true);

    const pay = renderWhatsAppReply(parseWhatsAppCommand("/pay ORD-1"), {
      brandName: "DATA HARAKA TZ",
      slogan: "DATA POPOTE, MUDA WOWOTE",
      locale: "en",
      transactionalConsent: true,
      isSimulated: true,
    });
    expect(pay.text).toMatch(/NOT accepted as proof/i);
  });
});
