// ─────────────────────────────────────────────────────────────────────────────
// BEYU NABH ACCREDITATION — HONEST BASELINE
//
// NABH = National Accreditation Board for Hospitals & Healthcare Providers,
// administered by the Quality Council of India. It is NOT:
//   • a Tanzanian government regulator;
//   • a substitute for Tanzania facility licensing or professional registration;
//   • a substitute for applicable Mainland or Zanzibar law;
//   • an automatic requirement for every BEYU health facility;
//   • proof of clinical quality merely because BEYU uses a checklist.
//
// NABH Hospital Accreditation Standards, 6th Edition (January 2025) — effective
// 2025-01-01, the ONLY framework for new hospital applications — scope:
//   operating healthcare organisations with MORE THAN 50 sanctioned inpatient
//   beds; applies to the WHOLE organisation. Smaller or specialised providers
//   must be assessed under the appropriate NABH programme or found not
//   applicable. Eligibility and acceptance MUST be confirmed with NABH.
//
// VERIFIED AGGREGATE (official 6th Edition PDF read on 2026-12-02 via the
// canonical portal.nabh.co URL; objective-element TEXT is copyrighted and is
// not reproduced — OE rows must be imported through the governed import
// path; summary facts below are confirmed against that PDF today):
//   10 chapters · 100 standards · 639 objective elements
//   (105 Core, 457 Commitment, 60 Achievement, 17 Excellence; 5th ed had 651)
//
// HONESTY RULES ENFORCED HERE:
//   • No objective element detail is reproduced (official text is copyrighted);
//     per-OE rows must be IMPORTED from the official document, never invented.
//   • Every status starts NOT_ASSESSED. Nothing here claims Met/Certified.
//   • ACCREDITED may only be set from an independently verified NABH
//     accreditation decision + current certificate (verified_by / verified_at).
// ─────────────────────────────────────────────────────────────────────────────

export type NabhStatus = "NOT_ASSESSED" | "NOT_APPLICABLE" | "IN_PROGRESS" | "READY_FOR_EXTERNAL_REVIEW" | "VERIFIED";
export type OEType = "Core" | "Commitment" | "Achievement" | "Excellence";

export const NABH_VERIFIED_FACTS = {
  edition: "6th Edition (January 2025)",
  effectiveDate: "2025-01-01",
  issuingBody: "National Accreditation Board for Hospitals & Healthcare Providers (NABH), under the Quality Council of India",
  hospitalScopeBedThreshold: 50, // applies when MORE THAN 50 sanctioned inpatient beds
  wholeOrganisation: true,
  chapters: 10,
  standards: 100,
  objectiveElements: 639,
  core: 105,
  commitment: 457,
  achievement: 60,
  excellence: 17,
  previousEdition: "5th Edition (651 objective elements, 102 Core) — closed to new applicants",
  sourceUrl:
    "https://portal.nabh.co/images/Standards/NABH%20Hospital%20Accreditation%20Standard%206th%20Edition%20January%202025.pdf",
  accessDate: "2026-12-02",
} as const;

export interface NabhChapter {
  code: string;          // "AAC"
  title: string;
  fullTitle: string;
  description: string;
  color: string;
  icon: string;
  /** No fabricated objective elements. Populated only by governed import of the official document. */
  standards: NabhStandard[];
}

export interface NabhStandard {
  code: string;          // e.g. "AAC.1"
  title: string;
  elements: ObjectiveElement[];
}

export interface ObjectiveElement {
  code: string;          // official objective-element identifier as published
  text: string;
  type: OEType;
  status: NabhStatus;
  beyuImplementation: string;
  modules?: string[];
  evidence?: string;
}

/* ═══════════════════════════════════════════════════════════════════════════
   NABH HOSPITAL STANDARDS — 6TH EDITION
   Published chapter structure only. Objective elements are deliberately NOT
   reproduced; they must be imported from the official document before any
   assessment claim is possible.
   ═══════════════════════════════════════════════════════════════════════════ */

