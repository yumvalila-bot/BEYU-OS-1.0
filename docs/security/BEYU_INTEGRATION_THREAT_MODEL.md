# BEYU INTEGRATION THREAT MODEL

**Base commit:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66` · **Branch:** `arena/27eca6bc-beyu-os-1-0`

Scope: the changes in this branch (offline action policy + the previous cycle's
retrieval/forecasting modules) and the *conditions* under which any future external
integration may be admitted. There are **no external integrations in this branch**,
so this is a threat model of the boundaries rather than of third-party code.

## 1. Trust boundaries

```
[untrusted] user browser / device  ──TLS──▶  [trusted] Next.js route (guarded())
                                                     │ authz + tenant context
                                                     ▼
                                            [trusted] PostgreSQL with RLS
                                                     ▲
[untrusted] model output / retrieval text ───────────┘ (treated as data, never as instruction)
[untrusted] uploaded document content ───────────────┘
[candidate] external specialist service ──scoped creds──▶ adapter (no transaction authority)
```

## 2. Threats and controls

| # | Threat | Affected surface | Control today | Status |
|---|---|---|---|---|
| T1 | Privilege escalation via a new capability | tool registry | No tool added; `default-tools.ts` unchanged | Verified by diff |
| T2 | Offline-originated consequential action | agriculture sync → policy | `PROHIBITED` registry refuses posting/approval/clinical/asset/Foundation actions | **Tested** (24 cases) |
| T3 | Duplicate financial or operational event | sync envelope | Envelope idempotency + `DUPLICATE_REPLAY` verdict | **Tested** |
| T4 | Silent overwrite of newer authoritative data | sync/conflict path | Unversioned write rejected; stale write reported, never merged | **Tested** |
| T5 | Replay of an old envelope | sync envelope | 7-day staleness → `REJECTED_STALE` + audit | **Tested** (agriculture) |
| T6 | Device revocation bypass | policy | Revocation checked before action class | **Tested** at policy level — **no device registry exists**, so not yet wired to a store |
| T7 | Tenant / legal-entity leakage | retrieval, sync | SQL predicates + RLS; retrieval benchmark counts unauthorized retrievals separately (0 measured) | **Tested** |
| T8 | Cross-space embedding contamination | retrieval | Space fingerprint enforcement; foreign rows reported, not scored | **Tested** |
| T9 | Prompt injection from documents or model output | knowledge → prompt assembly | Content treated as data; no instruction execution path added; policies gate tools | Existing controls retained; **adversarial campaign NOT RUN** here |
| T10 | Unauthorised external data transfer | any adapter | None added; no network call in new code | Verified by inspection |
| T11 | Supply-chain compromise | dependencies | No dependency added; lockfile untouched | Verified |
| T12 | Secret exposure | repo, logs, PR text | No secret in any changed file; committed-secret scan passes on the PR | **Tested** (CI) |
| T13 | Fabricated evidence presented as fact | new modules | Forecasts labelled `PREDICTED`; benchmark discloses approximation; offline description returns `PARTIAL` | **Tested** |
| T14 | Resource exhaustion | sync queue, forecasting bounds | Queue ≤500; horizon ≤60; folds ≤12; k ≤25 | **Tested** |
| T15 | Foundation boundary erosion | data authority, policy | Foundation grant decision PROHIBITED offline; no cross-boundary query added | Verified |
| T16 | Clinical authority bypass | Health OS | Final clinical decisions PROHIBITED offline | **Tested** |

## 3. Controls that must exist before any external service is adopted

| Control | Requirement |
|---|---|
| Identity | Adapter authenticates as a scoped service identity — never a shared admin |
| Credentials | Held server-side only; rotated; never in client bundles or logs |
| Data scope | Explicit dataset/table allowlist; no wildcard DB grants |
| Sandboxing | Separate container/process; no host filesystem beyond a defined mount |
| Egress | Explicit allowlist; SSRF protection for user-supplied URLs |
| Uploads | Type allowlist, size limit, malware scan, quarantine, retention rule |
| Failure | Circuit-breaker; core operations continue if the adapter dies |
| Audit | Adapter calls recorded in the BEYU audit chain with trace/correlation ids |
| Cost | Declared cost class; `UNKNOWN` blocked |
| Removal | Documented uninstall path with data disposition |

## 4. Explicitly not tested (not claimed)

* Live adversarial prompt-injection campaign against a running model — **no model available**.
* Penetration test of the HTTP surface — no HTTP surface changed in this cycle.
* RLS verification of the new sync-policy call under the runtime role — the
  agriculture RLS suite passes, but the policy call itself runs inside the existing
  transactional path and is not separately exercised as `beyu_runtime`.
* Mobile client security review (`mobile/` not built or inspected in depth).
* Third-party code review — none was integrated.

## 5. Residual risks accepted for this branch

1. **A device that never reconnects keeps provisional data.** It cannot be committed
   server-side, but local retention is real. Mitigation requires the local store and
   revocation design that does not exist yet; documented in the offline docs.
2. **The retrieval benchmark is an approximation.** It is confined to evaluation code
   and cannot be imported by application code; a test asserts the limitation strings.
3. **A future reviewer could register a new offline action carelessly.** Mitigation:
   the registry is code, reviewed like code; prohibited actions are enumerated and
   tested; adding `OFFLINE_SAFE` to a consequential action would fail the existing
   assertions if the list is modified without updating them.
