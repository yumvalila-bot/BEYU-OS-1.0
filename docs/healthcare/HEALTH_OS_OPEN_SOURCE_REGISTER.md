# HEALTH OS — Open-Source Acquisition Register

**Verification date:** 2026-12-28 UTC · **Method:** every candidate queried through the GitHub REST API (`repos/{owner}/{repo}`), then, where the API reported `NOASSERTION`, the licence **file text** was fetched and read (`repos/{owner}/{repo}/license`). No README claim was accepted as evidence. `pushed_at`, stars, archive state and default branch are API values at that timestamp — they are facts about that moment, not a maintenance forecast.

**Headline: no candidate was adopted as a dependency.** Reasons are per-row; the two dominant ones are (a) BEYU already implements the capability (see capability registry), and (b) licence incompatibility with the sector's declared **AGPL-3.0** (`sectors/health/backend/package.json`).

Decision vocabulary (directive §8): **A** adopt as bounded engine · **B** extract selected components · **C** reimplement BEYU-native · **D** integrate through adapter · **E** research only · **F** reference only · **G** defer · **H** reject.

---

## 1. Group A — Clinical and hospital systems

### 1.1 OpenMRS — `openmrs/openmrs-core`
* **Verified:** Java · licence file = **Mozilla Public License 2.0** (API returns `NOASSERTION`/"Other"; the licence text was read) · 2,036★ · default `master` · `pushed_at` **2026-12-27** · not archived · 395 open issues · ~248 MB.
* **Assessment:** mature, actively maintained, MPL-2.0 (file-level copyleft; combinable with AGPL-3.0 while MPL files stay MPL). Architecture is Java/Spring + its own concept dictionary — a different runtime from this NestJS/PostgreSQL sector.
* **Decision: F (reference only) + C for any concept adopted.** Rationale: BEYU already has its own patient/encounter/observation model (`004`, `005`) and a canonical concept/terminology registry (`modules/terminology`, `047`). Importing OpenMRS would create a second patient master and a second concept dictionary — the exact duplication the directive forbids. Studied for encounter/order semantics; no code copied.

### 1.2 Danphe EMR — `opensource-emr/hospital-management-emr`
* **Verified:** JavaScript · **MIT** · 554★ · `pushed_at` **2024-09-02** (~16 months stale) · not archived · 25 open issues · ~458 MB.
* **Assessment:** the closest functional analogue to a full hospital-operations suite (registration, OPD/IPD, billing, lab, radiology, inventory). Stale for a domain where currency matters.
* **Decision: F (reference only).** Used as an **operational benchmark** for coverage comparison (see capability registry §3), not as code. MIT would permit reuse, but the stack (PHP/JS monolith) does not fit, and BEYU's theatre/emergency/insurance modules already exceed its depth.

### 1.3 Hospital Management System — `kishan0725/Hospital-Management-System`
* **Verified:** PHP · **no licence detected** (`license: NONE` — the absence of a licence means **all rights reserved**, not "free") · 763★ · `pushed_at` **2024-10-07** · 60 open issues.
* **Decision: H (reject).** No licence = no permission to reuse. Educational CRUD project; no clinical-safety controls, no tenancy, no audit. Nothing to extract.

### 1.4 OpenEyes — official source of record
* **Directive URL** `https://openeyes.apperta.org/` is a product site. The **verified source repository** is **`AppertaFoundation/openeyes`** · **AGPL-3.0** · 110★ · default `master` · `pushed_at` **2026-08-28** · not archived. (The `openeyes/*` org holds event modules such as `OphCiExamination`, several marked `DEPRECATED` and `NOT IN USE`, with **no detected licence** on the module repos — a per-module licence audit would be mandatory before any reuse.)
* **Assessment:** AGPL-3.0 matches the sector's own licence, so licence compatibility is not the blocker; runtime and data model are (PHP/Yii + MySQL, its own patient model).
* **Decision: F (reference only).** BEYU's ophthalmology module already implements exam, refraction versions (`050`) and optical dispensing safety (`053`), with RLS isolation tests. OpenEyes is the specialty **benchmark**, explicitly not the foundation of Health OS.

## 2. Group B — Interoperability

