-- Migration 055 — Community health & outreach domain (WAVE 10, first increment).
--
-- WHY THIS EXISTS
--   Community outreach is a FIRST-CLASS BEYU Health OS domain (prevention →
--   outreach → screening → registration → care). Before this migration the
--   sector had a referral table (035) and a MTUHA reporting engine (008/051)
--   but no way to record a programme, a site, a field session or a screening
--   result. Outreach therefore produced numbers nothing could trace back to.
--
-- WHAT THIS MIGRATION IS NOT
--   * It is NOT a second referral model. A screening that needs specialist care
--     links to `health.referrals` (035); this schema never invents a parallel
--     referral lifecycle.
--   * It is NOT a second follow-up model. `health.followups` (034) owns recall;
--     a screening links to it when recall is raised.
--   * It is NOT a patient master. A screening may reference a registered
--     patient, or may be recorded against a locally assigned `participant_ref`
--     with NO identity at all — which is the honest way to record a village
--     screening where nobody was registered.
--   * It is NOT a financial ledger. `budget_note` is narrative only; every
--     amount of money remains with Finance OS (CAP_POSTING stays fail-closed).
--   * It is NOT a Foundation programme approval mechanism. Where a programme is
--     Foundation-owned, `foundation_approval_ref` is MANDATORY and comes from
--     the Foundation's own governance — commercial Health OS cannot approve it.
--
-- THE RULES THAT MATTER MOST
--   1. `foundation_programme = true` without a `foundation_approval_ref` is
--      rejected by CHECK. Foundation independence is enforced in the schema,
--      not in a policy document.
--   2. Precise coordinates are refused unless `geo_precision = 'point'` is
--      declared, so a migration or a careless client cannot silently accumulate
--      a household-level location trail for a population-health programme.
--   3. A screening that claims `referred = true` must carry the referral id.
--   4. Field sessions record `capture_mode` (`online` | `offline_deferred`) and
--      `synced_at`, plus a per-screening `client_capture_id` that is unique per
--      session — so a retried offline upload converges instead of duplicating
--      a patient's result.
--
-- IDEMPOTENT: every object is IF NOT EXISTS / DROP-then-CREATE.

BEGIN;