export const NABH_HOSPITAL: NabhChapter[] = [
  { code: "AAC", title: "AAC", fullTitle: "Access, Assessment and Continuity of Care",
    description: "Patient access, assessment, referral and continuity", color: "#1E3A8A", icon: "users", standards: [] },
  { code: "COP", title: "COP", fullTitle: "Care of Patients",
    description: "Clinical care and treatment processes", color: "#0d9488", icon: "heart", standards: [] },
  { code: "MOM", title: "MOM", fullTitle: "Management of Medication",
    description: "Medication management and medication safety", color: "#7c3aed", icon: "pill", standards: [] },
  { code: "PRE", title: "PRE", fullTitle: "Patient Rights and Education",
    description: "Rights, consent, education and patient participation", color: "#0891b2", icon: "shield", standards: [] },
  { code: "IPC", title: "IPC", fullTitle: "Infection Prevention and Control",
    description: "Infection prevention, surveillance and control", color: "#dc2626", icon: "shield", standards: [] },
  { code: "PSQ", title: "PSQ", fullTitle: "Patient Safety and Quality Improvement",
    description: "Safety systems, reporting and improvement", color: "#b45309", icon: "star", standards: [] },
  { code: "ROM", title: "ROM", fullTitle: "Responsibilities of Management",
    description: "Governance, leadership and management accountability", color: "#475569", icon: "scale", standards: [] },
  { code: "FMS", title: "FMS", fullTitle: "Facility Management and Safety",
    description: "Physical facilities, safety and emergency readiness", color: "#0f766e", icon: "building", standards: [] },
  { code: "HRM", title: "HRM", fullTitle: "Human Resource Management",
    description: "Workforce qualifications, staffing and competency", color: "#1D4ED8", icon: "users", standards: [] },
  { code: "IMS", title: "IMS", fullTitle: "Information Management System",
    description: "Information, records, privacy and management information", color: "#4338CA", icon: "database", standards: [] },
];

/* ═══════════════════════════════════════════════════════════════════════════
   NABH PROGRAMMES BEYOND THE HOSPITAL 6TH EDITION
   Candidates to investigate per facility — NOT declarations of eligibility,
   NOT validated edition numbers, NOT claims of current availability.
   Confirm every programme, edition and eligibility rule directly with NABH.
   ═══════════════════════════════════════════════════════════════════════════ */

export interface NabhProgrammeCandidate {
  code: string;
  title: string;
  fullTitle: string;
  description: string;
  color: string;
  icon: string;
  applicableTo: string;
  status: NabhStatus;
  note: string;
}

