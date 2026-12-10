/**
 * BeYu Family Trust — financial domain service (savings, investments,
 * income/capital). PR #145 continuation, X10THINK mandate §6.2–§6.5.
 *
 * Wraps the registers of migration 0098 with the governance the mandate
 * requires. This is the TRUST's own book: it is not the Family Office capital
 * plane, not an operating-company ledger and not a parallel Finance OS GL.
 *
 * AUTHORITY BOUNDARIES (enforced here and tested):
 *   - A savings plan, target or maturity listing NEVER authorises a bank
 *     deposit, renewal or withdrawal. This service records and calculates
 *     only; bank operations stay on the bank's own authorisation path.
 *   - Unrealized valuations can NEVER become realized/distributable cash:
 *     valuation recording cannot touch `realizedProceedsMinor`, and only
 *     income events with `realized=true` accumulate there.
 *   - Receipts are never automatically classified: `recordIncomeEvent`
 *     REQUIRES an explicit CAPITAL/INCOME classification with a basis
 *     (deed clause / approved policy / legal opinion / trustee resolution).
 *   - No hardcoded rates: interest accrual uses the bank-quoted rate recorded
 *     (with evidence) on the account itself.
 *   - No journal is ever created; CAP_POSTING stays locked.
 *   - Trust registers only accept entities whose registration class is
 *     'TRUST' — the Trust is never modelled as an ordinary operating company.
 *
 * Deterministic arithmetic: all money is BigInt minor units (numeric(38,0)).
 */
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { withAuditTransaction, type AuditInput, type Tx } from "@/lib/audit";
import {
  trustIncomeEvents,
  trustInvestmentHoldings,
  trustInvestmentIncomeEvents,
  trustInvestmentValuations,
  trustReserveTargets,
  trustSavingsAccounts,
  trustSavingsMovements,
} from "@/db/schema";

export const TRUST_FINANCE_SERVICE_VERSION = "trust-finance-service-1.0.0";

export class TrustFinanceError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "TrustFinanceError";
  }
}

function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function toBig(v: string | number | bigint): bigint {
  return typeof v === "bigint" ? v : BigInt(v);
}

/** ACT/365 whole days between two YYYY-MM-DD dates (UTC). */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) {
    throw new TrustFinanceError("INVALID_DATE", `unparseable date: ${from} / ${to}`);
  }
  return Math.floor((b - a) / 86_400_000);
}

async function assertTrustEntity(tx: Tx, tenantId: string, trustEntityId: string): Promise<void> {
  const res = await tx.execute(
    sql`select entity_type from legal_entities where id = ${trustEntityId} and tenant_id = ${tenantId}`,
  );
  const kind = (res.rows[0] as { entity_type?: string } | undefined)?.entity_type;
  if (!kind) {
    throw new TrustFinanceError("TRUST_ENTITY_NOT_FOUND", `no legal entity ${trustEntityId} in tenant ${tenantId}`);
  }
  if (kind !== "TRUST") {
    throw new TrustFinanceError(
      "NOT_A_TRUST_ENTITY",
      `legal entity ${trustEntityId} is registered as '${kind}', not 'TRUST' — trust registers refuse non-trust owners`,
    );
  }
}

function isDuplicate(err: unknown): boolean {
  const e = err as { cause?: { code?: string }; code?: string };
  return e?.cause?.code === "23505" || e?.code === "23505";
}

// ---------------------------------------------------------------------------
// Savings & wealth preservation (§6.2)
// ---------------------------------------------------------------------------

export type RegisterSavingsAccountInput = {
  tenantId: string;
  trustEntityId: string;
  accountLabel: string;
  accountKind: "SAVINGS" | "TERM_DEPOSIT" | "FIXED_DEPOSIT" | "CASH_RESERVE" | "EMERGENCY_RESERVE";
  bankName: string;
  bankAccountRef: string;
  currency: string;
  restrictionKind?: "UNRESTRICTED" | "RESTRICTED" | "COMMITTED";
  restrictionRef?: string;
  opensOn?: string;
  maturityOn?: string;
  renewalPolicy?: "NONE" | "AUTO_RENEW" | "REQUIRES_TRUSTEE_APPROVAL";
  interestRateBps?: number | null;
  rateEvidenceRef?: string;
  evidenceRef: string;
  actor: string;
};

