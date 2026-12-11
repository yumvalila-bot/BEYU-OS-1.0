-- ============================================================================
-- 0098_trust_savings_investments_income.sql
--
-- BEYU OS — BeYu Family Trust: savings, wealth-preservation, investment
-- portfolio and income/capital classification registers (PR #145 continuation,
-- X10THINK mandate workstream ONE, §6.2–§6.4).
--
-- ADDITIVE. The Trust governance plane already exists (0041: trust_instruments,
-- trust_provisions, trust_decisions, trust_distributions on top of
-- legal_entities / entity_appointments / beneficiaries / documents /
-- resolutions). The Family Office capital registers (family_investments etc.)
-- are FAMILY-OFFICE level and are NOT the Trust's own books. This migration
-- adds the TRUST-OWNED financial registers the mandate requires, keeping the
-- Trust separate from operating companies and from the Family Office:
--
--   1. trust_savings_accounts   — trust-owned savings / term / fixed deposits
--                                 and cash reserves with maturity schedules,
--                                 interest, restriction state and evidence.
--   2. trust_savings_movements  — append-only movement ledger (deposits,
--                                 withdrawals, interest, rollovers) with an
--                                 idempotency key that makes duplicates
--                                 impossible.
--   3. trust_reserve_targets   — savings / capital-preservation / liquidity
--                                 objectives. A plan is NOT a bank mandate:
--                                 nothing here authorises a deposit, renewal
--                                 or withdrawal.
--   4. trust_investment_holdings — the Trust Investment Portfolio (mandate
--                                 §6.3): legal owner, jurisdiction, cost
--                                 basis, valuation method, realized proceeds,
--                                 unrealized value, restrictions, source
--                                 documents, approval evidence.
--   5. trust_investment_valuations — append-only valuation events. Valuations
--                                 are UNREALIZED by construction: there is no
--                                 column here that can move value into
--                                 realized/distributable cash.
--   6. trust_investment_income_events — dividends, interest, rentals,
--                                 realized gains/losses and fees per holding,
--                                 realized-flagged and idempotency-keyed.
--   7. trust_income_events      — trust-level receipt classification (mandate
--                                 §6.4): CAPITAL vs INCOME is an EXPLICIT,
--                                 evidence-backed classification decision
--                                 (deed clause / approved policy / legal
--                                 opinion / trustee resolution) — receipts are
--                                 never automatically classified.
--
-- GOVERNANCE BOUNDARIES
--   * All money amounts are `numeric(38,0)` MINOR units (deterministic integer
--     arithmetic, same convention as the two waterfall engines).
--   * No table authorises a payment, bank operation or journal entry.
--     `approval_evidence_ref` / `evidence_ref` reference the document registry;
--     CAP_POSTING is untouched. A plan or calculation is never a payment
--     authorisation.
--   * No hardcoded rates, hurdles or returns: `interest_rate_bps` is a bank-
--     quoted attribute recorded with evidence, never a platform constant.
--   * Unrealized valuations cannot flow into `trust_income_events` as
--     distributable income: income events require their own evidence and a
--     `realized` flag; valuation rows have no realized flag at all.
--
-- ISOLATION: every table carries tenant_id; RLS enabled + forced with the
-- canonical `beyu_tenant_ids() OR beyu_global_scope()` fail-closed policy
-- (drizzle/0001 convention). Runtime role gets DML only. Default
-- classification HIGHLY_RESTRICTED at the data layer (family/trust privacy
-- article) — enforced by the service/API permission gates.
-- ============================================================================

