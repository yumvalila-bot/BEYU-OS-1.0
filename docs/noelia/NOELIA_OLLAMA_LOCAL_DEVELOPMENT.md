# NOELIA — local Ollama runtime (Windows PowerShell)

**Status of this document:** operator guide for the governed Ollama adapter added
to the existing NOELIA model gateway. Local development guidance is separate
from the official Ollama Cloud assessment in
[NOELIA_OLLAMA_CLOUD_INTEGRATION.md](./NOELIA_OLLAMA_CLOUD_INTEGRATION.md).
Cloud inference is hard-blocked under the $0.00 policy; this guide makes no
production-readiness claim and changes no BEYU OS governance boundary.

> **Nothing here activates a provider.** Mounting the adapter requires one
> environment variable, and execution additionally requires a provider + model
> registered, activated and APPROVED in the governed registry
> (`noelia_providers`, `model_registry`) and selected by the routing decision.
> The deterministic in-boundary BEYU analyst stays the default runtime.

---

## 1. What this is

| Concept | Where it lives | Notes |
| --- | --- | --- |
| Provider-neutral contract | `src/lib/noelia/model-provider.ts` | unchanged, extended additively with the accepted status vocabulary |
| Ollama adapter | `src/lib/noelia/ollama-provider.ts` | implements `AIModelProvider`; server-side only |
| Configuration + validation | `src/lib/noelia/ollama-config.ts` | single resolution point; fail-closed |
| Gateway mounting + governed execution | `src/lib/noelia/model-gateway.ts` | routing decision remains authoritative |
| HIVE runtime integration | `src/lib/noelia/runtime.ts` | generative text is returned only as labelled, untrusted inference |
| Tests | `tests/noelia/ollama-*.test.ts` | hermetic; the live suite is `ollama-live-smoke.live.ts` (opt-in, excluded from the default run) |
| PowerShell script | `scripts/noelia/ollama-smoke.ps1` | availability, models, API, tests, diagnostics |

**Never** put an Ollama call in browser/client code, and never expose port
`11434` to a network or create a tunnel to it. The adapter is reached only from
the trusted server-side process, and only at a validated `http`/`https`
endpoint.

---

## 2. Quick start (copy-paste, PowerShell)

Run everything from the repository root.

```powershell
# 0. Repository dependencies (once)
npm ci

# 1. Is Ollama installed and running?
ollama --version
ollama list

# 2. Is the development model present? (about 397 MB)
ollama list | Select-String "qwen2.5:0.5b"
# Only if it is missing:
ollama pull qwen2.5:0.5b

# 3. Is the local API answering?
Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/version" -TimeoutSec 30

# 4. Session environment variables for BEYU (this PowerShell window only)
$env:NOELIA_MODEL_PROVIDER      = "OLLAMA"
$env:NOELIA_OLLAMA_BASE_URL     = "http://127.0.0.1:11434"
$env:NOELIA_OLLAMA_MODEL        = "qwen2.5:0.5b"
$env:NOELIA_OLLAMA_TIMEOUT_MS   = "60000"
$env:NOELIA_OLLAMA_MAX_ATTEMPTS = "2"

# 5. Hermetic tests (no Ollama needed)
npx vitest run tests/noelia/ollama-provider.test.ts tests/noelia/ollama-http-integration.test.ts tests/noelia/ollama-gateway.test.ts

# 6. Optional LIVE smoke test (real inference against your Ollama)
#    Live suites are NOT part of the default run (`*.live.ts` is excluded from
#    it), so they are always invoked explicitly through the live config.
$env:NOELIA_OLLAMA_LIVE_TEST = "1"
npx vitest run --config vitest.live.config.ts tests/noelia/ollama-live-smoke.live.ts
Remove-Item Env:NOELIA_OLLAMA_LIVE_TEST
```

### One command for the whole thing

```powershell
pwsh -File scripts/noelia/ollama-smoke.ps1
# Windows PowerShell 5.1 (no pwsh):
powershell -ExecutionPolicy Bypass -File scripts/noelia/ollama-smoke.ps1
```

Useful switches:

