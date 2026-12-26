# OllamaFreeAPI experimental provider assessment

**Assessment date:** 2026-12-06 (UTC)
**Disposition:** **REJECTED FOR INTEGRATION / DOCUMENTED CANDIDATE ONLY**
**Required identity if ever reconsidered:** `provider_id: ollamafreeapi`; `trust_level: untrusted_community_inference`; `environment: experimental`; `default_enabled: false`; `production_enabled: false`.
**Current implementation:** no OllamaFreeAPI adapter, dependency, endpoint, provider-registry row, key, or live probe was added. Existing Gemini, Groq and OpenRouter plans and all twelve HIVE profile identities are unchanged. HIVE's existing cloud gateway remains blocked before network transmission pending the durable quota ledger described in [NOELIA_CLOUD_INFERENCE.md](./NOELIA_CLOUD_INFERENCE.md).

## Executive decision

The integration gates fail. The strongest observed blocker is the upstream catalog: every bundled community inference node is a cleartext `http://` IP endpoint on port 11434. The client passes these values directly to `ollama.Client(host=...)`; neither the package nor its model data establishes HTTPS or an authenticated provider-controlled TLS endpoint. The source also retries requests across community nodes. A prompt can therefore cross several unknown operators in plaintext. No node was contacted and no TLS check was attempted; doing so would not make the observed HTTP endpoints safe.

Additional blockers: the project does not publish a verifiable license file/license expression; the PyPI dependency is unpinned (`ollama>=0.1.0`); the packaged catalog is a stale snapshot rather than runtime discovery; GitHub release integrity has no signed release/tag; the PyPI artifact has no signature/provenance; and free/availability claims cannot establish BEYU's $0.00 guarantee. Security, compatibility and human-approval gates therefore do not pass. **Do not install, configure, register as active, or send even synthetic requests to this provider.**

## 1. Source, package version and release integrity

Inspection used the GitHub repository API and read-only clones of the release tag and current branch. No upstream content was executed.

| Evidence | Observed |
|---|---|
| GitHub repository | `mfoud444/ollamafreeapi`; public; Python; default branch `main` |
| Current GitHub `main` | commit `768b5b8c9acfe641032659daaf007ed3b7532f47` (2026-10-06) |
| Latest published/tagged package | `0.1.4`; tag `v0.1.4` points directly to commit `c857d755905005a161f3395990f44e3ebcda9e5b` (2026-03-24) |
| GitHub releases | none returned by the releases API |
| Tag/commit signature | tag is a lightweight ref to a commit (not an annotated signed tag); GitHub commit verification reports `verified: false`, reason `unsigned` |
| Version drift | current `main` still says `0.1.4` but its `client.py` differs from the `v0.1.4` package source. Do not treat mutable `main` as the published artifact or as a new version. |
| PyPI metadata | version `0.1.4`, not yanked; `license`, `license_expression`, and `license_files` are null; both wheel and sdist report `has_sig: false` |
| PyPI sdist integrity check | downloaded only for review; its SHA-256 matched the PyPI JSON digest `f2aeaecafa0ef77509995468b161d17031f75cd34950eb9aafaa1bdfa6e4e3ed`; the packaged `client.py` matches the `v0.1.4` Git tag. This verifies byte integrity against PyPI metadata, **not maintainer identity/provenance**. No package was installed. |

### License and dependency report

- GitHub reports no license (`license: null`). The inspected source tree and PyPI sdist contain no `LICENSE` file. README badge/text and the `License :: OSI Approved :: MIT License` classifier are claims only; PyPI's SPDX-style license fields are unset. The actual grant and its scope cannot be verified. Legal/license gate: **FAIL / unresolved**.
- `pyproject.toml` and `setup.py` declare `ollama>=0.1.0` with no upper bound or lock; the build-system requirements (`setuptools>=42`, `wheel`) are unpinned. Installing would resolve a moving dependency graph. No dependency was installed and no transitive audit was performed.
- Current repository-root `server.py` imports FastAPI, Pydantic and Uvicorn, but these are not declared by the package's dependency metadata. That server file is not in the published sdist. It defaults to `127.0.0.1:8000`; it is not evidence of a stable, secured, hosted public API. Do not expose/deploy it as an integration shortcut.
- No runtime dependency, model or package from this project was added to BEYU OS.

## 2. Architecture, model catalogue and node selection

The versioned package is a thin Python client for the Ollama HTTP API, not a BEYU-compatible trust boundary or an inference service that can be pinned to one stable institutional endpoint.

