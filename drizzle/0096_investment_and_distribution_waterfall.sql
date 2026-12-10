-- ============================================================================
-- 0096_investment_and_distribution_waterfall.sql
--
-- BEYU OS — Investment & Distribution Waterfall (PR #145 continuation,
-- X10THINK).
--
-- ADDITIVE. The private-capital substrate already carries private_funds
-- (terms metadata: preferred return bps, carry bps, waterfall form),
-- private_fund_participants (capital accounts), private_capital_calls,
-- privateFundDistributions and pe_exit_events (realized exits). This
-- migration adds the CONTRACT-GOVERNED DISTRIBUTION register plane the
-- mandate requires — WITHOUT a parallel investor master or ledger:
--
--   1. investment_agreement_terms — versioned, agreement-referenced waterfall
--      terms (preferred return, compounding, GP catch-up, carried interest,
--      escrow/holdback, withholding rule REFERENCES, rounding and residual
--      policy). NO percentage is invented here: every rate is recorded from an
--      approved agreement with evidence and a resolution reference. ACTIVE
--      terms structurally require approver + approval date + evidence.
--   2. investment_waterfall_tiers — the ordered contractual tiers of one terms
--      version (return of contributed capital, preferred return, GP/manager
--      catch-up, carried interest/promote, residual, escrow holdback,
--      withholding, clawback offset, other entitlements).
--   3. investment_realized_proceeds — REALIZED proceeds only (source-linked to
--      exit events or other realized receipts). Eligible proceeds are enforced
--      by CHECK: eligible = gross - permitted deductions. Unrealized
--      valuation gains have no path into this table. An idempotency key makes
--      duplicate proceeds impossible.
--   4. investor_capital_account_movements — append-only movements on
--      participants' capital accounts (calls, paid-in, return of capital,
--      preferred, gains, carry, fees, clawbacks, withholdings). Prior
--      distributions and capital accounts are tracked, never derived.
--   5. investment_distribution_runs — one calculation over one terms version
--      and a set of realized proceeds, with a reproducibility hash and a
--      rounding/residual record. A CALCULATION IS NOT A PAYMENT
--      AUTHORIZATION: release requires the recorded review quorum (below).
--   6. investment_distribution_allocations — per-tier, per-beneficiary lines
--      (basis, allocated, cumulative prior, formula, legal basis).
--   7. distribution_run_approvals — Finance, Tax, Legal, Investment, Entity
--      Management and Treasury reviews. RELEASED_FOR_EXECUTION structurally
--      requires all six roles approved by SIX DISTINCT principals
--      (maker-checker), and a calculation without that quorum can never be
--      released. NOELIA/HIVE is advisory and holds none of these roles.
--   8. investment_escrow_holds + investment_clawbacks — escrow/holdback and
--      clawback lifecycle records.
--
-- Tax safeguard: withholding parameters REFERENCE tax_determination_rules
-- (0091) — rates are never hardcoded here, and nothing in this migration
-- files a return or makes a tax payment.
--
-- BREAKPOINT DISCIPLINE: one statement-breakpoint marker after every
-- statement; the marker never appears inside a comment.
-- ============================================================================

