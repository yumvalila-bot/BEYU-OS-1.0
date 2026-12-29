# HEALTH OS — Tanzania Localization

**Rule for this document:** no law, regulation, indicator code, tariff or form number is asserted as fact unless it was read from an official source in this environment. Nothing here was. Therefore everything regulatory is marked **UNVERIFIED — human verification required**, with the exact question to ask. This is deliberate: the directive forbids inventing regulatory requirements, and a fabricated MTUHA code is a public-health defect.

---

## 1. What is verifiably implemented for Tanzania today

| Item | Evidence | Status |
|---|---|---|
| Country/entity scoping in tenancy (`country_code`, `entity_code`, `beyu_tenant_id`) | `003_health_isolation_boundaries`, RLS policy `tenant_matches_boundary` | **VERIFIED** |
| Currency field support and TZS-first reporting conventions | `billing`, `insurance` modules; prior audit records TZS | **PARTIAL** — no FX or tariff engine verified |
| MTUHA reporting engine + tables | `modules/mtuha` (350 lines), `008_reporting_mtuha`, `051_mtuha_governance_and_facility_reporting` | **PARTIAL — with a defect (zero-on-failure, A7/P2)** |
| Facility register | `009` (`facilities`), `tenants` module | **VERIFIED** |
| Kiswahili in product surface | i18n libraries present in backend (`nestjs-i18n` dependency); **no executed test asserts Swahili coverage** | **UNVERIFIED** |
| M-Pesa / Airtel Money / bank adapters | **do not exist**; directive forbids activation without authorisation | **NOT PRESENT** |
| NHIF claims submission | `insurance` module claims model exists; no authorised NHIF endpoint contacted | **BLOCKED** |
| DHIS2 export | adapter registry entry, disabled | **BLOCKED** |
| Outreach → national indicator mapping | not implemented, deliberately | **BLOCKED** |
| Offline field capture | server-side idempotent batch contract only | **PARTIAL** |

## 2. Compliance register (the required form)

| # | Requirement area | Official source | Applicable authority | Applicability | System control | Evidence | Gap | Owner | Needs professional review |
|---|---|---|---|---|---|---|---|---|---|
| TZ-1 | Personal data protection for health data | **NOT FETCHED** — Tanzania's personal data protection legislation must be read from the official gazette/commission source | To be confirmed (data protection authority) | **Presumed applicable** | Consent model (`009`), purpose-bound consent, RLS, minimisation, audit | `consent` module + spec; this change's consent gates | No lawful-basis register; no DPIA on file; no data-subject-request workflow | General Counsel + DPO | **Yes — legal** |
| TZ-2 | Health-records management & retention | **NOT FETCHED** (Ministry of Health instruments) | Ministry of Health | Presumed | Soft delete, append-only audit; `retention_until` fields exist | 054/055, audit chain | **No retention enforcement engine**; periods unverified | Medical Records Officer | **Yes** |
| TZ-3 | Research ethics approval | **NOT FETCHED** | National research ethics body + institutional committees | Applicable to any study | `research_ethics_submissions` records an **external** decision with reference + expiry; enrolment fails closed | 054, 25 tests | Which body, which forms, which registration — all unverified | Research Ethics Administrator | **Yes — legal + ethics** |
| TZ-4 | MTUHA (facility reporting) | **NOT FETCHED** — forms/definitions must come from the Ministry | Ministry of Health (HMIS/MTUHA) | Applicable to facilities | `modules/mtuha` engine + `051` governance | Predecessor audit; engine defect open | **No verified indicator set; zero-on-failure bug; outreach data unmapped** | Public Health Informatics Architect | **Yes — official forms** |
| TZ-5 | DHIS2 national reporting | **NOT FETCHED** (API + metadata) | Ministry of Health | Applicable where required | Disabled adapter contract | `adapter-registry.ts` | No mapping, no destination, no credentials | Public Health Informatics Architect | **Yes** |
| TZ-6 | NHIF / insurance claims | **NOT FETCHED** (current scheme rules) | NHIF (as applicable) | Applicable to insured care | Claims model + `claim:*` permissions; submission disabled | `insurance` module + spec | No authorised endpoint, no tariff verification | Financial Systems Architect | **Yes** |
| TZ-7 | Mobile money / bank payments | **NOT FETCHED** (provider APIs) | Providers + Bank of Tanzania rules | Applicable to collections | **Not implemented** | — | Entire capability absent; directive forbids activation anyway | Financial Systems Architect | **Yes** |
| TZ-8 | Healthcare professional licensing / scope of practice | **NOT FETCHED** (council registers) | Relevant professional councils | Applicable to clinical practice | HCM adapter + `hcm-authorization.guard` (fail-closed) | HCM specs | Live licence verification not wired | Healthcare Workforce architect | **Yes** |
| TZ-9 | Medical device / software-as-medical-device classification | **NOT FETCHED** | Regulatory authority | Applicable **if** any component is a medical device (risk scoring, triage, diagnostic suggestion) | No such feature exists; AI has no clinical write path | `modules/ai` fail-closed spec | Classification question unanswered | CTO + General Counsel | **Yes — with counsel** |
| TZ-10 | Cross-border data transfer (research datasets, AI providers) | **NOT FETCHED** | Data protection authority | Applicable if any data leaves the country | No external data transfer is implemented; datasets are tenant-internal | 054 dataset `CHECK`s | Policy for future research collaboration unset | General Counsel + Research governance | **Yes** |
| TZ-11 | Financial accountability / audit | **NOT FETCHED** | Auditor General / internal audit standards | Applicable | Hash-chained audit; CAP_POSTING fail-closed; Finance OS is the ledger | audit chain specs | No financial posting in this sector at all | CFO | **Yes** |
| TZ-12 | Electronic transactions / e-signature validity | **NOT FETCHED** | To be confirmed | Applicable to signed clinical records | `signatures` table + `records` module (untested) | `011`, `modules/records` | Untested; legal validity of electronic signature unverified | General Counsel | **Yes** |

**Every row's "Official source" column is empty by intent.** Filling it requires fetching the gazette/Ministry source and recording the URL and date; that is a human legal task, and the previous audit's attempt to fetch Ministry pages returned HTTP 500.

## 3. Language and accessibility

* The directive requires English **and Kiswahili**, designed for low literacy.
* `nestjs-i18n` is present as a dependency; **no executed test asserts a translated surface**, and the SPA has no i18n harness.
* Result: **UNVERIFIED**. A reviewer must not read "i18n dependency present" as "Kiswahili supported".
* What this change did: nothing — the new modules return machine-readable error keys/messages that a future i18n layer can translate; no user-facing string was invented in two languages.

## 4. Localisation decisions deliberately not taken

1. No MTUHA indicator constants were hardcoded.
2. No NHIF tariff tables were added.
3. No mobile-money sandbox adapter was written (the directive forbids activation without authorisation, and a mock presented as an integration is exactly the "fake integration" failure it also forbids).
4. No regional hierarchy beyond `region/district/ward/village` free-text fields was imposed — an official administrative code list was not available to verify.
5. No claim of Kiswahili support, accessibility conformance or low-literacy design.

## 5. What a reviewer should ask before claiming "Tanzania-ready"

* Which instrument governs health-data processing, and has a DPIA been done?
* Which MTUHA books/forms apply to each facility type, and who verifies the mapping?
* Is DHIS2 submission required for this facility, and under what credentials?
* Are research approvals needed for outreach screening programmes (probably yes for identifiable data)?
* Are any components medical devices under the applicable rules?
* What must be retained for how long, and who enforces it?
