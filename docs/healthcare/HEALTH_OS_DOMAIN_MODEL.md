# HEALTH OS — Domain Model (research & outreach increment)

Scope: the two domains added by migrations 054–056, plus the canonical entities they **link to and must not duplicate**. Other domains are documented in the capability registry and existing ADRs (`docs/adr/`, `docs/domain-model/`).

---

## 1. Research domain — entity relationships

```mermaid
erDiagram
  TENANT ||--o{ RESEARCH_PROTOCOL : owns
  RESEARCH_PROTOCOL ||--o{ ETHICS_SUBMISSION : "evidenced by"
  RESEARCH_PROTOCOL ||--o{ PROTOCOL_AMENDMENT : amended_by
  ETHICS_SUBMISSION ||--o{ PROTOCOL_AMENDMENT : covers
  RESEARCH_PROTOCOL ||--o{ RESEARCH_PARTICIPANT : enrols
  PATIENT ||--o{ RESEARCH_PARTICIPANT : "identified by (canonical)"
  CONSENT ||--o{ RESEARCH_PARTICIPANT : "authorises (purpose=research)"
  RESEARCH_PARTICIPANT ||--o{ RESEARCH_VISIT : attends
  ENCOUNTER ||--o{ RESEARCH_VISIT : "clinical content"
  RESEARCH_PROTOCOL ||--o{ ADVERSE_EVENT : reports
  RESEARCH_PARTICIPANT ||--o{ ADVERSE_EVENT : experiences
  RESEARCH_PROTOCOL ||--o{ PROTOCOL_DEVIATION : deviates
  RESEARCH_PROTOCOL ||--o{ RESEARCH_DATASET : produces
  RESEARCH_DATASET ||--o{ DATASET_GRANT : "access granted"
  BEYU_USER ||--o{ DATASET_GRANT : receives
```

## 2. Outreach domain — entity relationships

```mermaid
erDiagram
  TENANT ||--o{ OUTREACH_PROGRAMME : owns
  OUTREACH_PROGRAMME ||--o{ OUTREACH_SITE : delivered_at
  OUTREACH_PROGRAMME ||--o{ OUTREACH_SESSION : scheduled_as
  OUTREACH_SITE ||--o{ OUTREACH_SESSION : hosts
  OUTREACH_SESSION ||--o{ OUTREACH_SCREENING : records
  PATIENT ||--o{ OUTREACH_SCREENING : "may be identified by"
  CONSENT ||--o{ OUTREACH_SCREENING : "may authorise"
  REFERRAL ||--o{ OUTREACH_SCREENING : "linked when referred"
  FOLLOW_UP ||--o{ OUTREACH_SCREENING : "linked when recall raised"
  FACILITY ||--o{ OUTREACH_PROGRAMME : sponsors
```

## 3. Identifiers (and what is deliberately *not* an identifier)

| Identifier | Table | Meaning | Rule |
|---|---|---|---|
| `participant_no` (`PST-…`) | `research_participants` | platform reference for the participation row | generated server-side |
| `participant_code` | `research_participants` | **study** identifier assigned by the protocol | unique per `(tenant, protocol)`; never the MRN |
| `patient_id` | `research_participants` | link to the canonical patient | required for enrolment; `ON DELETE SET NULL` so the study record survives but loses linkage loudly |
| `programme_no` (`OTP-…`) | `outreach_programmes` | programme reference | generated |
| `session_no` (`OTS-…`) | `outreach_sessions` | field session reference | generated |
| `screening_no` (`OSC-…`) | `outreach_screenings` | screening reference | generated |
| `participant_ref` | `outreach_screenings` | **locally assigned** field reference | free text, no name, no MRN; the only identifier permitted for an unregistered participant |
| `client_capture_id` | `outreach_screenings` | device-side capture key | unique per `(tenant, session)`; the offline idempotency key |

Prohibited by design: an MRN in any study identifier column; a name in `participant_ref`; a precise coordinate in a site without `geo_precision='point'`.

## 4. Canonical data ownership (no duplication)

| Concept | Owner table | The new domains' relationship |
|---|---|---|
| Patient identity | `health.patients` (004) | reference only |
| Consent | `health.consents` (009) | reference + independent re-verification; research requires `purpose='research'` |
| Clinical encounter | `health.encounters` (004) | `research_visits.encounter_id` (nullable link); no clinical facts stored in research tables |
| Referral | `health.referrals` (035) | `outreach_screenings.referral_id`; screening never creates a referral |
| Follow-up / recall | `health.followups` (034) | `outreach_screenings.followup_id`; screening never closes a follow-up |
| Documents | `health.clinical_documents` (034) | `research_ethics_submissions.evidence_document_id` |
| Money | Finance OS (external) | `outreach_programmes.budget_note` is **narrative only** |
| Workforce | HCM OS (external) + `041` tables | none |
| AI identity | NOELIA (external) | none — no AI route into either domain |

## 5. Research domain contract

| Element | Definition |
|---|---|
| **System of record** | `sectors/health/backend` PostgreSQL (`health.research_*`) |
| **Data ownership** | The tenant that created the protocol. Cross-tenant access is RLS-denied, not role-denied |
| **API contract** | `api/research/*` (30 routes; see `sectors/health/backend/API_GUIDE.md` conventions: JWT + permission, tenant-scoped, parameterised SQL) |
| **Events** | `health.research.protocol_state_changed`, `.ethics_decided`, `.participant_state_changed`, `.adverse_event_reported`, `.dataset_state_changed`, `.dataset_access_granted` — published to the transactional outbox **in the same transaction** |
| **Permissions** | `research:read`, `:write`, `:enroll`, `:ae_report`, `:deviation`, `:ethics`, `:data_release` |
| **Clinical authority** | The named investigator records severity/relatedness/outcome; only a clinician-role holder may do so operationally (role also holds clinical permissions) |
| **Operational authority** | `research-ethics-admin` records the committee decision and releases datasets; `researcher` cannot do either |
| **Audit** | Every mutation writes one audit entry in-transaction (`research_protocol.create`, `research_participant.enrol`, …) |
| **Failure behaviour** | Fail closed. No current ethics → no enrolment. No committee reference → no decision. `deidentification='none'` → no release. Database `CHECK` backs every service rule |
| **Recovery** | Additive migrations with `down.sql`; append-only audit; datasets are `withdrawn`/`destroyed`, never silently deleted |

## 6. Outreach domain contract

| Element | Definition |
|---|---|
| **System of record** | `health.outreach_*` |
| **Data ownership** | Tenant; a Foundation programme additionally requires the Foundation's own approval reference, which the Foundation owns |
| **API contract** | `api/outreach/*` (16 routes) |
| **Events** | `health.outreach.programme_state_changed`, `.session_state_changed`, `.screening_recorded` |
| **Permissions** | `outreach:read`, `:write`, `:approve`, `:screen`, `:sync` |
| **Operational authority** | Coordinator delivers; administrator approves; neither can do the other's act |
| **Clinical authority** | A screening **finding** requires captured consent; a refusal is recorded as `declined`. Verification of a screening is a second person (`outreach:screen`) |
| **Audit** | Every mutation audited in-transaction, including each screening written by an offline batch |
| **Failure behaviour** | Fail closed on missing consent, missing participant reference, unapproved programme, empty batch, unlinked claimed referral |
| **Recovery** | Batch upload is idempotent per device capture id; a rejected item is returned with its reason rather than dropped silently |

## 7. Invariants expressed in SQL (not only in services)

```sql
-- research (054)
CHECK (status NOT IN ('enrolled','active','completed') OR patient_id IS NOT NULL)
CHECK (status NOT IN ('enrolled','active','completed') OR consent_id IS NOT NULL)
CHECK (decision = 'pending' OR (decided_at IS NOT NULL AND committee_reference IS NOT NULL))
CHECK (status = 'draft' OR deidentification <> 'none')          -- research_datasets
CHECK (status <> 'released' OR released_at IS NOT NULL)
CHECK (authority_reported_at IS NULL OR authority_reference IS NOT NULL)

-- outreach (055)
CHECK (NOT foundation_programme OR foundation_approval_ref IS NOT NULL)
CHECK (geo_precision = 'point' OR (latitude IS NULL AND longitude IS NULL))
CHECK (NOT referred OR referral_id IS NOT NULL)
CHECK (consent_id IS NULL OR patient_id IS NOT NULL)
CHECK (patient_id IS NOT NULL OR participant_ref IS NOT NULL)
UNIQUE (tenant_id, session_id, client_capture_id) WHERE client_capture_id IS NOT NULL
```

## 8. Table count and tenancy posture

13 new tables, every one of them: tenant-owned (`tenant_id NOT NULL` FK), RLS-enabled with `health_<table>_isolation`, `set_updated_at` trigger, `voided_at` soft delete (append-only tables excepted where noted), and — verified by an executed non-owner adversarial spec — cross-tenant read and cross-tenant FK write both refused.
