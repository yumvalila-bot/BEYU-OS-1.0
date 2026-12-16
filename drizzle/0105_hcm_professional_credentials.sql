-- ============================================================================
-- 0105_hcm_professional_credentials.sql
--
-- X10THINK HEALTHCARE / HCM — the regulated-professional credential register.
--
-- ADDITIVE. Extends the existing HCM core (people.ts: employees, employment
-- events) and the BIEG-FMT workforce chain (0092: assignments, payroll
-- controls). Creates NO employee master, NO HCM_OS, NO HR system and NO
-- parallel register — three tables, one purpose:
--
--   1. workforce_credentials — professional registrations, licences,
--      certificates and qualifications (e.g. Medical Council of Tanganyika,
--      Tanzania Nursing and Midwifery Council, Pharmacy Council of Tanzania,
--      Health Laboratory Practitioners Council, Medical Radiology and Imaging
--      Practitioners Council, Environmental Health Practitioners Registration
--      Council, Traditional and Alternative Health Practitioners Council,
--      TMDA for medicines/devices-related roles, NHIF accreditation for
--      facility-linked roles). Verification evidence is retained row-by-row:
--      an unverified credential can NEVER read as verified (CHECK below).
--   2. workforce_competencies — assessed competency register. Reassessment is
--      a NEW row; evidence is never silently edited.
--   3. workforce_cpd_records — continuing professional development hours.
--      verified = true requires non-empty evidence (CHECK below).
--
-- HONESTY RULES, database-enforced (same pattern as the 0087 standards
-- framework and the 0092 payroll control chain):
--   * verification_status = 'VERIFIED' requires verified_at, verified_by,
--     verification_method (closed vocabulary) and NON-EMPTY
--     verification_evidence. No other state can present as verified.
--   * verification_status is a closed vocabulary: UNVERIFIED,
--     VERIFIED, VERIFICATION_FAILED, VERIFICATION_UNAVAILABLE, SUPERSEDED.
--     Failure is recorded, never dropped.
--   * CPD verified = true requires non-empty verification_evidence.
--   * credential_class, competency domain and level are closed vocabularies.
--   * ends/expiries: a credential with expires_on earlier than issued_on is
--     refused at the database boundary.
--
-- SENSITIVE DATA. Professional registration numbers and CPD records are
-- personal data (PDPA 2022 posture: minimum necessary, tenant isolation,
-- audit on every write). Rows sit behind canonical tenant RLS from 0001;
-- least-privilege enforcement at the permission layer is the runtime's
-- authorization layer (hcm:employee.read / hcm:employee.manage; writes are
-- additionally audited through withAuditTransaction).
--
-- These tables do NOT authorise clinical practice. Practising authority
-- derives from the issuing council; BEYU records verification of that fact.
-- NOELIA never grades professional competence and never authorises practice.
--
-- BREAKPOINT DISCIPLINE: every statement is followed by exactly one
-- The breakpoint marker follows every statement exactly once and never appears inside a comment.
-- ============================================================================

-- 1. Professional credential register.
CREATE TABLE "workforce_credentials" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"employee_id" text NOT NULL,
	"legal_entity_id" text,
	"credential_class" text NOT NULL,
	"issuing_authority_code" text NOT NULL,
	"issuing_authority_name" text NOT NULL,
	"credential_number" text,
	"title" text NOT NULL,
	"specialty" text,
	"issued_on" date,
	"expires_on" date,
	"verification_status" text NOT NULL DEFAULT 'UNVERIFIED',
	"verified_at" timestamp with time zone,
	"verified_by" text,
	"verification_method" text,
	"verification_evidence" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"classification" "beyu_classification" DEFAULT 'RESTRICTED'::beyu_classification NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workforce_credentials_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "workforce_credentials_employee_fk" FOREIGN KEY ("employee_id") REFERENCES "employees"("id"),
	CONSTRAINT "workforce_credentials_entity_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "legal_entities"("id"),
	CONSTRAINT "workforce_credentials_class_check" CHECK ((credential_class = ANY (ARRAY['PROFESSIONAL_REGISTRATION'::text,'LICENSURE'::text,'CERTIFICATION'::text,'QUALIFICATION'::text]))),
	CONSTRAINT "workforce_credentials_status_check" CHECK ((verification_status = ANY (ARRAY['UNVERIFIED'::text,'VERIFIED'::text,'VERIFICATION_FAILED'::text,'VERIFICATION_UNAVAILABLE'::text,'SUPERSEDED'::text]))),
	CONSTRAINT "workforce_credentials_method_check" CHECK ((verification_method IS NULL) OR (verification_method = ANY (ARRAY['PRIMARY_SOURCE_VERIFICATION'::text,'REGISTRY_LOOKUP'::text,'EVIDENCE_REVIEW'::text]))),
	CONSTRAINT "workforce_credentials_dates_check" CHECK ((expires_on IS NULL) OR (issued_on IS NULL) OR (expires_on >= issued_on)),
	CONSTRAINT "workforce_credentials_verified_evidence_check" CHECK ((verification_status <> 'VERIFIED'::text) OR ((verified_at IS NOT NULL) AND (verified_by IS NOT NULL) AND (verification_method IS NOT NULL) AND (verification_evidence <> '{}'::jsonb)))
);
--> statement-breakpoint
CREATE INDEX "workforce_credentials_employee_idx" ON "workforce_credentials" ("employee_id");--> statement-breakpoint
CREATE INDEX "workforce_credentials_tenant_status_idx" ON "workforce_credentials" ("tenant_id","verification_status");--> statement-breakpoint

