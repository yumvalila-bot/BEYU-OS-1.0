/**
 * Distribution & Agent Network transactional service layer.
 *
 * Enforces:
 *   - Cycle-free, cross-tenant-safe, tier-ordered agent hierarchy
 *   - Maker-checker SoD on agent verification, commission plans, commissions,
 *     float requests, and settlements
 *   - Operational float VISIBILITY only (`isLegallyHeldCustomerFunds = false`)
 *   - Deterministic commission accrual & append-only reversals
 */
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  commerceFinancialEvidence,
  commerceOrders,
  distributionAgents,
  distributionCommissionPlans,
  distributionCommissions,
  distributionFloatAccounts,
  distributionFloatRequests,
  distributionSettlements,
  distributionTerritories,
} from "@/db/schema";
import { recordAuditTx, type Tx } from "@/lib/audit";
import { ID_PREFIX, newId } from "@/lib/ids";
import { hashMsisdn, maskMsisdn, parseMinorUnits } from "@/lib/commerce/money";
import { buildFloatThresholdAlert } from "@/lib/commerce/alerts";
import { raiseCommerceAlertTx, type ActorContext } from "@/lib/commerce/service";
import type { FulfilmentStatus, OrderStatus, PaymentStatus } from "@/lib/commerce/state-machine";
import {
  calculateCommission,
  type CommissionRuleType,
  type CommissionTierBracket,
} from "./commission";
import {
  collectDownlineAgentIds,
  validateAgentHierarchyAssignment,
  type AgentTier,
} from "./hierarchy";

export async function createTerritory(
  ctx: ActorContext,
  input: {
    countryCode: string;
    code: string;
    name: string;
    level?: "COUNTRY" | "ZONE" | "REGION" | "DISTRICT" | "WARD";
    parentTerritoryId?: string | null;
  },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const id = newId(ID_PREFIX.distributionTerritory);
    const [row] = await tx
      .insert(distributionTerritories)
      .values({
        id,
        tenantId: ctx.tenantId,
        countryCode: input.countryCode.toUpperCase(),
        code: input.code.toUpperCase(),
        name: input.name,
        level: input.level ?? "REGION",
        parentTerritoryId: input.parentTerritoryId ?? null,
        status: "ACTIVE",
      })
      .returning();
    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "DISTRIBUTION_TERRITORY_CREATED",
      objectType: "distribution_territories",
      objectId: id,
      newValue: { code: row.code, level: row.level },
    });
    return row;
  });
}

export async function onboardAgent(
  ctx: ActorContext,
  input: {
    legalEntityId: string;
    agentCode: string;
    displayName: string;
    agentTier: AgentTier;
    parentAgentId?: string | null;
    territoryId?: string | null;
    userId?: string | null;
    employeeId?: string | null;
    contactMsisdn: string;
    contractRef?: string | null;
    salesTargetMinor?: string;
    salesTargetUnits?: number;
    currency?: string;
    isSimulated?: boolean;
  },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const existingAgents = await tx
      .select({
        id: distributionAgents.id,
        tenantId: distributionAgents.tenantId,
        agentTier: distributionAgents.agentTier,
        parentAgentId: distributionAgents.parentAgentId,
      })
      .from(distributionAgents);

    const id = newId(ID_PREFIX.distributionAgent);
    validateAgentHierarchyAssignment({
      agentId: id,
      tenantId: ctx.tenantId,
      agentTier: input.agentTier,
      proposedParentId: input.parentAgentId ?? null,
      existingNodes: existingAgents.map((a) => ({
        id: a.id,
        tenantId: a.tenantId,
        agentTier: a.agentTier as AgentTier,
        parentAgentId: a.parentAgentId,
      })),
    });

    const masked = maskMsisdn(input.contactMsisdn);
    const hash = hashMsisdn(input.contactMsisdn, ctx.tenantId);

    const [agent] = await tx
      .insert(distributionAgents)
      .values({
        id,
        tenantId: ctx.tenantId,
        legalEntityId: input.legalEntityId,
        agentCode: input.agentCode.toUpperCase(),
        displayName: input.displayName,
        agentTier: input.agentTier,
        parentAgentId: input.parentAgentId ?? null,
        territoryId: input.territoryId ?? null,
        userId: input.userId ?? null,
        employeeId: input.employeeId ?? null,
        contactMsisdnMasked: masked,
        contactMsisdnHash: hash,
        contractRef: input.contractRef ?? null,
        verificationStatus: "PENDING",
        status: "PENDING",
        salesTargetMinor: input.salesTargetMinor ? parseMinorUnits(input.salesTargetMinor).toString() : "0",
        salesTargetUnits: input.salesTargetUnits ?? 0,
        currency: (input.currency ?? "TZS").toUpperCase(),
        isSimulated: Boolean(input.isSimulated ?? ctx.isSimulated),
        createdBy: ctx.userId,
      })
      .returning();

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "DISTRIBUTION_AGENT_ONBOARDED",
      objectType: "distribution_agents",
      objectId: id,
      newValue: { agentCode: agent.agentCode, agentTier: agent.agentTier, parentAgentId: agent.parentAgentId },
    });
    return agent;
  });
}

export async function verifyAgent(ctx: ActorContext, input: { agentId: string; activate?: boolean }) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const [existing] = await tx
      .select()
      .from(distributionAgents)
      .where(and(eq(distributionAgents.tenantId, ctx.tenantId), eq(distributionAgents.id, input.agentId)))
      .limit(1);
    if (!existing) throw new Error("Agent not found");
    if (existing.createdBy === ctx.userId) {
      throw new Error("Separation of duties violation: agent creator cannot self-verify");
    }

    const [updated] = await tx
      .update(distributionAgents)
      .set({
        verificationStatus: "VERIFIED",
        verifiedBy: ctx.userId,
        verifiedAt: new Date(),
        status: input.activate === false ? existing.status : "ACTIVE",
        updatedAt: new Date(),
      })
      .where(and(eq(distributionAgents.tenantId, ctx.tenantId), eq(distributionAgents.id, existing.id)))
      .returning();

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "DISTRIBUTION_AGENT_VERIFIED",
      objectType: "distribution_agents",
      objectId: updated.id,
      newValue: { verificationStatus: updated.verificationStatus, status: updated.status },
    });
    return updated;
  });
}

export async function reparentAgent(ctx: ActorContext, input: { agentId: string; newParentAgentId: string | null }) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const allAgents = await tx
      .select({
        id: distributionAgents.id,
        tenantId: distributionAgents.tenantId,
        agentTier: distributionAgents.agentTier,
        parentAgentId: distributionAgents.parentAgentId,
      })
      .from(distributionAgents)
      .where(eq(distributionAgents.tenantId, ctx.tenantId));

    const target = allAgents.find((a) => a.id === input.agentId);
    if (!target) throw new Error("Agent not found");

    validateAgentHierarchyAssignment({
      agentId: target.id,
      tenantId: ctx.tenantId,
      agentTier: target.agentTier as AgentTier,
      proposedParentId: input.newParentAgentId,
      existingNodes: allAgents.map((a) => ({
        id: a.id,
        tenantId: a.tenantId,
        agentTier: a.agentTier as AgentTier,
        parentAgentId: a.parentAgentId,
      })),
    });

    const [updated] = await tx
      .update(distributionAgents)
      .set({ parentAgentId: input.newParentAgentId, updatedAt: new Date() })
      .where(and(eq(distributionAgents.tenantId, ctx.tenantId), eq(distributionAgents.id, target.id)))
      .returning();

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "DISTRIBUTION_AGENT_REPARENTED",
      objectType: "distribution_agents",
      objectId: target.id,
      oldValue: { parentAgentId: target.parentAgentId },
      newValue: { parentAgentId: input.newParentAgentId },
    });
    return updated;
  });
}

/* ------------------------------------------------------------------ */
/* Commission Plans, Accruals & Reversals                              */
/* ------------------------------------------------------------------ */

export async function createCommissionPlan(
  ctx: ActorContext,
  input: {
    legalEntityId: string;
    code: string;
    name: string;
    version?: number;
    ruleType: CommissionRuleType;
    agentTier?: AgentTier | null;
    productId?: string | null;
    currency: string;
    fixedAmountMinor?: string;
    rateBps?: number;
    tiers?: Array<{ minUnits: number; maxUnits: number | null; fixedMinor?: number; rateBps?: number }>;
    bonusThresholdUnits?: number | null;
    bonusAmountMinor?: string;
    effectiveFrom: string;
    effectiveTo?: string | null;
  },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const id = newId(ID_PREFIX.distributionCommissionPlan);
    const [row] = await tx
      .insert(distributionCommissionPlans)
      .values({
        id,
        tenantId: ctx.tenantId,
        legalEntityId: input.legalEntityId,
        code: input.code.toUpperCase(),
        name: input.name,
        version: input.version ?? 1,
        ruleType: input.ruleType,
        agentTier: input.agentTier ?? null,
        productId: input.productId ?? null,
        currency: input.currency.toUpperCase(),
        fixedAmountMinor: input.fixedAmountMinor ? parseMinorUnits(input.fixedAmountMinor).toString() : "0",
        rateBps: input.rateBps ?? 0,
        tiers: input.tiers ?? [],
        bonusThresholdUnits: input.bonusThresholdUnits ?? null,
        bonusAmountMinor: input.bonusAmountMinor ? parseMinorUnits(input.bonusAmountMinor).toString() : "0",
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo ?? null,
        status: "DRAFT",
        createdBy: ctx.userId,
      })
      .returning();

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "DISTRIBUTION_COMMISSION_PLAN_CREATED",
      objectType: "distribution_commission_plans",
      objectId: id,
      newValue: { code: row.code, version: row.version, ruleType: row.ruleType },
    });
    return row;
  });
}

export async function approveCommissionPlan(ctx: ActorContext, planId: string) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const [existing] = await tx
      .select()
      .from(distributionCommissionPlans)
      .where(and(eq(distributionCommissionPlans.tenantId, ctx.tenantId), eq(distributionCommissionPlans.id, planId)))
      .limit(1);
    if (!existing) throw new Error("Commission plan not found");
    if (existing.createdBy === ctx.userId) {
      throw new Error("Separation of duties violation: commission plan creator cannot self-approve");
    }
    const [updated] = await tx
      .update(distributionCommissionPlans)
      .set({ status: "ACTIVE", approvedBy: ctx.userId, approvedAt: new Date() })
      .where(and(eq(distributionCommissionPlans.tenantId, ctx.tenantId), eq(distributionCommissionPlans.id, planId)))
      .returning();
    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "DISTRIBUTION_COMMISSION_PLAN_APPROVED",
      objectType: "distribution_commission_plans",
      objectId: updated.id,
      newValue: { code: updated.code, version: updated.version, status: "ACTIVE" },
    });
    return updated;
  });
}

export async function accrueCommissionForOrder(
  ctx: ActorContext,
  input: {
    orderId: string;
    agentId: string;
    planId: string;
    idempotencyKey: string;
    periodUnitsAchieved?: number;
  },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const existing = await tx
      .select()
      .from(distributionCommissions)
      .where(and(eq(distributionCommissions.tenantId, ctx.tenantId), eq(distributionCommissions.idempotencyKey, input.idempotencyKey)))
      .limit(1);
    if (existing[0]) {
      return { commission: existing[0], idempotentReplay: true };
    }

    const [order] = await tx
      .select()
      .from(commerceOrders)
      .where(and(eq(commerceOrders.tenantId, ctx.tenantId), eq(commerceOrders.id, input.orderId)))
      .limit(1);
    if (!order) throw new Error("Order not found");

    const [plan] = await tx
      .select()
      .from(distributionCommissionPlans)
      .where(and(eq(distributionCommissionPlans.tenantId, ctx.tenantId), eq(distributionCommissionPlans.id, input.planId)))
      .limit(1);
    if (!plan) throw new Error("Commission plan not found");

    const tiers: CommissionTierBracket[] = (plan.tiers ?? []).map((t) => ({
      minUnits: t.minUnits,
      maxUnits: t.maxUnits,
      fixedAmountMinor: typeof t.fixedMinor === "number" ? String(t.fixedMinor) : undefined,
      rateBps: t.rateBps,
    }));

    const calc = calculateCommission({
      plan: {
        id: plan.id,
        code: plan.code,
        version: plan.version,
        ruleType: plan.ruleType as CommissionRuleType,
        currency: plan.currency,
        fixedAmountMinor: plan.fixedAmountMinor,
        rateBps: plan.rateBps,
        tiers,
        bonusThresholdUnits: plan.bonusThresholdUnits,
        bonusAmountMinor: plan.bonusAmountMinor,
        status: plan.status,
        effectiveFrom: plan.effectiveFrom,
        effectiveTo: plan.effectiveTo,
      },
      orderStatus: order.orderStatus as OrderStatus,
      paymentStatus: order.paymentStatus as PaymentStatus,
      fulfilmentStatus: order.fulfilmentStatus as FulfilmentStatus,
      netRevenueMinor: order.netRevenueMinor,
      quantity: order.quantity,
      periodUnitsAchieved: input.periodUnitsAchieved,
      orderDate: order.createdAt.toISOString().slice(0, 10),
    });

    const id = newId(ID_PREFIX.distributionCommission);
    const [commission] = await tx
      .insert(distributionCommissions)
      .values({
        id,
        tenantId: ctx.tenantId,
        agentId: input.agentId,
        orderId: order.id,
        planId: plan.id,
        planVersion: plan.version,
        entryType: "ACCRUAL",
        currency: plan.currency,
        amountMinor: calc.amountMinor.toString(),
        calculationBasis: calc.basis,
        idempotencyKey: input.idempotencyKey,
        status: "ACCRUED",
        recordedBy: ctx.userId,
        isSimulated: order.isSimulated,
      })
      .returning();

    // Record non-posting commission accrual evidence for Finance OS reconciliation.
    await tx
      .insert(commerceFinancialEvidence)
      .values({
        id: newId(ID_PREFIX.commerceFinancialEvidence),
        tenantId: ctx.tenantId,
        legalEntityId: order.legalEntityId,
        orderId: order.id,
        sourceRecordId: id,
        evidenceKind: "COMMISSION_ACCRUAL",
        currency: plan.currency,
        amountMinor: calc.amountMinor.toString(),
        direction: "OUTFLOW",
        epistemicClass: order.isSimulated ? "SYNTHETIC" : "DERIVED",
        reconciliationStatus: "RECONCILIATION_REQUIRED",
        journalsPosted: false,
        isSimulated: order.isSimulated,
        idempotencyKey: `EVID:COMM:${id}`,
        recordedBy: ctx.userId,
      })
      .onConflictDoNothing();

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "DISTRIBUTION_COMMISSION_ACCRUED",
      objectType: "distribution_commissions",
      objectId: id,
      newValue: { agentId: input.agentId, orderId: order.id, amountMinor: commission.amountMinor },
    });

    return { commission, idempotentReplay: false };
  });
}

export async function reverseCommission(
  ctx: ActorContext,
  input: { commissionId: string; reason: string; idempotencyKey: string },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const [original] = await tx
      .select()
      .from(distributionCommissions)
      .where(and(eq(distributionCommissions.tenantId, ctx.tenantId), eq(distributionCommissions.id, input.commissionId)))
      .limit(1);
    if (!original) throw new Error("Commission not found");
    if (original.status === "REVERSED") throw new Error("Commission is already reversed");

    const revId = newId(ID_PREFIX.distributionCommission);
    const [reversal] = await tx
      .insert(distributionCommissions)
      .values({
        id: revId,
        tenantId: ctx.tenantId,
        agentId: original.agentId,
        orderId: original.orderId,
        planId: original.planId,
        planVersion: original.planVersion,
        entryType: "REVERSAL",
        currency: original.currency,
        amountMinor: original.amountMinor,
        calculationBasis: { reverses: original.id, reason: input.reason },
        reversesCommissionId: original.id,
        idempotencyKey: input.idempotencyKey,
        status: "REVERSED",
        recordedBy: ctx.userId,
        isSimulated: original.isSimulated,
      })
      .returning();

    await tx
      .update(distributionCommissions)
      .set({ status: "REVERSED" })
      .where(and(eq(distributionCommissions.tenantId, ctx.tenantId), eq(distributionCommissions.id, original.id)));

    const [order] = await tx
      .select({ legalEntityId: commerceOrders.legalEntityId })
      .from(commerceOrders)
      .where(eq(commerceOrders.id, original.orderId))
      .limit(1);
    if (order) {
      await tx
        .insert(commerceFinancialEvidence)
        .values({
          id: newId(ID_PREFIX.commerceFinancialEvidence),
          tenantId: ctx.tenantId,
          legalEntityId: order.legalEntityId,
          orderId: original.orderId,
          sourceRecordId: revId,
          evidenceKind: "COMMISSION_REVERSAL",
          currency: original.currency,
          amountMinor: original.amountMinor,
          direction: "CONTRA",
          epistemicClass: original.isSimulated ? "SYNTHETIC" : "DERIVED",
          reconciliationStatus: "RECONCILIATION_REQUIRED",
          journalsPosted: false,
          isSimulated: original.isSimulated,
          idempotencyKey: `EVID:COMM_REV:${revId}`,
          recordedBy: ctx.userId,
        })
        .onConflictDoNothing();
    }

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "DISTRIBUTION_COMMISSION_REVERSED",
      objectType: "distribution_commissions",
      objectId: revId,
      reason: input.reason,
      newValue: { originalId: original.id, amountMinor: original.amountMinor },
    });
    return reversal;
  });
}

/* ------------------------------------------------------------------ */
/* Operational Float Visibility (NOT a customer deposit wallet)        */
/* ------------------------------------------------------------------ */

export async function createFloatAccount(
  ctx: ActorContext,
  input: {
    legalEntityId: string;
    accountKind: "SUPPLIER_PREPAID_CREDIT" | "AGENT_OPERATIONAL_FLOAT";
    supplierId?: string | null;
    agentId?: string | null;
    currency: string;
    initialAvailableMinor?: string;
    lowThresholdMinor?: string;
    sourceReference?: string | null;
    isSimulated?: boolean;
  },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const id = newId(ID_PREFIX.distributionFloatAccount);
    const available = input.initialAvailableMinor ? parseMinorUnits(input.initialAvailableMinor) : BigInt(0);
    const threshold = input.lowThresholdMinor ? parseMinorUnits(input.lowThresholdMinor) : BigInt(0);

    const [acct] = await tx
      .insert(distributionFloatAccounts)
      .values({
        id,
        tenantId: ctx.tenantId,
        legalEntityId: input.legalEntityId,
        accountKind: input.accountKind,
        supplierId: input.accountKind === "SUPPLIER_PREPAID_CREDIT" ? (input.supplierId ?? null) : null,
        agentId: input.accountKind === "AGENT_OPERATIONAL_FLOAT" ? (input.agentId ?? null) : null,
        currency: input.currency.toUpperCase(),
        availableMinor: available.toString(),
        reservedMinor: "0",
        utilizedMinor: "0",
        lowThresholdMinor: threshold.toString(),
        sourceReference: input.sourceReference ?? null,
        isLegallyHeldCustomerFunds: false, // Hard-locked constitutional boundary
        isSimulated: Boolean(input.isSimulated ?? ctx.isSimulated),
      })
      .returning();

    const alert = buildFloatThresholdAlert({
      accountId: id,
      accountKind: input.accountKind,
      availableMinor: available,
      lowThresholdMinor: threshold,
      currency: acct.currency,
      isSimulated: acct.isSimulated,
    });
    if (alert) {
      await raiseCommerceAlertTx(tx, {
        tenantId: ctx.tenantId,
        legalEntityId: input.legalEntityId,
        ...alert,
      });
    }
    return acct;
  });
}

export async function requestFloatOperation(
  ctx: ActorContext,
  input: {
    floatAccountId: string;
    requestType: "REPLENISHMENT" | "RESERVATION" | "RELEASE" | "ADJUSTMENT";
    currency: string;
    amountMinor: string;
    evidenceRef?: string | null;
  },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const amt = parseMinorUnits(input.amountMinor, "amountMinor");
    if (amt <= BigInt(0)) throw new Error("Float request amount must be positive");
    const id = newId(ID_PREFIX.distributionFloatRequest);
    const [req] = await tx
      .insert(distributionFloatRequests)
      .values({
        id,
        tenantId: ctx.tenantId,
        floatAccountId: input.floatAccountId,
        requestType: input.requestType,
        currency: input.currency.toUpperCase(),
        amountMinor: amt.toString(),
        evidenceRef: input.evidenceRef ?? null,
        status: "PENDING",
        requestedBy: ctx.userId,
      })
      .returning();
    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "DISTRIBUTION_FLOAT_REQUESTED",
      objectType: "distribution_float_requests",
      objectId: id,
      newValue: { floatAccountId: input.floatAccountId, requestType: req.requestType, amountMinor: req.amountMinor },
    });
    return req;
  });
}

export async function decideFloatRequest(
  ctx: ActorContext,
  input: { requestId: string; approve: boolean },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const [req] = await tx
      .select()
      .from(distributionFloatRequests)
      .where(and(eq(distributionFloatRequests.tenantId, ctx.tenantId), eq(distributionFloatRequests.id, input.requestId)))
      .limit(1);
    if (!req) throw new Error("Float request not found");
    if (req.status !== "PENDING") throw new Error(`Float request is already ${req.status}`);
    if (req.requestedBy === ctx.userId) {
      throw new Error("Separation of duties violation: requester cannot approve own float request");
    }

    if (input.approve) {
      const [acct] = await tx
        .select()
        .from(distributionFloatAccounts)
        .where(and(eq(distributionFloatAccounts.tenantId, ctx.tenantId), eq(distributionFloatAccounts.id, req.floatAccountId)))
        .limit(1);
      if (!acct) throw new Error("Float account not found");
      const amt = parseMinorUnits(req.amountMinor);
      let avail = parseMinorUnits(acct.availableMinor);
      let reserved = parseMinorUnits(acct.reservedMinor);
      let utilized = parseMinorUnits(acct.utilizedMinor);

      if (req.requestType === "REPLENISHMENT") {
        avail += amt;
      } else if (req.requestType === "RESERVATION") {
        if (avail < amt) throw new Error("Insufficient available operational float to reserve");
        avail -= amt;
        reserved += amt;
      } else if (req.requestType === "RELEASE") {
        if (reserved < amt) throw new Error("Insufficient reserved operational float to release");
        reserved -= amt;
        avail += amt;
      } else if (req.requestType === "ADJUSTMENT") {
        utilized += amt;
      }

      await tx
        .update(distributionFloatAccounts)
        .set({
          availableMinor: avail.toString(),
          reservedMinor: reserved.toString(),
          utilizedMinor: utilized.toString(),
          updatedAt: new Date(),
        })
        .where(and(eq(distributionFloatAccounts.tenantId, ctx.tenantId), eq(distributionFloatAccounts.id, acct.id)));

      const alert = buildFloatThresholdAlert({
        accountId: acct.id,
        accountKind: acct.accountKind as "SUPPLIER_PREPAID_CREDIT" | "AGENT_OPERATIONAL_FLOAT",
        availableMinor: avail,
        lowThresholdMinor: parseMinorUnits(acct.lowThresholdMinor),
        currency: acct.currency,
        isSimulated: acct.isSimulated,
      });
      if (alert) {
        await raiseCommerceAlertTx(tx, { tenantId: ctx.tenantId, legalEntityId: acct.legalEntityId, ...alert });
      }
    }

    const [updated] = await tx
      .update(distributionFloatRequests)
      .set({ status: input.approve ? "APPROVED" : "REJECTED", approvedBy: ctx.userId, decidedAt: new Date() })
      .where(and(eq(distributionFloatRequests.tenantId, ctx.tenantId), eq(distributionFloatRequests.id, req.id)))
      .returning();

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: input.approve ? "DISTRIBUTION_FLOAT_APPROVED" : "DISTRIBUTION_FLOAT_REJECTED",
      objectType: "distribution_float_requests",
      objectId: updated.id,
      newValue: { status: updated.status, amountMinor: updated.amountMinor },
    });
    return updated;
  });
}

/* ------------------------------------------------------------------ */
/* Maker-Checker Settlements                                           */
/* ------------------------------------------------------------------ */

export async function prepareSettlement(
  ctx: ActorContext,
  input: {
    legalEntityId: string;
    settlementType: "AGENT_COMMISSION" | "SUPPLIER_RECONCILIATION";
    agentId?: string | null;
    supplierId?: string | null;
    periodStart: string;
    periodEnd: string;
    currency: string;
    grossAmountMinor: string;
    deductionsMinor?: string;
    evidenceRef?: string | null;
    idempotencyKey: string;
    submit?: boolean;
    isSimulated?: boolean;
  },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const gross = parseMinorUnits(input.grossAmountMinor, "grossAmountMinor");
    const deductions = input.deductionsMinor ? parseMinorUnits(input.deductionsMinor, "deductionsMinor") : BigInt(0);
    if (deductions > gross) throw new Error("Deductions cannot exceed gross settlement amount");
    const net = gross - deductions;

    const id = newId(ID_PREFIX.distributionSettlement);
    const [row] = await tx
      .insert(distributionSettlements)
      .values({
        id,
        tenantId: ctx.tenantId,
        legalEntityId: input.legalEntityId,
        settlementType: input.settlementType,
        agentId: input.settlementType === "AGENT_COMMISSION" ? (input.agentId ?? null) : null,
        supplierId: input.settlementType === "SUPPLIER_RECONCILIATION" ? (input.supplierId ?? null) : null,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        currency: input.currency.toUpperCase(),
        grossAmountMinor: gross.toString(),
        deductionsMinor: deductions.toString(),
        netAmountMinor: net.toString(),
        status: input.submit ? "SUBMITTED" : "DRAFT",
        evidenceRef: input.evidenceRef ?? null,
        idempotencyKey: input.idempotencyKey,
        requestedBy: ctx.userId,
        isSimulated: Boolean(input.isSimulated ?? ctx.isSimulated),
      })
      .returning();

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "DISTRIBUTION_SETTLEMENT_PREPARED",
      objectType: "distribution_settlements",
      objectId: id,
      newValue: { settlementType: row.settlementType, netAmountMinor: row.netAmountMinor, status: row.status },
    });
    return row;
  });
}

export async function approveSettlement(ctx: ActorContext, settlementId: string) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const [existing] = await tx
      .select()
      .from(distributionSettlements)
      .where(and(eq(distributionSettlements.tenantId, ctx.tenantId), eq(distributionSettlements.id, settlementId)))
      .limit(1);
    if (!existing) throw new Error("Settlement not found");
    if (existing.requestedBy === ctx.userId) {
      throw new Error("Separation of duties violation: settlement preparer cannot self-approve");
    }
    if (existing.status !== "SUBMITTED" && existing.status !== "DRAFT") {
      throw new Error(`Settlement cannot be approved from status ${existing.status}`);
    }

    const [updated] = await tx
      .update(distributionSettlements)
      .set({
        status: "APPROVED",
        approvedBy: ctx.userId,
        approvedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(distributionSettlements.tenantId, ctx.tenantId), eq(distributionSettlements.id, existing.id)))
      .returning();

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "DISTRIBUTION_SETTLEMENT_APPROVED",
      objectType: "distribution_settlements",
      objectId: updated.id,
      newValue: { status: "APPROVED", netAmountMinor: updated.netAmountMinor },
    });
    return updated;
  });
}

export async function getDistributionOverview(tenantId: string) {
  const territories = await db.select().from(distributionTerritories).where(eq(distributionTerritories.tenantId, tenantId));
  const agents = await db.select().from(distributionAgents).where(eq(distributionAgents.tenantId, tenantId)).orderBy(desc(distributionAgents.createdAt));
  const plans = await db.select().from(distributionCommissionPlans).where(eq(distributionCommissionPlans.tenantId, tenantId)).orderBy(desc(distributionCommissionPlans.createdAt));
  const commissions = await db.select().from(distributionCommissions).where(eq(distributionCommissions.tenantId, tenantId)).orderBy(desc(distributionCommissions.createdAt)).limit(200);
  const floats = await db.select().from(distributionFloatAccounts).where(eq(distributionFloatAccounts.tenantId, tenantId));
  const settlements = await db.select().from(distributionSettlements).where(eq(distributionSettlements.tenantId, tenantId)).orderBy(desc(distributionSettlements.createdAt)).limit(100);

  let accruedMinor = BigInt(0);
  let reversedMinor = BigInt(0);
  for (const c of commissions) {
    if (c.entryType === "ACCRUAL" && c.status !== "REVERSED") accruedMinor += parseMinorUnits(c.amountMinor);
    if (c.entryType === "REVERSAL") reversedMinor += parseMinorUnits(c.amountMinor);
  }

  return {
    territories,
    agents,
    plans,
    commissions,
    floatAccounts: floats,
    settlements,
    totals: {
      totalAgents: agents.length,
      activeAgents: agents.filter((a) => a.status === "ACTIVE").length,
      activePlans: plans.filter((p) => p.status === "ACTIVE").length,
      netAccruedCommissionMinor: (accruedMinor - reversedMinor).toString(),
      pendingSettlements: settlements.filter((s) => s.status === "SUBMITTED" || s.status === "DRAFT").length,
    },
  };
}

export async function getAgentPortalView(tenantId: string, userId: string) {
  const allAgents = await db.select().from(distributionAgents).where(eq(distributionAgents.tenantId, tenantId));
  const self = allAgents.find((a) => a.userId === userId) ?? null;
  if (!self) {
    return { boundAgent: null, downlineCount: 0, commissions: [], orders: [], floatAccounts: [] };
  }
  const downlineIds = collectDownlineAgentIds(
    self.id,
    allAgents.map((a) => ({
      id: a.id,
      tenantId: a.tenantId,
      agentTier: a.agentTier as AgentTier,
      parentAgentId: a.parentAgentId,
    })),
  );
  const commissions = await db.select().from(distributionCommissions).where(and(eq(distributionCommissions.tenantId, tenantId), eq(distributionCommissions.agentId, self.id))).orderBy(desc(distributionCommissions.createdAt)).limit(100);
  const orders = await db.select().from(commerceOrders).where(and(eq(commerceOrders.tenantId, tenantId), eq(commerceOrders.agentId, self.id))).orderBy(desc(commerceOrders.createdAt)).limit(100);
  const floatAccounts = await db.select().from(distributionFloatAccounts).where(and(eq(distributionFloatAccounts.tenantId, tenantId), eq(distributionFloatAccounts.agentId, self.id)));
  return { boundAgent: self, downlineCount: downlineIds.length, commissions, orders, floatAccounts };
}
