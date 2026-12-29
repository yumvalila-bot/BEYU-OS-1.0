/**
 * Deterministic versioned pricing engine for Enterprise Commerce.
 *
 * Bridges seamlessly to the canonical costing engine (`src/lib/pricing/costing.ts`)
 * for markup/margin honesty and Finance OS profitability ladders, while keeping
 * integer minor-unit arithmetic aligned with `CURRENCY_EXPONENTS` (`TZS: 0`).
 *
 * No silent fallback, no floating-point drift, no unapproved below-floor price.
 */
import {
  applyBps,
  computeMarginBps,
  computeMarkupBps,
  computeOrderProfitBreakdown,
  getCurrencyExponent,
  parseMinorUnits,
} from "./money";

export type PriceTier = "RETAIL" | "AGENT" | "PROMO";

export interface PricingProductInput {
  id: string;
  sku: string;
  version: number;
  currency: string;
  wholesaleCostMinor: string | bigint;
  retailPriceMinor: string | bigint;
  agentPriceMinor?: string | bigint | null;
  promoPriceMinor?: string | bigint | null;
  minMarginBps: number;
  maxDiscountBps: number;
  effectiveFrom: string;
  effectiveTo?: string | null;
  status: string;
  approvalStatus: string;
  taxClassification: string;
}

export interface PricingRequest {
  product: PricingProductInput;
  quantity: number;
  tier: PriceTier;
  requestedDiscountMinor?: string | bigint;
  paymentFeeMinor?: string | bigint;
  taxMinor?: string | bigint;
  commissionMinor?: string | bigint;
  asOfDate: string; // YYYY-MM-DD
  allowBelowFloorOverride?: boolean;
  overrideApprovalRef?: string | null;
}

export interface PricingQuote {
  pricingEngineVersion: "commerce-pricing-1.0.0";
  productId: string;
  sku: string;
  productVersion: number;
  currency: string;
  currencyExponent: number;
  tier: PriceTier;
  quantity: number;
  unitPriceMinor: string;
  wholesaleCostUnitMinor: string;
  discountMinor: string;
  grossRevenueMinor: string;
  netRevenueMinor: string;
  wholesaleCostTotalMinor: string;
  paymentFeeMinor: string;
  taxMinor: string;
  commissionMinor: string;
  grossProfitMinor: string;
  contributionProfitMinor: string;
  markupBps: number | null;
  marginBps: number | null;
  minMarginBps: number;
  maxDiscountBps: number;
  belowMarginFloor: boolean;
  negativeMargin: boolean;
  overrideApplied: boolean;
  overrideApprovalRef: string | null;
  taxClassification: string;
  effectiveAtDate: string;
}

export class PricingPolicyError extends Error {
  constructor(
    public readonly code:
      | "PRODUCT_NOT_ACTIVE"
      | "PRODUCT_NOT_APPROVED"
      | "OUTSIDE_EFFECTIVE_WINDOW"
      | "DISCOUNT_LIMIT_EXCEEDED"
      | "MARGIN_FLOOR_VIOLATION"
      | "NEGATIVE_MARGIN_BLOCKED"
      | "INVALID_QUANTITY",
    message: string,
  ) {
    super(message);
    this.name = "PricingPolicyError";
  }
}

export function isProductEffectiveOn(
  effectiveFrom: string,
  effectiveTo: string | null | undefined,
  asOfDate: string,
): boolean {
  if (asOfDate < effectiveFrom) return false;
  if (effectiveTo && asOfDate > effectiveTo) return false;
  return true;
}

export function resolveTierUnitPrice(product: PricingProductInput, tier: PriceTier): bigint {
  if (tier === "AGENT" && product.agentPriceMinor != null) {
    return parseMinorUnits(product.agentPriceMinor, "agentPriceMinor");
  }
  if (tier === "PROMO" && product.promoPriceMinor != null) {
    return parseMinorUnits(product.promoPriceMinor, "promoPriceMinor");
  }
  return parseMinorUnits(product.retailPriceMinor, "retailPriceMinor");
}

/**
 * Compute an immutable, deterministic pricing quote from a specific product version.
 * Historical reconstruction simply replays this function against the stored
 * `commerce_product_versions.snapshot`.
 */
