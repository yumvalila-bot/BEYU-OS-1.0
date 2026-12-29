# HEALTH OS — Licence Register

**Verification date:** 2026-12-28 UTC. Licences below were read from the GitHub API and, where the API reported `NOASSERTION`, from the licence file's own text. No licence conclusion here is a legal opinion: **counsel must confirm applicability** before any code is incorporated.

---

## 1. BEYU's own licensing position (the constraint everything else is judged against)

| Component | Declared licence | Evidence |
|---|---|---|
| `sectors/health/backend` | **AGPL-3.0** | `sectors/health/backend/package.json` → `"license": "AGPL-3.0"` |
| Root BEYU OS (`/`) | **none declared** | root `package.json` has no `license` field (A9 in the audit) |
| `sectors/health` frontend | none declared (`"private": true`) | `sectors/health/package.json` |

Consequences that matter for acquisition:

* **AGPL-3.0 is a strong, network-use copyleft.** Any code *combined into the same work* must be AGPL-compatible or separately licensed.
* Permissive licences (**MIT, Apache-2.0, BSD-3-Clause, MPL-2.0 via files**) are compatible.
* **EPL-1.0 is GPL-incompatible** (FSF list) and therefore cannot be combined with AGPL-3.0 — this alone decides OpenBoxes.
* **GPL-3.0 code cannot be combined into an AGPL work** in-process (different licence, no compatibility declaration); running it as a **separate process/program** is aggregation, not derivation, and is the only safe shape.
* The absence of a declared licence for the **root** package is a real risk: root code has "all rights reserved" by default in most jurisdictions. **Counsel action item**, not something this PR invents a licence for.

## 2. Candidate licences verified

| Project | API value | Licence text read | Family | In-process with AGPL-3.0? | Obligations if ever used |
|---|---|---|---|---|---|
| openmrs/openmrs-core | NOASSERTION ("Other") | **MPL-2.0** | weak copyleft, file-level | **Yes** (MPL files stay MPL) | Keep MPL notices; publish modifications to MPL-covered files |
| opensource-emr/hospital-management-emr | MIT | — | permissive | Yes | Attribution + licence text |
| kishan0725/Hospital-Management-System | **NONE** | — | **proprietary (all rights reserved)** | **No** | No permission granted at all |
| AppertaFoundation/openeyes (+ `openeyes/Oph*` modules) | AGPL-3.0; module repos **NONE** | — | strong copyleft (root) / unlicensed (modules) | Yes for root; **modules need per-repo audit** | AGPL network clause; per-module licences must be verified first |
| hapifhir/hapi-fhir | Apache-2.0 | — | permissive + patent grant | Yes | NOTICE file, attribution, patent-termination clause |
| jembi/openhim-core-js | MPL-2.0 | — | weak copyleft | Yes | as MPL above |
| google/android-fhir | Apache-2.0 | — | permissive | Yes | NOTICE, attribution |
| IHTSDO/snowstorm | NOASSERTION ("Other") | **Apache-2.0** | permissive | Yes | NOTICE, attribution |
| I-TECH-UW/OpenELIS-Global-2 | MPL-2.0 | — | weak copyleft | Yes | as MPL above |
| **orthanc-server/orthanc** | **HTTP 404 — repository not found** | — | org repos: **AGPL-3.0**, some **GPL-3.0** | AGPL yes / GPL **no** | Unresolved until the canonical repo is confirmed |
| OHIF/Viewers | MIT | — | permissive | Yes | attribution |
| cornerstonejs/cornerstone3D | MIT | — | permissive | Yes | attribution |
| **openboxes/openboxes** | EPL-1.0 | **EPL-1.0 text read** | weak copyleft, **GPL-incompatible** | **No** | Only out-of-process; EPL requires source availability for the EPL-covered code and its modifications |
| K-Dense-AI/scientific-agent-skills | MIT | — | permissive | Yes | attribution |
| Aperivue/medsci-skills | MIT | — | permissive | Yes | attribution |
| souvikmajumder26/Multi-Agent-Medical-Assistant | Apache-2.0 | — | permissive | Yes (but rejected on architecture grounds) | NOTICE |
| simranjeet97/Awsome_AI_Agents | Apache-2.0 | — | permissive | Yes | NOTICE |
| **ubicomplab/rPPG-Toolbox** | NOASSERTION ("Other") | **Responsible AI Source Code License v1.1** | **use-restricted, non-OSI** | **No** | Behavioural conditions + dataset terms; distribution restricted |
| SB2318/UltimateHealth | MIT | — | permissive | Yes | attribution |
| kakoni/awesome-healthcare | CC0-1.0 | — | public-domain dedication | Yes (list, not code) | None |
| dhis2/dhis2-core | BSD-3-Clause | — | permissive | Yes (as an adapter target, not linked code) | Attribution, no endorsement |
| powersync-ja/powersync-service | Apache-2.0 (service); hosted product commercial | — | permissive core + paid service | Yes as a separate service | NOTICE; **cost obligation for the hosted tier**; client SDK terms unverified |

## 3. Licences that are *not* in a repository

| Asset | Position | Status |
|---|---|---|
| **SNOMED CT content** | Requires an affiliate/member licence via the national release centre (Tanzania). The Snowstorm **code** licence says nothing about the **terminology** licence | **UNVERIFIED — human legal action required** |
| **ICD-10/ICD-11** | WHO copyright; national adaptation rules apply | **UNVERIFIED** |
| **LOINC** | LOINC licence (free, attribution) | **UNVERIFIED in this repo** — no LOINC content is bundled |
| **CDISC** (SDTM/ODM) | Free to use per CDISC terms; trademark rules on claiming conformance | **UNVERIFIED** |
| **MTUHA forms / DHIS2 metadata** | Government of Tanzania instruments; no licence granted by publication | **BLOCKED** — no mapping implemented |
| **rPPG datasets** | Separate dataset terms on top of RAIL | **UNVERIFIED — do not download** |

## 4. Obligations actually incurred by this change

**None.** No third-party code, schema, dataset, terminology or content was copied, vendored, generated from, or installed. The research and outreach schemas are BEYU-native designs expressed in this repository's own conventions; where a concept was informed by a candidate project (e.g. OpenBoxes' requisition→receipt vocabulary, OpenELIS' accessioning vocabulary), only non-copyrightable **ideas and vocabulary** were used, which is why the register records them as reference-only rather than as extractions.

## 5. Supply-chain posture of what *is* installed

Backend dependencies are pinned by `package-lock.json` (604 packages) and root by `package-lock.json` (544 packages). Relevant licence families already in the tree are permissive (MIT/ISC/Apache-2.0/BSD) with `typeorm`, `pg`, `@nestjs/*` and `bcryptjs`; `bull`/`ioredis` are MIT. The backend already applies npm `overrides` for known-vulnerable transitive packages (`ws`, `multer`, `js-yaml`, `lodash`, `qs`, `body-parser`, `file-type`, `uuid`) — i.e. supply-chain pinning exists and is maintained deliberately. No SBOM was regenerated here; `npm run sbom` exists at the root for that purpose and was **not** executed in this environment.

## 6. Actions for counsel / licence owner

1. Declare a licence (or explicit "all rights reserved") for the **root** package.
2. Confirm whether AGPL-3.0 is intended for the Health sector in production, given the network-use obligation for a hosted hospital platform.
3. Confirm the canonical **Orthanc** repository and its licence before any imaging work (the directive's URL 404s).
4. Decide the terminology licensing route (SNOMED/LOINC/ICD) before any terminology server or coded clinical data.
5. Any future adoption of an EPL/GPL/RAIL component must come with a written compatibility decision — the register's "No" column is the trigger.
