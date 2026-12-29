# BEYU OS Enterprise Commerce & Distribution — Architecture

**Programme Phase:** Phase 1 — Architecture & Gap Closure  
**Constitutional Status:** SHARED ENTERPRISE CAPABILITY (NOT a Sector OS)  
**First Commercial Use Case:** DATA HARAKA TZ (`DATA POPOTE, MUDA WOWOTE`)

---

## 1. Constitutional Placement & Non-Duplication ADRs

### ADR-COM-001: Shared Kernel Capability, Not a Sector OS
- **Decision:** Implement Enterprise Commerce, Distribution Agent Network, and Telecom Fulfilment Adapter as shared governed capabilities inside the Enterprise Operating Kernel (`src/lib/commerce/`, `src/lib/distribution/`, `src/lib/telecom/`).
- **Prohibited:** `TELECOM_OS`, `COMMERCE_OS`, `HCM_OS`, `FOUNDATION_OS`, `FAMILY_OFFICE_OS` are NOT created.
- **Reusability:** `commerce_products` supports `PHYSICAL`, `DIGITAL`, `SERVICE`, and `TELECOM_BUNDLE`. Vertical-specific fields live in extension tables (`commerce_telecom_bundle_specs`). `HEALTH_OS`, `AGRICULTURE_OS`, `UJENZI_OS`, `FINANCE_OS`, and Country Holding Companies consume the same catalogue, pricing, order, customer, supplier, and agent primitives.
- **DATA HARAKA TZ:** Registered as configurable data in `commerce_brands` linked to `tenants` and `legal_entities`, never hardcoded as a Sector OS or automatically incorporated.

### ADR-COM-002: Ownership Boundaries

| Layer | Owns | Explicitly Does NOT Own |
|---|---|---|
| BEYU OS Control Plane | Governance, authority, entity/tenant registries, RBAC/ABAC/RLS, policy enforcement, audit & event streams, idempotency | Operational sales execution, accounting entries, provider secrets |
| Enterprise Commerce | Brands, suppliers, generic catalogue, pricing resolution, customers, orders, dual-axis lifecycle, support cases, commercial alerts, commercial evidence handoff | General ledger, tax filing, employee master, live payment rails, AI authority |
| Distribution Network | Territories, configurable agent hierarchy, commission plans/accruals/reversals, operational float visibility, settlement coordination | Customer deposit wallets, employee payroll, general ledger posting |
| Finance OS | Canonical ledger (`journal_entries`/`journal_lines`), accounting policies, tax determinations, financial reconciliation, period locks, `CAP_POSTING` | Product catalogue, telecom fulfilment, operational agent workflows |
| Payments Capability | Provider-neutral payment ingestion, HMAC verification, matching, settlement batches, exceptions | Order fulfilment decisions, commission calculation |
| HCM Capability | Employee master (`employees`), employment lifecycle, regulated credentials | Non-employee distribution agents (linked via optional `employee_id` FK only) |
| Communications Capability | Channels, consent ledger, templates, conversations, webhook HMAC, simulated adapter | Commercial order state machines, unofficial WhatsApp automation |
| Telecom Adapter | Operator catalogue mapping, policy evaluation, authorized fulfilment gateway, status/reference tracking, ambiguous-outcome quarantine | Pricing authority, ledger posting, commercial resale authorization |
| NOELIA / HIVE | Read-only commercial analytics, scenario simulation, anomaly digest, advisory recommendations | Payments, refunds, price edits, commission approval, provider activation, postings |

### ADR-COM-003: Dual-Axis Order State Machine (Payment ≠ Fulfilment)
- `order_status`: `DRAFT → VALIDATED → PAYMENT_PENDING → PAYMENT_VERIFIED → FULFILMENT_PENDING → FULFILMENT_PROCESSING → FULFILLED → COMPLETED` plus exception states (`CANCELLED`, `PAYMENT_FAILED`, `FULFILMENT_FAILED`, `REFUND_PENDING`, `REFUNDED`, `DISPUTED`, `MANUAL_REVIEW`).
- `payment_status` and `fulfilment_status` are stored as independent columns and validated against explicit default-deny transition tables.
- Verified payment NEVER marks an order `FULFILLED`.
- A screenshot or unverified customer claim NEVER advances `payment_status` to `VERIFIED`.

