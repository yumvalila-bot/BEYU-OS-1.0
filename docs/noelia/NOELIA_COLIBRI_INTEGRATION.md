# NOELIA × Colibri integration — controlled development readiness

**Status:** optional provider adapter implemented; disabled by default. This is not production approval or live inference verification.

## Architecture and authority

`NOELIA → HIVE → existing policy/authorization and governed model registry/router → BeyuNoeliaModelGateway → BeyuColibriProvider → independently operated Colibri OpenAI-compatible gateway`.

The gateway mounts Colibri only when `NOELIA_MODEL_PROVIDER=COLIBRI`. Mounting is not activation: the existing governed registry must still approve and select the provider/model, and existing kill-switch and classification checks remain in force. The adapter is a `SELF_HOSTED` inference provider, not an agent, identity, router, orchestrator, policy engine or decision-maker. It exposes no MCP tools and cannot install, download, start, stop or manage Colibri or models. Colibri's `/v1/systemone`, image, Anthropic-compatible and MCP surfaces are not used. Streaming, embeddings and tool calls are explicitly unsupported; model output is untrusted text for the existing output-governance pipeline.

## Configuration

All values are server-side development configuration. Do not add secrets to source control or browser variables. No Colibri variables are required unless opting in.

```dotenv
# Opt in only on an isolated development backend that can reach this runtime.
NOELIA_MODEL_PROVIDER=COLIBRI
NOELIA_COLIBRI_BASE_URL=http://127.0.0.1:8000
NOELIA_COLIBRI_MODEL=approved-model-id
NOELIA_COLIBRI_ALLOWED_MODELS=approved-model-id
NOELIA_COLIBRI_TIMEOUT_MS=120000
NOELIA_COLIBRI_MAX_ATTEMPTS=2
NOELIA_COLIBRI_MAX_CLASSIFICATION=INTERNAL
NOELIA_COLIBRI_ALLOWED_HOSTS=
# Only for an explicitly allowlisted remote HTTPS host; keep secret in secret manager.
# NOELIA_COLIBRI_API_KEY=
```

The model must be explicitly allowlisted and separately approved in BEYU's governed registry. The runtime must already serve it; the adapter never downloads or installs weights. A loopback URL is loopback from the BEYU backend process—not the user's Windows PC when BEYU runs elsewhere. Do not expose Colibri publicly. A remote host requires HTTPS, exact host allowlisting, and a server-side key. The adapter does not provide a paid/cloud mode or fallback. Cost classification must be governed independently: local hardware can be a `LOCAL_FREE` candidate, while remote hosting is never `LOCAL_FREE`; hardware, energy, storage, hosting and model licensing remain separate costs.

## Compatibility evidence

The pinned Colibri gateway implements the OpenAI-compatible chat endpoint. This adapter sends a bounded non-streaming `POST /v1/chat/completions` with `model`, `messages`, `temperature`, `max_tokens`, and `stream:false`; it normalizes the first text choice, finish reason and reported usage. `/health` is used for connectivity and `/v1/models` only for explicit verification. These checks do not prove actual inference. Mock tests exercise translation and fail-closed behavior, not Colibri runtime compatibility against a live process.

| Capability | Adapter status | Evidence / limitation |
|---|---|---|
| Chat/system/user text and multi-turn input | Partial | One governed system message + user prompt are translated; there is no BEYU conversation-history surface in this adapter. |
| Model id, temperature, top-p, max tokens, stop sequences | Partial | Model/temperature/max tokens are sent; top-p and stop are not currently exposed by the BEYU request contract. |
| Non-streaming response, usage, finish reason | Implemented | Strictly parsed from OpenAI-compatible JSON; missing token counts normalize to zero. |
| Streaming/SSE, cancellation | Unsupported | Adapter declares streaming unsupported and does not open SSE streams. |
| Tool definitions/calls/results, structured outputs/JSON mode | Unsupported | No tool execution or structured-output contract is forwarded. |
| Health and model listing | Implemented as probes | `/health` checks connectivity; `/v1/models` can verify configured model presence. Neither runs inference. |
| Embeddings, multimodal, context length, language/coding/reasoning | Unverified / not advertised | No capability is inferred from model names or unrelated Colibri endpoints. |
| Anthropic-compatible API | Not used | No demonstrated BEYU benefit over the single existing OpenAI-compatible route. |
| Authentication | Conditional | No key for loopback. Remote HTTPS key is attached only under validated remote configuration. |
| Errors, timeout, request/response bounds | Implemented | Stable sanitized failure categories; no upstream body, secret or prompt in returned error. |

