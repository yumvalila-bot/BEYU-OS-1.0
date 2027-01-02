# X10THINK — NOELIA FUNCTIONAL EXECUTABLE UPGRADE REPORT
### Online · Offline · Desktop / Laptop · Phone · Full Reasoning & Governed Workplace

**Program:** X10THINK — NOELIA Executable Surface, Hybrid Runtime & Workplace Capability Upgrade
**Repository:** `yumvalila-bot/BEYU-OS-1.0` (canonical)
**Branch:** `arena/43268d22-beyu-os-1-0` · **Base commit:** `9bfa941` (`main`)
**Report date:** 2026-12-29 (UTC)
**Posture:** **REVIEWABLE IMPLEMENTATION PROPOSAL — NOT IMPLEMENTED, NOT DEPLOYED.**
No source file, schema, migration, dependency, secret, domain, billing account or production deployment was changed by this report. Every open-source licence, version activity and SPDX identifier below was captured live from the GitHub REST API on 2026-12-29 UTC; every repository claim below was verified against the checked-out source.

**Governing doctrine:** `CONTRIBUTING.md` (9 non-negotiable rules), `docs/noelia/NOELIA_CANONICAL_IDENTITY.md`, `docs/noelia/NOELIA_SECURITY_MODEL.md`, `noelia-agent-team/PLAYBOOK.md` v1.5 (zero-cost by design, hybrid local/cloud & online/offline), `docs/offline/BEYU_OFFLINE_FIRST_ARCHITECTURE.md`, `docs/offline/BEYU_SYNCHRONIZATION_SECURITY.md`, `docs/architecture/BEYU_TARGET_ARCHITECTURE.md`, `docs/noelia/X10THINK_LICENSE_REGISTER.md`.

**Status vocabulary (used throughout, no other meaning):**
`[I]` implemented in this checkout · `[P]` partial · `[M]` missing · `[B]` deliberately blocked by governance · `[D]` documented/proposed only · `ADOPT` / `CONDITIONAL` / `DEFER` / `REJECT` for open-source candidates.

---

## 1. Executive verdict

**NOELIA is already a governed intelligence core, but she is not yet a functional executable across devices or a workplace actor.** The constitutional centre is strong and should be preserved untouched: **ONE NOELIA identity** (`NOELIA_AI`), **ONE HIVE execution authority** (`src/lib/noelia/hive-runtime.ts` + `src/lib/noelia/tool-registry.ts`), **ONE governed model gateway** (`src/lib/noelia/model-gateway.ts`), **ONE zero-cost policy** (`src/lib/noelia/zero-cost-policy.ts`), **ONE authoritative PostgreSQL control plane**, and **ONE audit chain**. What is missing is the *outer executable shell* and the *offline/device trust layer* that let that core run usefully on a laptop, a desktop, a phone, and an airplane — plus governed workplace capability adapters.

The upgrade is therefore **extension, never rewrite**:

```
THIN EXECUTABLE SHELLS (Web PWA · Tauri Desktop · Flutter Phone)
        │  canonical HTTPS API only; no local DB credentials, no local authority
        ▼
DEVICE TRUST LAYER (device registry · ≤24h offline authorization · encrypted local store
        │           · provisional mutation queue · conflict UX · revocation on reconnect)
        ▼
BEYU OS AUTHORITATIVE CONTROL PLANE  (authn → authz → tenant/entity/country/classification
        │                            → policy → HIVE → tool registry → audit)
        ▼
NOELIA CORE (8 brains · 12 specialists · 11-stage reasoning · council · world model · memory)
        │
        ├── LOCAL INFERENCE: Ollama / llama.cpp / on-device STT-TTS  [LOCAL_FREE]
        └── WORKPLACE ADAPTERS: documents · drafts · calendar · tasks [HIVE-only, allowlisted]
```

**Verdict:** The target is achievable with **zero mandatory new paid services** and **zero new second authorities**, using permissively licensed open-source components behind existing BEYU interfaces. It must be delivered in six gated phases (§9). Two hard truths govern the design:

1. **Offline is not "the database on the phone".** Only `OFFLINE_SAFE` observations and drafts may be captured disconnected; they are **PROVISIONAL** until the authoritative backend re-validates them online. Financial posting, payments, capital/governance approvals, final clinical decisions and privileged identity changes remain `PROHIBITED` offline (`src/lib/offline/policy.ts`).
2. **Remote revocation cannot reach a disconnected device (physics).** Revocation takes effect at reconnect; local data must be encrypted, short-lived and expire on its own before that happens (`docs/offline/BEYU_SYNCHRONIZATION_SECURITY.md` §1).

---

## 2. What "functional executable" means — the operating matrix

Following `noelia-agent-team/PLAYBOOK.md` §36, **execution location** and **connectivity** are independent dimensions; collapsing them into one "online/offline" toggle is a design error. The target supports a 2 × 2 × 3 grid over three surfaces:

| Surface | Local / Online | Local / Offline | Cloud / Online | Cloud / Interrupted |
|---|---|---|---|---|
| **Browser PWA** (laptop/desktop/phone browser) | Browser UI + local Ollama via `inference-routing.ts` | Service-worker shell + encrypted IndexedDB queue + deterministic analyst / installed local model | Full governed BEYU API | Checkpoint; queue only `OFFLINE_SAFE`; disclose stale knowledge |
| **Desktop executable** (Windows / macOS / Linux laptop & computer) | Tauri shell + local model + local speech + governed workplace adapters | Same, with offline drafts/notes/read-cache and explicit freshness labels | Full governed BEYU API | Same as PWA; local capability transfer under the same task identity |
| **Phone executable** (Android first; iOS conditional) | Flutter shell + on-device STT/TTS + API-backed reasoning | Field observation capture, document/task drafts, encrypted local queue, local small model where hardware allows | Full governed BEYU API | Preserve task identity, policy version, approval state; re-authorize on reconnect |

**Authority tiers (orthogonal to connectivity and location):**

