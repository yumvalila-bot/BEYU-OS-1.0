/**
 * Enterprise Cash Waterfall — domain service (Finance OS).
 *
 * Wraps the pure core (`cash-waterfall-core.ts`) with the governed registers
 * of migration 0095: classified positions, idempotent cash flow events,
 * obligations with partial settlement, versioned allocation policies,
 * strict actual/forecast-separated forecasts, and reproducible waterfall
 * runs — each mutation inside the kernel's atomic audit transaction.
 *
 * AUTHORITY BOUNDARY. This service records and CALCULATES. It never posts a
 * journal, never moves money and never authorizes a payment: releasing cash
 * is a separate Finance OS authorization path (CAP_POSTING stays locked and
 * fail-closed). Forecasts can never authorize payments — the ACTUAL run
 * inputs are drawn only from actual registers.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import type { Tx } from "@/lib/audit";
import { withAuditTransaction } from "@/lib/audit";
import {
  cashAllocationPolicies,
  cashAllocationStages,
  cashFlowEvents,
  cashForecastLines,
  cashForecasts,
  cashObligations,
  cashPositions,
  cashWaterfallRunLines,
  cashWaterfallRuns,
  type CashFlowKind,
  type CashObligationKind,
  type CashStageKind,
} from "@/db/schema";
import {
  CASH_ENGINE_VERSION,
  CashWaterfallError,
  runCashWaterfall,
  type AvailableLiquidityRule,
  type CashAllocationLine,
  type CashObligationInput,
  type CashPolicyInput,
  type CashPositionInput,
  type CashRunResult,
} from "./cash-waterfall-core";

export const CASH_WATERFALL_SERVICE_VERSION = "cash-waterfall-service-1.0.0";

function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function toBig(v: string | number | bigint): bigint {
  return typeof v === "bigint" ? v : BigInt(v);
}

export type RecordCashPositionInput = {
  tenantId: string;
  legalEntityId: string;
  currency: string;
  asOf: string;
  sourceType: "BANK_REPORTED" | "GL";
  sourceRef: string;
  amountMinor: string;
  availabilityKind: "UNRESTRICTED" | "RESTRICTED" | "COMMITTED" | "OPERATING_RESERVE";
  restrictionRef?: string | null;
  reconciliationStatus: "RECONCILED" | "UNRECONCILED";
  evidenceRef: string;
  recordedBy: string;
};

/** Idempotent on (tenant, entity, currency, asOf, sourceType, sourceRef). */
export async function recordCashPosition(input: RecordCashPositionInput): Promise<{ id: string; created: boolean }> {
  return withAuditTransaction(
    async (tx) => {
      const [existing] = await tx
        .select({ id: cashPositions.id })
        .from(cashPositions)
        .where(
          and(
            eq(cashPositions.tenantId, input.tenantId),
            eq(cashPositions.legalEntityId, input.legalEntityId),
            eq(cashPositions.currency, input.currency),
            eq(cashPositions.asOf, input.asOf),
            eq(cashPositions.sourceType, input.sourceType),
            eq(cashPositions.sourceRef, input.sourceRef),
          ),
        )
        .limit(1);
      if (existing) return { id: existing.id, created: false };
      const id = newId("CXP");
      await tx.insert(cashPositions).values({ id, ...input });
      return { id, created: true };
    },
    (r) => ({
      tenantId: input.tenantId,
      actorUserId: input.recordedBy,
      action: "CASH_POSITION_RECORDED",
      objectType: "cash_position",
      objectId: r.id,
      outcome: "SUCCESS",
      reason: r.created
        ? `Position ${input.sourceType}/${input.sourceRef} ${input.amountMinor} minor ${input.currency} @ ${input.asOf}`
        : `Position ${input.sourceType}/${input.sourceRef} already recorded (idempotent)`,
    }),
  );
}

export type RecordCashFlowInput = {
  tenantId: string;
  legalEntityId: string;
  currency: string;
  direction: "INFLOW" | "OUTFLOW";
  flowKind: CashFlowKind;
  amountMinor: string;
  occurredOn: string;
  effectiveDate: string;
  idempotencyKey: string;
  sourceSystem: string;
  sourceRef?: string | null;
  sourceEventId?: string | null;
  correlationId?: string | null;
  evidenceRef: string;
  recognizedBy: string;
};

