/**
 * Turn assembly — segments are not turns.
 *
 * ADAPTED from JARVIS (adewaskar/jarvis, MIT) `src/lib/vad` + `src/lib/voice.ts`
 * (`makeAssembler` / `holdFor`). The insight: an STT engine endpointing on a
 * quiet gap does not mean the speaker finished their thought. "What's the
 * weather in —" *pause* "— London" must become ONE turn, not a truncated
 * question plus a bare noun. People pause to think, mid-list, before the
 * important word.
 *
 * The cost model is the point: a complete sentence fires immediately
 * (`holdFor` returns 0), so ordinary questions keep their latency. Waiting
 * only happens when the words themselves say the thought is unfinished — a
 * trailing conjunction/preposition, a bare fragment, or mid-thought
 * punctuation.
 *
 * Pure decision logic + an injectable timer, so tests drive time themselves.
 * Used by the voice console between the recogniser and the session.
 */

/** Function words that end an unfinished thought (closed-class, so the list
 *  is complete in a way a content-word list never could be). */
const CONTINUES =
  /\b(and|or|but|so|because|since|if|when|while|that|which|who|whose|to|of|in|on|at|by|for|with|from|about|into|onto|over|under|between|through|the|a|an|my|your|his|her|its|our|their|is|are|was|were|be|been|do|does|did|have|has|had|can|could|would|should|will|shall|might|must|like|than|then|as|very|really|just|some|any|all|both|either|neither)$/i;

/** Trailing punctuation a transcriber emits mid-thought. */
const TRAILS = /[,;:–—-]$/;

/**
 * Words that must never be held back — "stop" delayed by a second and a half
 * is not a stop button. Matches the override set used by the JARVIS loop.
 */
const OVERRIDE =
  /\b(stop|wait|cancel|enough|quiet|hold on|shut up|never ?mind|forget it|no)\b/i;

export type TurnAssemblerConfig = {
  /** Quiet window when the sentence looks finished. */
  settleMs: number;
  /** Quiet window when the sentence looks unfinished. */
  continueMs: number;
  /** Hard ceiling on holding one thought, whatever the words say. */
  maxHoldMs: number;
};

export const DEFAULT_TURN_ASSEMBLER_CONFIG: TurnAssemblerConfig = {
  settleMs: 250,
  continueMs: 1600,
  maxHoldMs: 6000,
};

/** Injectable scheduling so tests control time. */
export type TimerApi = {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
};

const realTimers: TimerApi = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * How long to hold `text`, in ms. 0 = send now.
 *
 * Terminal punctuation is the speaker telling us they are done. A trailing
 * dash/comma or a closed-class continuation word means the thought is open.
 * One-or-two-word utterances are usually the start of something — except
 * override words ("stop", "no"), which are complete by nature.
 */
export function holdFor(
  text: string,
  cfg: TurnAssemblerConfig = DEFAULT_TURN_ASSEMBLER_CONFIG,
): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return cfg.continueMs;
  if (/[.!?]["')\]]?$/.test(text.trim())) return 0;
  if (TRAILS.test(text.trim())) return cfg.continueMs;
  if (CONTINUES.test(words[words.length - 1]!)) return cfg.continueMs;
  if (words.length <= 2 && !OVERRIDE.test(text)) return cfg.continueMs;
  return cfg.settleMs;
}

export type TurnAssembler = {
  /** Add an endpointed segment. `active` = the speaker is audibly still going
   *  (VAD level), in which case the hold is forced to the ceiling. */
  feed: (text: string, active?: boolean) => void;
  /** Emit whatever is held right now (used on stand-down/stop). */
  flush: () => void;
  /** Drop whatever is held — a held fragment must never open the NEXT turn. */
  cancel: () => void;
  /** The thought currently held, for captions/diagnostics. */
  held: () => string;
};

export function createTurnAssembler(
  handlers: {
    emit: (text: string) => void;
    partial?: (text: string) => void;
  },
  cfg: TurnAssemblerConfig = DEFAULT_TURN_ASSEMBLER_CONFIG,
  timers: TimerApi = realTimers,
): TurnAssembler {
  let held = "";
  let handle: unknown = null;
  let firstAt = 0;

  const clear = (): void => {
    if (handle !== null) {
      timers.clear(handle);
      handle = null;
    }
  };

  const fire = (): void => {
    clear();
    const text = held.trim();
    held = "";
    firstAt = 0;
    if (text) handlers.emit(text);
  };

  return {
    feed(text, active = false) {
      const chunk = text.trim();
      if (!chunk) return;
      held = `${held} ${chunk}`.replace(/\s+/g, " ").trim();
      if (firstAt === 0) firstAt = Date.now();
      handlers.partial?.(held);
      clear();

      if (active) {
        // Speaker still going: hold to the ceiling, the next segment decides.
        handle = timers.set(fire, cfg.maxHoldMs);
        return;
      }

      const wait = Math.min(
        holdFor(held, cfg),
        Math.max(0, cfg.maxHoldMs - (Date.now() - firstAt)),
      );
      if (wait === 0) {
        fire();
        return;
      }
      handle = timers.set(fire, wait);
    },
    flush: fire,
    cancel() {
      clear();
      held = "";
      firstAt = 0;
    },
    held: () => held,
  };
}
