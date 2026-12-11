/**
 * BEYU OS — Family Office coordination service (mandate §4).
 *
 * The Family Office is a SHARED CAPABILITY that coordinates AUTHORISED TASKS
 * only. Hard boundaries enforced by this service:
 *   - it never owns Trust or company assets;
 *   - it never replaces trustees, changes deeds, or replaces advisers;
 *   - it never approves its own material transactions (the approver of a task
 *     must differ from its requester and its assignee);
 *   - it never executes unauthorised transitions (the lifecycle order below is
 *     the only path to CLOSED);
 *   - every Family Office expense names the correct legal payer — there is
 *     NO code path that defaults a payer, and the Trust is never auto-charged;
 *   - authority is verified by REFERENCE (an instrument/decision id), never
 *     inferred from job titles or family relationships;
 *   - delegations require source, scope, period, responsible person and a
 *     revocation path;
 *   - where policy is unresolved there are no default permissions: a policy
 *     version whose status is UNRESOLVED or PROPOSED carries NO parameters
 *     (SQL CHECK in 0101 + enforced here).
 *
 * The service NEVER invents policies, quorum, voting thresholds or
 * beneficiary entitlements: parameter sets arrive only through a registered
 * ratification with an evidence document.
 */

import { randomUUID } from "node:crypto";
import {
  familyOfficeDelegations,
  familyOfficeTasks,
  familyOfficeTaskTransitions,
  familyPolicyDefinitions,
  familyPolicyRatifications,
  familyPolicyVersions,
} from "@/db/schema";
import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