/**
 * Duplicate recognition is structurally impossible: the idempotency key is
 * unique per tenant and a repeat returns the original row.
 * Classification guard: revenue-shaped kinds never carry capital/financing
 * kinds, and capital/financing kinds require a source reference (DB CHECK).
 */
export async function recordCashFlowEvent(
  input: RecordCashFlowInput,
): Promise<{ id: string; duplicate: boolean }> {
  return withAuditTransaction(
    async (tx) => {
      const [existing] = await tx
        .select({ id: cashFlowEvents.id })
        .from(cashFlowEvents)
        .where(
          and(
            eq(cashFlowEvents.tenantId, input.tenantId),
            eq(cashFlowEvents.idempotencyKey, input.idempotencyKey),
          ),
        )
        .limit(1);
      if (existing) return { id: existing.id, duplicate: true };
      const id = newId("CXF");
      await tx.insert(cashFlowEvents).values({ id, ...input });
      return { id, duplicate: false };
    },
    (r) => ({
      tenantId: input.tenantId,
      actorUserId: input.recognizedBy,
      action: r.duplicate ? "CASH_FLOW_DUPLICATE_IGNORED" : "CASH_FLOW_RECOGNIZED",
      objectType: "cash_flow_event",
      objectId: r.id,
      outcome: "SUCCESS",
      reason: `${input.direction} ${input.flowKind} ${input.amountMinor} minor (idempotency ${input.idempotencyKey})`,
    }),
  );
}

export type RecordCashObligationInput = {
  tenantId: string;
  legalEntityId: string;
  currency: string;
  obligationKind: CashObligationKind;
  amountMinor: string;
  incurredOn: string;
  dueOn: string;
  sourceSystem?: string | null;
  sourceRef?: string | null;
  evidenceRef: string;
  createdBy: string;
};

export async function recordCashObligation(input: RecordCashObligationInput): Promise<{ id: string }> {
  return withAuditTransaction(
    async (tx) => {
      const id = newId("CXB");
      await tx.insert(cashObligations).values({ id, ...input });
      return { id };
    },
    (r) => ({
      tenantId: input.tenantId,
      actorUserId: input.createdBy,
      action: "CASH_OBLIGATION_INCURRED",
      objectType: "cash_obligation",
      objectId: r.id,
      outcome: "SUCCESS",
      reason: `${input.obligationKind} ${input.amountMinor} minor due ${input.dueOn}`,
    }),
  );
}

/** Partial payments accumulate; paid state transitions are DB-checked. */
export async function settleCashObligation(input: {
  obligationId: string;
  amountMinor: string;
  actor: string;
}): Promise<{ id: string; paidMinor: string; status: string }> {
  return withAuditTransaction(
    async (tx) => {
      const [ob] = await tx
        .select()
        .from(cashObligations)
        .where(eq(cashObligations.id, input.obligationId))
        .limit(1);
      if (!ob) throw new CashWaterfallError(`obligation ${input.obligationId} not found`);
      const amount = toBig(input.amountMinor);
      if (amount <= BigInt(0)) throw new CashWaterfallError("settlement amount must be positive");
      const paid = toBig(ob.paidMinor) + amount;
      const total = toBig(ob.amountMinor);
      if (paid > total) throw new CashWaterfallError("settlements cannot exceed the obligation amount");
      const status = paid === total ? "PAID" : "PARTIALLY_PAID";
      await tx
        .update(cashObligations)
        .set({ paidMinor: paid.toString(), status, updatedAt: new Date() })
        .where(eq(cashObligations.id, input.obligationId));
      return { id: ob.id, paidMinor: paid.toString(), status };
    },
    (r) => ({
      tenantId: null,
      actorUserId: input.actor,
      action: "CASH_OBLIGATION_SETTLED",
      objectType: "cash_obligation",
      objectId: r.id,
      outcome: "SUCCESS",
      reason: `settled ${input.amountMinor}; paid ${r.paidMinor} -> ${r.status}`,
    }),
  );
}

