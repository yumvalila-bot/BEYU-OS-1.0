# NOELIA UNIFIED MULTIMODAL INTERACTION ARCHITECTURE

**Status:** IMPLEMENTED (foundation) · Feature-flagged · Tests passing
**Scope:** X10THINK Noelia Intelligence Upgrade — Phases 2, 4 (partial) and 5
**Governing rule:** ONE NOELIA IDENTITY · ONE HIVE AUTHORITY · ONE SHARED
MULTIMODAL INTERACTION LAYER · MULTIPLE AUTHORIZED CAPABILITIES.

---

## 1. Architecture

```
User / authorized device
        │
        ▼
NOELIA interaction interface
  (text · voice · camera · screen · gesture · spatial · desktop · browser · Android)
        │  explicit, revocable, purpose-bound device consent
        ▼
MULTIMODAL GATEWAY                     ← src/lib/noelia/multimodal/gateway.ts
  · payload validation (shape/size/retention)
  · untrusted-data marking + digest
  · NO model · NO tool · NO database · NO execution authority
        │  GovernedInteraction { execution.authority = "HIVE" }
        ▼
BEYU authentication · consent · authorization · rate limit · audit
  (guarded() — src/lib/api.ts, permission ai:noelia.query)
        │
        ▼
HIVE                                     ← askNoelia() → NoeliaRuntime
  · identity → authz → classification → policy → kill switch → model routing
    → context → execution → output → observability (hive-runtime.ts)
        │
        ▼
Existing specialist workforce (12 profiles) + ONE capability registry
        │
        ▼
Approved model / provider (model-gateway.ts · zero-cost-policy.ts · ollama-provider.ts)
        │
        ▼
Governed response → text · voice (TTS) · visual presentation
```

Workspace separation is preserved: the gateway carries `purpose` and runs
inside the caller's `guarded()` tenant context; no cross-tenant or
personal/enterprise mixing occurs at the interaction layer.

## 2. Components

| Component | Path | Responsibility |
|---|---|---|
| Modality permission ledger | `src/lib/noelia/multimodal/permissions.ts` | Default-deny, explicit grant, purpose binding, revocation, expiry, suspension, visible indicators, retention policy (camera default `NONE`) |
| Multimodal gateway | `src/lib/noelia/multimodal/gateway.ts` | Envelope construction; payload limits; media-byte rejection; untrusted marking; instruction-marker logging (never obeying) |
| Transport validation | `validateInteractionPayload()` (same file) | Defence-in-depth payload checks used by the HTTP surface |
| Feature flag | `src/lib/noelia/multimodal/config.ts` | `NOELIA_MULTIMODAL_ENABLED` fail-closed; strict zod request schema |
| HTTP surface | `src/app/api/v1/ai/noelia/multimodal/route.ts` | Mode A chained endpoint → `guarded()` → `askNoelia()` |
| Voice VAD engine | `src/lib/noelia/voice/vad.ts` | Pure energy VAD (noise floor, hysteresis, echo guard, onset/confirm/silence/cap) |
| Voice session | `src/lib/noelia/voice/session.ts` | Wake phrase "Hey NOELIA", turn taking, barge-in, retries, text fallback, explicit continuous mode, en/sw policy |
| Voice console UI | `src/components/noelia-voice-console.tsx` | Mic status, level meter, wake hint, continuous toggle, STT→gateway→TTS loop, text fallback |
| Adaptive inference router | `src/lib/noelia/inference-routing.ts` | Governed ranking over approved candidates (reuses `zero-cost-policy.ts`) |
| NHVI healthcare configs | `src/lib/noelia/healthcare/nhvi.ts` | Five configurations, workflow catalogues, safety dispositions, consent gates |

All of the above are exported through `src/lib/noelia.ts` (the governed
facade). None of them import a database handle except where they delegate to
existing governed services.

## 3. JARVIS source-to-NOELIA integration matrix

