-- ============================================================================
-- 0104_enterprise_legal_registry.sql
--
-- ADDITIVE. Creates the enterprise legal-document registry, its append-only
-- transition evidence, the legal-to-code consistency register and the governed
-- network catalogue. Nothing here modifies an applied migration, drops a
-- control, widens a grant on an existing table, or touches Finance OS.
--
-- Design constraints honoured here (X10THINK legal infrastructure mandate):
--   * NOT a second document store — `document_id` is a soft reference to the
--     canonical `documents` registry (checksum/storage/retention stay there).
--   * NOT a second contract register — `related_contracts` are references to
--     `contract_records`, never copies of them.
--   * NOT a legal opinion — `lifecycle_state` is a governed workflow position;
--     filing/registration outcomes are recorded as evidence by humans.
--   * NOT an accounting authority — no amount columns, no posting path,
--     CAP_POSTING untouched.
--   * Network governance statuses seeded as facts + PENDING governance review:
--     mainnets are never marked APPROVED_PRODUCTION by a migration; that is a
--     human governance decision (BLOCKED_BY_HUMAN_AUTHORITY).
--
-- Isolation: the three tenant-scoped tables carry RLS with the standard
-- tenant_isolation policy (beyu_tenant_ids()). The network catalogue is global
-- reference data: RLS enabled + FORCE, SELECT open, all writes restrictive
-- (fx_rates pattern) — status changes are applied by a governed admin
-- migration after human review, never by runtime code.
-- ============================================================================