| Tier | Meaning | Examples | Offline? |
|---|---|---|---|
| **T0 — Read & Reason** | Answer from authorized data, never mutate | 44 existing read tools, 8 brains, council, world model, forecasting (advisory) | Yes, on cached/local authorized scope, labelled with freshness |
| **T1 — Draft / Provisional** | Capture locally, no institutional effect until accepted | `DOCUMENT_DRAFT`, `TASK_NOTE`, `AGRICULTURE_HARVEST_OBSERVATION`, `FIELD_OBSERVATION`, `PROJECT_PROGRESS_UPDATE` | Yes — `OFFLINE_SAFE`, queued with `envelopeId` + `expectedRecordVersion` |
| **T2 — Online Governed Mutation** | Requires live authn/authz, human review, audit | Send email, commit calendar change, publish knowledge, `REQUIRES_ONLINE_AUTHORIZATION` drafts | Draft offline only; commit online through `guarded()` |
| **T3 — Prohibited** | Never originated offline; never AI-autonomous | `FINANCIAL_POSTING`, `PAYMENT_AUTHORIZATION`, `CAPITAL_ALLOCATION_APPROVAL`, `GOVERNANCE_APPROVAL`, `CLINICAL_FINAL_DECISION`, `PRIVILEGED_IDENTITY_CHANGE`, `EXTERNAL_EXECUTION_A7` | **Never** |

---

## 3. Baseline reality audit (measured in this checkout)

Verified counts on branch `arena/43268d22-beyu-os-1-0` at `9bfa941`: **109** SQL migration files in `drizzle/*.sql`, **479** `*.test.ts` files under `tests/`, **92** TypeScript modules under `src/lib/noelia/`, **44** tool `name:` declarations in `src/lib/noelia/default-tools.ts`. Tests were **not executed** in this proposal-only session; no pass/fail claim is made for the current tree.

### 3.1 Governed intelligence core — `[I]`

| Capability | Evidence | Status |
|---|---|---|
| Canonical identity, 8 brains, 12 specialists, 11-stage reasoning, epistemic labels | `src/lib/noelia/cognitive/brain-contracts.ts`, `reasoning.ts`, `queen-bee.ts`, `workforce.ts`, `council.ts`, `world-model.ts` | `[I]` |
| HIVE fixed non-bypassable chain & single tool dispatch point | `src/lib/noelia/hive-runtime.ts` (`IDENTITY → AUTHZ → CLASSIFICATION → POLICY → KILL SWITCH → MODEL ROUTING → CONTEXT → EXECUTION → OUTPUT → OBSERVABILITY`), `src/lib/noelia/tool-registry.ts` | `[I]` |
| Live authority re-check (revoked session/user/permission stops execution) | `src/lib/noelia/execution-control.ts#assertLiveRequestingAuthority` | `[I]` |
| One model gateway, local Ollama adapter, deterministic analyst fallback | `src/lib/noelia/model-gateway.ts`, `ollama-provider.ts`, `noelia-provider.ts` | `[I]` (live inference `[B]` — no verified local model in this environment) |
| Fail-closed zero-cost policy | `src/lib/noelia/zero-cost-policy.ts` — only `LOCAL_FREE` auto-allowed; `UNKNOWN` denied | `[I]` |
| Adaptive inference ranking (ranks only gateway-approved candidates) | `src/lib/noelia/inference-routing.ts` — approval → classification → cost → health → capability → language → device → policy | `[I]` |
| Multimodal interaction boundary + voice session + VAD | `src/lib/noelia/multimodal/{gateway,permissions,config}.ts`, `src/lib/noelia/voice/{session,vad,turn-assembler}.ts`, `src/app/api/v1/ai/noelia/multimodal/route.ts`, `src/components/noelia-voice-console.tsx` | `[P]` — browser STT/TTS chained only; no local speech engine |
| NHVI healthcare configurations & safety engine | `src/lib/noelia/healthcare/nhvi.ts` | `[P]` — config layer only, live workflows `[B]` |

### 3.2 Surfaces, offline and workplace — honest gap table

| Capability | Status | Exact evidence / gap |
|---|---|---|
| Web application (Next.js 16.4.6, React 19, Drizzle, PostgreSQL) | `[I]` | `package.json`, `src/app/os/**`, `src/app/api/v1/**` |
| PWA manifest | `[P]` | `public/manifest.webmanifest` (`start_url: /os`, standalone, 192/512 icons); **no service worker, no offline shell, no IndexedDB** |
| Mobile Flutter client | `[P]` | `mobile/flutter/lib/main.dart`, `services/api_client.dart`, `/api/v1/auth/mobile/{login,logout,me}`, `/api/v1/authorization/mobile/context`; auth + launcher + 5 OS shells; **no NOELIA console, no offline store, no build verified here** (mandatory Flutter SDK gate previously blocked per `README.md`) |
| Desktop / laptop executable | `[M]` | `docs/architecture/BEYU_TARGET_ARCHITECTURE.md` line 15: `Desktop ... NOT IMPLEMENTED — DEFERRED (Tauri vs Flutter — evaluate first)` |
| Device registry, revocation, pairing, local encryption | `[M]` | `src/lib/offline/policy.ts#describeOfflineCapability()` returns `deviceRegistry: false`, `localDatabase: false`, `serviceWorker: false`, `policyRegistry: true`, `status: "PARTIAL"` |
| Offline action policy | `[I]` | `src/lib/offline/policy.ts`: 5 `OFFLINE_SAFE`, 11 `PROHIBITED`, ≤24 h offline authorization, ≤500 queue depth, 5 min future skew, 7 day staleness, `evaluateSyncConflict` |
| Offline transport for one operation | `[I]` | `src/lib/agriculture/index.ts#acceptSyncEnvelope`, `POST /api/v1/agriculture/sync` (idempotent envelope, `REJECTED_STALE` audit) |
| Workplace execution tools (files, docs, mail, calendar, browser, shell) | `[M]` | All 44 declared tools in `default-tools.ts` are institutional reads (`sideEffects: "NONE"`) or BEYU-internal `DOMAIN_WRITE` (knowledge, memory, AI routing). No external workplace tool family exists |
| Local speech / offline Kiswahili | `[B]` | `docs/noelia/NOELIA_SPEECH_TECHNOLOGY_COMPARISON.md`: Kokoro has no `sw` voices; cloud STT/TTS blocked by zero-cost policy; `sw` text path is the guaranteed fallback |
| Local embeddings / vector index | `[M]` | `docs/noelia/NOELIA_LOCAL_FIRST_RUNTIME.md` §5; `pgvector` blocked (`X10THINK_LICENSE_REGISTER.md` §2.1) |

