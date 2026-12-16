/**
 * BEYU OS — Standards, Accreditation & WHO Guidance register (migration 0087).
 *
 * FOUR DISTINCT layers, one integrated auditable framework. This module never
 * collapses them:
 *
 *   1. LEGAL — STATUTORY_LAW / REGULATORY_REQUIREMENT / TREATY_OBLIGATION /
 *      CONTRACTUAL_REQUIREMENT / INTERNAL_BEYU_POLICY / PROFESSIONAL_GUIDANCE /
 *      BEST_PRACTICE.
 *   2. ISO — ISO_STANDARD. Voluntary unless adopted, contractually required,
 *      pursued for certification, or made binding by a specific law, regulator
 *      or contract. Internal implementation NEVER equals certification.
 *   3. NABH — NABH_ACCREDITATION. India's NABH under the Quality Council of
 *      India; NOT Tanzanian law, licensing or registration. Hospital
 *      Accreditation Standards 6th Edition (effective 2025-01-01) cover
 *      operating healthcare organisations with > 50 sanctioned inpatient beds,
 *      whole-organisation. Eligibility is assessed per facility.
 *   4. WHO — WHO_NORMATIVE_GUIDANCE. Guidance unless a domestic instrument
 *      gives it legal force; adoption is a separate, governed act.
 *
 * `standards_catalogue` is a global, version-aware reference table of official
 * METADATA ONLY (no ISO text — ISO standards are copyrighted). It carries an
 * explicit verification_status so an unverified edition can never read as
 * confirmed. The three tenant-scoped tables reuse the master compliance
 * architecture: records may attach to a legal-layer `compliance_obligations`
 * row (`obligation_id`), to a `controls` row, to a `metric_definitions` row
 * (performance indicator) and to a `legal_entities` row.
 *
 * Certification/accreditation honesty is enforced at the database boundary:
 *   * CERTIFICATE_VERIFIED / ACCREDITATION_VERIFIED require
 *     certificate_reference AND certification_verified_at.
 *   * implementation_status = 'CERTIFIED' requires a VERIFIED certificate
 *     status. INTERNAL_ALIGNMENT_ONLY can never read as certification.
 *   * standards_change_monitor.requires_human_review is forced TRUE:
 *     NOELIA/HIVE detects and recommends; a human closes.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { complianceObligations, controls } from "./assurance";
import { legalEntities, tenants } from "./core";
import { users } from "./identity";
import { metricDefinitions } from "./platform";

/** Source classes — the closed vocabulary for every standards record. */
export const STANDARDS_SOURCE_CLASSES = [
  "STATUTORY_LAW",
  "REGULATORY_REQUIREMENT",
  "TREATY_OBLIGATION",
  "ISO_STANDARD",
  "NABH_ACCREDITATION",
  "WHO_NORMATIVE_GUIDANCE",
  "CONTRACTUAL_REQUIREMENT",
  "INTERNAL_BEYU_POLICY",
  "PROFESSIONAL_GUIDANCE",
  "BEST_PRACTICE",
  // BIEG-FMT (migration 0089): financial-reporting and governance-framework
  // classes for the international standards register.
  "IFRS_ACCOUNTING_STANDARD",
  "IFRS_SME_STANDARD",
  "PRINCIPLES_FRAMEWORK",
  "GOVERNANCE_PRINCIPLES",
  // X10THINK healthcare digital-health register (migration 0106): health
  // interoperability artefacts (HL7 FHIR, DICOM, WHO ICD) — metadata taxonomy
  // only, never law.
  "HEALTH_INTEROPERABILITY_STANDARD",
] as const;
export type StandardsSourceClass = (typeof STANDARDS_SOURCE_CLASSES)[number];

/** Legal-force classification — every record must carry exactly one. */
export const LEGAL_FORCE_CLASSIFICATIONS = [
  "LEGALLY_MANDATORY",
  "REGULATOR_MANDATED",
  "ACCREDITATION_REQUIRED",
  "CERTIFICATION_REQUIRED",
  "CONTRACTUALLY_REQUIRED",
  "INTERNALLY_ADOPTED",
  "RECOMMENDED_GUIDANCE",
  "VOLUNTARY_IMPROVEMENT",
] as const;
export type LegalForceClassification = (typeof LEGAL_FORCE_CLASSIFICATIONS)[number];

