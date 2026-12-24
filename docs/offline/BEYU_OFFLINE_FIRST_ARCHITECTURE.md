# BEYU OFFLINE-FIRST ARCHITECTURE

**Base commit:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66` · **Branch:** `arena/27eca6bc-beyu-os-1-0`

## 1. What actually exists today (inspected)

| Layer | State | Evidence |
|---|---|---|
| PWA manifest | **Present** | `public/manifest.webmanifest` (`start_url: /os`, standalone, brand icons) |
| Service worker | **Absent** | no `sw.js` / `service-worker*` anywhere outside `node_modules` |
| Offline app shell / route caching | **Absent** | no Workbox, no `next-pwa`, no runtime caching config |
| Local database on device | **Absent** | no IndexedDB/SQLite usage in `src/` |
| Device registry / revocation | **Absent** | no device table, no revocation path |
| Local encryption | **Absent** | — |
| Offline transport for one domain | **Present** | `src/lib/agriculture/index.ts#acceptSyncEnvelope`, `POST /api/v1/agriculture/sync` |
| Offline envelope semantics | **Present** | idempotent replay (`envelopeId`), 7-day staleness → `REJECTED_STALE` + audit, 5-minute future clock skew, transactional claim, audit events |
| Offline action policy (which actions may originate offline) | **Added this cycle** | `src/lib/offline/policy.ts` |
| Flutter client persistence | **Not inspected** | `mobile/` exists; not built or run in this sandbox |

Honest summary: **BEYU is not offline-first today.** It has a correct, audited
offline transport for one Agriculture operation and — as of this cycle — a canonical
rule about which kinds of action may ever be originated offline. Everything else in
the chain is missing.

## 2. The policy (the addendum's requirement, in code)

`src/lib/offline/policy.ts` defines a closed registry of action classes:

* **`OFFLINE_SAFE`** — may be captured while disconnected and queued as *provisional*:
  `AGRICULTURE_HARVEST_OBSERVATION`, `FIELD_OBSERVATION`,
  `PROJECT_PROGRESS_UPDATE`, `DOCUMENT_DRAFT`, `TASK_NOTE`.
* **`REQUIRES_ONLINE_AUTHORIZATION`** — may be drafted offline but must carry an
  online authorization reference at acceptance (registry supports the class; no
  action currently uses it, and none may be promoted into it without review).
* **`PROHIBITED`** — must never originate on a disconnected device:
  `FINANCIAL_POSTING`, `PAYMENT_AUTHORIZATION`, `CAPITAL_ALLOCATION_APPROVAL`,
  `GOVERNANCE_APPROVAL`, `CLINICAL_FINAL_DECISION`, `PRIVILEGED_IDENTITY_CHANGE`,
  `DEVICE_REGISTRATION_CHANGE`, `EXTERNAL_COMMUNICATION_SEND`, `EXTERNAL_EXECUTION_A7`,
  `ASSET_TRANSFER`, `FOUNDATION_GRANT_DECISION`.

Unknown actions are **denied** (fail-closed, mirroring the zero-cost `UNKNOWN`
convention). Every verdict — allow or deny — carries
`AUTHORITATIVE_REVALIDATION_CHECKS`: AUTHENTICATION, PERMISSION, POLICY_VERSION,
TENANT_SCOPE, LEGAL_ENTITY_SCOPE, RECORD_VERSION, APPROVAL_STATUS, IDEMPOTENCY.

Limits mirror the limits Agriculture already enforces: 7-day staleness, 5-minute
future skew, ≤24 h offline authorization window, ≤500 pending mutations per device.

### Separation of responsibility (deliberate, and tested)

| Question | Owner |
|---|---|
| May this *kind* of action originate offline at all? | `offline/policy.ts` |
| Is *this envelope* stale, skewed, a replay? | Agriculture OS transport (writes `REJECTED_STALE` evidence) |
| May this user commit this record now? | `guarded()` + `authz` + RLS at acceptance |

A test asserts the Agriculture path keeps its own staleness/replay code and does not
shadow it with a policy-level time comparison — otherwise a policy refusal would
replace an audit row with an exception.

## 3. Target design (not built — conditions stated)

```
BEYU authoritative PostgreSQL
        │  (authorization applied in SQL, as today)
        ▼
Sync service (PowerSync Open Edition — CANDIDATE, not adopted)
        │  server-validated, tenant/entity/classification-filtered datasets
        ▼
Device local SQLite (encrypted)  ← device registry + revocation + short-lived offline authorization
        │
        ▼
Offline capture (only OFFLINE_SAFE / REQUIRES_ONLINE_AUTHORIZATION actions)
        │  queue: idempotency key, base record version, client timestamp
        ▼
On reconnect → online authentication → per-action revalidation → conflict evaluation
        │                                    │
        ├─ ACCEPT (provisional → authoritative, audited)
        ├─ DUPLICATE_REPLAY → return original outcome
        └─ CONFLICT_STALE_WRITE / unversioned → surface to a human, never merge
```

### PowerSync evaluation — decision: **DEFER**

| Question | Finding |
|---|---|
| Exact upstream / licence | `powersync-ja/powersync-service`, Apache-2.0 (GitHub API, 2026-12-24) |
| Need | Not established: no client offline database, no device registry, no conflict UX exists to synchronize |
| Cost | Self-hosted service to operate (compute, patching, monitoring) or a hosted tier whose quotas/pricing must be treated as `UNKNOWN` → blocked by policy until verified |
| Risk if adopted now | A sync engine without a device registry or revocation path would let an unreachable client keep a replica of institutional data with no way to withdraw it |
| Unlock conditions | (1) device registry + revocation, (2) encrypted local store design, (3) client write validation path proven against `evaluateSyncConflict`, (4) tenant/entity-scoped dataset definitions, (5) a documented self-hosting cost model |

Until those exist, adopting a sync engine would add surface without adding safety.

## 4. Offline capability statement (for UI and for PR review)

`describeOfflineCapability()` returns `status: "PARTIAL"`, `serviceWorker: false`,
`localDatabase: false`, `deviceRegistry: false`, `policyRegistry: true`. Any surface
that implies BEYU "works offline" must read from this function rather than from a
marketing memory.

## 5. Test coverage added

`tests/offline/offline-policy.test.ts` — 24 cases: unregistered → denied; each of the
11 prohibited actions refused even with a valid authorization window; revoked device
refused before action class; expired and over-long authorization windows refused;
skew/staleness/queue limits; replay/conflict/unversioned-write arithmetic; the
description cannot overclaim; and the Agriculture separation is asserted at source level.

**Not tested (and not claimed):** a real device going offline, a real queue draining, a
real conflict resolution UX, and remote revocation reaching a disconnected device
(which is impossible by physics — the server refuses on reconnect, and that gap is
documented rather than hidden).