**Conclusion:** BEYU has a production-grade *server-side authority spine* and an *honest offline policy*, but **no executable client shell, no device trust layer, no offline runtime cache, and no workplace adapter plane**. Any report claiming "NOELIA works offline on phone and desktop" today would be false; `describeOfflineCapability()` must remain the single source of UI truth until §9 phases land.

---

## 4. Target architecture — NOELIA Executable Architecture (NEXA)

### 4.1 Invariants (non-negotiable, carried from `CONTRIBUTING.md` and Playbook v1.5)

1. **One GlobalUserID, one NOELIA identity, one HIVE authority.** Shells are *renderers and local capturers*, never authorities. No shell receives a DB client, service token, or policy decision authority.
2. **Server-side authorization always.** Every read/write resolves `Principal` + scope and pushes the predicate into SQL (`tenantScopeIds()`, `withTenantDatabaseContext`, RLS). A hostname, device id, prompt, or cached record never confers authority.
3. **Provisional ≠ authoritative.** Offline captures, AI outputs and local model answers are provisional until the authoritative backend accepts them.
4. **Migrations only** (`npm run migrate`); **no secrets in source**; **zero mandatory paid services**; **all adapters removable / feature-flagged off by default**.
5. **No second control plane.** No second gateway, memory, workflow engine, agent registry, authorization engine, or document master.

### 4.2 Component contracts (what must be built, in order)

| # | Component | Contract | Reuses / extends |
|---|---|---|---|
| C1 | **Client Authority Contract** | Canonical HTTPS to `/api/v1/**`; browser cookie session or mobile bearer token; server-derived scope on every response; client may not assert tenant/entity/classification | Existing `guarded()`, `can()`, `/api/v1/auth/mobile/*` |
| C2 | **Device Registry & Offline Authorization** | Migration adding `devices` + `device_offline_authorizations` bound to `users.id` (never self-declared device id), with status `ACTIVE/SUSPENDED/REVOKED`, last_seen, key fingerprint, revocation audit; ≤24 h signed offline authorization carrying tenant, entity, classification ceiling, permitted `OFFLINE_SAFE` action classes, policy version | `src/lib/offline/policy.ts` (`deviceRevoked`, `offlineAuthorization`), `recordAuditTx` |
| C3 | **Encrypted Local Store** | Web: IndexedDB (via `idb`/Dexie) with WebCrypto AES-GCM; native: SQLCipher. Key derived from user passphrase/session-held secret, **dies on logout**, encrypted at rest; selective permission-filtered datasets only; TTL + remote wipe on reconnect | `describeOfflineCapability()` updated truthfully at each phase |
| C4 | **Provisional Mutation Queue** | Append-only local queue of `{envelopeId, actionId, occurredAt, expectedRecordVersion, payloadHash, offlineAuthorizationId}`; enforces ≤500 depth and `OFFLINE_SAFE` / `REQUIRES_ONLINE_AUTHORIZATION` classification before enqueue; 7-day staleness and 5-min skew | `evaluateOfflineMutation`, `evaluateSyncConflict`, Agriculture `acceptSyncEnvelope` semantics |
| C5 | **Reconciliation Service** | On reconnect: re-authenticate → re-authorize → drain queue through existing `guarded()` endpoints → record `ACCEPT`, `DUPLICATE_REPLAY`, `CONFLICT_STALE_WRITE`, `REJECTED_STALE`, `DENIED_DEVICE_REVOKED` server-side in audit; conflicts surfaced to a human, never auto-merged | `src/lib/audit.ts`, `src/lib/api.ts#guarded` |
| C6 | **Local Inference Adapter** | Implements existing provider interface; `CONFIGURED ≠ VERIFIED` state machine preserved; backed by Ollama (already integrated) or `llama.cpp`; model manifest with SHA-256, licence, weight licence, Kiswahili evaluation; falls back to deterministic analyst when unverified | `src/lib/noelia/model-gateway.ts`, `inference-routing.ts`, `zero-cost-policy.ts` |
| C7 | **Local Speech Adapter** | On-device VAD/STT/TTS behind `voice/session.ts`; wake phrase and barge-in preserved; explicit `sw` benchmark gate before any Kiswahili claim; browser STT/TTS + text fallback stay default | `src/lib/noelia/voice/*`, `multimodal/gateway.ts` |
| C8 | **Governed Workplace Adapter Plane** | Allowlisted adapters registered in `NoeliaToolRegistry` with `stableId`, `version`, `permission`, `sideEffects`, `idempotent`, `approvalRequirements`, `auditRequirements`; dispatch only through HIVE; **no local shell, arbitrary filesystem, or autonomous browser control** | `src/lib/noelia/tool-registry.ts`, `human-approval.ts` |
| C9 | **Capability & Freshness Banner** | Every surface renders `describeOfflineCapability()`, active provider/state, policy version, offline auth expiry, local cache as-of timestamp, and "PROVISIONAL — not yet accepted" on queued items | `src/lib/offline/policy.ts` |

### 4.3 Data-flow on an offline field/workplace action

```
[Phone or Laptop, offline]
  User: "Record harvest / draft site note / draft email to CFO"
    → Client checks evaluateOfflineActionClass(actionId)     [fail-closed]
    → C3 encrypted store: authorized record cache (base version vN)
    → C4 queue: envelopeId (UUIDv4), expectedRecordVersion = N, occurredAt,
                offlineAuthorizationId, actionId, payloadHash
    → UI: "PROVISIONAL — awaiting authoritative acceptance"
        ✗ FINANCIAL_POSTING / PAYMENT_AUTHORIZATION / GOVERNANCE_APPROVAL → DENIED before enqueue
[Reconnect]
  → C1 re-authenticate (session valid? MFA if high-risk?) + C2 device not revoked?
  → C5 per-envelope: evaluateSyncConflict + evaluateOfflineMutation +
                     guarded() → can() → tenant/entity/country/classification →
                     policy version → live authority re-check → domain service → auditTx
  → ACCEPT / DUPLICATE_REPLAY (return original) / CONFLICT_STALE_WRITE (human decision) /
    REJECTED_STALE (audited) / DENIED_DEVICE_REVOKED (wipe local store)
```

