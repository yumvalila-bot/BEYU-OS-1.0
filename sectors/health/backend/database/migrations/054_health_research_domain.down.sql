-- Migration 054 DOWN — clinical research domain.
-- Reverses 054_health_research_domain.up.sql. Child objects drop first so the
-- FK graph unwinds without CASCADE surprises. No other domain is touched.
BEGIN;

DROP TABLE IF EXISTS health.research_dataset_grants;
DROP TABLE IF EXISTS health.research_datasets;
DROP TABLE IF EXISTS health.research_protocol_deviations;
DROP TABLE IF EXISTS health.research_adverse_events;
DROP TABLE IF EXISTS health.research_visits;
DROP TABLE IF EXISTS health.research_participants;
DROP TABLE IF EXISTS health.research_protocol_amendments;
DROP TABLE IF EXISTS health.research_ethics_submissions;
DROP TABLE IF EXISTS health.research_protocols;

COMMIT;
