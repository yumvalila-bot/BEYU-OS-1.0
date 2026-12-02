# CURRENT_STATE — Fresh Reality Audit (Phase 0)

> HISTORICAL STATE (superseded as the canonical reference on 2026-09-24).
> This report is preserved evidence of what was measured on the date below.
> The ONE canonical current ecosystem status is now
> `docs/ECOSYSTEM_STATUS.md`; where the two conflict, the source code and the
> canonical status document govern.

**Date:** 2026-09-02 (Africa/Dar_es_Salaam)
**Program:** BEYU OS 1.0 — Constitutional Runtime Integration + Production Readiness Remediation
**Mode at time of writing:** audit only. No source changes had been made in this phase when the
measurements below were taken.

## 1. Repository identity (recorded, not assumed)

| Command | Result |
|---|---|
| `pwd` | `/home/user/BEYU-OS-1.0` |
| `git rev-parse --show-toplevel` | `/home/user/BEYU-OS-1.0` |
| `git status --short` | clean (no modifications) |
| `git branch --show-current` | `arena/01a0636a-beyu-os-1-0` |
| `git rev-parse HEAD` | `8e74e9695da4bb70e336b82be2d6e2bc34249d3a` (= merge commit of PR #21 on `main`) |
| `git remote -v` | `origin → github.com/yumvalila-bot/BEYU-OS-1.0.git` |
| `git log --oneline -20` | single entry `8e74e96` — **shallow clone (depth 1)** |

Clone note: this working clone is shallow (`git rev-list --count HEAD` = 1). The canonical CI
secret-history scan scans the most recent 200 commits of a full checkout; in this clone it
degrades to the current tree. The tree scan and every other gate below are unaffected.

Environment: Node v22.22.3, npm 10.9.8, disposable embedded **PostgreSQL 16.14** (real engine,
`btree_gist` + role semantics verified), all three packages installed with `npm ci` from their
committed lockfiles.

## 2. Baseline gates — all re-run fresh this session

### Root BEYU OS (`/`)

| Gate | Result |
|---|---|
| `npm ci` | PASS (442 packages, lockfile-verified) |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS |
| `npm run migrate` | PASS — 19/19 migrations applied, checksummed ledger |
| Migration idempotency (re-run) | PASS — ledger stable at 19, nothing re-applied |
| `npx tsx scripts/setup-db-role.ts` | PASS — `beyu_runtime` = NOSUPERUSER, NOBYPASSRLS, NOCREATEROLE, NOCREATEDB |
| `npm run seed` | PASS (governed bootstrap; credentials not printed) |
| `npm run build` | PASS |
| `npm test` with live server (`BEYU_TEST_BASE_URL`) | **PASS — 105 files, 2262/2262 tests**, `/api/health` reported `database: UP`; skip count within CI tolerance |

### Health OS backend (`sectors/health/backend`)

| Gate | Result |
|---|---|
| `npm ci` | PASS (937 packages) |
| `tsc --noEmit` | PASS |
| Jest (PGlite layer, `--runInBand`) | **PASS — 79 suites, 395/395 tests** |
| Real-PostgreSQL security subset (mirrors CI job) | **PASS — 9 suites, 88/88 tests** (rls-isolation, isolation-boundaries, identity.integration, migration-consistency, beyu-bridge, auth-wiring, auth-context.middleware, audit-chain-integrity, outbound-audit-integrity) |
| Migrations against real PostgreSQL | PASS — 20/20 recorded; re-run idempotent |
| `nest build` | PASS |
| ESLint (`src/**/*.ts`, no `--fix`) | **PASS — 253 files, 0 errors.** The 2,522-error lint debt described in `.github/workflows/ci.yml` comments is **stale**; the debt has been cleared. |

### Health OS frontend (`sectors/health`)

| Gate | Result |
|---|---|
| `npm ci` | PASS |
| `npm run typecheck` | PASS |
| `npm test` (vitest) | PASS — 3 files, 14/14 tests |
| `npm run build` | PASS (single-file Vite build) |

### Security scans

| Scan | Result |
|---|---|
| Committed-secret pattern scan (tree) | CLEAN (no private keys / token patterns outside lockfile exclusions) |
| Committed-secret **filename** scan | **FAILS — FALSE POSITIVE.** The CI pattern `(^|/)\.env(\.|$)` matches the intentionally-committed templates `.env.example` and `sectors/health/.env.example`. Both contain placeholders only (verified). Consequence: **the canonical CI workflow is RED on `main`** (run 33665368428, job “Committed secret scan”, step “Committed-secret filename scan”, verified via the GitHub API). All six other jobs of that run are green. |

### CI status on GitHub (verified via API, not assumed)

- `main` push run 33665368428: **failure** — only “Committed secret scan” job, only the
  filename-scan step.
- Prior PR runs for PR #21 (head `db2d8a4`): success. The same tree + same workflow file pass
  locally under every gate except the filename pattern; the failure is deterministic against the
  current tree and is a pattern false-positive, not a leaked credential.

## 3. Defect re-verification (each re-checked against HEAD this session)

| # | Finding (from the prior examination) | Re-verified at HEAD `8e74e96` | Classification |
|---|---|---|---|
| F-01 | Health Supabase proxy (`src/modules/supabase/`) uses a **service-role key client** (`SUPABASE_SERVICE_KEY`) and allowlists `patients`, `appointments`, `users`, `organizations` **without tenant scoping** (`TENANT_SCOPED_TABLES` excludes them; 5 `.has()` call sites). Legacy `supabase-schema.sql` `public.patients` has no `tenant_id` and zero RLS policies. | YES — code inspected; module is registered and mounted; consumed only by legacy demo SPA views (`SupabaseDataPanel`, `SupabaseData`, `FoundationTables` via `src/services/supabase.ts`). The canonical backend (patients/clinical services on `beyu_identity`/`health` schemas) never uses it. Env mismatch confirmed: `main.ts` boot diagnostic checks `SUPABASE_SERVICE_ROLE_KEY` while `supabase.config.ts` reads `SUPABASE_SERVICE_KEY`. | **P0 — latent cross-tenant PHI path; legacy path, not required by canonical application ⇒ RETIRE** |
| F-02 | `BeyuIdentityBridge` (link/uniqueness/conflict/constitutional-role refusal; migration 002; 15 spec tests) has **no runtime consumer** — only `identity.module.ts` provider/export. | YES — grep confirms no invocation from auth service, middleware or guards. Sector users act without canonical links today. | **P0/P1 — canonical identity federation disconnected** |
| F-03 | All five BEYU adapters throw “transport not implemented in this build” (identity, governance, finance, tax, noelia). | YES — 5 throw sites confirmed. | P1 — cross-OS transport missing |
| F-04 | `BEYU_HCM_BYPASS_FOR_TEST` is honored whenever `BEYU_HCM_ENDPOINT` is unset; **production boot validation does not reject it** (0 references in `boot-validation.ts` / `production-boot.guard.ts` / `main.ts`). | YES. | P1 — clinical-safety bypass flag ungated in production boot |
| F-05 | `health.beyu_outbox` is written by adapters but has **no dispatcher/consumer/replayer**. | YES — no code reads pending/failed rows for delivery. | P1 — event pipeline incomplete |
| F-06 | Root Finance OS ledger has **no writer endpoints** (documented H-02); `health.finance_events` has no BEYU-side consumer. | YES. | P1 — financial chain broken between billing and ledger |
| F-07 | Health audit chain: DB triggers enforce immutability but **do not verify `prev_hash` linkage** (stated in `audit.service.ts`); no anchoring to the BEYU chain (ARCHITECTURE_BLOCKED by design). | YES. | P2 |
| F-08 | CI filename-scan false positive ⇒ **CI red on `main`** (see §2). | YES. | P1 — canonical gate broken |

## 4. Status inventory (current, evidence-based)

| Area | Status | Evidence |
|---|---|---|
| BEYU OS control plane (identity, policy, governance, risk/compliance/legal, finance engines, HCM kernel, family office, documents, events, audit, Noelia/HIVE deterministic runtime) | **IMPLEMENTED** | 2262/2262 tests incl. adversarial RLS under the true runtime role; 20 RLS-enabled tables; hash-chained audit/event ledgers |
| Health OS sector execution (patients, encounters, clinical, appointments, pharmacy, laboratory, radiology, ophthalmology, dialysis, ambulance, telehealth, billing, MTUHA, FHIR read, HL7v2 parser, DICOM validator, consent, legal holds, incidents, terminology) | **IMPLEMENTED** (sector-local) | 395/395 + 88/88 real-PG tests; 9-guard global chain; RLS on sector tables |
| Canonical identity federation (bridge → runtime auth) | **DISCONNECTED** | F-02 |
| Cross-OS transport (identity/governance/HCM/finance/tax/noelia adapters) | **MISSING (contract + fail-closed only)** | F-03 |
| HCM test bypass production gating | **MISSING** | F-04 |
| Outbox dispatcher / DLQ / replay | **MISSING** | F-05 |
| Finance OS ingestion + ledger writer path | **PARTIALLY_IMPLEMENTED** (engines + staging exist; no writers/consumers) | F-06 |
| Audit chain DB-level linkage verification (sector) | **PARTIALLY_IMPLEMENTED** | F-07 |
| Supabase legacy data path (backend proxy + browser clients + demo views) | **DISCONNECTED from canonical model; production-reachable if configured ⇒ P0** | F-01 |
| External integrations (NHIF, TRA, TMDA, MTUHA submission, PACS, FHIR outbound, payments, SMS, email, video, external LLM) | **EXTERNAL_BLOCKED** (fail-closed stubs; honestly reported) | adapter registry + readiness report |
| CI canonical gate | **PARTIALLY_IMPLEMENTED** — red on `main` due to F-08 false positive | §2 |
| Observability (metrics/traces/OTel) | **MISSING** (structured logs + correlation IDs + audit ledger only) | code |
| Disaster recovery drills | **NOT_ATTEMPTED** (documented RPO/RTO plans only) | docs |
| Production deployment / live Supabase / Vercel | **NOT_ATTEMPTED / EXTERNAL_BLOCKED** (no credentials fabricated) | docs, runbooks |
| Sector runtime-role provisioning on the canonical DB (`beyu_health_runtime` grants) | DOCUMENTED_ONLY (no script) | INTEGRATION.md |

## 5. Decisions carried into implementation (from this audit, not from history)

1. **F-01 (Supabase proxy):** classification **B/D — legacy and production-reachable, not required
   by the canonical application** (canonical patients/clinical path never touches it; consumers
   are demo-only SPA views). Per program Phase 1: **retire and remove** the backend proxy, its
   config, and the legacy frontend Supabase surface, with regression tests proving the path is
   gone. The env-var diagnostic mismatch is resolved by removal (runtime config and security
   validation can no longer disagree about a variable nothing reads).
2. **F-08 (CI filename scan):** fix the pattern to target credential-bearing files precisely
   (`.env`, `.env.<environment>`, `.pem`, `.key`, `id_rsa`) while excluding the placeholder
   template `.env.example` — a false-positive correction, not a weakening (the templates contain
   no secrets; they are the documented bootstrap mechanism in the README).
3. **F-02 (identity federation):** wire the existing `BeyuIdentityBridge` into runtime
   authentication (registration, login, request context) with fail-closed semantics and a
   service-to-service path to BEYU OS — reusing the bridge, not duplicating it.
4. All subsequent phases proceed in the order mandated by the program, with per-commit gates
   re-run at the same rigor as this baseline.

**Baseline verdict:** both OS cores are green under full gates on real PostgreSQL; the canonical
CI is red on `main` for a false-positive filename pattern; two P0 defects (F-01, F-02) and four
P1 defects (F-03…F-06) stand between the current state and a genuinely connected, certifiable
architecture. No production deployment is attempted; all external integrations remain
EXTERNAL_BLOCKED.

---

## 6. Production three-way integration (2026-09-03, Phase 7 continuation)

Live findings (real probes, no fabrication):

* **GitHub → Vercel: VERIFIED.** Vercel app on the repo; production deployment `5baCxa9pYj8EKXMpA5TZpdvRARCj` READY on `main`@`8e74e96`; preview `6t84aZuHQ7YCPc1v9Sf9PZhoh2NY` READY on `1b4f656` (SSO-protected).
* **Production app is LIVE but its database is DOWN:** `https://beyu-os-1-0.vercel.app/api/health` → `{"ok":false,"checks":{"database":"DOWN"}}` (Vercel production env incomplete).
* **Supabase project `siyzygezdmlxbvwttrdz` (eu-west-3) is ALIVE** (PostgREST gateway responds).
* **GitHub → Supabase pipeline: IMPLEMENTED** — `.github/workflows/db-release.yml` + `scripts/db-release.ts` (preflight / deploy+verify / provenance record / runtime-verify / weekly drift detection; fail-closed on missing secrets; destructive-migration human gate). Functionally verified against real PostgreSQL 16 (fingerprint `1e5cca74ebd39999c3b1a5df7ec8dc06` deterministic across databases; tamper/drift/destructive/unreachable gates all proven).
* **Execution EXTERNAL_BLOCKED:** repository secrets `BEYU_ADMIN_DATABASE_URL`, `BEYU_RUNTIME_DB_PASSWORD` must be added by the owner; Vercel production env must be completed (`DATABASE_URL` runtime-role DSN + auth secrets). Full blocker register and runbook: `docs/deployment/THREE_WAY_PRODUCTION_ARCHITECTURE.md`.

## 7. Phase 8 — governed cross-OS event runtime (2026-09-03, engineering complete)

**Status: IMPLEMENTED + LOCALLY CERTIFIED. NOT deployed to production.** All Phase 0
blockers (X-1…X-7) remain open and unchanged; production runtime database is still DOWN
(X-3), so nothing in this section is a production claim.

### What was built (five commits, branch `arena/01a0636a-beyu-os-1-0`)

| Commit | Subject |
|---|---|
| `4d51772` | `phase8(events)` — root governed ingestion: `POST /api/v1/internal/events` (+`/status`), atomic idempotency receipts + enterprise event + audit in one transaction; migration `0019_internal_event_receipts` (RLS); root tests 16/16 |
| `46d773f` | `phase8(outbox)` — health transactional outbox writer + lease-based dispatcher (at-least-once, backoff+jitter, dead-letter); migration `022`; health tests 9/9 |
| `e4de389` | `phase8(replay)` — operator-authorized replay + reconciliation (`outbox:replay`/`outbox:reconcile`, admin+trustee only); tests 9/9 |
| `823a677` | `phase8(finance)` — billing→transactional event→live BEYU acceptance; cross-OS live certification 5/5 (env-gated) |
| `31fcd5f` | `test(substrate)` — baseline guards updated for migration 0019 (20 migrations) |

Architecture, state machine, security model and configuration:
`docs/events/PHASE8_EVENT_ARCHITECTURE.md`.

### Fresh gates at HEAD (after Phase 8)

| Gate | Result |
|---|---|
| Root `tsc --noEmit` / `eslint` | PASS |
| Root `vitest run` (full) | **108/108 files, 2311/2311 tests** (was 107/2295 at b6d0d0a; +16 events tests, +10 previously env-skipped now counted) |
| Root migration ledger | 20/20 applied, re-run no-op, `drizzle-kit generate` drift check clean; fingerprint after 0019: `053a78669f66b90964367b3455d7f82b` |
| Health `tsc` / full jest | PASS — 87 suites + 2 env-gated (identity + events integration), 475 tests, 0 failures |
| Health migration 022 | applied to local `beyu_health` (attempt state + `beyu_outbox_due_tenants()` verified) |
| Live cross-OS chain (local) | billing transaction → outbox → dispatcher HTTP → real root `:3100` → receipt + hash-chained v2 enterprise event + SERVICE audit row asserted directly in root PG; crash-redelivery → exactly ONE event, `duplicate_count=1`, original `eventId` returned; reconciliation consistent |

### Live-certified events (kept in the local root ledger, not production)

`EVT_01K1ISQ77ISRARPC149GHW` (HTTP smoke), `EVT_01K1IUE2NI4CWMHMG4HCYC` + subsequent
run events (integration chain). These live in the LOCAL `beyu_os` database only.

### Honest classification (Phase 8)

- Event transport + exactly-once acceptance: **IMPLEMENTED, VERIFIED (unit), VERIFIED
  (live local), NOT DEPLOYED**.
- Replay + reconciliation: **IMPLEMENTED, VERIFIED (unit + live reconciliation)**.
- Finance chain: **PARTIALLY_IMPLEMENTED BY DESIGN** — billing → governed enterprise
  event → Finance consequence complete; journal posting LOCKED (`CAP_POSTING`) remains a
  governed human action. No automated financial effect is claimed or fabricated.
- Circuit breaker: the dispatcher's retry/backoff/dead-letter state machine IS the
  failure containment (a separate HTTP-level breaker is unnecessary — single-attempt
  transport, retry owned by the outbox).
- Production: **NOT READY** — X-3 (prod DB DOWN) and the other Phase 0 blockers gate
  any production claim. PR #22 remains open pending explicit human authorization.

## 8. Fresh reality audit — master program re-issue (2026-09-03, later session)

**Environment reset disclosed:** the sandbox was reset between sessions. Git state arrived
as a fresh shallow clone (HEAD `8e74e96` = branch origin) with all prior engineering
present only as working-tree files; local PostgreSQL, the `:3100` server, `node_modules`
and the untracked `.env` were gone. Recovery: fetched the remote branch — the previous
session's final state HAD been pushed (`arena/01a0636a-beyu-os-1-0` @ `404852f`), the
working tree matched it except 19 generated `coverage/*.json` timestamps — and hard-aligned
the branch to `404852f` (proven lossless for source via tree-hash comparison). Local infra
was rebuilt from scratch (embedded PostgreSQL 16.6 on :54329, databases `beyu_os` +
`beyu_health`, `beyu_runtime` role NOSUPERUSER/NOBYPASSRLS, root migrations 20/20
fingerprint `053a78669f66b90964367b3455d7f82b`, health migrations 22/22, root build +
`:3100` server UP with database UP). GitHub authentication works again (rotated token).

### Findings (all re-probed this session, none assumed)

| Item | Fresh result |
|---|---|
| Repository | `/home/user/BEYU-OS-1.0`, branch `arena/01a0636a-beyu-os-1-0`, HEAD `e424e03` (lint fix), clean tree |
| Remote | `github.com/yumvalila-bot/BEYU-OS-1.0.git`, branch synced, full history present (22 commits) |
| PR #22 | OPEN, head `e424e03`, base `main`, mergeable — NOT merged (awaits explicit human authorization) |
| CI @ `e424e03` | in progress; previous run @ `404852f` FAILED on health-backend lint (non-mutating eslint) — **fixed and pushed as `e424e03`**; root gate passed @ `404852f`; db-release green both |
| Vercel | commit statuses: `e424e03` success, `404852f` success, `8e74e96` success (SHA-tie verified via GitHub API) |
| Production runtime | `https://beyu-os-1-0.vercel.app/api/health` → `{"ok":false,…,"database":"DOWN"}` — **X-3 STILL OPEN** |
| Supabase | PostgREST alive (`No API key found`) — project up; DB state unverifiable without credentials |
| Branch protection | API 403 for the integration token — X-4 remains EXTERNAL_PERMISSION_BLOCKED (cannot inspect or configure) |
| Local root DB | 20/20 checksummed migrations; 21 RLS tables / 21 policies; 11 FORCE RLS; runtime role NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB |
| Local health DB | 22/22 migrations; outbox dispatcher state (022) + `beyu_outbox_due_tenants()` verified |

### Blocker re-classification (unchanged)

X-1 admin DB secret — EXTERNAL_BLOCKED · X-2 runtime DB password — EXTERNAL_BLOCKED ·
X-3 production DB DOWN — EXTERNAL_BLOCKED (re-probed live) · X-4 protection rules —
EXTERNAL_PERMISSION_BLOCKED (403, re-probed) · X-5 Health prod host — EXTERNAL_BLOCKED ·
X-6 DR drill — NOT_ATTEMPTED · X-7 PR #22 merge — REQUIRES_HUMAN_APPROVAL.

## 9. Program completion — Phases 6/16/17/18 + final regression (2026-09-03, final session)

**Service-principal registry (Phase 6, `c34e0d6`)** — per-issuer revocation
closed: migration 0020 (`service_principals`, 5 issuers seeded ACTIVE),
`checkServicePrincipal` (absent→allowlist, ACTIVE→allow, SUSPENDED/REVOKED→403
audited, registry error→503 fail-closed), enforced by `guardedInternal` after
signature validation. Internal suites 53/53; specialist baselines 21
migrations.

**Outbox observability (Phases 16/17, `52fe877`)** —
`beyu_outbox_metrics()` SECURITY DEFINER; OutboxMetricsService gauges;
operator-gated `GET /api/events/outbox/metrics`; `/health/ready` treats
event_dispatcher as NON-CRITICAL. Full OTEL stack: MISSING/EXTERNAL.

**Dead code (`e093df9`)** — unreferenced health users-module stub removed;
full health suite re-verified.

**DR drill (Phase 18, `9f331e5`)** — `scripts/dr-drill.ts`: scratch database
reconstructed from migrations only (real runner), fingerprint parity, FK-round
data restore, RLS/chain/count validation, scratch destroyed. PASSED locally
(85 tables, exit 0); wired into CI after the drift gate; runbook RB-08.
Production PITR/RTO/RPO: EXTERNAL_BLOCKED (X-1/X-6).

**Fresh final regression (Phase 27)** — root: **108/108 files, 2315/2315
tests, 0 skipped** (HTTP suites live, bootstrap+MFA creds, runtime grants
restored via setup-db-role, MFA keys set); health: 87+1 suites, 456 passed/10
env-skipped, 0 failures; cross-OS integration chains vs rebuilt root: 29/29;
tsc+eslint clean everywhere; DR drill PASSED. Local beyu_os fingerprint
`87c6d5e7e6613c6c4663261955497a2f` (21/21 migrations).

**Final report:** `docs/remediation/PHASE28_FINAL_REPORT.md` — outcome
**ENGINEERING_READY_WITH_EXTERNAL_BLOCKERS**; gates A–V; X-7 NEW (GitHub
token invalid — 6 program commits local-only until reconnected).

## 10. Live Health database — full migration chain applied (2026-12-02)

**What happened:** the committed Health migration source (`sectors/health/backend/database/migrations/001..047`)
was applied to the live Health Supabase project `ztulvqnvtxmiejnvdcit` (BEYU HEALTH OS, org
`ryegyclrvbaelzhtovro`, eu-central-1, PG 17.6.1.155, ACTIVE_HEALTHY) via Supabase MCP
`create_migration`, in file order, as comment/blank-line-stripped DDL (content-identical
otherwise; `BEGIN`/`COMMIT` dropped; each migration tracked as a named Supabase migration).

**Verified after apply:**

- `public.beyu_migrations` created with the runner's governance columns (`checksum`, `owner`,
  `sector`, `mode`, `provenance`); 47/47 rows `APPLIED`, `owner='health'`, `sector='HEALTH_OS'`,
  provenance `manual_mcp_apply_2026-12-02`. Ledger rows were inserted manually (the Health
  governed runner was NOT executed against the live DB); `beyu_migrations` ids are the full
  `NNN_name` ids and checksums are sha256 of the committed up-files — matching the runner's
  scheme.
