/**
 * Enterprise Cash Waterfall — register schema (migration 0095).
 *
 * Liquidity-management plane for Finance OS: classified cash positions,
 * recognised cash flow events, known obligations, versioned allocation
 * policies/stages, strict actual/forecast-separated forecasts, and
 * reproducible waterfall runs.
 *
 * Design rules (mirrored from the SQL CHECKs):
 *   * Money is integer minor units (numeric(38,0)); engines compute in BigInt.
 *   * Allocation ORDER is per-policy DATA (governing basis: law / agreement /
 *     covenant / entity policy) — never a hardcoded universal legal priority.
 *   * cash_flow_events holds ACTUALS ONLY; cash_forecast_lines holds
 *     FORECASTS ONLY. Forecasts never authorize payments or accounting
 *     entries.
 *   * Positions and runs point at sources (treasury_positions, ledger
 *     accounts); no parallel ledger is created here.
 */
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { legalEntities, tenants } from "./core";
import { users } from "./identity";

export const CASH_SOURCE_TYPES = ["BANK_REPORTED", "GL"] as const;
export const CASH_AVAILABILITY_KINDS = [
  "UNRESTRICTED",
  "RESTRICTED",
  "COMMITTED",
  "OPERATING_RESERVE",
] as const;
export const CASH_RECONCILIATION_STATES = ["RECONCILED", "UNRECONCILED"] as const;
export const CASH_FLOW_KINDS = [
  "CUSTOMER_RECEIPT",
  "RECEIVABLES_COLLECTION",
  "OPERATING_RECEIPT",
  "FINANCING_PROCEEDS",
  "CAPITAL_CONTRIBUTION",
  "INVESTMENT_PROCEEDS",
  "INTERCOMPANY_RECEIPT_APPROVED",
  "ASSET_DISPOSAL",
  "OTHER_AUTHORIZED_RECEIPT",
  "AUTHORIZED_PAYMENT",
] as const;
export const CASH_OBLIGATION_KINDS = [
  "STATUTORY_TAX",
  "PAYROLL",
  "ESSENTIAL_OPERATIONS",
  "SUPPLIER_CREDITOR",
  "DEBT_SERVICE",
  "MINIMUM_LIQUIDITY_RESERVE",
  "WORKING_CAPITAL",
  "CAPITAL_EXPENDITURE",
  "INTERCOMPANY_FUNDING",
  "DISTRIBUTION",
  "OTHER",
] as const;
export const CASH_STAGE_KINDS = [
  "STATUTORY_OBLIGATIONS",
  "PAYROLL_ESSENTIAL",
  "ESSENTIAL_OPERATIONS",
  "SUPPLIERS_CREDITORS",
  "DEBT_SERVICE",
  "MINIMUM_LIQUIDITY_RESERVE",
  "WORKING_CAPITAL",
  "CAPITAL_EXPENDITURE",
  "INTERCOMPANY_FUNDING",
  "AUTHORIZED_DISTRIBUTIONS",
  "CARRY_FORWARD",
] as const;
export const CASH_HORIZON_KINDS = [
  "DAILY",
  "WEEKLY",
  "MONTHLY",
  "QUARTERLY",
  "ANNUAL",
  "ROLLING_13_WEEK",
] as const;
export const CASH_SCENARIOS = ["BASE", "UPSIDE", "DOWNSIDE", "STRESS"] as const;

export type CashFlowKind = (typeof CASH_FLOW_KINDS)[number];
export type CashObligationKind = (typeof CASH_OBLIGATION_KINDS)[number];
export type CashStageKind = (typeof CASH_STAGE_KINDS)[number];