export const NABH_SPECIALTY: NabhProgrammeCandidate[] = [
  { code: "HOSP-6E", title: "HOSPITAL", fullTitle: "Hospital Accreditation — 6th Edition",
    description: "Whole-organisation hospital accreditation; >50 sanctioned inpatient beds",
    color: "#1E3A8A", icon: "building", applicableTo: "Operating hospitals with more than 50 sanctioned inpatient beds",
    status: "NOT_ASSESSED", note: "Eligibility depends on sanctioned bed count per facility; confirm with NABH." },
  { code: "ENTRY", title: "ENTRY-LEVEL", fullTitle: "Entry-Level Certification (hospitals)",
    description: "Foundational NABH certification tier for hospitals building toward full accreditation",
    color: "#0d9488", icon: "check", applicableTo: "Hospitals preparing for full accreditation",
    status: "NOT_ASSESSED", note: "Confirm current tier name, edition and eligibility with NABH." },
  { code: "SHCO", title: "SHCO", fullTitle: "Small Healthcare Organizations",
    description: "Standards tier for small facilities and clinics at or below the hospital threshold",
    color: "#0891b2", icon: "building", applicableTo: "Clinics, nursing homes and day-care below the hospital-programme threshold",
    status: "NOT_ASSESSED", note: "Applicability for BEYU outpatient/clinic operations — confirm programme and edition with NABH." },
  { code: "LAB", title: "LABORATORY", fullTitle: "Medical Laboratory Accreditation",
    description: "NABH medical laboratory accreditation — evaluate alongside ISO 15189:2022",
    color: "#0d9488", icon: "lab", applicableTo: "Medical laboratories (if operated)",
    status: "NOT_ASSESSED", note: "Only applicable if BEYU operates a medical laboratory; confirm with NABH and the ISO 15189 pathway." },
  { code: "DENTAL", title: "DENTAL", fullTitle: "Dental Healthcare Service Providers",
    description: "Standards for dental facilities", color: "#0891b2", icon: "heart", applicableTo: "Dental clinics and hospital dental units (if operated)",
    status: "NOT_ASSESSED", note: "Confirm programme availability and edition with NABH." },
  { code: "DIALYSIS", title: "DIALYSIS", fullTitle: "Dialysis Service Providers",
    description: "Standards for dialysis services", color: "#be123c", icon: "heart", applicableTo: "Dialysis centres (if operated)",
    status: "NOT_ASSESSED", note: "Confirm programme availability and edition with NABH." },
  { code: "BLOOD", title: "BLOOD BANK", fullTitle: "Blood Banks and Transfusion Services",
    description: "Standards for blood banks and transfusion services", color: "#dc2626", icon: "heart", applicableTo: "Blood banks (if operated)",
    status: "NOT_ASSESSED", note: "Confirm programme availability and edition with NABH." },
  { code: "IMAGING", title: "IMAGING", fullTitle: "Medical Imaging Services",
    description: "Standards for diagnostic imaging providers", color: "#7c3aed", icon: "monitor", applicableTo: "Imaging departments and centres (if operated)",
    status: "NOT_ASSESSED", note: "Confirm programme availability and edition with NABH." },
  { code: "PHARMACY", title: "PHARMACY", fullTitle: "Pharmacy / Medical Store",
    description: "Standards relevant to pharmacy operations", color: "#557345", icon: "pill", applicableTo: "Pharmacies (if operated)",
    status: "NOT_ASSESSED", note: "Confirm programme availability and edition with NABH." },
  { code: "WELLNESS", title: "WELLNESS", fullTitle: "Wellness Centres",
    description: "Standards for preventive/wellness facilities", color: "#0891b2", icon: "bulb", applicableTo: "Wellness facilities (if operated)",
    status: "NOT_ASSESSED", note: "Confirm programme availability and edition with NABH." },
];

/* ═══════════════════════════════════════════════════════════════════════════
   KPIs — honest aggregates. NOTHING is claimed as met. Domain indicator
   values (hand hygiene, falls, CLABSI…) are collected per THE NABH 6TH
   EDITION PSQ.3 KEY INDICATORS (32 indicators in four groups) only after a
   facility adopts the framework; they cannot be created retrospectively.
   ═══════════════════════════════════════════════════════════════════════════ */

export const NABH_KPIS = {
  chapters: NABH_VERIFIED_FACTS.chapters,
  standards: NABH_VERIFIED_FACTS.standards,
  objectiveElements: NABH_VERIFIED_FACTS.objectiveElements,
  coreElements: NABH_VERIFIED_FACTS.core,
  edition: NABH_VERIFIED_FACTS.edition,
  effectiveDate: NABH_VERIFIED_FACTS.effectiveDate,
  /** Assessments performed so far. Zero until a real one happens. */
  assessedElements: 0,
  met: 0,
  partial: 0,
  notMet: 0,
  coreMet: 0,
  /** null = no data; the UI renders "NOT ASSESSED", never a fake 0%. */
  overallPct: null as number | null,
  corePct: null as number | null,
  accreditedFacilities: 0,
  status: "NOT_ASSESSED" as NabhStatus,
  indicatorGroups: ["Clinical (PSQ.3a)", "Infection control (PSQ.3b)", "Managerial (PSQ.3c)", "Patient safety (PSQ.3d)"],
  /** Populated only after real collection begins. */
  liveIndicators: [] as Array<{ name: string; value: string; target: string; period: string }>,
} as const;

/** PART 52.5 — the accreditation lifecycle, shown explicitly. */
export const NABH_LIFECYCLE = [
  "ELIGIBILITY_ASSESSMENT",
  "GAP_ASSESSMENT",
  "IMPLEMENTATION",
  "INTERNAL_AUDIT",
  "CORRECTIVE_ACTION",
  "MANAGEMENT_REVIEW",
  "APPLICATION",
  "EXTERNAL_ASSESSMENT",
  "ACCREDITATION_DECISION",
  "SURVEILLANCE",
  "RENEWAL_OR_RECERTIFICATION",
] as const;
export type NabhLifecycleStage = (typeof NABH_LIFECYCLE)[number];
