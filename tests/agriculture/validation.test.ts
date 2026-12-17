import { describe, expect, it } from "vitest";
import { divideScaledIntegers, formatScaledDecimal, isIsoDateOnly, isIsoTimestamp, parseScaledDecimal } from "@/lib/agriculture/numeric";
import { agricultureSyncRequestSchema, createHerdSchema, recordHarvestSchema, recordLivestockEventSchema } from "@/lib/agriculture/validation";

describe("Agriculture exact numeric and date validation", () => {
  it("accepts exact non-negative NUMERIC(p,s) values without converting to float", () => {
    expect(parseScaledDecimal("950.00", 12, 2)).toBe(BigInt(95000));
    expect(parseScaledDecimal("0.23", 2, 2)).toBe(BigInt(23));
    expect(parseScaledDecimal("000000.5", 4, 2)).toBe(BigInt(50));
    expect(parseScaledDecimal("9999999999.99", 12, 2)).toBe(BigInt(999999999999));
  });

  it("rejects values that round, overflow, use exponent/sign syntax, or include whitespace", () => {
    for (const invalid of ["1.001", "10000000000.00", "1e3", "-1", "+1", " 1.00", "1.00 ", "1,000"]) {
      expect(parseScaledDecimal(invalid, 12, 2), invalid).toBeNull();
    }
  });

  it("performs fixed-point division with explicit half-away-from-zero rounding", () => {
    expect(formatScaledDecimal(divideScaledIntegers(BigInt(10), BigInt(30), 4)!, 4)).toBe("0.3333");
    expect(formatScaledDecimal(divideScaledIntegers(BigInt(1), BigInt(8), 2)!, 2)).toBe("0.13");
    expect(formatScaledDecimal(divideScaledIntegers(-BigInt(1), BigInt(8), 2)!, 2)).toBe("-0.13");
    expect(divideScaledIntegers(BigInt(1), BigInt(0), 2)).toBeNull();
  });

  it("rejects impossible date-only values and timestamps without explicit offsets", () => {
    expect(isIsoDateOnly("2024-02-29")).toBe(true);
    expect(isIsoDateOnly("2025-02-29")).toBe(false);
    expect(isIsoDateOnly("2026-13-01")).toBe(false);
    expect(isIsoDateOnly("0000-01-01")).toBe(false);
    expect(isIsoTimestamp("2026-12-08T12:30:00.000Z")).toBe(true);
    expect(isIsoTimestamp("2026-12-08T12:30:00+03:00")).toBe(true);
    expect(isIsoTimestamp("2026-12-08T12:30:00")).toBe(false);
    expect(isIsoTimestamp("2026-02-30T12:30:00Z")).toBe(false);
  });
});

describe("Agriculture write schemas", () => {
  const harvest = {
    cropCycleId: "CYCLE-1",
    code: "HARVEST-1",
    harvestDate: "2026-12-08",
    quantityKg: "12.50",
  };

  it("accepts only the supported harvest contract", () => {
    expect(recordHarvestSchema.safeParse(harvest).success).toBe(true);
    expect(recordHarvestSchema.safeParse({ ...harvest, unit: "BAG" }).success).toBe(false);
    expect(recordHarvestSchema.safeParse({ ...harvest, moistureContent: "100.01" }).success).toBe(false);
    expect(recordHarvestSchema.safeParse({ ...harvest, extra: true }).success).toBe(false);
  });

  it("validates herd counts and required livestock identity fields", () => {
    const herd = { farmId: "FARM-1", code: "HERD-1", name: "Cattle" };
    expect(createHerdSchema.safeParse(herd).success).toBe(true);
    expect(createHerdSchema.safeParse({ ...herd, headCount: -1 }).success).toBe(false);
    expect(createHerdSchema.safeParse({ ...herd, headCount: 2_147_483_648 }).success).toBe(false);
    expect(createHerdSchema.safeParse({ ...herd, species: " ".repeat(2) }).success).toBe(false);
  });

  it("validates livestock event dates, counts, text bounds and exact non-negative costs", () => {
    const event = {
      herdId: "HERD-1",
      eventType: "BIRTH",
      eventDate: "2026-12-08",
      headCount: 1,
    };
    expect(recordLivestockEventSchema.safeParse(event).success).toBe(true);
    expect(recordLivestockEventSchema.safeParse({ ...event, cost: "0.00" }).success).toBe(true);
    for (const cost of ["-0.01", "1.001", "10000000000.00", "1e3", " 1.00"]) {
      expect(recordLivestockEventSchema.safeParse({ ...event, cost }).success, cost).toBe(false);
    }
    expect(recordLivestockEventSchema.safeParse({ ...event, eventDate: "2026-02-30" }).success).toBe(false);
    expect(recordLivestockEventSchema.safeParse({ ...event, headCount: 2_147_483_648 }).success).toBe(false);
    expect(recordLivestockEventSchema.safeParse({ ...event, unexpected: "field" }).success).toBe(false);
  });

  it("restricts sync envelopes to the audited harvest handler", () => {
    const request = {
      envelopeId: "AGRI-ENVELOPE-1",
      operation: "RECORD_HARVEST",
      payload: harvest,
      clientOccurredAt: "2026-12-08T12:00:00.000Z",
    };
    expect(agricultureSyncRequestSchema.safeParse(request).success).toBe(true);
    expect(agricultureSyncRequestSchema.safeParse({ ...request, operation: "RECORD_OBSERVATION" }).success).toBe(false);
    expect(agricultureSyncRequestSchema.safeParse({ ...request, envelopeId: "bad id" }).success).toBe(false);
    expect(agricultureSyncRequestSchema.safeParse({ ...request, clientOccurredAt: "2026-12-08T12:00:00" }).success).toBe(false);
  });
});
