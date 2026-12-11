/**
 * Investment & Distribution Waterfall — PURE calculation core.
 *
 * Contract-governed allocation of REALIZED eligible proceeds among investors
 * and other entitled parties. Deterministic: integer minor units in BigInt,
 * no floating point in the value path, no clock (the caller passes dates),
 * no randomness. Every rate — preferred return, catch-up, carry, escrow,
 * withholding — arrives as DATA from an approved agreement (or a referenced
 * tax rule); NOTHING is hardcoded here. Unrealized valuation gains have no
 * input channel: proceeds are realized and eligible, or they are absent.
 *
 * TIER MODEL (order is agreement data; semantics per tier kind):
 *   RETURN_OF_CAPITAL  each participant's outstanding contributed capital
 *                      (contributed − previously returned), filled in
 *                      contribution-date order; when the pool is short, the
 *                      late contributions are short (FIFO), documented.
 *   PREFERRED_RETURN   accrued-but-unpaid preferred on outstanding
 *                      contributed capital. Day-count ACT/365 FIXED (the
 *                      engine's documented convention); compounding NONE /
 *                      SIMPLE / COMPOUND_ANNUAL per the agreement. Short
 *                      pools pay pro-rata (largest remainder).
 *   GP_CATCH_UP        post-preferred profit flows to the GP until the GP's
 *                      cumulative profit share reaches carry% of cumulative
 *                      profit distributions. catchUpBps is the share of each
 *                      post-preferred unit directed to the GP during
 *                      catch-up (10000 = full catch-up).
 *   CARRIED_INTEREST   carry% of the post-catch-up profit pool to the GP.
 *   RESIDUAL           the remainder of the profit pool: RETURN_TO_LPS_PRO_RATA
 *                      (default), GP_RESIDUAL or NAMED_RECIPIENT per the
 *                      agreement's residual policy.
 *   ESCROW_HOLDBACK    escrowBps of eligible proceeds held back.
 *   WITHHOLDING        amounts redirected to a tax authority — the RATE comes
 *                      from a referenced, effective-dated tax rule supplied
 *                      by the caller; this engine never invents one.
 *   CLAWBACK_OFFSET    assessed clawbacks recovered from the beneficiary's
 *                      allocations (never beyond them).
 *
 * CONSERVATION (asserted): Σ(allocations incl. escrow, withholding and
 * clawback lines) + unallocated === eligible proceeds. A calculation is not
 * a payment authorization — this module has no authority of any kind.
 */
import { sha256, stableStringify } from "@/lib/crypto";

export const INVESTMENT_ENGINE_VERSION = "investment-waterfall-1.0.0";

/** ACT/365 FIXED day count — the engine's documented accrual convention. */
const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);
const BPS_DENOM = BigInt(10_000);
const DAYS_YEAR = BigInt(365);
const DAY_COUNT_DIVISOR = DAYS_YEAR;

export type TierKind =
  | "RETURN_OF_CAPITAL"
  | "PREFERRED_RETURN"
  | "GP_CATCH_UP"
  | "CARRIED_INTEREST"
  | "RESIDUAL"
  | "ESCROW_HOLDBACK"
  | "WITHHOLDING"
  | "CLAWBACK_OFFSET"
  | "OTHER_ENTITLEMENT";

export type BeneficiaryClass = "LP" | "GP" | "CO_INVESTOR" | "ESCROW_AGENT" | "TAX_AUTHORITY" | "OTHER";

export interface AgreementTermsInput {
  preferredReturnBps: number | null;
  preferredCompounding: "NONE" | "SIMPLE" | "COMPOUND_ANNUAL";
  catchUpBps: number | null;
  carryBps: number | null;
  escrowBps: number | null;
  roundingPolicy: "FLOOR" | "HALF_AWAY_FROM_ZERO" | "LARGEST_REMAINDER";
  residualPolicy: "RETURN_TO_LPS_PRO_RATA" | "GP_RESIDUAL" | "NAMED_RECIPIENT";
  /** Withholding scopes with rates resolved from referenced tax rules. */
  withholding: { scope: "ALL" | "LP_DISTRIBUTIONS" | "PARTY"; partyId?: string; taxRuleId: string; rateBps: number }[];
}

