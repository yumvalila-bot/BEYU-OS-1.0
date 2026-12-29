# NOELIA VOICE ARCHITECTURE

## Status

**INTERACTION LAYER PRESENT IN SOURCE · SPEECH RUNTIMES AND DEVICE BEHAVIOR NOT VERIFIED.**

The conversation layer includes `src/lib/noelia/voice/vad.ts` (energy VAD,
noise-floor handling, hysteresis and segment timing),
`src/lib/noelia/voice/session.ts` (turn taking, interruption, language policy,
bounded retries and text fallback), and a feature-flagged voice console that
routes through the governed multimodal endpoint and HIVE. These are source-level
capabilities with repository tests; they do not prove production speech engines,
real-device performance, or language quality. The provider-neutral interfaces
below remain the contract for future adapters.

A provider-neutral browser capability registry, user-consented Web Speech API
input adapter, and browser `SpeechSynthesis` output adapter are implemented in
`src/lib/noelia/device-speech-adapter.ts` and exposed through the governed
Noelia shell. Speech controls require explicit per-session consent after a warning that
browser/system processing may occur off-device; recognition starts only after a
user action. A transcript is displayed for review and is sent
to the existing authenticated Noelia endpoint only when the user presses Ask.
The app does not invoke `getUserMedia` or persist audio. Browser/system speech
services may nevertheless process audio remotely; offline behavior is
unverified. There is no native Android/iOS wrapper, self-hosted STT/TTS service,
audio gateway, or separate voice endpoint. Only mocked adapter tests have run;
no real browser/device/runtime audio test has been performed. See
[NOELIA_NSVIF_ASSESSMENT.md](./NOELIA_NSVIF_ASSESSMENT.md) for platform, language,
provider/license blockers and verification limits.

## Provider-Neutral Interfaces

### `SpeechInputProvider`
- Input: audio stream or microphone access.
- Output: transcribed text (`string` or `AsyncIterable<string>` for streaming).
- Methods: `startRecording()`, `stopRecording()`, `stream()`, `dispose()`.
- Returns `NOT_CONFIGURED` when no provider is registered.

### `SpeechOutputProvider`
- Input: text + `VoiceProfile`.
- Output: audio stream (`Blob`, `ArrayBuffer`, or `HTMLAudioElement` source).
- Methods: `speak(text, profile)`, `stream(text, profile)`, `stop()`, `dispose()`.
- Returns `NOT_CONFIGURED` when no provider is registered.

### `VoiceProfile`
- Contains: `voice_id`, `language` (BCP-47), `accent` (optional region subtag),
  `gender` (`feminine` / `masculine` / `neutral`), `speaking_rate` (optional),
  `pitch` (optional), `use_case` (optional: `narration`, `conversational`, `educational`, etc.).
- Never hard-codes a vendor identity; the `voice_id` is a provider-neutral reference.

### `VoiceSession`
- Manages the lifecycle of a voice interaction.
- Contains: `sessionId`, `voiceProfile`, `inputProvider`, `outputProvider`,
  `interruptionAllowed`, `streamActive`, `speakingState` (`speaking` / `listening` / `idle` / `interrupted`).
- Provides interruption mechanism: `interrupt()` stops the current output and resets state.

### `LipSyncProvider`
- Input: audio stream or text + timing information.
- Output: viseme sequence (`Array<{viseme: string, durationMs: number}>`).
- Ready for future integration with speech output providers.
- Returns `NOT_SUPPORTED` until configured.

## Browser device-adapter scope (implemented; browser-tested only with mocks)

- `DeviceCapabilityRegistry` reports coarse OS and browser-engine family, browser API feature
  availability, TTS language tags/count, and permission state when the
  Permissions API exposes it. It does not enumerate named devices, persist an
  identifier, request a permission, or fingerprint for tracking. Recognition
  languages, online/offline state, and actual audio hardware readiness remain
  unknown unless an API verifies them (the current Web Speech API does not).
