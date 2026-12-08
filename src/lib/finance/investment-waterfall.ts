/**
 * Investment & Distribution Waterfall — domain service (Finance OS /
 * private capital).
 *
 * Wraps the pure core (`investment-waterfall-core.ts`) with the governed
 * registers of migration 0096 and the existing private-capital substrate
 * (private_funds, participants, capital calls, distributions, exit events):
 * versioned agreement terms, realized-proceeds records, distribution runs and
 * allocation lines, the six-role review quorum, escrow holds, clawbacks and
 * append-only capital-account movements.
 *
 * AUTHORITY BOUNDARY — A CALCULATION IS NOT A PAYMENT AUTHORIZATION.
 * `calculateDistribution` produces a CALCULATED run and nothing else. A run
 * reaches RELEASED_FOR_EXECUTION only with Finance, Tax, Legal, Investment,
 * Entity Management and Treasury reviews — six DISTINCT principals
 * (maker-checker) — and release writes distribution registers and cash
 * obligations; it never posts journals and never moves money. NOELIA/HIVE is
 * advisory and holds none of these roles.
 *
 * TAX SAFEGUARD. Withholding rates are READ from the referenced,
 * effective-dated tax determination rules (0091) at calculation time — never
 * hardcoded here, never supplied freely by a caller. Nothing in this service
 * files a return or makes a tax payment.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import type { Tx } from "@/lib/audit";
import { withAuditTransaction } from "@/lib/audit";
import {
  distributionRunApprovals,
  investmentAgreementTerms,
  investmentClawbacks,
  investmentDistributionAllocations,
  investmentDistributionRuns,
  investmentEscrowHolds,
  investmentRealizedProceeds,
  investmentWaterfallTiers,
  investorCapitalAccountMovements,
  privateFundDistributions,
  privateFundParticipants,
  privateFunds,
  taxDeterminationRules,
  cashObligations,
  type DistributionRunApproval,
} from "@/db/schema";
import {
  INVESTMENT_ENGINE_VERSION,
  InvestmentWaterfallError,
  runInvestmentWaterfall,
  type AgreementTermsInput,
  type BeneficiaryClass,
  type CapitalCallSlice,
  type ClawbackInput,
  type DistributionRunResult,
  type ParticipantInput,
  type TierKind,
} from "./investment-waterfall-core";

export const INVESTMENT_WATERFALL_SERVICE_VERSION = "investment-waterfall-service-1.0.0";

/** The mandated review quorum for any distribution release. */
export const DISTRIBUTION_REVIEW_ROLES = [
  "FINANCE",
  "TAX",
  "LEGAL",
  "INVESTMENT",
  "ENTITY_MANAGEMENT",
  "TREASURY",
] as const;
export type DistributionReviewRole = (typeof DISTRIBUTION_REVIEW_ROLES)[number];

function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function toBig(v: string | number | bigint): bigint {
  return typeof v === "bigint" ? v : BigInt(v);
}

export type TierInputRow = {
  sequence: number;
  tierKind: TierKind;
  tierName: string;
  beneficiaryClass: BeneficiaryClass;
  beneficiaryPartyId?: string | null;
  rateBps?: number | null;
  fixedAmountMinor?: string | null;
  capMinor?: string | null;
  legalBasis?: string | null;
  evidenceRef?: string | null;
  mandatory?: boolean;
};

export type RecordAgreementTermsInput = {
  tenantId: string;
  fundId: string;
  agreementRef: string;
  version: string;
  name: string;
  currency: string;
  preferredReturnBps?: number | null;
  preferredCompounding?: "NONE" | "SIMPLE" | "COMPOUND_ANNUAL";
  catchUpBps?: number | null;
  carryBps?: number | null;
  escrowBps?: number | null;
  roundingPolicy?: "FLOOR" | "HALF_AWAY_FROM_ZERO" | "LARGEST_REMAINDER";
  residualPolicy?: "RETURN_TO_LPS_PRO_RATA" | "GP_RESIDUAL" | "NAMED_RECIPIENT";
  residualRecipientPartyId?: string | null;
  withholdingRule?: { scope: string; taxRuleId: string; basisNote?: string }[];
  effectiveFrom: string;
  effectiveTo?: string | null;
  legalBasis?: string | null;
  createdBy: string;
  tiers: TierInputRow[];
};

