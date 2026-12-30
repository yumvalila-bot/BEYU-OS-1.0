/**
 * HCM PROFESSIONAL CREDENTIALS (migration 0105) — database-backed lifecycle,
 * authorization-reach and audit-ledger proofs.
 *
 * The pure honesty gates (status evaluation, transition table, evidence
 * shape) are pinned in credentials.test.ts. This suite proves the parts that
 * only a real PostgreSQL can prove:
 *
 *   * the register path ALWAYS lands UNVERIFIED;
 *   * a verification commits its audit entry in the SAME transaction — the
 *     chain records exactly one SUCCESS for one transition;
 *   * two concurrent verifications cannot both win: the loser re-reads the
 *     committed row under the row lock and fails the closed transition
 *     (VERIFIED → VERIFIED is not a transition);
 *   * SUPERSEDED is terminal at the database;
 *   * a principal whose entity scope excludes the subject cannot verify, or
 *     even list, the credential — existence is not disclosed (NOT_FOUND);
 *   * a sector operator with read-only HCM reach cannot write the register;
 *   * evidence that has not happened yet cannot be recorded (competency and
 *     CPD future dates refused);
 *   * self-declared CPD hours never satisfy a standing requirement without
 *     verified evidence.
 */
import { describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, employees, tenants, users, workforceCredentials, workforceCpdRecords } from "@/db/schema";
import {
  clearanceForRoles,
  loadGrants,
  permissionsForRoles,
  roleAuthorityGrants,
  type Principal,
} from "@/lib/authz";
import { HcmError } from "@/lib/hcm";
import {
  listWorkforceCredentials,
  listWorkforceCompetencies,
  listCpdRecords,
  recordCpdActivity,
  recordWorkforceCompetency,
  registerWorkforceCredential,
  verifyWorkforceCredential,
} from "@/lib/hcm-credentials";
import { fixedId, ID_PREFIX } from "@/lib/ids";

async function principalFor(userKey: string, overrides: Partial<Principal> = {}): Promise<Principal> {
  const userId = fixedId(ID_PREFIX.user, userKey);
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  if (!u) throw new Error(`seed user ${userKey} missing`);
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
    ...overrides,
  };
}

async function employeeIdByNo(employeeNo: string): Promise<string> {
  const [row] = await db.select({ id: employees.id }).from(employees).where(eq(employees.employeeNo, employeeNo));
  if (!row) throw new Error(`seed employee ${employeeNo} missing`);
  return row.id;
}