/** A classified cash balance pointing at its source of truth. */
export const cashPositions = pgTable(
  "cash_positions",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    legalEntityId: text("legal_entity_id")
      .notNull()
      .references(() => legalEntities.id),
    currency: text("currency").notNull(),
    asOf: date("as_of").notNull(),
    sourceType: text("source_type").notNull(),
    sourceRef: text("source_ref").notNull(),
    amountMinor: numeric("amount_minor", { precision: 38, scale: 0 }).notNull(),
    availabilityKind: text("availability_kind").notNull(),
    restrictionRef: text("restriction_ref"),
    reconciliationStatus: text("reconciliation_status").notNull(),
    evidenceRef: text("evidence_ref").notNull(),
    recordedBy: text("recorded_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("cash_positions_source_uidx").on(
      t.tenantId,
      t.legalEntityId,
      t.currency,
      t.asOf,
      t.sourceType,
      t.sourceRef,
    ),
    index("cash_positions_as_of_idx").on(t.tenantId, t.legalEntityId, t.asOf),
  ],
);

/**
 * A recognised cash movement. ACTUALS ONLY — forecasts live exclusively in
 * cash_forecast_lines. The unique idempotency key makes duplicate
 * recognition structurally impossible.
 */
export const cashFlowEvents = pgTable(
  "cash_flow_events",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    legalEntityId: text("legal_entity_id")
      .notNull()
      .references(() => legalEntities.id),
    currency: text("currency").notNull(),
    direction: text("direction").notNull(),
    flowKind: text("flow_kind").notNull(),
    amountMinor: numeric("amount_minor", { precision: 38, scale: 0 }).notNull(),
    occurredOn: date("occurred_on").notNull(),
    effectiveDate: date("effective_date").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    sourceSystem: text("source_system").notNull(),
    sourceRef: text("source_ref"),
    sourceEventId: text("source_event_id"),
    correlationId: text("correlation_id"),
    evidenceRef: text("evidence_ref").notNull(),
    recognizedBy: text("recognized_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("cash_flow_events_idempotency_uidx").on(t.tenantId, t.idempotencyKey),
    index("cash_flow_events_entity_date_idx").on(t.tenantId, t.legalEntityId, t.occurredOn),
  ],
);

/** A known obligation. Allocation order is policy data, never this row. */
export const cashObligations = pgTable(
  "cash_obligations",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    legalEntityId: text("legal_entity_id")
      .notNull()
      .references(() => legalEntities.id),
    currency: text("currency").notNull(),
    obligationKind: text("obligation_kind").notNull(),
    amountMinor: numeric("amount_minor", { precision: 38, scale: 0 }).notNull(),
    paidMinor: numeric("paid_minor", { precision: 38, scale: 0 }).notNull().default("0"),
    status: text("status").notNull().default("OPEN"),
    incurredOn: date("incurred_on").notNull(),
    dueOn: date("due_on").notNull(),
    sourceSystem: text("source_system"),
    sourceRef: text("source_ref"),
    evidenceRef: text("evidence_ref").notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("cash_obligations_entity_due_idx").on(t.tenantId, t.legalEntityId, t.dueOn)],
);

/** Versioned allocation policy drawn from law, agreements, covenants or policy. */
export const cashAllocationPolicies = pgTable(
  "cash_allocation_policies",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    legalEntityId: text("legal_entity_id").references(() => legalEntities.id),
    code: text("code").notNull(),
    version: text("version").notNull(),
    name: text("name").notNull(),
    jurisdictionCode: text("jurisdiction_code").notNull(),
    currency: text("currency").notNull(),
    governingBasis: text("governing_basis").notNull(),
    governingRef: text("governing_ref").notNull(),
    availableLiquidityRule: jsonb("available_liquidity_rule")
      .$type<Record<string, boolean | string | number>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    roundingPolicy: text("rounding_policy").notNull().default("LARGEST_REMAINDER"),
    residualStageCode: text("residual_stage_code"),
    status: text("status").notNull().default("DRAFT"),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    approvedBy: text("approved_by").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    approvedByResolutionId: text("approved_by_resolution_id"),
    evidenceRef: text("evidence_ref"),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("cash_allocation_policies_code_version_uidx").on(
      t.tenantId,
      t.legalEntityId,
      t.code,
      t.version,
    ),
  ],
);