/**
 * Terms are recorded FROM an approved agreement (agreement_ref + evidence);
 * every rate is a recorded fact, never an engine constant.
 */
export async function recordAgreementTerms(
  input: RecordAgreementTermsInput,
): Promise<{ termsId: string }> {
  return withAuditTransaction(
    async (tx) => {
      const [fund] = await tx
        .select({ id: privateFunds.id })
        .from(privateFunds)
        .where(eq(privateFunds.id, input.fundId))
        .limit(1);
      if (!fund) throw new InvestmentWaterfallError(`fund ${input.fundId} not found`);
      const termsId = newId("IVT");
      await tx.insert(investmentAgreementTerms).values({
        id: termsId,
        tenantId: input.tenantId,
        fundId: input.fundId,
        agreementRef: input.agreementRef,
        version: input.version,
        name: input.name,
        currency: input.currency,
        preferredReturnBps: input.preferredReturnBps ?? null,
        preferredCompounding: input.preferredCompounding ?? "NONE",
        catchUpBps: input.catchUpBps ?? null,
        carryBps: input.carryBps ?? null,
        escrowBps: input.escrowBps ?? null,
        roundingPolicy: input.roundingPolicy ?? "LARGEST_REMAINDER",
        residualPolicy: input.residualPolicy ?? "RETURN_TO_LPS_PRO_RATA",
        residualRecipientPartyId: input.residualRecipientPartyId ?? null,
        withholdingRule: (input.withholdingRule ?? []).map((w) => ({
          scope: w.scope,
          taxRuleId: w.taxRuleId,
          basisNote: w.basisNote,
        })),
        status: "DRAFT",
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo ?? null,
        legalBasis: input.legalBasis ?? null,
        createdBy: input.createdBy,
      });
      for (const t of input.tiers) {
        await tx.insert(investmentWaterfallTiers).values({
          id: newId("IVW"),
          termsId,
          sequence: t.sequence,
          tierKind: t.tierKind,
          tierName: t.tierName,
          beneficiaryClass: t.beneficiaryClass,
          beneficiaryPartyId: t.beneficiaryPartyId ?? null,
          rateBps: t.rateBps ?? null,
          fixedAmountMinor: t.fixedAmountMinor ?? null,
          capMinor: t.capMinor ?? null,
          legalBasis: t.legalBasis ?? null,
          evidenceRef: t.evidenceRef ?? null,
          mandatory: t.mandatory ?? true,
        });
      }
      return { termsId };
    },
    (r) => ({
      tenantId: input.tenantId,
      actorUserId: input.createdBy,
      action: "INVESTMENT_TERMS_RECORDED",
      objectType: "investment_agreement_terms",
      objectId: r.termsId,
      outcome: "SUCCESS",
      reason: `${input.agreementRef} v${input.version} with ${input.tiers.length} tiers (rates recorded from agreement; none hardcoded)`,
    }),
  );
}

export async function approveAgreementTerms(input: {
  termsId: string;
  approver: string;
  resolutionId: string;
  evidenceRef: string;
}): Promise<{ id: string; status: string }> {
  return withAuditTransaction(
    async (tx) => {
      const [terms] = await tx
        .select()
        .from(investmentAgreementTerms)
        .where(eq(investmentAgreementTerms.id, input.termsId))
        .limit(1);
      if (!terms) throw new InvestmentWaterfallError(`terms ${input.termsId} not found`);
      if (terms.createdBy === input.approver) {
        throw new InvestmentWaterfallError(
          "segregation of duties: the terms recorder cannot approve them",
        );
      }
      await tx
        .update(investmentAgreementTerms)
        .set({
          status: "ACTIVE",
          approvedBy: input.approver,
          approvedAt: new Date(),
          approvedByResolutionId: input.resolutionId,
          evidenceRef: input.evidenceRef,
        })
        .where(eq(investmentAgreementTerms.id, input.termsId));
      return { id: terms.id, status: "ACTIVE" };
    },
    (r) => ({
      tenantId: null,
      actorUserId: input.approver,
      action: "INVESTMENT_TERMS_APPROVED",
      objectType: "investment_agreement_terms",
      objectId: r.id,
      outcome: "SUCCESS",
      reason: `activated with resolution ${input.resolutionId} and evidence ${input.evidenceRef}`,
    }),
  );
}

