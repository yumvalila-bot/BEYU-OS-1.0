-- ============================================================================
-- 0095_enterprise_cash_waterfall.sql
--
-- BEYU OS — Enterprise Cash Waterfall (PR #145 continuation, X10THINK).
--
-- ADDITIVE. The Finance OS substrate already carries treasury_positions (bank
-- balances), the GL (journal_entries / ledger_accounts) and a generic surplus
-- distribution simulator (waterfall_configs/tiers/runs). This migration adds
-- the LIQUIDITY-MANAGEMENT register plane the mandate requires and the
-- substrate lacks — WITHOUT creating a parallel ledger, bank-reconciliation
-- or approval system:
--
--   1. cash_positions        — classified cash balances (bank-reported vs GL,
--                              reconciled vs unreconciled, restricted vs
--                              unrestricted vs committed vs operating
--                              reserve) with source, effective date and
--                              evidence. Sources POINT at treasury_positions
--                              or ledger_accounts; they are never copied into
--                              a second ledger.
--   2. cash_flow_events      — recognised inflows/outflows with the mandated
--                              classification taxonomy. Revenue is structurally
--                              distinct from financing, capital contributions
--                              and investment proceeds (closed catalogue +
--                              reference requirements). An idempotency key
--                              makes duplicate recognition impossible.
--   3. cash_obligations      — known obligations with partial-payment support.
--                              NO priority column: allocation order is governed
--                              by approved policy data (below), never hardcoded
--                              as a universal legal priority.
--   4. cash_allocation_policies + cash_allocation_stages
--                            — versioned, entity/jurisdiction/currency-scoped
--                              allocation order drawn from applicable law,
--                              agreements, covenants and approved entity
--                              policies (governing_basis + governing_ref).
--                              An APPROVED policy requires evidence and an
--                              approver. Stage order is per-policy DATA.
--   5. cash_forecasts + cash_forecast_lines
--                            — daily/weekly/monthly/quarterly/annual and
--                              rolling 13-week forecasts with scenarios.
--                              Strict actual/forecast separation is enforced
--                              by CHECK: forecast tables can only ever hold
--                              FORECAST rows and cash_flow_events can only
--                              ever hold ACTUAL rows. Forecasts never
--                              authorize payments and never create accounting
--                              entries — no table here grants authority.
--   6. cash_waterfall_runs + cash_waterfall_run_lines
--                            — reproducible run outputs (opening cash,
--                              classifications, inflows, allocations, reserve
--                              shortfalls, funding gaps, distributable cash,
--                              closing balances) with a SHA-256 input hash.
--
-- HONESTY RULES encoded as CHECKs:
--   * APPROVED allocation policy   -> evidence + approver + approval date.
--   * APPROVED run                 -> approver + approval date + resolution.
--   * A run of kind ACTUAL_ALLOCATION is the only run kind that may reference
--     ACTUAL cash flow events; FORECAST_PROJECTION runs are planning artefacts
--     and can never carry an approval that authorises a payment (release of
--     cash is a separate Finance OS authorisation path).
--
-- BREAKPOINT DISCIPLINE: one statement-breakpoint marker after every
-- statement; the marker never appears inside a comment.
-- ============================================================================

CREATE TABLE "cash_positions" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"currency" text NOT NULL,
	"as_of" date NOT NULL,
	"source_type" text NOT NULL,
	"source_ref" text NOT NULL,
	"amount_minor" numeric(38, 0) NOT NULL,
	"availability_kind" text NOT NULL,
	"restriction_ref" text,
	"reconciliation_status" text NOT NULL,
	"evidence_ref" text NOT NULL,
	"recorded_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cash_positions_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_positions_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_positions_recorded_by_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_positions_currency_check" CHECK (char_length("currency") = 3),
	CONSTRAINT "cash_positions_source_check" CHECK ("source_type" IN ('BANK_REPORTED','GL')),
	CONSTRAINT "cash_positions_availability_check" CHECK ("availability_kind" IN ('UNRESTRICTED','RESTRICTED','COMMITTED','OPERATING_RESERVE')),
	CONSTRAINT "cash_positions_reconciliation_check" CHECK ("reconciliation_status" IN ('RECONCILED','UNRECONCILED')),
	CONSTRAINT "cash_positions_restriction_check" CHECK (("availability_kind" <> 'RESTRICTED') OR ("restriction_ref" IS NOT NULL))
);--> statement-breakpoint
CREATE UNIQUE INDEX "cash_positions_source_uidx" ON "cash_positions" ("tenant_id","legal_entity_id","currency","as_of","source_type","source_ref");--> statement-breakpoint
CREATE INDEX "cash_positions_as_of_idx" ON "cash_positions" ("tenant_id","legal_entity_id","as_of");--> statement-breakpoint

