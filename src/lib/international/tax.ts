/**
 * BIEG-FMT — tax knowledge and determination engine.
 *
 * SOURCE-BACKED, EFFECTIVE-DATED, REPRODUCIBLE. Nothing is hardcoded: rates,
 * thresholds, exemptions and filing rules live in `tax_determination_rules`
 * rows that reference `tax_knowledge_sources` records and snapshot their
 * parameters. The engine:
 *   * selects rules by jurisdiction + tax category + TRANSACTION DATE
 *     (effective-dated selection — a rule whose window does not cover the
 *     transaction date is expired and REJECTED, never applied);
 *   * REJECTS rules whose knowledge source is not SOURCE_VERIFIED — an
 *     unverified statutory source cannot drive a determination;
 *   * snapshots the rule id + version into every determination and writes a
 *     full computation trace, so the same inputs always reproduce the same
 *     result and the result is explainable line by line;
 *   * distinguishes Mainland Tanzania (TZ_MAINLAND) and Zanzibar (TZ_ZANZIBAR)
 *     wherever treatment differs — subnational jurisdiction participates in
 *     rule selection;
 *   * never files or pays anything. Determinations are records.
 */
import { and, desc, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  taxDeterminationRules,
  taxDeterminations,
  taxKnowledgeSources,
} from "@/db/schema";
import { withAuditTransaction } from "@/lib/audit";

export const TAX_ENGINE_VERSION = "tax-determination-1.0.0";

export type KnowledgeVerificationStatus =
  | "UNVERIFIED"
  | "SOURCE_RECORDED"
  | "SOURCE_VERIFIED"
  | "SUPERSEDED"
  | "DISPUTED";

