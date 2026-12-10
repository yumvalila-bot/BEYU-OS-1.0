-- ============================================================================
-- 0091_tax_knowledge_and_group_accounting.sql
--
-- BIEG-FMT — PHASE 6 (Tax part) and PHASE 4 (group accounting foundation).
--
-- ADDITIVE. Reuses, never duplicates: tax_strategies / tax_strategy_assessments
-- (finance.ts), tax_return_drafts (0081), foundation_tax_rules (Foundation
-- programme rules), Tanzania tax computation engines (src/lib/finance), and
-- the MCM fx_rates table. What this adds is the governed, source-backed Tax
-- Knowledge and Tax Compliance substrate the mandate requires and the repo
-- lacked:
--
--   1. tax_knowledge_sources — the source-backed knowledge repository:
--      country, subnational jurisdiction (Mainland Tanzania and Zanzibar are
--      distinguished wherever treatment differs: TZ_MAINLAND / TZ_ZANZIBAR),
--      tax authority, tax category, instrument type, official reference,
--      publication / effective / expiry-or-supersession dates, source URL,
--      verification status, specialist reviewer, interpretation, affected
--      entities/transactions and approval history. Honesty constraint:
--      SOURCE_VERIFIED requires a named verifier and timestamp — an unverified
--      source can never present as verified.
--   2. tax_determination_rules — effective-dated determination rules (rate,
--      threshold, exemption, filing deadline, determination logic) that
--      REFERENCE a knowledge source and snapshot their parameters. The
--      determination engine selects by jurisdiction + transaction date and
--      REJECTS expired rules and rules whose source is unverified. No rate,
--      threshold, exemption or filing date is hardcoded in code.
--   3. tax_obligations — registrations, returns, filings, payments,
--      certificates, audits and disputes with due dates and status, feeding
--      the tax calendar and deadline escalation.
--   4. tax_determinations — transaction-level, reproducible tax determinations:
--      jurisdiction, legal entity, tax category, transaction date, applicable
--      rule + rule version snapshot, taxable base, calculation trace, source
--      reference and review status. No autonomous filing or payment execution:
--      these are records, not submissions.
--
--   5. group_chart_of_accounts + account_mappings — the group account layer
--      for consolidation reporting (entity ledger account -> group account,
--      effective-dated, approved). The group CoA is global reference data with
--      write-refused runtime RLS (the standards_catalogue / register_mappings
--      pattern).
--
-- BREAKPOINT DISCIPLINE: every statement is followed by exactly one
-- The statement-breakpoint marker follows every statement exactly once and never appears inside a comment.
-- ============================================================================