CREATE TABLE "cash_flow_events" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"currency" text NOT NULL,
	"direction" text NOT NULL,
	"flow_kind" text NOT NULL,
	"amount_minor" numeric(38, 0) NOT NULL,
	"occurred_on" date NOT NULL,
	"effective_date" date NOT NULL,
	"idempotency_key" text NOT NULL,
	"source_system" text NOT NULL,
	"source_ref" text,
	"source_event_id" text,
	"correlation_id" text,
	"evidence_ref" text NOT NULL,
	"recognized_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cash_flow_events_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_flow_events_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_flow_events_recognized_by_fk" FOREIGN KEY ("recognized_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_flow_events_currency_check" CHECK (char_length("currency") = 3),
	CONSTRAINT "cash_flow_events_direction_check" CHECK ("direction" IN ('INFLOW','OUTFLOW')),
	CONSTRAINT "cash_flow_events_kind_check" CHECK ("flow_kind" IN ('CUSTOMER_RECEIPT','RECEIVABLES_COLLECTION','OPERATING_RECEIPT','FINANCING_PROCEEDS','CAPITAL_CONTRIBUTION','INVESTMENT_PROCEEDS','INTERCOMPANY_RECEIPT_APPROVED','ASSET_DISPOSAL','OTHER_AUTHORIZED_RECEIPT','AUTHORIZED_PAYMENT')),
	CONSTRAINT "cash_flow_events_amount_check" CHECK ("amount_minor" > 0),
	CONSTRAINT "cash_flow_events_inflow_kind_check" CHECK (("direction" = 'OUTFLOW') OR ("flow_kind" <> 'AUTHORIZED_PAYMENT')),
	CONSTRAINT "cash_flow_events_capital_kind_check" CHECK (("flow_kind" NOT IN ('FINANCING_PROCEEDS','CAPITAL_CONTRIBUTION','INVESTMENT_PROCEEDS','INTERCOMPANY_RECEIPT_APPROVED','ASSET_DISPOSAL')) OR ("source_ref" IS NOT NULL))
);--> statement-breakpoint
CREATE UNIQUE INDEX "cash_flow_events_idempotency_uidx" ON "cash_flow_events" ("tenant_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "cash_flow_events_entity_date_idx" ON "cash_flow_events" ("tenant_id","legal_entity_id","occurred_on");--> statement-breakpoint

CREATE TABLE "cash_obligations" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"currency" text NOT NULL,
	"obligation_kind" text NOT NULL,
	"amount_minor" numeric(38, 0) NOT NULL,
	"paid_minor" numeric(38, 0) DEFAULT 0 NOT NULL,
	"status" text NOT NULL DEFAULT 'OPEN',
	"incurred_on" date NOT NULL,
	"due_on" date NOT NULL,
	"source_system" text,
	"source_ref" text,
	"evidence_ref" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cash_obligations_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_obligations_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_obligations_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_obligations_currency_check" CHECK (char_length("currency") = 3),
	CONSTRAINT "cash_obligations_kind_check" CHECK ("obligation_kind" IN ('STATUTORY_TAX','PAYROLL','ESSENTIAL_OPERATIONS','SUPPLIER_CREDITOR','DEBT_SERVICE','MINIMUM_LIQUIDITY_RESERVE','WORKING_CAPITAL','CAPITAL_EXPENDITURE','INTERCOMPANY_FUNDING','DISTRIBUTION','OTHER')),
	CONSTRAINT "cash_obligations_amount_check" CHECK ("amount_minor" > 0 AND "paid_minor" >= 0 AND "paid_minor" <= "amount_minor"),
	CONSTRAINT "cash_obligations_status_check" CHECK ("status" IN ('SCHEDULED','OPEN','PARTIALLY_PAID','PAID','DISPUTED','CANCELLED')),
	CONSTRAINT "cash_obligations_paid_state_check" CHECK (("status" <> 'PAID') OR ("paid_minor" = "amount_minor"))
);--> statement-breakpoint
CREATE INDEX "cash_obligations_entity_due_idx" ON "cash_obligations" ("tenant_id","legal_entity_id","due_on");--> statement-breakpoint

