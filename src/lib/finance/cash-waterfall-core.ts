/**
 * Enterprise Cash Waterfall — PURE calculation core.
 *
 * Deterministic, explainable, reproducible. All money arithmetic is INTEGER
 * minor units in BigInt; no floating point reaches the value path. This
 * module NEVER writes to the database, never posts journals, never authorizes
 * payments and never reads a clock or a random source — the same contract as
 * `src/lib/waterfall-engine-v2.ts` (which remains the surplus-distribution
 * kernel; this is the LIQUIDITY allocation engine the mandate requires).
 *
 * GOVERNANCE RULES HONOURED HERE:
 *   * Allocation ORDER and stage parameters come from policy DATA (law,
 *     agreements, covenants, approved entity policies) — nothing about
 *     priority is hardcoded.
 *   * Actual and forecast data are separate registers (the inputs to this
 *     core are ACTUALS for ACTUAL_ALLOCATION runs); a forecast can never
 *     authorize a payment because nothing in this module has authority.
 *   * Restricted cash, committed cash and operating reserves are classified
 *     positions; only the policy-defined available liquidity is spendable.
 *
 * DAY-COUNT / ROUNDING CONVENTIONS:
 *   * bps application: BigInt, round half away from zero (same as
 *     waterfall-engine-v2's applyBasisPoints).
 *   * Rounding policy for split remainders: FLOOR | HALF_AWAY_FROM_ZERO |
 *     LARGEST_REMAINDER — recorded on the run; this engine is integer-exact
 *     for obligation satisfaction and uses the policy only for percentage
 *     caps and recorded splits.
 */
import { sha256, stableStringify } from "@/lib/crypto";

export const CASH_ENGINE_VERSION = "cash-waterfall-1.0.0";

export type CashSourceType = "BANK_REPORTED" | "GL";
export type CashAvailabilityKind =
  | "UNRESTRICTED"
  | "RESTRICTED"
  | "COMMITTED"
  | "OPERATING_RESERVE";
export type CashReconciliationStatus = "RECONCILED" | "UNRECONCILED";
export type CashFlowKind =
  | "CUSTOMER_RECEIPT"
  | "RECEIVABLES_COLLECTION"
  | "OPERATING_RECEIPT"
  | "FINANCING_PROCEEDS"
  | "CAPITAL_CONTRIBUTION"
  | "INVESTMENT_PROCEEDS"
  | "INTERCOMPANY_RECEIPT_APPROVED"
  | "ASSET_DISPOSAL"
  | "OTHER_AUTHORIZED_RECEIPT"
  | "AUTHORIZED_PAYMENT";
export type CashObligationKind =
  | "STATUTORY_TAX"
  | "PAYROLL"
  | "ESSENTIAL_OPERATIONS"
  | "SUPPLIER_CREDITOR"
  | "DEBT_SERVICE"
  | "MINIMUM_LIQUIDITY_RESERVE"
  | "WORKING_CAPITAL"
  | "CAPITAL_EXPENDITURE"
  | "INTERCOMPANY_FUNDING"
  | "DISTRIBUTION"
  | "OTHER";
export type CashStageKind =
  | "STATUTORY_OBLIGATIONS"
  | "PAYROLL_ESSENTIAL"
  | "ESSENTIAL_OPERATIONS"
  | "SUPPLIERS_CREDITORS"
  | "DEBT_SERVICE"
  | "MINIMUM_LIQUIDITY_RESERVE"
  | "WORKING_CAPITAL"
  | "CAPITAL_EXPENDITURE"
  | "INTERCOMPANY_FUNDING"
  | "AUTHORIZED_DISTRIBUTIONS"
  | "CARRY_FORWARD";

export interface CashPositionInput {
  amountMinor: bigint;
  sourceType: CashSourceType;
  availabilityKind: CashAvailabilityKind;
  reconciliationStatus: CashReconciliationStatus;
}