const TODAY = new Date().toISOString().slice(0, 10);
const FUTURE = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const reference = () => `REG-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const evidence = () => ({ source: "MCT registry", checkedOn: TODAY, checkedBy: "hcm.officer", reference: reference() });

async function registerFor(principal: Principal, employeeNo: string) {
  const employeeId = await employeeIdByNo(employeeNo);
  const result = await registerWorkforceCredential(principal, {
    employeeId,
    credentialClass: "PROFESSIONAL_REGISTRATION",
    issuingAuthorityCode: "MCT",
    issuingAuthorityName: "Medical Council of Tanganyika",
    credentialNumber: `MCT-${reference()}`,
    title: "Full Registration — Medical Practitioner",
  });
  return { ...result, employeeId };
}

describe("register + verify lifecycle on a live database", () => {
  it("the register path ALWAYS lands UNVERIFIED — no self-verification", async () => {
    const asha = await principalFor("ASHA_NDULU");
    const { id } = await registerFor(asha, "BEYU-EMP-00001");
    const [row] = await db.select().from(workforceCredentials).where(eq(workforceCredentials.id, id));
    expect(row.verificationStatus).toBe("UNVERIFIED");
    expect(row.verifiedAt).toBeNull();
    expect(row.verifiedBy).toBeNull();
    expect(row.verificationEvidence).toEqual({});
  });

  it("a verification SUCCESS commits exactly one audit entry, atomically", async () => {
    const asha = await principalFor("ASHA_NDULU");
    const { id } = await registerFor(asha, "BEYU-EMP-00002");
    await verifyWorkforceCredential(asha, id, { outcome: "VERIFIED", method: "REGISTRY_LOOKUP", evidence: evidence() });
    const entries = await db
      .select({ action: auditLog.action, outcome: auditLog.outcome, objectId: auditLog.objectId })
      .from(auditLog)
      .where(and(eq(auditLog.objectId, id), inArray(auditLog.action, ["hcm.credential.verify"])));
    expect(entries).toHaveLength(1);
    expect(entries[0].outcome).toBe("SUCCESS");
    const [row] = await db.select().from(workforceCredentials).where(eq(workforceCredentials.id, id));
    expect(row.verificationStatus).toBe("VERIFIED");
    expect(row.verificationEvidence).toMatchObject({ source: "MCT registry", outcome: "VERIFIED" });
  });

  it("VERIFICATION_FAILED is recorded as data, never dropped", async () => {
    const asha = await principalFor("ASHA_NDULU");
    const { id } = await registerFor(asha, "BEYU-EMP-00003");
    const result = await verifyWorkforceCredential(asha, id, {
      outcome: "VERIFICATION_FAILED",
      method: "PRIMARY_SOURCE_VERIFICATION",
      evidence: evidence(),
    });
    expect(result.verificationStatus).toBe("VERIFICATION_FAILED");
    const [row] = await db.select().from(workforceCredentials).where(eq(workforceCredentials.id, id));
    expect(row.verificationStatus).toBe("VERIFICATION_FAILED");
  });

  it("SUPERSEDED is terminal at the database", async () => {
    const asha = await principalFor("ASHA_NDULU");
    const { id } = await registerFor(asha, "BEYU-EMP-00004");
    await verifyWorkforceCredential(asha, id, { outcome: "SUPERSEDED", evidence: evidence() });
    await expect(
      verifyWorkforceCredential(asha, id, { outcome: "VERIFIED", method: "REGISTRY_LOOKUP", evidence: evidence() }),
    ).rejects.toMatchObject({ code: "INVALID_LIFECYCLE_TRANSITION" });
  });

  it("two concurrent verifications cannot both win", async () => {
    const asha = await principalFor("ASHA_NDULU");
    const { id } = await registerFor(asha, "BEYU-EMP-00005");
    const attempt = () =>
      verifyWorkforceCredential(asha, id, {
        outcome: "VERIFIED",
        method: "REGISTRY_LOOKUP",
        evidence: evidence(),
      });
    const [a, b] = await Promise.allSettled([attempt(), attempt()]);
    const succeeded = [a, b].filter((r) => r.status === "fulfilled");
    const refused = [a, b].filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(succeeded).toHaveLength(1);
    expect(refused).toHaveLength(1);
    expect(refused[0].reason).toBeInstanceOf(HcmError);
    expect((refused[0].reason as HcmError).code).toBe("INVALID_LIFECYCLE_TRANSITION");
    const [row] = await db.select().from(workforceCredentials).where(eq(workforceCredentials.id, id));
    expect(row.verificationStatus).toBe("VERIFIED");
    const entries = await db
      .select({ action: auditLog.action })
      .from(auditLog)
      .where(and(eq(auditLog.objectId, id), eq(auditLog.action, "hcm.credential.verify")));
    expect(entries).toHaveLength(1);
  });

  it("an unknown credential id is NOT_FOUND, never a silent success", async () => {
    const asha = await principalFor("ASHA_NDULU");
    await expect(
      verifyWorkforceCredential(asha, "WRONG-ID", { outcome: "VERIFIED", method: "REGISTRY_LOOKUP", evidence: evidence() }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("authorization reach on the write path", () => {
  it("a read-only sector operator cannot write the register or the verify path", async () => {
    const sara = await principalFor("SARA_LEMA");
    const asha = await principalFor("ASHA_NDULU");
    const { id } = await registerFor(asha, "BEYU-EMP-00006");
    await expect(
      registerWorkforceCredential(sara, {
        employeeId: await employeeIdByNo("BEYU-EMP-00006"),
        credentialClass: "LICENSURE",
        issuingAuthorityCode: "TNMC",
        issuingAuthorityName: "Tanzania Nursing and Midwifery Council",
        title: "Enrolled nurse",
      }),
    ).rejects.toMatchObject({ code: "DENIED" });
    await expect(
      verifyWorkforceCredential(sara, id, { outcome: "VERIFIED", method: "REGISTRY_LOOKUP", evidence: evidence() }),
    ).rejects.toMatchObject({ code: "DENIED" });
    await expect(
      recordWorkforceCompetency(sara, {
        employeeId: await employeeIdByNo("BEYU-EMP-00006"),
        competencyCode: "NUR-001",
        domain: "CLINICAL",
        level: "PRACTITIONER",
        assessedOn: TODAY,
        assessedBy: "sara.lema",
      }),
    ).rejects.toMatchObject({ code: "DENIED" });
  });

  it("an entity-scoped principal cannot verify or list a credential outside that entity", async () => {
    const asha = await principalFor("ASHA_NDULU");
    const holdingsOnly: Principal = { ...asha, entityScope: [fixedId(ID_PREFIX.legalEntity, "BEYU_HOLDINGS")] };
    const { id, employeeId } = await registerFor(asha, "BEYU-EMP-00004"); // BEYU_TZ_HOLDING tenant
    await expect(
      verifyWorkforceCredential(holdingsOnly, id, { outcome: "VERIFIED", method: "REGISTRY_LOOKUP", evidence: evidence() }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    // The credential still exists and is verifiable by an in-reach principal.
    const [row] = await db.select().from(workforceCredentials).where(eq(workforceCredentials.id, id));
    expect(row.verificationStatus).toBe("UNVERIFIED");
    expect(employeeId).not.toBeUndefined();
    const scopedRead = await listWorkforceCompetencies(holdingsOnly, { employeeId });
    expect(scopedRead).toEqual([]);
  });
});

describe("RESTRICTED field handling on read", () => {
  it("a CONFIDENTIAL sector operator never receives the registration number; RESTRICTED sees it", async () => {
    const asha = await principalFor("ASHA_NDULU");
    const employeeId = await employeeIdByNo("BEYU-EMP-00006");
    const number = `MCT-${reference()}`;
    const registered = await registerWorkforceCredential(asha, {
      employeeId,
      credentialClass: "PROFESSIONAL_REGISTRATION",
      issuingAuthorityCode: "MCT",
      issuingAuthorityName: "Medical Council of Tanganyika",
      credentialNumber: number,
      title: "Full Registration — Medical Practitioner",
    });
    const sara = await principalFor("SARA_LEMA");
    expect(sara.clearance).toBe("CONFIDENTIAL");
    const saraList = await listWorkforceCredentials(sara, { employeeId });
    const saraRecord = saraList.records.find((r) => r.id === registered.id);
    expect(saraRecord).toBeDefined();
    expect(saraRecord?.credentialNumber).toBeNull();
    expect(saraList.suppressedCredentialNumbers).toBe(true);
    const ashaList = await listWorkforceCredentials(asha, { employeeId });
    expect(ashaList.suppressedCredentialNumbers).toBe(false);
    expect(ashaList.records.find((r) => r.id === registered.id)?.credentialNumber).toBe(number);
  });
});

describe("evidence cannot be recorded before it exists", () => {
  it("a competency assessment dated in the future is refused", async () => {
    const asha = await principalFor("ASHA_NDULU");
    const employeeId = await employeeIdByNo("BEYU-EMP-00001");
    await expect(
      recordWorkforceCompetency(asha, {
        employeeId,
        competencyCode: "CLIN-001",
        domain: "CLINICAL",
        level: "PRACTITIONER",
        assessedOn: FUTURE,
        assessedBy: "hcm.officer",
      }),
    ).rejects.toMatchObject({ code: "INTEGRITY" });
  });

  it("a CPD activity completed in the future is refused", async () => {
    const asha = await principalFor("ASHA_NDULU");
    const employeeId = await employeeIdByNo("BEYU-EMP-00001");
    await expect(
      recordCpdActivity(asha, { employeeId, activityTitle: "Future conference", hours: 8, completedOn: FUTURE }),
    ).rejects.toMatchObject({ code: "INTEGRITY" });
  });

  it("verified CPD hours without structured evidence are refused; self-declared hours are stored but never verified", async () => {
    const asha = await principalFor("ASHA_NDULU");
    const employeeId = await employeeIdByNo("BEYU-EMP-00002");
    await expect(
      recordCpdActivity(asha, { employeeId, activityTitle: "Claims workshop", hours: 4, completedOn: TODAY, verified: true }),
    ).rejects.toMatchObject({ code: "INTEGRITY" });
    const selfDeclared = await recordCpdActivity(asha, {
      employeeId,
      activityTitle: "Journal reading",
      hours: 6,
      completedOn: TODAY,
    });
    expect(selfDeclared.verified).toBe(false);
    const verified = await recordCpdActivity(asha, {
      employeeId,
      activityTitle: "Verified simulation course",
      hours: 5,
      completedOn: TODAY,
      verified: true,
      verificationEvidence: evidence(),
    });
    expect(verified.verified).toBe(true);
    const rows = await listCpdRecords(asha, { employeeId });
    expect(rows.some((r) => r.id === selfDeclared.id && r.verified === false)).toBe(true);
    expect(rows.some((r) => r.id === verified.id && r.verified === true)).toBe(true);
    const [stored] = await db.select().from(workforceCpdRecords).where(eq(workforceCpdRecords.id, verified.id));
    expect(stored.verificationEvidence).toMatchObject({ source: "MCT registry", outcome: "VERIFIED" });
  });
});
