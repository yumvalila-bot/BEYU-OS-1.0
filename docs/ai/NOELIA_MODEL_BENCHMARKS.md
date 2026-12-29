# NOELIA MODEL BENCHMARKS

**Base commit:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66` · **Branch:** `arena/27eca6bc-beyu-os-1-0`
**Status of this document: NO BENCHMARK WAS RUN. Every measurement row is `NOT TESTED`.**

## 1. Why nothing was measured

| Condition | Reality in this environment |
|---|---|
| Local model runtime reachable | **No.** No Ollama endpoint, no served model |
| Hardware | Sandbox: **3.9 GB RAM**, no GPU, no model storage budget |
| Model download authorization | **None granted** — and the programme forbids automatic downloads |
| Model weights licence | **Not verified** for any candidate in this cycle |
| Audio/vision fixtures | Not available for speech or vision evaluation |

Publishing numbers here would be fabrication. The programme explicitly forbids
representing an unverified model capability as measured, so this file records the
*evaluation method* and the *empty result set* instead of inventing results.

## 2. Candidate matrix (assessment, not measurement)

| Candidate | Intended role | Hardware requirement (vendor-documented class) | Feasible on the reference client? | Feasible on a BEYU server? | Weight licence | Decision |
|---|---|---|---|---|---|---|
| `gpt-oss:120b` (user-explored) | heavy reasoning | large datacentre-class GPU / very high RAM | **No** — Galaxy A21s class device is a thin client | Only with dedicated GPU hardware — `UNAVAILABLE` here | **UNVERIFIED** | **DEFER** |
| gpt-oss smaller variants | general reasoning | mid-range GPU or CPU with substantial RAM | No | Plausible on a modest server — `NOT TESTED` | **UNVERIFIED** | **DEFER** |
| Qwen family | reasoning, multilingual, tool calling | mid-range GPU / high RAM depending on size | No | Plausible — `NOT TESTED` | **UNVERIFIED (varies per model)** | **DEFER** |
| Gemma family | general reasoning | mid-range GPU / high RAM | No | Plausible — `NOT TESTED` | **UNVERIFIED (Gemma terms differ from Apache)** | **DEFER** |
| Existing installed models | whatever the operator has | unknown | unknown | unknown | unknown | **UNAVAILABLE** — none observed |

No model is a mandatory dependency. The gateway's provider-independence means the
platform runs without any of them, using deterministic capabilities instead.

## 3. The benchmark that must be run before any model is enabled

Method (fixed, so results are comparable across candidates and releases):

1. **Hardware record:** CPU model, cores, RAM, GPU/VRAM, storage, OS, quantisation.
2. **Runtime record:** Ollama version, exact model tag + digest, context length set.
3. **Task set (deterministic, versioned, synthetic or approved non-sensitive):**
   * *Reasoning:* bounded multi-step arithmetic and constraint questions with known
     answers.
   * *Coding:* small patch-generation tasks scored by executing the repository's own
     tests in a sandbox (never against production).
   * *Tool calling:* structured tool-selection tasks scored against the registered
     capability contract (`default-tools.ts`), including refusal-when-unauthorized.
   * *Structured output:* schema-valid JSON rate against Zod schemas.
   * *Retrieval grounding:* answers must cite retrieval results; measured with
     `npm run eval:retrieval` baselines plus citation accuracy.
   * *Kiswahili:* the same reasoning set translated by a qualified reviewer, scored
     **separately** — no claim of Swahili capability without this.
4. **Metrics:** accuracy, refusal correctness, latency p50/p95, tokens/s, peak RAM,
   VRAM, energy proxy (wall-clock × hardware draw), failure modes.
5. **Route assignment:** a model is used only for the task classes where it beat the
   deterministic baseline or the smaller model, at acceptable latency and cost.

## 4. Routing policy that governs any future result

* One routing service only (`inference-routing.ts` + gateway). No parallel router.
* Largest model is **not** the default: complexity, confidentiality, language,
  context and hardware availability decide, and unavailable models degrade to
  deterministic capability rather than to a paid provider.
* No paid fallback. No uncontrolled external inference. No automatic downloads.
* A model's presence in a registry is **not** evidence it can run: availability is
  probed, not assumed.

## 5. What would change this document

An authorized environment with an Ollama endpoint on adequate hardware. On that
environment, this file is updated with real numbers and the exact model digests, and
the routing table is revised only where the evidence supports it.
