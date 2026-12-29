import { describe, expect, it } from "vitest";
import {
  collectDownlineAgentIds,
  HierarchyValidationError,
  validateAgentHierarchyAssignment,
  type AgentNode,
} from "@/lib/distribution/hierarchy";
import { calculateCommission, CommissionEligibilityError } from "@/lib/distribution/commission";
import { getTelecomAdapter, TELECOM_PROVIDER_CATALOGUE } from "@/lib/telecom/adapter";
import { evaluateOperatorPolicies } from "@/lib/telecom/policy-engine";

describe("Distribution — hierarchy cycle, tier & cross-tenant protection", () => {
  const nodes: AgentNode[] = [
    { id: "A-COMP", tenantId: "TNT-1", agentTier: "COMPANY_DIRECT", parentAgentId: null },
    { id: "A-MAST", tenantId: "TNT-1", agentTier: "MASTER_AGENT", parentAgentId: "A-COMP" },
    { id: "A-SUP", tenantId: "TNT-1", agentTier: "SUPER_AGENT", parentAgentId: "A-MAST" },
    { id: "A-AGT", tenantId: "TNT-1", agentTier: "AGENT", parentAgentId: "A-SUP" },
    { id: "A-OTHER", tenantId: "TNT-2", agentTier: "MASTER_AGENT", parentAgentId: null },
  ];

  it("rejects self-parenting, cross-tenant parents, inverted tiers, and cycles", () => {
    expect(() =>
      validateAgentHierarchyAssignment({
        agentId: "A-AGT",
        tenantId: "TNT-1",
        agentTier: "AGENT",
        proposedParentId: "A-AGT",
        existingNodes: nodes,
      }),
    ).toThrow(HierarchyValidationError);

    expect(() =>
      validateAgentHierarchyAssignment({
        agentId: "A-NEW",
        tenantId: "TNT-1",
        agentTier: "AGENT",
        proposedParentId: "A-OTHER",
        existingNodes: nodes,
      }),
    ).toThrow(/Cross-tenant/);

    expect(() =>
      validateAgentHierarchyAssignment({
        agentId: "A-MAST",
        tenantId: "TNT-1",
        agentTier: "MASTER_AGENT",
        proposedParentId: "A-AGT",
        existingNodes: nodes,
      }),
    ).toThrow(/cannot report to/);

    expect(() =>
      validateAgentHierarchyAssignment({
        agentId: "A-COMP",
        tenantId: "TNT-1",
        agentTier: "MASTER_AGENT",
        proposedParentId: "A-COMP",
        existingNodes: nodes,
      }),
    ).toThrow(/own parent/);
  });

  it("collects downline agent IDs cleanly", () => {
    expect(collectDownlineAgentIds("A-COMP", nodes)).toEqual(["A-MAST", "A-SUP", "A-AGT"]);
    expect(collectDownlineAgentIds("A-AGT", nodes)).toEqual([]);
  });
});

describe("Distribution — deterministic versioned commission engine", () => {
  const basePlan = {
    id: "DCPL-1",
    code: "STD-TZ-2026",
    version: 1,
    ruleType: "FIXED" as const,
    currency: "TZS",
    fixedAmountMinor: "50",
    rateBps: 0,
    tiers: [],
    bonusThresholdUnits: null,
    bonusAmountMinor: "0",
    status: "ACTIVE",
    effectiveFrom: "2026-01-01",
    effectiveTo: "2026-12-31",
  };

  it("calculates FIXED, PERCENTAGE, TIERED, and BONUS commissions deterministically", () => {
    expect(
      calculateCommission({
        plan: basePlan,
        orderStatus: "FULFILLED",
        paymentStatus: "VERIFIED",
        fulfilmentStatus: "SUCCEEDED",
        netRevenueMinor: "3000",
        quantity: 2,
        orderDate: "2026-06-01",
      }).amountMinor,
    ).toBe(BigInt(100));

    expect(
      calculateCommission({
        plan: { ...basePlan, ruleType: "PERCENTAGE", rateBps: 500 },
        orderStatus: "COMPLETED",
        paymentStatus: "VERIFIED",
        fulfilmentStatus: "SUCCEEDED",
        netRevenueMinor: "10000",
        quantity: 1,
        orderDate: "2026-06-01",
      }).amountMinor,
    ).toBe(BigInt(500));

    expect(
      calculateCommission({
        plan: {
          ...basePlan,
          ruleType: "TIERED",
          tiers: [
            { minUnits: 1, maxUnits: 99, fixedAmountMinor: "40" },
            { minUnits: 100, maxUnits: null, fixedAmountMinor: "75" },
          ],
        },
        orderStatus: "FULFILLED",
        paymentStatus: "VERIFIED",
        fulfilmentStatus: "SUCCEEDED",
        netRevenueMinor: "1500",
        quantity: 2,
        periodUnitsAchieved: 150,
        orderDate: "2026-06-01",
      }).amountMinor,
    ).toBe(BigInt(150));

    expect(
      calculateCommission({
        plan: { ...basePlan, ruleType: "BONUS", fixedAmountMinor: "50", bonusThresholdUnits: 300, bonusAmountMinor: "5000" },
        orderStatus: "FULFILLED",
        paymentStatus: "VERIFIED",
        fulfilmentStatus: "SUCCEEDED",
        netRevenueMinor: "1500",
        quantity: 1,
        periodUnitsAchieved: 300,
        orderDate: "2026-06-01",
      }).amountMinor,
    ).toBe(BigInt(5050));
  });

  it("refuses commission accrual on cancelled, failed, refunded, or unverified orders", () => {
    for (const bad of [
      ["CANCELLED", "REFUNDED", "CANCELLED"],
      ["FULFILMENT_FAILED", "VERIFIED", "FAILED"],
      ["PAYMENT_PENDING", "PENDING", "NOT_STARTED"],
      ["REFUNDED", "REFUNDED", "SUCCEEDED"],
    ] as const) {
      expect(() =>
        calculateCommission({
          plan: basePlan,
          orderStatus: bad[0],
          paymentStatus: bad[1],
          fulfilmentStatus: bad[2],
          netRevenueMinor: "1500",
          quantity: 1,
          orderDate: "2026-06-01",
        }),
      ).toThrow(CommissionEligibilityError);
    }
  });
});

describe("Telecom — adapter honesty & configurable operator policy engine", () => {
  it("reports real operators as NOT_CONFIGURED and uses canonical YAS_TZ", async () => {
    const codes = TELECOM_PROVIDER_CATALOGUE.map((p) => p.providerCode);
    expect(codes).toContain("YAS_TZ");
    expect(codes).not.toContain("TIGO_PESA_TZ");
    const real = getTelecomAdapter("VODACOM_TZ");
    const health = await real.checkHealth();
    expect(health.state).toBe("NOT_CONFIGURED");
    const res = await real.fulfilBundle({
      idempotencyKey: "k1",
      orderId: "o1",
      operatorCode: "VODACOM_TZ",
      supplierSkuRef: null,
      bundleSizeMb: 1024,
      msisdnMasked: "+255 *** *** 678",
    });
    expect(res.status).toBe("FAILED");
    expect(res.errorCode).toBe("PROVIDER_NOT_CONFIGURED");
  });

  it("returns explicit TIMEOUT_AMBIGUOUS in mock sandbox without fabricating success", async () => {
    const mock = getTelecomAdapter("MOCK_TELECOM_SANDBOX");
    const res = await mock.fulfilBundle({
      idempotencyKey: "k2",
      orderId: "o2",
      operatorCode: "VODACOM_TZ",
      supplierSkuRef: null,
      bundleSizeMb: 1024,
      msisdnMasked: "+255 *** *** 678",
      simulateOutcome: "TIMEOUT_AMBIGUOUS",
    });
    expect(res.status).toBe("TIMEOUT_AMBIGUOUS");
    expect(res.providerReference).toBeNull();
    expect(res.isSimulated).toBe(true);
  });

  it("evaluates operator policies with source attribution and distinguishes UNVERIFIED_EXAMPLE", () => {
    const report = evaluateOperatorPolicies(
      [
        {
          id: "P1",
          operatorCode: "VODACOM_TZ",
          ruleCode: "DAILY_MB_CAP",
          ruleName: "Example consumer daily cap",
          ruleValue: { maxDailyMbPerRecipient: 5000, enforceInSimulation: true },
          policyScope: "CONSUMER_EXAMPLE",
          sourceCitation: "Historical public example (unverified)",
          effectiveFrom: "2026-01-01",
          effectiveTo: null,
          approvalStatus: "UNVERIFIED_EXAMPLE",
        },
        {
          id: "P2",
          operatorCode: "VODACOM_TZ",
          ruleCode: "REQ_COMM_AGREEMENT",
          ruleName: "Require commercial agreement",
          ruleValue: { requiresCommercialAgreement: true },
          policyScope: "REGULATORY",
          sourceCitation: "TCRA / Operator resale terms",
          effectiveFrom: "2026-01-01",
          effectiveTo: null,
          approvalStatus: "APPROVED",
        },
      ],
      {
        operatorCode: "VODACOM_TZ",
        asOfDate: "2026-06-01",
        bundleSizeMb: 3000,
        dailyMbUsedForRecipient: 3000,
        dailyOrdersForRecipient: 2,
        isAuthorizedCommercialAgreement: false,
      },
    );
    expect(report.containsUnverifiedExamples).toBe(true);
    expect(report.allowed).toBe(false);
    expect(report.blockingReasons.length).toBe(2);
  });
});