export interface CashFlowInput {
  id: string;
  direction: "INFLOW" | "OUTFLOW";
  flowKind: CashFlowKind;
  amountMinor: bigint;
  occurredOn: string;
  /** Forecast rows must never enter an ACTUAL run (assertActualsOnly). */
  dataKind?: "ACTUAL" | "FORECAST";
}

export interface CashObligationInput {
  id: string;
  obligationKind: CashObligationKind;
  amountMinor: bigint;
  paidMinor: bigint;
  dueOn: string;
  status: "SCHEDULED" | "OPEN" | "PARTIALLY_PAID" | "PAID" | "DISPUTED" | "CANCELLED";
}

export interface CashStageInput {
  sequence: number;
  stageCode: string;
  stageKind: CashStageKind;
  coversKinds: CashObligationKind[];
  maxAllocationMinor?: bigint | null;
  minReserveFloorMinor?: bigint | null;
  percentageCapBps?: number | null;
  mandatory: boolean;
}

export interface AvailableLiquidityRule {
  /** Spendable only when the position is reconciled. Default true. */
  requireReconciledOnly?: boolean;
  /** Availability kinds that count as spendable. Default ["UNRESTRICTED"]. */
  includeAvailabilityKinds?: CashAvailabilityKind[];
}

export interface CashPolicyInput {
  roundingPolicy: "FLOOR" | "HALF_AWAY_FROM_ZERO" | "LARGEST_REMAINDER";
  residualStageCode?: string | null;
  availableLiquidityRule: AvailableLiquidityRule;
  stages: CashStageInput[];
}

export interface CashClassifications {
  bankReportedMinor: bigint;
  glCashMinor: bigint;
  reconciledMinor: bigint;
  unreconciledMinor: bigint;
  restrictedMinor: bigint;
  unrestrictedMinor: bigint;
  committedMinor: bigint;
  operatingReserveMinor: bigint;
  openingCashMinor: bigint;
}

export interface CashAllocationLine {
  sequence: number;
  stageCode: string;
  stageKind: CashStageKind;
  requestedMinor: bigint;
  allocatedMinor: bigint;
  shortfallMinor: bigint;
  carryForwardMinor: bigint;
  remainingAfterMinor: bigint;
  basis: string;
  formula: string;
  obligationRefs: string[];
}

export interface CashRunResult {
  engineVersion: string;
  classifications: CashClassifications;
  inflowsMinor: bigint;
  outflowsMinor: bigint;
  knownObligationsMinor: bigint;
  availableLiquidityMinor: bigint;
  lines: CashAllocationLine[];
  allocatedMinor: bigint;
  reserveShortfallMinor: bigint;
  fundingGapMinor: bigint;
  eligibleDistributableMinor: bigint;
  carryForwardMinor: bigint;
  closingMinor: bigint;
  explanation: string[];
  reproducibilityHash: string;
}

export class CashWaterfallError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CashWaterfallError";
  }
}

const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);
const BPS_DENOM = BigInt(10_000);
const BPS = BPS_DENOM;

/** BigInt basis-point application; rounds half away from zero. */
export function applyBps(amountMinor: bigint, bps: number): bigint {
  if (!Number.isInteger(bps) || bps < 0 || bps > BPS) {
    throw new CashWaterfallError(`basis points must be an integer in [0, 10000]; received ${bps}`);
  }
  const product = amountMinor * BigInt(bps);
  return product >= ZERO
    ? (product + BPS / TWO) / BPS
    : -((-product + BPS / TWO) / BPS);
}

