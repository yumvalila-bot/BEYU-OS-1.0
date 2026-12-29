-- Governed reporting snapshots and an unseeded national catalogue. No official identifiers are invented.
ALTER TABLE health.mtuha_reports
  ADD COLUMN IF NOT EXISTS facility_id uuid REFERENCES health.facilities(facility_id),
  ADD COLUMN IF NOT EXISTS jurisdiction text NOT NULL DEFAULT 'UNSPECIFIED',
  ADD COLUMN IF NOT EXISTS workflow_status text NOT NULL DEFAULT 'generated',
  ADD COLUMN IF NOT EXISTS snapshot jsonb,
  ADD COLUMN IF NOT EXISTS snapshot_hash text,
  ADD COLUMN IF NOT EXISTS report_key text,
  ADD COLUMN IF NOT EXISTS prepared_by uuid REFERENCES beyu_identity.users(global_user_id),
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES beyu_identity.users(global_user_id),
  ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES beyu_identity.users(global_user_id),
  ADD COLUMN IF NOT EXISTS approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS locked_by uuid REFERENCES beyu_identity.users(global_user_id),
  ADD COLUMN IF NOT EXISTS locked_at timestamptz,
  ADD COLUMN IF NOT EXISTS amendment_of uuid REFERENCES health.mtuha_reports(report_id),
  ADD COLUMN IF NOT EXISTS amendment_reason text,
  ADD COLUMN IF NOT EXISTS submission_mode text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS official_mapping_version text,
  ADD COLUMN IF NOT EXISTS validation jsonb NOT NULL DEFAULT '[]'::jsonb;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='mtuha_jurisdiction_valid' AND conrelid='health.mtuha_reports'::regclass) THEN
    ALTER TABLE health.mtuha_reports ADD CONSTRAINT mtuha_jurisdiction_valid CHECK (jurisdiction IN ('MAINLAND_TZ','ZANZIBAR','UNSPECIFIED'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='mtuha_workflow_valid' AND conrelid='health.mtuha_reports'::regclass) THEN
    ALTER TABLE health.mtuha_reports ADD CONSTRAINT mtuha_workflow_valid CHECK (workflow_status IN ('draft','generated','validated','under_review','approved','locked','exported','submitted','acknowledged','amended'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='mtuha_submission_mode_valid' AND conrelid='health.mtuha_reports'::regclass) THEN
    ALTER TABLE health.mtuha_reports ADD CONSTRAINT mtuha_submission_mode_valid CHECK (submission_mode IN ('none','manual_recorded','api_authorized'));
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS idx_mtuha_report_key ON health.mtuha_reports(tenant_id,report_key) WHERE report_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_mtuha_facility ON health.mtuha_reports(tenant_id,facility_id,period_start,period_end);

CREATE TABLE IF NOT EXISTS health.mtuha_catalogue (
  catalogue_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES beyu_identity.tenants(tenant_id) ON DELETE CASCADE,
  jurisdiction text NOT NULL CHECK (jurisdiction IN ('MAINLAND_TZ','ZANZIBAR','UNSPECIFIED')),
  scope text NOT NULL CHECK (scope IN ('NATIONAL','INTERNAL_BEYU')),
  form_identifier text NOT NULL,
  form_title text NOT NULL,
  source_document text,
  source_url text,
  publication_version text,
  publication_date date,
  effective_date date,
  facility_level text,
  service text,
  reporting_frequency text,
  reporting_period text,
  reporting_deadline text,
  data_elements jsonb NOT NULL DEFAULT '[]'::jsonb,
  indicators jsonb NOT NULL DEFAULT '[]'::jsonb,
  validation_rules jsonb NOT NULL DEFAULT '[]'::jsonb,
  submission_requirements jsonb NOT NULL DEFAULT '{}'::jsonb,
  dhis2_mappings jsonb NOT NULL DEFAULT '{}'::jsonb,
  superseded_by uuid REFERENCES health.mtuha_catalogue(catalogue_id),
  verification_status text NOT NULL DEFAULT 'UNVERIFIED' CHECK (verification_status IN ('UNVERIFIED','VERIFIED','SUPERSEDED')),
  verified_at timestamptz,
  verified_by uuid REFERENCES beyu_identity.users(global_user_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,jurisdiction,scope,form_identifier,publication_version)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_mtuha_catalogue_identity ON health.mtuha_catalogue(tenant_id,jurisdiction,scope,form_identifier,COALESCE(publication_version,''));
ALTER TABLE health.mtuha_catalogue ENABLE ROW LEVEL SECURITY;
ALTER TABLE health.mtuha_catalogue FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS health_mtuha_catalogue_isolation ON health.mtuha_catalogue;
CREATE POLICY health_mtuha_catalogue_isolation ON health.mtuha_catalogue
  USING (current_setting('app.tenant_id', true)=tenant_id::text AND beyu_identity.tenant_matches_boundary(tenant_id))
  WITH CHECK (current_setting('app.tenant_id', true)=tenant_id::text AND beyu_identity.tenant_matches_boundary(tenant_id));

CREATE OR REPLACE FUNCTION health.guard_mtuha_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.snapshot_hash IS NOT NULL AND (NEW.snapshot IS DISTINCT FROM OLD.snapshot OR NEW.snapshot_hash IS DISTINCT FROM OLD.snapshot_hash OR NEW.period_start IS DISTINCT FROM OLD.period_start OR NEW.period_end IS DISTINCT FROM OLD.period_end OR NEW.facility_id IS DISTINCT FROM OLD.facility_id OR NEW.jurisdiction IS DISTINCT FROM OLD.jurisdiction) THEN
    RAISE EXCEPTION 'Approved MTUHA snapshot is immutable; create an amendment' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS mtuha_snapshot_guard ON health.mtuha_reports;
CREATE TRIGGER mtuha_snapshot_guard BEFORE UPDATE ON health.mtuha_reports
FOR EACH ROW EXECUTE FUNCTION health.guard_mtuha_snapshot();

-- Facility attribution is optional for historical records, but never inferred from tenant for a facility report.
ALTER TABLE health.encounters ADD COLUMN IF NOT EXISTS facility_id uuid REFERENCES health.facilities(facility_id);
ALTER TABLE health.dispenses ADD COLUMN IF NOT EXISTS facility_id uuid REFERENCES health.facilities(facility_id);
ALTER TABLE health.lab_orders ADD COLUMN IF NOT EXISTS facility_id uuid REFERENCES health.facilities(facility_id);
ALTER TABLE health.imaging_orders ADD COLUMN IF NOT EXISTS facility_id uuid REFERENCES health.facilities(facility_id);
ALTER TABLE health.ambulance_requests ADD COLUMN IF NOT EXISTS facility_id uuid REFERENCES health.facilities(facility_id);
CREATE INDEX IF NOT EXISTS idx_encounters_facility_report ON health.encounters(tenant_id,facility_id,started_at);
CREATE INDEX IF NOT EXISTS idx_dispenses_facility_report ON health.dispenses(tenant_id,facility_id,dispensed_at);
