/**
 * BeYu Family Trust — beneficiary distribution administration (§6.5).
 * PR #145 continuation, X10THINK mandate.
 *
 * Governed lifecycle over `trust_distribution_requests` (migration 0099):
 *
 *   REQUESTED → ELIGIBILITY_VERIFIED → CALCULATED → APPROVED | REJECTED
 *             → PAYMENT_PREPARED → SETTLED
 *   any stage → CANCELLED; settled records → CORRECTED (via a referencing
 *   correction record — originals are never overwritten).
 *
 * BOUNDARIES (enforced + tested):
 *   - A calculated entitlement is NOT payment authorisation: calculation and
 *     payment preparation are separate states; settlement requires external
 *     bank reference + settlement evidence; nothing here moves money or
 *     writes a journal (CAP_POSTING untouched).
 *   - Over-distribution prevention: a calculated amount may never exceed the
 *     recorded available funds.
 *   - Duplicate requests impossible: `request_ref` unique per tenant.
 *   - Maker-checker: the approver must differ from the recorder; discretionary
 *     kinds (EDUCATION/WELFARE/EMERGENCY/EXCEPTIONAL) require a conflict-of-
 *     interest declaration from submission onward.
 *   - Eligibility is never inferred: it is an explicit verification with
 *     evidence, or REFUSED.
 *
 * Money is BigInt minor units (numeric(38,0)). "Trust reference" =
 * trustEntityId; legal basis + deed clause/policy are mandatory text fields —
 * the platform never invents deed provisions.
 */
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { withAuditTransaction, type AuditInput, type Tx } from "@/lib/audit";
import { trustDistributionRequests } from "@/db/schema";

export const TRUST_BENEFICIARY_SERVICE_VERSION = "trust-beneficiary-service-1.0.0";

export class TrustDistributionError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "TrustDistributionError";
  }
}

function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function toBig(v: string | number | bigint): bigint {
  return typeof v === "bigint" ? v : BigInt(v);
}

function isDuplicate(err: unknown): boolean {
  const e = err as { cause?: { code?: string }; code?: string };
  return e?.cause?.code === "23505" || e?.code === "23505";
}

const DISCRETIONARY_KINDS = new Set(["EDUCATION", "WELFARE", "EMERGENCY", "EXCEPTIONAL"]);

async function loadRequest(tx: Tx, tenantId: string, requestId: string) {
  const rows = await tx
    .select()
    .from(trustDistributionRequests)
    .where(and(eq(trustDistributionRequests.id, requestId), eq(trustDistributionRequests.tenantId, tenantId)));
  const req = rows[0];
  if (!req) {
    throw new TrustDistributionError("REQUEST_NOT_FOUND", `no distribution request ${requestId}`);
  }
  return req;
}

export type SubmitDistributionRequestInput = {
  tenantId: string;
  trustEntityId: string;
  requestRef: string;
  beneficiaryId: string;
  requestKind: "INCOME" | "CAPITAL" | "EDUCATION" | "WELFARE" | "EMERGENCY" | "SCHEDULED" | "EXCEPTIONAL";
  distributionCategory: string;
  incomeCapitalClass: "INCOME" | "CAPITAL";
  legalBasis: string;
  deedClauseOrPolicyRef: string;
  currency: string;
  instrumentRef?: string;
  decisionRef?: string;
  taxTreatmentNote?: string;
  conflictDeclarationRef?: string;
  recordedBy: string;
};

