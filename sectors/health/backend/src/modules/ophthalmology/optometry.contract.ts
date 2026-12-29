import { DomainError } from "../../common/errors/domain.error";

/** Structured optometry values. Original input is always retained separately from derived results. */
export type Eye = "OD" | "OS" | "OU";
export type AcuityNotation =
  | "snellen_metres"
  | "snellen_feet"
  | "decimal"
  | "logmar"
  | "counting_fingers"
  | "hand_movements"
  | "perception_of_light"
  | "no_perception_of_light";
export interface VisualAcuity {
  eye: Eye;
  test: "distance" | "near";
  correction: "unaided" | "presenting" | "pinhole" | "best_corrected";
  mode: "monocular" | "binocular";
  notation: AcuityNotation;
  original: string | number;
  chartType?: string;
  testingDistance?: number;
  distanceUnit?: "m" | "ft";
  chartCalibration?: string;
  conditions?: string;
  lettersMissed?: number;
  chartNumerator?: number;
  chartDenominator?: number;
  chartCalibrated?: boolean;
  derived?: { decimal?: number; logmar?: number; basis: string };
}
export interface RefractionEye {
  sphere?: number;
  cylinder?: number;
  axis?: number;
  addition?: number;
  prism?: number;
  prismBase?: string;
  visualAcuity?: string;
  cylinderNotation?: "plus" | "minus";
}
export interface RefractionMeasurement {
  method:
    | "objective"
    | "retinoscopy"
    | "autorefraction"
    | "subjective"
    | "cycloplegic"
    | "manifest"
    | "near_addition"
    | "final";
  examiner?: string;
  recordedAt?: string;
  notes?: string;
  eyes: Partial<Record<Eye, RefractionEye>>;
}
export interface DispensingMeasurements {
  monocularPdOd?: number;
  monocularPdOs?: number;
  binocularPd?: number;
  distancePd?: number;
  nearPd?: number;
  segmentHeight?: number;
  fittingHeight?: number;
  vertexDistance?: number;
  pantoscopicTilt?: number;
  wrapAngle?: number;
  frameDimensions?: Record<string, unknown>;
  lensSelection?: Record<string, unknown>;
  coatingSelection?: Record<string, unknown>;
  notes?: string;
}
export interface StructuredEyeFindings {
  acuity?: VisualAcuity[];
  refraction?: RefractionMeasurement[];
  dispensing?: DispensingMeasurements;
  history?: Record<string, unknown>;
  examination?: Record<string, unknown>;
  diagnosis?: Record<string, unknown>;
  tonometry?: Record<string, unknown>;
  contactLens?: Record<string, unknown>;
  lowVision?: Record<string, unknown>;
}

const eyes = ["OD", "OS", "OU"];
const notations = [
  "snellen_metres",
  "snellen_feet",
  "decimal",
  "logmar",
  "counting_fingers",
  "hand_movements",
  "perception_of_light",
  "no_perception_of_light",
];
const refractionMethods = [
  "objective",
  "retinoscopy",
  "autorefraction",
  "subjective",
  "cycloplegic",
  "manifest",
  "near_addition",
  "final",
];
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
function positive(value: unknown): value is number {
  return finite(value) && value > 0;
}
function round(n: number): number {
  return Number(n.toFixed(6));
}
function check(value: boolean, message: string): void {
  if (!value) throw DomainError.validation(message);
}

/** A non-calibrated Snellen value is retained but never converted into decimal/logMAR. */
export function normalizeAcuity(input: VisualAcuity): VisualAcuity {
  check(object(input), "Visual acuity must be an object");
  check(eyes.includes(input.eye), "Visual acuity eye must be OD, OS or OU");
  check(
    ["distance", "near"].includes(input.test),
    "Invalid visual acuity test",
  );
  check(
    ["unaided", "presenting", "pinhole", "best_corrected"].includes(
      input.correction,
    ),
    "Invalid correction status",
  );
  check(
    ["monocular", "binocular"].includes(input.mode),
    "Invalid visual acuity mode",
  );
  check(
    (input.eye === "OU") === (input.mode === "binocular"),
    "OU requires binocular mode; OD/OS require monocular mode",
  );
  check(notations.includes(input.notation), "Invalid visual acuity notation");
  check(
    typeof input.original === "string"
      ? input.original.trim().length > 0
      : finite(input.original),
    "Original acuity must be provided",
  );
  if (input.lettersMissed !== undefined)
    check(
      finite(input.lettersMissed) &&
        Number.isInteger(input.lettersMissed) &&
        input.lettersMissed >= 0,
      "lettersMissed must be a non-negative integer",
    );
  if (input.testingDistance !== undefined)
    check(positive(input.testingDistance), "testingDistance must be positive");
  if (input.distanceUnit !== undefined)
    check(
      ["m", "ft"].includes(input.distanceUnit),
      "distanceUnit must be m or ft",
    );
  if (input.chartNumerator !== undefined)
    check(positive(input.chartNumerator), "chartNumerator must be positive");
  if (input.chartDenominator !== undefined)
    check(
      positive(input.chartDenominator),
      "chartDenominator must be positive",
    );
  if (input.chartCalibrated !== undefined)
    check(
      typeof input.chartCalibrated === "boolean",
      "chartCalibrated must be boolean",
    );
  const value = { ...input };
  delete value.derived; // never accept client-authored derived clinical values
  if (
    input.notation === "snellen_metres" ||
    input.notation === "snellen_feet"
  ) {
    const match =
      typeof input.original === "string"
        ? input.original
            .trim()
            .match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/)
        : null;
    check(!!match, "Snellen value must be numerator/denominator");
    const numerator = Number(match![1]);
    const denominator = Number(match![2]);
    check(
      numerator > 0 && denominator > 0,
      "Snellen components must be positive",
    );
    if (input.chartNumerator !== undefined)
      check(
        input.chartNumerator === numerator,
        "chartNumerator differs from original",
      );
    if (input.chartDenominator !== undefined)
      check(
        input.chartDenominator === denominator,
        "chartDenominator differs from original",
      );
    if (
      input.chartCalibrated === true &&
      input.testingDistance !== undefined &&
      input.distanceUnit ===
        (input.notation === "snellen_metres" ? "m" : "ft") &&
      numerator === input.testingDistance &&
      (input.lettersMissed === undefined || input.lettersMissed === 0)
    ) {
      value.derived = {
        decimal: round(numerator / denominator),
        logmar: round(Math.log10(denominator / numerator)),
        basis:
          "calibrated Snellen numerator equals actual testing distance; no letter correction",
      };
    }
  } else if (input.notation === "decimal") {
    const decimal = Number(input.original);
    check(positive(decimal), "Decimal acuity must be positive");
    value.derived = {
      decimal: round(decimal),
      logmar: round(-Math.log10(decimal)),
      basis: "decimal to logMAR; no letter correction",
    };
  } else if (input.notation === "logmar") {
    const logmar = Number(input.original);
    check(finite(logmar), "logMAR must be finite");
    value.derived = {
      decimal: round(Math.pow(10, -logmar)),
      logmar: round(logmar),
      basis: "logMAR to decimal; no letter correction",
    };
  }
  return value;
}

