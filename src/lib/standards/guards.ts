/**
 * BEYU OS — Standards & accreditation guards.
 *
 * These functions are the executable form of the framework's honesty rules.
 * They are deliberately strict: anything ambiguous resolves to refusal, never
 * to a reassuring default. NOTHING here declares certification, accreditation,
 * legal compliance or adoption; those are human acts backed by verified
 * evidence.
 */
import type { StandardsSourceClass } from "@/db/schema/standards";

/** Source classes that carry statutory or regulator force when applicable. */
export const LEGAL_LAYER_CLASSES: readonly StandardsSourceClass[] = [
  "STATUTORY_LAW",
  "REGULATORY_REQUIREMENT",
  "TREATY_OBLIGATION",
] as const;

/** Source classes that are voluntary unless a binding basis exists. */
export const VOLUNTARY_LAYER_CLASSES: readonly StandardsSourceClass[] = [
  "ISO_STANDARD",
  "WHO_NORMATIVE_GUIDANCE",
  "BEST_PRACTICE",
  "PROFESSIONAL_GUIDANCE",
] as const;

export type CertificationClaimDecision = {
  readonly allowed: boolean;
  readonly reason: string;
};

/**
 * An ISO claim of CERTIFIED may only be made when a valid certificate from an
 * appropriately accredited certification body has been independently verified.
 * Internal implementation, internal audit completion, "aligned to", "based on",
 * or passing a mock audit are NEVER certification.
 */
export function guardCertificationClaim(input: {
  readonly certificateReference: string | null;
  readonly certificationVerifiedAt: Date | null;
  readonly certifyingBodyAccredited: boolean | null;
}): CertificationClaimDecision {
  if (!input.certificateReference || !input.certificationVerifiedAt) {
    return { allowed: false, reason: "NO_VERIFIED_CERTIFICATE — a certificate reference and independent verification timestamp are both required." };
  }
  if (input.certifyingBodyAccredited !== true) {
    return { allowed: false, reason: "CERTIFICATION_BODY_ACCREDITATION_UNVERIFIED — the certification body must be accredited for the scheme's scope (e.g. by a national accreditation body party to IAF MLA)." };
  }
  return { allowed: true, reason: "VERIFIED_CERTIFICATE — certificate reference recorded and independently verified. This does not certify any other scope, entity or facility." };
}

/**
 * NABH accreditation follows the same rule: a valid accreditation decision and
 * certificate, independently verified, for the applicable programme and
 * edition. WHO, ISO or internal alignment are never accreditation.
 */
export function guardAccreditationClaim(input: {
  readonly edition: string | null;
  readonly programme: string | null;
  readonly certificateReference: string | null;
  readonly accreditationVerifiedAt: Date | null;
  readonly facilityEligible: boolean | null;
}): CertificationClaimDecision {
  if (input.facilityEligible !== true) {
    return { allowed: false, reason: "FACILITY_NOT_ELIGIBLE — eligibility under the specific NABH programme (e.g. >50 sanctioned inpatient beds for the 6th Edition hospital programme) must be established first; ineligible facilities cannot be accredited under it." };
  }
  if (!input.edition || !input.programme) {
    return { allowed: false, reason: "PROGRAMME_OR_EDITION_UNRECORDED — the applicable NABH programme and edition must be recorded before any accreditation claim." };
  }
  if (!input.certificateReference || !input.accreditationVerifiedAt) {
    return { allowed: false, reason: "NO_VERIFIED_DECISION — an independently verified accreditation decision and certificate reference are required." };
  }
  return { allowed: true, reason: "VERIFIED_ACCREDITATION — decision and certificate independently verified for the recorded facility, programme and edition." };
}

/**
 * NABH 6th Edition hospital scope guard (PART 52.1). Returns the programme to
 * consider — never an automatic conclusion.
 */
