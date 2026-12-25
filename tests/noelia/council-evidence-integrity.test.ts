/**
 * P0 remediation — Brain Council evidence integrity.
 * Caller text is never a fact and never strengthens a conclusion.
 */
import { describe, expect, it } from "vitest";
import {
  classifyFinding,
  councilFindingsForOutput,
  planCouncil,
  synthesiseCouncil,
  type CouncilFindingInput,
} from "../../src/lib/noelia/cognitive/council";
import { NOELIA_BRAIN_IDS } from "../../src/lib/noelia/cognitive/brain-contracts";

const plan = () => planCouncil({
  question: "Should BEYU establish another hospital?",
  objective: "Assess hospital expansion",
  candidateBrains: ["EXECUTIVE", "ANALYTICAL"],
  capabilityAuthorized: () => true,
});

const asserted = (over: Partial<CouncilFindingInput> = {}): CouncilFindingInput => ({
  brain: "ANALYTICAL",
  capability: "finance.cash.position",
  task: "Cash position",
  claimKind: "FACT",
  statement: "Cash is TZS 90bn.",
  evidenceRefs: ["made-up:1"],
  confidence: 0.99,
  ...over,
});

const verified = (over: Partial<CouncilFindingInput> = {}) => asserted({ origin: "SERVER_EVIDENCE", ...over });

describe("council evidence integrity", () => {
  it("never treats a caller assertion as a fact or as evidence", () => {
    const synthesis = synthesiseCouncil({
      plan: plan(),
      findings: [asserted(), asserted({ brain: "EXECUTIVE", statement: "Cash is TZS 2bn.", evidenceRefs: ["made-up:2"] })],
    });
    expect(synthesis.claims.every((claim) => claim.kind === "ASSUMPTION")).toBe(true);
    expect(synthesis.claims.flatMap((claim) => claim.evidence ?? []).every((ref) => ref.startsWith("unverified:"))).toBe(true);
    expect(synthesis.consensus).toEqual([]);
    expect(synthesis.confidence).toBe(0);
    expect(synthesis.missing.join(" ")).toMatch(/no server-verified finding/);
    expect(councilFindingsForOutput(synthesis).every((line) => line.value.startsWith("Unverified caller assertion:"))).toBe(true);
  });

  it("gains no confidence from many agreeing caller claims", () => {
    const findings = Array.from({ length: 24 }, (_, index) => asserted({
      brain: NOELIA_BRAIN_IDS[index % NOELIA_BRAIN_IDS.length],
      statement: `Claim number ${index}`,
      claimKind: index % 2 ? "RECOMMENDATION" : "FACT",
    }));
    const synthesis = synthesiseCouncil({ plan: plan(), findings });
    expect(synthesis.consensus).toEqual([]);
    expect(synthesis.confidence).toBe(0);
    expect(synthesis.claims.some((claim) => claim.kind === "RECOMMENDATION" || claim.kind === "FACT")).toBe(false);
  });

  it("keeps the server finding when a caller restates it", () => {
    const synthesis = synthesiseCouncil({ plan: plan(), findings: [asserted({ brain: "EXECUTIVE" }), verified()] });
    expect(synthesis.claims).toHaveLength(1);
    expect(synthesis.claims[0].kind).toBe("FACT");
  });

  it("records two different sides of a disagreement", () => {
    const [disagreement] = synthesiseCouncil({
      plan: plan(),
      findings: [verified(), verified({ brain: "EXECUTIVE", statement: "Cash is TZS 2bn." })],
    }).disagreements;
    expect(disagreement.supporting).toHaveLength(1);
    expect(disagreement.opposing).toHaveLength(1);
    expect(disagreement.supporting).not.toEqual(disagreement.opposing);
  });

  it("defaults an unmarked finding to caller-asserted", () => {
    expect(classifyFinding(asserted()).position).toBe("INSUFFICIENT_EVIDENCE");
  });
});