export async function registerSavingsAccount(input: RegisterSavingsAccountInput) {
  const restrictionKind = input.restrictionKind ?? "UNRESTRICTED";
  if (restrictionKind !== "UNRESTRICTED" && !input.restrictionRef) {
    throw new TrustFinanceError("RESTRICTION_REF_REQUIRED", "restricted/committed savings require restrictionRef");
  }
  if (input.interestRateBps != null && !input.rateEvidenceRef) {
    throw new TrustFinanceError("RATE_EVIDENCE_REQUIRED", "a bank-quoted rate requires rateEvidenceRef — never a hardcoded rate");
  }
  const id = newId("tsa");
  return withAuditTransaction(
    async (tx) => {
      await assertTrustEntity(tx, input.tenantId, input.trustEntityId);
      await tx.insert(trustSavingsAccounts).values({
        id,
        tenantId: input.tenantId,
        trustEntityId: input.trustEntityId,
        accountLabel: input.accountLabel,
        accountKind: input.accountKind,
        bankName: input.bankName,
        bankAccountRef: input.bankAccountRef,
        currency: input.currency,
        restrictionKind,
        restrictionRef: input.restrictionRef ?? null,
        opensOn: input.opensOn ?? null,
        maturityOn: input.maturityOn ?? null,
        renewalPolicy: input.renewalPolicy ?? "REQUIRES_TRUSTEE_APPROVAL",
        interestRateBps: input.interestRateBps ?? null,
        rateEvidenceRef: input.rateEvidenceRef ?? null,
        evidenceRef: input.evidenceRef,
        status: "OPEN",
        createdBy: input.actor,
      });
      return { id };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.actor,
      actorType: "HUMAN",
      action: "TRUST_SAVINGS_ACCOUNT_OPENED",
      objectType: "trust_savings_account",
      objectId: r.id,
      outcome: "SUCCESS",
      newValue: { accountKind: input.accountKind, bankName: input.bankName, currency: input.currency },
    }),
  );
}

export type RecordSavingsMovementInput = {
  tenantId: string;
  savingsAccountId: string;
  movementKind: "DEPOSIT" | "WITHDRAWAL" | "INTEREST_ACCRUAL" | "INTEREST_PAID" | "RENEWAL_ROLLOVER" | "FEE" | "ADJUSTMENT";
  amountMinor: bigint | string | number;
  currency: string;
  effectiveOn: string;
  purposeRef?: string;
  evidenceRef: string;
  idempotencyKey: string;
  actor: string;
};

export type RecordSavingsMovementResult = { id: string; duplicate: boolean };

export async function recordSavingsMovement(
  input: RecordSavingsMovementInput,
): Promise<RecordSavingsMovementResult> {
  const id = newId("tsm");
  try {
    return await withAuditTransaction(
      async (tx) => {
        await tx.insert(trustSavingsMovements).values({
          id,
          tenantId: input.tenantId,
          savingsAccountId: input.savingsAccountId,
          movementKind: input.movementKind,
          amountMinor: toBig(input.amountMinor).toString(),
          currency: input.currency,
          effectiveOn: input.effectiveOn,
          purposeRef: input.purposeRef ?? null,
          evidenceRef: input.evidenceRef,
          idempotencyKey: input.idempotencyKey,
          recordedBy: input.actor,
        });
        return { id, duplicate: false };
      },
      (r): AuditInput => ({
        tenantId: input.tenantId,
        actorUserId: input.actor,
        actorType: "HUMAN",
        action: "TRUST_SAVINGS_MOVEMENT_RECORDED",
        objectType: "trust_savings_movement",
        objectId: r.id,
        outcome: "SUCCESS",
        newValue: { kind: input.movementKind, amountMinor: String(toBig(input.amountMinor)) },
      }),
    );
  } catch (err) {
    if (isDuplicate(err)) {
      const existing = await db
        .select({ id: trustSavingsMovements.id })
        .from(trustSavingsMovements)
        .where(
          and(
            eq(trustSavingsMovements.tenantId, input.tenantId),
            eq(trustSavingsMovements.idempotencyKey, input.idempotencyKey),
          ),
        );
      return { id: existing[0]?.id ?? input.idempotencyKey, duplicate: true };
    }
    throw err;
  }
}

/**
 * Deterministic ACT/365 interest accrual from the bank-quoted rate recorded on
 * the account (with evidence). Refuses accounts without a recorded rate — the
 * platform never supplies one.
 */
