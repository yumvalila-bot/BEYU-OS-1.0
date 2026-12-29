# BEYU X10THINK Security Findings

**Baseline:** `92cea2c` (main, 23 Dec 2026). Findings below distinguish **confirmed**,
**fixed**, **residual** and **unverified** risk classes. Nothing was reproduced against a live
database in this session; risk classes that require PostgreSQL are marked UNVERIFIED rather
than assumed present or absent.

## Confirmed vulnerabilities in `main` (evidence-backed)

1. **NOELIA P0 gaps are unmerged in `main`.** Human-stop tenant isolation (#147), council evidence
   integrity (#148), private-memory owner-scoping (#149) and drafting second-approver enforcement
   (#150) exist only as open PRs. Until merged, `main` does not enforce the §8 guarantees those PRs
   implement. #147 and #149 are CONFLICTING and cannot be merged as-is.
2. **Cornea Bank capability absent.** No cornea/eye-bank code, schema or test existed at baseline
   (repository-wide search, zero hits). Any future tissue workflow built without lifecycle controls
   would risk ungoverned release. **Mitigated** by the new fail-closed domain core (see Fixed).

## Fixed vulnerabilities (this run)

- **F-01 — Ungoverned tissue release path (absent control).** New engine
  `sectors/health/backend/src/modules/cornea-bank/cornea-bank.ts` makes automated/AI release
  structurally impossible (`AUTOMATED_RELEASE_FORBIDDEN`), requires an independent authorized human
  reviewer distinct from processing/requesting actors, quarantines on reactive screens and
  temperature excursions, and hash-chains every transition. Regression tests:
  `tests/health/cornea-bank.test.ts` — **10/10 pass** (Vitest, 23 Dec 2026). Persistence wiring is
  intentionally deferred; the engine must not be connected to real donors until the regulatory
  blockers in the capability matrix are cleared by a human.

## Residual risks (known, not introduced by this run)

- Four NOELIA P0 PRs unmerged (#147–#150); #147/#149 conflicting. Provider adapters (#144) held
  until P0 merges.
- Finance RLS / Health identity boundary hardening (#120) unmerged and conflicting.
- Website/SEO/a11y changes (#110, #111, #112) unmerged and conflicting; MFA fail-closed ordering
  fix (#109) unmerged and conflicting.
- DHIS2 and all other government adapters are fail-closed stubs (`EXTERNAL_BLOCKED` /
  `EXTERNAL_UNAVAILABLE`) — correct, but no live submission evidence exists for any agency.
- README's "2375 tests green" claim dates to 2026-09-05 and was **not re-verified** this session.

## Unverified risk classes (require PostgreSQL + server harness — NOT RUN)

Cross-tenant / cross-entity / cross-country / cross-OS denial; delegation scope omission; session
role/entity scope loss; credential verification outside entity scope; concurrent lifecycle
transitions; audit success recorded after failed mutation; RLS weaker than application authz;
private-memory visibility; AI approval by requester; cross-tenant foreign-key insertion;
CAP_POSTING bypass; ledger mutation; MFA bypass; stale/revoked token acceptance; duplicate
external submissions; missing-consent clinical action; unauthorized government submission.
The existing suites under `tests/{authorization,database,finance,government,audit}/` target these
classes and must be executed against disposable PostgreSQL 16 (`npm run pg16:start`) before any
certification claim.

## External blockers

- MoH DHIS2 instance URL / PAT / org-unit assignment; NHIF and other agency credentials and UAT.
- Tanzanian legal/regulatory confirmation for cornea banking (licensing, screening panel,
  traceability, retention) — human/legal decision required; no law invented in this programme.
- Flutter SDK unavailable in this sandbox → mobile build/test blocked (environment-limited).
