-- Facility-scoped access is explicit, tenant-bound and never inferred from a request header.
CREATE TABLE IF NOT EXISTS health.facility_memberships (
  membership_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES beyu_identity.tenants(tenant_id) ON DELETE CASCADE,
  facility_id uuid NOT NULL REFERENCES health.facilities(facility_id) ON DELETE CASCADE,
  global_user_id uuid NOT NULL REFERENCES beyu_identity.users(global_user_id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','revoked')),
  created_by uuid REFERENCES beyu_identity.users(global_user_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, facility_id, global_user_id)
);
ALTER TABLE health.facility_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE health.facility_memberships FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS health_facility_memberships_isolation ON health.facility_memberships;
CREATE POLICY health_facility_memberships_isolation ON health.facility_memberships
  USING (current_setting('app.tenant_id', true)=tenant_id::text AND beyu_identity.tenant_matches_boundary(tenant_id))
  WITH CHECK (current_setting('app.tenant_id', true)=tenant_id::text AND beyu_identity.tenant_matches_boundary(tenant_id));
CREATE INDEX IF NOT EXISTS idx_facility_memberships_user ON health.facility_memberships(tenant_id,global_user_id,status);
CREATE OR REPLACE FUNCTION health.guard_facility_membership() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner uuid; BEGIN
  SELECT tenant_id INTO owner FROM health.facilities WHERE facility_id=NEW.facility_id AND voided_at IS NULL;
  IF owner IS NULL OR owner<>NEW.tenant_id THEN RAISE EXCEPTION 'Facility tenant mismatch' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS (SELECT 1 FROM beyu_identity.tenant_memberships WHERE tenant_id=NEW.tenant_id AND global_user_id=NEW.global_user_id AND status='active') THEN
    RAISE EXCEPTION 'Facility membership requires active tenant membership' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS facility_membership_guard ON health.facility_memberships;
CREATE TRIGGER facility_membership_guard BEFORE INSERT OR UPDATE ON health.facility_memberships
FOR EACH ROW EXECUTE FUNCTION health.guard_facility_membership();
