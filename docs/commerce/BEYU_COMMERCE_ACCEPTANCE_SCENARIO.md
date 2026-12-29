# BEYU OS — End-to-End Simulated Acceptance Scenario (`DATA HARAKA TZ`)

Label: **`SIMULATED`** — all entities, orders, balances, provider references, and outputs are synthetic test fixtures generated against disposable local PostgreSQL 16. Zero real money, real bundles, real customers, or live telecom operators were involved.

Automated Suite: `tests/commerce/integration-e2e-simulated.test.ts` + `tests/commerce/domain-engines.test.ts` + `tests/commerce/distribution-telecom.test.ts` + `tests/commerce/ui-and-api-boundary.test.ts`.

## 20 Happy-Path Steps (Verified in `SIMULATED` Mode)
1. Register `DATA HARAKA TZ` (`DATA POPOTE, MUDA WOWOTE`) as pre-launch simulated brand (`PROPOSED` / `PENDING_ASSESSMENT` / `SIMULATION_ONLY`).
2. Initialize telecom provider catalogue (`MOCK_TELECOM_SANDBOX` + 5 unconfigured TZ operator placeholders).
3. Record source-attributed consumer-example operator policy (`UNVERIFIED_EXAMPLE`).
4. Create wholesale supplier draft (`PENDING_VERIFICATION` / `INACTIVE`).
5. Independently verify and activate supplier using second user (`checkerA` ≠ `makerA`).
6. Create telecom bundle SKU `DH-VODA-1GB-D` (`1 GB DAILY`, cost `TZS 1,300`, retail `TZS 1,500`, markup/margin bps validated by DB CHECK).
7. Independently approve and activate SKU (`checkerA` ≠ `makerA`).
8. Onboard `MASTER_AGENT` → `SUPER_AGENT` → `AGENT` hierarchy (cycle/tier/tenant validated).
9. Independently verify and activate field agent (`checkerA` ≠ `makerA`).
10. Create and independently approve versioned commission plan (`DH-STD-50`, `TZS 50` fixed/bundle).
11. Create agent operational float visibility account (`is_legally_held_customer_funds = false`, low threshold `TZS 1,000` triggering `LOW_OPERATIONAL_FLOAT` alert).
12. Submit float replenishment request (`TZS 10,000`) and independently approve (`checkerA` ≠ `makerA`).
13. Register customer `Asha M. (Sim)` with `transactionalConsent = true`, masked `+255 *** *** 678`, and 64-hex tenant-scoped MSISDN hash.
14. Create WhatsApp-channel order with idempotency key (immutable pricing snapshot, `VALIDATED`).
15. Transition payment axis `PENDING → INITIATED → VERIFIED` with official reference `SIM-PAY-1`.
16. Execute telecom bundle fulfilment via `MOCK_TELECOM_SANDBOX` (`SUCCEEDED`, `isSimulated: true`, `SIM-TEL-*` ref).
17. Transition order to `COMPLETED` and confirm non-posting `commerce_financial_evidence` rows emitted (`journals_posted = false`, `CAP_POSTING` locked).
18. Accrue agent commission (`TZS 50`) for verified+succeeded order and emit `COMMISSION_ACCRUAL` evidence.
19. Prepare agent commission settlement pack and independently approve (`checkerA` ≠ `makerA`).
20. Confirm executive overview, RLS isolation under `beyu_runtime` (Tenant B sees 0, Tenant A sees ≥ 2), alert disposition, and read-only NOELIA tools (`sideEffects: "NONE"`).

## 12 Exception Scenarios (Verified)
| # | Exception Scenario | Expected Safe Outcome | Automated Coverage |
|---|---|---|---|
| E1 | Duplicate order submission (same `idempotency_key`) | Idempotent replay (`idempotentReplay: true`), no duplicate row | `integration-e2e-simulated.test.ts` |
| E2 | Self-approval of supplier | Blocked by SoD error & DB CHECK | `integration-e2e-simulated.test.ts` |
| E3 | Self-approval of product price | Blocked by SoD error & DB CHECK | `integration-e2e-simulated.test.ts` |
| E4 | Self-approval of float request | Blocked by SoD error & DB CHECK | `integration-e2e-simulated.test.ts` |
| E5 | Self-approval of settlement | Blocked by SoD error & DB CHECK | `integration-e2e-simulated.test.ts` |
| E6 | Fulfilment attempted before payment verified | Blocked (`expected VERIFIED`) & state machine error | `integration-e2e-simulated.test.ts` + `domain-engines.test.ts` |
| E7 | Real fulfilment via `VODACOM_TZ` while disabled | Blocked (`DISABLED` / `PROVIDER_NOT_CONFIGURED`) & DB CHECK | `integration-e2e-simulated.test.ts` + `distribution-telecom.test.ts` |
| E8 | Marking mock provider `VERIFIED` or `journals_posted = true` or `is_legally_held_customer_funds = true` | Rejected by PostgreSQL CHECK constraints | `integration-e2e-simulated.test.ts` |
| E9 | Ambiguous provider timeout (`TIMEOUT_AMBIGUOUS`) | Routed to `MANUAL_REVIEW`, `CRITICAL` `AMBIGUOUS_FULFILMENT` alert raised, blind retry blocked | `integration-e2e-simulated.test.ts` + `domain-engines.test.ts` |
| E10 | Tampering with `commerce_product_versions` or `commerce_order_events` | Rejected by `beyu_reject_commerce_history_mutation` trigger | `integration-e2e-simulated.test.ts` |
| E11 | Commission accrual on cancelled / failed / refunded / unverified orders | Refused with `CommissionEligibilityError`; reversal appends mirror entry | `distribution-telecom.test.ts` + `integration-e2e-simulated.test.ts` |
| E12 | Agent hierarchy cycle, inverted tier, self-parent, or cross-tenant parent | Refused with `HierarchyValidationError` | `distribution-telecom.test.ts` |

Additional covered edge cases: WhatsApp order blocked without consent, screenshot-as-proof rejected in `/pay`/`/lipa`, negative margin & excessive discount blocked without override, price revision forcing `v2 DRAFT / PENDING_APPROVAL`, customer support case creation for delayed bundle, cross-tenant RLS isolation under `beyu_runtime`.
