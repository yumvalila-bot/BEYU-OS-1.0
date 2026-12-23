-- 0108 — Enterprise Commerce, Distribution Agent Network & Telecom Fulfilment Adapter
--
-- ADDITIVE, EXPAND-ONLY. Shared kernel capability (NOT a COMMERCE_OS and NOT a TELECOM_OS).
-- Reuses canonical tenants, legal_entities, countries, users, employees, parties,
-- payment_transactions and business_events. CAP_POSTING remains LOCKED.
-- Zero GRANT/REVOKE statements here; privileges are managed exclusively by
-- scripts/runtime-privilege-allowlist.ts and scripts/setup-db-role.ts.
-- All 21 tables enforce ENABLE + FORCE ROW LEVEL SECURITY via canonical
-- beyu_tenant_ids() and beyu_global_scope() policies.

-- ============================================================================
-- 1. ENTERPRISE COMMERCE (11 tables)
-- ============================================================================

CREATE TABLE "commerce_brands" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"code" text NOT NULL,
	"brand_name" text NOT NULL,
	"slogan" text,
	"country_code" text NOT NULL,
	"registration_status" text DEFAULT 'PROPOSED' NOT NULL,
	"licensing_status" text DEFAULT 'PENDING_ASSESSMENT' NOT NULL,
	"authorized_activities" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"currency" text NOT NULL,
	"timezone" text DEFAULT 'Africa/Dar_es_Salaam' NOT NULL,
	"tax_jurisdiction" text NOT NULL,
	"operating_status" text DEFAULT 'PRE_LAUNCH' NOT NULL,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"classification" "beyu_classification" DEFAULT 'CONFIDENTIAL'::beyu_classification NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commerce_brands_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "commerce_brands_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "commerce_brands_country_fk" FOREIGN KEY ("country_code") REFERENCES "countries"("code"),
	CONSTRAINT "commerce_brands_creator_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id"),
	CONSTRAINT "commerce_brands_currency_chk" CHECK (char_length(currency) = 3),
	CONSTRAINT "commerce_brands_reg_status_chk" CHECK (registration_status IN ('PROPOSED','INCORPORATION_PENDING','REGISTERED','ACTIVE','SUSPENDED','DISSOLVED')),
	CONSTRAINT "commerce_brands_lic_status_chk" CHECK (licensing_status IN ('PENDING_ASSESSMENT','APPLICATION_SUBMITTED','LICENSED','EXEMPT_CONFIRMED','NOT_AUTHORIZED')),
	CONSTRAINT "commerce_brands_op_status_chk" CHECK (operating_status IN ('PRE_LAUNCH','SIMULATION_ONLY','ACTIVE','SUSPENDED','RETIRED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "commerce_brands_tenant_code_uidx" ON "commerce_brands" ("tenant_id","code");--> statement-breakpoint
CREATE INDEX "commerce_brands_entity_idx" ON "commerce_brands" ("tenant_id","legal_entity_id");--> statement-breakpoint

CREATE TABLE "commerce_suppliers" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"supplier_type" text NOT NULL,
	"country_code" text NOT NULL,
	"contract_ref" text,
	"contract_valid_from" date,
	"contract_valid_to" date,
	"authorized_categories" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"compliance_evidence" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"verification_status" text DEFAULT 'PENDING_VERIFICATION' NOT NULL,
	"verified_by" text,
	"verified_at" timestamp with time zone,
	"status" text DEFAULT 'INACTIVE' NOT NULL,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"classification" "beyu_classification" DEFAULT 'CONFIDENTIAL'::beyu_classification NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commerce_suppliers_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "commerce_suppliers_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "commerce_suppliers_country_fk" FOREIGN KEY ("country_code") REFERENCES "countries"("code"),
	CONSTRAINT "commerce_suppliers_verifier_fk" FOREIGN KEY ("verified_by") REFERENCES "users"("id"),
	CONSTRAINT "commerce_suppliers_creator_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id"),
	CONSTRAINT "commerce_suppliers_type_chk" CHECK (supplier_type IN ('TELECOM_OPERATOR','AGGREGATOR','WHOLESALER','MANUFACTURER','SERVICE_PROVIDER','LOGISTICS')),
	CONSTRAINT "commerce_suppliers_verif_chk" CHECK (verification_status IN ('PENDING_VERIFICATION','VERIFIED','REJECTED','EXPIRED')),
	CONSTRAINT "commerce_suppliers_status_chk" CHECK (status IN ('INACTIVE','ACTIVE','SUSPENDED','EXPIRED','TERMINATED')),
	CONSTRAINT "commerce_suppliers_dates_chk" CHECK (contract_valid_to IS NULL OR contract_valid_from IS NULL OR contract_valid_to >= contract_valid_from),
	CONSTRAINT "commerce_suppliers_verif_evidence_chk" CHECK (verification_status <> 'VERIFIED' OR (verified_by IS NOT NULL AND verified_at IS NOT NULL AND contract_ref IS NOT NULL)),
	CONSTRAINT "commerce_suppliers_sod_chk" CHECK (verified_by IS NULL OR verified_by <> created_by),
	CONSTRAINT "commerce_suppliers_active_requires_verif_chk" CHECK (status <> 'ACTIVE' OR verification_status = 'VERIFIED')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "commerce_suppliers_tenant_code_uidx" ON "commerce_suppliers" ("tenant_id","code");--> statement-breakpoint
CREATE INDEX "commerce_suppliers_status_idx" ON "commerce_suppliers" ("tenant_id","status","verification_status");--> statement-breakpoint

CREATE TABLE "commerce_products" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"sku" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"category" text NOT NULL,
	"product_type" text NOT NULL,
	"supplier_id" text,
	"country_code" text NOT NULL,
	"currency" text NOT NULL,
	"wholesale_cost_minor" numeric(38,0) NOT NULL,
	"retail_price_minor" numeric(38,0) NOT NULL,
	"agent_price_minor" numeric(38,0),
	"promo_price_minor" numeric(38,0),
	"min_margin_bps" integer DEFAULT 0 NOT NULL,
	"max_discount_bps" integer DEFAULT 0 NOT NULL,
	"markup_bps" integer,
	"margin_bps" integer,
	"fulfilment_method" text NOT NULL,
	"tax_classification" text DEFAULT 'PENDING_TAX_ASSESSMENT' NOT NULL,
	"effective_from" date NOT NULL,
	"effective_to" date,
	"version" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"approval_status" text DEFAULT 'PENDING_APPROVAL' NOT NULL,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"approval_ref" text,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"classification" "beyu_classification" DEFAULT 'INTERNAL'::beyu_classification NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commerce_products_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "commerce_products_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "commerce_products_supplier_fk" FOREIGN KEY ("supplier_id") REFERENCES "commerce_suppliers"("id"),
	CONSTRAINT "commerce_products_country_fk" FOREIGN KEY ("country_code") REFERENCES "countries"("code"),
	CONSTRAINT "commerce_products_approver_fk" FOREIGN KEY ("approved_by") REFERENCES "users"("id"),
	CONSTRAINT "commerce_products_creator_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id"),
	CONSTRAINT "commerce_products_currency_chk" CHECK (char_length(currency) = 3),
	CONSTRAINT "commerce_products_type_chk" CHECK (product_type IN ('PHYSICAL','DIGITAL','SERVICE','TELECOM_BUNDLE')),
	CONSTRAINT "commerce_products_fulfilment_chk" CHECK (fulfilment_method IN ('PHYSICAL_DELIVERY','DIGITAL_API','MANUAL_ASSISTED','TELECOM_API','SELF_SERVICE')),
	CONSTRAINT "commerce_products_amounts_chk" CHECK (wholesale_cost_minor >= 0 AND retail_price_minor >= 0 AND (agent_price_minor IS NULL OR agent_price_minor >= 0) AND (promo_price_minor IS NULL OR promo_price_minor >= 0)),
	CONSTRAINT "commerce_products_bps_bounds_chk" CHECK (min_margin_bps >= -10000 AND min_margin_bps < 10000 AND max_discount_bps >= 0 AND max_discount_bps <= 10000),
	CONSTRAINT "commerce_products_markup_chk" CHECK ((wholesale_cost_minor = 0 AND markup_bps IS NULL) OR (wholesale_cost_minor > 0 AND markup_bps = round(((retail_price_minor - wholesale_cost_minor) * 10000.0) / wholesale_cost_minor))),
	CONSTRAINT "commerce_products_margin_chk" CHECK ((retail_price_minor = 0 AND margin_bps IS NULL) OR (retail_price_minor > 0 AND margin_bps = round(((retail_price_minor - wholesale_cost_minor) * 10000.0) / retail_price_minor))),
	CONSTRAINT "commerce_products_version_chk" CHECK (version >= 1),
	CONSTRAINT "commerce_products_dates_chk" CHECK (effective_to IS NULL OR effective_to >= effective_from),
	CONSTRAINT "commerce_products_status_chk" CHECK (status IN ('DRAFT','ACTIVE','SUSPENDED','RETIRED')),
	CONSTRAINT "commerce_products_approval_status_chk" CHECK (approval_status IN ('DRAFT','PENDING_APPROVAL','APPROVED','REJECTED')),
	CONSTRAINT "commerce_products_active_approved_chk" CHECK (status <> 'ACTIVE' OR (approval_status = 'APPROVED' AND approved_by IS NOT NULL AND approved_at IS NOT NULL)),
	CONSTRAINT "commerce_products_sod_chk" CHECK (approved_by IS NULL OR approved_by <> created_by)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "commerce_products_tenant_sku_uidx" ON "commerce_products" ("tenant_id","sku");--> statement-breakpoint
