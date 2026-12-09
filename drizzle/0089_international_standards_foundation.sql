-- ============================================================================
-- 0089_international_standards_foundation.sql
--
-- BIEG-FMT (BEYU International Enterprise Governance & Financial Management
-- Transformation) — PHASE 1: International standards foundation.
--
-- ADDITIVE. No applied migration is edited, nothing is dropped or narrowed.
-- The one DROP CONSTRAINT below removes-and-re-adds the SAME constraint with a
-- WIDER value list (the expand-contract classifier recognises that pattern as
-- EXPAND: the replacement constraint accepts every previously-valid value).
--
-- WHAT THIS ADDS
--   1. standards_catalogue — extend the closed source_class vocabulary with the
--      financial-reporting / governance-framework classes the mandate requires
--      (IFRS accounting standards, the IFRS for SMEs standard, principles
--      frameworks such as COSO, and governance principles such as G20/OECD),
--      plus four metadata columns (effective window, jurisdiction scope,
--      superseded edition) and the corresponding catalogue seed rows for the
--      framework set named in the BIEG-FMT mandate.
--   2. entity_reporting_profiles — per-entity reporting-framework profile
--      (full IFRS / IFRS for SMEs / local statutory / other), effective-dated
--      and approved. Eligibility for IFRS for SMEs is a recorded decision, not
--      a default.
--   3. accounting_policy_register — versioned accounting-policy choices per
--      topic and standard reference, with approval, transition requirements
--      and supersession. The posting engines read policy state; they never
--      invent it.
--   4. standards_applicability — the applicability engine: for every legal
--      entity and framework, the jurisdiction / legal form / sector facts, the
--      requirement classification (legally mandatory, regulatory, contractual,
--      voluntary, internal BEYU policy, recommended practice), the applicability
--      conclusion, its evidence, reviewer and approval, and the review date.
--      No standard is automatically assigned to every company: a row must be
--      decided and approved.
--   5. standards_control_mappings — the standards-to-controls traceability
--      matrix: control objective, control requirement, owning module, data
--      element, process, control owner, evidence requirement, testing method,
--      deficiency status, remediation plan and management approval.
--
-- HONESTY CONSTRAINTS
--   * Catalogue seed rows carry verification_status exactly matching what was
--     verified during implementation. Rows whose edition metadata was recorded
--     from the implementation mandate without independent official-source
--     verification are NOT_VERIFIED and say so in verification_notes. A
--     register row is not evidence of compliance, certification or legal
--     applicability — those live in the applicability and control records.
--   * applicability_status = 'APPLICABLE' requires an evidence reference and a
--     non-null approver — enforced below by CHECK. An unevidenced conclusion
--     cannot present as decided.
--   * RLS: the new tenant-scoped tables use the canonical beyu_tenant_ids() /
--     beyu_global_scope() machinery from 0001. No second authorization model.
--     standards_catalogue stays write-refused for runtime (0088 policy intact).
--
-- BREAKPOINT DISCIPLINE: every statement is followed by exactly one
-- The statement-breakpoint marker follows every statement exactly once and never appears inside a comment.
-- ============================================================================

-- 1. Extend the standards source-class vocabulary (widen, same constraint name).
ALTER TABLE "standards_catalogue" DROP CONSTRAINT "standards_catalogue_source_class_check";--> statement-breakpoint
ALTER TABLE "standards_catalogue" ADD CONSTRAINT "standards_catalogue_source_class_check" CHECK (("source_class" = ANY (ARRAY['STATUTORY_LAW'::text, 'REGULATORY_REQUIREMENT'::text, 'TREATY_OBLIGATION'::text, 'ISO_STANDARD'::text, 'NABH_ACCREDITATION'::text, 'WHO_NORMATIVE_GUIDANCE'::text, 'CONTRACTUAL_REQUIREMENT'::text, 'INTERNAL_BEYU_POLICY'::text, 'PROFESSIONAL_GUIDANCE'::text, 'BEST_PRACTICE'::text, 'IFRS_ACCOUNTING_STANDARD'::text, 'IFRS_SME_STANDARD'::text, 'PRINCIPLES_FRAMEWORK'::text, 'GOVERNANCE_PRINCIPLES'::text])));--> statement-breakpoint

-- 2. Catalogue metadata columns the international register requires.
ALTER TABLE "standards_catalogue" ADD COLUMN "effective_from" date;--> statement-breakpoint
ALTER TABLE "standards_catalogue" ADD COLUMN "effective_to" date;--> statement-breakpoint
ALTER TABLE "standards_catalogue" ADD COLUMN "jurisdiction_scope" text NOT NULL DEFAULT 'GLOBAL';--> statement-breakpoint
ALTER TABLE "standards_catalogue" ADD COLUMN "superseded_edition" text;--> statement-breakpoint

