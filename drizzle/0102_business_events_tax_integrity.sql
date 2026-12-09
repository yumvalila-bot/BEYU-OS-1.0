-- BEYU OS — Single-Entry business-event register and unified tax-integrity
-- registers (mandate: capture once, classify once, generate balanced
-- double-entry records automatically, synchronize authorized registers,
-- reconcile continuously, preserve a complete audit trail).
--
-- ADDITIVE. Creates the source-event register (business_events), the
-- jurisdiction-aware tax-event register (tax_events), the tax credit/
-- withholding/relief register (tax_credit_claims) and the duplicate-taxation
-- exception queue (duplicate_tax_reviews). It encodes NO tax rate, threshold,
-- deadline or relief: amounts and rule references arrive from the versioned
-- Tax Knowledge Engine (0091) or an explicit authority reference.
--
-- Duplicate-taxation doctrine (structural): every register carries a
-- deterministic idempotency key unique per tenant; a replayed capture or a
-- repeated register update creates nothing; legally distinct obligations
-- (different taxpayer, jurisdiction, subnational jurisdiction, tax type,
-- tax point or originating event) always remain separate rows; possible
-- duplicates become explainable human-review rows and are never silently
-- merged, deleted or suppressed.
--
-- The DDL below is the drizzle-kit generated form of the declared schema
-- (scripts/migration/snapshot.ts --seq=0102 --exclude=business-events.ts
-- --emit-sql). Everything after the generated block is hand-written:
-- closed-vocabulary CHECKs, append-only audit triggers, RLS, and
-- role-existence-guarded runtime grants (0088 clean-install pattern).

CREATE TABLE "business_events" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"jurisdiction_code" text NOT NULL,
	"subnational_jurisdiction" text,
	"source_system" text NOT NULL,
	"source_record_id" text NOT NULL,
	"event_type" text NOT NULL,
	"event_classification" text DEFAULT 'UNCLASSIFIED' NOT NULL,
	"event_date" date NOT NULL,
	"accounting_date" date NOT NULL,
	"tax_point_date" date,
	"currency" text NOT NULL,
	"amount_exact" numeric NOT NULL,
	"idempotency_key" text NOT NULL,
	"evidence_document_ids" jsonb DEFAULT '[]'::jsonb,
	"approval_ref" text,
	"delegation_ref" text,
	"status" text DEFAULT 'RECEIVED' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"supersedes_event_id" text,
	"created_by" text NOT NULL,
	"audit_ref" text NOT NULL,
	"created_at" text NOT NULL
);

--> statement-breakpoint
CREATE TABLE "duplicate_tax_reviews" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"domain" text NOT NULL,
	"candidate_refs" jsonb NOT NULL,
	"rule_basis" text NOT NULL,
	"match_basis" jsonb NOT NULL,
	"confidence" text NOT NULL,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"detected_by" text DEFAULT 'ENGINE' NOT NULL,
	"detected_at" text NOT NULL,
	"resolved_by" text,
	"resolved_at" text,
	"resolution_note" text,
	"evidence_refs" jsonb DEFAULT '[]'::jsonb
);

--> statement-breakpoint
CREATE TABLE "tax_credit_claims" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"credit_kind" text NOT NULL,
	"origin_tax_event_id" text NOT NULL,
	"reporting_period_ref" text NOT NULL,
	"claimed_amount_exact" numeric NOT NULL,
	"currency" text NOT NULL,
	"basis_text" text NOT NULL,
	"eligibility_rule_ref" text,
	"certificate_ref" text,
	"evidence_document_ids" jsonb DEFAULT '[]'::jsonb,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"created_by" text NOT NULL,
	"audit_ref" text NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);