CREATE TABLE "trust_savings_accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"trust_entity_id" text NOT NULL,
	"account_label" text NOT NULL,
	"account_kind" text NOT NULL,
	"bank_name" text NOT NULL,
	"bank_account_ref" text NOT NULL,
	"currency" text NOT NULL,
	"principal_minor" numeric(38, 0) NOT NULL DEFAULT 0,
	"accrued_interest_minor" numeric(38, 0) NOT NULL DEFAULT 0,
	"restriction_kind" text NOT NULL DEFAULT 'UNRESTRICTED',
	"restriction_ref" text,
	"opens_on" date,
	"maturity_on" date,
	"renewal_policy" text NOT NULL DEFAULT 'REQUIRES_TRUSTEE_APPROVAL',
	"interest_rate_bps" integer,
	"rate_evidence_ref" text,
	"evidence_ref" text NOT NULL,
	"status" text NOT NULL DEFAULT 'OPEN',
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trust_savings_accounts_kind_check" CHECK ("account_kind" IN ('SAVINGS','TERM_DEPOSIT','FIXED_DEPOSIT','CASH_RESERVE','EMERGENCY_RESERVE')),
	CONSTRAINT "trust_savings_accounts_restriction_check" CHECK ("restriction_kind" IN ('UNRESTRICTED','RESTRICTED','COMMITTED')),
	CONSTRAINT "trust_savings_accounts_renewal_check" CHECK ("renewal_policy" IN ('NONE','AUTO_RENEW','REQUIRES_TRUSTEE_APPROVAL')),
	CONSTRAINT "trust_savings_accounts_status_check" CHECK ("status" IN ('OPEN','MATURED','RENEWED','WITHDRAWN','CLOSED')),
	CONSTRAINT "trust_savings_accounts_restriction_ref_check" CHECK (("restriction_kind" = 'UNRESTRICTED') OR ("restriction_ref" IS NOT NULL)),
	CONSTRAINT "trust_savings_accounts_rate_evidence_check" CHECK (("interest_rate_bps" IS NULL) OR ("rate_evidence_ref" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "trust_savings_movements" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"savings_account_id" text NOT NULL,
	"movement_kind" text NOT NULL,
	"amount_minor" numeric(38, 0) NOT NULL,
	"currency" text NOT NULL,
	"effective_on" date NOT NULL,
	"purpose_ref" text,
	"evidence_ref" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"recorded_by" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trust_savings_movements_kind_check" CHECK ("movement_kind" IN ('DEPOSIT','WITHDRAWAL','INTEREST_ACCRUAL','INTEREST_PAID','RENEWAL_ROLLOVER','FEE','ADJUSTMENT')),
	CONSTRAINT "trust_savings_movements_idem_uidx" UNIQUE ("tenant_id", "idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "trust_reserve_targets" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"trust_entity_id" text NOT NULL,
	"target_kind" text NOT NULL,
	"target_minor" numeric(38, 0) NOT NULL,
	"floor_minor" numeric(38, 0) NOT NULL DEFAULT 0,
	"currency" text NOT NULL,
	"horizon_note" text,
	"objective_note" text,
	"status" text NOT NULL DEFAULT 'PROPOSED',
	"approval_ref" text,
	"approved_by" text,
	"evidence_ref" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trust_reserve_targets_kind_check" CHECK ("target_kind" IN ('EMERGENCY_RESERVE','LIQUIDITY','CAPITAL_PRESERVATION','EDUCATION','WELFARE','OTHER_APPROVED')),
	CONSTRAINT "trust_reserve_targets_status_check" CHECK ("status" IN ('PROPOSED','APPROVED','SUPERSEDED','WITHDRAWN')),
	CONSTRAINT "trust_reserve_targets_approval_check" CHECK (("status" <> 'APPROVED') OR (("approval_ref" IS NOT NULL) AND ("approved_by" IS NOT NULL)))
);
--> statement-breakpoint
CREATE TABLE "trust_investment_holdings" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"trust_entity_id" text NOT NULL,
	"holding_ref" text NOT NULL,
	"instrument_kind" text NOT NULL,
	"instrument_name" text NOT NULL,
	"jurisdiction_code" text,
	"acquisition_date" date,
	"cost_basis_minor" numeric(38, 0) NOT NULL DEFAULT 0,
	"currency" text NOT NULL,
	"valuation_method" text NOT NULL,
	"latest_valuation_minor" numeric(38, 0) NOT NULL DEFAULT 0,
	"latest_valuation_date" date,
	"realized_proceeds_minor" numeric(38, 0) NOT NULL DEFAULT 0,
	"restrictions_note" text,
	"source_documents_ref" text NOT NULL,
	"approval_evidence_ref" text NOT NULL,
	"status" text NOT NULL DEFAULT 'PROPOSED',
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trust_investment_holdings_kind_check" CHECK ("instrument_kind" IN ('LISTED_SECURITY','BOND','FIXED_INCOME','COLLECTIVE_INVESTMENT_SCHEME','REAL_ESTATE','PRIVATE_EQUITY','DIRECT_COMPANY','JOINT_VENTURE','ALTERNATIVE','OTHER_APPROVED')),
	CONSTRAINT "trust_investment_holdings_method_check" CHECK ("valuation_method" IN ('MARKET_QUOTE','INDEPENDENT_VALUATION','NAV','COST','APPRAISAL','OTHER_APPROVED')),
	CONSTRAINT "trust_investment_holdings_status_check" CHECK ("status" IN ('PROPOSED','APPROVED','ACQUIRED','DISPOSED','WRITTEN_OFF')),
	CONSTRAINT "trust_investment_holdings_ref_uidx" UNIQUE ("tenant_id", "holding_ref")
);
--> statement-breakpoint
CREATE TABLE "trust_investment_valuations" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"holding_id" text NOT NULL,
	"valuation_date" date NOT NULL,
	"value_minor" numeric(38, 0) NOT NULL,
	"currency" text NOT NULL,
	"valuation_method" text NOT NULL,
	"valuer_note" text,
	"evidence_ref" text NOT NULL,
	"recorded_by" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trust_investment_valuations_method_check" CHECK ("valuation_method" IN ('MARKET_QUOTE','INDEPENDENT_VALUATION','NAV','COST','APPRAISAL','OTHER_APPROVED'))
);
--> statement-breakpoint
CREATE TABLE "trust_investment_income_events" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"holding_id" text NOT NULL,
	"event_kind" text NOT NULL,
	"amount_minor" numeric(38, 0) NOT NULL,
	"currency" text NOT NULL,
	"effective_on" date NOT NULL,
	"realized" boolean NOT NULL,
	"evidence_ref" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"recorded_by" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trust_investment_income_events_kind_check" CHECK ("event_kind" IN ('DIVIDEND','INTEREST','RENTAL','DISTRIBUTION','REALIZED_GAIN','REALIZED_LOSS','FEE','EXPENSE','WITHHOLDING')),
	CONSTRAINT "trust_investment_income_events_realized_check" CHECK (("event_kind" NOT IN ('REALIZED_GAIN','REALIZED_LOSS')) OR ("realized" = TRUE)),
	CONSTRAINT "trust_investment_income_events_idem_uidx" UNIQUE ("tenant_id", "idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "trust_income_events" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"trust_entity_id" text NOT NULL,
	"event_kind" text NOT NULL,
	"classification" text NOT NULL,
	"amount_minor" numeric(38, 0) NOT NULL,
	"currency" text NOT NULL,
	"effective_on" date NOT NULL,
	"source_ref" text,
	"evidence_ref" text NOT NULL,
	"classification_basis" text NOT NULL,
	"basis_ref" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"recorded_by" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trust_income_events_kind_check" CHECK ("event_kind" IN ('CAPITAL_CONTRIBUTION','INTEREST','DIVIDEND','RENTAL','BUSINESS_DISTRIBUTION','INVESTMENT_PROCEEDS','CAPITAL_GAIN','INHERITANCE','OTHER_PERMITTED')),
	CONSTRAINT "trust_income_events_classification_check" CHECK ("classification" IN ('CAPITAL','INCOME')),
	CONSTRAINT "trust_income_events_basis_check" CHECK ("classification_basis" IN ('DEED_CLAUSE','APPROVED_POLICY','LEGAL_OPINION','TRUSTEE_RESOLUTION')),
	CONSTRAINT "trust_income_events_idem_uidx" UNIQUE ("tenant_id", "idempotency_key")
);
--> statement-breakpoint
ALTER TABLE "trust_savings_movements" ADD CONSTRAINT "trust_savings_movements_account_fk" FOREIGN KEY ("savings_account_id") REFERENCES "public"."trust_savings_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_investment_valuations" ADD CONSTRAINT "trust_investment_valuations_holding_fk" FOREIGN KEY ("holding_id") REFERENCES "public"."trust_investment_holdings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_investment_income_events" ADD CONSTRAINT "trust_investment_income_events_holding_fk" FOREIGN KEY ("holding_id") REFERENCES "public"."trust_investment_holdings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trust_investment_valuations_holding_idx" ON "trust_investment_valuations" ("holding_id");--> statement-breakpoint
CREATE INDEX "trust_investment_income_events_holding_idx" ON "trust_investment_income_events" ("holding_id");--> statement-breakpoint