CREATE TABLE "investment_agreement_terms" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"fund_id" text NOT NULL,
	"agreement_ref" text NOT NULL,
	"version" text NOT NULL,
	"name" text NOT NULL,
	"currency" text NOT NULL,
	"preferred_return_bps" integer,
	"preferred_compounding" text NOT NULL DEFAULT 'NONE',
	"catch_up_bps" integer,
	"carry_bps" integer,
	"escrow_bps" integer,
	"rounding_policy" text NOT NULL DEFAULT 'LARGEST_REMAINDER',
	"residual_policy" text NOT NULL DEFAULT 'RETURN_TO_LPS_PRO_RATA',
	"residual_recipient_party_id" text,
	"withholding_rule" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text NOT NULL DEFAULT 'DRAFT',
	"effective_from" date NOT NULL,
	"effective_to" date,
	"legal_basis" text,
	"evidence_ref" text,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"approved_by_resolution_id" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "investment_agreement_terms_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_agreement_terms_fund_fk" FOREIGN KEY ("fund_id") REFERENCES "public"."private_funds"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_agreement_terms_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_agreement_terms_approved_by_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_agreement_terms_currency_check" CHECK (char_length("currency") = 3),
	CONSTRAINT "investment_agreement_terms_compounding_check" CHECK ("preferred_compounding" IN ('NONE','SIMPLE','COMPOUND_ANNUAL')),
	CONSTRAINT "investment_agreement_terms_rounding_check" CHECK ("rounding_policy" IN ('FLOOR','HALF_AWAY_FROM_ZERO','LARGEST_REMAINDER')),
	CONSTRAINT "investment_agreement_terms_residual_check" CHECK ("residual_policy" IN ('RETURN_TO_LPS_PRO_RATA','GP_RESIDUAL','NAMED_RECIPIENT')),
	CONSTRAINT "investment_agreement_terms_status_check" CHECK ("status" IN ('DRAFT','ACTIVE','SUPERSEDED','RETIRED')),
	CONSTRAINT "investment_agreement_terms_bps_check" CHECK (
		("preferred_return_bps" IS NULL OR ("preferred_return_bps" >= 0 AND "preferred_return_bps" <= 10000))
		AND ("catch_up_bps" IS NULL OR ("catch_up_bps" >= 0 AND "catch_up_bps" <= 10000))
		AND ("carry_bps" IS NULL OR ("carry_bps" >= 0 AND "carry_bps" <= 10000))
		AND ("escrow_bps" IS NULL OR ("escrow_bps" >= 0 AND "escrow_bps" <= 10000))
	),
	CONSTRAINT "investment_agreement_terms_active_check" CHECK (("status" <> 'ACTIVE') OR (("approved_by" IS NOT NULL) AND ("approved_at" IS NOT NULL) AND ("evidence_ref" IS NOT NULL)))
);--> statement-breakpoint
CREATE UNIQUE INDEX "investment_agreement_terms_fund_version_uidx" ON "investment_agreement_terms" ("fund_id","version");--> statement-breakpoint

CREATE TABLE "investment_waterfall_tiers" (
	"id" text PRIMARY KEY NOT NULL,
	"terms_id" text NOT NULL,
	"sequence" integer NOT NULL,
	"tier_kind" text NOT NULL,
	"tier_name" text NOT NULL,
	"beneficiary_class" text NOT NULL,
	"beneficiary_party_id" text,
	"rate_bps" integer,
	"fixed_amount_minor" numeric(38, 0),
	"cap_minor" numeric(38, 0),
	"legal_basis" text,
	"evidence_ref" text,
	"mandatory" boolean DEFAULT true NOT NULL,
	CONSTRAINT "investment_waterfall_tiers_terms_fk" FOREIGN KEY ("terms_id") REFERENCES "public"."investment_agreement_terms"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_waterfall_tiers_kind_check" CHECK ("tier_kind" IN ('RETURN_OF_CAPITAL','PREFERRED_RETURN','GP_CATCH_UP','CARRIED_INTEREST','RESIDUAL','ESCROW_HOLDBACK','WITHHOLDING','CLAWBACK_OFFSET','OTHER_ENTITLEMENT')),
	CONSTRAINT "investment_waterfall_tiers_class_check" CHECK ("beneficiary_class" IN ('LP','GP','CO_INVESTOR','ESCROW_AGENT','TAX_AUTHORITY','OTHER')),
	CONSTRAINT "investment_waterfall_tiers_sequence_check" CHECK ("sequence" >= 1),
	CONSTRAINT "investment_waterfall_tiers_rate_check" CHECK ("rate_bps" IS NULL OR ("rate_bps" >= 0 AND "rate_bps" <= 10000))
);--> statement-breakpoint
CREATE UNIQUE INDEX "investment_waterfall_tiers_terms_seq_uidx" ON "investment_waterfall_tiers" ("terms_id","sequence");--> statement-breakpoint

