/**
 * BEYU OS — ENTERPRISE DISTRIBUTION & AGENT NETWORK schema (migration 0108).
 *
 * Shared kernel capability supporting configurable distribution hierarchies,
 * territories, deterministic commissions, operational float visibility and
 * maker-checker settlements.
 *
 * Constitutional boundaries enforced in Postgres:
 *  - Reuses canonical `users` (GlobalUserID) and `employees` (HCM master).
 *  - `distribution_float_accounts` is operational credit VISIBILITY only:
 *    `is_legally_held_customer_funds` is hard-constrained to `false`.
 *    It is NOT a wallet, NOT deposit-taking, and NOT a second general ledger.
 *  - Self-parent hierarchies are blocked by CHECK; multi-hop cycles are
 *    blocked transactionally in `src/lib/distribution/agents.ts`.
 *  - Maker-checker SoD CHECK constraints prevent self-approval on commission
 *    plans, commissions, float requests, and settlements.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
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
import { classificationEnum } from "./enums";
import { countries, legalEntities, tenants } from "./core";
import { users } from "./identity";
import { employees } from "./people";
import { commerceOrders, commerceProducts, commerceSuppliers } from "./commerce";

export const distributionTerritories = pgTable(
  "distribution_territories",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    countryCode: text("country_code").notNull().references(() => countries.code),
    code: text("code").notNull(),
    name: text("name").notNull(),
    level: text("level").notNull().default("REGION"),
    parentTerritoryId: text("parent_territory_id"),
    status: text("status").notNull().default("ACTIVE"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("distribution_territories_tenant_code_uidx").on(t.tenantId, t.code),
    check("distribution_territories_level_chk", sql`level IN ('COUNTRY','ZONE','REGION','DISTRICT','WARD')`),
    check("distribution_territories_status_chk", sql`status IN ('ACTIVE','INACTIVE')`),
    check("distribution_territories_no_self_chk", sql`parent_territory_id IS NULL OR parent_territory_id <> id`),
  ],
);

export const distributionAgents = pgTable(
  "distribution_agents",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    legalEntityId: text("legal_entity_id").notNull().references(() => legalEntities.id),
    agentCode: text("agent_code").notNull(),
    displayName: text("display_name").notNull(),
    agentTier: text("agent_tier").notNull(),
    parentAgentId: text("parent_agent_id"),
    territoryId: text("territory_id").references(() => distributionTerritories.id),
    /** Optional link to canonical GlobalUserID for authenticated Agent Portal access. */
    userId: text("user_id").references(() => users.id),
    /** Optional link to canonical HCM employee master (never duplicated). */
    employeeId: text("employee_id").references(() => employees.id),
    contactMsisdnMasked: text("contact_msisdn_masked").notNull(),
    contactMsisdnHash: text("contact_msisdn_hash").notNull(),
    contractRef: text("contract_ref"),
    verificationStatus: text("verification_status").notNull().default("PENDING"),
    verifiedBy: text("verified_by").references(() => users.id),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    status: text("status").notNull().default("PENDING"),
    salesTargetMinor: numeric("sales_target_minor", { precision: 38, scale: 0 }).notNull().default("0"),
    salesTargetUnits: integer("sales_target_units").notNull().default(0),
    currency: text("currency").notNull().default("TZS"),
    isSimulated: boolean("is_simulated").notNull().default(false),
    classification: classificationEnum("classification").notNull().default("CONFIDENTIAL"),
    createdBy: text("created_by").notNull().references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("distribution_agents_tenant_code_uidx").on(t.tenantId, t.agentCode),
    index("distribution_agents_parent_idx").on(t.tenantId, t.parentAgentId),
    index("distribution_agents_user_idx").on(t.tenantId, t.userId),
    index("distribution_agents_status_idx").on(t.tenantId, t.status, t.agentTier),
    check("distribution_agents_currency_chk", sql`char_length(currency) = 3`),
    check(
      "distribution_agents_tier_chk",
      sql`agent_tier IN ('COMPANY_DIRECT','MASTER_AGENT','SUPER_AGENT','AGENT')`,
    ),
    check(
      "distribution_agents_verif_chk",
      sql`verification_status IN ('PENDING','VERIFIED','REJECTED')`,
    ),
    check(
      "distribution_agents_status_chk",
      sql`status IN ('PENDING','ACTIVE','SUSPENDED','TERMINATED')`,
    ),
    check("distribution_agents_no_self_parent_chk", sql`parent_agent_id IS NULL OR parent_agent_id <> id`),
    check("distribution_agents_targets_chk", sql`sales_target_minor >= 0 AND sales_target_units >= 0`),
    check("distribution_agents_hash_chk", sql`char_length(contact_msisdn_hash) = 64`),
    check("distribution_agents_sod_chk", sql`verified_by IS NULL OR verified_by <> created_by`),
  ],
);

