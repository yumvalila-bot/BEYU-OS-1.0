-- ============================================================================
-- 0099_trust_beneficiary_distribution_administration.sql
--
-- BEYU OS — BeYu Family Trust: beneficiary distribution administration
-- (PR #145 continuation, X10THINK mandate §6.5).
--
-- ADDITIVE. Beneficiaries already live in `beneficiaries` (people.ts) and
-- trustee decision records in `trust_decisions` / `trust_distributions`
-- (0041). This migration adds the DISTRIBUTION WORKFLOW register the mandate
-- requires — request → eligibility verification → calculation → trustee
-- decision → payment preparation → bank settlement evidence → correction
-- capability — as ONE governed record carrying every mandated field:
-- trust reference, beneficiary reference, legal basis + deed clause/policy,
-- distribution category, income/capital classification, available funds,
-- calculation, tax treatment, approval, conflict-of-interest declaration,
-- payment authorization, bank reference, settlement evidence.
--
-- GOVERNANCE BOUNDARIES
--   * A calculated entitlement is NOT payment authorisation: `status` makes
--     CALCULATED and PAYMENT_PREPARED distinct states; nothing here moves
--     money. `payment_authorization_ref` is EXTERNAL evidence, recorded only.
--   * Over-distribution prevention: the service refuses a calculated amount
--     above the recorded available funds and the CHECK below refuses negative
--     settlements; duplicate requests are impossible via `request_ref`.
--   * Corrections/reversals reference the original (`correction_of_id`) —
--     records are never silently overwritten.
--   * All money is numeric(38,0) MINOR units. No journal entry; CAP_POSTING
--     untouched.
--
-- ISOLATION: tenant_id RLS (beyu_tenant_ids() OR beyu_global_scope(),
-- USING + WITH CHECK, fail-closed). Runtime role DML only. Data is
-- HIGHLY_RESTRICTED by policy: beneficiaries see only their own records
-- (enforced at the API/permission layer on top of tenant isolation).
-- ============================================================================

CREATE TABLE "trust_distribution_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"trust_entity_id" text NOT NULL,
	"request_ref" text NOT NULL,
	"beneficiary_id" text NOT NULL,
	"instrument_ref" text,
	"decision_ref" text,
	"request_kind" text NOT NULL,
	"distribution_category" text NOT NULL,
	"income_capital_class" text NOT NULL,
	"legal_basis" text NOT NULL,
	"deed_clause_or_policy_ref" text NOT NULL,
	"eligibility_status" text NOT NULL DEFAULT 'PENDING',
	"eligibility_evidence_ref" text,
	"available_funds_minor" numeric(38, 0),
	"currency" text NOT NULL,
	"calculation_note" text,
	"calculated_amount_minor" numeric(38, 0),
	"tax_treatment_note" text,
	"withholding_minor" numeric(38, 0) NOT NULL DEFAULT 0,
	"conflict_declaration_ref" text,
	"status" text NOT NULL DEFAULT 'REQUESTED',
	"approval_ref" text,
	"approved_by" text,
	"payment_authorization_ref" text,
	"bank_reference" text,
	"settlement_evidence_ref" text,
	"settled_amount_minor" numeric(38, 0),
	"correction_of_id" text,
	"recorded_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trust_distribution_requests_ref_uidx" UNIQUE ("tenant_id", "request_ref"),
	CONSTRAINT "trust_distribution_requests_kind_check" CHECK ("request_kind" IN ('INCOME','CAPITAL','EDUCATION','WELFARE','EMERGENCY','SCHEDULED','EXCEPTIONAL')),
	CONSTRAINT "trust_distribution_requests_class_check" CHECK ("income_capital_class" IN ('INCOME','CAPITAL')),
	CONSTRAINT "trust_distribution_requests_eligibility_check" CHECK ("eligibility_status" IN ('PENDING','VERIFIED','REFUSED')),
	CONSTRAINT "trust_distribution_requests_status_check" CHECK ("status" IN ('REQUESTED','ELIGIBILITY_VERIFIED','CALCULATED','APPROVED','REJECTED','PAYMENT_PREPARED','SETTLED','CANCELLED','CORRECTED')),
	CONSTRAINT "trust_distribution_requests_settlement_check" CHECK (("status" <> 'SETTLED') OR (("bank_reference" IS NOT NULL) AND ("settlement_evidence_ref" IS NOT NULL) AND ("settled_amount_minor" IS NOT NULL) AND ("settled_amount_minor" >= 0))),
	CONSTRAINT "trust_distribution_requests_approval_check" CHECK (("status" NOT IN ('APPROVED','PAYMENT_PREPARED','SETTLED')) OR (("approval_ref" IS NOT NULL) AND ("approved_by" IS NOT NULL))),
	CONSTRAINT "trust_distribution_requests_conflict_check" CHECK (("request_kind" NOT IN ('EDUCATION','WELFARE','EMERGENCY','EXCEPTIONAL')) OR ("conflict_declaration_ref" IS NOT NULL) OR ("status" = 'REQUESTED')),
	CONSTRAINT "trust_distribution_requests_amount_check" CHECK (("calculated_amount_minor" IS NULL) OR ("calculated_amount_minor" >= 0)),
	CONSTRAINT "trust_distribution_requests_beneficiary_fk" FOREIGN KEY ("beneficiary_id") REFERENCES "public"."beneficiaries"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "trust_distribution_requests_correction_fk" FOREIGN KEY ("correction_of_id") REFERENCES "public"."trust_distribution_requests"("id") ON DELETE no action ON UPDATE no action
);
--> statement-breakpoint
CREATE INDEX "trust_distribution_requests_beneficiary_idx" ON "trust_distribution_requests" ("beneficiary_id");--> statement-breakpoint
CREATE INDEX "trust_distribution_requests_correction_idx" ON "trust_distribution_requests" ("correction_of_id");
--> statement-breakpoint
ALTER TABLE "trust_distribution_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "trust_distribution_requests" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "trust_distribution_requests_tenant_isolation" ON "trust_distribution_requests";--> statement-breakpoint
CREATE POLICY "trust_distribution_requests_tenant_isolation" ON "trust_distribution_requests" USING ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"()) WITH CHECK ("tenant_id" = ANY("beyu_tenant_ids"()) OR "beyu_global_scope"());--> statement-breakpoint
-- Role-existence-guarded runtime grant (0088 pattern): beyu_runtime is created
-- by scripts/setup-db-role.ts AFTER migrations, so a bare GRANT breaks clean
-- installs with SQLSTATE 42704.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'beyu_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "trust_distribution_requests" TO beyu_runtime;
  END IF;
