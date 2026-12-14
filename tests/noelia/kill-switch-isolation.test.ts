/**
 * P0 remediation — NOELIA human stop isolation.
 *
 * Database assertions connect as the runtime role (NOSUPERUSER NOBYPASSRLS): a
 * superuser connection bypasses row security and would pass falsely. Service
 * assertions use the privileged test connection, which sees every row, and so
 * prove that the service itself never changes another owner's stop.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { and, eq } from "drizzle-orm";
import { db, withDatabaseTransactionContext } from "@/db";
import { noeliaKillSwitch, users } from "@/db/schema";
import type { Principal } from "@/lib/authz";
import { HIGH_RISK_PERMISSIONS, ROLES } from "@/lib/constants";
import { loadActiveStops, stopApplies } from "@/lib/noelia/active-stops";
import { setNoeliaExecutionControl } from "@/lib/noelia/execution-control";
import { principal } from "./fixtures";

const RUNTIME_URL = process.env.BEYU_RUNTIME_DATABASE_URL ?? process.env.DATABASE_URL;
const A = "TEN_BEYU_HEALTH";
const B = "TEN_BEYU_FOUNDATION";
const ROLLBACK = "__ROLLBACK__";
const RLS_DENIED = /row-level security/;

describe("kill switch row security (runtime role)", () => {
  let client: Client;

  beforeAll(async () => {
    client = new Client({ connectionString: RUNTIME_URL });
    await client.connect();
  });
  afterAll(async () => {
    await client.end();
  });
  beforeEach(async () => {
    await client.query("rollback");
    await client.query("begin");
  });
  afterAll(async () => {
    await client.query("rollback").catch(() => undefined);
  });

  async function scope(tenant: string, global = false): Promise<void> {
    await client.query("select set_config('beyu.current_tenant_ids', $1, true), set_config('beyu.global_scope', $2, true)", [tenant, global ? "on" : "off"]);
  }

  async function insert(id: string, ref: string, tenantId: string | null) {
    return client.query(
      `insert into noelia_kill_switch (id, target_type, target_ref, reason, activated_by, tenant_id)
       values ($1, 'TOOL', $2, 'isolation test', 'USR_TEST', $3)`,
      [id, ref, tenantId],
    );
  }

  it("refuses a platform-wide stop written from a tenant context", async () => {
    await scope(A);
    await expect(insert("KSW_ISO_1", "iso.tool", null)).rejects.toThrow(RLS_DENIED);
  });

  it("lets a tenant read but not change or take over a platform-wide stop", async () => {
    await scope("", true);
    await insert("KSW_ISO_2", "iso.tool", null);
    await scope(B);
    expect((await client.query("select id from noelia_kill_switch where id = 'KSW_ISO_2'")).rowCount).toBe(1);
    expect((await client.query("update noelia_kill_switch set enabled = false where id = 'KSW_ISO_2'")).rowCount).toBe(0);
    expect((await client.query("update noelia_kill_switch set tenant_id = $1 where id = 'KSW_ISO_2'", [B])).rowCount).toBe(0);
  });

  it("lets each tenant and the platform hold their own stop on one target", async () => {
    await scope(A);
    await insert("KSW_ISO_3A", "iso.shared", A);
    await scope(B);
    await insert("KSW_ISO_3B", "iso.shared", B);
    await scope("", true);
    await insert("KSW_ISO_3P", "iso.shared", null);
    const rows = await client.query("select id from noelia_kill_switch where target_ref = 'iso.shared'");
    expect(rows.rowCount).toBe(3);
  });

  it("hides one tenant's stop from another and protects it from change", async () => {
    await scope(A);
    await insert("KSW_ISO_4", "iso.tool", A);
    await scope(B);
    expect((await client.query("select id from noelia_kill_switch where id = 'KSW_ISO_4'")).rowCount).toBe(0);
    expect((await client.query("update noelia_kill_switch set enabled = false where id = 'KSW_ISO_4'")).rowCount).toBe(0);
  });
});

async function rolledBack(fn: () => Promise<void>): Promise<void> {
  try {
    await withDatabaseTransactionContext(async () => {
      await fn();
      throw new Error(ROLLBACK);
    });
  } catch (error) {
    if ((error as Error).message !== ROLLBACK) throw error;
  }
}

/** A seeded human given exactly the stop grants a test names. Rolled back with the test. */
async function operator(tenantIds: Array<string | null>): Promise<Principal> {
  const [person] = await db.select().from(users).where(eq(users.email, "risk@beyu.os")).limit(1);
  await db.update(users).set({ mfaEnrolled: true }).where(eq(users.id, person.id));
  return principal({
    userId: person.id,
    partyId: person.partyId,
    tenantId: A,
    mfaSatisfied: true,
    authorityGrants: tenantIds.map((tenantId, index) => ({
      sourceId: `RAS_STOP_${index}`,
      source: "ROLE_ASSIGNMENT" as const,
      role: "CHIEF_RISK_COMPLIANCE",
      permission: "ai:killswitch.manage" as const,
      tenantId,
      legalEntityId: null,
      countryCode: null,
      validFrom: null,
      validTo: null,
    })),
  });
}

