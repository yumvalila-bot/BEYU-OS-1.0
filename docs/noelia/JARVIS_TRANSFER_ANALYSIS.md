# JARVIS → NOELIA Transfer Analysis

**Mission:** X10THINK — Complete JARVIS-to-NOELIA System Transformation
**Sources (verified, full local clones, depth 1):**
- `github.com/adewaskar/jarvis` — MIT, © 2026 Aditya Dewaskar (`/tmp/jarvis-repo`, 69 files)
- `github.com/open-jarvis/OpenJarvis` — Apache-2.0 (`/tmp/openjarvis-repo`)

All claims below cite files that were read in this repository, not README
aspirations. Where README and source disagree, the source wins and the
disagreement is recorded.

---

## 1. Method — the 15-point feature lens

Every candidate capability was scored against the same 15 points:

1. **Function** — what it actually does (source-verified)
2. **Maturity** — tested? documented? demo-grade?
3. **Architecture fit** — fits BEYU's constitutional model (one identity, one HIVE, registry authority)?
4. **Data path** — where bytes go (browser / bridge / cloud / local)
5. **Governance overlap** — duplicates an existing BEYU authority?
6. **Security surface** — new attack surface, credentials, SSRF, shell?
7. **Licensing** — can BEYU lawfully adopt it?
8. **Dependency cost** — new packages, runtimes, services, money?
9. **Verification cost** — can it be proven here (sandbox, no browsers, no devices)?
10. **Healthcare interaction** — does it touch NHVI safety boundaries?
11. **Maintainability** — BEYU-owned code vs vendored blob?
12. **User value** — what improves for the NOELIA user?
13. **Reversibility** — can it be removed cleanly?
14. **Transfer class** — REUSE / ADAPT / REIMPLEMENT / REFERENCE / REJECT
15. **Destination** — exact BEYU path (or "reference only")

### Transfer classes

| Class | Meaning |
|---|---|
| REUSE | Take the code essentially as-is (license permits, no arch conflict) |
| ADAPT | Re-implement the idea against BEYU contracts, citing the source |
| REIMPLEMENT | Rebuild from the requirement, using JARVIS only as behavioural evidence |
| REFERENCE | Keep as documented knowledge; no code transfer |
| REJECT | Deliberately not adopted; reason recorded |

---

## 2. Complete JARVIS functionality catalogue (source-verified)

### 2.1 Frontend (`src/`)

| Area | Files (LOC) | What it actually does |
|---|---|---|
| Composition | `App.tsx` (709) | Mode machine (wake/command/guard/deaf), idle timeouts, keyboard shortcuts, camera capture dispatch, turn bookkeeping |
| State | `store.ts` (464) | Zustand store: Phase, Turn, Panel, Blade, UiState/UiPatch (model-redresses its own UI), phase colours |
| Config | `config.ts` (304) | Strict `str/choice/flag` env readers (typo → loud warning), BACKEND bridge/direct, TTS engine, MCP server list, **WAKE_ENGINE porcupine/speech** |
| Voice loop | `voice.ts` (831) | Single lifelong recogniser; 4 modes; **turn assembler** (`holdFor`: continuation words, override words, settle/continue/max hold); **echo filter** (`isEcho` bag-of-words vs `speakingNow`); wake regex with mis-transcription alternates (travis/jervis); self-guard 350 ms; `diag` object published on `window.__voice` |
| VAD | `vad.ts` (273) | Energy gate with hysteresis (FLOOR_UP/DOWN, TRIGGER/GUARD/RELEASE), `setGuard` echo bar, live meter |
| STT/TTS | `tts.ts` (784), `audio.ts` (64), `fillers.ts` (201) | speechSynthesis + ElevenLabs + Kokoro (ONNX, in-browser) with auto-latch fallback chain; `speakingNow/speakingSince` for echo; speaking fillers |
| Capabilities | `capabilities.ts` (78) | Boot probe of bridge `GET /health` → picks Scribe vs browser STT, ElevenLabs vs system voice |
| Direct brain | `anthropic.ts` (185) | Browser→Claude API (`dangerouslyAllowBrowser`), `pause_turn` continuations bounded to 3, **active-stream abort on barge-in** (stops billing) |
| Bridge client | `bridge.ts` (503) | WS protocol (ask/reply/text/tool/panel/blade/ui/capture/ready/error), reconnect with backoff, `ConnectionState` watchables |
| Camera | `camera.ts` (334) | Refcounted `holdCamera()` (closes at zero), 10 s rolling buffer at 6 fps, contact-sheet grid, JPEG frame grab |
| Hands | `hands.ts` (953) | MediaPipe landmarks, gestures (point/pinch/frame/open/fist/peace), **One Euro filter** (`oneEuro.ts`, 125) |
| Clap wake | `clap.ts` (167) | Transient detector: quiet-before + instant-rise + fast-collapse (not loudness alone) |
| Music/SFX | `music.ts` (248), `sfx.ts` (299) | Boot/ambient/ducking audio bed |
| Kokoro | `kokoro.ts` (147) | In-browser neural TTS loader (measured slower-than-realtime → not default) |
| UI | `Blades.tsx` (734), `Hud.tsx` (341), `Panels.tsx` (205), `Boot.tsx` (243), `Diagnostics.tsx` (132), `Suggestions.tsx` (60), `sanitise.ts` (285), `Pointer/Effects/Ignition/GestureGuide` | HUD, boot ceremony, **model-authored panel HTML sanitised** (DOMPurify + class allowlist + embed-host allowlist + CSP), diagnostics panel (D key: "why can't he hear me"), rotating idle suggestions |
| Scene | `scene/Core.tsx` (285), `Orbits` (244), `Particles` (141), `Scene` (240) | Three.js reactor, orbiting objects, particle field — the Iron Man look |
| CSP | `index.html` | Per-directive CSP incl. `wasm-unsafe-eval`, frame/img/media restricted to self + bridge |