## Security and governance

Configuration is fail-closed, server-side and not request-controlled. The existing config validator restricts schemes/hosts and credentials; model allowlisting is mandatory. The adapter checks its classification ceiling and prompt size before egress, bounds response bytes and timeout, and does not expose raw upstream error text. No retries cause provider/model fallback. The gateway retains governed registry selection and kill-switch enforcement. No MCP is mounted. No conversation cache is introduced by the adapter; BEYU does not persist prompts here. Runtime-side retention/logging must be reviewed by the runtime operator before any sensitive workload. Treat downloaded model weights as untrusted artifacts; require source, exact revision, integrity information, per-model license review and approval before use.

The provider itself does not grant any sector authority. Health/clinical data, Finance `CAP_POSTING`, Foundation independence, Family Office privacy, tenant boundaries, Personal Workspace separation, human approvals and A7 restrictions remain governed by existing BEYU controls. Colibri output cannot approve, post, sign or execute an external action. Do not route sensitive workloads until data-residency, runtime isolation, registry approval and operational controls have been validated.

## Hardware and deployment model

`src/lib/noelia/colibri-hardware.ts` is a pure helper for operator-recorded facts and explicit model requirements. It performs no probing and maps valid free RAM/VRAM facts to the existing router's device descriptor; a fit result is not a guarantee of successful inference. Record OS, architecture, backend, free memory, disk and timestamp from the inference host using approved read-only Colibri diagnostics. Do not interpret Arena hardware as the user's Windows target. A backend in Vercel cannot reach the user's PC via `127.0.0.1`; do not create a tunnel or public endpoint as a workaround.

- Windows 11 native / GPU: **NOT VERIFIED**; user hardware facts unavailable.
- Linux CPU/CUDA/Vulkan/ARM64: **NOT VERIFIED** on BEYU target hardware.
- WSL: **NOT VERIFIED**.
- Android Galaxy A21s: client only; secure remote client connectivity is **NOT VERIFIED**. ARM64 Linux is not Android inference evidence.
- Cloud worker: no provisioning or compatibility test; architecture only. Remote hosting is not `LOCAL_FREE`.

## Benchmarking and quality

No weights were downloaded and no live Colibri runtime was contacted. There are no measured TTFT, tokens/second, latency, RAM/VRAM, utilization, energy, quality or comparative results. Mock contract tests are `SIMULATED`, not measured inference. Any catalog/resource-plan figures from Colibri must be labelled `ESTIMATED`.

A reproducible, opt-in local harness is provided at `scripts/noelia/colibri-benchmark.mjs`. It was intentionally not run because runtime/model approval is missing. After separate authorization, only when the approved model is already installed on an isolated loopback runtime, set `BEYU_COLIBRI_BENCHMARK=1`, `NOELIA_COLIBRI_MODEL` and optionally `COLIBRI_BENCHMARK_RUNS` (1–30) / `COLIBRI_BENCHMARK_MAX_TOKENS` (1–256), then run `node scripts/noelia/colibri-benchmark.mjs`. It sends sequential synthetic non-streaming requests, rejects non-loopback endpoints, never downloads or starts anything, prints sanitized results and writes a file only when `COLIBRI_BENCHMARK_OUTPUT` is explicitly set (exclusive-create mode). It measures full-response latency percentiles and runtime-reported output tokens/second only; no TTFT, host-resource, energy, quality or comparative claims. Record host/OS, CPU/GPU/backend, model revision/license/quantization, runtime revision, context/sampling, cold/warm state and date externally for reproducibility. Clinical/financial evaluation must use synthetic cases and is not professional certification.

## Operations, rollback and controlled rollout

