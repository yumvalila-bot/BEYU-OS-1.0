import { describe, expect, it } from "vitest";
import { createVadEngine, DEFAULT_VAD_CONFIG } from "@/lib/noelia/voice/vad";
import {
  NoeliaVoiceSession,
  isTurnComplete,
  normalizeLanguage,
  stripWakePhrase,
  type VoiceSessionEvent,
} from "@/lib/noelia/voice/session";

/**
 * Voice interaction requirements (master prompt §4A / §9):
 * wake phrase "Hey NOELIA", visible mic status, VAD, English + Kiswahili
 * evaluation, interruption/barge-in, failure recovery and explicit
 * continuous-conversation control. All of it runs on the pure engines here;
 * the browser adapters drive these same state machines.
 */

/* ------------------------------- VAD ---------------------------------- */

/** Feed a steady energy for `ms` milliseconds at a 10 ms frame cadence. */
function feed(engine: ReturnType<typeof createVadEngine>, startMs: number, ms: number, energy: number) {
  const events = [];
  for (let t = startMs; t < startMs + ms; t += 10) {
    events.push(...engine.push(energy, t));
  }
  return events;
}

/** Drive the floor down to its minimum with room-tone frames. */
function settle(engine: ReturnType<typeof createVadEngine>, frames = 200) {
  for (let i = 0; i < frames; i++) engine.push(0.001, i * 10);
  return frames * 10;
}

describe("NOELIA voice activity detection", () => {
  it("exposes the JARVIS-derived default tuning", () => {
    const engine = createVadEngine();
    expect(engine.config().triggerOverFloor).toBe(DEFAULT_VAD_CONFIG.triggerOverFloor);
    expect(engine.config().silenceMs).toBe(650);
    expect(engine.config().startMs).toBe(110);
    expect(engine.config().maxMs).toBe(20_000);
  });

  it("rejects a knock/click as a BLIP before confirmation", () => {
    const engine = createVadEngine();
    const t = settle(engine);
    const events = feed(engine, t, 40, 0.05); // 40 ms spike < 110 ms confirmation
    expect(events.some((event) => event.type === "ONSET")).toBe(true);
    expect(events.some((event) => event.type === "CONFIRMED")).toBe(false);
    const after = feed(engine, t + 40, 100, 0.001);
    expect(after.some((event) => event.type === "BLIP")).toBe(true);
  });

  it("confirms sustained speech and ends the segment after silence", () => {
    const engine = createVadEngine();
    const t = settle(engine);
    const speech = feed(engine, t, 300, 0.05);
    expect(speech.some((event) => event.type === "CONFIRMED")).toBe(true);
    expect(engine.meter().speaking).toBe(true);

    const quiet = feed(engine, t + 300, 1_000, 0.001);
    const end = quiet.find((event) => event.type === "SEGMENT_END");
    expect(end).toBeDefined();
    expect(end!.durationMs).toBeGreaterThanOrEqual(300);
    expect(end!.capped).toBe(false);
    expect(engine.meter().speaking).toBe(false);
  });

  it("applies hysteresis so one dip mid-speech does not cut the segment", () => {
    const engine = createVadEngine();
    const t = settle(engine);
    feed(engine, t, 300, 0.05);
    // A 100 ms dip below the trigger, but short of the 650 ms silence window.
    feed(engine, t + 300, 100, 0.001);
    const resumed = feed(engine, t + 400, 200, 0.05);
    expect(resumed.some((event) => event.type === "SEGMENT_END")).toBe(false);
    expect(engine.meter().speaking).toBe(true);
  });

  it("raises the trigger bar under the echo guard while NOELIA speaks", () => {
    const guarded = createVadEngine();
    const t = settle(guarded);
    guarded.setGuard(true);
    // Energy above the unguarded bar but below the guarded bar.
    const events = feed(guarded, t, 300, 0.006);
    expect(events.some((event) => event.type === "CONFIRMED")).toBe(false);

    const open = createVadEngine();
    settle(open);
    const openEvents = feed(open, t, 300, 0.006);
    expect(openEvents.some((event) => event.type === "CONFIRMED")).toBe(true);
  });

  it("caps a never-ending segment at MAX_MS", () => {
    const engine = createVadEngine();
    const t = settle(engine);
    const events = feed(engine, t, 20_100, 0.05);
    const end = events.find((event) => event.type === "SEGMENT_END");
    expect(end).toBeDefined();
    expect(end!.capped).toBe(true);
  });

  it("reports a level clamped to 0..1 for the microphone indicator", () => {
    const engine = createVadEngine();
    settle(engine);
    expect(engine.meter().level).toBeGreaterThanOrEqual(0);
    expect(engine.meter().level).toBeLessThanOrEqual(1);
    feed(engine, 10_000, 100, 5);
    expect(engine.meter().level).toBeLessThanOrEqual(1);
    expect(engine.meter().level).toBeGreaterThan(0);
  });
});

