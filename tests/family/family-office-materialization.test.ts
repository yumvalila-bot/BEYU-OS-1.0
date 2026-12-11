/**
 * Family Office materialization integration tests (mandate §4).
 *
 * Exercises the governed task lifecycle end-to-end against the real schema
 * (migration 0101), the policy/ratification registry invariant, delegation
 * integrity and the append-only lifecycle audit — including every boundary
 * the mandate forbids.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import {
  definePolicy,
  registerDelegation,
  registerRatificationAndActivate,
  revokeDelegation,
  transitionTask,
  FamilyOfficeError,
} from "@/lib/family/office/family-office-service";
import {
  familyOfficeDelegations,
  familyOfficeTasks,
  familyOfficeTaskTransitions,
  familyPolicyDefinitions,
  familyPolicyRatifications,
  familyPolicyVersions,
} from "@/db/schema";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";

/** drizzle wraps driver errors: match message OR cause.message. */
async function expectSqlFailure(promise: Promise<unknown>, pattern: RegExp): Promise<void> {
  try {
    await promise;
    throw new Error("expected the statement to fail, but it succeeded");
  } catch (err) {
    const msg = `${(err as Error).message} ${(err as { cause?: Error }).cause?.message ?? ""}`;
    expect(msg).toMatch(pattern);
  }
}

const TENANT = "TEN_BEYU_GROUP";
const runId = randomUUID().slice(0, 8);
const REQUESTER = `pty_req_${runId}`;
const ASSIGNEE = `pty_asg_${runId}`;
const APPROVER = `pty_app_${runId}`;

let createdTaskIds: string[] = [];
let createdPolicyIds: string[] = [];
let createdDelegationIds: string[] = [];

async function makeTask(overrides: Partial<Record<string, unknown>> = {}): Promise<string> {
  const id = `fot_${randomUUID().slice(0, 12)}`;
  await db.insert(familyOfficeTasks).values({
    id,
    tenantId: TENANT,
    taskKind: "STANDARD",
    status: "REQUEST",
    priority: "NORMAL",
    title: `fo-task-${runId}`,
    description: "integration test task",
    classification: "INTERNAL",
    requesterPartyId: REQUESTER,
    auditRef: `test-audit-${runId}`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  });
  createdTaskIds.push(id);
  return id;
}

beforeAll(async () => {
  // Nothing to seed: the migration 0101 schema is the fixture surface.
});

afterAll(async () => {
  // Sanctioned TEST-only cleanup of append-only audit rows (Phase-5R pattern):
  // disable the immutability trigger, delete children first, re-enable in
  // finally. Never plain DELETEs — the trigger rejects them by design.
  await db.execute(sql`alter table family_office_task_transitions disable trigger user`);
  try {
    const { inArray } = await import("drizzle-orm");
    if (createdTaskIds.length) {
      await db
        .delete(familyOfficeTaskTransitions)
        .where(inArray(familyOfficeTaskTransitions.taskId, createdTaskIds));
      await db.delete(familyOfficeTasks).where(inArray(familyOfficeTasks.id, createdTaskIds));
    }
    if (createdPolicyIds.length) {
      const versionRows = await db
        .select({ id: familyPolicyVersions.id })
        .from(familyPolicyVersions)
        .where(inArray(familyPolicyVersions.policyId, createdPolicyIds));
      const versionIds = versionRows.map((r: { id: string }) => r.id);
      if (versionIds.length) {
        // Break the versions → ratifications cycle before deleting either side.
        await db
          .update(familyPolicyVersions)
          .set({ ratificationId: null })
          .where(inArray(familyPolicyVersions.id, versionIds));
        await db
          .delete(familyPolicyRatifications)
          .where(inArray(familyPolicyRatifications.policyVersionId, versionIds));
      }
      await db.delete(familyPolicyVersions).where(inArray(familyPolicyVersions.policyId, createdPolicyIds));
      await db
        .delete(familyPolicyDefinitions)
        .where(inArray(familyPolicyDefinitions.id, createdPolicyIds));
    }
    if (createdDelegationIds.length) {
      await db
        .delete(familyOfficeDelegations)
        .where(inArray(familyOfficeDelegations.id, createdDelegationIds));
    }
  } finally {
    await db.execute(sql`alter table family_office_task_transitions enable trigger user`);
  }
});