---

## 5. Full reasoning + workplace capability design ("All reasoning, workplace, etc.")

### 5.1 Reasoning continuity across online/offline

The existing reasoning stack (`src/lib/noelia/cognitive/reasoning.ts`, `queen-bee.ts`, `council.ts`, `world-model.ts`, `epistemics.ts`) is server-side and **does not need to be duplicated** on device. Target posture:

- **Online:** full 8-brain / 12-specialist / council reasoning, governed SQL retrieval, latest authoritative records, audit-complete.
- **Offline with local model:** local inference executes the *same* NOELIA identity and epistemic contract over **authorized cached, read-only scope**; every answer carries `asOf`, `sourceCacheVersion`, `MODEL_STATE`, and `OFFLINE_PROVISIONAL`. Consequential facts require online verification (`PLAYBOOK.md` §36, §34).
- **Offline without local model (low-end phone / no weights):** deterministic analyst over cached structured facts + explicit `CAPABILITY_UNAVAILABLE` for anything requiring a model. No simulated intelligence, no paid fallback.
- **Never offline:** council decisions on live institutional state, financial postings, approvals, live Health/Federation queries, external sends.

### 5.2 Workplace capability families (proposed, governed)

| Family | T0/T1 — offline-safe capture | T2 — online + human confirm | Prohibited / guard |
|---|---|---|---|
| **Documents & knowledge** | Read authorized cached docs; `DOCUMENT_DRAFT`; markitdown-converted local notes; summarization | Publish to knowledge registry (`knowledge.publish`), attach to document registry with checksum/provenance | Never auto-execute signed/legal instruments; no unverified OCR of clinical/financial originals |
| **Tasks & notes** | `TASK_NOTE`, local personal notes, offline task checklist | Sync to authoritative task service with version check | No silent overwrite (`REJECT_UNVERSIONED_WRITE`) |
| **Communications** | `EMAIL_DRAFT` (local, never sent), `MEETING_NOTES_DRAFT` | Send via authorized adapter with `EXTERNAL_COMMUNICATION_SEND` + human approval | Automatic external send from AI alone is denied; A7 stays prohibited |
| **Calendar & scheduling** | Read cached calendar; `CALENDAR_PROPOSAL` | Commit event only after online authz + user confirmation | No auto-accept of governance meetings/resolutions |
| **Spreadsheets & analysis** | Local read/analysis of authorized files; `ANALYSIS_DRAFT`; advisory forecasting via `analytics/forecasting.ts` | Persist any figure into Finance OS — **never from an AI draft** | Forecast never occupies an actual slot; `FINANCIAL_POSTING` prohibited offline and AI-autonomous |
| **Field / site operations** | `AGRICULTURE_HARVEST_OBSERVATION`, `FIELD_OBSERVATION`, `PROJECT_PROGRESS_UPDATE` | Authoritative acceptance via sync envelope / guarded endpoints | Cannot authorize payment, variation, completion certificate or clinical decision |
| **Browser / desktop automation** | Read-only local screen descriptor (`FRAME_DESCRIPTOR`, no bytes retained per `multimodal/gateway.ts`) | Only explicitly allowlisted, human-confirmed, audited HIVE tools | **No JARVIS-style local HTTP bridge, no shell, no arbitrary file access, no autonomous clicking** — `EXTERNAL_EXECUTION_A7` remains prohibited |

**Registry additions proposed (governance decision, not a config tweak):** add `EMAIL_DRAFT`, `MEETING_NOTES_DRAFT`, `CALENDAR_PROPOSAL`, `ANALYSIS_DRAFT` as `OFFLINE_SAFE`; add `EMAIL_SEND`, `CALENDAR_COMMIT`, `DOCUMENT_PUBLISH` as `REQUIRES_ONLINE_AUTHORIZATION` with matching `permission` values from `src/lib/constants.ts`. Every new entry requires the same `AUTHORITATIVE_REVALIDATION_CHECKS` and negative tests already asserted in `tests/offline/offline-policy.test.ts`. **No `PROHIBITED` entry is relaxed.**

---

## 6. Open-source GitHub register (verified 2026-12-29 UTC)

Verified with `gh api repos/{owner}/{repo} --jq '[.full_name, .license.spdx_id, .stargazers_count, .archived, .pushed_at, .description] | @tsv'`. Stars/activity are a freshness signal, **not** an approval. Rules carried from `docs/noelia/X10THINK_LICENSE_REGISTER.md` §2.1: **`NOASSERTION` is not a licence** (manual full-text review required), and **model weights are licensed separately from code**. Zero-cost doctrine: no adopted component may impose a mandatory paid vendor service.

### 6.1 Shells & runtimes

| Repository | SPDX (API) | Stars · pushed | Decision | Rationale |
|---|---|---|---|---|
| `tauri-apps/tauri` | Apache-2.0 | 114,358 · 2026-12-28 | **ADOPT (P4)** | Small WebView desktop shell for Windows/macOS/Linux, Rust security boundary, low RAM vs Electron; fits low-end laptop profile. Verify full dual-licence text and Tauri plugin permissions before release. |
| `tauri-apps/plugins-workspace` | Apache-2.0 | 1,879 · 2026-12-29 | **CONDITIONAL (P4)** | Official plugins (SQL/stronghold/etc.); adopt only specific plugins whose storage/crypto design passes review. |
| `flutter/flutter` | BSD-3-Clause | 181,906 · 2026-12-29 | **ADOPT (existing, P4)** | `mobile/flutter` already exists; complete Noelia console + offline queue here rather than introducing a third mobile framework. |
| `electron/electron` | MIT | 124,703 · 2026-12-29 | **REJECT** | Chromium+Node per app is too heavy for the target hardware profile and widens the local attack surface; Tauri is the better fit. |
| `microsoft/playwright` | Apache-2.0 | 103,820 · 2026-12-29 | **ADOPT (test-only)** | Already a devDependency (`@playwright/test` 1.63.0); use for cross-surface E2E including offline emulation. Not an autonomous workplace browser agent. |

