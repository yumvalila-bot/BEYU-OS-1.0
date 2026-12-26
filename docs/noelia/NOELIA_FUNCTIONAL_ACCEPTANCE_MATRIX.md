# NOELIA Functional Acceptance Matrix — Review Baseline

**Review date:** 2026-12-06
**Baseline SHA:** `3a8972ce805309b1f49fdb9a134933595ecdf6bd`
**Scope:** map the requested NOELIA execution outcomes to the implementation actually present in this repository and to verification possible in this sandbox. This is not a production certification.

## End-to-end acceptance

| Acceptance item | Source-grounded implementation | Verification in this review environment | Status / limitation |
|---|---|---|---|
| Canonical NOELIA identity / HIVE runtime | Identity and runtime contracts in `src/lib/noelia/cognitive/brain-contracts.ts`; HIVE execution boundary in `src/lib/noelia/hive-runtime.ts` | Repository tests cover identity and boundary contracts; typecheck passed | **IMPLEMENTED AND VERIFIED** at contract/unit-test level; not an independent live production certification |
| Eight brain declarations | `src/lib/noelia/cognitive/brain-contracts.ts` | `tests/noelia/cognitive-core.test.ts`, `tests/noelia/eight-brain-scenario.test.ts` | **IMPLEMENTED AND VERIFIED** as governed declarations; they are not eight independent model processes |
| Twelve specialists | `src/lib/noelia/cognitive/workforce.ts` | `tests/noelia/cognitive-workforce.test.ts` passed 14/14; `agent-surface-guard.test.ts` passed 5/5 | **IMPLEMENTED AND VERIFIED** as capability profiles. Not twelve independently executable agents; see `NOELIA_TWELVE_AGENT_WORKFORCE_AUDIT.md` |
| Authenticated NOELIA request | `POST /api/v1/ai/noelia` uses `guarded`, `ai:noelia.query`, validation, rate limit and audit then `askNoelia` | HTTP/DB tests could not run: `DATABASE_URL is required` in this sandbox | **IMPLEMENTED BUT NOT LIVE-VERIFIED** in this review environment |
| Bounded specialist capability execution | `POST /api/v1/ai/noelia/agents/[agentId]/execute` accepts one canonical profile ID, one declared capability and its tool input; it intersects profile/registry/caller reach and dispatches through `NoeliaToolRegistry.invoke` | `tests/noelia/workforce-execution.test.ts` covers profile, capability, authorization, registration and risk-ceiling resolution; live HTTP path was not exercised because database/session context is unavailable | **PARTIALLY IMPLEMENTED** as one governed tool call. No free-form planner, durable task queue, autonomous loop, multi-agent task, local-model call or agent lifecycle is added |
| Council synthesis | `src/lib/noelia/cognitive/council.ts` plan/classification/synthesis preserves dissent and requires human decision | `tests/noelia/cognitive-simulation-council-learning.test.ts` passed 28/28; API suite depends on database | **IMPLEMENTED AND VERIFIED** at deterministic synthesis/unit level; HTTP persistence not live-verified here |
| Ollama adapter | `src/lib/noelia/ollama-provider.ts`, explicit config and model gateway | Adapter tests include HTTP doubles; no Ollama binary/model detected or live request attempted | **IMPLEMENTED BUT NOT LIVE-VERIFIED**; actual inference is **BLOCKED** by absent local runtime/model |
| Deterministic fallback | Existing governed deterministic analyst provider | `provider-contract.test.ts` passed 4/4; pure policy/cognitive tests passed | **IMPLEMENTED AND VERIFIED** by tests; this is not generative inference |
| Zero-cost gate | `src/lib/noelia/zero-cost-policy.ts`, `model-gateway.ts`, migrations/database constraint documented in `NOELIA_ZERO_COST_VERIFICATION.md` | `zero-cost-policy.test.ts` passed 25/25; no paid provider SDK or runtime dependency added | **IMPLEMENTED AND VERIFIED** by pure policy tests/source. Cloud account billing remains **NOT INSPECTED** |
| Memory / retrieval | Governed PostgreSQL services and retrieval modules | Pure memory security tests passed 16/16; DB-backed memory integration could not initialize without `DATABASE_URL` | **PARTIALLY VERIFIED**; tenant-data integration was blocked in this run |
| World Model / knowledge graph | PostgreSQL-native world model and cognitive APIs | Cognitive world model integration tests require DB and did not initialize | **IMPLEMENTED BUT NOT LIVE-VERIFIED** here |
| Command Centre | `/os/noelia/command-centre` server-rendered reads from scoped database/registry sources; task/cognitive interaction calls existing API routes | No live database-backed page/request run in this environment | **IMPLEMENTED BUT NOT LIVE-VERIFIED** here; runtime display is not proven by this review |
| Connectors | Existing repository has GitHub-related project infrastructure and internal APIs; this change installs no connector | No connector call or live external account interaction performed | **NOT LIVE-VERIFIED**; this increment adds no external connector |
| Resource / profiles | Existing Ollama/local-first docs and default no-remote posture | No inference host available; resource telemetry not measured | **BLOCKED** for local inference/resource measurement |

## Commands executed and results

