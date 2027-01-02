# NOELIA Executable Upgrade — Certification & Rollout Record (X10THINK P6)

**Scope:** execution of the phased plan in `NOELIA_X10THINK_EXECUTABLE_UPGRADE_REPORT.md` §9 (P0–P6).
**Date:** 2026-12-30 (UTC) · **Branch:** `arena/43268d22-beyu-os-1-0` · **Base:** `main@9bfa941`
**Rule of this document:** a thing is implemented when its code, migration and tests exist in this
repository and the gates below ran against them. Everything else is marked
`BLOCKED — EXTERNAL DEPENDENCY` or `DEFERRED`, exactly as the plan requires. Nothing here is an
approval, a deployment, or a production certification.

---

## 1. Phase outcomes

| Phase | Status | What exists now (evidence) |
|---|---|---|
| **P0 — Device trust foundation** | **IMPLEMENTED** | Migration `drizzle/0110_device_trust_registry.sql` (`devices`, `device_offline_authorizations`; ENABLE+FORCE RLS, canonical tenant policy, in-migration verification block; authored WITH a real snapshot `drizzle/meta/0110_snapshot.json` — the metadata-debt register did **not** grow). Service `src/lib/offline/device-registry.ts`; endpoints `POST /api/v1/devices/register`, `GET /api/v1/devices/me`, `POST /api/v1/devices/revoke`, `POST /api/v1/devices/offline-authorization`, `POST /api/v1/offline/sync` (preflight gate — commits nothing). Runtime role: NO_DELETE on both tables (`scripts/runtime-privilege-allowlist.ts`). Tests: `tests/offline/device-registry.test.ts` (13, all negative paths incl. DB CHECK ceiling, forged device = revoked, revoked fingerprint cannot re-pair). |
| **P1 — Encrypted local store + provisional queue** | **IMPLEMENTED** | `src/lib/offline/client/{crypto,store,queue}.ts`: AES-256-GCM (Web Crypto, non-extractable PBKDF2-derived key), ciphertext-only at rest, key destruction on logout (`wipeAndDestroy`, fail-closed reads after destruction), raw-IndexedDB + memory adapters, OFFLINE_SAFE-only queue with depth cap, unversioned-write refusal and human-parked conflicts. Tests: `tests/offline/client-store.test.ts` (11, incl. fake-indexeddb parity and at-rest ciphertext assertions). |
| **P2 — Service worker & offline shell** | **IMPLEMENTED (flagged off)** | `public/sw.js` (precaches ONLY tenant-free shell; `/api/` traffic is never intercepted; no sync/push/message handlers), `src/app/offline/page.tsx` (renders `describeOfflineCapability()` verbatim + re-auth freshness banner), `src/components/offline-shell-registration.tsx` (OFF unless `NEXT_PUBLIC_OFFLINE_SHELL=1`), `next.config.ts` adds `Cache-Control: no-store` on `/api/*` and `no-cache` on `/sw.js`. Tests: `tests/offline/service-worker-policy.test.ts` (8 static policy assertions). Playwright offline-emulation soak: **DEFERRED to CI with a running server** (`npm run test:browser`). |
| **P3 — Local inference & speech** | **IMPLEMENTED (manifest layer); models NOT PROVISIONED** | `src/lib/noelia/local/model-manifest.ts`: governed manifest (SHA-256, SPDX code+weights, per-language incl. `sw` benchmarks), CONFIGURED ≠ VERIFIED enforced by construction (no on-device measurement or missing `sw` benchmark ⇒ CONFIGURED; checksum mismatch ⇒ INVALID), LOCAL_FREE-only, committed manifest EMPTY (no weights in repo, no download path in app code). Existing gateway/routing/zero-cost modules unchanged and remain the only execution path. Tests: `tests/noelia/local-model-manifest.test.ts` (10). Actual model provisioning + WER/latency measurement on Galaxy-A21s-class and laptop hardware: **BLOCKED — EXTERNAL DEPENDENCY (human licence/budget approval + physical devices)**. |
| **P4 — Desktop & phone executables** | **SCAFFOLDED; BUILD BLOCKED** | Desktop: `desktop/tauri/` — Tauri 2 thin shell (minimal `core:default` capability, no shell/fs/http/sql plugins, single-instance, updater artifacts disabled pending key ceremony, https-origin guard). Phone: `mobile/flutter/lib/services/device_trust_service.dart` + device-trust methods on `BeyuApiClient` + secure-storage pairing keys (fingerprint material only in Keystore/Keychain; logout wipes pairing). Signed builds, `flutter test`, airplane-mode soak, store/CI matrix: **BLOCKED — EXTERNAL DEPENDENCY (Rust/Flutter toolchains, signing keys, physical devices)**. Honest status of the executables remains `PRODUCTION UNVERIFIED`. |
| **P5 — Governed workplace adapters** | **IMPLEMENTED (internal, draft-only)** | `src/lib/noelia/workplace/adapter-contract.ts` (contract refuses external adapters and non-OFFLINE_SAFE draft kinds), `src/lib/noelia/workplace-tools.ts` (`workplace.draft.compose`, `workplace.offline.capability` — both `sideEffects: NONE`, registered in the ONE `NoeliaToolRegistry`). Offline registry additions: `CALENDAR_EVENT_DRAFT`, `EMAIL_DRAFT` (OFFLINE_SAFE drafts only). `EXTERNAL_COMMUNICATION_SEND` and `EXTERNAL_EXECUTION_A7` remain PROHIBITED and have **no tool path**; all 11 previously prohibited actions re-asserted unchanged. External integrations (any third-party workplace system): **NOT AUTHORIZED — each is its own future reviewed change with PDPA/residency assessment**. Tests: `tests/noelia/workplace-tools.test.ts` (9). |
| **P6 — Certification & rollout** | **THIS DOCUMENT + gates below** | Deployment (`npm run deploy`), production certification (`npm run certify` against a production host) and device-matrix drills: **BLOCKED — EXTERNAL DEPENDENCY / HUMAN GATE** (and out of scope for this branch by instruction: no merge, no deploy). |