### 6.2 Offline shell, local store & sync

| Repository | SPDX (API) | Stars · pushed | Decision | Rationale |
|---|---|---|---|---|
| `serwist/serwist` | MIT | 1,516 · 2026-11-24 | **ADOPT (P2)** | Service-worker toolkit suited to Next.js App Router; precache only static shell/assets, never tenant or `HIGHLY_RESTRICTED` data in HTTP cache. |
| `GoogleChrome/workbox` | MIT | 13,096 · 2026-12-24 | **CONDITIONAL** | Mature SW alternative; choose one of Serwist/Workbox, never both. |
| `jakearchibald/idb` | ISC | 7,460 · 2026-10-06 | **ADOPT (P1)** | Minimal promise wrapper around IndexedDB; pair with native WebCrypto AES-GCM for C3. |
| `dexie/Dexie.js` | Apache-2.0 | 14,729 · 2026-12-25 | **CONDITIONAL** | Use instead of `idb` only if query/index complexity justifies it; one local-store abstraction, not two. |
| `sqlcipher/sqlcipher` | BSD-3-Clause | 7,372 · 2026-12-15 | **ADOPT (P1, native)** | 256-bit AES encrypted SQLite for Tauri/Flutter local store where native SQLite is used; key lifecycle bound to session/logout. |
| `powersync-ja/powersync-service` | Apache-2.0 | 417 · 2026-12-28 | **DEFER** | Prior X10THINK decision stands (`docs/offline/BEYU_OFFLINE_FIRST_ARCHITECTURE.md` §3): requires C2 device registry/revocation, C3 encryption and cost model first. |
| `powersync-ja/powersync-js` | Apache-2.0 | 748 · 2026-12-29 | **DEFER** | Client SDK for the deferred service; re-evaluate with the server. |
| `pubkey/rxdb` | Apache-2.0 | 23,474 · 2026-12-29 | **DEFER** | Local-first DB with replication; would duplicate C3+C5 and introduce a second conflict authority before BEYU's own sync contract is proven. |
| `tursodatabase/libsql` | MIT | 17,523 · 2026-12-29 | **DEFER** | Embedded/replicated SQLite option; evaluate only if native sync requirements exceed SQLCipher + BEYU reconciliation. |
| `neondatabase/electric` (redirect of `electric-sql/electric`) | Apache-2.0 | 10,457 · 2026-12-22 | **DEFER** | Project description now "The agent platform built on sync"; scope changed — re-evaluate terms and architecture before any sync use. |

### 6.3 Local inference, speech & document conversion

| Repository | SPDX (API) | Stars · pushed | Decision | Rationale |
|---|---|---|---|---|
| `ollama/ollama` | MIT | 191,865 · 2026-12-29 | **ADOPT (existing, P3)** | Already integrated via `ollama-provider.ts`; default local inference path (`LOCAL_FREE` on owned hardware). **Model weights carry separate licences.** |
| `ggml-org/llama.cpp` | MIT | 141,209 · 2026-12-29 | **CONDITIONAL (P3)** | CPU/quantized GGUF fallback where an Ollama daemon is undesirable; adopt only behind existing gateway and with a measured RAM/latency budget on target devices. |
| `k2-fsa/sherpa-onnx` | Apache-2.0 | 16,997 · 2026-12-29 | **CONDITIONAL (P3)** | On-device STT/TTS/VAD across Android/iOS/desktop/Raspberry Pi without internet — strongest candidate for offline phone speech; **must benchmark `sw` (Kiswahili) and record model-weight licences before any claim**. |
| `ggml-org/whisper.cpp` | MIT | 56,572 · 2026-12-11 | **CONDITIONAL (P3)** | Lightweight local STT alternative; `sw` accuracy benchmark + weight terms required. Choose one of sherpa-onnx/whisper.cpp, not both. |
| `SYSTRAN/faster-whisper` | MIT | 27,940 · 2026-12-21 | **DEFER** | Server/laptop STT; Python runtime adds deployment surface; revisit after on-device benchmark. |
| `snakers4/silero-vad` | MIT | 11,045 · 2026-11-26 | **CONDITIONAL (P3)** | Existing `voice/vad.ts` is pure energy VAD; Silero is an upgrade only if a measured false-wake/false-end defect appears. |
| `hexgrad/kokoro` | Apache-2.0 | 11,216 · 2025-08-06 | **DEFER** | Prior finding stands: excellent English, **no Kiswahili voices**; model weights separate; last push 2025-08-06. |
| `microsoft/onnxruntime` | MIT | 355 · 2026-12-29 | **CONDITIONAL** | Inference substrate if sherpa-onnx needs a shared runtime; verify canonical upstream org and full licence before adoption (low star count on the queried repository). |
| `microsoft/markitdown` | MIT | 205,358 · 2026-12-14 | **CONDITIONAL (P5)** | Document/office → Markdown conversion for governed ingestion; Python optional worker, file-type/size/malware policy first (`X10THINK_GAP_AND_ADAPTER_PLAN.md` G8). |

### 6.4 Workplace automation & integration (mostly REJECT — authority risk)