export function transposeRefraction(input: RefractionEye): RefractionEye {
  if (
    input.sphere === undefined ||
    input.cylinder === undefined ||
    input.axis === undefined
  )
    throw DomainError.validation(
      "Sphere, cylinder and axis required for transposition",
    );
  if (
    !finite(input.sphere) ||
    !finite(input.cylinder) ||
    !Number.isInteger(input.axis) ||
    input.axis < 1 ||
    input.axis > 180
  )
    throw DomainError.validation("Invalid refraction for transposition");
  if (input.cylinder === 0)
    return { ...input, cylinderNotation: input.cylinderNotation };
  return {
    ...input,
    sphere: round(input.sphere + input.cylinder),
    cylinder: round(-input.cylinder),
    axis: input.axis > 90 ? input.axis - 90 : input.axis + 90,
    cylinderNotation: input.cylinder > 0 ? "minus" : "plus",
  };
}

export function sphericalEquivalent(input: RefractionEye): number {
  if (!finite(input.sphere) || !finite(input.cylinder))
    throw DomainError.validation(
      "Sphere and cylinder required for spherical equivalent",
    );
  return round(input.sphere + input.cylinder / 2);
}

export function validateStructuredFindings(
  value: unknown,
): StructuredEyeFindings | undefined {
  if (value === undefined || value === null) return undefined;
  check(object(value), "structured_findings must be an object");
  const v = value as StructuredEyeFindings;
  for (const key of [
    "history",
    "examination",
    "diagnosis",
    "tonometry",
    "contactLens",
    "lowVision",
    "dispensing",
  ] as const) {
    if (v[key] !== undefined) check(object(v[key]), `${key} must be an object`);
  }
  if (v.acuity !== undefined) {
    check(Array.isArray(v.acuity), "acuity must be an array");
    v.acuity = v.acuity.map(normalizeAcuity);
  }
  if (v.refraction !== undefined) {
    check(Array.isArray(v.refraction), "refraction must be an array");
    for (const measurement of v.refraction) {
      check(
        object(measurement) && refractionMethods.includes(measurement.method),
        "Invalid refraction method",
      );
      check(object(measurement.eyes), "Refraction eyes must be an object");
      for (const [eye, data] of Object.entries(measurement.eyes)) {
        check(eyes.includes(eye) && object(data), "Invalid refraction eye");
        for (const field of [
          "sphere",
          "cylinder",
          "addition",
          "prism",
        ] as const)
          if (data[field] !== undefined)
            check(finite(data[field]), `${field} must be finite`);
        if (data.axis !== undefined)
          check(
            Number.isInteger(data.axis) && data.axis >= 1 && data.axis <= 180,
            "Axis must be 1–180",
          );
        if (data.cylinderNotation !== undefined)
          check(
            ["plus", "minus"].includes(data.cylinderNotation),
            "Invalid cylinder notation",
          );
        if (
          data.cylinderNotation &&
          finite(data.cylinder) &&
          data.cylinder !== 0
        )
          check(
            data.cylinder > 0
              ? data.cylinderNotation === "plus"
              : data.cylinderNotation === "minus",
            "Cylinder sign and notation disagree",
          );
        if (data.prism !== undefined)
          check(data.prism >= 0, "Prism must be non-negative");
      }
    }
  }
  if (v.dispensing)
    for (const [key, val] of Object.entries(v.dispensing))
      if (typeof val === "number")
        check(
          finite(val) && val >= 0,
          `${key} must be a non-negative finite number`,
        );
  return v;
}
