-- ============================================================================
-- 0093_automation_registers_and_data_dictionary.sql
--
-- BIEG-FMT — PHASE 5 (automation) and PHASE 2 (data governance): the
-- Single-Entry, Multi-Register Automation control plane and the governed data
-- dictionary.
--
-- ADDITIVE. The reliable event PUBLICATION layer already exists and is reused,
-- not duplicated:
--   * enterprise_events (platform.ts / 0012+) — the hash-chained governed
--     event store with correlation/causation identifiers;
--   * internal_event_receipts (0019) — at-most-once ingestion receipts keyed
--     by idempotency key;
--   * idempotency_records (0002) — request-level idempotency claims.
-- What was missing is the PROCESSING and SYNCHRONISATION plane: which register
-- a business event must update, at which lifecycle stage, under which
-- validation and approval gates, and what happens when a destination fails.
--
--   1. integration_mappings — source register -> destination register rules:
--      trigger event, lifecycle stage, validation requirements, approval gate
--      (NONE / APPROVER_REQUIRED / TWO_PERSON), sync direction, reconciliation
--      requirement, effective dates. Business-state separation is explicit:
--      a PO does not create a payable; a requisition does not create a PO;
--      a quotation does not create revenue. Mappings fire at stages, and a
--      stage whose approval gate is unmet produces an exception, not a record.
--   2. register_mappings — the workbook-register-to-canonical-model crosswalk
--      (classification: MASTER_DATA / TRANSACTIONAL_REGISTER / SUBLEDGER /
--      GL_INTERFACE / REPORTING_VIEW / CONTROL_REGISTER / REFERENCE_DATA /
--      EVIDENCE_REGISTER / DASHBOARD / IMPORT_EXPORT_TEMPLATE), with owning
--      module, source-of-truth owner, trigger events, validation, approval
--      gates, sync direction, reconciliation requirements and access
--      restrictions. Rows for the BIEG-FMT international registers are seeded
--      below; the 131 baseline sheets are recorded as PENDING_BASELINE_WORKBOOK
--      because the canonical workbook file was not present in the repository or
--      workspace at implementation time (documented blocker, not fabricated).
--   3. automation_deliveries — the per-destination delivery state machine
--      (PENDING -> PROCESSING -> DELIVERED / FAILED -> retry -> DEAD_LETTER),
--      with attempt counts, safe-retry accounting, replay lineage and a
--      uniqueness guarantee that one (event, mapping, destination) is
--      delivered at most once. Duplicate event delivery can never create a
--      duplicate destination record.
--   4. reconciliation_exceptions — detectable, recoverable exceptions across
--      domains (INTERCOMPANY / TAX / PAYROLL / BANK / CONSOLIDATION /
--      AUTOMATION). RESOLVED requires a resolution reference: an exception can
--      never silently disappear.
--   5. data_dictionary_entries — the canonical enterprise data dictionary:
--      canonical identifier, business meaning, data type, owner, steward,
--      source of truth, classification, permitted destinations, validation
--      rules, retention, legal basis, access scope and change history.
--
-- BREAKPOINT DISCIPLINE: every statement is followed by exactly one
-- The statement-breakpoint marker follows every statement exactly once and never appears inside a comment.
-- ============================================================================

-- 1. Integration mappings (register-to-register automation rules).
CREATE TABLE "integration_mappings" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"mapping_code" text NOT NULL,
	"source_register" text NOT NULL,
	"source_event" text NOT NULL,
	"destination_register" text NOT NULL,
	"trigger_stage" text NOT NULL,
	"validation_rules" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"approval_gate" text NOT NULL DEFAULT 'NONE',
	"sync_direction" text NOT NULL DEFAULT 'SOURCE_TO_DEST',
	"reconciliation_requirement" text,
	"active" boolean NOT NULL DEFAULT true,
	"effective_from" date NOT NULL,
	"effective_to" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "integration_mappings_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "integration_mappings_gate_check" CHECK (("approval_gate" = ANY (ARRAY['NONE'::text,'APPROVER_REQUIRED'::text,'TWO_PERSON'::text]))),
	CONSTRAINT "integration_mappings_direction_check" CHECK (("sync_direction" = ANY (ARRAY['SOURCE_TO_DEST'::text,'BIDIRECTIONAL'::text])))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "integration_mappings_code_uidx" ON "integration_mappings" ("tenant_id","mapping_code");--> statement-breakpoint