- `BrowserSpeechInputProvider` wraps `SpeechRecognition` and
  `webkitSpeechRecognition`. Use requires a user gesture and session consent
  that browser processing may be remote. The UI shows a recording indicator,
  stop/cancel actions, selected language, and transcript review. It never
  submits a transcript automatically; Ask posts the user-confirmed text through
  the existing governed NOELIA endpoint. No raw `MediaStream`/`MediaRecorder`
  path is implemented.
- `BrowserSpeechOutputProvider` wraps installed `SpeechSynthesis` voices. It
  picks a language-compatible system voice where advertised, applies rate and
  pitch, and refuses to silently substitute another language when an installed
  voice advertises no match. System voices may still use remote processing;
  the device voice is not claimed to be identical to the designed NOELIA voice.
- The routing helper defaults to text-only if the browser API is absent or
  potential network processing is not explicitly accepted. It cannot prove an
  offline service. No self-hosted provider is currently configured, and no
  paid/external BEYU provider fallback exists.
- The adapter tests use simulated browser APIs. Windows/macOS/Linux OS speech
  bindings, Android `SpeechRecognizer`/`TextToSpeech`, iOS Speech/AVFoundation,
  Samsung hardware, audio focus, and actual English/Kiswahili support have not
  been integration-tested. Native wrappers remain future work.

## Design Rules

1. **No vendor lock-in.** Every interface accepts a provider-agnostic contract.
2. **No hard-coded vendor.** The repository does not contain any external
   speech vendor API key, endpoint URL, or vendor-specific SDK initialization.
3. **No fabricated speech.** `SpeechOutputProvider.speak()` does not generate
   synthetic speech from a hard-coded message. It delegates to a registered
   provider or returns `NOT_CONFIGURED`.
4. **State awareness.** Voice sessions distinguish `speaking`, `listening`,
   `idle`, `interrupted`, and `offline` states. The UI (`NoeliaStatus`) reflects
   the voice session state when active.
5. **Accessibility.** Voice interaction provides a text-based alternative
   (`SpeechInputProvider` can be disabled; text input always available).
   Reduced-motion preferences disable non-essential voice-state animations.

## Integration Points

- `Noelia3DCharacter` uses `VoiceSession` and `LipSyncProvider` to drive
  3D facial expressions and animations.
- `NoeliaAvatar` uses `VoiceSession.speakingState` to update the `speaking`
  state indicator.
- `NoeliaPanel` displays voice session status (listening / speaking / idle / interrupted).
- Audit events: `NOELIA_VOICE_SESSION_STARTED`, `NOELIA_VOICE_SESSION_ENDED`,
  `NOELIA_VOICE_INTERRUPT`, `NOELIA_VOICE_STREAM_STARTED`, `NOELIA_VOICE_STREAM_ENDED`,
  `NOELIA_VOICE_ERROR`.

## Original voice design (not a trained or selected voice)

`NOELIA_ORIGINAL` / Queen Bee is an original synthetic voice design target: feminine-presenting, warm, mature, composed, clear, professional, moderately paced, naturally conversational, calmly confident and gently reassuring. It is not a clone or imitation of a real person. English and Kiswahili consistency are targets only; neither has been evaluated here. No pretrained voice has been selected, configured or tested, and no original NOELIA model has been trained or deployed.

## Source of Truth

- Architecture and status: `docs/noelia/NOELIA_VOICE_ARCHITECTURE.md` (this file)
- Candidate and blocker assessment: `docs/noelia/NOELIA_NSVIF_ASSESSMENT.md`
- Session interfaces: `src/lib/noelia/voice-architecture.ts`
- Browser capability/adapter implementation: `src/lib/noelia/device-speech-adapter.ts`
- Mocked browser-adapter tests: `tests/noelia/security/device-speech-adapter.test.ts`
- Stub-contract tests: `tests/noelia/security/adversarial-ai-security-voice.test.ts` (mocks/stubs only; not provider runtime tests)
