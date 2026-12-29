-- Migration 055 DOWN — community outreach domain.
BEGIN;

DROP TABLE IF EXISTS health.outreach_screenings;
DROP TABLE IF EXISTS health.outreach_sessions;
DROP TABLE IF EXISTS health.outreach_sites;
DROP TABLE IF EXISTS health.outreach_programmes;

COMMIT;
