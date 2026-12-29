import { DomainError } from "../../common/errors/domain.error";

export type MtuhaJurisdiction = "MAINLAND_TZ" | "ZANZIBAR" | "UNSPECIFIED";
export type MtuhaWorkflow =
  | "draft"
  | "generated"
  | "validated"
  | "under_review"
  | "approved"
  | "locked"
  | "exported"
  | "submitted"
  | "acknowledged"
  | "amended";
export const MTUHA_TRANSITIONS: Record<MtuhaWorkflow, MtuhaWorkflow[]> = {
  draft: ["generated"],
  generated: ["validated"],
  validated: ["under_review"],
  under_review: ["approved"],
  approved: ["locked", "amended"],
  locked: ["exported", "submitted", "amended"],
  exported: ["submitted", "amended"],
  submitted: ["acknowledged", "amended"],
  acknowledged: ["amended"],
  amended: [],
};
export const INTERNAL_MTUHA_INDICATORS = [
  {
    id: "beyu.opd.encounters",
    definition:
      "Completed ambulatory/emergency encounters; count encounters, not unique patients.",
    unit: "encounter",
    source: "health.encounters",
  },
  {
    id: "beyu.opd.unique_patients",
    definition:
      "Distinct patients among completed ambulatory/emergency encounters in period.",
    unit: "patient",
    source: "health.encounters + health.patients",
  },
  {
    id: "beyu.pharmacy.dispense_events",
    definition:
      "Dispensed pharmacy events; quantity is separate and is not a patient count.",
    unit: "dispense event",
    source: "health.dispenses",
  },
  {
    id: "beyu.eye.examinations",
    definition:
      "Eye examination records; not unique patients or national eye-care indicators.",
    unit: "eye examination",
    source: "health.eye_exams",
  },
] as const;

export function validateMtuhaPeriod(start: string, end: string): void {
  const valid = (v: string) =>
    typeof v === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) &&
    new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
  if (!valid(start) || !valid(end))
    throw DomainError.validation(
      "Reporting dates must be valid ISO YYYY-MM-DD dates",
    );
  if (end <= start)
    throw DomainError.validation(
      "period_end must be after period_start (exclusive)",
    );
}
export function transitionMtuha(from: MtuhaWorkflow, to: MtuhaWorkflow): void {
  if (!MTUHA_TRANSITIONS[from]?.includes(to))
    throw DomainError.invalidState(
      `Cannot transition MTUHA report from ${from} to ${to}`,
    );
}
export function validateMtuhaJurisdiction(value: unknown): MtuhaJurisdiction {
  if (value === undefined || value === null || value === "")
    return "UNSPECIFIED";
  if (!["MAINLAND_TZ", "ZANZIBAR", "UNSPECIFIED"].includes(String(value)))
    throw DomainError.validation(
      "Jurisdiction must be MAINLAND_TZ, ZANZIBAR or UNSPECIFIED",
    );
  return value as MtuhaJurisdiction;
}
export function ageGroup(
  dob: string | null,
  at: string,
): "UNDER_5" | "FIVE_PLUS" | "UNKNOWN" {
  if (!dob) return "UNKNOWN";
  const birth = new Date(`${dob.slice(0, 10)}T00:00:00Z`);
  const day = new Date(`${at.slice(0, 10)}T00:00:00Z`);
  if (
    Number.isNaN(birth.getTime()) ||
    Number.isNaN(day.getTime()) ||
    birth > day
  )
    return "UNKNOWN";
  let age = day.getUTCFullYear() - birth.getUTCFullYear();
  if (
    day.getUTCMonth() < birth.getUTCMonth() ||
    (day.getUTCMonth() === birth.getUTCMonth() &&
      day.getUTCDate() < birth.getUTCDate())
  )
    age--;
  return age < 5 ? "UNDER_5" : "FIVE_PLUS";
}
export function validateMtuhaCounts(input: unknown): string[] {
  const errors: string[] = [];
  if (!input || typeof input !== "object") return ["MISSING_SOURCE_DATA"];
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (value === null || value === undefined) errors.push(`MISSING:${key}`);
    else if (
      typeof value === "number" &&
      (!Number.isFinite(value) || value < 0)
    )
      errors.push(`INVALID:${key}`);
    else if (
      typeof value === "string" &&
      value.trim() !== "" &&
      /^-?\d+(\.\d+)?$/.test(value) &&
      Number(value) < 0
    )
      errors.push(`INVALID:${key}`);
  }
  return errors;
}