-- 2. Assessed competency register.
CREATE TABLE "workforce_competencies" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"employee_id" text NOT NULL,
	"competency_code" text NOT NULL,
	"domain" text NOT NULL,
	"level" text NOT NULL,
	"assessed_on" date NOT NULL,
	"assessed_by" text NOT NULL,
	"evidence_ref" text,
	"classification" "beyu_classification" DEFAULT 'CONFIDENTIAL'::beyu_classification NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workforce_competencies_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "workforce_competencies_employee_fk" FOREIGN KEY ("employee_id") REFERENCES "employees"("id"),
	CONSTRAINT "workforce_competencies_domain_check" CHECK ((domain = ANY (ARRAY['CLINICAL'::text,'PROCEDURAL'::text,'TECHNICAL'::text,'BEHAVIOURAL'::text,'RESEARCH'::text,'QUALITY'::text]))),
	CONSTRAINT "workforce_competencies_level_check" CHECK ((level = ANY (ARRAY['AWARENESS'::text,'FOUNDATION'::text,'PRACTITIONER'::text,'ADVANCED'::text,'EXPERT'::text])))
);
--> statement-breakpoint
CREATE INDEX "workforce_competencies_employee_idx" ON "workforce_competencies" ("employee_id");--> statement-breakpoint
CREATE INDEX "workforce_competencies_tenant_idx" ON "workforce_competencies" ("tenant_id");--> statement-breakpoint

-- 3. CPD learning records.
CREATE TABLE "workforce_cpd_records" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"employee_id" text NOT NULL,
	"activity_title" text NOT NULL,
	"provider" text,
	"professional_body" text,
	"hours" numeric(6,2) NOT NULL,
	"completed_on" date NOT NULL,
	"evidence_ref" text,
	"verified" boolean DEFAULT false NOT NULL,
	"verification_evidence" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"classification" "beyu_classification" DEFAULT 'CONFIDENTIAL'::beyu_classification NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workforce_cpd_records_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "workforce_cpd_records_employee_fk" FOREIGN KEY ("employee_id") REFERENCES "employees"("id"),
	CONSTRAINT "workforce_cpd_records_hours_check" CHECK ((hours > 0::numeric) AND (hours <= 200::numeric)),
	CONSTRAINT "workforce_cpd_records_verified_evidence_check" CHECK ((verified = false) OR (verification_evidence <> '{}'::jsonb))
);
--> statement-breakpoint
CREATE INDEX "workforce_cpd_records_employee_idx" ON "workforce_cpd_records" ("employee_id");--> statement-breakpoint
CREATE INDEX "workforce_cpd_records_tenant_date_idx" ON "workforce_cpd_records" ("tenant_id","completed_on");--> statement-breakpoint

-- 4. Row Level Security — canonical tenant isolation from 0001.
ALTER TABLE "workforce_credentials" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "workforce_credentials" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "workforce_credentials_tenant_isolation" ON "workforce_credentials";--> statement-breakpoint
CREATE POLICY "workforce_credentials_tenant_isolation" ON "workforce_credentials"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

ALTER TABLE "workforce_competencies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "workforce_competencies" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "workforce_competencies_tenant_isolation" ON "workforce_competencies";--> statement-breakpoint
CREATE POLICY "workforce_competencies_tenant_isolation" ON "workforce_competencies"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

ALTER TABLE "workforce_cpd_records" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "workforce_cpd_records" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "workforce_cpd_records_tenant_isolation" ON "workforce_cpd_records";--> statement-breakpoint
CREATE POLICY "workforce_cpd_records_tenant_isolation" ON "workforce_cpd_records"
  USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())
  WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint
