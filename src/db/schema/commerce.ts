/**
 * BEYU OS — ENTERPRISE COMMERCE shared capability schema (migration 0108).
 *
 * Shared kernel capability — NOT a COMMERCE_OS and NOT a TELECOM_OS.
 * Reusable across HEALTH_OS, FINANCE_OS, AGRICULTURE_OS, UJENZI_OS and any
 * authorized Country Holding Company or operating brand (first vertical:
 * DATA HARAKA TZ, configured as data in `commerce_brands`).
 *
 * Non-negotiable invariants enforced at the database boundary:
 *  - Every table is tenant-scoped with ENABLE + FORCE RLS.
 *  - Reuses canonical `tenants`, `legal_entities`, `countries`, `users`,
 *    `parties`, `payment_transactions`, and `business_events`.
 *  - Monetary amounts are exact integer minor units (`numeric(38, 0)`) with an
 *    explicit ISO-4217 currency code; rates are integer basis points.
 *  - Markup vs Margin honesty CHECK constraints match `src/db/schema/pricing.ts`.
 *  - Separation of duties CHECK constraints block self-approval.
 *  - `commerce_financial_evidence.journals_posted` is hard-constrained to `false`:
 *    Finance OS remains the sole general-ledger authority (`CAP_POSTING` LOCKED).
 *  - Recipient phone numbers are stored masked + SHA-256 hashed only (PDPA posture).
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
import { parties, users } from "./identity";
import { paymentTransactions } from "./payments";
import { businessEvents } from "./business-events";

/* ------------------------------------------------------------------ */
/* 1. Configurable commercial brand / operating business               */
/* ------------------------------------------------------------------ */

export const commerceBrands = pgTable(
  "commerce_brands",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    legalEntityId: text("legal_entity_id").notNull().references(() => legalEntities.id),
    code: text("code").notNull(),
    brandName: text("brand_name").notNull(),
    slogan: text("slogan"),
    countryCode: text("country_code").notNull().references(() => countries.code),
    registrationStatus: text("registration_status").notNull().default("PROPOSED"),
    licensingStatus: text("licensing_status").notNull().default("PENDING_ASSESSMENT"),
    authorizedActivities: jsonb("authorized_activities").$type<string[]>().notNull().default([]),
    currency: text("currency").notNull(),
    timezone: text("timezone").notNull().default("Africa/Dar_es_Salaam"),
    taxJurisdiction: text("tax_jurisdiction").notNull(),
    operatingStatus: text("operating_status").notNull().default("PRE_LAUNCH"),
    isSimulated: boolean("is_simulated").notNull().default(false),
    classification: classificationEnum("classification").notNull().default("CONFIDENTIAL"),
    createdBy: text("created_by").notNull().references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("commerce_brands_tenant_code_uidx").on(t.tenantId, t.code),
    index("commerce_brands_entity_idx").on(t.tenantId, t.legalEntityId),
    check("commerce_brands_currency_chk", sql`char_length(currency) = 3`),
    check(
      "commerce_brands_reg_status_chk",
      sql`registration_status IN ('PROPOSED','INCORPORATION_PENDING','REGISTERED','ACTIVE','SUSPENDED','DISSOLVED')`,
    ),
    check(
      "commerce_brands_lic_status_chk",
      sql`licensing_status IN ('PENDING_ASSESSMENT','APPLICATION_SUBMITTED','LICENSED','EXEMPT_CONFIRMED','NOT_AUTHORIZED')`,
    ),
    check(
      "commerce_brands_op_status_chk",
      sql`operating_status IN ('PRE_LAUNCH','SIMULATION_ONLY','ACTIVE','SUSPENDED','RETIRED')`,
    ),
  ],
);

/* ------------------------------------------------------------------ */
/* 2. Governed supplier management                                     */
/* ------------------------------------------------------------------ */

