import {
  normalizeAcuity,
  sphericalEquivalent,
  transposeRefraction,
  validateStructuredFindings,
} from "./optometry.contract";

const acuity = (overrides: Record<string, unknown> = {}) =>
  ({
    eye: "OD",
    test: "distance",
    correction: "unaided",
    mode: "monocular",
    notation: "snellen_metres",
    original: "6/12",
    ...overrides,
  }) as any;

describe("Optometry contract", () => {
  it("retains uncalibrated originals and strips client-derived values", () => {
    const result = normalizeAcuity(
      acuity({ derived: { decimal: 99, basis: "fake" } }),
    );
    expect(result.original).toBe("6/12");
    expect(result.derived).toBeUndefined();
  });
  it("converts calibrated Snellen only when distance, unit and letter evidence agree", () => {
    const result = normalizeAcuity(
      acuity({
        chartCalibrated: true,
        testingDistance: 6,
        distanceUnit: "m",
        lettersMissed: 0,
      }),
    );
    expect(result.derived).toMatchObject({ decimal: 0.5, logmar: 0.30103 });
    expect(
      normalizeAcuity(
        acuity({
          chartCalibrated: true,
          testingDistance: 6,
          distanceUnit: "m",
          lettersMissed: 1,
        }),
      ).derived,
    ).toBeUndefined();
    expect(
      normalizeAcuity(
        acuity({
          chartCalibrated: true,
          testingDistance: 20,
          distanceUnit: "ft",
        }),
      ).derived,
    ).toBeUndefined();
  });
  it("rejects contradictory eye/mode and invalid axis/cylinder values", () => {
    expect(() => normalizeAcuity(acuity({ eye: "OU" }))).toThrow(
      /OU requires binocular/,
    );
    expect(() =>
      validateStructuredFindings({
        refraction: [
          {
            method: "subjective",
            eyes: { OD: { sphere: -1, cylinder: -2, axis: 181 } },
          },
        ],
      }),
    ).toThrow(/Axis/);
    expect(() =>
      validateStructuredFindings({
        refraction: [
          {
            method: "subjective",
            eyes: { OS: { cylinder: -1, cylinderNotation: "plus" } },
          },
        ],
      }),
    ).toThrow(/disagree/);
  });
  it("transposes refraction and derives spherical equivalent without overwriting originals", () => {
    const input = { sphere: -1, cylinder: -2, axis: 180 };
    expect(transposeRefraction(input)).toMatchObject({
      sphere: -3,
      cylinder: 2,
      axis: 90,
      cylinderNotation: "plus",
    });
    expect(input).toEqual({ sphere: -1, cylinder: -2, axis: 180 });
    expect(sphericalEquivalent(input)).toBe(-2);
  });
});