-- 1. Tax knowledge sources.
CREATE TABLE "tax_knowledge_sources" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"country_code" text NOT NULL,
	"subnational_jurisdiction" text,
	"tax_authority" text NOT NULL,
	"tax_category" text NOT NULL,
	"instrument_type" text NOT NULL,
	"title" text NOT NULL,
	"legal_reference" text,
	"publication_date" date,
	"effective_from" date NOT NULL,
	"effective_to" date,
	"superseded_by_id" text REFERENCES "tax_knowledge_sources"("id"),
	"source_url" text NOT NULL,
	"verification_status" text NOT NULL DEFAULT 'UNVERIFIED',
	"verified_by" text,
	"verified_at" timestamp with time zone,
	"specialist_reviewer" text,
	"interpretation" text,
	"affected_entities" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"affected_transactions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"approval_history" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tax_knowledge_sources_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "tax_knowledge_sources_category_check" CHECK (("tax_category" = ANY (ARRAY['CORPORATE_INCOME_TAX'::text,'VALUE_ADDED_TAX'::text,'WITHHOLDING_TAX'::text,'PAYROLL_TAX'::text,'EMPLOYMENT_CONTRIBUTIONS'::text,'CUSTOMS_DUTIES'::text,'EXCISE'::text,'STAMP_DUTIES'::text,'PROPERTY_LOCAL_TAX'::text,'CAPITAL_GAINS'::text,'TRANSFER_PRICING'::text,'INTERNATIONAL_TAX_TREATY'::text,'OTHER'::text]))),
	CONSTRAINT "tax_knowledge_sources_instrument_check" CHECK (("instrument_type" = ANY (ARRAY['LEGISLATION'::text,'REGULATION'::text,'OFFICIAL_GUIDANCE'::text,'CASE_LAW'::text,'TREATY'::text]))),
	CONSTRAINT "tax_knowledge_sources_jurisdiction_check" CHECK (("subnational_jurisdiction" IS NULL) OR ("subnational_jurisdiction" = ANY (ARRAY['TZ_MAINLAND'::text,'TZ_ZANZIBAR'::text,'OTHER'::text]))),
	CONSTRAINT "tax_knowledge_sources_verification_check" CHECK (("verification_status" = ANY (ARRAY['UNVERIFIED'::text,'SOURCE_RECORDED'::text,'SOURCE_VERIFIED'::text,'SUPERSEDED'::text,'DISPUTED'::text]))),
	-- A source can never present as verified without a named verifier + time.
	CONSTRAINT "tax_knowledge_sources_verified_evidence_check" CHECK (("verification_status" <> 'SOURCE_VERIFIED') OR ("verified_by" IS NOT NULL AND "verified_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX "tax_knowledge_sources_jurisdiction_idx" ON "tax_knowledge_sources" ("country_code","subnational_jurisdiction","tax_category");--> statement-breakpoint

-- 2. Tax determination rules (effective-dated, source-backed).
CREATE TABLE "tax_determination_rules" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"rule_code" text NOT NULL,
	"version" integer NOT NULL DEFAULT 1,
	"knowledge_source_id" text NOT NULL REFERENCES "tax_knowledge_sources"("id"),
	"country_code" text NOT NULL,
	"subnational_jurisdiction" text,
	"tax_category" text NOT NULL,
	"rule_kind" text NOT NULL,
	"parameters" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"computation_expression" text,
	"applies_to_transaction_types" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"effective_from" date NOT NULL,
	"effective_to" date,
	"status" text NOT NULL DEFAULT 'DRAFT',
	"created_by" text NOT NULL,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tax_determination_rules_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "tax_determination_rules_kind_check" CHECK (("rule_kind" = ANY (ARRAY['RATE'::text,'THRESHOLD'::text,'EXEMPTION'::text,'FILING_DEADLINE'::text,'DETERMINATION_LOGIC'::text]))),
	CONSTRAINT "tax_determination_rules_status_check" CHECK (("status" = ANY (ARRAY['DRAFT'::text,'VERIFIED'::text,'ACTIVE'::text,'EXPIRED'::text,'REJECTED'::text]))),
	CONSTRAINT "tax_determination_rules_approval_check" CHECK (("status" <> 'ACTIVE') OR ("approved_by" IS NOT NULL AND "approved_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "tax_determination_rules_code_ver_uidx" ON "tax_determination_rules" ("tenant_id","rule_code","version");--> statement-breakpoint
CREATE INDEX "tax_determination_rules_lookup_idx" ON "tax_determination_rules" ("country_code","subnational_jurisdiction","tax_category","effective_from");--> statement-breakpoint

-- 3. Tax obligations (registrations, returns, filings, payments, certificates,
--    audits, disputes).
CREATE TABLE "tax_obligations" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"country_code" text NOT NULL,
	"subnational_jurisdiction" text,
	"tax_category" text NOT NULL,
	"obligation_type" text NOT NULL,
	"reference" text NOT NULL,
	"description" text NOT NULL,
	"due_date" date,
	"period_code" text,
	"status" text NOT NULL DEFAULT 'OPEN',
	"filed_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"evidence_ref" text,
	"escalation_state" text NOT NULL DEFAULT 'NONE',
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tax_obligations_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "tax_obligations_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "tax_obligations_type_check" CHECK (("obligation_type" = ANY (ARRAY['REGISTRATION'::text,'RETURN'::text,'FILING'::text,'PAYMENT'::text,'CERTIFICATE'::text,'AUDIT'::text,'DISPUTE'::text]))),
	CONSTRAINT "tax_obligations_status_check" CHECK (("status" = ANY (ARRAY['OPEN'::text,'IN_PREPARATION'::text,'FILED'::text,'PAID'::text,'CLOSED'::text,'DISPUTED'::text,'OVERDUE'::text]))),
	CONSTRAINT "tax_obligations_escalation_check" CHECK (("escalation_state" = ANY (ARRAY['NONE'::text,'DUE_SOON'::text,'ESCALATED'::text,'BREACHED'::text])))
);
--> statement-breakpoint
CREATE INDEX "tax_obligations_due_idx" ON "tax_obligations" ("tenant_id","due_date");--> statement-breakpoint
CREATE INDEX "tax_obligations_entity_idx" ON "tax_obligations" ("legal_entity_id","tax_category");--> statement-breakpoint

-- 4. Tax determinations (transaction-level, reproducible).
CREATE TABLE "tax_determinations" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"transaction_ref" text NOT NULL,
	"transaction_date" date NOT NULL,
	"jurisdiction_code" text NOT NULL,
	"subnational_jurisdiction" text,
	"tax_category" text NOT NULL,
	"rule_id" text NOT NULL REFERENCES "tax_determination_rules"("id"),
	"rule_version" integer NOT NULL,
	"taxable_base" numeric(18, 2) NOT NULL,
	"tax_amount" numeric(18, 2) NOT NULL,
	"currency" text NOT NULL,
	"computation_trace" jsonb NOT NULL,
	"source_reference" text NOT NULL,
	"review_status" text NOT NULL DEFAULT 'PENDING_REVIEW',
	"recorded_by" text NOT NULL,
	"reviewed_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tax_determinations_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "tax_determinations_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "tax_determinations_review_check" CHECK (("review_status" = ANY (ARRAY['PENDING_REVIEW'::text,'REVIEWED'::text,'DISPUTED'::text,'SUPERSEDED'::text])))
);
--> statement-breakpoint
CREATE INDEX "tax_determinations_transaction_idx" ON "tax_determinations" ("tenant_id","transaction_ref");--> statement-breakpoint
CREATE INDEX "tax_determinations_rule_idx" ON "tax_determinations" ("rule_id");--> statement-breakpoint

-- 5. Group chart of accounts (global reference; write-refused for runtime).
CREATE TABLE "group_chart_of_accounts" (
	"code" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"ifrs_reference" text,
	"active" boolean NOT NULL DEFAULT true,
	CONSTRAINT "group_chart_of_accounts_category_check" CHECK (("category" = ANY (ARRAY['ASSET'::text,'LIABILITY'::text,'EQUITY'::text,'REVENUE'::text,'EXPENSE'::text])))
);
--> statement-breakpoint
ALTER TABLE "group_chart_of_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "group_chart_of_accounts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "group_chart_of_accounts_read_only" ON "group_chart_of_accounts";--> statement-breakpoint
CREATE POLICY "group_chart_of_accounts_read_only" ON "group_chart_of_accounts"
  FOR SELECT
  USING (true);--> statement-breakpoint

-- 6. Entity-to-group account mappings (effective-dated, approved).
CREATE TABLE "account_mappings" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"ledger_account_id" text NOT NULL REFERENCES "ledger_accounts"("id"),
	"group_account_code" text NOT NULL REFERENCES "group_chart_of_accounts"("code"),
	"effective_from" date NOT NULL,
	"effective_to" date,
	"status" text NOT NULL DEFAULT 'ACTIVE',
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_mappings_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "account_mappings_status_check" CHECK (("status" = ANY (ARRAY['DRAFT'::text,'ACTIVE'::text,'SUPERSEDED'::text])))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "account_mappings_uidx" ON "account_mappings" ("ledger_account_id","effective_from");--> statement-breakpoint

-- 7. Row Level Security — canonical tenant isolation from 0001.
ALTER TABLE "tax_knowledge_sources" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tax_knowledge_sources" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "tax_knowledge_sources_tenant_isolation" ON "tax_knowledge_sources";--> statement-breakpoint
CREATE POLICY "tax_knowledge_sources_tenant_isolation" ON "tax_knowledge_sources"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

ALTER TABLE "tax_determination_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tax_determination_rules" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "tax_determination_rules_tenant_isolation" ON "tax_determination_rules";--> statement-breakpoint
CREATE POLICY "tax_determination_rules_tenant_isolation" ON "tax_determination_rules"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

ALTER TABLE "tax_obligations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tax_obligations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "tax_obligations_tenant_isolation" ON "tax_obligations";--> statement-breakpoint
CREATE POLICY "tax_obligations_tenant_isolation" ON "tax_obligations"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

ALTER TABLE "tax_determinations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tax_determinations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "tax_determinations_tenant_isolation" ON "tax_determinations";--> statement-breakpoint
CREATE POLICY "tax_determinations_tenant_isolation" ON "tax_determinations"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

ALTER TABLE "account_mappings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "account_mappings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "account_mappings_tenant_isolation" ON "account_mappings";--> statement-breakpoint
CREATE POLICY "account_mappings_tenant_isolation" ON "account_mappings"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

-- 8. Group account seed rows (reference skeleton; entities map into it).
INSERT INTO "group_chart_of_accounts" ("code","name","category","ifrs_reference") VALUES
('G1000','Cash and cash equivalents','ASSET','IAS 7'),
('G1100','Trade and other receivables','ASSET','IFRS 15'),
('G1200','Inventories','ASSET','IAS 2'),
('G1500','Property, plant and equipment','ASSET','IAS 16'),
('G1700','Right-of-use assets','ASSET','IFRS 16'),
('G1900','Investments in subsidiaries','ASSET','IFRS 10 / IAS 27'),
('G1910','Investments in associates and joint ventures','ASSET','IAS 28'),
('G2000','Trade and other payables','LIABILITY','IAS 37'),
('G2100','Lease liabilities','LIABILITY','IFRS 16'),
('G2200','Tax payable','LIABILITY','IAS 12'),
('G2500','Borrowings','LIABILITY','IFRS 9'),
('G3000','Share capital','EQUITY','IAS 1'),
('G3100','Retained earnings','EQUITY','IAS 1'),
('G3200','Non-controlling interests','EQUITY','IFRS 10'),
('G3300','Foreign currency translation reserve','EQUITY','IAS 21'),
('G4000','Revenue from contracts with customers','REVENUE','IFRS 15'),
('G4900','Investment income','REVENUE','IAS 28'),
('G5000','Cost of sales','EXPENSE','IFRS 15'),
('G5100','Employee benefits expense','EXPENSE','IAS 19'),
('G5200','Depreciation and amortisation','EXPENSE','IAS 16 / IFRS 16'),
('G5300','Finance costs','EXPENSE','IAS 1 / IFRS 18'),
('G5400','Income tax expense','EXPENSE','IAS 12'),
('G5900','Other operating expenses','EXPENSE','IAS 1 / IFRS 18');--> statement-breakpoint
