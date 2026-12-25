# BEYU X10THINK Capability Matrix

**Baseline:** `92cea2c` (main, 23 Dec 2026). Labels use the §3.2 evidence vocabulary.
"Work completed" refers to this programme run only. Anything marked NOT RUN was not executed
in this session.

| Capability | Evidence (source) | Label | Gap / priority | Work completed | Test evidence | Remaining blocker |
|---|---|---|---|---|---|---|
| Constitutional control plane, policy hierarchy, deny precedence | `src/lib/governance*`, `src/lib/authz.ts`, `src/lib/decision-authority.ts`, `drizzle/0003–0009` | IMPLEMENTED_NOT_FULLY_VERIFIED | Full adversarial re-test NOT RUN | None (preserved) | Kernel suites exist; not run this session | Live PostgreSQL run required for certification |
| GlobalUserID, sessions, MFA, step-up, tenant/entity/country/OS isolation | `src/lib/identity.ts`, `src/lib/guard.ts`, `tests/authorization/`, `tests/database/` | IMPLEMENTED_NOT_FULLY_VERIFIED | Known risk classes (§2.2 list) re-test NOT RUN | None (preserved) | Suites exist; not run this session | PostgreSQL + server harness |
| CAP_POSTING fail-closed; ledger immutability | `drizzle/0005–0006`, `src/lib/finance/`, `tests/finance/` | IMPLEMENTED_NOT_FULLY_VERIFIED | Re-verify NOT RUN | None | Suites exist; not run | PostgreSQL |
| HCM credential register | `src/lib/hcm-credentials.ts`; hardening in open PR #155 | PARTIALLY_IMPLEMENTED | PR #155 unmerged (MERGEABLE) | None — duplicate work avoided | — | Human review of #155 |
| Health OS frontend/backend integration (appointments, encounters, patients, labs, pharmacy, billing, telehealth, theatre, emergency, imaging, dental, ophthalmology) | `sectors/health/backend/src/modules/*` (30+), `sectors/health/src/views|services` | IMPLEMENTED_NOT_FULLY_VERIFIED | Per-screen mock-data sweep incomplete | None | Health backend Jest suites exist (DB test-bed); not run | DB-backed run; frontend test run |
| Optometry / ophthalmology workflow | `sectors/health/backend/src/modules/ophthalmology/` (service, repository, RLS isolation spec) | IMPLEMENTED_NOT_FULLY_VERIFIED | Dispensing/stock + billing linkage not individually verified | None | `ophthalmology.service.spec.ts`, `ophthalmology.rls-isolation.spec.ts` exist; not run | DB-backed run |
| MTUHA engine | `sectors/health/backend/src/modules/mtuha/mtuha.engine.ts` + spec | IMPLEMENTED_NOT_FULLY_VERIFIED | Submission evidence / reviewer approval end-to-end NOT RUN | None | `mtuha.engine.spec.ts` exists; not run | Official MOH form versions to confirm with human |
| DHIS2 adapter | `src/lib/government/adapters/dhis2.ts` — schema-validated, aggregate-only, returns `EXTERNAL_BLOCKED`/`EXTERNAL_UNAVAILABLE` | IMPLEMENTED_NOT_FULLY_VERIFIED (fail-closed stub by design) | Live submission: no authorized national endpoint/credentials | None (correctly left fail-closed) | `tests/government/gateway.test.ts` | EXTERNAL_BLOCKED: MoH instance URL, PAT, org-unit assignment |
| Government fabric (NHIF, TRA/VFD, NIDA, BRELA, TMDA, NSSF…) | `src/lib/government/` registry + adapters | PARTIALLY_IMPLEMENTED | Per-agency live status unverified; mock success must never promote to LIVE | None | `tests/government/` exists; not run | Provider contracts, credentials, UAT per agency |
| NOELIA human-stop tenant isolation | Open PR #147 (CONFLICTING) | NOT_IMPLEMENTED (in main) | P0 — must be reconciled, not bypassed | None — duplicate work avoided | — | Merge-conflict reconciliation by human/PR author |
| NOELIA council evidence integrity | Open PR #148 (MERGEABLE) | NOT_IMPLEMENTED (in main) | P0 | None | — | Human review of #148 |
| NOELIA private memory owner-scoping | Open PR #149 (CONFLICTING) | NOT_IMPLEMENTED (in main) | P0 | None | — | Conflict reconciliation |
| NOELIA message drafting / second approver | Open PR #150 (MERGEABLE) | NOT_IMPLEMENTED (in main) | P0 | None | — | Human review of #150 |
| NOELIA provider adapters (Gemini/Groq/OpenRouter) | Open PR #144 (CONFLICTING) | NOT_IMPLEMENTED (in main) | P1 — cost/failover policy must gate activation | None | — | Conflict reconciliation; provider credentials |
| NOELIA multimodal (voice, camera/screen/gesture consent, NHVI) | Merged PR #156 in baseline (`src/lib/noelia/multimodal/`) | IMPLEMENTED_NOT_FULLY_VERIFIED | Runtime device verification not possible here | None (preserved) | Unit tests exist; not run | Device/UAT evidence |
| Cornea Bank / eye bank | **Zero hits** in `src/`, `sectors/`, `tests/` at baseline | NOT_IMPLEMENTED | P1 (priority sector gap) | ✅ Domain core implemented: `sectors/health/backend/src/modules/cornea-bank/cornea-bank.ts` — governed lifecycle, hash-chained audit log, human-only independent release, quarantine/recall, fail-closed eligibility | ✅ `tests/health/cornea-bank.test.ts` — **10/10 pass** (Vitest, 23 Dec 2026) | Persistence/repository wiring + human regulatory/legal confirmation of licensing & screening requirements before any operational activation (EXTERNAL_BLOCKED) |
| Finance OS (chart of accounts, journals, treasury, reconciliation, tax, payroll integration) | `src/lib/finance/`, `src/db/schema/finance.ts` | IMPLEMENTED_NOT_FULLY_VERIFIED | Full domain sweep NOT RUN | None | `tests/finance/` exists; not run | PostgreSQL run |
| Agriculture OS / Ujenzi OS | `src/lib/agriculture/`, `docs/implementation/UJENZI_OS_*` | PARTIALLY_IMPLEMENTED | Governance/Finance/HCM contract wiring not re-verified | None | Suites exist; not run | DB-backed run |
| Mobile (Flutter) | `mobile/flutter/` | UNKNOWN (SDK unavailable) | Static analysis only | None | NOT RUN — Flutter SDK absent in sandbox | Flutter SDK install / CI evidence |
| Public homepage / SEO / command centre | Root `src/app/`, open PRs #123/#124/#125/#128/#118 | PARTIALLY_IMPLEMENTED | Duplicate homepage work in review — do not rebuild | None | `npm run seo:validate` NOT RUN | Human PR sequencing decision |
| BEYU CONNECT social contract | Open PR #116 (MERGEABLE, docs) | DOCUMENTED_ONLY | Provider APIs require OAuth, secure token storage, human approval | None | — | Provider approvals |
| FHIR / HL7v2 / DICOM | `sectors/health/backend/src/modules/{fhir,interop,imaging,integrations}` | IMPLEMENTED_NOT_FULLY_VERIFIED | PACS connectivity: authorized endpoints absent | None | Suites exist; not run | External endpoints / contracts |

## Notes

- `REQUIRED_SCREENS` in the Cornea Bank core (HIV, HBV, HCV, SYPHILIS, HTLV) is a configurable
  clinical panel pending regulatory confirmation — **not** represented as Tanzanian law.
- No capability was promoted to `IMPLEMENTED_AND_VERIFIED` in this session except the new Cornea Bank
  domain core, whose 10 tests were actually executed and passed.
