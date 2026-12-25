# BEYU OS — Enterprise Commerce Internal Security Assessment

Status: `VERIFIED` (internal code/DB/test assessment; **NOT** an external penetration test or formal certification)  
Date: 2026-12-23 · Branch: `arena/849b0f69-beyu-os-1-0`

## Scope
- Migration `drizzle/0108_enterprise_commerce_distribution_telecom.sql` (21 tables, 1 trigger function, RLS/FORCE RLS)
- Services: `src/lib/{commerce,distribution,telecom}/`
- API surface: 15 routes under `src/app/api/v1/{commerce,distribution,telecom}/`
- UI surface: 5 pages under `src/app/os/commerce/`
- NOELIA tools: `src/lib/noelia/commerce-tools.ts`

## Findings & Resolution Summary
| ID | Severity | Finding | Resolution / Status |
|---|---|---|---|
| SEC-COM-01 | `MEDIUM` | Concurrent `Promise.all` calls on the shared AsyncLocalStorage `pg.Client` inside `getCommerceExecutiveOverview`, `getDistributionOverview`, `getAgentPortalView`, and `getTelecomOverview` triggered `pg@9` client concurrency deprecation warnings (risk of interleaved transaction state under load). | **RESOLVED** — replaced with sequential `await`s inside the active transaction client; re-verified 0 warnings in PG16 Vitest run. |
| SEC-COM-02 | `LOW` | `commerce_orders.idempotency_key` and `telecom_fulfilment_requests.idempotency_key` are scoped per tenant; callers sending different payloads under a reused key replay the original row rather than raising a 409 mismatch. | **OPEN (Tracked)** — acceptable for read-safe replays; follow-up enhancement may store canonical payload SHA-256 hash alongside `idempotency_key` via `src/lib/idempotency.ts`. |
| SEC-COM-03 | `LOW` | `COMMERCE_PHONE_HASH_KEY` is optional in local/dev environments; when absent, `hashMsisdn` falls back to tenant-scoped plain SHA-256 (`tenantId:normalized`). | **OPEN (Pre-Go-Live)** — require a rotated KMS-managed HMAC secret (`>= 32 bytes`) in staging/production before ingesting real customer MSISDNs (brute-force resistance across small national phone number space). |
| SEC-COM-04 | `INFO` | `src/lib/finance/exact-money.ts` omits `TZS` (pre-existing) and `src/app/os/finance/payments/page.tsx:12` hardcodes `/ 100` (pre-existing). | **Tracked (`GAP-COM-04`/`GAP-COM-05`)** — Commerce avoids both by using `src/lib/payments/money.ts` (`TZS: 0`) and `formatMoneyDisplay`. |
| SEC-COM-05 | `INFO` | Real WhatsApp webhook signature verification (Meta `X-Hub-Signature-256`) is not active because no Meta BSP credentials exist; current endpoint is authenticated via BEYU OS `guarded()` session + RBAC (`SIMULATED_NO_EXTERNAL_SEND`). | **Pre-Go-Live Gate** — add raw-body HMAC verification and dedicated webhook ingress before connecting a live WhatsApp BSP. |

Introduced `CRITICAL` findings: **0**  
Introduced `HIGH` findings: **0**  

## Verified Security Controls
- **Authentication & Authorization**: Every API route calls `guarded()`; every server page calls `requireAccess()`; `AUDITOR` holds read-only permissions; `COMMERCE_MANAGER` holds zero approval permissions; step-up MFA flags registered in `HIGH_RISK_PERMISSIONS`.
- **Database Isolation**: All 21 tables enforce `ENABLE` + `FORCE ROW LEVEL SECURITY`. Verified under non-superuser `beyu_runtime` (`rolsuper=false`, `rolbypassrls=false`): Tenant B saw `0` orders and `0` brands with unfiltered `SELECT`, while Tenant A saw its own `>= 2` orders.
- **Immutability & Least Privilege**: `audit-runtime-privileges.ts` passed across 593 tables (`failures: []`). `DELETE` withheld from `beyu_runtime` on all 19 operational tables; `commerce_order_events` and `commerce_product_versions` are `INSERT_ONLY` plus protected by `beyu_reject_commerce_history_mutation` trigger.
- **Maker-Checker SoD**: Enforced at both service layer and Postgres CHECKs on suppliers, products, agents, commission plans, commissions, float requests, settlements, and telecom providers.
- **Constitutional & AI Boundaries**: `CAP_POSTING` remains locked; `journals_posted = false` enforced by DB CHECK; `is_legally_held_customer_funds = false` enforced by DB CHECK; all 4 NOELIA tools declare `sideEffects: "NONE"`.
- **SQL Injection & Secrets**: Zero `sql.raw` tenant interpolation; all queries use Drizzle bound parameters; zero secrets committed (env-var reference names only).
- **Fraud & Circumvention**: Zero screenshot-as-payment-proof paths; zero SIM rotation/USSD scraping logic.