CREATE INDEX "commerce_products_type_status_idx" ON "commerce_products" ("tenant_id","product_type","status");--> statement-breakpoint
CREATE INDEX "commerce_products_supplier_idx" ON "commerce_products" ("tenant_id","supplier_id");--> statement-breakpoint

CREATE TABLE "commerce_product_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"product_id" text NOT NULL,
	"version" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"change_reason" text NOT NULL,
	"recorded_by" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commerce_product_versions_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "commerce_product_versions_product_fk" FOREIGN KEY ("product_id") REFERENCES "commerce_products"("id"),
	CONSTRAINT "commerce_product_versions_user_fk" FOREIGN KEY ("recorded_by") REFERENCES "users"("id"),
	CONSTRAINT "commerce_product_versions_ver_chk" CHECK (version >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "commerce_product_versions_uidx" ON "commerce_product_versions" ("product_id","version");--> statement-breakpoint
CREATE INDEX "commerce_product_versions_tenant_idx" ON "commerce_product_versions" ("tenant_id","product_id");--> statement-breakpoint

CREATE TABLE "commerce_telecom_bundle_specs" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"product_id" text NOT NULL,
	"operator_code" text NOT NULL,
	"bundle_size_value" numeric(18,2) NOT NULL,
	"bundle_unit" text NOT NULL,
	"validity_label" text NOT NULL,
	"validity_hours" integer NOT NULL,
	"eligible_customer_categories" jsonb DEFAULT '["RETAIL"]'::jsonb NOT NULL,
	"supplier_sku_ref" text,
	"fulfilment_restrictions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commerce_telecom_bundle_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "commerce_telecom_bundle_product_fk" FOREIGN KEY ("product_id") REFERENCES "commerce_products"("id"),
	CONSTRAINT "commerce_telecom_bundle_operator_chk" CHECK (operator_code IN ('VODACOM_TZ','AIRTEL_TZ','YAS_TZ','HALOTEL_TZ','OTHER_AUTHORIZED')),
	CONSTRAINT "commerce_telecom_bundle_unit_chk" CHECK (bundle_unit IN ('MB','GB','UNITS')),
	CONSTRAINT "commerce_telecom_bundle_validity_chk" CHECK (validity_label IN ('DAILY','WEEKLY','MONTHLY','EMERGENCY','STUDENT','BUSINESS','CUSTOM') AND validity_hours > 0),
	CONSTRAINT "commerce_telecom_bundle_size_chk" CHECK (bundle_size_value > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "commerce_telecom_bundle_specs_product_uidx" ON "commerce_telecom_bundle_specs" ("product_id");--> statement-breakpoint
CREATE INDEX "commerce_telecom_bundle_specs_operator_idx" ON "commerce_telecom_bundle_specs" ("tenant_id","operator_code");--> statement-breakpoint

CREATE TABLE "commerce_customers" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"country_code" text NOT NULL,
	"party_id" text,
	"global_user_id" text,
	"display_name" text NOT NULL,
	"customer_category" text DEFAULT 'RETAIL' NOT NULL,
	"msisdn_masked" text NOT NULL,
	"msisdn_hash" text NOT NULL,
	"preferred_language" text DEFAULT 'sw' NOT NULL,
	"transactional_consent" boolean DEFAULT false NOT NULL,
	"promotional_consent" boolean DEFAULT false NOT NULL,
	"consent_recorded_at" timestamp with time zone,
	"communication_preferences" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"classification" "beyu_classification" DEFAULT 'CONFIDENTIAL'::beyu_classification NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commerce_customers_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "commerce_customers_country_fk" FOREIGN KEY ("country_code") REFERENCES "countries"("code"),
	CONSTRAINT "commerce_customers_party_fk" FOREIGN KEY ("party_id") REFERENCES "parties"("id"),
	CONSTRAINT "commerce_customers_user_fk" FOREIGN KEY ("global_user_id") REFERENCES "users"("id"),
	CONSTRAINT "commerce_customers_category_chk" CHECK (customer_category IN ('RETAIL','STUDENT','BUSINESS','RECURRING','VIP')),
	CONSTRAINT "commerce_customers_lang_chk" CHECK (preferred_language IN ('sw','en')),
	CONSTRAINT "commerce_customers_status_chk" CHECK (status IN ('ACTIVE','SUSPENDED','CLOSED')),
	CONSTRAINT "commerce_customers_hash_chk" CHECK (char_length(msisdn_hash) = 64)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "commerce_customers_tenant_msisdn_uidx" ON "commerce_customers" ("tenant_id","msisdn_hash");--> statement-breakpoint
CREATE INDEX "commerce_customers_category_idx" ON "commerce_customers" ("tenant_id","customer_category");--> statement-breakpoint

CREATE TABLE "commerce_orders" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"brand_id" text,
	"order_number" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"correlation_id" text NOT NULL,
	"customer_id" text NOT NULL,
	"agent_id" text,
	"product_id" text NOT NULL,
	"product_version" integer NOT NULL,
	"channel" text DEFAULT 'PORTAL' NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"currency" text NOT NULL,
	"wholesale_cost_minor" numeric(38,0) NOT NULL,
	"unit_price_minor" numeric(38,0) NOT NULL,
	"discount_minor" numeric(38,0) DEFAULT 0 NOT NULL,
	"net_revenue_minor" numeric(38,0) NOT NULL,
	"payment_fee_minor" numeric(38,0) DEFAULT 0 NOT NULL,
	"tax_minor" numeric(38,0) DEFAULT 0 NOT NULL,
	"commission_minor" numeric(38,0) DEFAULT 0 NOT NULL,
	"gross_profit_minor" numeric(38,0) NOT NULL,
	"pricing_snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"order_status" text DEFAULT 'DRAFT' NOT NULL,
	"payment_status" text DEFAULT 'PENDING' NOT NULL,
	"fulfilment_status" text DEFAULT 'NOT_STARTED' NOT NULL,
	"payment_transaction_id" text,
	"payment_reference" text,
	"provider_reference" text,
	"recipient_msisdn_masked" text NOT NULL,
	"recipient_msisdn_hash" text NOT NULL,
	"is_recurring" boolean DEFAULT false NOT NULL,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"cancellation_reason" text,
	"classification" "beyu_classification" DEFAULT 'CONFIDENTIAL'::beyu_classification NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commerce_orders_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "commerce_orders_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "commerce_orders_brand_fk" FOREIGN KEY ("brand_id") REFERENCES "commerce_brands"("id"),
	CONSTRAINT "commerce_orders_customer_fk" FOREIGN KEY ("customer_id") REFERENCES "commerce_customers"("id"),
	CONSTRAINT "commerce_orders_product_fk" FOREIGN KEY ("product_id") REFERENCES "commerce_products"("id"),
	CONSTRAINT "commerce_orders_payment_txn_fk" FOREIGN KEY ("payment_transaction_id") REFERENCES "payment_transactions"("id"),
	CONSTRAINT "commerce_orders_creator_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id"),
	CONSTRAINT "commerce_orders_currency_chk" CHECK (char_length(currency) = 3),
	CONSTRAINT "commerce_orders_qty_chk" CHECK (quantity > 0),
	CONSTRAINT "commerce_orders_channel_chk" CHECK (channel IN ('PORTAL','AGENT_PORTAL','WHATSAPP','API','BACKOFFICE','USSD_FUTURE')),
	CONSTRAINT "commerce_orders_status_chk" CHECK (order_status IN ('DRAFT','VALIDATED','PAYMENT_PENDING','PAYMENT_VERIFIED','FULFILMENT_PENDING','FULFILMENT_PROCESSING','FULFILLED','COMPLETED','CANCELLED','PAYMENT_FAILED','FULFILMENT_FAILED','REFUND_PENDING','REFUNDED','DISPUTED','MANUAL_REVIEW')),
	CONSTRAINT "commerce_orders_payment_status_chk" CHECK (payment_status IN ('PENDING','INITIATED','VERIFIED','FAILED','REFUND_PENDING','REFUNDED','DISPUTED')),
	CONSTRAINT "commerce_orders_fulfilment_status_chk" CHECK (fulfilment_status IN ('NOT_STARTED','PENDING','PROCESSING','SUCCEEDED','FAILED','TIMEOUT_AMBIGUOUS','MANUAL_REVIEW','CANCELLED')),
	CONSTRAINT "commerce_orders_amounts_chk" CHECK (wholesale_cost_minor >= 0 AND unit_price_minor >= 0 AND discount_minor >= 0 AND net_revenue_minor >= 0 AND payment_fee_minor >= 0 AND tax_minor >= 0 AND commission_minor >= 0),
	CONSTRAINT "commerce_orders_hash_chk" CHECK (char_length(recipient_msisdn_hash) = 64),
	CONSTRAINT "commerce_orders_fulfilled_requires_both_chk" CHECK (order_status NOT IN ('FULFILLED','COMPLETED') OR (payment_status = 'VERIFIED' AND fulfilment_status = 'SUCCEEDED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "commerce_orders_tenant_idem_uidx" ON "commerce_orders" ("tenant_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "commerce_orders_tenant_number_uidx" ON "commerce_orders" ("tenant_id","order_number");--> statement-breakpoint
CREATE INDEX "commerce_orders_status_idx" ON "commerce_orders" ("tenant_id","order_status","payment_status","fulfilment_status");--> statement-breakpoint
CREATE INDEX "commerce_orders_agent_idx" ON "commerce_orders" ("tenant_id","agent_id","created_at");--> statement-breakpoint
CREATE INDEX "commerce_orders_customer_idx" ON "commerce_orders" ("tenant_id","customer_id");--> statement-breakpoint

CREATE TABLE "commerce_order_events" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"order_id" text NOT NULL,
	"axis" text NOT NULL,
	"from_status" text NOT NULL,
	"to_status" text NOT NULL,
	"reason" text,
	"correlation_id" text NOT NULL,
	"actor_user_id" text NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commerce_order_events_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "commerce_order_events_order_fk" FOREIGN KEY ("order_id") REFERENCES "commerce_orders"("id"),
	CONSTRAINT "commerce_order_events_actor_fk" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id"),
	CONSTRAINT "commerce_order_events_axis_chk" CHECK (axis IN ('ORDER','PAYMENT','FULFILMENT'))
);
--> statement-breakpoint
CREATE INDEX "commerce_order_events_order_idx" ON "commerce_order_events" ("tenant_id","order_id","occurred_at");--> statement-breakpoint

CREATE TABLE "commerce_support_cases" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"customer_id" text NOT NULL,
	"order_id" text,
	"communication_case_id" text,
	"channel" text NOT NULL,
	"category" text NOT NULL,
	"priority" text DEFAULT 'NORMAL' NOT NULL,
	"summary" text NOT NULL,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"resolution_note" text,
	"created_by" text NOT NULL,
	"resolved_by" text,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commerce_support_cases_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "commerce_support_cases_customer_fk" FOREIGN KEY ("customer_id") REFERENCES "commerce_customers"("id"),
	CONSTRAINT "commerce_support_cases_order_fk" FOREIGN KEY ("order_id") REFERENCES "commerce_orders"("id"),
	CONSTRAINT "commerce_support_cases_creator_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id"),
	CONSTRAINT "commerce_support_cases_resolver_fk" FOREIGN KEY ("resolved_by") REFERENCES "users"("id"),
	CONSTRAINT "commerce_support_cases_priority_chk" CHECK (priority IN ('LOW','NORMAL','HIGH','CRITICAL')),
	CONSTRAINT "commerce_support_cases_status_chk" CHECK (status IN ('OPEN','IN_PROGRESS','ESCALATED','RESOLVED','CLOSED')),
	CONSTRAINT "commerce_support_cases_category_chk" CHECK (category IN ('DELIVERY_DELAY','FAILED_BUNDLE','PAYMENT_DISPUTE','REFUND_REQUEST','COMPLAINT','GENERAL_INQUIRY'))
);
--> statement-breakpoint
CREATE INDEX "commerce_support_cases_status_idx" ON "commerce_support_cases" ("tenant_id","status","priority");--> statement-breakpoint

