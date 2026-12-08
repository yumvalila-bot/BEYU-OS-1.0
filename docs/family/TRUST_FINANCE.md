# BeYu Family Trust — Financial Architecture (PR #145 continuation)

Status: **implemented and database-tested** (migrations 0098–0099, service layer,
21 DB tests). External legal dependencies are listed honestly at the end.

## Scope (mandate §6.2–§6.5)

| Plane | Register | Service | Tests |
| --- | --- | --- | --- |
| Savings & wealth preservation | `trust_savings_accounts`, `trust_savings_movements`, `trust_reserve_targets` | `src/lib/family/trust-finance.ts` | tests/trust/trust-finance.test.ts |
| Trust Investment Portfolio | `trust_investment_holdings`, `trust_investment_valuations`, `trust_investment_income_events` | same | same |
| Income & capital classification | `trust_income_events` | same | same |
| Beneficiary distribution administration | `trust_distribution_requests` | `src/lib/family/trust-beneficiary.ts` | tests/trust/trust-beneficiary.test.ts |

The Trust governance plane (trust instruments, provisions, decision records,
trustee appointments, beneficiaries) pre-exists (migration 0041 + the
`trustee-command` surface) and is reused, never duplicated.

## Boundaries (enforced in code and tested)

- **The Trust is not an operating company.** Trust registers refuse any legal
  entity whose registration class is not `TRUST` (`NOT_A_TRUST_ENTITY`).
- **A plan is not a mandate.** Reserve targets, maturity listings and savings
  plans authorise no bank deposit, renewal or withdrawal; the maturity view
  states this on every row.
- **Unrealized is never distributable.** Valuation recording cannot touch
  `realized_proceeds_minor`; only income events with `realized=true`
  accumulate realized proceeds; duplicate events cannot double-count.
- **No automatic classification.** Receipts carry an explicit CAPITAL/INCOME
  classification with basis (deed clause / approved policy / legal opinion /
  trustee resolution) — the service refuses anything less.
- **A calculated entitlement is not payment authorization.** The distribution
  lifecycle keeps CALCULATED / PAYMENT_PREPARED / SETTLED as distinct states;
  settlement requires the bank's own reference + settlement evidence;
  over-distribution against recorded available funds is refused; duplicate
  request refs are impossible; discretionary kinds require conflict-of-interest
  declarations from submission; approver ≠ recorder (maker-checker).
- **Deterministic arithmetic.** BigInt minor units (numeric(38,0)); interest
  accrual is ACT/365 from the bank-quoted rate recorded with evidence — the
  platform never supplies a rate.
- **No journal.** No table or service writes `journal_entries`; CAP_POSTING
  stays locked.

## External dependencies (not fabricatable)

- The Trust deed, its amendments and the beneficiary eligibility conditions
  are legal documents that must be supplied and reviewed by human lawyers;
  `legal_basis` and `deed_clause_or_policy_ref` are recorded references, never
  invented provisions. Enforceability of spendthrift / discretionary clauses
  stays `REQUIRES_LEGAL_REVIEW` (see `family-trust.ts` doctrine).
- Bank-side operations (deposits, renewals, withdrawals, distribution
  payments) execute only through the bank's own authorisation path (see
  docs/banking/BANK_CONNECTIVITY.md and the payment substrate).
