# BEYU EXISTING CAPABILITY INVENTORY

**Base commit:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66`
**Branch:** `arena/27eca6bc-beyu-os-1-0` · **PR:** #161
**Rule:** only capabilities **inspected in source** are listed with a status. Anything
not inspected is `UNAVAILABLE`, not assumed.

Status: `VERIFIED` · `IMPLEMENTED` (code + tests, not runtime-verified here) ·
`PARTIAL` · `BLOCKED` · `NOT TESTED` · `DEFERRED`.

| ID | Capability | Owner (authoritative) | Path | Status | Tests | Notes / limits |
|---|---|---|---|---|---|---|
| C-01 | Constitutional control plane (authority, policy, tenant scope) | BEYU OS | `src/lib/authz*`, `src/lib/tenant-scope*`, `drizzle/**` | IMPLEMENTED | `tests/authorization`, `tests/tenant-isolation` | RLS enforced at DB; runtime role NOSUPERUSER/NOBYPASSRLS |
| C-02 | Audit + event ledger | BEYU OS | `src/lib/audit.ts` | IMPLEMENTED | multiple suites | canonical writer; hash chain |
| C-03 | Identity, sessions, MFA | BEYU OS | `src/lib/admin`, `src/lib/bootstrap` | IMPLEMENTED | `tests/admin`, `tests/identity` | no federated SSO; no competing user master |
| C-04 | Sector domain services (Finance, Health, Agriculture, Ujenzi, Foundation, Family Office) | each sector | `src/lib/{finance,health,agriculture,ujenzi,foundation,family}` | IMPLEMENTED | per-sector suites | CAP_POSTING fail-closed |
| C-05 | Cross-domain interoperability envelope | BEYU OS | `src/lib/interoperability/{contract,connectivity,continuity,domains}.ts` | IMPLEMENTED | `tests/architecture`, `tests/system` | **this is the integration contract** — no second one was created |
| C-06 | NOELIA identity + eight brains | BEYU OS (governed intelligence) | `src/lib/noelia/cognitive/brain-contracts.ts` | IMPLEMENTED | `tests/noelia/cognitive-core` | one identity; no new brain added |
| C-07 | HIVE orchestration + tool registry | BEYU OS | `src/lib/noelia/hive-runtime.ts`, `tool-registry.ts`, `default-tools.ts` | IMPLEMENTED | `tests/noelia/cognitive-registry` | single dispatch point; no tool added this cycle |
| C-08 | Model gateway + providers (incl. Ollama adapter) | BEYU OS | `src/lib/noelia/model-gateway.ts`, `model-provider.ts`, `ollama-provider.ts` | IMPLEMENTED | gateway suites | **live inference NOT TESTED** here |
| C-09 | Zero-cost policy | BEYU OS | `src/lib/noelia/zero-cost-policy.ts` | IMPLEMENTED | zero-cost suites | `UNKNOWN` blocked; no paid fallback |
| C-10 | Governed memory (institutional, enterprise, personal) | BEYU OS | `src/lib/noelia/{memory,enterprise-memory,personalization,context-resolver}.ts` | IMPLEMENTED | `tests/noelia/memory-*` | personal/enterprise separation tested |
| C-11 | Hybrid knowledge retrieval (LEXICAL/FUZZY/VECTOR) | BEYU OS | `src/lib/noelia/knowledge-retrieval.ts`, `retrieval-core.ts` | IMPLEMENTED | `tests/noelia/knowledge-retrieval` | lexical vector space only; pgvector absent |
| C-12 | Embedding-space boundary | BEYU OS | `src/lib/noelia/embedding-spaces.ts` | **IMPLEMENTED this branch** | `tests/noelia/embedding-spaces`, R7 | prevents cross-model comparison |
| C-13 | Retrieval quality measurement | BEYU OS | `src/lib/noelia/retrieval-bench.ts` + `npm run eval:retrieval` | **IMPLEMENTED this branch** | `tests/noelia/retrieval-bench` | approximation of SQL channels; not production ranking |
| C-14 | Deterministic forecasting + backtesting | BEYU OS (analytical) | `src/lib/noelia/analytics/forecasting.ts` | **IMPLEMENTED this branch** | `tests/noelia/forecasting` | advisory; not wired to registry |
| C-15 | World model / knowledge graph / decision memory / council / scenario / learning | BEYU OS | `src/lib/noelia/cognitive/*` | IMPLEMENTED | `tests/noelia/cognitive-*` | temporal relationships partial |
| C-16 | Document registry + knowledge sources | BEYU OS | `src/db/schema`, `src/lib/noelia/memory.ts` | IMPLEMENTED | retrieval/memory suites | no PDF/OCR extraction |
| C-17 | Agriculture offline sync envelope | Agriculture OS | `src/lib/agriculture/index.ts#acceptSyncEnvelope`, `src/app/api/v1/agriculture/sync/route.ts` | IMPLEMENTED | `tests/agriculture/os.test.ts` | one operation; idempotent replay, 7-day staleness, clock skew, audit |
| C-18 | Offline action policy (which actions may originate offline) | BEYU OS | `src/lib/offline/policy.ts` | **IMPLEMENTED this branch** | `tests/offline` | policy only; does not make clients offline-capable |
| C-19 | PWA manifest | BEYU OS | `public/manifest.webmanifest` | PARTIAL | none | manifest only — **no service worker, no offline shell, no IndexedDB** |
| C-20 | Mobile client (Flutter) | BEYU OS | `mobile/` | PARTIAL | not run here | not built/tested in this sandbox |
| C-21 | Public website + brand assets | BEYU OS | `src/app/**`, `public/brand/**` | IMPLEMENTED | homepage/SEO suites | brand palette enforced by `brand:check` |
| C-22 | SEO validation scripts | BEYU OS | `scripts/seo/*` | IMPLEMENTED | `tests/seo` | no third-party SEO data provider |
| C-23 | Release governance (PVG, rollback, canary) | BEYU OS | `src/lib/release/*` | IMPLEMENTED | `tests/release` | not exercised this cycle |
| C-24 | Observability helpers | BEYU OS | `src/lib/noelia/observability.ts`, `src/lib/observability*` | PARTIAL | source only | no external telemetry export |
| C-25 | Voice / multimodal (prior X10THINK cycle) | BEYU OS | `src/lib/noelia/voice/*`, `multimodal/*` | IMPLEMENTED (prior) | prior suites | engines not installed; live `NOT TESTED` |
| C-26 | Creative media / GPU generation | — | — | **MISSING** | — | no ComfyUI/Wan; DEFERRED |
| C-27 | Project management (work packages, Gantt) | Ujenzi OS partial | `src/lib/ujenzi/*` | PARTIAL | ujenzi suites | no OpenProject; DEFERRED |
| C-28 | Communications / scheduling | — | — | **MISSING** | — | no Chatwoot/Cal; DEFERRED |
| C-29 | Offline device registry / local encryption | — | — | **MISSING** | — | required before any device-side offline queue |
| C-30 | PowerSync / SQLite synchronization | — | — | **MISSING** | — | DEFERRED with conditions (see offline architecture) |

## Duplication risks recorded

1. **Two embedding models coexist** (`beyu-local-lexical-v1` 256-dim,
   `beyu-local-semantic-v1` 64-dim). The new boundary module makes coexistence safe;
   a future retrieval switch requires re-indexing, never mixing.
2. **Retrieval scoring exists twice by design** (SQL channels; benchmark
   approximation). The approximation is confined and disclosed; do not "fix" this by
   merging them.
3. **Forecasting must not grow a second home.** `analytics-service.ts` (post-hoc
   metrics) and `family/office/capital-wealth/*` (recorded figures) must consume
   `analytics/forecasting.ts`, not reimplement trend maths.
4. **Offline policy vs domain transports.** Agriculture OS owns its transport
   semantics; the policy owns the action class. Do not duplicate either inside the
   other (a test asserts the separation).