export const commerceSuppliers = pgTable(
  "commerce_suppliers",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    legalEntityId: text("legal_entity_id").notNull().references(() => legalEntities.id),
    code: text("code").notNull(),
    name: text("name").notNull(),
    supplierType: text("supplier_type").notNull(),
    countryCode: text("country_code").notNull().references(() => countries.code),
    contractRef: text("contract_ref"),
    contractValidFrom: date("contract_valid_from"),
    contractValidTo: date("contract_valid_to"),
    authorizedCategories: jsonb("authorized_categories").$type<string[]>().notNull().default([]),
    complianceEvidence: jsonb("compliance_evidence").$type<Record<string, unknown>>().notNull().default({}),
    verificationStatus: text("verification_status").notNull().default("PENDING_VERIFICATION"),
    verifiedBy: text("verified_by").references(() => users.id),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    status: text("status").notNull().default("INACTIVE"),
    isSimulated: boolean("is_simulated").notNull().default(false),
    classification: classificationEnum("classification").notNull().default("CONFIDENTIAL"),
    createdBy: text("created_by").notNull().references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("commerce_suppliers_tenant_code_uidx").on(t.tenantId, t.code),
    index("commerce_suppliers_status_idx").on(t.tenantId, t.status, t.verificationStatus),
    check(
      "commerce_suppliers_type_chk",
      sql`supplier_type IN ('TELECOM_OPERATOR','AGGREGATOR','WHOLESALER','MANUFACTURER','SERVICE_PROVIDER','LOGISTICS')`,
    ),
    check(
      "commerce_suppliers_verif_chk",
      sql`verification_status IN ('PENDING_VERIFICATION','VERIFIED','REJECTED','EXPIRED')`,
    ),
    check(
      "commerce_suppliers_status_chk",
      sql`status IN ('INACTIVE','ACTIVE','SUSPENDED','EXPIRED','TERMINATED')`,
    ),
    check(
      "commerce_suppliers_dates_chk",
      sql`contract_valid_to IS NULL OR contract_valid_from IS NULL OR contract_valid_to >= contract_valid_from`,
    ),
    check(
      "commerce_suppliers_verif_evidence_chk",
      sql`verification_status <> 'VERIFIED' OR (verified_by IS NOT NULL AND verified_at IS NOT NULL AND contract_ref IS NOT NULL)`,
    ),
    check(
      "commerce_suppliers_sod_chk",
      sql`verified_by IS NULL OR verified_by <> created_by`,
    ),
    check(
      "commerce_suppliers_active_requires_verif_chk",
      sql`status <> 'ACTIVE' OR verification_status = 'VERIFIED'`,
    ),
  ],
);

/* ------------------------------------------------------------------ */
/* 3. Reusable product & service catalogue + version history           */
/* ------------------------------------------------------------------ */

