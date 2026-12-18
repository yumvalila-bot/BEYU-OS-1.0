import { describe, expect, it } from "vitest";
import {
  NoeliaVoiceSession,
  type VoiceSessionEvent,
} from "@/lib/noelia/voice/session";

/** Collect SUBMIT/TURN events for assertions. */
function submitted(session: NoeliaVoiceSession): Array<{ question: string }> {
  return session
    .events()
    .filter((e): e is Extract<VoiceSessionEvent, { type: "SUBMIT" }> => e.type === "SUBMIT")
    .map((e) => ({ question: e.question }));
}

function wake(session: NoeliaVoiceSession): NoeliaVoiceSession {
  session.setMicStatus("ACTIVE"); // IDLE (continuous defaults off)
  return session;
}

describe("snapshot delivery — cumulative recogniser events", () => {
  it("replaces the partial instead of appending (no duplicated words)", () => {
    const s = wake(new NoeliaVoiceSession());
    // Cumulative Chrome-style events for ONE utterance:
    s.onTranscript({ text: "hey noelia what", delivery: "snapshot", language: "en" });
    s.onTranscript({ text: "hey noelia what's the", delivery: "snapshot", language: "en" });
    s.onTranscript({ text: "hey noelia what's the cash position", delivery: "snapshot", language: "en" });
    expect(s.getState().partialTranscript).toBe("what's the cash position");
    // No turn yet — no final, no punctuation.
    expect(submitted(s)).toEqual([]);
    // The final snapshot submits exactly once, with the full utterance.
    s.onTranscript({ text: "hey noelia what's the cash position?", final: true, delivery: "snapshot", language: "en" });
    expect(submitted(s)).toEqual([{ question: "what's the cash position?" }]);
    expect(s.getState().partialTranscript).toBe("");
  });

  it("detects the wake phrase from an interim snapshot without submitting", () => {
    const s = wake(new NoeliaVoiceSession());
    s.onTranscript({ text: "hey noelia", delivery: "snapshot", language: "en" });
    const wakes = s.events().filter((e) => e.type === "WAKE_DETECTED");
    expect(wakes).toHaveLength(1);
    expect(s.getState().phase).toBe("LISTENING");
    expect(submitted(s)).toEqual([]);
  });

  it("wake + command in one final snapshot submits the command only", () => {
    const s = wake(new NoeliaVoiceSession());
    s.onTranscript({ text: "Hey NOELIA, brief me.", final: true, delivery: "snapshot", language: "en" });
    expect(submitted(s)).toEqual([{ question: "brief me." }]);
  });

  it("ignores speech without the wake phrase while IDLE", () => {
    const s = wake(new NoeliaVoiceSession());
    s.onTranscript({ text: "what's the weather?", final: true, delivery: "snapshot", language: "en" });
    expect(submitted(s)).toEqual([]);
    expect(s.getState().phase).toBe("IDLE");
  });

  it("strips the wake phrase from every snapshot while LISTENING", () => {
    const s = wake(new NoeliaVoiceSession());
    s.onTranscript({ text: "hey noelia", delivery: "snapshot", language: "en" });
    s.onTranscript({ text: "hey noelia what changed", delivery: "snapshot", language: "en" });
    expect(s.getState().partialTranscript).toBe("what changed");
    s.onTranscript({ text: "hey noelia what changed overnight", final: true, delivery: "snapshot", language: "en" });
    expect(submitted(s)).toEqual([{ question: "what changed overnight" }]);
  });

  it("keeps segments (append) delivery as the default — legacy contract intact", () => {
    const s = wake(new NoeliaVoiceSession());
    s.onTranscript({ text: "Hey NOELIA", language: "en" }); // wake (segments delivery)
    s.onTranscript({ text: "which risks currently exceed", language: "en" });
    s.onTranscript({ text: "our appetite?", final: true, language: "en" });
    expect(submitted(s)).toEqual([
      { question: "which risks currently exceed our appetite?" },
    ]);
  });

  it("unsupported language tags are ignored before delivery routing", () => {
    const s = wake(new NoeliaVoiceSession());
    s.onTranscript({ text: "hey noelia bonjour", final: true, delivery: "snapshot", language: "fr" });
    expect(submitted(s)).toEqual([]);
    const ignored = s.events().find((e) => e.type === "UTTERANCE_IGNORED");
    expect(ignored).toMatchObject({ reason: "LANGUAGE_UNSUPPORTED" });
  });
});