describe("governed task lifecycle", () => {
  it("walks REQUEST → CLOSED along the mandate chain and audits every step", async () => {
    const taskId = await makeTask({ approvalRequired: true });
    const steps: Array<[Parameters<typeof transitionTask>[1]["toStatus"], Record<string, string | boolean>]> = [
      ["CLASSIFY", {}],
      ["ASSIGN", {}],
      ["VERIFY_AUTHORITY", {}],
      ["COLLECT_EVIDENCE", { authorityRef: "RES-2026-011" }],
      ["REVIEW", {}],
      ["REQUIRED_APPROVAL", {}],
      ["AUTHORIZE_EXECUTION", { approvedByPartyId: APPROVER, approvalRef: "APR-1" }],
      ["VERIFY_EVIDENCE", {}],
      ["CLOSE", {}],
      ["CLOSED", {}],
    ];
    for (const [toStatus, extra] of steps) {
      await transitionTask(db, {
        taskId,
        tenantId: TENANT,
        toStatus,
        actorPartyId: ASSIGNEE,
        ...(extra as Record<string, string>),
      });
    }
    const transitions = await db
      .select()
      .from(familyOfficeTaskTransitions)
      .where(eq(familyOfficeTaskTransitions.taskId, taskId));
    expect(transitions.length).toBe(10);
    expect(transitions[0].fromStatus).toBe("REQUEST");
    expect(transitions[transitions.length - 1].toStatus).toBe("CLOSED");
  });

  it("refuses illegal transitions and unknown tasks", async () => {
    const taskId = await makeTask();
    await expect(
      transitionTask(db, { taskId, tenantId: TENANT, toStatus: "CLOSE", actorPartyId: ASSIGNEE }),
    ).rejects.toThrow(/illegal transition/);
    await expect(
      transitionTask(db, { taskId: "fot_nope", tenantId: TENANT, toStatus: "CLASSIFY", actorPartyId: ASSIGNEE }),
    ).rejects.toThrow(/not found/);
  });

  it("requires an authority REFERENCE — titles are never authority", async () => {
    const taskId = await makeTask();
    await transitionTask(db, { taskId, tenantId: TENANT, toStatus: "CLASSIFY", actorPartyId: ASSIGNEE });
    await transitionTask(db, { taskId, tenantId: TENANT, toStatus: "ASSIGN", actorPartyId: ASSIGNEE });
    await transitionTask(db, { taskId, tenantId: TENANT, toStatus: "VERIFY_AUTHORITY", actorPartyId: ASSIGNEE });
    await expect(
      transitionTask(db, { taskId, tenantId: TENANT, toStatus: "COLLECT_EVIDENCE", actorPartyId: ASSIGNEE }),
    ).rejects.toThrow(/authority must be verified by reference/);
  });

  it("refuses self-approval of material execution", async () => {
    const taskId = await makeTask({ approvalRequired: true, requesterPartyId: ASSIGNEE, assigneePartyId: ASSIGNEE });
    for (const toStatus of ["CLASSIFY", "ASSIGN", "VERIFY_AUTHORITY", "COLLECT_EVIDENCE", "REVIEW", "REQUIRED_APPROVAL"] as const) {
      await transitionTask(db, {
        taskId,
        tenantId: TENANT,
        toStatus,
        actorPartyId: ASSIGNEE,
        ...(toStatus === "COLLECT_EVIDENCE" ? { authorityRef: "RES-X" } : {}),
      });
    }
    await expect(
      transitionTask(db, {
        taskId,
        tenantId: TENANT,
        toStatus: "AUTHORIZE_EXECUTION",
        actorPartyId: ASSIGNEE,
        approvedByPartyId: ASSIGNEE,
        approvalRef: "APR-SELF",
      }),
    ).rejects.toThrow(/self-approval refused/);
  });

  it("expense tasks must name their legal payer — the Trust is never auto-charged", async () => {
    const taskId = await makeTask();
    for (const toStatus of ["CLASSIFY", "ASSIGN", "VERIFY_AUTHORITY", "COLLECT_EVIDENCE", "REVIEW", "AUTHORIZE_EXECUTION", "VERIFY_EVIDENCE"] as const) {
      await transitionTask(db, {
        taskId,
        tenantId: TENANT,
        toStatus,
        actorPartyId: ASSIGNEE,
        ...(toStatus === "COLLECT_EVIDENCE" ? { authorityRef: "RES-Y" } : {}),
      });
    }
    await expect(
      transitionTask(db, { taskId, tenantId: TENANT, toStatus: "CLOSE", actorPartyId: ASSIGNEE, isExpense: true }),
    ).rejects.toThrow(/legal payer/);
  });

  it("rejects transitions without a human accountable actor", async () => {
    const taskId = await makeTask();
    await expect(
      transitionTask(db, { taskId, tenantId: TENANT, toStatus: "CLASSIFY", actorPartyId: "" }),
    ).rejects.toThrow(/accountable actor/);
  });
});