/**
 * REALIZED proceeds only. `eligible = gross − permitted deductions` is
 * recomputed here and DB-checked; unrealized valuation gains have no input
 * channel. The idempotency key makes duplicate proceeds impossible.
 */
export async function recordRealizedProceeds(input: {
  tenantId: string;
  fundId: string;
  sourceKind: "EXIT_EVENT" | "DIVIDEND" | "INTEREST" | "RECAPITALISATION" | "ASSET_SALE" | "OTHER_REALIZED";
  sourceRef: string;
  currency: string;
  grossProceedsMinor: string;
  permittedDeductionsMinor?: string;
  realizedOn: string;
  dataState?: "CALCULATED" | "VERIFIED";
  idempotencyKey: string;
  evidenceRef: string;
  recordedBy: string;
}): Promise<{ id: string; eligibleProceedsMinor: string; duplicate: boolean }> {
  return withAuditTransaction(
    async (tx) => {
      const [existing] = await tx
        .select({ id: investmentRealizedProceeds.id, eligible: investmentRealizedProceeds.eligibleProceedsMinor })
        .from(investmentRealizedProceeds)
        .where(
          and(
            eq(investmentRealizedProceeds.tenantId, input.tenantId),
            eq(investmentRealizedProceeds.idempotencyKey, input.idempotencyKey),
          ),
        )
        .limit(1);
      if (existing) {
        return { id: existing.id, eligibleProceedsMinor: existing.eligible, duplicate: true };
      }
      const gross = toBig(input.grossProceedsMinor);
      const deductions = toBig(input.permittedDeductionsMinor ?? "0");
      const eligible = gross - deductions;
      if (eligible < BigInt(0)) {
        throw new InvestmentWaterfallError("permitted deductions cannot exceed gross proceeds");
      }
      const id = newId("IVP");
      await tx.insert(investmentRealizedProceeds).values({
        id,
        tenantId: input.tenantId,
        fundId: input.fundId,
        sourceKind: input.sourceKind,
        sourceRef: input.sourceRef,
        currency: input.currency,
        grossProceedsMinor: gross.toString(),
        permittedDeductionsMinor: deductions.toString(),
        eligibleProceedsMinor: eligible.toString(),
        realizedOn: input.realizedOn,
        dataState: input.dataState ?? "CALCULATED",
        idempotencyKey: input.idempotencyKey,
        evidenceRef: input.evidenceRef,
        recordedBy: input.recordedBy,
      });
      return { id, eligibleProceedsMinor: eligible.toString(), duplicate: false };
    },
    (r) => ({
      tenantId: input.tenantId,
      actorUserId: input.recordedBy,
      action: r.duplicate ? "INVESTMENT_PROCEEDS_DUPLICATE_IGNORED" : "INVESTMENT_PROCEEDS_RECORDED",
      objectType: "investment_realized_proceeds",
      objectId: r.id,
      outcome: "SUCCESS",
      reason: `${input.sourceKind}/${input.sourceRef} gross ${input.grossProceedsMinor}, eligible ${r.eligibleProceedsMinor} (realized only)`,
    }),
  );
}