### 2.2 Bridge (`bridge/`, Node)

| File (LOC) | What it actually does |
|---|---|
| `server.mjs` (1604) | WS+HTTP server: loopback bind, Host allowlist (DNS-rebinding defence), Origin allowlist, `PreToolUse` hook enforcement, MCP server allowlist (`JARVIS_MCP_SERVERS`), account connectors off by default, workspace/file roots, `/health` `/tts` `/stt` `/file` `/img` `/media` (SSRF-guarded media proxy), persona prompts, bounded retries |
| `policy.mjs` (346) | **Two-layer tool gate**: `decideTool(name)` + `checkToolUse(name, input)`; default-deny MCP with read-verb allowlist + effectful-verb veto + exemptions; `builtinTools()` trims ~10 k tokens/turn of unused schemas; path confinement with **symlink resolution** (`resolveReal`), credential dirs/files refused even inside roots; `fetchTargetProblem` = DNS-resolution-aware WebFetch veto |
| `net.mjs` (324) | SSRF gate as its own module (so media and page proxies cannot re-implement it): `blockedAddress` (169.254.169.254, CGNAT, 0.0.0.0/8, v4-mapped unwrap), blocked hostname regexes, per-connection DNS hook, redirect cap (4), streamed bodies, desktop UA |
| `chrome.mjs` (957) | Signed-in Chrome control via native-host pipe (Windows `\\.\pipe\...`, WSL PowerShell relay); write tools constructed only under `allowWrites` |
| `page.mjs` (537), `panels.mjs` (448), `ui.mjs` (494), `vision.mjs` (213) | Page reading; `display` tool → `.hud-*` panels; **7 `ui_*` self-redressing tools** (theme/reactor/orbit/chrome/effect/screen/reset); `look`/`watch` camera tools with request/reply over WS, "no frame stored" contract |
| Tests (4 files) | Network binding/DNS-rebinding/Origin refusal, tool policy (incl. symlink escape, credential refusal), MCP allowlist, WSL relay |

### 2.3 Scripts, build, tests

- `scripts/setup.mjs` — advisory preflight (exits 0; never mutates)
- `scripts/start.mjs` — one-command launcher; **vendors MediaPipe WASM from node_modules** (no CDN = no live supply-chain + CSP-compatible)
- `npm test` → `node --test` (4 suites, no browser needed)
- `npm run lint` → oxlint; `npm run build` → `tsc -b && vite build`

### 2.4 README-vs-source discrepancies (verified)