ALTER TABLE "trust_savings_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "trust_savings_accounts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "trust_savings_accounts_tenant_isolation" ON "trust_savings_accounts";--> statement-breakpoint
CREATE POLICY "trust_savings_accounts_tenant_isolation" ON "trust_savings_accounts" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint
ALTER TABLE "trust_savings_movements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "trust_savings_movements" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "trust_savings_movements_tenant_isolation" ON "trust_savings_movements";--> statement-breakpoint
CREATE POLICY "trust_savings_movements_tenant_isolation" ON "trust_savings_movements" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint
ALTER TABLE "trust_reserve_targets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "trust_reserve_targets" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "trust_reserve_targets_tenant_isolation" ON "trust_reserve_targets";--> statement-breakpoint
CREATE POLICY "trust_reserve_targets_tenant_isolation" ON "trust_reserve_targets" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint
ALTER TABLE "trust_investment_holdings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "trust_investment_holdings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "trust_investment_holdings_tenant_isolation" ON "trust_investment_holdings";--> statement-breakpoint
CREATE POLICY "trust_investment_holdings_tenant_isolation" ON "trust_investment_holdings" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint
ALTER TABLE "trust_investment_valuations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "trust_investment_valuations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "trust_investment_valuations_tenant_isolation" ON "trust_investment_valuations";--> statement-breakpoint
CREATE POLICY "trust_investment_valuations_tenant_isolation" ON "trust_investment_valuations" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint
ALTER TABLE "trust_investment_income_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "trust_investment_income_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "trust_investment_income_events_tenant_isolation" ON "trust_investment_income_events";--> statement-breakpoint
CREATE POLICY "trust_investment_income_events_tenant_isolation" ON "trust_investment_income_events" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint
ALTER TABLE "trust_income_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "trust_income_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "trust_income_events_tenant_isolation" ON "trust_income_events";--> statement-breakpoint
CREATE POLICY "trust_income_events_tenant_isolation" ON "trust_income_events" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint

-- Runtime grants are role-existence-guarded exactly as in 0088: the beyu_runtime
-- role is provisioned by scripts/setup-db-role.ts AFTER migrations run, so a
-- bare GRANT fails a from-scratch clean install with SQLSTATE 42704
-- (role "beyu_runtime" does not exist). See the 0088 standards_catalogue block.
DO $$
DECLARE t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'beyu_runtime') THEN
    FOREACH t IN ARRAY ARRAY['trust_savings_accounts','trust_savings_movements','trust_reserve_targets','trust_investment_holdings','trust_investment_valuations','trust_investment_income_events','trust_income_events'] LOOP
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO beyu_runtime', t);
    END LOOP;
  END IF;
END $$;--> statement-breakpoint

-- Single-Entry Multi-Register mappings for the new registers (idempotent).
INSERT INTO "register_mappings" ("id","sheet_name","sheet_group","classification","canonical_table","owning_module","source_of_truth_owner","trigger_events","validation_requirements","approval_gates")
SELECT v.id, v.sheet_name, v.sheet_group, v.classification, v.canonical_table, v.owning_module, v.source_of_truth_owner, v.trigger_events::jsonb, v.validation_requirements::jsonb, v.approval_gates::jsonb
FROM (VALUES
  ('RMAP-TRUST-001','Trust Savings Accounts','Family Trust','CONTROL_REGISTER','trust_savings_accounts','family-trust','BeYu Family Trust trustees','["TRUST_SAVINGS_ACCOUNT_OPENED"]','["Evidence reference mandatory; rates only with evidence; restriction state explicit"]','["TRUSTEE_APPROVAL"]'),
  ('RMAP-TRUST-002','Trust Savings Movements','Family Trust','TRANSACTIONAL_REGISTER','trust_savings_movements','family-trust','BeYu Family Trust trustees','["TRUST_SAVINGS_MOVEMENT_RECORDED"]','["Idempotency key mandatory; append-only"]','["NO_PAYMENT_AUTHORIZATION"]'),
  ('RMAP-TRUST-003','Trust Reserve Targets','Family Trust','REFERENCE_DATA','trust_reserve_targets','family-trust','BeYu Family Trust trustees','["TRUST_RESERVE_TARGET_PROPOSED"]','["Approved target requires approval evidence"]','["TRUSTEE_APPROVAL"]'),
  ('RMAP-TRUST-004','Trust Investment Holdings','Family Trust','MASTER_DATA','trust_investment_holdings','family-trust','BeYu Family Trust trustees','["TRUST_INVESTMENT_HOLDING_REGISTERED"]','["Cost basis + source documents + approval evidence mandatory"]','["TRUSTEE_APPROVAL"]'),
  ('RMAP-TRUST-005','Trust Investment Valuations','Family Trust','EVIDENCE_REGISTER','trust_investment_valuations','family-trust','BeYu Family Trust trustees','["TRUST_INVESTMENT_VALUATION_RECORDED"]','["Valuation method + evidence mandatory; unrealized by construction"]','["NONE_VALUATIONS_NEVER_AUTHORIZE"]'),
  ('RMAP-TRUST-006','Trust Investment Income Events','Family Trust','TRANSACTIONAL_REGISTER','trust_investment_income_events','family-trust','BeYu Family Trust trustees','["TRUST_INVESTMENT_INCOME_RECORDED"]','["Realized flag + idempotency key mandatory"]','["WITHHOLDING_RECORDED_NOT_PAID"]'),
  ('RMAP-TRUST-007','Trust Income Events','Family Trust','TRANSACTIONAL_REGISTER','trust_income_events','family-trust','BeYu Family Trust trustees','["TRUST_INCOME_EVENT_RECORDED"]','["Explicit CAPITAL/INCOME classification with basis reference"]','["CLASSIFICATION_BASIS_EVIDENCE"]')
) AS v(id, sheet_name, sheet_group, classification, canonical_table, owning_module, source_of_truth_owner, trigger_events, validation_requirements, approval_gates)
WHERE NOT EXISTS (SELECT 1 FROM "register_mappings" rm WHERE rm."id" = v.id);