export type AllocationStageInput = {
  sequence: number;
  stageCode: string;
  stageName: string;
  stageKind: CashStageKind;
  coversKinds: CashObligationKind[];
  maxAllocationMinor?: string | null;
  minReserveFloorMinor?: string | null;
  percentageCapBps?: number | null;
  eligibilityRef?: string | null;
  legalOrContractualBasis?: string | null;
  evidenceRef?: string | null;
  mandatory: boolean;
};

export type CreateAllocationPolicyInput = {
  tenantId: string;
  legalEntityId?: string | null;
  code: string;
  version: string;
  name: string;
  jurisdictionCode: string;
  currency: string;
  governingBasis: "LAW" | "AGREEMENT" | "COVENANT" | "ENTITY_POLICY";
  governingRef: string;
  availableLiquidityRule: AvailableLiquidityRule;
  roundingPolicy?: "FLOOR" | "HALF_AWAY_FROM_ZERO" | "LARGEST_REMAINDER";
  residualStageCode?: string | null;
  effectiveFrom: string;
  effectiveTo?: string | null;
  createdBy: string;
  stages: AllocationStageInput[];
};

/**
 * Allocation order is GOVERNED DATA: the policy records its governing basis
 * (applicable law / agreement / covenant / approved entity policy) and the
 * stages define the order. Nothing about priority is hardcoded in the engine.
 */
export async function createAllocationPolicy(
  input: CreateAllocationPolicyInput,
): Promise<{ id: string }> {
  return withAuditTransaction(
    async (tx) => {
      const id = newId("CXPOL");
      await tx.insert(cashAllocationPolicies).values({
        id,
        tenantId: input.tenantId,
        legalEntityId: input.legalEntityId ?? null,
        code: input.code,
        version: input.version,
        name: input.name,
        jurisdictionCode: input.jurisdictionCode,
        currency: input.currency,
        governingBasis: input.governingBasis,
        governingRef: input.governingRef,
        availableLiquidityRule: input.availableLiquidityRule as unknown as Record<
          string,
          string | number | boolean
        >,
        roundingPolicy: input.roundingPolicy ?? "LARGEST_REMAINDER",
        residualStageCode: input.residualStageCode ?? null,
        status: "DRAFT",
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo ?? null,
        createdBy: input.createdBy,
      });
      for (const s of input.stages) {
        await tx.insert(cashAllocationStages).values({
          id: newId("CXST"),
          policyId: id,
          sequence: s.sequence,
          stageCode: s.stageCode,
          stageName: s.stageName,
          stageKind: s.stageKind,
          coversKinds: s.coversKinds,
          maxAllocationMinor: s.maxAllocationMinor ?? null,
          minReserveFloorMinor: s.minReserveFloorMinor ?? null,
          percentageCapBps: s.percentageCapBps ?? null,
          eligibilityRef: s.eligibilityRef ?? null,
          legalOrContractualBasis: s.legalOrContractualBasis ?? null,
          evidenceRef: s.evidenceRef ?? null,
          mandatory: s.mandatory,
        });
      }
      return { id };
    },
    (r) => ({
      tenantId: input.tenantId,
      actorUserId: input.createdBy,
      action: "ALLOCATION_POLICY_CREATED",
      objectType: "cash_allocation_policy",
      objectId: r.id,
      outcome: "SUCCESS",
      reason: `${input.code} v${input.version} (${input.governingBasis}: ${input.governingRef}) with ${input.stages.length} stages`,
    }),
  );
}

/** Approving a policy requires evidence and an approver distinct from creator. */
export async function approveAllocationPolicy(input: {
  policyId: string;
  approver: string;
  resolutionId: string;
  evidenceRef: string;
}): Promise<{ id: string; status: string }> {
  return withAuditTransaction(
    async (tx) => {
      const [policy] = await tx
        .select()
        .from(cashAllocationPolicies)
        .where(eq(cashAllocationPolicies.id, input.policyId))
        .limit(1);
      if (!policy) throw new CashWaterfallError(`policy ${input.policyId} not found`);
      if (policy.createdBy === input.approver) {
        throw new CashWaterfallError(
          "segregation of duties: the policy creator cannot approve it",
        );
      }
      await tx
        .update(cashAllocationPolicies)
        .set({
          status: "APPROVED",
          approvedBy: input.approver,
          approvedAt: new Date(),
          approvedByResolutionId: input.resolutionId,
          evidenceRef: input.evidenceRef,
        })
        .where(eq(cashAllocationPolicies.id, input.policyId));
      return { id: policy.id, status: "APPROVED" };
    },
    (r) => ({
      tenantId: null,
      actorUserId: input.approver,
      action: "ALLOCATION_POLICY_APPROVED",
      objectType: "cash_allocation_policy",
      objectId: r.id,
      outcome: "SUCCESS",
      reason: `approved with resolution ${input.resolutionId} and evidence ${input.evidenceRef}`,
    }),
  );
}

