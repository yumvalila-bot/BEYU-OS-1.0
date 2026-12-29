import { describe, expect, it } from "vitest";
import { clampToSpokenWords, DEFAULT_SPOKEN_WORD_BUDGET, VOICE_RESPONSE_RULES } from "@/lib/noelia/voice/spoken-budget";

describe("clampToSpokenWords — the ≤60-word spoken hard rule", () => {
  it("leaves answers that fit untouched", () => {
    const r = clampToSpokenWords("The treasury position is stable this quarter.");
    expect(r.truncated).toBe(false);
    expect(r.text).toBe("The treasury position is stable this quarter.");
    expect(r.wordCount).toBe(7);
  });

  it("truncates long answers at the budget", () => {
    const long = Array.from({ length: 120 }, (_, i) => `word${i}`).join(" ");
    const r = clampToSpokenWords(long);
    expect(r.truncated).toBe(true);
    expect(r.wordCount).toBe(120);
    expect(r.budget).toBe(DEFAULT_SPOKEN_WORD_BUDGET);
    // At most budget words + the ellipsis token.
    expect(r.text.split(/\s+/).length).toBeLessThanOrEqual(DEFAULT_SPOKEN_WORD_BUDGET + 1);
    expect(r.text.endsWith("…")).toBe(true);
  });

  it("prefers a sentence boundary inside the window over a mid-clause cut", () => {
    const words: string[] = [];
    for (let i = 0; i < 55; i++) words.push(`filler${i}`);
    words.push("first sentence ends here.");
    for (let i = 0; i < 60; i++) words.push(`more${i}`);
    const r = clampToSpokenWords(words.join(" "));
    expect(r.truncated).toBe(true);
    expect(r.text).toContain("first sentence ends here.");
    expect(r.text.endsWith("…")).toBe(true);
  });

  it("never truncates to nothing on pathological inputs", () => {
    const r = clampToSpokenWords("word ".repeat(70).trim(), 4);
    expect(r.text.split(/\s+/).length).toBeGreaterThanOrEqual(2);
    expect(r.truncated).toBe(true);
  });

  it("honours a custom budget", () => {
    const r = clampToSpokenWords("one two three four five", 3);
    expect(r.truncated).toBe(true);
    expect(r.text.startsWith("one two three")).toBe(true);
  });

  it("treats a non-positive budget as no clamp (caller error, fail open on text not on safety)", () => {
    const r = clampToSpokenWords("any words at all", 0);
    expect(r.truncated).toBe(false);
    expect(r.text).toBe("any words at all");
  });
});

describe("VOICE_RESPONSE_RULES — JARVIS voice discipline, persona stripped", () => {
  it("keeps the hard word budget and the governance-relevant rules", () => {
    expect(VOICE_RESPONSE_RULES.maxWords).toBe(60);
    expect(VOICE_RESPONSE_RULES.plainSpeechOnly).toBe(true);
    expect(VOICE_RESPONSE_RULES.noToolNarration).toBe(true);
    expect(VOICE_RESPONSE_RULES.confirmExternalActions).toBe(true);
  });
});
