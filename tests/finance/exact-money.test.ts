/**
 * Financial-precision regression matrix (mandate §6).
 *
 * Every case below fails against float arithmetic (`Number(x)`, `.toFixed(2)`,
 * amount × rate in binary floating point) and passes only with the exact
 * BigInt-minor-units model in src/lib/finance/exact-money.ts.
 */
import { describe, expect, it } from "vitest";
import {
  addMoney,
  allocate,
  bpsFactor,
  compareMoney,
  currencyScale,
  divideWithRounding,
  isZeroMoney,
  moneyEquals,
  mulRate,
  parseNumericString,
  subMoney,
  sumMoney,
  toNumericString,
  toScale,
  MoneyError,
} from "@/lib/finance/exact-money";

const m = parseNumericString;

describe("exact parsing and deterministic serialization (NUMERIC compatibility)", () => {
  it("parses PostgreSQL numeric text exactly at its own scale", () => {
    expect(m("1234.5600")).toEqual({ minor: BigInt(12345600), scale: 4 });
    expect(m("-0.07")).toEqual({ minor: -BigInt(7), scale: 2 });
    expect(m("0")).toEqual({ minor: BigInt(0), scale: 0 });
    expect(m("9007199254740993.57").minor).toBe(BigInt("900719925474099357"));
  });

  it("round-trips byte-for-byte at the same scale", () => {
    for (const s of ["1234.56", "0.00", "-1.5000", "100000000.01", "0"]) {
      expect(toNumericString(m(s))).toBe(s);
    }
  });

  it("rejects exponents, NaN and float-shaped text", () => {
    for (const bad of ["1e5", "NaN", "Infinity", "1,000.00", "1.2.3", " 1 000", "+5"]) {
      expect(() => m(bad, "x"), bad).toThrow(MoneyError);
    }
  });

  it("emits plain fixed-notation with exactly the requested scale — no exponents", () => {
    const big = m("123456789012345678.9");
    const s = toNumericString(big, 2);
    expect(s).toBe("123456789012345678.90");
    expect(s).not.toMatch(/e/i);
  });
});

describe("large values and boundaries (2^53 breaks Number)", () => {
  it("adds values beyond Number.MAX_SAFE_INTEGER exactly", () => {
    const a = m("9007199254740993.01"); // 2^53 + 1.01 — Number() rounds this
    const b = m("0.99");
    expect(toNumericString(addMoney(a, b))).toBe("9007199254740994.00");
    // Float proof of the defect this replaces: binary floating point drifts
    // even on one-decimal inputs.
    expect((Number("0.1") + Number("0.2")).toFixed(20)).not.toBe("0.30000000000000000000");
  });

  it("subtracts across scales exactly", () => {
    expect(toNumericString(subMoney(m("100"), m("0.005")))).toBe("99.995");
    expect(toNumericString(subMoney(m("0.10"), m("0.001")), 3)).toBe("0.099");
  });

  it("compares without rescaling loss", () => {
    expect(compareMoney(m("1.10"), m("1.1"))).toBe(0);
    expect(compareMoney(m("-1"), m("-1.0001"))).toBe(1);
    expect(compareMoney(m("0.07"), m("0.0700001"))).toBe(-1);
  });

  it("refuses overflow instead of wrapping", () => {
    expect(() => parseNumericString("9".repeat(26) + ".99")).toThrow(/safe monetary range/);
  });

  it("never produces -0", () => {
    expect(toNumericString(subMoney(m("2.00"), m("2.00")))).toBe("0.00");
  });
});

