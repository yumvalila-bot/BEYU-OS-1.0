/**
 * Enterprise legal-document registry — service integration tests.
 *
 * Real service, real PostgreSQL, real RBAC/ABAC/tenant scope: no mocks.
 * What has to be proven HERE:
 *   - the 268-row institutional framework (255 numbered + 13 supporting)
 *     seeds idempotently with no renumbering and reports missing rows honestly;
 *   - registration starts at IDENTIFIED and never claims approval;
 *   - transitions are gated: reason required, evidence where mandated,
 *     `contracts:authority` for consequential states, machine-initiated
 *     consequential moves refused, illegal edges refused;
 *   - a refused transition writes NO transition row;
 *   - tenant scope is real: another tenant sees nothing;
 *   - the §22 `legal_document_lifecycle` mirror engages only with a
 *     canonical documentId and a faithful state mapping.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "../../src/db";
import { documents, legalDocumentLifecycle, legalDocumentRegistry, legalDocumentTransitions, tenants, users } from "../../src/db/schema";
import { fixedId, ID_PREFIX } from "../../src/lib/ids";
import { clearanceForRoles, loadGrants, permissionsForRoles, roleAuthorityGrants, type Principal } from "../../src/lib/authz";
import { LegalRegistryError, legalRegistrySummary, readLegalDocument, readLegalRegistry, registerLegalDocument, seedFrameworkRegistry, transitionLegalDocument } from "../../src/lib/legal/registry";

const RUN = Math.random().toString(36).slice(2, 8).toUpperCase();
const CTX = { traceId: `LGL_TEST_${RUN}`, ipAddress: "127.0.0.1", userAgent: "vitest" };
const day = new Date().toISOString().slice(0, 10);

/** CHIEF_GOVERNANCE_OFFICER — documents:registry.manage AND contracts:authority. */
const CGO = "GRACE_KILELE";
/** GROUP_CEO — documents:registry.manage, no contracts:authority. */
const CEO = "AMANI_BEYU";
/** SECTOR_OPERATOR in another tenant — outside the group's scope entirely. */
const OUTSIDER = "SARA_LEMA";

async function principalFor(userKey: string): Promise<Principal> {
  const [u] = await db.select().from(users).where(eq(users.id, fixedId(ID_PREFIX.user, userKey)));
  if (!u) throw new Error(`seed user ${userKey} missing — run npm run seed`);
  const [t] = await db.select().from(tenants).where(eq(tenants.id, u.primaryTenantId));
  const grants = await loadGrants(u.id, u.primaryTenantId);
  const roles = [...new Set(grants.map((g) => g.code))];
  return {
    userId: u.id,
    partyId: u.partyId,
    email: u.email,
    displayName: u.email,
    tenantId: u.primaryTenantId,
    tenantCode: t.code,
    tenantType: t.type,
    roles,
    permissions: permissionsForRoles(roles),
    authorityGrants: roleAuthorityGrants(grants),
    clearance: clearanceForRoles(roles),
    entityScope: [],
    mfaSatisfied: true,
    sessionId: "TEST",
    riskScore: 0,
    emergencyPermissions: [],
  };
}

async function expectRefused(code: string, fn: () => Promise<unknown>): Promise<LegalRegistryError> {
  try {
    await fn();
  } catch (err) {
    expect(err, `expected LegalRegistryError(${code}), got ${err}`).toBeInstanceOf(LegalRegistryError);
    expect((err as LegalRegistryError).code).toBe(code);
    return err as LegalRegistryError;
  }
  throw new Error(`expected LegalRegistryError(${code}) but the call succeeded`);
}

let cgo: Principal;
let ceo: Principal;
let outsider: Principal;
const seededIds: string[] = [];

beforeAll(async () => {
  cgo = await principalFor(CGO);
  ceo = await principalFor(CEO);
  outsider = await principalFor(OUTSIDER);
  // Purge any framework rows left by an earlier run so the seed assertions
  // start from zero. Framework rows carry no transitions (they register at
  // IDENTIFIED and only native docs are transitioned in this file).
  await db
    .delete(legalDocumentRegistry)
    .where(and(eq(legalDocumentRegistry.tenantId, cgo.tenantId), isNotNull(legalDocumentRegistry.inventoryId)));
});

afterAll(async () => {
  // Clean this run's native rows; framework rows are restored by reseeding.
  if (seededIds.length > 0) {
    await db.delete(legalDocumentTransitions).where(inArray(legalDocumentTransitions.registryId, seededIds));
    await db.delete(legalDocumentRegistry).where(inArray(legalDocumentRegistry.id, seededIds));
  }
});

