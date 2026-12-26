# NOELIA × Official Ollama Cloud API — implementation and safety assessment

**Assessment date:** 2026-12-06 UTC  
**Disposition:** **PARTIALLY IMPLEMENTED / NOT READY FOR LIVE INFERENCE**  
**Provider identity:** `PROV_OLLAMA_CLOUD` / `Ollama Cloud`; existing adapter remains `BeyuOllamaProvider`.  
**Cost ceiling:** USD $0.00.  
**Production:** not approved; no production environment changes, deployment, database mutation, or live request.

This is an additive, default-disabled foundation behind the canonical HIVE model gateway, not a new NOELIA identity, provider registry, orchestrator, or gateway. The inherited cloud quota-ledger fail-closed policy is preserved. The code now recognizes the official API contract and server-side `OLLAMA_API_KEY`, but live cloud inference is intentionally blocked in both the adapter and gateway. This is required because Ollama's official pricing describes token-metered usage; the owner-specific billing/account state was not inspected and no zero-spend allowance has been verified.

## 1. Existing architecture inventory (inspection before changes)

| Concern | Canonical source | Finding/reuse |
|---|---|---|
| NOELIA identity | `src/lib/noelia/canonical-identity.ts`, `src/lib/noelia/hive-runtime.ts` | One governed NOELIA identity. No identity changes. |
| HIVE runtime / authorization | `src/lib/noelia/hive-runtime.ts`, `src/lib/noelia/governance.ts`, `src/lib/noelia/execution-control.ts` | Transaction-scoped tenant context, authorization and policy boundaries remain canonical. |
| Workforce | `src/lib/noelia/cognitive/workforce.ts` | Exactly twelve declared capability profiles, not twelve independent workers; no per-profile model assignments. No profile edits for this Cloud work. |
| Inference gateway | `src/lib/noelia/model-gateway.ts` | Reused. Requires routed, active/approved registry model/provider; fail-closed cloud cost and quota checks precede provider execution. |
| Provider interface | `src/lib/noelia/model-provider.ts` | Reused `AIModelProvider`, normalized request/response, health, status and usage contracts. |
| Existing Ollama adapter | `src/lib/noelia/ollama-config.ts`, `src/lib/noelia/ollama-provider.ts` | Existing local/self-hosted adapter reused and extended for the official hosted API. It remains server-side. |
| Existing other cloud adapters | `src/lib/noelia/cloud-provider-adapters.ts` | Gemini/Groq/OpenRouter adapters preserved; Ollama is not inserted into their adapter factory. |
| Cost control | `src/lib/noelia/zero-cost-policy.ts`, `src/lib/noelia/model-gateway.ts` | Existing unknown-cost denial and `CLOUD_QUOTA_LEDGER_UNAVAILABLE` hard stop preserved. Ollama has no free-cost evidence allowlist. |
| Data classification / output | `src/lib/noelia/runtime.ts`, `src/lib/noelia/governance.ts`, Ollama adapter | Cloud configuration is PUBLIC-only; output remains untrusted. No model tool/action authority. |
| Audit/observability | `src/lib/noelia/observability.ts`, `src/lib/noelia/model-gateway.ts` | Existing request/routing IDs and normalized metadata are reused; prompts, credentials and raw upstream errors are not added to logs. |
| Vercel | `next.config.ts`, `.github/workflows/ci.yml`, `.env.example` | Server-side environment pattern; no project environment read or mutation was performed. No client key exposure added. |
| GitHub Actions | `.github/workflows/ci.yml` and other workflow files | No existing Ollama key injection or live-test job found. No secret-bearing job was added because inference is not cost-authorized. |

### Registry and HIVE route

`PROV_OLLAMA_CLOUD` is a runtime identity only. No `noelia_providers` or `model_registry` row, model assignment, approval, evaluation, or activation is created. The existing registry remains the only routing authority. The seed/default path has only the deterministic analyst, so this change alone does not route any HIVE request to Ollama.

## 2. Official API evidence and selected protocol

Official documentation was reviewed before selecting the native Ollama API:

