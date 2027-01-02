import { describe, expect, it } from "vitest";
import { createDefaultNoeliaToolRegistry } from "@/lib/noelia/default-tools";
import { BeyuNoeliaHermesAgentRuntime } from "@/lib/noelia/hermes-runtime";
import { resolveHermesRuntimeConfig } from "@/lib/noelia/hermes-config";

/**
 * AGENT SURFACE GUARD.
 *
 * The Hermes increment must not widen what an AI runtime can DO. This suite
 * freezes the governed tool surface and asserts that the agent runtime adds no
 * authority to it:
 *
 *   · Every governed tool name is on a frozen list — adding a tool is a
 *     deliberate, reviewable change to `src/lib/noelia/default-tools.ts`, never
 *     a side effect of an agent integration.
 *   · No shell / process / filesystem / arbitrary-SQL / agent-run capability
 *     exists anywhere on the tool surface.
 *   · CAP_POSTING (and the other consequential operations) still have no tool
 *     path, so an agent cannot reach them through the registry.
 *   · The Hermes runtime is not registered as a tool, exposes no tool-execution
 *     authority, and cannot be turned into a model provider.
 */

/**
 * Frozen inventory. Sorted; add entries only with a reviewed code change.
 *
 * The four `commerce.*` entries are the Enterprise Commerce, Distribution &
 * Telecom advisory tools registered by `src/lib/noelia/commerce-tools.ts`
 * (sideEffects NONE, risk LOW, read/simulate only, CAP_POSTING still LOCKED).
 * They were added to the registry without this list being updated, so CI failed
 * here with "unexpected new governed tool(s)" — which is the guard doing its
 * job. Registering them is the deliberate, reviewed change it asks for; the
 * no-authority assertions below still apply to them unchanged.
 */
const FROZEN_TOOL_NAMES = [
  "agriculture.export.analytics",
  "agriculture.export.compliance.readiness",
  "agriculture.export.documents.missing",
  "agriculture.export.orders.summary",
  "agriculture.export.shipment.exceptions",
  "agriculture.export.traceability.query",
  "agriculture.operations.observe",
  "ai.evaluations.list",
  "ai.identity.read",
  "ai.incidents.list",
  "ai.killswitch.list",
  "ai.model.route",
  "ai.providers.list",
  "ai.risk.register.list",
  "ai.routing.decisions.list",
  "analytics.run",
  "commerce.distribution.read",
  "commerce.overview.read",
  "commerce.scenario.simulate",
  "commerce.telecom.readiness",
  "compliance.analysis",
  "compliance.obligation.query",
  "commerce.distribution.read",
  "commerce.overview.read",
  "commerce.scenario.simulate",
  "commerce.telecom.readiness",
  "cross.os.intelligence",
  "family.capital.committee",
  "family.capital.intelligence",
  "family.capital.investments",
  "family.capital.liquidity",
  "family.capital.obligations",
  "family.capital.simulate",
  "family.protection.policies",
  "family.protection.review-package",
  "finance.capital.pipeline",
  "finance.capital_formation.positions_by_origin",
  "finance.cash.position",
  "finance.fx.view",
  "finance.intelligence.market_capitalization",
  "finance.intelligence.price_earnings",
  "finance.maturity.profile",
  "finance.private_capital.fund_positions",
  "finance.reconciliation.status",
  "finance.treasury.aggregate",
  "finance.valuation.assumption_fingerprint",
  "finance.waterfall.latest",
  "foundation.compliance.posture",
  "foundation.formation.draft",
  "foundation.funds.position",
  "foundation.grants.pipeline",
  "foundation.registry.summary",
  "foundation.structure.draft",
  "governance.resolution.query",
  "governance.strategic.objectives",
  "government.integration.status",
  "hcm.compensation.entitlement_summary",
  "hcm.employee.aggregate",
  "hcm.organization.structure",
  "hcm.succession.signals",
  "hcm.turnover.analyze",
  "hcm.workforce.observe",
  "hcm.workforce.quality",
  "health.runtime.status",
  "knowledge.ingest",
  "knowledge.publish",
  "knowledge.rag.search",
  "knowledge.replace",
  "legal.authority.status",
  // X10THINK legal intelligence — read-only registry/consistency reporting.
  // Transitions, approvals and consistency verdicts have NO tool path; they
  // remain human-governed (`contracts:authority`) in a reviewed change.
  "legal.consistency.check",
  "legal.knowledge.query",
  "legal.registry.lifecycle",
  "legal.registry.search",
  "legal.registry.summary",
  // MCM (multi-company) read-only portfolio intelligence. Each is an adapter over
  // `src/lib/mcm/read-services.ts` with `sideEffects: NONE` — company creation,
  // lifecycle transitions, ownership validation, filings, intercompany
  // reconciliation, consolidation runs and capital approval have no tool path.
  "mcm.company.financial_snapshot",
  "mcm.consolidation.status",
  "mcm.governance.overview",
  "mcm.integration.health",
  "mcm.intercompany.position",
  "mcm.jurisdiction.coverage",
  "mcm.module_rollup",
  "mcm.ownership.structure",
  "mcm.portfolio.hierarchy",
  "mcm.risk_and_compliance.overview",
  "memory.read",
  "memory.write",
  "model.registry.read",
  // NOELIA COGNITIVE CORE (migration 0084). The eight-brain unified intelligence
  // ecosystem: world model, knowledge graph, decision memory, Intelligence
  // Council, strategic simulation, evaluation posture, personal context and
  // operational awareness. EVERY one is `sideEffects: NONE` and read-only. The
  // cognitive core can observe and advise; it cannot post, approve, widen its own
  // authority or alter an authoritative institutional record. Added here because
  // a new governed capability must be a deliberate, reviewed change to the
  // frozen surface — never a side effect.
  "noelia.council.deliberate",
  "noelia.decision_memory.query",
  "noelia.evaluation.status",
  "noelia.knowledge_graph.query",
  "noelia.operations.status",
  "noelia.personal_context.read",
  "noelia.scenario.simulate",
  "noelia.world_model.query",
  "pricing.markup_margin.analyse",
  "risk.analysis",
  "risk.register.query",
  // PR #117: tax computation explanation. Read-only (sideEffects NONE), scoped
  // to FINANCE_OS `finance:tax.read`, CONFIDENTIAL, and it never approves or
  // submits a return — added here because a new governed tool must be a
  // deliberate, reviewed addition to the frozen surface.
  "tax.computation.explain",
  "tax.knowledge.query",
  "ujenzi.operations.observe",
  "viz.dimensions.explain",
  "viz.holograph.status",
  "viz.scene.summarize",
  // NOELIA executable upgrade (P5): two offline-workplace tools. Both are
  // deliberate, reviewed additions to the frozen surface. `workplace.draft.compose`
  // produces LOCAL DRAFTS only (sideEffects NONE, risk LOW) — it never sends,
  // dispatches or publishes anything; every draft kind maps to an OFFLINE_SAFE
  // action and external sending remains PROHIBITED offline
  // (EXTERNAL_COMMUNICATION_SEND / EXTERNAL_EXECUTION_A7 are unchanged).
  // `workplace.offline.capability` is a read-only capability report
  // (sideEffects NONE, risk LOW). See tests/noelia/workplace-tools.test.ts.
  "workplace.draft.compose",
  "workplace.offline.capability",
];

describe("Governed tool surface is frozen (an agent integration cannot widen it)", () => {
  it("registers exactly the reviewed tool inventory", () => {
    const registry = createDefaultNoeliaToolRegistry();
    const declared = registry.list();

    // Every declared tool must be REGISTERED (declaration alone is not a path).
    for (const tool of declared) expect(tool.registered).toBe(true);

    const names = declared.map((tool) => tool.name).sort();
    const unexpected = names.filter((name) => !FROZEN_TOOL_NAMES.includes(name));
    expect(unexpected, `unexpected new governed tool(s): ${unexpected.join(", ")}`).toEqual([]);
    const removed = FROZEN_TOOL_NAMES.filter((name) => !names.includes(name));
    expect(removed, `governed tool(s) disappeared: ${removed.join(", ")}`).toEqual([]);
  });

  it("exposes no shell, process, filesystem or arbitrary-SQL capability", () => {
    const registry = createDefaultNoeliaToolRegistry();
    const forbidden = /(shell|bash|powershell|exec|spawn|process|filesystem|readfile|writefile|db[._-]?query|sql|raw[._-]?query|agent[._-]?run|hermes|tool[._-]?call)/i;
    const offenders = registry
      .list()
      .map((tool) => tool.name)
      .filter((name) => forbidden.test(name));
    expect(offenders).toEqual([]);
  });

  it("keeps consequential operations off the tool surface entirely", () => {
    const registry = createDefaultNoeliaToolRegistry();
    const names = registry.list().map((tool) => `${tool.name} ${tool.description ?? ""}`).join("\n").toLowerCase();
    // No tool path may exist for these, no matter which runtime asks.
    for (const forbidden of ["cap_posting", "post_journal", "approve_capital", "release_payment", "commit_waterfall"]) {
      expect(names).not.toContain(forbidden);
    }
    // The frozen inventory above is the real guard: a tool that performs a
    // consequential operation would have to be ADDED to it (and to
    // default-tools.ts) in a reviewed change. This change adds none.
  });
});

describe("The Hermes runtime adds no authority to the registry", () => {
  it("registers no agent runtime as a governed tool", () => {
    const registry = createDefaultNoeliaToolRegistry();
    const offenders = registry
      .list()
      .map((tool) => tool.name)
      .filter((name) => /hermes|agent/i.test(name));
    expect(offenders).toEqual([]);
  });

  it("cannot be mounted as a model provider and executes no tools", () => {
    const runtime = new BeyuNoeliaHermesAgentRuntime(resolveHermesRuntimeConfig({} as unknown as NodeJS.ProcessEnv));
    const surface = runtime as unknown as Record<string, unknown>;
    // No AIModelProvider-shaped surface (`run`, `generate`, `execute(...)`
    // returning model output is the AGENT surface, not the provider contract).
    expect(typeof surface.run).toBe("undefined");
    expect(typeof surface.generate).toBe("undefined");
    expect(typeof surface.stream).toBe("undefined");
    expect(typeof surface.health).toBe("undefined");
    expect(runtime.executesTools).toBe(false);
    expect(runtime.agentAuthority).toBe("NONE");
  });
});