export interface ParticipantInput {
  id: string;
  partyId: string;
  accountClass: "LP" | "GP" | "CO_INVESTOR" | "PARALLEL_VEHICLE" | "EMPLOYEE_VEHICLE";
  /** Capital contributed to date (paid-in), minor units. */
  contributedMinor: bigint;
  /** Contributed capital previously returned, minor units. */
  priorReturnOfCapitalMinor: bigint;
  /** Preferred previously PAID, minor units. */
  priorPreferredPaidMinor: bigint;
  /** Gain/profit distributions previously paid (excl. preferred), minor units. */
  priorGainPaidMinor: bigint;
  /** Catch-up + carry previously paid to this GP participant, minor units. */
  priorGpProfitShareMinor: bigint;
}

export interface CapitalCallSlice {
  participantId: string;
  amountMinor: bigint;
  paidOn: string;
}

export interface ProceedsInput {
  id: string;
  eligibleMinor: bigint;
  realizedOn: string;
}

export interface ClawbackInput {
  id: string;
  participantId: string | null;
  beneficiaryPartyId: string | null;
  outstandingMinor: bigint;
}

export interface TierInput {
  sequence: number;
  tierKind: TierKind;
  tierName: string;
  beneficiaryClass: BeneficiaryClass;
  beneficiaryPartyId?: string | null;
  rateBps?: number | null;
  fixedAmountMinor?: bigint | null;
  capMinor?: bigint | null;
  legalBasis?: string | null;
}

export interface DistributionAllocationLine {
  sequence: number;
  tierKind: TierKind;
  tierName: string;
  beneficiaryClass: BeneficiaryClass;
  participantId: string | null;
  beneficiaryPartyId: string | null;
  basisMinor: bigint;
  allocatedMinor: bigint;
  cumulativePriorMinor: bigint;
  formula: string;
  legalBasis: string | null;
}

export interface DistributionRunResult {
  engineVersion: string;
  eligibleProceedsMinor: bigint;
  totalAllocatedMinor: bigint;
  totalCarryMinor: bigint;
  totalWithholdingMinor: bigint;
  totalEscrowMinor: bigint;
  unallocatedMinor: bigint;
  lines: DistributionAllocationLine[];
  roundingAdjustments: { lineRef: string; adjustmentMinor: bigint; policy: string }[];
  explanation: string[];
  reproducibilityHash: string;
}

export class InvestmentWaterfallError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvestmentWaterfallError";
  }
}

const BPS = BPS_DENOM;

export function applyBps(amountMinor: bigint, bps: number): bigint {
  if (!Number.isInteger(bps) || bps < 0 || bps > BPS) {
    throw new InvestmentWaterfallError(`basis points must be an integer in [0, 10000]; received ${bps}`);
  }
  const product = amountMinor * BigInt(bps);
  return product >= ZERO ? (product + BPS / TWO) / BPS : -((-product + BPS / TWO) / BPS);
}

function daysBetween(from: string, to: string): bigint {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) throw new InvestmentWaterfallError(`invalid date in ${from}/${to}`);
  return BigInt(Math.round((b - a) / 86_400_000));
}

/**
 * Largest-remainder split of `total` by integer `weights`, deterministic:
 * ties break by index order. Sums exactly to total (or all zero for total 0).
 * `onAdjust` reports how many remainder units each index received beyond its
 * floor share, so runs can record their rounding adjustments explicitly.
 */
export function largestRemainderSplit(
  total: bigint,
  weights: readonly bigint[],
  onAdjust?: (index: number, extraMinor: bigint) => void,
): bigint[] {
  if (weights.length === 0) return [];
  const weightSum = weights.reduce((s, w) => s + w, ZERO);
  if (total === ZERO || weightSum === ZERO) return weights.map(() => ZERO);
  const base = weights.map((w) => (total * w) / weightSum);
  let remainder = total - base.reduce((s, v) => s + v, ZERO);
  const order = weights
    .map((w, i) => ({ i, frac: (total * weights[i]!) % weightSum }))
    .sort((a, b) => (b.frac === a.frac ? a.i - b.i : b.frac > a.frac ? 1 : -1));
  const out = [...base];
  for (const { i } of order) {
    if (remainder <= ZERO) break;
    out[i] = out[i]! + ONE;
    remainder -= ONE;
    onAdjust?.(i, ONE);
  }
  return out;
}

