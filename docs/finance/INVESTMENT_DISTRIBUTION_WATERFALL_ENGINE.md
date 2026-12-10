# Investment & Distribution Waterfall — technical design (migration 0096, engine `investment-waterfall-1.0.0`)

Status: implemented on PR #145. This document describes exactly what exists.

## Purpose

Allocate **realized, eligible investment proceeds** among investors and other
entitled parties through contractual tiers — return of capital, preferred
return, GP catch-up, carried interest, residual, with escrow holdbacks,
withholding and clawback offsets — deterministically, with every allocation
reconciling to eligible proceeds.

## Architecture

| Layer | Path | Role |
| --- | --- | --- |
| Pure engine | `src/lib/finance/investment-waterfall-core.ts` | `runInvestmentWaterfall`, `accruedPreferredMinor`, `largestRemainderSplit`: BigInt minor units, no clock, no DB, rates as input only. |
| Domain service | `src/lib/finance/investment-waterfall.ts` | Terms/proceeds/runs/approvals registers, six-role quorum, release-time integration with existing private-capital registers. |
| Registers | `drizzle/0096_investment_and_distribution_waterfall.sql` | `investment_agreement_terms`, `investment_waterfall_tiers`, `investment_realized_proceeds`, `investor_capital_account_movements`, `investment_distribution_runs`, `investment_distribution_allocations`, `distribution_run_approvals`, `investment_escrow_holds`, `investment_clawbacks` — tenant-RLS (+FORCE). |
| API | `src/app/api/v1/finance/distribution/**` | `guarded` + `withIdempotency` handlers. |
| UI | `src/app/os/finance/waterfalls` | Read-only runs register (shared with Engine A). |

## Tier semantics (order is agreement data)

1. **RETURN_OF_CAPITAL** — each participant's outstanding contributed capital
   (contributed − previously returned), filled FIFO by contribution date
   (capital-call slices in `investor_capital_account_movements`); a short pool
   short-changes the latest contributions (documented).
2. **PREFERRED_RETURN** — accrued-but-unpaid preferred on contributed capital.
   Day count **ACT/365 FIXED** (documented engine convention); compounding
   `NONE` / `SIMPLE` / `COMPOUND_ANNUAL` (unpaid preferred capitalizes at each
   full-year anniversary and earns the preferred rate; stub accrues simply).
   Short pools pay pro-rata (largest remainder).
3. **GP_CATCH_UP** — post-preferred profit flows to the GP until the GP's
   cumulative profit share reaches `carryBps` of cumulative profit
   distributions. `catchUpBps` is the GP's share of each post-preferred unit
   during catch-up (10000 = full catch-up).
4. **CARRIED_INTEREST** — `carryBps` of the post-catch-up profit pool to the GP.
5. **RESIDUAL** — the remaining profit pool per the agreement's residual
   policy: `RETURN_TO_LPS_PRO_RATA` (default, by outstanding contribution
   weight), `GP_RESIDUAL` or `NAMED_RECIPIENT`.
6. **ESCROW_HOLDBACK / WITHHOLDING / CLAWBACK_OFFSET** — final lines:
   `escrowBps` of eligible proceeds held; withholding redirected to tax
   authority buckets at rates **read from referenced, effective-dated tax
   determination rules (0091)** — the engine and service never hold a rate;
   assessed clawbacks offset against the beneficiary's allocations and never
   beyond them.

**Conservation (asserted):** Σ(all allocation lines incl. escrow/withholding/
clawback) + unallocated = eligible proceeds. Eligible proceeds are realized
(`eligible = gross − permitted deductions`, recomputed and DB-checked);
unrealized valuation gains have no input channel.

**Rounding:** largest-remainder splits sum exactly; each adjustment is recorded
on the run (`rounding_adjustments`, policy `LARGEST_REMAINDER` default; FLOOR /
HALF_AWAY_FROM_ZERO supported).

## No hardcoded terms

Preferred return, compounding, catch-up, carry, escrow, withholding scope and
residual policy live in `investment_agreement_terms` (versioned per fund, unique
(fund, version)) with `agreement_ref` + `evidence_ref` + approval coupling; tier
order/beneficiaries/caps live in `investment_waterfall_tiers` with
`legal_basis`. Only ACTIVE terms govern a run. A test proves different input
rates produce different outputs.

## Authorization — a calculation is NOT a payment authorization

`calculateDistribution` produces a `CALCULATED` run and nothing else. Release
(`releaseDistributionRun`) requires **six APPROVED reviews by six DISTINCT
principals**: Finance, Tax, Legal, Investment, Entity Management, Treasury
(`distribution_run_approvals`; unique (run, role); maker-checker — the
calculator cannot review, one principal holds at most one role per run).
Release writes, atomically:

* `private_fund_distributions` rows (RoC / gain / carry split) — existing
  private-capital register (no parallel investor master),
* append-only `investor_capital_account_movements` + participant balance
  updates (distributed/carry),
* `investment_escrow_holds` for held-back amounts,
* `cash_obligations` (DISTRIBUTION) — the integration with the Enterprise Cash
  Waterfall and Finance OS (obligations then flow through Engine A's governed
  stages).

No journal is posted; no money moves; CAP_POSTING stays locked. NOELIA / HIVE
is advisory and holds none of the six roles.

## Safeguards

* Idempotent realized proceeds (tenant-unique key); duplicate runs impossible.
* Withholding references `tax_determination_rules` — a missing/unusable rule
  fails the calculation closed; no rate is invented, nothing is filed or paid.
* TZ Mainland vs Zanzibar distinctions live in the referenced tax rules, never
  merged here.
* Transaction and reporting currency preserved; the engine performs no FX.

## Tests

`tests/finance/investment-waterfall.test.ts` (17) + integration + security
suites: capital return, preferred accrual, catch-up, carry, residual, multiple
investors, partial realization, escrow, withholding, clawbacks, rounding,
duplicate proceeds, capital-account reconciliation, agreement versioning,
approval security (SoD, quorum), release registers, no-journal boundary.
