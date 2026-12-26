-- Scratch/development rollback only.
DROP TRIGGER IF EXISTS facility_membership_guard ON health.facility_memberships;
DROP FUNCTION IF EXISTS health.guard_facility_membership();
DROP TABLE IF EXISTS health.facility_memberships;
