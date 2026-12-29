# HEALTH OS — Data Governance

**Measured:** 2026-12-28. Covers the 13 new tables and the rules they impose on the data already in the sector.

---

## 1. Data classification (as applied)

| Class | Examples in the new domains | Handling |
|---|---|---|
| `INTERNAL` | programme name, site ward, session schedule, services offered | tenant-scoped, audited, no special export control |
| `CONFIDENTIAL` | research participation link, screening result | tenant-scoped, audited, identity minimised |
| `RESTRICTED` | ethics decisions, adverse events, datasets and grants | as above + role-separated permissions |
| `HIGHLY_RESTRICTED` | participant ↔ patient linkage (the join that re-identifies a study subject) | `HIGHLY_RESTRICTED` on the participant event family; column not exposed in board/aggregate views |

Domain events carry the classification (`CONFIDENTIAL` / `RESTRICTED`) into the outbox so a downstream consumer cannot claim it did not know.

## 2. Minimisation rules actually enforced

| Rule | Where |
|---|---|
| No MRN in a study identifier | `participant_code` is the study id; `patient_id` is a separate nullable FK |
| Anonymous screening is a first-class case | `outreach_screenings.participant_ref` (no name field exists at all) |
| No precise location by default | `outreach_sites.geo_precision` + coordinate `CHECK` |
| Aggregates only for dashboards | `research.board()`, `ethicsCurrency()`, `programmeBoard()`, `followUpGap()` return counts/ids, never names |
| No identifiable dataset release | `research_datasets` `CHECK` |
| No unnecessary funder/donor linkage | `funder_name` on a programme is a label, not a data-sharing channel |

## 3. Retention and lifecycle

| Data | Lifecycle in code | Policy owner |
|---|---|---|
| Protocol, amendments, ethics decisions | never hard-deleted; `voided_at` soft delete; version bumps on safety amendments | Research governance |
| Participants | withdrawal **annotates**, never deletes; visits cancelled to `withdrawn` | Research governance + ethics |
| Adverse events | append-only in practice (`status` moves; rows persist) | Clinical safety |
| Datasets | `draft → approved → released → withdrawn/destroyed` | Data governance |
| Dataset grants | revocable with `revoked_at`, `valid_until` | Data governance |
| Programmes / sessions / screenings | soft delete; `synced_at` preserved as receipt evidence | Public health |

`retention_until` exists on datasets; **no automated retention enforcement exists anywhere in the sector** (pre-existing gap, recorded in the risk register). Retention *policy* is an institutional decision, not a schema decision.

## 4. Provenance and lineage

* Every row carries `created_by` / `updated_by` / `correlation_id` / timestamps.
* Every mutation is in the hash-chained audit log within the same transaction.
* Offline-captured screenings carry `offline_captured`, `client_capture_id` and `received_at` — so a reviewer can distinguish a field capture from a live one forever.
* Dataset rows carry `lineage_note` and `version`; **lineage is documented by humans, not computed** — there is no ETL to trace.

## 5. Cross-tenant and cross-facility data movement

* Cross-tenant: **denied by RLS**, proven by a non-owner adversarial spec (read, insert-FK and update).
* Cross-facility inside one tenant: permitted where the role and permissions allow; the sector has facility scoping in several domains but **not uniformly** (pre-existing finding).
* Foundation / donor: **no data channel exists** in code. A Foundation programme stores an approval reference and a funder *label*; it stores no beneficiary list and no export path.
* Research datasets: released only inside the tenant, to named users, with purpose and expiry.

## 6. De-identification posture (stated precisely)

`deidentification` is a **declared** property with a database constraint on release, not a computed guarantee:

* `pseudonymized` — direct identifiers removed, a study key remains (re-identification possible by a key holder). Permitted for release.
* `anonymized` — declared as having no re-identification path. Permitted for release, but **the system does not verify the claim**.
* `none` — cannot leave `draft`, ever.

There is **no de-identification engine, no k-anonymity check, no suppression logic** in this codebase. Anyone who needs one must build and validate it; it must not be implied by the schema.

## 7. Data quality controls

| Control | Effect |
|---|---|
| Enumerated vocabularies in `CHECK`s | no free-text severity/relatedness/classification drift |
| Date-order checks (`valid_until >= valid_from`, `identified_on >= occurred_on`, `planned_end >= planned_start`) | no impossible timelines |
| Uniqueness on `(tenant, protocol, participant_code)` and `(tenant, session, client_capture_id)` | no duplicate study subjects / replayed captures |
| Consent re-verification at point of use | no stale consent is trusted |
| Aggregate views compute referral/follow-up gaps server-side | numbers are derived from rows, not typed in |

## 8. What would breach this document

Copying a screening result into a spreadsheet and emailing it; mapping `participant_code` to MRN outside the audit chain; creating a second "research" list in the frontend mock data; granting a dataset to a shared account; adding a precise GPS field without declaring `geo_precision='point'`. Each of these is a governance incident, not a feature request.
