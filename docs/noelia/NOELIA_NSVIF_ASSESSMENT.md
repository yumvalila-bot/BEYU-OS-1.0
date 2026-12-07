# NOELIA Self-Hosted Voice Intelligence Framework (NSVIF) — assessment

**Assessment date:** 2026-12-07 UTC  
**Disposition:** **PARTIAL / NO PROVIDER OR VOICE GATEWAY IMPLEMENTED**  
**Zero-cost rule:** no external inference; no paid dependency, model download, API key, or service was activated.  
**Runtime status:** speech input/output remains `NOT_CONFIGURED`; no actual provider runtime was tested.

This assessment records existing capabilities and blockers. It is not evidence that the voice experience is deployed, that a model is licensed for BEYU commercial use, or that any device can run a model.

## 1. Existing NOELIA/HIVE baseline

- `src/lib/noelia/canonical-identity.ts` remains the one NOELIA identity and already describes voice as a future capability.
- `src/lib/noelia/hive-runtime.ts`, `model-gateway.ts`, `model-lifecycle.ts`, and the existing authentication/authorization path remain the only execution and policy authorities. Voice must submit validated transcript text through that existing path; it must not route directly to specialist tools or providers.
- `src/lib/noelia/cognitive/workforce.ts` defines the existing twelve specialist capability profiles. Speech is a modality, not a thirteenth specialist or another agent registry.
- `src/lib/noelia/voice-architecture.ts` already provides provider-neutral `SpeechInputProvider`, `SpeechOutputProvider`, `VoiceProfile`, `VoiceSession`, and lip-sync interfaces, with default adapters returning `NOT_CONFIGURED`/`NOT_SUPPORTED`.
- `tests/noelia/security/adversarial-ai-security-voice.test.ts` exercises those default/stub contracts. It does not run a recognizer, synthesizer, HTTP voice gateway, or audio UI.
- `src/components/noelia-shell.tsx` has a voice-affordance setting/status surface; no microphone capture, audio upload, transcript-to-HIVE route, or TTS playback pipeline was found. No authenticated voice-specific route exists.
- Existing NOELIA APIs and session authorization can inform future integration, but this work adds no new route and makes no claim about voice-specific GlobalUserID, tenant, RBAC/ABAC, RLS, audit, quota, or audio-isolation enforcement.

## 2. Original NOELIA voice design (specification only)

**Design label:** `NOELIA_ORIGINAL` — Queen Bee. This names a design target, not an installed provider voice, trained checkpoint, or generated voice model.

- Feminine-presenting synthetic voice with warm, mature, composed, clear and professional delivery.
- Moderate pace, natural rhythm and pauses, calm confidence, gentle warmth, and restrained emphasis.
- English and Kiswahili consistency is a target only; it has not been evaluated.
- Entirely original design. No real person is to be cloned or imitated without explicit authorization and consent. Voice biometrics must never be treated as authentication.

Status distinction: voice design is documented; no pretrained voice has been selected/configured; no synthesis voice has been runtime-tested; no NOELIA voice model has been trained or deployed.

## 3. Candidate comparison (research only; not installed)

