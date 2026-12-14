/**
 * P0 remediation — private memory across users.
 *
 * Row-security assertions connect as the runtime role (NOSUPERUSER NOBYPASSRLS).
 * Service assertions use the privileged test connection, which bypasses row
 * security, and so prove the application rules on their own.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { enterpriseMemory, noeliaMemoryExceptions } from "@/db/schema";
import type { Principal } from "@/lib/authz";
import { BeyuNoeliaMemoryService } from "@/lib/noelia/enterprise-memory";
import { grantMemoryException, revokeMemoryException } from "@/lib/noelia/memory-exceptions";
import { requestedNoeliaTarget, resolveNoeliaAuthorizedScope } from "@/lib/noelia/scope-service";
import { withTenantDatabaseContext } from "@/lib/tenant-scope";
import { seededPrincipal } from "./db-fixtures";

const RUNTIME_URL = process.env.BEYU_RUNTIME_DATABASE_URL ?? process.env.DATABASE_URL;
const RLS_DENIED = /row-level security/;
const PURPOSE = "Handover of open items during leave";
const MARK = `privacyprobe${Date.now()}`;
const memory = new BeyuNoeliaMemoryService();

let owner: Principal;
let other: Principal;
const memoryIds: string[] = [];
const exceptionIds: string[] = [];

async function as<T>(person: Principal, run: (context: Parameters<BeyuNoeliaMemoryService["search"]>[0]) => Promise<T>): Promise<T> {
  return withTenantDatabaseContext(person, async () => {
    const scope = await resolveNoeliaAuthorizedScope(person);
    return run({ principal: person, traceId: `TRACE_${MARK}`, target: requestedNoeliaTarget(person), scope, approval: null });
  });
}

async function write(memoryClass: string): Promise<string> {
  const written = await as(owner, (context) => memory.write(context, { memoryClass, content: `${MARK} ${memoryClass} note`, classification: "INTERNAL" }));
  const id = (written.metadata as { memoryId: string }).memoryId;
  memoryIds.push(id);
  return id;
}

async function idsSeenBy(person: Principal, purpose?: string): Promise<string[]> {
  const result = await as(person, (context) => memory.search(context, { query: MARK, limit: 50, ...(purpose ? { purpose } : {}) }));
  return ((result.metadata?.records ?? []) as Array<{ id: string }>).map((row) => row.id);
}

let privateId: string;
let sharedId: string;

beforeAll(async () => {
  owner = await seededPrincipal("cfo@beyu.os");
  other = await seededPrincipal("ceo@beyu.os");
  privateId = await write("USER");
  sharedId = await write("ENTERPRISE");
});

afterAll(async () => {
  if (exceptionIds.length) await db.delete(noeliaMemoryExceptions).where(inArray(noeliaMemoryExceptions.id, exceptionIds));
  if (memoryIds.length) await db.delete(enterpriseMemory).where(inArray(enterpriseMemory.id, memoryIds));
});

describe("private memory service", () => {
  it("returns private memory to its owner only", async () => {
    expect(await idsSeenBy(owner)).toEqual(expect.arrayContaining([privateId, sharedId]));
    const seen = await idsSeenBy(other);
    expect(seen).toContain(sharedId);
    expect(seen).not.toContain(privateId);
  });

  it("opens it only for the granted person and purpose, until revoked", async () => {
    const { id } = await grantMemoryException(owner, { granteeUserId: other.userId, purpose: PURPOSE, expiresAt: new Date(Date.now() + 86_400_000) }, `TRACE_${MARK}`);
    exceptionIds.push(id);
    expect(await idsSeenBy(other)).not.toContain(privateId);
    expect(await idsSeenBy(other, "A different stated purpose")).not.toContain(privateId);
    expect(await idsSeenBy(other, PURPOSE)).toContain(privateId);
    await expect(revokeMemoryException(other, id, `TRACE_${MARK}`)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await revokeMemoryException(owner, id, `TRACE_${MARK}`);
    expect(await idsSeenBy(other, PURPOSE)).not.toContain(privateId);
  });

  it("refuses self grants and grants beyond the maximum lifetime", async () => {
    await expect(grantMemoryException(owner, { granteeUserId: owner.userId, purpose: PURPOSE, expiresAt: new Date(Date.now() + 86_400_000) }, "TRACE")).rejects.toMatchObject({ code: "INVALID_GRANTEE" });
    await expect(grantMemoryException(owner, { granteeUserId: other.userId, purpose: PURPOSE, expiresAt: new Date(Date.now() + 90 * 86_400_000) }, "TRACE")).rejects.toMatchObject({ code: "INVALID_EXPIRY" });
  });
});

describe("private memory row security (runtime role)", () => {
  let client: Client;

  beforeAll(async () => {
    client = new Client({ connectionString: RUNTIME_URL });
    await client.connect();
  });
  afterAll(async () => {
    await client.query("rollback").catch(() => undefined);
    await client.end();
  });
  beforeEach(async () => {
    await client.query("rollback");
    await client.query("begin");
  });

  async function actor(userId: string, surface = ""): Promise<void> {
    await client.query(
      "select set_config('beyu.current_tenant_ids', $1, true), set_config('beyu.actor_user_id', $2, true), set_config('beyu.noelia_surface', $3, true)",
      [owner.tenantId, userId, surface],
    );
  }

  const insert = (id: string, ownerId: string, memoryClass: string, space = "ORGANIZATIONAL") => client.query(
    `insert into enterprise_memory (id, tenant_id, owner_user_id, memory_class, content, provenance, effective_from, created_by, memory_space)
     values ($1, $2, $3, $4, 'rls probe', 'test', current_date, $3, $5)`,
    [id, owner.tenantId, ownerId, memoryClass, space],
  );
  const count = async (id: string) => (await client.query("select id from enterprise_memory where id = $1", [id])).rowCount;
  const grant = (expires: string) => client.query(
    `insert into noelia_memory_exceptions (id, tenant_id, owner_user_id, grantee_user_id, purpose, expires_at)
     values ('NMX_RLS', $1, $2, $3, $4, now() + $5::interval)`,
    [owner.tenantId, owner.userId, other.userId, PURPOSE, expires],
  );

  it("hides private rows from another person in the same tenant", async () => {
    await actor(owner.userId);
    await insert("KNW_RLS_1", owner.userId, "WORKING");
    expect(await count("KNW_RLS_1")).toBe(1);
    await actor(other.userId);
    expect(await count("KNW_RLS_1")).toBe(0);
    expect((await client.query("update enterprise_memory set content = 'x' where id = 'KNW_RLS_1'")).rowCount).toBe(0);
  });

  it("refuses a private row written in another person's name", async () => {
    await actor(other.userId);
    await expect(insert("KNW_RLS_2", owner.userId, "USER")).rejects.toThrow(RLS_DENIED);
  });

  it("allows a grantee to read but not change, and not after expiry", async () => {
    await actor(owner.userId);
    await insert("KNW_RLS_3", owner.userId, "USER");
    await grant("1 day");
    await actor(other.userId);
    expect(await count("KNW_RLS_3")).toBe(1);
    expect((await client.query("update enterprise_memory set content = 'x' where id = 'KNW_RLS_3'")).rowCount).toBe(0);
    await actor(owner.userId);
    await client.query("update noelia_memory_exceptions set expires_at = now() - interval '1 second' where id = 'NMX_RLS'");
    await actor(other.userId);
    expect(await count("KNW_RLS_3")).toBe(0);
  });

  it("lets only the owner create an exception to their memory", async () => {
    await actor(other.userId);
    await expect(grant("1 day")).rejects.toThrow(RLS_DENIED);
  });

  it("keeps personal-space rows off organizational surfaces and out of exceptions", async () => {
    await actor(owner.userId, "PERSONAL");
    await insert("KNW_RLS_4", owner.userId, "USER", "PERSONAL");
    expect(await count("KNW_RLS_4")).toBe(1);
    await grant("1 day");
    await actor(owner.userId);
    expect(await count("KNW_RLS_4")).toBe(0);
    await actor(other.userId, "PERSONAL");
    expect(await count("KNW_RLS_4")).toBe(0);
  });
});
