/**
 * BEYU OS — Single-Entry business-event register and unified tax-integrity
 * registers (mandate: "Capture once. Classify once. Generate balanced
 * double-entry records automatically. Synchronize all authorized registers.
 * Reconcile continuously. Preserve a complete audit trail.").
 *
 * MATERIALIZED by migration 0102.
 *
 * Identity separation is structural: the business event, the accounting
 * journal, the tax event, the assessment, the return and the tax payment
 * each keep their own row and identity; cross-references make every
 * relationship traceable. A register update references its originating event
 * and never creates another taxable event merely because another register was
 * updated (idempotencyKey uniqueness + the sync machine's at-most-once
 * delivery state in automation_deliveries).
 *
 * Duplicate-taxation doctrine: suppression of a potentially legitimate tax
 * obligation is IMPOSSIBLE in this schema. Detection produces explainable
 * duplicate_tax_reviews rows for authorised human resolution; similar amounts
 * or dates alone are never sufficient to merge or drop legally distinct
 * obligations.
 *
 * Jurisdiction truth: Mainland Tanzania and Zanzibar remain distinguishable
 * through (jurisdiction_code, subnational_jurisdiction) on every tax event;
 * no rate, threshold, deadline or relief is encoded here — amounts and rule
 * references arrive from the versioned Tax Knowledge Engine (0091) or an
 * explicit authority reference, and nothing else.
 *
 * Monetary columns are exact NUMERIC values whose scale is enforced at the
 * currency's ISO 4217 minor units by the service layer (exact-money). They
 * are deliberately NOT pinned to numeric(18,2): currencies are not all 2dp.
 */

import { index, integer, jsonb, numeric, pgTable, text, uniqueIndex, date } from "drizzle-orm/pg-core";
import { legalEntities, tenants } from "./core";
import { taxDeterminationRules } from "./tax-knowledge";

/** Closed processing-status vocabulary of a captured business event. */
export const BUSINESS_EVENT_STATUSES = [
  "RECEIVED",
  "CLASSIFIED",
  "MAPPED",
  "PARTIALLY_SYNCED",
  "SYNCED",
  "FAILED",
] as const;

/**
 * The single authoritative source-event register. Append-only: corrections
 * are superseding events, never edits (0102 trigger).
 */
export const businessEvents = pgTable(
  "business_events",
  {
    /** Stable global event identity. */
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    legalEntityId: text("legal_entity_id").notNull().references(() => legalEntities.id),
    /** Country/jurisdiction of the event (e.g. "TZ"); never inferred. */
    jurisdictionCode: text("jurisdiction_code").notNull(),
    subnationalJurisdiction: text("subnational_jurisdiction"),
    /** Source system and its record identity — the idempotent capture anchor. */
    sourceSystem: text("source_system").notNull(),
    sourceRecordId: text("source_record_id").notNull(),
    eventType: text("event_type").notNull(),
    eventClassification: text("event_classification").notNull().default("UNCLASSIFIED"),
    eventDate: date("event_date").notNull(),
    accountingDate: date("accounting_date").notNull(),
    /** The applicable tax point, when distinct from the transaction date. */
    taxPointDate: date("tax_point_date"),
    currency: text("currency").notNull(),
    /** Exact monetary value at the currency's ISO 4217 scale (service-enforced). */
    amountExact: numeric("amount_exact").notNull(),
    /**
     * Deterministic idempotency key (sha256 of tenant|source|record|type|date).
     * UNIQUE per tenant: replaying a capture returns the existing event and
     * creates nothing.
     */
    idempotencyKey: text("idempotency_key").notNull(),
    evidenceDocumentIds: jsonb("evidence_document_ids").$type<string[]>().default([]),
    approvalRef: text("approval_ref"),
    delegationRef: text("delegation_ref"),
    status: text("status").notNull().default("RECEIVED"),
    version: integer("version").notNull().default(1),
    /** Corrections supersede; they never edit. */
    supersedesEventId: text("supersedes_event_id"),
    /** The accountable human actor; an AI adviser may prepare, a human captures. */
    createdBy: text("created_by").notNull(),
    auditRef: text("audit_ref").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    uniqueIndex("business_events_idem_uidx").on(t.tenantId, t.idempotencyKey),
    uniqueIndex("business_events_source_uidx").on(t.tenantId, t.sourceSystem, t.sourceRecordId, t.eventType),
    index("business_events_entity_idx").on(t.tenantId, t.legalEntityId, t.eventDate),
    index("business_events_status_idx").on(t.tenantId, t.status),
  ],
);