describe("framework seed (255 numbered + 13 supporting)", () => {
  it("seeds every inventory row exactly once, idempotently, all at IDENTIFIED", async () => {
    const first = await seedFrameworkRegistry(cgo);
    expect(first.failed).toEqual([]);
    expect(first.inserted).toBe(268);
    expect(first.skipped).toBe(0);

    const second = await seedFrameworkRegistry(cgo);
    expect(second.inserted).toBe(0);
    expect(second.skipped).toBe(268);
    expect(second.failed).toEqual([]);

    const rows = await db
      .select({ state: legalDocumentRegistry.lifecycleState, inv: legalDocumentRegistry.inventoryId, code: legalDocumentRegistry.registryCode })
      .from(legalDocumentRegistry)
      .where(eq(legalDocumentRegistry.tenantId, cgo.tenantId));
    const frameworkRows = rows.filter((r) => r.inv !== null);
    expect(frameworkRows).toHaveLength(268);
    // Nothing may claim approval at registration time.
    expect(new Set(frameworkRows.map((r) => r.state))).toEqual(new Set(["IDENTIFIED"]));
    // Registry codes are derived from the inventory id — no renumbering.
    expect(frameworkRows.find((r) => r.inv === "A01")?.code).toBe("BEYU-LGL-A01");
    expect(frameworkRows.find((r) => r.inv === "L14")?.code).toBe("BEYU-LGL-L14");
    expect(frameworkRows.find((r) => r.inv === "RES")?.code).toBe("BEYU-LGL-RES");
  }, 60_000);

  it("reconciliation reports missing inventory rows by id, never silently", async () => {
    const before = await legalRegistrySummary(cgo, day);
    expect(before.framework).toEqual({ expected: 268, present: 268, missing: [] });

    // Remove one framework row (superuser test connection) and prove the
    // summary names it; then restore through the seed.
    const [a01] = await db
      .select({ id: legalDocumentRegistry.id })
      .from(legalDocumentRegistry)
      .where(and(eq(legalDocumentRegistry.tenantId, cgo.tenantId), eq(legalDocumentRegistry.inventoryId, "A01")))
      .limit(1);
    expect(a01).toBeTruthy();
    await db.delete(legalDocumentRegistry).where(eq(legalDocumentRegistry.id, a01.id));

    const during = await legalRegistrySummary(cgo, day);
    expect(during.framework.present).toBe(267);
    expect(during.framework.missing).toEqual(["A01"]);

    const restore = await seedFrameworkRegistry(cgo);
    expect(restore.inserted).toBe(1);
    const after = await legalRegistrySummary(cgo, day);
    expect(after.framework.missing).toEqual([]);
  }, 60_000);

  it("summary exposes state, entity and jurisdiction facets", async () => {
    const s = await legalRegistrySummary(cgo, day);
    expect(s.total).toBeGreaterThanOrEqual(268);
    expect(s.byState.IDENTIFIED).toBeGreaterThanOrEqual(268);
    expect(s.byEntity.BEYU_FAMILY_TRUST).toBeGreaterThanOrEqual(1);
    expect(s.byEntity.MULTI_INSTITUTION).toBeGreaterThanOrEqual(1);
    expect(s.byJurisdiction.TZA).toBeGreaterThanOrEqual(1);
    expect(s.legalHold).toBe(0);
    expect(s.asOf).toBe(day);
  });
});

describe("registration", () => {
  it("starts a native document at IDENTIFIED and refuses duplicate inventory ids", async () => {
    const created = await registerLegalDocument(
      ceo,
      {
        title: `Native Test Agreement ${RUN}`,
        documentType: "AGREEMENT",
        category: "F",
        entityCode: "BEYU_HOLDING",
        inventoryId: `T-${RUN}`,
        source: "NATIVE",
      },
      CTX,
    );
    seededIds.push(created.id);
    expect(created.registryCode).toBe(`BEYU-LGL-T-${RUN}`);

    const { row } = await readLegalDocument(cgo, created.id);
    expect(row.lifecycleState).toBe("IDENTIFIED");
    expect(row.source).toBe("NATIVE");

    await expectRefused("DUPLICATE_INVENTORY_ID", () =>
      registerLegalDocument(
        ceo,
        { title: "Dup", documentType: "AGREEMENT", entityCode: "BEYU_HOLDING", inventoryId: `T-${RUN}` },
        CTX,
      ),
    );
  });

  it("validates the controlled vocabularies", async () => {
    await expectRefused("VALIDATION_FAILED", () =>
      registerLegalDocument(ceo, { title: "x", documentType: "NOT_A_TYPE" as never, entityCode: "BEYU_HOLDING" }, CTX),
    );
    await expectRefused("VALIDATION_FAILED", () =>
      registerLegalDocument(ceo, { title: "x", documentType: "AGREEMENT", entityCode: "ACME" as never }, CTX),
    );
    await expectRefused("VALIDATION_FAILED", () =>
      registerLegalDocument(ceo, { title: "x", documentType: "AGREEMENT", entityCode: "BEYU_HOLDING", subJurisdiction: "AMERICA" as never }, CTX),
    );
  });

  it("denies registration without documents:registry.manage", async () => {
    await expectRefused("FORBIDDEN", () =>
      registerLegalDocument(outsider, { title: " Outsider ", documentType: "AGREEMENT", entityCode: "BEYU_HOLDING" }, CTX),
    );
  });
});

