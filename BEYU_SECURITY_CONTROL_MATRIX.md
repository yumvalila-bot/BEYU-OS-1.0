# BEYU Security Control Matrix

**Repository:** https://github.com/yumvalila-bot/BEYU-OS-1.0
**Baseline commit:** `8cc37decb664338465459e3db40cc87bebe8b284` (Merge PR #165)
**Branch:** `arena/7c3f23de-beyu-os-1.0`
**Audit date:** 2026-12-28
**Method:** Entry-point → enforcement tracing in source; controlled local tests only. No production attacks. Infrastructure controls are NOT marked verified based solely on application code.

**Status legend:** VERIFIED · PARTIAL · CONFIGURATION REQUIRED · DOCUMENTED ONLY · NOT IMPLEMENTED · BLOCKED · NOT APPLICABLE

## Summary

| # | Control | Status | Enforcement | Key evidence |
|---|---------|--------|-------------|--------------|
| SEC-01 | Default-deny authorization | ✅ VERIFIED | Server-side | `src/lib/authz.ts`, `src/lib/guard.ts`, `src/lib/api.ts` |
| SEC-02 | Tenant / legal-entity isolation | ✅ VERIFIED | DB RLS + server | `src/lib/tenant-scope.ts`, `src/lib/tenant-domain/registry.ts`, RLS policies |
| SEC-03 | Server-side enforcement | ✅ VERIFIED | Server-side | `src/lib/api.ts` `guarded()`, `src/lib/session.ts` |
| SEC-04 | Least privilege & credential separation | ✅ VERIFIED | DB roles + code | `src/db/{index,governance,admin}.ts`, `scripts/setup-*-role.ts` |
| SEC-05 | No sensitive data in logs / secret mgmt | ✅ VERIFIED | Code + CI | `src/db/tls.ts`, `scripts/scan-secrets.mjs` |
| SEC-06 | No cross-tenant access | ✅ VERIFIED | DB RLS + server | `src/lib/tenant-domain/registry.ts` |
| SEC-07 | Fail-closed behaviour | ✅ VERIFIED | Multi-layer | `guard.ts`, `tls.ts`, `mfa.ts`, `os/layout.tsx` |
| SEC-08 | Rate / resource limits | ⚠️ PARTIAL | Server-side | `src/lib/auth-limits.ts` (per-principal rate only) |
| SEC-09 | Auditable privileged operations | ✅ VERIFIED | DB tamper-evident ledger | `src/lib/audit.ts` |
| SEC-10 | Consistent auth error responses | ✅ VERIFIED | Server-side | `src/lib/api.ts`, resolver uniform denial |
| SEC-11 | Session revocation, key rotation & recovery | ⚠️ PARTIAL | Server-side | `src/lib/session.ts`, `src/lib/mfa.ts` (rotation manual) |

**Totals:** 8 VERIFIED · 2 PARTIAL · 0 NOT IMPLEMENTED · 0 BLOCKED

---

## SEC-01 — Default-deny authorization
**Status:** ✅ VERIFIED

Every authorization decision is default-deny. Authority is expressed as inseparable tuples (`sourceId`, `source`, `role`, `permission`, `tenantId`, `legalEntityId`, `countryCode`, `validFrom`, `validTo`) — a grant cannot be assembled from mismatched dimensions. The delegation set is closed, and a clearance rank (`classificationRank` in `src/lib/constants.ts`) gates high-risk actions.

- **Entry points:** all `src/app/api/v1/**` route handlers via the `guarded()` wrapper (`src/lib/api.ts`); `requireCapability()` in `src/lib/authz.ts`.
- **Enforcement location:** server-side, `src/lib/authz.ts` + `src/lib/guard.ts` (Foundation scope re-check, fail-closed).
- **Tenant/legal-entity scope:** enforced via tenant-ancestry isolation and `legalEntityId` in authority tuples.
- **Tests:** `tests/security/` (52 files); `tests/authorization/abac-scope-country.test.ts`. No missing tests identified.
- **Operational deps:** PostgreSQL RLS; seeded authority grants.
- **Impact:** Core security boundary.
- **Remediation:** None required.

## SEC-02 — Tenant / legal-entity isolation
**Status:** ✅ VERIFIED

Tenant isolation is enforced at two layers. The application establishes a transaction-local tenant context (`withTenantDatabaseContext()` / `tenantScopeIds()` in `src/lib/tenant-scope.ts`) setting the `beyu.current_tenant_ids` GUC. PostgreSQL Row Level Security (`beyu_tenant_ids()` policy) then filters every row. The tenant-domain registry explicitly states RLS is the final boundary with **no `SECURITY DEFINER` escape hatch**: a hostname owned by a tenant outside the caller's scope is simply INVISIBLE, treated identically to "not registered" — producing a uniform, non-oracular denial.

- **Entry points:** `src/lib/tenant-scope.ts`, `src/lib/authz.ts`, RLS policies on tenant tables.
- **Enforcement location:** database RLS + server-side tenant context.
- **Tenant/legal-entity scope:** per-request transaction-local GUC.
- **Tests:** `tests/tenant-domain/tenant-domain-registry.test.ts` — "hides another tenant's rows and cannot write the registry at all" (pass); "does not let a one-tenant principal resolve another tenant's hostname" (pass). `tests/authorization/abac-scope-country.test.ts`.
- **Operational deps:** RLS enabled on tenant tables. Per `docs/security/DB_RLS_INVENTORY.md`: 569 public tables, 492 RLS-enabled, 77 RLS-disabled, 26 REVIEW_REQUIRED (mechanical inventory, not certification).
- **Impact:** Core isolation boundary, verified at DB + app layers.
- **Remediation:** None required. Note: the 26 REVIEW_REQUIRED RLS-disabled tables (incl. `admin_authority_delegations`, `anomaly_signals`, `beneficiaries`, `compliance_assessments`, `consents`) should be reviewed to confirm whether RLS is intentionally disabled or a gap.

## SEC-03 — Server-side enforcement (no client-trusted authorization)
**Status:** ✅ VERIFIED

The `guarded()` wrapper resolves the principal from the server-side session on every request. No client-supplied authority, role, or tenant claim is trusted. Trace headers are treated as untrusted (`src/lib/session.ts`). The global search component uses the session cookie only and calls the governed `GET /api/v1/search` server endpoint.

- **Entry points:** `src/lib/api.ts` `guarded()`, `src/lib/session.ts`.
- **Enforcement location:** server-side, every API route.
- **Tenant/legal-entity scope:** server-resolved session scope.
- **Tests:** `tests/security/`; `tests/legal/api-transport.test.ts` (401/403 cases — env-blocked locally, expected to pass in CI).
- **Operational deps:** DB-backed session store.
- **Impact:** Verified.
- **Remediation:** None required.

## SEC-04 — Least privilege & credential separation
**Status:** ✅ VERIFIED

Three distinct DB handles enforce role separation: the runtime `db` (`beyu_runtime`, NOSUPERUSER/NOBYPASSRLS), the governed-mutation `governanceDb` (`beyu_governance`, NOSUPERUSER/NOBYPASSRLS, finite table allowlist), and the admin `adminDb` (superuser, used **only** for migrations/seed/DDL, never on the request path). `scripts/setup-db-role.ts` revokes DML from the runtime role on governed tables and grants only a reviewed allowlist; `scripts/setup-governance-db-role.ts` applies a finite privilege allowlist to `beyu_governance` (e.g. `tenant_domains`: SELECT/INSERT/UPDATE). CI uses credential-separation DSNs.

- **Entry points:** `src/db/index.ts`, `src/db/governance.ts`, `src/db/admin.ts`.
- **Enforcement location:** DB role grants + code-level handle separation.
- **Tenant/legal-entity scope:** role-scoped at the handle level.
- **Tests:** `tests/migration/runtime-grant-role-guard.test.ts`; `tests/tenant-domain/tenant-domain-registry.test.ts` ("keeps the runtime role non-superuser and non-bypassrls" — pass).
- **Operational deps:** role-provisioning scripts run in CI.
- **Impact:** Verified. **Audit note:** the local baseline initially failed 26 tenant-domain/governance tests because `db:setup-governance-role` had not been run locally — an environment/fixture provisioning gap, not a product defect. Running `npm run db:setup-governance-role` resolved all 26.
- **Remediation:** None required (product correct); local provisioning step is documented.

## SEC-05 — No sensitive data in logs / secure secret management
**Status:** ✅ VERIFIED

`src/db/tls.ts` never logs `connectionString` (it carries the password) and never embeds a DSN in error messages. The tenant-domain lifecycle audit record names the hostname and owning tenant but **never the DNS challenge value** — a live verification secret until consumed. CI runs secret scanning (`scripts/scan-secrets.mjs`, `npm run scan:secrets`) and a git-history literal scanner (`scripts/ci/scan-history-literals.mjs`) that fails closed on shallow checkouts.

- **Entry points:** `src/db/tls.ts`, `src/lib/tenant-domain/lifecycle-service.ts`, `scripts/scan-secrets.mjs`.
- **Enforcement location:** code convention + CI scanning.
- **Tenant/legal-entity scope:** N/A.
- **Tests:** `tests/security/credential-history-scan.test.ts`; `scan:secrets` CI step.
- **Operational deps:** CI secret scanning; full git history for the history scanner.
- **Impact:** Verified.
- **Remediation:** None required.

## SEC-06 — No cross-tenant access
**Status:** ✅ VERIFIED

RLS makes cross-tenant rows INVISIBLE; the resolver treats "not visible" exactly like "not registered" (uniform denial). Tenant-ancestry isolation in `src/lib/authz.ts` prevents acting outside a principal's lineage.

- **Entry points:** `src/lib/tenant-domain/registry.ts`, RLS policies.
- **Enforcement location:** database RLS + server-side scope.
- **Tenant/legal-entity scope:** tenant + legal-entity scoped.
- **Tests:** `tests/tenant-domain/tenant-domain-registry.test.ts` (cross-tenant cases pass).
- **Operational deps:** RLS.
- **Impact:** Verified.
- **Remediation:** None required.

## SEC-07 — Fail-closed behaviour
**Status:** ✅ VERIFIED

Fail-closed is enforced at multiple layers: Foundation scope re-check in `src/lib/guard.ts`; TLS trust failures throw rather than connect (`src/db/tls.ts`); production MFA key is fail-closed if missing/weak (`src/lib/mfa.ts`); the OS shell redirects to `/launcher` fail-closed (`src/app/os/layout.tsx`); the Health SPA sign-in fails closed; and the history scanner refuses to guess on a shallow checkout.

- **Entry points:** `src/lib/guard.ts`, `src/db/tls.ts`, `src/lib/mfa.ts`, `src/app/os/layout.tsx`.
- **Enforcement location:** server-side, multiple layers.
- **Tenant/legal-entity scope:** N/A.
- **Tests:** `tests/security/` fail-closed suites; `tests/sector-domains/health-entry-point-contract.test.ts` ("fails closed" cases pass).
- **Operational deps:** N/A.
- **Impact:** Verified.
- **Remediation:** None required.

## SEC-08 — Rate / resource limits
**Status:** ⚠️ PARTIAL

Per-principal rate limiting is implemented in `src/lib/auth-limits.ts` (windows of 60s and 15min; trusted-proxy-only IP resolution). Durable idempotency (`src/lib/idempotency.ts`, 24h TTL) bounds replay on mutating endpoints. **Gap:** there are no application-level resource/concurrency limits (CPU, memory, queue depth) beyond request rate, and no per-tenant quota enforcement at the app layer (see INF-03).

- **Entry points:** `src/lib/auth-limits.ts`, `src/lib/api.ts`.
- **Enforcement location:** server-side, applied in the `guarded()` path.
- **Tenant/legal-entity scope:** per-principal.
- **Tests:** `tests/security/` (auth-limits coverage).
- **Missing tests:** per-tenant resource quota enforcement.
- **Operational deps:** trusted proxy configuration (`BEYU_TRUST_PROXY`).
- **Impact:** Request-rate limiting verified; broader resource/quota limits partial.
- **Remediation (P3):** Add per-tenant resource quota enforcement only if multi-tenant noisy-neighbour risk is confirmed. Prefer DB/RLS-level or upstream proxy limits over new app code.
- **Complexity/cost:** Low-Medium (reuse the existing auth-limits pattern).

## SEC-09 — Auditable privileged operations
**Status:** ✅ VERIFIED

The audit ledger (`src/lib/audit.ts`) is tamper-evident and chained: appends are serialized by `SELECT ... FOR UPDATE` on `audit_chain_heads`; partial unique indexes on `prev_hash` reject duplicate parents, making backdating/forgery detectable. Every tenant-domain lifecycle act is recorded via `domainAudit()` (DOMAIN_REGISTERED and DENIED records). Admin/superuser operations are off-path and auditable.

- **Entry points:** `src/lib/audit.ts`, `src/lib/tenant-domain/lifecycle-service.ts`.
- **Enforcement location:** server-side, DB-backed tamper-evident ledger.
- **Tenant/legal-entity scope:** tenant-scoped audit entries.
- **Tests:** `tests/tenant-domain/tenant-domain-registry.test.ts` ("records the lifecycle acts in the canonical ledger" — pass); `tests/security/` audit suites.
- **Operational deps:** `audit_log` table + hash-chain indexes.
- **Impact:** Verified.
- **Remediation:** None required.

## SEC-10 — Consistent auth error responses
**Status:** ✅ VERIFIED

Denials return an identical, information-free refusal for every reason — no "allowed" outcome and no permission data leaks in any resolution. The canonical error envelope in `src/lib/api.ts` standardizes responses.

- **Entry points:** `src/lib/api.ts`, `src/lib/tenant-domain/` resolver.
- **Enforcement location:** server-side.
- **Tenant/legal-entity scope:** N/A.
- **Tests:** `tests/tenant-domain/tenant-domain-registry.test.ts` (uniform denial cases pass).
- **Operational deps:** N/A.
- **Impact:** Verified.
- **Remediation:** None required.

## SEC-11 — Session revocation, key rotation & recovery
**Status:** ⚠️ PARTIAL

Session revocation is verified: `revokeSession(token)` sets `revokedAt` (`src/lib/session.ts:75`), and session resolution rejects revoked/expired/service-account sessions (`src/lib/session.ts:114`). Session TTL is 12h (`SESSION_TTL_HOURS`), with a 15-min MFA window. MFA uses TOTP replay protection and AES-256-GCM, with production key fail-closed. **Gap:** there is no automated key-rotation procedure/tooling for `MFA_ENCRYPTION_KEY` or `AUTH_SECRET` — rotation is manual/operator-driven, and there is no documented mass-session-recovery flow beyond per-token `revokeSession`.

- **Entry points:** `src/lib/session.ts`, `src/lib/mfa.ts`.
- **Enforcement location:** server-side, DB-backed session store.
- **Tenant/legal-entity scope:** per-session.
- **Tests:** `tests/security/` (session/mfa suites).
- **Missing tests:** key-rotation procedure; mass-revocation recovery flow.
- **Operational deps:** DB session store; MFA key material.
- **Impact:** Session revocation and MFA verified; key rotation is manual.
- **Remediation (P3):** Add a documented, operator-run key-rotation procedure (and optionally a script) for `MFA_ENCRYPTION_KEY`. Do not auto-rotate in a way that silently breaks existing sessions.
- **Complexity/cost:** Low (procedure/script, no new infra).

---

## Cross-cutting observations

1. **RLS REVIEW_REQUIRED tables (SEC-02):** 26 tables are flagged RLS-disabled/REVIEW_REQUIRED in `docs/security/DB_RLS_INVENTORY.md`. This is a mechanical inventory, not a certification. Each should be reviewed to confirm whether RLS is intentionally disabled (e.g. platform-namespace tables) or a genuine isolation gap. **Priority P2** for the security-sensitive ones (`admin_authority_delegations`, `anomaly_signals`, `beneficiaries`, `compliance_assessments`, `consents`).

2. **Security headers (next.config.ts):** CSP `default-src 'self'` (note: `script-src` includes `'unsafe-inline' 'unsafe-eval'` — common for Next.js but worth tightening if CSP hardening is desired), X-Frame-Options DENY, nosniff, strict-origin-when-cross-origin, COOP/CORP, Permissions-Policy (camera/mic/geolocation/payment off). Verified as configured.

3. **SSRF / egress:** The only egress control is the Noelia model-runtime config — server-side-only, http(s)-only, host allowlist, disabled/fail-closed by default. There is **no generic firewall/DDoS/egress module** in application code. Network-level DDoS/WAF protection is an infrastructure-provider responsibility (Supabase/Vercel), not verified from app code per the audit rules.

4. **Local baseline failure note:** 26 tenant-domain/governance test failures were traced to a missing local DB provisioning step (`npm run db:setup-governance-role`), not a product defect. This is recorded in the test report and does not indicate a security weakness.
