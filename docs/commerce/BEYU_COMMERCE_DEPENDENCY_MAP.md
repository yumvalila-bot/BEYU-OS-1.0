# BEYU OS Enterprise Commerce — Dependency Map

**Programme Phase:** Phase 0 — Live Repository Reality Check

## 1. Internal Architectural Dependencies (Reused Canonical Modules)

```text
                       ┌────────────────────────────────────┐
                       │   BEYU Constitutional Control Plane │
                       │  GlobalUserID · RBAC/ABAC · Policy  │
                       │  withTenantDatabaseContext · RLS    │
                       │  recordAuditTx · publishEventTx     │
                       │  claimIdempotencyKey · CAP_POSTING  │
                       └─────────────────┬──────────────────┘
                                         │
        ┌────────────────────────────────┼────────────────────────────────┐
        ▼                                ▼                                ▼
┌──────────────────┐         ┌──────────────────────┐         ┌───────────────────────┐
│  Core Registries │         │  Enterprise Commerce  │         │  Shared Capabilities  │
│  - tenants       │◄────────┤  (shared capability)  ├────────►│  - pricing/costing.ts │
│  - legal_entities│         │  - commerce_brands    │         │  - payments/          │
│  - countries     │         │  - commerce_suppliers │         │  - communications/    │
│  - jurisdictions │         │  - commerce_products  │         │  - hcm (employees)    │
│  - org_units     │         │  - commerce_orders    │         │  - documents          │
└──────────────────┘         │  - commerce_customers │         │  - noelia / hive      │
                             └───────────┬──────────┘         └───────────────────────┘
                                         │
                 ┌───────────────────────┼───────────────────────┐
                 ▼                       ▼                       ▼
     ┌───────────────────┐   ┌───────────────────┐   ┌──────────────────────┐
     │ Distribution Net  │   │  Telecom Vertical │   │   Finance OS (Sole   │
     │ - territories     │   │  - providers      │   │   Ledger Authority)  │
     │ - agents (tree)   │   │  - policy engine  │   │  - business_events   │
     │ - commissions     │   │  - fulfilment req │   │  - tax_events        │
     │ - float (vis only)│   │  - WhatsApp router│   │  - posting-engine    │
     │ - settlements     │   │  - mock adapter   │   │    (CAP_POSTING      │
     └───────────────────┘   └───────────────────┘   │     LOCKED)          │
                                                     └──────────────────────┘
```

## 2. Database Foreign-Key Dependency Graph

- `commerce_brands` → `tenants`, `legal_entities`, `countries`, `users`
- `commerce_suppliers` → `tenants`, `legal_entities`, `countries`, `users`
- `commerce_products` → `tenants`, `legal_entities`, `commerce_suppliers`, `users` (optional soft ref to `price_lists`)
- `commerce_product_versions` → `tenants`, `commerce_products`, `users`
- `commerce_telecom_bundle_specs` → `tenants`, `commerce_products`
- `commerce_customers` → `tenants`, `countries`, optional `parties`, optional `users`
- `commerce_orders` → `tenants`, `legal_entities`, `commerce_brands`, `commerce_products`, `commerce_customers`, `distribution_agents` (nullable), `payment_transactions` (nullable), `users`
- `commerce_order_events` → `tenants`, `commerce_orders`, `users`
- `commerce_support_cases` → `tenants`, `commerce_customers`, `commerce_orders` (nullable), `users`
- `commerce_financial_evidence` → `tenants`, `legal_entities`, `commerce_orders` (nullable), `business_events` (nullable), `users`
- `commerce_alerts` → `tenants`, `legal_entities`
- `distribution_territories` → `tenants`, `countries`
- `distribution_agents` → `tenants`, `legal_entities`, `distribution_territories` (nullable), `distribution_agents` (self-ref nullable), `users` (nullable), `employees` (nullable)
- `distribution_commission_plans` → `tenants`, `legal_entities`, `commerce_products` (nullable), `users`
- `distribution_commissions` → `tenants`, `distribution_agents`, `commerce_orders`, `distribution_commission_plans`, `users`
- `distribution_float_accounts` → `tenants`, `legal_entities`, `commerce_suppliers` (nullable), `distribution_agents` (nullable)
- `distribution_float_requests` → `tenants`, `distribution_float_accounts`, `users`
- `distribution_settlements` → `tenants`, `legal_entities`, `distribution_agents` (nullable), `commerce_suppliers` (nullable), `users`
- `telecom_providers` → `tenants`, `countries`, `users`
- `telecom_operator_policies` → `tenants`, `countries`, `users`
- `telecom_fulfilment_requests` → `tenants`, `legal_entities`, `commerce_orders`, `telecom_providers`, `commerce_products`