/** One ordered allocation stage of a policy version. */
export const cashAllocationStages = pgTable(
  "cash_allocation_stages",
  {
    id: text("id").primaryKey(),
    policyId: text("policy_id")
      .notNull()
      .references(() => cashAllocationPolicies.id),
    sequence: integer("sequence").notNull(),
    stageCode: text("stage_code").notNull(),
    stageName: text("stage_name").notNull(),
    stageKind: text("stage_kind").notNull(),
    coversKinds: jsonb("covers_kinds").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    maxAllocationMinor: numeric("max_allocation_minor", { precision: 38, scale: 0 }),
    minReserveFloorMinor: numeric("min_reserve_floor_minor", { precision: 38, scale: 0 }),
    percentageCapBps: integer("percentage_cap_bps"),
    eligibilityRef: text("eligibility_ref"),
    legalOrContractualBasis: text("legal_or_contractual_basis"),
    evidenceRef: text("evidence_ref"),
    mandatory: boolean("mandatory").notNull().default(true),
  },
  (t) => [
    uniqueIndex("cash_allocation_stages_policy_seq_uidx").on(t.policyId, t.sequence),
    uniqueIndex("cash_allocation_stages_policy_code_uidx").on(t.policyId, t.stageCode),
  ],
);

/**
 * FORECAST-ONLY register. Rows here can never authorize payments or create
 * accounting entries; the run engine treats them as planning data strictly
 * separate from ACTUAL cash.
 */
export const cashForecasts = pgTable(
  "cash_forecasts",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    legalEntityId: text("legal_entity_id")
      .notNull()
      .references(() => legalEntities.id),
    currency: text("currency").notNull(),
    code: text("code").notNull(),
    version: text("version").notNull(),
    name: text("name").notNull(),
    horizonKind: text("horizon_kind").notNull(),
    scenario: text("scenario").notNull().default("BASE"),
    periodFrom: date("period_from").notNull(),
    periodTo: date("period_to").notNull(),
    status: text("status").notNull().default("DRAFT"),
    supersedesId: text("supersedes_id").references((): AnyPgColumn => cashForecasts.id),
    preparedBy: text("prepared_by")
      .notNull()
      .references(() => users.id),
    approvedBy: text("approved_by").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("cash_forecasts_code_version_uidx").on(t.tenantId, t.legalEntityId, t.code, t.version),
  ],
);

export const cashForecastLines = pgTable(
  "cash_forecast_lines",
  {
    id: text("id").primaryKey(),
    forecastId: text("forecast_id")
      .notNull()
      .references(() => cashForecasts.id),
    periodKey: text("period_key").notNull(),
    direction: text("direction").notNull(),
    flowKind: text("flow_kind").notNull(),
    amountMinor: numeric("amount_minor", { precision: 38, scale: 0 }).notNull(),
    currency: text("currency").notNull(),
    note: text("note"),
  },
  (t) => [index("cash_forecast_lines_forecast_idx").on(t.forecastId, t.periodKey)],
);

