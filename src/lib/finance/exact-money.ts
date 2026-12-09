/**
 * EXACT MONETARY ARITHMETIC — BigInt minor units. Zero floating point.
 *
 * Why this module exists (mandate §6 financial-precision audit):
 * `Number(numericString)` is binary floating point. It silently rounds values
 * beyond 2^53 (9,007,199,254,740,993), `.toFixed(2)` silently rounds at two
 * decimal places regardless of the currency, and float multiplication (amount ×
 * FX rate) is not associative with the decimal arithmetic a ledger requires.
 * Every monetary operation — posting, trial balances, statements, AP/AR, tax,
 * FX, both waterfalls, Trust finance, partnership, fixed assets, inventory,
 * cash flow, consolidation, ratios, forecasting — must go through this module
 * or equivalent BigInt arithmetic.
 *
 * MODEL
 *   A monetary value is an exact decimal: an integer of MINOR UNITS at a
 *   declared scale (digits after the decimal separator). The scale is explicit,
 *   never assumed: Postgres `numeric` columns may carry any scale and different
 *   currencies use different scales (ISO 4217: JPY 0, TZS 2, USD 2, ...).
 *
 *   The canonical carrier is a `ScaledMinor` ({ minor: bigint; scale: number });
 *   the canonical interchange format is the NUMERIC string ("1234.5600"),
 *   parsed and produced exactly, never through Number.
 *
 * ROUNDING POLICY (explicit, auditable)
 *   Every narrowing operation (parse-to-scale, mulRate, allocate) names its
 *   policy. Defaults to ROUNDING_POLICY declared below (HALF_UP: the common
 *   commercial convention). HALF_EVEN (banker's) is available where a domain
 *   requires it. Residuals from allocation are distributed deterministically
 *   (largest remainder; ties broken by weight order) — never dropped, never
 *   invented.
 *
 * OVERFLOW PROTECTION
 *   |minor| must stay below MAX_ABS_MINOR (10^24 − 1 ≈ 2^80). Every operation
 *   asserts the bound and throws MoneyError instead of wrapping silently.
 *
 * DETERMINISTIC SERIALIZATION
 *   `toNumericString` emits plain decimal notation with exactly `scale`
 *   fractional digits — no exponents, no thousands separators, no locale.
 *
 * NUMERIC COMPATIBILITY
 *   `parseNumericString` accepts what PostgreSQL `numeric` text output produces:
 *   optional sign, digits, optional '.', optional fractional digits, and
 *   trailing-zero-preserving scales. It rejects exponent notation, NaN, and
 *   anything a float would have to guess about.
 */

export type Rounding = "HALF_UP" | "HALF_EVEN" | "DOWN" | "UP";

/**
 * The default rounding policy for every narrowing step that does not name one.
 * HALF_UP rounds |x| away from zero at an exact .5 tie. Domains that require
 * banker's rounding must pass "HALF_EVEN" explicitly at their call sites.
 */
export const ROUNDING_POLICY: Rounding = "HALF_UP";

export const MAX_ABS_MINOR = BigInt(10) ** BigInt(24) - BigInt(1);

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

