/**
 * BIEG-FMT international standards foundation (additive, migration 0089).
 *
 * The standards CATALOGUE (global official metadata, read-only for runtime)
 * stays in ./standards.ts; this module adds the tenant-scoped governance layer
 * the mandate requires:
 *
 *   entity_reporting_profiles  — per-entity reporting framework decisions
 *                                (full IFRS / IFRS for SMEs / local statutory),
 *                                effective-dated and approved. Eligibility for
 *                                IFRS for SMEs is a recorded decision.
 *   accounting_policy_register — versioned accounting-policy choices per topic
 *                                and standard reference, with approval,
 *                                transition requirements and supersession.
 *   standards_applicability    — the applicability engine: entity x framework
 *                                assessments with requirement classification,
 *                                evidence, reviewer/approver and review dates.
 *                                No standard is auto-assigned to every company.
 *   standards_control_mappings — the standards-to-controls traceability matrix
 *                                (objective, requirement, module, data element,
 *                                process, owner, evidence, testing, deficiency,
 *                                remediation, management approval).
 *
 * CHECK constraints that encode honesty rules (evidence required for an
 * APPLICABLE conclusion; approval required for ACTIVE policy state) live in
 * the migration SQL, matching the 0087-0088 precedent.
 */
import { sql } from "drizzle-orm";
import {
  date,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { legalEntities, tenants } from "./core";
import { standardsCatalogue } from "./standards";

/** Reporting frameworks an entity profile may select (closed vocabulary). */
export const REPORTING_FRAMEWORKS = [
  "FULL_IFRS",
  "IFRS_SME",
  "LOCAL_STATUTORY",
  "OTHER",
] as const;
export type ReportingFramework = (typeof REPORTING_FRAMEWORKS)[number];

/** Applicability requirement classifications (closed vocabulary). */
export const APPLICABILITY_REQUIREMENT_CLASSES = [
  "LEGALLY_MANDATORY",
  "REGULATORY_MANDATED",
  "CONTRACTUAL",
  "VOLUNTARY",
  "INTERNAL_BEYU_POLICY",
  "RECOMMENDED_PRACTICE",
] as const;
export type ApplicabilityRequirementClass =
  (typeof APPLICABILITY_REQUIREMENT_CLASSES)[number];

/** Per-entity reporting framework profile (approved, effective-dated). */
export const entityReportingProfiles = pgTable(
  "entity_reporting_profiles",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    legalEntityId: text("legal_entity_id")
      .notNull()
      .references(() => legalEntities.id),
    reportingFramework: text("reporting_framework").notNull(),
    eligibilityBasis: text("eligibility_basis"),
    justification: text("justification").notNull(),
    localStatutoryFramework: text("local_statutory_framework"),
    status: text("status").notNull().default("DRAFT"),
    approvedBy: text("approved_by"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("entity_reporting_profiles_uidx").on(
      t.legalEntityId,
      t.effectiveFrom,
    ),
    index("entity_reporting_profiles_tenant_idx").on(t.tenantId),
  ],
);

/** Versioned accounting policy choices (approval-gated, supersession-linked). */
export const accountingPolicyRegister = pgTable(
  "accounting_policy_register",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    policyCode: text("policy_code").notNull(),
    topic: text("topic").notNull(),
    standardCode: text("standard_code").references(() => standardsCatalogue.code),
    policyChoice: text("policy_choice").notNull(),
    appliesToEntities: jsonb("applies_to_entities")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    transitionRequirement: text("transition_requirement"),
    memorandumRef: text("memorandum_ref"),
    approvalReference: text("approval_reference"),
    approvedBy: text("approved_by"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    supersedesId: text("supersedes_id"),
    status: text("status").notNull().default("DRAFT"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("accounting_policy_register_code_ver_uidx").on(
      t.tenantId,
      t.policyCode,
      t.effectiveFrom,
    ),
    index("accounting_policy_register_standard_idx").on(t.standardCode),
  ],
);

/** Standards applicability engine rows (entity x framework decisions). */
export const standardsApplicability = pgTable(
  "standards_applicability",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    legalEntityId: text("legal_entity_id")
      .notNull()
      .references(() => legalEntities.id),
    frameworkCode: text("framework_code")
      .notNull()
      .references(() => standardsCatalogue.code),
    countryCode: text("country_code").notNull(),
    subnationalJurisdiction: text("subnational_jurisdiction"),
    entityLegalForm: text("entity_legal_form"),
    sectorCode: text("sector_code"),
    regulatoryStatus: text("regulatory_status"),
    reportingFramework: text("reporting_framework"),
    businessActivities: jsonb("business_activities")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    legalObligations: jsonb("legal_obligations")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    requirementClassification: text("requirement_classification").notNull(),
    applicabilityStatus: text("applicability_status").notNull().default("UNDER_REVIEW"),
    exemptionReason: text("exemption_reason"),
    evidenceRef: text("evidence_ref"),
    decidedBy: text("decided_by"),
    reviewedBy: text("reviewed_by"),
    approvedBy: text("approved_by"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    nextReviewAt: date("next_review_at"),
    changeHistory: jsonb("change_history")
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("standards_applicability_uidx").on(
      t.tenantId,
      t.legalEntityId,
      t.frameworkCode,
      t.effectiveFrom,
    ),
    index("standards_applicability_entity_idx").on(t.legalEntityId),
    index("standards_applicability_framework_idx").on(t.frameworkCode),
  ],
);

/** Standards-to-controls traceability matrix. */
export const standardsControlMappings = pgTable(
  "standards_control_mappings",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    frameworkCode: text("framework_code")
      .notNull()
      .references(() => standardsCatalogue.code),
    requirementRef: text("requirement_ref").notNull(),
    requirementDescription: text("requirement_description").notNull(),
    controlObjective: text("control_objective").notNull(),
    controlRequirement: text("control_requirement").notNull(),
    controlId: text("control_id"),
    systemModule: text("system_module").notNull(),
    dataElement: text("data_element"),
    processRef: text("process_ref"),
    controlOwnerRole: text("control_owner_role").notNull(),
    evidenceRequirement: text("evidence_requirement").notNull(),
    testingMethod: text("testing_method").notNull(),
    deficiencyStatus: text("deficiency_status").notNull().default("NOT_TESTED"),
    remediationPlan: text("remediation_plan"),
    managementApprovalRef: text("management_approval_ref"),
    status: text("status").notNull().default("DRAFT"),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("standards_control_mappings_framework_idx").on(
      t.tenantId,
      t.frameworkCode,
    ),
    index("standards_control_mappings_control_idx").on(t.controlId),
  ],
);
