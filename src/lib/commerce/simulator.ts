/**
 * Scenario profitability simulator for Enterprise Commerce & Agent Networks.
 *
 * Strictly read-only, deterministic integer arithmetic, and ALWAYS labelled
 * `epistemicLabel: "SIMULATED"` / `isSimulated: true`. Never claims actual revenue.
 *
 * Includes canonical DATA HARAKA TZ illustrative model:
 *   30 active agents × 10 bundles/day × TZS 200 unit gross profit × 30 days = TZS 1,800,000
 *   (and target check against e.g. TZS 1,000,000 monthly profit target).
 */
import { applyBps, formatMoneyDisplay, roundDivHalfAwayFromZero } from "./money";

export interface ScenarioInput {
  scenarioName: string;
  currency: string;
  agentsCount: number;
  dailyOrdersPerAgent: number;
  daysPerPeriod: number;
  averageUnitPriceMinor: bigint;
  averageWholesaleCostMinor: bigint;
  averageCommissionPerOrderMinor: bigint;
  paymentFeeBps: number;
  refundRateBps: number;
  failureRateBps: number;
  fixedOperatingCostMinor: bigint;
  taxEstimateBpsOnProfit?: number;
  targetProfitMinor: bigint;
}

export interface ScenarioOutput {
  scenarioName: string;
  epistemicLabel: "SIMULATED";
  isSimulated: true;
  disclaimer: string;
  currency: string;
  totalAttemptedOrders: number;
  successfulOrders: number;
  failedOrders: number;
  refundedOrders: number;
  grossRevenueMinor: string;
  grossRevenueDisplay: string;
  wholesaleCostMinor: string;
  grossProfitBeforeCostsMinor: string;
  grossProfitBeforeCostsDisplay: string;
  totalCommissionMinor: string;
  totalPaymentFeesMinor: string;
  estimatedRefundLossMinor: string;
  fixedOperatingCostMinor: string;
  estimatedTaxMinor: string;
  netProfitMinor: string;
  netProfitDisplay: string;
  targetProfitMinor: string;
  targetAchieved: boolean;
  varianceVsTargetMinor: string;
  unitGrossProfitMinor: string;
  unitContributionMinor: string;
  breakEvenDailyOrdersTotal: number | null;
  breakEvenAgentsAtCurrentPace: number | null;
  sensitivity: Array<{
    label: string;
    agentsCount: number;
    dailyOrdersPerAgent: number;
    grossProfitBeforeCostsMinor: string;
    netProfitMinor: string;
  }>;
}

