-- Migration 054 — Clinical research domain (WAVE 9, first increment).
--
-- WHY THIS EXISTS
--   The BEYU Health OS canonical definition makes clinical research a
--   FIRST-CLASS domain, not an appendix to the EHR. Before this migration the
--   sector had 131 tables and not one of them recorded a protocol, an ethics
--   approval, a study participant, a study visit, an adverse event, a protocol
--   deviation or a research dataset. Research activity therefore had no system
--   of record at all: it happened in spreadsheets, which is precisely the state
--   an institution cannot audit.
--
-- WHAT THIS MIGRATION IS NOT
--   * It is NOT an ethics committee. No row here can grant ethical approval.
--     `health.research_ethics_submissions` records what an INDEPENDENT,
--     NAMED committee decided, quoting that committee's own reference. BEYU
--     software never becomes the approving authority, and `approval_authority`
--     + `committee_reference` are mandatory for any non-pending decision.
--   * It is NOT a second patient master. A research participant points at
--     `health.patients` (the canonical register, 004) and at `health.consents`
--     (the canonical consent record, 009). Participation is a LINK, not a
--     parallel demographic record.
--   * It is NOT a second clinical record. Study visits reuse
--     `health.encounters` and adverse events point back at the participant;
--     clinical facts stay in the clinical tables.
--   * It is NOT a de-identification engine. `research_datasets` records the
--     declared method and the release decision; the actual extraction pipeline
--     is out of scope and must not be claimed as implemented.
--
-- THE RULES THAT MATTER MOST
--   1. A participant can only reach `enrolled` with BOTH a canonical patient
--      link and a consent link (CHECK constraints below). Pseudonymous
--      `participant_code` is the study identifier; the MRN is never the study
--      identifier, so a study extract cannot be re-joined to a hospital record
--      by accident.
--   2. A dataset whose `deidentification` is `none` can never leave `draft`.
--      Released research data is at least pseudonymized — enforced by CHECK,
--      not by convention.
--   3. Ethics approval expires. `valid_until` is a date, and the enrolment
--      service refuses to enrol against an expired or missing approval.
--
-- IDEMPOTENT: every object is IF NOT EXISTS / DROP-then-CREATE, so the
-- migration runner and migrations.spec.ts can re-apply the whole set.

BEGIN;

-- ── protocols ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS health.research_protocols (
  protocol_id     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES beyu_identity.tenants(tenant_id) ON DELETE CASCADE,
  entity_code     text,
  country_code    text,
  protocol_no     text NOT NULL,                 -- generated human reference (RSP-…)
  title           text NOT NULL,
  short_title     text,
  research_question text,
  design          text NOT NULL DEFAULT 'observational',
  phase           text NOT NULL DEFAULT 'not_applicable',
  sponsor_name    text,
  funder_name     text,
  institution     text,
  principal_investigator_id uuid REFERENCES beyu_identity.users(global_user_id) ON DELETE SET NULL,
  facility_id     uuid REFERENCES health.facilities(facility_id) ON DELETE SET NULL,
  department_id   uuid REFERENCES health.departments(department_id) ON DELETE SET NULL,
  target_enrolment integer,
  planned_start   date,
  planned_end     date,
  protocol_version text NOT NULL DEFAULT '1.0',
  risk_level      text NOT NULL DEFAULT 'minimal',
    -- Human-assigned research risk classification. It is a recorded judgement,
    -- never a computed or AI-derived one.
  summary         text,
  status          text NOT NULL DEFAULT 'draft',
  idempotency_key text,
  created_by      uuid REFERENCES beyu_identity.users(global_user_id),
  updated_by      uuid REFERENCES beyu_identity.users(global_user_id),
  correlation_id  text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  voided_at       timestamptz,
  voided_by       uuid REFERENCES beyu_identity.users(global_user_id),
  UNIQUE (tenant_id, protocol_no),
  CHECK (design IN ('observational','interventional','qualitative','mixed_methods',
                    'registry','secondary_data','diagnostic_accuracy','other')),
  CHECK (phase IN ('not_applicable','i','ii','iii','iv')),
  CHECK (risk_level IN ('minimal','low','moderate','high')),
  CHECK (status IN ('draft','submitted','approved','active','suspended','closed','withdrawn')),
  CHECK (target_enrolment IS NULL OR target_enrolment >= 0),
  CHECK (planned_end IS NULL OR planned_start IS NULL OR planned_end >= planned_start)
);
CREATE INDEX IF NOT EXISTS idx_research_protocols_status
  ON health.research_protocols(tenant_id, status, created_at DESC);

