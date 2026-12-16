/** Exact decimal helpers for authoritative Agriculture quantities. */

/**
 * Parse a non-negative fixed-point decimal into integer units.
 *
 * No floating-point conversion, exponent notation, signs, locale separators,
 * surrounding whitespace or silent rounding are permitted. `null` means the
 * input cannot be represented exactly by the target PostgreSQL NUMERIC(p, s)
 * shape.
 */
export function parseScaledDecimal(value: unknown, precision: number, scale: number): bigint | null {
  if (
    typeof value !== "string" ||
    !Number.isInteger(precision) ||
    !Number.isInteger(scale) ||
    precision <= 0 ||
    scale < 0 ||
    scale > precision
  ) {
    return null;
  }

  const match = /^(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) return null;

  const whole = match[1].replace(/^0+(?=\d)/, "");
  const significantWhole = whole.replace(/^0+/, "");
  const fraction = match[2] ?? "";
  const integerDigitsAllowed = precision - scale;
  if (significantWhole.length > integerDigitsAllowed || fraction.length > scale) return null;

  const factor = BigInt(10) ** BigInt(scale);
  const fractionUnits = BigInt((fraction + "0".repeat(scale)).slice(0, scale) || "0");
  return BigInt(whole) * factor + fractionUnits;
}

export function formatScaledDecimal(value: bigint, scale: number): string {
  if (!Number.isInteger(scale) || scale < 0) throw new RangeError("scale must be a non-negative integer");
  const negative = value < BigInt(0);
  const absolute = negative ? -value : value;
  if (scale === 0) return `${negative ? "-" : ""}${absolute}`;

  const factor = BigInt(10) ** BigInt(scale);
  const whole = absolute / factor;
  const fraction = (absolute % factor).toString().padStart(scale, "0");
  return `${negative ? "-" : ""}${whole}.${fraction}`;
}

/** Divide fixed-point integer units and round half away from zero. */
export function divideScaledIntegers(
  numerator: bigint,
  denominator: bigint,
  resultScale: number,
): bigint | null {
  if (denominator === BigInt(0) || !Number.isInteger(resultScale) || resultScale < 0) return null;

  const negative = (numerator < BigInt(0)) !== (denominator < BigInt(0));
  const scaledNumerator = (numerator < BigInt(0) ? -numerator : numerator) * BigInt(10) ** BigInt(resultScale);
  const scaledDenominator = denominator < BigInt(0) ? -denominator : denominator;
  let quotient = scaledNumerator / scaledDenominator;
  const remainder = scaledNumerator % scaledDenominator;
  if (remainder * BigInt(2) >= scaledDenominator) quotient += BigInt(1);
  return negative ? -quotient : quotient;
}

export function isPositiveScaledDecimal(value: unknown, precision: number, scale: number): value is string {
  const units = parseScaledDecimal(value, precision, scale);
  return units !== null && units > BigInt(0);
}

/** Strict date-only check; impossible calendar dates and year zero are rejected. */
export function isIsoDateOnly(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** ISO timestamp with an explicit timezone, validated to millisecond precision. */
export function isIsoTimestamp(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    value.length > 35 ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
    !isIsoDateOnly(value.slice(0, 10))
  ) {
    return false;
  }

  return Number.isFinite(Date.parse(value));
}