/** ISO implementation statuses (PART 51.4) — certification is a distinct state. */
export const ISO_IMPLEMENTATION_STATUSES = [
  "NOT_ASSESSED",
  "APPLICABLE_NOT_ADOPTED",
  "ADOPTED_NOT_IMPLEMENTED",
  "IMPLEMENTATION_IN_PROGRESS",
  "INTERNAL_AUDIT_PENDING",
  "READY_FOR_EXTERNAL_ASSESSMENT",
  "CERTIFIED",
  "CERTIFICATION_SUSPENDED",
  "CERTIFICATION_EXPIRED",
  "SUPERSEDED",
  "NOT_APPLICABLE",
] as const;
export type IsoImplementationStatus = (typeof ISO_IMPLEMENTATION_STATUSES)[number];

/**
 * Certification / accreditation status. Only CERTIFICATE_VERIFIED (ISO) and
 * ACCREDITATION_VERIFIED (NABH) may present as certified/accredited, and both
 * require certificate_reference + certification_verified_at (DB-enforced).
 */
export const CERTIFICATION_ACCREDITATION_STATUSES = [
  "NOT_CERTIFIED",
  "NOT_ACCREDITED",
  "NOT_APPLICABLE",
  "INTERNAL_ALIGNMENT_ONLY",
  "CERTIFICATE_VERIFIED",
  "ACCREDITATION_VERIFIED",
  "CERTIFICATION_SUSPENDED",
  "CERTIFICATION_EXPIRED",
  "ACCREDITATION_SUSPENDED",
  "ACCREDITATION_EXPIRED",
] as const;
export type CertificationAccreditationStatus = (typeof CERTIFICATION_ACCREDITATION_STATUSES)[number];

