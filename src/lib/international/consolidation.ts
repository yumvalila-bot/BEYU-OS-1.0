/**
 * BIEG-FMT — consolidation scope and readiness engine (IFRS 10).
 *
 * SCOPE IS CONTROL-BASED, NEVER PERCENTAGE-BASED.
 * `determineConsolidationScope` reads the governed consolidation scope
 * register and GATES every line-by-line consolidation on an APPROVED control
 * assessment that covers the effective date (see control-assessment.ts). An
 * entity whose register row claims FULL_LINE_BY_LINE but whose control is not
 * established is EXCLUDED from consolidation and reported as a critical
 * scope/control mismatch — the claim and the evidence disagree, and the engine
 * refuses to paper over that.
 *
 * THE BEYU FOUNDATION (and any SEPARATELY_ASSESSED_NON_PROFIT) is never
 * auto-consolidated. Its treatment is SEPARATE_ASSESSMENT: inclusion or
 * exclusion must come from a documented legal and accounting assessment of
 * actual rights, control and facts.
 *
 * READINESS GATE. `validateConsolidationReadiness` refuses to declare a
 * consolidation ready while critical validation failures exist:
 *   * scope rows whose control basis is not established;
 *   * intercompany transactions between in-scope entities that are unmatched,
 *     disputed or carry a reconciliation difference (they must remain
 *     VISIBLE, never silently eliminated);
 *   * consolidated entities with no approved reporting profile.
 *
 * REPRODUCIBILITY. Every run of the validator over the same inputs yields the
 * same `reproducibilityHash` (sha256 over the canonical decision set), so a
 * consolidation result can be re-derived and audited against its recorded
 * scope decisions and intercompany state.
 */
import { createHash } from "node:crypto";
import { and, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  consolidationScopeRegister,
  entityReportingProfiles,
  intercompanyTransactions,
  legalEntities,
  nonControllingInterests,
} from "@/db/schema";
import { effectiveControlConclusion } from "./control-assessment";

export const CONSOLIDATION_SCOPE_VERSION = "consolidation-scope-1.0.0";

export type ScopeLineDecision = {
  investeeEntityId: string;
  legalName: string | null;
  registerRowId: string | null;
  investmentClassification: string;
  registerTreatment: string;
  effectiveTreatment:
    | "FULL_LINE_BY_LINE"
    | "EQUITY_METHOD"
    | "PROPORTIONATE"
    | "NOT_CONSOLIDATED"
    | "SEPARATE_ASSESSMENT"
    | "REQUIRES_HUMAN_REVIEW";
  consolidated: boolean;
  controlAssessmentId: string | null;
  controlConclusion: string;
  reason: string;
  nciPct: string | null;
};

export type ConsolidationScope = {
  parentEntityId: string;
  asOfDate: string;
  decisions: ScopeLineDecision[];
  /** Children of the parent with no scope-register row at all: facts that
   *  must be assessed, never silently included or excluded. */
  unassessedInvestees: Array<{ legalEntityId: string; legalName: string | null; reason: string }>;
  /** Register rows whose claims are not supported by established control. */
  scopeControlMismatches: Array<{ investeeEntityId: string; registerRowId: string; detail: string }>;
};