export async function submitDistributionRequest(input: SubmitDistributionRequestInput) {
  if (!input.legalBasis || !input.deedClauseOrPolicyRef) {
    throw new TrustDistributionError(
      "LEGAL_BASIS_REQUIRED",
      "every distribution needs a legal basis and the deed clause or approved policy reference — never invented here",
    );
  }
  if (DISCRETIONARY_KINDS.has(input.requestKind) && !input.conflictDeclarationRef) {
    throw new TrustDistributionError(
      "CONFLICT_DECLARATION_REQUIRED",
      `${input.requestKind} distributions require a conflict-of-interest declaration from submission onward`,
    );
  }
  const id = newId("tdr");
  try {
    return await withAuditTransaction(
      async (tx) => {
        await tx.insert(trustDistributionRequests).values({
          id,
          tenantId: input.tenantId,
          trustEntityId: input.trustEntityId,
          requestRef: input.requestRef,
          beneficiaryId: input.beneficiaryId,
          instrumentRef: input.instrumentRef ?? null,
          decisionRef: input.decisionRef ?? null,
          requestKind: input.requestKind,
          distributionCategory: input.distributionCategory,
          incomeCapitalClass: input.incomeCapitalClass,
          legalBasis: input.legalBasis,
          deedClauseOrPolicyRef: input.deedClauseOrPolicyRef,
          currency: input.currency,
          taxTreatmentNote: input.taxTreatmentNote ?? null,
          conflictDeclarationRef: input.conflictDeclarationRef ?? null,
          status: "REQUESTED",
          recordedBy: input.recordedBy,
        });
        return { id };
      },
      (r): AuditInput => ({
        tenantId: input.tenantId,
        actorUserId: input.recordedBy,
        actorType: "HUMAN",
        action: "TRUST_DISTRIBUTION_REQUESTED",
        objectType: "trust_distribution_request",
        objectId: r.id,
        outcome: "SUCCESS",
        newValue: { requestRef: input.requestRef, kind: input.requestKind, class: input.incomeCapitalClass },
      }),
    );
  } catch (err) {
    if (isDuplicate(err)) {
      throw new TrustDistributionError("DUPLICATE_REQUEST_REF", `request_ref ${input.requestRef} already exists`);
    }
    throw err;
  }
}

export async function verifyEligibility(input: {
  tenantId: string;
  requestId: string;
  verified: boolean;
  eligibilityEvidenceRef: string;
  actor: string;
}) {
  return withAuditTransaction(
    async (tx) => {
      const req = await loadRequest(tx, input.tenantId, input.requestId);
      if (req.status !== "REQUESTED") {
        throw new TrustDistributionError("INVALID_STATE", `cannot verify eligibility in state ${req.status}`);
      }
      const status = input.verified ? "ELIGIBILITY_VERIFIED" : "REQUESTED";
      await tx
        .update(trustDistributionRequests)
        .set({
          eligibilityStatus: input.verified ? "VERIFIED" : "REFUSED",
          eligibilityEvidenceRef: input.eligibilityEvidenceRef,
          status,
          updatedAt: new Date(),
        })
        .where(eq(trustDistributionRequests.id, input.requestId));
      return { id: input.requestId, eligibilityStatus: input.verified ? "VERIFIED" : "REFUSED" };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.actor,
      actorType: "HUMAN",
      action: "TRUST_DISTRIBUTION_ELIGIBILITY_CHECKED",
      objectType: "trust_distribution_request",
      objectId: r.id,
      outcome: "SUCCESS",
      newValue: r,
    }),
  );
}

