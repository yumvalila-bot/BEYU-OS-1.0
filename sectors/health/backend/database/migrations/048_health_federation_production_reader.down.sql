-- 048 DOWN — revoke the production reader boundary without destroying evidence.
--
-- The role is NOT dropped: dropping a LOGIN that may have been provisioned
-- would hide the operational history and can fail while sessions exist. The
-- reversible, safe state is NOLOGIN with the 032 membership revoked. The
-- independently provisioned password is intentionally left untouched; the
-- rollback/recovery runbook instructs the owner to rotate or remove it in the
-- secret store after the login is disabled.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'beyu_health_federation_reader') THEN
    REVOKE beyu_health_federation_read FROM beyu_health_federation_reader;
    ALTER ROLE beyu_health_federation_reader WITH NOLOGIN CONNECTION LIMIT 0;
    COMMENT ON ROLE beyu_health_federation_reader IS
      'DISABLED by 048 down. Production federation read access is revoked; rotate/remove the provisioned secret under change control.';
  END IF;
END $$;
