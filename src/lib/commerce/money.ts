/**
 * Enterprise Commerce exact monetary & privacy utilities.
 *
 * Uses integer minor units (`bigint`) exclusively — zero floating-point math.
 * Currency exponents come canonically from `src/lib/payments/money.ts`
 * (`TZS: 0`, `KES: 2`, `USD: 2`, etc.). Unknown currencies fail closed.
 *
 * MSISDN privacy rule: phone numbers are masked for display and hashed with
 * SHA-256 (optionally keyed by a server salt) for lookup/uniqueness. Plaintext
 * MSISDNs are never stored in commerce tables or audit payloads.
 */
import { createHash, createHmac } from "node:crypto";
import { CURRENCY_EXPONENTS } from "@/lib/payments/money";

export type SupportedCurrency = keyof typeof CURRENCY_EXPONENTS;

export function getCurrencyExponent(currency: string): number {
  const code = currency.toUpperCase();
  if (!(code in CURRENCY_EXPONENTS)) {
    throw new Error(`Unsupported currency "${currency}" — register its exponent in CURRENCY_EXPONENTS`);
  }
  return CURRENCY_EXPONENTS[code as SupportedCurrency];
}

/** Parse an integer minor-unit value from string | number | bigint safely. */
export function parseMinorUnits(value: string | number | bigint, label = "amount"): bigint {
  if (typeof value === "bigint") {
    return value;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value) || !Number.isInteger(value) || !Number.isSafeInteger(value)) {
      throw new Error(`Invalid ${label}: numeric minor units must be a safe integer`);
    }
    return BigInt(value);
  }
  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    throw new Error(`Invalid ${label}: expected exact integer minor-unit string, got "${value}"`);
  }
  return BigInt(trimmed);
}

/** Format integer minor units as a decimal string respecting canonical exponent. */
export function formatMinorUnits(minor: bigint, currency: string): string {
  const exp = getCurrencyExponent(currency);
  const neg = minor < BigInt(0);
  const abs = neg ? -minor : minor;
  const digits = abs.toString();
  if (exp === 0) {
    return `${neg ? "-" : ""}${digits}`;
  }
  const padded = digits.padStart(exp + 1, "0");
  const whole = padded.slice(0, padded.length - exp);
  const frac = padded.slice(padded.length - exp);
  return `${neg ? "-" : ""}${whole}.${frac}`;
}

