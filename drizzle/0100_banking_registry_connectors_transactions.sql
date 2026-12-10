-- ============================================================================
-- 0100_banking_registry_connectors_transactions.sql
--
-- BEYU OS — Banking: account registry, account-opening lifecycle, granular
-- consents, signatory mandates, canonical bank transactions and CRDB/NMB
-- connector foundations (PR #145 continuation, X10THINK mandate §10–§11).
--
-- ADDITIVE. The payments substrate (0074+: payment_providers,
-- payment_transactions, webhook ledger) already governs PAYMENT execution and
-- carries the honest provider-status ledger. This migration adds the BANK
-- ACCOUNT & BANK RELATIONSHIP register plane the mandate requires and the
-- substrate lacks. It creates NO payment capability: no adapter is enabled by
-- code, no account is 'open' because an application was submitted, and no
-- employee participates in anything without granular consent.
--
--   1. bank_connectors         — per-bank integration registry (CRDB, NMB,
--                                future banks by configuration). Adapter mode
--                                MANUAL | SANDBOX | PRODUCTION is a separate
--                                fact from certification status; PRODUCTION
--                                requires BANK_APPROVED certification AND an
--                                explicit production_enabled act. A sandbox
--                                is never production access.
--   2. bank_accounts           — the account registry with correct legal
--                                ownership: corporate accounts carry a legal
--                                entity, personal accounts carry a party.
--                                ACTIVE_IN_BEYU requires verified bank
--                                confirmation (never from submission alone).
--   3. bank_account_applications — the §11.4 lifecycle with its exact
--                                statuses; OPEN_BANK_CONFIRMED /
--                                CLOSED_BANK_CONFIRMED require the bank's
--                                confirmation reference.
--   4. banking_consents       — granular, non-interchangeable employee/
--                                individual consents, withdrawable.
--   5. bank_signatory_mandates — effective-dated corporate authority with
--                                revocation; authority is never inferred from
--                                job titles.
--   6. bank_transactions       — canonical transaction model (§10.4) with
--                                per-account idempotency: duplicate imports
--                                are impossible.
--   7. bank_ingest_batches     — sync health: cursors, pagination, retries,
--                                dead-letter status, duplicate counts.
--
-- MONEY is numeric(38,0) MINOR units. Uncertain payment status is a state to
-- be QUERIED at the bank — this plane records status; it never resubmits.
-- RLS: every table tenant-scoped, USING + WITH CHECK fail-closed; runtime DML
-- only. bank_connectors is configuration: runtime gets SELECT only.
-- ============================================================================

CREATE TABLE "bank_connectors" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"bank_code" text NOT NULL,
	"bank_name" text NOT NULL,
	"adapter_mode" text NOT NULL DEFAULT 'MANUAL',
	"certification_status" text NOT NULL DEFAULT 'NOT_INVESTIGATED',
	"documentation_ref" text,
	"capabilities" jsonb NOT NULL DEFAULT '{}',
	"production_enabled" boolean NOT NULL DEFAULT FALSE,
	"notes" text,
	"updated_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_connectors_bank_uidx" UNIQUE ("tenant_id", "bank_code"),
	CONSTRAINT "bank_connectors_mode_check" CHECK ("adapter_mode" IN ('MANUAL','SANDBOX','PRODUCTION')),
	CONSTRAINT "bank_connectors_cert_check" CHECK ("certification_status" IN ('NOT_INVESTIGATED','DOCUMENTATION_REVIEWED','SANDBOX_TESTED','BANK_APPROVED','PRODUCTION_CONNECTED')),
	CONSTRAINT "bank_connectors_prod_check" CHECK (("production_enabled" = FALSE) OR (("adapter_mode" = 'PRODUCTION') AND ("certification_status" IN ('BANK_APPROVED','PRODUCTION_CONNECTED'))))
);
--> statement-breakpoint
CREATE TABLE "bank_accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"account_ref" text NOT NULL,
	"holder_kind" text NOT NULL,
	"legal_entity_id" text,
	"holder_party_id" text,
	"bank_code" text NOT NULL,
	"account_number_masked" text NOT NULL,
	"account_type" text NOT NULL,
	"currency" text NOT NULL,
	"purpose_note" text,
	"status" text NOT NULL DEFAULT 'DRAFT',
	"bank_confirmation_ref" text,
	"bank_confirmed_on" date,
	"mandate_ref" text,
	"opened_via" text NOT NULL DEFAULT 'APPLICATION',
	"evidence_ref" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_accounts_ref_uidx" UNIQUE ("tenant_id", "account_ref"),
	CONSTRAINT "bank_accounts_holder_kind_check" CHECK ("holder_kind" IN ('CORPORATE','TRUST','FOUNDATION','INVESTMENT_VEHICLE','EMPLOYEE_PERSONAL','OFFICIAL_PERSONAL')),
	CONSTRAINT "bank_accounts_type_check" CHECK ("account_type" IN ('OPERATING','COLLECTIONS','PAYROLL','SUPPLIER','TAX','TREASURY','RESERVE','PROJECT','INVESTMENT','FOREIGN_CURRENCY','PERSONAL_SALARY','OTHER')),
	CONSTRAINT "bank_accounts_status_check" CHECK ("status" IN ('DRAFT','AWAITING_BANK_CONFIRMATION','ACTIVE_IN_BEYU','SUSPENDED','RESTRICTED','CLOSURE_REQUESTED','CLOSED')),
	CONSTRAINT "bank_accounts_holder_check" CHECK ((("holder_kind" IN ('EMPLOYEE_PERSONAL','OFFICIAL_PERSONAL')) AND ("holder_party_id" IS NOT NULL) AND ("legal_entity_id" IS NULL)) OR (("holder_kind" NOT IN ('EMPLOYEE_PERSONAL','OFFICIAL_PERSONAL')) AND ("legal_entity_id" IS NOT NULL) AND ("holder_party_id" IS NULL))),
	CONSTRAINT "bank_accounts_active_check" CHECK (("status" <> 'ACTIVE_IN_BEYU') OR (("bank_confirmation_ref" IS NOT NULL) AND ("bank_confirmed_on" IS NOT NULL)))
);
--> statement-breakpoint
CREATE TABLE "bank_account_applications" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"application_ref" text NOT NULL,
	"holder_kind" text NOT NULL,
	"legal_entity_id" text,
	"holder_party_id" text,
	"bank_code" text NOT NULL,
	"account_type" text NOT NULL,
	"status" text NOT NULL DEFAULT 'DRAFT',
	"document_checklist" jsonb NOT NULL DEFAULT '{}',
	"corporate_authority_ref" text,
	"consent_ref" text,
	"submitted_on" date,
	"decided_on" date,
	"bank_confirmation_ref" text,
	"registered_account_id" text,
	"evidence_ref" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_account_applications_ref_uidx" UNIQUE ("tenant_id", "application_ref"),
	CONSTRAINT "bank_account_applications_holder_check" CHECK ((("holder_kind" IN ('EMPLOYEE_PERSONAL','OFFICIAL_PERSONAL')) AND ("holder_party_id" IS NOT NULL)) OR (("holder_kind" NOT IN ('EMPLOYEE_PERSONAL','OFFICIAL_PERSONAL')) AND ("legal_entity_id" IS NOT NULL))),
	CONSTRAINT "bank_account_applications_status_check" CHECK ("status" IN ('DRAFT','AWAITING_CONSENT','AWAITING_DOCUMENTS','INTERNAL_REVIEW','AWAITING_CORPORATE_AUTHORITY','READY_FOR_SUBMISSION','SUBMITTED','KYC_PENDING','ADDITIONAL_INFORMATION_REQUIRED','APPROVED','REJECTED','OPEN_BANK_CONFIRMED','ACTIVE_IN_BEYU','SUSPENDED','RESTRICTED','CLOSURE_REQUESTED','CLOSED_BANK_CONFIRMED')),
	CONSTRAINT "bank_account_applications_confirmed_check" CHECK (("status" NOT IN ('OPEN_BANK_CONFIRMED','ACTIVE_IN_BEYU','CLOSED_BANK_CONFIRMED')) OR ("bank_confirmation_ref" IS NOT NULL)),
	CONSTRAINT "bank_account_applications_corp_check" CHECK (("holder_kind" NOT IN ('CORPORATE','TRUST','FOUNDATION','INVESTMENT_VEHICLE')) OR ("status" IN ('DRAFT','AWAITING_DOCUMENTS','INTERNAL_REVIEW','AWAITING_CORPORATE_AUTHORITY','REJECTED')) OR ("corporate_authority_ref" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "banking_consents" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"subject_party_id" text NOT NULL,
	"consent_kind" text NOT NULL,
	"scope_note" text,
	"status" text NOT NULL DEFAULT 'GRANTED',
	"granted_on" date NOT NULL,
	"withdrawn_on" date,
	"evidence_ref" text NOT NULL,
	"recorded_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "banking_consents_kind_check" CHECK ("consent_kind" IN ('ACCOUNT_APPLICATION','DOCUMENT_SHARING','SALARY_ACCOUNT_REGISTRATION','ACCOUNT_MONITORING','TRANSACTION_ACCESS','PAYMENT_INITIATION')),
	CONSTRAINT "banking_consents_status_check" CHECK ("status" IN ('GRANTED','WITHDRAWN')),
	CONSTRAINT "banking_consents_withdrawn_check" CHECK (("status" <> 'WITHDRAWN') OR ("withdrawn_on" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "bank_signatory_mandates" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"account_id" text NOT NULL,
	"party_id" text NOT NULL,
	"mandate_role" text NOT NULL,
	"signing_limit_minor" numeric(38, 0),
	"effective_from" date NOT NULL,
	"effective_to" date,
	"status" text NOT NULL DEFAULT 'ACTIVE',
	"board_resolution_ref" text NOT NULL,
	"revocation_ref" text,
	"evidence_ref" text NOT NULL,
	"recorded_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_signatory_mandates_role_check" CHECK ("mandate_role" IN ('SIGNATORY','PAYMENT_APPROVER','BANKING_ADMINISTRATOR')),
	CONSTRAINT "bank_signatory_mandates_status_check" CHECK ("status" IN ('ACTIVE','REVOKED')),
	CONSTRAINT "bank_signatory_mandates_revoked_check" CHECK (("status" <> 'REVOKED') OR ("revocation_ref" IS NOT NULL)),
	CONSTRAINT "bank_signatory_mandates_account_fk" FOREIGN KEY ("account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE no action ON UPDATE no action
);
--> statement-breakpoint
CREATE TABLE "bank_transactions" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"account_id" text NOT NULL,
	"bank_code" text NOT NULL,
	"bank_transaction_id" text NOT NULL,
	"payment_reference" text,
	"direction" text NOT NULL,
	"amount_minor" numeric(38, 0) NOT NULL,
	"currency" text NOT NULL,
	"transaction_date" date NOT NULL,
	"value_date" date,
	"counterparty_name" text,
	"narration" text,
	"bank_status" text NOT NULL DEFAULT 'BOOKED',
	"reconciliation_status" text NOT NULL DEFAULT 'UNRECONCILED',
	"source_evidence_ref" text NOT NULL,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL,
	"idempotency_key" text NOT NULL,
	CONSTRAINT "bank_transactions_idem_uidx" UNIQUE ("account_id", "idempotency_key"),
	CONSTRAINT "bank_transactions_direction_check" CHECK ("direction" IN ('DEBIT','CREDIT')),
	CONSTRAINT "bank_transactions_bank_status_check" CHECK ("bank_status" IN ('BOOKED','PENDING','REVERSED','RETURNED','STATUS_UNKNOWN')),
	CONSTRAINT "bank_transactions_recon_check" CHECK ("reconciliation_status" IN ('UNRECONCILED','MATCHED','EXCEPTION')),
	CONSTRAINT "bank_transactions_account_fk" FOREIGN KEY ("account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE no action ON UPDATE no action
);
--> statement-breakpoint
CREATE TABLE "bank_ingest_batches" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"account_id" text NOT NULL,
	"bank_code" text NOT NULL,
	"source_kind" text NOT NULL,
	"cursor_ref" text,
	"status" text NOT NULL DEFAULT 'RUNNING',
	"rows_ingested" integer NOT NULL DEFAULT 0,
	"duplicates_skipped" integer NOT NULL DEFAULT 0,
	"error_note" text,
	"replayed_from_id" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "bank_ingest_batches_source_check" CHECK ("source_kind" IN ('STATEMENT_IMPORT','API_SYNC','WEBHOOK','MANUAL')),
	CONSTRAINT "bank_ingest_batches_status_check" CHECK ("status" IN ('RUNNING','COMPLETED','FAILED','DEAD_LETTER')),
	CONSTRAINT "bank_ingest_batches_account_fk" FOREIGN KEY ("account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE no action ON UPDATE no action
);
--> statement-breakpoint
CREATE INDEX "bank_transactions_account_date_idx" ON "bank_transactions" ("account_id", "transaction_date");--> statement-breakpoint
CREATE INDEX "bank_signatory_mandates_account_idx" ON "bank_signatory_mandates" ("account_id");--> statement-breakpoint
CREATE INDEX "bank_ingest_batches_account_idx" ON "bank_ingest_batches" ("account_id");--> statement-breakpoint

ALTER TABLE "bank_connectors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bank_connectors" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "bank_connectors_tenant_isolation" ON "bank_connectors";--> statement-breakpoint
CREATE POLICY "bank_connectors_tenant_isolation" ON "bank_connectors" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint
ALTER TABLE "bank_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bank_accounts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "bank_accounts_tenant_isolation" ON "bank_accounts";--> statement-breakpoint
CREATE POLICY "bank_accounts_tenant_isolation" ON "bank_accounts" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint
ALTER TABLE "bank_account_applications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bank_account_applications" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "bank_account_applications_tenant_isolation" ON "bank_account_applications";--> statement-breakpoint
CREATE POLICY "bank_account_applications_tenant_isolation" ON "bank_account_applications" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint
ALTER TABLE "banking_consents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "banking_consents" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "banking_consents_tenant_isolation" ON "banking_consents";--> statement-breakpoint
CREATE POLICY "banking_consents_tenant_isolation" ON "banking_consents" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint
ALTER TABLE "bank_signatory_mandates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bank_signatory_mandates" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "bank_signatory_mandates_tenant_isolation" ON "bank_signatory_mandates";--> statement-breakpoint
CREATE POLICY "bank_signatory_mandates_tenant_isolation" ON "bank_signatory_mandates" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint
ALTER TABLE "bank_transactions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bank_transactions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "bank_transactions_tenant_isolation" ON "bank_transactions";--> statement-breakpoint
CREATE POLICY "bank_transactions_tenant_isolation" ON "bank_transactions" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint
ALTER TABLE "bank_ingest_batches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bank_ingest_batches" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "bank_ingest_batches_tenant_isolation" ON "bank_ingest_batches";--> statement-breakpoint
CREATE POLICY "bank_ingest_batches_tenant_isolation" ON "bank_ingest_batches" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint

-- Runtime grants are role-existence-guarded exactly as in 0088: the beyu_runtime
-- role is provisioned by scripts/setup-db-role.ts AFTER migrations run, so a
-- bare GRANT fails a from-scratch clean install with SQLSTATE 42704.
DO $$
DECLARE t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'beyu_runtime') THEN
    FOREACH t IN ARRAY ARRAY['bank_accounts','bank_account_applications','banking_consents','bank_signatory_mandates','bank_transactions','bank_ingest_batches'] LOOP
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO beyu_runtime', t);
    END LOOP;
    EXECUTE 'GRANT SELECT ON bank_connectors TO beyu_runtime';
  END IF;
END $$;--> statement-breakpoint

INSERT INTO "register_mappings" ("id","sheet_name","sheet_group","classification","canonical_table","owning_module","source_of_truth_owner","trigger_events","validation_requirements","approval_gates")
SELECT v.id, v.sheet_name, v.sheet_group, v.classification, v.canonical_table, v.owning_module, v.source_of_truth_owner, v.trigger_events::jsonb, v.validation_requirements::jsonb, v.approval_gates::jsonb
FROM (VALUES
  ('RMAP-BANK-001','Bank Connectors','Banking','CONTROL_REGISTER','bank_connectors','banking','GROUP_TREASURY','["BANK_CONNECTOR_MODE_CHANGED"]','["sandbox is not production","production requires BANK_APPROVED certification"]','["TREASURY_REVIEW"]'),
  ('RMAP-BANK-002','Bank Accounts','Banking','MASTER_DATA','bank_accounts','banking','GROUP_TREASURY','["BANK_ACCOUNT_REGISTERED"]','["correct legal owner","ACTIVE_IN_BEYU requires bank confirmation"]','["CORPORATE_AUTHORITY"]'),
  ('RMAP-BANK-003','Bank Account Applications','Banking','CONTROL_REGISTER','bank_account_applications','banking','GROUP_TREASURY','["BANK_APPLICATION_SUBMITTED","BANK_APPLICATION_DECIDED"]','["submission is not opening","board resolution for corporate holders"]','["CORPORATE_AUTHORITY","BANK_DECISION"]'),
  ('RMAP-BANK-004','Banking Consents','Banking','EVIDENCE_REGISTER','banking_consents','banking','EMPLOYEE_SELF','["BANKING_CONSENT_GRANTED","BANKING_CONSENT_WITHDRAWN"]','["granular kinds not interchangeable","withdrawal supported"]','["CONSENT_HOLDER_ONLY"]'),
  ('RMAP-BANK-005','Bank Signatory Mandates','Banking','CONTROL_REGISTER','bank_signatory_mandates','banking','GROUP_TREASURY','["SIGNATORY_MANDATE_RECORDED","SIGNATORY_MANDATE_REVOKED"]','["effective-dated","board resolution reference mandatory","revocation recorded"]','["CORPORATE_AUTHORITY"]'),
  ('RMAP-BANK-006','Bank Transactions','Banking','TRANSACTIONAL_REGISTER','bank_transactions','banking','GROUP_TREASURY','["BANK_TRANSACTION_IMPORTED"]','["per-account idempotency","canonical §10.4 model","uncertain status queried, never resubmitted"]','["NONE_IMPORTED_ONLY"]'),
  ('RMAP-BANK-007','Bank Ingest Batches','Banking','EVIDENCE_REGISTER','bank_ingest_batches','banking','GROUP_TREASURY','["BANK_INGEST_STARTED","BANK_INGEST_COMPLETED","BANK_INGEST_DEAD_LETTER"]','["cursors","duplicate counts","replay reference"]','["NONE_OPERATIONS_EVIDENCE"]')
) AS v(id, sheet_name, sheet_group, classification, canonical_table, owning_module, source_of_truth_owner, trigger_events, validation_requirements, approval_gates)
WHERE NOT EXISTS (SELECT 1 FROM "register_mappings" rm WHERE rm."id" = v.id);
