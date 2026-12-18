/**
 * NOELIA VOICE SESSION — conversation state machine for natural voice.
 *
 * ADAPTED FROM JARVIS (adewaskar/jarvis, MIT) concepts from src/lib/voice.ts
 * and src/lib/fillers.ts, re-implemented against BEYU governance:
 *
 *   - Wake phrase "Hey NOELIA" gates every turn unless the user has explicitly
 *     enabled continuous conversation (which defaults OFF and is a visible,
 *     user-controlled toggle — never implicit).
 *   - Barge-in: a confirmed VAD segment while NOELIA speaks interrupts speech
 *     immediately and returns to listening.
 *   - Turn completion is decided on the WORDS, not the energy: the VAD ends a
 *     segment cheaply, this layer decides whether the thought is finished.
 *   - Speech failure recovery: bounded retries for transcription and provider
 *     failures, then an explicit FALLBACK_TEXT to the text interface — voice
 *     never becomes a single point of failure.
 *   - Language policy: English (en) and Kiswahili (sw) are the evaluated
 *     languages; the architecture carries BCP-47 tags for 90+ languages but
 *     an unsupported tag is RECORDED AS UNTESTED, never silently claimed.
 *
 * The session is pure: no Web Audio, no SpeechRecognition, no fetch. The
 * capture/STT/TTS adapters drive it; tests drive it directly.
 */

import { createVadEngine, type VadConfig, type VadEvent, type VadEngine } from "./vad";

export const VOICE_PHASES = [
  "OFFLINE",
  "IDLE",
  "LISTENING",
  "AWAITING_TRANSCRIPT",
  "THINKING",
  "SPEAKING",
  "UNAVAILABLE",
] as const;

export type VoicePhase = (typeof VOICE_PHASES)[number];

export const MIC_STATUSES = ["OFF", "REQUESTING", "ACTIVE", "DENIED", "ERROR"] as const;
export type MicStatus = (typeof MIC_STATUSES)[number];

/** The evaluated languages. Architecture is BCP-47; claims are evidence-based. */
export const EVALUATED_LANGUAGES = ["en", "sw"] as const;

export type VoiceSessionConfig = {
  wakePhrases: string[];
  continuousConversation: boolean;
  evaluatedLanguages: readonly string[];
  maxTranscriptRetries: number;
  maxProviderRetries: number;
  /** Quiet time after which a non-final transcript completes the turn. */
  turnEndQuietMs: number;
  vad?: Partial<VadConfig>;
};

export const DEFAULT_VOICE_SESSION_CONFIG: VoiceSessionConfig = {
  wakePhrases: ["hey noelia"],
  continuousConversation: false,
  evaluatedLanguages: EVALUATED_LANGUAGES,
  maxTranscriptRetries: 2,
  maxProviderRetries: 1,
  turnEndQuietMs: 1200,
};

export type VoiceSessionEvent =
  | { type: "PHASE_CHANGED"; from: VoicePhase; to: VoicePhase }
  | { type: "MIC_STATUS"; status: MicStatus }
  | { type: "CONTINUOUS_MODE"; enabled: boolean }
  | { type: "WAKE_DETECTED"; utterance: string; language: string }
  | { type: "UTTERANCE_IGNORED"; reason: "NO_WAKE_PHRASE" | "LANGUAGE_UNSUPPORTED" | "EMPTY_UTTERANCE" }
  | { type: "TURN_COMPLETE"; text: string }
  | { type: "SUBMIT"; interactionId: string; question: string; language: string }
  | { type: "INTERRUPT"; from: "SPEAKING" }
  | { type: "SPEECH_START"; text: string }
  | { type: "SPEECH_END" }
  | { type: "TRANSCRIPT_RETRY"; attempt: number; max: number }
  | { type: "PROVIDER_RETRY"; attempt: number; max: number }
  | { type: "FALLBACK_TEXT"; reason: string }
  | { type: "RECOVERED"; to: VoicePhase }
  | { type: "VAD_EVENT"; event: VadEvent };