/* --------------------------- session helpers --------------------------- */

function boot(config?: ConstructorParameters<typeof NoeliaVoiceSession>[0]) {
  const session = new NoeliaVoiceSession(config);
  const seen: VoiceSessionEvent[] = [];
  session.on((event) => seen.push(event));
  session.setMicStatus("ACTIVE");
  return { session, seen };
}

const types = (events: VoiceSessionEvent[]) => events.map((event) => event.type);

/* ------------------------------- session -------------------------------- */

describe("NOELIA voice session — wake and turn taking", () => {
  it("starts offline, becomes idle when the microphone is active, and shows mic status", () => {
    const session = new NoeliaVoiceSession();
    expect(session.getState().phase).toBe("OFFLINE");
    expect(session.micStatus()).toBe("OFF");
    session.setMicStatus("ACTIVE");
    expect(session.getState().phase).toBe("IDLE");
    expect(session.indicator()).toMatchObject({ mic: "ACTIVE", phase: "IDLE", continuous: false });
    session.setMicStatus("DENIED");
    expect(session.getState().phase).toBe("OFFLINE");
    expect(session.indicator().mic).toBe("DENIED");
  });

  it("ignores speech that does not start with the wake phrase", () => {
    const { session, seen } = boot();
    session.onTranscript({ text: "what is our liquidity?", final: true, language: "en" });
    expect(types(seen)).toContain("UTTERANCE_IGNORED");
    expect(session.getState().phase).toBe("IDLE");
    expect(session.getState().interactions).toBe(0);
  });

  it("wakes on 'Hey NOELIA' and submits the utterance as one governed question", () => {
    const { session, seen } = boot();
    session.onTranscript({
      text: "Hey NOELIA, what is our liquidity position?",
      final: true,
      language: "en",
    });
    expect(types(seen)).toContain("WAKE_DETECTED");
    const submit = seen.find((event) => event.type === "SUBMIT");
    expect(submit).toBeDefined();
    if (submit && submit.type === "SUBMIT") {
      expect(submit.question).toBe("what is our liquidity position?");
      expect(submit.language).toBe("en");
    }
    expect(session.getState().phase).toBe("THINKING");
    expect(session.getState().interactions).toBe(1);
  });

  it("handles wake-only then a multi-segment utterance", () => {
    const { session, seen } = boot();
    session.onTranscript({ text: "Hey NOELIA", language: "en" });
    expect(session.getState().phase).toBe("LISTENING");
    session.onTranscript({ text: "which risks currently exceed", language: "en" });
    expect(session.getState().phase).toBe("LISTENING");
    expect(seen.some((event) => event.type === "SUBMIT")).toBe(false);
    session.onTranscript({ text: "our appetite?", final: true, language: "en" });
    const submit = seen.find((event) => event.type === "SUBMIT");
    expect(submit).toBeDefined();
    if (submit && submit.type === "SUBMIT") {
      expect(submit.question).toBe("which risks currently exceed our appetite?");
    }
  });

  it("evaluates English and Kiswahili, and refuses untested languages", () => {
    const { session, seen } = boot();
    session.onTranscript({ text: "Hey NOELIA, habari ya asubuhi?", final: true, language: "sw-TZ" });
    const submit = seen.find((event) => event.type === "SUBMIT");
    expect(submit).toBeDefined();
    if (submit && submit.type === "SUBMIT") expect(submit.language).toBe("sw");

    const { session: s2, seen: e2 } = boot();
    s2.onTranscript({ text: "Hey NOELIA, bonjour", final: true, language: "fr" });
    expect(types(e2)).toContain("UTTERANCE_IGNORED");
    expect(s2.getState().phase).toBe("IDLE");
  });
});

describe("NOELIA voice session — barge-in and interruption", () => {
  it("interrupts speech when the VAD confirms the user is talking", () => {
    const { session, seen } = boot();
    session.onTranscript({ text: "Hey NOELIA, brief me.", final: true, language: "en" });
    session.speak("Here is your briefing...");
    expect(session.getState().phase).toBe("SPEAKING");

    // Strong sustained energy while speaking — crosses the guarded trigger.
    let confirmed = false;
    for (let t = 0; t < 400 && !confirmed; t += 10) {
      const events = session.pushVadFrame(1, t);
      confirmed = events.some((event) => event.type === "CONFIRMED");
    }
    expect(confirmed).toBe(true);
    expect(types(seen)).toContain("INTERRUPT");
    expect(session.getState().phase).toBe("LISTENING");
    expect(session.getState().interruptions).toBe(1);
  });

  it("supports a direct UI interrupt (tap the microphone while speaking)", () => {
    const { session, seen } = boot();
    session.onTranscript({ text: "Hey NOELIA, brief me.", final: true, language: "en" });
    session.speak("Here is your briefing...");
    session.interrupt();
    expect(types(seen)).toContain("INTERRUPT");
    expect(session.getState().phase).toBe("LISTENING");
  });

  it("returns to idle after speech unless continuous mode is on", () => {
    const { session } = boot();
    session.onTranscript({ text: "Hey NOELIA, brief me.", final: true, language: "en" });
    session.speak("Done.");
    session.speechEnded();
    expect(session.getState().phase).toBe("IDLE");
  });
});