export async function accrueInterest(input: {
  tenantId: string;
  savingsAccountId: string;
  throughDate: string;
  actor: string;
}): Promise<{ id: string; duplicate: boolean; amountMinor: bigint; days: number }> {
  const key = `accrual:${input.savingsAccountId}:${input.throughDate}`;
  const accountRows = await db
    .select()
    .from(trustSavingsAccounts)
    .where(
      and(
        eq(trustSavingsAccounts.id, input.savingsAccountId),
        eq(trustSavingsAccounts.tenantId, input.tenantId),
      ),
    );
  const account = accountRows[0];
  if (!account) {
    throw new TrustFinanceError("ACCOUNT_NOT_FOUND", `no trust savings account ${input.savingsAccountId}`);
  }
  if (account.interestRateBps == null || !account.opensOn) {
    throw new TrustFinanceError(
      "NO_RECORDED_RATE",
      "accrual needs the bank-quoted rate recorded on the account (with evidence) — the platform never invents one",
    );
  }
  const days = Math.max(0, daysBetween(account.opensOn, input.throughDate));
  const principal = toBig(account.principalMinor);
  const amount = (principal * BigInt(account.interestRateBps) * BigInt(days)) / (BigInt(10_000) * BigInt(365));
  const res = await recordSavingsMovement({
    tenantId: input.tenantId,
    savingsAccountId: input.savingsAccountId,
    movementKind: "INTEREST_ACCRUAL",
    amountMinor: amount,
    currency: account.currency,
    effectiveOn: input.throughDate,
    evidenceRef: account.rateEvidenceRef ?? account.evidenceRef,
    idempotencyKey: key,
    actor: input.actor,
  });
  if (!res.duplicate) {
    await db
      .update(trustSavingsAccounts)
      .set({ accruedInterestMinor: (toBig(account.accruedInterestMinor) + amount).toString(), updatedAt: new Date() })
      .where(eq(trustSavingsAccounts.id, input.savingsAccountId));
  }
  return { ...res, amountMinor: amount, days };
}

/** Maturity register view — a listing only; it authorises nothing. */
export async function listMaturityDue(tenantId: string, asOf: string) {
  const rows = await db
    .select()
    .from(trustSavingsAccounts)
    .where(
      and(
        eq(trustSavingsAccounts.tenantId, tenantId),
        eq(trustSavingsAccounts.status, "OPEN"),
        sql`maturity_on IS NOT NULL AND maturity_on <= ${asOf}`,
      ),
    )
    .orderBy(asc(trustSavingsAccounts.maturityOn));
  return rows.map((r) => ({
    ...r,
    note: "MATURITY_DUE — renewal or withdrawal requires trustee decision and the bank's own authorisation; this listing authorises nothing",
  }));
}

export async function recordReserveTarget(input: {
  tenantId: string;
  trustEntityId: string;
  targetKind: "EMERGENCY_RESERVE" | "LIQUIDITY" | "CAPITAL_PRESERVATION" | "EDUCATION" | "WELFARE" | "OTHER_APPROVED";
  targetMinor: bigint | string | number;
  floorMinor?: bigint | string | number;
  currency: string;
  horizonNote?: string;
  objectiveNote?: string;
  evidenceRef: string;
  actor: string;
}) {
  const id = newId("trt");
  return withAuditTransaction(
    async (tx) => {
      await assertTrustEntity(tx, input.tenantId, input.trustEntityId);
      await tx.insert(trustReserveTargets).values({
        id,
        tenantId: input.tenantId,
        trustEntityId: input.trustEntityId,
        targetKind: input.targetKind,
        targetMinor: toBig(input.targetMinor).toString(),
        floorMinor: toBig(input.floorMinor ?? 0).toString(),
        currency: input.currency,
        horizonNote: input.horizonNote ?? null,
        objectiveNote: input.objectiveNote ?? null,
        evidenceRef: input.evidenceRef,
        createdBy: input.actor,
      });
      return { id };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.actor,
      actorType: "HUMAN",
      action: "TRUST_RESERVE_TARGET_PROPOSED",
      objectType: "trust_reserve_target",
      objectId: r.id,
      outcome: "SUCCESS",
    }),
  );
}