```powershell
pwsh -File scripts/noelia/ollama-smoke.ps1 -Model "qwen2.5:0.5b" -TimeoutSec 300
pwsh -File scripts/noelia/ollama-smoke.ps1 -SkipTests       # runtime checks only
pwsh -File scripts/noelia/ollama-smoke.ps1 -BaseUrl "http://127.0.0.1:11500"
pwsh -File scripts/noelia/ollama-smoke.ps1 -CheckHermes     # + restricted agent runtime checks
pwsh -File scripts/noelia/ollama-smoke.ps1 -CheckCloud      # + opt-in non-inference cloud availability check
```

The script is read-only with respect to your machine: it never changes Ollama
configuration, never opens a firewall port, never creates a tunnel, and never
prints a secret (there is no Ollama credential — the endpoint is configuration).

### Clearing the variables when you are done

```powershell
Remove-Item Env:NOELIA_MODEL_PROVIDER, Env:NOELIA_OLLAMA_BASE_URL, Env:NOELIA_OLLAMA_MODEL,
            Env:NOELIA_OLLAMA_TIMEOUT_MS, Env:NOELIA_OLLAMA_MAX_ATTEMPTS,
            Env:NOELIA_OLLAMA_MAX_CLASSIFICATION, Env:NOELIA_OLLAMA_ALLOWED_HOSTS,
            Env:NOELIA_OLLAMA_REASONING_EFFORT, Env:NOELIA_OLLAMA_NUM_CTX,
            Env:NOELIA_OLLAMA_SAFEGUARD_MODEL -ErrorAction SilentlyContinue
```

Session variables disappear when the window closes. Do **not** use
`[Environment]::SetEnvironmentVariable(..., "Machine")` for local experiments,
and never commit a `.env` file (`.env` is gitignored).

---

## 3. Configuration keys

| Variable | Default | Accepted | Purpose |
| --- | --- | --- | --- |
| `NOELIA_MODEL_PROVIDER` | unset (deterministic analyst) | `DETERMINISTIC` \| `OLLAMA` | mounts the Ollama adapter |
| `NOELIA_OLLAMA_BASE_URL` | `http://localhost:11434` | absolute `http://` or `https://` URL, no credentials, no query/fragment | runtime endpoint |
| `NOELIA_OLLAMA_MODEL` | `qwen2.5:0.5b` | Ollama model tag | model requested from the runtime |
| `NOELIA_OLLAMA_TIMEOUT_MS` | `60000` | `1000`–`600000` | hard per-attempt timeout (abort) |
| `NOELIA_OLLAMA_MAX_ATTEMPTS` | `2` | `1`–`3` | bounded attempts; retries only on `502/503/504` and connection resets |
| `NOELIA_OLLAMA_MAX_CLASSIFICATION` | `INTERNAL` | `PUBLIC`…`HIGHLY_RESTRICTED` | highest data classification allowed to leave the process |
| `NOELIA_OLLAMA_ALLOWED_HOSTS` | empty | exact comma-separated hosts, no wildcards | required before a **non-loopback** endpoint is accepted |
| `NOELIA_OLLAMA_CLOUD_OPT_IN` | empty | exactly `1` | additional Ollama Cloud opt-in; Cloud also requires the global cloud kill switch |
| `NOELIA_OLLAMA_API_KEY` | empty | server-side only, never committed/logged | legacy credential for an explicitly allowlisted self-hosted remote only |
| `OLLAMA_API_KEY` | empty | server-side only, never committed/logged | official Ollama Cloud bearer credential; never used for local/self-hosted endpoints |
| `NOELIA_OLLAMA_REASONING_EFFORT` | runtime default | `low` \| `medium` \| `high` | gpt-oss only (§5b) |
| `NOELIA_OLLAMA_NUM_CTX` | runtime default | `2048`–`131072` | context window requested from the runtime |
| `NOELIA_OLLAMA_SAFEGUARD_MODEL` | empty | a local `gpt-oss-safeguard` tag | separate classifier-only mount (§5b) |