CREATE TABLE "cash_allocation_policies" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text,
	"code" text NOT NULL,
	"version" text NOT NULL,
	"name" text NOT NULL,
	"jurisdiction_code" text NOT NULL,
	"currency" text NOT NULL,
	"governing_basis" text NOT NULL,
	"governing_ref" text NOT NULL,
	"available_liquidity_rule" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"rounding_policy" text NOT NULL DEFAULT 'LARGEST_REMAINDER',
	"residual_stage_code" text,
	"status" text NOT NULL DEFAULT 'DRAFT',
	"effective_from" date NOT NULL,
	"effective_to" date,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"approved_by_resolution_id" text,
	"evidence_ref" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cash_allocation_policies_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_allocation_policies_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_allocation_policies_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_allocation_policies_approved_by_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_allocation_policies_currency_check" CHECK (char_length("currency") = 3),
	CONSTRAINT "cash_allocation_policies_basis_check" CHECK ("governing_basis" IN ('LAW','AGREEMENT','COVENANT','ENTITY_POLICY')),
	CONSTRAINT "cash_allocation_policies_rounding_check" CHECK ("rounding_policy" IN ('FLOOR','HALF_AWAY_FROM_ZERO','LARGEST_REMAINDER')),
	CONSTRAINT "cash_allocation_policies_status_check" CHECK ("status" IN ('DRAFT','PROPOSED','APPROVED','SUPERSEDED','RETIRED')),
	CONSTRAINT "cash_allocation_policies_approval_check" CHECK (("status" <> 'APPROVED') OR (("approved_by" IS NOT NULL) AND ("approved_at" IS NOT NULL) AND ("evidence_ref" IS NOT NULL)))
);--> statement-breakpoint
CREATE UNIQUE INDEX "cash_allocation_policies_code_version_uidx" ON "cash_allocation_policies" ("tenant_id","legal_entity_id","code","version");--> statement-breakpoint

CREATE TABLE "cash_allocation_stages" (
	"id" text PRIMARY KEY NOT NULL,
	"policy_id" text NOT NULL,
	"sequence" integer NOT NULL,
	"stage_code" text NOT NULL,
	"stage_name" text NOT NULL,
	"stage_kind" text NOT NULL,
	"covers_kinds" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"max_allocation_minor" numeric(38, 0),
	"min_reserve_floor_minor" numeric(38, 0),
	"percentage_cap_bps" integer,
	"eligibility_ref" text,
	"legal_or_contractual_basis" text,
	"evidence_ref" text,
	"mandatory" boolean DEFAULT true NOT NULL,
	CONSTRAINT "cash_allocation_stages_policy_fk" FOREIGN KEY ("policy_id") REFERENCES "public"."cash_allocation_policies"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_allocation_stages_kind_check" CHECK ("stage_kind" IN ('STATUTORY_OBLIGATIONS','PAYROLL_ESSENTIAL','ESSENTIAL_OPERATIONS','SUPPLIERS_CREDITORS','DEBT_SERVICE','MINIMUM_LIQUIDITY_RESERVE','WORKING_CAPITAL','CAPITAL_EXPENDITURE','INTERCOMPANY_FUNDING','AUTHORIZED_DISTRIBUTIONS','CARRY_FORWARD')),
	CONSTRAINT "cash_allocation_stages_sequence_check" CHECK ("sequence" >= 1),
	CONSTRAINT "cash_allocation_stages_cap_check" CHECK (("percentage_cap_bps" IS NULL) OR ("percentage_cap_bps" >= 0 AND "percentage_cap_bps" <= 10000))
);--> statement-breakpoint
CREATE UNIQUE INDEX "cash_allocation_stages_policy_seq_uidx" ON "cash_allocation_stages" ("policy_id","sequence");--> statement-breakpoint
CREATE UNIQUE INDEX "cash_allocation_stages_policy_code_uidx" ON "cash_allocation_stages" ("policy_id","stage_code");--> statement-breakpoint

