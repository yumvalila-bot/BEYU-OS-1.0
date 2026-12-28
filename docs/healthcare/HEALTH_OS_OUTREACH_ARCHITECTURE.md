# HEALTH OS — Community Outreach Architecture

**Status:** first increment implemented (migrations 055/056, `modules/outreach`, 19 tests). No UI, no mobile client, no MTUHA mapping — all stated plainly.

---

## 1. Programme lifecycle (implemented states)

```mermaid
stateDiagram-v2
  [*] --> proposed: POST programmes (outreach:write)
  proposed --> approved: POST /approve (outreach:approve) — separate role
  approved --> active: transition
  active --> suspended: transition
  suspended --> active: transition
  active --> completed: transition
  proposed --> cancelled
  approved --> cancelled
  active --> cancelled
  suspended --> cancelled
  completed --> [*]
  cancelled --> [*]
```

`approved` is reachable **only** through the approval route: `transitionProgramme('approved')` is refused with "approval is a separate governed action". A session cannot be created for a programme that is not approved/active/suspended.

## 2. Foundation independence — enforced in SQL

The directive requires the Foundation to remain independent and requires that commercial operations not automatically control Foundation programmes, budgets or beneficiaries. Implemented:

```sql
CHECK (NOT foundation_programme OR foundation_approval_ref IS NOT NULL)
CHECK (status IN ('proposed','cancelled') OR approved_at IS NOT NULL)
```

* A Foundation programme **cannot exist** without the Foundation's own approval reference — supplied by the caller, never minted here.
* `approveProgramme` re-checks the reference and refuses if absent.
* `budget_note` is narrative only. **No money, no beneficiary list and no donor data is transferred to commercial Finance OS by this domain.**
* Tests: creation refused without the reference; approval stamps the approver with the reference present.

What is **not** implemented: Foundation programme budgeting, grant restrictions, donor reporting, impact assessment. Those belong to Foundation governance (and are recorded as missing in the capability registry), not to a sector module that would blur the boundary.

## 3. Field delivery model

| Entity | Purpose | Key privacy decision |
|---|---|---|
| `outreach_programmes` | what is being delivered, by whom, funded how | sponsor/funder recorded; Foundation reference mandatory when applicable |
| `outreach_sites` | where | **ward-level by default**; precise coordinates refused unless `geo_precision='point'` |
| `outreach_sessions` | one field visit | `capture_mode` (`online` / `offline_deferred`) + `synced_at`; `consent_briefing_completed` |
| `outreach_screenings` | one person's result | may be **anonymous** (`participant_ref` only) or linked to a registered patient |

## 4. Screening rules

1. **Consent first**: `consent_captured` is required for any finding. A refusal is recorded as `result_classification='declined'` — the refusal becomes data, not a finding.
2. **Some reference required**: `patient_id` or `participant_ref`; a screening that identifies nobody is refused (DB `CHECK` as backstop).
3. **No invented referrals**: `referred = true` requires `referral_id`, and the referral must exist in `health.referrals` **for the same patient**.
4. **No invented closure**: a screening may link `followup_id`, but closing a follow-up remains the follow-up domain's act (the `follow-up-gap` view surfaces the ones that were never closed).
5. **Second pair of eyes**: `verifyScreening` is a distinct act by a holder of `outreach:screen`.

## 5. Offline / low-connectivity contract

This is the shape the directive permits: **the device is a capture buffer, never an authority.**

```mermaid
sequenceDiagram
  participant Device as Field device (future client)
  participant API as POST sessions/:id/sync (outreach:sync)
  participant DB as PostgreSQL
  Device->>API: items[] each with client_capture_id
  API->>DB: per item: exists? → duplicate (skipped)
  API->>DB: validate consent/reference/classification
  API->>DB: insert with offline_captured=true, recorded_by=actor
  API->>DB: stamp session.synced_at
  API-->>Device: {applied, duplicates, rejected[], rejected_items}
```

Properties proven by test:
* **Idempotent per device capture**: re-uploading the same batch produces 0 applied + 1 duplicate, and the table still holds one row.
* **Honest rejection**: invalid items are returned with a reason, not silently dropped and not partially written.
* **Timestamps are facts**: `synced_at` is set only when the batch was accepted.
* **Bounded**: ≤500 items per batch.

Explicitly **not** offline-safe (online-only by rule): identity merges, privilege changes, dataset release, financial approval, programme approval. No local encrypted store exists yet (no client exists), so no claim of offline clinical capability is made.

## 6. Reporting posture

* `programmeBoard` returns counts (screenings, referrals raised, abnormal findings, **unlinked claimed referrals**).
* `followUpGap` returns screenings that asked for recall where the follow-up is missing, open or not found.
* Neither returns identity. Geographic analytics are ward-level by default.
* **MTUHA/DHIS2 mapping is not implemented.** The existing MTUHA engine is a separate module with its own unresolved defect (zero-on-failure) and no verified official indicator set. Mapping outreach data onto national indicators without the official forms would be fabrication — so it is `BLOCKED`, not "in progress".

## 7. Gaps in this domain

| Gap | Impact | Wave |
|---|---|---|
| No UI | coordinators need API clients | 10 (second increment) |
| No mobile/PWA client | offline contract unused in the field | 12 |
| No transport/logistics (vehicle, team roster, supplies) | partial programme operations | 8/10 |
| No MTUHA/DHIS2 mapping | national reporting unproven | 10 (BLOCKED) |
| No Foundation budgeting/donor reporting | Foundation runs it outside | Foundation governance |
| Single-level programme hierarchy | multi-site campaigns modelled as many sites, not sub-programmes | acceptable for now |
