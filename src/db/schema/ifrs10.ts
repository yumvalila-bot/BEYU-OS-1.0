/**
 * BIEG-FMT IFRS 10 consolidation foundation (additive, migration 0090).
 *
 * IFRS 10 requires control to be assessed from THREE elements:
 *   (1) power over the investee,
 *   (2) exposure or rights to variable returns from involvement,
 *   (3) ability to use power to affect the investor's returns.
 *
 * A subsidiary is NEVER identified solely through a percentage ownership
 * field: `control_assessments` deliberately has NO numeric ownership input —
 * the conclusion is a recorded, evidenced, reviewed and approved human
 * judgement over the three elements and the surrounding facts (potential
 * voting rights, board appointment/removal rights, relevant activities,
 * decision-making authority, substantive vs protective rights,
 * principal-agent considerations, contractual arrangements).
 *
 * The `consolidation_scope_register` governs consolidation scope and is
 * structurally barred (CHECK in migration 0090) from carrying a
 * FULL_LINE_BY_LINE treatment without a referenced control assessment.
 * `non_controlling_interests` keeps NCI separately identifiable, and
 * `control_change_events` routes gains/losses of control and changes in facts
 * through a governed workflow instead of silent scope edits.
 *
 * This extends, and never replaces, the MCM substrate (migrations 0076-0079:
 * intercompany transactions/reconciliation, consolidation runs/entities/
 * adjustments) and the canonical `ownership_records` registry in core.ts.
 */
import { sql } from "drizzle-orm";
import {
  date,
  index,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { legalEntities, tenants } from "./core";

/** IFRS 10/11/28 involvement conclusions (closed vocabulary). */
export const CONTROL_CONCLUSIONS = [
  "CONTROL",
  "JOINT_CONTROL",
  "SIGNIFICANT_INFLUENCE",
  "NO_CONTROL",
  "REQUIRES_HUMAN_REVIEW",
] as const;
export type ControlConclusion = (typeof CONTROL_CONCLUSIONS)[number];

/** Documented control assessment (the IFRS 10 three-element model). */
export const controlAssessments = pgTable(
  "control_assessments",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    investorEntityId: text("investor_entity_id")
      .notNull()
      .references(() => legalEntities.id),
    investeeEntityId: text("investee_entity_id")
      .notNull()
      .references(() => legalEntities.id),
    assessmentType: text("assessment_type").notNull().default("INITIAL"),
    /** Percentages are CONTEXT recorded in prose; they are never an input to
     *  the conclusion and there is no numeric ownership column here. */
    ownershipContextNote: text("ownership_context_note"),
    powerOverInvestee: text("power_over_investee"),
    powerEvidenceRef: text("power_evidence_ref"),
    exposureVariableReturns: text("exposure_variable_returns"),
    returnsEvidenceRef: text("returns_evidence_ref"),
    abilityAffectReturns: text("ability_affect_returns"),
    linkEvidenceRef: text("link_evidence_ref"),
    potentialVotingRights: text("potential_voting_rights"),
    boardAppointmentRights: text("board_appointment_rights"),
    relevantActivities: text("relevant_activities"),
    decisionMakingAuthority: text("decision_making_authority"),
    substantiveRights: text("substantive_rights"),
    protectiveRights: text("protective_rights"),
    principalAgentConsideration: text("principal_agent_consideration"),
    contractualArrangements: text("contractual_arrangements"),
    otherFacts: text("other_facts"),
    legalDocuments: jsonb("legal_documents")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    conclusion: text("conclusion").notNull().default("REQUIRES_HUMAN_REVIEW"),
    conclusionRationale: text("conclusion_rationale").notNull(),
    status: text("status").notNull().default("DRAFT"),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    supersedesId: text("supersedes_id"),
    reassessmentTrigger: text("reassessment_trigger"),
    reviewerId: text("reviewer_id"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    approvedBy: text("approved_by"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("control_assessments_investee_idx").on(t.tenantId, t.investeeEntityId),
    index("control_assessments_investor_idx").on(t.tenantId, t.investorEntityId),
    index("control_assessments_status_idx").on(t.status),
  ],
);

/** Factor findings behind each IFRS 10 element (the evidence trail). */
export const controlAssessmentFactors = pgTable(
  "control_assessment_factors",
  {
    id: text("id").primaryKey(),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => controlAssessments.id),
    element: text("element").notNull(),
    finding: text("finding").notNull(),
    evidenceRef: text("evidence_ref"),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("control_assessment_factors_assessment_idx").on(t.assessmentId)],
);

/** Governed consolidation scope (control-based, never percentage-derived). */
export const consolidationScopeRegister = pgTable(
  "consolidation_scope_register",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    parentEntityId: text("parent_entity_id")
      .notNull()
      .references(() => legalEntities.id),
    investeeEntityId: text("investee_entity_id")
      .notNull()
      .references(() => legalEntities.id),
    controlAssessmentId: text("control_assessment_id").references(
      () => controlAssessments.id,
    ),
    investmentClassification: text("investment_classification").notNull(),
    consolidationTreatment: text("consolidation_treatment").notNull(),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    lossOfControlDate: date("loss_of_control_date"),
    factsChangedAt: timestamp("facts_changed_at", { withTimezone: true }),
    evidenceRef: text("evidence_ref"),
    approvalHistory: jsonb("approval_history")
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    status: text("status").notNull().default("ACTIVE"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("consolidation_scope_register_uidx").on(
      t.tenantId,
      t.parentEntityId,
      t.investeeEntityId,
      t.effectiveFrom,
    ),
    index("consolidation_scope_register_investee_idx").on(
      t.tenantId,
      t.investeeEntityId,
    ),
  ],
);

/** Non-controlling interests, separately identifiable per investee. */
export const nonControllingInterests = pgTable(
  "non_controlling_interests",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    scopeRegisterId: text("scope_register_id")
      .notNull()
      .references(() => consolidationScopeRegister.id),
    investeeEntityId: text("investee_entity_id")
      .notNull()
      .references(() => legalEntities.id),
    nciPct: numeric("nci_pct", { precision: 9, scale: 6 }).notNull(),
    measurementBasis: text("measurement_basis")
      .notNull()
      .default("REQUIRES_HUMAN_REVIEW"),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    sourceRef: text("source_ref"),
    approvedBy: text("approved_by"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("non_controlling_interests_scope_idx").on(t.scopeRegisterId)],
);

/** Gains/losses of control and changes in relevant facts. */
export const controlChangeEvents = pgTable(
  "control_change_events",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    investeeEntityId: text("investee_entity_id")
      .notNull()
      .references(() => legalEntities.id),
    eventType: text("event_type").notNull(),
    eventDate: date("event_date").notNull(),
    priorAssessmentId: text("prior_assessment_id").references(
      () => controlAssessments.id,
    ),
    newAssessmentId: text("new_assessment_id").references(
      () => controlAssessments.id,
    ),
    workflowStatus: text("workflow_status").notNull().default("DETECTED"),
    raisedBy: text("raised_by").notNull(),
    raisedAt: timestamp("raised_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    approvedBy: text("approved_by"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    notes: text("notes"),
  },
  (t) => [
    index("control_change_events_investee_idx").on(t.tenantId, t.investeeEntityId),
  ],
);
