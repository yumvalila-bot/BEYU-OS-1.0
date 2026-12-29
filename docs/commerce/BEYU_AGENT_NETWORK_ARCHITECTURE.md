# BEYU OS — Agent Network & Distribution Architecture

Status: `IMPLEMENTED` / `VERIFIED` (domain services, API routes, portal UI, unit & PG16 integration tests)

## Hierarchy Model
```
COMPANY_DIRECT (rank 0)
  └── MASTER_AGENT (rank 1)
        └── SUPER_AGENT (rank 2)
              └── AGENT (rank 3)
                    └── Customer orders (commerce_orders)
```
Implemented in `src/lib/distribution/hierarchy.ts` and enforced transactionally in `src/lib/distribution/service.ts`:
- Self-parenting blocked at DB CHECK (`distribution_agents_no_self_parent_chk`) and service layer.
- Multi-hop cycle detection walks upward through the tenant graph (`CYCLE_DETECTED`).
- Inverted tier assignments blocked (`INVALID_TIER_EDGE`).
- Cross-tenant parent links blocked (`CROSS_TENANT_PARENT`).
- Optional links to canonical `users` (`GlobalUserID`) and `employees` (HCM master) prevent duplicate identities.

## Deterministic Commission Engine (`src/lib/distribution/commission.ts`)
Supported rule types (all integer `bigint` minor units):
- `FIXED`: `fixed_amount_minor * quantity`
- `PERCENTAGE`: `round(net_revenue_minor * rate_bps / 10000)`
- `PRODUCT_SPECIFIC`: SKU-bound fixed rule
- `TIERED`: period-unit bracket lookup with fixed or bps payout
- `BONUS`: base rule + threshold bonus when `periodUnitsAchieved >= bonusThresholdUnits`

Invariants:
- Accrual is **strictly refused** unless `order_status IN ('FULFILLED','COMPLETED') AND payment_status = 'VERIFIED' AND fulfilment_status = 'SUCCEEDED'`.
- Reversals are append-only `REVERSAL` entries linked via `reverses_commission_id` and emit contra `COMMISSION_REVERSAL` financial evidence.
- Commission plans require independent maker-checker approval (`approved_by <> created_by`) before becoming `ACTIVE`.

## Operational Float Visibility (NOT a Wallet)
- `distribution_float_accounts` tracks `SUPPLIER_PREPAID_CREDIT` and `AGENT_OPERATIONAL_FLOAT` balances (`available`, `reserved`, `utilized`, `lowThreshold`).
- Hard DB CHECK `is_legally_held_customer_funds = false` prevents representing operational visibility as customer deposit accounts or mobile-money wallets.
- Replenishment, reservation, release, and adjustment requests enforce maker-checker SoD (`approved_by <> requested_by`).
- Falling below `low_threshold_minor` emits deduplicated `LOW_SUPPLIER_CREDIT` / `LOW_OPERATIONAL_FLOAT` alerts.

## Maker-Checker Settlements
- Covers `AGENT_COMMISSION` and `SUPPLIER_RECONCILIATION` settlement packs.
- Lifecycle: `DRAFT → SUBMITTED → APPROVED → PAID_EXTERNALLY → RECONCILED` (plus `DISPUTED` / `REVERSED`).
- Preparer cannot approve own settlement (enforced in both service and DB CHECK `distribution_settlements_sod_chk`).

## Mobile-First Agent Portal & Roles
- UI: `/os/commerce/agents` (`src/app/os/commerce/agents/page.tsx`) with responsive grids and horizontal-scroll tables.
- API: `/api/v1/distribution/agents?scope=self` returns strictly the authenticated user's own bound agent record, downline count, orders, commissions, and operational float.
- Role separation: `FIELD_AGENT` (scoped read/order-create/float-request), `COMMERCE_MANAGER` (operations, zero approvals), `COMMERCE_APPROVER` (independent reviewer), `AUDITOR` (strictly read-only).