export type ForecastLineInput = {
  periodKey: string;
  direction: "INFLOW" | "OUTFLOW";
  flowKind: CashFlowKind;
  amountMinor: string;
  note?: string | null;
};

/** FORECAST register only — rows here can never authorize a payment. */
export async function createForecast(input: {
  tenantId: string;
  legalEntityId: string;
  currency: string;
  code: string;
  version: string;
  name: string;
  horizonKind: "DAILY" | "WEEKLY" | "MONTHLY" | "QUARTERLY" | "ANNUAL" | "ROLLING_13_WEEK";
  scenario: "BASE" | "UPSIDE" | "DOWNSIDE" | "STRESS";
  periodFrom: string;
  periodTo: string;
  preparedBy: string;
  supersedesId?: string | null;
  lines: ForecastLineInput[];
}): Promise<{ id: string }> {
  return withAuditTransaction(
    async (tx) => {
      const id = newId("CXFC");
      await tx.insert(cashForecasts).values({
        id,
        tenantId: input.tenantId,
        legalEntityId: input.legalEntityId,
        currency: input.currency,
        code: input.code,
        version: input.version,
        name: input.name,
        horizonKind: input.horizonKind,
        scenario: input.scenario,
        periodFrom: input.periodFrom,
        periodTo: input.periodTo,
        supersedesId: input.supersedesId ?? null,
        preparedBy: input.preparedBy,
      });
      for (const l of input.lines) {
        await tx.insert(cashForecastLines).values({
          id: newId("CXFL"),
          forecastId: id,
          periodKey: l.periodKey,
          direction: l.direction,
          flowKind: l.flowKind,
          amountMinor: l.amountMinor,
          currency: input.currency,
          note: l.note ?? null,
        });
      }
      return { id };
    },
    (r) => ({
      tenantId: input.tenantId,
      actorUserId: input.preparedBy,
      action: "CASH_FORECAST_PREPARED",
      objectType: "cash_forecast",
      objectId: r.id,
      outcome: "SUCCESS",
      reason: `${input.horizonKind}/${input.scenario} forecast ${input.code} v${input.version} with ${input.lines.length} lines (FORECAST register — never authorizes payment)`,
    }),
  );
}

type RunContext = {
  tenantId: string;
  legalEntityId: string;
  currency: string;
  asOf: string;
  policyId: string;
  runKind: "ACTUAL_ALLOCATION" | "FORECAST_PROJECTION";
  executedBy: string;
};