### 2.1 HAPI FHIR — `hapifhir/hapi-fhir`
* **Verified:** Java · **Apache-2.0** · 2,472★ · `pushed_at` **2026-12-22** · 1,823 open issues · ~1 GB repo.
* **Decision: F (reference), with D available later.** Rationale: licence-compatible (Apache-2.0 → AGPL-3.0 is permitted), and it is the strongest FHIR conformance reference. But adopting it means a JVM service beside the NestJS gateway for a mapper that already exists (`modules/fhir`, 627 lines + spec). Recommended future path: use HAPI **Validator** against BEYU-generated resources in CI (a conformance oracle, not a runtime dependency), then a standalone adapter if real peer exchange is authorised.

### 2.2 OpenHIM — `jembi/openhim-core-js` (verified official; `jembi/openhim-core` returned 404)
* **Verified:** **MPL-2.0** · 98★ · `pushed_at` **2026-09-25** · console at `jembi/openhim-console` (MPL-2.0).
* **Decision: G (defer) / D if a national HIE is authorised.** It is a mediation layer, not a clinical system. Adopting it before there is an exchange counterparty would add an operational component with no traffic. Note the directive's `jembi/openhim-core` path is not the canonical repository.

### 2.3 Android FHIR SDK — `google/android-fhir`
* **Verified:** Kotlin · **Apache-2.0** · 615★ · `pushed_at` **2026-03-25**.
* **Decision: E/G (defer, evaluation only).** Relevant only to a future Android offline client. BEYU's mobile surface is Flutter (`mobile/flutter/`), so the SDK is not directly usable; the **offline FHIR synchronisation pattern** is the transferable idea, and the outreach batch-sync contract already borrows its idempotency discipline.

### 2.4 Snowstorm — `IHTSDO/snowstorm`
* **Verified:** Java · licence file = **Apache-2.0** (API: `NOASSERTION`) · 408★ · `pushed_at` **2026-12-10**.
* **Decision: G/H (defer; adopt only with a SNOMED licence).** **The software licence is not the terminology licence.** SNOMED CT use in Tanzania requires an affiliate/member licence from the national release centre; without it, loading any SNOMED content is a licence breach regardless of the Apache-2.0 code licence. Explicitly `UNVERIFIED` here.

## 3. Group C — Laboratory

### 3.1 OpenELIS Global — `I-TECH-UW/OpenELIS-Global-2` (verified official; `openelis-global.org` is the project site)
* **Verified:** Java · **MPL-2.0** · 326★ · default `develop` · `pushed_at` **2026-12-28** (same day) · 443 open issues.
* **Decision: F (benchmark), D if analyser interfacing is ever needed.** BEYU's `modules/laboratory` covers ordering→accession→result→verify; the genuine gap is **equipment/analyser interfacing and QC**, which OpenELIS has solved. Adopting a second LIS would duplicate the system of record; an out-of-process analyser middleware integration is the only defensible shape.

## 4. Group D — Medical imaging

### 4.1 Orthanc
* **Directive URL `https://github.com/orthanc-server/orthanc` returned HTTP 404 on 2026-12-28.** The `orthanc-server` organisation publishes `orthanc-explorer-2` (**AGPL-3.0**), `orthanc-advanced-storage` (**AGPL-3.0**), `orthanc-worklists` (**AGPL-3.0**), `orthanc-pixels-masker` (**GPL-3.0**), `orthanc-builder` (AGPL-3.0). Search also surfaces `jodogne/Orthanc` (**GPL-3.0**, last push 2020-06-30).
* **Assessment:** the actual DICOM server's canonical repository could **not be verified** — this is recorded as an unresolved fact rather than guessed at. Both candidate licences (AGPL-3.0 / GPL-3.0) forbid in-process combination with the sector's codebase in the GPL-3.0 case.
* **Decision: D (adapter, out-of-process) at most; otherwise G.** A DICOM server must run as a separate process reached over DICOMweb; it may never become a second clinical data store inside BEYU. Licence must be re-verified against the confirmed repository before any use.

### 4.2 OHIF Viewer — `OHIF/Viewers`
* **Verified:** TypeScript · **MIT** · 4,464★ · `pushed_at` **2026-12-25** · 636 open issues.
* **Decision: F/D.** MIT permits embedding, and it is the credible zero-footprint DICOMweb viewer. Not adopted now because BEYU has no PACS/DICOMweb endpoint to point it at (`040` stores study metadata only). When Wave 5 lands, embedding OHIF against a DICOMweb proxy is the recommended route rather than writing a viewer.