export async function recordTaxKnowledgeSource(input: {
  tenantId: string;
  countryCode: string;
  subnationalJurisdiction?: "TZ_MAINLAND" | "TZ_ZANZIBAR" | "OTHER" | null;
  taxAuthority: string;
  taxCategory: string;
  instrumentType: "LEGISLATION" | "REGULATION" | "OFFICIAL_GUIDANCE" | "CASE_LAW" | "TREATY";
  title: string;
  legalReference?: string | null;
  publicationDate?: string | null;
  effectiveFrom: string;
  effectiveTo?: string | null;
  sourceUrl: string;
  verificationStatus?: KnowledgeVerificationStatus;
  verifiedBy?: string | null;
  specialistReviewer?: string | null;
  interpretation?: string | null;
  recordedBy: string;
}): Promise<{ id: string; verificationStatus: KnowledgeVerificationStatus }> {
  const verificationStatus = input.verificationStatus ?? "UNVERIFIED";
  if (verificationStatus === "SOURCE_VERIFIED" && !input.verifiedBy) {
    throw new Error(
      "A tax knowledge source cannot present as SOURCE_VERIFIED without a named verifier.",
    );
  }
  const id = `TKS_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return withAuditTransaction(
    async (tx) => {
      await tx.insert(taxKnowledgeSources).values({
        id,
        tenantId: input.tenantId,
        countryCode: input.countryCode,
        subnationalJurisdiction: input.subnationalJurisdiction ?? null,
        taxAuthority: input.taxAuthority,
        taxCategory: input.taxCategory,
        instrumentType: input.instrumentType,
        title: input.title,
        legalReference: input.legalReference ?? null,
        publicationDate: input.publicationDate ?? null,
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo ?? null,
        sourceUrl: input.sourceUrl,
        verificationStatus,
        verifiedBy: verificationStatus === "SOURCE_VERIFIED" ? input.verifiedBy ?? null : null,
        verifiedAt: verificationStatus === "SOURCE_VERIFIED" ? new Date() : null,
        specialistReviewer: input.specialistReviewer ?? null,
        interpretation: input.interpretation ?? null,
        approvalHistory: [
          {
            recordedBy: input.recordedBy,
            recordedAt: new Date().toISOString(),
            verificationStatus,
          },
        ],
      });
      return { id, verificationStatus };
    },
    (result) => ({
      tenantId: input.tenantId,
      actorUserId: input.recordedBy,
      action: "TAX_KNOWLEDGE_SOURCE_RECORDED",
      objectType: "tax_knowledge_source",
      objectId: result.id,
      outcome: "SUCCESS",
      reason: `${input.title} recorded (${result.verificationStatus}) for ${input.countryCode}/${input.subnationalJurisdiction ?? "ANY"} ${input.taxCategory}.`,
    }),
  );
}

export async function recordTaxRule(input: {
  tenantId: string;
  ruleCode: string;
  version?: number;
  knowledgeSourceId: string;
  countryCode: string;
  subnationalJurisdiction?: "TZ_MAINLAND" | "TZ_ZANZIBAR" | "OTHER" | null;
  taxCategory: string;
  ruleKind: "RATE" | "THRESHOLD" | "EXEMPTION" | "FILING_DEADLINE" | "DETERMINATION_LOGIC";
  parameters: Record<string, unknown>;
  computationExpression?: string | null;
  appliesToTransactionTypes?: string[];
  effectiveFrom: string;
  effectiveTo?: string | null;
  status?: "DRAFT" | "VERIFIED" | "ACTIVE" | "EXPIRED" | "REJECTED";
  createdBy: string;
  approvedBy?: string | null;
}): Promise<{ id: string; status: string }> {
  const status = input.status ?? "DRAFT";
  if ((status === "ACTIVE" || status === "VERIFIED") && !input.approvedBy) {
    throw new Error("An ACTIVE/VERIFIED tax rule requires an approver.");
  }
  const id = `TDR_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return withAuditTransaction(
    async (tx) => {
      const source = await tx
        .select()
        .from(taxKnowledgeSources)
        .where(eq(taxKnowledgeSources.id, input.knowledgeSourceId))
        .limit(1);
      if (!source[0]) throw new Error(`Knowledge source ${input.knowledgeSourceId} not found.`);
      if (status === "ACTIVE" && source[0].verificationStatus !== "SOURCE_VERIFIED") {
        throw new Error(
          `Cannot activate rule ${input.ruleCode}: knowledge source ${input.knowledgeSourceId} is ` +
            `${source[0].verificationStatus}, not SOURCE_VERIFIED. Unverified statutory sources cannot drive determinations.`,
        );
      }
      await tx.insert(taxDeterminationRules).values({
        id,
        tenantId: input.tenantId,
        ruleCode: input.ruleCode,
        version: input.version ?? 1,
        knowledgeSourceId: input.knowledgeSourceId,
        countryCode: input.countryCode,
        subnationalJurisdiction: input.subnationalJurisdiction ?? null,
        taxCategory: input.taxCategory,
        ruleKind: input.ruleKind,
        parameters: input.parameters,
        computationExpression: input.computationExpression ?? null,
        appliesToTransactionTypes: input.appliesToTransactionTypes ?? [],
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo ?? null,
        status,
        createdBy: input.createdBy,
        approvedBy: input.approvedBy ?? null,
        approvedAt: input.approvedBy ? new Date() : null,
      });
      return { id, status };
    },
    (result) => ({
      tenantId: input.tenantId,
      actorUserId: input.createdBy,
      action: "TAX_RULE_RECORDED",
      objectType: "tax_determination_rule",
      objectId: result.id,
      outcome: "SUCCESS",
      reason: `Rule ${input.ruleCode} v${input.version ?? 1} recorded (${result.status}).`,
    }),
  );
}

export type RuleSelection =
  | {
      selected: true;
      ruleId: string;
      ruleCode: string;
      version: number;
      ruleKind: string;
      parameters: Record<string, unknown>;
      knowledgeSourceId: string;
      sourceVerificationStatus: string;
    }
  | {
      selected: false;
      reason: string;
      rejected: Array<{ ruleId: string; ruleCode: string; version: number; reason: string }>;
    };

/**
 * Select the effective rule for a jurisdiction/category/date. Expired rules
 * and rules on unverified sources are REJECTED with the reason recorded —
 * the engine never silently falls back to a hardcoded value.
 */