--> statement-breakpoint
CREATE TABLE "tax_events" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"business_event_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"jurisdiction_code" text NOT NULL,
	"subnational_jurisdiction" text,
	"tax_registration_ref" text,
	"tax_type" text NOT NULL,
	"taxable_event_classification" text NOT NULL,
	"tax_point_date" date NOT NULL,
	"reporting_period_ref" text NOT NULL,
	"tax_base_exact" numeric NOT NULL,
	"rate_rule_id" text,
	"rate_rule_version" integer,
	"tax_amount_exact" numeric NOT NULL,
	"currency" text NOT NULL,
	"exemption_relief_basis" jsonb,
	"withholding_ref" text,
	"certificate_ref" text,
	"assessment_ref" text,
	"return_ref" text,
	"payment_ref" text,
	"filing_status" text DEFAULT 'NOT_FILED' NOT NULL,
	"payment_status" text DEFAULT 'NOT_APPLICABLE' NOT NULL,
	"reconciliation_status" text DEFAULT 'UNRECONCILED' NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"idempotency_key" text NOT NULL,
	"supersedes_tax_event_id" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text NOT NULL,
	"audit_ref" text NOT NULL,
	"created_at" text NOT NULL
);

--> statement-breakpoint
ALTER TABLE "business_events" ADD CONSTRAINT "business_events_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "business_events" ADD CONSTRAINT "business_events_legal_entity_id_legal_entities_id_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "duplicate_tax_reviews" ADD CONSTRAINT "duplicate_tax_reviews_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tax_credit_claims" ADD CONSTRAINT "tax_credit_claims_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tax_credit_claims" ADD CONSTRAINT "tax_credit_claims_legal_entity_id_legal_entities_id_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tax_credit_claims" ADD CONSTRAINT "tax_credit_claims_origin_tax_event_id_tax_events_id_fk" FOREIGN KEY ("origin_tax_event_id") REFERENCES "public"."tax_events"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tax_events" ADD CONSTRAINT "tax_events_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tax_events" ADD CONSTRAINT "tax_events_business_event_id_business_events_id_fk" FOREIGN KEY ("business_event_id") REFERENCES "public"."business_events"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tax_events" ADD CONSTRAINT "tax_events_legal_entity_id_legal_entities_id_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tax_events" ADD CONSTRAINT "tax_events_rate_rule_id_tax_determination_rules_id_fk" FOREIGN KEY ("rate_rule_id") REFERENCES "public"."tax_determination_rules"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "business_events_idem_uidx" ON "business_events" USING btree ("tenant_id","idempotency_key");
--> statement-breakpoint
CREATE UNIQUE INDEX "business_events_source_uidx" ON "business_events" USING btree ("tenant_id","source_system","source_record_id","event_type");
--> statement-breakpoint
CREATE INDEX "business_events_entity_idx" ON "business_events" USING btree ("tenant_id","legal_entity_id","event_date");
--> statement-breakpoint
CREATE INDEX "business_events_status_idx" ON "business_events" USING btree ("tenant_id","status");
--> statement-breakpoint
CREATE INDEX "duplicate_tax_reviews_status_idx" ON "duplicate_tax_reviews" USING btree ("tenant_id","domain","status");
--> statement-breakpoint
CREATE UNIQUE INDEX "tax_credit_claims_claim_uidx" ON "tax_credit_claims" USING btree ("tenant_id","legal_entity_id","credit_kind","origin_tax_event_id","reporting_period_ref");
--> statement-breakpoint
CREATE INDEX "tax_credit_claims_entity_idx" ON "tax_credit_claims" USING btree ("tenant_id","legal_entity_id","status");
--> statement-breakpoint
CREATE UNIQUE INDEX "tax_events_idem_uidx" ON "tax_events" USING btree ("tenant_id","idempotency_key");
--> statement-breakpoint
CREATE UNIQUE INDEX "tax_events_business_uidx" ON "tax_events" USING btree ("business_event_id","tax_type","jurisdiction_code","subnational_jurisdiction");
--> statement-breakpoint
CREATE INDEX "tax_events_entity_period_idx" ON "tax_events" USING btree ("tenant_id","legal_entity_id","reporting_period_ref");
--> statement-breakpoint
CREATE INDEX "tax_events_filing_idx" ON "tax_events" USING btree ("tenant_id","filing_status");
--> statement-breakpoint
CREATE INDEX "tax_events_payment_idx" ON "tax_events" USING btree ("tenant_id","payment_status");
--> statement-breakpoint
-- Closed vocabularies (mirror the schema module docs; the service layer adds
-- the semantic rules these cannot express).
ALTER TABLE "business_events" ADD CONSTRAINT "business_events_status_check" CHECK ("status" IN ('RECEIVED','CLASSIFIED','MAPPED','PARTIALLY_SYNCED','SYNCED','FAILED'));--> statement-breakpoint
ALTER TABLE "tax_events" ADD CONSTRAINT "tax_events_status_check" CHECK ("status" IN ('DRAFT','UNDER_REVIEW','RECOGNIZED','DISPUTED','SUPERSEDED'));--> statement-breakpoint
ALTER TABLE "tax_events" ADD CONSTRAINT "tax_events_filing_status_check" CHECK ("filing_status" IN ('NOT_REQUIRED','NOT_FILED','PREPARED','SUBMITTED','ACCEPTED','REJECTED','AMENDED'));--> statement-breakpoint
ALTER TABLE "tax_events" ADD CONSTRAINT "tax_events_payment_status_check" CHECK ("payment_status" IN ('NOT_APPLICABLE','PENDING','SUBMITTED_STATUS_UNKNOWN','CONFIRMED_SETTLED','FAILED','REFUNDED'));--> statement-breakpoint
ALTER TABLE "tax_events" ADD CONSTRAINT "tax_events_recon_status_check" CHECK ("reconciliation_status" IN ('UNRECONCILED','RECONCILED','DISPUTED'));--> statement-breakpoint
ALTER TABLE "tax_credit_claims" ADD CONSTRAINT "tax_credit_claims_kind_check" CHECK ("credit_kind" IN ('INPUT_VAT','WITHHOLDING','ADVANCE_TAX','REFUND','EXEMPTION_RELIEF','OTHER'));--> statement-breakpoint
ALTER TABLE "tax_credit_claims" ADD CONSTRAINT "tax_credit_claims_status_check" CHECK ("status" IN ('DRAFT','UNDER_REVIEW','CLAIMED','ALLOWED','DENIED','REVERSED'));--> statement-breakpoint
ALTER TABLE "duplicate_tax_reviews" ADD CONSTRAINT "duplicate_tax_reviews_domain_check" CHECK ("domain" IN ('TAX_EVENT','TAX_CREDIT','TAX_PAYMENT','BUSINESS_EVENT'));--> statement-breakpoint
ALTER TABLE "duplicate_tax_reviews" ADD CONSTRAINT "duplicate_tax_reviews_confidence_check" CHECK ("confidence" IN ('EXACT_IDENTITY','HIGH','MEDIUM','LOW'));--> statement-breakpoint
ALTER TABLE "duplicate_tax_reviews" ADD CONSTRAINT "duplicate_tax_reviews_status_check" CHECK ("status" IN ('OPEN','RESOLVED_DISTINCT','RESOLVED_DUPLICATE','ESCALATED'));--> statement-breakpoint
-- Append-only source-event and tax-event lineage: corrections are superseding
-- rows, never edits. A credit claim refuses deletion entirely.
CREATE OR REPLACE FUNCTION beyu_reject_tax_integrity_mutation() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION '% % is immutable, record a superseding row instead', TG_TABLE_NAME, OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  RAISE EXCEPTION '% % cannot be deleted, the lineage is append-only', TG_TABLE_NAME, OLD.id
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE OR REPLACE FUNCTION beyu_reject_credit_claim_deletion() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'tax credit claim % cannot be deleted, reverse it through its governed status path', OLD.id
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
-- Event rows are append-only in IDENTITY and AMOUNTS; their lifecycle STATUS
-- columns (processing / filing / payment / reconciliation) evolve under this
-- guard and every transition is recorded in event_status_history. DELETE is
-- refused everywhere; corrections are superseding rows, never edits.
CREATE OR REPLACE FUNCTION beyu_guard_event_row_mutation() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION '% % cannot be deleted, the lineage is append-only', TG_TABLE_NAME, OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_TABLE_NAME = 'business_events' THEN
    IF ROW(OLD.id, OLD.tenant_id, OLD.legal_entity_id, OLD.jurisdiction_code, OLD.subnational_jurisdiction,
           OLD.source_system, OLD.source_record_id, OLD.event_type, OLD.event_classification,
           OLD.event_date, OLD.accounting_date, OLD.tax_point_date, OLD.currency, OLD.amount_exact,
           OLD.idempotency_key, OLD.evidence_document_ids, OLD.approval_ref, OLD.delegation_ref,
           OLD.supersedes_event_id, OLD.created_by, OLD.audit_ref, OLD.created_at)
      IS DISTINCT FROM
      ROW(NEW.id, NEW.tenant_id, NEW.legal_entity_id, NEW.jurisdiction_code, NEW.subnational_jurisdiction,
           NEW.source_system, NEW.source_record_id, NEW.event_type, NEW.event_classification,
           NEW.event_date, NEW.accounting_date, NEW.tax_point_date, NEW.currency, NEW.amount_exact,
           NEW.idempotency_key, NEW.evidence_document_ids, NEW.approval_ref, NEW.delegation_ref,
           NEW.supersedes_event_id, NEW.created_by, NEW.audit_ref, NEW.created_at) THEN
      RAISE EXCEPTION 'business event % identity and amounts are immutable, record a superseding event', OLD.id
        USING ERRCODE = 'restrict_violation';
    END IF;
  ELSIF TG_TABLE_NAME = 'tax_events' THEN
    IF ROW(OLD.id, OLD.tenant_id, OLD.business_event_id, OLD.legal_entity_id, OLD.jurisdiction_code,
           OLD.subnational_jurisdiction, OLD.tax_registration_ref, OLD.tax_type, OLD.taxable_event_classification,
           OLD.tax_point_date, OLD.reporting_period_ref, OLD.tax_base_exact, OLD.rate_rule_id, OLD.rate_rule_version,
           OLD.tax_amount_exact, OLD.currency, OLD.exemption_relief_basis, OLD.withholding_ref, OLD.certificate_ref,
           OLD.assessment_ref, OLD.return_ref, OLD.payment_ref, OLD.idempotency_key, OLD.supersedes_tax_event_id,
           OLD.created_by, OLD.audit_ref, OLD.created_at)
      IS DISTINCT FROM
      ROW(NEW.id, NEW.tenant_id, NEW.business_event_id, NEW.legal_entity_id, NEW.jurisdiction_code,
           NEW.subnational_jurisdiction, NEW.tax_registration_ref, NEW.tax_type, NEW.taxable_event_classification,
           NEW.tax_point_date, NEW.reporting_period_ref, NEW.tax_base_exact, NEW.rate_rule_id, NEW.rate_rule_version,
           NEW.tax_amount_exact, NEW.currency, NEW.exemption_relief_basis, NEW.withholding_ref, NEW.certificate_ref,
           NEW.assessment_ref, NEW.return_ref, NEW.payment_ref, NEW.idempotency_key, NEW.supersedes_tax_event_id,
           NEW.created_by, NEW.audit_ref, NEW.created_at) THEN
      RAISE EXCEPTION 'tax event % identity and amounts are immutable, record a superseding tax event', OLD.id
        USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  IF NEW.version < OLD.version THEN
    RAISE EXCEPTION '% % version cannot decrease', TG_TABLE_NAME, OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
