# BEYU OS Enterprise Commerce — Capability Inventory

**Programme Phase:** Phase 0 — Live Repository Reality Check  
**Status Key:** `Existing and reusable` | `Existing but incomplete` | `Existing but defective` | `Existing but not integrated` | `Missing` | `Documented only` | `Blocked by external dependency`

| Capability Area | Classification | Repository Evidence | Reuse / Action Plan |
|---|---|---|---|
| Legal entities, tenants, countries, jurisdictions | Existing and reusable | `src/db/schema/core.ts` (`tenants`, `legal_entities`, `countries`, `jurisdictions`, `org_units`) | Reuse via FK references; do NOT duplicate entity masters |
| Multi-company profile & lifecycle | Existing and reusable | `src/db/schema/mcm.ts` (`legal_entity_profiles`, `mcm_country_profiles`) | Reuse for group oversight; add `commerce_brands` only for configurable commercial brands |
| Identity & GlobalUserID | Existing and reusable | `src/db/schema/identity.ts`, `src/lib/identity.ts`, `src/lib/session.ts` | Reuse exclusively; optional FK from `commerce_customers` & `distribution_agents` |
| RBAC / ABAC / Tenant isolation / RLS | Existing and reusable | `src/lib/authz.ts`, `src/lib/tenant-scope.ts` (`withTenantDatabaseContext`, `tenantScopeIds`), `src/lib/api.ts` (`guarded`) | Extend `PERMISSIONS` & `ROLE_PERMISSIONS` in `src/lib/constants.ts` |
| Audit log & enterprise events (hash-chained) | Existing and reusable | `src/lib/audit.ts` (`recordAuditTx`, `publishEventTx`) | Reuse atomically in every mutation transaction |
| Durable idempotency | Existing and reusable | `src/lib/idempotency.ts` (`claimIdempotencyKey`, `completeIdempotencyKey`, `releaseIdempotencyKey`) | Reuse at API boundary + DB unique `idempotency_key` columns |
| Pricing, markup/margin & profitability ladder | Existing and reusable | `src/db/schema/pricing.ts`, `src/lib/pricing/costing.ts` | Reuse `markupRate`, `marginRate`, `discountImpact`, `buildProfitabilityLadder` |
| Exact money (payment minor units) | Existing and reusable | `src/lib/payments/money.ts` (`CURRENCY_EXPONENTS`, `TZS: 0`, `majorUnitsString`, `netOf`) | Reuse directly via `src/lib/commerce/money.ts` |
| Exact money (Finance OS BigInt) | Existing but incomplete | `src/lib/finance/exact-money.ts` (TZS missing from `CURRENCY_MINOR_UNITS`, defaults to scale 2) | Document gap; bridge with `majorUnitsString()` |
| Payment provider-neutral engine | Existing and reusable | `src/lib/payments/` (`domain.ts`, `adapter.ts`, `mock.ts`, `ingest.ts`, `reconcile.ts`, `settlement.ts`) | Reuse! Link `commerce_orders.payment_transaction_id` to `payment_transactions` |
| Live Tanzanian mobile money rails (M-Pesa, Airtel, Mixx/Yas, HaloPesa) | Blocked by external dependency | `src/lib/payments/providers/index.ts` (all `NOT_INTEGRATED`, `NOT_ISSUED`) | Keep disabled; simulate via `MOCK_SANDBOX` only |
| Finance OS ledger & `CAP_POSTING` gate | Existing and reusable | `src/lib/finance/posting-engine.ts`, `src/lib/decision-authority.ts` | Keep `CAP_POSTING` `LOCKED`; emit non-posting `commerce_financial_evidence` |
| Single-entry business & tax events | Existing and reusable | `src/db/schema/business-events.ts` (`business_events`, `tax_events`) | Reference via nullable FK from `commerce_financial_evidence` |
| Tax engine & Tanzania authority inventory | Existing and reusable | `src/lib/finance/tanzania-tax-computation-engine.ts`, `src/lib/finance/tra-source-inventory.ts` | Store `tax_classification` on products; never hardcode unratified tax rates in commerce engine |
| HCM employee master | Existing and reusable | `src/db/schema/people.ts`, `src/lib/hcm.ts` | Optional `employee_id` FK on `distribution_agents`; never duplicate employees |
| Communications platform & WhatsApp channel | Existing and reusable | `src/db/schema/communications.ts`, `src/lib/communications/` (registry, consent, templates, webhook HMAC) | Reuse contracts; build bilingual conversational order router on top |
| Live WhatsApp Business API (Meta Cloud API) | Blocked by external dependency | `src/lib/communications/provider-registry.ts` (only `createSimulatedAdapter` executable) | Implement safe webhook + bilingual parser + simulated adapter |
| NOELIA AI & HIVE tool runtime | Existing and reusable | `src/lib/noelia/tool-registry.ts`, `src/lib/noelia/default-tools.ts`, `src/lib/noelia/epistemics.ts` | Add read-only advisory tools in `src/lib/noelia/commerce-tools.ts` |
| Local generative LLM runtime (Ollama) | Blocked by external dependency | `AGENTS.md` §7 (absent in sandbox) | Deterministic advisory intelligence only; honest `NOT_CONNECTED` status |
| Generic Enterprise Product & Service Catalogue | Missing | Only agriculture-specific `src/db/schema/agriculture.ts` `products` exists | Implement `commerce_products`, `commerce_product_versions`, `commerce_telecom_bundle_specs` |
| Generic Commercial Brand Registration | Missing | Only `legal_entities.trading_name` exists | Implement `commerce_brands` referencing `legal_entities` |
| Generic Commercial Supplier Registry | Missing | Only `agriculture_suppliers` exists | Implement `commerce_suppliers` with verification & contract dates |
| Generic Order Management & Lifecycle | Missing | Only `agriculture_orders` / `export_orders` exists | Implement `commerce_orders` & `commerce_order_events` with separate payment/fulfilment axes |
| Generic Customer Registry & Consent | Missing | `communication_contacts` exists for messaging only; no commercial customer profile | Implement `commerce_customers` (masked MSISDN + consent + optional `communication_contacts` link) |
| Customer Support & Complaints (Commerce) | Existing but incomplete | `communication_cases` exists in communications domain | Implement `commerce_support_cases` with optional `communication_case_id` link |
| Agent Hierarchy & Territory Management | Missing | None found in `src/` | Implement `distribution_territories`, `distribution_agents` (cycle-safe hierarchy) |
| Commission Engine (fixed/pct/tiered/bonus/reversal) | Missing | None found (`compensation.ts` is HCM employee welfare, not sales agents) | Implement `distribution_commission_plans`, `distribution_commissions` |
| Agent/Supplier Operational Float Visibility | Missing | `payment_accounts` has `FLOAT` account type, no operational credit tracking | Implement `distribution_float_accounts` & `distribution_float_requests` (visibility only, NOT a wallet) |
| Settlement Coordination (agent/supplier maker-checker) | Missing | `payment_settlements` handles PSP bank batches, not agent commissions/supplier contracts | Implement `distribution_settlements` with maker-checker SoD |
| Telecom Fulfilment Gateway & Adapter Contract | Missing | None found in `src/` | Implement `src/lib/telecom/` + `telecom_providers` + `telecom_fulfilment_requests` |
| Live Telecom Operator APIs (Vodacom, Airtel, Yas, Halotel) | Blocked by external dependency | No operator agreement, API docs or credentials exist | Keep `real_fulfilment_enabled = false`; provide `MockTelecomAdapter` |
| Operator Policy Engine | Missing | None found | Implement `telecom_operator_policies` with scope/source/approval metadata |
| WhatsApp Bilingual Ordering Router | Missing | `communications` has messaging primitives, no `/menu` `/order` `/pay` `/status` router | Implement `src/lib/telecom/whatsapp-commerce.ts` |
| Commercial Alerts & Deduplication | Existing but incomplete | `anomaly_signals` exists in assurance; no commerce operational alert dedupe | Implement `commerce_alerts` with unique open `dedupe_key` |
| Profitability Scenario Simulator | Missing | `pricing/costing.ts` has unit primitives, no agent-network simulator UI/API | Implement `src/lib/commerce/simulator.ts` + `/os/commerce/simulator` |
| Commercial Command Centre & Agent Portal UI | Missing | None under `src/app/os/` | Implement `/os/commerce`, `/os/commerce/agents`, `/os/commerce/finance`, `/os/commerce/simulator`, `/os/commerce/telecom` |
| Tanzania Regulatory Readiness Register (Commerce/Telecom) | Documented only (partial) | `src/db/federation-data/tz-authorities.ts`, `PAYMENT_PROVIDER_RESEARCH_TANZANIA.md` | Author `docs/commerce/BEYU_COMMERCE_REGULATORY_READINESS.md` with honest verification labels |