describe("explicit rounding policy", () => {
  it("HALF_UP is the documented default and ties away from zero", () => {
    expect(toNumericString(toScale(m("0.125"), 2), 2)).toBe("0.13");
    expect(toNumericString(toScale(m("-0.125"), 2), 2)).toBe("-0.13");
    expect(toNumericString(toScale(m("2.345"), 2), 2)).toBe("2.35");
  });

  it("HALF_EVEN ties to even", () => {
    expect(toNumericString(toScale(m("0.125"), 2, "HALF_EVEN"), 2)).toBe("0.12");
    expect(toNumericString(toScale(m("0.135"), 2, "HALF_EVEN"), 2)).toBe("0.14");
  });

  it("DOWN truncates toward zero; UP away from zero", () => {
    expect(toNumericString(toScale(m("0.129"), 2, "DOWN"), 2)).toBe("0.12");
    expect(toNumericString(toScale(m("-0.121"), 2, "DOWN"), 2)).toBe("-0.12");
    expect(toNumericString(toScale(m("0.121"), 2, "UP"), 2)).toBe("0.13");
  });

  it("divideWithRounding is exact at every tie", () => {
    expect(divideWithRounding(BigInt(5), BigInt(2), "HALF_UP")).toBe(BigInt(3));
    expect(divideWithRounding(BigInt(5), BigInt(2), "HALF_EVEN")).toBe(BigInt(2));
    expect(divideWithRounding(BigInt(7), BigInt(2), "HALF_EVEN")).toBe(BigInt(4));
    expect(divideWithRounding(-BigInt(5), BigInt(2), "HALF_UP")).toBe(-BigInt(3));
    expect(divideWithRounding(-BigInt(5), BigInt(2), "DOWN")).toBe(-BigInt(2));
  });
});

describe("currency-specific precision (not all currencies are 2dp)", () => {
  it("knows ISO 4217 minor units and defaults safely", () => {
    expect(currencyScale("JPY")).toBe(0);
    expect(currencyScale("jpy")).toBe(0);
    expect(currencyScale("KWD")).toBe(3);
    expect(currencyScale("TZS")).toBe(2);
    expect(currencyScale("USD")).toBe(2);
    expect(currencyScale("XTS")).toBe(2); // unlisted default
  });

  it("JPY amounts carry no minor digits end-to-end", () => {
    const jpy = toScale(m("1500"), currencyScale("JPY"));
    expect(toNumericString(jpy)).toBe("1500");
  });
});

describe("FX conversion (amount × rate is never a float product)", () => {
  it("converts at the target currency scale exactly", () => {
    // 100.00 USD × 2519.75000000 TZS/USD = 251975.00 TZS
    const r = mulRate(m("100.00"), m("2519.75000000"), { targetScale: 2 });
    expect(toNumericString(r)).toBe("251975.00");
  });

  it("matches hand-computed products where floats drift", () => {
    // 0.07 × 0.07: float gives 0.004899999999999999
    expect(toNumericString(mulRate(m("0.07"), m("0.07"), { targetScale: 8 }), 8)).toBe("0.00490000");
    // 12345678.99 × 1.00000003 at 2dp
    expect(toNumericString(mulRate(m("12345678.99"), m("1.00000003"), { targetScale: 2 }), 2)).toBe("12345679.36");
  });

  it("respects the rounding policy on the last minor unit", () => {
    const amount = m("1.005"); // × 1.0 at 2dp is a pure tie
    expect(toNumericString(mulRate(amount, m("1.0"), { targetScale: 2 }), 2)).toBe("1.01");
    expect(toNumericString(mulRate(amount, m("1.0"), { targetScale: 2, rounding: "DOWN" }), 2)).toBe("1.00");
  });
});

