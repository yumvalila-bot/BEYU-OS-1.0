/**
 * Enterprise Commerce, Distribution & Telecom — NOELIA read-only advisory tools.
 *
 * Strictly advisory (`sideEffects: "NONE"`). NOELIA can inspect recorded
 * commercial metrics, agent distribution KPIs, telecom readiness states,
 * reconciliation status, and run pure simulated scenario projections.
 *
 * NOELIA CANNOT:
 *   - create, approve, or alter products, prices, suppliers, or agents
 *   - create orders, verify payments, trigger telecom fulfilment, or issue refunds
 *   - approve settlements, move float, or post journals (`CAP_POSTING` stays LOCKED)
 *   - claim simulated scenario figures as actual or audited revenue/profit
 *
 * Evidence labels emitted on every finding:
 *   `RECORDED`, `DERIVED`, `ESTIMATED`, `SIMULATED`, `PREDICTED`, `UNAVAILABLE`
 */
import { z } from "zod";
import { hasDatabaseTransactionContext } from "@/db";
import { getCommerceExecutiveOverview } from "@/lib/commerce/service";
import { DATA_HARAKA_ILLUSTRATIVE_SCENARIO, simulateCommerceScenario } from "@/lib/commerce/simulator";
import { getDistributionOverview } from "@/lib/distribution/service";
import { getTelecomOverview } from "@/lib/telecom/service";
import type { NoeliaToolRegistry } from "./tool-registry";
import { noeliaToolOutputSchema } from "./default-tools";
import type { NoeliaFinding } from "./types";