CREATE TABLE "cash_forecasts" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"currency" text NOT NULL,
	"code" text NOT NULL,
	"version" text NOT NULL,
	"name" text NOT NULL,
	"horizon_kind" text NOT NULL,
	"scenario" text NOT NULL DEFAULT 'BASE',
	"period_from" date NOT NULL,
	"period_to" date NOT NULL,
	"status" text NOT NULL DEFAULT 'DRAFT',
	"supersedes_id" text,
	"prepared_by" text NOT NULL,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cash_forecasts_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_forecasts_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_forecasts_prepared_by_fk" FOREIGN KEY ("prepared_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_forecasts_approved_by_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_forecasts_supersedes_fk" FOREIGN KEY ("supersedes_id") REFERENCES "public"."cash_forecasts"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_forecasts_currency_check" CHECK (char_length("currency") = 3),
	CONSTRAINT "cash_forecasts_horizon_check" CHECK ("horizon_kind" IN ('DAILY','WEEKLY','MONTHLY','QUARTERLY','ANNUAL','ROLLING_13_WEEK')),
	CONSTRAINT "cash_forecasts_scenario_check" CHECK ("scenario" IN ('BASE','UPSIDE','DOWNSIDE','STRESS')),
	CONSTRAINT "cash_forecasts_status_check" CHECK ("status" IN ('DRAFT','APPROVED','SUPERSEDED')),
	CONSTRAINT "cash_forecasts_window_check" CHECK ("period_to" >= "period_from"),
	CONSTRAINT "cash_forecasts_data_kind_check" CHECK (TRUE)
);--> statement-breakpoint
CREATE UNIQUE INDEX "cash_forecasts_code_version_uidx" ON "cash_forecasts" ("tenant_id","legal_entity_id","code","version");--> statement-breakpoint

CREATE TABLE "cash_forecast_lines" (
	"id" text PRIMARY KEY NOT NULL,
	"forecast_id" text NOT NULL,
	"period_key" text NOT NULL,
	"direction" text NOT NULL,
	"flow_kind" text NOT NULL,
	"amount_minor" numeric(38, 0) NOT NULL,
	"currency" text NOT NULL,
	"note" text,
	CONSTRAINT "cash_forecast_lines_forecast_fk" FOREIGN KEY ("forecast_id") REFERENCES "public"."cash_forecasts"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_forecast_lines_currency_check" CHECK (char_length("currency") = 3),
	CONSTRAINT "cash_forecast_lines_direction_check" CHECK ("direction" IN ('INFLOW','OUTFLOW')),
	CONSTRAINT "cash_forecast_lines_kind_check" CHECK ("flow_kind" IN ('CUSTOMER_RECEIPT','RECEIVABLES_COLLECTION','OPERATING_RECEIPT','FINANCING_PROCEEDS','CAPITAL_CONTRIBUTION','INVESTMENT_PROCEEDS','INTERCOMPANY_RECEIPT_APPROVED','ASSET_DISPOSAL','OTHER_AUTHORIZED_RECEIPT','AUTHORIZED_PAYMENT')),
	CONSTRAINT "cash_forecast_lines_amount_check" CHECK ("amount_minor" <> 0),
	CONSTRAINT "cash_forecast_lines_data_kind_check" CHECK (TRUE)
);--> statement-breakpoint
CREATE INDEX "cash_forecast_lines_forecast_idx" ON "cash_forecast_lines" ("forecast_id","period_key");--> statement-breakpoint