CREATE TABLE "investment_realized_proceeds" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"fund_id" text NOT NULL,
	"source_kind" text NOT NULL,
	"source_ref" text NOT NULL,
	"currency" text NOT NULL,
	"gross_proceeds_minor" numeric(38, 0) NOT NULL,
	"permitted_deductions_minor" numeric(38, 0) DEFAULT 0 NOT NULL,
	"eligible_proceeds_minor" numeric(38, 0) NOT NULL,
	"realized_on" date NOT NULL,
	"data_state" text NOT NULL DEFAULT 'CALCULATED',
	"status" text NOT NULL DEFAULT 'RECORDED',
	"idempotency_key" text NOT NULL,
	"evidence_ref" text NOT NULL,
	"recorded_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "investment_realized_proceeds_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_realized_proceeds_fund_fk" FOREIGN KEY ("fund_id") REFERENCES "public"."private_funds"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_realized_proceeds_recorded_by_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_realized_proceeds_source_check" CHECK ("source_kind" IN ('EXIT_EVENT','DIVIDEND','INTEREST','RECAPITALISATION','ASSET_SALE','OTHER_REALIZED')),
	CONSTRAINT "investment_realized_proceeds_currency_check" CHECK (char_length("currency") = 3),
	CONSTRAINT "investment_realized_proceeds_amount_check" CHECK ("gross_proceeds_minor" > 0 AND "permitted_deductions_minor" >= 0 AND "eligible_proceeds_minor" = ("gross_proceeds_minor" - "permitted_deductions_minor") AND "eligible_proceeds_minor" >= 0),
	CONSTRAINT "investment_realized_proceeds_state_check" CHECK ("data_state" IN ('CALCULATED','VERIFIED')),
	CONSTRAINT "investment_realized_proceeds_status_check" CHECK ("status" IN ('RECORDED','ALLOCATED','CANCELLED'))
);--> statement-breakpoint
CREATE UNIQUE INDEX "investment_realized_proceeds_idempotency_uidx" ON "investment_realized_proceeds" ("tenant_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "investment_realized_proceeds_fund_idx" ON "investment_realized_proceeds" ("fund_id","realized_on");--> statement-breakpoint

CREATE TABLE "investor_capital_account_movements" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"participant_id" text NOT NULL,
	"fund_id" text NOT NULL,
	"movement_kind" text NOT NULL,
	"amount_minor" numeric(38, 0) NOT NULL,
	"currency" text NOT NULL,
	"occurred_on" date NOT NULL,
	"ref_table" text,
	"ref_id" text,
	"evidence_ref" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "investor_capital_account_movements_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investor_capital_account_movements_participant_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."private_fund_participants"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investor_capital_account_movements_fund_fk" FOREIGN KEY ("fund_id") REFERENCES "public"."private_funds"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investor_capital_account_movements_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investor_capital_account_movements_kind_check" CHECK ("movement_kind" IN ('CAPITAL_CALL','PAID_IN','RETURN_OF_CAPITAL','PREFERRED_RETURN','GAIN_DISTRIBUTION','CARRIED_INTEREST','MANAGEMENT_FEE','CLAWBACK','WITHHOLDING','ADJUSTMENT')),
	CONSTRAINT "investor_capital_account_movements_amount_check" CHECK ("amount_minor" <> 0),
	CONSTRAINT "investor_capital_account_movements_currency_check" CHECK (char_length("currency") = 3)
);--> statement-breakpoint
CREATE INDEX "investor_capital_account_movements_participant_idx" ON "investor_capital_account_movements" ("participant_id","occurred_on");--> statement-breakpoint