async function loadParticipantInputs(tx: Tx, fundId: string): Promise<{
  participants: ParticipantInput[];
  calls: CapitalCallSlice[];
}> {
  const rows = await tx
    .select()
    .from(privateFundParticipants)
    .where(eq(privateFundParticipants.fundId, fundId));
  const movements = await tx
    .select()
    .from(investorCapitalAccountMovements)
    .where(eq(investorCapitalAccountMovements.fundId, fundId));
  const participants: ParticipantInput[] = rows.map((p) => {
    const mine = movements.filter((m) => m.participantId === p.id);
    const priorRoc = mine
      .filter((m) => m.movementKind === "RETURN_OF_CAPITAL")
      .reduce((s, m) => s + toBig(m.amountMinor), BigInt(0));
    const priorPref = mine
      .filter((m) => m.movementKind === "PREFERRED_RETURN")
      .reduce((s, m) => s + toBig(m.amountMinor), BigInt(0));
    const priorGain = mine
      .filter((m) => m.movementKind === "GAIN_DISTRIBUTION")
      .reduce((s, m) => s + toBig(m.amountMinor), BigInt(0));
    const priorGpShare = mine
      .filter((m) => m.movementKind === "CARRIED_INTEREST")
      .reduce((s, m) => s + toBig(m.amountMinor), BigInt(0));
    return {
      id: p.id,
      partyId: p.partyId,
      accountClass: p.accountClass as ParticipantInput["accountClass"],
      contributedMinor: toBig(p.paidInMinor),
      priorReturnOfCapitalMinor: priorRoc,
      priorPreferredPaidMinor: priorPref,
      priorGainPaidMinor: priorGain,
      priorGpProfitShareMinor: priorGpShare,
    };
  });
  // Capital call slices come from PAID_IN/CAPITAL_CALL movements; without a
  // movement ledger a single slice at contributed total on the movement-free
  // date keeps accrual deterministic.
  const calls: CapitalCallSlice[] = [];
  for (const p of rows) {
    const mine = movements
      .filter((m) => m.participantId === p.id && (m.movementKind === "PAID_IN" || m.movementKind === "CAPITAL_CALL"))
      .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));
    for (const m of mine) {
      calls.push({ participantId: p.id, amountMinor: toBig(m.amountMinor), paidOn: m.occurredOn });
    }
  }
  return { participants, calls };
}

/**
 * Calculate a distribution over one ACTIVE terms version and a set of
 * REALIZED proceeds. Produces CALCULATED run + allocation lines only.
 */