export type TranscriptInput = {
  text: string;
  final?: boolean;
  /** BCP-47 tag from the STT engine (e.g. "en", "sw-TZ"). Absent = untagged. */
  language?: string;
  /**
   * How `text` relates to what was sent before:
   *
   *   "segments" (default) — each input is a NEW piece of speech; partials
   *     accumulate by appending. This is the segmented-STT contract the
   *     original session and its tests are built on.
   *   "snapshot" — each input is the FULL utterance as the recogniser
   *     currently sees it (cumulative, like Chrome SpeechRecognition events).
   *     The partial state is REPLACED, never appended, and the wake phrase is
   *     re-stripped on every input because it stays in the cumulative text
   *     after wake. Only `final: true` snapshots submit a turn. This is what
   *     the voice console drives — feeding cumulative snapshots into the
   *     append path would duplicate words into the submitted question.
   */
  delivery?: "segments" | "snapshot";
};

export type VoiceSessionState = {
  phase: VoicePhase;
  micStatus: MicStatus;
  continuous: boolean;
  wakeActive: boolean;
  partialTranscript: string;
  language: string;
  transcriptAttempt: number;
  providerAttempt: number;
  interactions: number;
  interruptions: number;
};

/** Normalize a language tag to its primary subtag: "sw-TZ" → "sw". */
export function normalizeLanguage(tag: string | undefined | null): string | null {
  if (!tag) return null;
  const primary = tag.trim().toLowerCase().split("-")[0];
  return /^[a-z]{2,3}$/.test(primary) ? primary : null;
}

/** Case/punctuation-insensitive wake-phrase strip. */
export function stripWakePhrase(
  text: string,
  wakePhrases: readonly string[],
): { matched: boolean; utterance: string } {
  const normalized = text.trim().replace(/\s+/g, " ");
  const lower = normalized.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ");
  for (const phrase of wakePhrases) {
    const needle = phrase.trim().toLowerCase().replace(/\s+/g, " ");
    if (!needle) continue;
    if (lower === needle) return { matched: true, utterance: "" };
    if (lower.startsWith(`${needle} `)) {
      // Re-slice the ORIGINAL text by the character span the wake phrase covers.
      const remainder = normalized.slice(remainderLength(normalized, needle));
      return { matched: true, utterance: remainder.replace(/^[\s,.:;!?—–-]+/, "").trim() };
    }
  }
  return { matched: false, utterance: normalized };
}

/** Length of the wake-phrase prefix inside the original text (approx by lowercasing). */
function remainderLength(original: string, needle: string): number {
  const lowerOriginal = original.toLowerCase();
  const idx = lowerOriginal.indexOf(needle);
  if (idx !== 0) return 0;
  // Skip the wake phrase plus one separator character if present.
  let end = needle.length;
  while (end < original.length && /\s/.test(original[end])) end += 1;
  return end;
}

/**
 * Turn completion from the WORDS (JARVIS assembler insight): a final STT
 * result, terminal punctuation, or a quiet period long enough to treat the
 * utterance as finished.
 */