export const distributionCommissionPlans = pgTable(
  "distribution_commission_plans",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    legalEntityId: text("legal_entity_id").notNull().references(() => legalEntities.id),
    code: text("code").notNull(),
    name: text("name").notNull(),
    version: integer("version").notNull().default(1),
    ruleType: text("rule_type").notNull(),
    agentTier: text("agent_tier"),
    productId: text("product_id").references(() => commerceProducts.id),
    currency: text("currency").notNull(),
    fixedAmountMinor: numeric("fixed_amount_minor", { precision: 38, scale: 0 }).notNull().default("0"),
    rateBps: integer("rate_bps").notNull().default(0),
    tiers: jsonb("tiers").$type<Array<{ minUnits: number; maxUnits: number | null; fixedMinor?: number; rateBps?: number }>>().notNull().default([]),
    bonusThresholdUnits: integer("bonus_threshold_units"),
    bonusAmountMinor: numeric("bonus_amount_minor", { precision: 38, scale: 0 }).notNull().default("0"),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    status: text("status").notNull().default("DRAFT"),
    createdBy: text("created_by").notNull().references(() => users.id),
    approvedBy: text("approved_by").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("distribution_comm_plans_code_ver_uidx").on(t.tenantId, t.code, t.version),
    index("distribution_comm_plans_status_idx").on(t.tenantId, t.status, t.effectiveFrom),
    check("distribution_comm_plans_currency_chk", sql`char_length(currency) = 3`),
    check(
      "distribution_comm_plans_type_chk",
      sql`rule_type IN ('FIXED','PERCENTAGE','PRODUCT_SPECIFIC','TIERED','BONUS')`,
    ),
    check(
      "distribution_comm_plans_tier_chk",
      sql`agent_tier IS NULL OR agent_tier IN ('COMPANY_DIRECT','MASTER_AGENT','SUPER_AGENT','AGENT')`,
    ),
    check(
      "distribution_comm_plans_bounds_chk",
      sql`fixed_amount_minor >= 0 AND bonus_amount_minor >= 0 AND rate_bps >= 0 AND rate_bps <= 10000 AND version >= 1`,
    ),
    check("distribution_comm_plans_dates_chk", sql`effective_to IS NULL OR effective_to >= effective_from`),
    check("distribution_comm_plans_status_chk", sql`status IN ('DRAFT','ACTIVE','SUPERSEDED','RETIRED')`),
    check("distribution_comm_plans_active_chk", sql`status <> 'ACTIVE' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)`),
    check("distribution_comm_plans_sod_chk", sql`approved_by IS NULL OR approved_by <> created_by`),
  ],
);

export const distributionCommissions = pgTable(
  "distribution_commissions",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    agentId: text("agent_id").notNull().references(() => distributionAgents.id),
    orderId: text("order_id").notNull().references(() => commerceOrders.id),
    planId: text("plan_id").notNull().references(() => distributionCommissionPlans.id),
    planVersion: integer("plan_version").notNull(),
    entryType: text("entry_type").notNull(),
    currency: text("currency").notNull(),
    amountMinor: numeric("amount_minor", { precision: 38, scale: 0 }).notNull(),
    calculationBasis: jsonb("calculation_basis").$type<Record<string, unknown>>().notNull().default({}),
    reversesCommissionId: text("reverses_commission_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    status: text("status").notNull().default("ACCRUED"),
    recordedBy: text("recorded_by").notNull().references(() => users.id),
    approvedBy: text("approved_by").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    isSimulated: boolean("is_simulated").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("distribution_commissions_idem_uidx").on(t.tenantId, t.idempotencyKey),
    index("distribution_commissions_agent_idx").on(t.tenantId, t.agentId, t.status),
    index("distribution_commissions_order_idx").on(t.tenantId, t.orderId),
    check("distribution_commissions_currency_chk", sql`char_length(currency) = 3`),
    check("distribution_commissions_entry_chk", sql`entry_type IN ('ACCRUAL','REVERSAL','BONUS_ADJUSTMENT')`),
    check("distribution_commissions_status_chk", sql`status IN ('ACCRUED','APPROVED','SETTLED','REVERSED','HELD')`),
    check("distribution_commissions_amount_chk", sql`amount_minor >= 0`),
    check("distribution_commissions_sod_chk", sql`approved_by IS NULL OR approved_by <> recorded_by`),
  ],
);

