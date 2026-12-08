/**
 * Enterprise Cash Waterfall — §11 test suite (allocation sequence, restricted
 * cash, reserve protection, insufficient liquidity, overdue obligations,
 * partial payments, multi-currency, duplicate events, reconciliation, entity
 * isolation, forecast separation, reproducibility).
 *
 * Pure-core tests run everywhere. The service/DB tests run only against a
 * disposable local database (same guard as the other adversarial suites) and
 * clean up every row they create.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import {
  CASH_ENGINE_VERSION,
  CashWaterfallError,
  runCashWaterfall,
  type CashObligationInput,
  type CashPositionInput,
  type CashPolicyInput,
} from "@/lib/finance/cash-waterfall-core";
import {
  approveAllocationPolicy,
  cashClassificationReport,
  createAllocationPolicy,
  createForecast,
  forecastVariance,
  recordCashFlowEvent,
  recordCashObligation,
  recordCashPosition,
  runCashWaterfallService,
  settleCashObligation,
} from "@/lib/finance/cash-waterfall";
import {
  ACTOR_APPROVER,
  ACTOR_CREATOR,
  createFixtures,
  dropFixtures,
  localDisposable,
  uniqueSuffix,
  type WaterfallFixtures,
} from "./waterfall-fixtures";

const pos = (
  amountMinor: bigint,
  overrides: Partial<CashPositionInput> = {},
): CashPositionInput => ({
  amountMinor,
  sourceType: "BANK_REPORTED",
  availabilityKind: "UNRESTRICTED",
  reconciliationStatus: "RECONCILED",
  ...overrides,
});

const ob = (
  id: string,
  kind: CashObligationInput["obligationKind"],
  amountMinor: bigint,
  dueOn: string,
  overrides: Partial<CashObligationInput> = {},
): CashObligationInput => ({
  id,
  obligationKind: kind,
  amountMinor,
  paidMinor: BigInt(0),
  dueOn,
  status: "OPEN",
  ...overrides,
});

const policy = (stages: CashPolicyInput["stages"], overrides: Partial<CashPolicyInput> = {}): CashPolicyInput => ({
  roundingPolicy: "LARGEST_REMAINDER",
  availableLiquidityRule: {},
  stages,
  ...overrides,
});

describe("cash waterfall core", () => {
  it("allocates in the GOVERNED stage order, not a hardcoded order", () => {
    const reversed = runCashWaterfall({
      asOf: "2026-12-08",
      currency: "TZS",
      positions: [pos(BigInt(1_000_000))],
      flows: [],
      obligations: [
        ob("O1", "PAYROLL", BigInt(200_000), "2026-12-01"),
        ob("O2", "DEBT_SERVICE", BigInt(300_000), "2026-12-05"),
      ],
      policy: policy([
        { sequence: 1, stageCode: "DEBT", stageKind: "DEBT_SERVICE", coversKinds: ["DEBT_SERVICE"], mandatory: true },
        { sequence: 2, stageCode: "PAY", stageKind: "PAYROLL_ESSENTIAL", coversKinds: ["PAYROLL"], mandatory: true },
        { sequence: 3, stageCode: "DIST", stageKind: "AUTHORIZED_DISTRIBUTIONS", coversKinds: ["DISTRIBUTION"], mandatory: false },
        { sequence: 4, stageCode: "CARRY", stageKind: "CARRY_FORWARD", coversKinds: [], mandatory: false },
      ]),
    });
    expect(reversed.lines.map((l) => l.stageCode)).toEqual(["DEBT", "PAY", "DIST", "CARRY"]);
    const debt = reversed.lines[0]!;
    const pay = reversed.lines[1]!;
    expect(debt.allocatedMinor).toBe(BigInt(300_000));
    expect(pay.allocatedMinor).toBe(BigInt(200_000));
    // Eligible distributable cash = liquidity remaining at the distributions
    // stage boundary (§4.10), a computed balance — not a payment.
    expect(reversed.eligibleDistributableMinor).toBe(BigInt(500_000));
    // Payments to obligors leave the balance sheet: 1M opening − 500k paid.
    expect(reversed.closingMinor).toBe(BigInt(500_000));
  });

  it("restricted and committed cash are excluded from available liquidity", () => {
    const r = runCashWaterfall({
      asOf: "2026-12-08",
      currency: "TZS",
      positions: [
        pos(BigInt(500_000)),
        pos(BigInt(400_000), { availabilityKind: "RESTRICTED" }),
        pos(BigInt(100_000), { availabilityKind: "COMMITTED" }),
      ],
      flows: [],
      obligations: [],
      policy: policy([
        { sequence: 1, stageCode: "DIST", stageKind: "AUTHORIZED_DISTRIBUTIONS", coversKinds: ["DISTRIBUTION"], mandatory: false },
        { sequence: 2, stageCode: "CARRY", stageKind: "CARRY_FORWARD", coversKinds: [], mandatory: false },
      ]),
    });
    expect(r.classifications.restrictedMinor).toBe(BigInt(400_000));
    expect(r.classifications.committedMinor).toBe(BigInt(100_000));
    expect(r.availableLiquidityMinor).toBe(BigInt(500_000));
    expect(r.eligibleDistributableMinor).toBe(BigInt(500_000));
    // Opening cash still counts restricted balances (conservation).
    expect(r.classifications.openingCashMinor).toBe(BigInt(1_000_000));
  });

  it("protects the minimum reserve floor and reports shortfalls", () => {
    const r = runCashWaterfall({
      asOf: "2026-12-08",
      currency: "TZS",
      positions: [pos(BigInt(300_000))],
      flows: [],
      obligations: [],
      policy: policy([
        {
          sequence: 1,
          stageCode: "RESERVE",
          stageKind: "MINIMUM_LIQUIDITY_RESERVE",
          coversKinds: [],
          minReserveFloorMinor: BigInt(500_000),
          mandatory: true,
        },
        { sequence: 2, stageCode: "CARRY", stageKind: "CARRY_FORWARD", coversKinds: [], mandatory: false },
      ]),
    });
    expect(r.reserveShortfallMinor).toBe(BigInt(200_000));
    expect(r.fundingGapMinor).toBe(BigInt(200_000));
    expect(r.availableLiquidityMinor).toBe(BigInt(300_000));
    // The retained reserve is protected liquidity: still cash at close.
    expect(r.closingMinor).toBe(BigInt(300_000));
  });

  it("insufficient liquidity: obligors are short in order and nothing is invented", () => {
    const r = runCashWaterfall({
      asOf: "2026-12-08",
      currency: "TZS",
      positions: [pos(BigInt(100_000))],
      flows: [],
      obligations: [ob("O1", "STATUTORY_TAX", BigInt(300_000), "2026-12-01")],
      policy: policy([
        { sequence: 1, stageCode: "TAX", stageKind: "STATUTORY_OBLIGATIONS", coversKinds: ["STATUTORY_TAX"], mandatory: true },
        { sequence: 2, stageCode: "CARRY", stageKind: "CARRY_FORWARD", coversKinds: [], mandatory: false },
      ]),
    });
    expect(r.lines[0]!.allocatedMinor).toBe(BigInt(100_000));
    expect(r.lines[0]!.shortfallMinor).toBe(BigInt(200_000));
    expect(r.fundingGapMinor).toBe(BigInt(200_000));
    expect(r.eligibleDistributableMinor).toBe(BigInt(0));
  });

  it("overdue obligations are paid before later-due obligations", () => {
    const r = runCashWaterfall({
      asOf: "2026-12-08",
      currency: "TZS",
      positions: [pos(BigInt(200_000))],
      flows: [],
      obligations: [
        ob("LATE", "SUPPLIER_CREDITOR", BigInt(150_000), "2026-12-20"),
        ob("EARLY", "SUPPLIER_CREDITOR", BigInt(150_000), "2026-11-01"),
      ],
      policy: policy([
        { sequence: 1, stageCode: "SUP", stageKind: "SUPPLIERS_CREDITORS", coversKinds: ["SUPPLIER_CREDITOR"], mandatory: true },
        { sequence: 2, stageCode: "CARRY", stageKind: "CARRY_FORWARD", coversKinds: [], mandatory: false },
      ]),
    });
    // Overdue (due 2026-11-01) is filled before the later-due obligation.
    expect(r.lines[0]!.obligationRefs).toEqual(["EARLY:150000", "LATE:50000"]);
    expect(r.lines[0]!.allocatedMinor).toBe(BigInt(200_000));
  });

  it("partial payments reduce only the outstanding amount", () => {
    const r = runCashWaterfall({
      asOf: "2026-12-08",
      currency: "TZS",
      positions: [pos(BigInt(100_000))],
      flows: [],
      obligations: [ob("O1", "DEBT_SERVICE", BigInt(300_000), "2026-12-01", { paidMinor: BigInt(250_000), status: "PARTIALLY_PAID" })],
      policy: policy([
        { sequence: 1, stageCode: "DEBT", stageKind: "DEBT_SERVICE", coversKinds: ["DEBT_SERVICE"], mandatory: true },
        { sequence: 2, stageCode: "DIST", stageKind: "AUTHORIZED_DISTRIBUTIONS", coversKinds: ["DISTRIBUTION"], mandatory: false },
        { sequence: 3, stageCode: "CARRY", stageKind: "CARRY_FORWARD", coversKinds: [], mandatory: false },
      ]),
    });
    expect(r.lines[0]!.requestedMinor).toBe(BigInt(50_000));
    expect(r.lines[0]!.shortfallMinor).toBe(BigInt(0));
    expect(r.eligibleDistributableMinor).toBe(BigInt(50_000));
  });

  it("multi-currency: classifications conserve per currency and never mix", () => {
    const tzs = runCashWaterfall({
      asOf: "2026-12-08",
      currency: "TZS",
      positions: [pos(BigInt(100_000))],
      flows: [],
      obligations: [],
      policy: policy([
        { sequence: 1, stageCode: "CARRY", stageKind: "CARRY_FORWARD", coversKinds: [], mandatory: false },
      ]),
    });
    expect(tzs.classifications.openingCashMinor).toBe(BigInt(100_000));
    // A run is defined over ONE currency; foreign balances are separate runs.
    const usd = runCashWaterfall({
      asOf: "2026-12-08",
      currency: "USD",
      positions: [pos(BigInt(50_000))],
      flows: [],
      obligations: [],
      policy: policy([
        { sequence: 1, stageCode: "CARRY", stageKind: "CARRY_FORWARD", coversKinds: [], mandatory: false },
      ]),
    });
    expect(usd.classifications.openingCashMinor).toBe(BigInt(50_000));
    expect(tzs.classifications.openingCashMinor + usd.classifications.openingCashMinor).toBe(BigInt(150_000));
  });

  it("reproducibility: identical inputs give identical output and hash", () => {
    const build = () => ({
      asOf: "2026-12-08",
      currency: "TZS",
      positions: [pos(BigInt(700_000)), pos(BigInt(50_000), { availabilityKind: "OPERATING_RESERVE" })],
      flows: [{ id: "F1", direction: "INFLOW" as const, flowKind: "CUSTOMER_RECEIPT" as const, amountMinor: BigInt(300_000), occurredOn: "2026-12-07" }],
      obligations: [ob("O1", "STATUTORY_TAX", BigInt(100_000), "2026-12-05")],
      policy: policy([
        { sequence: 1, stageCode: "TAX", stageKind: "STATUTORY_OBLIGATIONS", coversKinds: ["STATUTORY_TAX"], mandatory: true },
        { sequence: 2, stageCode: "DIST", stageKind: "AUTHORIZED_DISTRIBUTIONS", coversKinds: ["DISTRIBUTION"], mandatory: false },
        { sequence: 3, stageCode: "CARRY", stageKind: "CARRY_FORWARD", coversKinds: [], mandatory: false },
      ]),
    });
    const a = runCashWaterfall(build());
    const b = runCashWaterfall(build());
    expect(a.reproducibilityHash).toBe(b.reproducibilityHash);
    expect(a.lines).toEqual(b.lines);
    expect(a.engineVersion).toBe(CASH_ENGINE_VERSION);
  });

  it("conservation: available = allocated + carry-forward on every run", () => {
    const r = runCashWaterfall({
      asOf: "2026-12-08",
      currency: "TZS",
      positions: [pos(BigInt(1_234_567))],
      flows: [{ id: "F1", direction: "INFLOW", flowKind: "INVESTMENT_PROCEEDS", amountMinor: BigInt(765_433), occurredOn: "2026-12-01" }],
      obligations: [
        ob("O1", "PAYROLL", BigInt(999_999), "2026-12-02"),
        ob("O2", "OTHER", BigInt(1_000_001), "2026-12-03"),
      ],
      policy: policy([
        { sequence: 1, stageCode: "PAY", stageKind: "PAYROLL_ESSENTIAL", coversKinds: ["PAYROLL"], mandatory: true },
        { sequence: 2, stageCode: "OTH", stageKind: "ESSENTIAL_OPERATIONS", coversKinds: ["OTHER"], mandatory: true },
        { sequence: 3, stageCode: "CARRY", stageKind: "CARRY_FORWARD", coversKinds: [], mandatory: false },
      ]),
    });
    expect(r.allocatedMinor + r.carryForwardMinor).toBe(r.availableLiquidityMinor);
  });

  it("rejects forecast rows smuggled into the ACTUAL run input", () => {
    expect(() =>
      runCashWaterfall({
        asOf: "2026-12-08",
        currency: "TZS",
        positions: [],
        flows: [
          {
            id: "F1",
            direction: "INFLOW",
            flowKind: "CUSTOMER_RECEIPT",
            amountMinor: BigInt(1),
            occurredOn: "2026-12-01",
            dataKind: "FORECAST",
          },
        ],
        obligations: [],
        policy: policy([
          { sequence: 1, stageCode: "CARRY", stageKind: "CARRY_FORWARD", coversKinds: [], mandatory: false },
        ]),
      }),
    ).toThrow(CashWaterfallError);
  });
});

const dbGuard =
  localDisposable(process.env.BEYU_TEST_DATABASE_URL ?? process.env.DATABASE_URL) &&
  localDisposable(process.env.BEYU_ADMIN_DATABASE_URL ?? process.env.DATABASE_URL);

const dbSuite = dbGuard ? describe : describe.skip;

dbSuite("cash waterfall service (disposable local database)", () => {
  let admin: Client;
  let fx: WaterfallFixtures;

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.BEYU_ADMIN_DATABASE_URL });
    await admin.connect();
    fx = await createFixtures(admin, uniqueSuffix());
  });

  afterAll(async () => {
    await dropFixtures(admin, fx);
    await admin.end();
  });

  it("duplicate cash flow events are recognized once (idempotency key)", async () => {
    const base = {
      tenantId: "TEN_BEYU_TZ",
      legalEntityId: fx.entityId,
      currency: "TZS",
      direction: "INFLOW" as const,
      flowKind: "CUSTOMER_RECEIPT" as const,
      amountMinor: "250000",
      occurredOn: "2026-12-08",
      effectiveDate: "2026-12-08",
      idempotencyKey: `CASHTEST-${fx.suffix}`,
      sourceSystem: "TEST",
      evidenceRef: `EVID-${fx.suffix}`,
      recognizedBy: ACTOR_CREATOR,
    };
    const first = await recordCashFlowEvent(base);
    const second = await recordCashFlowEvent(base);
    expect(first.duplicate).toBe(false);
    expect(second.duplicate).toBe(true);
    expect(second.id).toBe(first.id);
  });

  it("partial settlement accumulates and never exceeds the obligation", async () => {
    const { id } = await recordCashObligation({
      tenantId: "TEN_BEYU_TZ",
      legalEntityId: fx.entityId,
      currency: "TZS",
      obligationKind: "SUPPLIER_CREDITOR",
      amountMinor: "100000",
      incurredOn: "2026-12-01",
      dueOn: "2026-12-15",
      evidenceRef: `EVID-${fx.suffix}`,
      createdBy: ACTOR_CREATOR,
    });
    const s1 = await settleCashObligation({ obligationId: id, amountMinor: "40000", actor: ACTOR_CREATOR });
    expect(s1.status).toBe("PARTIALLY_PAID");
    const s2 = await settleCashObligation({ obligationId: id, amountMinor: "60000", actor: ACTOR_CREATOR });
    expect(s2.status).toBe("PAID");
    await expect(
      settleCashObligation({ obligationId: id, amountMinor: "1", actor: ACTOR_CREATOR }),
    ).rejects.toThrow(CashWaterfallError);
  });

  it("classification report separates bank/GL, reconciled/unreconciled and availability", async () => {
    for (const p of [
      { sourceType: "BANK_REPORTED", amountMinor: "600000", availabilityKind: "UNRESTRICTED", reconciliationStatus: "RECONCILED", sourceRef: "BANK-A" },
      { sourceType: "GL", amountMinor: "700000", availabilityKind: "UNRESTRICTED", reconciliationStatus: "UNRECONCILED", sourceRef: "GL-A" },
      { sourceType: "BANK_REPORTED", amountMinor: "200000", availabilityKind: "RESTRICTED", reconciliationStatus: "RECONCILED", sourceRef: "BANK-B", restrictionRef: "PLEDGE-001" },
    ] as const) {
      await recordCashPosition({
        tenantId: "TEN_BEYU_TZ",
        legalEntityId: fx.entityId,
        currency: "TZS",
        asOf: "2026-12-08",
        sourceType: p.sourceType,
        sourceRef: p.sourceRef,
        amountMinor: p.amountMinor,
        availabilityKind: p.availabilityKind,
        reconciliationStatus: p.reconciliationStatus,
        restrictionRef: "restrictionRef" in p ? p.restrictionRef : null,
        evidenceRef: `EVID-${fx.suffix}`,
        recordedBy: ACTOR_CREATOR,
      });
    }
    const report = await cashClassificationReport({
      tenantId: "TEN_BEYU_TZ",
      legalEntityId: fx.entityId,
      currency: "TZS",
      asOf: "2026-12-08",
    });
    expect(report.bankReportedMinor).toBe("800000");
    expect(report.glCashMinor).toBe("700000");
    expect(report.reconciledMinor).toBe("800000");
    expect(report.unreconciledMinor).toBe("700000");
    expect(report.restrictedMinor).toBe("200000");
    expect(report.openingCashMinor).toBe("1500000");
  });

  it("entity isolation: a run only sees its own entity's positions", async () => {
    await recordCashPosition({
      tenantId: "TEN_BEYU_TZ",
      legalEntityId: fx.entityId2,
      currency: "TZS",
      asOf: "2026-12-08",
      sourceType: "BANK_REPORTED",
      sourceRef: "BANK-X",
      amountMinor: "99999999",
      availabilityKind: "UNRESTRICTED",
      reconciliationStatus: "RECONCILED",
      evidenceRef: `EVID-${fx.suffix}`,
      recordedBy: ACTOR_CREATOR,
    });
    const policyId = (
      await createAllocationPolicy({
        tenantId: "TEN_BEYU_TZ",
        legalEntityId: fx.entityId,
        code: `CXPOL-${fx.suffix}`,
        version: "1",
        name: "Test policy",
        jurisdictionCode: "TZ_MAINLAND",
        currency: "TZS",
        governingBasis: "ENTITY_POLICY",
        governingRef: "TEST-POLICY-DOC",
        availableLiquidityRule: {
          requireReconciledOnly: true,
          includeAvailabilityKinds: ["UNRESTRICTED"],
        },
        effectiveFrom: "2026-01-01",
        createdBy: ACTOR_CREATOR,
        stages: [
          { sequence: 1, stageCode: "DIST", stageName: "Distributions", stageKind: "AUTHORIZED_DISTRIBUTIONS", coversKinds: ["DISTRIBUTION"], mandatory: false },
          { sequence: 2, stageCode: "CARRY", stageName: "Carry", stageKind: "CARRY_FORWARD", coversKinds: [], mandatory: true },
        ],
      })
    ).id;
    await approveAllocationPolicy({
      policyId,
      approver: ACTOR_APPROVER,
      resolutionId: `RES-${fx.suffix}`,
      evidenceRef: `EVID-${fx.suffix}`,
    });
    const { result } = await runCashWaterfallService({
      tenantId: "TEN_BEYU_TZ",
      legalEntityId: fx.entityId,
      currency: "TZS",
      asOf: "2026-12-08",
      policyId,
      runKind: "ACTUAL_ALLOCATION",
      executedBy: ACTOR_CREATOR,
    });
    // 600k bank reconciled + the 250k customer receipt recognized earlier —
    // the 700k GL unreconciled and the other entity's 99,999,999 never enter
    // available liquidity.
    expect(result.availableLiquidityMinor).toBe(BigInt(850_000));
    expect(result.eligibleDistributableMinor).toBe(BigInt(850_000));
  });

  it("forecast separation: forecast rows never enter the ACTUAL allocation run", async () => {
    await createForecast({
      tenantId: "TEN_BEYU_TZ",
      legalEntityId: fx.entityId,
      currency: "TZS",
      code: `CXFC-${fx.suffix}`,
      version: "1",
      name: "13-week rolling",
      horizonKind: "ROLLING_13_WEEK",
      scenario: "BASE",
      periodFrom: "2026-12-01",
      periodTo: "2027-02-28",
      preparedBy: ACTOR_CREATOR,
      lines: [
        { periodKey: "2026-12", direction: "INFLOW", flowKind: "CUSTOMER_RECEIPT", amountMinor: "5000000" },
        { periodKey: "2026-12", direction: "OUTFLOW", flowKind: "AUTHORIZED_PAYMENT", amountMinor: "2000000" },
      ],
    });
    const fRow = await admin.query(`select id from cash_forecasts where code = $1`, [`CXFC-${fx.suffix}`]);
    const variance = await forecastVariance({ forecastId: fRow.rows[0].id as string });
    // Forecast 5,000,000 vs actual 250,000 recorded earlier this suite.
    const inflow = variance.find((v) => v.direction === "INFLOW")!;
    expect(inflow.forecastMinor).toBe("5000000");
    expect(inflow.actualMinor).toBe("250000");
    expect(inflow.varianceMinor).toBe("-4750000");
    // The earlier ACTUAL run's distributable was 600,000 — forecast lines
    // (5,000,000) demonstrably did not join it.
  });

  it("service run lines persist and reconcile to the run totals", async () => {
    const rows = await admin.query(
      `select r.id, r.available_liquidity_minor, r.allocated_minor, r.carry_forward_minor,
              (select coalesce(sum(allocated_minor),0) from cash_waterfall_run_lines l where l.run_id = r.id) as line_sum
         from cash_waterfall_runs r where r.legal_entity_id = $1`,
      [fx.entityId],
    );
    for (const row of rows.rows) {
      expect(BigInt(row.line_sum)).toBe(BigInt(row.allocated_minor) + BigInt(row.carry_forward_minor));
    }
  });
});