export function simulateCommerceScenario(input: ScenarioInput): ScenarioOutput {
  if (
    input.agentsCount < 0 ||
    input.dailyOrdersPerAgent < 0 ||
    input.daysPerPeriod <= 0 ||
    input.paymentFeeBps < 0 ||
    input.paymentFeeBps > 10_000 ||
    input.refundRateBps < 0 ||
    input.refundRateBps > 10_000 ||
    input.failureRateBps < 0 ||
    input.failureRateBps > 10_000
  ) {
    throw new Error("Invalid scenario parameters: counts and bps rates must be non-negative and <= 10000 bps");
  }

  const totalAttemptedOrders = input.agentsCount * input.dailyOrdersPerAgent * input.daysPerPeriod;
  const failedOrders = Number(applyBps(BigInt(totalAttemptedOrders), input.failureRateBps));
  const afterFailure = Math.max(0, totalAttemptedOrders - failedOrders);
  const refundedOrders = Number(applyBps(BigInt(afterFailure), input.refundRateBps));
  const successfulOrders = Math.max(0, afterFailure - refundedOrders);

  const succBig = BigInt(successfulOrders);
  const refBig = BigInt(refundedOrders);

  const unitGrossProfit = input.averageUnitPriceMinor - input.averageWholesaleCostMinor;
  const grossRevenue = succBig * input.averageUnitPriceMinor;
  const wholesaleCost = succBig * input.averageWholesaleCostMinor;
  const grossProfitBeforeCosts = grossRevenue - wholesaleCost;

  const totalCommission = succBig * input.averageCommissionPerOrderMinor;
  const totalPaymentFees = applyBps(grossRevenue, input.paymentFeeBps);
  // Refund friction: payment fee incurred on refunded attempts (conservative assumption).
  const estimatedRefundLoss = applyBps(refBig * input.averageUnitPriceMinor, input.paymentFeeBps);

  const preTaxProfit =
    grossProfitBeforeCosts - totalCommission - totalPaymentFees - estimatedRefundLoss - input.fixedOperatingCostMinor;
  const taxBps = input.taxEstimateBpsOnProfit ?? 0;
  const estimatedTax = preTaxProfit > BigInt(0) ? applyBps(preTaxProfit, taxBps) : BigInt(0);
  const netProfit = preTaxProfit - estimatedTax;

  const unitPaymentFee = applyBps(input.averageUnitPriceMinor, input.paymentFeeBps);
  const unitContribution = unitGrossProfit - input.averageCommissionPerOrderMinor - unitPaymentFee;

  let breakEvenDailyOrdersTotal: number | null = null;
  let breakEvenAgentsAtCurrentPace: number | null = null;
  if (unitContribution > BigInt(0)) {
    const requiredMinor = input.fixedOperatingCostMinor + input.targetProfitMinor;
    const neededOrders = Number(
      (requiredMinor + unitContribution - BigInt(1)) / unitContribution, // ceiling integer division
    );
    const neededPerDay = Math.ceil(neededOrders / input.daysPerPeriod);
    breakEvenDailyOrdersTotal = neededPerDay;
    if (input.dailyOrdersPerAgent > 0) {
      breakEvenAgentsAtCurrentPace = Math.ceil(neededPerDay / input.dailyOrdersPerAgent);
    }
  }

  const sensitivityMultipliers = [
    { label: "Conservative (-33% volume)", factorNum: BigInt(2), factorDen: BigInt(3) },
    { label: "Base Case", factorNum: BigInt(1), factorDen: BigInt(1) },
    { label: "Stretch (+33% volume)", factorNum: BigInt(4), factorDen: BigInt(3) },
    { label: "High Growth (2x agents)", factorNum: BigInt(2), factorDen: BigInt(1) },
  ];

  const sensitivity = sensitivityMultipliers.map((m) => {
    const agents = m.label.includes("agents")
      ? input.agentsCount * 2
      : Math.max(0, Number(roundDivHalfAwayFromZero(BigInt(input.agentsCount) * m.factorNum, m.factorDen)));
    const orders = agents * input.dailyOrdersPerAgent * input.daysPerPeriod;
    const fails = Number(applyBps(BigInt(orders), input.failureRateBps));
    const refs = Number(applyBps(BigInt(Math.max(0, orders - fails)), input.refundRateBps));
    const succ = BigInt(Math.max(0, orders - fails - refs));
    const rev = succ * input.averageUnitPriceMinor;
    const gp = succ * unitGrossProfit;
    const comm = succ * input.averageCommissionPerOrderMinor;
    const fees = applyBps(rev, input.paymentFeeBps);
    const refLoss = applyBps(BigInt(refs) * input.averageUnitPriceMinor, input.paymentFeeBps);
    const preTax = gp - comm - fees - refLoss - input.fixedOperatingCostMinor;
    const tax = preTax > BigInt(0) ? applyBps(preTax, taxBps) : BigInt(0);
    return {
      label: m.label,
      agentsCount: agents,
      dailyOrdersPerAgent: input.dailyOrdersPerAgent,
      grossProfitBeforeCostsMinor: gp.toString(),
      netProfitMinor: (preTax - tax).toString(),
    };
  });

  return {
    scenarioName: input.scenarioName,
    epistemicLabel: "SIMULATED",
    isSimulated: true,
    disclaimer:
      "SIMULATED ILLUSTRATIVE MODEL — NOT ACTUAL, FORECASTED, OR AUDITED REVENUE OR PROFIT. Operator margins, taxes, and fees must be verified against executed contracts and Finance OS.",
    currency: input.currency.toUpperCase(),
    totalAttemptedOrders,
    successfulOrders,
    failedOrders,
    refundedOrders,
    grossRevenueMinor: grossRevenue.toString(),
    grossRevenueDisplay: formatMoneyDisplay(grossRevenue, input.currency),
    wholesaleCostMinor: wholesaleCost.toString(),
    grossProfitBeforeCostsMinor: grossProfitBeforeCosts.toString(),
    grossProfitBeforeCostsDisplay: formatMoneyDisplay(grossProfitBeforeCosts, input.currency),
    totalCommissionMinor: totalCommission.toString(),
    totalPaymentFeesMinor: totalPaymentFees.toString(),
    estimatedRefundLossMinor: estimatedRefundLoss.toString(),
    fixedOperatingCostMinor: input.fixedOperatingCostMinor.toString(),
    estimatedTaxMinor: estimatedTax.toString(),
    netProfitMinor: netProfit.toString(),
    netProfitDisplay: formatMoneyDisplay(netProfit, input.currency),
    targetProfitMinor: input.targetProfitMinor.toString(),
    targetAchieved: netProfit >= input.targetProfitMinor,
    varianceVsTargetMinor: (netProfit - input.targetProfitMinor).toString(),
    unitGrossProfitMinor: unitGrossProfit.toString(),
    unitContributionMinor: unitContribution.toString(),
    breakEvenDailyOrdersTotal,
    breakEvenAgentsAtCurrentPace,
    sensitivity,
  };
}

/** Canonical illustrative DATA HARAKA TZ baseline scenario: 30×10×200×30 = TZS 1,800,000 gross profit. */
export const DATA_HARAKA_ILLUSTRATIVE_SCENARIO: ScenarioInput = {
  scenarioName: "DATA HARAKA TZ — Illustrative 30-Agent Baseline (SIMULATED)",
  currency: "TZS",
  agentsCount: 30,
  dailyOrdersPerAgent: 10,
  daysPerPeriod: 30,
  averageUnitPriceMinor: BigInt(1500),
  averageWholesaleCostMinor: BigInt(1300), // TZS 200 unit gross profit
  averageCommissionPerOrderMinor: BigInt(50), // illustrative TZS 50 agent commission
  paymentFeeBps: 0, // configurable; set to 0 for pure 30×10×200×30 illustration
  refundRateBps: 0,
  failureRateBps: 0,
  fixedOperatingCostMinor: BigInt(0),
  taxEstimateBpsOnProfit: 0,
  targetProfitMinor: BigInt(1000000), // TZS 1,000,000 monthly profit target
};
