# HEALTH OS — Clinical Safety Case (research & outreach increment)

**Scope:** the clinical hazards introduced or affected by migrations 054–056. This is a hazard analysis, not a certification. Clinical risks require **qualified clinical review** — the owners named here are review *roles*, and none has yet signed this document.

---

## 1. Hazard log

Severity × likelihood use a 5×5 matrix (Catastrophic…Negligible × Frequent…Remote). "Control" states whether the control is a **schema constraint** (cannot be bypassed by code), a **service rule**, or a **process** control (relies on people).

| ID | Hazard | Cause | Impact | Sev | Lik | Control | Residual |
|---|---|---|---|---|---|---|---|
| H1 | **Participant enrolled without valid ethics approval** | study opened early; approval lapsed mid-study | Unethical exposure of people to research procedures | Catastrophic | Remote | **Schema + service**: no `approved` decision ⇒ enrolment refused; expired `valid_until` ⇒ refused; protocol must be `active` | Low — lapsed approvals surface only when an enrolment is attempted (no proactive alert yet) |
| H2 | **Research consent is actually treatment consent** | reuse of the clinical consent row | Unauthorised research use of patient data | Major | Possible | **Service**: `purpose='research'` enforced; wrong-patient consent refused; expiry re-checked | Low |
| H3 | **Identifiable research data released** | careless export | Privacy breach, re-identification | Catastrophic | Remote | **Schema**: `deidentification='none'` cannot leave `draft`; release needs `research:data_release` (researcher lacks it) + current ethics | Low — an authorised release of pseudonymized data can still be re-identified by a determined recipient (out of scope; contract-based) |
| H4 | **Serious adverse event not escalated** | AE recorded but never reported to authority | Regulatory breach; participant harm continues | Major | Possible | **Service**: `authority_report_required`; a claimed report needs `authority_reference`. **No reminder/escalation engine exists** | **Medium — open gap** |
| H5 | **AE causality fabricated or mis-attributed** | a user sets `relatedness` without clinical basis; or an AI writes it | Wrong safety conclusion | Major | Unlikely | **Schema** constrains the vocabulary; the AI module has **no route** to this service; every write is audited with the actor | Low |
| H6 | **Screening recorded without consent** | field worker in a hurry | Unconsented data capture | Major | Possible | **Service + schema**: refused unless `declined` | Low |
| H7 | **Screening finding attributed to the wrong person** | anonymous `participant_ref` mis-keyed | Wrong follow-up for the wrong human | Major | Possible | `participant_ref` is local to a session; linkage to a patient is explicit; verification step exists | **Medium** — no duplicate/demographic check on anonymous refs by design (they carry no demographics to check) |
| H8 | **Referral claimed but never made** | `referred=true` without a referral | Patient told "we referred you"; nobody did | Major | Unlikely | **Schema**: `NOT referred OR referral_id IS NOT NULL`; referral must exist for the same patient | Low |
| H9 | **Follow-up silently dropped** | outreach screens, asks for recall, nobody closes it | Lost to follow-up | Major | Possible | `follow-up-gap` view lists them; **no automated chase** | **Medium — open gap** |
| H10 | **Offline batch duplicates a result** | device retry | Two results for one person → wrong clinical picture | Minor–Major | Possible | **Schema**: unique `(tenant, session, client_capture_id)`; tested convergence | Low |
| H11 | **Offline batch silently loses data** | rejection without notice | Missing results in a campaign | Major | Possible | Rejections are returned per item with reasons; batch is bounded | Low — the client does not yet exist to honour the response |
| H12 | **Foundation programme approved by commercial staff** | boundary erosion | Institutional-integrity breach | Major | Unlikely | **Schema**: `foundation_approval_ref` mandatory; actors recorded | Low |
| H13 | **Precise household geolocation accumulated** | careless site creation | Privacy / targeting risk | Major | Unlikely | **Schema**: coordinates refused unless `geo_precision='point'` | Low |
| H14 | Untested clinical code elsewhere (cornea bank, encounters, records) | no specs | Unknown | Catastrophic | Unknown | none | **High — open, pre-existing (A4/P3)** |
| H15 | MTUHA report reports zeros on query failure | swallowed error | Public-health misstatement | Major | Possible | Both paths throw `EXTERNAL_UNAVAILABLE`; regression-tested | **Low — verified, now tested (P2)** |
| H16 | **Wrong patients merged** (one human's history re-pointed onto another) | clerical error during duplicate clean-up | Treatment given against the wrong record; blood group / allergy mismatch | Catastrophic | Possible | **Four-eyes**: proposer ≠ reviewer, checked against the stored proposer; merge only from an approved proposal; same-tenant, both active; **refused while either record has an open encounter**; `matched_on`/`match_score` are recorded human evidence | **Low–Medium** — detection of duplicates is still human; nothing scores candidates automatically |
| H17 | **A merge that cannot be undone** | tooling without revert | Permanent loss of the pre-merge record layout | Major | Unlikely | Revert restores the voided record exactly and is itself audited (`patient.merge.revert`); a revert requires a reason | **Low** |
| H18 | Merge used as a route to another tenant's record | cross-tenant lookup | Privacy breach | Catastrophic | Remote | Tenant mismatch is reported as `NOT_FOUND`, indistinguishable from a missing id; RLS plus an explicit tenant predicate | **Low** |

## 2. Controls that are structural (the strongest kind)

1. `CHECK (status NOT IN ('enrolled','active','completed') OR patient_id IS NOT NULL)`
2. `CHECK (status NOT IN ('enrolled','active','completed') OR consent_id IS NOT NULL)`
3. `CHECK (decision = 'pending' OR (decided_at IS NOT NULL AND committee_reference IS NOT NULL))`
4. `CHECK (status = 'draft' OR deidentification <> 'none')`
5. `CHECK (NOT foundation_programme OR foundation_approval_ref IS NOT NULL)`
6. `CHECK (NOT referred OR referral_id IS NOT NULL)`
7. `UNIQUE (tenant_id, session_id, client_capture_id)`
8. RLS + tenant-parent triggers on all 13 new tables (proven as a non-owner role)

A service-only rule can be bypassed by a future script; a `CHECK` cannot.

## 3. Human authority — non-negotiable statements

* BEYU software **cannot** approve a study, and no permission exists that would let it. Ethics decisions are recorded facts about an external committee.
* NOELIA has no route to any research or outreach table. It cannot enrol, triage, judge causality, close an AE, release a dataset, or approve a programme.
* Every clinical judgement field (`severity`, `relatedness`, `outcome`, `result_classification`) is a **recorded human judgement** by an authenticated actor captured in the audit chain.
* No automated clinical decision is taken anywhere in the new code. There is no scoring, no triage, no triage-equivalent heuristic.

## 4. Known-unsafe-to-automate list (enforced)

| Act | Offline? | By AI? | Executable today? |
|---|---|---|---|
| Enrol a participant | No | No | only online, permissioned, gated |
| Record an ethics decision | No | No | only online, `research:ethics` |
| Release a dataset | No | No | only online, `research:data_release` + current ethics |
| Approve an outreach programme | No | No | only online, `outreach:approve` |
| Merge patient identities | No | No | online only; `patient:merge`; four-eyes required; refused under an open encounter |

## 5. Review requirements before any clinical use

1. **Clinical reviewer** (CMO/named clinician) to sign H1–H13 with residual-risk acceptance, especially H4/H7/H9.
2. **Ethics reviewer** to confirm the approval-recording model matches the committees actually used.
3. **Data-protection reviewer** to accept the pseudonymity and geography posture.
4. Open H14/H15 must be closed or explicitly accepted by the CMO before this sector is used clinically at all — they predate this change and are the largest clinical risks in the audit.