An invalid value never falls back to a permissive default: the adapter reports
`NOT_CONNECTED` and refuses to call anything. Local Ollama needs no credential;
the official hosted Cloud API does require `OLLAMA_API_KEY`. Cloud inference is
currently hard-blocked under the $0.00 policy even when configured.

Endpoint rules that are enforced (see `src/lib/noelia/ollama-config.ts`):

* only `http:`/`https:`; credentials in the URL are rejected;
* `localhost`, `127.0.0.0/8` and `::1` are treated as loopback of the backend
  process;
* any other host must be named exactly in `NOELIA_OLLAMA_ALLOWED_HOSTS` — no
  wildcards — so a misconfiguration cannot turn the adapter into a proxy for an
  arbitrary internal host;
* the endpoint comes from server-side configuration only: it is never taken
  from a request, a prompt, a database row or a user-supplied URL;
* a **loopback** endpoint must be plain `http:` and **must not** have a key set
  (a local runtime has no credential — a stray key is a configuration error and
  the credential is not sent);
* a **non-loopback** endpoint must be `https:`, exactly allowlisted, and the
  official cloud host must be exactly `https://ollama.com`, additionally gated
  by `NOELIA_CLOUD_ENABLED=true`, `NOELIA_OLLAMA_CLOUD_OPT_IN=1`, and `OLLAMA_API_KEY`;
* cloud data classification is fixed to `PUBLIC`, cloud model must be explicit,
  timeout is capped at 30 seconds, retries are disabled, and live inference is
  hard-blocked while pricing/cost eligibility and durable quota reservation are
  unresolved;
* the official cloud credential is read from `process.env.OLLAMA_API_KEY` only
  at the server-side request call site, is never stored in config or logs, and
  is never attached to local or self-hosted endpoints. The legacy
  `NOELIA_OLLAMA_API_KEY` is not accepted as the cloud credential.

---

## 4. Provider status: what is proven, and by what

The adapter reports only the repository's accepted statuses — never `ACTIVE`
(that is registry activation, a governance action, not connectivity):

| Status | Reached when | Evidence |
| --- | --- | --- |
| `NOT_CONNECTED` | not selected, unconfigured or invalid | configuration evidence; **no network call** |
| `CONFIGURED` | configuration valid | nothing has been proven yet (**no network call**) |
| `CONNECTED` | `GET /api/tags` succeeded **and** the configured model is installed | real HTTP round-trip |
| `VERIFIED` | `verifyInference()` completed a real `/api/chat` round-trip | real inference response, shape-validated |
| `DEGRADED` | reachable, but the configured model is missing — or connectivity held while inference failed | real HTTP round-trip |
| `FAILED` | connectivity or inference check failed (refused/timeout/HTTP error/not an Ollama endpoint) | real failure |
| `SIMULATED` | reserved for explicit test doubles; the production adapter never reports it | — |

`configuration alone must never prove connectivity` — this is asserted by tests.
`health()` performs the connectivity check; `verifyInference()` performs the
inference check. Both are explicit calls; nothing is cached across processes.

---

## 5. Data, tenancy and egress boundaries

* Only the **requesting human's own request** is offered to the model in this
  increment, plus a fixed control-plane policy string. No retrieved enterprise
  data, no knowledge documents and no other tenant's data are sent.
* The classification ceiling is checked **before any byte leaves the process**,
  and re-checked in the gateway (defence in depth). Above the ceiling the
  request is `DENIED` and **no network call happens**.
* Prompts, responses and retrieved content are never written to telemetry by the
  adapter; errors carry stable codes such as `OLLAMA_HTTP_ERROR_503`, never the
  upstream body, a filesystem path or a prompt.
* Provenance labels shown on an answer (`runtime`, `endpointScope`, `runtimeKind`)
  are **clamped to a closed vocabulary** in `runtime.ts`, so an adapter cannot
  reflect a prompt, a credential fragment or a path into a governed answer even
  if it reports one.
* Model output is treated as untrusted data: it is returned only as
  `modelOutput` with `untrusted: true`, `outputClass: "INFERENCE"` and explicit
  provenance. It never becomes policy, an authorization, a tool call, a
  finding, a source, or the answer narrative, and it is not written into the AI
  decision evidence row.