Reference: `github.com/adewaskar/jarvis` (MIT licence, inspected at `main`,
files fetched via `gh api repos/adewaskar/jarvis/contents/...`).

| JARVIS source | JARVIS capability | Decision | NOELIA integration |
|---|---|---|---|
| `src/lib/vad.ts` | Energy VAD, noise floor, hysteresis, echo guard, segment capture | **ADAPTED** | Re-implemented as pure deterministic engine `src/lib/noelia/voice/vad.ts` (same tuning constants: 2.6 trigger, 2.4 guard, 0.6 release, 110/650/20000 ms). No MediaRecorder/DOM; driven by injected frames; unit-tested. |
| `src/lib/voice.ts` | Conversation loop, wake word, assembler, barge-in | **ADAPTED** | `src/lib/noelia/voice/session.ts` — wake phrase "Hey NOELIA", turn completion from words (JARVIS assembler insight), barge-in via VAD confirm, bounded retries with `FALLBACK_TEXT`, continuous mode explicit (default OFF). |
| `src/lib/capabilities.ts` | Boot-time speech engine probe, browser fallback | **ADAPTED** | Capability detection preserved in the voice console: browser STT/TTS used when present, absence degrades to the text fallback with a stated reason. |
| `src/lib/audio.ts` | Shared mic stream + analyser | **ADAPTED (minimal)** | `noelia-voice-console.tsx` opens one `getUserMedia` stream with echo cancellation/noise suppression/auto gain and feeds RMS frames to the shared VAD. |
| `src/lib/fillers.ts` | Natural filler/acknowledgement phrases | **REJECTED (this increment)** | Filler text is presentation sugar; adding untested generated phrasing risks unnatural or misleading speech in governed contexts. Revisit with voice UX testing. |
| `src/lib/tts.ts`, `src/lib/kokoro.ts` | Kokoro local TTS, voice cycling | **EVALUATED, NOT INTEGRATED** | Kokoro weights/licence and local-model packaging are a Phase 9+ decision. Browser `speechSynthesis` is the current TTS (browser-native fallback mandated by the prompt). Licence review required before Kokoro. |
| `src/lib/clap.ts` | Clap-to-interrupt | **REJECTED** | False positives in office/clinical environments; interruption already available via VAD barge-in and the visible control. |
| `src/lib/hands.ts`, `src/ui/Pointer.tsx`, `src/ui/GestureGuide.tsx`, `src/lib/oneEuro.ts` | MediaPipe hand tracking, gesture pointer | **EVALUATED, NOT INTEGRATED** | Gesture remains an optional modality in the gateway (`GESTURE`/`SPATIAL` kinds exist, default denied). MediaPipe dependency not justified until a gesture use-case ships. |
| `src/scene/*`, `src/ui/Hud.tsx`, `Blades`, `Panels`, `Boot`, `Diagnostics`, `Effects`, `Suggestions` | Three.js holographic HUD | **REJECTED as competing renderer** | NOELIA already owns a holographic/WebGL stack (`src/lib/viz/holograph.ts`, `src/lib/viz/webgl/*`, `src/lib/noelia/3d-architecture.ts`, `src/app/api/v1/viz/*`, `tests/viz/holograph-canon.test.ts`). Extending JARVIS's renderer would create a second visual identity. Distinctive NOELIA identity preserved; Marvel/Iron Man branding not copied. |
| `bridge/server.mjs`, `policy.mjs`, `net.mjs`, `page.mjs`, `chrome.mjs`, `panels.mjs`, `ui.mjs` | Local HTTP bridge, Chrome automation, MCP | **REJECTED (security)** | Unrestricted shell/filesystem switches, publicly exposed local bridge and direct model-to-tool execution violate BEYU governance (HIVE-only dispatch, `tool-registry.ts`). Safe pattern retained conceptually: policy-first, allowlist, fail-closed — mirrored in the gateway's deny-first design. |
| `bridge/vision.mjs` | Frame capture for vision model | **ADAPTED (concept)** | Camera flows through the gateway as `FRAME_DESCRIPTOR` only: raw bytes rejected (`RETENTION_VIOLATION`), default retention `NONE`, explicit grant required. |
| `src/lib/anthropic.ts` + Claude Agent SDK runtime | Second intelligence runtime | **REJECTED (constitutional)** | One identity, one authority: NOELIA/HIVE only. No second model runtime introduced. |
| Wake-word offline models | Offline wake word | **NOT ASSUMED** | JARVIS's implementation was inspected: wake detection runs on the transcript stream, not an offline keyword model. NOELIA matches that reality — wake phrase matching is transcript-based (`stripWakePhrase`), browser-native fallback only. |

