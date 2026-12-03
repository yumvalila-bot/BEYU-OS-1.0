-- BEYU Health OS — Production federation READER login role (migration 048 UP)
--
-- WHY THIS IS SEPARATE FROM 032
--   032 created the NOLOGIN privilege group `beyu_health_federation_read`.
--   Production needs a LOGIN identity for the root BEYU control plane's
--   `BEYU_HEALTH_DATABASE_URL` connection. The login is deliberately a
--   DIFFERENT identity from the Health migration owner and from the Health
--   runtime role. It inherits only the 032 read-only group; it owns no object,
--   cannot write, cannot bypass RLS and cannot create roles/databases.
--
-- PASSWORD IS NOT IN THIS MIGRATION
--   A migration is source-controlled and checksummed. A credential is not.
--   The role is created LOGIN with a NULL password, so it cannot authenticate
--   until the owner-run provisioning script sets a generated secret:
--     npm run db:provision-health-federation-reader
--   The password is read from BEYU_HEALTH_FEDERATION_READER_PASSWORD, never
--   from Git, command output, a migration, or a log line.
--
-- IDEMPOTENT: re-running converges attributes and membership. It never resets
-- the password (that is the provisioning script's explicit, audited act).

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = 'beyu_health_federation_reader'
  ) THEN
    CREATE ROLE beyu_health_federation_reader NOLOGIN;
  END IF;
END $$;

-- LOGIN makes this the production connection identity. A NULL rolpassword
-- still prevents authentication, so this statement alone opens nothing.
ALTER ROLE beyu_health_federation_reader WITH
  LOGIN
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  INHERIT
  NOREPLICATION
  NOBYPASSRLS
  CONNECTION LIMIT 5;

-- The ONLY privilege source is the 032 read-only group. INHERIT applies that
-- read-only membership automatically to the session; it does not confer any
-- privilege the group itself lacks. The root federation reader therefore has
-- SELECT on exactly the 032 relation set and no write or clinical access.
GRANT beyu_health_federation_read TO beyu_health_federation_reader;

COMMENT ON ROLE beyu_health_federation_reader IS
  'Production LOGIN for root BEYU Health federation reads. NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION INHERIT CONNECTION LIMIT 5. Member of beyu_health_federation_read only. Password set by governed provisioning; migration never contains a credential.';

-- Independent invariants. Fail the migration rather than leave a role that
-- could authenticate with elevated attributes or no password boundary.
DO $$
DECLARE
  r record;
  member_count integer;
BEGIN
  SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication,
         rolbypassrls, rolinherit, rolconnlimit
    INTO r
    FROM pg_roles
   WHERE rolname = 'beyu_health_federation_reader';

  IF r IS NULL THEN
    RAISE EXCEPTION '048: federation reader role was not created';
  END IF;
  IF NOT r.rolcanlogin OR r.rolsuper OR r.rolcreatedb OR r.rolcreaterole
     OR r.rolreplication OR r.rolbypassrls OR NOT r.rolinherit OR r.rolconnlimit <> 5 THEN
    RAISE EXCEPTION '048: federation reader role attributes are not least-privilege';
  END IF;
  SELECT count(*)
    INTO member_count
    FROM pg_auth_members m
    JOIN pg_roles member ON member.oid = m.member
    JOIN pg_roles granted ON granted.oid = m.roleid
   WHERE member.rolname = 'beyu_health_federation_reader'
     AND granted.rolname <> 'beyu_health_federation_read';
  IF member_count <> 0 THEN
    RAISE EXCEPTION '048: federation reader has an unexpected role membership';
  END IF;
END $$;