### 4.3 Cornerstone3D — `cornerstonejs/cornerstone3D` (verified official)
* **Verified:** TypeScript · **MIT** · 1,182★ · `pushed_at` **2026-12-27**.
* **Decision: F.** It is the rendering core **inside** OHIF; adopting both would duplicate capability (the directive says so explicitly). Choose OHIF as the viewer, Cornerstone only if a bespoke viewer becomes necessary.

## 5. Group E — Medical supply chain

### 5.1 OpenBoxes — `openboxes/openboxes`
* **Verified:** Groovy/Java · licence file = **Eclipse Public License 1.0** · 952★ · default `develop` · `pushed_at` **2026-12-23** · 242 open issues.
* **Decision: H for in-process reuse; D (out-of-process service) if ever needed.** **EPL-1.0 is not compatible with GPL/AGPL** (the FSF lists EPL as GPL-incompatible). Combining EPL-1.0 code into an AGPL-3.0 work is a licence conflict, not a preference. Its domain knowledge (batch/lot, expiry, requisition → PO → receipt → issue) is exactly the gap BEYU has (Gap P4) — so the **recommendation is a BEYU-native implementation** informed by published EPL-1.0 *concepts* (ideas are not licensable), with OpenBoxes reachable only as a separate deployed service if an institution already runs it.

## 6. Group F — Research and medical intelligence

### 6.1 Scientific Agent Skills — `K-Dense-AI/scientific-agent-skills`
* **Verified:** Python · **MIT** · 61,987★ · `pushed_at` **2026-12-28** · created 2025-10-19.
* **Decision: E (research only), and currently **not activated**.** MIT would permit reuse. Activation is blocked by governance, not licence: HIVE is the sole orchestrator, NOELIA the sole identity, and no skill may receive patient data. If approved later, skills must run sandboxed, on de-identified or synthetic data, with prompt/output provenance recorded.

### 6.2 MedSci Skills — `Aperivue/medsci-skills`
* **Verified:** Python · **MIT** · 454★ · `pushed_at` **2026-12-28** · created 2026-04-06 (young project).
* **Decision: E (research only), not activated.** Same governance gate as 6.1. Its PubMed/CrossRef/OpenAlex lookups are the capability NOELIA lacks for evidence synthesis; note that external-literature retrieval is **outbound** and therefore needs its own data-flow approval.

### 6.3 Multi-Agent Medical Assistant — `souvikmajumder26/Multi-Agent-Medical-Assistant`
* **Verified:** Python · **Apache-2.0** · 1,020★ · `pushed_at` **2025-05-03** · created 2025-03-10.
* **Decision: H (reject as a system) / F (pattern reference).** It is a competing multi-agent medical assistant — precisely what the directive forbids importing. The RAG + citation pattern is noted; no orchestration, persona or memory is adopted.

### 6.4 Awesome AI Agents — `simranjeet97/Awsome_AI_Agents`
* **Verified:** Jupyter Notebook · **Apache-2.0** · 239★ · `pushed_at` **2026-04-17** · 1 open issue.
* **Decision: F (discovery catalogue only).** It is a course/collection, not a library. Nothing installed.

### 6.5 rPPG Toolbox — `ubicomplab/rPPG-Toolbox`
* **Verified:** Python · licence file = **Responsible AI Source Code License v1.1 (RAIL)** (`NOASSERTION` from the API; the text was read) · 1,282★ · `pushed_at` **2025-09-15**.
* **Decision: H (not admissible as an OSI open-source dependency) / E at most.** RAIL is a use-restricted licence: it is **not** OSI-approved, imposes behavioural conditions and its datasets carry separate terms. It may not be bundled into BEYU. Contactless pulse estimation remains **research-only** and must never be presented as a clinical measurement — the same position the directive takes.

## 7. Group G — Patient engagement

### 7.1 UltimateHealth — `SB2318/UltimateHealth`
* **Verified:** TypeScript (React Native + Node/MongoDB) · **MIT** · 69★ · `pushed_at` **2026-12-22** · 81 open issues.
* **Decision: F (content-model reference).** MIT-compatible, but it is a *health article library*, not a clinical system, and its content carries **no clinical assurance**. Any education content BEYU ships must be authored/reviewed under clinical governance; importing an unvetted corpus would be a safety regression. Not adopted.

## 8. Group H/I — Discovery catalogues and public health