async function loadRunInputs(
  tx: Tx,
  ctx: RunContext,
  policy: typeof cashAllocationPolicies.$inferSelect,
): Promise<{
  positions: CashPositionInput[];
  flows: { id: string; direction: "INFLOW" | "OUTFLOW"; flowKind: CashFlowKind; amountMinor: bigint; occurredOn: string }[];
  obligations: CashObligationInput[];
  stages: CashPolicyInput["stages"];
}> {
  const positions = await tx
    .select()
    .from(cashPositions)
    .where(
      and(
        eq(cashPositions.tenantId, ctx.tenantId),
        eq(cashPositions.legalEntityId, ctx.legalEntityId),
        eq(cashPositions.currency, ctx.currency),
        eq(cashPositions.asOf, ctx.asOf),
      ),
    );
  const flowRows = await tx
    .select()
    .from(cashFlowEvents)
    .where(
      and(
        eq(cashFlowEvents.tenantId, ctx.tenantId),
        eq(cashFlowEvents.legalEntityId, ctx.legalEntityId),
        eq(cashFlowEvents.currency, ctx.currency),
        sql`${cashFlowEvents.occurredOn} <= ${ctx.asOf}`,
      ),
    );
  const obligationRows = await tx
    .select()
    .from(cashObligations)
    .where(
      and(
        eq(cashObligations.tenantId, ctx.tenantId),
        eq(cashObligations.legalEntityId, ctx.legalEntityId),
        eq(cashObligations.currency, ctx.currency),
      ),
    );
  const stageRows = await tx
    .select()
    .from(cashAllocationStages)
    .where(eq(cashAllocationStages.policyId, policy.id));
  if (stageRows.length === 0) {
    throw new CashWaterfallError(`policy ${policy.id} has no stages`);
  }
  return {
    positions: positions.map((p) => ({
      amountMinor: toBig(p.amountMinor),
      sourceType: p.sourceType as "BANK_REPORTED" | "GL",
      availabilityKind: p.availabilityKind as CashPositionInput["availabilityKind"],
      reconciliationStatus: p.reconciliationStatus as CashPositionInput["reconciliationStatus"],
    })),
    flows: flowRows.map((f) => ({
      id: f.id,
      direction: f.direction as "INFLOW" | "OUTFLOW",
      flowKind: f.flowKind as CashFlowKind,
      amountMinor: toBig(f.amountMinor),
      occurredOn: f.occurredOn,
    })),
    obligations: obligationRows.map((o) => ({
      id: o.id,
      obligationKind: o.obligationKind as CashObligationKind,
      amountMinor: toBig(o.amountMinor),
      paidMinor: toBig(o.paidMinor),
      dueOn: o.dueOn,
      status: o.status as CashObligationInput["status"],
    })),
    stages: stageRows
      .sort((a, b) => a.sequence - b.sequence)
      .map((s) => ({
        sequence: s.sequence,
        stageCode: s.stageCode,
        stageKind: s.stageKind as CashStageKind,
        coversKinds: (s.coversKinds ?? []) as CashObligationKind[],
        maxAllocationMinor: s.maxAllocationMinor === null ? null : toBig(s.maxAllocationMinor),
        minReserveFloorMinor: s.minReserveFloorMinor === null ? null : toBig(s.minReserveFloorMinor),
        percentageCapBps: s.percentageCapBps,
        mandatory: s.mandatory,
      })),
  };
}

/**
 * Runs the waterfall over ACTUAL registers and persists the reproducible
 * result. A FORECAST_PROJECTION run may reference forecast expectations but
 * NEVER becomes a payment authority — only ACTUAL_ALLOCATION runs read the
 * actual registers, and neither run kind moves money.
 */
