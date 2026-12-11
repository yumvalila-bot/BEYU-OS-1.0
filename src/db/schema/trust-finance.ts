/**
 * BEYU OS — BEYU FAMILY TRUST financial registers (PR #145 continuation,
 * X10THINK mandate workstream ONE, §6.2–§6.4).
 *
 * Trust-owned savings / wealth-preservation, investment portfolio and
 * income/capital classification registers. Migration 0098. These are the
 * TRUST's own books: they are NOT the Family Office capital registers
 * (family-office-capital.ts) and NOT operating-company ledgers. Finance OS /
 * CAP_POSTING remain untouched — no table here posts a journal or authorises
 * a bank operation.
 *
 * Conventions: money is `numeric(38,0)` MINOR units (deterministic integer
 * arithmetic, same as the waterfall engines); closed-vocabulary CHECKs mirror
 * the SQL; uniques/FKs mirror the SQL exactly (the schema-drift gate compares
 * them). Valuations carry no realized column — unrealized value can never
 * become distributable cash through this module.
 */
import {
  boolean,
  date,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";

const minor = (name: string) => numeric(name, { precision: 38, scale: 0 });
const id = (name = "id") => text(name).primaryKey();

export const trustSavingsAccounts = pgTable("trust_savings_accounts", {
  id: id(),
  tenantId: text("tenant_id").notNull(),
  trustEntityId: text("trust_entity_id").notNull(),
  accountLabel: text("account_label").notNull(),
  accountKind: text("account_kind").notNull(),
  bankName: text("bank_name").notNull(),
  bankAccountRef: text("bank_account_ref").notNull(),
  currency: text("currency").notNull(),
  principalMinor: minor("principal_minor").notNull().default("0"),
  accruedInterestMinor: minor("accrued_interest_minor").notNull().default("0"),
  restrictionKind: text("restriction_kind").notNull().default("UNRESTRICTED"),
  restrictionRef: text("restriction_ref"),
  opensOn: date("opens_on"),
  maturityOn: date("maturity_on"),
  renewalPolicy: text("renewal_policy").notNull().default("REQUIRES_TRUSTEE_APPROVAL"),
  interestRateBps: integer("interest_rate_bps"),
  rateEvidenceRef: text("rate_evidence_ref"),
  evidenceRef: text("evidence_ref").notNull(),
  status: text("status").notNull().default("OPEN"),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const trustSavingsMovements = pgTable(
  "trust_savings_movements",
  {
    id: id(),
    tenantId: text("tenant_id").notNull(),
    savingsAccountId: text("savings_account_id")
      .notNull()
      .references(() => trustSavingsAccounts.id),
    movementKind: text("movement_kind").notNull(),
    amountMinor: minor("amount_minor").notNull(),
    currency: text("currency").notNull(),
    effectiveOn: date("effective_on").notNull(),
    purposeRef: text("purpose_ref"),
    evidenceRef: text("evidence_ref").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    recordedBy: text("recorded_by").notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("trust_savings_movements_idem_uidx").on(t.tenantId, t.idempotencyKey)],
);

export const trustReserveTargets = pgTable("trust_reserve_targets", {
  id: id(),
  tenantId: text("tenant_id").notNull(),
  trustEntityId: text("trust_entity_id").notNull(),
  targetKind: text("target_kind").notNull(),
  targetMinor: minor("target_minor").notNull(),
  floorMinor: minor("floor_minor").notNull().default("0"),
  currency: text("currency").notNull(),
  horizonNote: text("horizon_note"),
  objectiveNote: text("objective_note"),
  status: text("status").notNull().default("PROPOSED"),
  approvalRef: text("approval_ref"),
  approvedBy: text("approved_by"),
  evidenceRef: text("evidence_ref").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const trustInvestmentHoldings = pgTable(
  "trust_investment_holdings",
  {
    id: id(),
    tenantId: text("tenant_id").notNull(),
    trustEntityId: text("trust_entity_id").notNull(),
    holdingRef: text("holding_ref").notNull(),
    instrumentKind: text("instrument_kind").notNull(),
    instrumentName: text("instrument_name").notNull(),
    jurisdictionCode: text("jurisdiction_code"),
    acquisitionDate: date("acquisition_date"),
    costBasisMinor: minor("cost_basis_minor").notNull().default("0"),
    currency: text("currency").notNull(),
    valuationMethod: text("valuation_method").notNull(),
    latestValuationMinor: minor("latest_valuation_minor").notNull().default("0"),
    latestValuationDate: date("latest_valuation_date"),
    realizedProceedsMinor: minor("realized_proceeds_minor").notNull().default("0"),
    restrictionsNote: text("restrictions_note"),
    sourceDocumentsRef: text("source_documents_ref").notNull(),
    approvalEvidenceRef: text("approval_evidence_ref").notNull(),
    status: text("status").notNull().default("PROPOSED"),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("trust_investment_holdings_ref_uidx").on(t.tenantId, t.holdingRef)],
);

export const trustInvestmentValuations = pgTable(
  "trust_investment_valuations",
  {
    id: id(),
    tenantId: text("tenant_id").notNull(),
    holdingId: text("holding_id")
      .notNull()
      .references(() => trustInvestmentHoldings.id),
    valuationDate: date("valuation_date").notNull(),
    valueMinor: minor("value_minor").notNull(),
    currency: text("currency").notNull(),
    valuationMethod: text("valuation_method").notNull(),
    valuerNote: text("valuer_note"),
    evidenceRef: text("evidence_ref").notNull(),
    recordedBy: text("recorded_by").notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("trust_investment_valuations_holding_idx").on(t.holdingId)],
);

export const trustInvestmentIncomeEvents = pgTable(
  "trust_investment_income_events",
  {
    id: id(),
    tenantId: text("tenant_id").notNull(),
    holdingId: text("holding_id")
      .notNull()
      .references(() => trustInvestmentHoldings.id),
    eventKind: text("event_kind").notNull(),
    amountMinor: minor("amount_minor").notNull(),
    currency: text("currency").notNull(),
    effectiveOn: date("effective_on").notNull(),
    realized: boolean("realized").notNull(),
    evidenceRef: text("evidence_ref").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    recordedBy: text("recorded_by").notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("trust_investment_income_events_idem_uidx").on(t.tenantId, t.idempotencyKey),
    index("trust_investment_income_events_holding_idx").on(t.holdingId),
  ],
);

export const trustIncomeEvents = pgTable(
  "trust_income_events",
  {
    id: id(),
    tenantId: text("tenant_id").notNull(),
    trustEntityId: text("trust_entity_id").notNull(),
    eventKind: text("event_kind").notNull(),
    classification: text("classification").notNull(),
    amountMinor: minor("amount_minor").notNull(),
    currency: text("currency").notNull(),
    effectiveOn: date("effective_on").notNull(),
    sourceRef: text("source_ref"),
    evidenceRef: text("evidence_ref").notNull(),
    classificationBasis: text("classification_basis").notNull(),
    basisRef: text("basis_ref").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    recordedBy: text("recorded_by").notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("trust_income_events_idem_uidx").on(t.tenantId, t.idempotencyKey)],
);

export type TrustSavingsAccount = typeof trustSavingsAccounts.$inferSelect;
export type TrustSavingsMovement = typeof trustSavingsMovements.$inferSelect;
export type TrustReserveTarget = typeof trustReserveTargets.$inferSelect;
export type TrustInvestmentHolding = typeof trustInvestmentHoldings.$inferSelect;
export type TrustInvestmentValuation = typeof trustInvestmentValuations.$inferSelect;
export type TrustInvestmentIncomeEvent = typeof trustInvestmentIncomeEvents.$inferSelect;
export type TrustIncomeEvent = typeof trustIncomeEvents.$inferSelect;