### ADR-COM-004: Monetary Precision & Financial Boundary
- Commercial prices, costs, commissions, fees, taxes, and float figures use exact integer minor units (`numeric(38, 0)` in Postgres; safe integer / `BigInt` in TypeScript) using `CURRENCY_EXPONENTS` from `src/lib/payments/money.ts` (`TZS: 0`, zero decimal places).
- Markup vs Margin discipline reuses `src/lib/pricing/costing.ts` (`MarkupRate` vs `MarginRate` branded types) and DB CHECK constraints enforcing `markup_bps = (price-cost)/cost` and `margin_bps = (price-cost)/price`.
- Commercial financial consequences emit append-only `commerce_financial_evidence` rows with DB-enforced `journals_posted = false`. No journal entry is ever written outside `src/lib/finance/posting-engine.ts`, and `CAP_POSTING` remains `LOCKED`.
- `distribution_float_accounts` provides operational credit visibility ONLY (`is_legally_held_customer_funds = false` DB CHECK) — never a wallet or deposit-taking ledger.

### ADR-COM-005: Telecom Provider Honesty & Ambiguous-Outcome Safety
- Every provider carries an explicit `integration_state` (`NOT_CONFIGURED`, `CONFIGURED`, `CONNECTED`, `VERIFIED`, `DEGRADED`, `FAILED`, `SIMULATED`) and `is_mock`.
- Real fulfilment defaults to `real_fulfilment_enabled = false`, guarded by DB CHECK requiring: `is_mock = false`, `contract_status = 'VERIFIED'`, non-null contract dates, `licensing_assessment_status = 'APPROVED'`, `credential_env_ref IS NOT NULL`, `integration_state = 'VERIFIED'`.
- `TIMEOUT_AMBIGUOUS` responses quarantine the fulfilment request into `MANUAL_REVIEW` and refuse automatic retry to prevent duplicate bundle delivery.

### ADR-COM-006: Personal Data Protection (PDPA Posture)
- Recipient MSISDNs are stored masked (`+2557****567`) and SHA-256 hashed (`msisdn_hash`) for deduplication/lookup; raw MSISDNs are never logged or returned in list dashboards.
- Consent flags (`transactional_consent`, `promotional_consent`) gate communications; promotional WhatsApp messages are denied without explicit opt-in.

## 2. Failure Modes & Mitigations

| Failure Mode | Mitigation |
|---|---|
| Duplicate order / double charge | Unique `(tenant_id, idempotency_key)` on `commerce_orders` + API `withIdempotency()` |
| Duplicate bundle delivery | Unique `(tenant_id, idempotency_key)` + active-attempt guard on `telecom_fulfilment_requests` |
| Ambiguous operator timeout | Quarantined in `TIMEOUT_AMBIGUOUS` → `MANUAL_REVIEW`; auto-retry refused |
| Negative-margin sale | Blocked unless explicit approved promotion / override flag & discount limit check |
| Circular agent hierarchy | Self-parent DB CHECK + ancestor-chain cycle walk inside transaction |
| Self-approval of pricing/suppliers/commissions/settlements | DB CHECK (`approved_by IS NULL OR approved_by <> created_by/proposed_by/requested_by`) |
| Cross-tenant / cross-agent leakage | `withTenantDatabaseContext` + FORCE RLS + server-side agent subtree predicate |
| Forged payment/WhatsApp webhook | HMAC-SHA256 verification over raw bytes + timestamp skew check + fail-closed if secret absent |
| Unofficial provider promotion | DB CHECK constraints on `telecom_providers` prevent mock or unverified real activation |

## 3. Migration & Rollback Strategy

- Single additive expand-only migration: `drizzle/0108_enterprise_commerce_distribution_telecom.sql`.
- No edits to migrations `0000`–`0107`. No `GRANT` statements in SQL; privileges granted via `scripts/runtime-privilege-allowlist.ts` + `scripts/setup-db-role.ts`.
- Rollback: application revert leaves additive tables inert and `CAP_POSTING` locked; real telecom/payment providers remain disabled by default.