export const commerceProducts = pgTable(
  "commerce_products",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    legalEntityId: text("legal_entity_id").notNull().references(() => legalEntities.id),
    sku: text("sku").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    category: text("category").notNull(),
    productType: text("product_type").notNull(),
    supplierId: text("supplier_id").references(() => commerceSuppliers.id),
    countryCode: text("country_code").notNull().references(() => countries.code),
    currency: text("currency").notNull(),
    wholesaleCostMinor: numeric("wholesale_cost_minor", { precision: 38, scale: 0 }).notNull(),
    retailPriceMinor: numeric("retail_price_minor", { precision: 38, scale: 0 }).notNull(),
    agentPriceMinor: numeric("agent_price_minor", { precision: 38, scale: 0 }),
    promoPriceMinor: numeric("promo_price_minor", { precision: 38, scale: 0 }),
    minMarginBps: integer("min_margin_bps").notNull().default(0),
    maxDiscountBps: integer("max_discount_bps").notNull().default(0),
    markupBps: integer("markup_bps"),
    marginBps: integer("margin_bps"),
    fulfilmentMethod: text("fulfilment_method").notNull(),
    taxClassification: text("tax_classification").notNull().default("PENDING_TAX_ASSESSMENT"),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    version: integer("version").notNull().default(1),
    status: text("status").notNull().default("DRAFT"),
    approvalStatus: text("approval_status").notNull().default("PENDING_APPROVAL"),
    approvedBy: text("approved_by").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    approvalRef: text("approval_ref"),
    isSimulated: boolean("is_simulated").notNull().default(false),
    classification: classificationEnum("classification").notNull().default("INTERNAL"),
    createdBy: text("created_by").notNull().references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("commerce_products_tenant_sku_uidx").on(t.tenantId, t.sku),
    index("commerce_products_type_status_idx").on(t.tenantId, t.productType, t.status),
    index("commerce_products_supplier_idx").on(t.tenantId, t.supplierId),
    check("commerce_products_currency_chk", sql`char_length(currency) = 3`),
    check(
      "commerce_products_type_chk",
      sql`product_type IN ('PHYSICAL','DIGITAL','SERVICE','TELECOM_BUNDLE')`,
    ),
    check(
      "commerce_products_fulfilment_chk",
      sql`fulfilment_method IN ('PHYSICAL_DELIVERY','DIGITAL_API','MANUAL_ASSISTED','TELECOM_API','SELF_SERVICE')`,
    ),
    check(
      "commerce_products_amounts_chk",
      sql`wholesale_cost_minor >= 0 AND retail_price_minor >= 0 AND (agent_price_minor IS NULL OR agent_price_minor >= 0) AND (promo_price_minor IS NULL OR promo_price_minor >= 0)`,
    ),
    check(
      "commerce_products_bps_bounds_chk",
      sql`min_margin_bps >= -10000 AND min_margin_bps < 10000 AND max_discount_bps >= 0 AND max_discount_bps <= 10000`,
    ),
    check(
      "commerce_products_markup_chk",
      sql`(wholesale_cost_minor = 0 AND markup_bps IS NULL) OR (wholesale_cost_minor > 0 AND markup_bps = round(((retail_price_minor - wholesale_cost_minor) * 10000.0) / wholesale_cost_minor))`,
    ),
    check(
      "commerce_products_margin_chk",
      sql`(retail_price_minor = 0 AND margin_bps IS NULL) OR (retail_price_minor > 0 AND margin_bps = round(((retail_price_minor - wholesale_cost_minor) * 10000.0) / retail_price_minor))`,
    ),
    check("commerce_products_version_chk", sql`version >= 1`),
    check(
      "commerce_products_dates_chk",
      sql`effective_to IS NULL OR effective_to >= effective_from`,
    ),
    check(
      "commerce_products_status_chk",
      sql`status IN ('DRAFT','ACTIVE','SUSPENDED','RETIRED')`,
    ),
    check(
      "commerce_products_approval_status_chk",
      sql`approval_status IN ('DRAFT','PENDING_APPROVAL','APPROVED','REJECTED')`,
    ),
    check(
      "commerce_products_active_approved_chk",
      sql`status <> 'ACTIVE' OR (approval_status = 'APPROVED' AND approved_by IS NOT NULL AND approved_at IS NOT NULL)`,
    ),
    check(
      "commerce_products_sod_chk",
      sql`approved_by IS NULL OR approved_by <> created_by`,
    ),
  ],
);

export const commerceProductVersions = pgTable(
  "commerce_product_versions",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    productId: text("product_id").notNull().references(() => commerceProducts.id),
    version: integer("version").notNull(),
    snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
    changeReason: text("change_reason").notNull(),
    recordedBy: text("recorded_by").notNull().references(() => users.id),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("commerce_product_versions_uidx").on(t.productId, t.version),
    index("commerce_product_versions_tenant_idx").on(t.tenantId, t.productId),
    check("commerce_product_versions_ver_chk", sql`version >= 1`),
  ],
);

