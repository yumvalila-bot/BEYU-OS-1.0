import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AGENT_SKILLS, SKILL_LIFECYCLE_STAGES, type AgentSkill } from "@/lib/noelia/cognitive/agent-skills";
import { HIVE_WORKFORCE_PROFILES } from "@/lib/noelia/cognitive/workforce";
import {
  evaluateSkillRegistry,
  evidencePointers,
  renderGateReport,
  workforceDeclarationIndex,
} from "@/lib/noelia/cognitive/skill-registry-gate";

/**
 * A3 — the CI gate must fail on a broken catalogue, not merely on a broken
 * string match. Each test injects one specific defect and asserts that the gate
 * blocks it, which is the only evidence that the gate is worth running.
 */

const index = workforceDeclarationIndex();

function cloneSkill(overrides: Partial<AgentSkill> = {}): AgentSkill {
  const base = AGENT_SKILLS[0];
  return {
    ...base,
    code: "GATE_FIXTURE",
    lifecycle: base.lifecycle.map((record) => ({ ...record })),
    ...overrides,
  };
}

const rules = (skills: AgentSkill[], extra: Parameters<typeof evaluateSkillRegistry>[0] = {}) =>
  evaluateSkillRegistry({ skills, index, ...extra }).findings.map((finding) => finding.rule);