-- 2. Workbook register crosswalk.
CREATE TABLE "register_mappings" (
	"id" text PRIMARY KEY NOT NULL,
	"sheet_name" text NOT NULL,
	"sheet_group" text,
	"classification" text NOT NULL,
	"canonical_table" text,
	"owning_module" text NOT NULL,
	"source_of_truth_owner" text NOT NULL,
	"trigger_events" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"validation_requirements" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"approval_gates" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sync_direction" text NOT NULL DEFAULT 'SOURCE_TO_DEST',
	"reconciliation_requirement" text,
	"access_restrictions" text,
	"mapping_status" text NOT NULL DEFAULT 'PENDING_BASELINE_WORKBOOK',
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "register_mappings_class_check" CHECK (("classification" = ANY (ARRAY['MASTER_DATA'::text,'TRANSACTIONAL_REGISTER'::text,'SUBLEDGER'::text,'GL_INTERFACE'::text,'REPORTING_VIEW'::text,'CONTROL_REGISTER'::text,'REFERENCE_DATA'::text,'EVIDENCE_REGISTER'::text,'DASHBOARD'::text,'IMPORT_EXPORT_TEMPLATE'::text]))),
	CONSTRAINT "register_mappings_status_check" CHECK (("mapping_status" = ANY (ARRAY['MAPPED'::text,'PENDING_BASELINE_WORKBOOK'::text,'NOT_APPLICABLE'::text,'REJECTED'::text])))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "register_mappings_sheet_uidx" ON "register_mappings" ("sheet_name");--> statement-breakpoint

-- 3. Automation delivery state machine.
CREATE TABLE "automation_deliveries" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"event_id" text NOT NULL,
	"mapping_id" text REFERENCES "integration_mappings"("id"),
	"destination_register" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" text NOT NULL DEFAULT 'PENDING',
	"attempt_count" integer NOT NULL DEFAULT 0,
	"max_attempts" integer NOT NULL DEFAULT 5,
	"last_error" text,
	"delivered_record_ref" text,
	"replay_of_id" text REFERENCES "automation_deliveries"("id"),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"delivered_at" timestamp with time zone,
	CONSTRAINT "automation_deliveries_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "automation_deliveries_status_check" CHECK (("status" = ANY (ARRAY['PENDING'::text,'PROCESSING'::text,'DELIVERED'::text,'FAILED'::text,'DEAD_LETTER'::text,'REPLAYED'::text,'DISCARDED'::text]))),
	CONSTRAINT "automation_deliveries_attempts_check" CHECK (("attempt_count" >= 0 AND "attempt_count" <= "max_attempts"))
);
--> statement-breakpoint
-- At-most-once delivery per (event, destination): duplicate event delivery can
-- never create a duplicate destination record.
CREATE UNIQUE INDEX "automation_deliveries_idem_uidx" ON "automation_deliveries" ("idempotency_key");--> statement-breakpoint
CREATE INDEX "automation_deliveries_event_idx" ON "automation_deliveries" ("event_id");--> statement-breakpoint
CREATE INDEX "automation_deliveries_status_idx" ON "automation_deliveries" ("status");--> statement-breakpoint