* Inference cannot execute privileged tools: the adapter cannot call tools at
  all, and the tool registry / human-approval gates are unchanged.

### Where the data is actually processed

* Loopback endpoint → the model runs on **the machine that runs the backend
  process**. Application logs and network configuration still matter.
* A non-loopback endpoint (explicitly allowlisted) → data leaves the process
  and travels to that host. Register such a runtime in the governed registry
  with the matching `data_residency`; the router refuses to send data above
  `INTERNAL` to a runtime that is not marked `BEYU_CONTROLLED`.

---

## 5a. Official Ollama Cloud — implemented foundation, inference blocked

The hosted integration uses Ollama's official native API at `https://ollama.com/api/chat`,
with `Authorization: Bearer` from server-only `process.env.OLLAMA_API_KEY`. The direct cloud
model list uses the official `GET https://ollama.com/api/tags` endpoint. API documentation:
[API introduction](https://docs.ollama.com/api/introduction), [cloud API key](https://docs.ollama.com/cloud/api),
[chat](https://docs.ollama.com/api/chat), and [model listing](https://docs.ollama.com/cloud/models).

**This is not authorized for live inference.** The current official pricing page lists
pay-as-you-go per-token model prices and paid subscription tiers. The project enforces a
$0.00 ceiling; account-specific current billing/allowance was not inspected and is not
verified. `run()` and `verifyInference()` therefore return a cost-policy block without
composing a prompt or sending an inference request. The canonical gateway also blocks cloud
inference because no durable atomic quota-reservation ledger exists.

Configuration requires the exact host `https://ollama.com`, exact host allowlisting,
`NOELIA_CLOUD_ENABLED=true`, `NOELIA_OLLAMA_CLOUD_OPT_IN=1`, `NOELIA_MODEL_PROVIDER=OLLAMA`,
an explicit model name, and server-side `OLLAMA_API_KEY`. All cloud requests are PUBLIC-only,
no retry, and capped at 30 seconds. The credential is never used for local or self-hosted
endpoints. These gates are not Vercel secret-presence verification; no secret value is read
or inspected during this work.

Operator notes: the Ollama CLI and the cloud HTTP API are **not** interchangeable
(model names differ), so the model id must be taken from the endpoint's own
listing (`GET /api/tags`) rather than copied from a CLI example.

**A local daemon is not a guarantee of local inference.** A model tag ending in
`-cloud` or `:cloud` (for example `gpt-oss:120b-cloud`) makes a local or
self-hosted Ollama forward the prompt to ollama.com. Such tags are now refused
on any non-cloud endpoint, and a model listing or response that reports a
`remote_host`/`remote_model` is treated as `OLLAMA_REMOTE_INFERENCE_DETECTED`:
the output is discarded and nothing more is sent. **Recommended:** disable cloud
features in the daemon itself (`OLLAMA_NO_CLOUD=1`, or `disable_ollama_cloud` in
`~/.ollama/server.json`), so it can never forward a prompt.

There is no streaming, tool calling, structured output or multimodal claim. The underlying
native API response parser recognizes prompt/output token counts, but usage-cost reporting
and a cross-process hard spend reservation are not implemented. Mock tests do not establish
live connectivity, billing eligibility, or inference functionality. Full evidence and the
twelve-profile eligibility assessment are in
[NOELIA_OLLAMA_CLOUD_INTEGRATION.md](./NOELIA_OLLAMA_CLOUD_INTEGRATION.md).

---

## 5b. OpenAI open-weight models (gpt-oss, gpt-oss-safeguard)

Apache-2.0 weights served by the same Ollama adapter, not by the OpenAI API: no
OpenAI key, account or charge is involved.

**Status: implemented and covered by hermetic tests; NOT verified against a real
gpt-oss model** (no machine capable of running one was available).

| Ollama tag | Memory (GPU or unified) | Role |
| --- | --- | --- |
| `gpt-oss:20b` | about 16 GB | generation |
| `gpt-oss:120b` | about 80 GB | generation |
| `gpt-oss-safeguard:20b` | about 16 GB | safety classification only |
| `gpt-oss-safeguard:120b` | about 80 GB | safety classification only |

```powershell
ollama pull gpt-oss:20b
npx tsx scripts/noelia/gpt-oss-preflight.ts          # memory verdicts and installed models
$env:NOELIA_MODEL_PROVIDER="OLLAMA"; $env:NOELIA_OLLAMA_MODEL="gpt-oss:20b"
npx tsx scripts/noelia/gpt-oss-preflight.ts --verify # one real "OK" inference
```

What the adapter does for gpt-oss:

* sends `think` (the configured effort), and `num_ctx` when set, with a larger
  default output budget, because reasoning tokens count against it; an empty
  answer at the limit is `OLLAMA_REASONING_BUDGET_EXHAUSTED`, not an answer;
* never reads, returns or stores the reasoning trace (`message.thinking`);
* before the first prompt, and in `verifyInference()`, checks `POST /api/show`
  (family `gptoss`, thinking capability, no remote origin) and sends no prompt
  if that fails. Other models get the same check for remote origin only.

**Every model, every request.** Before any prompt is sent, for every configured
model (not only gpt-oss), the adapter checks `POST /api/show` and refuses the
request if the runtime reports a remote origin. This closes the case of a cloud
model copied to a local-looking name (`ollama cp gpt-oss:120b-cloud my-model`):
the prompt is not sent. The check depends on the daemon reporting its remote
origin on `/api/show`, so `OLLAMA_NO_CLOUD=1` on the daemon stays as defence in
depth, and cloud models should still not be copied to local names.

**Cancellation and time limits.** When the HTTP client disconnects, the governed
model call is cancelled: no further attempt starts, nothing more is sent, and the
request is reported `OLLAMA_CANCELLED`. A stalled runtime is bounded by
`NOELIA_OLLAMA_TIMEOUT_MS` per attempt. The worst case for one request is
`NOELIA_OLLAMA_MAX_ATTEMPTS` × that timeout, plus the artifact check.

**Telemetry.** Each generative execution writes one `noelia_ai_telemetry` row:
outcome, model, provider, token counts, safety flags and, on failure, the stable
error code. It never holds the question, the prompt or the model's text. The
deterministic analyst is not a model runtime and writes no row.

Tool calling is **not** enabled: the adapter cannot call tools.

**Registry.** `model_registry.model` must equal the configured tag
(`:latest` is implied). Otherwise the gateway answers
`GOVERNED_MODEL_BINDING_MISMATCH`, so output is never attributed to a model that
did not produce it. This applies to every Ollama model, not only gpt-oss.

**Safety classifier.** With `NOELIA_OLLAMA_SAFEGUARD_MODEL` set, a second
provider `PROV_OLLAMA_SAFEGUARD` (`ollama-safeguard-classifier`) is mounted.
Register it with the capability `safety-classification` **only**: the generic
`governed-analysis` capability never implies it, and the safeguard model refuses
generation. `classifyWithSafeguard()` in `src/lib/noelia/safety-classifier.ts`
runs one bring-your-own-policy classification through authorization, the
router and the gateway. Its verdict is **advisory**: it can withhold, it never
approves, and anything not positively cleared must be withheld.

**No NOELIA answer path calls the classifier yet.** Wiring it in needs a safety
policy approved by its accountable owner and recording of each verdict as
evidence (see `docs/adr/PROPOSED-gpt-oss-open-weight-models.md`).

---

## 6. Local machine vs a deployed BEYU backend (important)

`http://localhost:11434` means **loopback of the process making the call**.

| BEYU backend runs on | Ollama on your Windows PC is reachable? |
| --- | --- |
| Your Windows PC (`npm run dev`) | **Yes** — same machine |
| Vercel / any remote host | **No.** `localhost` there is *that* server, not your PC |

Do **not** fix this by exposing port 11434, port-forwarding, or creating a public
tunnel. Those options weaken security and are out of scope. Options that would
require separate threat modelling, authorization, data-egress review and human
approval (not implemented here):

1. BEYU-controlled self-hosted inference inside a protected network;
2. a secured private connector (for example a governed private link) with
   authentication, TLS, network policy and monitoring;
3. a suitable hosted inference provider, onboarded through the existing
   governed provider registration and approval workflow.

No external provider (OpenAI, Anthropic or any other) is called as a fallback:
those integrations need their own explicit configuration, accounts and review.

---

## 7. Troubleshooting

| Symptom | Status observed | Diagnosis and fix |
| --- | --- | --- |
| `ollama --version` not found | — | Install Ollama from <https://ollama.com/download> (do not fetch it from this repo). |
| `Get "http://127.0.0.1:11434/api/tags": connection refused` | `FAILED` | Ollama is not running (start the app, or `ollama serve`), or the endpoint/port is wrong. Check `Get-NetTCPConnection -LocalPort 11434 -ErrorAction SilentlyContinue`. |
| Test fails with `OLLAMA_TIMEOUT` | `FAILED` | Increase `NOELIA_OLLAMA_TIMEOUT_MS` or `-TimeoutSec`. A small model still needs seconds; the first load after start is the slowest. |
| Test fails with `OLLAMA_MODEL_NOT_INSTALLED` / `DEGRADED` | `DEGRADED` | `ollama pull <model>` — the endpoint answers but the configured model is not installed. |
| `model requires more system memory` / allocation failure | `FAILED` | The model is too large for this machine. `gpt-oss:latest` (~13 GB) cannot run on ~4 GB RAM. Use `qwen2.5:0.5b` (~397 MB). |
| `OLLAMA_HTTP_ERROR_404` | `FAILED` | Wrong model name or an endpoint that is not Ollama. Re-check `NOELIA_OLLAMA_MODEL` and the base URL. |
| `OLLAMA_RUNTIME_CONFIGURATION_INVALID` | `NOT_CONNECTED` | One of the configuration rules in section 3 is violated; the adapter reports the reason (for example a non-allowlisted host) instead of calling out. |
| `OLLAMA_CLASSIFICATION_LIMIT_EXCEEDED` | unchanged | The request classification is above `NOELIA_OLLAMA_MAX_CLASSIFICATION`. That is intended; raise it only as a governance decision. |
| `OLLAMA_REASONING_BUDGET_EXHAUSTED` | `DEGRADED` on verification | gpt-oss spent the output budget on reasoning. Lower `NOELIA_OLLAMA_REASONING_EFFORT`. |
| `OLLAMA_MODEL_ARTIFACT_MISMATCH` | `DEGRADED` | The installed tag is not a gpt-oss model. Pull the official tag again. |
| `OLLAMA_REMOTE_INFERENCE_DETECTED` | `DEGRADED` / `FAILED` | The tag forwards to a hosted service. Remove it and pull a local tag. |
| `GOVERNED_MODEL_BINDING_MISMATCH` | — | The registry `model` differs from the configured (or reported) tag (§5b). |
| `names an Ollama cloud model` | `NOT_CONNECTED` | A `-cloud`/`:cloud` tag on a non-cloud endpoint. Use a local tag. |
| Responses are slow | — | Expected on CPU-only hardware (Intel HD Graphics 610 has no usable acceleration here). Lower `num_predict`/prompt size, or accept the latency. |

Diagnostic commands that do not reveal any secret:

```powershell
Get-NetTCPConnection -LocalPort 11434 -State Listen -ErrorAction SilentlyContinue |
  Select-Object LocalAddress, LocalPort, OwningProcess
Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags" -TimeoutSec 30 |
  Select-Object -ExpandProperty models | Select-Object name, size
```

---

## 8. Enabling, disabling and rolling back

* **Enable:** set `NOELIA_MODEL_PROVIDER=OLLAMA` and register + activate an
  approved provider/model in the governed registry (a governance action, with
  authority — this document does not perform it).
* **Disable:** unset `NOELIA_MODEL_PROVIDER` (or set it to `DETERMINISTIC`).
  Execution returns to the deterministic analyst. Nothing else changes.
* **Emergency stop:** use the existing kill switch. A `PROVIDER`, `MODEL`,
  `CAPABILITY`, `TASK` or `ALL` switch that matches stops the generative call
  before any request leaves the process.
* No migration, deployment or production setting is changed by any step above.
