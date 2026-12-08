/**
 * BEYU OS — BeYu Family Trust beneficiary distribution administration
 * (PR #145 continuation, X10THINK mandate §6.5). Migration 0099.
 *
 * ONE governed workflow record per distribution request: request →
 * eligibility verification → calculation → trustee decision → payment
 * preparation → bank settlement evidence, plus corrections that reference the
 * original instead of overwriting it. A calculated entitlement is never a
 * payment authorisation (statuses keep CALCULATED / PAYMENT_PREPARED /
 * SETTLED distinct; money never moves here). Money is numeric(38,0) minor
 * units. FK/unique shapes mirror the SQL exactly (schema-drift gate).
 */
import {
  date,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";

const minor = (name: string) => numeric(name, { precision: 38, scale: 0 });

export const trustDistributionRequests = pgTable(
  "trust_distribution_requests",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    trustEntityId: text("trust_entity_id").notNull(),
    requestRef: text("request_ref").notNull(),
    beneficiaryId: text("beneficiary_id").notNull(),
    instrumentRef: text("instrument_ref"),
    decisionRef: text("decision_ref"),
    requestKind: text("request_kind").notNull(),
    distributionCategory: text("distribution_category").notNull(),
    incomeCapitalClass: text("income_capital_class").notNull(),
    legalBasis: text("legal_basis").notNull(),
    deedClauseOrPolicyRef: text("deed_clause_or_policy_ref").notNull(),
    eligibilityStatus: text("eligibility_status").notNull().default("PENDING"),
    eligibilityEvidenceRef: text("eligibility_evidence_ref"),
    availableFundsMinor: minor("available_funds_minor"),
    currency: text("currency").notNull(),
    calculationNote: text("calculation_note"),
    calculatedAmountMinor: minor("calculated_amount_minor"),
    taxTreatmentNote: text("tax_treatment_note"),
    withholdingMinor: minor("withholding_minor").notNull().default("0"),
    conflictDeclarationRef: text("conflict_declaration_ref"),
    status: text("status").notNull().default("REQUESTED"),
    approvalRef: text("approval_ref"),
    approvedBy: text("approved_by"),
    paymentAuthorizationRef: text("payment_authorization_ref"),
    bankReference: text("bank_reference"),
    settlementEvidenceRef: text("settlement_evidence_ref"),
    settledAmountMinor: minor("settled_amount_minor"),
    correctionOfId: text("correction_of_id"),
    recordedBy: text("recorded_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("trust_distribution_requests_ref_uidx").on(t.tenantId, t.requestRef),
    index("trust_distribution_requests_beneficiary_idx").on(t.beneficiaryId),
    index("trust_distribution_requests_correction_idx").on(t.correctionOfId),
  ],
);

export type TrustDistributionRequest = typeof trustDistributionRequests.$inferSelect;
