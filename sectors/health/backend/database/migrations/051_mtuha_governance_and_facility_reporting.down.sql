-- Scratch/development rollback only; never execute against production reporting evidence.
DROP INDEX IF EXISTS health.idx_dispenses_facility_report;
DROP INDEX IF EXISTS health.idx_encounters_facility_report;
ALTER TABLE health.ambulance_requests DROP COLUMN IF EXISTS facility_id;
ALTER TABLE health.imaging_orders DROP COLUMN IF EXISTS facility_id;
ALTER TABLE health.lab_orders DROP COLUMN IF EXISTS facility_id;
ALTER TABLE health.dispenses DROP COLUMN IF EXISTS facility_id;
ALTER TABLE health.encounters DROP COLUMN IF EXISTS facility_id;
DROP TRIGGER IF EXISTS mtuha_snapshot_guard ON health.mtuha_reports;
DROP FUNCTION IF EXISTS health.guard_mtuha_snapshot();
DROP TABLE IF EXISTS health.mtuha_catalogue;
DROP INDEX IF EXISTS health.idx_mtuha_facility;
DROP INDEX IF EXISTS health.idx_mtuha_report_key;
ALTER TABLE health.mtuha_reports DROP COLUMN IF EXISTS validation, DROP COLUMN IF EXISTS official_mapping_version, DROP COLUMN IF EXISTS submission_mode, DROP COLUMN IF EXISTS amendment_reason, DROP COLUMN IF EXISTS amendment_of, DROP COLUMN IF EXISTS locked_at, DROP COLUMN IF EXISTS locked_by, DROP COLUMN IF EXISTS approved_at, DROP COLUMN IF EXISTS approved_by, DROP COLUMN IF EXISTS reviewed_by, DROP COLUMN IF EXISTS prepared_by, DROP COLUMN IF EXISTS report_key, DROP COLUMN IF EXISTS snapshot_hash, DROP COLUMN IF EXISTS snapshot, DROP COLUMN IF EXISTS workflow_status, DROP COLUMN IF EXISTS jurisdiction, DROP COLUMN IF EXISTS facility_id;
