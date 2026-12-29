-- Migration 056 DOWN — permission catalogue for research & outreach.
-- Grants go first (FK), then the permission rows, then the roles. Roles are
-- removed only if nothing else references them.
BEGIN;

DELETE FROM beyu_identity.role_permissions WHERE permission_id IN (
  'research:read','research:write','research:ethics','research:enroll',
  'research:ae_report','research:deviation','research:data_release',
  'outreach:read','outreach:write','outreach:approve','outreach:screen','outreach:sync'
);

DELETE FROM beyu_identity.permissions WHERE permission_id IN (
  'research:read','research:write','research:ethics','research:enroll',
  'research:ae_report','research:deviation','research:data_release',
  'outreach:read','outreach:write','outreach:approve','outreach:screen','outreach:sync'
);

DELETE FROM beyu_identity.roles
 WHERE role_id IN ('researcher','research-ethics-admin','outreach-coordinator')
   AND NOT EXISTS (
     SELECT 1 FROM beyu_identity.role_permissions rp WHERE rp.role_id = beyu_identity.roles.role_id
   );

COMMIT;