export function calculatePricingQuote(req: PricingRequest): PricingQuote {
  const { product } = req;
  const currency = product.currency.toUpperCase();
  const exponent = getCurrencyExponent(currency);

  if (product.status !== "ACTIVE") {
    throw new PricingPolicyError("PRODUCT_NOT_ACTIVE", `Product ${product.sku} is ${product.status}, not ACTIVE`);
  }
  if (product.approvalStatus !== "APPROVED") {
    throw new PricingPolicyError(
      "PRODUCT_NOT_APPROVED",
      `Product ${product.sku} price version ${product.version} is not APPROVED`,
    );
  }
  if (!isProductEffectiveOn(product.effectiveFrom, product.effectiveTo, req.asOfDate)) {
    throw new PricingPolicyError(
      "OUTSIDE_EFFECTIVE_WINDOW",
      `Product ${product.sku} is not effective on ${req.asOfDate}`,
    );
  }
  if (!Number.isInteger(req.quantity) || req.quantity <= 0) {
    throw new PricingPolicyError("INVALID_QUANTITY", "Quantity must be a positive integer");
  }

  const wholesaleUnit = parseMinorUnits(product.wholesaleCostMinor, "wholesaleCostMinor");
  const unitPrice = resolveTierUnitPrice(product, req.tier);
  const grossRevenue = unitPrice * BigInt(req.quantity);
  const discount = req.requestedDiscountMinor != null ? parseMinorUnits(req.requestedDiscountMinor, "discount") : BigInt(0);
  const maxDiscount = applyBps(grossRevenue, product.maxDiscountBps);

  if (discount < BigInt(0) || discount > maxDiscount) {
    throw new PricingPolicyError(
      "DISCOUNT_LIMIT_EXCEEDED",
      `Requested discount ${discount} exceeds max allowed discount ${maxDiscount} (${product.maxDiscountBps} bps)`,
    );
  }

  const paymentFee = req.paymentFeeMinor != null ? parseMinorUnits(req.paymentFeeMinor, "paymentFeeMinor") : BigInt(0);
  const tax = req.taxMinor != null ? parseMinorUnits(req.taxMinor, "taxMinor") : BigInt(0);
  const commission = req.commissionMinor != null ? parseMinorUnits(req.commissionMinor, "commissionMinor") : BigInt(0);

  const breakdown = computeOrderProfitBreakdown({
    unitPriceMinor: unitPrice,
    wholesaleCostMinor: wholesaleUnit,
    quantity: req.quantity,
    discountMinor: discount,
    paymentFeeMinor: paymentFee,
    taxMinor: tax,
    commissionMinor: commission,
  });

  const negativeMargin = breakdown.grossProfitMinor < BigInt(0);
  const belowMarginFloor =
    breakdown.marginBps !== null ? breakdown.marginBps < product.minMarginBps : false;

  const hasValidOverride = Boolean(req.allowBelowFloorOverride && req.overrideApprovalRef?.trim());

  if (negativeMargin && !hasValidOverride) {
    throw new PricingPolicyError(
      "NEGATIVE_MARGIN_BLOCKED",
      `Negative gross profit (${breakdown.grossProfitMinor} ${currency}) requires explicit approval override`,
    );
  }
  if (belowMarginFloor && !hasValidOverride) {
    throw new PricingPolicyError(
      "MARGIN_FLOOR_VIOLATION",
      `Margin ${breakdown.marginBps} bps is below minimum floor ${product.minMarginBps} bps without approval override`,
    );
  }

  return {
    pricingEngineVersion: "commerce-pricing-1.0.0",
    productId: product.id,
    sku: product.sku,
    productVersion: product.version,
    currency,
    currencyExponent: exponent,
    tier: req.tier,
    quantity: req.quantity,
    unitPriceMinor: unitPrice.toString(),
    wholesaleCostUnitMinor: wholesaleUnit.toString(),
    discountMinor: breakdown.discountMinor.toString(),
    grossRevenueMinor: breakdown.grossRevenueMinor.toString(),
    netRevenueMinor: breakdown.netRevenueMinor.toString(),
    wholesaleCostTotalMinor: breakdown.wholesaleCostMinor.toString(),
    paymentFeeMinor: breakdown.paymentFeeMinor.toString(),
    taxMinor: breakdown.taxMinor.toString(),
    commissionMinor: breakdown.commissionMinor.toString(),
    grossProfitMinor: breakdown.grossProfitMinor.toString(),
    contributionProfitMinor: breakdown.contributionProfitMinor.toString(),
    markupBps: computeMarkupBps(wholesaleUnit, unitPrice),
    marginBps: computeMarginBps(wholesaleUnit, unitPrice),
    minMarginBps: product.minMarginBps,
    maxDiscountBps: product.maxDiscountBps,
    belowMarginFloor,
    negativeMargin,
    overrideApplied: (negativeMargin || belowMarginFloor) && hasValidOverride,
    overrideApprovalRef: hasValidOverride ? (req.overrideApprovalRef ?? null) : null,
    taxClassification: product.taxClassification,
    effectiveAtDate: req.asOfDate,
  };
}

/** Validate markup/margin bps honesty against DB CHECK constraints before insert/update. */
export function deriveProductBps(wholesaleCostMinor: bigint, retailPriceMinor: bigint): {
  markupBps: number | null;
  marginBps: number | null;
} {
  return {
    markupBps: computeMarkupBps(wholesaleCostMinor, retailPriceMinor),
    marginBps: computeMarginBps(wholesaleCostMinor, retailPriceMinor),
  };
}