CREATE TYPE "public"."beyu_legal_document_state" AS ENUM ('IDENTIFIED', 'REQUIRED', 'PLANNED', 'DRAFTING', 'INTERNAL_REVIEW', 'LEGAL_REVIEW', 'APPROVAL_PENDING', 'APPROVED', 'EXECUTION_PENDING', 'EXECUTED', 'FILING_PENDING', 'FILED', 'REGISTRATION_PENDING', 'REGISTERED', 'ACTIVE', 'REVIEW_DUE', 'AMENDMENT_PENDING', 'AMENDED', 'RENEWAL_PENDING', 'RENEWED', 'TERMINATED', 'SUPERSEDED', 'EXPIRED', 'ARCHIVED', 'REJECTED', 'WITHDRAWN', 'BLOCKED', 'DISPUTED', 'LEGAL_HOLD', 'VOIDED', 'NOT_APPLICABLE', 'DISPOSED');--> statement-breakpoint
CREATE TYPE "public"."beyu_legal_doc_category" AS ENUM ('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'SUPPORTING');--> statement-breakpoint
CREATE TYPE "public"."beyu_legal_consistency_status" AS ENUM ('NOT_VERIFIED', 'CONSISTENT', 'REVIEW_REQUIRED', 'AMENDMENT_PENDING', 'INCONSISTENT');--> statement-breakpoint
CREATE TYPE "public"."beyu_network_governance_status" AS ENUM ('PROPOSED', 'UNDER_EVALUATION', 'TESTING', 'APPROVED_NONPRODUCTION', 'APPROVED_PRODUCTION', 'SUSPENDED', 'RETIRED');--> statement-breakpoint
CREATE TABLE "public"."legal_document_registry" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"registry_code" text NOT NULL,
	"inventory_id" text,
	"source" text DEFAULT 'NATIVE' NOT NULL,
	"title" text NOT NULL,
	"document_type" text NOT NULL,
	"category" "public"."beyu_legal_doc_category" DEFAULT 'SUPPORTING' NOT NULL,
	"entity_code" text NOT NULL,
	"parent_entity_code" text,
	"country" text DEFAULT 'TZ' NOT NULL,
	"jurisdiction_code" text DEFAULT 'TZA' NOT NULL,
	"sub_jurisdiction" text,
	"governing_law" text,
	"regulatory_authority" text,
	"responsible_department" text,
	"responsible_officer_role" text,
	"owner_ref" text,
	"counterparties" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"classification" "public"."beyu_classification" DEFAULT 'CONFIDENTIAL' NOT NULL,
	"version" text DEFAULT '1.0.0' NOT NULL,
	"original_document_ref" text,
	"current_document_ref" text,
	"related_documents" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"related_contracts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"related_resolutions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"related_approvals" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"related_opinions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"related_obligations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"related_smart_contracts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_date" date,
	"effective_date" date,
	"expiry_date" date,
	"renewal_due_date" date,
	"review_due_date" date,
	"execution_date" date,
	"filing_date" date,
	"registration_date" date,
	"custody_location" text,
	"evidence_refs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"digital_integrity_hash" text,
	"supersession_history" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"retention_policy_code" text,
	"retention_period_months" integer,
	"legal_hold" boolean DEFAULT false NOT NULL,
	"lifecycle_state" "public"."beyu_legal_document_state" DEFAULT 'IDENTIFIED' NOT NULL,
	"framework_disposition" text,
	"framework_note" text,
	"approval_authority" text,
	"legal_review_authority" text,
	"document_id" text,
	"registered_by" text NOT NULL,
	"registered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "public"."legal_document_transitions" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"registry_id" text NOT NULL,
	"from_state" "public"."beyu_legal_document_state" NOT NULL,
	"to_state" "public"."beyu_legal_document_state" NOT NULL,
	"action_code" text,
	"actor_user_id" text NOT NULL,
	"actor_roles" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"authority_ref" text,
	"reason" text NOT NULL,
	"evidence_refs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"machine_initiated" boolean DEFAULT false NOT NULL,
	"correlation_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "public"."smart_contract_legal_links" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"smart_contract_id" text NOT NULL,
	"legal_document_id" text NOT NULL,
	"agreement_version" text NOT NULL,
	"clause_refs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"executable_functions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"parameter_bindings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"expected_events_outcomes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"exceptions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"manual_intervention" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"legal_limitations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"security_assumptions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"unimplemented_provisions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"consistency_status" "public"."beyu_legal_consistency_status" DEFAULT 'NOT_VERIFIED' NOT NULL,
	"last_reviewed_at" timestamp with time zone,
	"reviewed_by" text,
	"review_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "public"."blockchain_network_governance" (
	"id" text PRIMARY KEY NOT NULL,
	"network_key" text NOT NULL,
	"chain_id" integer NOT NULL,
	"network_type" text NOT NULL,
	"environment" text NOT NULL,
	"status" "public"."beyu_network_governance_status" DEFAULT 'PROPOSED' NOT NULL,
	"finality_model" text,
	"rpc_configuration" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"security_assumptions" text,
	"cost_model_considerations" text,
	"data_protection_considerations" text,
	"legal_suitability" text,
	"approved_use_cases" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"last_reviewed_at" timestamp with time zone,
	"review_notes" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "public"."legal_document_registry" ADD CONSTRAINT "legal_document_registry_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public"."legal_document_transitions" ADD CONSTRAINT "legal_document_transitions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public"."legal_document_transitions" ADD CONSTRAINT "legal_document_transitions_registry_id_legal_document_registry_id_fk" FOREIGN KEY ("registry_id") REFERENCES "public"."legal_document_registry"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public"."smart_contract_legal_links" ADD CONSTRAINT "smart_contract_legal_links_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public"."smart_contract_legal_links" ADD CONSTRAINT "smart_contract_legal_links_smart_contract_id_smart_contract_registry_id_fk" FOREIGN KEY ("smart_contract_id") REFERENCES "public"."smart_contract_registry"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public"."smart_contract_legal_links" ADD CONSTRAINT "smart_contract_legal_links_legal_document_id_legal_document_registry_id_fk" FOREIGN KEY ("legal_document_id") REFERENCES "public"."legal_document_registry"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "legal_document_registry_code_uidx" ON "public"."legal_document_registry" USING btree ("tenant_id","registry_code");--> statement-breakpoint
CREATE UNIQUE INDEX "legal_document_registry_inventory_uidx" ON "public"."legal_document_registry" USING btree ("tenant_id","inventory_id") WHERE "inventory_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "legal_document_registry_entity_idx" ON "public"."legal_document_registry" USING btree ("tenant_id","entity_code");--> statement-breakpoint
CREATE INDEX "legal_document_registry_state_idx" ON "public"."legal_document_registry" USING btree ("tenant_id","lifecycle_state");--> statement-breakpoint
CREATE INDEX "legal_document_registry_jurisdiction_idx" ON "public"."legal_document_registry" USING btree ("tenant_id","jurisdiction_code");--> statement-breakpoint
CREATE INDEX "legal_document_transitions_registry_idx" ON "public"."legal_document_transitions" USING btree ("registry_id");--> statement-breakpoint
CREATE INDEX "legal_document_transitions_tenant_idx" ON "public"."legal_document_transitions" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "smart_contract_legal_links_uidx" ON "public"."smart_contract_legal_links" USING btree ("smart_contract_id","legal_document_id","agreement_version");--> statement-breakpoint
CREATE INDEX "smart_contract_legal_links_doc_idx" ON "public"."smart_contract_legal_links" USING btree ("legal_document_id");--> statement-breakpoint
ALTER TABLE "public"."blockchain_network_governance" ADD CONSTRAINT "blockchain_network_governance_network_key_unique" UNIQUE ("network_key");--> statement-breakpoint
CREATE INDEX "blockchain_network_governance_status_idx" ON "public"."blockchain_network_governance" USING btree ("status");--> statement-breakpoint
ALTER TABLE "public"."legal_document_registry" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."legal_document_transitions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."smart_contract_legal_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."blockchain_network_governance" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."blockchain_network_governance" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY legal_document_registry_tenant_isolation ON "public"."legal_document_registry" USING (tenant_id = ANY (beyu_tenant_ids())) WITH CHECK (tenant_id = ANY (beyu_tenant_ids()));--> statement-breakpoint
CREATE POLICY legal_document_transitions_tenant_isolation ON "public"."legal_document_transitions" USING (tenant_id = ANY (beyu_tenant_ids())) WITH CHECK (tenant_id = ANY (beyu_tenant_ids()));--> statement-breakpoint
CREATE POLICY smart_contract_legal_links_tenant_isolation ON "public"."smart_contract_legal_links" USING (tenant_id = ANY (beyu_tenant_ids())) WITH CHECK (tenant_id = ANY (beyu_tenant_ids()));--> statement-breakpoint
CREATE POLICY blockchain_network_governance_read ON "public"."blockchain_network_governance" FOR SELECT USING (true);--> statement-breakpoint
CREATE POLICY blockchain_network_governance_no_insert ON "public"."blockchain_network_governance" AS RESTRICTIVE FOR INSERT WITH CHECK (false);--> statement-breakpoint
CREATE POLICY blockchain_network_governance_no_update ON "public"."blockchain_network_governance" AS RESTRICTIVE FOR UPDATE USING (false) WITH CHECK (false);--> statement-breakpoint
CREATE POLICY blockchain_network_governance_no_delete ON "public"."blockchain_network_governance" AS RESTRICTIVE FOR DELETE USING (false);--> statement-breakpoint

-- ----------------------------------------------------------------------------
-- Network catalogue seed — connectivity facts copied from SUPPORTED_NETWORKS
-- (src/lib/blockchain/model.ts), statuses set to the honest posture:
-- development/test networks are TESTING; mainnets are UNDER_EVALUATION pending
-- a human governance approval (never APPROVED_PRODUCTION by a migration).
-- rpc_configuration carries no endpoint secret — providers are configuration,
-- injected by deployment environment, not committed.
-- ----------------------------------------------------------------------------
INSERT INTO "public"."blockchain_network_governance" ("id", "network_key", "chain_id", "network_type", "environment", "status", "finality_model", "rpc_configuration", "security_assumptions", "cost_model_considerations", "data_protection_considerations", "legal_suitability", "approved_use_cases", "review_notes") VALUES
('NGV_local_anvil', 'local-anvil', 31337, 'EVM', 'DEVELOPMENT', 'TESTING', 'Instant (dev mining)', '{}'::jsonb, 'Local development chain only; no economic security; never a settlement layer.', 'None — local execution.', 'No real personal or confidential data on local fixtures.', 'Not a legal settlement layer; development and test fixtures only.', '["DEVELOPMENT", "AUTOMATED_TEST_FIXTURES"]', 'Connectivity fact from SUPPORTED_NETWORKS. Governance status: TESTING (honest for a dev chain).'),
('NGV_sepolia', 'sepolia', 11155111, 'EVM', 'TESTNET', 'TESTING', 'Probabilistic finality; 3 required confirmations', '{}'::jsonb, 'Public testnet; no economic finality; test ETH has no value.', 'Testnet gas only.', 'Treat all testnet payloads as PUBLIC — never anchor personal data.', 'Test and rehearsal deployments only; not a production settlement layer.', '["TESTING", "REHEARSAL"]', 'Connectivity fact from SUPPORTED_NETWORKS. Governance status: TESTING.'),
('NGV_base_sepolia', 'base-sepolia', 84532, 'EVM', 'TESTNET', 'TESTING', 'Probabilistic finality; 3 required confirmations', '{}'::jsonb, 'Public testnet; no economic finality.', 'Testnet gas only.', 'Treat all testnet payloads as PUBLIC — never anchor personal data.', 'Test and rehearsal deployments only.', '["TESTING", "REHEARSAL"]', 'Connectivity fact from SUPPORTED_NETWORKS. Governance status: TESTING.'),
('NGV_ethereum', 'ethereum', 1, 'EVM', 'MAINNET', 'UNDER_EVALUATION', 'Probabilistic finality; 12 required confirmations', '{}'::jsonb, 'Proof-of-Stake economic security; 12-confirmation deploy gate under §43.', 'Gas cost exposure on every anchor/upgrade — Finance-relevant.', 'Public ledger: hash-only anchoring; no personal data, ever.', 'PENDING governance + legal review before any production use — BLOCKED_BY_HUMAN_AUTHORITY.', '[]', 'Connectivity fact from SUPPORTED_NETWORKS (production: true). Governance status deliberately UNDER_EVALUATION: a migration must not approve production.'),
('NGV_base', 'base', 8453, 'EVM', 'MAINNET', 'UNDER_EVALUATION', 'Probabilistic finality; 12 required confirmations', '{}'::jsonb, 'Optimistic L2 with rollup security assumptions; 12-confirmation deploy gate.', 'L2 gas cost exposure — Finance-relevant.', 'Public ledger: hash-only anchoring; no personal data, ever.', 'PENDING governance + legal review before any production use — BLOCKED_BY_HUMAN_AUTHORITY.', '[]', 'Connectivity fact from SUPPORTED_NETWORKS (production: true). Governance status deliberately UNDER_EVALUATION.'),
('NGV_polygon', 'polygon', 137, 'EVM', 'MAINNET', 'UNDER_EVALUATION', 'Probabilistic finality; 64 required confirmations', '{}'::jsonb, 'Proof-of-Stake sidechain security assumptions; 64-confirmation deploy gate.', 'Gas cost exposure — Finance-relevant.', 'Public ledger: hash-only anchoring; no personal data, ever.', 'PENDING governance + legal review before any production use — BLOCKED_BY_HUMAN_AUTHORITY.', '[]', 'Connectivity fact from SUPPORTED_NETWORKS (production: true). Governance status deliberately UNDER_EVALUATION.');