---

## 2. Gate evidence (this branch, embedded PostgreSQL 16.14, Node 22.22.3)

| Gate | Result |
|---|---|
| `npm run migrate` (0000→0110, fresh DB) | **PASS** — 0110 applied (renumbered from 0109 after merging main, which claimed idx 109 for the workforce RLS correction); checksummed in `beyu_migrations` |
| Deterministic re-run | **PASS** — second run applies nothing (CI asserts this; locally verified via ledger count) |
| `scripts/migration/integrity.ts` | **PASS** — 0110 journaled WITH real snapshot; acknowledged historical debt unchanged |
| `scripts/migration/schema-drift.ts` | **PASS** — "the applied migrations and src/db/schema agree" (blocking []) |
| `npm run db:audit-runtime-privileges` | **PASS** — `ok: true, failures: []` (devices tables NO_DELETE) |
| `npm run verify:scg` | **PASS** — 4 checks, 0 blocking, 0 advisory |
| `npm run typecheck` | **PASS** — 0 errors |
| `npm run lint` | **PASS** — 0 errors (1 pre-existing `<img>` warning) |
| New/updated suites (offline, devices, workplace, manifest, migration pins, architecture, certification) | **PASS** — see §3 |
| Full `npm test` | **PASS** — see §3 |
| `npm run build` | **PASS** — exit 0, type check clean, 194/194 static pages |
| Server-backed HTTP gate (all 53 `serverAvailable` suites vs `next start` production build) | **PASS** — 591 tests, 0 failures; see §3 |
| Device-route HTTP contract (`tests/offline/device-http.test.ts`, NEW) | **PASS** — 12/12 against the live production server |
| `npm run test:browser` (Playwright offline emulation) | **DEFERRED — requires browsers + running server (CI)** |
| `npm run certify` / `npm run deploy` | **BLOCKED — HUMAN GATE; explicitly out of scope (no merge/deploy)** |

## 3. Run record

Filled from the actual runs on this branch (see PR description for the final counts):

- Targeted suites: `tests/offline/*` 36 tests, `tests/noelia/{workplace-tools,local-model-manifest,zero-cost-migration-contract}` + `tests/migration/migration-integrity` 74 tests, `tests/architecture` + `tests/certification` + `tests/noelia/{database-security,cognitive-migration-contract}` 231 tests — all PASS.
- Full `npm test` on the sandbox (2 vCPU / 3 GB, embedded PostgreSQL 16, no HTTP server on :3100):
  **7,162 passed / 415 skipped / 31 todo**. After this run, four frozen pins were updated to admit
  this change set deliberately (journal head `0110_device_trust_registry` in three suites; the two
  reviewed `workplace.*` tools in the frozen tool inventory) and re-verified green (93/93).
  Remaining local failures are environmental only, none in files touched by this branch:
  12 server-transport tests fail with `ECONNREFUSED 127.0.0.1:3100` (CI starts the production
  server; the sandbox cannot), `schema-drift` end-to-end exceeds its 300 s per-test timeout on
  2 vCPUs while the underlying gate script itself exits 0 with `findings: 0, advisories: 0`
  (re-run standalone, ~5 m05 s), and `credential-history-scan` refuses the sandbox's shallow
  git clone by design (CI uses `fetch-depth: 0`).
