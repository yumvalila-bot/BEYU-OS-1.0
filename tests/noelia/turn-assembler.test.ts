import { describe, expect, it } from "vitest";
import {
  createTurnAssembler,
  DEFAULT_TURN_ASSEMBLER_CONFIG,
  holdFor,
} from "@/lib/noelia/voice/turn-assembler";

describe("holdFor — when a segment is (not) a finished thought", () => {
  it("fires immediately on terminal punctuation", () => {
    expect(holdFor("what is the cash position?")).toBe(0);
    expect(holdFor("stop.")).toBe(0);
    expect(holdFor("brief me now!")).toBe(0);
  });

  it("holds on a trailing continuation word (pause mid-thought)", () => {
    expect(holdFor("what's the weather in")).toBe(DEFAULT_TURN_ASSEMBLER_CONFIG.continueMs);
    expect(holdFor("send it to")).toBe(DEFAULT_TURN_ASSEMBLER_CONFIG.continueMs);
    expect(holdFor("should we and")).toBe(DEFAULT_TURN_ASSEMBLER_CONFIG.continueMs);
  });

  it("holds on mid-thought trailing punctuation", () => {
    expect(holdFor("the liquidity position,")).toBe(
      DEFAULT_TURN_ASSEMBLER_CONFIG.continueMs,
    );
  });

  it("holds one-or-two-word fragments — except override words", () => {
    expect(holdFor("hello")).toBe(DEFAULT_TURN_ASSEMBLER_CONFIG.continueMs);
    expect(holdFor("the risks")).toBe(DEFAULT_TURN_ASSEMBLER_CONFIG.continueMs);
    // "stop" must never be delayed by a hold window.
    expect(holdFor("stop")).toBe(DEFAULT_TURN_ASSEMBLER_CONFIG.settleMs);
    expect(holdFor("no")).toBe(DEFAULT_TURN_ASSEMBLER_CONFIG.settleMs);
  });

  it("settles a complete multi-word sentence quickly", () => {
    expect(holdFor("show me the treasury report")).toBe(
      DEFAULT_TURN_ASSEMBLER_CONFIG.settleMs,
    );
  });

  it("holds an empty input (nothing to judge yet)", () => {
    expect(holdFor("")).toBe(DEFAULT_TURN_ASSEMBLER_CONFIG.continueMs);
  });
});

describe("createTurnAssembler — segments become one turn", () => {
  const cfg = { settleMs: 5, continueMs: 30, maxHoldMs: 80 };

  it("emits immediately when the thought is complete", async () => {
    const emitted: string[] = [];
    const a = createTurnAssembler({ emit: (t) => emitted.push(t) }, cfg);
    a.feed("show me the treasury report."); // terminal punctuation → no hold
    expect(emitted).toEqual(["show me the treasury report."]);
    expect(a.held()).toBe("");
  });

  it("merges a paused follow-up segment into one turn", async () => {
    const emitted: string[] = [];
    const a = createTurnAssembler({ emit: (t) => emitted.push(t) }, cfg);
    a.feed("what's the weather in"); // ends on a preposition → held
    expect(emitted).toEqual([]);
    expect(a.held()).toBe("what's the weather in");
    await new Promise((r) => setTimeout(r, 10));
    a.feed("London"); // completes the thought → settles
    await new Promise((r) => setTimeout(r, cfg.settleMs + 15));
    expect(emitted).toEqual(["what's the weather in London"]);
  });

  it("emits the held thought after the continue window when nothing follows", async () => {
    const emitted: string[] = [];
    const a = createTurnAssembler({ emit: (t) => emitted.push(t) }, cfg);
    a.feed("send it to");
    expect(emitted).toEqual([]);
    await new Promise((r) => setTimeout(r, cfg.continueMs + 25));
    expect(emitted).toEqual(["send it to"]);
  });

  it("cancel drops the held thought — it never opens the next turn", () => {
    const emitted: string[] = [];
    const a = createTurnAssembler({ emit: (t) => emitted.push(t) }, cfg);
    a.feed("send it to");
    a.cancel();
    expect(a.held()).toBe("");
    expect(emitted).toEqual([]);
  });

  it("flush emits immediately (stand-down keeps nothing)", () => {
    const emitted: string[] = [];
    const a = createTurnAssembler({ emit: (t) => emitted.push(t) }, cfg);
    a.feed("what is the");
    a.flush();
    expect(emitted).toEqual(["what is the"]);
  });

  it("ignores empty segments", () => {
    const emitted: string[] = [];
    const a = createTurnAssembler({ emit: (t) => emitted.push(t) }, cfg);
    a.feed("   ");
    expect(emitted).toEqual([]);
    expect(a.held()).toBe("");
  });

  it("reports the held thought to the partial handler for live captions", () => {
    const partials: string[] = [];
    const a = createTurnAssembler({ emit: () => undefined, partial: (t) => partials.push(t) }, cfg);
    a.feed("what is the");
    expect(partials).toEqual(["what is the"]);
  });

  it("forces the hold to the ceiling while the speaker is audibly active", async () => {
    const emitted: string[] = [];
    const a = createTurnAssembler({ emit: (t) => emitted.push(t) }, cfg);
    a.feed("show me", true); // active → ceiling hold despite being complete
    expect(emitted).toEqual([]);
    await new Promise((r) => setTimeout(r, cfg.maxHoldMs + 25));
    expect(emitted).toEqual(["show me"]);
  });
});