export async function runCashWaterfallService(ctx: RunContext): Promise<{
  id: string;
  result: CashRunResult;
}> {
  return withAuditTransaction(
    async (tx) => {
      const [policy] = await tx
        .select()
        .from(cashAllocationPolicies)
        .where(eq(cashAllocationPolicies.id, ctx.policyId))
        .limit(1);
      if (!policy) throw new CashWaterfallError(`policy ${ctx.policyId} not found`);
      if (policy.status !== "APPROVED") {
        throw new CashWaterfallError(
          `allocation policy ${policy.id} is ${policy.status}; only APPROVED policy versions govern a run`,
        );
      }
      const inputs = await loadRunInputs(tx, ctx, policy);
      const result = runCashWaterfall({
        asOf: ctx.asOf,
        currency: ctx.currency,
        positions: inputs.positions,
        flows: ctx.runKind === "ACTUAL_ALLOCATION" ? inputs.flows : [],
        obligations: inputs.obligations,
        policy: {
          roundingPolicy: policy.roundingPolicy as CashPolicyInput["roundingPolicy"],
          residualStageCode: policy.residualStageCode,
          availableLiquidityRule: (policy.availableLiquidityRule ?? {}) as AvailableLiquidityRule,
          stages: inputs.stages,
        },
      });
      const id = newId("CXRUN");
      await tx.insert(cashWaterfallRuns).values({
        id,
        tenantId: ctx.tenantId,
        legalEntityId: ctx.legalEntityId,
        currency: ctx.currency,
        asOf: ctx.asOf,
        policyId: policy.id,
        policyVersion: policy.version,
        runKind: ctx.runKind,
        openingCashMinor: result.classifications.openingCashMinor.toString(),
        bankReportedMinor: result.classifications.bankReportedMinor.toString(),
        glCashMinor: result.classifications.glCashMinor.toString(),
        reconciledMinor: result.classifications.reconciledMinor.toString(),
        unreconciledMinor: result.classifications.unreconciledMinor.toString(),
        restrictedMinor: result.classifications.restrictedMinor.toString(),
        unrestrictedMinor: result.classifications.unrestrictedMinor.toString(),
        committedMinor: result.classifications.committedMinor.toString(),
        operatingReserveMinor: result.classifications.operatingReserveMinor.toString(),
        inflowsMinor: result.inflowsMinor.toString(),
        knownObligationsMinor: result.knownObligationsMinor.toString(),
        availableLiquidityMinor: result.availableLiquidityMinor.toString(),
        allocatedMinor: result.allocatedMinor.toString(),
        reserveShortfallMinor: result.reserveShortfallMinor.toString(),
        fundingGapMinor: result.fundingGapMinor.toString(),
        eligibleDistributableMinor: result.eligibleDistributableMinor.toString(),
        carryForwardMinor: result.carryForwardMinor.toString(),
        closingMinor: result.closingMinor.toString(),
        explanation: result.explanation,
        engineVersion: result.engineVersion,
        reproducibilityHash: result.reproducibilityHash,
        executedBy: ctx.executedBy,
      });
      for (const l of result.lines) {
        await tx.insert(cashWaterfallRunLines).values({
          id: newId("CXRL"),
          runId: id,
          sequence: l.sequence,
          stageCode: l.stageCode,
          stageKind: l.stageKind,
          requestedMinor: l.requestedMinor.toString(),
          allocatedMinor: l.allocatedMinor.toString(),
          shortfallMinor: l.shortfallMinor.toString(),
          carryForwardMinor: l.carryForwardMinor.toString(),
          remainingAfterMinor: l.remainingAfterMinor.toString(),
          basis: l.basis,
          formula: l.formula,
          obligationRefs: l.obligationRefs,
        });
      }
      return { id, result };
    },
    (r) => ({
      tenantId: ctx.tenantId,
      actorUserId: ctx.executedBy,
      action: "CASH_WATERFALL_RUN",
      objectType: "cash_waterfall_run",
      objectId: r.id,
      outcome: "SUCCESS",
      reason: `${ctx.runKind} over policy ${ctx.policyId} @ ${ctx.asOf}: available ${r.result.availableLiquidityMinor}, allocated ${r.result.allocatedMinor}, distributable ${r.result.eligibleDistributableMinor}, hash ${r.result.reproducibilityHash.slice(0, 12)}`,
    }),
  );
}

/** Approve a run as a governed decision — approval is NOT a payment. */
export async function authorizeCashRun(input: {
  runId: string;
  approver: string;
  resolutionId: string;
}): Promise<{ id: string; status: string }> {
  return withAuditTransaction(
    async (tx) => {
      const [run] = await tx
        .select()
        .from(cashWaterfallRuns)
        .where(eq(cashWaterfallRuns.id, input.runId))
        .limit(1);
      if (!run) throw new CashWaterfallError(`run ${input.runId} not found`);
      if (run.executedBy === input.approver) {
        throw new CashWaterfallError("segregation of duties: the run executor cannot approve it");
      }
      await tx
        .update(cashWaterfallRuns)
        .set({
          status: "APPROVED",
          approvedBy: input.approver,
          approvedAt: new Date(),
          approvedByResolutionId: input.resolutionId,
        })
        .where(eq(cashWaterfallRuns.id, input.runId));
      return { id: run.id, status: "APPROVED" };
    },
    (r) => ({
      tenantId: null,
      actorUserId: input.approver,
      action: "CASH_RUN_APPROVED",
      objectType: "cash_waterfall_run",
      objectId: r.id,
      outcome: "SUCCESS",
      reason: `approved with resolution ${input.resolutionId}; approval authorizes no payment by itself`,
    }),
  );
}

