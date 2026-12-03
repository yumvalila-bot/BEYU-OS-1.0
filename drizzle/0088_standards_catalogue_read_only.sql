-- ============================================================================
-- 0088_standards_catalogue_read_only.sql
--
-- ADDITIVE. Nothing here modifies an applied migration, drops a control, or
-- widens any grant. 0087 cannot be edited: `scripts/migrate.ts` records a
-- sha256 checksum for every applied migration and throws
-- "Migration checksum drift" if the text changes, so a repair to an applied
-- migration is always a new forward migration. That is why this file exists.
--
-- GAP — A STATUTORY REFERENCE TABLE WAS RUNTIME-MUTABLE.
--
-- `standards_catalogue` holds OFFICIAL METADATA for ISO, NABH and WHO
-- standards. 0087's own header says it is "read-only for the runtime role",
-- and `scripts/runtime-privilege-allowlist.ts` repeated that intent in a
-- comment — but the table was classified in RUNTIME_TABLE_ALLOWLIST, whose
-- category is "readable, mutable tables receive INSERT/UPDATE/DELETE".
-- Verified on a freshly migrated disposable database:
--
--   select grantee, privilege_type from information_schema.role_table_grants
--    where table_name = 'standards_catalogue' and grantee = 'beyu_runtime';
--   -> DELETE, INSERT, SELECT, UPDATE
--
-- and the non-superuser runtime role could read all 28 rows with no RLS
-- policy in force. The consequence is not theoretical: the application runtime
-- could rewrite or destroy the statutory text that compliance decisions are
-- cited against, leaving the audit trail pointing at altered standards.
--
-- THE PRIMARY FIX IS IN THE ALLOWLIST, NOT HERE.
-- `scripts/setup-db-role.ts` reconciles the runtime role by REVOKING every
-- privilege on every public table and re-granting only what
-- `scripts/runtime-privilege-allowlist.ts` permits. A GRANT written in a
-- migration is reverted at the next reconciliation — 0085 documents exactly
-- that failure ("permission denied for table noelia_decision_records" only
-- when the whole suite ran together). `standards_catalogue` is therefore
-- classified in RUNTIME_READ_ONLY_TABLES, which yields SELECT and nothing else.
--
-- WHAT THIS MIGRATION ADDS: the database-side guarantee that survives even if
-- someone later re-adds the table to the mutable list. RLS is enabled and
-- FORCEd with a policy that permits SELECT and refuses every write. Two locks
-- on the same door, because this table is referenced as authority.
--
-- The table has no tenant_id: it is global reference data, identical for every
-- tenant. A tenant predicate would be meaningless here, so the policy is a
-- write-refusal rather than a tenancy filter — the correct disposition for a
-- global catalogue, and the one the family-office register already describes
-- for global/reference tables ("where a tenant policy would be meaningless and
-- a different disposition applies").
-- ============================================================================

-- 1. Enforce the documented read-only intent in the database itself.
ALTER TABLE "standards_catalogue" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE "standards_catalogue" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

-- Drop-then-create so this migration is re-runnable, matching 0085/0087 style.
DROP POLICY IF EXISTS standards_catalogue_read_only ON "standards_catalogue";
--> statement-breakpoint

-- SELECT is unrestricted for anyone holding the table privilege; INSERT,
-- UPDATE and DELETE have no permissive policy at all, so every write is
-- refused by RLS regardless of what table privileges a role holds.
CREATE POLICY standards_catalogue_read_only ON "standards_catalogue"
  FOR SELECT
  USING (true);
--> statement-breakpoint

-- 2. Assert the invariant inside the migration, so a future edit that weakens
--    it fails the migration instead of silently shipping.
DO $$
DECLARE
  rls_enabled boolean;
  rls_forced boolean;
  write_policies integer;
BEGIN
  SELECT c.relrowsecurity, c.relforcerowsecurity
    INTO rls_enabled, rls_forced
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relname = 'standards_catalogue';

  IF rls_enabled IS NOT TRUE THEN
    RAISE EXCEPTION '0088: standards_catalogue must have RLS enabled';
  END IF;
  IF rls_forced IS NOT TRUE THEN
    RAISE EXCEPTION '0088: standards_catalogue must have RLS forced (owners obey it too)';
  END IF;

  -- Any policy that is not SELECT-only would reopen a write path.
  SELECT count(*) INTO write_policies
    FROM pg_policies
   WHERE schemaname = 'public'
     AND tablename = 'standards_catalogue'
     AND cmd <> 'SELECT';

  IF write_policies <> 0 THEN
    RAISE EXCEPTION '0088: standards_catalogue has % non-SELECT policy/policies', write_policies;
  END IF;
END
$$;
--> statement-breakpoint

-- 3. Keep the table readable once the runtime role exists — but never assume it
--    does at migration time.
--
--    A bare `GRANT ... TO beyu_runtime` here fails a from-scratch migration on a
--    clean database with `role "beyu_runtime" does not exist` (SQLSTATE 42704),
--    because the role is provisioned by a LATER workflow step
--    (`scripts/setup-db-role.ts`), not by the migrations. This file shipped that
--    bare GRANT first and the CI "Apply canonical root migrations" step failed
--    exactly there; the local cluster already had the role, which is why the
--    failure could not reproduce locally until it was traced. 0081 guards this
--    the same way, and 0085 documents why a migration must not be the source of
--    runtime privilege at all: `setup-db-role.ts` REVOKEs everything on every
--    public table and re-grants only what the allowlist permits, so a grant
--    written here is reverted at the next reconciliation regardless.
--
--    Guarded, this is harmless and keeps a standalone migration run readable;
--    the authoritative grant remains `scripts/runtime-privilege-allowlist.ts`
--    (RUNTIME_TABLE_ALLOWLIST + RUNTIME_READ_ONLY_TABLES = SELECT only).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'beyu_runtime') THEN
    GRANT SELECT ON TABLE public."standards_catalogue" TO beyu_runtime;
  END IF;