export function computeCashClassifications(
  positions: readonly CashPositionInput[],
): CashClassifications {
  let bank = ZERO,
    gl = ZERO,
    reconciled = ZERO,
    unreconciled = ZERO,
    restricted = ZERO,
    unrestricted = ZERO,
    committed = ZERO,
    reserve = ZERO;
  for (const p of positions) {
    if (p.sourceType === "BANK_REPORTED") bank += p.amountMinor;
    else gl += p.amountMinor;
    if (p.reconciliationStatus === "RECONCILED") reconciled += p.amountMinor;
    else unreconciled += p.amountMinor;
    if (p.availabilityKind === "RESTRICTED") restricted += p.amountMinor;
    else if (p.availabilityKind === "UNRESTRICTED") unrestricted += p.amountMinor;
    else if (p.availabilityKind === "COMMITTED") committed += p.amountMinor;
    else reserve += p.amountMinor;
  }
  const opening = bank + gl;
  if (opening !== reconciled + unreconciled) {
    throw new CashWaterfallError("classification invariant failed: bank+gl != reconciled+unreconciled");
  }
  if (opening !== restricted + unrestricted + committed + reserve) {
    throw new CashWaterfallError("classification invariant failed: availability split must conserve cash");
  }
  return {
    bankReportedMinor: bank,
    glCashMinor: gl,
    reconciledMinor: reconciled,
    unreconciledMinor: unreconciled,
    restrictedMinor: restricted,
    unrestrictedMinor: unrestricted,
    committedMinor: committed,
    operatingReserveMinor: reserve,
    openingCashMinor: opening,
  };
}

export function computeAvailableLiquidity(
  positions: readonly CashPositionInput[],
  inflowsMinor: bigint,
  rule: AvailableLiquidityRule,
): { availableMinor: bigint; basis: string } {
  const requireReconciled = rule.requireReconciledOnly !== false;
  const kinds = new Set<CashAvailabilityKind>(
    rule.includeAvailabilityKinds && rule.includeAvailabilityKinds.length > 0
      ? rule.includeAvailabilityKinds
      : ["UNRESTRICTED"],
  );
  let sum = ZERO;
  for (const p of positions) {
    if (!kinds.has(p.availabilityKind)) continue;
    if (requireReconciled && p.reconciliationStatus !== "RECONCILED") continue;
    sum += p.amountMinor;
  }
  const available = sum + inflowsMinor;
  return {
    availableMinor: available,
    basis: `eligible positions (kinds ${[...kinds].join("/")}${requireReconciled ? ", RECONCILED only" : ""}) + net inflows`,
  };
}

export interface CashRunInput {
  asOf: string;
  currency: string;
  positions: readonly CashPositionInput[];
  flows: readonly CashFlowInput[];
  obligations: readonly CashObligationInput[];
  policy: CashPolicyInput;
}

