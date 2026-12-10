/**
 * Investment & Distribution Waterfall — register schema (migration 0096).
 *
 * Contract-governed allocation of REALIZED investment proceeds among
 * investors and other entitled parties, extending the private-capital
 * substrate (private_funds, participants, capital calls, distributions,
 * exit events) — never duplicating an investor master or ledger.
 *
 * Design rules (mirrored from the SQL CHECKs):
 *   * Every rate (preferred return, catch-up, carry, escrow, withholding)
 *     is recorded from an approved, versioned agreement with evidence —
 *     nothing is hardcoded in code or schema.
 *   * Only REALIZED proceeds enter; eligible = gross − permitted deductions
 *     is DB-enforced. Unrealized valuation gains have no path in.
 *   * A calculation is not a payment authorization: release requires the
 *     six-role review quorum by distinct principals (maker-checker).
 *   * Withholding parameters REFERENCE tax_determination_rules; no rate is
 *     duplicated and nothing here files or pays tax.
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
import { tenants } from "./core";
import { users } from "./identity";
import { privateFunds, privateFundParticipants } from "./finance-intelligence";

export const INVESTMENT_TIER_KINDS = [
  "RETURN_OF_CAPITAL",
  "PREFERRED_RETURN",
  "GP_CATCH_UP",
  "CARRIED_INTEREST",
  "RESIDUAL",
  "ESCROW_HOLDBACK",
  "WITHHOLDING",
  "CLAWBACK_OFFSET",
  "OTHER_ENTITLEMENT",
] as const;
export const INVESTMENT_BENEFICIARY_CLASSES = [
  "LP",
  "GP",
  "CO_INVESTOR",
  "ESCROW_AGENT",
  "TAX_AUTHORITY",
  "OTHER",
] as const;
export const DISTRIBUTION_REVIEW_ROLES = [
  "FINANCE",
  "TAX",
  "LEGAL",
  "INVESTMENT",
  "ENTITY_MANAGEMENT",
  "TREASURY",
] as const;

/** Versioned, agreement-referenced waterfall terms. */
export const investmentAgreementTerms = pgTable(
  "investment_agreement_terms",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    fundId: text("fund_id")
      .notNull()
      .references(() => privateFunds.id),
    agreementRef: text("agreement_ref").notNull(),
    version: text("version").notNull(),
    name: text("name").notNull(),
    currency: text("currency").notNull(),
    preferredReturnBps: integer("preferred_return_bps"),
    preferredCompounding: text("preferred_compounding").notNull().default("NONE"),
    catchUpBps: integer("catch_up_bps"),
    carryBps: integer("carry_bps"),
    escrowBps: integer("escrow_bps"),
    roundingPolicy: text("rounding_policy").notNull().default("LARGEST_REMAINDER"),
    residualPolicy: text("residual_policy").notNull().default("RETURN_TO_LPS_PRO_RATA"),
    residualRecipientPartyId: text("residual_recipient_party_id"),
    /** [{partyRef|classRef, taxRuleId, basis}] — rate lives in the tax rule. */
    withholdingRule: jsonb("withholding_rule")
      .$type<{ scope: string; taxRuleId: string; basisNote?: string }[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    status: text("status").notNull().default("DRAFT"),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    legalBasis: text("legal_basis"),
    evidenceRef: text("evidence_ref"),
    approvedBy: text("approved_by").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    approvedByResolutionId: text("approved_by_resolution_id"),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("investment_agreement_terms_fund_version_uidx").on(t.fundId, t.version)],
);

/** One ordered contractual tier of a terms version. */
export const investmentWaterfallTiers = pgTable(
  "investment_waterfall_tiers",
  {
    id: text("id").primaryKey(),
    termsId: text("terms_id")
      .notNull()
      .references(() => investmentAgreementTerms.id),
    sequence: integer("sequence").notNull(),
    tierKind: text("tier_kind").notNull(),
    tierName: text("tier_name").notNull(),
    beneficiaryClass: text("beneficiary_class").notNull(),
    beneficiaryPartyId: text("beneficiary_party_id"),
    rateBps: integer("rate_bps"),
    fixedAmountMinor: numeric("fixed_amount_minor", { precision: 38, scale: 0 }),
    capMinor: numeric("cap_minor", { precision: 38, scale: 0 }),
    legalBasis: text("legal_basis"),
    evidenceRef: text("evidence_ref"),
    mandatory: boolean("mandatory").notNull().default(true),
  },
  (t) => [uniqueIndex("investment_waterfall_tiers_terms_seq_uidx").on(t.termsId, t.sequence)],
);

