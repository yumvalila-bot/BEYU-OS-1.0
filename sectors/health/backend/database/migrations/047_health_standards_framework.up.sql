-- 047_health_standards_framework.up.sql
--
-- HEALTH_OS — healthcare standards, accreditation and WHO framework layer.
-- Extends the shared compliance architecture (health.compliance_controls +
-- the root BEYU master register) with the facility-scoped records the
-- healthcare framework requires. It does NOT restate legal force and it
-- does NOT grant assurance: implementation status, accreditation status and
-- WHO adoption are recorded facts about evidence actually collected, never
-- defaults.
--
-- LAYERS KEPT DISTINCT (never collapsed):
--   * ISO_STANDARD      — voluntary unless a binding basis exists;
--                         internal implementation is never certification.
--   * NABH_ACCREDITATION — India's NABH under the Quality Council of
--                         India; NOT Tanzanian law, licensing or
--                         registration; Hospital 6th Edition scopes to
--                         operating organisations with > 50 sanctioned
--                         inpatient beds, whole-organisation.
--   * WHO_NORMATIVE_GUIDANCE — WHO guidance; NOT Tanzanian legislation
--                         unless a domestic instrument gives it force.
--
-- HONESTY CONSTRAINTS (enforced, not documented):
--   * ACCREDITED requires certificate_reference + verified_by + verified_at.
--   * ADOPTED / PARTIALLY_ADOPTED WHO rows require evidence_reference +
--     decided_by + review_date.
--   * Deleting nothing: these tables are evidence; the down migration is a
--     development convenience and refuses to run on populated tables.
--
-- RLS: tenant isolation via NULLIF(current_setting('app.tenant_id', true))
-- so an empty GUC reads ZERO rows (the 018 pattern). No runtime grant is
-- made here; the Health runtime role is provisioned by deployment review.

CREATE TABLE IF NOT EXISTS health.healthcare_standards_profile (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid NOT NULL REFERENCES beyu_identity.tenants(tenant_id) ON DELETE CASCADE,
  facility_id         uuid NOT NULL REFERENCES health.facilities(facility_id) ON DELETE CASCADE,
  standard_code       text NOT NULL,            -- e.g. ISO-7101, NABH-HOSP-6E, WHO-GPSAP-2021
  source_class        text NOT NULL,
  applicability_status text NOT NULL DEFAULT 'PENDING_REVIEW',
  implementation_status text NOT NULL DEFAULT 'NOT_ASSESSED',
  certification_or_accreditation_status text NOT NULL DEFAULT 'NOT_CERTIFIED',
  adoption_basis      text NOT NULL DEFAULT 'NOT_ADOPTED',
  responsible_officer  text,
  evidence_reference   text,
  next_review_at       date,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, facility_id, standard_code),
  CHECK (source_class IN ('STATUTORY_LAW','REGULATORY_REQUIREMENT','TREATY_OBLIGATION','ISO_STANDARD','NABH_ACCREDITATION','WHO_NORMATIVE_GUIDANCE','CONTRACTUAL_REQUIREMENT','INTERNAL_BEYU_POLICY','PROFESSIONAL_GUIDANCE','BEST_PRACTICE')),
  CHECK (applicability_status IN ('PENDING_REVIEW','APPLICABLE','NOT_APPLICABLE','CONDITIONALLY_APPLICABLE','UNDER_REVIEW')),
  CHECK (implementation_status IN ('NOT_ASSESSED','APPLICABLE_NOT_ADOPTED','ADOPTED_NOT_IMPLEMENTED','IMPLEMENTATION_IN_PROGRESS','INTERNAL_AUDIT_PENDING','READY_FOR_EXTERNAL_ASSESSMENT','CERTIFIED','CERTIFICATION_SUSPENDED','CERTIFICATION_EXPIRED','SUPERSEDED','NOT_APPLICABLE')),
  CHECK (certification_or_accreditation_status IN ('NOT_CERTIFIED','NOT_ACCREDITED','NOT_APPLICABLE','INTERNAL_ALIGNMENT_ONLY','CERTIFICATE_VERIFIED','ACCREDITATION_VERIFIED','CERTIFICATION_SUSPENDED','CERTIFICATION_EXPIRED','ACCREDITATION_SUSPENDED','ACCREDITATION_EXPIRED')),
  CHECK (adoption_basis IN ('LAW','REGULATOR','TREATY','CONTRACT','INTERNAL_ADOPTION','CERTIFICATION_PURSUIT','VOLUNTARY','NOT_ADOPTED')),
  CHECK (NOT (implementation_status = 'CERTIFIED') OR (certification_or_accreditation_status IN ('CERTIFICATE_VERIFIED','ACCREDITATION_VERIFIED')))
);

CREATE INDEX IF NOT EXISTS healthcare_standards_profile_facility_idx
  ON health.healthcare_standards_profile (facility_id, standard_code);

