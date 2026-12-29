-- Migration 057 (down): restore the pre-057 state.
--
-- 1. Every canonical `trg_*_tenant_parent` trigger is dropped. This is required
--    for the historical rollback chain to complete: migration 026's down script
--    drops health.ensure_tenant_parent_match(), and a trigger created by this
--    migration on a table without patient_id/parent_id (beds, invoice_items,
--    wards, ...) is outside 026's sweep, so the function DROP would fail.
--
-- 2. The narrow pre-057 function body is restored, so a schema that keeps the
--    triggers attached (partial rollback, then re-apply 030) behaves as it did
--    at 056: patient_id/parent_id are checked, other FK columns are not.
--
-- OPERATIONAL NOTE: a rollback of this migration alone leaves tables 001–033
-- without the guard. Re-apply `030_add_tenant_fk_integrity_triggers.up.sql`
-- (idempotent) immediately after, or roll forward again.
CREATE OR REPLACE FUNCTION health.ensure_tenant_parent_match()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = health, pg_temp
AS $$
DECLARE
  patient_ok boolean;
  parent_ok  boolean;
  tbl        text := TG_TABLE_NAME;
BEGIN
  IF TG_OP IN ('INSERT','UPDATE') THEN
    IF jsonb_exists(to_jsonb(NEW), 'patient_id') THEN
      IF NEW.patient_id IS NOT NULL THEN
        SELECT EXISTS (
          SELECT 1 FROM health.patients p
           WHERE p.patient_id = NEW.patient_id
             AND p.tenant_id  = NEW.tenant_id
        ) INTO patient_ok;
        IF NOT patient_ok THEN
          RAISE EXCEPTION
            'patient_id does not belong to tenant % on health.%',
            NEW.tenant_id, tbl
            USING ERRCODE = '23514';
        END IF;
      END IF;
    END IF;

    IF jsonb_exists(to_jsonb(NEW), 'parent_id') THEN
      IF NEW.parent_id IS NOT NULL THEN
        EXECUTE format(
          'SELECT EXISTS (SELECT 1 FROM health.%I p WHERE p.parent_id = $1 AND p.tenant_id = $2)',
          tbl
        ) INTO parent_ok USING NEW.parent_id, NEW.tenant_id;
        IF NOT parent_ok THEN
          RAISE EXCEPTION
            'parent_id does not belong to tenant % on health.%',
            NEW.tenant_id, tbl
            USING ERRCODE = '23514';
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Drop the canonical guard from every health table (see the note above).
DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN
    SELECT c.relname AS tbl
      FROM pg_trigger t
      JOIN pg_class c     ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'health'
       AND t.tgname  = 'trg_' || c.relname || '_tenant_parent'
       AND NOT t.tgisinternal
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_tenant_parent ON health.%I', rec.tbl, rec.tbl);
  END LOOP;
END $$;