export async function determineConsolidationScope(input: {
  tenantId: string;
  parentEntityId: string;
  asOfDate: string;
}): Promise<ConsolidationScope> {
  const rows = await db
    .select()
    .from(consolidationScopeRegister)
    .where(
      and(
        eq(consolidationScopeRegister.tenantId, input.tenantId),
        eq(consolidationScopeRegister.parentEntityId, input.parentEntityId),
        eq(consolidationScopeRegister.status, "ACTIVE"),
        lte(consolidationScopeRegister.effectiveFrom, input.asOfDate),
        or(
          isNull(consolidationScopeRegister.effectiveTo),
          sql`${consolidationScopeRegister.effectiveTo} >= ${input.asOfDate}`,
        ),
      ),
    )
    .orderBy(consolidationScopeRegister.investeeEntityId);

  const decisions: ScopeLineDecision[] = [];
  const scopeControlMismatches: ConsolidationScope["scopeControlMismatches"] = [];

  for (const row of rows) {
    const nciRows = await db
      .select()
      .from(nonControllingInterests)
      .where(eq(nonControllingInterests.scopeRegisterId, row.id));
    const nci = nciRows[0] ?? null;

    const names = await db
      .select({ id: legalEntities.id, name: legalEntities.legalName })
      .from(legalEntities)
      .where(eq(legalEntities.id, row.investeeEntityId))
      .limit(1);
    const legalName = names[0]?.name ?? null;

    const base = {
      investeeEntityId: row.investeeEntityId,
      legalName,
      registerRowId: row.id,
      investmentClassification: row.investmentClassification,
      registerTreatment: row.consolidationTreatment,
      controlAssessmentId: row.controlAssessmentId,
      nciPct: nci?.nciPct ?? null,
    };

    if (row.consolidationTreatment === "SEPARATE_ASSESSMENT") {
      decisions.push({
        ...base,
        effectiveTreatment: "SEPARATE_ASSESSMENT",
        consolidated: false,
        controlConclusion: "SEPARATE_ASSESSMENT",
        reason:
          "Separately assessed non-profit (or separately assessed entity). Never auto-consolidated: " +
          "inclusion requires a documented IFRS 10 assessment of actual legal rights, control and facts.",
      });
      continue;
    }

    if (row.consolidationTreatment === "NOT_CONSOLIDATED") {
      decisions.push({
        ...base,
        effectiveTreatment: "NOT_CONSOLIDATED",
        consolidated: false,
        controlConclusion: "NOT_CONSOLIDATED",
        reason: "Register records NOT_CONSOLIDATED; exclusion is the governed decision on file.",
      });
      continue;
    }

    if (row.consolidationTreatment === "REQUIRES_HUMAN_REVIEW") {
      decisions.push({
        ...base,
        effectiveTreatment: "REQUIRES_HUMAN_REVIEW",
        consolidated: false,
        controlConclusion: "REQUIRES_HUMAN_REVIEW",
        reason: "Investment classification is still under governed human review; not consolidated.",
      });
      continue;
    }

    // FULL_LINE_BY_LINE / EQUITY_METHOD / PROPORTIONATE: gate on control.
    const control = row.controlAssessmentId
      ? await effectiveControlConclusion({
          tenantId: input.tenantId,
          investorEntityId: input.parentEntityId,
          investeeEntityId: row.investeeEntityId,
          asOfDate: input.asOfDate,
        })
      : {
          established: false,
          conclusion: "REQUIRES_HUMAN_REVIEW",
          assessmentId: null,
          reason: "Scope register row references no control assessment at all.",
        };

    const treatmentOk =
      (row.consolidationTreatment === "FULL_LINE_BY_LINE" && control.conclusion === "CONTROL") ||
      (row.consolidationTreatment === "EQUITY_METHOD" &&
        (control.conclusion === "SIGNIFICANT_INFLUENCE" ||
          control.conclusion === "JOINT_CONTROL")) ||
      (row.consolidationTreatment === "PROPORTIONATE" && control.conclusion === "JOINT_CONTROL");

    if (treatmentOk && control.established) {
      decisions.push({
        ...base,
        effectiveTreatment: row.consolidationTreatment as ScopeLineDecision["effectiveTreatment"],
        consolidated: true,
        controlConclusion: control.conclusion,
        reason: control.reason,
      });
    } else {
      scopeControlMismatches.push({
        investeeEntityId: row.investeeEntityId,
        registerRowId: row.id,
        detail:
          `Register claims ${row.consolidationTreatment} but the approved control conclusion is ` +
          `${control.conclusion} (${control.reason})`,
      });
      decisions.push({
        ...base,
        effectiveTreatment: "REQUIRES_HUMAN_REVIEW",
        consolidated: false,
        controlConclusion: control.conclusion,
        reason:
          `SCOPE/CONTROL MISMATCH: register claims ${row.consolidationTreatment}; control not established. ` +
          "Excluded from consolidation until an approved control assessment supports the treatment.",
      });
    }
  }

  // Children of the parent that no scope row mentions must surface for review.
  const children = await db
    .select({ id: legalEntities.id, name: legalEntities.legalName })
    .from(legalEntities)
    .where(
      and(
        eq(legalEntities.tenantId, input.tenantId),
        eq(legalEntities.parentEntityId, input.parentEntityId),
      ),
    );
  const assessed = new Set(rows.map((r) => r.investeeEntityId));
  const unassessedInvestees = children
    .filter((c) => !assessed.has(c.id))
    .map((c) => ({
      legalEntityId: c.id,
      legalName: c.name,
      reason:
        "Recorded as a child of the parent in the canonical entity table but no consolidation scope " +
        "register row exists. IFRS 10 requires a documented control assessment before any treatment.",
    }));

  return {
    parentEntityId: input.parentEntityId,
    asOfDate: input.asOfDate,
    decisions,
    unassessedInvestees,
    scopeControlMismatches,
  };
}

export type CriticalFailure = {
  code:
    | "SCOPE_CONTROL_MISMATCH"
    | "INTERCOMPANY_UNMATCHED"
    | "INTERCOMPANY_DISPUTED"
    | "INTERCOMPANY_DIFFERENCE"
    | "NO_REPORTING_PROFILE";
  subject: string;
  detail: string;
};

