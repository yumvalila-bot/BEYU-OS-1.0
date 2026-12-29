# HEALTH OS — Integration Map

**Measured:** 2026-12-28. Every integration below is classified by what it can actually do today, not by what it is designed to do.

Legend: `LIVE` = exercised end-to-end against a real peer · `CONTRACT` = adapter/interface exists, peer unconfigured, **disabled** · `BLOCKED` = peer or authority missing · `NOT PRESENT`.

---

## 1. Internal BEYU integrations

| Integration | Direction | Mechanism | Status | Evidence |
|---|---|---|---|---|
| Health → BEYU OS (federation read) | outbound SQL, read-only | dedicated `beyu_health_federation_reader` role, column-minimised grants, RLS-bound | **CONTRACT** (role + grants provisioned by migrations 032/048/049; no live BEYU database in this environment) | `scripts/federation/*`, `federation-privilege.spec.ts` |
| Health → Finance OS (posting) | outbound | `integrations/beyu/finance/*` with **fail-closed CAP_POSTING** | **CONTRACT / BLOCKED** — no production posting; no sandbox peer contacted | `integrations/beyu/*` specs |
| Health → HCM OS (credential/scope) | outbound | `integrations/beyu/hcm/hcm.adapter.ts` + `hcm-authorization.guard.ts` | **CONTRACT** — `@RequireHcmPractitioner` endpoints report `EXTERNAL_BLOCKED` in the tier registry (24 endpoints) | `hcm.adapter.spec.ts`, `hcm-bypass-production-guard.spec.ts` |
| Health → Governance OS | outbound | `integrations/beyu/governance/*`, `@RequiresGovernance` | **CONTRACT** | `beyu-integration.spec.ts` |
| Health → Tax adapter | outbound | `integrations/beyu/tax/*` | **CONTRACT** | same suite |
| Health → BEYU OS events | outbound | transactional outbox + dispatcher (retry, backoff, DLQ, lease claiming) | **CONTRACT** — publisher is exercised; transport is not | `events/*` 4 specs |
| NOELIA / HIVE | outbound only | `modules/ai` tool registry, cost classes, human review | **CONTRACT** — all tools fail closed; **no route from research or outreach** | `ai-governance.fail-closed.spec.ts` |

**Invariant:** no integration writes directly into another domain's tables. Health→BEYU is read-only; everything else is outbound through adapters/outbox.

## 2. Healthcare interoperability standards

| Standard | What exists | Status | What is missing before it can be claimed |
|---|---|---|---|
| **FHIR R4** | `modules/fhir` (627 lines + spec): canonical row → resource mapping for Patient, Encounter, Observation, Condition, Procedure, MedicationRequest, DiagnosticReport, Consent, Provenance, AuditEvent; adapter contract | **CONTRACT** | Live server, `$validate` conformance against official profiles, terminology binding, and a peer |
| **HL7 v2** | `modules/interop/hl7v2` parser + spec | **PARTIAL** — parser only, no controller, no MLLP listener | Transport, ACK semantics, mapping to canonical model |
| **DICOM / DICOMweb** | `modules/interop/dicom` validator + `040_imaging_dicom` (study metadata) | **PARTIAL** — no storage engine, no DICOMweb endpoint, no viewer | A DICOM server (out-of-process) and a viewer (see open-source register) |
| **ICD-10 / ICD-11** | `modules/terminology` registry | **PARTIAL** — no coded content bundled (licensing unresolved) | Licence + coding workflow |
| **LOINC** | terminology registry | **NOT PRESENT** as content | LOINC licence + test catalogue binding |
| **SNOMED CT** | none | **BLOCKED** | National affiliate licence |
| **DHIS2** | adapter registry entry, disabled | **BLOCKED** | Official indicator mapping, destination, credentials, authority |
| **MTUHA** | `modules/mtuha` engine + `008`/`051` tables | **PARTIAL — SECURITY RISK (A7)**: query failure currently yields zeros | Fix zero-on-failure; obtain official forms; separate internal aggregates from official codes |
| **CDISC (SDTM/ODM)** | none | **NOT PRESENT** | Standards work in Wave 9 later increment; no conformance claim may be made |
| **OpenAPI** | NestJS Swagger decorators + `API_GUIDE.md` | **CONTRACT** | Published schema artefact + contract tests per client |
| **ClinicalTrials.gov / research registries** | **none — deliberately** | **NOT PRESENT** | A separate, authorised adapter; research AEs record an authority reference supplied by a human |

## 3. Domain-to-domain flows inside the sector

```mermaid
graph LR
  REG["patients (004)"] --> ENC["encounters (004)"]
  REG --> RES["research_participants (054)"]
  CON["consents (009)"] --> RES
  CON --> SCR["outreach_screenings (055)"]
  REG --> SCR
  ENC --> VIS["research_visits (054)"]
  SCR --> REF["referrals (035)"]
  SCR --> FU["followups (034)"]
  RES --> AE["research_adverse_events (054)"]
  RES --> DS["research_datasets (054)"]
  ENC --> DOC["clinical_documents (034)"]
  DOC --> ETH["research_ethics_submissions (054)"]
```

Read this as: **every arrow points from a canonical owner to a consumer.** Nothing in 054/055 is an owner of identity, consent, referral, recall, clinical fact, document or money.

## 4. Failure behaviour per integration (required, recorded)

| Integration | Failure mode | Behaviour today | Required before production |
|---|---|---|---|
| BEYU federation read | BEYU DB unreachable | Health keeps serving from its own store; no partial cross-read | Health-check + alerting on federation lag |
| Finance posting | Finance unavailable | **Fail closed** — nothing is marked settled | Reconciliation runbook + replay test |
| HCM credential check | HCM unavailable | Fail closed on privileged clinical write (guard denies) | Degraded-mode policy needs institutional sign-off |
| Outbox dispatch | BEYU OS unreachable | Retries with backoff, then dead-letter; **business row already committed** | DLQ monitoring + replay procedure (exists: `outbox:replay`) |
| NOELIA | Unavailable/over cost class | Tool unavailable; no fallback to another model | Keep it that way |
| DHIS2 | n/a | Adapter disabled — a report cannot be "sent" that never was | Mapping + credentials + authority |

## 5. Integration ownership

Every integration above has a named **owner class**, not an individual: Federation/infra → DevSecOps Engineer; Finance posting → Financial Systems Architect; HCM → Healthcare Workforce architect; FHIR/HL7/DICOM → Interoperability Engineer; DHIS2/MTUHA → Public Health Informatics Architect; NOELIA/HIVE → AI Governance Architect. An integration without an owner class is a defect; none is currently unowned.

## 6. What this change added to the map

Two outbound event families (`health.research.*`, `health.outreach.*`) and five new inbound-reference edges (participants → patients/consents; visits → encounters; screenings → patients/consents/referrals/followups; ethics → clinical_documents). No new external peer, no new credential, no new network path.
