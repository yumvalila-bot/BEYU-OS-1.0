/**
 * BIEG-FMT — standards applicability and control-mapping engine.
 *
 * The catalogue (./schema/standards) is global official metadata; this module
 * decides and records, per legal entity and framework:
 *   * the facts of applicability (country, subnational jurisdiction, legal
 *     form, sector, regulatory status, business activities, obligations),
 *   * the REQUIREMENT CLASSIFICATION — legally mandatory, regulatory,
 *     contractual, voluntary, internal BEYU policy, or recommended practice.
 *     These are never blended: a voluntary ISO standard is not law, and an
 *     internal policy is not a certification,
 *   * the applicability conclusion WITH evidence, reviewer and approver —
 *     APPLICABLE without evidence/approval is rejected at write time (and the
 *     DB CHECK enforces it independently),
 *   * the review cycle (next_review_at), so applicability is reassessed rather
 *     than assumed forever.
 *
 * The control-mapping side records the standards-to-controls traceability
 * matrix: objective, requirement, owning module, data element, process, owner,
 * evidence requirement, testing method, deficiency status, remediation and
 * management approval. A mapping row is NOT a compliance claim.
 */
import { and, desc, eq, lte, or, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  accountingPolicyRegister,
  standardsApplicability,
  standardsControlMappings,
} from "@/db/schema";
import { withAuditTransaction } from "@/lib/audit";

export const STANDARDS_ENGINE_VERSION = "standards-applicability-1.0.0";

export type RequirementClassification =
  | "LEGALLY_MANDATORY"
  | "REGULATORY_MANDATED"
  | "CONTRACTUAL"
  | "VOLUNTARY"
  | "INTERNAL_BEYU_POLICY"
  | "RECOMMENDED_PRACTICE";

export type ApplicabilityStatus = "APPLICABLE" | "NOT_APPLICABLE" | "EXEMPT" | "UNDER_REVIEW";

export async function recordApplicabilityAssessment(input: {
  tenantId: string;
  legalEntityId: string;
  frameworkCode: string;
  countryCode: string;
  subnationalJurisdiction?: string | null;
  entityLegalForm?: string | null;
  sectorCode?: string | null;
  regulatoryStatus?: string | null;
  reportingFramework?: string | null;
  businessActivities?: string[];
  legalObligations?: string[];
  requirementClassification: RequirementClassification;
  applicabilityStatus: ApplicabilityStatus;
  exemptionReason?: string | null;
  evidenceRef?: string | null;
  decidedBy: string;
  reviewedBy?: string | null;
  approvedBy?: string | null;
  effectiveFrom: string;
  effectiveTo?: string | null;
  nextReviewAt?: string | null;
}): Promise<{ id: string; applicabilityStatus: ApplicabilityStatus }> {
  if (input.applicabilityStatus === "APPLICABLE") {
    if (!input.evidenceRef) {
      throw new Error(
        "An APPLICABLE conclusion requires an evidence reference; an unevidenced conclusion cannot present as decided.",
      );
    }
    if (!input.approvedBy) {
      throw new Error("An APPLICABLE conclusion requires an approver.");
    }
  }
  const id = `SA_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return withAuditTransaction(
    async (tx) => {
      await tx.insert(standardsApplicability).values({
        id,
        tenantId: input.tenantId,
        legalEntityId: input.legalEntityId,
        frameworkCode: input.frameworkCode,
        countryCode: input.countryCode,
        subnationalJurisdiction: input.subnationalJurisdiction ?? null,
        entityLegalForm: input.entityLegalForm ?? null,
        sectorCode: input.sectorCode ?? null,
        regulatoryStatus: input.regulatoryStatus ?? null,
        reportingFramework: input.reportingFramework ?? null,
        businessActivities: input.businessActivities ?? [],
        legalObligations: input.legalObligations ?? [],
        requirementClassification: input.requirementClassification,
        applicabilityStatus: input.applicabilityStatus,
        exemptionReason: input.exemptionReason ?? null,
        evidenceRef: input.evidenceRef ?? null,
        decidedBy: input.decidedBy,
        reviewedBy: input.reviewedBy ?? null,
        approvedBy: input.approvedBy ?? null,
        approvedAt: input.approvedBy ? new Date() : null,
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo ?? null,
        nextReviewAt: input.nextReviewAt ?? null,
        changeHistory: [
          {
            recordedBy: input.decidedBy,
            recordedAt: new Date().toISOString(),
            status: input.applicabilityStatus,
            classification: input.requirementClassification,
          },
        ],
      });
      return { id, applicabilityStatus: input.applicabilityStatus };
    },
    (r) => ({
      tenantId: input.tenantId,
      actorUserId: input.decidedBy,
      action: "STANDARDS_APPLICABILITY_RECORDED",
      objectType: "standards_applicability",
      objectId: r.id,
      outcome: "SUCCESS",
      reason: `${input.frameworkCode} recorded ${r.applicabilityStatus} (${input.requirementClassification}) for entity ${input.legalEntityId}.`,
    }),
  );
}

export type ApplicableFramework = {
  frameworkCode: string;
  requirementClassification: string;
  applicabilityStatus: string;
  evidenceRef: string | null;
  approvedBy: string | null;
  nextReviewAt: string | null;
};

/** Decided applicability for an entity at a date (UNDER_REVIEW rows excluded). */
export async function applicableFrameworks(input: {
  tenantId: string;
  legalEntityId: string;
  asOfDate: string;
}): Promise<ApplicableFramework[]> {
  const rows = await db
    .select()
    .from(standardsApplicability)
    .where(
      and(
        eq(standardsApplicability.tenantId, input.tenantId),
        eq(standardsApplicability.legalEntityId, input.legalEntityId),
        lte(standardsApplicability.effectiveFrom, input.asOfDate),
        or(
          isNull(standardsApplicability.effectiveTo),
          sql`${standardsApplicability.effectiveTo} >= ${input.asOfDate}`,
        ),
      ),
    )
    .orderBy(desc(standardsApplicability.effectiveFrom));
  return rows
    .filter((r) => r.applicabilityStatus !== "UNDER_REVIEW")
    .map((r) => ({
      frameworkCode: r.frameworkCode,
      requirementClassification: r.requirementClassification,
      applicabilityStatus: r.applicabilityStatus,
      evidenceRef: r.evidenceRef,
      approvedBy: r.approvedBy,
      nextReviewAt: r.nextReviewAt,
    }));
}

export async function recordControlMapping(input: {
  tenantId: string;
  frameworkCode: string;
  requirementRef: string;
  requirementDescription: string;
  controlObjective: string;
  controlRequirement: string;
  controlId?: string | null;
  systemModule: string;
  dataElement?: string | null;
  processRef?: string | null;
  controlOwnerRole: string;
  evidenceRequirement: string;
  testingMethod: string;
  effectiveFrom: string;
}): Promise<{ id: string }> {
  const id = `SCM_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return withAuditTransaction(
    async (tx) => {
      await tx.insert(standardsControlMappings).values({
        id,
        tenantId: input.tenantId,
        frameworkCode: input.frameworkCode,
        requirementRef: input.requirementRef,
        requirementDescription: input.requirementDescription,
        controlObjective: input.controlObjective,
        controlRequirement: input.controlRequirement,
        controlId: input.controlId ?? null,
        systemModule: input.systemModule,
        dataElement: input.dataElement ?? null,
        processRef: input.processRef ?? null,
        controlOwnerRole: input.controlOwnerRole,
        evidenceRequirement: input.evidenceRequirement,
        testingMethod: input.testingMethod,
        deficiencyStatus: "NOT_TESTED",
        status: "ACTIVE",
        effectiveFrom: input.effectiveFrom,
      });
      return { id };
    },
    (r) => ({
      tenantId: input.tenantId,
      actorUserId: input.controlOwnerRole,
      action: "STANDARDS_CONTROL_MAPPING_RECORDED",
      objectType: "standards_control_mapping",
      objectId: r.id,
      outcome: "SUCCESS",
      reason: `${input.frameworkCode} ${input.requirementRef} mapped to control ${input.controlId ?? "(unassigned)"}.`,
    }),
  );
}