DROP TRIGGER IF EXISTS beyu_business_event_immutable ON "business_events";--> statement-breakpoint
CREATE TRIGGER beyu_business_event_immutable BEFORE UPDATE OR DELETE ON "business_events" FOR EACH ROW EXECUTE FUNCTION beyu_guard_event_row_mutation();--> statement-breakpoint
DROP TRIGGER IF EXISTS beyu_tax_event_immutable ON "tax_events";--> statement-breakpoint
CREATE TRIGGER beyu_tax_event_immutable BEFORE UPDATE OR DELETE ON "tax_events" FOR EACH ROW EXECUTE FUNCTION beyu_guard_event_row_mutation();--> statement-breakpoint
DROP TRIGGER IF EXISTS beyu_credit_claim_no_delete ON "tax_credit_claims";--> statement-breakpoint
CREATE TRIGGER beyu_credit_claim_no_delete BEFORE DELETE ON "tax_credit_claims" FOR EACH ROW EXECUTE FUNCTION beyu_reject_credit_claim_deletion();--> statement-breakpoint
--> statement-breakpoint
--> statement-breakpoint
CREATE TABLE "event_status_history" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"domain" text NOT NULL,
	"event_id" text NOT NULL,
	"from_status" text,
	"to_status" text NOT NULL,
	"actor_party_id" text NOT NULL,
	"reason" text,
	"evidence_ref" text,
	"created_at" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_status_history" ADD CONSTRAINT "event_status_history_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_status_history" ADD CONSTRAINT "event_status_history_domain_check" CHECK ("domain" IN ('BUSINESS_EVENT','TAX_EVENT','TAX_CREDIT'));--> statement-breakpoint