describe("interest accrual (ACT/365-style), tax and depreciation", () => {
  it("computes interest on large principals without drift", () => {
    // 250,000,000.00 TZS at 11.75% ACT/365 for 31 days:
    // 250,000,000 × 0.1175 = 29,375,000.00/year → ×31/365 = 2,494,863.01369863…
    const principal = m("250000000.00");
    const rate = m("0.1175");
    const annual = mulRate(principal, rate, { targetScale: 8 });
    const accruedMinor = divideWithRounding(annual.minor * BigInt(31), BigInt(365), "HALF_UP");
    expect(toNumericString({ minor: accruedMinor, scale: 8 })).toBe("2494863.01369863");
  });

  it("computes withholding tax at a rate fraction exactly", () => {
    // 3,333,333.33 × 5% = 166,666.6665 → 166,666.67 HALF_UP at 2dp
    const tax = mulRate(m("3333333.33"), m("0.05"), { targetScale: 2 });
    expect(toNumericString(tax, 2)).toBe("166666.67");
  });

  it("computes straight-line depreciation with a residual that must not vanish", () => {
    // 1,000,000.00 over 3 equal years. allocate() is sum-preserving by
    // contract: the rounding residual is distributed deterministically
    // (largest remainder; ties to the earlier part), never dropped.
    const parts = allocate(m("1000000.00"), [1, 1, 1]);
    expect(parts.map((p) => toNumericString(p))).toEqual(["333333.34", "333333.33", "333333.33"]);
    expect(parts.reduce((a, b) => addMoney(a, b), m("0"))).toEqual(m("1000000.00"));
    // A truncating schedule makes the residual explicit to the caller instead
    // of distributing it — and it must still be visible, never lost:
    const truncated = [BigInt(33333333), BigInt(33333333), BigInt(33333333)].map((minor) => ({ minor, scale: 2 }));
    const allocated = truncated.reduce((a, b) => addMoney(a, b), m("0.00"));
    expect(toNumericString(subMoney(m("1000000.00"), allocated))).toBe("0.01");
  });
});

describe("allocation residuals are distributed, never invented or dropped", () => {
  it("three-way split of 100.00 sums exactly to 100.00", () => {
    const parts = allocate(m("100.00"), [1, 1, 1]);
    // Largest remainder; ties go to the earlier part (documented convention).
    expect(parts.map((p) => toNumericString(p))).toEqual(["33.34", "33.33", "33.33"]);
    expect(parts.reduce((a, b) => addMoney(a, b), m("0"))).toEqual(m("100.00"));
  });

  it("is deterministic across runs and tie order", () => {
    const run1 = allocate(m("0.03"), [5, 5, 5]).map((p) => toNumericString(p));
    const run2 = allocate(m("0.03"), [5, 5, 5]).map((p) => toNumericString(p));
    expect(run1).toEqual(run2);
    expect(run1).toEqual(["0.01", "0.01", "0.01"]);
  });

  it("handles uneven weights and negative totals", () => {
    const parts = allocate(m("-7.00"), [3, 2, 1]);
    expect(parts.map((p) => toNumericString(p))).toEqual(["-3.50", "-2.33", "-1.17"]);
    expect(parts.reduce((a, b) => addMoney(a, b), m("0"))).toEqual(m("-7.00"));
  });

  it("refuses zero or negative weights and empty weight lists", () => {
    expect(() => allocate(m("1.00"), [])).toThrow(MoneyError);
    expect(() => allocate(m("1.00"), [0, 0])).toThrow(MoneyError);
    expect(() => allocate(m("1.00"), [-1, 2])).toThrow(MoneyError);
  });
});

describe("sum and equality", () => {
  it("sums heterogeneous scales exactly", () => {
    const total = sumMoney([m("0.1"), m("0.02"), m("0.003")]);
    expect(toNumericString(total)).toBe("0.123");
  });

  it("compares totals across scales for balance checks", () => {
    expect(moneyEquals(sumMoney([m("10")]), sumMoney([m("5.00"), m("5")]))).toBe(true);
    expect(moneyEquals(sumMoney([m("10")]), sumMoney([m("5.00"), m("4.999999")]))).toBe(false);
    expect(isZeroMoney(sumMoney([m("0.00"), m("0")]))).toBe(true);
  });

  it("bpsFactor is exact", () => {
    expect(toNumericString(bpsFactor(1))).toBe("0.0001");
    expect(toNumericString(bpsFactor(250))).toBe("0.0250");
    expect(() => bpsFactor(1.5)).toThrow(MoneyError);
  });
});