const AUDIT = { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" } as const;

const ENVELOPE = z.object({ question: z.string().optional() }).passthrough().optional();

const SCENARIO_INPUT = z
  .object({
    agentsCount: z.number().int().min(0).max(100_000).optional(),
    dailyOrdersPerAgent: z.number().int().min(0).max(10_000).optional(),
    daysPerPeriod: z.number().int().min(1).max(366).optional(),
    averageUnitPriceMinor: z.string().regex(/^\d+$/).optional(),
    averageWholesaleCostMinor: z.string().regex(/^\d+$/).optional(),
    averageCommissionPerOrderMinor: z.string().regex(/^\d+$/).optional(),
    paymentFeeBps: z.number().int().min(0).max(10_000).optional(),
    refundRateBps: z.number().int().min(0).max(10_000).optional(),
    failureRateBps: z.number().int().min(0).max(10_000).optional(),
    fixedOperatingCostMinor: z.string().regex(/^\d+$/).optional(),
    targetProfitMinor: z.string().regex(/^\d+$/).optional(),
    question: z.string().optional(),
  })
  .passthrough()
  .optional();

function requireContext() {
  if (!hasDatabaseTransactionContext()) {
    throw new Error("Noelia commerce tools require canonical tenant context");
  }
}

export function registerCommerceTools(registry: NoeliaToolRegistry): void {
  registry.register({
    name: "commerce.overview.read",
    permission: "commerce:read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description:
      "Read-only executive summary of Enterprise Commerce brands, catalogue, orders, open alerts, and non-posting Finance OS evidence posture. Labels figures strictly as RECORDED, DERIVED, SIMULATED, or UNAVAILABLE.",
    metadata: {
      stableId: "cap-commerce-overview-read",
      version: "1.0.0",
      ownerRole: "GROUP_CEO",
      domain: "ENTERPRISE_COMMERCE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: AUDIT,
      inputSchema: ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: async (context) => {
      requireContext();
      const overview = await getCommerceExecutiveOverview(context.principal.tenantId);
      const t = overview.totals;
      const evidenceTag = overview.epistemicPosture;

      const findings: NoeliaFinding[] = [
        {
          label: "Commercial evidence posture",
          value: `${evidenceTag} (CAP_POSTING: ${overview.capPostingStatus}, journalsPosted: ${overview.journalsPosted})`,
          kind: "FACT",
          status: evidenceTag === "UNAVAILABLE" ? "UNAVAILABLE" : "OBSERVED",
          provenance: "commerce_financial_evidence",
        },
        {
          label: "Active brands / products / verified suppliers",
          value: `${t.brands} brands · ${t.activeProducts}/${t.products} active SKUs · ${t.verifiedSuppliers}/${t.suppliers} verified suppliers`,
          kind: "FACT",
          status: t.brands > 0 || t.products > 0 ? "OBSERVED" : "UNAVAILABLE",
          provenance: "commerce_brands,commerce_products,commerce_suppliers",
        },
        {
          label: "Orders snapshot (sampled)",
          value: `${t.completedOrders} completed · ${t.pendingPaymentOrders} pending payment · ${t.failedOrders} failed · ${t.refundedOrders} refunded · ${t.manualReviewOrders} manual review`,
          kind: "FACT",
          status: t.ordersSampled > 0 ? "OBSERVED" : "UNAVAILABLE",
          provenance: "commerce_orders",
        },
        {
          label: "Gross profit (non-audited commercial basis)",
          value: `${t.recordedGrossProfitMinor} minor units (reconciliation pending: ${t.reconciliationPendingEvidence})`,
          kind: "FACT",
          status: t.ordersSampled > 0 ? "OBSERVED" : "UNAVAILABLE",
          provenance: "commerce_orders.gross_profit_minor",
        },
      ];

      return {
        headline: `Enterprise Commerce posture: ${evidenceTag} (${t.openAlerts} open alerts)`,
        narrative:
          "Read-only summary derived from governed commerce tables. Revenue and profit figures are commercial operational evidence only — Finance OS (`CAP_POSTING` LOCKED) remains the sole general-ledger authority.",
        findings,
        sources: [
          {
            kind: "TABLE",
            ref: "commerce_orders",
            label: "Enterprise Commerce Orders",
            authority: "TENANT_OPERATIONAL",
          },
        ],
        confidence: overview.epistemicPosture === "UNAVAILABLE" ? 0.4 : 0.9,
        humanReviewRequired: t.manualReviewOrders > 0 || t.openAlerts > 0,
      };
    },
  });

  registry.register({
    name: "commerce.distribution.read",
    permission: "distribution:read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description:
      "Read-only advisory summary of the distribution agent hierarchy, active commission plans, operational float accounts (not customer funds), and pending maker-checker settlements.",
    metadata: {
      stableId: "cap-commerce-distribution-read",
      version: "1.0.0",
      ownerRole: "GROUP_CFO",
      domain: "ENTERPRISE_COMMERCE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: AUDIT,
      inputSchema: ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: async (context) => {
      requireContext();
      const dist = await getDistributionOverview(context.principal.tenantId);
      const findings: NoeliaFinding[] = [
        {
          label: "Agent network (RECORDED)",
          value: `${dist.totals.activeAgents} active / ${dist.totals.totalAgents} total agents across ${dist.territories.length} territories`,
          kind: "FACT",
          status: dist.totals.totalAgents > 0 ? "OBSERVED" : "UNAVAILABLE",
          provenance: "distribution_agents",
        },
        {
          label: "Commissions & settlements (DERIVED)",
          value: `Net accrued: ${dist.totals.netAccruedCommissionMinor} minor · ${dist.totals.activePlans} active plan(s) · ${dist.totals.pendingSettlements} pending settlement(s)`,
          kind: "FACT",
          status: dist.commissions.length > 0 ? "OBSERVED" : "UNAVAILABLE",
          provenance: "distribution_commissions,distribution_settlements",
        },
        {
          label: "Operational float posture",
          value: `${dist.floatAccounts.length} visibility account(s); legally held customer funds: FALSE (enforced by DB CHECK)`,
          kind: "FACT",
          status: "OBSERVED",
          provenance: "distribution_float_accounts",
        },
      ];
      return {
        headline: `Distribution network: ${dist.totals.activeAgents} active agents, ${dist.totals.pendingSettlements} pending settlements`,
        findings,
        confidence: 0.9,
        humanReviewRequired: dist.totals.pendingSettlements > 0,
      };
    },
  });

  registry.register({
    name: "commerce.telecom.readiness",
    permission: "telecom:read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description:
      "Read-only status of telecom fulfilment adapter readiness, operator policy governance, and ambiguous fulfilment requests requiring manual review. Never triggers fulfilment.",
    metadata: {
      stableId: "cap-commerce-telecom-readiness",
      version: "1.0.0",
      ownerRole: "CHIEF_RISK_COMPLIANCE",
      domain: "ENTERPRISE_COMMERCE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: AUDIT,
      inputSchema: ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: async (context) => {
      requireContext();
      const tel = await getTelecomOverview(context.principal.tenantId);
      const findings: NoeliaFinding[] = [
        {
          label: "Real telecom fulfilment gate (RECORDED)",
          value: tel.realFulfilmentAnyEnabled
            ? "AT LEAST ONE NON-MOCK PROVIDER ENABLED — verify approval records"
            : "DISABLED BY DEFAULT — sandbox/simulation only",
          kind: "FACT",
          status: "OBSERVED",
          provenance: "telecom_providers.real_fulfilment_enabled",
        },
        {
          label: "Configured providers",
          value:
            tel.providers.length === 0
              ? "UNAVAILABLE (catalogue not initialized)"
              : tel.providers.map((p) => `${p.providerCode}:${p.integrationState}`).join(", "),
          kind: "FACT",
          status: tel.providers.length > 0 ? "OBSERVED" : "UNAVAILABLE",
          provenance: "telecom_providers",
        },
        {
          label: "Ambiguous requests awaiting manual review",
          value: String(tel.ambiguousPendingReview),
          kind: "FACT",
          status: "OBSERVED",
          provenance: "telecom_fulfilment_requests",
        },
      ];
      return {
        headline: `Telecom readiness: ${tel.realFulfilmentAnyEnabled ? "REAL_ENABLED" : "SIMULATION_ONLY"} (${tel.ambiguousPendingReview} manual review)`,
        findings,
        confidence: 1,
        humanReviewRequired: tel.ambiguousPendingReview > 0 || tel.realFulfilmentAnyEnabled,
      };
    },
  });

  registry.register({
    name: "commerce.scenario.simulate",
    permission: "commerce:read",
    classification: "INTERNAL",
    risk: "LOW",
    description:
      "Pure read-only profitability scenario simulation (always labelled SIMULATED). Defaults to the illustrative DATA HARAKA TZ 30-agent × 10/day × TZS 200 × 30d = TZS 1,800,000 model.",
    metadata: {
      stableId: "cap-commerce-scenario-simulate",
      version: "1.0.0",
      ownerRole: "GROUP_CFO",
      domain: "ENTERPRISE_COMMERCE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 5000,
      retryPolicy: { maxRetries: 1, backoffMs: 100 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: AUDIT,
      inputSchema: SCENARIO_INPUT,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: async (_context, rawInput) => {
      const parsed = (SCENARIO_INPUT.parse(rawInput ?? {}) ?? {}) as NonNullable<z.infer<typeof SCENARIO_INPUT>>;
      const sim = simulateCommerceScenario({
        ...DATA_HARAKA_ILLUSTRATIVE_SCENARIO,
        agentsCount: parsed.agentsCount ?? DATA_HARAKA_ILLUSTRATIVE_SCENARIO.agentsCount,
        dailyOrdersPerAgent: parsed.dailyOrdersPerAgent ?? DATA_HARAKA_ILLUSTRATIVE_SCENARIO.dailyOrdersPerAgent,
        daysPerPeriod: parsed.daysPerPeriod ?? DATA_HARAKA_ILLUSTRATIVE_SCENARIO.daysPerPeriod,
        averageUnitPriceMinor: parsed.averageUnitPriceMinor
          ? BigInt(parsed.averageUnitPriceMinor)
          : DATA_HARAKA_ILLUSTRATIVE_SCENARIO.averageUnitPriceMinor,
        averageWholesaleCostMinor: parsed.averageWholesaleCostMinor
          ? BigInt(parsed.averageWholesaleCostMinor)
          : DATA_HARAKA_ILLUSTRATIVE_SCENARIO.averageWholesaleCostMinor,
        averageCommissionPerOrderMinor: parsed.averageCommissionPerOrderMinor
          ? BigInt(parsed.averageCommissionPerOrderMinor)
          : DATA_HARAKA_ILLUSTRATIVE_SCENARIO.averageCommissionPerOrderMinor,
        paymentFeeBps: parsed.paymentFeeBps ?? DATA_HARAKA_ILLUSTRATIVE_SCENARIO.paymentFeeBps,
        refundRateBps: parsed.refundRateBps ?? DATA_HARAKA_ILLUSTRATIVE_SCENARIO.refundRateBps,
        failureRateBps: parsed.failureRateBps ?? DATA_HARAKA_ILLUSTRATIVE_SCENARIO.failureRateBps,
        fixedOperatingCostMinor: parsed.fixedOperatingCostMinor
          ? BigInt(parsed.fixedOperatingCostMinor)
          : DATA_HARAKA_ILLUSTRATIVE_SCENARIO.fixedOperatingCostMinor,
        targetProfitMinor: parsed.targetProfitMinor
          ? BigInt(parsed.targetProfitMinor)
          : DATA_HARAKA_ILLUSTRATIVE_SCENARIO.targetProfitMinor,
      });

      return {
        headline: `[SIMULATED] ${sim.grossProfitBeforeCostsDisplay} gross profit (${sim.netProfitDisplay} net vs target)`,
        narrative: sim.disclaimer,
        findings: [
        {
          label: "Epistemic label",
          value: "SIMULATED — illustrative model only, never actual revenue",
          kind: "FACT",
          status: "SCENARIO",
          provenance: "commerce-simulator",
        },
        {
          label: "Gross profit before commissions/fees",
          value: sim.grossProfitBeforeCostsDisplay,
          kind: "INFERENCE",
          status: "SCENARIO",
          provenance: "commerce-simulator",
        },
        {
          label: "Net profit after costs",
          value: `${sim.netProfitDisplay} (target achieved: ${sim.targetAchieved ? "YES" : "NO"})`,
          kind: "INFERENCE",
          status: "SCENARIO",
          provenance: "commerce-simulator",
        },
        ],
        confidence: 0.5,
        humanReviewRequired: true,
      };
    },
  });
}
