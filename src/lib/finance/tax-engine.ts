/**
 * BEYU OS — Unified tax-integrity engine (mandate §6–§9).
 *
 * Tax events keep their own identity separate from the business event, the
 * journal, the assessment, the return and the payment; every link is a
 * reference. Idempotency keys cover the LEGALLY relevant identity (taxpayer,
 * jurisdiction + subnational, tax type, originating event, tax point) so a
 * replayed recognition creates nothing, while legally distinct obligations —
 * including Mainland Tanzania vs Zanzibar — always remain separate rows.
 *
 * Duplicate-taxation doctrine: detection is explainable and non-destructive.
 * Possible duplicates become duplicate_tax_reviews rows for authorised human
 * resolution; nothing here merges, deletes or suppresses an obligation, and
 * amount/date similarity alone is never treated as proof of duplication.
 *
 * No rate, threshold, deadline or relief is invented here: a tax event
 * either cites the versioned Tax Knowledge Engine rule that determined its
 * rate and amount, or carries an explicit authority reference. Otherwise the
 * engine returns REQUIRES_AUTHORITY. Credits are claimable once per
 * (taxpayer, origin, kind, period) and never automatically assumed
 * recoverable.
 */

import { createHash, randomUUID } from "node:crypto";
import {
  businessEvents,
  duplicateTaxReviews,
  eventStatusHistory,
  taxCreditClaims,
  taxEvents,
} from "@/db/schema";
import { and, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { currencyScale, parseNumericString, MoneyError } from "@/lib/finance/exact-money";

export type Db = NodePgDatabase<Record<string, never>>;

export type FilingStatus = "NOT_REQUIRED" | "NOT_FILED" | "PREPARED" | "SUBMITTED" | "ACCEPTED" | "REJECTED" | "AMENDED";
export type PaymentStatus =
  | "NOT_APPLICABLE"
  | "PENDING"
  | "SUBMITTED_STATUS_UNKNOWN"
  | "CONFIRMED_SETTLED"
  | "FAILED"
  | "REFUNDED";

export class TaxEngineError extends Error {
  constructor(
    message: string,
    readonly code:
      | "VALIDATION_REFUSED"
      | "REQUIRES_AUTHORITY"
      | "DUPLICATE_REFUSED"
      | "DUPLICATE_CLAIM_REFUSED"
      | "IDEMPOTENT_REPLAY"
      | "ILLEGAL_TRANSITION"
      | "EVIDENCE_REQUIRED"
      | "BOUNDARY_REFUSED"
      | "NOT_FOUND",
  ) {
    super(message);
    this.name = "TaxEngineError";
  }
}

export interface RecordTaxEventInput {
  tenantId: string;
  businessEventId: string;
  legalEntityId: string;
  jurisdictionCode: string;
  subnationalJurisdiction?: string | null;
  taxRegistrationRef?: string | null;
  taxType: string;
  taxableEventClassification: string;
  taxPointDate: string;
  reportingPeriodRef: string;
  taxBaseExact: string;
  taxAmountExact: string;
  currency: string;
  /** The versioned Tax Knowledge Engine rule that determined rate + amount. */
  rateRuleId?: string | null;
  rateRuleVersion?: number | null;
  /** Explicit authority reference when no rule row exists (REQUIRES_AUTHORITY otherwise). */
  authorityRef?: string | null;
  exemptionReliefBasis?: Record<string, unknown> | null;
  withholdingRef?: string | null;
  certificateRef?: string | null;
  createdBy: string;
  auditRef: string;
}

/**
 * Deterministic idempotency key over the legally relevant identity — NOT
 * amount or free-text similarity.
 */
export function taxEventIdempotencyKey(input: {
  tenantId: string;
  legalEntityId: string;
  jurisdictionCode: string;
  subnationalJurisdiction?: string | null;
  taxType: string;
  businessEventId: string;
  taxPointDate: string;
}): string {
  return createHash("sha256")
    .update(
      [
        input.tenantId,
        input.legalEntityId,
        input.jurisdictionCode,
        input.subnationalJurisdiction ?? "",
        input.taxType,
        input.businessEventId,
        input.taxPointDate,
      ].join("|"),
    )
    .digest("hex");
}

function assertExact(currency: string, value: string, field: string): void {
  let parsed;
  try {
    parsed = parseNumericString(value, field);
  } catch (err) {
    if (err instanceof MoneyError) throw new TaxEngineError(err.message, "VALIDATION_REFUSED");
    throw err;
  }
  if (parsed.scale > currencyScale(currency)) {
    throw new TaxEngineError(
      `${field} ${value} has more fractional digits than ${currency} ISO 4217 scale ${currencyScale(currency)}`,
      "VALIDATION_REFUSED",
    );
  }
}

/**
 * Record one taxable event. Idempotent over the legally relevant identity:
 * a replay returns the existing event (replay=true) and writes nothing.
 * Refuses to invent treatment: without a rule reference or an authority
 * reference the engine returns REQUIRES_AUTHORITY.
 */
export async function recordTaxEvent(
  db: Db,
  input: RecordTaxEventInput,
): Promise<{ id: string; replay: boolean }> {
  if (!input.taxType || !input.taxableEventClassification || !input.reportingPeriodRef) {
    throw new TaxEngineError("taxType, taxableEventClassification and reportingPeriodRef are required", "VALIDATION_REFUSED");
  }
  if (!input.rateRuleId && !input.authorityRef) {
    throw new TaxEngineError(
      "no approved rule version or authority reference: REQUIRES_AUTHORITY — rates and treatments are never invented",
      "REQUIRES_AUTHORITY",
    );
  }
  assertExact(input.currency, input.taxBaseExact, "taxBaseExact");
  assertExact(input.currency, input.taxAmountExact, "taxAmountExact");

  const origin = await db
    .select({ id: businessEvents.id, tenantId: businessEvents.tenantId, legalEntityId: businessEvents.legalEntityId })
    .from(businessEvents)
    .where(eq(businessEvents.id, input.businessEventId))
    .limit(1);
  if (!origin.length || origin[0].tenantId !== input.tenantId) {
    throw new TaxEngineError("originating business event not found in tenant", "NOT_FOUND");
  }
  if (origin[0].legalEntityId !== input.legalEntityId) {
    throw new TaxEngineError(
      "the tax event's legal entity must match its originating business event (entity-level tax records stay independent)",
      "VALIDATION_REFUSED",
    );
  }

  const idempotencyKey = taxEventIdempotencyKey(input);
  const existing = await db
    .select({ id: taxEvents.id })
    .from(taxEvents)
    .where(eq(taxEvents.idempotencyKey, idempotencyKey))
    .limit(1);
  if (existing.length) return { id: existing[0].id, replay: true };

  const id = `tevt_${randomUUID().slice(0, 12)}`;
  await db.insert(taxEvents).values({
    id,
    tenantId: input.tenantId,
    businessEventId: input.businessEventId,
    legalEntityId: input.legalEntityId,
    jurisdictionCode: input.jurisdictionCode,
    subnationalJurisdiction: input.subnationalJurisdiction ?? null,
    taxRegistrationRef: input.taxRegistrationRef ?? null,
    taxType: input.taxType,
    taxableEventClassification: input.taxableEventClassification,
    taxPointDate: input.taxPointDate,
    reportingPeriodRef: input.reportingPeriodRef,
    taxBaseExact: input.taxBaseExact,
    rateRuleId: input.rateRuleId ?? null,
    rateRuleVersion: input.rateRuleVersion ?? null,
    authorityRef: input.authorityRef ?? null,
    taxAmountExact: input.taxAmountExact,
    currency: input.currency,
    exemptionReliefBasis: input.exemptionReliefBasis ?? null,
    withholdingRef: input.withholdingRef ?? null,
    certificateRef: input.certificateRef ?? null,
    status: "DRAFT",
    idempotencyKey,
    version: 1,
    createdBy: input.createdBy,
    auditRef: input.auditRef,
    createdAt: new Date().toISOString(),
  });
  return { id, replay: false };
}

/**
 * Advance filing/payment/reconciliation status. Identity and amounts are
 * immutable; every transition lands in event_status_history first.
 *
 * Evidence rules: CONFIRMED_SETTLED REQUIRES an evidence reference (a
 * settlement is never claimed without evidence), and
 * SUBMITTED_STATUS_UNKNOWN can only resolve via an explicit status-inquiry
 * reference — a blind retry or a hopeful re-submit is refused.
 */
export async function transitionTaxEventStatus(
  db: Db,
  input: {
    taxEventId: string;
    tenantId: string;
    actorPartyId: string;
    filingStatus?: FilingStatus;
    paymentStatus?: PaymentStatus;
    reconciliationStatus?: "UNRECONCILED" | "RECONCILED" | "DISPUTED";
    reason?: string;
    evidenceRef?: string;
    statusInquiryRef?: string;
  },
): Promise<void> {
  const rows = await db.select().from(taxEvents).where(eq(taxEvents.id, input.taxEventId)).limit(1);
  const event = rows[0] as
    | {
        id: string;
        tenantId: string;
        status: string;
        filingStatus: FilingStatus;
        paymentStatus: PaymentStatus;
        reconciliationStatus: string;
        version: number;
      }
    | undefined;
  if (!event || event.tenantId !== input.tenantId) {
    throw new TaxEngineError("tax event not found in tenant", "NOT_FOUND");
  }
  if (!input.actorPartyId) {
    throw new TaxEngineError("a status transition requires an accountable actor", "BOUNDARY_REFUSED");
  }
  const nextPayment = input.paymentStatus ?? event.paymentStatus;
  if (nextPayment === "CONFIRMED_SETTLED" && !input.evidenceRef) {
    throw new TaxEngineError(
      "CONFIRMED_SETTLED requires settlement evidence — a payment is never claimed settled without it",
      "EVIDENCE_REQUIRED",
    );
  }
  if (event.paymentStatus === "SUBMITTED_STATUS_UNKNOWN" && nextPayment !== event.paymentStatus) {
    if (!input.statusInquiryRef) {
      throw new TaxEngineError(
        "an unknown payment outcome can only change via a bank or tax-authority status inquiry — never a blind retry",
        "BOUNDARY_REFUSED",
      );
    }
  }
  const now = new Date().toISOString();
  const transitions: Array<[string, string]> = [];
  if (input.filingStatus && input.filingStatus !== event.filingStatus) {
    transitions.push(["FILING", `${event.filingStatus}->${input.filingStatus}`]);
  }
  if (nextPayment !== event.paymentStatus) transitions.push(["PAYMENT", `${event.paymentStatus}->${nextPayment}`]);
  if (input.reconciliationStatus && input.reconciliationStatus !== event.reconciliationStatus) {
    transitions.push(["RECONCILIATION", `${event.reconciliationStatus}->${input.reconciliationStatus}`]);
  }
  if (!transitions.length) {
    throw new TaxEngineError("no status change requested", "ILLEGAL_TRANSITION");
  }
  for (const [axis, to] of transitions) {
    await db.insert(eventStatusHistory).values({
      id: randomUUID(),
      tenantId: input.tenantId,
      domain: "TAX_EVENT",
      eventId: event.id,
      fromStatus: axis,
      toStatus: to,
      actorPartyId: input.actorPartyId,
      reason: input.reason ?? null,
      evidenceRef: input.evidenceRef ?? input.statusInquiryRef ?? null,
      createdAt: now,
    });
  }
  await db
    .update(taxEvents)
    .set({
      filingStatus: input.filingStatus ?? event.filingStatus,
      paymentStatus: nextPayment,
      reconciliationStatus: input.reconciliationStatus ?? event.reconciliationStatus,
      version: event.version + 1,
    })
    .where(eq(taxEvents.id, event.id));
}

export interface ClaimTaxCreditInput {
  tenantId: string;
  legalEntityId: string;
  creditKind: "INPUT_VAT" | "WITHHOLDING" | "ADVANCE_TAX" | "REFUND" | "EXEMPTION_RELIEF" | "OTHER";
  originTaxEventId: string;
  reportingPeriodRef: string;
  claimedAmountExact: string;
  currency: string;
  /** The legal basis text. Without it, claims are refused. */
  basisText: string;
  eligibilityRuleRef?: string | null;
  /** Explicit authority when no eligibility rule is cited. */
  authorityRef?: string | null;
  certificateRef?: string | null;
  evidenceDocumentIds?: string[];
  createdBy: string;
  auditRef: string;
}

/**
 * Claim a tax credit, withholding or relief exactly once per
 * (taxpayer, origin, kind, period). A second claim is refused with the
 * existing claim's identity — never silently merged, never allowed.
 * Recovery is never assumed: without eligibility evidence the claim stays a
 * DRAFT review object and the call returns REQUIRES_AUTHORITY.
 */
export async function claimTaxCredit(
  db: Db,
  input: ClaimTaxCreditInput,
): Promise<{ id: string; status: string; replay: boolean }> {
  if (!input.basisText || !input.reportingPeriodRef) {
    throw new TaxEngineError("basisText and reportingPeriodRef are required", "VALIDATION_REFUSED");
  }
  assertExact(input.currency, input.claimedAmountExact, "claimedAmountExact");
  const originRows = await db
    .select({ id: taxEvents.id, tenantId: taxEvents.tenantId })
    .from(taxEvents)
    .where(eq(taxEvents.id, input.originTaxEventId))
    .limit(1);
  if (!originRows.length || originRows[0].tenantId !== input.tenantId) {
    throw new TaxEngineError("originating tax event not found in tenant", "NOT_FOUND");
  }

  const existing = await db
    .select({ id: taxCreditClaims.id, status: taxCreditClaims.status })
    .from(taxCreditClaims)
    .where(
      and(
        eq(taxCreditClaims.tenantId, input.tenantId),
        eq(taxCreditClaims.legalEntityId, input.legalEntityId),
        eq(taxCreditClaims.creditKind, input.creditKind),
        eq(taxCreditClaims.originTaxEventId, input.originTaxEventId),
        eq(taxCreditClaims.reportingPeriodRef, input.reportingPeriodRef),
      ),
    )
    .limit(1);
  if (existing.length) {
    return { id: existing[0].id, status: existing[0].status, replay: true };
  }

  const hasEligibility = Boolean(input.eligibilityRuleRef || input.authorityRef);
  const id = `tcc_${randomUUID().slice(0, 12)}`;
  await db.insert(taxCreditClaims).values({
    id,
    tenantId: input.tenantId,
    legalEntityId: input.legalEntityId,
    creditKind: input.creditKind,
    originTaxEventId: input.originTaxEventId,
    reportingPeriodRef: input.reportingPeriodRef,
    claimedAmountExact: input.claimedAmountExact,
    currency: input.currency,
    basisText: input.basisText,
    eligibilityRuleRef: input.eligibilityRuleRef ?? null,
    certificateRef: input.certificateRef ?? null,
    evidenceDocumentIds: input.evidenceDocumentIds ?? [],
    status: hasEligibility ? "UNDER_REVIEW" : "DRAFT",
    createdBy: input.createdBy,
    auditRef: input.auditRef,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  if (!hasEligibility) {
    throw new TaxEngineError(
      `credit claim ${id} recorded as DRAFT: no eligibility rule or authority reference — REQUIRES_AUTHORITY before it can be claimed`,
      "REQUIRES_AUTHORITY",
    );
  }
  return { id, status: "UNDER_REVIEW", replay: false };
}

export interface DuplicateCandidate {
  reviewId: string;
  candidateRefs: string[];
  ruleBasis: string;
  matchBasis: Record<string, unknown>;
  confidence: "EXACT_IDENTITY" | "HIGH" | "MEDIUM" | "LOW";
}

/**
 * Detect possible duplicate taxable events EXPLAINABLY and non-destructively.
 *
 * Identity-key overlap (same taxpayer, jurisdiction, subnational, tax type,
 * tax point, different rows) → HIGH. Same taxpayer/jurisdiction/type/period
 * with equal amounts but different legal identities → MEDIUM at most, and the
 * matchBasis records that amount equality is only a signal. Nothing is
 * merged or suppressed; each candidate pair becomes an OPEN
 * duplicate_tax_reviews row for authorised human resolution. Already-open
 * reviews for the same pair are not duplicated.
 */
export async function detectDuplicateTaxCandidates(
  db: Db,
  input: { tenantId: string; actorRef?: string },
): Promise<DuplicateCandidate[]> {
  const rows = await db.select().from(taxEvents).where(eq(taxEvents.tenantId, input.tenantId)).limit(2000);
  const results: DuplicateCandidate[] = [];
  const seenPairs = new Set<string>();
  const open = await db
    .select({ id: duplicateTaxReviews.id, candidateRefs: duplicateTaxReviews.candidateRefs })
    .from(duplicateTaxReviews)
    .where(
      and(
        eq(duplicateTaxReviews.tenantId, input.tenantId),
        eq(duplicateTaxReviews.domain, "TAX_EVENT"),
        eq(duplicateTaxReviews.status, "OPEN"),
      ),
    );
  for (const r of open) {
    const refs = [...(r.candidateRefs ?? [])].sort();
    if (refs.length === 2) seenPairs.add(refs.join("~"));
  }

  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i]!;
      const b = rows[j]!;
      if (a.supersedesTaxEventId === b.id || b.supersedesTaxEventId === a.id) continue;
      const sameEntity = a.legalEntityId === b.legalEntityId;
      const sameJurisdiction = a.jurisdictionCode === b.jurisdictionCode;
      const sameSubnational = (a.subnationalJurisdiction ?? null) === (b.subnationalJurisdiction ?? null);
      const sameType = a.taxType === b.taxType;
      const samePoint = a.taxPointDate === b.taxPointDate;
      const samePeriod = a.reportingPeriodRef === b.reportingPeriodRef;
      const sameAmount = String(a.taxAmountExact) === String(b.taxAmountExact) && a.currency === b.currency;

      let confidence: DuplicateCandidate["confidence"] | null = null;
      let ruleBasis = "";
      const matchBasis: Record<string, unknown> = {
        sameEntity,
        sameJurisdiction,
        sameSubnational,
        sameType,
        sameTaxPoint: samePoint,
        samePeriod,
        sameAmount,
        amountSimilarityIsEvidenceOnly: true,
      };
      if (sameEntity && sameJurisdiction && sameSubnational && sameType && samePoint) {
        confidence = "HIGH";
        ruleBasis = "IDENTITY_OVERLAP_SAME_TAX_POINT";
      } else if (sameEntity && sameJurisdiction && sameSubnational && sameType && samePeriod && sameAmount) {
        confidence = "MEDIUM";
        ruleBasis = "AMOUNT_AND_PERIOD_SIGNAL_ONLY";
      }
      if (!confidence) continue;
      const refs = [String(a.id), String(b.id)].sort();
      const pairKey = refs.join("~");
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      const reviewId = `dtr_${randomUUID().slice(0, 12)}`;
      await db.insert(duplicateTaxReviews).values({
        id: reviewId,
        tenantId: input.tenantId,
        domain: "TAX_EVENT",
        candidateRefs: refs,
        ruleBasis,
        matchBasis,
        confidence,
        status: "OPEN",
        detectedBy: input.actorRef ?? "ENGINE",
        detectedAt: new Date().toISOString(),
      });
      results.push({ reviewId, candidateRefs: refs, ruleBasis, matchBasis, confidence });
    }
  }
  return results;
}

