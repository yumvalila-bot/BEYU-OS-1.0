# HEALTH OS — Risk Register

**Compiled:** 2026-12-28. Likelihood/impact are engineering judgements, labelled as such. **Clinical risks require qualified clinical review** — the acceptance authority column is the role that must sign, and **none has signed yet**.

Scale: impact 1 (negligible) – 5 (catastrophic); likelihood 1 (remote) – 5 (frequent). Score = impact × likelihood. A score ≥ 15 is a blocker for clinical use.

---

## 1. Clinical and patient-safety risks

| ID | Risk | Cause | Impact | L | Score | Existing controls | Proposed controls | Owner (acceptance authority) | Residual |
|---|---|---|---|---|---|---|---|---|---|
| CR-1 | Patient misidentification | duplicate demographics, shared names, no biometric check | 5 | 3 | **15** | MRN + tenant scoping; reconciliation now **implemented**: four-eyes review, no merge under an open encounter, reversible with audit (19 tests) | biometric/registered-identity verification at registration; duplicate *detection* (still human-supplied) | Medical Records Officer + CMO | **Medium — reduced, not closed** |
| CR-2 | Incorrect patient merge | clerical error | 5 | 2 | ~~10~~ **3** | **Dual control is now code**: proposer ≠ reviewer (enforced against the stored proposer), merge only from an *approved* proposal, refusal while an encounter is open, revert restores the record, every step audited | keep `patient:merge` to two named holders per facility | Clinical Informatics Specialist | **Low** |
| CR-3 | Wrong medication / dispensing error | catalogue errors, look-alike names | 5 | 2 | 10 | `rx:*` separation, pharmacy stock control, `rx:controlled` | barcode administration (not implemented) | Chief Pharmacist | Medium |
| CR-4 | Lost or unverified laboratory result | no verification workflow enforcement in some paths | 4 | 3 | 12 | result/verify routes exist | mandatory verification + critical-result acknowledgement test | Laboratory lead | Medium |
| CR-5 | Untested clinical code (cornea bank, encounters, records) | no in-suite specs (A4) | 5 | 2 | ~~10–15~~ **6** | 55 new in-suite tests (cornea bank 31, encounters 13, records 11); `search` still untested | tests for `search`; clinical review of the new specs | QA Lead + CMO | **Low–Medium — reduced, not closed** |
| CR-6 | Unsafe AI output | hallucinated advice | 4 | 2 | 8 | AI has no clinical write path; cost classes; human review | keep the prohibition; DPIA before any EHR access | AI Safety Officer | Low |
| CR-7 | Clinical documentation loss | silent overwrite / no signed immutability | 4 | 2 | 8 | signatures + `011`; `records` module **untested** | signed-record immutability tests | Clinical Informatics Specialist | Medium |
| CR-8 | Research participant harmed by lapsed ethics approval | no proactive expiry alert (H1 residual) | 4 | 2 | 8 | enrolment gate + expiry date | scheduler alert before expiry; block new enrolment automatically | Research Ethics Administrator | Low-Medium |
| CR-9 | Serious adverse event not escalated | no reminder engine (H4) | 4 | 3 | **12** | required fields; authority reference integrity | escalation SLA + overdue view | Principal Investigator | **Medium — open** |
| CR-10 | Outreach follow-up lost | no recall engine for outreach (H9) | 4 | 3 | **12** | `follow-up-gap` view | chase workflow + referral completion tracking | Outreach Coordinator + CMO | **Medium — open** |
| CR-11 | Screening misattributed to wrong person | anonymous `participant_ref` mis-keyed (H7) | 4 | 2 | 8 | session-scoped ids, verification step | device-side capture with photo-free confirmation; never link anonymous ref to identity without review | Outreach Coordinator | Medium |

## 2. Security and privacy risks

| ID | Risk | Impact | L | Score | Existing | Proposed | Owner | Residual |
|---|---|---|---|---|---|---|---|---|
| SR-1 | Cross-tenant read via a forgotten RLS policy | 5 | 1 | 5 | RLS coverage matrix fails CI | keep the spec as a required gate | DevSecOps | Low |
| SR-2 | Cross-tenant FK write on any child table | 5 | 2 | ~~10~~ **2** | trigger exists for 001–033 and now 054/055 | **migration 057: catalog sweep + FK-aware function + `tenant-parent-trigger-coverage.spec.ts` (9 tests, set derived from the live catalog)** | Healthcare Data Architect | **Low — closed** |
| SR-3 | Research re-identification | 5 | 2 | 10 | pseudonymous codes; no-release of identifiable data | k-anonymity / suppression engine (if datasets are ever released) | Data governance | Medium |
| SR-4 | Foundation/donor data exposure | 4 | 1 | 4 | no data channel exists | keep it that way; any export needs Foundation governance | Foundation governance | Low |
| SR-5 | Offline device compromise | 4 | 2 | 8 | no device store exists yet | device registration/revocation before any client ships | DevSecOps | Low today, rises with a client |
| SR-6 | Secrets in code/logs | 5 | 1 | 5 | scan script (`scan:secrets`), no credentials added | run the scan in CI (currently not executed here) | DevSecOps | Low |
| SR-7 | Licence violation via unexamined reuse | 3 | 2 | 6 | acquisition register; **nothing adopted** | per-adoption legal sign-off (EPL/RAIL/GPL are red lines) | Open-Source Licensing Analyst | Low |
| SR-8 | PHI read path relying on RLS alone (search, patient reads) | 5 | 2 | ~~10~~ **3** | explicit `tenant_id = current_setting('app.tenant_id')` predicates added to `search` and the four `PatientRepository` reads after a superuser-context test returned another tenant's patient (A13) | apply the same explicit predicate to every PHI read path as modules are touched | DevSecOps + Healthcare Data Architect | **Low–Medium — pattern needs propagating** |

## 3. Institutional and governance risks

| ID | Risk | Impact | L | Score | Controls |
|---|---|---|---|---|---|
| IR-1 | Software implied to be an ethics authority | 5 | 1 | 5 | no code path; test-enforced; documented |
| IR-2 | Foundation absorbed into commercial operations | 4 | 2 | 8 | `CHECK` requiring Foundation approval reference; no data channel |
| IR-3 | Fabricated reporting presented as official (MTUHA zeros) | 5 | 2 | ~~10~~ **3** | both MTUHA paths fail closed (`EXTERNAL_UNAVAILABLE`) and now have regression tests; no verified indicator set remains |
| IR-4 | Stale/false security evidence in the repo | 3 | 3 | 9 | regenerated; still needs a CI step that regenerates and diffs |
| IR-5 | Duplicate Health OS created by a future contributor | 3 | 2 | 6 | this audit + capability registry state where the real one is |
| IR-6 | Scope inflation: "modules" that are placeholders inflating counts | 3 | 3 | 9 | registry labels `MISSING`/`PARTIAL` honestly; specialties deliberately not faked |

## 4. Engineering and operational risks

| ID | Risk | Impact | L | Score | Controls |
|---|---|---|---|---|---|
| ER-1 | Backend lint never runs (A1) | 3 | 5 | ~~15~~ **2** | gate repaired (`ESLINT_USE_FLAT_CONFIG=false`), whole backend clean, no auto-fix |
| ER-2 | Root typecheck OOM in CI-like environments (A2) | 3 | 4 | ~~12~~ **3** | `typecheck` script pins a 3200 MB heap; passes in 89 s |
| ER-3 | Full suite cannot run in one process (OOM) | 3 | 4 | 12 | segmented runs (documented) |
| ER-4 | Migration 057 (tenant-parent backfill) is unbuilt | 4 | 3 | ~~12~~ **1** | 057 shipped; roundtrip spec exercises its down path |
| ER-5 | Untested modules ship unnoticed | 4 | 3 | 12 | capability registry flags them; coverage specs now fail when a guard/policy is missing; still no coverage threshold |
| ER-6 | Vendor lock-in | 3 | 2 | 6 | zero external engines adopted; adapters are replaceable |
| ER-7 | Backup/recovery unproven | 5 | 2 | 10 | docs only; **no restore drill evidence** |
| ER-8 | `notifications` stub registered as a module | 1 | 4 | 4 | cosmetic; flagged |

## 5. Financial and supply-chain risks

| ID | Risk | Impact | L | Score | Controls |
|---|---|---|---|---|---|
| FR-1 | Financial fraud via self-approval | 5 | 2 | 10 | segregation attempts in 045/056; **no procurement domain yet** to test it in |
| FR-2 | Inventory manipulation | 4 | 2 | 8 | pharmacy ledger; no procurement/asset domain |
| FR-3 | Payment integration activated without authorisation | 5 | 1 | 5 | not implemented at all |
| FR-4 | Paid AI dependency introduced silently | 3 | 2 | 6 | cost classes disabled by default |

## 6. Top five actions, in order

1. **CR-1 residual** — duplicate *detection*. The merge machinery now exists and is safe; what is still human is noticing that two records are the same person. Wave 2 work, not a quick fix, and not something to fake with a fuzzy score.
2. **SR-8 propagation** — the explicit tenant predicate pattern should reach every PHI read path, not just the five touched here.
3. **CR-9 / CR-10** — escalation and recall workflows for adverse events and outreach follow-ups.
4. **CR-3 / CR-4** — medication and laboratory verification paths.
5. **ER-7** — a restore drill with evidence; a rollback that has never been rehearsed is a plan, not a control.

*(Items 2–4 of the previous list — broken gates, MTUHA zero-on-failure, migration 057 — are closed; see §7.1 of the audit.)*

## 7. Acceptance statement

**Update (second commit):** SR-2, ER-1, ER-2, ER-4, IR-3, A11 and A12 were remediated with tests. **Update (third commit):** CR-1 and CR-2 improved by the merge implementation (19 tests); SR-8 added and closed at source. Their scores above are the post-fix engineering assessment; they are *not* institutional acceptances either.

No risk in this register has been formally accepted. Several are marked "Low" because a control exists and is tested — that is an engineering assessment, **not** an institutional risk acceptance. The CMO, CTO, DPO and General Counsel must each sign the rows in their column before this sector is used on real patients.
