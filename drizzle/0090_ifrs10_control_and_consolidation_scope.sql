-- ============================================================================
-- 0090_ifrs10_control_and_consolidation_scope.sql
--
-- BIEG-FMT — PHASE 3: IFRS 10 consolidation foundation.
--
-- ADDITIVE. Extends the MCM consolidation substrate (migrations 0076-0079:
-- intercompany agreements/transactions/reconciliation runs, consolidation
-- runs/entities/adjustments) with the governance layer IFRS 10 actually
-- requires and the substrate deliberately left unratified:
--
--   1. control_assessments + control_assessment_factors — the documented
--      three-element control model (power over the investee; exposure or rights
--      to variable returns; ability to use power to affect returns), plus the
--      subsidiary facts the mandate lists (direct/indirect ownership context,
--      voting rights, potential voting rights, board appointment/removal
--      rights, relevant activities, decision-making authority, substantive and
--      protective rights, principal-agent considerations, contractual
--      arrangements, other facts and circumstances), with effective dates,
--      reviewer, approval, supersession and reassessment triggers.
--   2. consolidation_scope_register — the governed consolidation scope: parent,
--      investee, investment classification, consolidation treatment, effective
--      dates of control and loss of control, NCI pointer, assessment evidence
--      and approval history. A line-by-line consolidation treatment is
--      structurally impossible without a referenced control assessment
--      (CHECK constraint below): a subsidiary is NEVER identified solely
--      through a percentage ownership field.
--   3. non_controlling_interests — separately identifiable NCI measurement
--      records per investee.
--   4. control_change_events — gains/losses of control and changes in relevant
--      facts trigger a governed workflow (DETECTED -> UNDER_REVIEW -> APPROVED/
--      REJECTED), never a silent scope edit.
--
-- WHAT THIS DELIBERATELY DOES NOT DO
--   * No ownership, control, legal form, functional currency, tax treatment or
--     consolidation relationship is invented. Assessments are records of
--     documented human judgements with evidence; the engine derives a
--     conclusion only from recorded factors and only presents it as APPROVED
--     when a named reviewer and approver have signed it.
--   * The BEYU Foundation is never auto-consolidated. It is typed
--     SEPARATELY_ASSESSED_NON_PROFIT here precisely so that its inclusion or
--     exclusion is an explicit, evidenced IFRS 10 decision.
--   * Nothing here posts to the ledger. Consolidation output stays an analysis
--     artefact reviewed by humans (MCM consolidation_runs semantics).
--
-- HONESTY CONSTRAINTS (DB-enforced)
--   * conclusion IN ('CONTROL','JOINT_CONTROL') requires power/returns/link
--     evidence references and non-null reviewer + approver.
--   * conclusion may never derive from ownership percentage: there is no
--     numeric ownership input column on control_assessments at all.
--   * scope treatment FULL_LINE_BY_LINE requires a referenced control_assessment.
--   * RLS via the canonical beyu_tenant_ids() / beyu_global_scope() machinery.
--
-- BREAKPOINT DISCIPLINE: every statement is followed by exactly one
-- The statement-breakpoint marker follows every statement exactly once and never appears inside a comment.
-- ============================================================================

-- 1. Control assessments (IFRS 10 three-element control model).
CREATE TABLE "control_assessments" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"investor_entity_id" text NOT NULL,
	"investee_entity_id" text NOT NULL,
	"assessment_type" text NOT NULL DEFAULT 'INITIAL',
	"ownership_context_note" text,
	"power_over_investee" text,
	"power_evidence_ref" text,
	"exposure_variable_returns" text,
	"returns_evidence_ref" text,
	"ability_affect_returns" text,
	"link_evidence_ref" text,
	"potential_voting_rights" text,
	"board_appointment_rights" text,
	"relevant_activities" text,
	"decision_making_authority" text,
	"substantive_rights" text,
	"protective_rights" text,
	"principal_agent_consideration" text,
	"contractual_arrangements" text,
	"other_facts" text,
	"legal_documents" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"conclusion" text NOT NULL DEFAULT 'REQUIRES_HUMAN_REVIEW',
	"conclusion_rationale" text NOT NULL,
	"status" text NOT NULL DEFAULT 'DRAFT',
	"effective_from" date NOT NULL,
	"effective_to" date,
	"supersedes_id" text REFERENCES "control_assessments"("id"),
	"reassessment_trigger" text,
	"reviewer_id" text,
	"reviewed_at" timestamp with time zone,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "control_assessments_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "control_assessments_investor_fk" FOREIGN KEY ("investor_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "control_assessments_investee_fk" FOREIGN KEY ("investee_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "control_assessments_conclusion_check" CHECK (("conclusion" = ANY (ARRAY['CONTROL'::text,'JOINT_CONTROL'::text,'SIGNIFICANT_INFLUENCE'::text,'NO_CONTROL'::text,'REQUIRES_HUMAN_REVIEW'::text]))),
	CONSTRAINT "control_assessments_type_check" CHECK (("assessment_type" = ANY (ARRAY['INITIAL'::text,'REASSESSMENT'::text]))),
	CONSTRAINT "control_assessments_status_check" CHECK (("status" = ANY (ARRAY['DRAFT'::text,'IN_REVIEW'::text,'APPROVED'::text,'SUPERSEDED'::text,'REJECTED'::text]))),
	CONSTRAINT "control_assessments_self_check" CHECK (("investor_entity_id" <> "investee_entity_id")),
	-- A CONTROL / JOINT_CONTROL conclusion requires documented evidence for all
	-- three IFRS 10 elements and a completed review + approval.
	CONSTRAINT "control_assessments_control_evidence_check" CHECK (("conclusion" <> 'CONTROL' AND "conclusion" <> 'JOINT_CONTROL') OR (
		"power_evidence_ref" IS NOT NULL AND "returns_evidence_ref" IS NOT NULL AND "link_evidence_ref" IS NOT NULL
		AND "reviewer_id" IS NOT NULL AND "reviewed_at" IS NOT NULL AND "approved_by" IS NOT NULL AND "approved_at" IS NOT NULL
	)),
	-- An APPROVED assessment must carry a completed review + approval.
	CONSTRAINT "control_assessments_approval_check" CHECK (("status" <> 'APPROVED') OR (
		"reviewer_id" IS NOT NULL AND "reviewed_at" IS NOT NULL AND "approved_by" IS NOT NULL AND "approved_at" IS NOT NULL
	))
);
--> statement-breakpoint
CREATE INDEX "control_assessments_investee_idx" ON "control_assessments" ("tenant_id","investee_entity_id");--> statement-breakpoint
CREATE INDEX "control_assessments_investor_idx" ON "control_assessments" ("tenant_id","investor_entity_id");--> statement-breakpoint
CREATE INDEX "control_assessments_status_idx" ON "control_assessments" ("status");--> statement-breakpoint