END $$;--> statement-breakpoint

INSERT INTO "register_mappings" ("id","sheet_name","sheet_group","classification","canonical_table","owning_module","source_of_truth_owner","trigger_events","validation_requirements","approval_gates")
SELECT v.id, v.sheet_name, v.sheet_group, v.classification, v.canonical_table, v.owning_module, v.source_of_truth_owner, v.trigger_events::jsonb, v.validation_requirements::jsonb, v.approval_gates::jsonb
FROM (VALUES
  ('RMAP-TRUST-008','Trust Distribution Requests','Family Trust','CONTROL_REGISTER','trust_distribution_requests','family-trust','BeYu Family Trust trustees','["TRUST_DISTRIBUTION_REQUESTED","TRUST_DISTRIBUTION_VERIFIED","TRUST_DISTRIBUTION_CALCULATED","TRUST_DISTRIBUTION_APPROVED","TRUST_DISTRIBUTION_REJECTED","TRUST_DISTRIBUTION_PAYMENT_PREPARED","TRUST_DISTRIBUTION_SETTLED","TRUST_DISTRIBUTION_CORRECTED"]','["calculation is not payment authorization","available-funds guard","conflict declaration for discretionary kinds","settlement requires bank reference + evidence"]','["TRUSTEE_DECISION","SEPARATE_PAYMENT_AUTHORIZATION"]')
) AS v(id, sheet_name, sheet_group, classification, canonical_table, owning_module, source_of_truth_owner, trigger_events, validation_requirements, approval_gates)
WHERE NOT EXISTS (SELECT 1 FROM "register_mappings" rm WHERE rm."id" = v.id);