export type ConsolidationReadiness = {
  ready: boolean;
  periodCode: string;
  parentEntityId: string;
  scope: ConsolidationScope;
  criticalFailures: CriticalFailure[];
  warnings: CriticalFailure[];
  reproducibilityHash: string;
};

/**
 * Validate consolidation readiness for a period. The output is an ANALYSIS
 * artefact: it posts nothing, eliminates nothing, and keeps every
 * intercompany mismatch visible as a critical failure.
 */
export async function validateConsolidationReadiness(input: {
  tenantId: string;
  parentEntityId: string;
  periodCode: string;
  asOfDate: string;
}): Promise<ConsolidationReadiness> {
  const scope = await determineConsolidationScope(input);
  const criticalFailures: CriticalFailure[] = [];
  const warnings: CriticalFailure[] = [];

  for (const m of scope.scopeControlMismatches) {
    criticalFailures.push({
      code: "SCOPE_CONTROL_MISMATCH",
      subject: m.investeeEntityId,
      detail: m.detail,
    });
  }

  const consolidatedIds = scope.decisions.filter((d) => d.consolidated).map((d) => d.investeeEntityId);
  // Intercompany state among consolidated entities (plus the parent itself).
  const pairIds = [...new Set([...consolidatedIds, input.parentEntityId])];
  if (pairIds.length > 1) {
    const icRows = await db
      .select()
      .from(intercompanyTransactions)
      .where(
        and(
          eq(intercompanyTransactions.tenantId, input.tenantId),
          eq(intercompanyTransactions.periodCode, input.periodCode),
          inArray(intercompanyTransactions.receivableEntityId, pairIds),
          inArray(intercompanyTransactions.payableEntityId, pairIds),
        ),
      )
      .orderBy(intercompanyTransactions.reference);
    for (const ic of icRows) {
      const subject = `${ic.reference} (${ic.receivableEntityId} -> ${ic.payableEntityId})`;
      const difference = Number(ic.reconciliationDifferenceMinor ?? 0);
      if (ic.state === "DISPUTED") {
        criticalFailures.push({
          code: "INTERCOMPANY_DISPUTED",
          subject,
          detail: "Intercompany transaction is DISPUTED; it remains visible and blocks consolidation readiness.",
        });
      } else if (ic.state !== "BOTH_SIDES_AUTHORIZED" && ic.state !== "RECONCILED") {
        criticalFailures.push({
          code: "INTERCOMPANY_UNMATCHED",
          subject,
          detail: `Intercompany transaction state is ${ic.state}; both sides are not authorised/matched.`,
        });
      } else if (difference !== 0) {
        criticalFailures.push({
          code: "INTERCOMPANY_DIFFERENCE",
          subject,
          detail: `Reconciliation difference ${ic.reconciliationDifferenceMinor} minor units remains on the record.`,
        });
      }
    }
  }

  // Reporting profiles for consolidated entities (local vs group frameworks).
  for (const d of scope.decisions.filter((x) => x.consolidated)) {
    const profiles = await db
      .select()
      .from(entityReportingProfiles)
      .where(
        and(
          eq(entityReportingProfiles.legalEntityId, d.investeeEntityId),
          eq(entityReportingProfiles.status, "APPROVED"),
          lte(entityReportingProfiles.effectiveFrom, input.asOfDate),
          or(
            isNull(entityReportingProfiles.effectiveTo),
            sql`${entityReportingProfiles.effectiveTo} >= ${input.asOfDate}`,
          ),
        ),
      )
      .limit(1);
    if (profiles.length === 0) {
      criticalFailures.push({
        code: "NO_REPORTING_PROFILE",
        subject: d.investeeEntityId,
        detail: "No APPROVED entity reporting profile covers the consolidation date; framework alignment is unestablished.",
      });
    }
  }

  // Unassessed children are a governance warning (facts need assessment), not
  // a silent inclusion.
  for (const u of scope.unassessedInvestees) {
    warnings.push({
      code: "SCOPE_CONTROL_MISMATCH",
      subject: u.legalEntityId,
      detail: u.reason,
    });
  }

  const ready = criticalFailures.length === 0;

  // Reproducibility: hash over the canonical decision + failure sets.
  const canonical = JSON.stringify(
    {
      version: CONSOLIDATION_SCOPE_VERSION,
      parentEntityId: input.parentEntityId,
      periodCode: input.periodCode,
      asOfDate: input.asOfDate,
      decisions: scope.decisions
        .map((d) => ({
          investee: d.investeeEntityId,
          treatment: d.effectiveTreatment,
          consolidated: d.consolidated,
          assessment: d.controlAssessmentId,
          conclusion: d.controlConclusion,
        }))
        .sort((a, b) => a.investee.localeCompare(b.investee)),
      failures: criticalFailures.map((f) => `${f.code}:${f.subject}`).sort(),
    },
    null,
    0,
  );
  const reproducibilityHash = createHash("sha256").update(canonical).digest("hex");

  return {
    ready,
    periodCode: input.periodCode,
    parentEntityId: input.parentEntityId,
    scope,
    criticalFailures,
    warnings,
    reproducibilityHash,
  };
}

