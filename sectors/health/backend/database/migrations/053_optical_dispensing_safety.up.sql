-- Optical dispensing operational stock and retry safety. No financial posting or external device verification.
ALTER TABLE health.optical_dispensing
  ADD COLUMN IF NOT EXISTS quantity integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS idempotency_key text;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='optical_dispensing_quantity_positive' AND conrelid='health.optical_dispensing'::regclass) THEN
    ALTER TABLE health.optical_dispensing ADD CONSTRAINT optical_dispensing_quantity_positive CHECK (quantity > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='optical_devices_quantity_nonnegative' AND conrelid='health.optical_devices'::regclass) THEN
    ALTER TABLE health.optical_devices ADD CONSTRAINT optical_devices_quantity_nonnegative CHECK (quantity_on_hand >= 0) NOT VALID;
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS idx_optical_dispensing_idempotency ON health.optical_dispensing(tenant_id,idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_optical_dispensing_patient ON health.optical_dispensing(tenant_id,patient_id,dispensed_at DESC);