- In `v0.1.4`, `OllamaFreeAPI.__init__()` loads packaged JSON files. `list_models()` reads those local files; it does **not** query the nodes dynamically. `get_model_servers()` returns the node URLs embedded in the same entries.
- The inspected v0.1.4 package JSON contains 10 distinct model identifiers across `gemma`, `llama` and `qwen`, and five unique node URLs. The repository's `etc/valid_models.txt` lists six URLs (one is absent from the packaged model entries); README claims 16 active models and six nodes. These counts are not runtime availability evidence.
- Catalog metadata contains no context-window/context-limit field. The only performance test timestamps in the packaged JSON are from 2025-04-19. The current-main catalog has the same five HTTP nodes and ten model IDs.
- `v0.1.4` shuffles candidate nodes and retries a failed request against the others; with no explicit model it also chooses a random model. Current untagged `main` adds a 30-second per-call timeout and sorts nodes using bundled `tokens_per_second`, but those measurements are stale. It still uses the static JSON catalog and retries other servers on exceptions. Its `_health_check()` is not a live-registry authority and is not called by normal `chat()` selection.
- The source maintainer scripts discover nodes with `/api/tags`, but they default missing schemes to HTTP, use `urllib.request.urlopen`, store raw URLs, and reference hard-coded Windows paths. These scripts were not run. No live model discovery or node-availability result was obtained.
- The unbundled repository `server.py`'s non-stream usage response reports zero prompt tokens and estimates completion tokens with whitespace splitting; that is not provider usage metering and cannot satisfy BEYU quota accounting.
- The only supported request shape visible in the client is Ollama `generate` with a prompt/options body; the client streams by setting `stream=True`. No tested, stable BEYU contract, trustworthy context limit, or safe node-change protocol is available. The experimental integration cannot rely on the README's “verified endpoints” label.

## 3. Endpoint and TLS verification

| Gate | Result |
|---|---|
| Endpoint inventory | Static source inspection found five unique packaged `ip_port` values; every one uses `http://<public-IP>:11434`. |
| HTTPS mandatory | **FAIL.** No bundled model node is HTTPS. |
| HTTP rejection | **FAIL upstream.** Both the model data and `etc/check_models.py` explicitly use/construct HTTP. The BEYU integration was not implemented, so BEYU made no request. |
| TLS certificate verification | **NOT VERIFIED / BLOCKED.** There is no HTTPS endpoint to test. No community endpoint was contacted. |
| Redirect-to-HTTP rejection | **NOT VERIFIED / BLOCKED.** The dependency is an unpinned `ollama` client and the transport's redirect behavior was not relied on; endpoint transport is already plaintext. |
| Certificate trust / hostname binding | **NOT VERIFIED.** Raw IP/HTTP entries have no TLS identity to validate. |
| Node ownership / operator identity | **UNVERIFIED.** A catalog record provides no independently authenticated operator or control over node changes. |

Per the request, no HTTP endpoint, health probe, or synthetic inference was sent. There is no approved HTTPS endpoint to test. TLS/redirect requirements cannot be satisfied by a wrapper that only sees the HTTP URL after package node selection; rewriting a URL, adding a proxy, patching the upstream project, or disabling controls would not establish trust and was not attempted.

## 4. Classification, privacy and isolation

- **Classification result:** no OllamaFreeAPI prompt was built or sent; privacy data tests against real endpoints: **not run**. The accepted cloud-data policy remains `PUBLIC` only for the other adapters, while all community-node use remains blocked. For this candidate, the user's exclusions are stricter than merely setting a normal HIVE class: no internal/confidential, personal/employee, health, financial, legal/compliance/governance, family-office/trust, credential, tenant/customer, source-code, or architecture data may be sent.
- A future pre-prompt policy must reject prohibited inputs locally; do not redact, summarize, or transform prohibited content for transmission. Synthetic prompts are the only acceptable future live probe data after the HTTPS, package, quota, privacy and human gates pass.
- The upstream package has no HIVE access controls. `OllamaFreeAPI` is a client that submits prompts directly to whichever community node it selects. The root proxy's OpenAI-compatible route also has no shown authentication control, and its `messages` handling forwards only the last user message. None of this provides HIVE permissions, tenant isolation, source classification, audit, or approval.
- No upstream provider receives direct BEYU database/tool access in the existing HIVE model. But adding an adapter alone cannot prove a sandbox: prompt egress itself is the sensitive capability. Since the node transport is HTTP and its operator is unverified, provider isolation gate: **FAIL**. If ever reconsidered, keep it as untrusted external text, with no tools/actions/approvals and a separate explicit route gate; outputs must remain subject to normal HIVE validation.