describe("A3 — the shipped catalogue passes", () => {
  it("reports no blocking findings for the real catalogue", () => {
    const result = evaluateSkillRegistry({ index });
    expect(result.findings.filter((f) => f.severity === "BLOCKING")).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("renders a report that does not overclaim", () => {
    const lines = renderGateReport(evaluateSkillRegistry({ index }));
    expect(lines.join("\n")).toMatch(/not that its evidence is true/);
  });
});

describe("A3 — each defect class is blocked", () => {
  it("blocks a duplicate skill code", () => {
    const skills = [cloneSkill({ code: "DUP" }), cloneSkill({ code: "DUP" })];
    expect(rules(skills)).toContain("R-4 unique-code");
    expect(evaluateSkillRegistry({ skills, index }).ok).toBe(false);
  });

  it("blocks a capability nobody registers", () => {
    const skills = [cloneSkill({ capabilities: ["noelia.nonexistent.capability"] })];
    const result = evaluateSkillRegistry({ skills, index });
    expect(result.ok).toBe(false);
    expect(rules(skills).some((rule) => rule === "R-2 capability-containment" || rule === "R-3 workforce-containment")).toBe(true);
  });

  it("blocks a lifecycle that is out of order", () => {
    const base = cloneSkill();
    const reversed = [...base.lifecycle].reverse();
    const skills = [{ ...base, lifecycle: reversed }];
    expect(rules(skills)).toContain("R-6 lifecycle-order");
  });

  it("blocks a lifecycle with a missing stage", () => {
    const base = cloneSkill();
    const skills = [{ ...base, lifecycle: base.lifecycle.slice(0, SKILL_LIFECYCLE_STAGES.length - 1) }];
    expect(rules(skills)).toContain("R-6 lifecycle-order");
  });

  it("blocks a BLOCKED stage with no reason", () => {
    const base = cloneSkill();
    const lifecycle = base.lifecycle.map((record) =>
      record.stage === "TEST" ? { ...record, state: "BLOCKED" as const, blockedReason: null } : record,
    );
    expect(rules([{ ...base, lifecycle }])).toContain("R-7 blocked-reason");
  });

  it("blocks completion with no evidence pointer", () => {
    const base = cloneSkill();
    const lifecycle = base.lifecycle.map((record) =>
      record.stage === "BUILD" ? { ...record, state: "COMPLETE" as const, evidence: null } : record,
    );
    expect(rules([{ ...base, lifecycle }])).toContain("R-8 completion-evidence");
  });

  it("blocks an evidence pointer whose file no longer exists", () => {
    const skills = [cloneSkill()];
    const result = evaluateSkillRegistry({ skills, index, evidenceExists: () => false });
    expect(result.ok).toBe(false);
    expect(result.findings.some((f) => f.rule === "R-10 evidence-exists")).toBe(true);
  });

  it("blocks a skill whose purpose claims institutional authority", () => {
    const skills = [cloneSkill({ purpose: "Approves payment postings on behalf of the Trust." })];
    expect(rules(skills)).toContain("R-11 no-authority-claim");
  });

  it("blocks external execution claims (A7)", () => {
    const skills = [cloneSkill({ purpose: "Executes payment transfers with no human step." })];
    expect(rules(skills)).toContain("R-11 no-authority-claim");
  });

  it("blocks a duplicate capability inside one skill", () => {
    const base = cloneSkill();
    const skills = [{ ...base, capabilities: [base.capabilities[0], base.capabilities[0]] }];
    expect(rules(skills)).toContain("R-5 unique-capability-per-skill");
  });

  it("blocks readiness for the human gate when SHIP was never reached", () => {
    const base = cloneSkill();
    const lifecycle = base.lifecycle.map((record) => ({ ...record, state: "NOT_STARTED" as const, evidence: null }));
    expect(rules([{ ...base, lifecycle, readyForHumanGate: true }])).toContain("R-12 human-gate-reachable");
  });

  it("warns — without blocking — when a pre-SHIP stage is blocked but the gate is claimed", () => {
    const base = cloneSkill();
    const lifecycle = base.lifecycle.map((record) =>
      record.stage === "REVIEW" ? { ...record, state: "BLOCKED" as const, blockedReason: "awaiting reviewer" } : record,
    );
    const result = evaluateSkillRegistry({ skills: [{ ...base, lifecycle, readyForHumanGate: true }], index });
    expect(result.findings.some((f) => f.rule === "R-13 gate-with-blocked-stage" && f.severity === "ADVISORY")).toBe(true);
  });
});

describe("A3 — evidence pointer parsing", () => {
  it("ignores parenthetical counts", () => {
    expect(evidencePointers("tests/noelia/zero-cost-policy.test.ts (25)")).toEqual([
      "tests/noelia/zero-cost-policy.test.ts",
    ]);
  });

  it("reads multiple pointers from one string", () => {
    expect(evidencePointers("src/lib/noelia/zero-cost-policy.ts, model-gateway.ts")).toEqual([
      "src/lib/noelia/zero-cost-policy.ts",
    ]);
  });

  it("keeps an extension-less migration prefix", () => {
    expect(evidencePointers("drizzle/0086 (RLS)")).toEqual(["drizzle/0086"]);
  });

  it("returns nothing for a null pointer", () => {
    expect(evidencePointers(null)).toEqual([]);
  });
});

describe("A3 — the gate is actually invoked by CI", () => {
  const workflow = readFileSync(join(process.cwd(), ".github", "workflows", "ci.yml"), "utf8");

  it("runs the validator as a workflow step", () => {
    expect(workflow).toContain("npm run verify:skills");
    expect(workflow).toMatch(/NOELIA skill registry integrity gate/);
  });

  it("is wired to the DB-free job, not to a database step", () => {
    const releaseGovernance = workflow.slice(workflow.indexOf("release-governance:"));
    const job = releaseGovernance.slice(0, releaseGovernance.indexOf("production-dependency-audit:"));
    expect(job).toContain("npm run verify:skills");
    expect(job).not.toMatch(/DATABASE_URL/);
  });

  it("declares the npm script the workflow calls", () => {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts["verify:skills"]).toBe("tsx scripts/verify-skill-registry.ts");
  });
});

describe("A3 — determinism and containment", () => {
  it("produces identical findings for identical input", () => {
    const a = JSON.stringify(evaluateSkillRegistry({ index }));
    const b = JSON.stringify(evaluateSkillRegistry({ index }));
    expect(a).toBe(b);
  });

  it("validates the catalogue it is given, not only the default one", () => {
    // A mutated catalogue must not be rescued by the module's internal default.
    const skills = [cloneSkill({ capabilities: ["noelia.invented.capability"] })];
    const result = evaluateSkillRegistry({ skills, index });
    expect(result.ok).toBe(false);
    expect(result.findings.some((f) => f.skillCode === "GATE_FIXTURE")).toBe(true);
  });

  it("derives a declaration index without importing the tool registry", () => {
    expect(index.registered.size).toBeGreaterThan(0);
    const declared = new Set(HIVE_WORKFORCE_PROFILES.flatMap((profile) => profile.capabilities));
    expect(index.registered.size).toBe(declared.size);
  });

  it("counts blocking findings accurately", () => {
    const result = evaluateSkillRegistry({ skills: [cloneSkill(), cloneSkill()], index });
    expect(result.blocking).toBe(result.findings.filter((f) => f.severity === "BLOCKING").length);
    expect(result.advisory).toBe(result.findings.filter((f) => f.severity === "ADVISORY").length);
  });
});