-- 2. Assessment factor findings (the evidence trail behind each element).
CREATE TABLE "control_assessment_factors" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_id" text NOT NULL REFERENCES "control_assessments"("id"),
	"element" text NOT NULL,
	"finding" text NOT NULL,
	"evidence_ref" text,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "control_assessment_factors_element_check" CHECK (("element" = ANY (ARRAY['POWER'::text,'VARIABLE_RETURNS'::text,'LINK'::text,'POTENTIAL_VOTING_RIGHTS'::text,'BOARD_RIGHTS'::text,'RELEVANT_ACTIVITIES'::text,'DECISION_AUTHORITY'::text,'PRINCIPAL_AGENT'::text,'SUBSTANTIVE_RIGHTS'::text,'PROTECTIVE_RIGHTS'::text,'CONTRACTUAL'::text,'OTHER'::text]))),
	CONSTRAINT "control_assessment_factors_finding_check" CHECK (("finding" = ANY (ARRAY['PRESENT'::text,'ABSENT'::text,'UNCERTAIN'::text,'NOT_APPLICABLE'::text])))
);
--> statement-breakpoint
CREATE INDEX "control_assessment_factors_assessment_idx" ON "control_assessment_factors" ("assessment_id");--> statement-breakpoint

-- 3. Consolidation scope register.
CREATE TABLE "consolidation_scope_register" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"parent_entity_id" text NOT NULL,
	"investee_entity_id" text NOT NULL,
	"control_assessment_id" text REFERENCES "control_assessments"("id"),
	"investment_classification" text NOT NULL,
	"consolidation_treatment" text NOT NULL,
	"effective_from" date NOT NULL,
	"effective_to" date,
	"loss_of_control_date" date,
	"facts_changed_at" timestamp with time zone,
	"evidence_ref" text,
	"approval_history" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text NOT NULL DEFAULT 'ACTIVE',
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consolidation_scope_register_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "consolidation_scope_register_parent_fk" FOREIGN KEY ("parent_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "consolidation_scope_register_investee_fk" FOREIGN KEY ("investee_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "consolidation_scope_register_self_check" CHECK (("parent_entity_id" <> "investee_entity_id")),
	CONSTRAINT "consolidation_scope_register_class_check" CHECK (("investment_classification" = ANY (ARRAY['SUBSIDIARY'::text,'ASSOCIATE'::text,'JOINT_VENTURE'::text,'JOINT_OPERATION'::text,'OTHER_INVESTMENT'::text,'STRUCTURED_ENTITY'::text,'SEPARATELY_ASSESSED_NON_PROFIT'::text,'NOT_IN_SCOPE'::text]))),
	CONSTRAINT "consolidation_scope_register_treatment_check" CHECK (("consolidation_treatment" = ANY (ARRAY['FULL_LINE_BY_LINE'::text,'EQUITY_METHOD'::text,'PROPORTIONATE'::text,'NOT_CONSOLIDATED'::text,'SEPARATE_ASSESSMENT'::text,'REQUIRES_HUMAN_REVIEW'::text]))),
	-- IFRS 10: a subsidiary consolidated line-by-line must rest on a documented
	-- control assessment. An ownership percentage can never be the basis.
	CONSTRAINT "consolidation_scope_register_control_basis_check" CHECK (("consolidation_treatment" <> 'FULL_LINE_BY_LINE') OR ("control_assessment_id" IS NOT NULL)),
	CONSTRAINT "consolidation_scope_register_status_check" CHECK (("status" = ANY (ARRAY['ACTIVE'::text,'SUPERSEDED'::text,'PENDING'::text,'CLOSED'::text])))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "consolidation_scope_register_uidx" ON "consolidation_scope_register" ("tenant_id","parent_entity_id","investee_entity_id","effective_from");--> statement-breakpoint
CREATE INDEX "consolidation_scope_register_investee_idx" ON "consolidation_scope_register" ("tenant_id","investee_entity_id");--> statement-breakpoint

-- 4. Non-controlling interests.
CREATE TABLE "non_controlling_interests" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"scope_register_id" text NOT NULL REFERENCES "consolidation_scope_register"("id"),
	"investee_entity_id" text NOT NULL,
	"nci_pct" numeric(9, 6) NOT NULL,
	"measurement_basis" text NOT NULL DEFAULT 'REQUIRES_HUMAN_REVIEW',
	"effective_from" date NOT NULL,
	"effective_to" date,
	"source_ref" text,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "non_controlling_interests_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "non_controlling_interests_investee_fk" FOREIGN KEY ("investee_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "non_controlling_interests_pct_check" CHECK ((("nci_pct" >= 0) AND ("nci_pct" <= 100))),
	CONSTRAINT "non_controlling_interests_basis_check" CHECK (("measurement_basis" = ANY (ARRAY['FAIR_VALUE'::text,'PROPORTIONATE_NET_ASSETS'::text,'REQUIRES_HUMAN_REVIEW'::text])))
);
--> statement-breakpoint
CREATE INDEX "non_controlling_interests_scope_idx" ON "non_controlling_interests" ("scope_register_id");--> statement-breakpoint