export const commerceTelecomBundleSpecs = pgTable(
  "commerce_telecom_bundle_specs",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    productId: text("product_id").notNull().references(() => commerceProducts.id),
    operatorCode: text("operator_code").notNull(),
    bundleSizeValue: numeric("bundle_size_value", { precision: 18, scale: 2 }).notNull(),
    bundleUnit: text("bundle_unit").notNull(),
    validityLabel: text("validity_label").notNull(),
    validityHours: integer("validity_hours").notNull(),
    eligibleCustomerCategories: jsonb("eligible_customer_categories").$type<string[]>().notNull().default(["RETAIL"]),
    supplierSkuRef: text("supplier_sku_ref"),
    fulfilmentRestrictions: jsonb("fulfilment_restrictions").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("commerce_telecom_bundle_specs_product_uidx").on(t.productId),
    index("commerce_telecom_bundle_specs_operator_idx").on(t.tenantId, t.operatorCode),
    check(
      "commerce_telecom_bundle_operator_chk",
      sql`operator_code IN ('VODACOM_TZ','AIRTEL_TZ','YAS_TZ','HALOTEL_TZ','OTHER_AUTHORIZED')`,
    ),
    check("commerce_telecom_bundle_unit_chk", sql`bundle_unit IN ('MB','GB','UNITS')`),
    check(
      "commerce_telecom_bundle_validity_chk",
      sql`validity_label IN ('DAILY','WEEKLY','MONTHLY','EMERGENCY','STUDENT','BUSINESS','CUSTOM') AND validity_hours > 0`,
    ),
    check("commerce_telecom_bundle_size_chk", sql`bundle_size_value > 0`),
  ],
);

/* ------------------------------------------------------------------ */
/* 4. Customers & support (PDPA masked/hashed phone handling)          */
/* ------------------------------------------------------------------ */

export const commerceCustomers = pgTable(
  "commerce_customers",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    countryCode: text("country_code").notNull().references(() => countries.code),
    partyId: text("party_id").references(() => parties.id),
    globalUserId: text("global_user_id").references(() => users.id),
    displayName: text("display_name").notNull(),
    customerCategory: text("customer_category").notNull().default("RETAIL"),
    msisdnMasked: text("msisdn_masked").notNull(),
    msisdnHash: text("msisdn_hash").notNull(),
    preferredLanguage: text("preferred_language").notNull().default("sw"),
    transactionalConsent: boolean("transactional_consent").notNull().default(false),
    promotionalConsent: boolean("promotional_consent").notNull().default(false),
    consentRecordedAt: timestamp("consent_recorded_at", { withTimezone: true }),
    communicationPreferences: jsonb("communication_preferences").$type<Record<string, unknown>>().notNull().default({}),
    status: text("status").notNull().default("ACTIVE"),
    isSimulated: boolean("is_simulated").notNull().default(false),
    classification: classificationEnum("classification").notNull().default("CONFIDENTIAL"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("commerce_customers_tenant_msisdn_uidx").on(t.tenantId, t.msisdnHash),
    index("commerce_customers_category_idx").on(t.tenantId, t.customerCategory),
    check(
      "commerce_customers_category_chk",
      sql`customer_category IN ('RETAIL','STUDENT','BUSINESS','RECURRING','VIP')`,
    ),
    check("commerce_customers_lang_chk", sql`preferred_language IN ('sw','en')`),
    check("commerce_customers_status_chk", sql`status IN ('ACTIVE','SUSPENDED','CLOSED')`),
    check("commerce_customers_hash_chk", sql`char_length(msisdn_hash) = 64`),
  ],
);

/* ------------------------------------------------------------------ */
/* 5. Orders & dual-axis lifecycle history                             */
/* ------------------------------------------------------------------ */

