-- BEYU Health OS — Federation read column minimization (migration 049 UP)
--
-- Migration 032 granted table-level SELECT on the three identity relations.
-- That is broader than the root federation question requires and includes
-- `beyu_identity.users.password_hash` (and MFA/session material) in the
-- capability set of a credential that lives outside the Health database.
--
-- This migration narrows the SAME 032 group to the exact non-secret columns
-- the production federation reader uses. It changes no role, owns no object,
-- adds no write privilege and leaves RLS enforcement unchanged.
--
-- Idempotent: repeating the REVOKE and the column GRANTs converges to the
-- same least-privilege state. The down migration restores the historical 032
-- table-level grants for rollback only.

REVOKE SELECT ON beyu_identity.users FROM beyu_health_federation_read;
REVOKE SELECT ON beyu_identity.beyu_identity_links FROM beyu_health_federation_read;
REVOKE SELECT ON beyu_identity.tenants FROM beyu_health_federation_read;

-- Canonical link + lifecycle answer. The root reader never needs the
-- credential hash, email, display name or MFA/security columns.
GRANT SELECT (global_user_id, account_status)
  ON beyu_identity.users TO beyu_health_federation_read;

-- The `beyu_user_id` predicate, the canonical id returned, lifecycle and the
-- link timestamp. Party/revocation/source metadata stays outside this grant.
GRANT SELECT (global_user_id, beyu_user_id, status, linked_at)
  ON beyu_identity.beyu_identity_links TO beyu_health_federation_read;

-- Namespace/boundary display facts only. `tenant_matches_boundary()` remains
-- the security-definer boundary authority; no credential or clinical column
-- is exposed.
GRANT SELECT (tenant_id, tenant_code, name, status)
  ON beyu_identity.tenants TO beyu_health_federation_read;

-- Independent invariants: fail the migration rather than leave the broad
-- 032 table grant in place.
DO $$
DECLARE
  bad integer;
BEGIN
  IF has_table_privilege('beyu_health_federation_read', 'beyu_identity.users', 'SELECT') THEN
    RAISE EXCEPTION '049: federation read group still has table-level SELECT on users';
  END IF;
  IF has_table_privilege('beyu_health_federation_read', 'beyu_identity.beyu_identity_links', 'SELECT') THEN
    RAISE EXCEPTION '049: federation read group still has table-level SELECT on identity links';
  END IF;
  IF has_table_privilege('beyu_health_federation_read', 'beyu_identity.tenants', 'SELECT') THEN
    RAISE EXCEPTION '049: federation read group still has table-level SELECT on tenants';
  END IF;
  IF NOT has_column_privilege('beyu_health_federation_read', 'beyu_identity.users', 'global_user_id', 'SELECT')
     OR NOT has_column_privilege('beyu_health_federation_read', 'beyu_identity.users', 'account_status', 'SELECT')
     OR has_column_privilege('beyu_health_federation_read', 'beyu_identity.users', 'password_hash', 'SELECT')
     OR has_column_privilege('beyu_health_federation_read', 'beyu_identity.users', 'mfa_enrolled', 'SELECT') THEN
    RAISE EXCEPTION '049: federation read users column grant is not minimized';
  END IF;
  IF NOT has_column_privilege('beyu_health_federation_read', 'beyu_identity.beyu_identity_links', 'beyu_user_id', 'SELECT')
     OR NOT has_column_privilege('beyu_health_federation_read', 'beyu_identity.beyu_identity_links', 'status', 'SELECT')
     OR has_column_privilege('beyu_health_federation_read', 'beyu_identity.beyu_identity_links', 'beyu_party_id', 'SELECT') THEN
    RAISE EXCEPTION '049: federation read links column grant is not minimized';
  END IF;
  SELECT count(*) INTO bad
    FROM information_schema.role_table_grants
   WHERE grantee = 'beyu_health_federation_read'
     AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER');
  IF bad <> 0 THEN
    RAISE EXCEPTION '049: federation read group holds a write/DDL-class table privilege';
  END IF;
END $$;