/** Format money for human display (e.g. `TZS 1,800,000`). */
export function formatMoneyDisplay(minor: bigint, currency: string): string {
  const code = currency.toUpperCase();
  const formatted = formatMinorUnits(minor, code);
  const [whole, frac] = formatted.split(".");
  const neg = whole.startsWith("-");
  const unsigned = neg ? whole.slice(1) : whole;
  const grouped = unsigned.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${code} ${neg ? "-" : ""}${grouped}${frac ? `.${frac}` : ""}`;
}

/**
 * Exact half-away-from-zero integer division: `round(num / den)`.
 * Matches PostgreSQL `round(numeric)` so DB CHECK constraints always agree.
 */
export function roundDivHalfAwayFromZero(numerator: bigint, denominator: bigint): bigint {
  if (denominator === BigInt(0)) {
    throw new Error("Division by zero in exact monetary arithmetic");
  }
  const negative = (numerator < BigInt(0)) !== (denominator < BigInt(0));
  const n = numerator < BigInt(0) ? -numerator : numerator;
  const d = denominator < BigInt(0) ? -denominator : denominator;
  const q = n / d;
  const r = n % d;
  const rounded = r * BigInt(2) >= d ? q + BigInt(1) : q;
  return negative && rounded !== BigInt(0) ? -rounded : rounded;
}

/** Exact basis-points share of an amount: `round(amount * bps / 10000)`. */
export function applyBps(amountMinor: bigint, bps: bigint | number): bigint {
  const b = typeof bps === "bigint" ? bps : BigInt(Math.trunc(bps));
  if (typeof bps === "number" && !Number.isInteger(bps)) {
    throw new Error("Basis points must be an integer");
  }
  return roundDivHalfAwayFromZero(amountMinor * b, BigInt(10000));
}

/** Markup bps = round(((sell - cost) * 10000) / cost); null when cost == 0. */
export function computeMarkupBps(wholesaleCostMinor: bigint, retailPriceMinor: bigint): number | null {
  if (wholesaleCostMinor < BigInt(0) || retailPriceMinor < BigInt(0)) {
    throw new Error("Cost and retail price must be non-negative");
  }
  if (wholesaleCostMinor === BigInt(0)) return null;
  const result = roundDivHalfAwayFromZero((retailPriceMinor - wholesaleCostMinor) * BigInt(10000), wholesaleCostMinor);
  return Number(result);
}

/** Margin bps = round(((sell - cost) * 10000) / sell); null when sell == 0. */
export function computeMarginBps(wholesaleCostMinor: bigint, retailPriceMinor: bigint): number | null {
  if (wholesaleCostMinor < BigInt(0) || retailPriceMinor < BigInt(0)) {
    throw new Error("Cost and retail price must be non-negative");
  }
  if (retailPriceMinor === BigInt(0)) return null;
  const result = roundDivHalfAwayFromZero((retailPriceMinor - wholesaleCostMinor) * BigInt(10000), retailPriceMinor);
  return Number(result);
}

/** Normalize a Tanzanian or E.164 MSISDN into digits-only format without exposing it. */
export function normalizeMsisdn(raw: string): string {
  const trimmed = raw.trim().replace(/[\s\-()]/g, "");
  const digits = trimmed.startsWith("+") ? trimmed.slice(1) : trimmed;
  if (!/^\d{9,15}$/.test(digits)) {
    throw new Error("Invalid phone number format: expected 9–15 digits");
  }
  // Convert local Tanzania format `07XXXXXXXX` / `06XXXXXXXX` to `255...`.
  if (digits.length === 10 && digits.startsWith("0")) {
    return `255${digits.slice(1)}`;
  }
  return digits;
}

/** Mask an MSISDN for logs, UI and database storage (e.g. `+255 *** *** 789`). */
export function maskMsisdn(raw: string): string {
  const normalized = normalizeMsisdn(raw);
  const tail = normalized.slice(-3);
  const prefix = normalized.startsWith("255") ? "+255" : `+${normalized.slice(0, 3)}`;
  return `${prefix} *** *** ${tail}`;
}

/**
 * Compute a stable 64-hex SHA-256 / HMAC-SHA-256 hash of a normalized MSISDN.
 * Uses `COMMERCE_PHONE_HASH_KEY` when configured in env, otherwise plain SHA-256
 * scoped to the tenant ID so cross-tenant correlation is prevented.
 */
export function hashMsisdn(raw: string, tenantId: string): string {
  const normalized = normalizeMsisdn(raw);
  const key = process.env.COMMERCE_PHONE_HASH_KEY;
  const payload = `${tenantId}:${normalized}`;
  if (key && key.length >= 16) {
    return createHmac("sha256", key).update(payload).digest("hex");
  }
  return createHash("sha256").update(payload).digest("hex");
}

export interface OrderProfitBreakdown {
  grossRevenueMinor: bigint;
  discountMinor: bigint;
  netRevenueMinor: bigint;
  wholesaleCostMinor: bigint;
  paymentFeeMinor: bigint;
  taxMinor: bigint;
  commissionMinor: bigint;
  grossProfitMinor: bigint;
  contributionProfitMinor: bigint;
  marginBps: number | null;
  markupBps: number | null;
}

/**
 * Canonical exact profit calculation:
 *   netRevenue = unitPrice * qty - discount
 *   grossProfit = netRevenue - wholesaleCost
 *   contributionProfit = grossProfit - paymentFee - tax - commission
 */
export function computeOrderProfitBreakdown(input: {
  unitPriceMinor: bigint;
  wholesaleCostMinor: bigint;
  quantity: number;
  discountMinor?: bigint;
  paymentFeeMinor?: bigint;
  taxMinor?: bigint;
  commissionMinor?: bigint;
}): OrderProfitBreakdown {
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    throw new Error("Order quantity must be a positive integer");
  }
  const qty = BigInt(input.quantity);
  const grossRevenueMinor = input.unitPriceMinor * qty;
  const discountMinor = input.discountMinor ?? BigInt(0);
  if (discountMinor < BigInt(0) || discountMinor > grossRevenueMinor) {
    throw new Error("Discount must be between 0 and gross revenue");
  }
  const netRevenueMinor = grossRevenueMinor - discountMinor;
  const wholesaleCostMinor = input.wholesaleCostMinor * qty;
  const paymentFeeMinor = input.paymentFeeMinor ?? BigInt(0);
  const taxMinor = input.taxMinor ?? BigInt(0);
  const commissionMinor = input.commissionMinor ?? BigInt(0);
  const grossProfitMinor = netRevenueMinor - wholesaleCostMinor;
  const contributionProfitMinor = grossProfitMinor - paymentFeeMinor - taxMinor - commissionMinor;

  return {
    grossRevenueMinor,
    discountMinor,
    netRevenueMinor,
    wholesaleCostMinor,
    paymentFeeMinor,
    taxMinor,
    commissionMinor,
    grossProfitMinor,
    contributionProfitMinor,
    marginBps: netRevenueMinor > BigInt(0) ? Number(roundDivHalfAwayFromZero(grossProfitMinor * BigInt(10000), netRevenueMinor)) : null,
    markupBps: wholesaleCostMinor > BigInt(0) ? Number(roundDivHalfAwayFromZero(grossProfitMinor * BigInt(10000), wholesaleCostMinor)) : null,
  };
}
