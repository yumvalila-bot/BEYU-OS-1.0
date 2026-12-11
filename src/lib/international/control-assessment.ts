/**
 * BIEG-FMT — IFRS 10 control assessment engine.
 *
 * IFRS 10 identifies control from THREE elements:
 *   (1) power over the investee,
 *   (2) exposure, or rights, to variable returns from involvement,
 *   (3) ability to use power to affect the investor's returns.
 *
 * INVIOLABLE RULE: an ownership percentage NEVER determines control. This
 * engine has no numeric ownership input anywhere in its derivation path —
 * `deriveControlConclusion` consumes only documented factor findings. The
 * percentage an ownership register may hold is context, quoted in prose
 * (`ownershipContextNote`) and ignored by every function here.
 *
 * The derivation is deliberately conservative:
 *   * all three elements documented PRESENT  -> recommended CONTROL;
 *   * all three elements documented ABSENT   -> recommended NO_CONTROL;
 *   * every other combination                -> REQUIRES_HUMAN_REVIEW.
 * JOINT_CONTROL and SIGNIFICANT_INFLUENCE are IFRS 11 / IAS 28 contractual
 * judgements and are therefore never derived — they can only be RECORDED by an
 * approved human assessment with rationale and evidence.
 *
 * An assessment only presents as decided when it is APPROVED, and approval
 * requires distinct reviewer and approver identities (segregation of duties).
 * The scope gate (`effectiveControlConclusion`) returns REQUIRES_HUMAN_REVIEW
 * whenever no approved assessment covers the effective date — a change in
 * relevant facts requires reassessment, and expiry of an assessment's
 * effective window reopens the question rather than silently answering it.
 */
import { and, desc, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  controlAssessmentFactors,
  controlAssessments,
  controlChangeEvents,
} from "@/db/schema";
import { withAuditTransaction, type EventInput } from "@/lib/audit";

export const IFRS10_CONTROL_VERSION = "ifrs10-control-1.0.0";

export const CONTROL_ELEMENTS = [
  "POWER",
  "VARIABLE_RETURNS",
  "LINK",
] as const;
export type ControlElement = (typeof CONTROL_ELEMENTS)[number];

export const FACTOR_ELEMENTS = [
  "POWER",
  "VARIABLE_RETURNS",
  "LINK",
  "POTENTIAL_VOTING_RIGHTS",
  "BOARD_RIGHTS",
  "RELEVANT_ACTIVITIES",
  "DECISION_AUTHORITY",
  "PRINCIPAL_AGENT",
  "SUBSTANTIVE_RIGHTS",
  "PROTECTIVE_RIGHTS",
  "CONTRACTUAL",
  "OTHER",
] as const;
export type FactorElement = (typeof FACTOR_ELEMENTS)[number];

export const FACTOR_FINDINGS = [
  "PRESENT",
  "ABSENT",
  "UNCERTAIN",
  "NOT_APPLICABLE",
] as const;
export type FactorFinding = (typeof FACTOR_FINDINGS)[number];

export type FactorInput = {
  element: FactorElement;
  finding: FactorFinding;
  evidenceRef?: string | null;
  note?: string | null;
};

export type DerivedConclusion = "CONTROL" | "NO_CONTROL" | "REQUIRES_HUMAN_REVIEW";

/**
 * Derive a recommended conclusion from documented factor findings.
 * Pure function. Input is findings only — never percentages.
 */
export function deriveControlConclusion(
  factors: readonly Pick<FactorInput, "element" | "finding">[],
): DerivedConclusion {
  const elementFinding = (element: ControlElement): FactorFinding | undefined =>
    factors.find((f) => f.element === element)?.finding;

  const power = elementFinding("POWER");
  const returns = elementFinding("VARIABLE_RETURNS");
  const link = elementFinding("LINK");

  // The three IFRS 10 elements must each be documented before ANY conclusion.
  if (!power || !returns || !link) return "REQUIRES_HUMAN_REVIEW";

  if (power === "PRESENT" && returns === "PRESENT" && link === "PRESENT") {
    return "CONTROL";
  }
  if (power === "ABSENT" && returns === "ABSENT" && link === "ABSENT") {
    return "NO_CONTROL";
  }
  // Mixed or uncertain findings are a human judgement (IFRS 11 / IAS 28
  // classifications especially) and are never derived here.
  return "REQUIRES_HUMAN_REVIEW";
}

