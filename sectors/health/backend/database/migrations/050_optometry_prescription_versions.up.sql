-- BEYU Health OS 2.0 — extend existing optometry, prescription and dispensing records.
-- No existing column or workflow status is replaced. No production execution is implied.
ALTER TABLE health.eye_exams
  ADD COLUMN IF NOT EXISTS facility_id uuid REFERENCES health.facilities(facility_id),
  ADD COLUMN IF NOT EXISTS structured_findings jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS idx_eye_exams_tenant_facility ON health.eye_exams(tenant_id, facility_id, exam_date DESC);

ALTER TABLE health.ophthalmic_prescriptions
  ADD COLUMN IF NOT EXISTS facility_id uuid REFERENCES health.facilities(facility_id),
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS workflow_status text NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS amendment_reason text,
  ADD COLUMN IF NOT EXISTS signed_payload jsonb,
  ADD COLUMN IF NOT EXISTS signature_id uuid REFERENCES health.signatures(signature_id),
  ADD COLUMN IF NOT EXISTS clinical_data jsonb NOT NULL DEFAULT '{}'::jsonb;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ophthalmic_prescriptions_version_positive' AND conrelid='health.ophthalmic_prescriptions'::regclass) THEN
    ALTER TABLE health.ophthalmic_prescriptions ADD CONSTRAINT ophthalmic_prescriptions_version_positive CHECK (version > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ophthalmic_prescriptions_workflow' AND conrelid='health.ophthalmic_prescriptions'::regclass) THEN
    ALTER TABLE health.ophthalmic_prescriptions ADD CONSTRAINT ophthalmic_prescriptions_workflow CHECK (workflow_status IN ('draft','reviewed','signed','issued','expired','superseded','cancelled','amended'));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_ophthalmic_prescriptions_patient ON health.ophthalmic_prescriptions(tenant_id,patient_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ophthalmic_prescriptions_facility ON health.ophthalmic_prescriptions(tenant_id,facility_id,workflow_status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ophthalmic_prescription_child ON health.ophthalmic_prescriptions(tenant_id,amendment_of) WHERE amendment_of IS NOT NULL;

ALTER TABLE health.optical_dispensing
  ADD COLUMN IF NOT EXISTS facility_id uuid REFERENCES health.facilities(facility_id),
  ADD COLUMN IF NOT EXISTS measurements jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS quality_control jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS idx_optical_dispensing_facility ON health.optical_dispensing(tenant_id,facility_id,dispensed_at DESC);

-- Signed clinical data cannot be overwritten, including from a direct SQL writer.
CREATE OR REPLACE FUNCTION health.guard_optical_prescription_signed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.signed_payload IS NOT NULL AND (
    NEW.patient_id IS DISTINCT FROM OLD.patient_id OR NEW.encounter_id IS DISTINCT FROM OLD.encounter_id OR
    NEW.eye_exam_id IS DISTINCT FROM OLD.eye_exam_id OR NEW.prescription_type IS DISTINCT FROM OLD.prescription_type OR
    NEW.rx_od_sph IS DISTINCT FROM OLD.rx_od_sph OR NEW.rx_od_cyl IS DISTINCT FROM OLD.rx_od_cyl OR NEW.rx_od_axis IS DISTINCT FROM OLD.rx_od_axis OR
    NEW.rx_od_add IS DISTINCT FROM OLD.rx_od_add OR NEW.rx_od_prism IS DISTINCT FROM OLD.rx_od_prism OR
    NEW.rx_os_sph IS DISTINCT FROM OLD.rx_os_sph OR NEW.rx_os_cyl IS DISTINCT FROM OLD.rx_os_cyl OR NEW.rx_os_axis IS DISTINCT FROM OLD.rx_os_axis OR
    NEW.rx_os_add IS DISTINCT FROM OLD.rx_os_add OR NEW.rx_os_prism IS DISTINCT FROM OLD.rx_os_prism OR NEW.rx_ou_add IS DISTINCT FROM OLD.rx_ou_add OR
    NEW.contact_lens_od IS DISTINCT FROM OLD.contact_lens_od OR NEW.contact_lens_os IS DISTINCT FROM OLD.contact_lens_os OR
    NEW.lens_material IS DISTINCT FROM OLD.lens_material OR NEW.lens_type IS DISTINCT FROM OLD.lens_type OR NEW.frame_type IS DISTINCT FROM OLD.frame_type OR
    NEW.medication_id IS DISTINCT FROM OLD.medication_id OR NEW.diagnosis IS DISTINCT FROM OLD.diagnosis OR
    NEW.special_instructions IS DISTINCT FROM OLD.special_instructions OR NEW.clinical_data IS DISTINCT FROM OLD.clinical_data OR
    NEW.signed_payload IS DISTINCT FROM OLD.signed_payload OR NEW.signature_id IS DISTINCT FROM OLD.signature_id OR
    NEW.version IS DISTINCT FROM OLD.version OR NEW.amendment_of IS DISTINCT FROM OLD.amendment_of OR NEW.amendment_reason IS DISTINCT FROM OLD.amendment_reason
  ) THEN RAISE EXCEPTION 'Signed optical prescription is immutable; create an amendment' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS optical_prescription_signed_guard ON health.ophthalmic_prescriptions;
CREATE TRIGGER optical_prescription_signed_guard BEFORE UPDATE ON health.ophthalmic_prescriptions
FOR EACH ROW EXECUTE FUNCTION health.guard_optical_prescription_signed();

-- Tenant-safe patient/encounter/facility relationship checks for both new and legacy rows.
CREATE OR REPLACE FUNCTION health.guard_optometry_relationships() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner uuid; linked_facility uuid; linked_patient uuid; BEGIN
  IF NEW.patient_id IS NOT NULL THEN
    SELECT tenant_id INTO owner FROM health.patients WHERE patient_id=NEW.patient_id;
    IF owner IS NULL OR owner<>NEW.tenant_id THEN RAISE EXCEPTION 'Optometry patient tenant mismatch' USING ERRCODE='23514'; END IF;
  END IF;
  IF NEW.facility_id IS NOT NULL THEN
    SELECT tenant_id INTO owner FROM health.facilities WHERE facility_id=NEW.facility_id;
    IF owner IS NULL OR owner<>NEW.tenant_id THEN RAISE EXCEPTION 'Optometry facility tenant mismatch' USING ERRCODE='23514'; END IF;
  END IF;
  IF TG_TABLE_NAME IN ('eye_exams','ophthalmic_prescriptions') THEN
    IF to_jsonb(NEW)->>'encounter_id' IS NOT NULL THEN
      SELECT tenant_id,facility_id INTO owner,linked_facility FROM health.encounters WHERE encounter_id=(to_jsonb(NEW)->>'encounter_id')::uuid AND patient_id=NEW.patient_id;
      IF owner IS NULL OR owner<>NEW.tenant_id THEN RAISE EXCEPTION 'Optometry encounter tenant/patient mismatch' USING ERRCODE='23514'; END IF;
      IF NEW.facility_id IS NOT NULL AND linked_facility IS NOT NULL AND linked_facility<>NEW.facility_id THEN RAISE EXCEPTION 'Optometry encounter facility mismatch' USING ERRCODE='23514'; END IF;
    END IF;
  END IF;
  IF TG_TABLE_NAME='ophthalmic_prescriptions' AND to_jsonb(NEW)->>'eye_exam_id' IS NOT NULL THEN
    SELECT tenant_id,patient_id,facility_id INTO owner,linked_patient,linked_facility FROM health.eye_exams WHERE exam_id=(to_jsonb(NEW)->>'eye_exam_id')::uuid;
    IF owner IS NULL OR owner<>NEW.tenant_id OR linked_patient<>NEW.patient_id THEN RAISE EXCEPTION 'Optometry exam tenant/patient mismatch' USING ERRCODE='23514'; END IF;
    IF NEW.facility_id IS NOT NULL AND linked_facility IS NOT NULL AND linked_facility<>NEW.facility_id THEN RAISE EXCEPTION 'Optometry exam facility mismatch' USING ERRCODE='23514'; END IF;
  END IF;
  IF TG_TABLE_NAME='optical_dispensing' THEN
    SELECT tenant_id,patient_id,facility_id INTO owner,linked_patient,linked_facility FROM health.ophthalmic_prescriptions WHERE prescription_id=NEW.prescription_id;
    IF owner IS NULL OR owner<>NEW.tenant_id OR linked_patient<>NEW.patient_id THEN RAISE EXCEPTION 'Optical dispensing prescription tenant/patient mismatch' USING ERRCODE='23514'; END IF;
    IF NEW.facility_id IS NOT NULL AND linked_facility IS NOT NULL AND linked_facility<>NEW.facility_id THEN RAISE EXCEPTION 'Optical dispensing prescription facility mismatch' USING ERRCODE='23514'; END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS eye_exam_optometry_relationships ON health.eye_exams;
CREATE TRIGGER eye_exam_optometry_relationships BEFORE INSERT OR UPDATE ON health.eye_exams
FOR EACH ROW EXECUTE FUNCTION health.guard_optometry_relationships();
DROP TRIGGER IF EXISTS optical_prescription_optometry_relationships ON health.ophthalmic_prescriptions;
CREATE TRIGGER optical_prescription_optometry_relationships BEFORE INSERT OR UPDATE ON health.ophthalmic_prescriptions
FOR EACH ROW EXECUTE FUNCTION health.guard_optometry_relationships();
DROP TRIGGER IF EXISTS optical_dispensing_optometry_relationships ON health.optical_dispensing;
CREATE TRIGGER optical_dispensing_optometry_relationships BEFORE INSERT OR UPDATE ON health.optical_dispensing
FOR EACH ROW EXECUTE FUNCTION health.guard_optometry_relationships();
