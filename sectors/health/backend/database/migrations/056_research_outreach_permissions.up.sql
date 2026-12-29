-- Migration 056 — Permission catalogue for the clinical-research and
-- community-outreach domains (WAVE 9 / WAVE 10).
--
-- WHY THIS EXISTS
--   Migrations 054/055 create schemas; a schema nobody may use is not a
--   capability. Every route in the two new modules is guarded by
--   @RequirePermission, and `beyu_identity.role_permissions.permission_id` is a
--   foreign key onto `beyu_identity.permissions` — so a permission the
--   catalogue has never heard of cannot even be granted. This migration is the
--   database mirror of the canonical server catalogue in
--   `src/common/security/permissions.ts`. permission-catalogue-parity.spec.ts
--   FAILS if either side drifts, in either direction.
--
-- LEAST PRIVILEGE, DELIBERATELY
--   * `researcher` collects and enrols; it cannot approve ethics and cannot
--     release a dataset. Whoever gathers the data is not whoever authorises its
--     use — that separation is the point of an ethics committee.
--   * `research-ethics-admin` records committee decisions and releases datasets
--     but holds NO `research:write`/`research:enroll`: an ethics administrator
--     does not enrol participants.
--   * `outreach-coordinator` runs programmes but holds NO `outreach:approve`:
--     the person who proposed a programme does not approve it.
--   * `trustee`, `board`, `patient`, `finance` and `hr-director` gain nothing
--     here. Research participation is not a governance read, and outreach
--     finance stays with Finance OS.
--   * No role gains a permission that would let software (or NOELIA) grant
--     ethical approval: the ethics decision columns are written by a human
--     holding `research:ethics`, and cite an external committee reference.
--
-- Idempotent: every insert is ON CONFLICT DO NOTHING.

BEGIN;

-- ── roles ───────────────────────────────────────────────────────────────────
INSERT INTO beyu_identity.roles (role_id, label, cadre)
VALUES
  ('researcher', 'Researcher / Principal Investigator', 'Research'),
  ('research-ethics-admin', 'Research Ethics Administrator', 'Governance'),
  ('outreach-coordinator', 'Community Outreach Coordinator', 'Operations')
ON CONFLICT (role_id) DO NOTHING;

-- ── permission catalogue ────────────────────────────────────────────────────
INSERT INTO beyu_identity.permissions (permission_id) VALUES
  ('research:read'),
  ('research:write'),
  ('research:ethics'),
  ('research:enroll'),
  ('research:ae_report'),
  ('research:deviation'),
  ('research:data_release'),
  ('outreach:read'),
  ('outreach:write'),
  ('outreach:approve'),
  ('outreach:screen'),
  ('outreach:sync')
ON CONFLICT DO NOTHING;

-- ── grants ──────────────────────────────────────────────────────────────────
-- Researcher: protocol authoring, screening/enrolment, safety reporting.
INSERT INTO beyu_identity.role_permissions (role_id, permission_id)
SELECT 'researcher', p.permission_id FROM (VALUES
  ('research:read'),
  ('research:write'),
  ('research:enroll'),
  ('research:ae_report'),
  ('research:deviation')
) AS p(permission_id)
ON CONFLICT DO NOTHING;

-- Ethics administrator: records the committee's decision, releases datasets.
-- Deliberately WITHOUT research:write / research:enroll.
INSERT INTO beyu_identity.role_permissions (role_id, permission_id)
SELECT 'research-ethics-admin', p.permission_id FROM (VALUES
  ('research:read'),
  ('research:ethics'),
  ('research:data_release')
) AS p(permission_id)
ON CONFLICT DO NOTHING;

-- Outreach coordinator: proposes programmes, runs sessions, records screenings,
-- uploads deferred field data. Deliberately WITHOUT outreach:approve.
INSERT INTO beyu_identity.role_permissions (role_id, permission_id)
SELECT 'outreach-coordinator', p.permission_id FROM (VALUES
  ('outreach:read'),
  ('outreach:write'),
  ('outreach:screen'),
  ('outreach:sync')
) AS p(permission_id)
ON CONFLICT DO NOTHING;

-- Hospital administrator: approves outreach programmes, reads both domains for
-- oversight. No enrolment, no ethics decisions, no dataset release.
INSERT INTO beyu_identity.role_permissions (role_id, permission_id)
SELECT 'admin', p.permission_id FROM (VALUES
  ('outreach:read'),
  ('outreach:approve'),
  ('research:read')
) AS p(permission_id)
ON CONFLICT DO NOTHING;

-- Chief Medical Officer: clinical oversight read of both domains.
INSERT INTO beyu_identity.role_permissions (role_id, permission_id)
SELECT 'cmo', p.permission_id FROM (VALUES
  ('research:read'),
  ('outreach:read')
) AS p(permission_id)
ON CONFLICT DO NOTHING;

COMMIT;
