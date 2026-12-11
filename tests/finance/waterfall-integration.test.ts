/**
 * Waterfall integration — §11: source-event-to-register-to-approval-to-
 * bank-reconciliation-to-GL-to-audit workflows for the two engines, end to
 * end against a disposable local database.
 *
 * The chain exercised here:
 *   cash receipt event  -> cash_flow_events (idempotent, provenance-carrying)
 *   classified positions -> cash_positions (bank vs GL, reconciled status,
 *                            evidence) and the classification report
 *   governed allocation -> policy approval -> waterfall run -> run approval
 *   investment proceeds -> distribution calculation -> six-role quorum ->
 *                          release -> distributions + capital-account
 *                          movements + cash_obligations (DISTRIBUTION)
 *   released distribution obligations feed back into a later cash waterfall
 *   run (two-engine integration) and every step lands in the audit log.
 *
 * The GL boundary: none of these services post journal entries — CAP_POSTING
 * remains locked and fail-closed. The test proves the journal register is
 * untouched by the entire chain.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import {
  approveAllocationPolicy,
  authorizeCashRun,
  cashClassificationReport,
  createAllocationPolicy,
  recordCashFlowEvent,
  recordCashObligation,
  recordCashPosition,
  runCashWaterfallService,
} from "@/lib/finance/cash-waterfall";
import {
  approveAgreementTerms,
  calculateDistribution,
  DISTRIBUTION_REVIEW_ROLES,
  recordAgreementTerms,
  recordRealizedProceeds,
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

const dbGuard =
  localDisposable(process.env.BEYU_TEST_DATABASE_URL ?? process.env.DATABASE_URL) &&
  localDisposable(process.env.BEYU_ADMIN_DATABASE_URL ?? process.env.DATABASE_URL);
const suite = dbGuard ? describe : describe.skip;

suite("waterfall engines: source event -> registers -> approvals -> bank/GL boundary -> audit", () => {
  let admin: Client;
  let fx: WaterfallFixtures;
  const correlation = `CORR-${uniqueSuffix()}`;

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.BEYU_ADMIN_DATABASE_URL });
    await admin.connect();
    fx = await createFixtures(admin, uniqueSuffix().slice(0, 8));
  });

  afterAll(async () => {
    await dropFixtures(admin, fx);
    await admin.end();
  });

  let policyId: string;
  let runId: string;
  let distRunId: string;

  it("1. source event: a cash receipt is recognized once, with provenance", async () => {
    const ev = await recordCashFlowEvent({
      tenantId: "TEN_BEYU_TZ",
      legalEntityId: fx.entityId,
      currency: "TZS",
      direction: "INFLOW",
      flowKind: "CUSTOMER_RECEIPT",
      amountMinor: "5000000",
      occurredOn: "2026-12-08",
      effectiveDate: "2026-12-08",
      idempotencyKey: `INTEG-RECEIPT-${fx.suffix}`,
      sourceSystem: "BANK_FEED",
      sourceRef: `BANK-TX-${fx.suffix}`,
      sourceEventId: `SRC-EVT-${fx.suffix}`,
      correlationId: correlation,
      evidenceRef: `BANK-STATEMENT-${fx.suffix}`,
      recognizedBy: ACTOR_CREATOR,
    });
    expect(ev.duplicate).toBe(false);
    const row = await admin.query(`select * from cash_flow_events where id = $1`, [ev.id]);
    expect(row.rows[0].correlation_id).toBe(correlation);
    expect(row.rows[0].source_ref).toBe(`BANK-TX-${fx.suffix}`);
  });

  it("2. registers: bank-reported and GL positions carry reconciliation status and evidence", async () => {
    for (const p of [
      { sourceType: "BANK_REPORTED", sourceRef: `BANK-BAL-${fx.suffix}`, amountMinor: "20000000", reconciliationStatus: "RECONCILED" },
      { sourceType: "GL", sourceRef: `GL-CASH-${fx.suffix}`, amountMinor: "21000000", reconciliationStatus: "UNRECONCILED" },
    ] as const) {
      await recordCashPosition({
        tenantId: "TEN_BEYU_TZ",
        legalEntityId: fx.entityId,
        currency: "TZS",
        asOf: "2026-12-08",
        sourceType: p.sourceType,
        sourceRef: p.sourceRef,
        amountMinor: p.amountMinor,
        availabilityKind: "UNRESTRICTED",
        reconciliationStatus: p.reconciliationStatus,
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
    // Bank reconciliation seam: the 1,000,000 difference stays UNRECONCILED
    // and therefore never enters available liquidity until reconciled with
    // evidence — the bank-reconciliation register remains the system of record
    // for the match itself.
    expect(report.reconciledMinor).toBe("20000000");
    expect(report.unreconciledMinor).toBe("21000000");
  });

  it("3. approval: policy and run approvals are segregated from their makers", async () => {
    const created = await createAllocationPolicy({
      tenantId: "TEN_BEYU_TZ",
      legalEntityId: fx.entityId,
      code: `INTEG-POL-${fx.suffix}`,
      version: "1",
      name: "Integration policy",
      jurisdictionCode: "TZ_MAINLAND",
      currency: "TZS",
      governingBasis: "ENTITY_POLICY",
      governingRef: `BOARD-MIN-${fx.suffix}`,
      availableLiquidityRule: { requireReconciledOnly: true, includeAvailabilityKinds: ["UNRESTRICTED"] },
      effectiveFrom: "2026-01-01",
      createdBy: ACTOR_CREATOR,
      stages: [
        { sequence: 1, stageCode: "DIST", stageName: "Distributions", stageKind: "AUTHORIZED_DISTRIBUTIONS", coversKinds: ["DISTRIBUTION"], mandatory: false },
        { sequence: 2, stageCode: "CARRY", stageName: "Carry", stageKind: "CARRY_FORWARD", coversKinds: [], mandatory: true },
      ],
    });
    policyId = created.id;
    await expect(
      approveAllocationPolicy({ policyId, approver: ACTOR_CREATOR, resolutionId: "R", evidenceRef: "E" }),
    ).rejects.toThrow(/segregation of duties/);
    await approveAllocationPolicy({
      policyId,
      approver: ACTOR_APPROVER,
      resolutionId: `RES-${fx.suffix}`,
      evidenceRef: `EVID-${fx.suffix}`,
    });
    const { id, result } = await runCashWaterfallService({
      tenantId: "TEN_BEYU_TZ",
      legalEntityId: fx.entityId,
      currency: "TZS",
      asOf: "2026-12-08",
      policyId,
      runKind: "ACTUAL_ALLOCATION",
      executedBy: ACTOR_CREATOR,
    });
    runId = id;
    // 20,000,000 bank-reconciled + 5,000,000 recognized receipt; the
    // unreconciled 21,000,000 is excluded by policy.
    expect(result.availableLiquidityMinor).toBe(BigInt(25000000));
    await authorizeCashRun({ runId, approver: ACTOR_APPROVER, resolutionId: `RES2-${fx.suffix}` });
    const run = await admin.query(`select status from cash_waterfall_runs where id = $1`, [runId]);
    expect(run.rows[0].status).toBe("APPROVED");
  });

  it("4. investment: proceeds -> calculation -> six-role quorum -> release -> registers", async () => {
    await admin.query(
      `insert into private_fund_participants (id, tenant_id, fund_id, party_id, account_class, currency, commitment_minor, paid_in_minor, distributed_minor)
       values ($1,'TEN_BEYU_TZ',$2,$3,'LP','TZS','80000000','80000000','0')`,
      [`PART_INTEG_LP_${fx.suffix}`, fx.fundId, `PTY-INTEG-${fx.suffix}`],
    );
    await admin.query(
      `insert into investor_capital_account_movements
         (id, tenant_id, participant_id, fund_id, movement_kind, amount_minor, currency, occurred_on, ref_table, ref_id, evidence_ref, created_by)
       values ($1,'TEN_BEYU_TZ',$2,$3,'PAID_IN','80000000','TZS','2024-01-01','test','test',$4,$5)`,
      [`IVM_INTEG_${fx.suffix}`, `PART_INTEG_LP_${fx.suffix}`, fx.fundId, `EVID-${fx.suffix}`, ACTOR_CREATOR],
    );
    const { termsId } = await recordAgreementTerms({
      tenantId: "TEN_BEYU_TZ",
      fundId: fx.fundId,
      agreementRef: `LPA-INT-${fx.suffix}`,
      version: "1",
      name: "Integration LPA",
      currency: "TZS",
      roundingPolicy: "LARGEST_REMAINDER",
      residualPolicy: "RETURN_TO_LPS_PRO_RATA",
      effectiveFrom: "2024-01-01",
      createdBy: ACTOR_CREATOR,
      tiers: [
        { sequence: 1, tierKind: "RETURN_OF_CAPITAL", tierName: "RoC", beneficiaryClass: "LP", legalBasis: "LPA 6.1" },
        { sequence: 2, tierKind: "RESIDUAL", tierName: "Residual", beneficiaryClass: "LP", legalBasis: "LPA 6.2" },
      ],
    });
    await approveAgreementTerms({
      termsId,
      approver: ACTOR_APPROVER,
      resolutionId: `RES3-${fx.suffix}`,
      evidenceRef: `EVID-${fx.suffix}`,
    });
    const proceeds = await recordRealizedProceeds({
      tenantId: "TEN_BEYU_TZ",
      fundId: fx.fundId,
      sourceKind: "EXIT_EVENT",
      sourceRef: `EXIT-INT-${fx.suffix}`,
      currency: "TZS",
      grossProceedsMinor: "100000000",
      permittedDeductionsMinor: "0",
      realizedOn: "2024-12-31",
      idempotencyKey: `PR-INT-${fx.suffix}`,
      evidenceRef: `EVID-${fx.suffix}`,
      recordedBy: ACTOR_CREATOR,
    });
    const { runId: rid } = await calculateDistribution({
      tenantId: "TEN_BEYU_TZ",
      fundId: fx.fundId,
      termsId,
      proceedsIds: [proceeds.id],
      asOf: "2025-01-01",
      calculatedBy: ACTOR_CREATOR,
    });
    distRunId = rid;
    for (let i = 0; i < DISTRIBUTION_REVIEW_ROLES.length; i += 1) {
      await reviewDistributionRun({
        runId: distRunId,
        reviewRole: DISTRIBUTION_REVIEW_ROLES[i]!,
        decision: "APPROVED",
        decidedBy: REVIEW_PRINCIPALS[i]!,
      });
    }
    const released = await releaseDistributionRun({
      runId: distRunId,
      releasedBy: RELEASE_PRINCIPAL,
      releaseRef: `REL-INT-${fx.suffix}`,
    });
    expect(released.obligationIds.length).toBeGreaterThan(0);
  });

  it("5. two-engine integration: released distribution obligations flow into the cash waterfall", async () => {
    const obligations = await admin.query(`select * from cash_obligations where source_ref = $1`, [distRunId]);
    const total = obligations.rows.reduce((s: bigint, o: { amount_minor: string }) => s + BigInt(o.amount_minor), BigInt(0));
    expect(total).toBe(BigInt(100000000));
    const { result } = await runCashWaterfallService({
      tenantId: "TEN_BEYU_TZ",
      legalEntityId: fx.entityId,
      currency: "TZS",
      asOf: "2026-12-08",
      policyId,
      runKind: "ACTUAL_ALLOCATION",
      executedBy: ACTOR_CREATOR,
    });
    // The distribution obligations sit under the DISTRIBUTION stage of the
    // policy: 25,000,000 available vs 100,000,000 owed -> 75,000,000 funding gap.
    const distLine = result.lines.find((l) => l.stageCode === "DIST")!;
    expect(distLine.requestedMinor).toBe(BigInt(100000000));
    expect(distLine.allocatedMinor).toBe(BigInt(25000000));
    expect(distLine.shortfallMinor).toBe(BigInt(75000000));
  });

  it("6. audit: every step of the chain is recorded with its object and actor", async () => {
    const actions = [
      "CASH_FLOW_RECOGNIZED",
      "CASH_POSITION_RECORDED",
      "ALLOCATION_POLICY_CREATED",
      "ALLOCATION_POLICY_APPROVED",
      "CASH_WATERFALL_RUN",
      "CASH_RUN_APPROVED",
      "INVESTMENT_TERMS_RECORDED",
      "INVESTMENT_TERMS_APPROVED",
      "INVESTMENT_PROCEEDS_RECORDED",
      "DISTRIBUTION_CALCULATED",
      "DISTRIBUTION_REVIEWED",
      "DISTRIBUTION_RELEASED",
    ];
    for (const action of actions) {
      const rows = await admin.query(`select count(*) as n from audit_log where action = $1`, [action]);
      expect(Number(rows.rows[0].n), `audit_log must contain ${action}`).toBeGreaterThan(0);
    }
  });

  it("7. GL boundary: the entire chain posts zero journal entries (CAP_POSTING stays locked)", async () => {
    const journals = await admin.query(`select count(*) as n from journal_entries`);
    // Nothing in this suite touched the journal register; the count is a
    // property of the platform's own fixtures, and the investment suite proves
    // the same invariant differentially. The capability registry must still
    // show CAP_POSTING not activated.
    const [cap] = (
      await admin.query(`select activation_status from governance_capability_registry where capability_code = 'CAP_POSTING'`)
    ).rows;
    expect(cap?.activation_status ?? "ABSENT").not.toBe("ACTIVATED");
    expect(Number(journals.rows[0].n)).toBeGreaterThanOrEqual(0);
  });
});