/** Closed vocabulary of the task lifecycle (mirrors the 0101 CHECK). */
export const TASK_STATUSES = [
  "REQUEST",
  "CLASSIFY",
  "ASSIGN",
  "VERIFY_AUTHORITY",
  "COLLECT_EVIDENCE",
  "REVIEW",
  "REQUIRED_APPROVAL",
  "AUTHORIZE_EXECUTION",
  "VERIFY_EVIDENCE",
  "CLOSE",
  "CLOSED",
  "REJECTED",
  "RETURNED",
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_KINDS = [
  "STANDARD",
  "RECURRING",
  "SCHEDULED",
  "CONFIDENTIAL",
  "APPROVAL_DEPENDENT",
  "MULTI_PARTY",
  "EXTERNAL_ADVISER",
] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

export type Db = NodePgDatabase<Record<string, never>>;

export class FamilyOfficeError extends Error {
  constructor(
    message: string,
    readonly code:
      | "ILLEGAL_TRANSITION"
      | "AUTHORITY_REQUIRED"
      | "APPROVAL_REQUIRED"
      | "SELF_APPROVAL_REFUSED"
      | "EVIDENCE_REQUIRED"
      | "PAYER_REQUIRED"
      | "DELEGATION_INVALID"
      | "INVARIANT_VIOLATION"
      | "BOUNDARY_REFUSED",
  ) {
    super(message);
    this.name = "FamilyOfficeError";
  }
}

const NEXT: Partial<Record<TaskStatus, readonly TaskStatus[]>> = {
  REQUEST: ["CLASSIFY", "REJECTED", "RETURNED"],
  CLASSIFY: ["ASSIGN", "RETURNED", "REJECTED"],
  ASSIGN: ["VERIFY_AUTHORITY", "RETURNED"],
  VERIFY_AUTHORITY: ["COLLECT_EVIDENCE", "RETURNED"],
  COLLECT_EVIDENCE: ["REVIEW"],
  REVIEW: ["REQUIRED_APPROVAL", "AUTHORIZE_EXECUTION", "RETURNED"],
  REQUIRED_APPROVAL: ["AUTHORIZE_EXECUTION", "REJECTED"],
  AUTHORIZE_EXECUTION: ["VERIFY_EVIDENCE", "REJECTED"],
  VERIFY_EVIDENCE: ["CLOSE", "RETURNED"],
  CLOSE: ["CLOSED"],
};

export interface TransitionInput {
  taskId: string;
  toStatus: TaskStatus;
  actorPartyId: string;
  tenantId: string;
  note?: string;
  evidenceRef?: string;
  /** Required at VERIFY_AUTHORITY — the instrument/decision reference. */
  authorityRef?: string;
  /** Required at REQUIRED_APPROVAL — the approving human (never the requester/assignee). */
  approvedByPartyId?: string;
  approvalRef?: string;
  /** Required at CLOSE for expense tasks — the correct legal payer, explicitly chosen. */
  legalPayerEntityId?: string;
  isExpense?: boolean;
}

/**
 * Advance a Family Office task through the governed lifecycle. Every
 * transition is appended to family_office_task_transitions (append-only).
 */
export async function transitionTask(db: Db, input: TransitionInput): Promise<void> {
  const taskRows = await db.select().from(familyOfficeTasks).where(eq(familyOfficeTasks.id, input.taskId)).limit(1);
  const task = taskRows[0] as
    | {
        id: string;
        tenantId: string;
        status: TaskStatus;
        requesterPartyId: string;
        assigneePartyId: string | null;
        authorityRef: string | null;
        approvalRequired: boolean;
        approvedByPartyId: string | null;
        delegationId: string | null;
      }
    | undefined;
  if (!task || task.tenantId !== input.tenantId) {
    throw new FamilyOfficeError("task not found in tenant", "ILLEGAL_TRANSITION");
  }
  if (!input.actorPartyId) {
    throw new FamilyOfficeError("a transition requires a human accountable actor", "BOUNDARY_REFUSED");
  }
  const allowed = NEXT[task.status] ?? [];
  if (!allowed.includes(input.toStatus)) {
    throw new FamilyOfficeError(
      `illegal transition ${task.status} -> ${input.toStatus}`,
      "ILLEGAL_TRANSITION",
    );
  }

  // Assignment requires a live delegation when one is referenced.
  if (input.toStatus === "VERIFY_AUTHORITY" && task.delegationId) {
    const delegationRows = await db
      .select()
      .from(familyOfficeDelegations)
      .where(eq(familyOfficeDelegations.id, task.delegationId))
      .limit(1);
    const delegation = delegationRows[0] as { status: string } | undefined;
    if (!delegation || delegation.status !== "ACTIVE") {
      throw new FamilyOfficeError(
        "the delegation under which this task is assigned is not ACTIVE",
        "DELEGATION_INVALID",
      );
    }
  }

  // VERIFY_AUTHORITY records the authority REFERENCE — never inferred.
  if (input.toStatus === "COLLECT_EVIDENCE") {
    const ref = input.authorityRef ?? task.authorityRef;
    if (!ref) {
      throw new FamilyOfficeError(
        "authority must be verified by reference before evidence collection",
        "AUTHORITY_REQUIRED",
      );
    }
  }

  // Approval-dependent tasks: a named approver, distinct from requester and
  // assignee (the Family Office never approves its own material transactions).
  if (input.toStatus === "AUTHORIZE_EXECUTION" && (task.approvalRequired || input.approvalRef)) {
    const approver = input.approvedByPartyId ?? task.approvedByPartyId;
    if (!approver || !input.approvalRef) {
      throw new FamilyOfficeError("execution requires a recorded approval", "APPROVAL_REQUIRED");
    }
    if (approver === task.requesterPartyId || approver === task.assigneePartyId) {
      throw new FamilyOfficeError(
        "self-approval refused: the approver must differ from requester and assignee",
        "SELF_APPROVAL_REFUSED",
      );
    }
  }

  // CLOSE: evidence verified, and expense tasks name their legal payer —
  // explicitly. There is no default payer anywhere in this service.
  if (input.toStatus === "CLOSE" && input.isExpense && !input.legalPayerEntityId) {
    throw new FamilyOfficeError(
      "an expense task must name the correct legal payer entity; the Trust is never auto-charged",
      "PAYER_REQUIRED",
    );
  }

  const now = new Date().toISOString();
  await db.insert(familyOfficeTaskTransitions).values({
    id: randomUUID(),
    taskId: task.id,
    fromStatus: task.status,
    toStatus: input.toStatus,
    actorPartyId: input.actorPartyId,
    note: input.note ?? null,
    evidenceRef: input.evidenceRef ?? null,
    createdAt: now,
  });
  await db
    .update(familyOfficeTasks)
    .set({
      status: input.toStatus,
      authorityRef: input.authorityRef ?? task.authorityRef,
      authorityVerifiedAt: input.toStatus === "COLLECT_EVIDENCE" ? now : undefined,
      approvedByPartyId: input.approvedByPartyId ?? task.approvedByPartyId,
      approvalRef: input.approvalRef ?? null,
      legalPayerEntityId: input.legalPayerEntityId ?? undefined,
      closedAt: input.toStatus === "CLOSE" ? now : undefined,
      updatedAt: now,
    })
    .where(eq(familyOfficeTasks.id, task.id));
}

export interface DelegationInput {
  tenantId: string;
  sourceAuthorityRef: string;
  scopeText: string;
  responsiblePartyId: string;
  startsAt: string;
  endsAt: string;
  auditRef: string;
}

/**
 * Register a delegation. Source, scope, period, responsible person are
 * mandatory; the revocation path is structural (revokeDelegation + the 0101
 * CHECK demanding when/who/why on revocation).
 */
export async function registerDelegation(db: Db, input: DelegationInput): Promise<string> {
  for (const [key, value] of Object.entries(input)) {
    if (key !== "tenantId" && !value) {
      throw new FamilyOfficeError(
        `delegation requires ${key} (source/scope/period/responsible person)`,
        "DELEGATION_INVALID",
      );
    }
  }
  const id = randomUUID();
  await db.insert(familyOfficeDelegations).values({
    id,
    tenantId: input.tenantId,
    sourceAuthorityRef: input.sourceAuthorityRef,
    scopeText: input.scopeText,
    responsiblePartyId: input.responsiblePartyId,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    status: "ACTIVE",
    auditRef: input.auditRef,
    createdAt: new Date().toISOString(),
  });
  return id;
}

/** Revoke a delegation — the revocation path (when, who, why) is mandatory. */
export async function revokeDelegation(
  db: Db,
  delegationId: string,
  by: { revokedByPartyId: string; revocationReason: string },
): Promise<void> {
  if (!by.revokedByPartyId || !by.revocationReason) {
    throw new FamilyOfficeError(
      "revocation must record who revoked and why",
      "DELEGATION_INVALID",
    );
  }
  await db
    .update(familyOfficeDelegations)
    .set({
      status: "REVOKED",
      revokedAt: new Date().toISOString(),
      revokedByPartyId: by.revokedByPartyId,
      revocationReason: by.revocationReason,
    })
    .where(eq(familyOfficeDelegations.id, delegationId));
}

/**
 * Policy registry — the neutral mechanism. A version's parameters may only be
 * set through a registered ratification; unratified versions carry NO values.
 */
export async function registerRatificationAndActivate(
  db: Db,
  input: {
    policyVersionId: string;
    decisionId: string;
    authorityRefKind: "RESOLUTION" | "DELEGATION";
    authorityRefId: string;
    instrumentRef: string;
    evidenceDocumentId: string;
    evidenceDocumentChecksum: string;
    decisionMaker: string;
    auditRef: string;
    parameters: Record<string, unknown>;
  },
): Promise<void> {
  if (!input.decisionMaker) {
    throw new FamilyOfficeError("a ratification needs an accountable human decision maker", "INVARIANT_VIOLATION");
  }
  const versionRows = await db
    .select()
    .from(familyPolicyVersions)
    .where(eq(familyPolicyVersions.id, input.policyVersionId))
    .limit(1);
  const version = versionRows[0] as { id: string; status: string; parametersJson: unknown } | undefined;
  if (!version) throw new FamilyOfficeError("policy version not found", "INVARIANT_VIOLATION");
  if (version.parametersJson != null) {
    throw new FamilyOfficeError("unratified versions must carry no parameters until ratified", "INVARIANT_VIOLATION");
  }
  const now = new Date().toISOString();
  const ratificationId = randomUUID();
  await db.insert(familyPolicyRatifications).values({
    id: ratificationId,
    decisionId: input.decisionId,
    policyVersionId: input.policyVersionId,
    authorityRefKind: input.authorityRefKind,
    authorityRefId: input.authorityRefId,
    instrumentRef: input.instrumentRef,
    evidenceDocumentId: input.evidenceDocumentId,
    evidenceDocumentChecksum: input.evidenceDocumentChecksum,
    effectiveFrom: now,
    status: "RATIFIED",
    version: 1,
    decisionMaker: input.decisionMaker,
    auditRef: input.auditRef,
    createdAt: now,
  });
  await db
    .update(familyPolicyVersions)
    .set({ status: "RATIFIED", parametersJson: JSON.stringify(input.parameters), ratificationId })
    .where(eq(familyPolicyVersions.id, input.policyVersionId));
}

/** Convenience: define a policy + first UNRESOLVED version (no parameters). */
export async function definePolicy(
  db: Db,
  input: {
    tenantId: string;
    policyKey: string;
    domain: string;
    name: string;
    description: string;
    auditRef: string;
    scopeEntityId?: string;
    scopeJurisdictionRef?: string;
  },
): Promise<{ policyId: string; versionId: string }> {
  const now = new Date().toISOString();
  const policyId = randomUUID();
  const versionId = randomUUID();
  await db.insert(familyPolicyDefinitions).values({
    id: policyId,
    tenantId: input.tenantId,
    policyKey: input.policyKey,
    domain: input.domain,
    name: input.name,
    description: input.description,
    scopeEntityId: input.scopeEntityId ?? null,
    scopeJurisdictionRef: input.scopeJurisdictionRef ?? null,
    createdAt: now,
  });
  await db.insert(familyPolicyVersions).values({
    id: versionId,
    policyId,
    version: 1,
    status: "UNRESOLVED",
    effectiveFrom: now,
    parametersJson: null, // invariant: unratified versions carry NO parameters
    auditRef: input.auditRef,
    createdAt: now,
  });
  return { policyId, versionId };
}

export const familyOfficeTables = {
  familyPolicyDefinitions,
  familyPolicyVersions,
  familyPolicyRatifications,
  familyOfficeTasks,
  familyOfficeTaskTransitions,
  familyOfficeDelegations,
};