describe("delegation integrity", () => {
  it("requires source, scope, period and responsible person; records revocation path", async () => {
    await expect(
      registerDelegation(db, {
        tenantId: TENANT,
        sourceAuthorityRef: "",
        scopeText: "s",
        responsiblePartyId: "p",
        startsAt: "2026-01-01",
        endsAt: "2026-12-31",
        auditRef: "a",
      }),
    ).rejects.toThrow(/sourceAuthorityRef/);
    const id = await registerDelegation(db, {
      tenantId: TENANT,
      sourceAuthorityRef: `RES-DEL-${runId}`,
      scopeText: "coordinate payroll evidence collection only",
      responsiblePartyId: ASSIGNEE,
      startsAt: "2026-01-01",
      endsAt: "2026-12-31",
      auditRef: `test-audit-${runId}`,
    });
    createdDelegationIds.push(id);
    await expect(revokeDelegation(db, id, { revokedByPartyId: "", revocationReason: "" })).rejects.toThrow(
      /revocation must record/,
    );
    await revokeDelegation(db, id, { revokedByPartyId: REQUESTER, revocationReason: "scope completed" });
    const rows = await db.select().from(familyOfficeDelegations).where(eq(familyOfficeDelegations.id, id));
    expect((rows[0] as { status: string }).status).toBe("REVOKED");
  });

  it("refuses to advance a task under a revoked delegation", async () => {
    const delegationId = await registerDelegation(db, {
      tenantId: TENANT,
      sourceAuthorityRef: `RES-DEL2-${runId}`,
      scopeText: "temporary scope",
      responsiblePartyId: ASSIGNEE,
      startsAt: "2026-01-01",
      endsAt: "2026-12-31",
      auditRef: `test-audit-${runId}`,
    });
    createdDelegationIds.push(delegationId);
    await revokeDelegation(db, delegationId, { revokedByPartyId: REQUESTER, revocationReason: "revoked mid-flight" });
    const taskId = await makeTask({ delegationId });
    await transitionTask(db, { taskId, tenantId: TENANT, toStatus: "CLASSIFY", actorPartyId: ASSIGNEE });
    await transitionTask(db, { taskId, tenantId: TENANT, toStatus: "ASSIGN", actorPartyId: ASSIGNEE });
    await expect(
      transitionTask(db, { taskId, tenantId: TENANT, toStatus: "VERIFY_AUTHORITY", actorPartyId: ASSIGNEE }),
    ).rejects.toThrow(/delegation.*not ACTIVE/);
  });
});