## 3. External Dependencies (All Currently BLOCKED / NOT_CONNECTED)

| External Dependency | Owner / Authority | Required Before Production | Current Status |
|---|---|---|---|
| Vodacom Tanzania wholesale/aggregator agreement & API | Vodacom Tanzania / authorized aggregator | Signed contract, KYB, sandbox & prod credentials, TCRA check | NOT CONNECTED |
| Airtel Tanzania wholesale/aggregator agreement & API | Airtel Tanzania / authorized aggregator | Signed contract, KYB, sandbox & prod credentials, TCRA check | NOT CONNECTED |
| Yas (formerly Tigo) wholesale/aggregator agreement & API | MIC Tanzania / Yas | Signed contract, KYB, sandbox & prod credentials, TCRA check | NOT CONNECTED |
| Halotel wholesale/aggregator agreement & API | Viettel Tanzania / Halotel | Signed contract, KYB, sandbox & prod credentials, TCRA check | NOT CONNECTED |
| Mobile-money collection rails (`MPESA_TZ`, `AIRTEL_MONEY_TZ`, `MIXX_YAS_TZ`, `HALOPESA_TZ`) or licensed aggregator | Operator / Aggregator / BoT oversight | Signed agreement, webhook signing secret, BoT regulatory assessment | NOT CONNECTED |
| WhatsApp Business Cloud API | Meta Platforms / BSP | Verified Meta Business account, approved templates (Swahili/English), webhook secret | NOT CONNECTED |
| Legal entity incorporation & business licensing | BRELA / local licensing authority | Incorporation certificate, TIN, business license for DATA HARAKA TZ | BLOCKED / PENDING |
| Tax invoicing (VFD / EFDMS) | TRA | Tax registration, VFD certificate, ratified VAT treatment | BLOCKED / PENDING |
| Telecom resale / MVNO / value-added authorization assessment | TCRA | Written legal confirmation of licence applicability | PENDING LEGAL ASSESSMENT |
| Personal data controller registration | PDPC (Tanzania) | PDPA 2022 registration & data minimisation review | PENDING LEGAL ASSESSMENT |
| `CAP_POSTING` governance ratification | BEYU Board / CFO | Ratified P1/P6/P7/P9 resolutions in `governance_decision_registry` | LOCKED (by design) |
| Production database, Vercel, DNS, secrets | Platform Owner | Explicit human release approval after PR review | NOT TOUCHED |

## 4. Open PR Conflict Check

- Migration `0108_enterprise_commerce_distribution_telecom.sql` follows head `0107`. If PR #155 or another PR merges before this PR with a migration numbered `0108`, renumber sequentially before merge.
- `tests/compliance/standards-framework.test.ts:324` is updated to expect `0108_enterprise_commerce_distribution_telecom`.
- `src/app/os/capabilities.ts` adds a new Enterprise Commerce section under `"operations"`; PR #118 (draft Executive Command Centre IA) also touches navigation and should be reconciled at merge time if revived.
- `src/lib/noelia/default-tools.ts` adds `registerCommerceTools(registry)` with zero conflict against PR #147–#150 (kill switch, council evidence, private memory, drafting).