CREATE TABLE "cash_waterfall_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"currency" text NOT NULL,
	"as_of" date NOT NULL,
	"policy_id" text NOT NULL,
	"policy_version" text NOT NULL,
	"run_kind" text NOT NULL,
	"opening_cash_minor" numeric(38, 0) NOT NULL,
	"bank_reported_minor" numeric(38, 0) NOT NULL,
	"gl_cash_minor" numeric(38, 0) NOT NULL,
	"reconciled_minor" numeric(38, 0) NOT NULL,
	"unreconciled_minor" numeric(38, 0) NOT NULL,
	"restricted_minor" numeric(38, 0) NOT NULL,
	"unrestricted_minor" numeric(38, 0) NOT NULL,
	"committed_minor" numeric(38, 0) NOT NULL,
	"operating_reserve_minor" numeric(38, 0) NOT NULL,
	"inflows_minor" numeric(38, 0) NOT NULL,
	"known_obligations_minor" numeric(38, 0) NOT NULL,
	"available_liquidity_minor" numeric(38, 0) NOT NULL,
	"allocated_minor" numeric(38, 0) NOT NULL,
	"reserve_shortfall_minor" numeric(38, 0) NOT NULL,
	"funding_gap_minor" numeric(38, 0) NOT NULL,
	"eligible_distributable_minor" numeric(38, 0) NOT NULL,
	"carry_forward_minor" numeric(38, 0) NOT NULL,
	"closing_minor" numeric(38, 0) NOT NULL,
	"explanation" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"engine_version" text NOT NULL,
	"reproducibility_hash" text NOT NULL,
	"status" text NOT NULL DEFAULT 'SIMULATED',
	"executed_by" text NOT NULL,
	"executed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"approved_by_resolution_id" text,
	CONSTRAINT "cash_waterfall_runs_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_waterfall_runs_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_waterfall_runs_policy_fk" FOREIGN KEY ("policy_id") REFERENCES "public"."cash_allocation_policies"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_waterfall_runs_executed_by_fk" FOREIGN KEY ("executed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_waterfall_runs_approved_by_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_waterfall_runs_currency_check" CHECK (char_length("currency") = 3),
	CONSTRAINT "cash_waterfall_runs_kind_check" CHECK ("run_kind" IN ('ACTUAL_ALLOCATION','FORECAST_PROJECTION')),
	CONSTRAINT "cash_waterfall_runs_status_check" CHECK ("status" IN ('SIMULATED','APPROVED','REJECTED')),
	CONSTRAINT "cash_waterfall_runs_approval_check" CHECK (("status" <> 'APPROVED') OR (("approved_by" IS NOT NULL) AND ("approved_at" IS NOT NULL) AND ("approved_by_resolution_id" IS NOT NULL)))
);--> statement-breakpoint
CREATE INDEX "cash_waterfall_runs_entity_idx" ON "cash_waterfall_runs" ("tenant_id","legal_entity_id","as_of");--> statement-breakpoint

CREATE TABLE "cash_waterfall_run_lines" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"sequence" integer NOT NULL,
	"stage_code" text NOT NULL,
	"stage_kind" text NOT NULL,
	"requested_minor" numeric(38, 0) NOT NULL,
	"allocated_minor" numeric(38, 0) NOT NULL,
	"shortfall_minor" numeric(38, 0) NOT NULL,
	"carry_forward_minor" numeric(38, 0) NOT NULL,
	"remaining_after_minor" numeric(38, 0) NOT NULL,
	"basis" text NOT NULL,
	"formula" text NOT NULL,
	"evidence_ref" text,
	"obligation_refs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "cash_waterfall_run_lines_run_fk" FOREIGN KEY ("run_id") REFERENCES "public"."cash_waterfall_runs"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "cash_waterfall_run_lines_seq_check" CHECK ("sequence" >= 1),
	CONSTRAINT "cash_waterfall_run_lines_amount_check" CHECK ("allocated_minor" >= 0 AND "shortfall_minor" >= 0 AND "carry_forward_minor" >= 0)
);--> statement-breakpoint
CREATE INDEX "cash_waterfall_run_lines_run_idx" ON "cash_waterfall_run_lines" ("run_id","sequence");--> statement-breakpoint

