# BEYU OS — Payment Integration Matrix (Enterprise Commerce)

Status: `PARTIAL` — reuses canonical `src/lib/payments/`; `REAL_PROVIDER_E2E = BLOCKED_NOT_ATTEMPTED`

## Design Decisions
- Enterprise Commerce **does not** create a second payment platform or duplicate webhook store. Orders link to canonical `payment_transactions.id` via FK.
- Payment screenshots are **explicitly rejected** as proof of payment across commands (`/pay`, `/lipa`), APIs, and order state transitions (`PAYMENT_VERIFIED` requires verified provider evidence).
- Currency arithmetic imports `CURRENCY_EXPONENTS` canonically from `src/lib/payments/money.ts` (`TZS: 0`, `KES: 2`, `UGX: 0`, `USD: 2`).

## Provider Readiness Matrix (Grounded in `docs/audit/PAYMENT_PROVIDER_RESEARCH_TANZANIA.md`)
| Rail / Provider | Code Status | Integration State | Real E2E | Evidence / Blocker |
|---|---|---|---|---|
| Local Mock Sandbox | `IMPLEMENTED` | `MOCK_SANDBOX` (`isMock: true`) | `SIMULATED` | `src/lib/payments/providers/mock.ts`; `PRODUCTION_VERIFIED` unreachable |
| Vodacom M-Pesa TZ | `NOT IMPLEMENTED` | `NOT_INTEGRATED` | `BLOCKED_NOT_ATTEMPTED` | Requires merchant credentials, callback TLS, contractual agreement |
| Airtel Money TZ | `NOT IMPLEMENTED` | `NOT_INTEGRATED` | `BLOCKED_NOT_ATTEMPTED` | Requires partner API credentials & agreement |
| Yas / Mixx by Yas (legacy Tigo Pesa) | `NOT IMPLEMENTED` | `NOT_INTEGRATED` | `BLOCKED_NOT_ATTEMPTED` | Alias gap `GAP-COM-11` (`TIGO_PESA_TZ` vs `MIXX_YAS_TZ`); Commerce uses canonical `YAS_TZ` |
| Halopesa TZ | `NOT IMPLEMENTED` | `NOT_INTEGRATED` | `BLOCKED_NOT_ATTEMPTED` | Requires partner credentials & agreement |
| NMB / CRDB / GePG / Bank Rails | `NOT IMPLEMENTED` | `NOT_INTEGRATED` | `BLOCKED_NOT_ATTEMPTED` | No credentials or sandbox access in repo |

## Known Pre-Existing Cross-Module Gaps (Documented, Not Altered Here)
- `GAP-COM-04`: `src/lib/finance/exact-money.ts` omits `TZS` (defaults to scale `2`). Left untouched per minimal-diff discipline; Commerce uses `src/lib/payments/money.ts` (`TZS: 0`).
- `GAP-COM-05`: `src/app/os/finance/payments/page.tsx:12` hardcodes `value / 100`. All new `/os/commerce/` pages use `formatMoneyDisplay(BigInt(...), currency)` with zero hardcoded division.
- `GAP-COM-11`: Duplicate legacy alias `TIGO_PESA_TZ` / `MIXX_YAS_TZ` in payments docs/constants. Telecom adapter standardizes on `YAS_TZ`.

## Finance OS Reconciliation Boundary
- Commerce emits append-only `commerce_financial_evidence` rows (`SALE`, `COST_OF_SALES`, `PAYMENT_FEE`, `COMMISSION_ACCRUAL`, `COMMISSION_REVERSAL`, `REFUND`, `TAX_ESTIMATE`).
- `journals_posted` is hard-locked `false` in PostgreSQL.
- `CAP_POSTING` remains `LOCKED` — Finance OS (`src/lib/finance/posting-engine.ts`) remains the sole `journal_entries` writer.