/** REALIZED proceeds only. eligible = gross − deductions is DB-enforced. */
export const investmentRealizedProceeds = pgTable(
  "investment_realized_proceeds",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    fundId: text("fund_id")
      .notNull()
      .references(() => privateFunds.id),
    sourceKind: text("source_kind").notNull(),
    sourceRef: text("source_ref").notNull(),
    currency: text("currency").notNull(),
    grossProceedsMinor: numeric("gross_proceeds_minor", { precision: 38, scale: 0 }).notNull(),
    permittedDeductionsMinor: numeric("permitted_deductions_minor", { precision: 38, scale: 0 })
      .notNull()
      .default("0"),
    eligibleProceedsMinor: numeric("eligible_proceeds_minor", { precision: 38, scale: 0 }).notNull(),
    realizedOn: date("realized_on").notNull(),
    dataState: text("data_state").notNull().default("CALCULATED"),
    status: text("status").notNull().default("RECORDED"),
    idempotencyKey: text("idempotency_key").notNull(),
    evidenceRef: text("evidence_ref").notNull(),
    recordedBy: text("recorded_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("investment_realized_proceeds_idempotency_uidx").on(t.tenantId, t.idempotencyKey),
    index("investment_realized_proceeds_fund_idx").on(t.fundId, t.realizedOn),
  ],
);

/** Append-only movements on participants' capital accounts. */
export const investorCapitalAccountMovements = pgTable(
  "investor_capital_account_movements",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    participantId: text("participant_id")
      .notNull()
      .references(() => privateFundParticipants.id),
    fundId: text("fund_id")
      .notNull()
      .references(() => privateFunds.id),
    movementKind: text("movement_kind").notNull(),
    amountMinor: numeric("amount_minor", { precision: 38, scale: 0 }).notNull(),
    currency: text("currency").notNull(),
    occurredOn: date("occurred_on").notNull(),
    refTable: text("ref_table"),
    refId: text("ref_id"),
    evidenceRef: text("evidence_ref"),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("investor_capital_account_movements_participant_idx").on(t.participantId, t.occurredOn),
  ],
);

/**
 * One distribution calculation. A CALCULATION IS NOT A PAYMENT
 * AUTHORIZATION — release requires the six-role quorum (below).
 */
export const investmentDistributionRuns = pgTable(
  "investment_distribution_runs",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    fundId: text("fund_id")
      .notNull()
      .references(() => privateFunds.id),
    termsId: text("terms_id")
      .notNull()
      .references(() => investmentAgreementTerms.id),
    proceedsIds: jsonb("proceeds_ids").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    currency: text("currency").notNull(),
    eligibleProceedsMinor: numeric("eligible_proceeds_minor", { precision: 38, scale: 0 }).notNull(),
    totalAllocatedMinor: numeric("total_allocated_minor", { precision: 38, scale: 0 }).notNull(),
    totalCarryMinor: numeric("total_carry_minor", { precision: 38, scale: 0 }).notNull(),
    totalWithholdingMinor: numeric("total_withholding_minor", { precision: 38, scale: 0 }).notNull(),
    totalEscrowMinor: numeric("total_escrow_minor", { precision: 38, scale: 0 }).notNull(),
    unallocatedMinor: numeric("unallocated_minor", { precision: 38, scale: 0 }).notNull(),
    roundingAdjustments: jsonb("rounding_adjustments")
      .$type<{ lineRef: string; adjustmentMinor: string; policy: string }[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    explanation: jsonb("explanation").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    engineVersion: text("engine_version").notNull(),
    reproducibilityHash: text("reproducibility_hash").notNull(),
    calculationStatus: text("calculation_status").notNull().default("CALCULATED"),
    calculatedBy: text("calculated_by")
      .notNull()
      .references(() => users.id),
    calculatedAt: timestamp("calculated_at", { withTimezone: true }).notNull().defaultNow(),
    releasedBy: text("released_by").references(() => users.id),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    releaseRef: text("release_ref"),
  },
  (t) => [index("investment_distribution_runs_fund_idx").on(t.fundId, t.calculatedAt)],
);