const command = (over: Partial<Parameters<typeof setNoeliaExecutionControl>[0]> & { principal: Principal }) =>
  setNoeliaExecutionControl({
    command: "STOP",
    targetType: "TOOL",
    targetRef: "iso.service.tool",
    reason: "isolation test stop",
    traceId: "TRACE_KILL_SWITCH_ISOLATION",
    ...over,
  });

const rowsFor = (targetRef: string) => db.select().from(noeliaKillSwitch)
  .where(and(eq(noeliaKillSwitch.targetType, "TOOL"), eq(noeliaKillSwitch.targetRef, targetRef)));

describe("kill switch service and evaluation", () => {
  it("never moves or lifts another owner's stop", async () => {
    await rolledBack(async () => {
      const onlyA = await operator([A]);
      const onlyB = await operator([B]);
      await command({ principal: onlyA, targetTenantId: A });
      await expect(command({ principal: onlyB, targetTenantId: B, command: "RESUME" })).rejects.toMatchObject({ code: "STOP_NOT_ACTIVE" });
      await command({ principal: onlyB, targetTenantId: B });
      const rows = await rowsFor("iso.service.tool");
      expect(rows.map((row) => [row.tenantId, row.enabled]).sort()).toEqual([[B, true], [A, true]].sort());
    });
  });

  it("refuses a platform-wide command without an unscoped grant", async () => {
    await rolledBack(async () => {
      const onlyA = await operator([A]);
      await expect(command({ principal: onlyA, targetTenantId: null })).rejects.toMatchObject({ code: "HUMAN_CONTROL_DENIED" });
    });
  });

  it("owns a tenant stop by the tenant it stops", async () => {
    await rolledBack(async () => {
      const global = await operator([null]);
      await command({ principal: global, targetType: "TENANT", targetRef: B });
      const stops = await loadActiveStops([B]);
      expect(stops.some((stop) => stop.targetType === "TENANT" && stopApplies(stop, { tenantIds: [B] }))).toBe(true);
    });
  });

  it("loads platform and own live stops only", async () => {
    await rolledBack(async () => {
      const base = { targetType: "TOOL", reason: "isolation test", activatedBy: "USR_TEST" };
      await db.insert(noeliaKillSwitch).values([
        { ...base, id: "KSW_L_PLATFORM", targetRef: "iso.platform", tenantId: null },
        { ...base, id: "KSW_L_OWN", targetRef: "iso.own", tenantId: A },
        { ...base, id: "KSW_L_OTHER", targetRef: "iso.other", tenantId: B },
        { ...base, id: "KSW_L_EXPIRED", targetRef: "iso.expired", tenantId: A, expiresAt: new Date(Date.now() - 1000) },
      ]);
      const ids = (await loadActiveStops([A])).map((stop) => stop.id);
      expect(ids).toEqual(expect.arrayContaining(["KSW_L_PLATFORM", "KSW_L_OWN"]));
      expect(ids).not.toContain("KSW_L_OTHER");
      expect(ids).not.toContain("KSW_L_EXPIRED");
    });
  });

  it("can be operated by named human roles only, with MFA", () => {
    const holders = Object.entries(ROLES).filter(([, role]) => role.permissions.includes("ai:killswitch.manage")).map(([code]) => code);
    expect(holders.sort()).toEqual(["CHIEF_GOVERNANCE_OFFICER", "CHIEF_RISK_COMPLIANCE"]);
    expect(HIGH_RISK_PERMISSIONS).toContain("ai:killswitch.manage");
  });
});