describe("governed transitions", () => {
  let docId: string;

  it("walks the review gate with reasons and records evidence rows", async () => {
    const created = await registerLegalDocument(
      ceo,
      { title: `Lifecycle Walk ${RUN}`, documentType: "AGREEMENT", category: "F", entityCode: "BEYU_HOLDING" },
      CTX,
    );
    seededIds.push(created.id);
    docId = created.id;

    const path = ["REQUIRED", "PLANNED", "DRAFTING", "INTERNAL_REVIEW", "LEGAL_REVIEW", "APPROVAL_PENDING"] as const;
    let from = "IDENTIFIED";
    for (const to of path) {
      const res = await transitionLegalDocument(ceo, { registryId: docId, to, reason: `Advance to ${to} per review workflow ${RUN}` }, CTX);
      expect(res.from).toBe(from);
      expect(res.to).toBe(to);
      from = to;
    }

    const { row, transitions } = await readLegalDocument(cgo, docId);
    expect(row.lifecycleState).toBe("APPROVAL_PENDING");
    expect(transitions).toHaveLength(path.length);
    expect(transitions[0].actorUserId).toBe(ceo.userId);
    expect(transitions[0].reason).toContain(RUN);
  }, 30_000);

  it("refuses a no-reason transition without writing a row", async () => {
    const before = await readLegalDocument(cgo, docId);
    await expectRefused("REASON_REQUIRED", () =>
      transitionLegalDocument(ceo, { registryId: docId, to: "APPROVED", reason: "ok" }, CTX),
    );
    const after = await readLegalDocument(cgo, docId);
    expect(after.transitions).toHaveLength(before.transitions.length);
    expect(after.row.lifecycleState).toBe("APPROVAL_PENDING");
  });

  it("refuses an illegal edge with the structural reason", async () => {
    await expectRefused("INVALID_TRANSITION", () =>
      transitionLegalDocument(ceo, { registryId: docId, to: "DISPOSED", reason: "attempt direct disposal from approval pending" }, CTX),
    );
  });

  it("refuses a consequential move without contracts:authority", async () => {
    await expectRefused("AUTHORITY_REQUIRED", () =>
      transitionLegalDocument(ceo, { registryId: docId, to: "APPROVED", reason: "CEO approves without authority capability" }, CTX),
    );
  });

  it("refuses a machine-initiated consequential move even with authority", async () => {
    await expectRefused("MACHINE_INITIATED_REFUSED", () =>
      transitionLegalDocument(cgo, { registryId: docId, to: "APPROVED", reason: "automated approval attempt", machineInitiated: true }, CTX),
    );
  });

  it("lets the governance officer approve and activate as a human", async () => {
    const approved = await transitionLegalDocument(cgo, { registryId: docId, to: "APPROVED", reason: `Governance approval ${RUN}`, authorityRef: `GOV-APR-${RUN}` }, CTX);
    expect(approved.to).toBe("APPROVED");
    const activated = await transitionLegalDocument(cgo, { registryId: docId, to: "ACTIVE", reason: `Instrument brought into force ${RUN}` }, CTX);
    expect(activated.to).toBe("ACTIVE");

    const { transitions } = await readLegalDocument(cgo, docId);
    const approval = transitions.find((t) => t.toState === "APPROVED");
    expect(approval?.authorityRef).toBe(`GOV-APR-${RUN}`);
    expect(approval?.machineInitiated).toBe(false);
  });

  it("requires evidence to enter DISPUTED", async () => {
    await expectRefused("EVIDENCE_REQUIRED", () =>
      transitionLegalDocument(cgo, { registryId: docId, to: "DISPUTED", reason: "counterparty raised a dispute claim" }, CTX),
    );
    const ok = await transitionLegalDocument(
      cgo,
      { registryId: docId, to: "DISPUTED", reason: `Dispute opened with evidence ${RUN}`, evidenceRefs: [`EVID-${RUN}`] },
      CTX,
    );
    expect(ok.to).toBe("DISPUTED");
    const resolved = await transitionLegalDocument(cgo, { registryId: docId, to: "ACTIVE", reason: `Dispute resolved by governed settlement ${RUN}`, evidenceRefs: [`EVID-RES-${RUN}`] }, CTX);
    expect(resolved.to).toBe("ACTIVE");
  }, 30_000);

  it("denies another tenant's document outright", async () => {
    await expectRefused("NOT_FOUND", () =>
      transitionLegalDocument(outsider, { registryId: docId, to: "TERMINATED", reason: "outsider attempts termination" }, CTX),
    );
    await expectRefused("NOT_FOUND", () => readLegalDocument(outsider, docId));
    const list = await readLegalRegistry(outsider, { limit: 10 });
    expect(list.items.find((r) => r.id === docId)).toBeUndefined();
  });
});