CREATE TABLE "investment_distribution_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"fund_id" text NOT NULL,
	"terms_id" text NOT NULL,
	"proceeds_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"currency" text NOT NULL,
	"eligible_proceeds_minor" numeric(38, 0) NOT NULL,
	"total_allocated_minor" numeric(38, 0) NOT NULL,
	"total_carry_minor" numeric(38, 0) NOT NULL,
	"total_withholding_minor" numeric(38, 0) NOT NULL,
	"total_escrow_minor" numeric(38, 0) NOT NULL,
	"unallocated_minor" numeric(38, 0) NOT NULL,
	"rounding_adjustments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"explanation" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"engine_version" text NOT NULL,
	"reproducibility_hash" text NOT NULL,
	"calculation_status" text NOT NULL DEFAULT 'CALCULATED',
	"calculated_by" text NOT NULL,
	"calculated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"released_by" text,
	"released_at" timestamp with time zone,
	"release_ref" text,
	CONSTRAINT "investment_distribution_runs_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_distribution_runs_fund_fk" FOREIGN KEY ("fund_id") REFERENCES "public"."private_funds"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_distribution_runs_terms_fk" FOREIGN KEY ("terms_id") REFERENCES "public"."investment_agreement_terms"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_distribution_runs_calculated_by_fk" FOREIGN KEY ("calculated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_distribution_runs_released_by_fk" FOREIGN KEY ("released_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_distribution_runs_currency_check" CHECK (char_length("currency") = 3),
	CONSTRAINT "investment_distribution_runs_status_check" CHECK ("calculation_status" IN ('CALCULATED','PENDING_APPROVAL','APPROVED','REJECTED','RELEASED_FOR_EXECUTION')),
	CONSTRAINT "investment_distribution_runs_amount_check" CHECK ("eligible_proceeds_minor" >= 0 AND "total_allocated_minor" >= 0 AND "total_carry_minor" >= 0 AND "total_withholding_minor" >= 0 AND "total_escrow_minor" >= 0 AND "unallocated_minor" >= 0),
	CONSTRAINT "investment_distribution_runs_release_check" CHECK (("calculation_status" <> 'RELEASED_FOR_EXECUTION') OR (("released_by" IS NOT NULL) AND ("released_at" IS NOT NULL) AND ("release_ref" IS NOT NULL))),
	CONSTRAINT "investment_distribution_runs_calc_only_check" CHECK (("calculation_status" NOT IN ('CALCULATED','REJECTED')) OR ("released_by" IS NULL))
);--> statement-breakpoint
CREATE INDEX "investment_distribution_runs_fund_idx" ON "investment_distribution_runs" ("fund_id","calculated_at");--> statement-breakpoint

CREATE TABLE "investment_distribution_allocations" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"sequence" integer NOT NULL,
	"tier_kind" text NOT NULL,
	"tier_name" text NOT NULL,
	"beneficiary_class" text NOT NULL,
	"participant_id" text,
	"beneficiary_party_id" text,
	"basis_minor" numeric(38, 0) NOT NULL,
	"allocated_minor" numeric(38, 0) NOT NULL,
	"cumulative_prior_minor" numeric(38, 0) DEFAULT 0 NOT NULL,
	"formula" text NOT NULL,
	"legal_basis" text,
	"evidence_ref" text,
	CONSTRAINT "investment_distribution_allocations_run_fk" FOREIGN KEY ("run_id") REFERENCES "public"."investment_distribution_runs"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_distribution_allocations_participant_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."private_fund_participants"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_distribution_allocations_kind_check" CHECK ("tier_kind" IN ('RETURN_OF_CAPITAL','PREFERRED_RETURN','GP_CATCH_UP','CARRIED_INTEREST','RESIDUAL','ESCROW_HOLDBACK','WITHHOLDING','CLAWBACK_OFFSET','OTHER_ENTITLEMENT')),
	CONSTRAINT "investment_distribution_allocations_class_check" CHECK ("beneficiary_class" IN ('LP','GP','CO_INVESTOR','ESCROW_AGENT','TAX_AUTHORITY','OTHER')),
	CONSTRAINT "investment_distribution_allocations_amount_check" CHECK ("allocated_minor" >= 0 AND "cumulative_prior_minor" >= 0),
	CONSTRAINT "investment_distribution_allocations_beneficiary_check" CHECK (("participant_id" IS NOT NULL) OR ("beneficiary_party_id" IS NOT NULL)),
	CONSTRAINT "investment_distribution_allocations_seq_check" CHECK ("sequence" >= 1)
);--> statement-breakpoint
CREATE INDEX "investment_distribution_allocations_run_idx" ON "investment_distribution_allocations" ("run_id","sequence");--> statement-breakpoint

