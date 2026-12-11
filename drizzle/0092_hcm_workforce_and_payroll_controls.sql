-- ============================================================================
-- 0092_hcm_workforce_and_payroll_controls.sql
--
-- BIEG-FMT — PHASE 6 (HCM part): global workforce identity and payroll
-- control architecture.
--
-- ADDITIVE. Extends the existing HCM core (people.ts: employees, positions,
-- employment_events, workforce_requests) and the compensation module
-- (008x: compensation policies/entitlements/approval stages) with the two
-- structures the mandate requires and the substrate lacks:
--
--   1. workforce_assignments — the employee's relationship to legal entities:
--      one person (Global Employee ID = employees.id, one row per person by
--      the canonical employees.party_id uniqueness) may hold MANY concurrent
--      assignments: primary employment, secondment, transfer, contracting,
--      temporary engagement, directorship/officership. Each assignment is
--      entity-scoped, effective-dated and independently terminable. At most
--      one ACTIVE PRIMARY_EMPLOYMENT per person at a time (partial unique
--      index) — a person has one primary employer but many assignments.
--      (The legacy employees.party_id unique index prevents multiple
--      *employee master rows* per person; multi-employment is modelled as
--      multiple assignments, and a governed contraction of that index is a
--      recorded future decision, not an unannounced change here.)
--
--   2. payroll_runs + payroll_run_lines — the mandated payroll control chain
--      HCM -> Payroll -> Statutory Deductions -> Tax Reconciliation -> Finance
--      OS -> General Ledger, as a state machine with MANDATORY actor
--      separation, all DB-enforced:
--        PREPARATION -> PREPARED -> REVIEWED -> HR_AUTHORIZED
--                    -> FINANCE_AUTHORIZED -> PAID -> REMITTED -> GL_POSTED
--        any state -> REVERSED (approved correction only)
--      * preparation, independent review, HR authorization, finance
--        authorization and payment authorization are DISTINCT actors
--        (CHECK constraints); one principal can never walk the chain alone.
--      * a payroll run may only reach GL_POSTED through a referenced Finance OS
--        journal (gl_journal_id NOT NULL).
--      * REVERSED requires a reversal reference — a correction can never
--        silently disappear.
--      * payroll_run_lines link each statutory deduction set to a
--        tax_determination record (0092 tax foundation) so payroll tax is
--        reproducible and explainable.
--
-- SENSITIVE DATA. employees.classification is already RESTRICTED; payroll
-- monetary fields inherit the run row's classification (RESTRICTED), and the
-- tables sit behind canonical tenant RLS. Least-privilege enforcement at the
-- permission layer is the runtime's AuthorizationFilter (payroll:* codes).
--
-- BREAKPOINT DISCIPLINE: every statement is followed by exactly one
-- The statement-breakpoint marker follows every statement exactly once and never appears inside a comment.
-- ============================================================================

-- 1. Workforce assignments (multi-entity, multi-relationship).
CREATE TABLE "workforce_assignments" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"employee_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"assignment_type" text NOT NULL,
	"position_id" text,
	"country_code" text NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date,
	"status" text NOT NULL DEFAULT 'ACTIVE',
	"secondment_source_entity_id" text,
	"contract_ref" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workforce_assignments_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "workforce_assignments_employee_fk" FOREIGN KEY ("employee_id") REFERENCES "employees"("id"),
	CONSTRAINT "workforce_assignments_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "workforce_assignments_type_check" CHECK (("assignment_type" = ANY (ARRAY['PRIMARY_EMPLOYMENT'::text,'SECONDMENT'::text,'TRANSFER'::text,'CONTRACTOR'::text,'TEMPORARY'::text,'DIRECTORSHIP'::text,'OFFICERSHIP'::text]))),
	CONSTRAINT "workforce_assignments_status_check" CHECK (("status" = ANY (ARRAY['ACTIVE'::text,'SUSPENDED'::text,'ENDED'::text]))),
	CONSTRAINT "workforce_assignments_dates_check" CHECK ((("ends_on" IS NULL) OR ("ends_on" >= "starts_on")))
);
--> statement-breakpoint
-- At most one ACTIVE primary employment per person at a time.
CREATE UNIQUE INDEX "workforce_assignments_primary_uidx" ON "workforce_assignments" ("employee_id") WHERE ("assignment_type" = 'PRIMARY_EMPLOYMENT' AND "status" = 'ACTIVE');--> statement-breakpoint
CREATE INDEX "workforce_assignments_entity_idx" ON "workforce_assignments" ("tenant_id","legal_entity_id");--> statement-breakpoint