| Repository | SPDX (API) | Stars · pushed | Decision | Rationale |
|---|---|---|---|---|
| `browser-use/browser-use` | MIT | 124,654 · 2026-12-28 | **REJECT** | Autonomous browser control contradicts the rejected JARVIS bridge precedent and `EXTERNAL_EXECUTION_A7`; would create a side-channel actor outside HIVE. |
| `modelcontextprotocol/typescript-sdk` | **NOASSERTION** | 14,025 · 2026-12-29 | **DEFER / licence UNVERIFIED** | Useful only as a *subordinate transport* behind HIVE if ever adopted; never a second tool authority. Full licence text review required. |
| `activepieces/activepieces` | **NOASSERTION** | 26,378 · 2026-12-29 | **REJECT** | Second workflow/automation engine competing with `src/lib/noelia/workflows.ts`; licence unverified. |
| `n8n-io/n8n` | **NOASSERTION** ("fair-code") | 215,966 · 2026-12-29 | **REJECT** | Not OSI open source + second workflow authority + external integration surface not authorized. |
| `opf/openproject` | GPL-3.0 | 18,659 · 2026-12-29 | **REJECT** | Copyleft and duplicate project-management authority (already deferred in `BEYU_TARGET_ARCHITECTURE.md`). |
| `chatwoot/chatwoot` | **NOASSERTION** | 42,094 · 2026-12-29 | **DEFER** | Communications capability deferred (`BEYU_TARGET_ARCHITECTURE.md`); licence + data residency + human-approval model unresolved. |
| `open-telemetry/opentelemetry-collector` | Apache-2.0 | 7,934 · 2026-12-29 | **DEFER** | Optional local diagnostics only; telemetry/retention policy review and no paid backend. |

**Licence summary:** no copyleft (`GPL-3.0`) or fair-code component enters the mandatory path; every `NOASSERTION` candidate is blocked pending manual licence review; no model weights are downloaded or approved by this report; `package.json` / `package-lock.json` remain unchanged.

---

## 7. Data, security & threat controls for the executable layer

| Threat | Control | Enforced at | Status |
|---|---|---|---|
| Shell or device forges tenant/entity/classification | Server-derived scope from bearing session; RLS; no local authority | C1 + `guarded()` + `can()` + RLS | Existing; re-tested per surface |
| Stolen phone/laptop with offline institutional cache | AES-GCM at rest, key dies on logout, selective datasets, ≤24 h offline auth TTL, remote wipe on reconnect | C2 + C3 | To build (P1) |
| Revoked device keeps working offline | Offline auth expires in ≤24 h; server denies `DENIED_DEVICE_REVOKED` + wipes on reconnect; physical gap documented | C2 + C5 | Policy `[I]`; registry to build |
| Queue replay / double posting | `envelopeId` idempotency; `DUPLICATE_REPLAY` returns original outcome | C4 + C5 | Policy `[I]`; queue to build |
| Stale overwrite of newer record | `expectedRecordVersion`; `CONFLICT_STALE_WRITE` / `REJECT_UNVERSIONED_WRITE`; human resolution only | C4 + C5 + `evaluateSyncConflict` | Policy `[I]`; UX to build |
| Offline financial posting / governance approval / clinical decision | Closed `PROHIBITED` registry, denied before enqueue **and** at acceptance | `evaluateOfflineActionClass` + `guarded()` | `[I]`; do not relax |
| Browser HTTP cache leaks restricted data offline | Service worker precaches static shell only; `Cache-Control: no-store` on API responses; zero caching of `HIGHLY_RESTRICTED` / PHI | C9 + C5 + SW config | To build (P2) |
| Local model exfiltrates prompt/data | `LOCAL_FREE` only, no egress, manifest with checksum, classification ceiling from `inference-routing.ts` | C6 + gateway + zero-cost policy | `[I]` gateway; adapter to build |
| Prompt injection through speech/screen/document | All payloads marked `UNTRUSTED_DATA`; descriptor-only camera/screen; control-char stripping; authority from envelope metadata only | `multimodal/gateway.ts` | `[I]`; extend to workplace docs |
| Arbitrary shell / browser / MCP side-effects | HIVE-only allowlisted registry; `EXTERNAL_EXECUTION_A7` prohibited; human approval for material acts | C8 + `tool-registry.ts` + `human-approval.ts` | `[I]` boundary; adapters to build |
| Supply-chain / licence drift | `npm run sbom`, `X10THINK_LICENSE_REGISTER.md`, `NOASSERTION` blocked, model weights registered separately | CI + release gate | `[I]` process |

**Residual risk (unavoidable):** a disconnected device cannot receive a revocation signal. Mitigated by short TTL, local encryption and server-side refusal on reconnect; must be stated in the UI and in any certification report.

---

## 8. Explicit non-goals (rejected on purpose)

- No second NOELIA identity, persona, memory store, model gateway, HIVE orchestrator, workflow engine, policy engine (OPA rejected), or document master.
- No offline financial posting, payment authorization, capital approval, governance approval, final clinical decision, Foundation grant decision, or privileged identity change.
- No paid API fallback, no automatic model purchases, no hosted mandatory sync service, no GPU-dependent mandatory path.
- No Electron, no Capacitor, no autonomous browser-use/shell/MCP bridge, no raw PostgreSQL credentials on a client device.
- No Kiswahili speech claims until a local engine is benchmarked on `sw` with recorded licence evidence.
- No repository restructure or framework swap; existing `src/app`, `src/lib`, `mobile/flutter`, `drizzle` boundaries stay.

---

## 9. Phased implementation plan with entry/exit gates

Each phase is independently reviewable, feature-flagged off by default, and reversible without a data migration except the additive device migrations in P0.