- Ledger↔source fingerprint verified byte-exact inside the DB:
  `encode(sha256(convert_to(string_agg(checksum, E'\n' ORDER BY id), 'UTF8')), 'hex')`
  = `f25d6834d1b3f1cfac47a9313867d45e6b7276ea009e3919064dbf680acdc6ec`, equal to the
  fingerprint computed locally from the committed files (`sha256` of newline-joined checksums,
  in file order).
- Structural counts: 119 `health`-schema base tables; 123 RLS-enabled tables across
  `health` + `beyu_identity`; `beyu_identity.roles` = 24, `permissions` = 111,
  `role_permissions` = 375 (23/42/155 at 001 + 045's operational seeds); `health.noelia_tools`
  seeded 13 rows. 042–047 tables exist; all data tables are empty (no facility, patient or
  assessment data exists in the live DB).
- Root project `siyzygezdmlxbvwttrdz`: unchanged this session; previously recorded as
  0076–0087 applied, app ledger 88/88 APPLIED, standards tests 29/29 PASS. Root 0076–0087
  remain unedited. Health 047 is ENABLE-only RLS (not FORCE) — known and intentional.
- Root 0076–0087 ledger cross-check: all 12 versions present, mode `APPLIED`, and every
  recorded checksum prefix matches the local up-files byte-exactly (0076 `0f833209a2a3` …
  0087 `59bb782568c6`).

**Root 0077–0083 effect verification (read-only, 2026-12-02):**

- `0077`: all 10 restrictive policies present in `pg_policies` (8 `no_delete` on
  legal_entity_profiles / entity_relationships / mcm_statutory_filings / intercompany_agreements /
  consolidation_entities / consolidation_adjustments / mcm_capital_allocations /
  mcm_module_links, plus `legal_entity_profiles_verified_immutable` RESTRICTIVE UPDATE and
  `ownership_validations_no_update` RESTRICTIVE UPDATE). Matches the 0077 file and the
  "10 restrictive policies" register entry.
- `0078`+`0079`: constraint `mcm_module_links_uidx` = `UNIQUE (legal_entity_id, source_table,
  source_id, link_role)` — the 0079-corrected order; 0078's transposition not present.
- `0080`: all 16 additive `knowledge_sources` columns present; all 4 CHECK constraints
  (`knowledge_sources_tax_source_auth_status_ck`, `_original_sha256_ck`,
  `_effective_window_ck`, `_authoritative_evidence_ck`) and `knowledge_sources_tax_effective_idx`
  present.
- `0081`: `tax_return_drafts` exists with ENABLE + FORCE ROW LEVEL SECURITY, policy
  `tax_return_drafts_scope` (ALL), trigger `tax_return_drafts_receipt_scope_trg`, function
  `beyu_validate_tax_return_receipt_document()` present.
- `0082`: `tenant_domains` carries `familyoffice.beyu.co.tz` (TDM_FAMILY_OFFICE_CAPABILITY_BASE,
  ACTIVE) — the UPDATE executed; zero `beyuos.co.tz` rows remain. **`TDM_HEALTH_OS_BASE`
  (health.beyu.co.tz OS_BASE) does NOT exist in the live root registry, and no `BEYU-HEALTH`
  tenant row exists** — 0082's gated INSERT could not bootstrap it (its guard requires a
  `tenants.code = 'BEYU-HEALTH'` row), so the health namespace base is absent by guard, not
  by deletion. This is recorded as an open item requiring a governed human decision (create
  the BEYU-HEALTH tenant + base row under normal change control, or explicitly accept the
  absence); it was NOT changed here — this session performed verification only.