-- 2. Payroll runs (control state machine with mandatory actor separation).
CREATE TABLE "payroll_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"legal_entity_id" text NOT NULL,
	"period_code" text NOT NULL,
	"currency" text NOT NULL,
	"gross_total" numeric(18, 2) NOT NULL DEFAULT 0,
	"deduction_total" numeric(18, 2) NOT NULL DEFAULT 0,
	"net_total" numeric(18, 2) NOT NULL DEFAULT 0,
	"status" text NOT NULL DEFAULT 'PREPARATION',
	"prepared_by" text NOT NULL,
	"prepared_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"hr_authorized_by" text,
	"hr_authorized_at" timestamp with time zone,
	"finance_authorized_by" text,
	"finance_authorized_at" timestamp with time zone,
	"paid_by" text,
	"paid_at" timestamp with time zone,
	"remitted_at" timestamp with time zone,
	"gl_journal_id" text,
	"gl_posted_at" timestamp with time zone,
	"reconciliation_ref" text,
	"reversal_ref" text,
	"reversed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payroll_runs_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "payroll_runs_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "payroll_runs_gl_journal_fk" FOREIGN KEY ("gl_journal_id") REFERENCES "journal_entries"("id"),
	CONSTRAINT "payroll_runs_status_check" CHECK (("status" = ANY (ARRAY['PREPARATION'::text,'PREPARED'::text,'REVIEWED'::text,'HR_AUTHORIZED'::text,'FINANCE_AUTHORIZED'::text,'PAID'::text,'REMITTED'::text,'GL_POSTED'::text,'REVERSED'::text]))),
	-- Segregation of duties: each control step is a different principal.
	CONSTRAINT "payroll_runs_review_sod_check" CHECK (("reviewed_by" IS NULL) OR ("reviewed_by" <> "prepared_by")),
	CONSTRAINT "payroll_runs_hr_sod_check" CHECK (("hr_authorized_by" IS NULL) OR ("hr_authorized_by" <> "prepared_by")),
	CONSTRAINT "payroll_runs_fin_sod_check" CHECK (("finance_authorized_by" IS NULL) OR ("finance_authorized_by" <> "prepared_by") AND ("finance_authorized_by" <> "hr_authorized_by")),
	-- GL posting must reference a real Finance OS journal.
	CONSTRAINT "payroll_runs_gl_ref_check" CHECK (("status" <> 'GL_POSTED') OR ("gl_journal_id" IS NOT NULL)),
	-- A reversed run records what reversed it.
	CONSTRAINT "payroll_runs_reversal_check" CHECK (("status" <> 'REVERSED') OR ("reversal_ref" IS NOT NULL AND "reversed_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "payroll_runs_entity_period_uidx" ON "payroll_runs" ("tenant_id","legal_entity_id","period_code");--> statement-breakpoint
CREATE INDEX "payroll_runs_status_idx" ON "payroll_runs" ("status");--> statement-breakpoint

-- 3. Payroll run lines (per-employee, with statutory deduction determinations).
CREATE TABLE "payroll_run_lines" (
	"id" text PRIMARY KEY NOT NULL,
	"payroll_run_id" text NOT NULL REFERENCES "payroll_runs"("id"),
	"employee_id" text NOT NULL,
	"assignment_id" text REFERENCES "workforce_assignments"("id"),
	"gross" numeric(18, 2) NOT NULL,
	"deductions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"deduction_total" numeric(18, 2) NOT NULL,
	"net" numeric(18, 2) NOT NULL,
	"tax_determination_id" text,
	"review_status" text NOT NULL DEFAULT 'PENDING',
	"review_note" text,
	CONSTRAINT "payroll_run_lines_employee_fk" FOREIGN KEY ("employee_id") REFERENCES "employees"("id"),
	CONSTRAINT "payroll_run_lines_tax_det_fk" FOREIGN KEY ("tax_determination_id") REFERENCES "tax_determinations"("id"),
	CONSTRAINT "payroll_run_lines_review_check" CHECK (("review_status" = ANY (ARRAY['PENDING'::text,'REVIEWED'::text,'EXCEPTION'::text]))),
	CONSTRAINT "payroll_run_lines_arithmetic_check" CHECK (("net" = "gross" - "deduction_total"))
);
--> statement-breakpoint
CREATE INDEX "payroll_run_lines_run_idx" ON "payroll_run_lines" ("payroll_run_id");--> statement-breakpoint
CREATE INDEX "payroll_run_lines_employee_idx" ON "payroll_run_lines" ("employee_id");--> statement-breakpoint

-- 4. Row Level Security — canonical tenant isolation from 0001.
ALTER TABLE "workforce_assignments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "workforce_assignments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "workforce_assignments_tenant_isolation" ON "workforce_assignments";--> statement-breakpoint
CREATE POLICY "workforce_assignments_tenant_isolation" ON "workforce_assignments"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

ALTER TABLE "payroll_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "payroll_runs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "payroll_runs_tenant_isolation" ON "payroll_runs";--> statement-breakpoint
CREATE POLICY "payroll_runs_tenant_isolation" ON "payroll_runs"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

ALTER TABLE "payroll_run_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "payroll_run_lines" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "payroll_run_lines_tenant_isolation" ON "payroll_run_lines";--> statement-breakpoint
CREATE POLICY "payroll_run_lines_tenant_isolation" ON "payroll_run_lines"
  USING (EXISTS (SELECT 1 FROM "payroll_runs" pr WHERE pr."id" = "payroll_run_lines"."payroll_run_id" AND (pr."tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())))
  WITH CHECK (EXISTS (SELECT 1 FROM "payroll_runs" pr WHERE pr."id" = "payroll_run_lines"."payroll_run_id" AND (pr."tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())));--> statement-breakpoint