export const commerceOrders = pgTable(
  "commerce_orders",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    legalEntityId: text("legal_entity_id").notNull().references(() => legalEntities.id),
    brandId: text("brand_id").references(() => commerceBrands.id),
    orderNumber: text("order_number").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    correlationId: text("correlation_id").notNull(),
    customerId: text("customer_id").notNull().references(() => commerceCustomers.id),
    agentId: text("agent_id"),
    productId: text("product_id").notNull().references(() => commerceProducts.id),
    productVersion: integer("product_version").notNull(),
    channel: text("channel").notNull().default("PORTAL"),
    quantity: integer("quantity").notNull().default(1),
    currency: text("currency").notNull(),
    // Immutable price & cost snapshot captured at order creation
    wholesaleCostMinor: numeric("wholesale_cost_minor", { precision: 38, scale: 0 }).notNull(),
    unitPriceMinor: numeric("unit_price_minor", { precision: 38, scale: 0 }).notNull(),
    discountMinor: numeric("discount_minor", { precision: 38, scale: 0 }).notNull().default("0"),
    netRevenueMinor: numeric("net_revenue_minor", { precision: 38, scale: 0 }).notNull(),
    paymentFeeMinor: numeric("payment_fee_minor", { precision: 38, scale: 0 }).notNull().default("0"),
    taxMinor: numeric("tax_minor", { precision: 38, scale: 0 }).notNull().default("0"),
    commissionMinor: numeric("commission_minor", { precision: 38, scale: 0 }).notNull().default("0"),
    grossProfitMinor: numeric("gross_profit_minor", { precision: 38, scale: 0 }).notNull(),
    pricingSnapshot: jsonb("pricing_snapshot").$type<Record<string, unknown>>().notNull().default({}),
    // Independent lifecycle axes: payment verification NEVER implies fulfilment
    orderStatus: text("order_status").notNull().default("DRAFT"),
    paymentStatus: text("payment_status").notNull().default("PENDING"),
    fulfilmentStatus: text("fulfilment_status").notNull().default("NOT_STARTED"),
    // Canonical payment link (nullable until initiated)
    paymentTransactionId: text("payment_transaction_id").references(() => paymentTransactions.id),
    paymentReference: text("payment_reference"),
    providerReference: text("provider_reference"),
    recipientMsisdnMasked: text("recipient_msisdn_masked").notNull(),
    recipientMsisdnHash: text("recipient_msisdn_hash").notNull(),
    isRecurring: boolean("is_recurring").notNull().default(false),
    isSimulated: boolean("is_simulated").notNull().default(false),
    cancellationReason: text("cancellation_reason"),
    classification: classificationEnum("classification").notNull().default("CONFIDENTIAL"),
    createdBy: text("created_by").notNull().references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("commerce_orders_tenant_idem_uidx").on(t.tenantId, t.idempotencyKey),
    uniqueIndex("commerce_orders_tenant_number_uidx").on(t.tenantId, t.orderNumber),
    index("commerce_orders_status_idx").on(t.tenantId, t.orderStatus, t.paymentStatus, t.fulfilmentStatus),
    index("commerce_orders_agent_idx").on(t.tenantId, t.agentId, t.createdAt),
    index("commerce_orders_customer_idx").on(t.tenantId, t.customerId),
    check("commerce_orders_currency_chk", sql`char_length(currency) = 3`),
    check("commerce_orders_qty_chk", sql`quantity > 0`),
    check(
      "commerce_orders_channel_chk",
      sql`channel IN ('PORTAL','AGENT_PORTAL','WHATSAPP','API','BACKOFFICE','USSD_FUTURE')`,
    ),
    check(
      "commerce_orders_status_chk",
      sql`order_status IN ('DRAFT','VALIDATED','PAYMENT_PENDING','PAYMENT_VERIFIED','FULFILMENT_PENDING','FULFILMENT_PROCESSING','FULFILLED','COMPLETED','CANCELLED','PAYMENT_FAILED','FULFILMENT_FAILED','REFUND_PENDING','REFUNDED','DISPUTED','MANUAL_REVIEW')`,
    ),
    check(
      "commerce_orders_payment_status_chk",
      sql`payment_status IN ('PENDING','INITIATED','VERIFIED','FAILED','REFUND_PENDING','REFUNDED','DISPUTED')`,
    ),
    check(
      "commerce_orders_fulfilment_status_chk",
      sql`fulfilment_status IN ('NOT_STARTED','PENDING','PROCESSING','SUCCEEDED','FAILED','TIMEOUT_AMBIGUOUS','MANUAL_REVIEW','CANCELLED')`,
    ),
    check(
      "commerce_orders_amounts_chk",
      sql`wholesale_cost_minor >= 0 AND unit_price_minor >= 0 AND discount_minor >= 0 AND net_revenue_minor >= 0 AND payment_fee_minor >= 0 AND tax_minor >= 0 AND commission_minor >= 0`,
    ),
    check("commerce_orders_hash_chk", sql`char_length(recipient_msisdn_hash) = 64`),
    check(
      "commerce_orders_fulfilled_requires_both_chk",
      sql`order_status NOT IN ('FULFILLED','COMPLETED') OR (payment_status = 'VERIFIED' AND fulfilment_status = 'SUCCEEDED')`,
    ),
  ],
);

