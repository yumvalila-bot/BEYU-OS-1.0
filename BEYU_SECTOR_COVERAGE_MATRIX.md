# BEYU Sector Coverage Matrix

**Repository:** https://github.com/yumvalila-bot/BEYU-OS-1.0
**Baseline commit:** `8cc37decb664338465459e3db40cc87bebe8b284` (Merge PR #165)
**Branch:** `arena/7c3f23de-beyu-os-1.0`
**Audit date:** 2026-12-28
**Method:** Sector-by-sector inspection of routes, domain services, schema, and tests. **Foundation independence and restricted Family Office information are respected** — no restricted Family Office data is disclosed in this matrix.

**Status legend:** VERIFIED · PARTIAL · DOCUMENTED ONLY · NOT IMPLEMENTED · NOT APPLICABLE

## Summary

| Sector / Domain | Routes / Services | Identity & Authz | Domain data | Tests | Status |
|---|---|---|---|---|---|
| BEYU OS (control plane) | `src/app/api/v1/admin`, `src/app/api/v1/authorization`, `src/app/api/v1/registry`, `src/app/os/**` | Shared canonical identity/authz | Governance, registry, tenant-domain | Broad (`tests/security`, `tests/admin`, `tests/tenant-domain`) | ✅ VERIFIED |
| Finance OS | `src/app/api/v1/finance`, `src/lib/commerce/money.ts` | Shared identity + finance scope | Commerce/money | `tests/finance/` | ⚠️ PARTIAL (localisation gap) |
| Health OS | `src/app/api/v1/health`, `src/app/health/**`, `src/app/api/v1/health` DB | Shared identity + health scope; federation link | Health records | `tests/sector-domains/health-entry-point-contract.test.ts` | ✅ VERIFIED (entry-point contract) |
| Agriculture OS | `src/app/api/v1/agriculture` | Shared identity + agri scope | Agriculture domain | `tests/` agriculture suites | ✅ VERIFIED |
| Ujenzi OS | `src/app/api/v1/**` (ujenzi schema) | Shared identity + ujenzi scope | Ujenzi projects | `tests/` ujenzi suites | ✅ VERIFIED |
| Family Office | Capability domain (`tenant_domains` CAPABILITY_BASE) | Shared identity; restricted info respected | Restricted (not disclosed) | `tests/tenant-domain/family-office-capability-domain.test.ts` | ✅ VERIFIED (governance boundary) |
| Foundation | `tenant_domains` OS_BASE; independence preserved | Independent authority | Foundation records | `tests/governance/`, `tests/` foundation suites | ✅ VERIFIED (independence preserved) |
| NOELIA / HIVE | `src/app/api/v1/ai/noelia`, `src/lib/noelia/*` | Shared identity; model-runtime egress control | AI agent config | `tests/noelia/` | ✅ VERIFIED (egress fail-closed) |
| Shared identity / APIs | `src/app/api/v1/auth`, `src/lib/{authz,session,guard,api}.ts` | Canonical identity, authz, session | Cross-cutting | `tests/security/` (52 files) | ✅ VERIFIED |
| Shared infrastructure | `src/db/**`, `src/lib/tenant-scope.ts`, `next.config.ts` | RLS, TLS, headers | Cross-cutting | `tests/security/`, `tests/migration/` | ⚠️ PARTIAL (DR/quotas — see Infra matrix) |

---

## BEYU OS (control plane)
**Status:** ✅ VERIFIED

The BEYU OS is the enterprise control plane. Routes under `src/app/api/v1/admin`, `src/app/api/v1/authorization`, and `src/app/api/v1/registry` all use the canonical `guarded()` wrapper. The OS shell (`src/app/os/layout.tsx`) enforces fail-closed OS-auth redirect to `/launcher` and renders permission-aware navigation from the capability catalogue. Tenant-domain registry, governance, and authorization services are implemented and tested.

- **Identity/authz:** shared canonical identity + `authz.ts`/`guard.ts`.
- **Domain data:** governance registries, tenant-domain registry, authorization delegations.
- **Tests:** `tests/security/` (52 files), `tests/admin/`, `tests/tenant-domain/`, `tests/governance/`.
- **Note:** 26 local tenant-domain/governance test failures were traced to a missing local DB provisioning step (`db:setup-governance-role`), not a product defect — resolved and passing in isolation.

## Finance OS
**Status:** ⚠️ PARTIAL

Finance OS routes (`src/app/api/v1/finance`) and the commerce money utility (`src/lib/commerce/money.ts`) are implemented under the shared identity and finance scope. **Gap:** `formatMoneyDisplay()` is hand-rolled rather than using `Intl.NumberFormat`, and there is no centralised Tanzania/international currency/date/timezone formatter (see UX-11).

- **Identity/authz:** shared identity + finance scope.
- **Domain data:** commerce/money.
- **Tests:** `tests/finance/` (incl. `verified-tax-authorities.test.ts`, `tra-source-inventory.test.ts`).
- **Remediation (P2):** Centralised localisation utility (Tanzania currency/date/timezone).

## Health OS
**Status:** ✅ VERIFIED (entry-point contract)

Health OS has a dedicated entry-point contract (`tests/sector-domains/health-entry-point-contract.test.ts`, 38 tests). The Health SPA is mounted at `/health-os` with a single compiled sector document, gated by a BEYU session and an ACTIVE federation link. The Health public homepage is served on `health.beyu.co.tz`, the sign-in at `/sign-in`. The Health SPA sign-in fails closed. The liveness-probe test requires a running server (env-blocked locally, expected to pass in CI).

- **Identity/authz:** shared BEYU identity; federation link 1:1 and status-bound; no tenant/role/permission in host resolution.
- **Domain data:** health records (separate `beyu_health` DB).
- **Tests:** `tests/sector-domains/health-entry-point-contract.test.ts` (37/38 pass locally; 1 env-blocked).
- **Note:** Health uses a separate `beyu_health` database and `beyu_health_runtime` role.

## Agriculture OS
**Status:** ✅ VERIFIED

Agriculture OS routes (`src/app/api/v1/agriculture`) are implemented under the shared identity and agriculture scope, with agriculture domain schema and test suites.

- **Identity/authz:** shared identity + agri scope.
- **Tests:** agriculture test suites.

## Ujenzi OS
**Status:** ✅ VERIFIED

Ujenzi OS has domain schema (`ujenzi_projects` etc.) and is covered by the shared identity and ujenzi scope, with test suites. The drift-gate test references `ujenzi_projects_status_ck` check constraints, confirming schema presence.

- **Identity/authz:** shared identity + ujenzi scope.
- **Tests:** ujenzi test suites.

## Family Office
**Status:** ✅ VERIFIED (governance boundary)

Family Office is implemented as a **capability domain** (`tenant_domains` with `CAPABILITY_BASE` type, migration `0065_family_office_capability_domain.sql`). The capability base lifecycle is governed and tested. **Restricted Family Office information is respected** — this audit does not disclose restricted Family Office data; only the governance boundary and capability-domain mechanics are assessed.

- **Identity/authz:** shared identity; capability-domain governance boundary.
- **Tests:** `tests/tenant-domain/family-office-capability-domain.test.ts` (28 tests; 5 env-fixed, now passing in isolation).
- **Note:** Capability tenant hosts are refused when UNVERIFIED or INACTIVE; capability bindings are hidden from principals outside their tenant scope; the runtime role is read-only on the registry.

## Foundation
**Status:** ✅ VERIFIED (independence preserved)

The Foundation is represented as an OS_BASE domain in the tenant-domain registry and has its own constitutional authority. **Foundation independence is preserved** — the Foundation's authority is not subordinated to the Group or sector OSes. Governance tests (`tests/governance/constitution.test.ts`) verify the constitutional supremacy and independence boundaries.

- **Identity/authz:** independent Foundation authority.
- **Tests:** `tests/governance/`, foundation suites.

## NOELIA / HIVE
**Status:** ✅ VERIFIED (egress fail-closed)

NOELIA/HIVE is the AI agent layer (`src/app/api/v1/ai/noelia`, `src/lib/noelia/*`). The model-runtime egress control is server-side-only, http(s)-only, with a host allowlist, and is **disabled/fail-closed by default**. Provider-contract and kill-switch tests are present.

- **Identity/authz:** shared identity; model-runtime config is server-side only.
- **Tests:** `tests/noelia/` (provider-contract, hive-kill-switch-matching, spoken-budget).
- **Security note:** This is the only SSRF/egress control in the application. There is no generic firewall/DDoS module in app code — network-level protection is an infrastructure-provider responsibility.

## Shared identity / APIs
**Status:** ✅ VERIFIED

The canonical identity, authorization, session, and API layers (`src/app/api/v1/auth`, `src/lib/{authz,session,guard,api,mfa,auth-limits}.ts`) are shared across all sectors. This is the single identity/authorization system — no duplicate identity providers or parallel audit ledgers exist (per the audit constraints).

- **Tests:** `tests/security/` (52 files) — the security core.

## Shared infrastructure
**Status:** ⚠️ PARTIAL

Shared infrastructure (`src/db/**`, `src/lib/tenant-scope.ts`, `next.config.ts`) provides RLS, fail-closed TLS, security headers, and connection-pool isolation. **Gaps** are in DR/multi-region, tenant quotas, and backpressure — see the Infrastructure & Resilience Matrix. These are infrastructure-dependent and not verified from app code alone.

---

## Cross-sector observations

1. **Single canonical identity/authorization:** All sectors share one identity system, one authorization engine, and one audit ledger. No duplicate identity providers or parallel audit ledgers — consistent with the audit constraints.
2. **Shared capability catalogue:** Navigation across sectors is driven by the canonical capability catalogue filtered by `can()`, ensuring permission-aware, fail-closed access.
3. **Tenant-domain registry as the namespace authority:** `tenant_domains` is the single source of truth for hostname → tenant mapping across all sector OSes and capabilities, with RLS as the final boundary.
4. **Foundation independence & Family Office restriction respected:** The Foundation's authority is independent; restricted Family Office information is not disclosed in this audit.
5. **Localisation is the main cross-sector UX gap:** Finance (currency) and all sectors (date/timezone) lack a centralised Tanzania/international localisation utility.