export function isTurnComplete(
  text: string,
  opts: { final?: boolean; quietForMs?: number; turnEndQuietMs?: number } = {},
): boolean {
  const trimmed = text.trim();
  if (trimmed.length === 0) return false;
  if (opts.final) return true;
  if (/[.!?…]["')\]]?$/.test(trimmed)) return true;
  const quietFor = opts.quietForMs ?? 0;
  const turnEndQuietMs = opts.turnEndQuietMs ?? DEFAULT_VOICE_SESSION_CONFIG.turnEndQuietMs;
  return quietFor >= turnEndQuietMs;
}

export class NoeliaVoiceSession {
  private readonly config: VoiceSessionConfig;
  private readonly listeners: Array<(event: VoiceSessionEvent) => void> = [];
  private readonly history: VoiceSessionEvent[] = [];
  private readonly vad: VadEngine;
  private state: VoiceSessionState;

  constructor(config?: Partial<VoiceSessionConfig>) {
    this.config = { ...DEFAULT_VOICE_SESSION_CONFIG, ...config };
    this.vad = createVadEngine(this.config.vad);
    this.state = {
      phase: "OFFLINE",
      micStatus: "OFF",
      continuous: this.config.continuousConversation,
      wakeActive: false,
      partialTranscript: "",
      language: "und",
      transcriptAttempt: 0,
      providerAttempt: 0,
      interactions: 0,
      interruptions: 0,
    };
  }

  /* ------------------------------- events ------------------------------- */

  on(listener: (event: VoiceSessionEvent) => void): () => void {
    this.listeners.push(listener);
    return () => {
      const idx = this.listeners.indexOf(listener);
      if (idx >= 0) this.listeners.splice(idx, 1);
    };
  }

  /** Every event since construction — the diagnostics/test surface. */
  events(): VoiceSessionEvent[] {
    return [...this.history];
  }

  private emit(event: VoiceSessionEvent): void {
    this.history.push(event);
    for (const listener of [...this.listeners]) listener(event);
  }

  private transition(to: VoicePhase): void {
    if (this.state.phase === to) return;
    const from = this.state.phase;
    this.state = { ...this.state, phase: to };
    this.emit({ type: "PHASE_CHANGED", from, to });
  }

  /* ---------------------------- microphone ------------------------------ */

  micStatus(): MicStatus {
    return this.state.micStatus;
  }

  setMicStatus(status: MicStatus): void {
    if (this.state.micStatus === status) return;
    this.state = { ...this.state, micStatus: status };
    this.emit({ type: "MIC_STATUS", status });
    if (status === "ACTIVE") {
      if (this.state.phase === "OFFLINE") this.transition(this.state.continuous ? "LISTENING" : "IDLE");
    } else if (status === "DENIED" || status === "ERROR") {
      this.transition("OFFLINE");
    }
  }

  /* -------------------------------- VAD --------------------------------- */

  /** Feed a raw capture frame into the shared VAD; surfaces barge-in events. */
  pushVadFrame(energy: number, atMs: number): VadEvent[] {
    const events = this.vad.push(energy, atMs);
    for (const event of events) this.emit({ type: "VAD_EVENT", event });
    if (events.some((event) => event.type === "CONFIRMED") && this.state.phase === "SPEAKING") {
      this.interrupt();
    }
    return events;
  }

  /** Echo guard: raise the VAD trigger while NOELIA is speaking. */
  setVadGuard(on: boolean): void {
    this.vad.setGuard(on);
  }

  meter() {
    return this.vad.meter();
  }

  /* --------------------------- conversation ----------------------------- */

  /**
   * Deliver an STT transcript. In IDLE the wake phrase is required; in
   * LISTENING (an active turn or explicit continuous mode) it is not.
   */
  onTranscript(input: TranscriptInput): void {
    const phase = this.state.phase;
    if (phase !== "IDLE" && phase !== "LISTENING" && phase !== "AWAITING_TRANSCRIPT") return;

    const language = normalizeLanguage(input.language);
    if (language !== null && !this.config.evaluatedLanguages.includes(language)) {
      // Never claim support we have not evaluated: ignore and record.
      this.emit({ type: "UTTERANCE_IGNORED", reason: "LANGUAGE_UNSUPPORTED" });
      return;
    }

    const text = input.text.trim();
    if (text.length === 0) {
      this.emit({ type: "UTTERANCE_IGNORED", reason: "EMPTY_UTTERANCE" });
      return;
    }

    if ((input.delivery ?? "segments") === "snapshot") {
      this.onSnapshot({ ...input, text });
      return;
    }

    if (phase === "AWAITING_TRANSCRIPT") {
      this.state = { ...this.state, transcriptAttempt: 0 };
      this.submitTurn(text, language ?? this.state.language);
      return;
    }

    if (phase === "IDLE") {
      const { matched, utterance } = stripWakePhrase(text, this.config.wakePhrases);
      if (!matched) {
        this.emit({ type: "UTTERANCE_IGNORED", reason: "NO_WAKE_PHRASE" });
        return;
      }
      this.state = { ...this.state, wakeActive: true };
      this.emit({ type: "WAKE_DETECTED", utterance, language: language ?? "und" });
      if (utterance.length === 0) {
        this.transition("LISTENING");
        return;
      }
      if (isTurnComplete(utterance, { final: input.final, turnEndQuietMs: this.config.turnEndQuietMs })) {
        this.submitTurn(utterance, language ?? "und");
      } else {
        this.state = { ...this.state, partialTranscript: utterance, language: language ?? "und" };
        this.transition("LISTENING");
      }
      return;
    }

    // LISTENING — an active turn (wake already satisfied this conversation).
    const combined = this.state.partialTranscript
      ? `${this.state.partialTranscript} ${text}`.trim()
      : text;
    if (isTurnComplete(combined, { final: input.final, turnEndQuietMs: this.config.turnEndQuietMs })) {
      this.submitTurn(combined, language ?? this.state.language);
    } else {
      this.state = { ...this.state, partialTranscript: combined, language: language ?? this.state.language };
    }
  }

  /**
   * Snapshot delivery (see TranscriptInput.delivery). `text` is the complete
   * utterance the recogniser currently holds — cumulative across interim
   * events — so the wake phrase is re-stripped every time (it remains in the
   * snapshot after wake) and partial state is replaced, never appended.
   * Turns submit only on `final: true`; interim snapshots exist for instant
   * wake detection and live captions.
   */
  private onSnapshot(input: { text: string; final?: boolean; language?: string }): void {
    const phase = this.state.phase;
    const language = normalizeLanguage(input.language);
    const { matched, utterance } = stripWakePhrase(input.text, this.config.wakePhrases);

    if (phase === "IDLE") {
      if (!matched) {
        this.emit({ type: "UTTERANCE_IGNORED", reason: "NO_WAKE_PHRASE" });
        return;
      }
      this.state = { ...this.state, wakeActive: true };
      this.emit({ type: "WAKE_DETECTED", utterance, language: language ?? "und" });
      if (utterance.length === 0) {
        this.transition("LISTENING");
        return;
      }
      if (input.final) {
        this.submitTurn(utterance, language ?? "und");
        return;
      }
      this.state = { ...this.state, partialTranscript: utterance, language: language ?? "und" };
      this.transition("LISTENING");
      return;
    }

    // LISTENING or AWAITING_TRANSCRIPT — the snapshot is authoritative.
    if (input.final) {
      if (utterance.length === 0) {
        this.state = { ...this.state, partialTranscript: "" };
        return;
      }
      this.state = { ...this.state, partialTranscript: "" };
      this.submitTurn(utterance, language ?? this.state.language);
      return;
    }
    this.state = { ...this.state, partialTranscript: utterance, language: language ?? this.state.language };
    if (phase === "AWAITING_TRANSCRIPT") this.transition("LISTENING");
  }

  /** The capture layer reports a completed VAD segment: await transcription. */
  segmentCaptured(): void {
    if (this.state.phase !== "LISTENING") return;
    this.transition("AWAITING_TRANSCRIPT");
  }

  /** Non-final transcript plus quiet time: the turn may be complete. */
  checkTurnQuiet(quietForMs: number): void {
    if (this.state.phase !== "LISTENING" || this.state.partialTranscript.length === 0) return;
    if (isTurnComplete(this.state.partialTranscript, { quietForMs, turnEndQuietMs: this.config.turnEndQuietMs })) {
      this.submitTurn(this.state.partialTranscript, this.state.language);
    }
  }

  private submitTurn(question: string, language: string): void {
    this.state = {
      ...this.state,
      partialTranscript: "",
      language,
      interactions: this.state.interactions + 1,
      transcriptAttempt: 0,
      providerAttempt: 0,
    };
    this.emit({ type: "TURN_COMPLETE", text: question });
    this.transition("THINKING");
    this.emit({
      type: "SUBMIT",
      interactionId: `voice-${this.state.interactions}`,
      question,
      language,
    });
  }

  /* ------------------------- speech (TTS) output ------------------------ */

  /** NOELIA begins speaking a response. */
  speak(text: string): void {
    if (this.state.phase !== "THINKING") return;
    this.transition("SPEAKING");
    this.setVadGuard(true);
    this.emit({ type: "SPEECH_START", text });
  }

  /** TTS finished normally. */
  speechEnded(): void {
    if (this.state.phase !== "SPEAKING") return;
    this.setVadGuard(false);
    this.emit({ type: "SPEECH_END" });
    this.transition(this.state.continuous ? "LISTENING" : "IDLE");
    this.state = { ...this.state, wakeActive: this.state.continuous };
  }

  /**
   * Barge-in: the user talks over NOELIA. Also callable directly by the UI
   * (a tap on the microphone while speaking).
   */
  interrupt(): void {
    if (this.state.phase !== "SPEAKING") return;
    this.setVadGuard(false);
    this.state = { ...this.state, interruptions: this.state.interruptions + 1, partialTranscript: "" };
    this.emit({ type: "INTERRUPT", from: "SPEAKING" });
    this.transition("LISTENING");
  }

  /* --------------------------- failure recovery -------------------------- */

  /** STT failure while awaiting a transcript: bounded retries, then text fallback. */
  failTranscript(reason: string): void {
    if (this.state.phase !== "AWAITING_TRANSCRIPT") return;
    const attempt = this.state.transcriptAttempt + 1;
    if (attempt <= this.config.maxTranscriptRetries) {
      this.state = { ...this.state, transcriptAttempt: attempt };
      this.emit({ type: "TRANSCRIPT_RETRY", attempt, max: this.config.maxTranscriptRetries });
      return;
    }
    this.failToText(reason);
  }

  /** Provider/network failure while thinking: bounded retries, then text fallback. */
  failProvider(reason: string): void {
    if (this.state.phase !== "THINKING") return;
    const attempt = this.state.providerAttempt + 1;
    if (attempt <= this.config.maxProviderRetries) {
      this.state = { ...this.state, providerAttempt: attempt };
      this.emit({ type: "PROVIDER_RETRY", attempt, max: this.config.maxProviderRetries });
      return;
    }
    this.failToText(reason);
  }

  private failToText(reason: string): void {
    this.state = { ...this.state, partialTranscript: "", transcriptAttempt: 0, providerAttempt: 0 };
    this.transition("UNAVAILABLE");
    this.emit({ type: "FALLBACK_TEXT", reason });
  }

  /** Explicit recovery (user action or successful health probe) from UNAVAILABLE. */
  recover(): void {
    if (this.state.phase !== "UNAVAILABLE") return;
    const to = this.state.micStatus === "ACTIVE"
      ? (this.state.continuous ? "LISTENING" : "IDLE")
      : "OFFLINE";
    this.transition(to);
    this.emit({ type: "RECOVERED", to });
  }

  /* ----------------------- continuous conversation ----------------------- */

  /**
   * Explicit user control. Continuous conversation is NEVER enabled by
   * default and never enabled by the runtime on the user's behalf.
   */
  setContinuous(enabled: boolean): void {
    if (this.state.continuous === enabled) return;
    this.state = { ...this.state, continuous: enabled };
    this.emit({ type: "CONTINUOUS_MODE", enabled });
    if (enabled && this.state.micStatus === "ACTIVE" && this.state.phase === "IDLE") {
      this.transition("LISTENING");
      this.state = { ...this.state, wakeActive: true };
    }
    if (!enabled && this.state.phase === "LISTENING" && !this.state.partialTranscript) {
      this.transition("IDLE");
      this.state = { ...this.state, wakeActive: false };
    }
  }

  /* ------------------------------- status -------------------------------- */

  getState(): VoiceSessionState {
    return { ...this.state };
  }

  /** Visible microphone status for the interface (never hidden). */
  indicator(): { mic: MicStatus; phase: VoicePhase; continuous: boolean; listening: boolean } {
    return {
      mic: this.state.micStatus,
      phase: this.state.phase,
      continuous: this.state.continuous,
      listening: this.state.phase === "LISTENING" || this.state.phase === "AWAITING_TRANSCRIPT",
    };
  }

  dispose(): void {
    this.listeners.splice(0, this.listeners.length);
    this.vad.reset();
    this.transition("OFFLINE");
  }
}
