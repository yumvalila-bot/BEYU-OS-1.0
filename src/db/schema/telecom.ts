/**
 * BEYU OS — TELECOM FULFILMENT ADAPTER vertical schema (migration 0108).
 *
 * Vertical adapter under the Enterprise Commerce shared capability —
 * NOT a TELECOM_OS. Real fulfilment defaults to DISABLED and is blocked at the
 * database boundary unless a non-mock provider carries verified contract dates,
 * licensing assessment, a credential env-var reference (never a secret value),
 * and VERIFIED integration state.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { countries, legalEntities, tenants } from "./core";
import { users } from "./identity";
import { commerceOrders, commerceProducts } from "./commerce";

export const telecomProviders = pgTable(
  "telecom_providers",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    countryCode: text("country_code").notNull().references(() => countries.code),
    providerCode: text("provider_code").notNull(),
    displayName: text("display_name").notNull(),
    integrationState: text("integration_state").notNull().default("NOT_CONFIGURED"),
    isMock: boolean("is_mock").notNull().default(false),
    realFulfilmentEnabled: boolean("real_fulfilment_enabled").notNull().default(false),
    contractStatus: text("contract_status").notNull().default("NONE"),
    contractRef: text("contract_ref"),
    contractValidFrom: date("contract_valid_from"),
    contractValidTo: date("contract_valid_to"),
    licensingAssessmentStatus: text("licensing_assessment_status").notNull().default("PENDING_LEGAL_ASSESSMENT"),
    /** NAME of environment variable holding credentials — never a secret value. */
    credentialEnvRef: text("credential_env_ref"),
    capabilities: jsonb("capabilities").$type<string[]>().notNull().default([]),
    lastHealthCheckAt: timestamp("last_health_check_at", { withTimezone: true }),
    approvedBy: text("approved_by").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdBy: text("created_by").notNull().references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("telecom_providers_tenant_code_uidx").on(t.tenantId, t.providerCode),
    index("telecom_providers_state_idx").on(t.tenantId, t.integrationState),
    check(
      "telecom_providers_code_chk",
      sql`provider_code IN ('VODACOM_TZ','AIRTEL_TZ','YAS_TZ','HALOTEL_TZ','AGGREGATOR_TZ','MOCK_TELECOM_SANDBOX')`,
    ),
    check(
      "telecom_providers_state_chk",
      sql`integration_state IN ('NOT_CONFIGURED','CONFIGURED','CONNECTED','VERIFIED','DEGRADED','FAILED','SIMULATED')`,
    ),
    check(
      "telecom_providers_mock_never_verified_chk",
      sql`NOT is_mock OR integration_state IN ('SIMULATED','NOT_CONFIGURED','CONFIGURED','DEGRADED','FAILED')`,
    ),
    check(
      "telecom_providers_contract_chk",
      sql`contract_status IN ('NONE','IN_NEGOTIATION','VERIFIED','EXPIRED','TERMINATED')`,
    ),
    check(
      "telecom_providers_licensing_chk",
      sql`licensing_assessment_status IN ('PENDING_LEGAL_ASSESSMENT','APPROVED','NOT_REQUIRED_CONFIRMED','REJECTED')`,
    ),
    check(
      "telecom_providers_dates_chk",
      sql`contract_valid_to IS NULL OR contract_valid_from IS NULL OR contract_valid_to >= contract_valid_from`,
    ),
    // Real fulfilment gate enforced at the database boundary:
    check(
      "telecom_providers_real_gate_chk",
      sql`NOT real_fulfilment_enabled OR (NOT is_mock AND integration_state = 'VERIFIED' AND contract_status = 'VERIFIED' AND contract_ref IS NOT NULL AND contract_valid_from IS NOT NULL AND contract_valid_to IS NOT NULL AND licensing_assessment_status IN ('APPROVED','NOT_REQUIRED_CONFIRMED') AND credential_env_ref IS NOT NULL AND approved_by IS NOT NULL AND approved_at IS NOT NULL)`,
    ),
    check("telecom_providers_sod_chk", sql`approved_by IS NULL OR approved_by <> created_by`),
  ],
);

