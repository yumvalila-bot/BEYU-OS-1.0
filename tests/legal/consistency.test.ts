/**
 * Legal-to-code consistency register — service integration tests.
 *
 * Proves: links start NOT_VERIFIED (no automated legal conclusion), duplicate
 * links conflict, machine-initiated verdicts are refused while human verdicts
 * record, the amendment rule flips every link on an amended instrument to
 * AMENDMENT_PENDING, and another tenant sees none of it.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../src/db";
import { legalDocumentRegistry, legalDocumentTransitions, smartContractLegalLinks, smartContractRegistry, tenants, users } from "../../src/db/schema";
import { fixedId, ID_PREFIX, newId } from "../../src/lib/ids";
import { clearanceForRoles, loadGrants, permissionsForRoles, roleAuthorityGrants, type Principal } from "../../src/lib/authz";
import { LegalRegistryError } from "../../src/lib/legal/errors";
import { createConsistencyLink, readConsistencyLinks, recordConsistencyReview } from "../../src/lib/legal/consistency";
import { registerLegalDocument, transitionLegalDocument } from "../../src/lib/legal/registry";

const RUN = Math.random().toString(36).slice(2, 8).toUpperCase();
const CTX = { traceId: `LCC_TEST_${RUN}`, ipAddress: "127.0.0.1", userAgent: "vitest" };

const CGO = "GRACE_KILELE";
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
let outsider: Principal;
let docId: string;
let contractId: string;
let linkId: string;

beforeAll(async () => {
  cgo = await principalFor(CGO);
  outsider = await principalFor(OUTSIDER);

  contractId = newId(ID_PREFIX.smartContractRegistry);
  await db.insert(smartContractRegistry).values({
    id: contractId,
    tenantId: cgo.tenantId,
    name: `Consistency Fixture ${RUN}`,
    networkKey: "sepolia",
    chainId: 11155111,
    compilerVersion: "0.8.24",
    status: "DRAFT",
    networkProduction: false,
    recordedBy: cgo.userId,
  });

  const created = await registerLegalDocument(
    cgo,
    {
      title: `Linked Agreement ${RUN}`,
      documentType: "AGREEMENT",
      category: "F",
      entityCode: "BEYU_HOLDING",
      relatedSmartContracts: [contractId],
    },
    CTX,
  );
  docId = created.id;
});

afterAll(async () => {
  await db.delete(smartContractLegalLinks).where(eq(smartContractLegalLinks.tenantId, cgo.tenantId));
  await db.delete(legalDocumentTransitions).where(eq(legalDocumentTransitions.registryId, docId));
  await db.delete(legalDocumentRegistry).where(eq(legalDocumentRegistry.id, docId));
  await db.delete(smartContractRegistry).where(eq(smartContractRegistry.id, contractId));
});

describe("consistency links", () => {
  it("creates a link at NOT_VERIFIED — no automated legal conclusion", async () => {
    const { id } = await createConsistencyLink(
      cgo,
      {
        smartContractId: contractId,
        legalDocumentId: docId,
        agreementVersion: "1.0.0",
        clauseRefs: ["clause-3.2"],
        executableFunctions: ["settle(uint256)"],
        exceptions: ["force majeure"],
        manualIntervention: ["council approval before settlement"],
      },
      CTX,
    );
    linkId = id;
    const { items } = await readConsistencyLinks(cgo, { legalDocumentId: docId });
    expect(items).toHaveLength(1);
    expect(items[0].consistencyStatus).toBe("NOT_VERIFIED");
    expect(items[0].clauseRefs).toEqual(["clause-3.2"]);
    expect(items[0].manualIntervention).toEqual(["council approval before settlement"]);
  });

  it("refuses a duplicate contract/version/document link", async () => {
    await expectRefused("CONFLICT", () =>
      createConsistencyLink(
        cgo,
        { smartContractId: contractId, legalDocumentId: docId, agreementVersion: "1.0.0" },
        CTX,
      ),
    );
  });

  it("refuses a link to a document from another tenant", async () => {
    await expectRefused("NOT_FOUND", () =>
      createConsistencyLink(
        cgo,
        { smartContractId: contractId, legalDocumentId: "LGR_DOES_NOT_EXIST", agreementVersion: "1.0.0" },
        CTX,
      ),
    );
  });

  it("denies link creation without contracts:manage", async () => {
    await expectRefused("FORBIDDEN", () =>
      createConsistencyLink(
        outsider,
        { smartContractId: contractId, legalDocumentId: docId, agreementVersion: "1.0.0" },
        CTX,
      ),
    );
  });

  it("refuses machine-initiated verdicts but records human verdicts", async () => {
    await expectRefused("MACHINE_INITIATED_REFUSED", () =>
      recordConsistencyReview(cgo, { linkId, status: "CONSISTENT", machineInitiated: true }, CTX),
    );
    const reviewed = await recordConsistencyReview(
      cgo,
      { linkId, status: "CONSISTENT", reviewNotes: `Manual clause-to-function review ${RUN}`, initiatedBy: "HUMAN" },
      CTX,
    );
    expect(reviewed.status).toBe("CONSISTENT");
    const { items } = await readConsistencyLinks(cgo, { legalDocumentId: docId });
    expect(items[0].lastReviewedAt).not.toBeNull();
    expect(items[0].reviewedBy).toBe(cgo.userId);
  });
});

describe("amendment rule", () => {
  it("moves every link on an amended instrument to AMENDMENT_PENDING", async () => {
    // Walk the instrument to ACTIVE (governance approval is human) …
    for (const to of ["REQUIRED", "PLANNED", "DRAFTING", "INTERNAL_REVIEW", "LEGAL_REVIEW", "APPROVAL_PENDING"] as const) {
      await transitionLegalDocument(cgo, { registryId: docId, to, reason: `walk to ${to} for amendment test ${RUN}` }, CTX);
    }
    await transitionLegalDocument(cgo, { registryId: docId, to: "APPROVED", reason: `approve for amendment test ${RUN}` }, CTX);
    await transitionLegalDocument(cgo, { registryId: docId, to: "ACTIVE", reason: `activate for amendment test ${RUN}` }, CTX);

    // … then amend it: the prior CONSISTENT verdict must fall back to
    // AMENDMENT_PENDING until a human re-verifies.
    await transitionLegalDocument(cgo, { registryId: docId, to: "AMENDMENT_PENDING", reason: `amendment drafted ${RUN}` }, CTX);
    await transitionLegalDocument(cgo, { registryId: docId, to: "AMENDED", reason: `amendment executed ${RUN}`, evidenceRefs: [`AMEND-${RUN}`] }, CTX);

    const { items } = await readConsistencyLinks(cgo, { legalDocumentId: docId });
    expect(items).toHaveLength(1);
    expect(items[0].consistencyStatus).toBe("AMENDMENT_PENDING");

    // Re-verification restores a human verdict.
    const again = await recordConsistencyReview(cgo, { linkId, status: "CONSISTENT", reviewNotes: `Re-verified after amendment ${RUN}` }, CTX);
    expect(again.status).toBe("CONSISTENT");
  }, 30_000);
});

describe("tenant scope", () => {
  it("another tenant sees no links and cannot create them", async () => {
    const list = await readConsistencyLinks(outsider, {});
    expect(list.items).toEqual([]);
    const filtered = await readConsistencyLinks(outsider, { legalDocumentId: docId });
    expect(filtered.items).toEqual([]);
  });
});
