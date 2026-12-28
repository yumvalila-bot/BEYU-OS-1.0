-- Migration 057: tenant-parent referential integrity, reconciled and generalised.
--
-- Two defects are repaired here.
--
-- 1) COVERAGE. Migrations 029/030 attached health.ensure_tenant_parent_match()
--    once, at that point in history. Every health child table created afterwards
--    (034–053) was born without the trigger: centres, wards, beds, referrals,
--    claims, imaging studies, nursing assignments, telehealth tables, and so on.
--    This migration re-runs the catalog sweep, so any table with a single-column
--    FK into a tenant-scoped health parent (now and in the future) carries the
--    guard.
--
-- 2) SEMANTICS. The trigger function replaced here only inspected columns named
--    `patient_id` and `parent_id`. Migration 030's header claimed it protected
--    invoice_items (invoice_id), payment_allocations (invoice_id), stock_ledger
--    (item_id) and others; it did not. Any child whose parent link uses a
--    different column name was unguarded even with the trigger attached.
--    The function below walks the table's actual foreign keys, so the guarantee
--    no longer depends on how a column happens to be named.
--
-- Both the FK sweep and the trigger attachment are idempotent.
--
-- Rationale for a SECURITY DEFINER function: the parent lookup must see rows of
-- another tenant in order to REJECT them. Reading the parent as the invoking
-- role would be silently filtered by RLS and every reference would "pass".
-- search_path is pinned so the definer context cannot be hijacked.

CREATE OR REPLACE FUNCTION health.ensure_tenant_parent_match()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = health, pg_temp
AS $$
DECLARE
  rec        record;
  v_row      jsonb;
  v_child    uuid;
  v_exists   boolean;
  tbl        text := TG_TABLE_NAME;
BEGIN
  IF TG_OP NOT IN ('INSERT', 'UPDATE') THEN
    RETURN NEW;
  END IF;

  v_row := to_jsonb(NEW);

  -- Every table here is tenant-owned; without a tenant there is nothing to
  -- compare against and the RLS policy is the only applicable control.
  IF NOT jsonb_exists(v_row, 'tenant_id') OR NEW.tenant_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- 1. Generic pass: every single-column uuid FK into a tenant-scoped parent.
  FOR rec IN
    SELECT ca.attname  AS child_col,
           pc.relname  AS parent_table,
           pa.attname  AS parent_col
      FROM pg_constraint con
      JOIN pg_class      cc  ON cc.oid  = con.conrelid
      JOIN pg_class      pc  ON pc.oid  = con.confrelid
      JOIN pg_namespace  pns ON pns.oid = pc.relnamespace
      JOIN pg_attribute  ca  ON ca.attrelid = con.conrelid  AND ca.attnum = con.conkey[1]
      JOIN pg_attribute  pa  ON pa.attrelid = con.confrelid AND pa.attnum = con.confkey[1]
      JOIN pg_type       ct  ON ct.oid = ca.atttypid
      JOIN pg_type       pt  ON pt.oid = pa.atttypid
     WHERE con.contype = 'f'
       AND con.conrelid = TG_RELID
       AND array_length(con.conkey, 1) = 1
       AND ct.typname = 'uuid'
       AND pt.typname = 'uuid'
       AND pns.nspname = 'health'
       AND EXISTS (
         SELECT 1 FROM pg_attribute ta
          WHERE ta.attrelid = con.confrelid
            AND ta.attname  = 'tenant_id'
            AND ta.attnum   > 0
       )
  LOOP
    v_child := (v_row ->> rec.child_col)::uuid;
    CONTINUE WHEN v_child IS NULL;

    EXECUTE format(
      'SELECT EXISTS (SELECT 1 FROM health.%I p WHERE p.%I = $1 AND p.tenant_id = $2)',
      rec.parent_table, rec.parent_col
    ) INTO v_exists USING v_child, NEW.tenant_id;

    IF NOT v_exists THEN
      RAISE EXCEPTION
        'cross-tenant reference on health.%: %.% = % is not owned by tenant %',
        tbl, tbl, rec.child_col, v_child, NEW.tenant_id
        USING ERRCODE = '23514',
              HINT = 'A child row may only reference a parent row of the same tenant.';
    END IF;
  END LOOP;

  -- 2. Legacy pass: tables that carry patient_id/parent_id without an FK
  --    constraint (kept so the guarantee survives even for those columns).
  -- Nested IFs, not `AND`: PL/pgSQL raises "record NEW has no field patient_id"
  -- while evaluating the second operand if the column is absent.
  IF tbl <> 'patients' AND jsonb_exists(v_row, 'patient_id') THEN
    IF NEW.patient_id IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM health.patients p
         WHERE p.patient_id = NEW.patient_id
           AND p.tenant_id  = NEW.tenant_id
      ) INTO v_exists;
      IF NOT v_exists THEN
        RAISE EXCEPTION
          'patient_id does not belong to tenant % on health.%', NEW.tenant_id, tbl
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  IF jsonb_exists(v_row, 'parent_id') THEN
    IF NEW.parent_id IS NOT NULL THEN
      EXECUTE format(
        'SELECT EXISTS (SELECT 1 FROM health.%I p WHERE p.parent_id = $1 AND p.tenant_id = $2)',
        tbl
      ) INTO v_exists USING NEW.parent_id, NEW.tenant_id;
      IF NOT v_exists THEN
        RAISE EXCEPTION
          'parent_id does not belong to tenant % on health.%', NEW.tenant_id, tbl
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Attach the canonical guard to every health child table with a single-column
-- FK into a tenant-scoped health parent. Same sweep as 030, re-run so tables
-- created after 030 are covered.
DO $$
DECLARE
  rec record;
  attached int := 0;
BEGIN
  FOR rec IN
    SELECT DISTINCT cls.relname AS tbl
      FROM pg_constraint con
      JOIN pg_class      cls ON cls.oid = con.conrelid
      JOIN pg_class      fc  ON fc.oid  = con.confrelid
      JOIN pg_namespace  ns  ON ns.oid  = cls.relnamespace
      JOIN pg_namespace  fns ON fns.oid = fc.relnamespace
     WHERE con.contype = 'f'
       AND ns.nspname  = 'health'
       AND fns.nspname = 'health'
       AND cls.relkind = 'r'
       AND EXISTS (
         SELECT 1 FROM pg_attribute pa
          WHERE pa.attrelid = fc.oid
            AND pa.attname  = 'tenant_id'
            AND pa.attnum   > 0
       )
       -- health.patients is the parent master, deliberately exempted by
       -- migration 027: its trigger would compare patient_id to itself on the
       -- very insert that establishes the row. Honour that exclusion.
       AND cls.relname <> 'patients'
     ORDER BY 1
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_tenant_parent ON health.%I', rec.tbl, rec.tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_tenant_parent
         BEFORE INSERT OR UPDATE ON health.%I
         FOR EACH ROW EXECUTE FUNCTION health.ensure_tenant_parent_match()',
      rec.tbl, rec.tbl
    );
    attached := attached + 1;
  END LOOP;
  RAISE NOTICE 'migration 057: tenant-parent guard attached to % health tables', attached;
END $$;
