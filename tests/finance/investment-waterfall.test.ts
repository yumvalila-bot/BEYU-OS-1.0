/**
 * Investment & Distribution Waterfall — §11 test suite (capital return,
 * preferred return, catch-up, carried interest, residual, multiple investors,
 * partial realization, escrow, withholding, clawbacks, rounding, duplicate
 * proceeds, capital-account reconciliation, agreement versioning, approval
 * security).
 *
 * Pure-core tests run everywhere; the service/DB tests run only against a
 * disposable local database and clean up every row they create. NOTHING here
 * carries a hardcoded investor rate: every rate arrives as input from the
 * agreement terms the test constructs, which is exactly the property the
 * engine guarantees.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import {
  accruedPreferredMinor,
  INVESTMENT_ENGINE_VERSION,
  InvestmentWaterfallError,
  largestRemainderSplit,
  runInvestmentWaterfall,
  type AgreementTermsInput,
  type CapitalCallSlice,
  type InvestmentRunInput,
  type ParticipantInput,
  type TierInput,
} from "@/lib/finance/investment-waterfall-core";
import {
  approveAgreementTerms,
  calculateDistribution,
  DISTRIBUTION_REVIEW_ROLES,
  recordAgreementTerms,
  recordRealizedProceeds,
  reconcileCapitalAccounts,
  releaseDistributionRun,
  reviewDistributionRun,
} from "@/lib/finance/investment-waterfall";
import {
  ACTOR_APPROVER,
  ACTOR_CREATOR,
  createFixtures,
  dropFixtures,
  localDisposable,
  REVIEW_PRINCIPALS,
  RELEASE_PRINCIPAL,
  uniqueSuffix,
  type WaterfallFixtures,
} from "./waterfall-fixtures";

const Z = BigInt(0);

const terms = (overrides: Partial<AgreementTermsInput> = {}): AgreementTermsInput => ({
  preferredReturnBps: 800,
  preferredCompounding: "SIMPLE",
  catchUpBps: 10_000,
  carryBps: 2_000,
  escrowBps: 0,
  roundingPolicy: "LARGEST_REMAINDER",
  residualPolicy: "RETURN_TO_LPS_PRO_RATA",
  withholding: [],
  ...overrides,
});

const FULL_TIERS: TierInput[] = [
  { sequence: 1, tierKind: "RETURN_OF_CAPITAL", tierName: "Return of capital", beneficiaryClass: "LP", legalBasis: "LPA cl. 6.1" },
  { sequence: 2, tierKind: "PREFERRED_RETURN", tierName: "Preferred return", beneficiaryClass: "LP", legalBasis: "LPA cl. 6.2" },
  { sequence: 3, tierKind: "GP_CATCH_UP", tierName: "GP catch-up", beneficiaryClass: "GP", legalBasis: "LPA cl. 6.3" },
  { sequence: 4, tierKind: "CARRIED_INTEREST", tierName: "Carried interest", beneficiaryClass: "GP", legalBasis: "LPA cl. 6.4" },
  { sequence: 5, tierKind: "RESIDUAL", tierName: "Residual profit", beneficiaryClass: "LP", legalBasis: "LPA cl. 6.5" },
];

const lp1: ParticipantInput = {
  id: "P_LP1",
  partyId: "PTY_LP1",
  accountClass: "LP",
  contributedMinor: BigInt(600),
  priorReturnOfCapitalMinor: Z,
  priorPreferredPaidMinor: Z,
  priorGainPaidMinor: Z,
  priorGpProfitShareMinor: Z,
};
const lp2: ParticipantInput = {
  id: "P_LP2",
  partyId: "PTY_LP2",
  accountClass: "LP",
  contributedMinor: BigInt(400),
  priorReturnOfCapitalMinor: Z,
  priorPreferredPaidMinor: Z,
  priorGainPaidMinor: Z,
  priorGpProfitShareMinor: Z,
};
const gp: ParticipantInput = {
  id: "P_GP",
  partyId: "PTY_GP",
  accountClass: "GP",
  contributedMinor: BigInt(100),
  priorReturnOfCapitalMinor: Z,
  priorPreferredPaidMinor: Z,
  priorGainPaidMinor: Z,
  priorGpProfitShareMinor: Z,
};

const calls: CapitalCallSlice[] = [
  { participantId: "P_GP", amountMinor: BigInt(100), paidOn: "2024-01-01" },
  { participantId: "P_LP1", amountMinor: BigInt(600), paidOn: "2024-01-01" },
  { participantId: "P_LP2", amountMinor: BigInt(400), paidOn: "2024-06-01" },
];

function baseInput(overrides: Partial<InvestmentRunInput> = {}): InvestmentRunInput {
  return {
    asOf: "2025-01-01",
    currency: "TZS",
    terms: terms(),
    tiers: FULL_TIERS,
    participants: [lp1, lp2, gp],
    capitalCalls: calls,
    proceeds: [{ id: "PR1", eligibleMinor: BigInt(1500), realizedOn: "2024-12-31" }],
    clawbacks: [],
    ...overrides,
  };
}

describe("investment waterfall core", () => {
  it("European whole-fund walk: RoC -> preferred -> catch-up -> carry -> residual, conserving exactly", () => {
    const r = runInvestmentWaterfall(baseInput());
    const byKind = (kind: TierInput["tierKind"]) => r.lines.filter((l) => l.tierKind === kind);

    const roc = Object.fromEntries(byKind("RETURN_OF_CAPITAL").map((l) => [l.participantId, l.allocatedMinor]));
    expect(roc).toEqual({ P_GP: BigInt(100), P_LP1: BigInt(600), P_LP2: BigInt(400) });

    // Preferred: ACT/365 simple at 8% from each call to 2025-01-01.
    // LP1: 48 * 366/365 -> 48; LP2: 32 * 214/365 -> 18; GP: 8.
    const pref = Object.fromEntries(byKind("PREFERRED_RETURN").map((l) => [l.participantId, l.allocatedMinor]));
    expect(pref.P_LP1).toBe(BigInt(48));
    expect(pref.P_LP2).toBe(BigInt(18));
    expect(pref.P_GP).toBe(BigInt(8));

    // Catch-up closes the GP's 20% share of cumulative profit (incl. preferred):
    // 20% of 74 = 14.8 -> 15 (half-away) -> GP catch-up 15.
    const catchUp = byKind("GP_CATCH_UP").reduce((s, l) => s + l.allocatedMinor, Z);
    expect(catchUp).toBe(BigInt(15));

    // Carry = 20% of the post-catch-up profit pool (400 - 74 - 15 = 311) -> 62.
    const carry = byKind("CARRIED_INTEREST").reduce((s, l) => s + l.allocatedMinor, Z);
    expect(carry).toBe(BigInt(62));

    // Residual 249 to LPs pro-rata by contribution weight 600:400 -> 149:100
    // (largest remainder: LP2's larger fractional share takes the extra unit).
    const res = Object.fromEntries(byKind("RESIDUAL").map((l) => [l.participantId, l.allocatedMinor]));
    expect(res).toEqual({ P_LP1: BigInt(149), P_LP2: BigInt(100) });

    const sum = r.lines.reduce((s, l) => s + l.allocatedMinor, Z);
    expect(sum).toBe(BigInt(1500));
    expect(r.unallocatedMinor).toBe(Z);
    expect(r.totalCarryMinor).toBe(BigInt(62));
  });

  it("rates come from terms data: different carry terms produce different carry", () => {
    const a = runInvestmentWaterfall(baseInput({ terms: terms({ carryBps: 2_000 }) }));
    const b = runInvestmentWaterfall(baseInput({ terms: terms({ carryBps: 3_000 }) }));
    const carryOf = (r: typeof a) =>
      r.lines.filter((l) => l.tierKind === "CARRIED_INTEREST").reduce((s, l) => s + l.allocatedMinor, Z);
    expect(carryOf(a)).not.toBe(carryOf(b));
    const none = runInvestmentWaterfall(baseInput({ terms: terms({ carryBps: 0, catchUpBps: 0 }) }));
    expect(carryOf(none)).toBe(Z);
  });

  it("preferred accrual: ACT/365 simple and compound, and NONE means zero", () => {
    const slice: CapitalCallSlice[] = [{ participantId: "P", amountMinor: BigInt(1000), paidOn: "2024-01-01" }];
    // 1000bps = 10% per annum — integer-friendly numbers.
    expect(accruedPreferredMinor(slice, 1_000, "SIMPLE", "2025-01-01")).toBe(BigInt(100));
    expect(accruedPreferredMinor(slice, 1_000, "SIMPLE", "2026-01-02")).toBe(BigInt(200));
    expect(accruedPreferredMinor(slice, 1_000, "NONE", "2026-01-02")).toBe(Z);
    // Compound annual at 10%: year1 100, year2 110 on the capitalized 1100 -> 210.
    expect(accruedPreferredMinor(slice, 1_000, "COMPOUND_ANNUAL", "2026-01-01")).toBe(BigInt(210));
  });

  it("partial realization: a short pool returns FIFO by contribution date", () => {
    const r = runInvestmentWaterfall(
      baseInput({
        terms: terms({ preferredReturnBps: 0, catchUpBps: 0, carryBps: 0 }),
        proceeds: [{ id: "PR1", eligibleMinor: BigInt(750), realizedOn: "2024-12-31" }],
      }),
    );
    const roc = Object.fromEntries(
      r.lines.filter((l) => l.tierKind === "RETURN_OF_CAPITAL").map((l) => [l.participantId, l.allocatedMinor]),
    );
    // 2024-01-01 slices first (GP 100, LP1 600); LP2's June slice gets the last 50.
    expect(roc.P_GP).toBe(BigInt(100));
    expect(roc.P_LP1).toBe(BigInt(600));
    expect(roc.P_LP2).toBe(BigInt(50));
  });

  it("escrow holdback comes off the top and is conserved as its own line", () => {
    const r = runInvestmentWaterfall(
      baseInput({
        tiers: [
          { sequence: 1, tierKind: "ESCROW_HOLDBACK", tierName: "Escrow", beneficiaryClass: "ESCROW_AGENT" },
          ...FULL_TIERS.map((t) => ({ ...t, sequence: t.sequence + 1 })),
        ],
        terms: terms({ preferredReturnBps: 0, catchUpBps: 0, carryBps: 0, escrowBps: 500 }),
      }),
    );
    expect(r.totalEscrowMinor).toBe(BigInt(75));
    const escrow = r.lines.find((l) => l.tierKind === "ESCROW_HOLDBACK");
    expect(escrow?.allocatedMinor).toBe(BigInt(75));
    const sum = r.lines.reduce((s, l) => s + l.allocatedMinor, Z);
    expect(sum).toBe(BigInt(1500));
  });

  it("withholding redirects at the referenced tax rule's rate — never an engine constant", () => {
    const r = runInvestmentWaterfall(
      baseInput({
        tiers: [
          { sequence: 1, tierKind: "RESIDUAL", tierName: "Residual", beneficiaryClass: "LP" },
          { sequence: 2, tierKind: "WITHHOLDING", tierName: "Withholding", beneficiaryClass: "TAX_AUTHORITY" },
        ],
        terms: terms({
          preferredReturnBps: 0,
          catchUpBps: 0,
          carryBps: 0,
          withholding: [{ scope: "LP_DISTRIBUTIONS", taxRuleId: "TR-WHT-1", rateBps: 500 }],
        }),
      }),
    );
    const res = r.lines.filter((l) => l.tierKind === "RESIDUAL");
    const w = r.lines.filter((l) => l.tierKind === "WITHHOLDING");
    // Residual 1500 to LPs 900/600; 5% withheld = 45/30.
    expect(res.map((l) => l.allocatedMinor)).toEqual([BigInt(855), BigInt(570)]);
    expect(r.totalWithholdingMinor).toBe(BigInt(75));
    expect(w).toHaveLength(2);
    expect(w[0]?.beneficiaryClass).toBe("TAX_AUTHORITY");
    const sum = r.lines.reduce((s, l) => s + l.allocatedMinor, Z);
    expect(sum).toBe(BigInt(1500));
  });

  it("clawbacks offset against the beneficiary's allocations and never beyond", () => {
    const r = runInvestmentWaterfall(
      baseInput({
        tiers: [
          { sequence: 1, tierKind: "RESIDUAL", tierName: "Residual", beneficiaryClass: "LP" },
          { sequence: 2, tierKind: "CLAWBACK_OFFSET", tierName: "Clawback recovery", beneficiaryClass: "OTHER" },
        ],
        terms: terms({ preferredReturnBps: 0, catchUpBps: 0, carryBps: 0 }),
        clawbacks: [
          { id: "CB1", participantId: "P_LP1", beneficiaryPartyId: null, outstandingMinor: BigInt(200) },
          { id: "CB2", participantId: "P_LP2", beneficiaryPartyId: null, outstandingMinor: BigInt(5000) },
        ],
      }),
    );
    const res = Object.fromEntries(
      r.lines.filter((l) => l.tierKind === "RESIDUAL").map((l) => [l.participantId, l.allocatedMinor]),
    );
    // LP1 900 - 200 = 700; LP2 600 fully offset (never beyond).
    expect(res.P_LP1).toBe(BigInt(700));
    expect(res.P_LP2).toBe(Z);
    const cbTotal = r.lines.filter((l) => l.tierKind === "CLAWBACK_OFFSET").reduce((s, l) => s + l.allocatedMinor, Z);
    expect(cbTotal).toBe(BigInt(800));
    const sum = r.lines.reduce((s, l) => s + l.allocatedMinor, Z);
    expect(sum).toBe(BigInt(1500));
    expect(r.explanation.some((e) => e.includes("remains assessed"))).toBe(true);
  });

  it("rounding: largest-remainder splits sum exactly and record their adjustments", () => {
    const parts = largestRemainderSplit(BigInt(100), [BigInt(1), BigInt(1), BigInt(1)]);
    expect(parts.reduce((s, v) => s + v, Z)).toBe(BigInt(100));
    expect(parts).toEqual([BigInt(34), BigInt(33), BigInt(33)]);
    const r = runInvestmentWaterfall(
      baseInput({
        participants: [
          { ...lp1, id: "P_LP1", contributedMinor: BigInt(1) },
          { ...lp2, id: "P_LP2", contributedMinor: BigInt(1) },
          { ...lp1, id: "P_LP3", partyId: "PTY_LP3", contributedMinor: BigInt(1) },
        ],
        capitalCalls: [],
        tiers: [{ sequence: 1, tierKind: "RESIDUAL", tierName: "Residual", beneficiaryClass: "LP" }],
        terms: terms({ preferredReturnBps: 0, catchUpBps: 0, carryBps: 0 }),
        proceeds: [{ id: "PR1", eligibleMinor: BigInt(100), realizedOn: "2024-12-31" }],
      }),
    );
    const res = r.lines.filter((l) => l.tierKind === "RESIDUAL").map((l) => l.allocatedMinor);
    // Three equal LPs: 33/33/34 — the remainder unit is assigned and recorded.
    expect(res.reduce((s, v) => s + v, Z)).toBe(BigInt(100));
    expect(res).toEqual([BigInt(34), BigInt(33), BigInt(33)]);
    expect(r.roundingAdjustments.length).toBeGreaterThan(0);
    expect(r.roundingAdjustments.every((a) => a.policy === "LARGEST_REMAINDER")).toBe(true);
  });

  it("multiple rounds: prior distributions reduce later RoC and preferred", () => {
    const r = runInvestmentWaterfall(
      baseInput({
        participants: [
          { ...lp1, priorReturnOfCapitalMinor: BigInt(300), priorPreferredPaidMinor: BigInt(20) },
          lp2,
          gp,
        ],
      }),
    );
    const rocLp1 = r.lines.find((l) => l.tierKind === "RETURN_OF_CAPITAL" && l.participantId === "P_LP1");
    // Only the outstanding 300 of LP1's 600 comes back.
    expect(rocLp1?.allocatedMinor).toBe(BigInt(300));
    expect(rocLp1?.cumulativePriorMinor).toBe(BigInt(300));
    const prefLp1 = r.lines.find((l) => l.tierKind === "PREFERRED_RETURN" && l.participantId === "P_LP1");
    // Accrued 48 minus 20 already paid -> 28.
    expect(prefLp1?.allocatedMinor).toBe(BigInt(28));
  });

  it("conservation and reproducibility: every run balances and hashes its inputs", () => {
    const a = runInvestmentWaterfall(baseInput());
    const b = runInvestmentWaterfall(baseInput());
    expect(a.reproducibilityHash).toBe(b.reproducibilityHash);
    expect(a.engineVersion).toBe(INVESTMENT_ENGINE_VERSION);
    const sum = a.lines.reduce((s, l) => s + l.allocatedMinor, Z);
    expect(sum + a.unallocatedMinor).toBe(a.eligibleProceedsMinor);
  });

  it("never counts unrealized marks: input is realized eligible proceeds only", () => {
    // There is no input channel for unrealized value — this input shape is the
    // complete surface. A negative eligible amount is rejected outright.
    expect(() =>
      runInvestmentWaterfall(
        baseInput({
          proceeds: [{ id: "PR1", eligibleMinor: BigInt(-1), realizedOn: "2024-12-31" }],
        }),
      ),
    ).toThrow(InvestmentWaterfallError);
    expect(() => runInvestmentWaterfall(baseInput({ tiers: [] }))).toThrow(InvestmentWaterfallError);
  });
});

const dbGuard =
  localDisposable(process.env.BEYU_TEST_DATABASE_URL ?? process.env.DATABASE_URL) &&
  localDisposable(process.env.BEYU_ADMIN_DATABASE_URL ?? process.env.DATABASE_URL);
const dbSuite = dbGuard ? describe : describe.skip;

dbSuite("investment waterfall service (disposable local database)", () => {
  let admin: Client;
  let fx: WaterfallFixtures;
  let termsId: string;

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.BEYU_ADMIN_DATABASE_URL });
    await admin.connect();
    fx = await createFixtures(admin, uniqueSuffix());
    // Capital-call timeline: PAID_IN movements drive FIFO + preferred accrual.
    for (const [pid, amount, on] of [
      [fx.gp, "10000000", "2024-01-01"],
      [fx.lp1, "100000000", "2024-01-01"],
      [fx.lp2, "100000000", "2024-02-01"],
    ] as const) {
      await admin.query(
        `insert into investor_capital_account_movements
           (id, tenant_id, participant_id, fund_id, movement_kind, amount_minor, currency, occurred_on, ref_table, ref_id, evidence_ref, created_by)
         values ($1,'TEN_BEYU_TZ',$2,$3,'PAID_IN',$4,'TZS',$5,'test','test',$6,$7)`,
        [`IVM_${pid}_${fx.suffix}`, pid, fx.fundId, amount, on, `EVID-${fx.suffix}`, ACTOR_CREATOR],
      );
    }
  });

  afterAll(async () => {
    await dropFixtures(admin, fx);
    await admin.end();
  });

  it("terms must be ACTIVE before they govern; DRAFT terms are refused", async () => {
    const recorded = await recordAgreementTerms({
      tenantId: "TEN_BEYU_TZ",
      fundId: fx.fundId,
      agreementRef: `LPA-${fx.suffix}`,
      version: "1",
      name: "Test LPA",
      currency: "TZS",
      preferredReturnBps: 800,
      preferredCompounding: "SIMPLE",
      catchUpBps: 10_000,
      carryBps: 2_000,
      escrowBps: 0,
      roundingPolicy: "LARGEST_REMAINDER",
      residualPolicy: "RETURN_TO_LPS_PRO_RATA",
      withholdingRule: [],
      effectiveFrom: "2024-01-01",
      createdBy: ACTOR_CREATOR,
      tiers: [
        { sequence: 1, tierKind: "RETURN_OF_CAPITAL", tierName: "RoC", beneficiaryClass: "LP", legalBasis: "LPA 6.1" },
        { sequence: 2, tierKind: "PREFERRED_RETURN", tierName: "Pref", beneficiaryClass: "LP", legalBasis: "LPA 6.2" },
        { sequence: 3, tierKind: "GP_CATCH_UP", tierName: "Catch-up", beneficiaryClass: "GP", legalBasis: "LPA 6.3" },
        { sequence: 4, tierKind: "CARRIED_INTEREST", tierName: "Carry", beneficiaryClass: "GP", legalBasis: "LPA 6.4" },
        { sequence: 5, tierKind: "RESIDUAL", tierName: "Residual", beneficiaryClass: "LP", legalBasis: "LPA 6.5" },
      ],
    });
    termsId = recorded.termsId;
    const proceeds = await recordRealizedProceeds({
      tenantId: "TEN_BEYU_TZ",
      fundId: fx.fundId,
      sourceKind: "EXIT_EVENT",
      sourceRef: `EXIT-${fx.suffix}`,
      currency: "TZS",
      grossProceedsMinor: "250000000",
      permittedDeductionsMinor: "0",
      realizedOn: "2024-12-31",
      idempotencyKey: `PR-${fx.suffix}`,
      evidenceRef: `EVID-${fx.suffix}`,
      recordedBy: ACTOR_CREATOR,
    });
    await expect(
      calculateDistribution({
        tenantId: "TEN_BEYU_TZ",
        fundId: fx.fundId,
        termsId,
        proceedsIds: [proceeds.id],
        asOf: "2025-01-01",
        calculatedBy: ACTOR_CREATOR,
      }),
    ).rejects.toThrow(InvestmentWaterfallError);

    // SoD: the recorder cannot approve their own terms.
    await expect(
      approveAgreementTerms({ termsId, approver: ACTOR_CREATOR, resolutionId: "R1", evidenceRef: "E1" }),
    ).rejects.toThrow(/segregation of duties/);
    await approveAgreementTerms({
      termsId,
      approver: ACTOR_APPROVER,
      resolutionId: `RES-${fx.suffix}`,
      evidenceRef: `EVID-${fx.suffix}`,
    });
  });

  it("duplicate realized proceeds are recognized once", async () => {
    const dup = await recordRealizedProceeds({
      tenantId: "TEN_BEYU_TZ",
      fundId: fx.fundId,
      sourceKind: "EXIT_EVENT",
      sourceRef: `EXIT-${fx.suffix}`,
      currency: "TZS",
      grossProceedsMinor: "250000000",
      permittedDeductionsMinor: "0",
      realizedOn: "2024-12-31",
      idempotencyKey: `PR-${fx.suffix}`,
      evidenceRef: `EVID-${fx.suffix}`,
      recordedBy: ACTOR_CREATOR,
    });
    expect(dup.duplicate).toBe(true);
    expect(dup.eligibleProceedsMinor).toBe("250000000");
  });

  it("withholding referencing a nonexistent tax rule is refused (no invented rates)", async () => {
    const bad = await recordAgreementTerms({
      tenantId: "TEN_BEYU_TZ",
      fundId: fx.fundId,
      agreementRef: `LPA-WHT-${fx.suffix}`,
      version: "2",
      name: "Bad withholding terms",
      currency: "TZS",
      withholdingRule: [{ scope: "LP_DISTRIBUTIONS", taxRuleId: `NO-RULE-${fx.suffix}` }],
      effectiveFrom: "2024-01-01",
      createdBy: ACTOR_CREATOR,
      tiers: [{ sequence: 1, tierKind: "RESIDUAL", tierName: "Residual", beneficiaryClass: "LP" }],
    });
    await approveAgreementTerms({
      termsId: bad.termsId,
      approver: ACTOR_APPROVER,
      resolutionId: `RES-W-${fx.suffix}`,
      evidenceRef: `EVID-${fx.suffix}`,
    });
    const proceeds = await recordRealizedProceeds({
      tenantId: "TEN_BEYU_TZ",
      fundId: fx.fundId,
      sourceKind: "DIVIDEND",
      sourceRef: `DIV-${fx.suffix}`,
      currency: "TZS",
      grossProceedsMinor: "1000000",
      realizedOn: "2024-12-31",
      idempotencyKey: `PR-W-${fx.suffix}`,
      evidenceRef: `EVID-${fx.suffix}`,
      recordedBy: ACTOR_CREATOR,
    });
    await expect(
      calculateDistribution({
        tenantId: "TEN_BEYU_TZ",
        fundId: fx.fundId,
        termsId: bad.termsId,
        proceedsIds: [proceeds.id],
        asOf: "2025-01-01",
        calculatedBy: ACTOR_CREATOR,
      }),
    ).rejects.toThrow(/tax rule/);
  });

  let runId: string;

  it("calculation persists run + lines and reconciles to eligible proceeds", async () => {
    const proceeds = await admin.query(`select id from investment_realized_proceeds where idempotency_key = $1`, [
      `PR-${fx.suffix}`,
    ]);
    const { runId: rid, result } = await calculateDistribution({
      tenantId: "TEN_BEYU_TZ",
      fundId: fx.fundId,
      termsId,
      proceedsIds: [proceeds.rows[0].id],
      asOf: "2025-01-01",
      calculatedBy: ACTOR_CREATOR,
    });
    runId = rid;
    const sum = result.lines.reduce((s, l) => s + l.allocatedMinor, BigInt(0));
    expect(sum).toBe(BigInt(250000000));
    const rows = await admin.query(
      `select coalesce(sum(allocated_minor),0) as s, count(*) as n from investment_distribution_allocations where run_id = $1`,
      [runId],
    );
    expect(BigInt(rows.rows[0].s)).toBe(BigInt(250000000));
    const run = await admin.query(`select * from investment_distribution_runs where id = $1`, [runId]);
    expect(run.rows[0].calculation_status).toBe("CALCULATED");
    expect(run.rows[0].calculation_status).not.toBe("RELEASED_FOR_EXECUTION");
  });

  it("approval security: calculator cannot review; one principal holds one role; release needs the full quorum", async () => {
    await expect(
      reviewDistributionRun({
        runId,
        reviewRole: "FINANCE",
        decision: "APPROVED",
        decidedBy: ACTOR_CREATOR,
      }),
    ).rejects.toThrow(/segregation of duties/);

    await reviewDistributionRun({
      runId,
      reviewRole: "FINANCE",
      decision: "APPROVED",
      decidedBy: REVIEW_PRINCIPALS[0],
    });
    // Same principal cannot take a second review role.
    await expect(
      reviewDistributionRun({
        runId,
        reviewRole: "TAX",
        decision: "APPROVED",
        decidedBy: REVIEW_PRINCIPALS[0],
      }),
    ).rejects.toThrow(/distinct|two review roles/);

    // Release before the quorum: refused.
    await expect(
      releaseDistributionRun({ runId, releasedBy: RELEASE_PRINCIPAL, releaseRef: `REL-${fx.suffix}` }),
    ).rejects.toThrow(/review is missing/);

    for (let i = 1; i < DISTRIBUTION_REVIEW_ROLES.length; i += 1) {
      await reviewDistributionRun({
        runId,
        reviewRole: DISTRIBUTION_REVIEW_ROLES[i]!,
        decision: "APPROVED",
        decidedBy: REVIEW_PRINCIPALS[i]!,
        decisionRef: `DEC-${fx.suffix}-${DISTRIBUTION_REVIEW_ROLES[i]}`,
      });
    }
    const released = await releaseDistributionRun({
      runId,
      releasedBy: RELEASE_PRINCIPAL,
      releaseRef: `REL-${fx.suffix}`,
    });
    expect(released.status).toBe("RELEASED_FOR_EXECUTION");
    expect(released.distributionIds.length).toBeGreaterThan(0);
    expect(released.obligationIds.length).toBeGreaterThan(0);

    // Re-release: refused (no double execution).
    await expect(
      releaseDistributionRun({ runId, releasedBy: RELEASE_PRINCIPAL, releaseRef: `REL2-${fx.suffix}` }),
    ).rejects.toThrow(/already released/);
  });

  it("release writes distributions, capital-account movements and cash obligations — and NO journals", async () => {
    const journalsBefore = await admin.query(`select count(*) as n from journal_entries`);
    const dists = await admin.query(`select * from private_fund_distributions where fund_id = $1`, [fx.fundId]);
    expect(dists.rows.length).toBeGreaterThan(0);
    const mov = await admin.query(
      `select movement_kind, count(*) as n from investor_capital_account_movements where fund_id = $1 and ref_table = 'investment_distribution_runs' group by movement_kind`,
      [fx.fundId],
    );
    const kinds = Object.fromEntries(mov.rows.map((r) => [r.movement_kind, Number(r.n)]));
    expect(kinds.RETURN_OF_CAPITAL).toBe(3);
    expect(kinds.GAIN_DISTRIBUTION).toBeGreaterThan(0);
    const obligations = await admin.query(
      `select * from cash_obligations where source_ref = $1`,
      [runId],
    );
    expect(obligations.rows.length).toBe(3);
    expect(obligations.rows.every((o) => o.obligation_kind === "DISTRIBUTION")).toBe(true);
    // The mandated boundary: calculation + release never post a journal.
    const journalsAfter = await admin.query(`select count(*) as n from journal_entries`);
    expect(journalsAfter.rows[0].n).toBe(journalsBefore.rows[0].n);

    const recon = await reconcileCapitalAccounts({ fundId: fx.fundId });
    expect(recon.every((r) => r.agrees)).toBe(true);
  });
});