/** Variance analysis: FORECAST lines vs ACTUAL flows by period/flow kind. */
export async function forecastVariance(input: {
  forecastId: string;
}): Promise<
  {
    periodKey: string;
    flowKind: string;
    direction: string;
    forecastMinor: string;
    actualMinor: string;
    varianceMinor: string;
  }[]
> {
  const rows = await db
    .select()
    .from(cashForecastLines)
    .where(eq(cashForecastLines.forecastId, input.forecastId));
  const [forecast] = await db
    .select()
    .from(cashForecasts)
    .where(eq(cashForecasts.id, input.forecastId))
    .limit(1);
  if (!forecast) throw new CashWaterfallError(`forecast ${input.forecastId} not found`);
  const actuals = await db
    .select()
    .from(cashFlowEvents)
    .where(
      and(
        eq(cashFlowEvents.tenantId, forecast.tenantId),
        eq(cashFlowEvents.legalEntityId, forecast.legalEntityId),
        eq(cashFlowEvents.currency, forecast.currency),
      ),
    );
  const out: {
    periodKey: string;
    flowKind: string;
    direction: string;
    forecastMinor: string;
    actualMinor: string;
    varianceMinor: string;
  }[] = [];
  for (const line of rows) {
    const actual = actuals
      .filter(
        (a) =>
          a.flowKind === line.flowKind &&
          a.direction === line.direction &&
          (line.periodKey.length === 7
            ? a.occurredOn.startsWith(line.periodKey)
            : line.periodKey.length === 10
              ? a.occurredOn === line.periodKey
              : a.occurredOn.startsWith(line.periodKey.slice(0, 4))),
      )
      .reduce((s, a) => s + toBig(a.amountMinor), BigInt(0));
    const f = toBig(line.amountMinor);
    out.push({
      periodKey: line.periodKey,
      flowKind: line.flowKind,
      direction: line.direction,
      forecastMinor: f.toString(),
      actualMinor: actual.toString(),
      varianceMinor: (actual - f).toString(),
    });
  }
  return out;
}

/** Classification report — the §4.1 figures derived over classified positions. */
export async function cashClassificationReport(input: {
  tenantId: string;
  legalEntityId: string;
  currency: string;
  asOf: string;
}): Promise<Record<string, string>> {
  const positions = await db
    .select()
    .from(cashPositions)
    .where(
      and(
        eq(cashPositions.tenantId, input.tenantId),
        eq(cashPositions.legalEntityId, input.legalEntityId),
        eq(cashPositions.currency, input.currency),
        eq(cashPositions.asOf, input.asOf),
      ),
    );
  const result = runCashWaterfall({
    asOf: input.asOf,
    currency: input.currency,
    positions: positions.map((p) => ({
      amountMinor: toBig(p.amountMinor),
      sourceType: p.sourceType as "BANK_REPORTED" | "GL",
      availabilityKind: p.availabilityKind as CashPositionInput["availabilityKind"],
      reconciliationStatus: p.reconciliationStatus as CashPositionInput["reconciliationStatus"],
    })),
    flows: [],
    obligations: [],
    policy: {
      roundingPolicy: "LARGEST_REMAINDER",
      availableLiquidityRule: {},
      stages: [
        {
          sequence: 1,
          stageCode: "CARRY_FORWARD",
          stageKind: "CARRY_FORWARD",
          coversKinds: [],
          mandatory: false,
        },
      ],
    },
  });
  const c = result.classifications;
  return {
    bankReportedMinor: c.bankReportedMinor.toString(),
    glCashMinor: c.glCashMinor.toString(),
    reconciledMinor: c.reconciledMinor.toString(),
    unreconciledMinor: c.unreconciledMinor.toString(),
    restrictedMinor: c.restrictedMinor.toString(),
    unrestrictedMinor: c.unrestrictedMinor.toString(),
    committedMinor: c.committedMinor.toString(),
    operatingReserveMinor: c.operatingReserveMinor.toString(),
    openingCashMinor: c.openingCashMinor.toString(),
    availableLiquidityMinor: result.availableLiquidityMinor.toString(),
  };
}

export { CASH_ENGINE_VERSION, CashWaterfallError };
export type { CashAllocationLine, CashRunResult };
