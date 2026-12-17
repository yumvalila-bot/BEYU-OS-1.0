-- ============================================================================
-- 0107_workforce_credentials_entity_aware_rls.sql
--
-- ADDITIVE. Nothing here modifies an applied migration, drops a control, or
-- widens any grant. 0105 cannot be edited: `scripts/migrate.ts` records a
-- sha256 checksum for every applied migration and throws on checksum drift,
-- so a repair to an applied migration is always a new forward migration.
-- That is why this file exists.
--
-- GAP — THE 0105 RLS BACKSTOP WAS NARROWER THAN THE APPLICATION ITSELF.
--
-- The HCM employee master is SHARED: employee rows are held at the
-- enterprise/group tenant (employees.tenant_id = TEN_BEYU_GROUP) while the
-- EMPLOYING legal entity lives in a sector/country tenant. The application
-- therefore authorizes an employee when the EMPLOYING LEGAL ENTITY's tenant
-- is in the principal's scope (src/lib/hcm.ts listWorkforce filters on
-- legal_entities.tenant_id), NOT on employees.tenant_id. Migration 0018
-- (C-02 remediation) rewrote the employees policy entity-aware for exactly
-- this reason — the previous tenant-only policy hid rows the application
-- legitimately authorizes.
--
-- Migration 0105 created workforce_credentials / workforce_competencies /
-- workforce_cpd_records with plain tenant_id-only policies, re-introducing
-- the same mismatch for the professional-credential register:
--
--   * the register stamps rows with the RECORDING principal's tenant
--     (hcm-credentials.ts registerWorkforceCredential), which for a group
--     HCM director is the shared-master tenant, NOT the employee's entity
--     tenant;
--   * the application reads/writes by employeeId-in-entity-scope — a wider,
--     legitimate reach;
--   * so under the non-superuser RUNTIME role (FORCE RLS), a sector operator
--     authorized by the application to see BEYU-EMP-00006's credential
--     register would receive zero rows at the database backstop — the DB
--     refusing what the application granted, a defense-in-depth INVERTED
--     relative to 0018. The privileged test role would show the rows, so
--     the divergence would be silent in CI and visible only in production.
--
-- THE FIX (mirrors 0018 verbatim in structure). Each of the three policies
-- is recreated so a row is visible iff:
--
--   1. its tenant_id is in scope (recording tenant), OR
--   2. its legal_entity_id (credentials only) references an in-scope legal
--      entity, OR
--   3. its employee is visible under the (already entity-aware, 0018)
--      employees RLS policy — i.e. the employing legal entity's tenant is
--      in scope; the subquery runs under the caller's own RLS, so it can
--      never widen beyond what that caller may already see, OR
--   4. beyu_global_scope() (canonical unscoped enterprise grants).
--
-- This is NOT a weakening. No row becomes visible that the application would
-- not itself authorize — the application already reaches these rows by
-- employee-in-entity-scope (see src/lib/hcm-credentials.ts scopedEmployeeIds
-- and verifyWorkforceCredential). It stops the database hiding rows the
-- application legitimately authorizes, exactly the 0018 direction. It grants
-- no write path: WITH CHECK matches USING one-for-one, and no table
-- privileges change (setup-db-role.ts owns those).
--
-- employees is referenced by workforce_credentials (employee FK) but the
-- employees policy does not reference any workforce_* table, and the
-- legal_entities policy references neither, so policy composition here is
-- recursion-free.
--
-- BREAKPOINT DISCIPLINE: every statement is followed by exactly one
-- statement-breakpoint marker and nothing else; the marker never appears
-- inside a comment.
-- ============================================================================

-- 1. workforce_credentials — entity-aware, like employees (0018).
DROP POLICY IF EXISTS workforce_credentials_tenant_isolation ON "workforce_credentials";--> statement-breakpoint
CREATE POLICY workforce_credentials_tenant_isolation ON "workforce_credentials"
  USING (
    "tenant_id" = ANY(beyu_tenant_ids())
    OR "legal_entity_id" IN (SELECT id FROM legal_entities WHERE tenant_id = ANY(beyu_tenant_ids()))
    OR "employee_id" IN (SELECT id FROM employees)
    OR beyu_global_scope()
  )
  WITH CHECK (
    "tenant_id" = ANY(beyu_tenant_ids())
    OR "legal_entity_id" IN (SELECT id FROM legal_entities WHERE tenant_id = ANY(beyu_tenant_ids()))
    OR "employee_id" IN (SELECT id FROM employees)
    OR beyu_global_scope()
  );--> statement-breakpoint

-- 2. workforce_competencies — entity-aware via the employee's visibility.
DROP POLICY IF EXISTS workforce_competencies_tenant_isolation ON "workforce_competencies";--> statement-breakpoint
CREATE POLICY workforce_competencies_tenant_isolation ON "workforce_competencies"
  USING (
    "tenant_id" = ANY(beyu_tenant_ids())
    OR "employee_id" IN (SELECT id FROM employees)
    OR beyu_global_scope()
  )
  WITH CHECK (
    "tenant_id" = ANY(beyu_tenant_ids())
    OR "employee_id" IN (SELECT id FROM employees)
    OR beyu_global_scope()
  );--> statement-breakpoint

-- 3. workforce_cpd_records — entity-aware via the employee's visibility.
DROP POLICY IF EXISTS workforce_cpd_records_tenant_isolation ON "workforce_cpd_records";--> statement-breakpoint
CREATE POLICY workforce_cpd_records_tenant_isolation ON "workforce_cpd_records"
  USING (
    "tenant_id" = ANY(beyu_tenant_ids())
    OR "employee_id" IN (SELECT id FROM employees)
    OR beyu_global_scope()
  )
  WITH CHECK (
    "tenant_id" = ANY(beyu_tenant_ids())
    OR "employee_id" IN (SELECT id FROM employees)
    OR beyu_global_scope()
  );--> statement-breakpoint

-- 4. Assert the postcondition, so a future weakening fails the migration
--    instead of silently shipping: all three tables must have exactly one
--    policy, RLS enabled and FORCEd, and each policy must retain the
--    employee-reach arm (the entity-awareness this migration exists to add).
DO $$
DECLARE
  t text;
  forced boolean;
  enabled boolean;
  policies integer;
  entity_aware integer;
BEGIN
  FOREACH t IN ARRAY ARRAY['workforce_credentials', 'workforce_competencies', 'workforce_cpd_records'] LOOP
    SELECT c.relrowsecurity, c.relforcerowsecurity INTO enabled, forced
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relname = t;
    IF enabled IS NOT TRUE OR forced IS NOT TRUE THEN
      RAISE EXCEPTION '0107: % must keep RLS enabled and FORCEd', t;
    END IF;
    SELECT count(*) INTO policies FROM pg_policies
     WHERE schemaname = 'public' AND tablename = t;
    IF policies <> 1 THEN
      RAISE EXCEPTION '0107: % must have exactly one policy, found %', t, policies;
    END IF;
    SELECT count(*) INTO entity_aware FROM pg_policies
     WHERE schemaname = 'public' AND tablename = t
       AND qual LIKE '%employee_id%' AND with_check LIKE '%employee_id%';
    IF entity_aware <> 1 THEN
      RAISE EXCEPTION '0107: % policy is not entity-aware (employee-reach arm missing)', t;
    END IF;
  END LOOP;
END
$$;
--> statement-breakpoint