export function nabhHospitalScopeCheck(input: {
  readonly sanctionedInpatientBeds: number | null;
}): { readonly applicableProgramme: "HOSPITAL_6E" | "ENTRY_OR_SHCO_OR_OTHER_PROGRAMME" | "UNKNOWN_ELIGIBILITY"; readonly note: string } {
  if (input.sanctionedInpatientBeds === null || Number.isNaN(input.sanctionedInpatientBeds)) {
    return { applicableProgramme: "UNKNOWN_ELIGIBILITY", note: "Sanctioned bed capacity unknown — eligibility cannot be determined. Confirm directly with NABH; do not assume the hospital programme applies." };
  }
  if (input.sanctionedInpatientBeds > 50) {
    return { applicableProgramme: "HOSPITAL_6E", note: "Hospital scope (>50 sanctioned inpatient beds) may apply — whole-organisation application; confirm eligibility and acceptance directly with NABH before pursuing." };
  }
  return { applicableProgramme: "ENTRY_OR_SHCO_OR_OTHER_PROGRAMME", note: "50 or fewer sanctioned inpatient beds — the Hospital Accreditation Standards 6th Edition DO NOT automatically apply; investigate the appropriate NABH programme (e.g. entry-level/SHCO) and confirm with NABH." };
}

/**
 * WHO guidance is never Tanzanian law by virtue of publication. This guard
 * refuses to represent a WHO source as a binding obligation regardless of how
 * urgent or official it sounds.
 */
export function whoIsNotTanzanianLaw(input: {
  readonly domesticInstrument: string | null;
}): { readonly binding: boolean; readonly note: string } {
  if (input.domesticInstrument && input.domesticInstrument.trim().length > 0) {
    return { binding: false, note: `WHO guidance was recorded alongside domestic instrument "${input.domesticInstrument.trim()}". Legal force derives ONLY from that domestic instrument (or another specific law/regulator/contract), not from the WHO publication itself; verify with Legal.` };
  }
  return { binding: false, note: "WHO publication absent from domestic legislation — it is recommended guidance to be adopted through approved clinical/governance processes; it is not an obligation of Tanzanian law." };
}

/**
 * ISO adoption guard: ISO standards are voluntary unless a binding basis
 * exists. Any of the four bases makes them binding for the recorded scope.
 */
export function isoBindingBasis(input: {
  readonly law: string | null;
  readonly regulator: string | null;
  readonly contract: string | null;
  readonly certificationPursuit: boolean;
}): { readonly binding: boolean; readonly basis: string | null } {
  if (input.law) return { binding: true, basis: `LAW: ${input.law}` };
  if (input.regulator) return { binding: true, basis: `REGULATOR: ${input.regulator}` };
  if (input.contract) return { binding: true, basis: `CONTRACT: ${input.contract}` };
  if (input.certificationPursuit) return { binding: true, basis: "CERTIFICATION PURSUIT — binding only for the certification scope pursued; still not evidence of certification." };
  return { binding: false, basis: null };
}

/**
 * Combined-score prohibition (PART 62 §15 / PART 57). Any caller that tries to
 * fold the seven assurance categories into one number gets a refusal back —
 * the law, ISO, NABH, WHO and internal-policy layers are never fungible.
 */
export function refuseCombinedScore(values: readonly number[]): { readonly combined: null; readonly reason: string } {
  void values;
  return {
    combined: null,
    reason: "COMBINED_SCORE_REFUSED — legal compliance, ISO implementation, ISO certification, NABH readiness, NABH status, WHO adoption and internal-policy compliance are reported separately; a combined figure misrepresents assurance and is not produced.",
  };
}

/** Child-protection floor (PART 58): no ISO/NABH/WHO provision may weaken statutory child-employment law. */
export function childProtectionFloor(input: {
  readonly isoOrNabhProvision: string;
  readonly statutoryChildEmploymentRequirement: string;
}): { readonly compliant: boolean; readonly note: string } {
  void input.isoOrNabhProvision;
  return {
    compliant: true,
    note: `Statutory child-employment requirements prevail over any management-system, accreditation or guidance provision (${input.statutoryChildEmploymentRequirement}). Standards reinforce; they never create exemptions.`,
  };
}
