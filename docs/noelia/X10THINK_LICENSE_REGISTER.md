# X10THINK — LICENSE REGISTER

**Baseline:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66` · **Branch:** `arena/27eca6bc-beyu-os-1-0`
**Licence data captured:** 2026-12-24 (UTC) from the official repositories via the GitHub REST API (`license.spdx_id`).

---

## 1. Licences of what this programme adds

| Artefact | Licence | Provenance |
|---|---|---|
| `src/lib/noelia/embedding-spaces.ts` | BEYU repository licence | **First-party code, no third-party content** |
| `src/lib/noelia/retrieval-core.ts` | BEYU repository licence | First-party code (moved from `knowledge-retrieval.ts`, no behaviour change) |
| `src/lib/noelia/retrieval-bench.ts` | BEYU repository licence | First-party code |
| `src/lib/noelia/analytics/forecasting.ts` | BEYU repository licence | First-party code; the implemented methods (naive, drift, seasonal naive, SES, OLS) are standard textbook techniques, not copied implementations |
| `scripts/noelia/retrieval-benchmark.ts` | BEYU repository licence | First-party code |
| Tests, fixtures, docs | BEYU repository licence | First-party; fixtures are synthetic and contain no institutional data |
| **New third-party dependencies** | **None** | `package.json` and `package-lock.json` are unchanged |

No model weights were added, downloaded, embedded or referenced. No dataset was
imported. No third-party source file was vendored.

---

## 2. Candidate dependencies — licence observations (none adopted)

These were evaluated and **all rejected or deferred** for this cycle (rationale in
`X10THINK_GAP_AND_ADAPTER_PLAN.md` §3). The licence column records what the GitHub
API reported; a `NOASSERTION`/`None` entry means GitHub detected no SPDX licence and
the licence **must be reviewed manually before any future adoption**.

| Candidate | Purpose | `spdx_id` observed | Commercial-use / notes | Decision |
|---|---|---|---|---|
| google/or-tools | LP/MIP, scheduling | Apache-2.0 | Permissive; native toolchain | Not adopted |
| Z3Prover/z3 | SMT solver | **NOASSERTION ("Other")** | UNVERIFIED — manual review required | Not adopted |
| scipy/scipy | numerical statistics | BSD-3-Clause | Permissive | Not adopted |
| PyPortfolio/PyPortfolioOpt | portfolio optimization | MIT | Permissive | Deferred |
| getzep/graphiti | temporal graph memory | Apache-2.0 | Requires LLM + graph backend | Not adopted |
| apache/age | graph extension for PostgreSQL | Apache-2.0 | Server extension — production extension changes prohibited | Not adopted |
| networkx/networkx | graph algorithms | **NOASSERTION** | UNVERIFIED — manual review required | Not adopted |
| ollama/ollama | local LLM runtime | MIT | Permissive; model weights carry **separate** licences | Already integrated; not re-verified live |
| pgvector/pgvector | ANN vector index | **NOASSERTION** | UNVERIFIED — manual review required (commonly distributed under the PostgreSQL licence) | Blocked (extension unavailable) |
| docling-project/docling | PDF/layout parsing | MIT | Permissive; heavy runtime | Deferred |
| PaddlePaddle/PaddleOCR | OCR | Apache-2.0 | Model weights separate; large downloads | Deferred |
| tesseract-ocr/tesseract | OCR | Apache-2.0 | Permissive | Deferred |
| Nixtla/statsforecast | forecasting | Apache-2.0 | Python service | Not adopted (implemented in TS) |
| pymc-devs/pymc | Bayesian inference | **NOASSERTION** | UNVERIFIED — manual review required | Deferred |
| simpx/simpy | discrete-event simulation | MIT | Permissive | Not adopted (scenario engine exists) |
| scikit-learn/scikit-learn | ML baselines | BSD-3-Clause | Permissive | Not adopted |
| yzhao062/pyod | anomaly detection | BSD-2-Clause | Permissive | Deferred |
| promptfoo/promptfoo | LLM evaluation | MIT | Permissive; duplicates in-repo evaluator | Not adopted |
| explodinggradients/ragas | RAG metrics | **NOASSERTION (None detected)** | UNVERIFIED — manual review required | Not adopted |
| stanfordnlp/dspy | prompt optimization | MIT | Permissive; governance concern | Deferred |
| mlflow/mlflow | experiment tracking | Apache-2.0 | Permissive; server component | Not adopted |
| open-telemetry/opentelemetry-collector | telemetry | Apache-2.0 | Permissive; telemetry policy review required | Deferred |
| powersync-ja/powersync-service | offline sync | Apache-2.0 | Permissive code; **hosted component required** for the usual deployment | Deferred |
| vectorize-io/hindsight | memory service | **NOASSERTION (None detected)** | UNVERIFIED; would duplicate memory | Not adopted |
| CesiumGS/cesium | geospatial 3D | Apache-2.0 | Permissive; large client bundle | Deferred |
| Comfy-Org/ComfyUI | generative media | **GPL-3.0** | **Copyleft** — incompatible with the deployment profile | Rejected |
| SYSTRAN/faster-whisper | speech recognition | MIT | Permissive; model weights separate | Deferred |
| snakers4/silero-vad | voice activity detection | MIT | Permissive | Deferred |
| hexgrad/kokoro | speech synthesis | Apache-2.0 | Model weights separate | Deferred |
| opencv/opencv | computer vision | Apache-2.0 | Permissive | Deferred |
| facebookresearch/sam2 | image segmentation | Apache-2.0 | Model weights **non-commercial terms must be re-checked** before use | Deferred |
| open-policy-agent/opa | policy engine | Apache-2.0 | Permissive; would be a second policy authority | Not adopted |

### 2.1 Flags that must survive into the next cycle

1. **`NOASSERTION` is not a licence.** z3, networkx, pgvector, PyMC, Ragas and
   Hindsight must be manually reviewed (full licence text, CLA, model-weight terms)
   before any adoption. GitHub's detector failing is not permission.
2. **Model weights are licensed separately from code.** Ollama (MIT) says nothing
   about the licence of a model it serves; the same applies to PaddleOCR, Whisper,
   Kokoro, SAM 2 and any neural encoder. A candidate embedding model must have its
   weight licence recorded here **before** `registerEmbeddingSpace()` is called for it.
3. **Copyleft is recorded, not softened.** ComfyUI is GPL-3.0 and is rejected on that
   basis, independent of its GPU requirements.
4. **Hosted components imply recurring cost.** PowerSync's code licence does not make
   a hosted sync service free; the zero-cost constitution treats that as `PAID` until
   a self-hosted path is demonstrated.

---

## 3. Offline and telemetry behaviour of what was added

| Question | Answer |
|---|---|
| Does any new code make a network call? | **No.** No `fetch`, no socket, no SDK client. |
| Does any new code phone home or emit telemetry? | **No.** |
| Can the new code run with no internet? | **Yes**, entirely. |
| Does it need a model download? | **No.** |
| Does it need a GPU? | **No.** |
