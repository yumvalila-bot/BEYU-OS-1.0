/**
 * Deterministic versioned commission calculation engine.
 *
 * Rules:
 *   - Supports FIXED, PERCENTAGE, PRODUCT_SPECIFIC, TIERED, and BONUS plans.
 *   - Uses integer minor units (`bigint`) exclusively.
 *   - Commission is strictly disallowed on FAILED, CANCELLED, REFUNDED, or
 *     unverified orders (`isCommissionEligibleOrder`).
 *   - Reversals are append-only mirror entries referencing `reversesCommissionId`.
 */
import { applyBps, parseMinorUnits } from "@/lib/commerce/money";
import {
  isCommissionEligibleOrder,
  type FulfilmentStatus,
  type OrderStatus,
  type PaymentStatus,
} from "@/lib/commerce/state-machine";

export type CommissionRuleType = "FIXED" | "PERCENTAGE" | "PRODUCT_SPECIFIC" | "TIERED" | "BONUS";

export interface CommissionTierBracket {
  minUnits: number;
  maxUnits: number | null;
  fixedAmountMinor?: string;
  rateBps?: number;
}

export interface CommissionPlanInput {
  id: string;
  code: string;
  version: number;
  ruleType: CommissionRuleType;
  currency: string;
  fixedAmountMinor: string | bigint;
  rateBps: number;
  tiers: CommissionTierBracket[];
  bonusThresholdUnits: number | null;
  bonusAmountMinor: string | bigint;
  status: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
}

export interface CommissionCalculationInput {
  plan: CommissionPlanInput;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  fulfilmentStatus: FulfilmentStatus;
  netRevenueMinor: string | bigint;
  quantity: number;
  periodUnitsAchieved?: number;
  orderDate: string;
}

export interface CommissionCalculationResult {
  amountMinor: bigint;
  planId: string;
  planCode: string;
  planVersion: number;
  ruleType: CommissionRuleType;
  basis: Record<string, unknown>;
}

export class CommissionEligibilityError extends Error {
  constructor(
    public readonly code: "ORDER_NOT_ELIGIBLE" | "PLAN_NOT_ACTIVE" | "PLAN_OUT_OF_WINDOW",
    message: string,
  ) {
    super(message);
    this.name = "CommissionEligibilityError";
  }
}

export function calculateCommission(input: CommissionCalculationInput): CommissionCalculationResult {
  const { plan } = input;
  if (plan.status !== "ACTIVE") {
    throw new CommissionEligibilityError("PLAN_NOT_ACTIVE", `Commission plan ${plan.code} v${plan.version} is ${plan.status}`);
  }
  if (input.orderDate < plan.effectiveFrom || (plan.effectiveTo && input.orderDate > plan.effectiveTo)) {
    throw new CommissionEligibilityError(
      "PLAN_OUT_OF_WINDOW",
      `Commission plan ${plan.code} v${plan.version} is not effective on ${input.orderDate}`,
    );
  }
  if (!isCommissionEligibleOrder(input.orderStatus, input.paymentStatus, input.fulfilmentStatus)) {
    throw new CommissionEligibilityError(
      "ORDER_NOT_ELIGIBLE",
      `Commission cannot accrue for order=${input.orderStatus}, payment=${input.paymentStatus}, fulfilment=${input.fulfilmentStatus}`,
    );
  }

  const netRevenue = parseMinorUnits(input.netRevenueMinor, "netRevenueMinor");
  const fixed = parseMinorUnits(plan.fixedAmountMinor, "fixedAmountMinor");
  const bonus = parseMinorUnits(plan.bonusAmountMinor, "bonusAmountMinor");
  const qty = BigInt(input.quantity);

  let amountMinor = BigInt(0);
  let matchedTier: CommissionTierBracket | null = null;

  switch (plan.ruleType) {
    case "FIXED":
    case "PRODUCT_SPECIFIC":
      amountMinor = fixed * qty;
      break;
    case "PERCENTAGE":
      amountMinor = applyBps(netRevenue, plan.rateBps);
      break;
    case "TIERED": {
      const units = input.periodUnitsAchieved ?? input.quantity;
      matchedTier =
        plan.tiers.find((t) => units >= t.minUnits && (t.maxUnits === null || units <= t.maxUnits)) ?? null;
      if (matchedTier) {
        if (matchedTier.fixedAmountMinor) {
          amountMinor = parseMinorUnits(matchedTier.fixedAmountMinor, "tier.fixedAmountMinor") * qty;
        } else if (typeof matchedTier.rateBps === "number") {
          amountMinor = applyBps(netRevenue, matchedTier.rateBps);
        }
      }
      break;
    }
    case "BONUS": {
      const base = fixed * qty + applyBps(netRevenue, plan.rateBps);
      const units = input.periodUnitsAchieved ?? input.quantity;
      const bonusHit = plan.bonusThresholdUnits !== null && units >= plan.bonusThresholdUnits;
      amountMinor = bonusHit ? base + bonus : base;
      break;
    }
  }

  return {
    amountMinor,
    planId: plan.id,
    planCode: plan.code,
    planVersion: plan.version,
    ruleType: plan.ruleType,
    basis: {
      ruleType: plan.ruleType,
      quantity: input.quantity,
      netRevenueMinor: netRevenue.toString(),
      fixedAmountMinor: fixed.toString(),
      rateBps: plan.rateBps,
      periodUnitsAchieved: input.periodUnitsAchieved ?? input.quantity,
      matchedTier,
      bonusThresholdUnits: plan.bonusThresholdUnits,
      bonusAmountMinor: bonus.toString(),
      computedAmountMinor: amountMinor.toString(),
    },
  };
}
