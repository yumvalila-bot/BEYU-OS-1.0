/**
 * NOELIA skill registry integrity gate (A3).
 *
 * `assertSkillRegistryIntegrity()` already exists and is tested — this module does
 * not replace it. It adds the three things a *CI gate* needs and a unit test
 * cannot provide:
 *
 *   1. findings instead of a thrown string, so a failure message is useful;
 *   2. checks the existing assertion does not make (completion without evidence,
 *      evidence pointers that no longer exist on disk, authority language in a
 *      skill's stated purpose);
 *   3. an injectable `evidenceExists` so the gate can be exercised against
 *      deliberately broken catalogues without editing source.
 *
 * It validates a catalogue; it does not judge whether the evidence is true. A
 * guard cannot verify a claim, and pretending otherwise is how false confidence
 * enters a system.
 */

import {
  SKILL_LIFECYCLE_STAGES,
  assertSkillRegistryIntegrity,
  skillRegistrySummary,
  type AgentSkill,
} from "./agent-skills";
import { HIVE_WORKFORCE_PROFILES, type WorkforceCapabilityIndex } from "./workforce";
import { AGENT_SKILLS } from "./agent-skills";

export type GateSeverity = "BLOCKING" | "ADVISORY";

export type GateFinding = {
  rule: string;
  severity: GateSeverity;
  message: string;
  skillCode?: string;
};

export type SkillRegistryGateInput = {
  skills?: readonly AgentSkill[];
  /** Live capability index. Defaults to one derived from the workforce declarations. */
  index?: WorkforceCapabilityIndex;
  /** Injected filesystem probe. Absent means evidence paths are not checked. */
  evidenceExists?: (pointer: string) => boolean;
  /** Root used only to make messages readable. */
  rootLabel?: string;
};

export type SkillRegistryGateResult = {
  findings: GateFinding[];
  blocking: number;
  advisory: number;
  ok: boolean;
};

/**
 * Phrases that would turn a skill description into a claim of institutional
 * authority. NOELIA proposes; it never approves, posts, signs or executes.
 */
const AUTHORITY_LANGUAGE: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(approve|approves|approval authority|authorizes?|authorises?)\b[^.]{0,40}\b(payment|posting|capital|grant|loan|transaction)/i, "claims approval authority over a consequential action"],
  [/\bpost(s|ing)? to (the )?(ledger|journal|general ledger)\b/i, "claims the ability to post to the ledger"],
  [/\b(sign|signs|signatory)\b[^.]{0,30}\b(on behalf|contract|instrument)/i, "claims signature authority"],
  [/\b(execute|executes|executing)\b[^.]{0,40}\b(payment|transfer|external action)\b/i, "claims external execution (A7 is prohibited)"],
  [/\b(grant|grants|granting)\b[^.]{0,30}\b(approval|permission|privilege)\b/i, "claims the ability to grant permissions or approvals"],
];

/** Extract path-like pointers from an evidence string ("a.ts, b.md (25 tests)"). */
export function evidencePointers(evidence: string | null): string[] {
  if (!evidence) return [];
  const cleaned = evidence.replace(/\([^)]*\)/g, " ");
  // Only pointers that name a location are checkable. A bare filename
  // ("model-gateway.ts") is ambiguous — which directory? — so it is reported by
  // R-9 style advisory instead of being guessed at.
  const matches = cleaned.match(/[\w@.-]+\/[\w@./-]+/g) ?? [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of matches) {
    const pointer = raw.replace(/^[.\s]+/, "").replace(/[,;:]$/, "");
    if (pointer.length === 0 || seen.has(pointer)) continue;
    // A bare filename with no directory is only checkable if it has an extension.
    seen.add(pointer);
    out.push(pointer);
  }
  return out;
}

/** Index built from the workforce declarations alone (no database, no registry import). */
export function workforceDeclarationIndex(): WorkforceCapabilityIndex {
  const registered = new Set<string>();
  for (const profile of HIVE_WORKFORCE_PROFILES) {
    for (const capability of profile.capabilities) registered.add(capability);
  }
  return { registered, riskOf: () => null };
}

function push(findings: GateFinding[], finding: GateFinding): void {
  findings.push(finding);
}

export function evaluateSkillRegistry(input: SkillRegistryGateInput = {}): SkillRegistryGateResult {
  const skills = input.skills ?? AGENT_SKILLS;
  const index = input.index ?? workforceDeclarationIndex();
  const findings: GateFinding[] = [];

  // R-1 — the existing canonical assertion, wrapped so its message survives.
  try {
    assertSkillRegistryIntegrity(index, skills);
  } catch (error) {
    push(findings, {
      rule: "R-1 canonical-integrity",
      severity: "BLOCKING",
      message: error instanceof Error ? error.message : String(error),
    });
  }

  // R-2 — the canonical assertion imports AGENT_SKILLS for its workforce
  // containment check, so a mutated catalogue can pass it. Re-check containment
  // against the catalogue actually supplied.
  for (const skill of skills) {
    const unheld = skill.capabilities.filter((capability) => !index.registered.has(capability));
    if (unheld.length > 0) {
      push(findings, {
        rule: "R-2 capability-containment",
        severity: "BLOCKING",
        skillCode: skill.code,
        message: `names capabilities that are not registered or held by any specialist: ${unheld.join(", ")}`,
      });
    }
  }
  const declared = new Set<string>();
  for (const profile of HIVE_WORKFORCE_PROFILES) for (const capability of profile.capabilities) declared.add(capability);
  for (const skill of skills) {
    const unheld = skill.capabilities.filter((capability) => !declared.has(capability));
    if (unheld.length > 0) {
      push(findings, {
        rule: "R-3 workforce-containment",
        severity: "BLOCKING",
        skillCode: skill.code,
        message: `names capabilities no specialist profile declares: ${unheld.join(", ")}`,
      });
    }
  }

  const codes = new Set<string>();
  for (const skill of skills) {
    if (codes.has(skill.code)) {
      push(findings, {
        rule: "R-4 unique-code",
        severity: "BLOCKING",
        skillCode: skill.code,
        message: "duplicate skill code",
      });
    }
    codes.add(skill.code);

    const seenCapabilities = new Set<string>();
    for (const capability of skill.capabilities) {
      if (seenCapabilities.has(capability)) {
        push(findings, {
          rule: "R-5 unique-capability-per-skill",
          severity: "BLOCKING",
          skillCode: skill.code,
          message: `declares capability '${capability}' more than once`,
        });
      }
      seenCapabilities.add(capability);
    }

    const stageNames = skill.lifecycle.map((record) => record.stage);
    if (stageNames.join(",") !== SKILL_LIFECYCLE_STAGES.join(",")) {
      push(findings, {
        rule: "R-6 lifecycle-order",
        severity: "BLOCKING",
        skillCode: skill.code,
        message: `lifecycle must declare exactly ${SKILL_LIFECYCLE_STAGES.join(" → ")} in order (got ${stageNames.join(",") || "nothing"})`,
      });
    }

    for (const record of skill.lifecycle) {
      if (record.state === "BLOCKED" && !record.blockedReason) {
        push(findings, {
          rule: "R-7 blocked-reason",
          severity: "BLOCKING",
          skillCode: skill.code,
          message: `stage ${record.stage} is BLOCKED without a blockedReason`,
        });
      }
      if (record.state === "COMPLETE" && !record.evidence) {
        push(findings, {
          rule: "R-8 completion-evidence",
          severity: "BLOCKING",
          skillCode: skill.code,
          message: `stage ${record.stage} is COMPLETE with no evidence pointer — completion without evidence is a claim`,
        });
      }
      if (record.state === "NOT_STARTED" && record.evidence) {
        push(findings, {
          rule: "R-9 evidence-without-state",
          severity: "ADVISORY",
          skillCode: skill.code,
          message: `stage ${record.stage} carries evidence while NOT_STARTED`,
        });
      }
      if (input.evidenceExists) {
        for (const pointer of evidencePointers(record.evidence)) {
          if (!input.evidenceExists(pointer)) {
            push(findings, {
              rule: "R-10 evidence-exists",
              severity: "BLOCKING",
              skillCode: skill.code,
              message: `stage ${record.stage} cites '${pointer}', which does not exist${input.rootLabel ? ` under ${input.rootLabel}` : ""}`,
            });
          }
        }
      }
    }

    for (const [pattern, claim] of AUTHORITY_LANGUAGE) {
      if (pattern.test(skill.purpose)) {
        push(findings, {
          rule: "R-11 no-authority-claim",
          severity: "BLOCKING",
          skillCode: skill.code,
          message: `purpose ${claim}; NOELIA is advisory and never holds institutional authority`,
        });
      }
    }

    if (skill.readyForHumanGate) {
      const ship = skill.lifecycle.find((record) => record.stage === "SHIP");
      if (!ship || ship.state === "NOT_STARTED") {
        push(findings, {
          rule: "R-12 human-gate-reachable",
          severity: "BLOCKING",
          skillCode: skill.code,
          message: "claims readiness for the human gate without reaching SHIP",
        });
      }
      // SHIP is expected to be BLOCKED while the work waits for a human merge.
      if (skill.lifecycle.some((record) => record.state === "BLOCKED" && record.stage !== "SHIP")) {
        push(findings, {
          rule: "R-13 gate-with-blocked-stage",
          severity: "ADVISORY",
          skillCode: skill.code,
          message: "ready for the human gate while a stage is BLOCKED — verify the gate is still meaningful",
        });
      }
    }
  }

  // R-14 — the Command Centre summary must describe the same catalogue.
  const summary = skillRegistrySummary();
  if (summary.length !== AGENT_SKILLS.length && skills === AGENT_SKILLS) {
    push(findings, {
      rule: "R-14 summary-consistency",
      severity: "BLOCKING",
      message: `skillRegistrySummary() returned ${summary.length} rows for ${AGENT_SKILLS.length} skills`,
    });
  }

  const blocking = findings.filter((finding) => finding.severity === "BLOCKING").length;
  const advisory = findings.filter((finding) => finding.severity === "ADVISORY").length;
  return { findings, blocking, advisory, ok: blocking === 0 };
}

/** Human-readable lines for CI logs. Deterministic order. */
export function renderGateReport(result: SkillRegistryGateResult): string[] {
  const lines = result.findings.map(
    (finding) =>
      `${finding.severity === "BLOCKING" ? "FAIL" : "WARN"}  ${finding.rule}${finding.skillCode ? ` [${finding.skillCode}]` : ""} — ${finding.message}`,
  );
  lines.push(
    `NOELIA skill registry gate: ${result.findings.length} findings, ${result.blocking} blocking, ${result.advisory} advisory.`,
  );
  if (result.ok) {
    lines.push("No blocking findings. This proves the catalogue is internally consistent — not that its evidence is true.");
  }
  return lines;
}