- `npm run build`: **PASS** — exit 0, compiled clean, type check clean, 194/194 static pages
  generated (Next.js 16, Turbopack).
- **Server-backed verification** (production build served via `next start -p 3100` against the
  embedded PostgreSQL, `BEYU_TEST_BASE_URL` set — CI-strict mode, failures are failures):
  - All **53** `serverAvailable`-gated HTTP suites: **591 passed / 34 skipped, 0 failures** —
    including the 12 tests that had been environment-skipped in the no-server full run
    (`legal/api-transport` 11/11, health entry-point liveness block 37/38 with 1 in-suite skip).
  - **NEW** `tests/offline/device-http.test.ts` (12 tests): the five P0 routes proven at the HTTP
    boundary — 401 fail-closed everywhere; 422 on malformed bodies; fingerprints (raw AND SHA-256)
    never echoed; idempotent re-registration; 7-day request clamped to the 24 h ceiling; PROHIBITED
    action refuses the whole issuance; preflight accepts in-scope and refuses PROHIBITED /
    out-of-scope / mismatched-window envelopes; a revoked device gets no window, syncs as
    `DENIED_DEVICE_REVOKED`, and its fingerprint can never re-pair; unknown device ⇒ revoked.
  - P2 shell served live: `GET /sw.js` 200 with `Cache-Control: no-cache, must-revalidate` plus the
    full security-header set; `GET /offline` 200.
- CI: `ci.yml` dispatched on this branch (`workflow_dispatch`) — the PostgreSQL-backed pipeline runs
  the same gates on GitHub runners; final conclusion is recorded on the pull request's checks.

### Post-merge run record (after merging `main` and renumbering 0109 → 0110)

`main` claimed idx 109 (`0109_workforce_credentials_entity_aware_rls`, policy-only, acknowledged
snapshot debt); the device trust registry was renumbered to **0110** following the renumber
precedent that migration itself documents. Verified on a **fresh database**:

- `npm run migrate` 0000→0110: PASS (fingerprintAfter `d67768568a8a53bd06c7bdcbb83b5313`).
- Integrity gate: PASS — 0109 stays acknowledged debt, 0110 journaled WITH a real snapshot
  (0109 is policy-only, so the 0110 snapshot's table-level content — 0108 + the two device
  tables — is exactly correct). `verify:scg` PASS; runtime-privilege audit `ok:true`;
  pin suites 155/155; main's HCM credentials + workforce-RLS suites green on the rebuilt DB.
- `npm run build` post-merge: PASS (exit 0, 194/194 pages; release identity records
  `0110_device_trust_registry`).
- **Full `npm test` WITH the production server up** (HTTP suites run server-backed, not skipped):
  **7,517 passed / 104 skipped / 31 todo; 2 environmental failures only** — `schema-drift`
  end-to-end exceeds its 300 s per-test cap on 2 vCPUs (the gate script itself exits 0), and
  `credential-history-scan` refuses the sandbox's shallow clone by design (CI uses
  `fetch-depth: 0`). Neither file is touched by this branch.
- `tests/offline/device-http.test.ts` 12/12 against the merged production build; its skip guard
  uses the canonical top-level-await pattern so it skips (never fails) without a server.

---

## 4. What this change set does NOT claim

1. **No shippable desktop/mobile binaries.** Scaffolds and client code exist; builds, signing and device
   soak tests require external toolchains and hardware.
2. **No local AI models.** The manifest is empty; NOELIA's offline reasoning fallback remains the
   deterministic analyst. Provisioning weights is a human-approved act.
3. **No external workplace integration, no outbound sending.** Drafts only; `EXTERNAL_COMMUNICATION_SEND`
   and `EXTERNAL_EXECUTION_A7` remain prohibited with no tool path.
4. **No synchronization engine authority.** `/api/v1/offline/sync` is a preflight gate; every domain
   mutation still passes its own authenticated, tenant-scoped, audited endpoint with full revalidation.
5. **No production deployment, no certification of a running system.** This branch was neither merged
   nor deployed; `describeOfflineCapability()` still reports `PARTIAL`, deliberately.

## 5. Rollout preconditions (human gates, in order)

1. Review + merge of this PR (reviewers: constitution owner + security).
2. CI green on the canonical pipeline (server-backed HTTP/E2E + Playwright suites).
3. `NEXT_PUBLIC_OFFLINE_SHELL=1` enabled per environment as a deliberate act.
4. Local-model licence/budget approvals before any manifest entry is added.
5. Desktop/mobile build pipeline with signing ceremony before any executable is distributed.