/** Closed tax-type vocabulary mirrors TAX_CATEGORIES (0091) at the service layer. */
export const taxEvents = pgTable(
  "tax_events",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    /** The originating business event — separate identity, traceable link. */
    businessEventId: text("business_event_id").notNull().references(() => businessEvents.id),
    legalEntityId: text("legal_entity_id").notNull().references(() => legalEntities.id),
    jurisdictionCode: text("jurisdiction_code").notNull(),
    /** Mainland Tanzania and Zanzibar remain distinguishable here and in the rules. */
    subnationalJurisdiction: text("subnational_jurisdiction"),
    taxRegistrationRef: text("tax_registration_ref"),
    /** INPUT_VAT | OUTPUT_VAT | WITHHOLDING | INCOME | ... (TAX_CATEGORIES vocabulary). */
    taxType: text("tax_type").notNull(),
    taxableEventClassification: text("taxable_event_classification").notNull(),
    taxPointDate: date("tax_point_date").notNull(),
    reportingPeriodRef: text("reporting_period_ref").notNull(),
    taxBaseExact: numeric("tax_base_exact").notNull(),
    /**
     * Rate and amount come from the versioned rule or an authority reference —
     * NEVER from constants in code. ruleId/ruleVersion point at the Tax
     * Knowledge Engine row that determined them.
     */
    rateRuleId: text("rate_rule_id").references(() => taxDeterminationRules.id),
    rateRuleVersion: integer("rate_rule_version"),
    /** Explicit human authority citation when no rule row exists (frozen). */
    authorityRef: text("authority_ref"),
    taxAmountExact: numeric("tax_amount_exact").notNull(),
    currency: text("currency").notNull(),
    exemptionReliefBasis: jsonb("exemption_relief_basis"),
    withholdingRef: text("withholding_ref"),
    certificateRef: text("certificate_ref"),
    assessmentRef: text("assessment_ref"),
    returnRef: text("return_ref"),
    paymentRef: text("payment_ref"),
    /** NOT_REQUIRED | NOT_FILED | PREPARED | SUBMITTED | ACCEPTED | REJECTED | AMENDED. */
    filingStatus: text("filing_status").notNull().default("NOT_FILED"),
    /**
     * NOT_APPLICABLE | PENDING | SUBMITTED_STATUS_UNKNOWN | CONFIRMED_SETTLED |
     * FAILED | REFUNDED. SUBMITTED_STATUS_UNKNOWN can only leave that state via
     * a bank/tax-authority status inquiry — never a blind retry.
     */
    paymentStatus: text("payment_status").notNull().default("NOT_APPLICABLE"),
    reconciliationStatus: text("reconciliation_status").notNull().default("UNRECONCILED"),
    /** DRAFT | UNDER_REVIEW | RECOGNIZED | DISPUTED | SUPERSEDED. */
    status: text("status").notNull().default("DRAFT"),
    /**
     * Deterministic idempotency key over the LEGALLY relevant identity:
     * tenant|entity|jurisdiction|subnational|taxType|businessEvent|taxPoint.
     * Amount/date similarity alone never merges or suppresses obligations.
     */
    idempotencyKey: text("idempotency_key").notNull(),
    supersedesTaxEventId: text("supersedes_tax_event_id"),
    version: integer("version").notNull().default(1),
    createdBy: text("created_by").notNull(),
    auditRef: text("audit_ref").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    uniqueIndex("tax_events_idem_uidx").on(t.tenantId, t.idempotencyKey),
    uniqueIndex("tax_events_business_uidx").on(t.businessEventId, t.taxType, t.jurisdictionCode, t.subnationalJurisdiction),
    index("tax_events_entity_period_idx").on(t.tenantId, t.legalEntityId, t.reportingPeriodRef),
    index("tax_events_filing_idx").on(t.tenantId, t.filingStatus),
    index("tax_events_payment_idx").on(t.tenantId, t.paymentStatus),
  ],
);