export const telecomOperatorPolicies = pgTable(
  "telecom_operator_policies",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    countryCode: text("country_code").notNull().references(() => countries.code),
    operatorCode: text("operator_code").notNull(),
    ruleCode: text("rule_code").notNull(),
    ruleName: text("rule_name").notNull(),
    ruleValue: jsonb("rule_value").$type<Record<string, unknown>>().notNull(),
    /** Distinguishes historical consumer-sharing examples from verified commercial terms. */
    policyScope: text("policy_scope").notNull(),
    sourceCitation: text("source_citation").notNull(),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    approvalStatus: text("approval_status").notNull().default("UNVERIFIED_EXAMPLE"),
    approvedBy: text("approved_by").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdBy: text("created_by").notNull().references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("telecom_op_policies_uidx").on(t.tenantId, t.operatorCode, t.ruleCode, t.effectiveFrom),
    index("telecom_op_policies_lookup_idx").on(t.tenantId, t.operatorCode, t.approvalStatus),
    check(
      "telecom_op_policies_operator_chk",
      sql`operator_code IN ('VODACOM_TZ','AIRTEL_TZ','YAS_TZ','HALOTEL_TZ','AGGREGATOR_TZ','ALL_OPERATORS_EXAMPLE')`,
    ),
    check(
      "telecom_op_policies_scope_chk",
      sql`policy_scope IN ('CONSUMER_EXAMPLE','COMMERCIAL_CONTRACT','REGULATORY')`,
    ),
    check(
      "telecom_op_policies_approval_chk",
      sql`approval_status IN ('UNVERIFIED_EXAMPLE','PENDING_REVIEW','APPROVED','SUPERSEDED','REJECTED')`,
    ),
    check("telecom_op_policies_dates_chk", sql`effective_to IS NULL OR effective_to >= effective_from`),
    check(
      "telecom_op_policies_approved_chk",
      sql`approval_status <> 'APPROVED' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)`,
    ),
  ],
);

export const telecomFulfilmentRequests = pgTable(
  "telecom_fulfilment_requests",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    legalEntityId: text("legal_entity_id").notNull().references(() => legalEntities.id),
    orderId: text("order_id").notNull().references(() => commerceOrders.id),
    providerId: text("provider_id").notNull().references(() => telecomProviders.id),
    productId: text("product_id").notNull().references(() => commerceProducts.id),
    operatorCode: text("operator_code").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    msisdnMasked: text("msisdn_masked").notNull(),
    msisdnHash: text("msisdn_hash").notNull(),
    bundleSizeMb: integer("bundle_size_mb").notNull(),
    status: text("status").notNull().default("PENDING"),
    policyEvaluation: jsonb("policy_evaluation").$type<Record<string, unknown>>().notNull().default({}),
    providerReference: text("provider_reference"),
    attemptCount: integer("attempt_count").notNull().default(0),
    lastErrorCode: text("last_error_code"),
    lastErrorDetail: text("last_error_detail"),
    isSimulated: boolean("is_simulated").notNull().default(false),
    reconciledAt: timestamp("reconciled_at", { withTimezone: true }),
    reconciliationNote: text("reconciliation_note"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("telecom_fulfil_tenant_idem_uidx").on(t.tenantId, t.idempotencyKey),
    uniqueIndex("telecom_fulfil_order_active_uidx")
      .on(t.tenantId, t.orderId)
      .where(sql`status IN ('PENDING','SUBMITTED','PROCESSING','SUCCEEDED','TIMEOUT_AMBIGUOUS','MANUAL_REVIEW')`),
    index("telecom_fulfil_status_idx").on(t.tenantId, t.status, t.operatorCode),
    check("telecom_fulfil_bundle_mb_chk", sql`bundle_size_mb > 0`),
    check("telecom_fulfil_attempts_chk", sql`attempt_count >= 0`),
    check("telecom_fulfil_hash_chk", sql`char_length(msisdn_hash) = 64`),
    check(
      "telecom_fulfil_status_chk",
      sql`status IN ('PENDING','POLICY_BLOCKED','SUBMITTED','PROCESSING','SUCCEEDED','FAILED','TIMEOUT_AMBIGUOUS','MANUAL_REVIEW','CANCELLED')`,
    ),
    check(
      "telecom_fulfil_succeeded_ref_chk",
      sql`status <> 'SUCCEEDED' OR provider_reference IS NOT NULL`,
    ),
  ],
);