export async function calculateDistribution(input: {
  tenantId: string;
  fundId: string;
  termsId: string;
  proceedsIds: string[];
  asOf: string;
  calculatedBy: string;
}): Promise<{ runId: string; result: DistributionRunResult }> {
  return withAuditTransaction(
    async (tx) => {
      const [terms] = await tx
        .select()
        .from(investmentAgreementTerms)
        .where(eq(investmentAgreementTerms.id, input.termsId))
        .limit(1);
      if (!terms) throw new InvestmentWaterfallError(`terms ${input.termsId} not found`);
      if (terms.status !== "ACTIVE") {
        throw new InvestmentWaterfallError(
          `agreement terms ${terms.id} are ${terms.status}; only ACTIVE terms govern a distribution`,
        );
      }
      if (terms.fundId !== input.fundId) {
        throw new InvestmentWaterfallError("terms belong to a different fund");
      }
      const proceedsRows = await tx
        .select()
        .from(investmentRealizedProceeds)
        .where(inArray(investmentRealizedProceeds.id, input.proceedsIds));
      if (proceedsRows.length !== input.proceedsIds.length) {
        throw new InvestmentWaterfallError("one or more proceeds records were not found");
      }
      for (const p of proceedsRows) {
        if (p.status === "CANCELLED") throw new InvestmentWaterfallError(`proceeds ${p.id} is cancelled`);
        if (p.fundId !== input.fundId) throw new InvestmentWaterfallError(`proceeds ${p.id} belongs to a different fund`);
      }
      const tierRows = await tx
        .select()
        .from(investmentWaterfallTiers)
        .where(eq(investmentWaterfallTiers.termsId, terms.id));
      const { participants, calls } = await loadParticipantInputs(tx, input.fundId);
      const clawRows = await tx
        .select()
        .from(investmentClawbacks)
        .where(eq(investmentClawbacks.fundId, input.fundId));
      const clawbacks: ClawbackInput[] = clawRows
        .filter((c) => c.status !== "WAIVED" && toBig(c.amountMinor) > toBig(c.recoveredMinor))
        .map((c) => ({
          id: c.id,
          participantId: c.participantId,
          beneficiaryPartyId: c.beneficiaryPartyId,
          outstandingMinor: toBig(c.amountMinor) - toBig(c.recoveredMinor),
        }));

      // Withholding rates are READ from the referenced tax rules — the engine
      // and this service never hold a rate themselves.
      const withholding: AgreementTermsInput["withholding"] = [];
      for (const rule of terms.withholdingRule ?? []) {
        const [taxRule] = await tx
          .select()
          .from(taxDeterminationRules)
          .where(eq(taxDeterminationRules.id, rule.taxRuleId))
          .limit(1);
        if (!taxRule) {
          throw new InvestmentWaterfallError(
            `withholding references tax rule ${rule.taxRuleId} which does not exist`,
          );
        }
        const params = (taxRule.parameters ?? {}) as Record<string, unknown>;
        const rateBps = params.rateBps;
        if (typeof rateBps !== "number" || !Number.isInteger(rateBps)) {
          throw new InvestmentWaterfallError(
            `tax rule ${rule.taxRuleId} carries no integer rateBps parameter; withholding cannot be computed`,
          );
        }
        withholding.push({
          scope: (rule.scope === "PARTY" ? "PARTY" : rule.scope === "LP_DISTRIBUTIONS" ? "LP_DISTRIBUTIONS" : "ALL") as "ALL" | "LP_DISTRIBUTIONS" | "PARTY",
          taxRuleId: rule.taxRuleId,
          rateBps,
        });
      }

      const result = runInvestmentWaterfall({
        asOf: input.asOf,
        currency: terms.currency,
        terms: {
          preferredReturnBps: terms.preferredReturnBps,
          preferredCompounding: terms.preferredCompounding as AgreementTermsInput["preferredCompounding"],
          catchUpBps: terms.catchUpBps,
          carryBps: terms.carryBps,
          escrowBps: terms.escrowBps,
          roundingPolicy: terms.roundingPolicy as AgreementTermsInput["roundingPolicy"],
          residualPolicy: terms.residualPolicy as AgreementTermsInput["residualPolicy"],
          withholding,
        },
        tiers: tierRows.map((t) => ({
          sequence: t.sequence,
          tierKind: t.tierKind as TierKind,
          tierName: t.tierName,
          beneficiaryClass: t.beneficiaryClass as BeneficiaryClass,
          beneficiaryPartyId: t.beneficiaryPartyId,
          rateBps: t.rateBps,
          fixedAmountMinor: t.fixedAmountMinor === null ? null : toBig(t.fixedAmountMinor),
          capMinor: t.capMinor === null ? null : toBig(t.capMinor),
          legalBasis: t.legalBasis,
        })),
        participants,
        capitalCalls: calls,
        proceeds: proceedsRows.map((p) => ({
          id: p.id,
          eligibleMinor: toBig(p.eligibleProceedsMinor),
          realizedOn: p.realizedOn,
        })),
        clawbacks,
      });

      const runId = newId("IVRUN");
      await tx.insert(investmentDistributionRuns).values({
        id: runId,
        tenantId: input.tenantId,
        fundId: input.fundId,
        termsId: terms.id,
        proceedsIds: input.proceedsIds,
        currency: terms.currency,
        eligibleProceedsMinor: result.eligibleProceedsMinor.toString(),
        totalAllocatedMinor: result.totalAllocatedMinor.toString(),
        totalCarryMinor: result.totalCarryMinor.toString(),
        totalWithholdingMinor: result.totalWithholdingMinor.toString(),
        totalEscrowMinor: result.totalEscrowMinor.toString(),
        unallocatedMinor: result.unallocatedMinor.toString(),
        roundingAdjustments: result.roundingAdjustments.map((a) => ({
          lineRef: a.lineRef,
          adjustmentMinor: a.adjustmentMinor.toString(),
          policy: a.policy,
        })),
        explanation: result.explanation,
        engineVersion: result.engineVersion,
        reproducibilityHash: result.reproducibilityHash,
        calculationStatus: "CALCULATED",
        calculatedBy: input.calculatedBy,
      });
      for (const l of result.lines) {
        await tx.insert(investmentDistributionAllocations).values({
          id: newId("IVA"),
          runId,
          sequence: l.sequence,
          tierKind: l.tierKind,
          tierName: l.tierName,
          beneficiaryClass: l.beneficiaryClass,
          participantId: l.participantId,
          beneficiaryPartyId: l.beneficiaryPartyId,
          basisMinor: l.basisMinor.toString(),
          allocatedMinor: l.allocatedMinor.toString(),
          cumulativePriorMinor: l.cumulativePriorMinor.toString(),
          formula: l.formula,
          legalBasis: l.legalBasis,
        });
      }
      return { runId, result };
    },
    (r) => ({
      tenantId: input.tenantId,
      actorUserId: input.calculatedBy,
      action: "DISTRIBUTION_CALCULATED",
      objectType: "investment_distribution_run",
      objectId: r.runId,
      outcome: "SUCCESS",
      reason: `CALCULATION ONLY (not a payment authorization): eligible ${r.result.eligibleProceedsMinor}, allocated ${r.result.totalAllocatedMinor}, hash ${r.result.reproducibilityHash.slice(0, 12)}`,
    }),
  );
}