Lifecycle management remains operator-controlled: do not expose Colibri MCP or grant NOELIA shell/install/start/stop permissions. Monitor provider status and sanitized error categories through existing provider surfaces; do not expose prompts, credentials or raw runtime logs. Rollback is to unset `NOELIA_MODEL_PROVIDER` (or select the prior approved provider) and remove Colibri from routing eligibility through the existing governed registry; existing providers remain mounted. Do not delete model files automatically. Validate in order: developer-only; isolated synthetic workloads; approved internal non-sensitive workloads; restricted pilot; human-reviewed adoption decision. Each step needs the applicable authorization. No production routing, tenant activation or deployment is authorized here.

## Pinned-runtime advisory assessment (Stage 6)

Assessment scope: static inspection of the isolated checkout at `3f367b9bd0b426db1856948c0df94219e1b1a0b7`; no exploit tests, fuzzing, runtime launch or source changes were performed. A source-code guard observed in this checkout is not equivalent to independently proving that an advisory is fully remediated. The eight advisory findings recorded by the Stage 1 review remain release-clearance items until a human security review checks the advisory’s affected/fixed revisions and the exact built artifact.

| Advisory / class recorded in Stage 1 | Stage 6 evidence observed in pinned checkout | Closure status |
|---|---|---|
| GHSA-pmq2-6f2p-hjvf — Inkling `load_scalar` stack overflow | Inkling loader source is present; no complete advisory-to-fix diff or sanitizer test run performed | **OPEN — not independently verified** |
| GHSA-c84r-hmpc-qg8h — `load_cfg` out-of-bounds | `c/colibri.c` contains `load_cfg`; no bounds-proof review, targeted regression or sanitizer run performed | **OPEN — not independently verified** |
| GHSA-2h73-p2rc-4796 — negative maximum-token KV out-of-bounds | Gateway validates generation options in `c/openai_server.py`; full dataflow from API input through every backend/KV allocation was not audited or tested | **OPEN — not independently verified** |
| GHSA-5xpg-vw35-2687 — NaN router top-k | Current gateway contains numeric finiteness checks in request parsing; router-specific adversarial tests and complete path review not performed | **OPEN — not independently verified** |
| GHSA-4gw4-j89j-4c8r — `st.h` heap out-of-bounds | No focused review or sanitizer run for the affected `st.h` code | **OPEN — not independently verified** |
| GHSA-wc4x-3786-cxh7 — untrusted model files | Colibri accepts model artifacts; BEYU does not load model files, but no host isolation or artifact-verification test was performed | **OPEN — operator/model supply-chain control required** |
| GHSA-25w8-8c74-g9c8 — slowloris/thread denial of service | Gateway source has request/body limits and operation timeouts; no load or slow-client regression test performed | **OPEN — mitigation not independently verified** |
| GHSA-rfqv-4g4x-j4vr — `/profile` telemetry disclosure | Pinned `openai_server.py` visibly gates profile contents on `_is_authed()`; no live unauthorized HTTP test was run | **SOURCE GUARD OBSERVED; runtime closure not verified** |

**Security clearance result: NOT GRANTED.** No Critical/High advisory is declared closed based only on this inspection. Adoption remains blocked until the runtime owner verifies upstream fix status against the pin/build, executes appropriate targeted tests (including sanitizers for native memory-safety findings), configures authentication/network isolation and records sign-off. The BEYU adapter does not fix or contain runtime-internal vulnerabilities.

## Supply chain and license

Colibri source at pinned commit `3f367b9bd0b426db1856948c0df94219e1b1a0b7` reports Apache-2.0 and includes license/NOTICE material. BEYU does not vendor or redistribute Colibri. If distribution is later approved, preserve Apache license, copyright/NOTICE and modification notices. Model weights have separate licenses; each exact model revision needs its own commercial-use, redistribution and data-use review. Do not assume all catalog models permit BEYU commercial use. Upgrades require explicit version pin, release/security/license review, compatibility/regression testing and human approval; no automatic upstream tracking.

## Known risks / approvals

- Colibri's upstream audit identified security advisories; the runtime must be re-reviewed at the pinned release and kept isolated. This adapter does not remediate vulnerabilities inside Colibri.
- Actual inference, target hardware, runtime isolation, remote networking, model provenance and model-specific licensing remain unverified.
- Colibri code and the adapter are optional development capability only. Human approval is required for model approval, sensitive-data use, remote endpoint, any deployment, and any tenant rollout.