-- 5. Control change events (reassessment triggers and control workflows).
CREATE TABLE "control_change_events" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"investee_entity_id" text NOT NULL,
	"event_type" text NOT NULL,
	"event_date" date NOT NULL,
	"prior_assessment_id" text REFERENCES "control_assessments"("id"),
	"new_assessment_id" text REFERENCES "control_assessments"("id"),
	"workflow_status" text NOT NULL DEFAULT 'DETECTED',
	"raised_by" text NOT NULL,
	"raised_at" timestamp with time zone DEFAULT now() NOT NULL,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"notes" text,
	CONSTRAINT "control_change_events_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "control_change_events_investee_fk" FOREIGN KEY ("investee_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "control_change_events_type_check" CHECK (("event_type" = ANY (ARRAY['GAIN_OF_CONTROL'::text,'LOSS_OF_CONTROL'::text,'CHANGE_IN_FACTS'::text,'OWNERSHIP_CHANGE_WITHOUT_CONTROL_CHANGE'::text]))),
	CONSTRAINT "control_change_events_workflow_check" CHECK (("workflow_status" = ANY (ARRAY['DETECTED'::text,'UNDER_REVIEW'::text,'APPROVED'::text,'REJECTED'::text])))
);
--> statement-breakpoint
CREATE INDEX "control_change_events_investee_idx" ON "control_change_events" ("tenant_id","investee_entity_id");--> statement-breakpoint

-- 6. Row Level Security — canonical tenant isolation from 0001.
ALTER TABLE "control_assessments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "control_assessments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "control_assessments_tenant_isolation" ON "control_assessments";--> statement-breakpoint
CREATE POLICY "control_assessments_tenant_isolation" ON "control_assessments"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

ALTER TABLE "control_assessment_factors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "control_assessment_factors" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "control_assessment_factors_tenant_isolation" ON "control_assessment_factors";--> statement-breakpoint
CREATE POLICY "control_assessment_factors_tenant_isolation" ON "control_assessment_factors"
  USING (EXISTS (SELECT 1 FROM "control_assessments" ca WHERE ca."id" = "control_assessment_factors"."assessment_id" AND (ca."tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())))
  WITH CHECK (EXISTS (SELECT 1 FROM "control_assessments" ca WHERE ca."id" = "control_assessment_factors"."assessment_id" AND (ca."tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())));--> statement-breakpoint

ALTER TABLE "consolidation_scope_register" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "consolidation_scope_register" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "consolidation_scope_register_tenant_isolation" ON "consolidation_scope_register";--> statement-breakpoint
CREATE POLICY "consolidation_scope_register_tenant_isolation" ON "consolidation_scope_register"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

ALTER TABLE "non_controlling_interests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "non_controlling_interests" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "non_controlling_interests_tenant_isolation" ON "non_controlling_interests";--> statement-breakpoint
CREATE POLICY "non_controlling_interests_tenant_isolation" ON "non_controlling_interests"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

ALTER TABLE "control_change_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "control_change_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "control_change_events_tenant_isolation" ON "control_change_events";--> statement-breakpoint
CREATE POLICY "control_change_events_tenant_isolation" ON "control_change_events"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint
