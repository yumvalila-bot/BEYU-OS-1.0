/**
 * Configurable Operator Policy Engine.
 *
 * Evaluates recorded operator rules (`CONSUMER_EXAMPLE`, `COMMERCIAL_CONTRACT`,
 * `REGULATORY`) with provenance, effective window, and approval status.
 *
 * Strict compliance rule:
 *   - NEVER implements SIM rotation, multi-SIM splitting, USSD automation, or
 *     rate/limit circumvention.
 *   - Unverified example rules (`UNVERIFIED_EXAMPLE`) are visibly flagged and
 *     never represented as contractual approval.
 */

export type PolicyScope = "CONSUMER_EXAMPLE" | "COMMERCIAL_CONTRACT" | "REGULATORY";
export type PolicyApprovalStatus =
  | "UNVERIFIED_EXAMPLE"
  | "PENDING_REVIEW"
  | "APPROVED"
  | "SUPERSEDED"
  | "REJECTED";

export interface OperatorPolicyRule {
  id: string;
  operatorCode: string;
  ruleCode: string;
  ruleName: string;
  ruleValue: Record<string, unknown>;
  policyScope: PolicyScope;
  sourceCitation: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  approvalStatus: PolicyApprovalStatus;
}

export interface PolicyEvaluationContext {
  operatorCode: string;
  asOfDate: string; // YYYY-MM-DD
  bundleSizeMb: number;
  dailyMbUsedForRecipient: number;
  dailyOrdersForRecipient: number;
  isAuthorizedCommercialAgreement: boolean;
}

export interface PolicyRuleResult {
  ruleCode: string;
  ruleName: string;
  policyScope: PolicyScope;
  approvalStatus: PolicyApprovalStatus;
  sourceCitation: string;
  passed: boolean;
  reason: string;
}

export interface PolicyEvaluationReport {
  allowed: boolean;
  evaluatedAtDate: string;
  operatorCode: string;
  containsUnverifiedExamples: boolean;
  blockingReasons: string[];
  results: PolicyRuleResult[];
}

export function evaluateOperatorPolicies(
  rules: readonly OperatorPolicyRule[],
  ctx: PolicyEvaluationContext,
): PolicyEvaluationReport {
  const applicable = rules.filter((r) => {
    const matchesOp = r.operatorCode === ctx.operatorCode || r.operatorCode === "ALL_OPERATORS_EXAMPLE";
    const activeWindow = r.effectiveFrom <= ctx.asOfDate && (!r.effectiveTo || r.effectiveTo >= ctx.asOfDate);
    const activeStatus = r.approvalStatus === "APPROVED" || r.approvalStatus === "UNVERIFIED_EXAMPLE";
    return matchesOp && activeWindow && activeStatus;
  });

  const results: PolicyRuleResult[] = [];
  const blockingReasons: string[] = [];
  let containsUnverifiedExamples = false;

  for (const rule of applicable) {
    if (rule.approvalStatus === "UNVERIFIED_EXAMPLE") {
      containsUnverifiedExamples = true;
    }

    let passed = true;
    let reason = "Passed";
    const val = rule.ruleValue;

    if (typeof val.requiresCommercialAgreement === "boolean" && val.requiresCommercialAgreement && !ctx.isAuthorizedCommercialAgreement) {
      passed = false;
      reason = "Operator policy requires verified commercial agreement before real fulfilment";
    } else if (typeof val.maxDailyMbPerRecipient === "number") {
      const projected = ctx.dailyMbUsedForRecipient + ctx.bundleSizeMb;
      if (projected > val.maxDailyMbPerRecipient) {
        passed = false;
        reason = `Projected daily recipient volume ${projected} MB exceeds policy limit ${val.maxDailyMbPerRecipient} MB`;
      }
    } else if (typeof val.maxDailyTransactionsPerRecipient === "number") {
      const projectedTx = ctx.dailyOrdersForRecipient + 1;
      if (projectedTx > val.maxDailyTransactionsPerRecipient) {
        passed = false;
        reason = `Projected daily recipient transactions ${projectedTx} exceed policy limit ${val.maxDailyTransactionsPerRecipient}`;
      }
    } else if (typeof val.maxSingleBundleMb === "number" && ctx.bundleSizeMb > val.maxSingleBundleMb) {
      passed = false;
      reason = `Bundle size ${ctx.bundleSizeMb} MB exceeds single-bundle limit ${val.maxSingleBundleMb} MB`;
    }

    // UNVERIFIED_EXAMPLE rules are surfaced as warnings/advisory unless marked enforceInSimulation.
    const isEnforced = rule.approvalStatus === "APPROVED" || Boolean(val.enforceInSimulation);
    if (!passed && isEnforced) {
      blockingReasons.push(`${rule.ruleCode}: ${reason}`);
    }

    results.push({
      ruleCode: rule.ruleCode,
      ruleName: rule.ruleName,
      policyScope: rule.policyScope,
      approvalStatus: rule.approvalStatus,
      sourceCitation: rule.sourceCitation,
      passed,
      reason: passed ? reason : isEnforced ? reason : `ADVISORY (${rule.approvalStatus}): ${reason}`,
    });
  }

  return {
    allowed: blockingReasons.length === 0,
    evaluatedAtDate: ctx.asOfDate,
    operatorCode: ctx.operatorCode,
    containsUnverifiedExamples,
    blockingReasons,
    results,
  };
}
