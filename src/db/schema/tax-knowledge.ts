/**
 * BIEG-FMT tax knowledge and group accounting foundation (additive,
 * migration 0091).
 *
 * The Tax Knowledge subsystem is SOURCE-BACKED and EFFECTIVE-DATED — never a
 * static list of hardcoded rates:
 *
 *   tax_knowledge_sources     — official legislation / regulation / guidance /
 *                               treaty records with authority, category,
 *                               jurisdiction (TZ_MAINLAND vs TZ_ZANZIBAR
 *                               distinguished where treatment differs),
 *                               publication/effective/expiry dates, source URL,
 *                               verification status and specialist reviewer.
 *                               SOURCE_VERIFIED requires a named verifier and
 *                               timestamp (DB CHECK in the migration).
 *   tax_determination_rules   — effective-dated rules (rate, threshold,
 *                               exemption, filing deadline, determination
 *                               logic) referencing a knowledge source and
 *                               snapshotting their parameters. The engine
 *                               rejects expired rules and rules whose source is
 *                               unverified; no rate or filing date is ever
 *                               hardcoded in application code.
 *   tax_obligations           — registrations, returns, filings, payments,
 *                               certificates, audits and disputes with due
 *                               dates, status and escalation state (the tax
 *                               calendar / deadline escalation substrate).
 *   tax_determinations        — transaction-level reproducible determinations
 *                               (rule + version snapshot, taxable base,
 *                               computation trace, review status). Records of
 *                               determinations — never autonomous filings or
 *                               payments.
 *
 * Group accounting (same migration): `group_chart_of_accounts` (global
 * reference, runtime write-refused) and `account_mappings` (effective-dated,
 * approved entity-account to group-account mappings feeding consolidation
 * reporting).
 *
 * Reuses, never duplicates: tax_strategies / tax_strategy_assessments,
 * tax_return_drafts, foundation_tax_rules, and the Tanzania computation
 * engines under src/lib/finance.
 */
import { sql } from "drizzle-orm";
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
import { legalEntities, tenants } from "./core";
import { ledgerAccounts as financeLedgerAccounts } from "./finance";

/** Tax categories (closed vocabulary). */
export const TAX_CATEGORIES = [
  "CORPORATE_INCOME_TAX",
  "VALUE_ADDED_TAX",
  "WITHHOLDING_TAX",
  "PAYROLL_TAX",
  "EMPLOYMENT_CONTRIBUTIONS",
  "CUSTOMS_DUTIES",
  "EXCISE",
  "STAMP_DUTIES",
  "PROPERTY_LOCAL_TAX",
  "CAPITAL_GAINS",
  "TRANSFER_PRICING",
  "INTERNATIONAL_TAX_TREATY",
  "OTHER",
] as const;
export type TaxCategory = (typeof TAX_CATEGORIES)[number];

/** Source-backed tax knowledge records. */
export const taxKnowledgeSources = pgTable(
  "tax_knowledge_sources",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    countryCode: text("country_code").notNull(),
    subnationalJurisdiction: text("subnational_jurisdiction"),
    taxAuthority: text("tax_authority").notNull(),
    taxCategory: text("tax_category").notNull(),
    instrumentType: text("instrument_type").notNull(),
    title: text("title").notNull(),
    legalReference: text("legal_reference"),
    publicationDate: date("publication_date"),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    supersededById: text("superseded_by_id"),
    sourceUrl: text("source_url").notNull(),
    verificationStatus: text("verification_status").notNull().default("UNVERIFIED"),
    verifiedBy: text("verified_by"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    specialistReviewer: text("specialist_reviewer"),
    interpretation: text("interpretation"),
    affectedEntities: jsonb("affected_entities")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    affectedTransactions: jsonb("affected_transactions")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    approvalHistory: jsonb("approval_history")
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("tax_knowledge_sources_jurisdiction_idx").on(
      t.countryCode,
      t.subnationalJurisdiction,
      t.taxCategory,
    ),
  ],
);

