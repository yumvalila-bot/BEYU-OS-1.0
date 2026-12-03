-- 049 DOWN — restore the historical 032 table-level SELECT grants.
--
-- This is the rollback state, not the desired steady state. Re-apply 049 after
-- any rollback. No role or data is dropped.

REVOKE SELECT (global_user_id, account_status)
  ON beyu_identity.users FROM beyu_health_federation_read;
REVOKE SELECT (global_user_id, beyu_user_id, status, linked_at)
  ON beyu_identity.beyu_identity_links FROM beyu_health_federation_read;
REVOKE SELECT (tenant_id, tenant_code, name, status)
  ON beyu_identity.tenants FROM beyu_health_federation_read;

GRANT SELECT ON beyu_identity.users TO beyu_health_federation_read;
GRANT SELECT ON beyu_identity.beyu_identity_links TO beyu_health_federation_read;
GRANT SELECT ON beyu_identity.tenants TO beyu_health_federation_read;