/** NABH accreditation lifecycle (PART 52.5). Forward-only per facility. */
export const NABH_LIFECYCLE_STAGES = [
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
export type NabhLifecycleStage = (typeof NABH_LIFECYCLE_STAGES)[number];

/** Global reference catalogue of official standards metadata (read-only runtime). */
export const standardsCatalogue = pgTable("standards_catalogue", {
  code: text("code").primaryKey(),
  sourceClass: text("source_class").notNull(),
  issuingOrganisation: text("issuing_organisation").notNull(),
  officialTitle: text("official_title").notNull(),
  currentEdition: text("current_edition"),
  amendmentReference: text("amendment_reference"),
  publicationDate: date("publication_date"),
  transitionDeadline: date("transition_deadline"),
  catalogueStatus: text("catalogue_status").notNull().default("PUBLISHED"),
  certifiable: boolean("certifiable").notNull().default(false),
  applicability: text("applicability").notNull().default("ENTERPRISE"),
  verificationStatus: text("verification_status").notNull().default("NOT_VERIFIED"),
  verifiedAt: date("verified_at"),
  verificationNotes: text("verification_notes").notNull(),
  sourceUrl: text("source_url").notNull(),
  sourceAccessDate: date("source_access_date").notNull(),
  notes: text("notes"),
  // BIEG-FMT (migration 0089): effective window, jurisdiction scope and
  // supersession metadata for the international register.
  effectiveFrom: date("effective_from"),
  effectiveTo: date("effective_to"),
  jurisdictionScope: text("jurisdiction_scope").notNull().default("GLOBAL"),
  supersededEdition: text("superseded_edition"),
});

/** Standards-specific obligation record (tenant-scoped; PART 55). */
export const complianceStandardsRecords = pgTable(
  "compliance_standards_records",
  {
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    standardsRecordId: text("standards_record_id").primaryKey(),
    sourceClass: text("source_class").notNull(),
    issuingOrganisation: text("issuing_organisation").notNull(),
    standardOrFrameworkCode: text("standard_or_framework_code").notNull(),
    officialTitle: text("official_title").notNull(),
    edition: text("edition"),
    publicationDate: date("publication_date"),
    effectiveDate: date("effective_date"),
    amendmentReference: text("amendment_reference"),
    withdrawalOrReplacementStatus: text("withdrawal_or_replacement_status").notNull().default("UNKNOWN"),
    requirementReference: text("requirement_reference"),
    requirementDescription: text("requirement_description"),
    legalForceClassification: text("legal_force_classification").notNull(),
    adoptionBasis: text("adoption_basis").notNull().default("NOT_ADOPTED"),
    countryCode: text("country_code").notNull().default("TZ"),
    jurisdictionCode: text("jurisdiction_code"),
    legalEntityId: text("legal_entity_id").references(() => legalEntities.id),
    facilityId: text("facility_id"),
    sectorCode: text("sector_code"),
    businessActivityId: text("business_activity_id"),
    applicabilityStatus: text("applicability_status").notNull().default("PENDING_REVIEW"),
    implementationStatus: text("implementation_status").notNull().default("NOT_ASSESSED"),
    responsibleDepartment: text("responsible_department"),
    responsibleOfficerId: text("responsible_officer_id").references(() => users.id),
    approverId: text("approver_id").references(() => users.id),
    controlId: text("control_id").references(() => controls.id),
    evidenceReference: text("evidence_reference"),
    performanceIndicatorId: text("performance_indicator_id").references(() => metricDefinitions.code),
    auditFrequency: text("audit_frequency"),
    lastAssessedAt: timestamp("last_assessed_at", { withTimezone: true }),
    nextReviewAt: date("next_review_at"),
    certificationOrAccreditationStatus: text("certification_or_accreditation_status")
      .notNull()
      .default("NOT_CERTIFIED"),
    certificateReference: text("certificate_reference"),
    certificateValidUntil: date("certificate_valid_until"),
    certificationVerifiedAt: timestamp("certification_verified_at", { withTimezone: true }),
    correctiveActionReference: text("corrective_action_reference"),
    sourceUrl: text("source_url").notNull(),
    sourceAccessDate: date("source_access_date"),
    legalOrTechnicalReviewStatus: text("legal_or_technical_review_status").notNull().default("NOT_REVIEWED"),
    changeHistory: jsonb("change_history").$type<Array<Record<string, unknown>>>().notNull().default(sql`'[]'::jsonb`),
    obligationId: text("obligation_id").references(() => complianceObligations.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("compliance_standards_records_source_class_idx").on(t.sourceClass),
    index("compliance_standards_records_implementation_idx").on(t.implementationStatus),
    index("compliance_standards_records_next_review_idx").on(t.nextReviewAt),
  ],
);

/** Crosswalk (PART 54): legal baseline ↔ ISO ↔ NABH ↔ WHO ↔ BEYU policy ↔ control. */
export const standardsCrosswalk = pgTable(
  "standards_crosswalk",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    operationalDomain: text("operational_domain").notNull(),
    legalRequirement: text("legal_requirement").notNull(),
    isoMapping: text("iso_mapping"),
    nabhMapping: text("nabh_mapping"),
    whoMapping: text("who_mapping"),
    standardsRecordId: text("standards_record_id").references(() => complianceStandardsRecords.standardsRecordId),
    beyuPolicyReference: text("beyu_policy_reference"),
    controlId: text("control_id").references(() => controls.id),
    evidenceReference: text("evidence_reference"),
    performanceIndicatorId: text("performance_indicator_id").references(() => metricDefinitions.code),
    ownerRole: text("owner_role"),
    verificationStatus: text("verification_status").notNull().default("MAPPING_UNVERIFIED"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("standards_crosswalk_domain_idx").on(t.operationalDomain)],
);

/** Source-change monitoring (PART 59). Closure always requires a human. */
export const standardsChangeMonitor = pgTable(
  "standards_change_monitor",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    watchCode: text("watch_code").notNull(),
    sourceClass: text("source_class").notNull(),
    detectedAt: timestamp("detected_at", { withTimezone: true }).notNull().defaultNow(),
    detectionChannel: text("detection_channel").notNull().default("MANUAL"),
    changeType: text("change_type").notNull(),
    previousReference: text("previous_reference"),
    newReference: text("new_reference"),
    affectedEntities: text("affected_entities"),
    affectedControls: text("affected_controls"),
    transitionDeadline: date("transition_deadline"),
    status: text("status").notNull().default("DETECTED"),
    requiresHumanReview: boolean("requires_human_review").notNull().default(true),
    detectedBy: text("detected_by"),
    reviewedBy: text("reviewed_by"),
    reviewDecision: text("review_decision"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("standards_change_monitor_watch_idx").on(t.watchCode)],
);
