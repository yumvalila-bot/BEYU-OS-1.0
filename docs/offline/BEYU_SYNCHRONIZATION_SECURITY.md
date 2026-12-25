# BEYU SYNCHRONIZATION SECURITY

**Base commit:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66` · **Branch:** `arena/27eca6bc-beyu-os-1-0`

Scope: the offline transport that exists (Agriculture sync envelope), the action
policy added this cycle, and the security conditions that must hold before any wider
offline capability is enabled.

## 1. Threat table (what is enforced, where)

| Threat | Control | Where | Status |
|---|---|---|---|
| Prohibited action originated offline (financial posting, clinical decision, governance/capital approval, asset transfer, Foundation grant) | Closed action registry; `PROHIBITED` refused regardless of freshness or authorization | `offline/policy.ts` | **Enforced + tested** |
| Unclassified action smuggled in | Unregistered ⇒ denied | `offline/policy.ts` | **Enforced + tested** |
| Duplicate submission double-applies a write | Envelope idempotency: first claim wins; repeats return the original outcome | `acceptSyncEnvelope` (`syncReplayResult`) | **Enforced + tested** (agriculture suite) |
| Replay after re-connect weeks later | 7-day staleness window → `REJECTED_STALE` row + audit, never applied | `acceptSyncEnvelope` | **Enforced + tested** |
| Device clock manipulation to defeat ordering | 5-minute future skew refused; server time is authoritative | both | **Enforced + tested** |
| Revoked device continues to queue/apply | `deviceRevoked` ⇒ `DENIED_DEVICE_REVOKED` (before action class) | `offline/policy.ts` | **Enforced + tested** for the policy; **no device registry exists** so this is not yet wired to a store |
| Offline authorization never expiring | ≤24 h window; expired ⇒ denied | `offline/policy.ts` | **Enforced + tested** |
| Silent overwrite of a newer authoritative record | `evaluateSyncConflict` refuses unversioned writes and reports `CONFLICT_STALE_WRITE` | `offline/policy.ts` | **Enforced + tested** |
| Queue flooding / storage exhaustion | ≤500 pending mutations per device | `offline/policy.ts` | **Enforced + tested** |
| Cross-tenant injection via envelope | Server-resolved tenant; `assertActorTenant`; RLS; tenant-scoped unique key | `acceptSyncEnvelope` + RLS | **Enforced + tested** (agriculture RLS suite) |
| Actor spoofing | `actor.userId` required; envelope cannot name its own principal | `acceptSyncEnvelope` | **Enforced + tested** |
| Missing audit | audit row on accept, on stale rejection, and on replay | `recordAuditTx` | **Enforced + tested** |
| Malicious payload | `zod` schema, strict objects, numeric/date validation | `agriculture/validation.ts` | **Enforced + tested** |
| Remote revocation reaching a disconnected device | **Impossible.** Server refuses on reconnect; local data remains until expiry | — | **Residual risk, documented** |
| Local data at rest on a stolen device | No local store exists yet; encryption required before one is added | — | **Not applicable today / required before adoption** |

## 2. Security conditions before widening offline capability

1. Device registry with revocation, bound to identity — not to a self-declared id.
2. Encrypted local store with keys that die on logout (and a documented answer for
   "device lost while offline").
3. Short-lived offline authorization (≤24 h) issued online, carrying tenant, entity,
   classification ceiling and the permitted action classes.
4. Selective, permission-filtered datasets — never "the database, on the phone".
5. Conflict UX that surfaces rejected mutations for human decision.
6. Sync audit log that records acceptance, rejection and conflict outcomes server-side.
7. Explicit statement in the UI that provisional ≠ accepted.

Until 1–3 exist, no additional domain may add an offline write path — the action
policy permits the *class*, but the transport and device controls are absent.

## 3. Foundation, clinical and financial boundaries (restated as code)

* `FOUNDATION_GRANT_DECISION` — PROHIBITED offline. The Foundation's governing body
  decides; BEYU software may not infer that authority from a queued mutation.
* `CLINICAL_FINAL_DECISION` — PROHIBITED offline. Observations may be captured; the
  professional's live authenticated decision may not.
* `FINANCIAL_POSTING`, `PAYMENT_AUTHORIZATION`, `CAPITAL_ALLOCATION_APPROVAL` —
  PROHIBITED offline. CAP_POSTING stays fail-closed; nothing in this cycle adds a path
  around it.
* `EXTERNAL_EXECUTION_A7` — PROHIBITED in every connectivity state.

## 4. Verification performed

* `tests/offline/offline-policy.test.ts` — 24 cases (see the offline architecture doc).
* `tests/agriculture` — **74 passed / 0 failed / 15 skipped** after wiring the policy
  into `acceptSyncEnvelope` (no regression to staleness, replay, RLS or audit).
* `tsc --noEmit` — clean; `eslint` on changed files — clean.

**Not verified:** real-device behaviour, TLS/pinning on a device client, local-store
encryption, revocation propagation, and offline queue draining under load. All are
`NOT TESTED` because the components do not exist yet.