describe("policy/ratification registry invariant", () => {
  it("unresolved policy versions carry NO parameters; values arrive only via ratification", async () => {
    const { policyId, versionId } = await definePolicy(db, {
      tenantId: TENANT,
      policyKey: `test.policy.${runId}`,
      domain: "governance",
      name: `test-policy-${runId}`,
      description: "neutral mechanism test fixture",
      auditRef: `test-audit-${runId}`,
    });
    createdPolicyIds.push(policyId);
    const beforeRows = await db.select().from(familyPolicyVersions).where(eq(familyPolicyVersions.id, versionId));
    expect((beforeRows[0] as { parametersJson: unknown }).parametersJson).toBeNull();

    await registerRatificationAndActivate(db, {
      policyVersionId: versionId,
      decisionId: `DEC-${runId}`,
      authorityRefKind: "RESOLUTION",
      authorityRefId: `RES-${runId}`,
      instrumentRef: `INST-${runId}`,
      evidenceDocumentId: `DOC-${runId}`,
      evidenceDocumentChecksum: "sha256:test",
      decisionMaker: REQUESTER,
      auditRef: `test-audit-${runId}`,
      parameters: { example: 1 },
    });
    const afterRows = await db.select().from(familyPolicyVersions).where(eq(familyPolicyVersions.id, versionId));
    expect((afterRows[0] as { status: string }).status).toBe("RATIFIED");
    expect((afterRows[0] as { parametersJson: unknown }).parametersJson).toBeTruthy();
  });

  it("refuses a ratification without an accountable human decision maker", async () => {
    const { policyId, versionId } = await definePolicy(db, {
      tenantId: TENANT,
      policyKey: `test.policy2.${runId}`,
      domain: "governance",
      name: `test-policy2-${runId}`,
      description: "neutral mechanism test fixture",
      auditRef: `test-audit-${runId}`,
    });
    createdPolicyIds.push(policyId);
    await expect(
      registerRatificationAndActivate(db, {
        policyVersionId: versionId,
        decisionId: `DEC-B-${runId}`,
        authorityRefKind: "RESOLUTION",
        authorityRefId: "RES-B",
        instrumentRef: "INST-B",
        evidenceDocumentId: "DOC-B",
        evidenceDocumentChecksum: "sha256:test",
        decisionMaker: "",
        auditRef: "a",
        parameters: {},
      }),
    ).rejects.toThrow(/human decision maker/);
  });

  it("SQL CHECK refuses parameters on UNRESOLVED/PROPOSED versions (0101 invariant)", async () => {
    const { policyId, versionId } = await definePolicy(db, {
      tenantId: TENANT,
      policyKey: `test.policy3.${runId}`,
      domain: "governance",
      name: `test-policy3-${runId}`,
      description: "check enforcement fixture",
      auditRef: `test-audit-${runId}`,
    });
    createdPolicyIds.push(policyId);
    await expectSqlFailure(
      db.execute(sql`update family_policy_versions set parameters_json = '{"x":1}'::jsonb where id = ${versionId}`),
      /unratified_no_params_check|check constraint/i,
    );
  });
});

describe("append-only lifecycle audit", () => {
  it("the immutability trigger refuses UPDATE and DELETE on transitions", async () => {
    const taskId = await makeTask();
    await transitionTask(db, { taskId, tenantId: TENANT, toStatus: "CLASSIFY", actorPartyId: ASSIGNEE });
    const rows = await db
      .select()
      .from(familyOfficeTaskTransitions)
      .where(eq(familyOfficeTaskTransitions.taskId, taskId))
      .limit(1);
    const id = (rows[0] as { id: string }).id;
    await expectSqlFailure(
      db.execute(sql`update family_office_task_transitions set note = 'tampered' where id = ${id}`),
      /immutable/i,
    );
    await expectSqlFailure(
      db.execute(sql`delete from family_office_task_transitions where id = ${id}`),
      /append-only|cannot be deleted/i,
    );
  });
});