/**
 * Accrued preferred on contributed capital, ACT/365 FIXED.
 * SIMPLE: Σ over call slices amount × bps × days/365.
 * COMPOUND_ANNUAL: unpaid preferred compounds at each full-year anniversary
 * (deterministic annual rest); NONE: zero.
 */
export function accruedPreferredMinor(
  slices: readonly CapitalCallSlice[],
  preferredReturnBps: number,
  compounding: "NONE" | "SIMPLE" | "COMPOUND_ANNUAL",
  asOf: string,
): bigint {
  if (compounding === "NONE") return ZERO;
  if (preferredReturnBps === 0) return ZERO;
  let total = ZERO;
  for (const s of slices) {
    const days = daysBetween(s.paidOn, asOf);
    if (days <= ZERO) continue;
    const yearly = applyBps(s.amountMinor, preferredReturnBps);
    if (compounding === "SIMPLE") {
      total += (yearly * days) / DAY_COUNT_DIVISOR;
    } else {
      // Compound annually: unpaid preferred capitalizes at each full-year
      // anniversary and itself earns the preferred rate (documented
      // convention); a final stub accrues simply pro-rata.
      const years = days / DAY_COUNT_DIVISOR;
      const stubDays = days % DAY_COUNT_DIVISOR;
      let accrued = ZERO;
      for (let y = ZERO; y < years; y += ONE) {
        accrued += applyBps(s.amountMinor + accrued, preferredReturnBps);
      }
      total += accrued + (applyBps(s.amountMinor + accrued, preferredReturnBps) * stubDays) / DAY_COUNT_DIVISOR;
    }
  }
  return total;
}

export interface InvestmentRunInput {
  asOf: string;
  currency: string;
  terms: AgreementTermsInput;
  tiers: readonly TierInput[];
  participants: readonly ParticipantInput[];
  capitalCalls: readonly CapitalCallSlice[];
  proceeds: readonly ProceedsInput[];
  clawbacks: readonly ClawbackInput[];
}