/** A reproducible waterfall run: classifications, allocations, gaps, hash. */
export const cashWaterfallRuns = pgTable(
  "cash_waterfall_runs",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    legalEntityId: text("legal_entity_id")
      .notNull()
      .references(() => legalEntities.id),
    currency: text("currency").notNull(),
    asOf: date("as_of").notNull(),
    policyId: text("policy_id")
      .notNull()
      .references(() => cashAllocationPolicies.id),
    policyVersion: text("policy_version").notNull(),
    runKind: text("run_kind").notNull(),
    openingCashMinor: numeric("opening_cash_minor", { precision: 38, scale: 0 }).notNull(),
    bankReportedMinor: numeric("bank_reported_minor", { precision: 38, scale: 0 }).notNull(),
    glCashMinor: numeric("gl_cash_minor", { precision: 38, scale: 0 }).notNull(),
    reconciledMinor: numeric("reconciled_minor", { precision: 38, scale: 0 }).notNull(),
    unreconciledMinor: numeric("unreconciled_minor", { precision: 38, scale: 0 }).notNull(),
    restrictedMinor: numeric("restricted_minor", { precision: 38, scale: 0 }).notNull(),
    unrestrictedMinor: numeric("unrestricted_minor", { precision: 38, scale: 0 }).notNull(),
    committedMinor: numeric("committed_minor", { precision: 38, scale: 0 }).notNull(),
    operatingReserveMinor: numeric("operating_reserve_minor", { precision: 38, scale: 0 }).notNull(),
    inflowsMinor: numeric("inflows_minor", { precision: 38, scale: 0 }).notNull(),
    knownObligationsMinor: numeric("known_obligations_minor", { precision: 38, scale: 0 }).notNull(),
    availableLiquidityMinor: numeric("available_liquidity_minor", { precision: 38, scale: 0 }).notNull(),
    allocatedMinor: numeric("allocated_minor", { precision: 38, scale: 0 }).notNull(),
    reserveShortfallMinor: numeric("reserve_shortfall_minor", { precision: 38, scale: 0 }).notNull(),
    fundingGapMinor: numeric("funding_gap_minor", { precision: 38, scale: 0 }).notNull(),
    eligibleDistributableMinor: numeric("eligible_distributable_minor", { precision: 38, scale: 0 }).notNull(),
    carryForwardMinor: numeric("carry_forward_minor", { precision: 38, scale: 0 }).notNull(),
    closingMinor: numeric("closing_minor", { precision: 38, scale: 0 }).notNull(),
    explanation: jsonb("explanation").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    engineVersion: text("engine_version").notNull(),
    reproducibilityHash: text("reproducibility_hash").notNull(),
    status: text("status").notNull().default("SIMULATED"),
    executedBy: text("executed_by")
      .notNull()
      .references(() => users.id),
    executedAt: timestamp("executed_at", { withTimezone: true }).notNull().defaultNow(),
    approvedBy: text("approved_by").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    approvedByResolutionId: text("approved_by_resolution_id"),
  },
  (t) => [index("cash_waterfall_runs_entity_idx").on(t.tenantId, t.legalEntityId, t.asOf)],
);

export const cashWaterfallRunLines = pgTable(
  "cash_waterfall_run_lines",
  {
    id: text("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => cashWaterfallRuns.id),
    sequence: integer("sequence").notNull(),
    stageCode: text("stage_code").notNull(),
    stageKind: text("stage_kind").notNull(),
    requestedMinor: numeric("requested_minor", { precision: 38, scale: 0 }).notNull(),
    allocatedMinor: numeric("allocated_minor", { precision: 38, scale: 0 }).notNull(),
    shortfallMinor: numeric("shortfall_minor", { precision: 38, scale: 0 }).notNull(),
    carryForwardMinor: numeric("carry_forward_minor", { precision: 38, scale: 0 }).notNull(),
    remainingAfterMinor: numeric("remaining_after_minor", { precision: 38, scale: 0 }).notNull(),
    basis: text("basis").notNull(),
    formula: text("formula").notNull(),
    evidenceRef: text("evidence_ref"),
    obligationRefs: jsonb("obligation_refs").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  },
  (t) => [index("cash_waterfall_run_lines_run_idx").on(t.runId, t.sequence)],
);

export type CashPosition = typeof cashPositions.$inferSelect;
export type CashFlowEvent = typeof cashFlowEvents.$inferSelect;
export type CashObligation = typeof cashObligations.$inferSelect;
export type CashAllocationPolicy = typeof cashAllocationPolicies.$inferSelect;
export type CashAllocationStage = typeof cashAllocationStages.$inferSelect;
export type CashForecast = typeof cashForecasts.$inferSelect;
export type CashForecastLine = typeof cashForecastLines.$inferSelect;
export type CashWaterfallRun = typeof cashWaterfallRuns.$inferSelect;
export type CashWaterfallRunLine = typeof cashWaterfallRunLines.$inferSelect;