export interface ScaledMinor {
  readonly minor: bigint;
  readonly scale: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// Currency scales — ISO 4217 minor units ("currency exponent"). The table is a
// documented extract of the ISO 4217 currency list; it is evidence-backed
// metadata, not an internal policy. Unlisted currencies fall back to
// DEFAULT_CURRENCY_SCALE (2), which is wrong for a small number of zero-exponent
// currencies — a domain that handles one of them must record it here with the
// ISO 4217 citation rather than assume two decimals.
// ─────────────────────────────────────────────────────────────────────────────

export const DEFAULT_CURRENCY_SCALE = 2;

/** ISO 4217 minor units for currencies with an exponent other than 2. */
export const CURRENCY_MINOR_UNITS: Readonly<Record<string, number>> = {
  JPY: 0,
  KRW: 0,
  CLP: 0,
  VUV: 0,
  XAF: 0,
  XOF: 0,
  XPF: 0,
  ISK: 0,
  BIF: 0,
  DJF: 0,
  GNF: 0,
  KMF: 0,
  MGA: 2,
  PYG: 0,
  RWF: 0,
  UGX: 0,
  UYI: 0,
  // Higher-exponent currencies:
  BHD: 3,
  IQD: 3,
  JOD: 3,
  KWD: 3,
  LYD: 3,
  OMR: 3,
  TND: 3,
};

export function currencyScale(currency: string): number {
  const code = currency.trim().toUpperCase();
  const scale = CURRENCY_MINOR_UNITS[code];
  return typeof scale === "number" ? scale : DEFAULT_CURRENCY_SCALE;
}

// ─────────────────────────────────────────────────────────────────────────────
// Parsing and serialization
// ─────────────────────────────────────────────────────────────────────────────

const NUMERIC_RE = /^-?(?:0|[1-9]\d*)(?:\.(\d+))?$/;

/**
 * Parse a PostgreSQL `numeric` text value exactly. Returns the value as minor
 * units at the scale the string itself carries (trailing zeros included), so
 * round-tripping through `toNumericString(v)` reproduces the input byte-for-byte
 * when the scale matches.
 */
export function parseNumericString(value: string, label = "amount"): ScaledMinor {
  const s = value.trim();
  const m = NUMERIC_RE.exec(s);
  if (!m) throw new MoneyError(`${label} '${value}' is not a plain decimal numeric value.`);
  const negative = s.startsWith("-");
  const dot = s.indexOf(".");
  const frac = m[1] ?? "";
  const whole = negative ? s.slice(1, dot === -1 ? undefined : dot) : dot === -1 ? s : s.slice(0, dot);
  const digits = `${whole}${frac}`;
  const minor = BigInt(digits) * (negative ? -BigInt(1) : BigInt(1));
  assertBounded(minor, label);
  return { minor, scale: frac.length };
}

/** Canonical NUMERIC serialization: exactly `scale` fractional digits. */
export function toNumericString(v: ScaledMinor, scale = v.scale): string {
  assertScale(scale);
  const scaled = toScale(v, scale, ROUNDING_POLICY);
  const negative = scaled.minor < BigInt(0);
  const digits = (negative ? -scaled.minor : scaled.minor).toString().padStart(scale + 1, "0");
  const whole = digits.slice(0, digits.length - scale) || "0";
  const frac = scale > 0 ? `.${digits.slice(digits.length - scale)}` : "";
  return `${negative ? "-" : ""}${whole}${frac}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Scale alignment, comparison, addition
// ─────────────────────────────────────────────────────────────────────────────

function assertScale(scale: number): void {
  if (!Number.isInteger(scale) || scale < 0 || scale > 18) {
    throw new MoneyError(`scale ${scale} is outside the supported range 0..18.`);
  }
}

function assertBounded(minor: bigint, label = "amount"): void {
  if (minor > MAX_ABS_MINOR || minor < -MAX_ABS_MINOR) {
    throw new MoneyError(`${label} exceeds the safe monetary range (|minor| must be < 10^24).`);
  }
}

const POW10: readonly bigint[] = Array.from({ length: 19 }, (_, i) => BigInt(10) ** BigInt(i));

/**
 * Rescale to `targetScale`. Widening is exact; narrowing applies the named
 * rounding policy (default ROUNDING_POLICY).
 */
export function toScale(v: ScaledMinor, targetScale: number, rounding: Rounding = ROUNDING_POLICY): ScaledMinor {
  assertScale(targetScale);
  if (v.scale === targetScale) return v;
  if (v.scale < targetScale) {
    const minor = v.minor * POW10[targetScale - v.scale];
    assertBounded(minor);
    return { minor, scale: targetScale };
  }
  const divisor = POW10[v.scale - targetScale];
  return { minor: divideWithRounding(v.minor, divisor, rounding), scale: targetScale };
}

/** Integer division with an explicit rounding policy. */
export function divideWithRounding(numerator: bigint, denominator: bigint, rounding: Rounding): bigint {
  if (denominator <= BigInt(0)) throw new MoneyError("denominator must be positive.");
  const negative = numerator < BigInt(0) !== denominator < BigInt(0);
  const absN = numerator < BigInt(0) ? -numerator : numerator;
  const q = absN / denominator;
  const r = absN % denominator;
  let magnitude: bigint;
  switch (rounding) {
    case "DOWN": // toward zero
      magnitude = q;
      break;
    case "UP": // away from zero
      magnitude = r > BigInt(0) ? q + BigInt(1) : q;
      break;
    case "HALF_UP":
      magnitude = r * BigInt(2) >= denominator ? q + BigInt(1) : q;
      break;
    case "HALF_EVEN":
      if (r * BigInt(2) > denominator) magnitude = q + BigInt(1);
      else if (r * BigInt(2) < denominator) magnitude = q;
      else magnitude = q % BigInt(2) === BigInt(0) ? q : q + BigInt(1);
      break;
  }
  return negative ? -magnitude : magnitude;
}

/** Exact comparison of two monetary values at their natural scales. */
export function compareMoney(a: ScaledMinor, b: ScaledMinor): -1 | 0 | 1 {
  const scale = Math.max(a.scale, b.scale);
  const x = toScale(a, scale).minor;
  const y = toScale(b, scale).minor;
  return x < y ? -1 : x > y ? 1 : 0;
}

export function moneyEquals(a: ScaledMinor, b: ScaledMinor): boolean {
  return compareMoney(a, b) === 0;
}

export function isZeroMoney(a: ScaledMinor): boolean {
  return a.minor === BigInt(0);
}

function aligned(a: ScaledMinor, b: ScaledMinor, label: string): { minor: bigint; scale: number } {
  const scale = Math.max(a.scale, b.scale);
  const x = toScale(a, scale).minor;
  const y = toScale(b, scale).minor;
  return { minor: label === "add" ? x + y : x - y, scale };
}

export function addMoney(a: ScaledMinor, b: ScaledMinor): ScaledMinor {
  const r = aligned(a, b, "add");
  assertBounded(r.minor);
  return r;
}

export function subMoney(a: ScaledMinor, b: ScaledMinor): ScaledMinor {
  const r = aligned(a, b, "sub");
  assertBounded(r.minor);
  return r;
}

/** Sum an iterable of exact monetary values (empty → 0 at `scale`). */
export function sumMoney(values: Iterable<ScaledMinor>, scale = 2): ScaledMinor {
  let total = BigInt(0);
  let s = scale;
  assertScale(s);
  for (const v of values) {
    if (v.scale > s) {
      // Re-align the running total before the scale grows.
      total *= POW10[v.scale - s];
      s = v.scale;
    }
    total += toScale(v, s).minor;
  }
  assertBounded(total);
  return { minor: total, scale: s };
}

// ─────────────────────────────────────────────────────────────────────────────
// Rates and percentages — exact multiplication
// ─────────────────────────────────────────────────────────────────────────────

/**
 * amount × rate, exact to `targetScale` under the named rounding policy.
 * `rate` is an exact decimal (FX rates carry their own scale, e.g. 8dp;
 * percentage factors likewise). No float multiplication ever occurs.
 */
export function mulRate(
  amount: ScaledMinor,
  rate: ScaledMinor,
  { targetScale, rounding = ROUNDING_POLICY }: { targetScale: number; rounding?: Rounding },
): ScaledMinor {
  assertScale(targetScale);
  const product = amount.minor * rate.minor; // minor_a × minor_r = scaled by a.scale + r.scale
  assertBounded(product);
  const currentScale = amount.scale + rate.scale;
  if (currentScale === targetScale) return { minor: product, scale: targetScale };
  if (currentScale < targetScale) {
    const minor = product * POW10[targetScale - currentScale];
    assertBounded(minor);
    return { minor, scale: targetScale };
  }
  return { minor: divideWithRounding(product, POW10[currentScale - targetScale], rounding), scale: targetScale };
}

/** Basis points → exact decimal factor at 4 fractional digits (1 bps = 0.0001). */
export function bpsFactor(bps: number | bigint): ScaledMinor {
  if (typeof bps === "number" && !Number.isInteger(bps)) throw new MoneyError(`bps '${bps}' is not an integer.`);
  const n = typeof bps === "bigint" ? bps : BigInt(bps);
  return { minor: n, scale: 4 };
}

/**
 * Allocate `amount` across `weights` with deterministic residual handling:
 * largest-remainder method; ties resolved by weight order (earlier wins).
 * The allocated parts sum EXACTLY to the input amount — the rounding residual
 * is distributed, never created and never dropped.
 */
export function allocate(
  amount: ScaledMinor,
  weights: readonly (number | bigint)[],
  { rounding = ROUNDING_POLICY }: { rounding?: Rounding } = {},
): ScaledMinor[] {
  if (weights.length === 0) throw new MoneyError("allocate requires at least one weight.");
  const w = weights.map((x) => (typeof x === "bigint" ? x : BigInt(Math.trunc(x))));
  if (w.some((x) => x < BigInt(0))) throw new MoneyError("allocate weights must be non-negative.");
  const totalW = w.reduce((a, b) => a + b, BigInt(0));
  if (totalW === BigInt(0)) throw new MoneyError("allocate weights must not sum to zero.");

  const exact = w.map((wi) => divideWithRounding(amount.minor * wi, totalW, rounding));
  const residual = amount.minor - exact.reduce((a, b) => a + b, BigInt(0));
  if (residual !== BigInt(0)) {
    // Deterministic largest-remainder adjustment: give ±1 minor unit to the
    // largest fractional remainders; ties by weight order (earlier index wins).
    const remainders = w.map((wi, i) => ({ i, rem: absBig((amount.minor * wi) % totalW) }));
    remainders.sort((a, b) => (b.rem === a.rem ? a.i - b.i : b.rem > a.rem ? 1 : -1));
    const step = residual > BigInt(0) ? BigInt(1) : -BigInt(1);
    for (let k = BigInt(0); k < (residual > BigInt(0) ? residual : -residual); k++) {
      const target = remainders[Number(k) % remainders.length];
      exact[target.i] += step;
    }
  }
  return exact.map((minor) => {
    assertBounded(minor);
    return { minor, scale: amount.scale };
  });
}

function absBig(x: bigint): bigint {
  return x < BigInt(0) ? -x : x;
}