- `0083`: `public_content` exists with ENABLE + FORCE RLS, policies
  `public_content_tenant_manage` (ALL) and `public_content_anonymous_published_read` (SELECT).
- `mcm_forced_rls`: **20 of 20** MCM tables created by 0076 show `relrowsecurity = true`
  AND `relforcerowsecurity = true`.
- `tenants` count in root = 1 (confirms the 0082 finding above).

**Not verified / not claimed:**

- Row-level behaviour of 002–047 was not individually re-tested in the live DB (001 seed counts
  verified exactly; 045 verified only via aggregate role/permission counts).
- No live clinical/operational data exists; nothing here implies any facility is assessed,
  certified, accredited or live-operational. All standards rows remain NOT_ASSESSED.
- The live apply used MCP `create_migration`, not the governed runner; runner parity is via
  the checksum/fingerprint match above, not via an actual runner execution.
- `FINAL_REPORT.md` untouched. The Health project was NOT paused/decommissioned.
- Root 0077–0083 effects and `mcm_forced_rls` were verified read-only on 2026-12-02 (see above).
  Root cause of the 0082 no-op was then proven (production carries only the minimal
  constitutional foundation: `TEN_BEYU_GROUP` + `ROL_PLATFORM_ADMIN` + owner accounts; no
  `BEYU-TZ`/`BEYU-HEALTH` tenants, `countries` populated incl. TZ). Running the full app seed
  in production was rejected (it would insert thirteen fictional users with a shared password
  and reset their credentials on every run). Instead the owner chose governed namespace-base
  alignment (option B): `scripts/prepare-namespace-base.ts` was authored to create exactly
  `TEN_BEYU_TZ` + `TEN_BEYU_HEALTH` + `TDM_HEALTH_OS_BASE` (deterministic ids, fail-closed,
  audited, idempotent). It passed root `tsc --noEmit` and an end-to-end scratch-PostgreSQL-16
  rehearsal (fresh 0000–0087 install, foundation → create run → no-op re-run → fail-closed
  aborts on tampered domain row and tampered tenant row; zero stray audit events). It has NOT
  been run against production; the procedure, preflight, verification SQL, rollback and honest
  limits are in `docs/runbooks/CONSTITUTIONAL_NAMESPACE_BASE_ALIGNMENT_2026-12-02.md`. Platform
  layer verified 2026-12-02: DNS/TLS/Vercel mapping for `health.beyu.co.tz` is DONE (all eight
  destination hosts serve over HTTPS; `beyu-os-1-0.vercel.app/api/health` reports database UP;
  TLS is Vercel-managed). The operative blocker for authenticated `/os/health` is NOT DNS — it
  is (a) the missing registry row above, and (b) the root app's federation-link gate reading
  `beyu_identity.beyu_identity_links` in the ROOT database, which carries no `beyu_identity`
  schema at all (verified read-only), so the gate fails closed for every account; the Health
  database's link table exists but is EMPTY (0 rows). Option (a) from runbook §9 — the
  federation-reader path — is now IMPLEMENTED IN CODE (not production-executed): the gate no
  longer reads the root database at all; it connects to the Health database via the new
  server-only `BEYU_HEALTH_DATABASE_URL` secret (login role `beyu_health_federation_reader`,
  granted Health migration 032's `beyu_health_federation_read` group role) and runs one
  parameterized `SELECT global_user_id, status, linked_at FROM beyu_identity.beyu_identity_links
  WHERE beyu_user_id = $1 AND status = 'active' LIMIT 1` (new `src/lib/health-federation.ts`;
  bounded pool, 5 s connect/statement timeouts, verify-full TLS via `buildPgConnectionConfig`).
  Absent config, wrong credentials, or any query error ⇒ `AUTHORIZATION_SERVICE_UNAVAILABLE`
  (fail closed); absent active link ⇒ `NOT_LINKED`; never a grant on error. The reader can
  SELECT the three identity tables only (users/links/tenants, subject to RLS), cannot write
  (verified `42501` on scratch) and cannot reach any clinical schema (no grants exist).
  Verified end-to-end against a scratch PostgreSQL 16 (never production): apply 001/002/003/
  031/032 → create reader login role with 032's group → live gate probe: scratch user with an
  active link AUTHORIZED, unknown user `NOT_LINKED`, wrong password / unset DSN ⇒
  `AUTHORIZATION_SERVICE_UNAVAILABLE`. `npx tsc --noEmit` clean (needs ~6 GB heap); targeted
  vitest suites green; the viz/authorization DB-backed suites fail with the same environmental
  `DATABASE_URL is required` signature as the pristine base (46 failing assertions both before
  and after — zero regressions). STILL NOT DONE (owner actions, in order): (1) create the
  production login role (governed health-side migration or manual role SQL) and set
  `BEYU_HEALTH_DATABASE_URL` in the Vercel production environment — WITHOUT it the gate keeps
  failing closed; (2) run the namespace-base runbook to create `TDM_HEALTH_OS_BASE`;
  (3) populate the Health link table via the health-side BeyuIdentityBridge governed flow;
  (4) deploy the Health sector runtime (SPA auth remains 404 until then). See runbook §9/§10.
  No production write was made.