describe("§22 lifecycle mirror", () => {
  it("mirrors faithful states onto legal_document_lifecycle only with a documentId", async () => {
    // Canonical document row (bytes/checksum stay owned by `documents`).
    const documentId = `DOC_TEST_${RUN}`;
    await db.insert(documents).values({
      id: documentId,
      tenantId: cgo.tenantId,
      fileName: `mirror-${RUN}.pdf`,
      fileType: "application/pdf",
      category: "LEGAL",
      description: "Mirror integration test document",
      source: "TEST",
      uploadedBy: cgo.userId,
      checksum: `sha256-${RUN}`,
      storageUri: `test://mirror/${RUN}`,
      retentionCode: "LEGAL_7Y",
    });

    const withDoc = await registerLegalDocument(
      cgo,
      { title: `Mirror Doc ${RUN}`, documentType: "POLICY", category: "F", entityCode: "BEYU_HOLDING", documentId },
      CTX,
    );
    seededIds.push(withDoc.id);

    // DRAFTING maps to §22 DRAFT → a lifecycle row appears.
    await transitionLegalDocument(cgo, { registryId: withDoc.id, to: "REQUIRED", reason: `mirror step one ${RUN}` }, CTX);
    const drafted = await transitionLegalDocument(cgo, { registryId: withDoc.id, to: "PLANNED", reason: `mirror step two ${RUN}` }, CTX);
    expect(drafted.mirroredSection22).toBe(false); // PLANNED has no faithful §22 state
    const toDraft = await transitionLegalDocument(cgo, { registryId: withDoc.id, to: "DRAFTING", reason: `mirror step three ${RUN}` }, CTX);
    expect(toDraft.mirroredSection22).toBe(true);

    const mirrored = await db
      .select()
      .from(legalDocumentLifecycle)
      .where(and(eq(legalDocumentLifecycle.tenantId, cgo.tenantId), eq(legalDocumentLifecycle.documentId, documentId)));
    expect(mirrored).toHaveLength(1);
    expect(mirrored[0].state).toBe("DRAFT");

    // UNDER_REVIEW mapping updates the same row (no duplicate versions).
    await transitionLegalDocument(cgo, { registryId: withDoc.id, to: "INTERNAL_REVIEW", reason: `mirror step four ${RUN}` }, CTX);
    const mirrored2 = await db
      .select()
      .from(legalDocumentLifecycle)
      .where(and(eq(legalDocumentLifecycle.tenantId, cgo.tenantId), eq(legalDocumentLifecycle.documentId, documentId)));
    expect(mirrored2).toHaveLength(1);
    expect(mirrored2[0].state).toBe("UNDER_REVIEW");

    // A registry row WITHOUT a documentId never creates §22 rows.
    const noDoc = await registerLegalDocument(
      cgo,
      { title: `No Mirror ${RUN}`, documentType: "POLICY", category: "F", entityCode: "BEYU_HOLDING" },
      CTX,
    );
    seededIds.push(noDoc.id);
    await transitionLegalDocument(cgo, { registryId: noDoc.id, to: "REQUIRED", reason: `no mirror step ${RUN}` }, CTX);
    const step2 = await transitionLegalDocument(cgo, { registryId: noDoc.id, to: "PLANNED", reason: `no mirror step two ${RUN}` }, CTX);
    expect(step2.mirroredSection22).toBe(false);

    // Cleanup order respects FKs: the §22 mirror row first, then the document.
    await db
      .delete(legalDocumentLifecycle)
      .where(and(eq(legalDocumentLifecycle.tenantId, cgo.tenantId), eq(legalDocumentLifecycle.documentId, documentId)));
    await db.delete(documents).where(eq(documents.id, documentId));
  }, 30_000);
});