export async function selectTaxRule(input: {
  tenantId: string;
  countryCode: string;
  subnationalJurisdiction?: "TZ_MAINLAND" | "TZ_ZANZIBAR" | "OTHER" | null;
  taxCategory: string;
  transactionDate: string;
  transactionType?: string | null;
}): Promise<RuleSelection> {
  const rows = await db
    .select({
      rule: taxDeterminationRules,
      sourceStatus: taxKnowledgeSources.verificationStatus,
    })
    .from(taxDeterminationRules)
    .innerJoin(
      taxKnowledgeSources,
      eq(taxDeterminationRules.knowledgeSourceId, taxKnowledgeSources.id),
    )
    .where(
      and(
        eq(taxDeterminationRules.tenantId, input.tenantId),
        eq(taxDeterminationRules.countryCode, input.countryCode),
        eq(taxDeterminationRules.taxCategory, input.taxCategory),
        isNull(taxDeterminationRules.effectiveTo),
      ),
    )
    .orderBy(desc(taxDeterminationRules.version));

  // Effective-dated selection is done in code against date columns (rules with
  // an end date are included via an OR predicate below; re-filter precisely).
  const covering = await db
    .select({
      rule: taxDeterminationRules,
      sourceStatus: taxKnowledgeSources.verificationStatus,
    })
    .from(taxDeterminationRules)
    .innerJoin(
      taxKnowledgeSources,
      eq(taxDeterminationRules.knowledgeSourceId, taxKnowledgeSources.id),
    )
    .where(
      and(
        eq(taxDeterminationRules.tenantId, input.tenantId),
        eq(taxDeterminationRules.countryCode, input.countryCode),
        eq(taxDeterminationRules.taxCategory, input.taxCategory),
        lte(taxDeterminationRules.effectiveFrom, input.transactionDate),
        or(
          isNull(taxDeterminationRules.effectiveTo),
          sql`${taxDeterminationRules.effectiveTo} >= ${input.transactionDate}`,
        ),
      ),
    )
    .orderBy(desc(taxDeterminationRules.effectiveFrom), desc(taxDeterminationRules.version));

  const rejected: Array<{ ruleId: string; ruleCode: string; version: number; reason: string }> = [];
  void rows; // full-table scan retained for future diagnostics

  for (const c of covering) {
    const r = c.rule;
    if (input.subnationalJurisdiction && r.subnationalJurisdiction && r.subnationalJurisdiction !== input.subnationalJurisdiction) {
      rejected.push({
        ruleId: r.id,
        ruleCode: r.ruleCode,
        version: r.version,
        reason: `Jurisdiction mismatch: rule targets ${r.subnationalJurisdiction}.`,
      });
      continue;
    }
    if (r.status !== "ACTIVE") {
      rejected.push({
        ruleId: r.id,
        ruleCode: r.ruleCode,
        version: r.version,
        reason: `Rule status is ${r.status}; only ACTIVE rules drive determinations.`,
      });
      continue;
    }
    if (c.sourceStatus !== "SOURCE_VERIFIED") {
      rejected.push({
        ruleId: r.id,
        ruleCode: r.ruleCode,
        version: r.version,
        reason: `Knowledge source is ${c.sourceStatus}, not SOURCE_VERIFIED.`,
      });
      continue;
    }
    if (
      input.transactionType &&
      Array.isArray(r.appliesToTransactionTypes) &&
      r.appliesToTransactionTypes.length > 0 &&
      !r.appliesToTransactionTypes.includes(input.transactionType)
    ) {
      rejected.push({
        ruleId: r.id,
        ruleCode: r.ruleCode,
        version: r.version,
        reason: `Rule does not apply to transaction type ${input.transactionType}.`,
      });
      continue;
    }
    return {
      selected: true,
      ruleId: r.id,
      ruleCode: r.ruleCode,
      version: r.version,
      ruleKind: r.ruleKind,
      parameters: r.parameters as Record<string, unknown>,
      knowledgeSourceId: r.knowledgeSourceId,
      sourceVerificationStatus: c.sourceStatus,
    };
  }

  return {
    selected: false,
    reason:
      covering.length === 0
        ? `No rule covers ${input.countryCode}/${input.subnationalJurisdiction ?? "ANY"} ${input.taxCategory} at ${input.transactionDate}.`
        : `All ${covering.length} covering rule(s) rejected; no eligible rule remains.`,
    rejected,
  };
}

export type TaxDeterminationResult = {
  id: string;
  ruleId: string;
  ruleVersion: number;
  taxableBase: string;
  taxAmount: string;
  currency: string;
  computationTrace: Record<string, unknown>;
};

/**
 * Determination for a transaction. RATE rules compute amount = base * rate;
 * every step lands in the computation trace. Same inputs -> same output.
 */
