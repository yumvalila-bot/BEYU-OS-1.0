-- Scratch/development rollback only; never remove production clinical evidence.
DROP INDEX IF EXISTS health.idx_optical_dispensing_patient;
DROP INDEX IF EXISTS health.idx_optical_dispensing_idempotency;
ALTER TABLE health.optical_devices DROP CONSTRAINT IF EXISTS optical_devices_quantity_nonnegative;
ALTER TABLE health.optical_dispensing DROP CONSTRAINT IF EXISTS optical_dispensing_quantity_positive;
ALTER TABLE health.optical_dispensing DROP COLUMN IF EXISTS idempotency_key, DROP COLUMN IF EXISTS quantity;