export const commerceOrderEvents = pgTable(
  "commerce_order_events",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    orderId: text("order_id").notNull().references(() => commerceOrders.id),
    axis: text("axis").notNull(),
    fromStatus: text("from_status").notNull(),
    toStatus: text("to_status").notNull(),
    reason: text("reason"),
    correlationId: text("correlation_id").notNull(),
    actorUserId: text("actor_user_id").notNull().references(() => users.id),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("commerce_order_events_order_idx").on(t.tenantId, t.orderId, t.occurredAt),
    check("commerce_order_events_axis_chk", sql`axis IN ('ORDER','PAYMENT','FULFILMENT')`),
  ],
);

export const commerceSupportCases = pgTable(
  "commerce_support_cases",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    customerId: text("customer_id").notNull().references(() => commerceCustomers.id),
    orderId: text("order_id").references(() => commerceOrders.id),
    communicationCaseId: text("communication_case_id"),
    channel: text("channel").notNull(),
    category: text("category").notNull(),
    priority: text("priority").notNull().default("NORMAL"),
    summary: text("summary").notNull(),
    status: text("status").notNull().default("OPEN"),
    resolutionNote: text("resolution_note"),
    createdBy: text("created_by").notNull().references(() => users.id),
    resolvedBy: text("resolved_by").references(() => users.id),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("commerce_support_cases_status_idx").on(t.tenantId, t.status, t.priority),
    check("commerce_support_cases_priority_chk", sql`priority IN ('LOW','NORMAL','HIGH','CRITICAL')`),
    check("commerce_support_cases_status_chk", sql`status IN ('OPEN','IN_PROGRESS','ESCALATED','RESOLVED','CLOSED')`),
    check(
      "commerce_support_cases_category_chk",
      sql`category IN ('DELIVERY_DELAY','FAILED_BUNDLE','PAYMENT_DISPUTE','REFUND_REQUEST','COMPLAINT','GENERAL_INQUIRY')`,
    ),
  ],
);

/* ------------------------------------------------------------------ */
/* 6. Non-posting Finance OS evidence handoff & deduplicated alerts    */
/* ------------------------------------------------------------------ */