/** Records a CALCULATION. Explicitly NOT a payment authorisation. */
export async function calculateDistribution(input: {
  tenantId: string;
  requestId: string;
  availableFundsMinor: bigint | string | number;
  calculatedAmountMinor: bigint | string | number;
  calculationNote: string;
  withholdingMinor?: bigint | string | number;
  actor: string;
}) {
  const available = toBig(input.availableFundsMinor);
  const amount = toBig(input.calculatedAmountMinor);
  if (amount < BigInt(0)) {
    throw new TrustDistributionError("NEGATIVE_AMOUNT", "calculated amount cannot be negative");
  }
  if (amount > available) {
    throw new TrustDistributionError(
      "OVER_DISTRIBUTION",
      `calculated ${amount} exceeds available funds ${available} — over-distribution refused`,
    );
  }
  return withAuditTransaction(
    async (tx) => {
      const req = await loadRequest(tx, input.tenantId, input.requestId);
      if (req.status !== "ELIGIBILITY_VERIFIED") {
        throw new TrustDistributionError(
          "INVALID_STATE",
          `calculation requires ELIGIBILITY_VERIFIED (currently ${req.status}; a calculation is not a shortcut around eligibility)`,
        );
      }
      await tx
        .update(trustDistributionRequests)
        .set({
          availableFundsMinor: available.toString(),
          calculatedAmountMinor: amount.toString(),
          calculationNote: input.calculationNote,
          withholdingMinor: toBig(input.withholdingMinor ?? 0).toString(),
          status: "CALCULATED",
          updatedAt: new Date(),
        })
        .where(eq(trustDistributionRequests.id, input.requestId));
      return { id: input.requestId, amountMinor: amount.toString(), authorization: "NONE — calculation is not payment authorization" };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.actor,
      actorType: "HUMAN",
      action: "TRUST_DISTRIBUTION_CALCULATED",
      objectType: "trust_distribution_request",
      objectId: r.id,
      outcome: "SUCCESS",
      newValue: { amountMinor: r.amountMinor, authorization: r.authorization },
    }),
  );
}

export async function decideDistribution(input: {
  tenantId: string;
  requestId: string;
  approve: boolean;
  approver: string;
  approvalRef: string;
  actor: string;
}) {
  return withAuditTransaction(
    async (tx) => {
      const req = await loadRequest(tx, input.tenantId, input.requestId);
      if (req.status !== "CALCULATED") {
        throw new TrustDistributionError("INVALID_STATE", `decision requires CALCULATED (currently ${req.status})`);
      }
      if (req.recordedBy === input.approver) {
        throw new TrustDistributionError("SOD_VIOLATION", "the recorder of a distribution request cannot approve it");
      }
      await tx
        .update(trustDistributionRequests)
        .set({
          status: input.approve ? "APPROVED" : "REJECTED",
          approvalRef: input.approve ? input.approvalRef : null,
          approvedBy: input.approve ? input.approver : null,
          updatedAt: new Date(),
        })
        .where(eq(trustDistributionRequests.id, input.requestId));
      return { id: input.requestId, status: input.approve ? "APPROVED" : "REJECTED" };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.approver,
      actorType: "HUMAN",
      action: input.approve ? "TRUST_DISTRIBUTION_APPROVED" : "TRUST_DISTRIBUTION_REJECTED",
      objectType: "trust_distribution_request",
      objectId: r.id,
      outcome: "SUCCESS",
      approvalRef: input.approvalRef,
    }),
  );
}

/** Payment PREPARATION — records external authorisation evidence; pays nothing. */
export async function preparePayment(input: {
  tenantId: string;
  requestId: string;
  paymentAuthorizationRef: string;
  actor: string;
}) {
  return withAuditTransaction(
    async (tx) => {
      const req = await loadRequest(tx, input.tenantId, input.requestId);
      if (req.status !== "APPROVED") {
        throw new TrustDistributionError("INVALID_STATE", `payment preparation requires APPROVED (currently ${req.status})`);
      }
      await tx
        .update(trustDistributionRequests)
        .set({ status: "PAYMENT_PREPARED", paymentAuthorizationRef: input.paymentAuthorizationRef, updatedAt: new Date() })
        .where(eq(trustDistributionRequests.id, input.requestId));
      return { id: input.requestId, status: "PAYMENT_PREPARED" };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.actor,
      actorType: "HUMAN",
      action: "TRUST_DISTRIBUTION_PAYMENT_PREPARED",
      objectType: "trust_distribution_request",
      objectId: r.id,
      outcome: "SUCCESS",
      newValue: { paymentAuthorizationRef: input.paymentAuthorizationRef },
    }),
  );
}

/** SETTLEMENT — requires the bank's own reference + settlement evidence. */
export async function settleDistribution(input: {
  tenantId: string;
  requestId: string;
  bankReference: string;
  settlementEvidenceRef: string;
  settledAmountMinor: bigint | string | number;
  actor: string;
}) {
  return withAuditTransaction(
    async (tx) => {
      const req = await loadRequest(tx, input.tenantId, input.requestId);
      if (req.status === "SETTLED") {
        return { id: input.requestId, status: "SETTLED" as const, duplicate: true };
      }
      if (req.status !== "PAYMENT_PREPARED") {
        throw new TrustDistributionError("INVALID_STATE", `settlement requires PAYMENT_PREPARED (currently ${req.status})`);
      }
      if (!input.bankReference || !input.settlementEvidenceRef) {
        throw new TrustDistributionError("SETTLEMENT_EVIDENCE_REQUIRED", "bank reference and settlement evidence are both mandatory");
      }
      await tx
        .update(trustDistributionRequests)
        .set({
          status: "SETTLED",
          bankReference: input.bankReference,
          settlementEvidenceRef: input.settlementEvidenceRef,
          settledAmountMinor: toBig(input.settledAmountMinor).toString(),
          updatedAt: new Date(),
        })
        .where(eq(trustDistributionRequests.id, input.requestId));
      return { id: input.requestId, status: "SETTLED" as const, duplicate: false };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.actor,
      actorType: "HUMAN",
      action: "TRUST_DISTRIBUTION_SETTLED",
      objectType: "trust_distribution_request",
      objectId: r.id,
      outcome: "SUCCESS",
      newValue: { bankReference: input.bankReference, settledAmountMinor: String(toBig(input.settledAmountMinor)) },
    }),
  );
}

/**
 * Correction/reversal where legally appropriate: the original is marked
 * CORRECTED and a new REQUESTED record references it — nothing is deleted or
 * silently overwritten.
 */
export async function correctDistribution(input: {
  tenantId: string;
  requestId: string;
  correctionRef: string;
  reason: string;
  actor: string;
}) {
  const correctionId = newId("tdr");
  return withAuditTransaction(
    async (tx) => {
      const req = await loadRequest(tx, input.tenantId, input.requestId);
      if (req.status !== "SETTLED") {
        throw new TrustDistributionError("INVALID_STATE", `only SETTLED distributions can be corrected (currently ${req.status})`);
      }
      await tx
        .update(trustDistributionRequests)
        .set({ status: "CORRECTED", updatedAt: new Date() })
        .where(eq(trustDistributionRequests.id, input.requestId));
      await tx.insert(trustDistributionRequests).values({
        id: correctionId,
        tenantId: req.tenantId,
        trustEntityId: req.trustEntityId,
        requestRef: input.correctionRef,
        beneficiaryId: req.beneficiaryId,
        instrumentRef: req.instrumentRef,
        decisionRef: req.decisionRef,
        requestKind: req.requestKind,
        distributionCategory: req.distributionCategory,
        incomeCapitalClass: req.incomeCapitalClass,
        legalBasis: req.legalBasis,
        deedClauseOrPolicyRef: req.deedClauseOrPolicyRef,
        currency: req.currency,
        taxTreatmentNote: input.reason,
        conflictDeclarationRef: req.conflictDeclarationRef,
        status: "REQUESTED",
        correctionOfId: req.id,
        recordedBy: input.actor,
      });
      return { originalId: req.id, correctionId, status: "CORRECTED" as const };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.actor,
      actorType: "HUMAN",
      action: "TRUST_DISTRIBUTION_CORRECTED",
      objectType: "trust_distribution_request",
      objectId: r.originalId,
      outcome: "SUCCESS",
      newValue: { correctionId: r.correctionId, reason: input.reason },
    }),
  );
}

/** Beneficiary-facing view: only the beneficiary's own records. */
export async function listBeneficiaryDistributions(input: { tenantId: string; beneficiaryId: string }) {
  return db
    .select()
    .from(trustDistributionRequests)
    .where(
      and(
        eq(trustDistributionRequests.tenantId, input.tenantId),
        eq(trustDistributionRequests.beneficiaryId, input.beneficiaryId),
      ),
    );
}