CREATE INDEX "event_status_history_event_idx" ON "event_status_history" USING btree ("tenant_id","event_id","created_at");--> statement-breakpoint
DROP TRIGGER IF EXISTS beyu_event_status_history_immutable ON "event_status_history";--> statement-breakpoint
CREATE TRIGGER beyu_event_status_history_immutable BEFORE UPDATE OR DELETE ON "event_status_history" FOR EACH ROW EXECUTE FUNCTION beyu_reject_tax_integrity_mutation();--> statement-breakpoint
ALTER TABLE "event_status_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "event_status_history" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "event_status_history_tenant_isolation" ON "event_status_history";--> statement-breakpoint
CREATE POLICY "event_status_history_tenant_isolation" ON "event_status_history" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint
--> statement-breakpoint
-- RLS: tenant isolation on every register (children scope through parents).
ALTER TABLE "business_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "business_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "business_events_tenant_isolation" ON "business_events";--> statement-breakpoint
CREATE POLICY "business_events_tenant_isolation" ON "business_events" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint
ALTER TABLE "tax_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tax_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "tax_events_tenant_isolation" ON "tax_events";--> statement-breakpoint
CREATE POLICY "tax_events_tenant_isolation" ON "tax_events" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint
ALTER TABLE "tax_credit_claims" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tax_credit_claims" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "tax_credit_claims_tenant_isolation" ON "tax_credit_claims";--> statement-breakpoint
CREATE POLICY "tax_credit_claims_tenant_isolation" ON "tax_credit_claims" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint
ALTER TABLE "duplicate_tax_reviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "duplicate_tax_reviews" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "duplicate_tax_reviews_tenant_isolation" ON "duplicate_tax_reviews";--> statement-breakpoint
CREATE POLICY "duplicate_tax_reviews_tenant_isolation" ON "duplicate_tax_reviews" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint
-- Role-existence-guarded runtime grants (0088 clean-install pattern).
DO $$
DECLARE t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'beyu_runtime') THEN
    FOREACH t IN ARRAY ARRAY['business_events','tax_events','tax_credit_claims','duplicate_tax_reviews','event_status_history'] LOOP
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO beyu_runtime', t);
    END LOOP;
  END IF;