| Phase | Deliverables (exact areas) | Entry conditions | Exit gate (evidence required) |
|---|---|---|---|
| **P0 — Device trust foundation** | Additive migration for `devices` + `device_offline_authorizations` (bound to `users.id`), `src/lib/offline/device-registry.ts`, `POST /api/v1/devices/register`, `POST /api/v1/devices/revoke`, `GET /api/v1/devices/me`, offline-auth issuance (≤24 h), wire `deviceRevoked` from policy to real store; update `describeOfflineCapability()` | `CONTRIBUTING.md` rules; migration review | Negative tests: revoked/suspended device denied before action class; forged device id denied; expired/over-long window denied; audit on register/revoke; `npm run migrate:generate` + integrity gate; `npm run verify:scg` |
| **P1 — Encrypted local store + provisional queue** | `src/lib/offline/client/{store,queue,crypto}.ts`; Web IndexedDB + WebCrypto (`idb`), native SQLCipher adapter; queue schema `{envelopeId, actionId, expectedRecordVersion, occurredAt, offlineAuthorizationId, payloadHash}`; ≤500 cap; key destruction on logout | P0 | Unit + fake-indexeddb tests: encryption at rest, logout destroys decryptability, queue depth cap, `OFFLINE_SAFE` only, conflict arithmetic per `evaluateSyncConflict`, no `PROHIBITED` action enqueued; UI shows `describeOfflineCapability()` verbatim |
| **P2 — Service worker & offline shell** | `public/sw.js` via Serwist (or Workbox); precache static shell, brand assets, `/os` fallback shell; `no-store` on all `/api/v1/*`; offline sign-in-required page with freshness banner | P1 | Playwright offline emulation: app shell boots with network off; no tenant data in SW cache; re-online re-auth required; 401 on protected API while offline |
| **P3 — Local inference & speech** | `src/lib/noelia/local/*` manifest (SHA-256, SPDX code+weights, `sw` benchmark), Ollama/llama.cpp adapter through `model-gateway.ts`, optional sherpa-onnx/whisper.cpp + VAD through `voice/session.ts`; `inference-routing.ts` `offlineRequired` policy wired to UI | P0; explicit approval for local model weights (license + disk/RAM budget) | `CONFIGURED ≠ VERIFIED` assertions; deterministic analyst fallback with `degradedReason`; zero-cost `LOCAL_FREE` verdict only; recorded `en`/`sw` WER + latency on low-end Android and laptop; no model download by app code |
| **P4 — Desktop & phone executables** | Tauri 2 shell (`desktop/`): wraps authorized BEYU web surface, single-instance, secure storage, updater signature policy, no local DB/network bypass; Flutter `mobile/flutter`: Noelia console screen, C1/C3/C4/C5 integration, device pairing, offline queue UI; CI build matrix (Windows, macOS, Linux, Android APK) | P1, P2, P3; Flutter SDK + Tauri toolchain in CI (today `PRODUCTION UNVERIFIED`) | Signed build artifacts per OS; Flutter `flutter test` + integration tests; Tauri capability/allowlist review (no shell/fs/plugin escape); airplane-mode soak; device revocation on reconnect wipes local store |
| **P5 — Governed workplace adapters** | Extend `OFFLINE_ACTIONS` (drafts/proposals only); `src/lib/noelia/workplace/*` adapter contract registered in `NoeliaToolRegistry`; document/markitdown conversion worker (optional), task/note/draft/calendar/email-draft tools; human-approval and audit on any external commit | P0–P2; explicit authorization for each external integration; Tanzania PDPA & residency review | HIVE-only dispatch asserted; `EXTERNAL_EXECUTION_A7` still denied; no external send without approval; no `PROHIBITED` relaxation; full negative test matrix + SBOM + licence register update |
| **P6 — Certification & rollout** | Cross-surface test matrix, DR/revocation drills, `npm run sbom`, `npm run certify`, `npm run deploy` gates, `docs/noelia/NOELIA_EXECUTABLE_CERTIFICATION.md`, truthful public capability statement | P0–P5 | Full `npm test` (real PostgreSQL 16 + running server), `npm run build`, `npm run typecheck`, `npm run lint`, `npm run verify:scg`, `npm run test:browser`; device matrix: low-end Android (Galaxy A21s class), mid laptop, desktop; all gates green or honestly `BLOCKED — EXTERNAL DEPENDENCY` |

---

## 10. Test & evidence matrix (what must be proven, not assumed)

| Layer | Command / harness | Evidence required |
|---|---|---|
| Unit / domain | `npm test` (`vitest run`, 479 test files on this branch; real PostgreSQL 16 via `npm run pg16:start`) | New suites for C2–C8 + existing `tests/offline/offline-policy.test.ts` unchanged in semantics |
| HTTP E2E | `npm run build && npx next start -p 3100` + `BEYU_TEST_BASE_URL=http://127.0.0.1:3100 npm test` | Device register/revoke, offline-auth issuance, queue drain, conflict rejection, 401/403/422/409 codes, audit rows |
| Browser / PWA | `npm run test:browser` (Playwright) with `context.setOffline(true)` | Shell boots offline, no restricted data cached, reconnect re-auth, conflict UX |
| Mobile | `cd mobile/flutter && flutter test` + device/emulator integration | Login/MFA, Noelia console, encrypted queue, airplane-mode capture, reconnect reconciliation, local wipe |
| Desktop | Tauri test harness + OS installers | Capability allowlist, secure storage, signature verification, no shell/fs escape |
| Speech / model | Local benchmark scripts (evaluation only, never in app path) | `en`/`sw` WER, latency, RAM, battery/thermal on target hardware; weight licence records |
| Supply chain | `npm run sbom`, `npm run scan:secrets`, `npm run verify:scg` | CycloneDX SBOM, clean tree, no `NOASSERTION` in mandatory path, zero paid dependencies |

**Mandatory negative tests (all must pass):** revoked device denied before action class; unknown action denied; all 11 `PROHIBITED` actions refused even with fresh authorization; expired/offline-auth >24 h refused; queue >500 refused; future skew >5 min refused; staleness >7 days → `REJECTED_STALE` + audit; unversioned write → `REJECT_UNVERSIONED_WRITE`; stale version → `CONFLICT_STALE_WRITE`; duplicate `envelopeId` → `DUPLICATE_REPLAY` with original outcome; cross-tenant envelope denied; `CONFIGURED` never promoted to `VERIFIED`; no paid fallback when local model absent; service-worker cache contains no tenant/PHI payload.

---

## 11. Governance decisions & human approvals required (`ASK ME`)

This report deliberately does **not** self-authorize the following; each is a human/governance gate:

1. **Shell choice ratification:** Tauri 2 (desktop) + Flutter (phone) + Serwist PWA (browser), versus Flutter-for-all (mobile + desktop). Recommendation: Tauri + Flutter + PWA, one shared canonical API.
2. **Local model & weight authorization:** which models may be downloaded to owned devices, under which licences, and the device RAM/disk budget (e.g. 2–4 GB RAM low-end Android → quantized small model or deterministic-analyst-only).
3. **Workplace integration scope:** which external systems (mail, calendar, document store, filesystem) Noelia may even *propose* actions against; each requires its own permission, approval role and data-classification ceiling.
4. **Device & data-retention policy:** maximum offline cache TTL per classification, lost-device procedure, and Tanzania PDPA / mainland-Zanzibar residency review for cached institutional and health data.
5. **Toolchain & CI budget:** Flutter SDK, Tauri toolchain and OS signing identities are `EXTERNAL DEPENDENCY` today (`README.md`, `UNIFIED_APPLICATION_FLUTTER_VERIFICATION_REPORT.md`); no build or certification claim is made until they are provisioned.
6. **Licence sign-off** for `NOASSERTION` candidates if any are ever reconsidered; none are recommended for adoption in this report.

---

## 12. Acceptance criteria (definition of "NOELIA is a functional executable")

NOELIA may be called **online/offline desktop + laptop + phone functional** only when **all** of the following are evidenced:

- [ ] One NOELIA identity and one HIVE authority across all three surfaces (no second orchestrator/gateway/memory).
- [ ] Signed, installable artifacts for Windows, macOS, Linux and Android (iOS if in scope), plus installable PWA.
- [ ] Verified login/MFA and server-side authorization on every surface; no client-side authority.
- [ ] Device registry + revocation + ≤24 h offline authorization live and tested.
- [ ] Encrypted local store, provisional queue, idempotent reconciliation and human-visible conflict resolution live and tested.
- [ ] Service-worker offline shell boots without network and caches zero restricted data.
- [ ] Local inference and local speech verified (`VERIFIED` state, zero-cost `LOCAL_FREE`, Kiswahili measured or explicitly declared unavailable).
- [ ] Health OS, Finance OS, governance, family-office and Foundation boundaries unchanged; `CAP_POSTING` fail-closed; all 11 `PROHIBITED` offline actions denied.
- [ ] Workplace capability families registered behind HIVE with approval/audit; no arbitrary shell/browser/MCP execution.
- [ ] Full test, build, SBOM, licence and security gates green; `describeOfflineCapability()` matches reality.

---

## 13. Evidence index & reproduction

| Claim | How to reproduce / where to look |
|---|---|
| Branch & base | `git branch --show-current` → `arena/43268d22-beyu-os-1-0`; `git rev-parse --short HEAD` → `9bfa941` |
| Counts (109 migrations, 479 tests, 92 noelia modules, 44 tool declarations) | `ls drizzle/*.sql \| wc -l`; `find tests -name "*.test.ts" \| wc -l`; `find src/lib/noelia -name "*.ts" \| wc -l`; `grep -c "name:" src/lib/noelia/default-tools.ts` |
| Canonical identity & HIVE chain | `docs/noelia/NOELIA_CANONICAL_IDENTITY.md`; `src/lib/noelia/cognitive/brain-contracts.ts`; `src/lib/noelia/hive-runtime.ts`; `src/lib/noelia/execution-control.ts` |
| Zero-cost & inference routing | `src/lib/noelia/zero-cost-policy.ts`; `src/lib/noelia/inference-routing.ts`; `src/lib/noelia/model-gateway.ts` |
| Multimodal & voice | `src/lib/noelia/multimodal/gateway.ts`; `src/lib/noelia/voice/session.ts`; `docs/noelia/NOELIA_SPEECH_TECHNOLOGY_COMPARISON.md` |
| Offline policy & honest capability | `src/lib/offline/policy.ts#describeOfflineCapability`; `docs/offline/BEYU_OFFLINE_FIRST_ARCHITECTURE.md`; `docs/offline/BEYU_SYNCHRONIZATION_SECURITY.md`; `tests/offline/offline-policy.test.ts` |
| Surface gaps | `public/manifest.webmanifest`; `mobile/flutter/lib/main.dart`; `docs/architecture/BEYU_TARGET_ARCHITECTURE.md`; `docs/noelia/NOELIA_LOCAL_FIRST_RUNTIME.md` |
| Doctrine | `CONTRIBUTING.md`; `noelia-agent-team/PLAYBOOK.md` v1.5 §§3, 7, 36; `docs/noelia/X10THINK_LICENSE_REGISTER.md` |
| Prior X10THINK context | `NOELIA_X10THINK_FINAL_REPORT.md`; `docs/noelia/X10THINK_GAP_AND_ADAPTER_PLAN.md`; `X10THINK_INSTITUTIONALIZATION_COMPLETION_REPORT.md` |
| Open-source licences / stars / activity | `gh api repos/{owner}/{repo} --jq '[.full_name, (.license.spdx_id // "NOASSERTION"), .stargazers_count, .archived, .pushed_at, (.description // "")] \| @tsv'` — executed 2026-12-29 UTC against all repositories in §6 |

---

## 14. Final architectural verdict

1. **Do not rebuild NOELIA.** Extend the existing canonical core with thin executable shells and a governed device/offline layer; every new path terminates in HIVE.
2. **Pick Tauri 2 + Flutter + Serwist PWA** from verified permissive licences; reject Electron, Capacitor, autonomous browser agents, copyleft and second workflow engines.
3. **Offline must be narrow and honest:** T0 read/reason + T1 provisional capture only; all 11 prohibited actions stay prohibited; local store encrypted with logout-bound keys; remote revocation gap stated openly.
4. **Workplace capability is a HIVE registry problem, not an agent-framework problem:** allowlisted adapters, human approval, audit, and zero local shell/browser escape.
5. **Zero-cost holds:** local `LOCAL_FREE` inference first, deterministic analyst fallback, no paid services, no unverified model weights, no `NOASSERTION` in the mandatory path.
6. **Nothing in this report is a claim of implementation or certification.** Execution begins only after the human gates in §11 are closed and the §9 phases pass their exit evidence.

**ONE NOELIA IDENTITY · ONE HIVE AUTHORITY · ONE GOVERNED INTELLIGENCE ARCHITECTURE · ONE ENCRYPTED DEVICE TRUST LAYER · THREE HONEST EXECUTABLE SURFACES.**