| Command | Result | Interpretation |
|---|---|---|
| Baseline `NODE_OPTIONS="--max-old-space-size=3072" npm run typecheck` before dependency install | Could not start: `tsc: not found` | Dependencies were absent in the checkout; not a TypeScript result |
| `npm ci --ignore-scripts --no-audit --no-fund` | Installed 447 locked packages; two deprecation warnings from existing esbuild-kit packages | No package manifest or lockfile changes; install is not a runtime integration |
| `NODE_OPTIONS="--max-old-space-size=3072" npm run typecheck` | PASS, exit 0 after implementation | Current source typechecks |
| `npm run lint -- --no-warn-ignored` (baseline) and targeted ESLint on changed TS/TSX files | Full lint: 0 errors, 1 existing `<img>` warning in `src/components/noelia-cross-os-visual.tsx`; targeted changed-file lint: PASS | No lint errors; warning is outside the NOELIA change scope |
| `NODE_OPTIONS="--max-old-space-size=3072" npm run build` | PASS; optimized production build compiled and enumerated 173 routes, including the new profile endpoint | Build is compilation evidence only; it does not exercise authenticated API or model inference |
| Focused pure NOELIA suite, including `workforce-execution.test.ts` | 12 files passed; 211 passed, 0 failed | Pure contracts/resolution; no live HTTP or database claim |
| Targeted 18-file NOELIA Vitest invocation (see below; run before adding the bounded endpoint) | 10 files passed, 7 failed, 1 skipped; 188 passed, 30 failed, 38 skipped assertions | Not a product regression verdict: database-dependent suites could not initialize without `DATABASE_URL`; DB-dependent imports also affected Ollama gateway/model-lifecycle/security/approval suites |

Focused pure-suite command (12 files; 211 passed / 0 failed):

```bash
npx vitest run tests/noelia/workforce-execution.test.ts tests/noelia/cognitive-workforce.test.ts tests/noelia/eight-brain-scenario.test.ts tests/noelia/cognitive-core.test.ts tests/noelia/cognitive-simulation-council-learning.test.ts tests/noelia/provider-contract.test.ts tests/noelia/ollama-provider.test.ts tests/noelia/nnif.test.ts tests/noelia/memory-security.test.ts tests/noelia/agent-surface-guard.test.ts tests/noelia/zero-cost-policy.test.ts tests/noelia/security/attack-matrix.test.ts
```

Broader attempted 18-file command (includes database-dependent suites):

```bash
npx vitest run tests/noelia/cognitive-workforce.test.ts tests/noelia/eight-brain-scenario.test.ts tests/noelia/cognitive-core.test.ts tests/noelia/cognitive-integration.test.ts tests/noelia/cognitive-simulation-council-learning.test.ts tests/noelia/provider-contract.test.ts tests/noelia/model-lifecycle.test.ts tests/noelia/ollama-provider.test.ts tests/noelia/ollama-gateway.test.ts tests/noelia/nnif.test.ts tests/noelia/memory-integration.test.ts tests/noelia/memory-security.test.ts tests/noelia/agent-surface-guard.test.ts tests/noelia/adversarial-ai-security.test.ts tests/noelia/workflow-integration.test.ts tests/noelia/human-approval.test.ts tests/noelia/cognitive-http.test.ts tests/noelia/zero-cost-policy.test.ts
```

The 30 test assertion failures and 7 failed suite initializations must not be presented as passing. They occurred with the exact import/setup error `DATABASE_URL is required`; no database URL was supplied and no production database was contacted. The run did not execute live endpoint, RLS or durable workflow tests. The report also does not claim a mock response is live model inference.

## Repository route map observed

Existing route files under `src/app/api/v1/ai/noelia/` include:

- `POST /api/v1/ai/noelia` — guarded governed query (`ai:noelia.query`), Zod strict body, 30/min rate limit and audit configuration.
- `POST /api/v1/ai/noelia/cognitive/council`
- `POST /api/v1/ai/noelia/cognitive/decision-memory`
- `POST /api/v1/ai/noelia/cognitive/knowledge-graph`
- `POST /api/v1/ai/noelia/cognitive/simulation`
- `POST /api/v1/ai/noelia/cognitive/world-model`
- `POST /api/v1/ai/noelia/agents/[agentId]/execute` — bounded single-capability execution via the declared HIVE workforce profile; not an autonomous agent run.
- Existing `actions`, `analyze`, `brief`, `compliance`, `control`, `phase5`, `schedules` and `workflows` route groups.

The bounded profile route `/api/v1/ai/noelia/agents/[agentId]/execute` was added in this PR. No generic `/tasks`, `/hive/execute`, `/brains/[brainId]/execute` or `/models/health` route was present in the inspected namespace. Existing route conventions should be extended only when the backed service and authorization contract exist; no placeholder endpoints are added.

## Required follow-up to claim full functional activation

1. Decide through architecture review whether the bounded single-capability endpoint should grow into durable task planning/lifecycle or remain a thin registry adapter. The current profiles are deliberately not independent autonomous agents; changing that semantic boundary requires an explicit design/security review.
2. Provision an isolated test PostgreSQL database and run the actual DB-backed route, memory, approval, workflow, RLS and telemetry tests twice where durable fixtures require it.
3. Run Ollama on an approved host with a specifically reviewed model and demonstrate a real inference request, model identity, health transition and zero-cost evidence; otherwise retain **BLOCKED**.
4. Exercise the existing API and Command Centre via authenticated HTTP/browser in a configured environment. A successful TypeScript build or unit test alone does not prove end-to-end execution.
5. Establish explicit accepted resource limits for lightweight/standard/extended deployment; the present review did not measure or configure those modes.