| README / config claim | Source reality |
|---|---|
| Offline wake word via Porcupine (`WAKE_ENGINE: 'porcupine'`, `@picovoice/porcupine-web` dependency) | **Never imported.** Only `config.ts` mentions it; `voice.ts` wakes on transcript regex. Dead dependency + dead config switch. |
| "Kokoro … four British male voices" | True in `kokoro.ts` (`VOICES`), but measured ~2.2× slower than realtime → deliberately not default (documented in config) |
| Direct mode "deploys as a static site" | True, but `VITE_ANTHROPIC_API_KEY` + MCP tokens ship in the bundle — the config file itself warns this is demo-only |

---

## 3. Classification matrix (feature → decision → destination)

| # | JARVIS feature | Class | Destination (BEYU path) | Status |
|---|---|---|---|---|
| 1 | Turn assembler (segment ≠ thought) | **ADAPT** | `src/lib/noelia/voice/turn-assembler.ts` | **Integrated + tested** |
| 2 | Snapshot-vs-segment STT delivery (settled/interim separation) | **ADAPT** | `voice/session.ts` (`delivery: "snapshot"`) + `noelia-voice-console.tsx` | **Integrated + tested** |
| 3 | Voice response discipline (≤60-word spoken budget) | **ADAPT** | `voice/spoken-budget.ts` | **Integrated + tested** |
| 4 | Two-layer tool policy (name + arguments), default-deny unknowns | **ADAPT** | `policy/advisory.ts` (`classifyToolSideEffect`) | **Integrated + tested** |
| 5 | SSRF gate (scheme/host/IP/metadata/credential refusal) | **ADAPT** | `policy/advisory.ts` (`vetUrlTarget`, `blockedIpLiteral`) | **Integrated + tested** |
| 6 | Path confinement + credential refusal | **ADAPT** | `policy/advisory.ts` (`pathWithinRoots`, lexical; realpath documented as production requirement) | **Integrated + tested** |
| 7 | Query-complexity grading before routing | **ADAPT** (OpenJarvis) | `inference-routing.ts` (`classifyQueryComplexity`, `scoreQueryComplexity`) | **Integrated + tested** |
| 8 | VAD hysteresis + guard meter | **REUSE (already exists)** | `voice/vad.ts` (FLOOR_UP/DOWN, TRIGGER/GUARD/RELEASE adopted in mission 1) | Already existed |
| 9 | Barge-in + speaking echo guard (`speakingNow`/`setGuard`) | **REUSE (already exists)** | `voice/session.ts` (`interrupt`, `setVadGuard`), console wiring | Already existed |
| 10 | Diagnostics-with-reasons (`diag.dropped`) | **REUSE (already exists)** | session `UTTERANCE_IGNORED` reason codes, event history | Already existed |
| 11 | Strict env parsing (`str/choice/flag` with loud typo warnings) | **REFERENCE** | Pattern noted; zero-cost config already narrows flags | Reference only |
| 12 | Capability boot-probe (`GET /health` engine pick) | **REFERENCE → future** | Multimodal gateway already feature-flags; engine probe belongs to a future STT/TTS provider layer | Reference only |
| 13 | Turn-level abort of model streams on barge-in | **REFERENCE → future** | BEYU generation paths are server-side; abort wiring belongs to the streaming provider when voice TTS streams answers | Reference only |
| 14 | Model-authored HUD panels (`.hud-*` + sanitiser) | **REJECT** (for now) | Competing presentation channel vs BEYU console/Holograph; sanitiser pattern documented | Rejected — architecture conflict |
| 15 | `ui_*` model self-redressing tools | **REJECT** | Model mutating the UI is a UX/authority inversion in BEYU (HIVE owns execution; UI state is client-owned) | Rejected |
| 16 | Chrome/Android/phone automation, shell, file write tools | **REJECT** | Unrestricted local action = the exact surface BEYU governance forbids without approval workflows | Rejected |
| 17 | Bridge spawning Claude Agent SDK / `claude` CLI headless | **REJECT** | No model bypasses HIVE; no external agent runtime inside BEYU | Rejected |
| 18 | Direct browser→Anthropic API key path | **REJECT** | Key-in-bundle + frontend authority boundary — prohibited | Rejected |
| 19 | Camera `look`/`watch` tools + contact sheet | **REFERENCE** | Multimodal gateway already has `VISION` modality + camera permission; frame-buffer UX patterns noted for future | Reference only |
| 20 | Hand tracking / clap wake / One Euro filter | **REFERENCE** | Genuinely good signal-processing, but gesture modality is untested hardware territory — no evidence path in sandbox | Reference only |
| 21 | Kokoro / ElevenLabs / speechSynthesis TTS chain | **REFERENCE** | Speech comparison already documented (`NOELIA_SPEECH_TECHNOLOGY_COMPARISON.md`); no paid providers without approval | Reference only |
| 22 | Porcupine offline wake word | **REJECT (as-is)** | Dead code in JARVIS itself (never imported); if BEYU wants offline wake, build it against a real license review | Rejected |
| 23 | Iron Man persona / branding / boot ceremony | **REJECT** | BEYU identity is NOELIA; no Marvel branding (mission-1 constraint) | Rejected |
| 24 | CSP + DOMPurify panel sanitiser | **REFERENCE** | Next.js headers + existing sanitisation remain BEYU's path; pattern recorded | Reference only |
| 25 | OpenJarvis local engines (ollama/gemma_cpp/nexa/apple_fm) | **REFERENCE** | BEYU `local:*` inference kinds already exist; adapters only when a device evidence path exists | Reference only |
| 26 | OpenJarvis learned router + telemetry (PostHog, NVML) | **REJECT** | Third-party telemetry prohibited; learned routing = unauditable for healthcare; heuristic layer transferred instead (#7) | Rejected |
| 27 | OpenJarvis eval harness (scorers/datasets/trackers) | **REFERENCE** | BEYU evaluation-engine + vitest remain the verification path; harness ideas noted for future model QA | Reference only |

---

## 4. Full 15-point analyses (major transfers)

### 4.1 Turn assembler — ADAPT → `src/lib/noelia/voice/turn-assembler.ts`

| Point | Assessment |
|---|---|
| 1 Function | Holds an endpointed STT segment until the words form a finished thought (continuation words, mid-thought punctuation, ≤2-word fragments; override words like "stop" bypass holds) |
| 2 Maturity | Battle-commented in JARVIS (`voice.ts` `makeAssembler`/`holdFor`); ships in production loop |
| 3 Architecture fit | Pure text logic; no authority implications |
| 4 Data path | Browser-local, no bytes leave the machine |
| 5 Governance overlap | None — complements session state machine |
| 6 Security surface | None (pure function + timer) |
| 7 Licensing | MIT — reimplemented from spec with citation, no code copied |
| 8 Dependency cost | Zero new packages |
| 9 Verification cost | Fully unit-testable (done: 14 tests, injected timers/real short timers) |
| 10 Healthcare | Never touches NHVI answers (session gates precede it) |
| 11 Maintainability | Single 190-line file, BEYU-owned |
| 12 User value | "weather in… London" no longer becomes two broken turns |
| 13 Reversibility | Console import removal restores old behaviour |
| 14 Class | ADAPT |
| 15 Destination | `src/lib/noelia/voice/turn-assembler.ts` + console wiring |

### 4.2 Snapshot STT delivery — ADAPT → `voice/session.ts` + console

| Point | Assessment |
|---|---|
| 1 Function | Cumulative recogniser events replace partial state instead of appending; wake phrase re-stripped each time; only finals submit |
| 2 Maturity | JARVIS keeps `settled`/`interim` separate for the same reason (`voice.ts` browser path) |
| 3 Architecture fit | Additive `delivery` field; default "segments" keeps every existing caller/test contract |
| 4 Data path | Browser-local |
| 5 Governance overlap | None |
| 6 Security surface | None |
| 7 Licensing | MIT idea, re-implemented |
| 8 Dependency cost | Zero |
| 9 Verification cost | Unit-tested (7 snapshot tests); **defect found and fixed**: the previous console→session interplay duplicated cumulative interim text into the submitted question (e.g. `"what what's the cash position"`), uncaught because unit tests used idealised segments |
| 10 Healthcare | Cleaner turns = fewer malformed questions to governed pipelines |
| 11 Maintainability | One branch in `onTranscript`, documented on `TranscriptInput` |
| 12 User value | Correct questions; instant wake from interim |
| 13 Reversibility | Field defaults to legacy behaviour |
| 14 Class | ADAPT |
| 15 Destination | `src/lib/noelia/voice/session.ts`, `src/components/noelia-voice-console.tsx` |

### 4.3 Two-layer tool policy — ADAPT → `src/lib/noelia/policy/advisory.ts`

| Point | Assessment |
|---|---|
| 1 Function | Classifies tool names READ/EFFECTFUL/UNKNOWN with default-deny approval recommendation; vets URL arguments; confines path arguments with credential refusal |
| 2 Maturity | JARVIS enforces this via `PreToolUse` with tests incl. symlink escapes |
| 3 Architecture fit | **Advisory only** — `NoeliaToolRegistry` remains the single enforcement point (declaration → RBAC/ABAC → approval → audit). No second gate, no duplicate authority |
| 4 Data path | Pure; no I/O |
| 5 Governance overlap | Complements registry `metadata.sideEffects` (catches mis-declarations) |
| 6 Security surface | Reduces future surface: any future file/URL tool gets an argument vet |
| 7 Licensing | MIT — concepts re-implemented |
| 8 Dependency cost | Zero (node:path/os only) |
| 9 Verification cost | Done: 21 tests (SSRF incl. WHATWG-canonicalised `::ffff:7f00:1`, credentials-in-URL, metadata IP, `.envrc`, home-widened roots) |
| 10 Healthcare | None directly; prevents future tool abuse |
| 11 Maintainability | Pure functions, no DNS/fs — production callers layer realpath + DNS checks (documented) |
| 12 User value | Foundation for safe future browser/file capabilities |
| 13 Reversibility | Unused until a consumer adopts it |
| 14 Class | ADAPT |
| 15 Destination | `src/lib/noelia/policy/advisory.ts` |

### 4.4 Spoken budget — ADAPT → `voice/spoken-budget.ts`

JARVIS enforces ≤60 words by prompt text alone; BEYU adds a deterministic
clamp with sentence-boundary preference and explicit truncation reporting
(never silent, never applied to NHVI healthcare outputs). 6 tests.
Destination: `src/lib/noelia/voice/spoken-budget.ts`.

### 4.5 Query complexity — ADAPT (OpenJarvis) → `inference-routing.ts`

OpenJarvis `complexity.py` grades queries before routing. BEYU already
declared `InferenceTaskComplexity` as a routing input; what was missing was a
deterministic *derivation* from raw text. `scoreQueryComplexity` counts
question/subtask/ordering/analysis signals with an auditable `signals[]` trail
(the OpenJarvis learned router and PostHog telemetry are explicitly rejected as
unauditable/prohibited). 5 tests. Destination: `src/lib/noelia/inference-routing.ts`.

---

## 5. Capability-level gap analysis (JARVIS ⇄ BEYU, verified paths)

### 5.1 Where JARVIS is stronger (genuine gaps for BEYU)

| Capability | JARVIS evidence | BEYU state | Verdict |
|---|---|---|---|
| Pause-aware turn assembly | `voice.ts` `holdFor` | Was punctuation/final/quiet-only (`isTurnComplete`) | **Closed this mission** |
| STT snapshot correctness | `settled`/`interim` split | Console duplicated cumulatives (defect) | **Closed this mission** |
| Argument-level URL/path vets | `policy.mjs` `checkToolUse` | Registry governs declarations, not argument targets | **Closed this mission** (advisory; consumers future) |
| Spoken answer length discipline | SYSTEM_PROMPT ≤60 words | No deterministic clamp | **Closed this mission** |
| Echo/suppression diagnostics with *reasons* | `diag.dropped` | Session `UTTERANCE_IGNORED` reasons | Already existed (mission 1) |
| Diagnostics panel for "can't hear me" | `Diagnostics.tsx` (D key) | Console surfaces mic/phase/error states | Partially existed; richer panel = future |
| Boot capability probing | `capabilities.ts` | Feature flags only | Gap — future STT/TTS provider layer |
| Model-stream abort on barge-in | `anthropic.ts` `active`/`cancel` | Server-side generation has no voice-tied abort yet | Gap — future streaming voice |

### 5.2 Where BEYU is stronger (JARVIS has nothing comparable)

| BEYU capability | Path | JARVIS equivalent |
|---|---|---|
| Single HIVE execution authority | `noelia/hive-runtime.ts`, `multimodal/gateway.ts` | None — model calls tools directly |
| Tool registry with governed contracts (stableId, version, jurisdiction, approval, audit) | `noelia/tool-registry.ts` | Name-verb regex only |
| RBAC/ABAC + tenant scoping on every capability | `authz`, `tenant-scope` | None (local single-user bridge) |
| Full audit envelope (traceId, aiDecisions) | audit + gateway | Terminal log only (`JARVIS_DEBUG`) |
| Zero-cost inference policy + registry-approved routing | `zero-cost-policy.ts`, `inference-routing.ts` | `JARVIS_MODEL` env var |
| NHVI healthcare safety gates (5 configs, 48 tasks, prohibitions, consent) | `healthcare/nhvi.ts` | None |
| Voice permissions (per-modality grants, mic denial) | `multimodal/permissions.ts` | Browser permission only |
| Bounded failure retries → explicit text fallback | `voice/session.ts` | Heartbeat restarts (browser STT only) |
| Evidenced language policy (en/sw evaluated, others recorded untested) | `voice/session.ts` `EVALUATED_LANGUAGES` | Assumes Chrome locale |
| CI, migrations, seeds, governance roles, 6 670-test suite | repo | 4 node-test files |

### 5.3 OpenJarvis secondary assessment (verified)

| Area | Verified source | Assessment |
|---|---|---|
| Model identity | `docs/architecture/intelligence.md`, `src/openjarvis/intelligence/model_catalog.py` | ModelSpec/registry — BEYU registry richer (governance fields) |
| Engine contract | `src/openjarvis/engine/_base.py`, engines: `ollama.py`, `gemma_cpp.py`, `litellm.py`, `cloud.py`, `apple_fm.py`, `nim.py`, `nexa_shim.py`, `multi.py` | Genuine local-inference breadth; adapter candidates only with device evidence |
| Routing | `learning/routing/{complexity,router,heuristic_policy,learned_router}.py` | Heuristic layer **transferred** (§4.5); learned router **rejected** (unauditable) |
| Hardware awareness | `telemetry/energy_{nvidia,amd,apple,rapl}.py`, `gpu_monitor.py`, `agents/hybrid/_energy.py` | Interesting for future local-inference fitness; NVML-based, needs devices we cannot test here |
| Benchmarking | `src/openjarvis/evals/` (scorers, datasets, trackers, skill_benchmark) | Reference for future model QA; BEYU vitest + evaluation-engine remain authority |
| Telemetry | `posthog` dependency, `deploy/posthog` | **REJECT** — third-party telemetry prohibited in BEYU |
| License | Apache-2.0 | Compatible with MIT-derived re-implementations; attribution kept |

---

## 6. Integrated target architecture — 14 logical responsibilities

No duplicate services; every responsibility has exactly one owner:

| # | Responsibility | Owner (BEYU) | Notes |
|---|---|---|---|
| 1 | Identity & session | authz / identity services | JARVIS: none (local shell user) |
| 2 | Conversation state machine | `noelia/voice/session.ts` (+ turn-assembler) | JARVIS `App.tsx` mode logic absorbed |
| 3 | Audio capture / VAD | console + `voice/vad.ts` | |
| 4 | STT/TTS providers | *future provider layer* (flags today) | capability-probe pattern from JARVIS documented |
| 5 | Interaction gateway (modalities) | `multimodal/gateway.ts` | permissions + config |
| 6 | Inference routing | `inference-routing.ts` (+ complexity) | zero-cost + registry |
| 7 | Model execution | model-gateway / ai-platform (via HIVE) | **never** direct browser/CLI |
| 8 | Tool authority | `tool-registry.ts` (+ `policy/advisory.ts` argument vets) | single dispatch point |
| 9 | Memory & knowledge | memory / knowledge-fabric | |
| 10 | Healthcare safety | `healthcare/nhvi.ts` | |
| 11 | Audit & evidence | audit services + `aiDecisions` | |
| 12 | Presentation | console + Holograph (existing) | JARVIS blades/panels/ui_* rejected |
| 13 | Device/browser automation | **out of scope** (rejected class) | requires approval workflow first |
| 14 | Diagnostics | session event history + console surfaces | JARVIS `diag` pattern adopted |

---

## 7. Windows / Android engineering assessment

| Topic | JARVIS evidence | BEYU assessment |
|---|---|---|
| Windows | Native-host pipe `\\.\pipe\claude-mcp-browser-bridge-<user>` (`chrome.mjs`), WSL PowerShell relay, `scripts/start.mjs` works in cmd/PowerShell | JARVIS's Windows work exists **only** to drive Chrome through the Claude extension — rejected class (#16). BEYU web app itself is platform-neutral; no Windows-specific work justified |
| WSL | `test/chrome-wsl.test.mjs` (skipped off-WSL) | Same — bridge-only concern, rejected |
| Android | `android` MCP server (phone screenshots/taps) via Claude Code config | **REJECT**: remote phone control through an unaudited MCP server violates the no-unreviewed-MCP and approval-workflow constraints. Future Android work must be a governed BEYU capability with per-action approval, not a bridge passthrough |
| Mobile BEYU UI | — | Out of scope this mission; existing responsive console unchanged |

---

## 8. Security, licensing and cost audit

### 8.1 Security

- **No secret, key, token or env default changed.** No `.env` edits beyond
  mission-1 flags (already present). No DNS/Vercel/DB/infra changes.
- New code introduces **no network calls, no shell, no filesystem writes** at
  runtime (path vetting is lexical by design; document realpath requirement).
- Rejected surfaces recorded: browser-held API keys, shell tools, MCP
  passthrough, model-authored HTML, model-driven UI mutation.
- JARVIS's SSRF/credential/origin defences were studied and their *concepts*
  re-implemented; BEYU keeps its own transport guards (legal transport tests,
  guarded routes, rate limits).

### 8.2 Licensing

| Source | License | What we took |
|---|---|---|
| adewaskar/jarvis | MIT (© 2026 Aditya Dewaskar) | Ideas/algorithms re-implemented with attribution in file headers; **no source files copied** |
| open-jarvis/OpenJarvis | Apache-2.0 | Heuristic complexity concept re-implemented; attribution in `inference-routing.ts` |
| MediaPipe / Porcupine / Kokoro / ElevenLabs | their terms | **Not adopted** (reference only; Picovoice key would be a paid/free-tier sign-up = external account = not approved) |

### 8.3 Cost

- **$0.00 external spend.** No new paid dependency; `package.json` untouched
  this mission. No API calls added. All verification local (vitest, tsc,
  eslint, next build).

---

## 9. Execution stages (1–9) and safeguards — evidence map

| Stage | Content | Evidence |
|---|---|---|
| 1 | Discovery: full JARVIS tree read (69 files inventoried with LOC; all src/bridge/scripts/tests/config read) | This document §2 |
| 2 | 15-point method applied | §1, §4 |
| 3 | OpenJarvis secondary assessment | §5.3 |
| 4 | Gap analysis with verified paths | §5 |
| 5 | Target architecture, 14 responsibilities, no duplicates | §6 |
| 6 | Implementation (7 modules:5 new + 2 integrated) | §3 status column; tests |
| 7 | Verification (tsc/eslint/build/vitest) | Report §25 |
| 8 | Documentation + final report | This file + `FINAL_REPORT_JARVIS_TO_NOELIA_TRANSFORM.md` |
| 9 | Handover (PR open, no merge/deploy) | Report §27 |

Safeguards honoured: isolated branch `arena/ea3182db-beyu-os-1-0`; no merge;
no deploy; no prod/infra/DNS/billing/secret changes; no new repo; security not
weakened (advisory layer adds refusal paths only); every feature claim carries
source + test evidence; NHVI untouched; synthetic-data rules untouched.

### Acceptance criteria mapping

| Criterion | Status |
|---|---|
| One NOELIA identity | Unchanged — no persona transfer (JARVIS persona rejected) |
| One HIVE authority | Unchanged — no model bypass; advisory layer is not an authority |
| No duplicate services | §6 shows single owner per responsibility |
| Governance preserved | Registry/audit/consent paths untouched |
| Healthcare safety | NHVI untouched; spoken-budget explicitly excludes healthcare outputs |
| Real verification | 796 noelia tests green; tsc/eslint/build green (report §25) |
| Unverified claims | None: every "integrated" row has tests; every rejected row has a reason |

---

## 10. What was deliberately NOT done

- No browser/device testing claims (Playwright blocked in sandbox — unchanged
  from mission 1; console wiring covered by session-level tests + tsc).
- No adoption of JARVIS's Claude Agent SDK bridge, MCP servers, Chrome
  control, camera tools, `ui_*` tools, panels/blades, persona, or paid
  speech providers.
- No OpenJarvis code vendored; no Python runtime added; no PostHog/NVML.
- No merge/deploy; PR stays open for review.