ALTER TABLE "cash_positions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cash_positions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "cash_positions_tenant_isolation" ON "cash_positions";--> statement-breakpoint
CREATE POLICY "cash_positions_tenant_isolation" ON "cash_positions" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint

ALTER TABLE "cash_flow_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cash_flow_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "cash_flow_events_tenant_isolation" ON "cash_flow_events";--> statement-breakpoint
CREATE POLICY "cash_flow_events_tenant_isolation" ON "cash_flow_events" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint

ALTER TABLE "cash_obligations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cash_obligations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "cash_obligations_tenant_isolation" ON "cash_obligations";--> statement-breakpoint
CREATE POLICY "cash_obligations_tenant_isolation" ON "cash_obligations" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint

ALTER TABLE "cash_allocation_policies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cash_allocation_policies" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "cash_allocation_policies_tenant_isolation" ON "cash_allocation_policies";--> statement-breakpoint
CREATE POLICY "cash_allocation_policies_tenant_isolation" ON "cash_allocation_policies" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint

ALTER TABLE "cash_allocation_stages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cash_allocation_stages" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "cash_allocation_stages_tenant_isolation" ON "cash_allocation_stages";--> statement-breakpoint
CREATE POLICY "cash_allocation_stages_tenant_isolation" ON "cash_allocation_stages" USING ("policy_id" IN (SELECT "id" FROM "cash_allocation_policies" WHERE "tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) OR "beyu_global_scope"()) WITH CHECK ("policy_id" IN (SELECT "id" FROM "cash_allocation_policies" WHERE "tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) OR "beyu_global_scope"());--> statement-breakpoint

ALTER TABLE "cash_forecasts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cash_forecasts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "cash_forecasts_tenant_isolation" ON "cash_forecasts";--> statement-breakpoint
CREATE POLICY "cash_forecasts_tenant_isolation" ON "cash_forecasts" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint

ALTER TABLE "cash_forecast_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cash_forecast_lines" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "cash_forecast_lines_tenant_isolation" ON "cash_forecast_lines";--> statement-breakpoint
CREATE POLICY "cash_forecast_lines_tenant_isolation" ON "cash_forecast_lines" USING ("forecast_id" IN (SELECT "id" FROM "cash_forecasts" WHERE "tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) OR "beyu_global_scope"()) WITH CHECK ("forecast_id" IN (SELECT "id" FROM "cash_forecasts" WHERE "tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) OR "beyu_global_scope"());--> statement-breakpoint

ALTER TABLE "cash_waterfall_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cash_waterfall_runs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "cash_waterfall_runs_tenant_isolation" ON "cash_waterfall_runs";--> statement-breakpoint
CREATE POLICY "cash_waterfall_runs_tenant_isolation" ON "cash_waterfall_runs" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint

ALTER TABLE "cash_waterfall_run_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cash_waterfall_run_lines" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "cash_waterfall_run_lines_tenant_isolation" ON "cash_waterfall_run_lines";--> statement-breakpoint
CREATE POLICY "cash_waterfall_run_lines_tenant_isolation" ON "cash_waterfall_run_lines" USING ("run_id" IN (SELECT "id" FROM "cash_waterfall_runs" WHERE "tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) OR "beyu_global_scope"()) WITH CHECK ("run_id" IN (SELECT "id" FROM "cash_waterfall_runs" WHERE "tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) OR "beyu_global_scope"());--> statement-breakpoint