## 5. Cost, retry and fallback evidence

- The upstream README advertises no API key and “free forever” access. That is an upstream claim, not proof of account billing state, no-usage limits, no service changes, availability, or a $0.00 ceiling. Exact current terms and any billing relationship are **not verified**.
- No provider call, quota query, subscription, account configuration, payment setting, trial credit or spend was made/used. Package installation was not attempted. BEYU did not spend money on this assessment.
- The client automatically retries other nodes on exceptions (v0.1.4 random node order; current `main` performance-sorted order). This can resend a prompt to additional third parties and provides no BEYU-level request quota or cost reservation. The repository also does not document or enforce paid-service transitions at each node.
- There is no paid fallback added. The candidate remains denied for unknown pricing/quota, and the existing HIVE gateway continues to block all cloud inference while its durable quota ledger is absent. Never interpret “no key required” as a free-use guarantee.

## 6. Mocked versus live verification and test evidence

- **Upstream:** no upstream tests or installer were run; no dependency installation, endpoint probe, model discovery request, TLS handshake, or live inference occurred.
- **Artifact:** PyPI JSON metadata and the source distribution were inspected; the sdist hash matched the published digest and its `client.py` matched tag `v0.1.4`. This is artifact-integrity evidence only, not a signed/provenance-certified release.
- **BEYU focused CI-compatible selection (2026-12-06):** `npx vitest run tests/noelia/cloud-provider-adapters.test.ts tests/noelia/cognitive-workforce.test.ts tests/noelia/agent-surface-guard.test.ts tests/noelia/workforce-execution.test.ts` — **35 / 35 / 0 / 0 / 0** (total / passed / failed / skipped / todo). Breakdown: three-provider/mock adapter contract and candidate-absence test 10; twelve-profile roster 14; surface guard 5; bounded workforce resolver 6. These tests preserve the existing profile identities but do not execute OllamaFreeAPI or call a community node.
- `NODE_OPTIONS='--max-old-space-size=3072' npm run typecheck -- --pretty false` — PASS. Targeted ESLint on `tests/noelia/cloud-provider-adapters.test.ts` — PASS. `git diff --check` — PASS.
- **Live tests:** 0. **Mock-only provider HTTP tests:** they exercise only the existing three adapters; they are not OllamaFreeAPI tests and do not constitute live inference evidence.

## 7. Twelve-profile impact

All twelve established HIVE profiles remain as audited in [NOELIA_TWELVE_AGENT_WORKFORCE_AUDIT.md](./NOELIA_TWELVE_AGENT_WORKFORCE_AUDIT.md). This assessment adds no profile, model binding, tool, permission, registry entry, or orchestrator. Each profile remains limited to its existing declared/caller-authorized capabilities. No agent-specific or all-twelve live inference was performed.

| Acceptance gate | Assessment |
|---|---|
| Existing three-provider plan | Preserved; OllamaFreeAPI is not added to `CLOUD_PROVIDER_IDS` or mounted. |
| Twelve canonical profile identities | Preserved; no workforce change for this addendum. |
| License/dependency/source integrity | **FAIL / unresolved** (no license file, unsigned tag/artifact; dependency unpinned; sdist digest checked only). |
| HTTPS/TLS/redirect safety | **FAIL** (catalog endpoints are HTTP; no TLS verification possible). |
| Privacy/classification/isolation | **FAIL for integration** (no HIVE boundary exists in package; no prompt transmitted; would remain permanently blocked). |
| Runtime model discovery / stale-catalog defense | **FAIL** (static bundled snapshot; stale metadata; no live discovery performed). |
| Functional compatibility | **NOT VERIFIED** (not installed or run; transport is HTTP Ollama rather than accepted secure stable endpoint). |
| $0.00 ceiling / quota exhaustion | **FAIL / unverified upstream**, therefore DENY. Existing HIVE cloud deny remains active. |
| Human approval / production readiness | **NOT APPROVED; NOT PRODUCTION READY.** |

## 8. Reconsideration and rollback

There is nothing to enable or roll back in application configuration: this candidate adds no code, package, registry row, secret, migration, or endpoint. Keep the existing three-provider adapter set and fail-closed cloud policy as-is. Reconsider only after a future upstream release provides an independently verifiable license, pinned/reviewed dependencies and signed/provenanced artifacts; a stable authenticated HTTPS service with strict TLS and redirect guarantees; safe dynamic model/node discovery with current context/availability data; documented per-request $0 cap and quota behavior; and human approval. Then perform a separate security review and synthetic-only staged test without changing profiles' identity, permissions or authority.