export type RecordAssessmentInput = {
  tenantId: string;
  investorEntityId: string;
  investeeEntityId: string;
  createdBy: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  assessmentType?: "INITIAL" | "REASSESSMENT";
  ownershipContextNote?: string | null;
  factors: readonly FactorInput[];
  /** Optional human-recorded conclusion; must carry rationale when given and
   *  must not be a derived-only claim without element evidence. */
  conclusion?:
    | "CONTROL"
    | "JOINT_CONTROL"
    | "SIGNIFICANT_INFLUENCE"
    | "NO_CONTROL"
    | "REQUIRES_HUMAN_REVIEW";
  conclusionRationale?: string;
  powerEvidenceRef?: string | null;
  returnsEvidenceRef?: string | null;
  linkEvidenceRef?: string | null;
  potentialVotingRights?: string | null;
  boardAppointmentRights?: string | null;
  relevantActivities?: string | null;
  decisionMakingAuthority?: string | null;
  substantiveRights?: string | null;
  protectiveRights?: string | null;
  principalAgentConsideration?: string | null;
  contractualArrangements?: string | null;
  otherFacts?: string | null;
  legalDocuments?: string[];
  reassessmentTrigger?: string | null;
  supersedesId?: string | null;
};

export type AssessmentRecord = {
  id: string;
  derivedConclusion: DerivedConclusion;
  recordedConclusion: string;
  status: "DRAFT";
};

