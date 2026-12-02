/**
 * BEYU OS — HEALTH_OS Quality, Standards & Accreditation dashboard contract.
 *
 * EXACTLY SEVEN separate assurance metrics (PART 57). They are structurally
 * incapable of being summed, averaged or blended by this module: there is no
 * combined figure, anywhere, by design. Every value starts as NOT_ASSESSED /
 * UNVERIFIED and can only move on real, recorded evidence.
 */
import { refuseCombinedScore } from "./guards";

export const HEALTH_OS_QUALITY_METRICS = [
  { code: "QS-LEGAL-COMPLIANCE", label: "Legal compliance", sourceClasses: ["STATUTORY_LAW", "REGULATORY_REQUIREMENT", "TREATY_OBLIGATION"], unit: "PERCENT", ownerRole: "CHIEF_RISK_COMPLIANCE" },
  { code: "QS-ISO-IMPLEMENTATION", label: "ISO implementation", sourceClasses: ["ISO_STANDARD"], unit: "PERCENT", ownerRole: "QUALITY_MANAGER" },
  { code: "QS-ISO-CERTIFICATION", label: "ISO certification", sourceClasses: ["ISO_STANDARD"], unit: "COUNT", ownerRole: "QUALITY_MANAGER" },
  { code: "QS-NABH-READINESS", label: "NABH accreditation readiness", sourceClasses: ["NABH_ACCREDITATION"], unit: "PERCENT", ownerRole: "HEALTH_OS_QUALITY_LEAD" },
  { code: "QS-NABH-STATUS", label: "NABH accreditation status", sourceClasses: ["NABH_ACCREDITATION"], unit: "COUNT", ownerRole: "HEALTH_OS_QUALITY_LEAD" },
  { code: "QS-WHO-ADOPTION", label: "WHO guidance adoption", sourceClasses: ["WHO_NORMATIVE_GUIDANCE"], unit: "PERCENT", ownerRole: "CLINICAL_GOVERNANCE_COMMITTEE" },
  { code: "QS-INTERNAL-POLICY", label: "Internal BEYU policy compliance", sourceClasses: ["INTERNAL_BEYU_POLICY"], unit: "PERCENT", ownerRole: "CHIEF_RISK_COMPLIANCE" },
] as const;

export type HealthOsQualityMetricCode = (typeof HEALTH_OS_QUALITY_METRICS)[number]["code"];

export interface QualityMetricView {
  readonly code: HealthOsQualityMetricCode;
  readonly label: string;
  /** No value exists until a real assessment does. NOT_ASSESSED is the honest default. */
  readonly value: null;
  readonly state: "NOT_ASSESSED";
  readonly unit: "PERCENT" | "COUNT";
  readonly ownerRole: string;
  readonly note: string;
}

/**
 * The dashboard's only sanctioned render path. It ALWAYS returns seven
 * separate, explicitly-unassessed metrics — never a fake zero, never a
 * fabricated percentage, never a combined score.
 */
export function qualityMetricsUnassessed(): QualityMetricView[] {
  return HEALTH_OS_QUALITY_METRICS.map((m) => ({
    code: m.code,
    label: m.label,
    value: null,
    state: "NOT_ASSESSED",
    unit: m.unit,
    ownerRole: m.ownerRole,
    note: "No assessment recorded yet. This metric moves only on real evidence; absence of evidence is not evidence of compliance.",
  }));
}

/** There is no combined score. Any caller asking for one is refused. */
export function noCombinedQualityScore() {
  return refuseCombinedScore([]);
}