/** One review of the six-role quorum. Each role: one row, one principal. */
export async function reviewDistributionRun(input: {
  runId: string;
  reviewRole: DistributionReviewRole;
  decision: "APPROVED" | "REJECTED" | "CHANGES_REQUESTED";
  decidedBy: string;
  decisionRef?: string | null;
  note?: string | null;
}): Promise<DistributionRunApproval> {
  return withAuditTransaction(
    async (tx) => {
      const [run] = await tx
        .select()
        .from(investmentDistributionRuns)
        .where(eq(investmentDistributionRuns.id, input.runId))
        .limit(1);
      if (!run) throw new InvestmentWaterfallError(`run ${input.runId} not found`);
      if (run.calculationStatus === "RELEASED_FOR_EXECUTION") {
        throw new InvestmentWaterfallError("a released run cannot be re-reviewed");
      }
      if (run.calculatedBy === input.decidedBy) {
        throw new InvestmentWaterfallError(
          "segregation of duties: the calculator cannot review their own distribution",
        );
      }
      const existing = await tx
        .select()
        .from(distributionRunApprovals)
        .where(eq(distributionRunApprovals.runId, input.runId));
      for (const e of existing) {
        if (e.decidedBy === input.decidedBy && e.reviewRole !== input.reviewRole) {
          throw new InvestmentWaterfallError(
            "segregation of duties: one principal cannot hold two review roles on the same distribution",
          );
        }
      }
      const id = newId("IVAP");
      await tx.insert(distributionRunApprovals).values({
        id,
        runId: input.runId,
        reviewRole: input.reviewRole,
        decision: input.decision,
        decidedBy: input.decidedBy,
        decisionRef: input.decisionRef ?? null,
        note: input.note ?? null,
      });
      await tx
        .update(investmentDistributionRuns)
        .set({ calculationStatus: "PENDING_APPROVAL" })
        .where(eq(investmentDistributionRuns.id, input.runId));
      return {
        id,
        runId: input.runId,
        reviewRole: input.reviewRole,
        decision: input.decision,
        decidedBy: input.decidedBy,
        decisionRef: input.decisionRef ?? null,
        note: input.note ?? null,
        decidedAt: new Date(),
      } as DistributionRunApproval;
    },
    (r) => ({
      tenantId: null,
      actorUserId: input.decidedBy,
      action: "DISTRIBUTION_REVIEWED",
      objectType: "investment_distribution_run",
      objectId: r.runId,
      outcome: "SUCCESS",
      reason: `${input.reviewRole} review: ${input.decision}`,
    }),
  );
}

/**
 * Release a distribution for execution. Requires the full six-role quorum of
 * APPROVED reviews by six DISTINCT principals. Release writes:
 *   * privateFundDistributions rows (return-of-capital / gain / carry split),
 *   * append-only capital-account movements + participant balance updates,
 *   * escrow hold rows for held-back amounts,
 *   * cash_obligations (DISTRIBUTION) for net amounts — the integration with
 *     the Enterprise Cash Waterfall and Finance OS.
 * It never posts a journal and never moves money.
 */
