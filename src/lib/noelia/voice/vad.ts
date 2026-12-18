/**
 * NOELIA VOICE ACTIVITY DETECTION — pure, environment-agnostic engine.
 *
 * ADAPTED FROM JARVIS (adewaskar/jarvis, src/lib/vad.ts) under MIT licence,
 * re-implemented as a deterministic state machine over (energy, time) frames
 * so it can be unit-tested without Web Audio and driven by any capture
 * pipeline (browser AudioContext, Android, desktop bridge).
 *
 * WHY AN ENERGY VAD AT ALL (the JARVIS insight, preserved)
 *   Browser SpeechRecognition dies silently under always-on use — Chrome
 *   throttles it and nothing you can catch tells you it has gone deaf.
 *   Hearing that a human is speaking is an ENERGY problem, not a language
 *   problem: a running-mean noise floor, a ratio threshold above it, and a
 *   hysteresis gate. Detection is instant and local — that is what makes
 *   barge-in feel natural.
 *
 * WHAT WAS KEPT FROM JARVIS
 *   - Ratio threshold over an adaptive noise floor (TRIGGER_OVER_FLOOR).
 *   - Echo guard: while NOELIA speaks, the trigger bar rises (GUARD_BOOST)
 *     so speaker leakage through echo cancellation is not read as the user.
 *   - Onset pre-roll: recording starts on the first crossing, before the
 *     segment is confirmed, so the first phoneme is not clipped.
 *   - Hysteresis release (RELEASE_RATIO): one dip mid-word never cuts a
 *     sentence in half.
 *   - Fast-up/slow-down floor adaptation (FLOOR_UP / FLOOR_DOWN).
 *   - START_MS confirmation (rejects knocks/clicks), SILENCE_MS segment end,
 *     MAX_MS hard cap.
 *
 * WHAT CHANGED
 *   - Pure function of injected frames; no MediaRecorder, no DOM, no globals.
 *   - Segment end is NOT turn end: a layer above decides whether the thought
 *     is finished, from the words (see session.ts), exactly as JARVIS does
 *     with its assembler.
 */

export type VadConfig = {
  /** How far above the noise floor the signal must rise to count as speech. */
  triggerOverFloor: number;
  /** Extra multiplier while NOELIA speaks (echo guard). */
  guardBoost: number;
  /** Falling back below trigger×this ends the segment (hysteresis). */
  releaseRatio: number;
  /** Sustained energy for this long confirms speech rather than a knock. */
  startMs: number;
  /** Quiet for this long ends the SEGMENT (not the turn). */
  silenceMs: number;
  /** Nobody speaks one segment this long; cut it. */
  maxMs: number;
  /** Floor adaptation rates: slow upward, fast downward. */
  floorUp: number;
  floorDown: number;
  floorMin: number;
  /** Smoothing applied to raw frame energy. */
  smoothing: number;
};

export const DEFAULT_VAD_CONFIG: VadConfig = {
  triggerOverFloor: 2.6,
  guardBoost: 2.4,
  releaseRatio: 0.6,
  startMs: 110,
  silenceMs: 650,
  maxMs: 20_000,
  floorUp: 0.0008,
  floorDown: 0.02,
  floorMin: 0.0015,
  smoothing: 0.5,
};

export type VadEventType = "ONSET" | "CONFIRMED" | "BLIP" | "SEGMENT_END";

export type VadEvent = {
  type: VadEventType;
  /** Frame time in ms (engine clock). */
  atMs: number;
  /** Segment duration for SEGMENT_END; 0 otherwise. */
  durationMs?: number;
  /** Whether the segment was cut by the MAX_MS cap. */
  capped?: boolean;
};

export type VadMeter = {
  energy: number;
  floor: number;
  threshold: number;
  speaking: boolean;
  /** 0..1 smoothed input level for the microphone indicator/orb. */
  level: number;
};

export type VadEngine = {
  /** Feed one frame; returns events triggered by this frame. */
  push(energy: number, atMs: number): VadEvent[];
  /** Raise the trigger bar while NOELIA speaks (echo guard). */
  setGuard(on: boolean): void;
  /** Reset segment state (keeps the learned noise floor). */
  reset(): void;
  meter(): VadMeter;
  config(): VadConfig;
};

export function createVadEngine(overrides?: Partial<VadConfig>): VadEngine {
  const config: VadConfig = { ...DEFAULT_VAD_CONFIG, ...overrides };

  let floor = 0.01;
  let smoothEnergy = 0;
  let guard = false;
  let armedAt: number | null = null;
  let speaking = false;
  let speechStartedAt = 0;
  let lastLoud = 0;

  function push(energy: number, atMs: number): VadEvent[] {
    const events: VadEvent[] = [];
    if (!Number.isFinite(energy) || energy < 0) return events;

    smoothEnergy += (energy - smoothEnergy) * config.smoothing;

    // Adapt the floor only when we are confident this is not speech.
    if (!speaking && armedAt === null) {
      const rate = smoothEnergy > floor ? config.floorUp : config.floorDown;
      floor += (smoothEnergy - floor) * rate;
      floor = Math.max(floor, config.floorMin);
    }

    const threshold = floor * config.triggerOverFloor * (guard ? config.guardBoost : 1);
    const release = threshold * config.releaseRatio;

    if (!speaking) {
      if (smoothEnergy > threshold) {
        if (armedAt === null) {
          // Onset: begin capturing immediately so the first phoneme is kept.
          armedAt = atMs;
          events.push({ type: "ONSET", atMs });
        } else if (atMs - armedAt >= config.startMs) {
          // Confirmed — this is the moment barge-in fires.
          speaking = true;
          speechStartedAt = armedAt;
          lastLoud = atMs;
          events.push({ type: "CONFIRMED", atMs });
        }
      } else if (armedAt !== null) {
        // Rose and fell without confirming — a knock, a click, a lip smack.
        armedAt = null;
        events.push({ type: "BLIP", atMs });
      }
    } else {
      if (smoothEnergy > release) lastLoud = atMs;
      const quietFor = atMs - lastLoud;
      const runFor = atMs - speechStartedAt;
      if (quietFor >= config.silenceMs || runFor >= config.maxMs) {
        speaking = false;
        armedAt = null;
        events.push({
          type: "SEGMENT_END",
          atMs,
          durationMs: runFor,
          capped: runFor >= config.maxMs,
        });
      }
    }

    return events;
  }

  return {
    push,
    setGuard(on: boolean) {
      guard = on;
    },
    reset() {
      armedAt = null;
      speaking = false;
      speechStartedAt = 0;
      lastLoud = 0;
    },
    meter(): VadMeter {
      const threshold = floor * config.triggerOverFloor * (guard ? config.guardBoost : 1);
      return {
        energy: smoothEnergy,
        floor,
        threshold,
        speaking,
        level: Math.min(1, smoothEnergy * 12),
      };
    },
    config: () => ({ ...config }),
  };
}