describe("NOELIA voice session — failure recovery and fallback", () => {
  it("retries provider failures then falls back to text input", () => {
    const { session, seen } = boot();
    session.onTranscript({ text: "Hey NOELIA, brief me.", final: true, language: "en" });
    session.failProvider("PROVIDER_UNAVAILABLE");
    expect(session.getState().phase).toBe("THINKING");
    expect(types(seen)).toContain("PROVIDER_RETRY");
    session.failProvider("PROVIDER_UNAVAILABLE");
    expect(session.getState().phase).toBe("UNAVAILABLE");
    expect(types(seen)).toContain("FALLBACK_TEXT");
    // Explicit recovery restores the session.
    session.recover();
    expect(session.getState().phase).toBe("IDLE");
    expect(types(seen)).toContain("RECOVERED");
  });

  it("retries transcription failures then falls back to text input", () => {
    const { session, seen } = boot();
    session.onTranscript({ text: "Hey NOELIA", language: "en" });
    session.segmentCaptured();
    expect(session.getState().phase).toBe("AWAITING_TRANSCRIPT");
    session.failTranscript("STT_TIMEOUT");
    session.failTranscript("STT_TIMEOUT");
    expect(session.getState().phase).toBe("AWAITING_TRANSCRIPT");
    session.failTranscript("STT_TIMEOUT");
    expect(session.getState().phase).toBe("UNAVAILABLE");
    expect(types(seen)).toContain("FALLBACK_TEXT");
  });

  it("recovers from a transcription failure by delivering the retried transcript", () => {
    const { session, seen } = boot();
    session.onTranscript({ text: "Hey NOELIA", language: "en" });
    session.segmentCaptured();
    session.failTranscript("STT_TIMEOUT");
    session.onTranscript({ text: "what is the cash position?", final: true, language: "en" });
    expect(session.getState().phase).toBe("THINKING");
    const submit = seen.find((event) => event.type === "SUBMIT");
    expect(submit).toBeDefined();
    if (submit && submit.type === "SUBMIT") expect(submit.question).toBe("what is the cash position?");
  });
});

describe("NOELIA voice session — continuous conversation is explicit", () => {
  it("defaults to off and only activates on an explicit user toggle", () => {
    const { session, seen } = boot();
    expect(session.getState().continuous).toBe(false);
    session.setContinuous(true);
    expect(session.getState().continuous).toBe(true);
    expect(types(seen)).toContain("CONTINUOUS_MODE");
    expect(session.getState().phase).toBe("LISTENING");
  });

  it("keeps listening after a turn only while continuous mode is on", () => {
    const { session } = boot();
    session.setContinuous(true);
    session.onTranscript({ text: "brief me", final: true, language: "en" });
    session.speak("Done.");
    session.speechEnded();
    expect(session.getState().phase).toBe("LISTENING");

    const { session: s2 } = boot();
    s2.onTranscript({ text: "Hey NOELIA, brief me.", final: true, language: "en" });
    s2.speak("Done.");
    s2.speechEnded();
    expect(s2.getState().phase).toBe("IDLE");
  });
});

describe("voice helpers", () => {
  it("normalizes language tags to primary subtags", () => {
    expect(normalizeLanguage("sw-TZ")).toBe("sw");
    expect(normalizeLanguage("EN")).toBe("en");
    expect(normalizeLanguage(undefined)).toBeNull();
    expect(normalizeLanguage("!!!")).toBeNull();
  });

  it("strips the wake phrase case-insensitively", () => {
    expect(stripWakePhrase("Hey NOELIA", ["hey noelia"])).toEqual({ matched: true, utterance: "" });
    expect(stripWakePhrase("hey noelia,", ["hey noelia"]).matched).toBe(true);
    expect(stripWakePhrase("what is the cash position?", ["hey noelia"]).matched).toBe(false);
  });

  it("completes a turn on finality, terminal punctuation or quiet", () => {
    expect(isTurnComplete("hello", { final: true })).toBe(true);
    expect(isTurnComplete("what is our liquidity?", {})).toBe(true);
    expect(isTurnComplete("which risks exceed", {})).toBe(false);
    expect(isTurnComplete("which risks exceed", { quietForMs: 1_500 })).toBe(true);
    expect(isTurnComplete("", { final: true })).toBe(false);
  });
});
