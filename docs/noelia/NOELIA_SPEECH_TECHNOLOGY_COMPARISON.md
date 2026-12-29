# NOELIA SPEECH TECHNOLOGY COMPARISON (English + Kiswahili)

**Status:** EVALUATION — Mode A (chained) implemented with browser-native
STT/TTS; server/local engines not yet selected. No language support is
claimed beyond what is tested.

---

## 1. Modes

| Mode | Flow | Posture |
|---|---|---|
| **A — Chained (IMPLEMENTED default)** | audio → STT → multimodal gateway → `guarded()` → HIVE → governed answer → TTS | Clear audit trail: one transcript, one governed decision record (`ai.noelia.multimodal` audited), one TTS rendering. |
| **B — Real-time speech-to-speech** | streaming audio ↔ streaming model | EVALUATED ONLY. Every consequential decision/tool call must still pass HIVE; no speech model may become an execution authority. Deferred until Mode A is production-hardened. |

## 2. STT options

| Option | English | Kiswahili | Latency | Streaming | Offline | Hardware | Licence | Cost | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| **Browser Web Speech API (IMPLEMENTED now)** | Good (Chrome/Edge) | Poor–none (no `sw` model in Chrome; tag may fall back) | Low (server-side Google for Chrome) | Partial (interim results) | No (Chrome) | None | Proprietary runtime; no weights | $0 marginal (bundled with browser) | **Selected for the first increment**: zero dependencies, zero cost, graceful degradation to text. Limitation: Kiswahili not dependable → text fallback covers `sw`. |
| **Faster-Whisper (local, via future adapter)** | Excellent (large-v3) | Moderate — no official Swahili; community models exist, quality unverified | Low on GPU, moderate on CPU | Segmented (word timestamps) | Yes | 2–6 GB RAM (int8 large-v3) / GPU better | MIT (weights: CC BY-NC for some — **verify per model**) | $0 (own hardware) | **Recommended next**: the only credible offline path; must add a governed `AIModelProvider` adapter through `model-gateway.ts` (never a second gateway). Kiswahili quality MUST be benchmarked before any `sw` claim. |
| **Whisper.cpp** | Excellent | Same as above | Moderate CPU | Segmented | Yes | 1–4 GB RAM | MIT | $0 | Equivalent quality class to Faster-Whisper; C++ build adds packaging complexity. Candidate for Android/desktop offline. |
| **Android native SpeechRecognizer** | Good | Depends on OEM/model pack (Samsung may offer sw) | Low | Yes | Partial (on-device packs vary) | None | Platform | $0 | **Recommended for the Android PWA** where available; feature-detect, fall back to text. |
| **Cloud STT (Gemini/live, etc.)** | Excellent | Good (Google supports `sw-KE`) | Low | Yes | No | None | Proprietary | **Billable → fail closed** (`zero-cost-policy.ts` blocks unless a human verifies a genuinely free tier) | Not enabled. Any such provider requires explicit cost authorization. |
| **Kokoro (STT side)** | n/a — Kokoro is TTS | n/a | — | — | — | — | Apache-2.0 (weights per model — verify) | $0 | TTS only; see below. |

## 3. TTS options

| Option | English quality | Kiswahili quality | Streaming/latency | Offline | Hardware | Licence | Cost | Verdict |
|---|---|---|---|---|---|---|---|---|
| **Browser speechSynthesis (IMPLEMENTED now)** | Good | Poor–none (no `sw` voice in most browsers; falls back to any voice) | Chunked | Varies | None | Proprietary runtime | $0 | **Selected for increment 1**: matches "browser-native fallback" mandate. |
| **Kokoro-82M (local)** | Very good | **Not supported** (16 voices, en/ja/zh/es/fr/hi/it/pt only — verify current list) | Fast on CPU | Yes | ~1 GB RAM | Apache-2.0 (weights: verify each) | $0 | Best-quality local English TTS; **cannot serve Kiswahili** — language coverage is the deciding gap. |
| **Qwen3-TTS / similar open multilingual TTS** | Good | Unverified | Streaming possible | Yes (large) | GPU-class for quality | **Verify**: model weights often under bespoke open licences (Qwen licence family) | $0 | Candidate for evaluation; licence review and `sw` benchmark mandatory before adoption. |
| **eSpeak-ng** | Robotic | **Yes — Swahili supported** | Instant | Yes | Tiny (~10 MB) | GPL-3.0 | $0 | Fallback-of-last-resort offline `sw` synth; quality unsuitable as primary. |
| **Cloud TTS (ElevenLabs, Google, etc.)** | Excellent | Google `sw-KE` good | Streaming | No | None | Proprietary | **Billable → fail closed** | Not enabled without explicit cost authorization. Unlicensed voice cloning prohibited. |

## 4. Decision for this increment

1. **Mode A chained** with browser STT + browser TTS, behind
   `NEXT_PUBLIC_NOELIA_VOICE_UI` / `NOELIA_MULTIMODAL_ENABLED`.
2. **Kiswahili:** architecture accepts `sw` end to end (session language
   policy, gateway language tags, UI selector); recognition/synthesis quality
   in-browser is NOT dependable → the text fallback is the guaranteed path and
   no `sw` speech-quality claim is made until a tested engine is selected.
3. **Next speech milestone:** a governed Faster-Whisper STT adapter +
   Kokoro (en) TTS adapter as `AIModelProvider` implementations mounted through
   `defaultGovernedModelProviders()` — zero-cost LOCAL_FREE classification,
   Ollama-style fail-closed config, per-model licence verification recorded
   before activation.
4. **Language architecture:** BCP-47 end to end; evaluated = `en`, `sw`
   (`EVALUATED_LANGUAGES`); 90+ languages possible through providers but
   every additional language requires recognition, terminology, safety and
   conversational-quality testing before it is listed as supported.

## 5. Licence summary (no paid dependencies added)

| Component | Licence | Added in this PR? |
|---|---|---|
| JARVIS reference (vad/voice patterns) | MIT | No code copied — concepts re-implemented (attribution in source headers) |
| OpenJarvis reference | Apache-2.0 | No code copied — architecture patterns only (documented) |
| Browser Web Speech / speechSynthesis | Platform-provided | Used at runtime only |
| Faster-Whisper / Kokoro / Qwen3-TTS | MIT / Apache-2.0 / per-weight — **not yet adopted** | No |
| New npm dependencies | — | **None** (this PR adds zero production dependencies) |