export const distributionFloatAccounts = pgTable(
  "distribution_float_accounts",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    legalEntityId: text("legal_entity_id").notNull().references(() => legalEntities.id),
    accountKind: text("account_kind").notNull(),
    supplierId: text("supplier_id").references(() => commerceSuppliers.id),
    agentId: text("agent_id").references(() => distributionAgents.id),
    currency: text("currency").notNull(),
    availableMinor: numeric("available_minor", { precision: 38, scale: 0 }).notNull().default("0"),
    reservedMinor: numeric("reserved_minor", { precision: 38, scale: 0 }).notNull().default("0"),
    utilizedMinor: numeric("utilized_minor", { precision: 38, scale: 0 }).notNull().default("0"),
    lowThresholdMinor: numeric("low_threshold_minor", { precision: 38, scale: 0 }).notNull().default("0"),
    sourceReference: text("source_reference"),
    /** Hard-locked false: operational credit visibility ONLY, never a customer deposit wallet. */
    isLegallyHeldCustomerFunds: boolean("is_legally_held_customer_funds").notNull().default(false),
    isSimulated: boolean("is_simulated").notNull().default(false),
    reconciledAt: timestamp("reconciled_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("distribution_float_accounts_kind_idx").on(t.tenantId, t.accountKind),
    check("distribution_float_accounts_currency_chk", sql`char_length(currency) = 3`),
    check(
      "distribution_float_accounts_kind_chk",
      sql`account_kind IN ('SUPPLIER_PREPAID_CREDIT','AGENT_OPERATIONAL_FLOAT')`,
    ),
    check(
      "distribution_float_accounts_owner_chk",
      sql`(account_kind = 'SUPPLIER_PREPAID_CREDIT' AND supplier_id IS NOT NULL AND agent_id IS NULL) OR (account_kind = 'AGENT_OPERATIONAL_FLOAT' AND agent_id IS NOT NULL AND supplier_id IS NULL)`,
    ),
    check(
      "distribution_float_accounts_bounds_chk",
      sql`available_minor >= 0 AND reserved_minor >= 0 AND utilized_minor >= 0 AND low_threshold_minor >= 0`,
    ),
    check("distribution_float_no_customer_funds_chk", sql`is_legally_held_customer_funds = false`),
  ],
);

export const distributionFloatRequests = pgTable(
  "distribution_float_requests",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    floatAccountId: text("float_account_id").notNull().references(() => distributionFloatAccounts.id),
    requestType: text("request_type").notNull(),
    currency: text("currency").notNull(),
    amountMinor: numeric("amount_minor", { precision: 38, scale: 0 }).notNull(),
    evidenceRef: text("evidence_ref"),
    status: text("status").notNull().default("PENDING"),
    requestedBy: text("requested_by").notNull().references(() => users.id),
    approvedBy: text("approved_by").references(() => users.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("distribution_float_req_account_idx").on(t.tenantId, t.floatAccountId, t.status),
    check("distribution_float_req_currency_chk", sql`char_length(currency) = 3`),
    check("distribution_float_req_type_chk", sql`request_type IN ('REPLENISHMENT','RESERVATION','RELEASE','ADJUSTMENT')`),
    check("distribution_float_req_amount_chk", sql`amount_minor > 0`),
    check("distribution_float_req_status_chk", sql`status IN ('PENDING','APPROVED','REJECTED','CANCELLED')`),
    check("distribution_float_req_sod_chk", sql`approved_by IS NULL OR approved_by <> requested_by`),
  ],
);

export const distributionSettlements = pgTable(
  "distribution_settlements",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    legalEntityId: text("legal_entity_id").notNull().references(() => legalEntities.id),
    settlementType: text("settlement_type").notNull(),
    agentId: text("agent_id").references(() => distributionAgents.id),
    supplierId: text("supplier_id").references(() => commerceSuppliers.id),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    currency: text("currency").notNull(),
    grossAmountMinor: numeric("gross_amount_minor", { precision: 38, scale: 0 }).notNull(),
    deductionsMinor: numeric("deductions_minor", { precision: 38, scale: 0 }).notNull().default("0"),
    netAmountMinor: numeric("net_amount_minor", { precision: 38, scale: 0 }).notNull(),
    status: text("status").notNull().default("DRAFT"),
    evidenceRef: text("evidence_ref"),
    disputeReason: text("dispute_reason"),
    idempotencyKey: text("idempotency_key").notNull(),
    requestedBy: text("requested_by").notNull().references(() => users.id),
    approvedBy: text("approved_by").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    isSimulated: boolean("is_simulated").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("distribution_settlements_idem_uidx").on(t.tenantId, t.idempotencyKey),
    index("distribution_settlements_status_idx").on(t.tenantId, t.settlementType, t.status),
    check("distribution_settlements_currency_chk", sql`char_length(currency) = 3`),
    check("distribution_settlements_type_chk", sql`settlement_type IN ('AGENT_COMMISSION','SUPPLIER_RECONCILIATION')`),
    check(
      "distribution_settlements_counterparty_chk",
      sql`(settlement_type = 'AGENT_COMMISSION' AND agent_id IS NOT NULL AND supplier_id IS NULL) OR (settlement_type = 'SUPPLIER_RECONCILIATION' AND supplier_id IS NOT NULL AND agent_id IS NULL)`,
    ),
    check("distribution_settlements_dates_chk", sql`period_end >= period_start`),
    check(
      "distribution_settlements_math_chk",
      sql`gross_amount_minor >= 0 AND deductions_minor >= 0 AND net_amount_minor = gross_amount_minor - deductions_minor AND net_amount_minor >= 0`,
    ),
    check(
      "distribution_settlements_status_chk",
      sql`status IN ('DRAFT','SUBMITTED','APPROVED','PAID_EXTERNALLY','RECONCILED','DISPUTED','REVERSED')`,
    ),
    check(
      "distribution_settlements_approved_chk",
      sql`status NOT IN ('APPROVED','PAID_EXTERNALLY','RECONCILED') OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)`,
    ),
    check("distribution_settlements_sod_chk", sql`approved_by IS NULL OR approved_by <> requested_by`),
  ],
);