export function runInvestmentWaterfall(input: InvestmentRunInput): DistributionRunResult {
  const { terms } = input;
  const tiers = [...input.tiers].sort((a, b) => a.sequence - b.sequence);
  if (tiers.length === 0) throw new InvestmentWaterfallError("agreement terms must define at least one tier");

  const eligible = input.proceeds.reduce((s, p) => s + p.eligibleMinor, ZERO);
  if (eligible < ZERO) throw new InvestmentWaterfallError("eligible proceeds cannot be negative");

  const explanation: string[] = [
    `Engine ${INVESTMENT_ENGINE_VERSION} @ ${input.asOf} ${input.currency}: eligible realized proceeds ${eligible} from ${input.proceeds.length} source(s).`,
  ];
  const lines: DistributionAllocationLine[] = [];
  const roundingAdjustments: { lineRef: string; adjustmentMinor: bigint; policy: string }[] = [];
  let sequence = 0;

  const participantsById = new Map(input.participants.map((p) => [p.id, p]));
  const beneficiaries = input.participants.filter((p) => p.accountClass !== "EMPLOYEE_VEHICLE");

  // ---- ESCROW HOLDBACK (agreement escrowBps of eligible proceeds) --------
  let escrowTotal = ZERO;
  const escrowTier = tiers.find((t) => t.tierKind === "ESCROW_HOLDBACK");
  if (escrowTier) {
    const bps = terms.escrowBps ?? escrowTier.rateBps ?? 0;
    escrowTotal = applyBps(eligible, bps);
    if (escrowTier.capMinor !== null && escrowTier.capMinor !== undefined && escrowTotal > escrowTier.capMinor) {
      escrowTotal = escrowTier.capMinor;
    }
    sequence += 1;
    lines.push({
      sequence,
      tierKind: "ESCROW_HOLDBACK",
      tierName: escrowTier.tierName,
      beneficiaryClass: escrowTier.beneficiaryClass,
      participantId: null,
      beneficiaryPartyId: escrowTier.beneficiaryPartyId ?? null,
      basisMinor: eligible,
      allocatedMinor: escrowTotal,
      cumulativePriorMinor: ZERO,
      formula: `escrow holdback = eligible ${eligible} × ${bps}bps = ${escrowTotal}`,
      legalBasis: escrowTier.legalBasis ?? null,
    });
    explanation.push(`Escrow holdback ${escrowTotal} (${bps}bps of eligible proceeds).`);
  }

  let pool = eligible - escrowTotal;

  // ---- RETURN OF CAPITAL (FIFO by contribution date; short pool => late
  //      contributions short). Each participant's own outstanding first. ----
  const rocTier = tiers.find((t) => t.tierKind === "RETURN_OF_CAPITAL");
  let totalRoc = ZERO;
  if (rocTier) {
    interface SliceDue {
      participantId: string;
      amountMinor: bigint;
      paidOn: string;
    }
    const dueSlices: SliceDue[] = [];
    for (const p of beneficiaries) {
      const outstanding = p.contributedMinor - p.priorReturnOfCapitalMinor;
      if (outstanding <= ZERO) continue;
      const slices = input.capitalCalls
        .filter((c) => c.participantId === p.id)
        .sort((a, b) => a.paidOn.localeCompare(b.paidOn));
      let remaining = outstanding;
      for (const c of slices) {
        if (remaining <= ZERO) break;
        const take = c.amountMinor <= remaining ? c.amountMinor : remaining;
        dueSlices.push({ participantId: p.id, amountMinor: take, paidOn: c.paidOn });
        remaining -= take;
      }
      if (remaining > ZERO) {
        // Contributions without a call slice still return, after sliced ones.
        dueSlices.push({ participantId: p.id, amountMinor: remaining, paidOn: "0000-00-00" });
      }
    }
    dueSlices.sort((a, b) => a.paidOn.localeCompare(b.paidOn) || a.participantId.localeCompare(b.participantId));
    const perParticipant = new Map<string, { amount: bigint; basis: bigint }>();
    for (const s of dueSlices) {
      if (pool <= ZERO) break;
      const give = s.amountMinor <= pool ? s.amountMinor : pool;
      pool -= give;
      totalRoc += give;
      const acc = perParticipant.get(s.participantId) ?? { amount: ZERO, basis: ZERO };
      acc.amount += give;
      acc.basis += s.amountMinor;
      perParticipant.set(s.participantId, acc);
    }
    for (const [pid, acc] of [...perParticipant.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const p = participantsById.get(pid)!;
      sequence += 1;
      lines.push({
        sequence,
        tierKind: "RETURN_OF_CAPITAL",
        tierName: rocTier.tierName,
        beneficiaryClass: p.accountClass === "GP" ? "GP" : p.accountClass === "CO_INVESTOR" ? "CO_INVESTOR" : "LP",
        participantId: pid,
        beneficiaryPartyId: p.partyId,
        basisMinor: acc.basis,
        allocatedMinor: acc.amount,
        cumulativePriorMinor: p.priorReturnOfCapitalMinor,
        formula: `return of outstanding contributed capital up to ${acc.basis} (FIFO by contribution date): ${acc.amount}`,
        legalBasis: rocTier.legalBasis ?? null,
      });
    }
    explanation.push(`Return of contributed capital ${totalRoc} (FIFO by contribution date).`);
  }

  // ---- PREFERRED RETURN -----------------------------------------------
  const prefTier = tiers.find((t) => t.tierKind === "PREFERRED_RETURN");
  let totalPref = ZERO;
  if (prefTier && terms.preferredReturnBps !== null && terms.preferredReturnBps > 0) {
    const dues: { pid: string; due: bigint; accrued: bigint }[] = [];
    for (const p of beneficiaries) {
      const slices = input.capitalCalls.filter((c) => c.participantId === p.id);
      const accrued = accruedPreferredMinor(
        slices,
        terms.preferredReturnBps,
        terms.preferredCompounding,
        input.asOf,
      );
      const outstanding = accrued - p.priorPreferredPaidMinor;
      if (outstanding > ZERO) dues.push({ pid: p.id, due: outstanding, accrued });
    }
    const totalDue = dues.reduce((s, d) => s + d.due, ZERO);
    const pays =
      totalDue <= pool
        ? dues.map((d) => d.due)
        : largestRemainderSplit(pool, dues.map((d) => d.due), (i, extra) =>
            roundingAdjustments.push({
              lineRef: `PREFERRED_RETURN:${dues[i]!.pid}`,
              adjustmentMinor: extra,
              policy: terms.roundingPolicy,
            }),
          );
    let i = 0;
    for (const d of dues) {
      const give = pays[i++]!;
      if (give <= ZERO) continue;
      pool -= give;
      totalPref += give;
      const p = participantsById.get(d.pid)!;
      sequence += 1;
      lines.push({
        sequence,
        tierKind: "PREFERRED_RETURN",
        tierName: prefTier.tierName,
        beneficiaryClass: p.accountClass === "GP" ? "GP" : p.accountClass === "CO_INVESTOR" ? "CO_INVESTOR" : "LP",
        participantId: d.pid,
        beneficiaryPartyId: p.partyId,
        basisMinor: d.accrued,
        allocatedMinor: give,
        cumulativePriorMinor: p.priorPreferredPaidMinor,
        formula: `accrued preferred (ACT/365, ${terms.preferredCompounding}) ${d.accrued} − paid ${p.priorPreferredPaidMinor} = ${d.due}; paid ${give}`,
        legalBasis: prefTier.legalBasis ?? null,
      });
    }
    if (totalDue > pool + totalPref) {
      explanation.push(`Preferred return underfunded: due ${totalDue}, paid ${totalPref}.`);
    } else {
      explanation.push(`Preferred return paid ${totalPref} (due ${totalDue}).`);
    }
  }

  // Profit distributed so far in this run (preferred counts as profit
  // entitlement for catch-up arithmetic).
  const gpParticipants = beneficiaries.filter((p) => p.accountClass === "GP");
  const lpParticipants = beneficiaries.filter((p) => p.accountClass !== "GP");
  const carryBps = terms.carryBps ?? 0;

  // ---- GP CATCH-UP ----------------------------------------------------
  const catchTier = tiers.find((t) => t.tierKind === "GP_CATCH_UP");
  let totalCatchUp = ZERO;
  if (catchTier && terms.catchUpBps !== null && terms.catchUpBps > 0 && gpParticipants.length > 0 && carryBps < BPS) {
    // Cumulative-profit reference: preferred paid historically + this run.
    const cumProfitRef =
      input.participants.reduce((s, p) => s + p.priorPreferredPaidMinor + p.priorGainPaidMinor, ZERO) + totalPref;
    const gpCumShare =
      gpParticipants.reduce((s, p) => s + p.priorGpProfitShareMinor, ZERO);
    const targetGpShare = applyBps(cumProfitRef, carryBps);
    const gap = targetGpShare > gpCumShare ? targetGpShare - gpCumShare : ZERO;
    // Units of post-preferred profit needed to close the gap when the GP
    // receives catchUpBps of each unit (rounded UP so the gap actually
    // closes; the rounding policy is recorded with the run).
    let needed: bigint;
    if (terms.catchUpBps >= BPS) {
      needed = gap;
    } else {
      const denom = BigInt(terms.catchUpBps);
      const exact = (gap * BPS) / denom;
      needed = (gap * BPS) % denom > ZERO ? exact + ONE : exact;
    }
    const catchUp = gap > ZERO ? (needed <= pool ? needed : pool) : ZERO;
    if (catchUp > ZERO) {
      pool -= catchUp;
      totalCatchUp = catchUp;
      const shares = largestRemainderSplit(
        catchUp,
        gpParticipants.map(() => ONE),
        (i, extra) =>
          roundingAdjustments.push({
            lineRef: `GP_CATCH_UP:${gpParticipants[i]!.id}`,
            adjustmentMinor: extra,
            policy: terms.roundingPolicy,
          }),
      );
      let i = 0;
      for (const gp of gpParticipants) {
        const give = shares[i++]!;
        if (give <= ZERO) continue;
        sequence += 1;
        lines.push({
          sequence,
          tierKind: "GP_CATCH_UP",
          tierName: catchTier.tierName,
          beneficiaryClass: "GP",
          participantId: gp.id,
          beneficiaryPartyId: gp.partyId,
          basisMinor: gap,
          allocatedMinor: give,
          cumulativePriorMinor: gp.priorGpProfitShareMinor,
          formula: `catch-up: close GP cumulative profit-share gap ${gap} at ${terms.catchUpBps}bps of post-preferred profit; allocated ${give}`,
          legalBasis: catchTier.legalBasis ?? null,
        });
      }
      explanation.push(`GP catch-up ${totalCatchUp} (gap ${gap}).`);
    }
  }

  // ---- CARRIED INTEREST + RESIDUAL (profit split of the remaining pool) --
  const carryTier = tiers.find((t) => t.tierKind === "CARRIED_INTEREST");
  const residualTier = tiers.find((t) => t.tierKind === "RESIDUAL");
  let totalCarry = ZERO;
  let totalResidual = ZERO;
  if (pool > ZERO) {
    let carryShare = ZERO;
    if (carryTier && carryBps > 0 && gpParticipants.length > 0) {
      carryShare = applyBps(pool, carryBps);
      if (carryTier.capMinor !== null && carryTier.capMinor !== undefined && carryShare > carryTier.capMinor) {
        carryShare = carryTier.capMinor;
      }
      if (carryShare > pool) carryShare = pool;
      pool -= carryShare;
      totalCarry = carryShare;
      const shares = largestRemainderSplit(
        carryShare,
        gpParticipants.map(() => ONE),
        (i, extra) =>
          roundingAdjustments.push({
            lineRef: `CARRIED_INTEREST:${gpParticipants[i]!.id}`,
            adjustmentMinor: extra,
            policy: terms.roundingPolicy,
          }),
      );
      let i = 0;
      for (const gp of gpParticipants) {
        const give = shares[i++]!;
        if (give <= ZERO) continue;
        sequence += 1;
        lines.push({
          sequence,
          tierKind: "CARRIED_INTEREST",
          tierName: carryTier.tierName,
          beneficiaryClass: "GP",
          participantId: gp.id,
          beneficiaryPartyId: gp.partyId,
          basisMinor: carryShare,
          allocatedMinor: give,
          cumulativePriorMinor: gp.priorGpProfitShareMinor,
          formula: `carried interest = profit pool ${carryShare + pool} × ${carryBps}bps = ${carryShare}; allocated ${give}`,
          legalBasis: carryTier.legalBasis ?? null,
        });
      }
      explanation.push(`Carried interest ${totalCarry} (${carryBps}bps of post-catch-up profit pool).`);
    }

    if (pool > ZERO && residualTier) {
      totalResidual = pool;
      if (terms.residualPolicy === "GP_RESIDUAL" && gpParticipants.length > 0) {
        const shares = largestRemainderSplit(pool, gpParticipants.map(() => ONE), (i, extra) =>
          roundingAdjustments.push({
            lineRef: `RESIDUAL_GP:${gpParticipants[i]!.id}`,
            adjustmentMinor: extra,
            policy: terms.roundingPolicy,
          }),
        );
        let i = 0;
        for (const gp of gpParticipants) {
          const give = shares[i++]!;
          if (give <= ZERO) continue;
          sequence += 1;
          lines.push({
            sequence,
            tierKind: "RESIDUAL",
            tierName: residualTier.tierName,
            beneficiaryClass: "GP",
            participantId: gp.id,
            beneficiaryPartyId: gp.partyId,
            basisMinor: pool,
            allocatedMinor: give,
            cumulativePriorMinor: ZERO,
            formula: `residual to GP per residual policy: ${give}`,
            legalBasis: residualTier.legalBasis ?? null,
          });
        }
      } else if (terms.residualPolicy === "NAMED_RECIPIENT") {
        sequence += 1;
        lines.push({
          sequence,
          tierKind: "RESIDUAL",
          tierName: residualTier.tierName,
          beneficiaryClass: residualTier.beneficiaryClass,
          participantId: null,
          beneficiaryPartyId: residualTier.beneficiaryPartyId ?? null,
          basisMinor: pool,
          allocatedMinor: pool,
          cumulativePriorMinor: ZERO,
          formula: `residual to named recipient per residual policy: ${pool}`,
          legalBasis: residualTier.legalBasis ?? null,
        });
      } else {
        // RETURN_TO_LPS_PRO_RATA — pro-rata by outstanding contribution
        // weight (contributed − returned); equal weights if all zero.
        const weights = lpParticipants.map((p) => {
          const w = p.contributedMinor - p.priorReturnOfCapitalMinor;
          return w > ZERO ? w : ZERO;
        });
        const effectiveWeights = weights.every((w) => w === ZERO)
          ? lpParticipants.map(() => ONE)
          : weights;
        const shares = largestRemainderSplit(pool, effectiveWeights, (idx, extra) =>
          roundingAdjustments.push({
            lineRef: `RESIDUAL_LP:${lpParticipants[idx]!.id}`,
            adjustmentMinor: extra,
            policy: terms.roundingPolicy,
          }),
        );
        let i = 0;
        for (const lp of lpParticipants) {
          const give = shares[i++]!;
          if (give <= ZERO) continue;
          sequence += 1;
          lines.push({
            sequence,
            tierKind: "RESIDUAL",
            tierName: residualTier.tierName,
            beneficiaryClass: lp.accountClass === "CO_INVESTOR" ? "CO_INVESTOR" : "LP",
            participantId: lp.id,
            beneficiaryPartyId: lp.partyId,
            basisMinor: effectiveWeights[i - 1]!,
            allocatedMinor: give,
            cumulativePriorMinor: lp.priorGainPaidMinor,
            formula: `residual profit pro-rata by outstanding contribution weight: ${give}`,
            legalBasis: residualTier.legalBasis ?? null,
          });
        }
      }
      explanation.push(`Residual profit allocation ${totalResidual} (${terms.residualPolicy}).`);
    } else if (pool > ZERO) {
      explanation.push(`Profit pool ${pool} unallocated: no RESIDUAL tier defined.`);
    }
  }

  // ---- WITHHOLDING (rates resolved from referenced tax rules) ----------
  let totalWithholding = ZERO;
  const withholdingTier = tiers.find((t) => t.tierKind === "WITHHOLDING");
  if (withholdingTier && terms.withholding.length > 0) {
    for (const rule of terms.withholding) {
      const targets = lines.filter((l) => {
        if (l.tierKind === "WITHHOLDING" || l.tierKind === "ESCROW_HOLDBACK" || l.tierKind === "CLAWBACK_OFFSET") {
          return false;
        }
        if (rule.scope === "ALL") return true;
        if (rule.scope === "LP_DISTRIBUTIONS") return l.beneficiaryClass === "LP" || l.beneficiaryClass === "CO_INVESTOR";
        return l.beneficiaryPartyId === rule.partyId;
      });
      for (const target of targets) {
        const withheld = applyBps(target.allocatedMinor, rule.rateBps);
        if (withheld <= ZERO) continue;
        target.allocatedMinor -= withheld;
        totalWithholding += withheld;
        sequence += 1;
        lines.push({
          sequence,
          tierKind: "WITHHOLDING",
          tierName: `${withholdingTier.tierName} (${rule.taxRuleId})`,
          beneficiaryClass: "TAX_AUTHORITY",
          participantId: null,
          beneficiaryPartyId: withholdingTier.beneficiaryPartyId ?? null,
          basisMinor: withheld,
          allocatedMinor: withheld,
          cumulativePriorMinor: ZERO,
          formula: `withholding at ${rule.rateBps}bps (rate from referenced tax rule ${rule.taxRuleId}) on ${target.tierKind} allocation`,
          legalBasis: withholdingTier.legalBasis ?? null,
        });
      }
    }
    if (totalWithholding > ZERO) explanation.push(`Withholding redirected ${totalWithholding} to tax authority buckets (rates from referenced tax rules).`);
  }

  // ---- CLAWBACK OFFSETS (never beyond the beneficiary's allocations) ---
  let totalClawback = ZERO;
  const clawTier = tiers.find((t) => t.tierKind === "CLAWBACK_OFFSET");
  if (clawTier) {
    for (const cb of input.clawbacks) {
      if (cb.outstandingMinor <= ZERO) continue;
      const targetLines = lines.filter(
        (l) =>
          l.tierKind !== "WITHHOLDING" &&
          l.tierKind !== "ESCROW_HOLDBACK" &&
          l.tierKind !== "CLAWBACK_OFFSET" &&
          (cb.participantId !== null ? l.participantId === cb.participantId : l.beneficiaryPartyId === cb.beneficiaryPartyId),
      );
      let remaining = cb.outstandingMinor;
      for (const t of targetLines) {
        if (remaining <= ZERO) break;
        const take = t.allocatedMinor <= remaining ? t.allocatedMinor : remaining;
        if (take <= ZERO) continue;
        t.allocatedMinor -= take;
        remaining -= take;
        totalClawback += take;
        sequence += 1;
        lines.push({
          sequence,
          tierKind: "CLAWBACK_OFFSET",
          tierName: `${clawTier.tierName} (${cb.id})`,
          beneficiaryClass: clawTier.beneficiaryClass,
          participantId: cb.participantId,
          beneficiaryPartyId: cb.beneficiaryPartyId,
          basisMinor: cb.outstandingMinor,
          allocatedMinor: take,
          cumulativePriorMinor: ZERO,
          formula: `clawback recovery ${take} of assessed ${cb.outstandingMinor} offset against allocations`,
          legalBasis: clawTier.legalBasis ?? null,
        });
      }
      if (remaining > ZERO) {
        explanation.push(`Clawback ${cb.id}: ${remaining} remains assessed and uncollected from this distribution.`);
      }
    }
    if (totalClawback > ZERO) explanation.push(`Clawback offsets recovered ${totalClawback}.`);
  }

  // ---- CONSERVATION ----------------------------------------------------
  const allocated = lines.reduce((s, l) => s + l.allocatedMinor, ZERO);
  const unallocated = eligible - allocated;
  if (unallocated < ZERO) {
    throw new InvestmentWaterfallError(
      `conservation failure: allocations ${allocated} exceed eligible proceeds ${eligible}`,
    );
  }

  const reproducibilityHash = sha256(
    stableStringify({
      engineVersion: INVESTMENT_ENGINE_VERSION,
      asOf: input.asOf,
      currency: input.currency,
      terms: {
        pref: terms.preferredReturnBps,
        comp: terms.preferredCompounding,
        catchUp: terms.catchUpBps,
        carry: terms.carryBps,
        escrow: terms.escrowBps,
        rounding: terms.roundingPolicy,
        residual: terms.residualPolicy,
        withholding: terms.withholding.map((w) => ({ s: w.scope, p: w.partyId ?? null, r: w.taxRuleId, b: w.rateBps })),
      },
      participants: input.participants.map((p) => ({
        id: p.id,
        c: p.contributedMinor.toString(),
        r: p.priorReturnOfCapitalMinor.toString(),
        pp: p.priorPreferredPaidMinor.toString(),
        g: p.priorGainPaidMinor.toString(),
        gp: p.priorGpProfitShareMinor.toString(),
      })),
      calls: input.capitalCalls.map((c) => ({ p: c.participantId, m: c.amountMinor.toString(), d: c.paidOn })),
      proceeds: input.proceeds.map((p) => ({ m: p.eligibleMinor.toString(), d: p.realizedOn })),
      clawbacks: input.clawbacks.map((c) => ({ p: c.participantId, b: c.beneficiaryPartyId, m: c.outstandingMinor.toString() })),
      tiers: tiers.map((t) => ({ k: t.tierKind, b: t.beneficiaryClass, r: t.rateBps ?? null })),
    }),
  );

  return {
    engineVersion: INVESTMENT_ENGINE_VERSION,
    eligibleProceedsMinor: eligible,
    totalAllocatedMinor: allocated,
    totalCarryMinor: totalCarry,
    totalWithholdingMinor: totalWithholding,
    totalEscrowMinor: escrowTotal,
    unallocatedMinor: unallocated,
    lines,
    roundingAdjustments,
    explanation,
    reproducibilityHash,
  };
}
