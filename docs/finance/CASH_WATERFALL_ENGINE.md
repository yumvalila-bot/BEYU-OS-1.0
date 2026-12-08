# Enterprise Cash Waterfall — technical design (migrations 0095, engine `cash-waterfall-1.0.0`)

Status: implemented on PR #145. This document describes exactly what exists.

## Purpose

Classify cash, recognize inflows, and allocate available liquidity across a
**governed, versioned stage order** with reproducible, traceable outputs:
opening cash → inflows → available liquidity → restrictions → obligations →
allocations → reserve shortfalls → funding gaps → eligible distributable cash →
closing balances.

## Architecture

| Layer | Path | Role |
| --- | --- | --- |
| Pure engine | `src/lib/finance/cash-waterfall-core.ts` | Deterministic calculation: BigInt minor units, no clock, no DB. `runCashWaterfall`, `classify`, `assertActualsOnly`, conservation assert, sha256 reproducibility hash. |
| Domain service | `src/lib/finance/cash-waterfall.ts` | Registers + audit (`withAuditTransaction`): positions, events, obligations, policies, forecasts, runs. SoD on approvals. |
| Registers | `drizzle/0095_enterprise_cash_waterfall.sql` | `cash_positions`, `cash_flow_events`, `cash_obligations`, `cash_allocation_policies`, `cash_allocation_stages`, `cash_forecasts`, `cash_forecast_lines`, `cash_waterfall_runs`, `cash_waterfall_run_lines` — all tenant-RLS (+FORCE). |
| API | `src/app/api/v1/finance/cash/**` | `guarded` + `withIdempotency` handlers. |
| UI | `src/app/os/finance/waterfalls` | Read-only runs register (shared with Engine B). |

## Semantics

* **Classifications (every balance keeps source, reconciliation status and
  evidence):** bank-reported vs GL cash; reconciled vs unreconciled; restricted
  / unrestricted / committed / operating-reserve. Conservation identity:
  `bank + gl = reconciled + unreconciled = availability split = opening cash`.
* **Inflow taxonomy:** customer receipts, receivables collections, operating
  receipts, financing proceeds, capital contributions, investment proceeds,
  approved intercompany receipts, asset disposals, other authorized receipts,
  authorized payments (outflow events). A DB CHECK forbids capital/financing/
  investment kinds without a source reference; revenue kinds can never carry
  capital semantics. Duplicate recognition is structurally impossible
  (tenant-unique `idempotency_key`).
* **Allocation stages are governed DATA.** The policy records
  `governing_basis` (LAW | AGREEMENT | COVENANT | ENTITY_POLICY) +
  `governing_ref`; the engine hardcodes no priority. Stage caps
  (`max_allocation_minor`, `percentage_cap_bps`), reserve floors
  (`min_reserve_floor_minor`) and eligibility references are per-stage data.
* **Available liquidity** = policy-filtered positions (default: UNRESTRICTED
  and RECONCILED only) + recognized inflows. Unreconciled or restricted cash is
  classified but never silently spendable.
* **Obligations** fill in due-date order (overdue first naturally); partial
  payments reduce only the outstanding amount; shortfalls on mandatory stages
  become the funding gap. Reserve retention leaves the pool but remains cash
  (protected liquidity, not a payment).
* **Eligible distributable cash** is the liquidity remaining at the
  `AUTHORIZED_DISTRIBUTIONS` stage boundary (§4.10) — a computed balance after
  restrictions, earlier obligations and reserve requirements. It is **not** a
  payment authorization.
* **Forecasts** (`cash_forecasts`/`cash_forecast_lines`, horizons daily →
  annual + rolling 13-week, scenarios BASE/UPSIDE/DOWNSIDE/STRESS) live in
  separate tables from actuals. `assertActualsOnly` rejects forecast rows in an
  ACTUAL run; forecasts can never authorize a payment or create actual entries.
  `forecastVariance` compares forecast lines against actual flow events.
* **Rounding:** `LARGEST_REMAINDER` (default; FLOOR / HALF_AWAY_FROM_ZERO
  recorded per policy). Integer minor units end to end; `applyBps` is
  half-away-from-zero.

## Governance and boundaries

* Policy approval and run approval are segregated from their makers
  (`created_by`/`executed_by` ≠ approver, enforced in the service and paired
  with DB CHECKs for approval-evidence coupling).
* The service records and calculates only. **No journal is posted, no payment
  is made, CAP_POSTING stays locked and fail-closed.** Releasing cash is the
  separate Finance OS authorization path.
* Forecasts are advisory planning data, never authority.

## Integration seams (registered, not reimplemented)

`register_mappings` rows RMAP-CASH-001..006 map these registers to Finance OS
GL/journals, bank reconciliation, treasury positions, HCM payroll obligations
and Tax Knowledge. `cash_positions.source_ref` points at the source of truth
(treasury/ledger/bank registers); no parallel ledger exists. FX conversion goes
through `src/lib/finance/fx.ts` (approved effective-dated rates only) and is
not performed inside the engine.

## Conventions

* Engine version `cash-waterfall-1.0.0`; every run records engine version +
  reproducibility hash over stable-stringified inputs.
* Amounts: `numeric(38,0)` minor units; rates in bps.

## Tests

`tests/finance/cash-waterfall.test.ts` (16) + `tests/finance/waterfall-integration.test.ts`
+ `tests/finance/waterfall-security.test.ts`: governed stage order, restricted
cash, reserve protection, insufficient liquidity, overdue obligations, partial
payments, multi-currency, duplicate events, reconciliation status, entity
isolation, forecast separation, reproducibility, RLS isolation, no-journal
boundary.