| Candidate | Source evidence reviewed | License and model-weight position | Runtime/language evidence reviewed | Disposition |
|---|---|---|---|---|
| Faster-Whisper (STT) | [SYSTRAN/faster-whisper](https://github.com/SYSTRAN/faster-whisper), repository metadata reports MIT; README describes Python/CTranslate2, CPU/GPU use, language detection, and model loading. | Software repository metadata: MIT. Checkpoint/weight provenance and the complete transitive runtime/license set were not resolved for a specific approved deployment. | README reports CPU small-model benchmark on an Intel i7-12700K of 1,477 MB RAM at int8 and large-v2 GPU int8 around 2,926 MB VRAM on an RTX 3070 Ti. These are upstream benchmarks, not BEYU measurements and not Android evidence. English and Kiswahili accuracy were not tested. | **BLOCKED** pending model-specific rights, dependency review, hardware profiling, language benchmark and service security design. No package/model installed. |
| Voicebox (speech service/API/MCP candidate) | [agjs/voicebox](https://github.com/agjs/voicebox); README describes a self-hosted Python 3.11 HTTP service with faster-whisper STT and Piper/Kokoro TTS, Docker deployment, transcription/speech endpoints and bearer-key protection for non-loopback binding. README version badge: 0.2.16 at review. The inspected README did not establish that MCP is its orchestration or identity layer. | GitHub repository metadata reports MIT for the software repository. Piper/Kokoro/Whisper checkpoint and bundled model licenses remain separate and unverified; package/container supply-chain review not performed. Voicebox optional OmniVoice CC-BY-NC weights were not installed or used and are excluded from BEYU commercial use absent documented legal clearance. | README describes Docker, CPU-focused configurations and model download/baking at image build. No memory/concurrency measurement, English/Kiswahili quality test, tenant isolation test or runtime test was run. | **BLOCKED** from adoption pending immutable version, transitive/model licensing, auth/audio-retention review, resource tests and isolation wrapper. It could be evaluated later as a subordinate STT/TTS transport only, never as HIVE. |
| Kokoro-82M (TTS) | GitHub search surfaced third-party mirrors/demos; the official model card/weight host was not accessible in this environment. | Model-weight license and commercial-use conditions were not verified. Third-party repository licenses do not establish the model license. | No supported-language list, hardware requirement, latency, quality or Kiswahili evidence was independently verified. | **BLOCKED** until the official weight license/model card and real host sizing are reviewed. No model fetched. |
| Qwen3-TTS (TTS/voice design) | [QwenLM/Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS); repository metadata reports Apache-2.0 for source. README lists 0.6B/1.7B model variants, streaming, voice design and voice cloning. | Source repo license does not by itself prove the downloaded model-weight/voice-data license for the intended commercial use; weight terms were not independently verified. No cloning mode would be enabled. | README lists ten languages: Chinese, English, Japanese, Korean, German, French, Russian, Portuguese, Spanish, Italian; Kiswahili is not listed. It recommends GPU-oriented acceleration for some paths. No local resource or latency test was run. | **BLOCKED** for this use pending weights rights, server sizing and acceptable non-cloning original voice profile. Not an Android runtime assumption. Kiswahili support is not established. |
| Fish Audio (optional external API) | [Fish Audio documentation source](https://github.com/fishaudio/docs) was identified; API pricing/quota/terms could not be established from the accessible repository metadata. | Product/API commercial terms and voice/model rights were not verified. The docs-repository license is not the service/model license. | External API implies data egress and potential charges. Account quota, retention, residency, deletion, and any free API allowance were not verified. No key/API call used. | **BLOCKED / DISABLED** under unknown cost, quota, licensing and privacy terms. No paid fallback. |
| Dograh (voice workflow product) | [dograh-hq/dograh](https://github.com/dograh-hq/dograh); repository metadata/README reports BSD-2-Clause and describes a self-hosted visual voice-agent workflow platform with MCP editing. | Software license metadata: BSD-2-Clause. Its bundled model/provider licenses and full deployment profile were not audited. | README describes its own voice workflows, agents, provider/telephony paths and a quickstart that can establish a public Cloudflare tunnel. No deployment was performed. | **REJECT for orchestration**: its workflow/agent layer duplicates HIVE; public tunnel and independent signup/auth posture need separate hardening. Do not add it as a second orchestrator. |

Source metadata and README statements are upstream claims, not independent audit or runtime evidence. The listed repositories were not cloned, installed, executed, or security-audited. Runtime dependency, license, SBOM, model-card and vulnerability analysis remains outstanding.

## 4. Architecture and security status

| Capability | Status | Evidence/limitation |
|---|---|---|
| Existing provider-neutral voice types | **PARTIAL** | Interfaces and default `NOT_CONFIGURED` adapters exist. No configured STT/TTS implementation. |
| Authenticated audio gateway, validation, quotas and cancellation | **NOT_IMPLEMENTED** | No voice-specific authenticated request, bounded queue, format/duration enforcement, user/tenant quota or cancellation pipeline found. |
| STT to existing NOELIA/HIVE | **NOT_IMPLEMENTED** | No speech endpoint passes a transcript through current identity, authorization, classification and gateway. |
| TTS from existing NOELIA response | **NOT_IMPLEMENTED** | No production adapter or authenticated response audio path. Text-only output is existing. |
| Website/mobile microphone and playback | **NOT_IMPLEMENTED** | Existing voice affordance/status is not audio capture or playback. No mobile-device verification. |
| Original voice profile | **PARTIAL** | A target voice design is specified above; no pretrained voice is selected, configured or trained. |
| English evaluation | **NOT_IMPLEMENTED** | No dataset/evaluation harness, transcription accuracy, synthesis intelligibility or latency result. |
| Kiswahili evaluation | **NOT_IMPLEMENTED** | No language-specific test or quality evidence. A multilingual label is insufficient. |
| Authentication, tenant isolation, RLS and audio privacy | **BLOCKED** | No voice data path exists to test. Future design must inherit existing authenticated context, avoid client-supplied tenant scope, keep audio persistence off, delete temporary data, and never log raw audio/transcripts. |
| Provider health/readiness | **NOT_IMPLEMENTED** | `NOT_CONFIGURED` stubs exist; no `READY` status based on actual model load and end-to-end test. |
| Self-host deployment | **NOT_IMPLEMENTED** | No voice server, worker, TLS ingress, resource limit, queue, health monitor, or deployment manifest exists. |

The Galaxy A21s (approximately 4 GB RAM / 64 GB storage per task brief) should be treated as an authenticated client/lightweight test endpoint only. No device profiling was performed. A separate capable server would be needed for heavier local models, and its compute, storage, bandwidth, electricity and maintenance costs would still require approval even if software and model weights were free.

## 5. Privacy and zero-cost gates

- Audio persistence must default off; delete request audio immediately after processing; do not train or clone from user recordings; retain transcripts only with explicit consent, bounded retention, classification and access policy.
- Audio/transcripts are untrusted inputs. Run existing authentication and policy gates before HIVE; recognized speech grants no permission. Consequential operations continue to require current approval workflows.
- No browser/provider secrets, arbitrary endpoint selection, unauthenticated public binding, cross-tenant object lookup, audio URLs without session authorization, or sensitive telemetry.
- External STT/TTS remains disabled. Unknown API costs, account quotas, weight license, retention or data residency means deny. No paid fallback or billing activation.
- This assessment made no provider call, model download, API-key use, production configuration change, deployment, or database operation.

## 6. Smallest safe next implementation increment

1. Approve a specific self-hosted server target, owner, network boundary, resource budget and model-weight/license evidence. The phone is not the inference server by default.
2. Pin one STT/TTS candidate and dependency/model artifacts; complete SBOM, license and vulnerability review before installation. Measure memory, CPU/GPU, latency and concurrency on the chosen hardware.
3. Design a server-only authenticated audio route that derives GlobalUserID/tenant/entity from the existing session, validates MIME/signature/encoding/size/duration, applies rate limits and queues, stores no raw audio by default, and returns no cross-session audio reference.
4. Route normalized transcript through the existing NOELIA endpoint/HIVE. Preserve the existing text response if synthesis fails. Add negative tests for unauthenticated, oversized, malformed, cross-tenant, SSRF, prompt-injection and unauthorized-action cases before adding a client microphone control.
5. Run clearly separated mock, local-service integration, actual provider runtime, language-quality and device tests. Only report `READY` after a real model loads and the approved end-to-end path passes.

No part of this checklist is claimed complete by this assessment.