END $$;--> statement-breakpoint
--> statement-breakpoint
-- Register crosswalk against the 131-sheet baseline sample (the user-provided
-- PDF conversion recorded in workbook/X10THINK_MASTER_131_SHEET_MANIFEST.md,
-- 2026-12-09). Exact worksheet-name matches are MAPPED with their sheet order;
-- every other pending row keeps PENDING_BASELINE_WORKBOOK with the recorded
-- inventory note — promotion to MAPPED requires per-sheet review, and nothing
-- here is marked independently verified.
UPDATE "register_mappings" SET "mapping_status" = 'MAPPED', "notes" = 'Crosswalked to the user-provided 131-sheet PDF conversion sample (2026-12-09, workbook/X10THINK_MASTER_131_SHEET_CONVERSION_SAMPLE.pdf): worksheet order 30 (exact name match). xlsx-level formula reconciliation still pending the original binary.' WHERE "sheet_name" = 'Bank Accounts' AND "mapping_status" = 'PENDING_BASELINE_WORKBOOK';--> statement-breakpoint
UPDATE "register_mappings" SET "mapping_status" = 'MAPPED', "notes" = 'Crosswalked to the user-provided 131-sheet PDF conversion sample (2026-12-09, workbook/X10THINK_MASTER_131_SHEET_CONVERSION_SAMPLE.pdf): worksheet order 31 (exact name match). xlsx-level formula reconciliation still pending the original binary.' WHERE "sheet_name" = 'Bank Transactions' AND "mapping_status" = 'PENDING_BASELINE_WORKBOOK';--> statement-breakpoint
UPDATE "register_mappings" SET "notes" = '131-sheet baseline inventory recorded in workbook/X10THINK_MASTER_131_SHEET_MANIFEST.md (user-provided PDF conversion sample, 2026-12-09). No exact worksheet-name match in the sample; per-sheet crosswalk review required before MAPPED.' WHERE "mapping_status" = 'PENDING_BASELINE_WORKBOOK';
--> statement-breakpoint
-- Single-Entry Multi-Register mappings for the new registers (idempotent).
INSERT INTO "register_mappings" ("id","sheet_name","sheet_group","classification","canonical_table","owning_module","source_of_truth_owner","trigger_events","validation_requirements","approval_gates")
SELECT v.id, v.sheet_name, v.sheet_group, v.classification, v.canonical_table, v.owning_module, v.source_of_truth_owner, v.trigger_events::jsonb, v.validation_requirements::jsonb, v.approval_gates::jsonb
FROM (VALUES
  ('RMAP-EVT-001','Business Events','Finance','TRANSACTIONAL_REGISTER','business_events','event-engine','Finance OS (single authoritative source capture)','["BUSINESS_EVENT_CAPTURED","BUSINESS_EVENT_CLASSIFIED","BUSINESS_EVENT_SUPERSEDED"]','["idempotent capture","stable global identity","source system + record id mandatory","exact monetary value","complete audit lineage"]','["FINANCE_CONTROLLER"]'),
  ('RMAP-EVT-002','Tax Events','Tax','SUBLEDGER','tax_events','tax-engine','Tax Knowledge Engine (jurisdiction rules)','["TAX_EVENT_RECORDED","TAX_EVENT_RECOGNIZED","TAX_EVENT_SUPERSEDED"]','["originating business event mandatory","jurisdiction and subnational mandatory","rule version or authority reference mandatory","no hardcoded rates","Mainland TZ and Zanzibar distinguishable"]','["TAX_AUTHORITY_REVIEW"]'),
  ('RMAP-EVT-003','Tax Credit Claims','Tax','SUBLEDGER','tax_credit_claims','tax-engine','Tax (credits, withholding, reliefs)','["TAX_CREDIT_CLAIMED","TAX_CREDIT_ALLOWED","TAX_CREDIT_DENIED","TAX_CREDIT_REVERSED"]','["one claim per taxpayer/origin/kind/period","legal basis mandatory","certificate reference when applicable","no automatic recovery assumption"]','["TAX_AUTHORITY_REVIEW"]'),
  ('RMAP-EVT-004','Duplicate Tax Reviews','Tax','CONTROL_REGISTER','duplicate_tax_reviews','tax-engine','Tax (human resolution)','["DUPLICATE_TAX_CANDIDATE_DETECTED","DUPLICATE_TAX_REVIEW_RESOLVED"]','["explainable match basis mandatory","amount/date similarity alone never suppresses","uncertain cases require human review","never silently delete or merge"]','["TAX_AUTHORITY_REVIEW"]')
) AS v(id, sheet_name, sheet_group, classification, canonical_table, owning_module, source_of_truth_owner, trigger_events, validation_requirements, approval_gates)
WHERE NOT EXISTS (SELECT 1 FROM "register_mappings" rm WHERE rm."id" = v.id);