/** Effective-dated tax determination rules (source-backed, versioned). */
export const taxDeterminationRules = pgTable(
  "tax_determination_rules",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    ruleCode: text("rule_code").notNull(),
    version: integer("version").notNull().default(1),
    knowledgeSourceId: text("knowledge_source_id")
      .notNull()
      .references(() => taxKnowledgeSources.id),
    countryCode: text("country_code").notNull(),
    subnationalJurisdiction: text("subnational_jurisdiction"),
    taxCategory: text("tax_category").notNull(),
    ruleKind: text("rule_kind").notNull(),
    parameters: jsonb("parameters")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    computationExpression: text("computation_expression"),
    appliesToTransactionTypes: jsonb("applies_to_transaction_types")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    status: text("status").notNull().default("DRAFT"),
    createdBy: text("created_by").notNull(),
    approvedBy: text("approved_by"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("tax_determination_rules_code_ver_uidx").on(
      t.tenantId,
      t.ruleCode,
      t.version,
    ),
    index("tax_determination_rules_lookup_idx").on(
      t.countryCode,
      t.subnationalJurisdiction,
      t.taxCategory,
      t.effectiveFrom,
    ),
  ],
);

/** Registrations, returns, filings, payments, certificates, audits, disputes. */
export const taxObligations = pgTable(
  "tax_obligations",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    legalEntityId: text("legal_entity_id")
      .notNull()
      .references(() => legalEntities.id),
    countryCode: text("country_code").notNull(),
    subnationalJurisdiction: text("subnational_jurisdiction"),
    taxCategory: text("tax_category").notNull(),
    obligationType: text("obligation_type").notNull(),
    reference: text("reference").notNull(),
    description: text("description").notNull(),
    dueDate: date("due_date"),
    periodCode: text("period_code"),
    status: text("status").notNull().default("OPEN"),
    filedAt: timestamp("filed_at", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    evidenceRef: text("evidence_ref"),
    escalationState: text("escalation_state").notNull().default("NONE"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("tax_obligations_due_idx").on(t.tenantId, t.dueDate),
    index("tax_obligations_entity_idx").on(t.legalEntityId, t.taxCategory),
  ],
);

/** Transaction-level reproducible tax determinations (records, not filings). */
export const taxDeterminations = pgTable(
  "tax_determinations",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    legalEntityId: text("legal_entity_id")
      .notNull()
      .references(() => legalEntities.id),
    transactionRef: text("transaction_ref").notNull(),
    transactionDate: date("transaction_date").notNull(),
    jurisdictionCode: text("jurisdiction_code").notNull(),
    subnationalJurisdiction: text("subnational_jurisdiction"),
    taxCategory: text("tax_category").notNull(),
    ruleId: text("rule_id")
      .notNull()
      .references(() => taxDeterminationRules.id),
    ruleVersion: integer("rule_version").notNull(),
    taxableBase: numeric("taxable_base", { precision: 18, scale: 2 }).notNull(),
    taxAmount: numeric("tax_amount", { precision: 18, scale: 2 }).notNull(),
    currency: text("currency").notNull(),
    computationTrace: jsonb("computation_trace")
      .$type<Record<string, unknown>>()
      .notNull(),
    sourceReference: text("source_reference").notNull(),
    reviewStatus: text("review_status").notNull().default("PENDING_REVIEW"),
    recordedBy: text("recorded_by").notNull(),
    reviewedBy: text("reviewed_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("tax_determinations_transaction_idx").on(t.tenantId, t.transactionRef),
    index("tax_determinations_rule_idx").on(t.ruleId),
  ],
);

/** Group chart of accounts (global reference; runtime write-refused). */
export const groupChartOfAccounts = pgTable("group_chart_of_accounts", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  ifrsReference: text("ifrs_reference"),
  active: boolean("active").notNull().default(true),
});

/** Entity-to-group account mappings (effective-dated, approved). */
export const accountMappings = pgTable(
  "account_mappings",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    ledgerAccountId: text("ledger_account_id")
      .notNull()
      .references(() => financeLedgerAccounts.id),
    groupAccountCode: text("group_account_code")
      .notNull()
      .references(() => groupChartOfAccounts.code),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    status: text("status").notNull().default("ACTIVE"),
    approvedBy: text("approved_by"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("account_mappings_uidx").on(t.ledgerAccountId, t.effectiveFrom),
  ],
);
