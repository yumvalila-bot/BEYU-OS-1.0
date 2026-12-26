/**
 * Spoken-answer budget — the words are read aloud, so length is latency.
 *
 * ADAPTED from JARVIS (adewaskar/jarvis, MIT) `src/config.ts` SYSTEM_PROMPT:
 *
 *   "THE HARD RULE: your entire reply must be under 60 words. This is not a
 *    style preference — every word is read aloud by a speech synthesiser and
 *    the user is waiting in silence while it plays."
 *
 * JARVIS enforces this through prompt text only. BEYU needs something stronger
 * for the multimodal surface: a deterministic post-generation clamp that a
 * test can prove. This never replaces the model's own instruction — it is the
 * belt to the prompt's braces, applied where speech actually leaves the
 * system, and it reports truncation so the UI can say "details in the panel".
 *
 * Governance note: clamping must NEVER be applied to healthcare outputs
 * (NHVI answers are governed separately and are not produced by this
 * surface), and truncation is always surfaced, never silent.
 */

export const DEFAULT_SPOKEN_WORD_BUDGET = 60;

export type SpokenBudgetResult = {
  text: string;
  /** True when the input exceeded the budget and was cut. */
  truncated: boolean;
  wordCount: number;
  budget: number;
};

/** Split on whitespace, dropping empty tokens. */
function words(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

/**
 * Clamp `text` to at most `budget` words, cutting at the last sentence
 * boundary inside the budget when one exists (a clean stop reads far better
 * than a mid-clause cut). Falls back to a word boundary with a trailing
 * ellipsis. Returns the original text untouched when it already fits.
 */
export function clampToSpokenWords(
  text: string,
  budget: number = DEFAULT_SPOKEN_WORD_BUDGET,
): SpokenBudgetResult {
  const all = words(text);
  if (budget <= 0 || all.length <= budget) {
    return { text: text.trim(), truncated: false, wordCount: all.length, budget };
  }

  const head = all.slice(0, budget);
  // Prefer ending on a sentence boundary within the kept window: walk back to
  // the last token that ends a sentence, but keep at least half the budget so
  // a pathological string of abbreviations cannot truncate to nothing.
  const minKeep = Math.max(1, Math.floor(budget / 2));
  let cut = head.length;
  for (let i = head.length - 1; i >= minKeep; i--) {
    if (/[.!?…]["')\]]?$/.test(head[i]!)) {
      cut = i + 1;
      break;
    }
  }
  const kept = head.slice(0, cut).join(" ");
  return {
    // Strip dangling connectors (a trailing comma/dash before the ellipsis
    // reads broken) but KEEP sentence-final punctuation: "…ends here. …".
    text: `${kept.replace(/[,;:–—-]+$/, "")} …`,
    truncated: true,
    wordCount: all.length,
    budget,
  };
}

/**
 * The response-discipline constants the voice surface holds itself to,
 * adapted from JARVIS's SYSTEM_PROMPT voice rules (persona stripped — BEYU
 * has one identity: NOELIA).
 */
export const VOICE_RESPONSE_RULES = {
  /** Hard ceiling on a spoken reply, in words. */
  maxWords: DEFAULT_SPOKEN_WORD_BUDGET,
  /** Plain spoken prose only — no markdown read aloud. */
  plainSpeechOnly: true,
  /** Never narrate tool use ("let me search for that…") — go silent, act. */
  noToolNarration: true,
  /** Outward-facing or destructive actions require explicit confirmation. */
  confirmExternalActions: true,
} as const;