export async function approveReserveTarget(input: {
  tenantId: string;
  targetId: string;
  approver: string;
  approvalRef: string;
}) {
  const rows = await db
    .select()
    .from(trustReserveTargets)
    .where(and(eq(trustReserveTargets.id, input.targetId), eq(trustReserveTargets.tenantId, input.tenantId)));
  const target = rows[0];
  if (!target) throw new TrustFinanceError("TARGET_NOT_FOUND", `no trust reserve target ${input.targetId}`);
  if (target.createdBy === input.approver) {
    throw new TrustFinanceError("SOD_VIOLATION", "reserve target creator cannot approve their own target");
  }
  return withAuditTransaction(
    async (tx) => {
      await tx
        .update(trustReserveTargets)
        .set({ status: "APPROVED", approvalRef: input.approvalRef, approvedBy: input.approver })
        .where(eq(trustReserveTargets.id, input.targetId));
      return { id: input.targetId };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.approver,
      actorType: "HUMAN",
      action: "TRUST_RESERVE_TARGET_APPROVED",
      objectType: "trust_reserve_target",
      objectId: r.id,
      outcome: "SUCCESS",
      approvalRef: input.approvalRef,
    }),
  );
}

// ---------------------------------------------------------------------------
// Trust Investment Portfolio (§6.3)
// ---------------------------------------------------------------------------

export type RegisterHoldingInput = {
  tenantId: string;
  trustEntityId: string;
  holdingRef: string;
  instrumentKind:
    | "LISTED_SECURITY"
    | "BOND"
    | "FIXED_INCOME"
    | "COLLECTIVE_INVESTMENT_SCHEME"
    | "REAL_ESTATE"
    | "PRIVATE_EQUITY"
    | "DIRECT_COMPANY"
    | "JOINT_VENTURE"
    | "ALTERNATIVE"
    | "OTHER_APPROVED";
  instrumentName: string;
  jurisdictionCode?: string;
  acquisitionDate?: string;
  costBasisMinor?: bigint | string | number;
  currency: string;
  valuationMethod: "MARKET_QUOTE" | "INDEPENDENT_VALUATION" | "NAV" | "COST" | "APPRAISAL" | "OTHER_APPROVED";
  restrictionsNote?: string;
  sourceDocumentsRef: string;
  approvalEvidenceRef: string;
  status?: "PROPOSED" | "APPROVED" | "ACQUIRED" | "DISPOSED" | "WRITTEN_OFF";
  actor: string;
};

export async function registerHolding(input: RegisterHoldingInput) {
  if (!input.sourceDocumentsRef || !input.approvalEvidenceRef) {
    throw new TrustFinanceError("EVIDENCE_REQUIRED", "every holding needs source documents and approval evidence (mandate §6.3)");
  }
  const id = newId("tih");
  return withAuditTransaction(
    async (tx) => {
      await assertTrustEntity(tx, input.tenantId, input.trustEntityId);
      try {
        await tx.insert(trustInvestmentHoldings).values({
          id,
          tenantId: input.tenantId,
          trustEntityId: input.trustEntityId,
          holdingRef: input.holdingRef,
          instrumentKind: input.instrumentKind,
          instrumentName: input.instrumentName,
          jurisdictionCode: input.jurisdictionCode ?? null,
          acquisitionDate: input.acquisitionDate ?? null,
          costBasisMinor: toBig(input.costBasisMinor ?? 0).toString(),
          currency: input.currency,
          valuationMethod: input.valuationMethod,
          restrictionsNote: input.restrictionsNote ?? null,
          sourceDocumentsRef: input.sourceDocumentsRef,
          approvalEvidenceRef: input.approvalEvidenceRef,
          status: input.status ?? "PROPOSED",
          createdBy: input.actor,
        });
      } catch (err) {
        if (isDuplicate(err)) {
          throw new TrustFinanceError("DUPLICATE_HOLDING_REF", `holding_ref ${input.holdingRef} already registered`);
        }
        throw err;
      }
      return { id };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.actor,
      actorType: "HUMAN",
      action: "TRUST_INVESTMENT_HOLDING_REGISTERED",
      objectType: "trust_investment_holding",
      objectId: r.id,
      outcome: "SUCCESS",
      newValue: { holdingRef: input.holdingRef, instrumentKind: input.instrumentKind },
    }),
  );
}

/**
 * Records an UNREALIZED valuation. Structurally incapable of moving value into
 * realized/distributable cash — it cannot touch realizedProceedsMinor.
 */