export function runCashWaterfall(input: CashRunInput): CashRunResult {
  assertActualsOnly(input.flows);
  const { policy } = input;
  const stages = [...policy.stages].sort((a, b) => a.sequence - b.sequence);
  if (stages.length === 0) throw new CashWaterfallError("an allocation policy must define at least one stage");
  const seenCodes = new Set<string>();
  for (const s of stages) {
    if (seenCodes.has(s.stageCode)) {
      throw new CashWaterfallError(`duplicate stage code in policy: ${s.stageCode}`);
    }
    seenCodes.add(s.stageCode);
  }

  const classifications = computeCashClassifications(input.positions);

  let inflows = ZERO;
  let outflows = ZERO;
  for (const f of input.flows) {
    if (f.direction === "INFLOW") inflows += f.amountMinor;
    else outflows += f.amountMinor;
  }

  // Outstanding obligations only: paid/cancelled/disputed never allocate.
  const payable = input.obligations
    .filter((o) => o.status === "OPEN" || o.status === "PARTIALLY_PAID" || o.status === "SCHEDULED")
    .map((o) => ({ ...o, outstandingMinor: o.amountMinor - o.paidMinor }))
    .filter((o) => o.outstandingMinor > ZERO);
  const knownObligations = payable.reduce((s, o) => s + o.outstandingMinor, ZERO);

  const liquidity = computeAvailableLiquidity(input.positions, inflows, policy.availableLiquidityRule);

  let pool = liquidity.availableMinor;
  const entryPool = pool;
  const lines: CashAllocationLine[] = [];
  const explanation: string[] = [
    `Engine ${CASH_ENGINE_VERSION} @ ${input.asOf} ${input.currency}: opening ${classifications.openingCashMinor}, inflows ${inflows}, available liquidity ${pool}.`,
    `Available-liquidity basis: ${liquidity.basis}.`,
  ];
  let reserveShortfall = ZERO;
  let fundingGap = ZERO;
  let eligibleDistributable = ZERO;
  let sawDistributionStage = false;
  let allocatedTotal = ZERO;
  let spent = ZERO;
  let carryForwardTotal = ZERO;
  let sawCarryForward = false;

  for (const stage of stages) {
    const entry = pool;
    let requested = ZERO;
    let allocated = ZERO;
    let carryForward = ZERO;
    const obligationRefs: string[] = [];
    let basis = "";
    let formula = "";

    if (stage.stageKind === "MINIMUM_LIQUIDITY_RESERVE") {
      const floor = stage.minReserveFloorMinor ?? ZERO;
      const needed = floor > classifications.operatingReserveMinor
        ? floor - classifications.operatingReserveMinor
        : ZERO;
      requested = needed;
      allocated = needed <= pool ? needed : pool;
      // Retained reserve leaves the allocation pool but is still cash (not
      // spent) — it is protected liquidity, not a payment.
      pool -= allocated;
      const shortfall = needed - allocated;
      reserveShortfall += shortfall;
      fundingGap += stage.mandatory ? shortfall : ZERO;
      carryForward = shortfall;
      basis = `operating reserve floor ${floor} vs reserve balance ${classifications.operatingReserveMinor}`;
      formula = `retain min(floor - reserveBalance, available) = min(${needed}, ${pool}) = ${allocated}`;
      explanation.push(`Stage ${stage.stageCode}: reserve retention ${allocated}; shortfall ${shortfall}.`);
    } else if (stage.stageKind === "CARRY_FORWARD") {
      sawCarryForward = true;
      requested = pool;
      allocated = pool;
      carryForwardTotal += allocated;
      carryForward = allocated;
      pool = ZERO;
      basis = "terminal carry-forward of unallocated liquidity";
      formula = `carry forward entire remaining pool = ${allocated}`;
      explanation.push(`Stage ${stage.stageCode}: carry-forward ${allocated}.`);
      lines.push({
        sequence: stage.sequence,
        stageCode: stage.stageCode,
        stageKind: stage.stageKind,
        requestedMinor: requested,
        allocatedMinor: allocated,
        shortfallMinor: ZERO,
        carryForwardMinor: carryForward,
        remainingAfterMinor: ZERO,
        basis,
        formula,
        obligationRefs,
      });
      continue;
    } else {
      const covered = new Set<string>(stage.coversKinds);
      const due = payable
        .filter((o) => covered.has(o.obligationKind))
        .sort(
          (a, b) =>
            a.dueOn.localeCompare(b.dueOn) || a.id.localeCompare(b.id),
        );
      requested = due.reduce((s, o) => s + o.outstandingMinor, ZERO);

      // Stage caps come from policy data — never from code.
      let stageCapRemaining =
        stage.maxAllocationMinor !== null && stage.maxAllocationMinor !== undefined
          ? stage.maxAllocationMinor
          : null;
      const pctCap =
        stage.percentageCapBps !== null && stage.percentageCapBps !== undefined
          ? applyBps(entry, stage.percentageCapBps)
          : null;
      if (pctCap !== null && (stageCapRemaining === null || pctCap < stageCapRemaining)) {
        stageCapRemaining = pctCap;
      }

      for (const o of due) {
        if (pool <= ZERO) break;
        let want = o.outstandingMinor;
        if (stageCapRemaining !== null) {
          want = want <= stageCapRemaining ? want : stageCapRemaining;
        }
        const give = want <= pool ? want : pool;
        if (give > ZERO) {
          allocated += give;
          pool -= give;
          spent += give;
          if (stageCapRemaining !== null) stageCapRemaining -= give;
          obligationRefs.push(`${o.id}:${give}`);
        }
      }
      const shortfall = requested - allocated;
      carryForward = shortfall;
      fundingGap += stage.mandatory ? shortfall : ZERO;
      // §4.10: eligible distributable cash is the liquidity remaining when the
      // run reaches the authorized-distributions stage — after restrictions,
      // earlier obligations and reserve requirements. It is a computed
      // balance, not a payment authorization.
      if (stage.stageKind === "AUTHORIZED_DISTRIBUTIONS" && !sawDistributionStage) {
        eligibleDistributable = entry;
        sawDistributionStage = true;
      }
      basis = `outstanding obligations of kinds ${[...covered].join("/") || "(none)"} (overdue first)`;
      formula = `fill each outstanding obligation in due order from the pool: requested ${requested}, allocated ${allocated}, shortfall ${shortfall}`;
      explanation.push(
        `Stage ${stage.stageCode}: requested ${requested}, allocated ${allocated}, shortfall ${shortfall}.`,
      );
    }

    allocatedTotal += allocated;
    lines.push({
      sequence: stage.sequence,
      stageCode: stage.stageCode,
      stageKind: stage.stageKind,
      requestedMinor: requested,
      allocatedMinor: allocated,
      shortfallMinor: stage.stageKind === "MINIMUM_LIQUIDITY_RESERVE" ? ZERO : requested - allocated,
      carryForwardMinor: carryForward,
      remainingAfterMinor: pool,
      basis,
      formula,
      obligationRefs,
    });
  }

  if (!sawCarryForward) {
    carryForwardTotal += pool;
    explanation.push(`Implicit carry-forward of unallocated pool ${pool}.`);
    pool = ZERO;
  }

  const closing = classifications.openingCashMinor + inflows - spent;
  const allocatedNonCarry = allocatedTotal;

  // Conservation: available liquidity is fully accounted (allocations incl.
  // reserve retentions + carry-forward).
  const accounted = allocatedNonCarry + carryForwardTotal;
  if (accounted !== entryPool) {
    throw new CashWaterfallError(
      `conservation failure: available ${entryPool} != allocated ${allocatedNonCarry} + carryForward ${carryForwardTotal}`,
    );
  }

  const reproducibilityHash = sha256(
    stableStringify({
      engineVersion: CASH_ENGINE_VERSION,
      asOf: input.asOf,
      currency: input.currency,
      positions: input.positions.map((p) => ({
        s: p.sourceType,
        a: p.availabilityKind,
        r: p.reconciliationStatus,
        m: p.amountMinor.toString(),
      })),
      flows: input.flows.map((f) => ({ k: f.flowKind, d: f.direction, m: f.amountMinor.toString(), o: f.occurredOn })),
      obligations: input.obligations.map((o) => ({
        k: o.obligationKind,
        m: o.amountMinor.toString(),
        p: o.paidMinor.toString(),
        s: o.status,
        d: o.dueOn,
      })),
      stages: stages.map((s) => ({
        c: s.stageCode,
        k: s.stageKind,
        cov: s.coversKinds,
        max: (s.maxAllocationMinor ?? "").toString(),
        floor: (s.minReserveFloorMinor ?? "").toString(),
        cap: s.percentageCapBps ?? null,
        m: s.mandatory,
      })),
      rounding: policy.roundingPolicy,
      liquidityRule: policy.availableLiquidityRule,
    }),
  );

  return {
    engineVersion: CASH_ENGINE_VERSION,
    classifications,
    inflowsMinor: inflows,
    outflowsMinor: outflows,
    knownObligationsMinor: knownObligations,
    availableLiquidityMinor: liquidity.availableMinor,
    lines,
    allocatedMinor: allocatedNonCarry,
    reserveShortfallMinor: reserveShortfall,
    fundingGapMinor: fundingGap,
    eligibleDistributableMinor: eligibleDistributable,
    carryForwardMinor: carryForwardTotal,
    closingMinor: closing,
    explanation,
    reproducibilityHash,
  };
}

/** Strict actual/forecast separation gate for callers and tests. */
export function assertActualsOnly(flows: readonly { dataKind?: string }[]): void {
  for (const f of flows) {
    if (f.dataKind !== undefined && f.dataKind !== "ACTUAL") {
      throw new CashWaterfallError(
        "forecasts may never authorize payments or enter an ACTUAL allocation run",
      );
    }
  }
}