-- 4. Reconciliation exceptions (detectable, recoverable, never silently lost).
CREATE TABLE "reconciliation_exceptions" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"domain" text NOT NULL,
	"reference" text NOT NULL,
	"description" text NOT NULL,
	"difference_amount" numeric(18, 2),
	"currency" text,
	"status" text NOT NULL DEFAULT 'OPEN',
	"detected_by" text NOT NULL DEFAULT 'ENGINE',
	"detected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"assigned_to" text,
	"resolution_ref" text,
	"resolved_at" timestamp with time zone,
	"evidence_ref" text,
	CONSTRAINT "reconciliation_exceptions_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "reconciliation_exceptions_domain_check" CHECK (("domain" = ANY (ARRAY['INTERCOMPANY'::text,'TAX'::text,'PAYROLL'::text,'BANK'::text,'CONSOLIDATION'::text,'AUTOMATION'::text,'OTHER'::text]))),
	CONSTRAINT "reconciliation_exceptions_status_check" CHECK (("status" = ANY (ARRAY['OPEN'::text,'IN_REVIEW'::text,'RESOLVED'::text,'WRITTEN_OFF_WITH_APPROVAL'::text]))),
	-- A closed exception must say what resolved it.
	CONSTRAINT "reconciliation_exceptions_resolution_check" CHECK (("status" <> 'RESOLVED' AND "status" <> 'WRITTEN_OFF_WITH_APPROVAL') OR ("resolution_ref" IS NOT NULL AND "resolved_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX "reconciliation_exceptions_domain_idx" ON "reconciliation_exceptions" ("tenant_id","domain","status");--> statement-breakpoint

-- 5. Canonical data dictionary.
CREATE TABLE "data_dictionary_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"canonical_id" text NOT NULL,
	"business_meaning" text NOT NULL,
	"data_type" text NOT NULL,
	"owner_role" text NOT NULL,
	"steward_role" text NOT NULL,
	"source_of_truth" text NOT NULL,
	"classification" text NOT NULL DEFAULT 'INTERNAL',
	"permitted_destinations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"validation_rules" text,
	"retention_rule" text,
	"legal_basis" text,
	"access_scope" text NOT NULL DEFAULT 'TENANT',
	"change_history" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text NOT NULL DEFAULT 'ACTIVE',
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "data_dictionary_entries_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "data_dictionary_entries_class_check" CHECK (("classification" = ANY (ARRAY['PUBLIC'::text,'INTERNAL'::text,'CONFIDENTIAL'::text,'RESTRICTED'::text,'HIGHLY_RESTRICTED'::text]))),
	CONSTRAINT "data_dictionary_entries_access_check" CHECK (("access_scope" = ANY (ARRAY['GLOBAL'::text,'TENANT'::text,'ENTITY'::text,'DEPARTMENT'::text]))),
	CONSTRAINT "data_dictionary_entries_status_check" CHECK (("status" = ANY (ARRAY['ACTIVE'::text,'SUPERSEDED'::text,'RETIRED'::text])))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "data_dictionary_entries_uidx" ON "data_dictionary_entries" ("tenant_id","canonical_id");--> statement-breakpoint

-- 6. Row Level Security — canonical tenant isolation from 0001.
ALTER TABLE "integration_mappings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "integration_mappings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "integration_mappings_tenant_isolation" ON "integration_mappings";--> statement-breakpoint
CREATE POLICY "integration_mappings_tenant_isolation" ON "integration_mappings"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

ALTER TABLE "automation_deliveries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "automation_deliveries" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "automation_deliveries_tenant_isolation" ON "automation_deliveries";--> statement-breakpoint
CREATE POLICY "automation_deliveries_tenant_isolation" ON "automation_deliveries"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

ALTER TABLE "reconciliation_exceptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reconciliation_exceptions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "reconciliation_exceptions_tenant_isolation" ON "reconciliation_exceptions";--> statement-breakpoint
CREATE POLICY "reconciliation_exceptions_tenant_isolation" ON "reconciliation_exceptions"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

ALTER TABLE "data_dictionary_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "data_dictionary_entries" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "data_dictionary_entries_tenant_isolation" ON "data_dictionary_entries";--> statement-breakpoint
CREATE POLICY "data_dictionary_entries_tenant_isolation" ON "data_dictionary_entries"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

-- register_mappings is global reference configuration (like standards_catalogue):
-- a tenant predicate would be meaningless. Runtime reads only; writes are
-- migration/admin actions. Write-refusal RLS survives privilege misclassification.
ALTER TABLE "register_mappings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "register_mappings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "register_mappings_read_only" ON "register_mappings";--> statement-breakpoint
CREATE POLICY "register_mappings_read_only" ON "register_mappings"
  FOR SELECT
  USING (true);--> statement-breakpoint

-- 7. Seed the BIEG-FMT international register crosswalk. The 131 baseline
--    workbook sheets are recorded as PENDING_BASELINE_WORKBOOK rows by the
--    workbook upgrade process; the canonical workbook file was not present in
--    the repository/workspace at implementation time.
INSERT INTO "register_mappings" ("id","sheet_name","sheet_group","classification","canonical_table","owning_module","source_of_truth_owner","trigger_events","validation_requirements","approval_gates","sync_direction","reconciliation_requirement","access_restrictions","mapping_status","notes") VALUES
('RMAP-INTL-001','Standards Register','A. International standards','REFERENCE_DATA','standards_catalogue','BEYU OS Governance','Group Governance / Compliance','[]','["official metadata only","verification status mandatory"]','[]','SOURCE_TO_DEST','Periodic re-verification against official sources','GLOBAL_READ_RUNTIME_READ_ONLY','MAPPED','Canonical framework metadata; runtime write-refused (0088).'),
('RMAP-INTL-002','Standards Applicability','A. International standards','CONTROL_REGISTER','standards_applicability','BEYU OS Governance','Group Governance / Compliance','["framework added","entity added","facts changed"]','["evidence reference required for APPLICABLE","reviewer and approver mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Review-date cycle enforcement','TENANT','MAPPED','No standard is auto-assigned; each row is a decided assessment.'),
('RMAP-INTL-003','Standards-to-Controls Mapping','A. International standards','CONTROL_REGISTER','standards_control_mappings','BEYU OS Governance','Group Governance / Internal Control','["control created","framework requirement changed"]','["control objective and testing method mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Deficiency follow-up cycle','TENANT','MAPPED','Traceability matrix: standard requirement -> control -> evidence.'),
('RMAP-INTL-004','IFRS & Reporting Standards Map','A. International standards','REFERENCE_DATA','standards_catalogue','Finance OS','Group Finance','[]','["effective dating mandatory"]','[]','SOURCE_TO_DEST','Edition verification cycle','GLOBAL_READ_RUNTIME_READ_ONLY','MAPPED','IFRS/IAS rows of the framework catalogue.'),
('RMAP-INTL-005','Accounting Policy Register','A. International standards','CONTROL_REGISTER','accounting_policy_register','Finance OS','Group Finance','["policy drafted","policy approved","policy superseded"]','["approval reference mandatory for ACTIVE"]','["TWO_PERSON"]','SOURCE_TO_DEST','Policy version currency','TENANT','MAPPED','Versioned policy choices; posting engines read policy state.'),
('RMAP-INTL-006','Entity Jurisdiction & Profile','A. International standards','MASTER_DATA','legal_entities','BEYU OS Governance','Group Governance','["entity added","jurisdiction changed"]','["registration and jurisdiction facts mandatory"]','["APPROVER_REQUIRED"]','BIDIRECTIONAL','Reconcile to corporate registry extracts','TENANT','MAPPED','Extends legal_entities + mcm legal entity profiles.'),
('RMAP-INTL-007','Group Consolidation Controls','A. International standards','CONTROL_REGISTER','standards_control_mappings','Finance OS','Group Finance','["consolidation control changed"]','["testing method mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Control test schedule','TENANT','MAPPED','Consolidation-specific control mappings.'),
('RMAP-INTL-008','Consolidation Scope Register','B. IFRS 10','CONTROL_REGISTER','consolidation_scope_register','Finance OS','Group Finance / Group Governance','["control assessment approved","control change event approved"]','["control assessment reference required for FULL_LINE_BY_LINE"]','["TWO_PERSON"]','SOURCE_TO_DEST','Scope vs control-assessment consistency','TENANT','MAPPED','IFRS 10 governed scope; never percentage-derived.'),
('RMAP-INTL-009','Ownership and Control Assessment','B. IFRS 10','CONTROL_REGISTER','control_assessments','Finance OS','Group Governance','["initial assessment","facts changed","reassessment due"]','["three-element evidence mandatory for CONTROL conclusions"]','["TWO_PERSON"]','SOURCE_TO_DEST','Supersession chain integrity','TENANT','MAPPED','Three-element IFRS 10 control model with factor evidence.'),
('RMAP-INTL-010','Investment Register','B. IFRS 10','MASTER_DATA','ownership_records','BEYU OS Governance','Group Governance','["ownership changed"]','["provenance mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Share-register reconciliation','TENANT','MAPPED','Reuses canonical ownership_records (core.ts).'),
('RMAP-INTL-011','Non-Controlling Interest','B. IFRS 10','CONTROL_REGISTER','non_controlling_interests','Finance OS','Group Finance','["scope changed","ownership changed"]','["measurement basis mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','NCI pct vs scope consistency','TENANT','MAPPED','NCI separately identifiable per investee.'),
('RMAP-INTL-012','Changes in Control','B. IFRS 10','CONTROL_REGISTER','control_change_events','Finance OS','Group Governance','["gain of control","loss of control","facts changed"]','["prior and new assessment references"]','["TWO_PERSON"]','SOURCE_TO_DEST','Workflow closure tracking','TENANT','MAPPED','Loss of control triggers governed workflow.'),
('RMAP-INTL-013','Group Consolidation Adjustments','B. IFRS 10','TRANSACTIONAL_REGISTER','consolidation_adjustments','Finance OS','Group Finance','["consolidation run computed"]','["source references mandatory","human approval before applied"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Adjustment totals vs run residual','TENANT','MAPPED','MCM substrate; analysis artefact, never a posting.'),
('RMAP-INTL-014','Consolidation Evidence','B. IFRS 10','EVIDENCE_REGISTER','documents','BEYU OS Governance','Group Finance','["assessment approved","run reviewed"]','["document reference mandatory"]','[]','SOURCE_TO_DEST','Evidence completeness review','TENANT','MAPPED','Evidence packs referenced by assessments and runs.'),
('RMAP-INTL-015','Consolidation Review and Approval','B. IFRS 10','CONTROL_REGISTER','consolidation_runs','Finance OS','Group Finance','["run prepared","run reviewed"]','["reviewer identity mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Review state vs run state','TENANT','MAPPED','MCM consolidation run review record.'),
('RMAP-INTL-016','Tax Knowledge Library','C. Tax','REFERENCE_DATA','tax_knowledge_sources','Finance OS Tax Intelligence','Group Tax','["source published","source superseded"]','["source URL and effective dating mandatory","verification status mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Source re-verification cycle','TENANT','MAPPED','Source-backed; Mainland/Zanzibar distinguished.'),
('RMAP-INTL-017','Tax Obligations and Registrations','C. Tax','CONTROL_REGISTER','tax_obligations','Finance OS Tax Intelligence','Group Tax','["registration made","return due","payment made"]','["authority and due date mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Filing deadline tracking','TENANT','MAPPED','Registrations, returns, payments, certificates, audits, disputes.'),
('RMAP-INTL-018','Tax Calendar and Filings','C. Tax','REPORTING_VIEW','tax_obligations','Finance OS Tax Intelligence','Group Tax','["obligation due date reached"]','[]','[]','SOURCE_TO_DEST','Deadline escalation','TENANT','MAPPED','Derived view over obligations; no autonomous filing.'),
('RMAP-INTL-019','Tax Determination Rules','C. Tax','REFERENCE_DATA','tax_determination_rules','Finance OS Tax Intelligence','Group Tax','["rule versioned","rule expired"]','["knowledge source reference mandatory","effective dating mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Rule currency vs source supersession','TENANT','MAPPED','Effective-dated; unverified sources rejected by engine.'),
('RMAP-INTL-020','Withholding Tax and Certificates','C. Tax','TRANSACTIONAL_REGISTER','tax_determinations','Finance OS Tax Intelligence','Group Tax','["wht determination recorded"]','["rule version snapshot mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Certificate register reconciliation','TENANT','MAPPED','Determinations carry reproducible computation traces.'),
('RMAP-INTL-021','Transfer Pricing and Related Parties','C. Tax','CONTROL_REGISTER','intercompany_agreements','Finance OS Tax Intelligence','Group Tax','["agreement recorded","tp review completed"]','["pricing basis mandatory"]','["TWO_PERSON"]','SOURCE_TO_DEST','Intercompany agreement coverage','TENANT','MAPPED','MCM agreements substrate + TP review state.'),
('RMAP-INTL-022','Tax Reconciliation and Risk','C. Tax','CONTROL_REGISTER','reconciliation_exceptions','Finance OS Tax Intelligence','Group Tax','["tax reconciliation run"]','["resolution reference mandatory to close"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Exception ageing','TENANT','MAPPED','Tax domain of the reconciliation exception register.'),
('RMAP-INTL-023','HCM Organisation and Position','D. HCM','MASTER_DATA','org_units','HCM','Group HR','["org change","position change"]','["entity binding mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Org tree consistency','TENANT','MAPPED','Reuses org_units + positions.'),
('RMAP-INTL-024','Global Workforce Assignments','D. HCM','MASTER_DATA','workforce_assignments','HCM','Group HR','["hire","secondment","transfer","termination"]','["assignment type and dates mandatory","one active primary per person"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Assignment overlap review','TENANT','MAPPED','Multi-entity assignments per Global Employee ID.'),
('RMAP-INTL-025','Employee Lifecycle and Access','D. HCM','CONTROL_REGISTER','employment_events','HCM','Group HR','["lifecycle event"]','["event evidence mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Access deprovisioning follow-up','TENANT_RESTRICTED','MAPPED','Sensitive; least-privilege by classification.'),
('RMAP-INTL-026','Payroll Controls and Reconciliation','D. HCM','SUBLEDGER','payroll_runs','HCM / Finance OS','Group HR + Group Finance','["payroll prepared","reviewed","authorized","paid","posted"]','["actor separation mandatory","GL journal reference mandatory to post"]','["TWO_PERSON"]','SOURCE_TO_DEST','Payroll-to-GL reconciliation','RESTRICTED','MAPPED','State machine with DB-enforced SoD.'),
('RMAP-INTL-027','Payroll Tax and Statutory Deductions','D. HCM','SUBLEDGER','payroll_run_lines','HCM / Finance OS Tax Intelligence','Group Payroll','["payroll line prepared","tax determination recorded"]','["arithmetic consistency mandatory","tax determination reference"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Deduction totals vs tax determinations','RESTRICTED','MAPPED','Deductions jsonb + linked tax determinations.'),
('RMAP-INTL-028','Global Delegation and Approval Matrix','E. Governance and assurance','CONTROL_REGISTER','admin_authority_delegations','BEYU OS Governance','Group Governance','["delegation granted","delegation revoked"]','["scope and expiry mandatory"]','["TWO_PERSON"]','SOURCE_TO_DEST','Delegation currency','TENANT','MAPPED','Reuses existing authority delegation substrate.'),
('RMAP-INTL-029','Internal Control Library','E. Governance and assurance','CONTROL_REGISTER','controls','BEYU OS Governance','Group Internal Control','["control created","risk changed"]','["control type and owner mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Control test schedule','TENANT','MAPPED','Reuses assurance controls.'),
('RMAP-INTL-030','Internal Control Testing','E. Governance and assurance','EVIDENCE_REGISTER','compliance_assessments','BEYU OS Governance','Group Internal Control','["test performed"]','["evidence reference mandatory","human confirmation mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Deficiency follow-up','TENANT','MAPPED','Assessment evidence; AI-assisted flags require human confirmation.'),
('RMAP-INTL-031','Audit Universe and Plan','E. Governance and assurance','CONTROL_REGISTER','risks','BEYU OS Governance','Internal Audit','["risk review","plan approved"]','["risk basis mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Plan vs universe coverage','TENANT','MAPPED','Risk-based audit planning over the risk register.'),
('RMAP-INTL-032','Audit Findings and Remediation','E. Governance and assurance','CONTROL_REGISTER','compliance_assessments','BEYU OS Governance','Internal Audit','["finding raised","remediation verified"]','["root cause and management response mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Closure validation','TENANT','MAPPED','Findings tracked with remediation and closure validation.'),
('RMAP-INTL-033','International Risk and Resilience','E. Governance and assurance','CONTROL_REGISTER','risks','BEYU OS Governance','Group Risk','["risk raised","risk reviewed"]','["inherent/residual scoring mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Risk appetite breach escalation','TENANT','MAPPED','Includes continuity risk; continuity_plans substrate exists.'),
('RMAP-INTL-034','ESG and Sustainability Metrics','E. Governance and assurance','REPORTING_VIEW','sector_metrics','BEYU OS Governance','Group Strategy','["metric recorded"]','["definition and unit mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Metric definition currency','TENANT','MAPPED','Metric definitions substrate exists; ESG scope pending policy.'),
('RMAP-INTL-035','Data Dictionary and Ownership','F. Data and automation','MASTER_DATA','data_dictionary_entries','BEYU OS Governance','Group Data Governance','["data element added","owner changed"]','["owner, steward and source of truth mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Dictionary vs schema drift review','TENANT','MAPPED','Canonical enterprise data dictionary.'),
('RMAP-INTL-036','Integration and Register Mapping','F. Data and automation','CONTROL_REGISTER','integration_mappings','BEYU OS Automation','Group Data Governance','["mapping added","mapping deactivated"]','["stage and gate definition mandatory"]','["TWO_PERSON"]','SOURCE_TO_DEST','Mapping coverage review','TENANT','MAPPED','Source/destination register automation rules.'),
('RMAP-INTL-037','Automation Event and Exception Log','F. Data and automation','EVIDENCE_REGISTER','automation_deliveries','BEYU OS Automation','Group Data Governance','["event delivered","delivery failed","delivery replayed"]','["idempotency key mandatory","attempt accounting mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Failed-delivery queue review','TENANT','MAPPED','Delivery state machine over governed events.'),
('RMAP-INTL-038','Records Retention and Evidence','F. Data and automation','CONTROL_REGISTER','retention_policies','BEYU OS Governance','Group Data Governance','["retention policy changed","legal hold placed"]','["policy version mandatory"]','["TWO_PERSON"]','SOURCE_TO_DEST','Retention enforcement testing','TENANT','MAPPED','Reuses retention_policies + retention service.'),
('RMAP-INTL-039','Group KPI and Metric Dictionary','F. Data and automation','REFERENCE_DATA','metric_definitions','BEYU OS Governance','Group Strategy','["kpi defined","kpi versioned"]','["formula, unit, scope and owner mandatory"]','["APPROVER_REQUIRED"]','SOURCE_TO_DEST','Definition consistency across entities','TENANT','MAPPED','Reuses metric_definitions.');--> statement-breakpoint