export async function recordValuation(input: {
  tenantId: string;
  holdingId: string;
  valuationDate: string;
  valueMinor: bigint | string | number;
  currency: string;
  valuationMethod: "MARKET_QUOTE" | "INDEPENDENT_VALUATION" | "NAV" | "COST" | "APPRAISAL" | "OTHER_APPROVED";
  valuerNote?: string;
  evidenceRef: string;
  actor: string;
}) {
  const id = newId("tv");
  return withAuditTransaction(
    async (tx) => {
      await tx.insert(trustInvestmentValuations).values({
        id,
        tenantId: input.tenantId,
        holdingId: input.holdingId,
        valuationDate: input.valuationDate,
        valueMinor: toBig(input.valueMinor).toString(),
        currency: input.currency,
        valuationMethod: input.valuationMethod,
        valuerNote: input.valuerNote ?? null,
        evidenceRef: input.evidenceRef,
        recordedBy: input.actor,
      });
      await tx
        .update(trustInvestmentHoldings)
        .set({ latestValuationMinor: toBig(input.valueMinor).toString(), latestValuationDate: input.valuationDate, updatedAt: new Date() })
        .where(eq(trustInvestmentHoldings.id, input.holdingId));
      return { id };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.actor,
      actorType: "HUMAN",
      action: "TRUST_INVESTMENT_VALUATION_RECORDED",
      objectType: "trust_investment_valuation",
      objectId: r.id,
      outcome: "SUCCESS",
      newValue: { valuationDate: input.valuationDate, valueMinor: String(toBig(input.valueMinor)), realized: false },
    }),
  );
}

export type RecordHoldingIncomeInput = {
  tenantId: string;
  holdingId: string;
  eventKind: "DIVIDEND" | "INTEREST" | "RENTAL" | "DISTRIBUTION" | "REALIZED_GAIN" | "REALIZED_LOSS" | "FEE" | "EXPENSE" | "WITHHOLDING";
  amountMinor: bigint | string | number;
  currency: string;
  effectiveOn: string;
  realized: boolean;
  evidenceRef: string;
  idempotencyKey: string;
  actor: string;
};

