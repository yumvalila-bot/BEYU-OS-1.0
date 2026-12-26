# BEYU OPEN-SOURCE INTEGRATION REGISTER

**Base commit:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66` · **Branch:** `arena/27eca6bc-beyu-os-1-0`
**Licence data captured:** 2026-12-24 from the GitHub REST API (`license.spdx_id`).
`NOASSERTION` means GitHub detected no SPDX licence — that is **not** permission.

Decision vocabulary: KEEP · EXTEND · ADAPT · ADOPT · MERGE · REFERENCE · DEFER · REJECT.

| Candidate | Capability | Existing BEYU equivalent | Licence observed | Cost class | Decision | Reason |
|---|---|---|---|---|---|---|
| **ollama/ollama** | local model runtime | Already integrated: `src/lib/noelia/ollama-provider.ts`, `ollama-config.ts`, gateway | MIT (model weights are separate licences) | LOCAL_FREE | **KEEP** | One runtime already wired behind the gateway. Live inference `NOT TESTED` here (no endpoint/model) |
| GPT-OSS 120B / Qwen / Gemma families | model candidates | Same gateway | Model weights: **UNVERIFIED per model** | LOCAL_FREE (if self-hosted) | **DEFER** | Hardware infeasible in this sandbox (3.9 GB RAM); no download authorized; benchmark template written |
| powersync-ja/powersync-service | offline sync engine | Agriculture sync envelope (transport) + new offline action policy | Apache-2.0 | FREE_HOSTED / SELF-HOSTED — **UNKNOWN at BEYU scale** | **DEFER** | Needs a service component; no client SQLite or device registry exists yet; conditions listed in offline architecture |
| microsoft/markitdown | document → markdown extraction | None (document registry only) | MIT | LOCAL_FREE | **DEFER** | Python runtime + new process boundary; needs malware/retention policy first |
| AppFlowy-IO/AppFlowy | workspace/notes | BEYU document registry + personal context | AGPL-class (verify exact) | LOCAL_FREE | **REJECT** (as registry) | Would become a competing document/knowledge master; only isolated UI ideas are REFERENCE |
| SYSTRAN/faster-whisper | speech recognition | Voice architecture exists (prior cycle) | MIT (weights separate) | LOCAL_FREE | **DEFER** | No audio pipeline/hardware verification possible here |
| snakers4/silero-vad | voice activity detection | `src/lib/noelia/voice/vad.ts` interface | MIT | LOCAL_FREE | **DEFER** | Same |
| hexgrad/kokoro | speech synthesis | TTS interface exists | Apache-2.0 (weights separate) | LOCAL_FREE | **DEFER** | Same |
| Qwen3-TTS | advanced speech synthesis | — | **UNVERIFIED — repository not confirmed** | UNKNOWN → blocked | **DEFER/REJECT** | Programme requires verifying the exact repository/weights; unverified ⇒ blocked by policy |
| OpenWhispr | voice interaction | Existing voice turn assembler | **UNVERIFIED** | UNKNOWN → blocked | **REJECT for now** | Unverified upstream + cloud dependency risk |
| VoiceStudio | audio production | — | **UNVERIFIED (software + weights)** | UNKNOWN → blocked | **DEFER** | Media production is out of scope for this wave |
| opf/openproject | work packages, Gantt | Ujenzi OS project records (partial) | GPL-3.0 | SELF-HOSTED (hardware cost) | **DEFER** | Adapter-only; BEYU must keep approval authority; no adapter built |
| chatwoot/chatwoot | support/chat inbox | None | MIT (verify edition) | SELF-HOSTED / FREE_HOSTED — UNKNOWN | **DEFER** | Identity/consent/records boundary must be designed first |
| calcom/cal.com | scheduling | Health OS appointments (authoritative) | AGPL-3.0 (verify) | SELF-HOSTED | **DEFER** | Duplicate appointment-master risk; Health OS remains authoritative |
| Comfy-Org/ComfyUI | visual generation | None | **GPL-3.0** | LOCAL_FREE but GPU | **REJECT** | Copyleft + GPU dependency conflicts with the deployment profile |
| Wan-Video/Wan2.2 | video generation | None | UNVERIFIED (weights separate) | UNKNOWN | **REJECT** (deferred indefinitely) | GPU-only, heavy, no justified use case now |
| Cap (screen recording) | media workflow | None | **UNVERIFIED repository** | UNKNOWN | **REJECT for now** | Cannot verify upstream or licence |
| OpenSEO (exact repo unconfirmed) | SEO intelligence | `scripts/seo/*` validators | **UNVERIFIED** | UNKNOWN | **DEFER** | Existing in-repo validation retained; paid data providers disabled |
| HKUDS/CLI-Anything | engineering automation | None | **UNVERIFIED** | UNKNOWN | **DEFER** | Would need allowlisting, sandboxing, audit; research only |
| storytold/craft-anything | computer-use | None | **UNVERIFIED** | UNKNOWN | **DEFER** | Do not grant shell/GUI control to any agent |
| NVIDIA NOCA | computer use | None | **UNVERIFIED** | UNKNOWN | **DEFER** | Hardware + licence unverified |
| JARVIS / OpenJarvis | agent orchestration reference | HIVE | — | — | **REFERENCE** | Architecture inspiration only; must not become an orchestrator |
| Temporal / LangGraph | workflow orchestration | HIVE + `workflows.ts` | — | — | **REJECT** | Competing orchestrator |
| open-policy-agent/opa | policy engine | `src/lib/authz*` + zero-cost policy | Apache-2.0 | LOCAL_FREE | **REJECT** | Competing policy authority |
| graphiti / apache-age / networkx | graph memory | `cognitive/knowledge-graph.ts`, World Model | Apache-2.0 / Apache-2.0 / NOASSERTION | LOCAL_FREE | **REJECT / DEFER** | Would add a second graph or a server extension |
| vectorize-io/hindsight | memory service | BEYU memory modules | NOASSERTION (none detected) | UNKNOWN → blocked | **REJECT** | Competing memory system |
| StatsForecast / PyMC / SimPy / scikit-learn / PyOD | forecasting & ML | New in-repo deterministic engine | Apache-2.0 / NOASSERTION / MIT / BSD-3 / BSD-2 | LOCAL_FREE | **REJECT for this cycle** | A Python service would break single-runtime deployment; needed maths fits in TypeScript |
| promptfoo / Ragas / DSPy / MLflow | evaluation | `cognitive/learning.ts` + `retrieval-bench.ts` | MIT / NOASSERTION / MIT / Apache-2.0 | LOCAL_FREE | **REJECT** | Duplicates the in-repo evaluator; DSPy-style prompt self-modification is ungoverned |
| OpenTelemetry collector | telemetry | `observability.ts` | Apache-2.0 | LOCAL_FREE (backend cost) | **DEFER** | No paid observability wanted; local diagnostics first |

## Integrations actually added in this programme

**None.** No external project was installed, vendored, pinned as a dependency, or
run. `package.json` and `package-lock.json` remain unchanged in this cycle.

That is a deliberate outcome: every candidate was either already present (Ollama),
duplicative (OPA, promptfoo, Temporal), unsafe for the deployment profile (ComfyUI,
Wan), unverifiable (Qwen3-TTS, OpenWhispr, Cap, OpenSEO, CLI-Anything, craft-anything,
NOCA), missing prerequisites (PowerSync, MarkItDown), or a governance risk (AppFlowy,
Chatwoot, Cal). A documented REJECT/DEFER is the decision, not a postponement of one.

## Prerequisites that would unlock each DEFER

| Candidate | Unlock condition |
|---|---|
| Ollama live verification | An authorized endpoint + model on adequate hardware; recorded in `NOELIA_MODEL_BENCHMARKS.md` |
| PowerSync | Device registry, local encryption design, client SQLite proof, revocation strategy, self-hosting cost estimate |
| MarkItDown | File-type allowlist, size limits, sandbox boundary, malware scanning, retention rule |
| OpenProject | Adapter contract + confirmation BEYU retains approval authority; Ujenzi OS ownership agreed |
| Chatwoot | Identity/consent mapping; explicit statement that it holds no master data |
| Cal | Written confirmation Health OS keeps the appointment master |
| Voice engines | Hardware + audio fixtures + Kiswahili evaluation set |
| OpenSEO / CLI-Anything / NOCA / craft-anything | Verified upstream + licence + sandbox plan |