/** The traceability matrix view for one framework. */
export async function frameworkControlTrace(frameworkCode: string): Promise<
  Array<{
    id: string;
    requirementRef: string;
    controlObjective: string;
    controlId: string | null;
    testingMethod: string;
    deficiencyStatus: string;
    evidenceRequirement: string;
  }>
> {
  const rows = await db
    .select()
    .from(standardsControlMappings)
    .where(eq(standardsControlMappings.frameworkCode, frameworkCode))
    .orderBy(standardsControlMappings.requirementRef);
  return rows.map((r) => ({
    id: r.id,
    requirementRef: r.requirementRef,
    controlObjective: r.controlObjective,
    controlId: r.controlId,
    testingMethod: r.testingMethod,
    deficiencyStatus: r.deficiencyStatus,
    evidenceRequirement: r.evidenceRequirement,
  }));
}

/** Record an accounting policy version (approval-gated on ACTIVE). */
export async function recordAccountingPolicy(input: {
  tenantId: string;
  policyCode: string;
  topic: string;
  standardCode?: string | null;
  policyChoice: string;
  appliesToEntities?: string[];
  transitionRequirement?: string | null;
  memorandumRef?: string | null;
  approvalReference?: string | null;
  approvedBy?: string | null;
  effectiveFrom: string;
  supersedesId?: string | null;
  status?: "DRAFT" | "IN_REVIEW" | "APPROVED" | "ACTIVE";
}): Promise<{ id: string; status: string }> {
  const status = input.status ?? "DRAFT";
  if ((status === "APPROVED" || status === "ACTIVE") && (!input.approvedBy || !input.approvalReference)) {
    throw new Error("An APPROVED/ACTIVE accounting policy requires an approver and an approval reference.");
  }
  const id = `APR_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  await db.insert(accountingPolicyRegister).values({
    id,
    tenantId: input.tenantId,
    policyCode: input.policyCode,
    topic: input.topic,
    standardCode: input.standardCode ?? null,
    policyChoice: input.policyChoice,
    appliesToEntities: input.appliesToEntities ?? [],
    transitionRequirement: input.transitionRequirement ?? null,
    memorandumRef: input.memorandumRef ?? null,
    approvalReference: input.approvalReference ?? null,
    approvedBy: input.approvedBy ?? null,
    approvedAt: input.approvedBy ? new Date() : null,
    effectiveFrom: input.effectiveFrom,
    supersedesId: input.supersedesId ?? null,
    status,
  });
  return { id, status };
}