export async function recordHoldingIncome(
  input: RecordHoldingIncomeInput,
): Promise<{ id: string; duplicate: boolean }> {
  if ((input.eventKind === "REALIZED_GAIN" || input.eventKind === "REALIZED_LOSS") && !input.realized) {
    throw new TrustFinanceError("REALIZED_FLAG_REQUIRED", "REALIZED_GAIN/REALIZED_LOSS events must be realized=true");
  }
  const id = newId("tie");
  try {
    return await withAuditTransaction(
      async (tx) => {
        await tx.insert(trustInvestmentIncomeEvents).values({
          id,
          tenantId: input.tenantId,
          holdingId: input.holdingId,
          eventKind: input.eventKind,
          amountMinor: toBig(input.amountMinor).toString(),
          currency: input.currency,
          effectiveOn: input.effectiveOn,
          realized: input.realized,
          evidenceRef: input.evidenceRef,
          idempotencyKey: input.idempotencyKey,
          recordedBy: input.actor,
        });
        if (input.realized) {
          await tx.execute(sql`
            UPDATE trust_investment_holdings
            SET realized_proceeds_minor = realized_proceeds_minor + ${toBig(input.eventKind === "REALIZED_LOSS" ? -toBig(input.amountMinor) : toBig(input.amountMinor)).toString()}::numeric(38,0),
                updated_at = now()
            WHERE id = ${input.holdingId} AND tenant_id = ${input.tenantId}`);
        }
        return { id, duplicate: false };
      },
      (r): AuditInput => ({
        tenantId: input.tenantId,
        actorUserId: input.actor,
        actorType: "HUMAN",
        action: "TRUST_INVESTMENT_INCOME_RECORDED",
        objectType: "trust_investment_income_event",
        objectId: r.id,
        outcome: "SUCCESS",
        newValue: { kind: input.eventKind, realized: input.realized },
      }),
    );
  } catch (err) {
    if (isDuplicate(err)) {
      const existing = await db
        .select({ id: trustInvestmentIncomeEvents.id })
        .from(trustInvestmentIncomeEvents)
        .where(
          and(
            eq(trustInvestmentIncomeEvents.tenantId, input.tenantId),
            eq(trustInvestmentIncomeEvents.idempotencyKey, input.idempotencyKey),
          ),
        );
      return { id: existing[0]?.id ?? input.idempotencyKey, duplicate: true };
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Trust income & capital classification (§6.4)
// ---------------------------------------------------------------------------

export async function recordIncomeEvent(input: {
  tenantId: string;
  trustEntityId: string;
  eventKind:
    | "CAPITAL_CONTRIBUTION"
    | "INTEREST"
    | "DIVIDEND"
    | "RENTAL"
    | "BUSINESS_DISTRIBUTION"
    | "INVESTMENT_PROCEEDS"
    | "CAPITAL_GAIN"
    | "INHERITANCE"
    | "OTHER_PERMITTED";
  classification: "CAPITAL" | "INCOME";
  amountMinor: bigint | string | number;
  currency: string;
  effectiveOn: string;
  sourceRef?: string;
  evidenceRef: string;
  classificationBasis: "DEED_CLAUSE" | "APPROVED_POLICY" | "LEGAL_OPINION" | "TRUSTEE_RESOLUTION";
  basisRef: string;
  idempotencyKey: string;
  actor: string;
}): Promise<{ id: string; duplicate: boolean }> {
  if (!input.classification || !input.classificationBasis || !input.basisRef) {
    throw new TrustFinanceError(
      "CLASSIFICATION_REQUIRED",
      "receipts are never automatically classified — an explicit CAPITAL/INCOME classification with its basis reference is mandatory",
    );
  }
  const id = newId("tix");
  try {
    return await withAuditTransaction(
      async (tx) => {
        await assertTrustEntity(tx, input.tenantId, input.trustEntityId);
        await tx.insert(trustIncomeEvents).values({
          id,
          tenantId: input.tenantId,
          trustEntityId: input.trustEntityId,
          eventKind: input.eventKind,
          classification: input.classification,
          amountMinor: toBig(input.amountMinor).toString(),
          currency: input.currency,
          effectiveOn: input.effectiveOn,
          sourceRef: input.sourceRef ?? null,
          evidenceRef: input.evidenceRef,
          classificationBasis: input.classificationBasis,
          basisRef: input.basisRef,
          idempotencyKey: input.idempotencyKey,
          recordedBy: input.actor,
        });
        return { id, duplicate: false };
      },
      (r): AuditInput => ({
        tenantId: input.tenantId,
        actorUserId: input.actor,
        actorType: "HUMAN",
        action: "TRUST_INCOME_EVENT_RECORDED",
        objectType: "trust_income_event",
        objectId: r.id,
        outcome: "SUCCESS",
        newValue: { kind: input.eventKind, classification: input.classification, basis: input.classificationBasis },
      }),
    );
  } catch (err) {
    if (isDuplicate(err)) {
      const existing = await db
        .select({ id: trustIncomeEvents.id })
        .from(trustIncomeEvents)
        .where(
          and(
            eq(trustIncomeEvents.tenantId, input.tenantId),
            eq(trustIncomeEvents.idempotencyKey, input.idempotencyKey),
          ),
        );
      return { id: existing[0]?.id ?? input.idempotencyKey, duplicate: true };
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Position rollup — reproducible, realized/unrealized strictly separated
// ---------------------------------------------------------------------------

export type TrustWealthPosition = {
  tenantId: string;
  trustEntityId: string;
  savings: {
    byCurrency: Record<string, { principalMinor: string; accruedInterestMinor: string; restrictedMinor: string; committedMinor: string; unrestrictedMinor: string }>;
  };
  investments: {
    costBasisMinor: string;
    unrealizedValueMinor: string;
    realizedProceedsMinor: string;
    byKind: Record<string, { costBasisMinor: string; latestValuationMinor: string; realizedProceedsMinor: string }>;
  };
  incomeClassification: { capitalMinor: string; incomeMinor: string; byCurrency: Record<string, { capitalMinor: string; incomeMinor: string }> };
  boundary: string;
};

export async function trustWealthPosition(input: {
  tenantId: string;
  trustEntityId: string;
}): Promise<TrustWealthPosition> {
  const savings = await db
    .select()
    .from(trustSavingsAccounts)
    .where(
      and(
        eq(trustSavingsAccounts.tenantId, input.tenantId),
        eq(trustSavingsAccounts.trustEntityId, input.trustEntityId),
      ),
    );
  const holdings = await db
    .select()
    .from(trustInvestmentHoldings)
    .where(
      and(
        eq(trustInvestmentHoldings.tenantId, input.tenantId),
        eq(trustInvestmentHoldings.trustEntityId, input.trustEntityId),
      ),
    );
  const income = await db
    .select()
    .from(trustIncomeEvents)
    .where(
      and(
        eq(trustIncomeEvents.tenantId, input.tenantId),
        eq(trustIncomeEvents.trustEntityId, input.trustEntityId),
      ),
    );

  const savBy: Record<string, { principalMinor: bigint; accruedInterestMinor: bigint; restrictedMinor: bigint; committedMinor: bigint; unrestrictedMinor: bigint }> = {};
  for (const a of savings) {
    const b = (savBy[a.currency] ??= {
      principalMinor: BigInt(0),
      accruedInterestMinor: BigInt(0),
      restrictedMinor: BigInt(0),
      committedMinor: BigInt(0),
      unrestrictedMinor: BigInt(0),
    });
    b.principalMinor += toBig(a.principalMinor);
    b.accruedInterestMinor += toBig(a.accruedInterestMinor);
    if (a.restrictionKind === "RESTRICTED") b.restrictedMinor += toBig(a.principalMinor);
    else if (a.restrictionKind === "COMMITTED") b.committedMinor += toBig(a.principalMinor);
    else b.unrestrictedMinor += toBig(a.principalMinor);
  }

  let cost = BigInt(0);
  let unrl = BigInt(0);
  let rlp = BigInt(0);
  const byKind: Record<string, { costBasisMinor: bigint; latestValuationMinor: bigint; realizedProceedsMinor: bigint }> = {};
  for (const h of holdings) {
    cost += toBig(h.costBasisMinor);
    unrl += toBig(h.latestValuationMinor);
    rlp += toBig(h.realizedProceedsMinor);
    const k = (byKind[h.instrumentKind] ??= { costBasisMinor: BigInt(0), latestValuationMinor: BigInt(0), realizedProceedsMinor: BigInt(0) });
    k.costBasisMinor += toBig(h.costBasisMinor);
    k.latestValuationMinor += toBig(h.latestValuationMinor);
    k.realizedProceedsMinor += toBig(h.realizedProceedsMinor);
  }

  let cap = BigInt(0);
  let inc = BigInt(0);
  const incBy: Record<string, { capitalMinor: bigint; incomeMinor: bigint }> = {};
  for (const e of income) {
    const b = (incBy[e.currency] ??= { capitalMinor: BigInt(0), incomeMinor: BigInt(0) });
    if (e.classification === "CAPITAL") {
      b.capitalMinor += toBig(e.amountMinor);
      cap += toBig(e.amountMinor);
    } else {
      b.incomeMinor += toBig(e.amountMinor);
      inc += toBig(e.amountMinor);
    }
  }

  return {
    tenantId: input.tenantId,
    trustEntityId: input.trustEntityId,
    savings: {
      byCurrency: Object.fromEntries(
        Object.entries(savBy).map(([c, v]) => [
          c,
          {
            principalMinor: v.principalMinor.toString(),
            accruedInterestMinor: v.accruedInterestMinor.toString(),
            restrictedMinor: v.restrictedMinor.toString(),
            committedMinor: v.committedMinor.toString(),
            unrestrictedMinor: v.unrestrictedMinor.toString(),
          },
        ]),
      ),
    },
    investments: {
      costBasisMinor: cost.toString(),
      unrealizedValueMinor: unrl.toString(),
      realizedProceedsMinor: rlp.toString(),
      byKind: Object.fromEntries(
        Object.entries(byKind).map(([k, v]) => [
          k,
          {
            costBasisMinor: v.costBasisMinor.toString(),
            latestValuationMinor: v.latestValuationMinor.toString(),
            realizedProceedsMinor: v.realizedProceedsMinor.toString(),
          },
        ]),
      ),
    },
    incomeClassification: {
      capitalMinor: cap.toString(),
      incomeMinor: inc.toString(),
      byCurrency: Object.fromEntries(
        Object.entries(incBy).map(([c, v]) => [
          c,
          { capitalMinor: v.capitalMinor.toString(), incomeMinor: v.incomeMinor.toString() },
        ]),
      ),
    },
    boundary:
      "POSITION ONLY — unrealized valuations are never distributable cash; nothing here authorises a bank operation, payment or journal",
  };
}