END
$$;
--> statement-breakpoint

-- 4. Prove the RLS guarantee is real rather than decorative.
--
--    This deliberately does NOT assert that beyu_runtime holds no write
--    privilege. On a first migration of an empty database the runtime role may
--    not exist yet, and where it does exist its privileges are owned by
--    `scripts/setup-db-role.ts`, which runs sync after migrations. Asserting on
--    a privilege set this migration does not own would be a release-ordering
--    trap that fails for the wrong reason.
--
--    The invariant that must hold unconditionally is the one this migration
--    creates: RLS refuses every write path, whatever table privileges a role
--    later receives. Because PostgreSQL denies INSERT/UPDATE/DELETE when no
--    permissive policy covers that command, the absence of a non-SELECT policy
--    on a FORCE'd table IS the write refusal — and that is what is asserted.
DO $$
DECLARE
  rls_enabled boolean;
  rls_forced boolean;
  non_select_policies integer;
  write_path_exists boolean := false;
BEGIN
  SELECT c.relrowsecurity, c.relforcerowsecurity
    INTO rls_enabled, rls_forced
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relname = 'standards_catalogue';

  SELECT count(*) INTO non_select_policies
    FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'standards_catalogue' AND cmd <> 'SELECT';

  -- RLS refuses INSERT/UPDATE/DELETE whenever no permissive policy covers that
  -- command, so the absence of a non-SELECT policy IS the write refusal.
  write_path_exists := (non_select_policies > 0);

  IF rls_enabled IS NOT TRUE OR rls_forced IS NOT TRUE OR write_path_exists THEN
    RAISE EXCEPTION
      '0088: standards_catalogue is not write-refused (rls=%, forced=%, non_select_policies=%)',
      rls_enabled, rls_forced, non_select_policies;
  END IF;
END
$$;
--> statement-breakpoint