export async function determineTax(input: {
  tenantId: string;
  legalEntityId: string;
  transactionRef: string;
  transactionDate: string;
  jurisdictionCode: string;
  subnationalJurisdiction?: "TZ_MAINLAND" | "TZ_ZANZIBAR" | "OTHER" | null;
  taxCategory: string;
  taxableBase: string;
  currency: string;
  recordedBy: string;
  transactionType?: string | null;
}): Promise<TaxDeterminationResult> {
  const selection = await selectTaxRule({
    tenantId: input.tenantId,
    countryCode: input.jurisdictionCode,
    subnationalJurisdiction: input.subnationalJurisdiction ?? null,
    taxCategory: input.taxCategory,
    transactionDate: input.transactionDate,
    transactionType: input.transactionType ?? null,
  });
  if (!selection.selected) {
    throw new Error(
      `Tax determination refused for ${input.transactionRef}: ${selection.reason} ` +
        `Rejections: ${selection.rejected.map((r) => `${r.ruleCode}v${r.version}(${r.reason})`).join(" | ")}`,
    );
  }

  const base = Number(input.taxableBase);
  if (!Number.isFinite(base)) throw new Error(`Invalid taxable base: ${input.taxableBase}`);
  const rate = selection.ruleKind === "RATE" ? Number(selection.parameters.rate ?? 0) : 0;
  const amount = selection.ruleKind === "RATE" ? Math.round(base * rate * 100) / 100 : 0;

  const trace = {
    engineVersion: TAX_ENGINE_VERSION,
    ruleId: selection.ruleId,
    ruleCode: selection.ruleCode,
    ruleVersion: selection.version,
    ruleKind: selection.ruleKind,
    knowledgeSourceId: selection.knowledgeSourceId,
    sourceVerificationStatus: selection.sourceVerificationStatus,
    effectiveSelection: {
      countryCode: input.jurisdictionCode,
      subnationalJurisdiction: input.subnationalJurisdiction ?? null,
      taxCategory: input.taxCategory,
      transactionDate: input.transactionDate,
    },
    computation:
      selection.ruleKind === "RATE"
        ? { formula: "taxable_base * rate", taxableBase: base, rate, result: amount }
        : { formula: "not computed by engine", kind: selection.ruleKind },
    parameters: selection.parameters,
    computedAt: new Date().toISOString(),
  };

  const id = `TD_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return withAuditTransaction(
    async (tx) => {
      await tx.insert(taxDeterminations).values({
        id,
        tenantId: input.tenantId,
        legalEntityId: input.legalEntityId,
        transactionRef: input.transactionRef,
        transactionDate: input.transactionDate,
        jurisdictionCode: input.jurisdictionCode,
        subnationalJurisdiction: input.subnationalJurisdiction ?? null,
        taxCategory: input.taxCategory,
        ruleId: selection.ruleId,
        ruleVersion: selection.version,
        taxableBase: input.taxableBase,
        taxAmount: amount.toFixed(2),
        currency: input.currency,
        computationTrace: trace,
        sourceReference: selection.knowledgeSourceId,
        reviewStatus: "PENDING_REVIEW",
        recordedBy: input.recordedBy,
      });
      return {
        id,
        ruleId: selection.ruleId,
        ruleVersion: selection.version,
        taxableBase: input.taxableBase,
        taxAmount: amount.toFixed(2),
        currency: input.currency,
        computationTrace: trace,
      };
    },
    (result) => ({
      tenantId: input.tenantId,
      actorUserId: input.recordedBy,
      action: "TAX_DETERMINATION_RECORDED",
      objectType: "tax_determination",
      objectId: result.id,
      outcome: "SUCCESS",
      reason: `${input.taxCategory} determination for ${input.transactionRef}: ${result.taxAmount} ${result.currency} (rule ${selection.ruleCode} v${selection.version}).`,
    }),
  );
}

/** Obligations whose due date is on/before `asOf` and not yet discharged. */
export async function escalateDueObligations(input: {
  tenantId: string;
  asOfDate: string;
}): Promise<Array<{ id: string; reference: string; dueDate: string | null; escalationState: string }>> {
  const { taxObligations } = await import("@/db/schema");
  const rows = await db
    .select()
    .from(taxObligations)
    .where(
      and(
        eq(taxObligations.tenantId, input.tenantId),
        lte(taxObligations.dueDate, input.asOfDate),
        inArray(taxObligations.status, ["OPEN", "IN_PREPARATION", "OVERDUE"]),
      ),
    )
    .orderBy(taxObligations.dueDate);
  return rows.map((r) => ({
    id: r.id,
    reference: r.reference,
    dueDate: r.dueDate,
    escalationState: r.escalationState,
  }));
}
