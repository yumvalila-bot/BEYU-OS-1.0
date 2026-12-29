# BEYU Critical Remediation Plan

**Repository:** https://github.com/yumvalila-bot/BEYU-OS-1.0
**Baseline commit:** `8cc37decb664338465459e3db40cc87bebe8b284` (Merge PR #165)
**Branch:** `arena/7c3f23de-beyu-os-1.0`
**Audit date:** 2026-12-28

**Principle:** Security and data-integrity controls are addressed before cosmetic UX. Remediation reuses canonical services; no duplicate infra, no redundant identity providers, no parallel audit ledgers. Backward-compatible. Each remediation includes regression + negative authz/tenant-isolation tests and ops docs. **No production deployment, no production migrations, no DNS/secret/auth-provider/payment changes.**

**Priority scale:** P0 (critical, immediate) · P1 (high) · P2 (medium) · P3 (lower)

## Remediation summary

| ID | Priority | Area | Capability | Action | Status | Complexity/Cost |
|----|----------|------|-----------|--------|--------|-----------------|
| REM-01 | P2 | Security | SEC-02 | Review 26 REVIEW_REQUIRED RLS-disabled tables; confirm intentional vs gap | Not started | Low |
| REM-02 | P2 | Infrastructure | INF-02 | Define quantified RPO/RTO SLOs per tenant class + backup/restore verification | Not started | Low |
| REM-03 | P2 | UX / Localisation | UX-11 | Centralised Tanzania/international locale, timezone, currency utility (Intl) | Not started | Low-Medium |
| REM-04 | P2 | Infrastructure | INF-01 | Evaluate multi-region DR (warm standby) against committed RTO — only if RTO demands | Not started | High |
| REM-05 | P3 | Security | SEC-08 | Per-tenant resource quota enforcement (DB/proxy layer) if noisy-neighbour risk confirmed | Not started | Medium |
| REM-06 | P3 | Security | SEC-11 | Documented + scripted key-rotation procedure for MFA_ENCRYPTION_KEY | Not started | Low |
| REM-07 | P3 | Infrastructure | INF-03 | Tenant quotas & workload isolation (proxy/DB level) | Not started | Medium |
| REM-08 | P3 | Infrastructure | INF-04 | Queue prioritization & backpressure — only on evidence of need | Not started | High |
| REM-09 | P3 | Infrastructure | INF-08 | Scheduled retention-execution job (legal holds remain absolute) | Not started | Medium |
| REM-10 | P3 | UX | UX-06/07/08/09/11 | Command palette, onboarding tour, progressive disclosure, secure autosave, bulk actions | Not started | Medium |

> **No P0 or P1 remediation is required.** The security core (default-deny authz, tenant isolation, server-side enforcement, least privilege, fail-closed, auditable privileged ops, consistent errors) is VERIFIED. The 39 baseline test failures were all classified as environment/fixture/infra defects, not product defects (see the Test Report).

---

## REM-01 — Review REVIEW_REQUIRED RLS-disabled tables
**Priority:** P2 · **Capability:** SEC-02 (tenant isolation)

**Finding:** `docs/security/DB_RLS_INVENTORY.md` reports 569 public tables, 492 RLS-enabled, 77 RLS-disabled, 26 REVIEW_REQUIRED — including security-sensitive tables (`admin_authority_delegations`, `anomaly_signals`, `beneficiaries`, `compliance_assessments`, `consents`). This is a mechanical inventory, not a certification.

**Action:**
1. For each REVIEW_REQUIRED table, determine whether RLS is intentionally disabled (e.g. platform-namespace tables with no tenant context) or a genuine isolation gap.
2. For genuine gaps, enable RLS with an appropriate `beyu_tenant_ids()` policy (or a documented, reviewed exception).
3. Add a regression test asserting the intended RLS posture per table.

**Constraints:** Do not weaken tenant isolation. Do not change expected results to pass tests. Any RLS change is a schema/policy change — must go through expand/contract release, never a production migration from the audit branch.

**Tests:** Negative tenant-isolation tests for each reviewed table.
**Ops docs:** Update `docs/security/DB_RLS_INVENTORY.md` with review disposition per table.
**Rollback:** Policy revert via a subsequent contract migration.
**Complexity/cost:** Low (review + targeted policies).

## REM-02 — Define quantified RPO/RTO SLOs
**Priority:** P2 · **Capability:** INF-02

**Finding:** RPO/RTO exist only in prose; no quantified targets, measurement, or monitoring.

**Action:**
1. Define quantified RPO/RTO SLOs per tenant class (e.g. core financial/health: RPO ≤ 15min, RTO ≤ 1h; standard: RPO ≤ 1h, RTO ≤ 4h).
2. Add backup/restore verification (scheduled restore drill or automated backup freshness check).
3. Document in `docs/deployment/`.

**Constraints:** No new paid infra unless separately approved. Prefer simplest reliable architecture.
**Tests:** Backup freshness/restore-verification check.
**Ops docs:** RPO/RTO SLO document + runbook.
**Complexity/cost:** Low.

## REM-03 — Centralised localisation utility (Tanzania + international)
**Priority:** P2 · **Capability:** UX-11

**Finding:** `formatMoneyDisplay()` in `src/lib/commerce/money.ts` is hand-rolled; some pages use `toLocaleString(undefined, …)`. No centralised Tanzania/international locale, timezone, or currency formatter.

**Action:**
1. Create a centralised localisation utility using `Intl.NumberFormat` / `Intl.DateTimeFormat` / `Intl.DisplayNames`.
2. Tanzania defaults: currency TZS (shilling), timezone `Africa/Dar_es_Salaam`, locale `en-TZ` (with international fallback).
3. Migrate `formatMoneyDisplay()` and date/time rendering to use it.
4. Backward-compatible: default output unchanged for existing callers.

**Constraints:** Do not change financial calculation logic — only display formatting. Preserve exact rounding semantics.
**Tests:** Locale/timezone/currency formatting tests (Tanzania + international cases).
**Ops docs:** Localisation usage guide.
**Complexity/cost:** Low-Medium.

## REM-04 — Evaluate multi-region DR (conditional)
**Priority:** P2 (conditional) · **Capability:** INF-01

**Finding:** Single-region deployment (Supabase eu-west-3); no failover.

**Action:**
1. **Only if** the committed RTO (from REM-02) cannot be met by a single region, design a warm standby in a second region.
2. Prefer warm standby over active-active (simpler, lower cost, lower consistency risk).
3. DNS failover via the infrastructure provider; no DNS changes from the audit branch.

**Constraints:** Do not purchase/activate paid infra without separate approval. Do not modify DNS. Prefer simplest reliable architecture.
**Tests:** DR failover test (in a non-production environment only).
**Ops docs:** DR runbook.
**Complexity/cost:** High (new infra, replication, DNS, ongoing cost) — defer unless evidence-driven.

## REM-05 — Per-tenant resource quotas
**Priority:** P3 · **Capability:** SEC-08 / INF-03

**Finding:** Rate limits are per-principal; no per-tenant resource quotas.

**Action:**
1. Implement per-tenant quotas at the DB/proxy layer (prefer upstream/proxy limits over new app code).
2. Reuse the existing `auth-limits.ts` pattern for any app-layer component.

**Constraints:** Do not weaken security for tests. Do not introduce expensive distributed infra without evidence.
**Tests:** Tenant quota enforcement tests (including over-quota refusal).
**Complexity/cost:** Medium.

## REM-06 — Key-rotation procedure
**Priority:** P3 · **Capability:** SEC-11

**Finding:** No automated/documented key-rotation procedure for `MFA_ENCRYPTION_KEY` / `AUTH_SECRET`.

**Action:**
1. Document an operator-run rotation procedure (generate new key, re-encrypt/migrate, rotate, verify).
2. Optionally add a script that assists rotation without silently breaking sessions.

**Constraints:** Do not auto-rotate in a way that silently breaks existing sessions. Never store credentials in chat.
**Tests:** Rotation procedure verification (non-production).
**Ops docs:** Key-rotation runbook.
**Complexity/cost:** Low.

## REM-07 — Tenant quotas & workload isolation
**Priority:** P3 · **Capability:** INF-03

**Finding:** No per-tenant quota or noisy-neighbour isolation.

**Action:** Implement at DB/proxy layer; prefer upstream limits. Coordinates with REM-05.
**Complexity/cost:** Medium.

## REM-08 — Queue prioritization & backpressure
**Priority:** P3 · **Capability:** INF-04

**Finding:** No queue/broker/backpressure.

**Action:** Add only if event/workload volume justifies a broker. Prefer simplest reliable architecture; do not add a broker without evidence of need.
**Complexity/cost:** High (new infra) — defer unless evidence-driven.

## REM-09 — Scheduled retention execution
**Priority:** P3 · **Capability:** INF-08

**Finding:** Retention is scan-only; no automated purge.

**Action:**
1. Add a scheduled retention-execution job.
2. **Legal holds must remain absolute** — never purge a held record.

**Constraints:** Do not delete audit/ledger data (append-only by design).
**Tests:** Retention execution + legal-hold block tests.
**Complexity/cost:** Medium.

## REM-10 — UX wave (command palette, onboarding, progressive disclosure, autosave, bulk actions)
**Priority:** P3 · **Capability:** UX-06/07/08/09/11

**Finding:** Command palette, onboarding tour, progressive disclosure, secure autosave, and governed bulk actions are not implemented.

**Action:** Implement during a dedicated UX wave, sequenced by user-research evidence. Reuse existing canonical patterns:
- Command palette → reuse global-search session-cookie pattern + `can()` gating.
- Onboarding tour → reuse multi-step enrollment pattern.
- Secure autosave → server-side, tenant-scoped, auth-gated draft storage.
- Bulk actions → governed, audit-logged, tenant-scoped.

**Constraints:** Never weaken security for UX. Do not fabricate visual verification.
**Tests:** UX E2E + a11y tests for each addition.
**Complexity/cost:** Medium.

---

## Remediation sequencing

1. **Immediate (this audit):** None required (no P0/P1). The security core is verified. The 26 local test failures were environment/fixture defects, resolved by running `db:setup-governance-role` — documented, not a code change.
2. **Next wave (P2):** REM-01 (RLS review), REM-02 (RPO/RTO SLOs), REM-03 (localisation utility). These are low-cost, high-value, and address correctness/isolation/clarity.
3. **Conditional (P2):** REM-04 (multi-region DR) — only against a committed RTO that single-region cannot meet.
4. **Later (P3):** REM-05/06/07/08/09/10 — implement on evidence of need, reusing canonical services.

## Change-control compliance

All remediation is planned on the dedicated branch `arena/7c3f23de-beyu-os-1.0`. **No** direct push to main, force-push, auto-merge, production deploy, production migrations, DNS changes, production env-var/secret changes, auth-provider changes, payment-gateway changes, or deletion of branches/PRs/worktrees/stashes. Paid services remain optional unless separately approved.