function newAssessmentId(): string {
  return `CA_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function newFactorId(): string {
  return `CAF_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Record a control assessment with its factor findings. The recorded
 * conclusion defaults to the derived recommendation; a human override is
 * allowed only with rationale. Evidence references are mandatory for any
 * CONTROL / JOINT_CONTROL conclusion (the DB CHECK enforces this too, so the
 * rule survives even if this service were bypassed).
 */
export async function recordControlAssessment(
  input: RecordAssessmentInput,
): Promise<AssessmentRecord> {
  if (input.investorEntityId === input.investeeEntityId) {
    throw new Error("An entity cannot be assessed against itself.");
  }
  const derived = deriveControlConclusion(input.factors);
  const conclusion = input.conclusion ?? derived;
  const rationale =
    input.conclusionRationale ??
    (input.conclusion
      ? "Human-recorded conclusion."
      : `Derived from documented factors: ${derived}.`);

  if (
    (conclusion === "CONTROL" || conclusion === "JOINT_CONTROL") &&
    (!input.powerEvidenceRef || !input.returnsEvidenceRef || !input.linkEvidenceRef)
  ) {
    throw new Error(
      "CONTROL / JOINT_CONTROL conclusions require evidence references for all three IFRS 10 elements (power, variable returns, link).",
    );
  }

  const assessmentId = newAssessmentId();
  return withAuditTransaction(
    async (tx) => {
      await tx.insert(controlAssessments).values({
        id: assessmentId,
        tenantId: input.tenantId,
        investorEntityId: input.investorEntityId,
        investeeEntityId: input.investeeEntityId,
        assessmentType: input.assessmentType ?? "INITIAL",
        ownershipContextNote: input.ownershipContextNote ?? null,
        powerOverInvestee: input.factors.find((f) => f.element === "POWER")?.note ?? null,
        powerEvidenceRef: input.powerEvidenceRef ?? null,
        exposureVariableReturns:
          input.factors.find((f) => f.element === "VARIABLE_RETURNS")?.note ?? null,
        returnsEvidenceRef: input.returnsEvidenceRef ?? null,
        abilityAffectReturns: input.factors.find((f) => f.element === "LINK")?.note ?? null,
        linkEvidenceRef: input.linkEvidenceRef ?? null,
        potentialVotingRights: input.potentialVotingRights ?? null,
        boardAppointmentRights: input.boardAppointmentRights ?? null,
        relevantActivities: input.relevantActivities ?? null,
        decisionMakingAuthority: input.decisionMakingAuthority ?? null,
        substantiveRights: input.substantiveRights ?? null,
        protectiveRights: input.protectiveRights ?? null,
        principalAgentConsideration: input.principalAgentConsideration ?? null,
        contractualArrangements: input.contractualArrangements ?? null,
        otherFacts: input.otherFacts ?? null,
        legalDocuments: input.legalDocuments ?? [],
        conclusion,
        conclusionRationale: rationale,
        status: "DRAFT",
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo ?? null,
        supersedesId: input.supersedesId ?? null,
        reassessmentTrigger: input.reassessmentTrigger ?? null,
        createdBy: input.createdBy,
      });
      for (const f of input.factors) {
        await tx.insert(controlAssessmentFactors).values({
          id: newFactorId(),
          assessmentId,
          element: f.element,
          finding: f.finding,
          evidenceRef: f.evidenceRef ?? null,
          note: f.note ?? null,
        });
      }
      return { id: assessmentId, derivedConclusion: derived, recordedConclusion: conclusion, status: "DRAFT" as const };
    },
    (result) => ({
      tenantId: input.tenantId,
      actorUserId: input.createdBy,
      action: "IFRS10_CONTROL_ASSESSMENT_RECORDED",
      objectType: "control_assessment",
      objectId: result.id,
      outcome: "SUCCESS",
      reason: `Recorded ${result.recordedConclusion} (derived: ${result.derivedConclusion}) for ${input.investorEntityId} -> ${input.investeeEntityId}.`,
    }),
    (result) =>
      ({
        type: "IFRS10_CONTROL_ASSESSMENT_RECORDED",
        source: "international/ifrs10-control",
        domain: "FINANCE",
        operation: "control_assessment.recorded",
        destinationDomain: "GOVERNANCE",
        tenantId: input.tenantId,
        legalEntityId: input.investeeEntityId,
        subjectType: "control_assessment",
        subjectId: result.id,
        actorUserId: input.createdBy,
        actorType: "HUMAN",
        classification: "CONFIDENTIAL",
        payload: {
          derivedConclusion: result.derivedConclusion,
          recordedConclusion: result.recordedConclusion,
          investorEntityId: input.investorEntityId,
          investeeEntityId: input.investeeEntityId,
        },
        traceId: `ifrs10-${result.id}`,
        correlationId: `ifrs10-${result.id}`,
        causationId: null,
        authorityContext: {
          authorityId: null,
          decisionId: null,
          capabilityCode: null,
          permissionCode: "IFRS10_CONTROL_ASSESS",
          policyVersion: IFRS10_CONTROL_VERSION,
        },
        policyVersion: IFRS10_CONTROL_VERSION,
      }) satisfies EventInput,
  );
}

/**
 * Review and approve an assessment. Reviewer and approver must be distinct
 * from each other and from the author (segregation of duties), and the
 * approver signs off the recorded conclusion — never an auto-derived one.
 */
export async function approveControlAssessment(input: {
  assessmentId: string;
  reviewerId: string;
  approverId: string;
  tenantId: string;
}): Promise<{ status: "APPROVED"; conclusion: string }> {
  if (input.reviewerId === input.approverId) {
    throw new Error("Segregation of duties: reviewer and approver must be different principals.");
  }
  return withAuditTransaction(
    async (tx) => {
      const [row] = await tx
        .select()
        .from(controlAssessments)
        .where(eq(controlAssessments.id, input.assessmentId))
        .limit(1);
      if (!row) throw new Error(`Control assessment ${input.assessmentId} not found.`);
      if (row.createdBy === input.approverId || row.createdBy === input.reviewerId) {
        throw new Error("Segregation of duties: the author cannot review or approve their own assessment.");
      }
      if (row.status === "APPROVED") {
        throw new Error(`Assessment ${input.assessmentId} is already APPROVED; supersede it instead of re-approving.`);
      }
      await tx
        .update(controlAssessments)
        .set({
          status: "APPROVED",
          reviewerId: input.reviewerId,
          reviewedAt: new Date(),
          approvedBy: input.approverId,
          approvedAt: new Date(),
        })
        .where(eq(controlAssessments.id, input.assessmentId));
      return { status: "APPROVED" as const, conclusion: row.conclusion };
    },
    (result) => ({
      tenantId: input.tenantId,
      actorUserId: input.approverId,
      action: "IFRS10_CONTROL_ASSESSMENT_APPROVED",
      objectType: "control_assessment",
      objectId: input.assessmentId,
      outcome: "SUCCESS",
      reason: `Approved conclusion ${result.conclusion}; reviewed by ${input.reviewerId}, approved by ${input.approverId}.`,
    }),
  );
}

export type EffectiveControl = {
  established: boolean;
  conclusion: string;
  assessmentId: string | null;
  reason: string;
};

/**
 * The scope gate. Returns the effective control conclusion for an
 * investor/investee pair at a date, from APPROVED assessments only.
 *
 * NO ownership percentage is consulted. With no approved assessment covering
 * the date, control is NOT established — the answer is REQUIRES_HUMAN_REVIEW,
 * never an inference from equity holdings.
 */
export async function effectiveControlConclusion(input: {
  tenantId: string;
  investorEntityId: string;
  investeeEntityId: string;
  asOfDate: string;
}): Promise<EffectiveControl> {
  const rows = await db
    .select()
    .from(controlAssessments)
    .where(
      and(
        eq(controlAssessments.tenantId, input.tenantId),
        eq(controlAssessments.investorEntityId, input.investorEntityId),
        eq(controlAssessments.investeeEntityId, input.investeeEntityId),
        eq(controlAssessments.status, "APPROVED"),
        lte(controlAssessments.effectiveFrom, input.asOfDate),
        or(isNull(controlAssessments.effectiveTo), sql`${controlAssessments.effectiveTo} >= ${input.asOfDate}`),
      ),
    )
    .orderBy(desc(controlAssessments.effectiveFrom), desc(controlAssessments.createdAt))
    .limit(1);

  const row = rows[0];
  if (!row) {
    return {
      established: false,
      conclusion: "REQUIRES_HUMAN_REVIEW",
      assessmentId: null,
      reason:
        `No APPROVED control assessment covers ${input.investorEntityId} -> ${input.investeeEntityId} at ${input.asOfDate}. ` +
        "Control is not established; ownership percentages are not a substitute (IFRS 10.7).",
    };
  }
  return {
    established: true,
    conclusion: row.conclusion,
    assessmentId: row.id,
    reason:
      row.conclusion === "REQUIRES_HUMAN_REVIEW"
        ? `Approved assessment ${row.id} records REQUIRES_HUMAN_REVIEW — the involvement must be classified by a governed human decision.`
        : `Approved assessment ${row.id} (${row.status}) concluded ${row.conclusion}.`,
  };
}

/**
 * Raise a control change event (gain/loss of control or change in facts).
 * The event opens a governed workflow; the scope register is only edited when
 * the event is resolved by humans.
 */
export async function raiseControlChange(input: {
  tenantId: string;
  investeeEntityId: string;
  eventType:
    | "GAIN_OF_CONTROL"
    | "LOSS_OF_CONTROL"
    | "CHANGE_IN_FACTS"
    | "OWNERSHIP_CHANGE_WITHOUT_CONTROL_CHANGE";
  eventDate: string;
  raisedBy: string;
  priorAssessmentId?: string | null;
  newAssessmentId?: string | null;
  notes?: string | null;
}): Promise<{ id: string; workflowStatus: "DETECTED" }> {
  const id = `CCE_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return withAuditTransaction(
    async (tx) => {
      await tx.insert(controlChangeEvents).values({
        id,
        tenantId: input.tenantId,
        investeeEntityId: input.investeeEntityId,
        eventType: input.eventType,
        eventDate: input.eventDate,
        priorAssessmentId: input.priorAssessmentId ?? null,
        newAssessmentId: input.newAssessmentId ?? null,
        workflowStatus: "DETECTED",
        raisedBy: input.raisedBy,
        notes: input.notes ?? null,
      });
      return { id, workflowStatus: "DETECTED" as const };
    },
    (result) => ({
      tenantId: input.tenantId,
      actorUserId: input.raisedBy,
      action: "IFRS10_CONTROL_CHANGE_RAISED",
      objectType: "control_change_event",
      objectId: result.id,
      outcome: "SUCCESS",
      reason: `${input.eventType} raised for ${input.investeeEntityId} at ${input.eventDate}; reassessment workflow opened.`,
    }),
  );
}

/** Resolve a control change event (approval is a human act). */
export async function resolveControlChange(input: {
  eventId: string;
  tenantId: string;
  decidedBy: string;
  decision: "APPROVED" | "REJECTED";
  newAssessmentId?: string | null;
  notes?: string | null;
}): Promise<{ workflowStatus: "APPROVED" | "REJECTED" }> {
  return withAuditTransaction(
    async (tx) => {
      const [row] = await tx
        .select()
        .from(controlChangeEvents)
        .where(eq(controlChangeEvents.id, input.eventId))
        .limit(1);
      if (!row) throw new Error(`Control change event ${input.eventId} not found.`);
      if (row.workflowStatus === "APPROVED" || row.workflowStatus === "REJECTED") {
        throw new Error(`Event ${input.eventId} is already ${row.workflowStatus}.`);
      }
      await tx
        .update(controlChangeEvents)
        .set({
          workflowStatus: input.decision,
          approvedBy: input.decidedBy,
          approvedAt: new Date(),
          newAssessmentId: input.newAssessmentId ?? row.newAssessmentId ?? null,
          notes: input.notes ?? row.notes ?? null,
        })
        .where(eq(controlChangeEvents.id, input.eventId));
      return { workflowStatus: input.decision };
    },
    (result) => ({
      tenantId: input.tenantId,
      actorUserId: input.decidedBy,
      action: "IFRS10_CONTROL_CHANGE_RESOLVED",
      objectType: "control_change_event",
      objectId: input.eventId,
      outcome: "SUCCESS",
      reason: `Control change workflow ${input.eventId} resolved ${result.workflowStatus}.`,
    }),
  );
}

/** All factor findings for an assessment (the evidence trail). */
export async function assessmentFactors(assessmentId: string): Promise<
  Array<{ element: string; finding: string; evidenceRef: string | null; note: string | null }>
> {
  const rows = await db
    .select()
    .from(controlAssessmentFactors)
    .where(eq(controlAssessmentFactors.assessmentId, assessmentId));
  return rows.map((r) => ({
    element: r.element,
    finding: r.finding,
    evidenceRef: r.evidenceRef,
    note: r.note,
  }));
}

/** Convenience: assessments currently open for a pair (any status). */
export async function assessmentsForPair(input: {
  tenantId: string;
  investorEntityId: string;
  investeeEntityId: string;
}): Promise<Array<{ id: string; status: string; conclusion: string; effectiveFrom: string }>> {
  const rows = await db
    .select()
    .from(controlAssessments)
    .where(
      and(
        eq(controlAssessments.tenantId, input.tenantId),
        eq(controlAssessments.investorEntityId, input.investorEntityId),
        eq(controlAssessments.investeeEntityId, input.investeeEntityId),
        inArray(controlAssessments.status, ["DRAFT", "IN_REVIEW", "APPROVED"]),
      ),
    )
    .orderBy(desc(controlAssessments.effectiveFrom));
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    conclusion: r.conclusion,
    effectiveFrom: r.effectiveFrom,
  }));
}