ALTER TABLE health.healthcare_standards_profile ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS healthcare_standards_profile_isolation ON health.healthcare_standards_profile;
CREATE POLICY healthcare_standards_profile_isolation ON health.healthcare_standards_profile
  USING (NULLIF(current_setting('app.tenant_id', true), '') = tenant_id::text)
  WITH CHECK (NULLIF(current_setting('app.tenant_id', true), '') = tenant_id::text);

CREATE TABLE IF NOT EXISTS health.nabh_assessment_events (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid NOT NULL REFERENCES beyu_identity.tenants(tenant_id) ON DELETE CASCADE,
  facility_id         uuid NOT NULL REFERENCES health.facilities(facility_id) ON DELETE CASCADE,
  programme           text NOT NULL,             -- HOSPITAL_6E | ENTRY_LEVEL | SHCO | OTHER
  edition             text NOT NULL,             -- e.g. '6th Edition (January 2025)'
  lifecycle_stage     text NOT NULL,             -- PART 52.5 order
  sanctioned_beds     integer,
  objective_elements_applicable integer,
  objective_elements_closed     integer NOT NULL DEFAULT 0,
  finding_class       text,                      -- MAJOR_NC | MINOR_NC | OBSERVATION | OPPORTUNITY | NONE
  decision            text NOT NULL DEFAULT 'PENDING',
  certificate_reference text,
  verified_by         uuid,
  verified_at         timestamptz,
  notes               text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (programme IN ('HOSPITAL_6E','ENTRY_LEVEL','SHCO','OTHER')),
  CHECK (lifecycle_stage IN ('ELIGIBILITY_ASSESSMENT','GAP_ASSESSMENT','IMPLEMENTATION','INTERNAL_AUDIT','CORRECTIVE_ACTION','MANAGEMENT_REVIEW','APPLICATION','EXTERNAL_ASSESSMENT','ACCREDITATION_DECISION','SURVEILLANCE','RENEWAL_OR_RECERTIFICATION')),
  CHECK (finding_class IS NULL OR finding_class IN ('MAJOR_NC','MINOR_NC','OBSERVATION','OPPORTUNITY','NONE')),
  CHECK (decision IN ('PENDING','ELIGIBLE','NOT_ELIGIBLE','ACCREDITED','NOT_ACCREDITED','SUSPENDED')),
  CHECK (objective_elements_closed >= 0),
  CHECK (objective_elements_applicable IS NULL OR objective_elements_applicable >= objective_elements_closed),
  -- An ACCREDITED decision without independently verified certificate evidence is refused.
  CHECK (NOT (decision = 'ACCREDITED') OR (certificate_reference IS NOT NULL AND verified_by IS NOT NULL AND verified_at IS NOT NULL)),
  -- The hospital 6th Edition programme is only recordable for >50 sanctioned beds.
  CHECK (NOT (programme = 'HOSPITAL_6E') OR (sanctioned_beds IS NULL OR sanctioned_beds > 50))
);

CREATE INDEX IF NOT EXISTS nabh_assessment_events_facility_idx
  ON health.nabh_assessment_events (facility_id, created_at DESC);

ALTER TABLE health.nabh_assessment_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nabh_assessment_events_isolation ON health.nabh_assessment_events;
CREATE POLICY nabh_assessment_events_isolation ON health.nabh_assessment_events
  USING (NULLIF(current_setting('app.tenant_id', true), '') = tenant_id::text)
  WITH CHECK (NULLIF(current_setting('app.tenant_id', true), '') = tenant_id::text);

CREATE TABLE IF NOT EXISTS health.who_framework_adoptions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid NOT NULL REFERENCES beyu_identity.tenants(tenant_id) ON DELETE CASCADE,
  facility_id         uuid REFERENCES health.facilities(facility_id) ON DELETE CASCADE,  -- NULL = enterprise-wide adoption decision
  who_reference       text NOT NULL,             -- e.g. WHO-GPSAP-2021, WHO-IPC-GAPMF-2024
  adoption_status     text NOT NULL DEFAULT 'NOT_ASSESSED',
  owner_role          text,
  evidence_reference  text,
  decided_by          uuid,
  review_date         date,
  notes               text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, facility_id, who_reference),
  CHECK (adoption_status IN ('NOT_ASSESSED','AWAITING_CLINICAL_REVIEW','ASSESSMENT_IN_PROGRESS','ADOPTED','PARTIALLY_ADOPTED','NOT_ADOPTED')),
  -- A recorded ADOPTION without evidence, a deciding authority and a review date is refused.
  CHECK (adoption_status NOT IN ('ADOPTED','PARTIALLY_ADOPTED') OR (evidence_reference IS NOT NULL AND decided_by IS NOT NULL AND review_date IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS who_framework_adoptions_ref_idx
  ON health.who_framework_adoptions (who_reference);

ALTER TABLE health.who_framework_adoptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS who_framework_adoptions_isolation ON health.who_framework_adoptions;
CREATE POLICY who_framework_adoptions_isolation ON health.who_framework_adoptions
  USING (NULLIF(current_setting('app.tenant_id', true), '') = tenant_id::text)
  WITH CHECK (NULLIF(current_setting('app.tenant_id', true), '') = tenant_id::text);