-- 3. Catalogue seed rows for the BIEG-FMT international framework set.
--    verification_status values are deliberate:
--      PARTIALLY_VERIFIED — the official publisher page was located and the
--        edition/effective facts confirmed from official or publisher-adjacent
--        material during implementation (2026-12-08).
--      NOT_VERIFIED — metadata recorded from the implementation mandate only;
--        independent official-source verification is pending. Do not cite these
--        editions in statutory filings or certifications until verified.
INSERT INTO "standards_catalogue" ("code","source_class","issuing_organisation","official_title","current_edition","publication_date","transition_deadline","catalogue_status","certifiable","applicability","verification_status","verification_notes","source_url","source_access_date","jurisdiction_scope","superseded_edition","notes") VALUES
('IFRS-10','IFRS_ACCOUNTING_STANDARD','IFRS Foundation (IASB)','IFRS 10 Consolidated Financial Statements','Issued May 2011',NULL,NULL,'PUBLISHED',false,'ENTERPRISE','PARTIALLY_VERIFIED','Official IFRS 10 standard page cited in the BIEG-FMT mandate and confirmed live 2026-12-08. Issue-date metadata (May 2011, effective 2013-01-01) is widely reported but was not independently verified from the standard itself in this environment — treat dates as provisional.','https://www.ifrs.org/issued-standards/list-of-standards/ifrs-10-consolidated-financial-statements/','2026-12-08','GLOBAL',NULL,'Mandatory group consolidation architecture reference for BEYU OS (BIEG-FMT Part IV).'),
('IFRS-11','IFRS_ACCOUNTING_STANDARD','IFRS Foundation (IASB)','IFRS 11 Joint Arrangements',NULL,NULL,NULL,'PUBLISHED',false,'ENTERPRISE','NOT_VERIFIED','Edition metadata recorded from the BIEG-FMT mandate table; official-source verification pending.','https://www.ifrs.org','2026-12-08','GLOBAL',NULL,'Joint arrangements classification reference.'),
('IFRS-15','IFRS_ACCOUNTING_STANDARD','IFRS Foundation (IASB)','IFRS 15 Revenue from Contracts with Customers',NULL,NULL,NULL,'PUBLISHED',false,'ENTERPRISE','NOT_VERIFIED','Edition metadata recorded from the BIEG-FMT mandate table; official-source verification pending.','https://www.ifrs.org','2026-12-08','GLOBAL',NULL,'Revenue recognition reference.'),
('IFRS-16','IFRS_ACCOUNTING_STANDARD','IFRS Foundation (IASB)','IFRS 16 Leases',NULL,NULL,NULL,'PUBLISHED',false,'ENTERPRISE','NOT_VERIFIED','Edition metadata recorded from the BIEG-FMT mandate table; official-source verification pending.','https://www.ifrs.org','2026-12-08','GLOBAL',NULL,'Leases reference.'),
('IFRS-9','IFRS_ACCOUNTING_STANDARD','IFRS Foundation (IASB)','IFRS 9 Financial Instruments',NULL,NULL,NULL,'PUBLISHED',false,'ENTERPRISE','NOT_VERIFIED','Edition metadata recorded from the BIEG-FMT mandate table; official-source verification pending.','https://www.ifrs.org','2026-12-08','GLOBAL',NULL,'Financial instruments reference.'),
('IFRS-18','IFRS_ACCOUNTING_STANDARD','IFRS Foundation (IASB)','IFRS 18 Presentation and Disclosure in Financial Statements','Issued April 2024','2024-04-01','2027-01-01','PUBLISHED',false,'ENTERPRISE','PARTIALLY_VERIFIED','Official IFRS 18 standard page verified 2026-12-08: issued April 2024; effective for annual reporting periods beginning on or after 2027-01-01, earlier application permitted; replaces IAS 1. Publication day-of-month not recorded by the publisher page reviewed.','https://www.ifrs.org/issued-standards/list-of-standards/ifrs-18-presentation-and-disclosure-in-financial-statements/','2026-12-08','GLOBAL','IAS 1 Presentation of Financial Statements','IFRS 18 presentation and disclosure transition must be prepared for (BIEG-FMT Part V).'),
('IFRS-SME-3E','IFRS_SME_STANDARD','IFRS Foundation (IASB)','IFRS for SMEs Accounting Standard (third edition)','Third edition','2025-02-27','2027-01-01','PUBLISHED',false,'ENTERPRISE','PARTIALLY_VERIFIED','IASB issue of the third edition on 2025-02-27 and effective date 2027-01-01 (earlier application permitted, must be disclosed) confirmed from IFRS supporting-materials page and IASB issue summary on 2026-12-08. Eligibility (no public accountability; jurisdictional adoption) is entity-specific and NOT implied by this row.','https://www.ifrs.org/supporting-implementation/2025-ifrs-for-smes-supporting-materials/','2026-12-08','GLOBAL','Second edition (2015)','Third edition; Section 9 control definition updated — see consolidation scope register.'),
('IAS-1','IFRS_ACCOUNTING_STANDARD','IFRS Foundation (IASB)','IAS 1 Presentation of Financial Statements',NULL,NULL,NULL,'SUPERSEDED',false,'ENTERPRISE','PARTIALLY_VERIFIED','Superseded by IFRS 18 for periods beginning on or after 2027-01-01 (verified 2026-12-08 via IFRS 18 page). Continues to apply until then.','https://www.ifrs.org','2026-12-08','GLOBAL',NULL,'Retained for pre-2027 reporting periods.'),
('IAS-7','IFRS_ACCOUNTING_STANDARD','IFRS Foundation (IASB)','IAS 7 Statement of Cash Flows',NULL,NULL,NULL,'PUBLISHED',false,'ENTERPRISE','NOT_VERIFIED','Edition metadata recorded from the BIEG-FMT mandate table; official-source verification pending.','https://www.ifrs.org','2026-12-08','GLOBAL',NULL,'Cash-flow statement reference.'),
('IAS-12','IFRS_ACCOUNTING_STANDARD','IFRS Foundation (IASB)','IAS 12 Income Taxes',NULL,NULL,NULL,'PUBLISHED',false,'ENTERPRISE','NOT_VERIFIED','Edition metadata recorded from the BIEG-FMT mandate table; official-source verification pending.','https://www.ifrs.org','2026-12-08','GLOBAL',NULL,'Income-tax accounting reference.'),
('IAS-21','IFRS_ACCOUNTING_STANDARD','IFRS Foundation (IASB)','IAS 21 The Effects of Changes in Foreign Exchange Rates',NULL,NULL,NULL,'PUBLISHED',false,'ENTERPRISE','NOT_VERIFIED','Edition metadata recorded from the BIEG-FMT mandate table; official-source verification pending.','https://www.ifrs.org','2026-12-08','GLOBAL',NULL,'Foreign-currency translation reference for consolidation.'),
('IAS-24','IFRS_ACCOUNTING_STANDARD','IFRS Foundation (IASB)','IAS 24 Related Party Disclosures',NULL,NULL,NULL,'PUBLISHED',false,'ENTERPRISE','NOT_VERIFIED','Edition metadata recorded from the BIEG-FMT mandate table; official-source verification pending.','https://www.ifrs.org','2026-12-08','GLOBAL',NULL,'Related-party governance reference.'),
('IAS-28','IFRS_ACCOUNTING_STANDARD','IFRS Foundation (IASB)','IAS 28 Investments in Associates and Joint Ventures',NULL,NULL,NULL,'PUBLISHED',false,'ENTERPRISE','NOT_VERIFIED','Edition metadata recorded from the BIEG-FMT mandate table; official-source verification pending.','https://www.ifrs.org','2026-12-08','GLOBAL',NULL,'Equity-method reference.'),
('IAS-37','IFRS_ACCOUNTING_STANDARD','IFRS Foundation (IASB)','IAS 37 Provisions, Contingent Liabilities and Contingent Assets',NULL,NULL,NULL,'PUBLISHED',false,'ENTERPRISE','NOT_VERIFIED','Edition metadata recorded from the BIEG-FMT mandate table; official-source verification pending.','https://www.ifrs.org','2026-12-08','GLOBAL',NULL,'Provisions reference.'),
('COSO-IC-2013','PRINCIPLES_FRAMEWORK','COSO (Committee of Sponsoring Organizations of the Treadway Commission)','COSO Internal Control — Integrated Framework (2013)','2013',NULL,NULL,'PUBLISHED',false,'ENTERPRISE','NOT_VERIFIED','Framework reference recorded from the BIEG-FMT mandate table; edition verification pending against coso.org.','https://www.coso.org','2026-12-08','GLOBAL',NULL,'Internal-control framework reference for the control library.'),
('COSO-ERM-2017','PRINCIPLES_FRAMEWORK','COSO (Committee of Sponsoring Organizations of the Treadway Commission)','COSO Enterprise Risk Management — Integrating with Strategy and Performance (2017)','2017',NULL,NULL,'PUBLISHED',false,'ENTERPRISE','NOT_VERIFIED','Framework reference recorded from the BIEG-FMT mandate table; edition verification pending against coso.org.','https://www.coso.org','2026-12-08','GLOBAL',NULL,'Enterprise-risk reference.'),
('G20-OECD-CG','GOVERNANCE_PRINCIPLES','OECD','G20/OECD Principles of Corporate Governance',NULL,NULL,NULL,'PUBLISHED',false,'ENTERPRISE','NOT_VERIFIED','Principles reference recorded from the BIEG-FMT mandate table; edition (2015/2023 revisions) verification pending against oecd.org.','https://www.oecd.org','2026-12-08','GLOBAL',NULL,'Corporate-governance principles reference.');--> statement-breakpoint

-- 4. Entity reporting profiles.
CREATE TABLE "entity_reporting_profiles" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"reporting_framework" text NOT NULL,
	"eligibility_basis" text,
	"justification" text NOT NULL,
	"local_statutory_framework" text,
	"status" text NOT NULL DEFAULT 'DRAFT',
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"effective_from" date NOT NULL,
	"effective_to" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "entity_reporting_profiles_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "entity_reporting_profiles_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "entity_reporting_profiles_framework_check" CHECK (("reporting_framework" = ANY (ARRAY['FULL_IFRS'::text,'IFRS_SME'::text,'LOCAL_STATUTORY'::text,'OTHER'::text]))),
	CONSTRAINT "entity_reporting_profiles_status_check" CHECK (("status" = ANY (ARRAY['DRAFT'::text,'APPROVED'::text,'SUPERSEDED'::text,'REJECTED'::text]))),
	CONSTRAINT "entity_reporting_profiles_approval_check" CHECK (("status" <> 'APPROVED' OR ("approved_by" IS NOT NULL AND "approved_at" IS NOT NULL)))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "entity_reporting_profiles_uidx" ON "entity_reporting_profiles" ("legal_entity_id","effective_from");--> statement-breakpoint
CREATE INDEX "entity_reporting_profiles_tenant_idx" ON "entity_reporting_profiles" ("tenant_id");--> statement-breakpoint

-- 5. Accounting policy register (versioned).
CREATE TABLE "accounting_policy_register" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"policy_code" text NOT NULL,
	"topic" text NOT NULL,
	"standard_code" text REFERENCES "standards_catalogue"("code"),
	"policy_choice" text NOT NULL,
	"applies_to_entities" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"transition_requirement" text,
	"memorandum_ref" text,
	"approval_reference" text,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"effective_from" date NOT NULL,
	"effective_to" date,
	"supersedes_id" text,
	"status" text NOT NULL DEFAULT 'DRAFT',
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounting_policy_register_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "accounting_policy_register_status_check" CHECK (("status" = ANY (ARRAY['DRAFT'::text,'IN_REVIEW'::text,'APPROVED'::text,'ACTIVE'::text,'SUPERSEDED'::text,'RETIRED'::text]))),
	CONSTRAINT "accounting_policy_register_approval_check" CHECK (("status" <> 'APPROVED' AND "status" <> 'ACTIVE') OR ("approved_by" IS NOT NULL AND "approved_at" IS NOT NULL AND "approval_reference" IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "accounting_policy_register_code_ver_uidx" ON "accounting_policy_register" ("tenant_id","policy_code","effective_from");--> statement-breakpoint
CREATE INDEX "accounting_policy_register_standard_idx" ON "accounting_policy_register" ("standard_code");--> statement-breakpoint

-- 6. Standards applicability engine.
CREATE TABLE "standards_applicability" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"framework_code" text NOT NULL,
	"country_code" text NOT NULL,
	"subnational_jurisdiction" text,
	"entity_legal_form" text,
	"sector_code" text,
	"regulatory_status" text,
	"reporting_framework" text,
	"business_activities" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"legal_obligations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"requirement_classification" text NOT NULL,
	"applicability_status" text NOT NULL DEFAULT 'UNDER_REVIEW',
	"exemption_reason" text,
	"evidence_ref" text,
	"decided_by" text,
	"reviewed_by" text,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"effective_from" date NOT NULL,
	"effective_to" date,
	"next_review_at" date,
	"change_history" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "standards_applicability_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "standards_applicability_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "standards_applicability_framework_fk" FOREIGN KEY ("framework_code") REFERENCES "standards_catalogue"("code"),
	CONSTRAINT "standards_applicability_req_class_check" CHECK (("requirement_classification" = ANY (ARRAY['LEGALLY_MANDATORY'::text,'REGULATORY_MANDATED'::text,'CONTRACTUAL'::text,'VOLUNTARY'::text,'INTERNAL_BEYU_POLICY'::text,'RECOMMENDED_PRACTICE'::text]))),
	CONSTRAINT "standards_applicability_status_check" CHECK (("applicability_status" = ANY (ARRAY['APPLICABLE'::text,'NOT_APPLICABLE'::text,'EXEMPT'::text,'UNDER_REVIEW'::text]))),
	CONSTRAINT "standards_applicability_evidence_check" CHECK (("applicability_status" <> 'APPLICABLE' OR ("evidence_ref" IS NOT NULL AND "approved_by" IS NOT NULL AND "approved_at" IS NOT NULL)))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "standards_applicability_uidx" ON "standards_applicability" ("tenant_id","legal_entity_id","framework_code","effective_from");--> statement-breakpoint
CREATE INDEX "standards_applicability_entity_idx" ON "standards_applicability" ("legal_entity_id");--> statement-breakpoint
CREATE INDEX "standards_applicability_framework_idx" ON "standards_applicability" ("framework_code");--> statement-breakpoint

-- 7. Standards-to-controls traceability matrix.
CREATE TABLE "standards_control_mappings" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"framework_code" text NOT NULL,
	"requirement_ref" text NOT NULL,
	"requirement_description" text NOT NULL,
	"control_objective" text NOT NULL,
	"control_requirement" text NOT NULL,
	"control_id" text,
	"system_module" text NOT NULL,
	"data_element" text,
	"process_ref" text,
	"control_owner_role" text NOT NULL,
	"evidence_requirement" text NOT NULL,
	"testing_method" text NOT NULL,
	"deficiency_status" text NOT NULL DEFAULT 'NOT_TESTED',
	"remediation_plan" text,
	"management_approval_ref" text,
	"status" text NOT NULL DEFAULT 'DRAFT',
	"effective_from" date NOT NULL,
	"effective_to" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "standards_control_mappings_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "standards_control_mappings_framework_fk" FOREIGN KEY ("framework_code") REFERENCES "standards_catalogue"("code"),
	CONSTRAINT "standards_control_mappings_control_fk" FOREIGN KEY ("control_id") REFERENCES "controls"("id"),
	CONSTRAINT "standards_control_mappings_deficiency_check" CHECK (("deficiency_status" = ANY (ARRAY['NOT_TESTED'::text,'EFFECTIVE'::text,'DEFICIENCY_NOTED'::text,'SIGNIFICANT_DEFICIENCY'::text,'MATERIAL_WEAKNESS'::text,'REMEDIATED'::text]))),
	CONSTRAINT "standards_control_mappings_status_check" CHECK (("status" = ANY (ARRAY['DRAFT'::text,'ACTIVE'::text,'SUPERSEDED'::text,'RETIRED'::text])))
);
--> statement-breakpoint
CREATE INDEX "standards_control_mappings_framework_idx" ON "standards_control_mappings" ("tenant_id","framework_code");--> statement-breakpoint
CREATE INDEX "standards_control_mappings_control_idx" ON "standards_control_mappings" ("control_id");--> statement-breakpoint

-- 8. Row Level Security — canonical tenant isolation from 0001.
ALTER TABLE "entity_reporting_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "entity_reporting_profiles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "entity_reporting_profiles_tenant_isolation" ON "entity_reporting_profiles";--> statement-breakpoint
CREATE POLICY "entity_reporting_profiles_tenant_isolation" ON "entity_reporting_profiles"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

ALTER TABLE "accounting_policy_register" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "accounting_policy_register" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "accounting_policy_register_tenant_isolation" ON "accounting_policy_register";--> statement-breakpoint
CREATE POLICY "accounting_policy_register_tenant_isolation" ON "accounting_policy_register"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

ALTER TABLE "standards_applicability" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "standards_applicability" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "standards_applicability_tenant_isolation" ON "standards_applicability";--> statement-breakpoint
CREATE POLICY "standards_applicability_tenant_isolation" ON "standards_applicability"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

ALTER TABLE "standards_control_mappings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "standards_control_mappings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "standards_control_mappings_tenant_isolation" ON "standards_control_mappings";--> statement-breakpoint
CREATE POLICY "standards_control_mappings_tenant_isolation" ON "standards_control_mappings"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint
