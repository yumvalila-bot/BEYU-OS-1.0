# HEALTH OS — Implementation Roadmap

**As at:** 2026-12-28. Wave numbering follows the directive. "Status" describes what exists **in this branch after this change**, not ambition. Any wave not marked complete is incomplete; no wave is claimed as done because a document was written.

---

## 1. Wave status

| Wave | Content | Status after this change | Evidence |
|---|---|---|---|
| **0** | Repository discovery, baseline, capability registry, architecture | **COMPLETE for this audit cycle** | `HEALTH_OS_CURRENT_STATE_AUDIT.md`, `_CAPABILITY_REGISTRY`, `_GAP_ANALYSIS`, `_TEST_EVIDENCE`; 751-test baseline, 801-test post-change |
| **1** | Security, tenant isolation, patient identity, audit, consent | **MOSTLY PRE-EXISTING / PARTIAL** | RLS + audit + consent verified; patient merge untested (P10); tenant-parent gap for 034–053 (G3) |
| **2** | Core EHR, appointments, OPD/IPD, hospital administration | **PARTIAL** | appointments/capacity verified; encounters/records/clinical write paths incomplete or untested (P1, P3) |
| **3** | Nursing, clinical departments, emergency, theatre | **PARTIAL–VERIFIED** | theatre/emergency/nursing verified by spec; specialty templates absent; only ophthalmology exists as a specialty module |
| **4** | FHIR, laboratory, diagnostics | **CONTRACT ONLY** | FHIR mapper + spec, lab workflow + spec, no peer/live validation |
| **5** | DICOM, PACS, radiology viewer | **NOT DONE** | metadata + validator only; no engine, no viewer |
| **6** | Pharmacy, inventory, procurement, supply chain | **PARTIAL / MISSING** | pharmacy stock yes; **procurement absent** (P4) |
| **7** | Billing, insurance, Finance OS, reconciliation | **PARTIAL** | billing/insurance models + specs; posting fail-closed; **no reconciliation evidence** |
| **8** | Biomedical assets, maintenance, workforce | **MISSING / PARTIAL** | workforce tables (`041`) + HCM adapter; **asset lifecycle absent** (P4) |
| **9** | Clinical research, ethics, trials | **FIRST INCREMENT DONE** | migrations 054/056, `modules/research`, 25 tests. Not done: UI, eCRF/CDISC, arms/randomisation, registry interop, ethics transport |
| **10** | Community outreach, public health, MTUHA | **FIRST INCREMENT DONE (outreach)** | migration 055, `modules/outreach`, 19 tests. **MTUHA mapping BLOCKED**, engine defect open (P2) |
| **11** | NOELIA research intelligence, governed AI | **NOT STARTED (by design)** | governance exists; no capability authorised; no external skill adopted |
| **12** | Patient portal, mobile, offline sync | **NOT STARTED** | portal partial (`043`); offline = server contract only (P5) |
| **13** | Enterprise analytics, performance, resilience | **PARTIAL** | dashboards are static demo data (P11); performance spec exists; no production tuning |
| **14** | End-to-end validation, security testing, readiness | **NOT DONE** | no pentest, no restore drill, no clinical sign-off |

## 2. What this change delivered, precisely

```mermaid
graph LR
  M054["054 research schema<br/>9 tables"] --> S1["research.service.ts"]
  M055["055 outreach schema<br/>4 tables"] --> S2["outreach.service.ts"]
  M056["056 permissions<br/>12 perms · 3 roles"] --> P["permissions.ts (parity)"]
  S1 --> C1["research.controller.ts<br/>30 routes"]
  S2 --> C2["outreach.controller.ts<br/>16 routes"]
  C1 --> A["app.module.ts"]
  C2 --> A
  S1 --> T1["25 tests"]
  S2 --> T2["19 tests"]
  M054 --> T3["6 isolation tests (non-owner role)"]
  M055 --> T3
  K["resource-kit.newReference()"] --> S1
  K --> S2
```

## 3. Next increments, dependency-ordered

### Increment A — finish Wave 9/10 (no new external dependency)
1. Research UI (protocol list/detail, ethics panel, participant enrolment wizard, AE form, dataset release gate) + outreach UI (programme board, session capture, screening entry, sync status).
2. Dedicated tests for research visits and for the follow-up gap path.
3. Ethical/consent capture flow reuse from `consent` module (UI only; no new model).
4. Proactive ethics-expiry alert (closes H1/CR-8 residual) and AE escalation SLA (CR-9).