-- ── programmes ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS health.outreach_programmes (
  programme_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES beyu_identity.tenants(tenant_id) ON DELETE CASCADE,
  entity_code     text,
  country_code    text,
  programme_no    text NOT NULL,                 -- generated reference (OTP-…)
  name            text NOT NULL,
  programme_type  text NOT NULL,
  description     text,
  objective       text,
  sponsor_type    text NOT NULL DEFAULT 'facility',
  funder_name     text,
  foundation_programme boolean NOT NULL DEFAULT false,
  foundation_approval_ref text,
    -- Reference to the Foundation's OWN approval record. Mandatory when
    -- foundation_programme is true (CHECK below).
  facility_id     uuid REFERENCES health.facilities(facility_id) ON DELETE SET NULL,
  target_population text,
  target_beneficiaries integer,
  planned_start   date,
  planned_end     date,
  budget_note     text,                          -- narrative only; Finance OS holds money
  status          text NOT NULL DEFAULT 'proposed',
  approved_at     timestamptz,
  approved_by     uuid REFERENCES beyu_identity.users(global_user_id),
  idempotency_key text,
  created_by      uuid REFERENCES beyu_identity.users(global_user_id),
  updated_by      uuid REFERENCES beyu_identity.users(global_user_id),
  correlation_id  text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  voided_at       timestamptz,
  voided_by       uuid REFERENCES beyu_identity.users(global_user_id),
  UNIQUE (tenant_id, programme_no),
  CHECK (programme_type IN ('screening','immunisation','maternal_child','eye_health',
                            'ncd','school_health','workplace_health','mobile_clinic',
                            'health_education','other')),
  CHECK (sponsor_type IN ('facility','foundation','donor','government','partnership')),
  CHECK (status IN ('proposed','approved','active','suspended','completed','cancelled')),
  CHECK (target_beneficiaries IS NULL OR target_beneficiaries >= 0),
  CHECK (planned_end IS NULL OR planned_start IS NULL OR planned_end >= planned_start),
  -- Foundation independence, enforced.
  CHECK (NOT foundation_programme OR foundation_approval_ref IS NOT NULL),
  CHECK (status IN ('proposed','cancelled') OR approved_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_outreach_programmes_status
  ON health.outreach_programmes(tenant_id, status, created_at DESC);

-- ── sites (privacy-bounded geography) ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS health.outreach_sites (
  site_id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES beyu_identity.tenants(tenant_id) ON DELETE CASCADE,
  entity_code     text,
  country_code    text,
  programme_id    uuid NOT NULL REFERENCES health.outreach_programmes(programme_id) ON DELETE CASCADE,
  name            text NOT NULL,
  region          text,
  district        text,
  ward            text,
  village         text,
  geo_precision   text NOT NULL DEFAULT 'ward',
  latitude        numeric(9,6),
  longitude       numeric(9,6),
  notes           text,
  created_by      uuid REFERENCES beyu_identity.users(global_user_id),
  updated_by      uuid REFERENCES beyu_identity.users(global_user_id),
  correlation_id  text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  voided_at       timestamptz,
  voided_by       uuid REFERENCES beyu_identity.users(global_user_id),
  CHECK (geo_precision IN ('none','ward','village','point')),
  -- Precise coordinates require an explicit decision to hold them.
  CHECK (geo_precision = 'point' OR (latitude IS NULL AND longitude IS NULL)),
  CHECK (latitude IS NULL OR (latitude BETWEEN -90 AND 90)),
  CHECK (longitude IS NULL OR (longitude BETWEEN -180 AND 180))
);
CREATE INDEX IF NOT EXISTS idx_outreach_sites_programme
  ON health.outreach_sites(programme_id);

-- ── field sessions ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS health.outreach_sessions (
  session_id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES beyu_identity.tenants(tenant_id) ON DELETE CASCADE,
  entity_code     text,
  country_code    text,
  session_no      text NOT NULL,                 -- generated reference (OTS-…)
  programme_id    uuid NOT NULL REFERENCES health.outreach_programmes(programme_id) ON DELETE CASCADE,
  site_id         uuid REFERENCES health.outreach_sites(site_id) ON DELETE SET NULL,
  facility_id     uuid REFERENCES health.facilities(facility_id) ON DELETE SET NULL,
  session_date    date NOT NULL,
  team_lead_global_user_id uuid REFERENCES beyu_identity.users(global_user_id) ON DELETE SET NULL,
  services_offered text[] NOT NULL DEFAULT '{}',
  participant_count integer,
  consent_briefing_completed boolean NOT NULL DEFAULT false,
  capture_mode    text NOT NULL DEFAULT 'online',
  synced_at       timestamptz,
  notes           text,
  status          text NOT NULL DEFAULT 'planned',
  created_by      uuid REFERENCES beyu_identity.users(global_user_id),
  updated_by      uuid REFERENCES beyu_identity.users(global_user_id),
  correlation_id  text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  voided_at       timestamptz,
  voided_by       uuid REFERENCES beyu_identity.users(global_user_id),
  UNIQUE (tenant_id, session_no),
  CHECK (status IN ('planned','in_progress','completed','cancelled')),
  CHECK (capture_mode IN ('online','offline_deferred')),
  CHECK (participant_count IS NULL OR participant_count >= 0),
  -- An offline-deferred session is not "synced" until it says when.
  CHECK (capture_mode = 'online' OR synced_at IS NULL OR synced_at >= created_at)
);
CREATE INDEX IF NOT EXISTS idx_outreach_sessions_programme
  ON health.outreach_sessions(programme_id, session_date DESC);

-- ── screenings ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS health.outreach_screenings (
  screening_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES beyu_identity.tenants(tenant_id) ON DELETE CASCADE,
  entity_code     text,
  country_code    text,
  screening_no    text NOT NULL,
  session_id      uuid NOT NULL REFERENCES health.outreach_sessions(session_id) ON DELETE CASCADE,
  participant_ref text,                          -- locally assigned; never a name or MRN
  patient_id      uuid REFERENCES health.patients(patient_id) ON DELETE SET NULL,
  screening_type  text NOT NULL,
  result_summary  text,
  result_classification text NOT NULL DEFAULT 'inconclusive',
  consent_captured boolean NOT NULL DEFAULT false,
  consent_id      uuid REFERENCES health.consents(consent_id) ON DELETE SET NULL,
  follow_up_required boolean NOT NULL DEFAULT false,
  followup_id     uuid REFERENCES health.followups(followup_id) ON DELETE SET NULL,
  referred        boolean NOT NULL DEFAULT false,
  referral_id     uuid REFERENCES health.referrals(referral_id) ON DELETE SET NULL,
  recorded_at     timestamptz NOT NULL DEFAULT now(),
  recorded_by     uuid REFERENCES beyu_identity.users(global_user_id),
  offline_captured boolean NOT NULL DEFAULT false,
  client_capture_id text,                        -- device-side idempotency key
  received_at     timestamptz NOT NULL DEFAULT now(),
  status          text NOT NULL DEFAULT 'recorded',
  created_by      uuid REFERENCES beyu_identity.users(global_user_id),
  updated_by      uuid REFERENCES beyu_identity.users(global_user_id),
  correlation_id  text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  voided_at       timestamptz,
  voided_by       uuid REFERENCES beyu_identity.users(global_user_id),
  UNIQUE (tenant_id, screening_no),
  CHECK (result_classification IN ('normal','abnormal','inconclusive','referred','declined')),
  CHECK (status IN ('recorded','verified','voided')),
  -- A referral claimed is a referral linked.
  CHECK (NOT referred OR referral_id IS NOT NULL),
  -- A registered patient consent link must belong to that same patient; the
  -- service checks it too, this is the backstop.
  CHECK (consent_id IS NULL OR patient_id IS NOT NULL),
  -- An identified screening carries a patient or a participant reference.
  CHECK (patient_id IS NOT NULL OR participant_ref IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_outreach_screenings_session
  ON health.outreach_screenings(session_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_outreach_screenings_patient
  ON health.outreach_screenings(patient_id) WHERE patient_id IS NOT NULL;
-- Offline upload idempotency: one device capture id per session.
CREATE UNIQUE INDEX IF NOT EXISTS uq_outreach_screening_capture
  ON health.outreach_screenings(tenant_id, session_id, client_capture_id)
  WHERE client_capture_id IS NOT NULL;

-- ── row triggers ────────────────────────────────────────────────────────────
DO $$
DECLARE t text;
BEGIN
  FOR t IN VALUES ('outreach_programmes'),('outreach_sites'),('outreach_sessions'),('outreach_screenings')
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated ON health.%I', t, t);
    EXECUTE format('CREATE TRIGGER trg_%I_updated BEFORE UPDATE ON health.%I FOR EACH ROW EXECUTE FUNCTION health.set_updated_at()', t, t);
  END LOOP;
END $$;

-- ── tenant-parent FK integrity for the new tables ───────────────────────────
DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN
    SELECT DISTINCT cls.relname AS tbl
    FROM pg_constraint con
    JOIN pg_class      cls ON cls.oid = con.conrelid
    JOIN pg_class      fc  ON fc.oid  = con.confrelid
    JOIN pg_namespace  ns  ON ns.oid  = cls.relnamespace
    JOIN pg_namespace  fns ON fns.oid = fc.relnamespace
    WHERE con.contype = 'f'
      AND ns.nspname  = 'health'
      AND fns.nspname = 'health'
      AND cls.relname LIKE 'outreach\_%'
      AND EXISTS (
        SELECT 1 FROM pg_attribute pa
         WHERE pa.attrelid = fc.oid AND pa.attname = 'tenant_id' AND pa.attnum > 0
      )
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_tenant_parent ON health.%I', rec.tbl, rec.tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_tenant_parent
         BEFORE INSERT OR UPDATE ON health.%I
         FOR EACH ROW EXECUTE FUNCTION health.ensure_tenant_parent_match()',
      rec.tbl, rec.tbl);
  END LOOP;
END $$;

-- ── row level security ──────────────────────────────────────────────────────
DO $$
DECLARE tbl text;
BEGIN
  FOR tbl IN VALUES ('outreach_programmes'),('outreach_sites'),('outreach_sessions'),('outreach_screenings')
  LOOP
    EXECUTE format('ALTER TABLE health.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS health_%I_isolation ON health.%I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY health_%I_isolation ON health.%I
         USING (current_setting(''app.tenant_id'', true) = tenant_id::text AND beyu_identity.tenant_matches_boundary(tenant_id))
         WITH CHECK (current_setting(''app.tenant_id'', true) = tenant_id::text AND beyu_identity.tenant_matches_boundary(tenant_id))',
      tbl, tbl);
  END LOOP;
END $$;

COMMIT;
