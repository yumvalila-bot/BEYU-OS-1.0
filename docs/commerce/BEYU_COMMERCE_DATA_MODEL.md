# BEYU OS — Enterprise Commerce Data Model (`0108`)

Status: `VERIFIED` (applied cleanly to disposable PostgreSQL 16; `integrity.ts --with-ledger` and `audit-runtime-privileges.ts` passed)  
Migration: `drizzle/0108_enterprise_commerce_distribution_telecom.sql` (additive, expand-only, zero `GRANT`/`REVOKE`)  
Snapshot: `drizzle/meta/0108_snapshot.json` (chained `0105 → 0108`, 21 new tables, SHA-256 `6f3acf3ddf9a`)

## Architectural Boundaries
- Shared kernel capability — **NOT** `COMMERCE_OS` and **NOT** `TELECOM_OS`.
- Reuses canonical `tenants`, `legal_entities`, `countries`, `users` (`GlobalUserID`), `parties`, `employees` (HCM), `payment_transactions`, and `business_events`.
- Exact monetary columns use `numeric(38,0)` integer minor units paired with explicit ISO-4217 `currency` (`TZS` exponent `0` via `src/lib/payments/money.ts`).
- Phone numbers are stored exclusively as masked display values (`+255 *** *** 678`) plus tenant-scoped 64-hex SHA-256 / HMAC-SHA-256 hashes.

## Table Inventory (21 Tables)

### 1. Enterprise Commerce (`src/db/schema/commerce.ts` — 11 tables)
| Table | Purpose | Key DB Invariants | Allowlist Class |
|---|---|---|---|
| `commerce_brands` | Configurable brands (e.g. `DATA HARAKA TZ`) | Currency len 3; reg/lic/op status CHECKs | `NO_DELETE` |
| `commerce_suppliers` | Suppliers & aggregators | Date window; `VERIFIED` requires ref+verifier+timestamp; SoD `verified_by <> created_by`; `ACTIVE` requires `VERIFIED` | `NO_DELETE` |
| `commerce_products` | Generic SKUs (physical/digital/service/bundle) | Markup/margin bps honesty CHECKs; `ACTIVE` requires `APPROVED`; SoD `approved_by <> created_by` | `NO_DELETE` |
| `commerce_product_versions` | Immutable historical pricing snapshots | Unique `(product_id, version)`; `beyu_reject_commerce_history_mutation` trigger blocks UPDATE/DELETE | `INSERT_ONLY` |
| `commerce_telecom_bundle_specs` | Telecom bundle extension | Operator enum incl. `YAS_TZ`; size > 0; validity hours > 0 | `NO_DELETE` |
| `commerce_customers` | Customer profile & consent | Unique `(tenant_id, msisdn_hash)`; hash len 64; `sw`/`en` locale | `NO_DELETE` |
| `commerce_orders` | 3-axis order lifecycle | Unique `(tenant_id, idempotency_key)` & order number; `FULFILLED`/`COMPLETED` requires `payment_status='VERIFIED' AND fulfilment_status='SUCCEEDED'` | `NO_DELETE` |
| `commerce_order_events` | Append-only transition audit trail | `beyu_reject_commerce_history_mutation` trigger blocks UPDATE/DELETE | `INSERT_ONLY` |
| `commerce_support_cases` | Customer complaints & support | Priority/status/category CHECKs | `NO_DELETE` |
| `commerce_financial_evidence` | Non-posting Finance OS handoff | Hard CHECK `journals_posted = false` (`CAP_POSTING` stays LOCKED); unique idempotency key | `NO_DELETE` |
| `commerce_alerts` | Deduplicated commercial alerts | Partial unique index `(tenant_id, dedupe_key) WHERE status = 'OPEN'` | `NO_DELETE` |

### 2. Distribution & Agent Network (`src/db/schema/distribution.ts` — 7 tables)
| Table | Purpose | Key DB Invariants | Allowlist Class |
|---|---|---|---|
| `distribution_territories` | Hierarchical territories | No self-parent CHECK | `NO_DELETE` |
| `distribution_agents` | Multi-tier agent registry | No self-parent CHECK; tier enum; optional `user_id`/`employee_id`; SoD `verified_by <> created_by` | `NO_DELETE` |
| `distribution_commission_plans` | Versioned commission plans | Bounds CHECKs; `ACTIVE` requires approver; SoD `approved_by <> created_by` | `NO_DELETE` |
| `distribution_commissions` | Accruals & append-only reversals | Unique idempotency key; SoD `approved_by <> recorded_by` | `NO_DELETE` |
| `distribution_float_accounts` | Operational credit visibility | Hard CHECK `is_legally_held_customer_funds = false` (not a customer wallet) | `NO_DELETE` |
| `distribution_float_requests` | Replenishment/reservation workflow | Amount > 0; SoD `approved_by <> requested_by` | `NO_DELETE` |
| `distribution_settlements` | Agent & supplier settlements | `net = gross - deductions >= 0`; `APPROVED`/`PAID_EXTERNALLY`/`RECONCILED` require approver; SoD `approved_by <> requested_by` | `NO_DELETE` |

### 3. Telecom Fulfilment Adapter (`src/db/schema/telecom.ts` — 3 tables)
| Table | Purpose | Key DB Invariants | Allowlist Class |
|---|---|---|---|
| `telecom_providers` | Provider readiness & gating | Mock never `VERIFIED`; `real_fulfilment_enabled` blocked unless non-mock + `VERIFIED` state + verified contract dates + licensing approval + `credential_env_ref` + approver; SoD | `NO_DELETE` |
| `telecom_operator_policies` | Source-attributed policy rules | Scope (`CONSUMER_EXAMPLE`/`COMMERCIAL_CONTRACT`/`REGULATORY`); `APPROVED` requires approver | `NO_DELETE` |
| `telecom_fulfilment_requests` | Idempotent fulfilment log | Unique `(tenant_id, idempotency_key)`; partial unique active order guard; `SUCCEEDED` requires `provider_reference` | `NO_DELETE` |

## Row-Level Security & Runtime Privileges
- All 21 tables apply `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`.
- Policy expression: `USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope()) WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())`.
- `beyu_runtime` (`rolsuper=false`, `rolbypassrls=false`) audited cleanly across all 593 tables (`audit-runtime-privileges.ts` passed with 0 failures).