export const commerceFinancialEvidence = pgTable(
  "commerce_financial_evidence",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    legalEntityId: text("legal_entity_id").notNull().references(() => legalEntities.id),
    orderId: text("order_id").references(() => commerceOrders.id),
    sourceRecordId: text("source_record_id").notNull(),
    evidenceKind: text("evidence_kind").notNull(),
    currency: text("currency").notNull(),
    amountMinor: numeric("amount_minor", { precision: 38, scale: 0 }).notNull(),
    direction: text("direction").notNull(),
    epistemicClass: text("epistemic_class").notNull().default("OBSERVED"),
    reconciliationStatus: text("reconciliation_status").notNull().default("RECONCILIATION_REQUIRED"),
    financeBusinessEventId: text("finance_business_event_id").references(() => businessEvents.id),
    /** Hard-locked false: Finance OS (`CAP_POSTING`) is the sole journal writer. */
    journalsPosted: boolean("journals_posted").notNull().default(false),
    isSimulated: boolean("is_simulated").notNull().default(false),
    idempotencyKey: text("idempotency_key").notNull(),
    recordedBy: text("recorded_by").notNull().references(() => users.id),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("commerce_fin_evidence_idem_uidx").on(t.tenantId, t.idempotencyKey),
    index("commerce_fin_evidence_order_idx").on(t.tenantId, t.orderId),
    index("commerce_fin_evidence_recon_idx").on(t.tenantId, t.reconciliationStatus),
    check("commerce_fin_evidence_currency_chk", sql`char_length(currency) = 3`),
    check("commerce_fin_evidence_amount_chk", sql`amount_minor >= 0`),
    check("commerce_fin_evidence_direction_chk", sql`direction IN ('INFLOW','OUTFLOW','CONTRA')`),
    check(
      "commerce_fin_evidence_kind_chk",
      sql`evidence_kind IN ('SALE','COST_OF_SALES','PAYMENT_FEE','COMMISSION_ACCRUAL','COMMISSION_REVERSAL','REFUND','SUPPLIER_COST','TAX_ESTIMATE')`,
    ),
    check(
      "commerce_fin_evidence_epistemic_chk",
      sql`epistemic_class IN ('OBSERVED','DERIVED','SYNTHETIC')`,
    ),
    check(
      "commerce_fin_evidence_recon_chk",
      sql`reconciliation_status IN ('RECONCILIATION_REQUIRED','RECONCILED','DATA_CONFLICT','REQUIRES_AUTHORITY')`,
    ),
    // CAP_POSTING boundary enforced structurally in Postgres:
    check("commerce_fin_evidence_no_posting_chk", sql`journals_posted = false`),
  ],
);

export const commerceAlerts = pgTable(
  "commerce_alerts",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    legalEntityId: text("legal_entity_id").references(() => legalEntities.id),
    alertType: text("alert_type").notNull(),
    severity: text("severity").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    entityRef: text("entity_ref").notNull(),
    message: text("message").notNull(),
    status: text("status").notNull().default("OPEN"),
    isSimulated: boolean("is_simulated").notNull().default(false),
    acknowledgedBy: text("acknowledged_by").references(() => users.id),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("commerce_alerts_open_dedupe_uidx")
      .on(t.tenantId, t.dedupeKey)
      .where(sql`status = 'OPEN'`),
    index("commerce_alerts_status_idx").on(t.tenantId, t.status, t.severity),
    check("commerce_alerts_severity_chk", sql`severity IN ('INFO','WARNING','HIGH','CRITICAL')`),
    check("commerce_alerts_status_chk", sql`status IN ('OPEN','ACKNOWLEDGED','RESOLVED','DISMISSED')`),
    check(
      "commerce_alerts_type_chk",
      sql`alert_type IN ('LOW_SUPPLIER_CREDIT','LOW_OPERATIONAL_FLOAT','FAILED_FULFILMENT','UNVERIFIED_PAYMENT','DUPLICATE_ORDER','NEGATIVE_MARGIN','UNUSUAL_ACTIVITY','INACTIVE_AGENT','UNSETTLED_COMMISSION','OUTSTANDING_RECONCILIATION','EXPIRING_SUPPLIER_CONTRACT','EXPIRING_OPERATOR_AUTH','SALES_TARGET_ACHIEVED','EXCESSIVE_REFUND_RATE','AMBIGUOUS_FULFILMENT')`,
    ),
  ],
);