/**
 * Tax credits, withholdings and reliefs. The UNIQUE claim identity is the
 * duplicate-claim prevention: a credit can never be claimed twice for the
 * same taxpayer, originating tax event, credit kind and reporting period.
 */
export const taxCreditClaims = pgTable(
  "tax_credit_claims",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    legalEntityId: text("legal_entity_id").notNull().references(() => legalEntities.id),
    /** INPUT_VAT | WITHHOLDING | ADVANCE_TAX | REFUND | EXEMPTION_RELIEF | OTHER. */
    creditKind: text("credit_kind").notNull(),
    originTaxEventId: text("origin_tax_event_id").notNull().references(() => taxEvents.id),
    reportingPeriodRef: text("reporting_period_ref").notNull(),
    claimedAmountExact: numeric("claimed_amount_exact").notNull(),
    currency: text("currency").notNull(),
    /** The legal basis text; without it the service refuses automatic claims. */
    basisText: text("basis_text").notNull(),
    eligibilityRuleRef: text("eligibility_rule_ref"),
    certificateRef: text("certificate_ref"),
    evidenceDocumentIds: jsonb("evidence_document_ids").$type<string[]>().default([]),
    /** DRAFT | UNDER_REVIEW | CLAIMED | ALLOWED | DENIED | REVERSED. */
    status: text("status").notNull().default("DRAFT"),
    createdBy: text("created_by").notNull(),
    auditRef: text("audit_ref").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("tax_credit_claims_claim_uidx").on(
      t.tenantId,
      t.legalEntityId,
      t.creditKind,
      t.originTaxEventId,
      t.reportingPeriodRef,
    ),
    index("tax_credit_claims_entity_idx").on(t.tenantId, t.legalEntityId, t.status),
  ],
);

/**
 * Duplicate-taxation exception queue. Detection is explainable (rule basis,
 * matched identities, confidence) and resolution is a human act. Nothing here
 * ever suppresses a tax event or a credit by itself.
 */
export const duplicateTaxReviews = pgTable(
  "duplicate_tax_reviews",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    /** TAX_EVENT | TAX_CREDIT | TAX_PAYMENT | BUSINESS_EVENT. */
    domain: text("domain").notNull(),
    candidateRefs: jsonb("candidate_refs").$type<string[]>().notNull(),
    /** The rule that produced the candidate set (e.g. "IDENTITY_KEY_OVERLAP"). */
    ruleBasis: text("rule_basis").notNull(),
    /** Explainable detail: which identity components matched, and which did not. */
    matchBasis: jsonb("match_basis").$type<Record<string, unknown>>().notNull(),
    /** EXACT_IDENTITY | HIGH | MEDIUM | LOW — never amount-only certainty. */
    confidence: text("confidence").notNull(),
    /** OPEN | RESOLVED_DISTINCT | RESOLVED_DUPLICATE | ESCALATED. */
    status: text("status").notNull().default("OPEN"),
    detectedBy: text("detected_by").notNull().default("ENGINE"),
    detectedAt: text("detected_at").notNull(),
    resolvedBy: text("resolved_by"),
    resolvedAt: text("resolved_at"),
    resolutionNote: text("resolution_note"),
    evidenceRefs: jsonb("evidence_refs").$type<string[]>().default([]),
  },
  (t) => [
    index("duplicate_tax_reviews_status_idx").on(t.tenantId, t.domain, t.status),
  ],
);

/**
 * Append-only status-transition ledger for business events, tax events and
 * credit claims. Identity and amounts on those registers are immutable; their
 * lifecycle statuses evolve under the 0102 identity-guard trigger and every
 * transition lands here first (who, when, from, to, why, evidence).
 */
export const eventStatusHistory = pgTable(
  "event_status_history",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    /** BUSINESS_EVENT | TAX_EVENT | TAX_CREDIT. */
    domain: text("domain").notNull(),
    eventId: text("event_id").notNull(),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    actorPartyId: text("actor_party_id").notNull(),
    reason: text("reason"),
    evidenceRef: text("evidence_ref"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("event_status_history_event_idx").on(t.tenantId, t.eventId, t.createdAt)],
);