## 4. OpenJarvis architecture assessment

Reference: `github.com/open-jarvis/OpenJarvis` (Apache-2.0), inspected via
GitHub API (`docs/architecture/intelligence.md`, `docs/architecture/engine.md`,
repo tree, deployment docs).

**Useful patterns adopted (architecture only — no code copied):**

1. **Uniform engine abstraction with `health()`** — mirrored by
   `InferenceCandidate.health` in `inference-routing.ts`; unreachable engines
   are rejected before selection.
2. **Model catalog metadata (parameters, context, resource needs, engines)** —
   mirrored by candidate `resources` (RAM/VRAM) and `capabilities`; local
   runtimes that do not fit the device are rejected (`RESOURCE_INSUFFICIENT`).
3. **Heuristic routing with explicit policy + fallback chain** —
   `selectInferenceRoute()` ranks eligible candidates deterministically and
   falls back to the governed deterministic analyst, never to an unapproved
   runtime.
4. **Auto-discovery of engine models** — recognised as a future extension of
   the governed `modelRegistry` (would require a governed write path; not
   implemented here).

**Patterns NOT appropriate for BEYU:**

- OpenJarvis's independent `ModelRegistry`/`Intelligence` primitive — BEYU
  already has one governed `modelRegistry` + `model-gateway.ts`; a second
  registry would fragment authority.
- Its learning/routing primitive (query analysis + `HeuristicRouter` moving
  model selection into a learning loop) — uncontrolled learning loops require
  BEYU privacy/consent/audit review first; the router here is deterministic
  and policy-driven instead.
- Its persona prompts (`configs/openjarvis/prompts/personas`) — a second
  identity layer; NOELIA is the only canonical identity.
- Full-system-access example configs — incompatible with default read-only,
  fail-closed posture.
- vLLM/SGLang/Pearl-mining deployment tooling — out of scope; cloud-first
  orchestration remains the development strategy, local engines optional.

## 5. Feature flags

| Flag | Default | Effect |
|---|---|---|
| `NOELIA_MULTIMODAL_ENABLED` | off (fail closed) | Exposes `POST /api/v1/ai/noelia/multimodal` |
| `NEXT_PUBLIC_NOELIA_VOICE_UI` | off | Renders the voice console in the NOELIA console |

Documented in `.env.example`. Neither flag grants authority — every request
still passes `guarded()` (authentication, `ai:noelia.query`, rate limit,
audit) and executes through `askNoelia()` → HIVE.

## 6. Evidence

- `tests/noelia/multimodal-gateway.test.ts` — permission default-deny,
  purpose binding, revocation, expiry, indicators, envelope authority,
  media-byte rejection, size limits, injection markers, flag fail-closed,
  strict schema.
- `tests/noelia/voice-vad-session.test.ts` — VAD onset/confirm/silence/
  hysteresis/guard/cap; wake phrase; en/sw evaluation; barge-in; retries;
  fallback; continuous mode.
- `tests/noelia/inference-routing.test.ts` — cost fail-closed, classification
  ceilings, cloud-first, local/offline/resource rules, deterministic fallback.
- `tests/noelia/nhvi-healthcare.test.ts` — five configurations, live-registry
  intersection, safety dispositions, consent gates.