/** Per-tier, per-beneficiary allocation line of one run. */
export const investmentDistributionAllocations = pgTable(
  "investment_distribution_allocations",
  {
    id: text("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => investmentDistributionRuns.id),
    sequence: integer("sequence").notNull(),
    tierKind: text("tier_kind").notNull(),
    tierName: text("tier_name").notNull(),
    beneficiaryClass: text("beneficiary_class").notNull(),
    participantId: text("participant_id").references(() => privateFundParticipants.id),
    beneficiaryPartyId: text("beneficiary_party_id"),
    basisMinor: numeric("basis_minor", { precision: 38, scale: 0 }).notNull(),
    allocatedMinor: numeric("allocated_minor", { precision: 38, scale: 0 }).notNull(),
    cumulativePriorMinor: numeric("cumulative_prior_minor", { precision: 38, scale: 0 })
      .notNull()
      .default("0"),
    formula: text("formula").notNull(),
    legalBasis: text("legal_basis"),
    evidenceRef: text("evidence_ref"),
  },
  (t) => [index("investment_distribution_allocations_run_idx").on(t.runId, t.sequence)],
);

/** Six-role review quorum. Distinct principals per role (maker-checker). */
export const distributionRunApprovals = pgTable(
  "distribution_run_approvals",
  {
    id: text("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => investmentDistributionRuns.id),
    reviewRole: text("review_role").notNull(),
    decision: text("decision").notNull(),
    decidedBy: text("decided_by")
      .notNull()
      .references(() => users.id),
    decisionRef: text("decision_ref"),
    note: text("note"),
    decidedAt: timestamp("decided_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("distribution_run_approvals_run_role_uidx").on(t.runId, t.reviewRole)],
);

export const investmentEscrowHolds = pgTable(
  "investment_escrow_holds",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    runId: text("run_id").references(() => investmentDistributionRuns.id),
    fundId: text("fund_id")
      .notNull()
      .references(() => privateFunds.id),
    participantId: text("participant_id").references(() => privateFundParticipants.id),
    beneficiaryPartyId: text("beneficiary_party_id"),
    amountMinor: numeric("amount_minor", { precision: 38, scale: 0 }).notNull(),
    currency: text("currency").notNull(),
    reason: text("reason").notNull(),
    status: text("status").notNull().default("HELD"),
    releasedRef: text("released_ref"),
    evidenceRef: text("evidence_ref").notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("investment_escrow_holds_fund_idx").on(t.fundId, t.status)],
);

export const investmentClawbacks = pgTable(
  "investment_clawbacks",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    fundId: text("fund_id")
      .notNull()
      .references(() => privateFunds.id),
    participantId: text("participant_id").references(() => privateFundParticipants.id),
    beneficiaryPartyId: text("beneficiary_party_id"),
    amountMinor: numeric("amount_minor", { precision: 38, scale: 0 }).notNull(),
    currency: text("currency").notNull(),
    reason: text("reason").notNull(),
    assessedOn: date("assessed_on").notNull(),
    status: text("status").notNull().default("ASSESSED"),
    recoveredMinor: numeric("recovered_minor", { precision: 38, scale: 0 }).notNull().default("0"),
    recoveredRef: text("recovered_ref"),
    evidenceRef: text("evidence_ref").notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("investment_clawbacks_fund_idx").on(t.fundId, t.status)],
);

export type InvestmentAgreementTerms = typeof investmentAgreementTerms.$inferSelect;
export type InvestmentWaterfallTier = typeof investmentWaterfallTiers.$inferSelect;
export type InvestmentRealizedProceeds = typeof investmentRealizedProceeds.$inferSelect;
export type InvestorCapitalAccountMovement = typeof investorCapitalAccountMovements.$inferSelect;
export type InvestmentDistributionRun = typeof investmentDistributionRuns.$inferSelect;
export type InvestmentDistributionAllocation = typeof investmentDistributionAllocations.$inferSelect;
export type DistributionRunApproval = typeof distributionRunApprovals.$inferSelect;
export type InvestmentEscrowHold = typeof investmentEscrowHolds.$inferSelect;
export type InvestmentClawback = typeof investmentClawbacks.$inferSelect;
