# HEALTH OS — Research Governance

**Status:** first increment implemented (migrations 054/056, `modules/research`, 25 tests). Regulatory applicability is **UNVERIFIED** — see §7.

---

## 1. Constitutional position

Clinical research is a **first-class** Health OS domain, not an attachment to the EHR. But research governance is not a software function: BEYU **operates** research; committees, regulators and ethics boards **authorise** it. The schema is built around that distinction.

```
 Protocol (BEYU owns) ──▶ Ethics submission ──▶ [EXTERNAL COMMITTEE decides]
                                    │
                                    ▼
                    Recorded decision: authority + reference + expiry + conditions
                                    │
                                    ▼
        Enrolment (permitted only while the recorded approval is current)
```

## 2. What the software may and may not do

| Act | Software | Human / institution |
|---|---|---|
| Create and version a protocol | ✅ `research:write` | investigator owns the science |
| Submit a description of the study to a committee | ✅ records the submission | committee receives it outside this system |
| **Approve a study** | ❌ **impossible** — no code path, no permission, no column assignment | ethics committee |
| Record the committee's decision | ✅ `research:ethics`, requires `committee_reference`, `decided_at`, `valid_until` | the committee's own record is the authority |
| Enrol a participant | ✅ only with current approval **and** verified research consent **and** canonical patient link | investigator obtains consent |
| Judge an adverse event's severity/relatedness | ✅ records the **investigator's** judgement | clinician |
| Report a serious event to a regulator | ❌ cannot submit | investigator/institution; the reference is then recorded |
| Approve an amendment | ✅ `research:ethics` | committee, where the amendment is material |
| Release a dataset | ✅ `research:data_release` (not held by `researcher`) | data governance authority |
| Grant dataset access to a person | ✅ with named user, purpose, expiry; revocable | data governance authority |

## 3. Enrolment gates (executable rules, in order)

1. `protocol.status = 'active'` — an approved-but-not-activated protocol enrols nobody.
2. **Current ethics**: a submission with `decision IN ('approved','approved_with_conditions')` and `valid_until >= current_date`. Missing or expired ⇒ `DomainError.conflict`.
3. **Verified research consent**: `consent_verified = true` and `consent_id` present; the consent must be `active`, `purpose = 'research'`, belonging to the **same** `patient_id`, and unexpired at the time of linking.
4. **Canonical patient link** present (also a DB `CHECK`).
5. State machine: `screened → eligible → enrolled` (no leap-frogging).

Refusals are tested: no ethics (test 8), no consent (9), treatment-purpose consent (10), other patient's consent (11), expired approval (13).

## 4. Separation of authority (three roles, three powers)

| Power | Holder | Why separated |
|---|---|---|
| Gather data (write protocol, enroll, report AE/deviation) | `researcher` | the person doing the science |
| Authorise (record ethics decision, approve amendments) | `research-ethics-admin` | must not be the person whose study is being approved |
| Publish (release datasets, grant access) | `research-ethics-admin` | must not be the person who benefits from publication |

`cmo` and `admin` hold **read-only** oversight. This is deliberate: a CMO who could enrol would collapse the independence the model depends on.

## 5. Data governance for research

* **Pseudonymity by construction**: study identity is `participant_code`; the MRN never enters a study identifier column.
* **Release barrier**: `CHECK (status = 'draft' OR deidentification <> 'none')` — identifiable data cannot be released, full stop. Release additionally requires current ethics.
* **Access is granted, not implied**: `research_dataset_grants` names a user, a purpose and an expiry, and is revocable (`revoked_at`).
* **Withdrawal ≠ deletion**: withdrawing stops future visits and stamps a reason; collected data and the participation record remain as research evidence.
* **Lineage**: `research_datasets.lineage_note` and `version` are recorded; there is **no automated extraction pipeline** and none is claimed.

## 6. What is deliberately missing (and why that is honest)

| Not implemented | Consequence | Wave |
|---|---|---|
| Ethics **submission** to an external system | submissions are recorded, not transmitted | 9 (needs authority + adapter) |
| eConsent capture UI | consent is created in the existing clinical consent module | 9/12 |
| CRF / CDISC ODM export | no eCRF, no standard export; no conformance claim | 9 later |
| Randomisation / study-arm management | not modelled | 9 later |
| Statistical analysis surface | not modelled | 11 |
| Participant-facing visit reminders | uses existing notifications/referrals; not wired for research | 12 |
| Research funding/grant ledger | stays with Finance OS + Foundation governance | out of sector scope |
| Trial registry interoperability (ClinicalTrials.gov etc.) | **not implemented**; no identifier mapping invented | BLOCKED |

## 7. Regulatory items that are UNVERIFIED (do not treat as facts)

The directive asks for Tanzanian research-governance compliance. This repository can state only what it does; it **cannot** state that its behaviour satisfies a specific instrument without an official source and a human legal reading. Recorded as `UNVERIFIED`:

* Which body is the national research ethics authority for health research, and which institutional committees may approve (the schema models any named committee plus its reference).
* Whether a specific national research registration/clearance is required for particular study types.
* Material-transfer / cross-border rules for research datasets.
* Retention periods for research records and consent evidence.
* Whether GCP alignment requires specific documentation artefacts for each study type.

**No claim of GCP compliance, accreditation or regulatory approval is made anywhere in this deliverable set, and none may be inferred from the fact that the workflow supports GCP-shaped practice.**

## 8. Human decisions required

1. Name the committees and the approval chain actually in use; confirm the `approval_authority` vocabulary.
2. Decide who may hold `research:ethics` and `research:data_release` in each facility.
3. Confirm the retention and destruction policy for research datasets (`retention_until` is a field, not a policy).
4. Decide whether any external ethics/research system will be integrated (Wave 9 second increment).