CREATE TABLE "commerce_financial_evidence" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"order_id" text,
	"source_record_id" text NOT NULL,
	"evidence_kind" text NOT NULL,
	"currency" text NOT NULL,
	"amount_minor" numeric(38,0) NOT NULL,
	"direction" text NOT NULL,
	"epistemic_class" text DEFAULT 'OBSERVED' NOT NULL,
	"reconciliation_status" text DEFAULT 'RECONCILIATION_REQUIRED' NOT NULL,
	"finance_business_event_id" text,
	"journals_posted" boolean DEFAULT false NOT NULL,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"idempotency_key" text NOT NULL,
	"recorded_by" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commerce_fin_evidence_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "commerce_fin_evidence_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "commerce_fin_evidence_order_fk" FOREIGN KEY ("order_id") REFERENCES "commerce_orders"("id"),
	CONSTRAINT "commerce_fin_evidence_biz_event_fk" FOREIGN KEY ("finance_business_event_id") REFERENCES "business_events"("id"),
	CONSTRAINT "commerce_fin_evidence_user_fk" FOREIGN KEY ("recorded_by") REFERENCES "users"("id"),
	CONSTRAINT "commerce_fin_evidence_currency_chk" CHECK (char_length(currency) = 3),
	CONSTRAINT "commerce_fin_evidence_amount_chk" CHECK (amount_minor >= 0),
	CONSTRAINT "commerce_fin_evidence_direction_chk" CHECK (direction IN ('INFLOW','OUTFLOW','CONTRA')),
	CONSTRAINT "commerce_fin_evidence_kind_chk" CHECK (evidence_kind IN ('SALE','COST_OF_SALES','PAYMENT_FEE','COMMISSION_ACCRUAL','COMMISSION_REVERSAL','REFUND','SUPPLIER_COST','TAX_ESTIMATE')),
	CONSTRAINT "commerce_fin_evidence_epistemic_chk" CHECK (epistemic_class IN ('OBSERVED','DERIVED','SYNTHETIC')),
	CONSTRAINT "commerce_fin_evidence_recon_chk" CHECK (reconciliation_status IN ('RECONCILIATION_REQUIRED','RECONCILED','DATA_CONFLICT','REQUIRES_AUTHORITY')),
	CONSTRAINT "commerce_fin_evidence_no_posting_chk" CHECK (journals_posted = false)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "commerce_fin_evidence_idem_uidx" ON "commerce_financial_evidence" ("tenant_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "commerce_fin_evidence_order_idx" ON "commerce_financial_evidence" ("tenant_id","order_id");--> statement-breakpoint
CREATE INDEX "commerce_fin_evidence_recon_idx" ON "commerce_financial_evidence" ("tenant_id","reconciliation_status");--> statement-breakpoint

CREATE TABLE "commerce_alerts" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text,
	"alert_type" text NOT NULL,
	"severity" text NOT NULL,
	"dedupe_key" text NOT NULL,
	"entity_ref" text NOT NULL,
	"message" text NOT NULL,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"acknowledged_by" text,
	"acknowledged_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commerce_alerts_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "commerce_alerts_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "commerce_alerts_ack_fk" FOREIGN KEY ("acknowledged_by") REFERENCES "users"("id"),
	CONSTRAINT "commerce_alerts_severity_chk" CHECK (severity IN ('INFO','WARNING','HIGH','CRITICAL')),
	CONSTRAINT "commerce_alerts_status_chk" CHECK (status IN ('OPEN','ACKNOWLEDGED','RESOLVED','DISMISSED')),
	CONSTRAINT "commerce_alerts_type_chk" CHECK (alert_type IN ('LOW_SUPPLIER_CREDIT','LOW_OPERATIONAL_FLOAT','FAILED_FULFILMENT','UNVERIFIED_PAYMENT','DUPLICATE_ORDER','NEGATIVE_MARGIN','UNUSUAL_ACTIVITY','INACTIVE_AGENT','UNSETTLED_COMMISSION','OUTSTANDING_RECONCILIATION','EXPIRING_SUPPLIER_CONTRACT','EXPIRING_OPERATOR_AUTH','SALES_TARGET_ACHIEVED','EXCESSIVE_REFUND_RATE','AMBIGUOUS_FULFILMENT'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "commerce_alerts_open_dedupe_uidx" ON "commerce_alerts" ("tenant_id","dedupe_key") WHERE status = 'OPEN';--> statement-breakpoint
CREATE INDEX "commerce_alerts_status_idx" ON "commerce_alerts" ("tenant_id","status","severity");--> statement-breakpoint

-- ============================================================================
-- 2. DISTRIBUTION & AGENT NETWORK (7 tables)
-- ============================================================================

CREATE TABLE "distribution_territories" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"country_code" text NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"level" text DEFAULT 'REGION' NOT NULL,
	"parent_territory_id" text,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "distribution_territories_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "distribution_territories_country_fk" FOREIGN KEY ("country_code") REFERENCES "countries"("code"),
	CONSTRAINT "distribution_territories_level_chk" CHECK (level IN ('COUNTRY','ZONE','REGION','DISTRICT','WARD')),
	CONSTRAINT "distribution_territories_status_chk" CHECK (status IN ('ACTIVE','INACTIVE')),
	CONSTRAINT "distribution_territories_no_self_chk" CHECK (parent_territory_id IS NULL OR parent_territory_id <> id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "distribution_territories_tenant_code_uidx" ON "distribution_territories" ("tenant_id","code");--> statement-breakpoint

CREATE TABLE "distribution_agents" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"agent_code" text NOT NULL,
	"display_name" text NOT NULL,
	"agent_tier" text NOT NULL,
	"parent_agent_id" text,
	"territory_id" text,
	"user_id" text,
	"employee_id" text,
	"contact_msisdn_masked" text NOT NULL,
	"contact_msisdn_hash" text NOT NULL,
	"contract_ref" text,
	"verification_status" text DEFAULT 'PENDING' NOT NULL,
	"verified_by" text,
	"verified_at" timestamp with time zone,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"sales_target_minor" numeric(38,0) DEFAULT 0 NOT NULL,
	"sales_target_units" integer DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'TZS' NOT NULL,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"classification" "beyu_classification" DEFAULT 'CONFIDENTIAL'::beyu_classification NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "distribution_agents_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "distribution_agents_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "distribution_agents_territory_fk" FOREIGN KEY ("territory_id") REFERENCES "distribution_territories"("id"),
	CONSTRAINT "distribution_agents_user_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id"),
	CONSTRAINT "distribution_agents_employee_fk" FOREIGN KEY ("employee_id") REFERENCES "employees"("id"),
	CONSTRAINT "distribution_agents_verifier_fk" FOREIGN KEY ("verified_by") REFERENCES "users"("id"),
	CONSTRAINT "distribution_agents_creator_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id"),
	CONSTRAINT "distribution_agents_currency_chk" CHECK (char_length(currency) = 3),
	CONSTRAINT "distribution_agents_tier_chk" CHECK (agent_tier IN ('COMPANY_DIRECT','MASTER_AGENT','SUPER_AGENT','AGENT')),
	CONSTRAINT "distribution_agents_verif_chk" CHECK (verification_status IN ('PENDING','VERIFIED','REJECTED')),
	CONSTRAINT "distribution_agents_status_chk" CHECK (status IN ('PENDING','ACTIVE','SUSPENDED','TERMINATED')),
	CONSTRAINT "distribution_agents_no_self_parent_chk" CHECK (parent_agent_id IS NULL OR parent_agent_id <> id),
	CONSTRAINT "distribution_agents_targets_chk" CHECK (sales_target_minor >= 0 AND sales_target_units >= 0),
	CONSTRAINT "distribution_agents_hash_chk" CHECK (char_length(contact_msisdn_hash) = 64),
	CONSTRAINT "distribution_agents_sod_chk" CHECK (verified_by IS NULL OR verified_by <> created_by)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "distribution_agents_tenant_code_uidx" ON "distribution_agents" ("tenant_id","agent_code");--> statement-breakpoint
CREATE INDEX "distribution_agents_parent_idx" ON "distribution_agents" ("tenant_id","parent_agent_id");--> statement-breakpoint
CREATE INDEX "distribution_agents_user_idx" ON "distribution_agents" ("tenant_id","user_id");--> statement-breakpoint
CREATE INDEX "distribution_agents_status_idx" ON "distribution_agents" ("tenant_id","status","agent_tier");--> statement-breakpoint

CREATE TABLE "distribution_commission_plans" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"rule_type" text NOT NULL,
	"agent_tier" text,
	"product_id" text,
	"currency" text NOT NULL,
	"fixed_amount_minor" numeric(38,0) DEFAULT 0 NOT NULL,
	"rate_bps" integer DEFAULT 0 NOT NULL,
	"tiers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"bonus_threshold_units" integer,
	"bonus_amount_minor" numeric(38,0) DEFAULT 0 NOT NULL,
	"effective_from" date NOT NULL,
	"effective_to" date,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"created_by" text NOT NULL,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "distribution_comm_plans_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "distribution_comm_plans_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "distribution_comm_plans_product_fk" FOREIGN KEY ("product_id") REFERENCES "commerce_products"("id"),
	CONSTRAINT "distribution_comm_plans_creator_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id"),
	CONSTRAINT "distribution_comm_plans_approver_fk" FOREIGN KEY ("approved_by") REFERENCES "users"("id"),
	CONSTRAINT "distribution_comm_plans_currency_chk" CHECK (char_length(currency) = 3),
	CONSTRAINT "distribution_comm_plans_type_chk" CHECK (rule_type IN ('FIXED','PERCENTAGE','PRODUCT_SPECIFIC','TIERED','BONUS')),
	CONSTRAINT "distribution_comm_plans_tier_chk" CHECK (agent_tier IS NULL OR agent_tier IN ('COMPANY_DIRECT','MASTER_AGENT','SUPER_AGENT','AGENT')),
	CONSTRAINT "distribution_comm_plans_bounds_chk" CHECK (fixed_amount_minor >= 0 AND bonus_amount_minor >= 0 AND rate_bps >= 0 AND rate_bps <= 10000 AND version >= 1),
	CONSTRAINT "distribution_comm_plans_dates_chk" CHECK (effective_to IS NULL OR effective_to >= effective_from),
	CONSTRAINT "distribution_comm_plans_status_chk" CHECK (status IN ('DRAFT','ACTIVE','SUPERSEDED','RETIRED')),
	CONSTRAINT "distribution_comm_plans_active_chk" CHECK (status <> 'ACTIVE' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
	CONSTRAINT "distribution_comm_plans_sod_chk" CHECK (approved_by IS NULL OR approved_by <> created_by)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "distribution_comm_plans_code_ver_uidx" ON "distribution_commission_plans" ("tenant_id","code","version");--> statement-breakpoint
CREATE INDEX "distribution_comm_plans_status_idx" ON "distribution_commission_plans" ("tenant_id","status","effective_from");--> statement-breakpoint

CREATE TABLE "distribution_commissions" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"agent_id" text NOT NULL,
	"order_id" text NOT NULL,
	"plan_id" text NOT NULL,
	"plan_version" integer NOT NULL,
	"entry_type" text NOT NULL,
	"currency" text NOT NULL,
	"amount_minor" numeric(38,0) NOT NULL,
	"calculation_basis" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"reverses_commission_id" text,
	"idempotency_key" text NOT NULL,
	"status" text DEFAULT 'ACCRUED' NOT NULL,
	"recorded_by" text NOT NULL,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "distribution_commissions_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "distribution_commissions_agent_fk" FOREIGN KEY ("agent_id") REFERENCES "distribution_agents"("id"),
	CONSTRAINT "distribution_commissions_order_fk" FOREIGN KEY ("order_id") REFERENCES "commerce_orders"("id"),
	CONSTRAINT "distribution_commissions_plan_fk" FOREIGN KEY ("plan_id") REFERENCES "distribution_commission_plans"("id"),
	CONSTRAINT "distribution_commissions_recorder_fk" FOREIGN KEY ("recorded_by") REFERENCES "users"("id"),
	CONSTRAINT "distribution_commissions_approver_fk" FOREIGN KEY ("approved_by") REFERENCES "users"("id"),
	CONSTRAINT "distribution_commissions_currency_chk" CHECK (char_length(currency) = 3),
	CONSTRAINT "distribution_commissions_entry_chk" CHECK (entry_type IN ('ACCRUAL','REVERSAL','BONUS_ADJUSTMENT')),
	CONSTRAINT "distribution_commissions_status_chk" CHECK (status IN ('ACCRUED','APPROVED','SETTLED','REVERSED','HELD')),
	CONSTRAINT "distribution_commissions_amount_chk" CHECK (amount_minor >= 0),
	CONSTRAINT "distribution_commissions_sod_chk" CHECK (approved_by IS NULL OR approved_by <> recorded_by)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "distribution_commissions_idem_uidx" ON "distribution_commissions" ("tenant_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "distribution_commissions_agent_idx" ON "distribution_commissions" ("tenant_id","agent_id","status");--> statement-breakpoint
CREATE INDEX "distribution_commissions_order_idx" ON "distribution_commissions" ("tenant_id","order_id");--> statement-breakpoint

CREATE TABLE "distribution_float_accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"account_kind" text NOT NULL,
	"supplier_id" text,
	"agent_id" text,
	"currency" text NOT NULL,
	"available_minor" numeric(38,0) DEFAULT 0 NOT NULL,
	"reserved_minor" numeric(38,0) DEFAULT 0 NOT NULL,
	"utilized_minor" numeric(38,0) DEFAULT 0 NOT NULL,
	"low_threshold_minor" numeric(38,0) DEFAULT 0 NOT NULL,
	"source_reference" text,
	"is_legally_held_customer_funds" boolean DEFAULT false NOT NULL,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"reconciled_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "distribution_float_accounts_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "distribution_float_accounts_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "distribution_float_accounts_supplier_fk" FOREIGN KEY ("supplier_id") REFERENCES "commerce_suppliers"("id"),
	CONSTRAINT "distribution_float_accounts_agent_fk" FOREIGN KEY ("agent_id") REFERENCES "distribution_agents"("id"),
	CONSTRAINT "distribution_float_accounts_currency_chk" CHECK (char_length(currency) = 3),
	CONSTRAINT "distribution_float_accounts_kind_chk" CHECK (account_kind IN ('SUPPLIER_PREPAID_CREDIT','AGENT_OPERATIONAL_FLOAT')),
	CONSTRAINT "distribution_float_accounts_owner_chk" CHECK ((account_kind = 'SUPPLIER_PREPAID_CREDIT' AND supplier_id IS NOT NULL AND agent_id IS NULL) OR (account_kind = 'AGENT_OPERATIONAL_FLOAT' AND agent_id IS NOT NULL AND supplier_id IS NULL)),
	CONSTRAINT "distribution_float_accounts_bounds_chk" CHECK (available_minor >= 0 AND reserved_minor >= 0 AND utilized_minor >= 0 AND low_threshold_minor >= 0),
	CONSTRAINT "distribution_float_no_customer_funds_chk" CHECK (is_legally_held_customer_funds = false)
);
--> statement-breakpoint
CREATE INDEX "distribution_float_accounts_kind_idx" ON "distribution_float_accounts" ("tenant_id","account_kind");--> statement-breakpoint

CREATE TABLE "distribution_float_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"float_account_id" text NOT NULL,
	"request_type" text NOT NULL,
	"currency" text NOT NULL,
	"amount_minor" numeric(38,0) NOT NULL,
	"evidence_ref" text,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"requested_by" text NOT NULL,
	"approved_by" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "distribution_float_req_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "distribution_float_req_account_fk" FOREIGN KEY ("float_account_id") REFERENCES "distribution_float_accounts"("id"),
	CONSTRAINT "distribution_float_req_requester_fk" FOREIGN KEY ("requested_by") REFERENCES "users"("id"),
	CONSTRAINT "distribution_float_req_approver_fk" FOREIGN KEY ("approved_by") REFERENCES "users"("id"),
	CONSTRAINT "distribution_float_req_currency_chk" CHECK (char_length(currency) = 3),
	CONSTRAINT "distribution_float_req_type_chk" CHECK (request_type IN ('REPLENISHMENT','RESERVATION','RELEASE','ADJUSTMENT')),
	CONSTRAINT "distribution_float_req_amount_chk" CHECK (amount_minor > 0),
	CONSTRAINT "distribution_float_req_status_chk" CHECK (status IN ('PENDING','APPROVED','REJECTED','CANCELLED')),
	CONSTRAINT "distribution_float_req_sod_chk" CHECK (approved_by IS NULL OR approved_by <> requested_by)
);
--> statement-breakpoint
CREATE INDEX "distribution_float_req_account_idx" ON "distribution_float_requests" ("tenant_id","float_account_id","status");--> statement-breakpoint

CREATE TABLE "distribution_settlements" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"settlement_type" text NOT NULL,
	"agent_id" text,
	"supplier_id" text,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"currency" text NOT NULL,
	"gross_amount_minor" numeric(38,0) NOT NULL,
	"deductions_minor" numeric(38,0) DEFAULT 0 NOT NULL,
	"net_amount_minor" numeric(38,0) NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"evidence_ref" text,
	"dispute_reason" text,
	"idempotency_key" text NOT NULL,
	"requested_by" text NOT NULL,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "distribution_settlements_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "distribution_settlements_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "distribution_settlements_agent_fk" FOREIGN KEY ("agent_id") REFERENCES "distribution_agents"("id"),
	CONSTRAINT "distribution_settlements_supplier_fk" FOREIGN KEY ("supplier_id") REFERENCES "commerce_suppliers"("id"),
	CONSTRAINT "distribution_settlements_requester_fk" FOREIGN KEY ("requested_by") REFERENCES "users"("id"),
	CONSTRAINT "distribution_settlements_approver_fk" FOREIGN KEY ("approved_by") REFERENCES "users"("id"),
	CONSTRAINT "distribution_settlements_currency_chk" CHECK (char_length(currency) = 3),
	CONSTRAINT "distribution_settlements_type_chk" CHECK (settlement_type IN ('AGENT_COMMISSION','SUPPLIER_RECONCILIATION')),
	CONSTRAINT "distribution_settlements_counterparty_chk" CHECK ((settlement_type = 'AGENT_COMMISSION' AND agent_id IS NOT NULL AND supplier_id IS NULL) OR (settlement_type = 'SUPPLIER_RECONCILIATION' AND supplier_id IS NOT NULL AND agent_id IS NULL)),
	CONSTRAINT "distribution_settlements_dates_chk" CHECK (period_end >= period_start),
	CONSTRAINT "distribution_settlements_math_chk" CHECK (gross_amount_minor >= 0 AND deductions_minor >= 0 AND net_amount_minor = gross_amount_minor - deductions_minor AND net_amount_minor >= 0),
	CONSTRAINT "distribution_settlements_status_chk" CHECK (status IN ('DRAFT','SUBMITTED','APPROVED','PAID_EXTERNALLY','RECONCILED','DISPUTED','REVERSED')),
	CONSTRAINT "distribution_settlements_approved_chk" CHECK (status NOT IN ('APPROVED','PAID_EXTERNALLY','RECONCILED') OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
	CONSTRAINT "distribution_settlements_sod_chk" CHECK (approved_by IS NULL OR approved_by <> requested_by)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "distribution_settlements_idem_uidx" ON "distribution_settlements" ("tenant_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "distribution_settlements_status_idx" ON "distribution_settlements" ("tenant_id","settlement_type","status");--> statement-breakpoint

-- ============================================================================
-- 3. TELECOM FULFILMENT ADAPTER (3 tables)
-- ============================================================================

CREATE TABLE "telecom_providers" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"country_code" text NOT NULL,
	"provider_code" text NOT NULL,
	"display_name" text NOT NULL,
	"integration_state" text DEFAULT 'NOT_CONFIGURED' NOT NULL,
	"is_mock" boolean DEFAULT false NOT NULL,
	"real_fulfilment_enabled" boolean DEFAULT false NOT NULL,
	"contract_status" text DEFAULT 'NONE' NOT NULL,
	"contract_ref" text,
	"contract_valid_from" date,
	"contract_valid_to" date,
	"licensing_assessment_status" text DEFAULT 'PENDING_LEGAL_ASSESSMENT' NOT NULL,
	"credential_env_ref" text,
	"capabilities" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"last_health_check_at" timestamp with time zone,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "telecom_providers_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "telecom_providers_country_fk" FOREIGN KEY ("country_code") REFERENCES "countries"("code"),
	CONSTRAINT "telecom_providers_approver_fk" FOREIGN KEY ("approved_by") REFERENCES "users"("id"),
	CONSTRAINT "telecom_providers_creator_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id"),
	CONSTRAINT "telecom_providers_code_chk" CHECK (provider_code IN ('VODACOM_TZ','AIRTEL_TZ','YAS_TZ','HALOTEL_TZ','AGGREGATOR_TZ','MOCK_TELECOM_SANDBOX')),
	CONSTRAINT "telecom_providers_state_chk" CHECK (integration_state IN ('NOT_CONFIGURED','CONFIGURED','CONNECTED','VERIFIED','DEGRADED','FAILED','SIMULATED')),
	CONSTRAINT "telecom_providers_mock_never_verified_chk" CHECK (NOT is_mock OR integration_state IN ('SIMULATED','NOT_CONFIGURED','CONFIGURED','DEGRADED','FAILED')),
	CONSTRAINT "telecom_providers_contract_chk" CHECK (contract_status IN ('NONE','IN_NEGOTIATION','VERIFIED','EXPIRED','TERMINATED')),
	CONSTRAINT "telecom_providers_licensing_chk" CHECK (licensing_assessment_status IN ('PENDING_LEGAL_ASSESSMENT','APPROVED','NOT_REQUIRED_CONFIRMED','REJECTED')),
	CONSTRAINT "telecom_providers_dates_chk" CHECK (contract_valid_to IS NULL OR contract_valid_from IS NULL OR contract_valid_to >= contract_valid_from),
	CONSTRAINT "telecom_providers_real_gate_chk" CHECK (NOT real_fulfilment_enabled OR (NOT is_mock AND integration_state = 'VERIFIED' AND contract_status = 'VERIFIED' AND contract_ref IS NOT NULL AND contract_valid_from IS NOT NULL AND contract_valid_to IS NOT NULL AND licensing_assessment_status IN ('APPROVED','NOT_REQUIRED_CONFIRMED') AND credential_env_ref IS NOT NULL AND approved_by IS NOT NULL AND approved_at IS NOT NULL)),
	CONSTRAINT "telecom_providers_sod_chk" CHECK (approved_by IS NULL OR approved_by <> created_by)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "telecom_providers_tenant_code_uidx" ON "telecom_providers" ("tenant_id","provider_code");--> statement-breakpoint
CREATE INDEX "telecom_providers_state_idx" ON "telecom_providers" ("tenant_id","integration_state");--> statement-breakpoint

CREATE TABLE "telecom_operator_policies" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"country_code" text NOT NULL,
	"operator_code" text NOT NULL,
	"rule_code" text NOT NULL,
	"rule_name" text NOT NULL,
	"rule_value" jsonb NOT NULL,
	"policy_scope" text NOT NULL,
	"source_citation" text NOT NULL,
	"effective_from" date NOT NULL,
	"effective_to" date,
	"approval_status" text DEFAULT 'UNVERIFIED_EXAMPLE' NOT NULL,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "telecom_op_policies_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "telecom_op_policies_country_fk" FOREIGN KEY ("country_code") REFERENCES "countries"("code"),
	CONSTRAINT "telecom_op_policies_approver_fk" FOREIGN KEY ("approved_by") REFERENCES "users"("id"),
	CONSTRAINT "telecom_op_policies_creator_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id"),
	CONSTRAINT "telecom_op_policies_operator_chk" CHECK (operator_code IN ('VODACOM_TZ','AIRTEL_TZ','YAS_TZ','HALOTEL_TZ','AGGREGATOR_TZ','ALL_OPERATORS_EXAMPLE')),
	CONSTRAINT "telecom_op_policies_scope_chk" CHECK (policy_scope IN ('CONSUMER_EXAMPLE','COMMERCIAL_CONTRACT','REGULATORY')),
	CONSTRAINT "telecom_op_policies_approval_chk" CHECK (approval_status IN ('UNVERIFIED_EXAMPLE','PENDING_REVIEW','APPROVED','SUPERSEDED','REJECTED')),
	CONSTRAINT "telecom_op_policies_dates_chk" CHECK (effective_to IS NULL OR effective_to >= effective_from),
	CONSTRAINT "telecom_op_policies_approved_chk" CHECK (approval_status <> 'APPROVED' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "telecom_op_policies_uidx" ON "telecom_operator_policies" ("tenant_id","operator_code","rule_code","effective_from");--> statement-breakpoint
CREATE INDEX "telecom_op_policies_lookup_idx" ON "telecom_operator_policies" ("tenant_id","operator_code","approval_status");--> statement-breakpoint

CREATE TABLE "telecom_fulfilment_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"order_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"product_id" text NOT NULL,
	"operator_code" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"msisdn_masked" text NOT NULL,
	"msisdn_hash" text NOT NULL,
	"bundle_size_mb" integer NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"policy_evaluation" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"provider_reference" text,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"last_error_code" text,
	"last_error_detail" text,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"reconciled_at" timestamp with time zone,
	"reconciliation_note" text,
	"submitted_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "telecom_fulfil_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "telecom_fulfil_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "telecom_fulfil_order_fk" FOREIGN KEY ("order_id") REFERENCES "commerce_orders"("id"),
	CONSTRAINT "telecom_fulfil_provider_fk" FOREIGN KEY ("provider_id") REFERENCES "telecom_providers"("id"),
	CONSTRAINT "telecom_fulfil_product_fk" FOREIGN KEY ("product_id") REFERENCES "commerce_products"("id"),
	CONSTRAINT "telecom_fulfil_bundle_mb_chk" CHECK (bundle_size_mb > 0),
	CONSTRAINT "telecom_fulfil_attempts_chk" CHECK (attempt_count >= 0),
	CONSTRAINT "telecom_fulfil_hash_chk" CHECK (char_length(msisdn_hash) = 64),
	CONSTRAINT "telecom_fulfil_status_chk" CHECK (status IN ('PENDING','POLICY_BLOCKED','SUBMITTED','PROCESSING','SUCCEEDED','FAILED','TIMEOUT_AMBIGUOUS','MANUAL_REVIEW','CANCELLED')),
	CONSTRAINT "telecom_fulfil_succeeded_ref_chk" CHECK (status <> 'SUCCEEDED' OR provider_reference IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "telecom_fulfil_tenant_idem_uidx" ON "telecom_fulfilment_requests" ("tenant_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "telecom_fulfil_order_active_uidx" ON "telecom_fulfilment_requests" ("tenant_id","order_id") WHERE status IN ('PENDING','SUBMITTED','PROCESSING','SUCCEEDED','TIMEOUT_AMBIGUOUS','MANUAL_REVIEW');--> statement-breakpoint
CREATE INDEX "telecom_fulfil_status_idx" ON "telecom_fulfilment_requests" ("tenant_id","status","operator_code");--> statement-breakpoint

-- ============================================================================
-- 4. APPEND-ONLY IMMUTABILITY TRIGGER (history tables cannot be edited/deleted)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.beyu_reject_commerce_history_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Commerce history table % is append-only; % is not permitted', TG_TABLE_NAME, TG_OP;
END;
$$;
--> statement-breakpoint

DROP TRIGGER IF EXISTS "trg_commerce_order_events_immutable" ON "commerce_order_events";--> statement-breakpoint
CREATE TRIGGER "trg_commerce_order_events_immutable"
  BEFORE UPDATE OR DELETE ON "commerce_order_events"
  FOR EACH ROW EXECUTE FUNCTION public.beyu_reject_commerce_history_mutation();--> statement-breakpoint

DROP TRIGGER IF EXISTS "trg_commerce_product_versions_immutable" ON "commerce_product_versions";--> statement-breakpoint
CREATE TRIGGER "trg_commerce_product_versions_immutable"
  BEFORE UPDATE OR DELETE ON "commerce_product_versions"
  FOR EACH ROW EXECUTE FUNCTION public.beyu_reject_commerce_history_mutation();--> statement-breakpoint

-- ============================================================================
-- 5. ROW LEVEL SECURITY — ENABLE + FORCE + canonical policy on all 21 tables
-- ============================================================================

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'commerce_brands',
    'commerce_suppliers',
    'commerce_products',
    'commerce_product_versions',
    'commerce_telecom_bundle_specs',
    'commerce_customers',
    'commerce_orders',
    'commerce_order_events',
    'commerce_support_cases',
    'commerce_financial_evidence',
    'commerce_alerts',
    'distribution_territories',
    'distribution_agents',
    'distribution_commission_plans',
    'distribution_commissions',
    'distribution_float_accounts',
    'distribution_float_requests',
    'distribution_settlements',
    'telecom_providers',
    'telecom_operator_policies',
    'telecom_fulfilment_requests'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_tenant_isolation', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope()) WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())',
      tbl || '_tenant_isolation',
      tbl
    );
  END LOOP;
END $$;--> statement-breakpoint