### Increment B — close the audit's top defects — **DELIVERED (second commit)**
5. ~~**Migration 057**: catalog-wide re-attachment of `ensure_tenant_parent_match()`~~ — **done, and the function was generalised**: it now walks the table's real foreign keys instead of only `patient_id`/`parent_id`. 9 tests.
6. ~~**MTUHA zero-on-failure**~~ — the paths already failed closed; both now have regression tests (2). Provenance labelling of MTUHA output remains open.
7. ~~**CLI/CI gate repairs**~~ — **done**: backend `lint` runs (`ESLINT_USE_FLAT_CONFIG=false`, non-mutating) and is clean; root `typecheck` pins a 3200 MB heap and passes.
8. ~~Tests for `cornea-bank`, `encounters`, `records`, `interop`~~ — **done**: 55 new in-suite tests (`interop` and a root-level cornea-bank suite already existed; `encounters` and `records` had none).
9. ~~Audit atomicity for clinical writes (P1)~~ — **not reproducible**: already single-transaction and already tested. Corrected, no code change.
10. ~~`search` module tests~~ / ~~patient merge/unmerge end-to-end (P10)~~ — **done** (third commit): 6 + 19 tests. Merge was unimplemented, not merely untested; it now has four-eyes review, no-merge-under-open-encounter, and an audited revert. The search spec found A13 (RLS-only PHI read path), fixed at source.
11. Still open from this wave: MTUHA indicator provenance, duplicate *detection* (the merge machinery exists; noticing two records are one person is still human).

### Increment C — the two genuinely missing operational domains
10. Procurement & supply chain (requisition → approval → PO → goods receipt → stock → expiry/recall) with segregation of duties, BEYU-native, informed by — not copied from — OpenBoxes (EPL-1.0).
11. Biomedical asset lifecycle (register, maintenance, calibration, downtime, lifecycle cost) with Finance OS integration through governed interfaces.

### Increment D — interoperability and imaging (requires external authority/credentials)
12. FHIR conformance run against HAPI validator in CI (Amendment-free; Apache-2.0 tool, CI-only use).
13. DICOM server out-of-process + DICOMweb + OHIF viewer (licence re-verification of Orthanc mandatory first).
14. DHIS2 adapter activation — only after official indicator mapping and credentials.

### Increment E — offline and engagement
15. Device registration/revocation, encrypted local store, conflict policy — the server contract already exists and must not be bypassed.
16. PWA/Flutter client for outreach capture.
17. Patient portal completion and Kiswahili/accessibility work (currently UNVERIFIED).

## 4. Sequencing rules

* No wave may start by cloning an external engine (register decisions are binding until re-reviewed).
* Any schema change is additive with a `down.sql`; no historical migration is edited.
* Every new domain must ship with: permission(s) seeded in parity, RLS + tenant-parent trigger, audit-in-transaction, and at least one adversarial isolation test. **This is the definition of done used for 054/055.**
* Nothing in waves 9–14 may bypass the ethics/enrolment/release gates already implemented.

## 5. Estimation discipline

No cost or schedule figures are given: this repository contains no velocity data and inventing one would be exactly the unsupported projection the directive forbids. What can be stated is **dependency order** and **relative size** (Increment A > B > C > D > E).

## 6. Deliverable index (directive §42)

| # | Required deliverable | Location |
|---|---|---|
| 1 | Executive summary | `HEALTH_OS_EXECUTIVE_SUMMARY.md` |
| 2 | Current-state audit | `HEALTH_OS_CURRENT_STATE_AUDIT.md` |
| 3 | Capability registry | `HEALTH_OS_CAPABILITY_REGISTRY.md` |
| 4 | Gap analysis | `HEALTH_OS_GAP_ANALYSIS.md` |
| 5 | Target architecture | `HEALTH_OS_TARGET_ARCHITECTURE.md` |
| 6 | Domain model | `HEALTH_OS_DOMAIN_MODEL.md` |
| 7 | Integration map | `HEALTH_OS_INTEGRATION_MAP.md` |
| 8 | Open-source register | `HEALTH_OS_OPEN_SOURCE_REGISTER.md` |
| 9 | Licence register | `HEALTH_OS_LICENSE_REGISTER.md` |
| 10 | Security architecture | `HEALTH_OS_SECURITY_ARCHITECTURE.md` |
| 11 | Clinical safety case | `HEALTH_OS_CLINICAL_SAFETY_CASE.md` |
| 12 | Research governance | `HEALTH_OS_RESEARCH_GOVERNANCE.md` |
| 13 | Outreach architecture | `HEALTH_OS_OUTREACH_ARCHITECTURE.md` |
| 14 | Tanzania localisation | `HEALTH_OS_TANZANIA_LOCALIZATION.md` |
| 15 | NOELIA/HIVE integration | `HEALTH_OS_NOELIA_HIVE_INTEGRATION.md` |
| 16 | Data governance | `HEALTH_OS_DATA_GOVERNANCE.md` |
| 17 | Risk register | `HEALTH_OS_RISK_REGISTER.md` |
| 18 | Roadmap | this document |
| 19 | Test evidence | `HEALTH_OS_TEST_EVIDENCE.md` |
| 20 | Deployment readiness | `HEALTH_OS_DEPLOYMENT_READINESS.md` |

(Names use the directive's `HEALTH_OS_*` scheme; the four separately-named registers in §§7–8 of the brief are consolidated into #8 and #9 with an explicit decision per repository.)