/**
 * Human resolution of a duplicate review. RESOLVED_DUPLICATE records the
 * decision and its evidence — it never deletes, merges or suppresses the
 * underlying tax events (correction happens through governed superseding
 * events outside this engine).
 */
export async function resolveDuplicateReview(
  db: Db,
  input: {
    reviewId: string;
    tenantId: string;
    resolvedBy: string;
    resolution: "RESOLVED_DISTINCT" | "RESOLVED_DUPLICATE" | "ESCALATED";
    resolutionNote: string;
    evidenceRefs?: string[];
  },
): Promise<void> {
  if (!input.resolvedBy || !input.resolutionNote) {
    throw new TaxEngineError("resolution requires who resolved it and why", "VALIDATION_REFUSED");
  }
  const rows = await db
    .select({ id: duplicateTaxReviews.id, tenantId: duplicateTaxReviews.tenantId })
    .from(duplicateTaxReviews)
    .where(eq(duplicateTaxReviews.id, input.reviewId))
    .limit(1);
  if (!rows.length || rows[0].tenantId !== input.tenantId) {
    throw new TaxEngineError("duplicate review not found in tenant", "NOT_FOUND");
  }
  await db
    .update(duplicateTaxReviews)
    .set({
      status: input.resolution,
      resolvedBy: input.resolvedBy,
      resolvedAt: new Date().toISOString(),
      resolutionNote: input.resolutionNote,
      evidenceRefs: input.evidenceRefs ?? [],
    })
    .where(eq(duplicateTaxReviews.id, input.reviewId));
}