- [API introduction](https://docs.ollama.com/api/introduction) documents the direct Cloud base URL `https://ollama.com/api` and native chat example.
- [Cloud API key guide](https://docs.ollama.com/cloud/api) specifies an API key in `Authorization: Bearer ...` and says to keep keys out of browser code and source control.
- [Native chat API](https://docs.ollama.com/api/chat) documents `POST /api/chat`, messages, `stream`, options, `message.content`, `done`, `prompt_eval_count`, and `eval_count`.
- [Cloud models](https://docs.ollama.com/cloud/models) documents listing direct-cloud model names using `GET https://ollama.com/api/tags` and using the returned name.
- [Usage](https://docs.ollama.com/cloud/usage), [usage API](https://docs.ollama.com/api/cloud-usage), and [balance API](https://docs.ollama.com/api/balance) document account usage/cost and remaining included/purchased balances.
- [Pricing](https://ollama.com/pricing) currently describes pay-as-you-go token charges and paid subscription plans/credits. The $0/month pay-as-you-go tier is not zero-cost inference; models have token prices. Pro/Max/Team include paid plan costs. Example listed model rates include gemma4 input $0.14 and output $0.40 per million tokens, and gpt-oss:20b input $0.07 and output $0.30 per million tokens. These are examples, not a complete or durable pricing snapshot.

Selected wire shape for any future authorized use is the documented native `POST https://ollama.com/api/chat` with bearer auth and `stream: false`; the existing parser recognizes token counts if present. Native streaming exists upstream but this HIVE adapter does not expose streaming. No tool calling, structured output, multimodal feature, context limit, or specific model capability is claimed as integrated. A model name returned by discovery is not proof of cost eligibility or capability compatibility.

## 3. Implementation and fail-closed behavior

- Reuses `BeyuOllamaProvider` and the existing normalized adapter interface; local/self-hosted Ollama remains distinct as `PROV_OLLAMA_LOCAL`.
- The official cloud host is exact `ollama.com`; Cloud URL must be `https://ollama.com`, HTTPS redirects are rejected by the default fetch client, and there is no HTTP downgrade.
- Cloud configuration requires `NOELIA_MODEL_PROVIDER=OLLAMA`, exact allowlisting, `NOELIA_CLOUD_ENABLED=true`, `NOELIA_OLLAMA_CLOUD_OPT_IN=1`, an explicit model, and server-side `OLLAMA_API_KEY`. Default provider mounting stays off.
- Cloud classification ceiling is `PUBLIC`; an explicitly broader ceiling invalidates configuration. Higher-classification requests are rejected before prompt composition/transmission. There is no redaction-then-send path.
- Cloud retry count is one (no retry); timeout defaults to 20 seconds and is capped at 30 seconds. No fallback, automatic model substitution, or paid upgrade exists.
- `run()` returns `OLLAMA_CLOUD_COST_UNKNOWN` before prompt construction or HTTP. `verifyInference()` returns `BLOCKED` before model discovery or generation. The gateway independently applies zero-cost policy and the existing durable-ledger fail-closed result. Thus a configured key is not permission to call.
- `health()` also refuses Cloud endpoint checks before model discovery; it returns a non-reachable/unverified status and makes zero requests. There is no Cloud API call path active in this increment, including `/api/tags` discovery. No live request was made.
- `OLLAMA_API_KEY` is only read in the server-side request-header helper, which no Cloud code path can reach while these gates are in force; it is never placed on config/status/response objects or sent to local/self-hosted endpoints. The legacy `NOELIA_OLLAMA_API_KEY` is not accepted as the official cloud key.

## 4. Credentials, Vercel, and CI

### Credential handling

The documented variable is `OLLAMA_API_KEY`; missing key makes cloud configuration invalid. No key value was requested, printed, read from Vercel, queried from GitHub, stored, or included in tests. Tests use a synthetic fake value injected into mock environments only. No secret is in `.env.example`.

### Vercel

The code is server-side and has no `NEXT_PUBLIC_OLLAMA_API_KEY` access. Vercel Development/Preview secret existence and target scope were **not verified**; no Vercel environment-variable listing/value retrieval or deployment was performed. Production remains explicitly unapproved. A secret being configured would not override the code's cost block.

### GitHub Actions

Repository workflow inspection found no `OLLAMA_API_KEY` reference or live Ollama job. No secret was retrieved or injected, and no workflow has been widened. A live secret-bearing job was unnecessary and unsafe under unknown cost. Existing CI tests use mocks only; there is no untrusted-fork secret path introduced.

## 5. Twelve-profile compatibility matrix

The source roster is twelve capability profiles (`HIVE_WORKFORCE_PROFILES`), not twelve autonomous agents. The repository has no per-profile model binding. All twelve remain ineligible for cloud execution in this increment because all cloud inference is cost-blocked and task/model capability is not approved. No profile, capability, permission, or assignment changed.

| Existing profile | Declared capability area (summary) | Existing per-profile model | Ollama Cloud route result / reason |
|---|---|---|---|
| `FINANCIAL_ANALYST` | Finance position/reconciliation, analytics | None | DENY — external inference blocked under $0; financial source data is prohibited. |
| `RISK_ANALYST` | Risk register and analysis | None | DENY — cost unknown/metered; no external risk-data approval. |
| `COMPLIANCE_OFFICER` | Compliance obligations/analysis | None | DENY — cost gate; restricted legal/compliance context not eligible. |
| `GOVERNANCE_ANALYST` | Resolutions, strategic objectives, legal knowledge | None | DENY — cost gate; governance/legal data not eligible. |
| `KNOWLEDGE_LIBRARIAN` | Knowledge RAG, legal/tax knowledge | None | DENY — cost gate; institutional documents cannot be sent. |
| `OPERATIONS_COORDINATOR` | Operations status, personal context | None | DENY — cost gate; personal/tenant context prohibited. |
| `STRATEGIC_PLANNER` | Objectives, scenarios, risk, capital pipeline | None | DENY — cost gate; financial and governance inputs prohibited. |
| `INSTITUTIONAL_HISTORIAN` | Decision memory, knowledge graph, world model | None | DENY — cost gate; institutional memory not eligible for external processing. |
| `TREASURY_OBSERVER` | Cash, maturity, treasury and FX views | None | DENY — cost gate; financial/transaction data prohibited. |
| `WORKFORCE_ANALYST` | Workforce/employee aggregates and turnover | None | DENY — cost gate; employee data is prohibited. |
| `SECTOR_SPECIALIST` | Cross-OS, analytics, agriculture export analytics | None | DENY — cost gate; cross-entity/tenant data is prohibited. |
| `EVIDENCE_AUDITOR` | Evaluation status, decision memory, knowledge graph | None | DENY — cost gate; evidence/institutional data is prohibited. |

Compatibility is **not established** for any individual model/task. Native chat text is the only implemented protocol shape; no context window or individual model feature was verified. No agent is automatically routed to Ollama, and existing providers remain unchanged.

## 6. Cost governance

**Current decision: DENY all live cloud inference.** Official pricing makes clear that $0/month pay-as-you-go does not mean $0/token; the documented service prices usage by model and token. Paid subscriptions, included usage credits, purchased balances, and changes to pricing do not satisfy this project's absolute zero-spend rule. The owner's account plan, billing status, payment settings, included allowance, balance, and usage were not inspected. The key was not used to call `/api/balance` or `/api/usage`.

No Ollama free-cost evidence is accepted by the hosted-free evidence validator; unknown pricing is denied. The adapter-level hard block and canonical gateway's lack of durable atomic quota reservation are independent safeguards. Usage token fields can be normalized from an API response, but cost metadata/account budget ledger are not implemented. No paid fallback, paid upgrade, model substitution, or uncontrolled retry is possible through this integration.

## 7. Security and privacy

- Key is environment-only, server-side, and does not enter browser code, logs, output metadata, database records, test output, or CI artifacts.
- Host allowlisting is exact, URL must be HTTPS, and redirects are rejected. Local Ollama and `OLLAMA_API_KEY` cannot be combined; self-hosted endpoints use separate legacy configuration.
- External data ceiling is PUBLIC only. Restricted classification is denied locally before prompt composition. While Cloud inference remains hard-blocked, no prompt—synthetic or otherwise—is sent.
- No credential, employee, health, financial, transaction, legal, family-office, tenant, or restricted institutional data is approved for Ollama Cloud. There is no redaction-and-transmit behavior.
- Existing RBAC/ABAC, tenant/entity/country boundaries, tool registry, audit path and output governance remain in HIVE. The provider cannot invoke privileged actions; output remains untrusted and cannot authorize consequential actions.
- Default fetch rejects redirects. Timeout and response size are bounded by the adapter; cloud retries are disabled. Native streaming and cancellation propagation beyond timeout are not implemented.
- No Vercel configuration, environment secret, GitHub secret, production setting, database, or deployment was changed.

## 8. Local inference roadmap

The existing local Ollama adapter and `PROV_OLLAMA_LOCAL` path remain distinct and optional. Local Ollama uses its own local endpoint semantics and no Cloud credential. Future llama.cpp support would be a separate provider/runtime behind the same canonical contract, with its own model/hardware and capability validation; none is implemented here. Do not assume a Samsung Galaxy A21s or other device can run a given model without profiling memory, thermal, latency, and model requirements.

## 9. Test and verification evidence

All Ollama integration tests here are **mocked** or local loopback. There is no live Ollama Cloud inference. Tests assert that Cloud inference is blocked before the injected HTTP client receives a call, even with a synthetic test key.

| Command | Result | Type / evidence |
|---|---|---|
| `npx vitest run tests/noelia/ollama-cloud-guardrails.test.ts tests/noelia/ollama-provider.test.ts tests/noelia/ollama-http-integration.test.ts tests/noelia/cloud-provider-adapters.test.ts tests/noelia/cognitive-workforce.test.ts tests/noelia/agent-surface-guard.test.ts tests/noelia/workforce-execution.test.ts` | PASS — 7 files, 88 tests | Mocked provider/config/HIVE tests plus local loopback HTTP server; 15 Cloud guardrail cases prove default-off, exact HTTPS host, official env name, endpoint-health/inference/verification no-egress blocks, PUBLIC ceiling, no retries, redirect rejection for the underlying client, and unchanged twelve-profile registry. No external requests. |
| `NODE_OPTIONS='--max-old-space-size=3072' npm run typecheck -- --pretty false` | PASS | Static TypeScript check. |
| `NODE_OPTIONS='--max-old-space-size=3072' npm run build` | PASS | Production build compile/Next route generation; 173 routes. Generated Health SPA file was restored after build and is not part of this change. No deployment. |
| `npx eslint src/lib/noelia/ollama-config.ts src/lib/noelia/ollama-provider.ts src/lib/noelia/model-gateway.ts tests/noelia/ollama-cloud-guardrails.test.ts tests/noelia/ollama-http-integration.test.ts` | PASS | Targeted ESLint. |
| `npm audit --omit=dev --audit-level=high` | PASS — 0 production findings | Production dependency audit. `npm ci --ignore-scripts` separately reported 16 full-tree vulnerabilities (13 moderate, 2 high, 1 critical); this work did not run `npm audit fix` or change dependencies. |
| `npm run scan:secrets` | PASS after metadata rename | Those three values were environment-variable names, not credential values. Renamed the metadata property to `apiKeyEnv` so the source says what it represents; the scanner remains unchanged. Added regression tests proving `apiKeyEnv: "NOELIA_GEMINI_API_KEY"` passes while a literal `apiKey` value still fails without disclosure. Current run: clean across 3,134 tracked files. |
| Workflow/client key check (`rg` for `OLLAMA_API_KEY` in `.github/workflows`; `rg` for `NEXT_PUBLIC_OLLAMA_API_KEY` in `src`) | PASS — no matches | No Ollama key in Actions workflows or browser-prefixed environment reference. |
| `git diff --check` | PASS | Whitespace/conflict-marker check. |

The focused twelve-profile roster regression is structural. It verifies identities/capability profiles; it does not invoke each profile against a model. No database-backed gateway suite, Vercel preview, secret-value inspection, endpoint connectivity, Cloud model discovery, account balance/usage query, or live Ollama inference was run.

## 10. Blockers and reconsideration criteria

1. Official Cloud pricing is token-metered; no owner-approved $0.00 service guarantee or eligible model allowance is verified.
2. No durable atomic quota-reservation/accounting ledger exists for serverless/concurrent inference.
3. No official model selection, model-specific capability/context evaluation, or approved registry row/provider activation exists.
4. No privacy agreement or data-processing/retention/residency review is recorded here; no Vercel environment scope has been checked.
5. No live service connectivity, Cloud model discovery, account balance, usage, or inference has been tested; no deployment/Preview has been made.
6. Streaming, cancellation propagation, tool calling, structured output and multimodal support remain unsupported/unverified.

Reconsider only through a future reviewed change that establishes a hard zero-spend plan and non-overrun guard, implements durable atomic reservations and cost accounting, approves an exact model and privacy policy, records the provider/model through canonical governance, restricts/validates content, then runs synthetic-only approved Preview tests. Any live inference needs separate cost approval; none is implied by this report.
