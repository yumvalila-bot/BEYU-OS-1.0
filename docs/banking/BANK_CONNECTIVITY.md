# CRDB & NMB Bank Connectivity — Honest Status (PR #145 continuation)

Status: **register plane implemented and database-tested** (migration 0100,
`src/lib/banking/bank-registry.ts`, tests/banking/bank-registry.test.ts 10/10).
**No bank integration exists.** This document records exactly what is real.

## What is implemented (usable today)

- **Bank account registry** (`bank_accounts`): correct legal ownership is
  structural — corporate/trust/foundation/vehicle accounts must carry a legal
  entity; personal accounts must carry a party and never a legal entity.
  `ACTIVE_IN_BEYU` is reachable only with the bank's confirmation reference
  and date.
- **Account-opening lifecycle** (`bank_account_applications`): the mandate
  §11.4 status ladder end to end, with the platform's two hard rules:
  submission is never an open account, and corporate applications require the
  board-resolution authority reference before submission.
- **Granular consents** (`banking_consents`): six non-interchangeable kinds,
  withdrawable, evidence-bound.
- **Signatory mandates** (`bank_signatory_mandates`): effective-dated,
  resolution-bound, revocable; authority is never inferred from job titles.
- **Canonical transaction model** (`bank_transactions`, §10.4) + ingest
  batches (`bank_ingest_batches`): per-account idempotency (duplicate imports
  are counted and skipped), cursors, replay references, dead-letter status.
  An uncertain payment is flagged `STATUS_UNKNOWN` with recovery
  `BANK_STATUS_INQUIRY_REQUIRED` — the service exposes **no resubmission
  path**.
- **Connector registry** (`bank_connectors`): adapter mode
  MANUAL | SANDBOX | PRODUCTION is a separate fact from certification status
  (NOT_INVESTIGATED → DOCUMENTATION_REVIEWED → SANDBOX_TESTED →
  BANK_APPROVED → PRODUCTION_CONNECTED). `production_enabled` is refused
  unless mode=PRODUCTION and certification is BANK_APPROVED or better.
  Runtime role holds SELECT only on this configuration table.

## CRDB (per-bank status)

| Capability | State | Note |
| --- | --- | --- |
| Corporate API / STP onboarding | NOT_INVESTIGATED | external blocker: CRDB corporate banking agreement |
| Account information & balances | DOCUMENTATION_REVIEWED | public/secondary material only (docs/audit/PAYMENT_PROVIDER_RESEARCH_TANZANIA.md); never verified with the bank |
| Transactions / statements | DOCUMENTATION_REVIEWED | manual statement import is the supported path |
| Payment initiation, bulk payments, payroll | NOT_INVESTIGATED | requires certification + signing mandates + bank approval |
| Webhooks | NOT_INVESTIGATED | no endpoint registered with the bank |
| Sandbox testing | NONE | no sandbox access exists here |
| Production access | NONE | requires bank approval; a sandbox would still not be production |
| Bank approval / certification | NONE | — |

## NMB (per-bank status)

| Capability | State | Note |
| --- | --- | --- |
| Account access & consents | NOT_INVESTIGATED | external blocker: NMB corporate/digital onboarding |
| Balance retrieval / transaction history | DOCUMENTATION_REVIEWED | public/secondary material only; never verified with the bank |
| Payment initiation / status inquiry | NOT_INVESTIGATED | status inquiry is mandatory before any retry |
| Authentication challenges / MFA | NOT_INVESTIGATED | bank-side control |
| Webhooks | NOT_INVESTIGATED | no endpoint registered with the bank |
| Sandbox testing | NONE | no sandbox access exists here |
| Production access | NONE | requires bank approval + certification |
| Bank approval / certification | NONE | — |

The adapters (`src/lib/banking/adapters/crdb.ts`, `nmb.ts`) implement the
reusable `BankAdapter` boundary and **fail closed**: every operational call
throws `BankIntegrationUnavailableError` naming the precise external blocker.
Their capability lists are per-capability verification states — never a single
boolean "integrated", and code presence never implies enablement.

## Outstanding requirements (external)

1. CRDB corporate API/STP onboarding + certification + signing mandates.
2. NMB corporate/digital banking onboarding + consent framework + certification.
3. Bank-issued production credentials (secure secrets management; never in code).
4. Sandbox engagements (recorded as SANDBOX_TESTED — never as production).
5. Legal/tax review of cross-border and payment regulation scope (mandate §18):
   BEYU facilitates access to licensed banks only; no unlicensed deposit-taking,
   wallet or money-transfer activity is created or claimed here.