### 8.1 Awesome Healthcare — `kakoni/awesome-healthcare`
* **Verified:** **CC0-1.0** · 4,116★ · `pushed_at` **2026-11-11** · 63 open issues.
* **Decision: F (discovery only).** Used to identify candidate categories for the gaps the audit found (clinical trials, research ethics, theatre management, biomedical assets, ambulance dispatch, blood bank, immunisation, infection prevention, medical waste). **None adopted**; each would need its own licence and security assessment before use, and BEYU builds these natively where it builds them at all.

### 8.2 DHIS2 — `dhis2/dhis2-core`
* **Verified:** Java · **BSD-3-Clause** · 365★ · `pushed_at` **2026-12-28** · 178 open issues.
* **Decision: D (adapter) when authorised; otherwise BLOCKED.** BSD-3 is licence-compatible. The blocker is not software: BEYU has no configured DHIS2 destination, no official MTUHA indicator mapping and no credentials. `modules/integrations/adapter-registry.ts` already models the disabled adapter correctly — it must stay disabled.

### 8.3 PowerSync — `powersync-ja/powersync-service` (verified official for the server component)
* **Verified:** TypeScript · **Apache-2.0** · 415★ · `pushed_at` **2026-12-28** · 59 open issues. The hosted product is **commercial**; self-hosting the open-source service is possible. Its client SDKs and pricing model carry their own terms and were **not** verified here.
* **Decision: G (defer; optional sync engine only).** If adopted it must sit strictly below the business layer: no patient-master authority, no authorization decisions, no clinical logic, no financial posting — the directive's own constraint. Today the outreach batch contract meets the immediate need without a new dependency.

---

## 9. Summary table

| # | Project | Verified licence | Last push | Decision |
|---|---|---|---|---|
| 1 | openmrs/openmrs-core | MPL-2.0 | 2026-12-27 | F (+C concepts) |
| 2 | opensource-emr/hospital-management-emr | MIT | 2024-09-02 | F |
| 3 | kishan0725/Hospital-Management-System | **none (all rights reserved)** | 2024-10-07 | H |
| 4 | AppertaFoundation/openeyes | AGPL-3.0 | 2026-08-28 | F |
| 5 | hapifhir/hapi-fhir | Apache-2.0 | 2026-12-22 | F (+D later) |
| 6 | jembi/openhim-core-js | MPL-2.0 | 2026-09-25 | G |
| 7 | google/android-fhir | Apache-2.0 | 2026-03-25 | E/G |
| 8 | IHTSDO/snowstorm | Apache-2.0 (terminology licence separate) | 2026-12-10 | G/H |
| 9 | I-TECH-UW/OpenELIS-Global-2 | MPL-2.0 | 2026-12-28 | F (+D) |
| 10 | orthanc-server/orthanc | **URL 404 — unverified** (org: AGPL-3.0/GPL-3.0) | n/a | D-out-of-process / G |
| 11 | OHIF/Viewers | MIT | 2026-12-25 | F/D |
| 12 | cornerstonejs/cornerstone3D | MIT | 2026-12-27 | F |
| 13 | openboxes/openboxes | EPL-1.0 (**GPL-incompatible**) | 2026-12-23 | H in-process / D service |
| 14 | K-Dense-AI/scientific-agent-skills | MIT | 2026-12-28 | E (not activated) |
| 15 | Aperivue/medsci-skills | MIT | 2026-12-28 | E (not activated) |
| 16 | souvikmajumder26/Multi-Agent-Medical-Assistant | Apache-2.0 | 2025-05-03 | H / F |
| 17 | simranjeet97/Awsome_AI_Agents | Apache-2.0 | 2026-04-17 | F |
| 18 | ubicomplab/rPPG-Toolbox | **RAIL v1.1 (not OSI)** | 2025-09-15 | H / E |
| 19 | SB2318/UltimateHealth | MIT | 2026-12-22 | F |
| 20 | kakoni/awesome-healthcare | CC0-1.0 | 2026-11-11 | F |
| 21 | dhis2/dhis2-core | BSD-3-Clause | 2026-12-28 | D (blocked) |
| 22 | powersync-ja/powersync-service | Apache-2.0 (hosted = paid) | 2026-12-28 | G |

**Zero repositories were cloned, vendored, installed or code-copied.** No `LICENSE`/NOTICE obligation was incurred because nothing was incorporated.
