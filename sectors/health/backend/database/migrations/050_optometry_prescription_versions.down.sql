-- Rollback for scratch/development only. Never execute against production; signed records must be preserved.
DROP TRIGGER IF EXISTS eye_exam_optometry_relationships ON health.eye_exams;
DROP TRIGGER IF EXISTS optical_prescription_optometry_relationships ON health.ophthalmic_prescriptions;
DROP TRIGGER IF EXISTS optical_dispensing_optometry_relationships ON health.optical_dispensing;
DROP TRIGGER IF EXISTS optical_prescription_signed_guard ON health.ophthalmic_prescriptions;
DROP FUNCTION IF EXISTS health.guard_optometry_relationships();
DROP FUNCTION IF EXISTS health.guard_optical_prescription_signed();
DROP INDEX IF EXISTS health.idx_optical_dispensing_facility;
DROP INDEX IF EXISTS health.idx_ophthalmic_prescription_child;
DROP INDEX IF EXISTS health.idx_ophthalmic_prescriptions_patient;
DROP INDEX IF EXISTS health.idx_ophthalmic_prescriptions_facility;
DROP INDEX IF EXISTS health.idx_eye_exams_tenant_facility;
ALTER TABLE health.optical_dispensing DROP COLUMN IF EXISTS quality_control, DROP COLUMN IF EXISTS measurements, DROP COLUMN IF EXISTS facility_id;
ALTER TABLE health.ophthalmic_prescriptions DROP COLUMN IF EXISTS clinical_data, DROP COLUMN IF EXISTS signature_id, DROP COLUMN IF EXISTS signed_payload, DROP COLUMN IF EXISTS amendment_reason, DROP COLUMN IF EXISTS workflow_status, DROP COLUMN IF EXISTS version, DROP COLUMN IF EXISTS facility_id;
ALTER TABLE health.eye_exams DROP COLUMN IF EXISTS structured_findings, DROP COLUMN IF EXISTS facility_id;