-- ── ethics submissions (the INDEPENDENT committee's decision, recorded) ─────
CREATE TABLE IF NOT EXISTS health.research_ethics_submissions (
  submission_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES beyu_identity.tenants(tenant_id) ON DELETE CASCADE,
  entity_code     text,
  country_code    text,
  submission_no   text NOT NULL,                 -- generated reference (ETH-…)
  protocol_id     uuid NOT NULL REFERENCES health.research_protocols(protocol_id) ON DELETE CASCADE,
  committee_name  text NOT NULL,                 -- e.g. 'NIMR Medical Research Coordinating Committee'
  approval_authority text NOT NULL,              -- the body that decided, never BEYU
  committee_reference text,                      -- the committee's own approval number
  submitted_at    timestamptz NOT NULL DEFAULT now(),
  status          text NOT NULL DEFAULT 'pending',   -- the kit's status column is `status`; `decision` mirrors it below
  decision        text NOT NULL DEFAULT 'pending',
  decided_at      timestamptz,
  valid_from      date,
  valid_until     date,
  conditions      text,
  approved_scope  text,
  evidence_document_id uuid REFERENCES health.clinical_documents(document_id) ON DELETE SET NULL,
  idempotency_key text,
  created_by      uuid REFERENCES beyu_identity.users(global_user_id),
  updated_by      uuid REFERENCES beyu_identity.users(global_user_id),
  correlation_id  text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  voided_at       timestamptz,
  voided_by       uuid REFERENCES beyu_identity.users(global_user_id),
  UNIQUE (tenant_id, submission_no),
  CHECK (decision IN ('pending','approved','approved_with_conditions','rejected','withdrawn','expired')),
  CHECK (status IN ('pending','approved','approved_with_conditions','rejected','withdrawn','expired')),
  -- A non-pending decision is a real committee act: it must name who decided,
  -- when, and cite that committee's own reference.
  CHECK (decision = 'pending' OR (decided_at IS NOT NULL AND committee_reference IS NOT NULL)),
  CHECK (valid_until IS NULL OR valid_from IS NULL OR valid_until >= valid_from)
);
CREATE INDEX IF NOT EXISTS idx_research_ethics_protocol
  ON health.research_ethics_submissions(protocol_id, created_at DESC);

-- ── amendments ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS health.research_protocol_amendments (
  amendment_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES beyu_identity.tenants(tenant_id) ON DELETE CASCADE,
  entity_code     text,
  country_code    text,
  amendment_no    text NOT NULL,
  protocol_id     uuid NOT NULL REFERENCES health.research_protocols(protocol_id) ON DELETE CASCADE,
  description     text NOT NULL,
  changes_summary text,
  affects_participant_safety boolean NOT NULL DEFAULT false,
  requires_reconsent boolean NOT NULL DEFAULT false,
  ethics_submission_id uuid REFERENCES health.research_ethics_submissions(submission_id) ON DELETE SET NULL,
  status          text NOT NULL DEFAULT 'draft',
  approved_at     timestamptz,
  idempotency_key text,
  created_by      uuid REFERENCES beyu_identity.users(global_user_id),
  updated_by      uuid REFERENCES beyu_identity.users(global_user_id),
  correlation_id  text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  voided_at       timestamptz,
  voided_by       uuid REFERENCES beyu_identity.users(global_user_id),
  UNIQUE (tenant_id, amendment_no),
  CHECK (status IN ('draft','submitted','approved','rejected','withdrawn'))
);

-- ── participants (a link, not a parallel patient record) ────────────────────
CREATE TABLE IF NOT EXISTS health.research_participants (
  participant_id  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES beyu_identity.tenants(tenant_id) ON DELETE CASCADE,
  entity_code     text,
  country_code    text,
  participant_no  text NOT NULL,                 -- generated reference (PST-…)
  participant_code text NOT NULL,                -- study identifier, assigned by the protocol
  protocol_id     uuid NOT NULL REFERENCES health.research_protocols(protocol_id) ON DELETE CASCADE,
  patient_id      uuid REFERENCES health.patients(patient_id) ON DELETE SET NULL,
  facility_id     uuid REFERENCES health.facilities(facility_id) ON DELETE SET NULL,
  consent_id      uuid REFERENCES health.consents(consent_id) ON DELETE SET NULL,
  consent_verified boolean NOT NULL DEFAULT false,
  data_use_scope  text[] NOT NULL DEFAULT '{}',
  status          text NOT NULL DEFAULT 'screened',
  screened_at     timestamptz,
  enrolled_at     timestamptz,
  withdrawn_at    timestamptz,
  withdrawal_reason text,
  idempotency_key text,
  created_by      uuid REFERENCES beyu_identity.users(global_user_id),
  updated_by      uuid REFERENCES beyu_identity.users(global_user_id),
  correlation_id  text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  voided_at       timestamptz,
  voided_by       uuid REFERENCES beyu_identity.users(global_user_id),
  UNIQUE (tenant_id, participant_no),
  UNIQUE (tenant_id, protocol_id, participant_code),
  CHECK (status IN ('screened','eligible','ineligible','screen_failed','enrolled',
                    'active','completed','withdrawn','lost_to_followup')),
  -- Enrolment requires the canonical patient link.
  CHECK (status NOT IN ('enrolled','active','completed') OR patient_id IS NOT NULL),
  -- Enrolment requires a consent record to point at.
  CHECK (status NOT IN ('enrolled','active','completed') OR consent_id IS NOT NULL),
  -- A withdrawal is dated, and an enrolment is dated.
  CHECK (status <> 'withdrawn' OR withdrawn_at IS NOT NULL),
  CHECK (status NOT IN ('enrolled','active','completed') OR enrolled_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_research_participants_protocol
  ON health.research_participants(protocol_id, status);
CREATE INDEX IF NOT EXISTS idx_research_participants_patient
  ON health.research_participants(patient_id) WHERE patient_id IS NOT NULL;

-- ── protocol-defined visits ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS health.research_visits (
  visit_id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES beyu_identity.tenants(tenant_id) ON DELETE CASCADE,
  entity_code     text,
  country_code    text,
  visit_no        text NOT NULL,
  participant_id  uuid NOT NULL REFERENCES health.research_participants(participant_id) ON DELETE CASCADE,
  visit_code      text NOT NULL,                 -- protocol vocabulary, e.g. 'V1' / 'SCREEN'
  scheduled_date  date,
  window_start    date,
  window_end      date,
  completed_at    timestamptz,
  encounter_id    uuid REFERENCES health.encounters(encounter_id) ON DELETE SET NULL,
    -- The clinical content of a study visit lives in the canonical encounter.
  procedure_summary text,
  status          text NOT NULL DEFAULT 'scheduled',
  created_by      uuid REFERENCES beyu_identity.users(global_user_id),
  updated_by      uuid REFERENCES beyu_identity.users(global_user_id),
  correlation_id  text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  voided_at       timestamptz,
  voided_by       uuid REFERENCES beyu_identity.users(global_user_id),
  UNIQUE (tenant_id, participant_id, visit_code),
  CHECK (status IN ('scheduled','completed','missed','not_due','withdrawn')),
  CHECK (window_end IS NULL OR window_start IS NULL OR window_end >= window_start),
  CHECK (status <> 'completed' OR completed_at IS NOT NULL)
);

-- ── adverse events ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS health.research_adverse_events (
  ae_id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES beyu_identity.tenants(tenant_id) ON DELETE CASCADE,
  entity_code     text,
  country_code    text,
  ae_no           text NOT NULL,
  protocol_id     uuid NOT NULL REFERENCES health.research_protocols(protocol_id) ON DELETE CASCADE,
  participant_id  uuid REFERENCES health.research_participants(participant_id) ON DELETE SET NULL,
  term            text NOT NULL,                 -- verbatim term as reported
  onset_date      date,
  severity        text NOT NULL DEFAULT 'mild',
  relatedness     text NOT NULL DEFAULT 'unrelated',
    -- A recorded clinical judgement by a named investigator. The platform does
    -- not compute causality, and NOELIA must never set it.
  serious         boolean NOT NULL DEFAULT false,
  seriousness_criteria text[] NOT NULL DEFAULT '{}',
  outcome         text NOT NULL DEFAULT 'unknown',
  resolved_at     date,
  reported_at     timestamptz NOT NULL DEFAULT now(),
  reported_by     uuid REFERENCES beyu_identity.users(global_user_id),
  authority_report_required boolean NOT NULL DEFAULT false,
  authority_reported_at timestamptz,
  authority_reference   text,
  status          text NOT NULL DEFAULT 'open',
  created_by      uuid REFERENCES beyu_identity.users(global_user_id),
  updated_by      uuid REFERENCES beyu_identity.users(global_user_id),
  correlation_id  text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  voided_at       timestamptz,
  voided_by       uuid REFERENCES beyu_identity.users(global_user_id),
  UNIQUE (tenant_id, ae_no),
  CHECK (severity IN ('mild','moderate','severe','life_threatening','fatal')),
  CHECK (relatedness IN ('unrelated','unlikely','possible','probable','definite')),
  CHECK (outcome IN ('recovered','recovering','not_recovered','fatal','unknown')),
  CHECK (status IN ('open','under_review','closed')),
  -- A claimed regulatory report must carry its reference and timestamp.
  CHECK (authority_reported_at IS NULL OR authority_reference IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_research_ae_protocol
  ON health.research_adverse_events(protocol_id, serious, reported_at DESC);

-- ── protocol deviations ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS health.research_protocol_deviations (
  deviation_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES beyu_identity.tenants(tenant_id) ON DELETE CASCADE,
  entity_code     text,
  country_code    text,
  deviation_no    text NOT NULL,
  protocol_id     uuid NOT NULL REFERENCES health.research_protocols(protocol_id) ON DELETE CASCADE,
  participant_id  uuid REFERENCES health.research_participants(participant_id) ON DELETE SET NULL,
  category        text NOT NULL,
  description     text NOT NULL,
  severity        text NOT NULL DEFAULT 'minor',
  occurred_on     date,
  identified_on   date NOT NULL DEFAULT current_date,
  corrective_action text,
  preventive_action text,
  ethics_submission_id uuid REFERENCES health.research_ethics_submissions(submission_id) ON DELETE SET NULL,
  reported_to_ethics boolean NOT NULL DEFAULT false,
  status          text NOT NULL DEFAULT 'open',
  created_by      uuid REFERENCES beyu_identity.users(global_user_id),
  updated_by      uuid REFERENCES beyu_identity.users(global_user_id),
  correlation_id  text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  voided_at       timestamptz,
  voided_by       uuid REFERENCES beyu_identity.users(global_user_id),
  UNIQUE (tenant_id, deviation_no),
  CHECK (category IN ('eligibility','consent','procedure','data_capture','safety_reporting','other')),
  CHECK (severity IN ('minor','major','critical')),
  CHECK (status IN ('open','under_review','closed')),
  CHECK (identified_on >= occurred_on OR occurred_on IS NULL)
);

-- ── research datasets + access grants (data governance) ─────────────────────
CREATE TABLE IF NOT EXISTS health.research_datasets (
  dataset_id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES beyu_identity.tenants(tenant_id) ON DELETE CASCADE,
  entity_code     text,
  country_code    text,
  dataset_no      text NOT NULL,
  protocol_id     uuid NOT NULL REFERENCES health.research_protocols(protocol_id) ON DELETE CASCADE,
  name            text NOT NULL,
  purpose         text,
  deidentification text NOT NULL DEFAULT 'pseudonymized',
  row_scope_note  text,
  version         text NOT NULL DEFAULT '1.0',
  record_count    integer,
  lineage_note    text,
  retention_until date,
  access_level    text NOT NULL DEFAULT 'internal',
  status          text NOT NULL DEFAULT 'draft',
  released_at     timestamptz,
  released_by     uuid REFERENCES beyu_identity.users(global_user_id),
  created_by      uuid REFERENCES beyu_identity.users(global_user_id),
  updated_by      uuid REFERENCES beyu_identity.users(global_user_id),
  correlation_id  text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  voided_at       timestamptz,
  voided_by       uuid REFERENCES beyu_identity.users(global_user_id),
  UNIQUE (tenant_id, dataset_no),
  CHECK (deidentification IN ('pseudonymized','anonymized','none')),
  CHECK (access_level IN ('internal','named_researchers','external_approved')),
  CHECK (status IN ('draft','approved','released','withdrawn','destroyed')),
  CHECK (record_count IS NULL OR record_count >= 0),
  -- Immovable safeguard: identifiable research data cannot be released from
  -- this platform. A release is at minimum pseudonymized.
  CHECK (status = 'draft' OR deidentification <> 'none'),
  CHECK (status <> 'released' OR released_at IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS health.research_dataset_grants (
  grant_id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES beyu_identity.tenants(tenant_id) ON DELETE CASCADE,
  entity_code     text,
  country_code    text,
  dataset_id      uuid NOT NULL REFERENCES health.research_datasets(dataset_id) ON DELETE CASCADE,
  global_user_id  uuid NOT NULL REFERENCES beyu_identity.users(global_user_id) ON DELETE CASCADE,
  purpose         text NOT NULL,
  approved_by     uuid REFERENCES beyu_identity.users(global_user_id),
  valid_until     date,
  status          text NOT NULL DEFAULT 'active',
  revoked_at      timestamptz,
  created_by      uuid REFERENCES beyu_identity.users(global_user_id),
  updated_by      uuid REFERENCES beyu_identity.users(global_user_id),
  correlation_id  text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  voided_at       timestamptz,
  voided_by       uuid REFERENCES beyu_identity.users(global_user_id),
  UNIQUE (tenant_id, dataset_id, global_user_id),
  CHECK (status IN ('active','revoked','expired'))
);
CREATE INDEX IF NOT EXISTS idx_research_dataset_grants_user
  ON health.research_dataset_grants(global_user_id, status);

-- ── row triggers ────────────────────────────────────────────────────────────
DO $$
DECLARE t text;
BEGIN
  FOR t IN VALUES
    ('research_protocols'),('research_ethics_submissions'),('research_protocol_amendments'),
    ('research_participants'),('research_visits'),('research_adverse_events'),
    ('research_protocol_deviations'),('research_datasets'),('research_dataset_grants')
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated ON health.%I', t, t);
    EXECUTE format('CREATE TRIGGER trg_%I_updated BEFORE UPDATE ON health.%I FOR EACH ROW EXECUTE FUNCTION health.set_updated_at()', t, t);
  END LOOP;
END $$;

-- ── tenant-parent FK integrity (migration 029's function, applied to the new
--    tables — the catalog-driven attachment in 030 predates them) ────────────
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
      AND cls.relname LIKE 'research\_%'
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
  FOR tbl IN VALUES
    ('research_protocols'),('research_ethics_submissions'),('research_protocol_amendments'),
    ('research_participants'),('research_visits'),('research_adverse_events'),
    ('research_protocol_deviations'),('research_datasets'),('research_dataset_grants')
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