export async function releaseDistributionRun(input: {
  runId: string;
  releasedBy: string;
  releaseRef: string;
}): Promise<{ id: string; status: string; distributionIds: string[]; obligationIds: string[] }> {
  return withAuditTransaction(
    async (tx) => {
      const [run] = await tx
        .select()
        .from(investmentDistributionRuns)
        .where(eq(investmentDistributionRuns.id, input.runId))
        .limit(1);
      if (!run) throw new InvestmentWaterfallError(`run ${input.runId} not found`);
      if (run.calculationStatus === "RELEASED_FOR_EXECUTION") {
        throw new InvestmentWaterfallError("run is already released");
      }
      const reviews = await tx
        .select()
        .from(distributionRunApprovals)
        .where(eq(distributionRunApprovals.runId, input.runId));
      const approvedByRole = new Map<string, string>();
      for (const role of DISTRIBUTION_REVIEW_ROLES) {
        const row = reviews.find((r) => r.reviewRole === role && r.decision === "APPROVED");
        if (!row) {
          throw new InvestmentWaterfallError(
            `release refused: ${role} review is missing or not APPROVED — a calculation is not a payment authorization`,
          );
        }
        approvedByRole.set(role, row.decidedBy);
      }
      const principals = [...approvedByRole.values()];
      if (new Set(principals).size !== principals.length) {
        throw new InvestmentWaterfallError(
          "release refused: the six review roles must be held by six distinct principals (maker-checker)",
        );
      }

      const allocations = await tx
        .select()
        .from(investmentDistributionAllocations)
        .where(eq(investmentDistributionAllocations.runId, input.runId))
        .orderBy(investmentDistributionAllocations.sequence);

      const distributionIds: string[] = [];
      const obligationIds: string[] = [];
      const perParticipant = new Map<
        string,
        { roc: bigint; gain: bigint; carry: bigint; net: bigint }
      >();
      for (const a of allocations) {
        if (a.tierKind === "WITHHOLDING" || a.tierKind === "CLAWBACK_OFFSET" || a.tierKind === "ESCROW_HOLDBACK") {
          continue;
        }
        if (!a.participantId) continue;
        const acc =
          perParticipant.get(a.participantId) ?? { roc: BigInt(0), gain: BigInt(0), carry: BigInt(0), net: BigInt(0) };
        const amount = toBig(a.allocatedMinor);
        acc.net += amount;
        if (a.tierKind === "RETURN_OF_CAPITAL") acc.roc += amount;
        else if (a.tierKind === "CARRIED_INTEREST" || a.tierKind === "GP_CATCH_UP") acc.carry += amount;
        else acc.gain += amount;
        perParticipant.set(a.participantId, acc);
      }

      let distNumber = 1;
      for (const [participantId, acc] of [...perParticipant.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        const distId = newId("PFD");
        distributionIds.push(distId);
        await tx.insert(privateFundDistributions).values({
          id: distId,
          tenantId: run.tenantId,
          fundId: run.fundId,
          participantId,
          distributionNumber: distNumber++,
          currency: run.currency,
          returnOfCapitalMinor: acc.roc.toString(),
          gainMinor: acc.gain.toString(),
          carriedInterestMinor: acc.carry.toString(),
          distributionDate: new Date().toISOString().slice(0, 10),
          source: `waterfall run ${run.id}`,
          status: "DECLARED",
          approvalRef: input.releaseRef,
          recordedBy: input.releasedBy,
        });
        const movements: { kind: string; amount: bigint }[] = [];
        if (acc.roc > BigInt(0)) movements.push({ kind: "RETURN_OF_CAPITAL", amount: acc.roc });
        if (acc.gain > BigInt(0)) movements.push({ kind: "GAIN_DISTRIBUTION", amount: acc.gain });
        if (acc.carry > BigInt(0)) movements.push({ kind: "CARRIED_INTEREST", amount: acc.carry });
        for (const m of movements) {
          await tx.insert(investorCapitalAccountMovements).values({
            id: newId("IVM"),
            tenantId: run.tenantId,
            participantId,
            fundId: run.fundId,
            movementKind: m.kind,
            amountMinor: m.amount.toString(),
            currency: run.currency,
            occurredOn: new Date().toISOString().slice(0, 10),
            refTable: "investment_distribution_runs",
            refId: run.id,
            evidenceRef: input.releaseRef,
            createdBy: input.releasedBy,
          });
        }
        const [p] = await tx
          .select()
          .from(privateFundParticipants)
          .where(eq(privateFundParticipants.id, participantId))
          .limit(1);
        if (p) {
          await tx
            .update(privateFundParticipants)
            .set({
              distributedMinor: (toBig(p.distributedMinor) + acc.roc + acc.gain).toString(),
              carriedInterestMinor: (toBig(p.carriedInterestMinor) + acc.carry).toString(),
              updatedAt: new Date(),
            })
            .where(eq(privateFundParticipants.id, participantId));
        }
        const obligationId = newId("CXB");
        obligationIds.push(obligationId);
        await tx.insert(cashObligations).values({
          id: obligationId,
          tenantId: run.tenantId,
          legalEntityId:
            (
              await tx
                .select({ legalEntityId: privateFunds.legalEntityId })
                .from(privateFunds)
                .where(eq(privateFunds.id, run.fundId))
                .limit(1)
            )[0]?.legalEntityId ?? "",
          currency: run.currency,
          obligationKind: "DISTRIBUTION",
          amountMinor: acc.net.toString(),
          status: "OPEN",
          incurredOn: new Date().toISOString().slice(0, 10),
          dueOn: new Date().toISOString().slice(0, 10),
          sourceSystem: "INVESTMENT_WATERFALL",
          sourceRef: run.id,
          evidenceRef: input.releaseRef,
          createdBy: input.releasedBy,
        });
      }

      // Escrow holds for held-back amounts (allocation lines of escrow tier).
      for (const a of allocations.filter((x) => x.tierKind === "ESCROW_HOLDBACK" && toBig(x.allocatedMinor) > BigInt(0))) {
        await tx.insert(investmentEscrowHolds).values({
          id: newId("IVE"),
          tenantId: run.tenantId,
          runId: run.id,
          fundId: run.fundId,
          participantId: a.participantId,
          beneficiaryPartyId: a.beneficiaryPartyId,
          amountMinor: a.allocatedMinor,
          currency: run.currency,
          reason: a.formula,
          status: "HELD",
          evidenceRef: a.evidenceRef ?? input.releaseRef,
          createdBy: input.releasedBy,
        });
      }

      await tx
        .update(investmentDistributionRuns)
        .set({
          calculationStatus: "RELEASED_FOR_EXECUTION",
          releasedBy: input.releasedBy,
          releasedAt: new Date(),
          releaseRef: input.releaseRef,
        })
        .where(eq(investmentDistributionRuns.id, input.runId));
      await tx
        .update(investmentRealizedProceeds)
        .set({ status: "ALLOCATED" })
        .where(inArray(investmentRealizedProceeds.id, run.proceedsIds));

      return {
        id: run.id,
        status: "RELEASED_FOR_EXECUTION",
        distributionIds,
        obligationIds,
      };
    },
    (r) => ({
      tenantId: null,
      actorUserId: input.releasedBy,
      action: "DISTRIBUTION_RELEASED",
      objectType: "investment_distribution_run",
      objectId: r.id,
      outcome: "SUCCESS",
      reason: `released under ${input.releaseRef} after the six-role quorum; ${r.distributionIds.length} distribution records and ${r.obligationIds.length} cash obligations created (no journal posted)`,
    }),
  );
}

/** Capital-account reconciliation: movements vs recorded balances. */
export async function reconcileCapitalAccounts(input: {
  fundId: string;
}): Promise<
  {
    participantId: string;
    paidInMinor: string;
    distributedMinor: string;
    movementDistributedMinor: string;
    agrees: boolean;
  }[]
> {
  const participants = await db
    .select()
    .from(privateFundParticipants)
    .where(eq(privateFundParticipants.fundId, input.fundId));
  const movements = await db
    .select()
    .from(investorCapitalAccountMovements)
    .where(eq(investorCapitalAccountMovements.fundId, input.fundId));
  return participants.map((p) => {
    const dist = movements
      .filter(
        (m) =>
          m.participantId === p.id &&
          ["RETURN_OF_CAPITAL", "GAIN_DISTRIBUTION"].includes(m.movementKind),
      )
      .reduce((s, m) => s + toBig(m.amountMinor), BigInt(0));
    const recorded = toBig(p.distributedMinor);
    return {
      participantId: p.id,
      paidInMinor: p.paidInMinor,
      distributedMinor: recorded.toString(),
      movementDistributedMinor: dist.toString(),
      agrees: recorded === dist,
    };
  });
}

export { INVESTMENT_ENGINE_VERSION, InvestmentWaterfallError };
export type { DistributionRunResult };