/** Throwing variant: consolidation cannot proceed past unresolved failures. */
export async function assertConsolidationReady(input: {
  tenantId: string;
  parentEntityId: string;
  periodCode: string;
  asOfDate: string;
}): Promise<ConsolidationReadiness> {
  const result = await validateConsolidationReadiness(input);
  if (!result.ready) {
    const summary = result.criticalFailures
      .map((f) => `${f.code}(${f.subject})`)
      .join("; ");
    throw new Error(
      `Consolidation blocked for ${input.parentEntityId} / ${input.periodCode}: ` +
        `${result.criticalFailures.length} critical validation failure(s): ${summary}`,
    );
  }
  return result;
}

/** Register a governed scope row (the writing side of the scope register). */
export async function recordScopeRegisterEntry(input: {
  tenantId: string;
  parentEntityId: string;
  investeeEntityId: string;
  investmentClassification:
    | "SUBSIDIARY"
    | "ASSOCIATE"
    | "JOINT_VENTURE"
    | "JOINT_OPERATION"
    | "OTHER_INVESTMENT"
    | "STRUCTURED_ENTITY"
    | "SEPARATELY_ASSESSED_NON_PROFIT"
    | "NOT_IN_SCOPE";
  consolidationTreatment:
    | "FULL_LINE_BY_LINE"
    | "EQUITY_METHOD"
    | "PROPORTIONATE"
    | "NOT_CONSOLIDATED"
    | "SEPARATE_ASSESSMENT"
    | "REQUIRES_HUMAN_REVIEW";
  effectiveFrom: string;
  controlAssessmentId?: string | null;
  evidenceRef?: string | null;
  approvedBy: string;
  nci?: { nciPct: string; measurementBasis: "FAIR_VALUE" | "PROPORTIONATE_NET_ASSETS" | "REQUIRES_HUMAN_REVIEW"; sourceRef?: string } | null;
}): Promise<{ id: string }> {
  if (
    input.consolidationTreatment === "FULL_LINE_BY_LINE" &&
    !input.controlAssessmentId
  ) {
    throw new Error(
      "A FULL_LINE_BY_LINE consolidation treatment requires a referenced control assessment. " +
        "A subsidiary is never identified solely through a percentage ownership field.",
    );
  }
  const id = `CSR_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const { withAuditTransaction } = await import("@/lib/audit");
  return withAuditTransaction(
    async (tx) => {
      await tx.insert(consolidationScopeRegister).values({
        id,
        tenantId: input.tenantId,
        parentEntityId: input.parentEntityId,
        investeeEntityId: input.investeeEntityId,
        controlAssessmentId: input.controlAssessmentId ?? null,
        investmentClassification: input.investmentClassification,
        consolidationTreatment: input.consolidationTreatment,
        effectiveFrom: input.effectiveFrom,
        evidenceRef: input.evidenceRef ?? null,
        approvalHistory: [
          {
            approvedBy: input.approvedBy,
            approvedAt: new Date().toISOString(),
            treatment: input.consolidationTreatment,
          },
        ],
        status: "ACTIVE",
      });
      if (input.nci) {
        await tx.insert(nonControllingInterests).values(
          nonControllingInterestValues(input, id),
        );
      }
      return { id };
    },
    (result) => ({
      tenantId: input.tenantId,
      actorUserId: input.approvedBy,
      action: "IFRS10_SCOPE_REGISTERED",
      objectType: "consolidation_scope_register",
      objectId: result.id,
      outcome: "SUCCESS",
      reason: `${input.investeeEntityId} registered as ${input.investmentClassification} / ${input.consolidationTreatment} from ${input.effectiveFrom}.`,
    }),
  );
}

function nonControllingInterestValues(
  input: {
    tenantId: string;
    investeeEntityId: string;
    approvedBy: string;
    effectiveFrom: string;
    nci?: { nciPct: string; measurementBasis: string; sourceRef?: string } | null;
  },
  scopeRegisterId: string,
) {
  return {
    id: `NCI_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`,
    tenantId: input.tenantId,
    scopeRegisterId,
    investeeEntityId: input.investeeEntityId,
    nciPct: input.nci?.nciPct ?? "0",
    measurementBasis: input.nci?.measurementBasis ?? "REQUIRES_HUMAN_REVIEW",
    effectiveFrom: input.effectiveFrom,
    sourceRef: input.nci?.sourceRef ?? null,
    approvedBy: input.approvedBy,
    approvedAt: new Date(),
  };
}