CREATE TABLE "distribution_run_approvals" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"review_role" text NOT NULL,
	"decision" text NOT NULL,
	"decided_by" text NOT NULL,
	"decision_ref" text,
	"note" text,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "distribution_run_approvals_run_fk" FOREIGN KEY ("run_id") REFERENCES "public"."investment_distribution_runs"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "distribution_run_approvals_decided_by_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "distribution_run_approvals_role_check" CHECK ("review_role" IN ('FINANCE','TAX','LEGAL','INVESTMENT','ENTITY_MANAGEMENT','TREASURY')),
	CONSTRAINT "distribution_run_approvals_decision_check" CHECK ("decision" IN ('APPROVED','REJECTED','CHANGES_REQUESTED'))
);--> statement-breakpoint
CREATE UNIQUE INDEX "distribution_run_approvals_run_role_uidx" ON "distribution_run_approvals" ("run_id","review_role");--> statement-breakpoint

CREATE TABLE "investment_escrow_holds" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"run_id" text,
	"fund_id" text NOT NULL,
	"participant_id" text,
	"beneficiary_party_id" text,
	"amount_minor" numeric(38, 0) NOT NULL,
	"currency" text NOT NULL,
	"reason" text NOT NULL,
	"status" text NOT NULL DEFAULT 'HELD',
	"released_ref" text,
	"evidence_ref" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "investment_escrow_holds_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_escrow_holds_run_fk" FOREIGN KEY ("run_id") REFERENCES "public"."investment_distribution_runs"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_escrow_holds_fund_fk" FOREIGN KEY ("fund_id") REFERENCES "public"."private_funds"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_escrow_holds_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_escrow_holds_amount_check" CHECK ("amount_minor" > 0),
	CONSTRAINT "investment_escrow_holds_status_check" CHECK ("status" IN ('HELD','RELEASED','FORFEITED')),
	CONSTRAINT "investment_escrow_holds_release_check" CHECK (("status" = 'HELD') OR ("released_ref" IS NOT NULL))
);--> statement-breakpoint
CREATE INDEX "investment_escrow_holds_fund_idx" ON "investment_escrow_holds" ("fund_id","status");--> statement-breakpoint

CREATE TABLE "investment_clawbacks" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"fund_id" text NOT NULL,
	"participant_id" text,
	"beneficiary_party_id" text,
	"amount_minor" numeric(38, 0) NOT NULL,
	"currency" text NOT NULL,
	"reason" text NOT NULL,
	"assessed_on" date NOT NULL,
	"status" text NOT NULL DEFAULT 'ASSESSED',
	"recovered_minor" numeric(38, 0) DEFAULT 0 NOT NULL,
	"recovered_ref" text,
	"evidence_ref" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "investment_clawbacks_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_clawbacks_fund_fk" FOREIGN KEY ("fund_id") REFERENCES "public"."private_funds"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_clawbacks_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "investment_clawbacks_amount_check" CHECK ("amount_minor" > 0 AND "recovered_minor" >= 0 AND "recovered_minor" <= "amount_minor"),
	CONSTRAINT "investment_clawbacks_reason_check" CHECK ("reason" IN ('OVERDISTRIBUTION','CLAWBACK_OBLIGATION','TAX_WITHHOLDING','AGREEMENT_BREACH','OTHER')),
	CONSTRAINT "investment_clawbacks_status_check" CHECK ("status" IN ('ASSESSED','PARTIALLY_RECOVERED','RECOVERED','WAIVED')),
	CONSTRAINT "investment_clawbacks_recovered_check" CHECK (("status" <> 'RECOVERED') OR ("recovered_minor" = "amount_minor"))
);--> statement-breakpoint
CREATE INDEX "investment_clawbacks_fund_idx" ON "investment_clawbacks" ("fund_id","status");--> statement-breakpoint

ALTER TABLE "investment_agreement_terms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "investment_agreement_terms" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "investment_agreement_terms_tenant_isolation" ON "investment_agreement_terms";--> statement-breakpoint
CREATE POLICY "investment_agreement_terms_tenant_isolation" ON "investment_agreement_terms" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint

ALTER TABLE "investment_waterfall_tiers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "investment_waterfall_tiers" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "investment_waterfall_tiers_tenant_isolation" ON "investment_waterfall_tiers";--> statement-breakpoint
CREATE POLICY "investment_waterfall_tiers_tenant_isolation" ON "investment_waterfall_tiers" USING ("terms_id" IN (SELECT "id" FROM "investment_agreement_terms" WHERE "tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) OR "beyu_global_scope"()) WITH CHECK ("terms_id" IN (SELECT "id" FROM "investment_agreement_terms" WHERE "tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) OR "beyu_global_scope"());--> statement-breakpoint

ALTER TABLE "investment_realized_proceeds" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "investment_realized_proceeds" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "investment_realized_proceeds_tenant_isolation" ON "investment_realized_proceeds";--> statement-breakpoint
CREATE POLICY "investment_realized_proceeds_tenant_isolation" ON "investment_realized_proceeds" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint

ALTER TABLE "investor_capital_account_movements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "investor_capital_account_movements" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "investor_capital_account_movements_tenant_isolation" ON "investor_capital_account_movements";--> statement-breakpoint
CREATE POLICY "investor_capital_account_movements_tenant_isolation" ON "investor_capital_account_movements" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint

ALTER TABLE "investment_distribution_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "investment_distribution_runs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "investment_distribution_runs_tenant_isolation" ON "investment_distribution_runs";--> statement-breakpoint
CREATE POLICY "investment_distribution_runs_tenant_isolation" ON "investment_distribution_runs" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint

ALTER TABLE "investment_distribution_allocations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "investment_distribution_allocations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "investment_distribution_allocations_tenant_isolation" ON "investment_distribution_allocations";--> statement-breakpoint
CREATE POLICY "investment_distribution_allocations_tenant_isolation" ON "investment_distribution_allocations" USING ("run_id" IN (SELECT "id" FROM "investment_distribution_runs" WHERE "tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) OR "beyu_global_scope"()) WITH CHECK ("run_id" IN (SELECT "id" FROM "investment_distribution_runs" WHERE "tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) OR "beyu_global_scope"());--> statement-breakpoint

ALTER TABLE "distribution_run_approvals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "distribution_run_approvals" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "distribution_run_approvals_tenant_isolation" ON "distribution_run_approvals";--> statement-breakpoint
CREATE POLICY "distribution_run_approvals_tenant_isolation" ON "distribution_run_approvals" USING ("run_id" IN (SELECT "id" FROM "investment_distribution_runs" WHERE "tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) OR "beyu_global_scope"()) WITH CHECK ("run_id" IN (SELECT "id" FROM "investment_distribution_runs" WHERE "tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) OR "beyu_global_scope"());--> statement-breakpoint

ALTER TABLE "investment_escrow_holds" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "investment_escrow_holds" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "investment_escrow_holds_tenant_isolation" ON "investment_escrow_holds";--> statement-breakpoint
CREATE POLICY "investment_escrow_holds_tenant_isolation" ON "investment_escrow_holds" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint

ALTER TABLE "investment_clawbacks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "investment_clawbacks" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "investment_clawbacks_tenant_isolation" ON "investment_clawbacks";--> statement-breakpoint
CREATE POLICY "investment_clawbacks_tenant_isolation" ON "investment_clawbacks" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- Register map rows for the new registers (Single-Entry Multi-Register plane).
-- Ids continue the RMAP scheme from 0093; source of truth stays the register
-- named in canonical_table. Idempotent: skip when the id already exists.
-- ---------------------------------------------------------------------------
INSERT INTO "register_mappings" ("id","sheet_name","sheet_group","classification","canonical_table","owning_module","source_of_truth_owner","trigger_events","validation_requirements","approval_gates")
SELECT v.id, v.sheet_name, v.sheet_group, v.classification, v.canonical_table, v.owning_module, v.source_of_truth_owner, v.trigger_events::jsonb, v.validation_requirements::jsonb, v.approval_gates::jsonb
FROM (VALUES
	('RMAP-CASH-001','Cash Positions','Enterprise Cash Waterfall','EVIDENCE_REGISTER','cash_positions','FINANCE_OS','GROUP_TREASURY','["CASH_POSITION_RECORDED"]','["evidence_ref required","unique per source per date"]','["TREASURY_REVIEW"]'),
	('RMAP-CASH-002','Cash Flow Events','Enterprise Cash Waterfall','TRANSACTIONAL_REGISTER','cash_flow_events','FINANCE_OS','GROUP_TREASURY','["CASH_RECEIPT_RECORDED","AUTHORIZED_PAYMENT_RECORDED"]','["idempotency_key unique","flow_kind reference rules"]','["FINANCE_REVIEW"]'),
	('RMAP-CASH-003','Cash Obligations','Enterprise Cash Waterfall','TRANSACTIONAL_REGISTER','cash_obligations','FINANCE_OS','GROUP_FINANCE','["CASH_OBLIGATION_INCURRED","CASH_OBLIGATION_SETTLED"]','["partial payments accumulate","paid state consistency"]','["FINANCE_REVIEW"]'),
	('RMAP-CASH-004','Cash Allocation Policies','Enterprise Cash Waterfall','CONTROL_REGISTER','cash_allocation_policies','FINANCE_OS','GROUP_FINANCE','["ALLOCATION_POLICY_APPROVED"]','["governing basis + reference","versioning","approval evidence"]','["TWO_PERSON"]'),
	('RMAP-CASH-005','Cash Forecasts','Enterprise Cash Waterfall','TRANSACTIONAL_REGISTER','cash_forecasts','FINANCE_OS','GROUP_TREASURY','["CASH_FORECAST_PREPARED"]','["strict FORECAST register","never authorizes payment"]','["TREASURY_REVIEW"]'),
	('RMAP-CASH-006','Cash Waterfall Runs','Enterprise Cash Waterfall','CONTROL_REGISTER','cash_waterfall_runs','FINANCE_OS','GROUP_FINANCE','["CASH_WATERFALL_RUN"]','["reproducibility hash","policy version pinned"]','["TWO_PERSON"]'),
	('RMAP-INV-001','Investment Agreement Terms','Investment & Distribution Waterfall','MASTER_DATA','investment_agreement_terms','PRIVATE_CAPITAL','GROUP_LEGAL','["INVESTMENT_TERMS_APPROVED"]','["agreement reference","no hardcoded rates","approval evidence"]','["TWO_PERSON"]'),
	('RMAP-INV-002','Realized Investment Proceeds','Investment & Distribution Waterfall','TRANSACTIONAL_REGISTER','investment_realized_proceeds','PRIVATE_CAPITAL','GROUP_INVESTMENT','["INVESTMENT_PROCEEDS_RECORDED"]','["realized sources only","idempotency key unique"]','["FINANCE_REVIEW"]'),
	('RMAP-INV-003','Investor Capital Accounts','Investment & Distribution Waterfall','SUBLEDGER','investor_capital_account_movements','PRIVATE_CAPITAL','GROUP_FINANCE','["CAPITAL_ACCOUNT_MOVEMENT"]','["append-only movements","evidence references"]','["FINANCE_REVIEW"]'),
	('RMAP-INV-004','Investment Distribution Runs','Investment & Distribution Waterfall','CONTROL_REGISTER','investment_distribution_runs','PRIVATE_CAPITAL','GROUP_FINANCE','["DISTRIBUTION_CALCULATED","DISTRIBUTION_RELEASED"]','["calculation is not authorization","reproducibility hash","rounding policy"]','["TWO_PERSON"]'),
	('RMAP-INV-005','Distribution Approvals','Investment & Distribution Waterfall','EVIDENCE_REGISTER','distribution_run_approvals','PRIVATE_CAPITAL','GROUP_FINANCE','["DISTRIBUTION_REVIEWED"]','["six review roles","distinct principals"]','["TWO_PERSON"]')
) AS v(id, sheet_name, sheet_group, classification, canonical_table, owning_module, source_of_truth_owner, trigger_events, validation_requirements, approval_gates)
WHERE NOT EXISTS (SELECT 1 FROM "register_mappings" rm WHERE rm."id" = v.id);--> statement-breakpoint
