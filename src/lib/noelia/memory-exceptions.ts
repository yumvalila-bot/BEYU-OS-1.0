/**
 * Owner-granted exceptions to private memory.
 *
 * The owner is always the authenticated principal: nobody can grant or revoke
 * on another person's behalf, and no administrative role overrides that. An
 * exception is read-only, bound to one stated purpose, expires, can be revoked
 * and is audited. It never covers personal-space memory.
 */
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { noeliaMemoryExceptions, users } from "@/db/schema";
import { recordAuditTx } from "@/lib/audit";
import { can, type Principal } from "@/lib/authz";
import { NOELIA_IDENTITY } from "@/lib/constants";
import { ID_PREFIX, newId } from "@/lib/ids";
import { withTenantDatabaseContext } from "@/lib/tenant-scope";

export const MEMORY_EXCEPTION_MAX_DAYS = 30;

const GRANT_INPUT = z.object({
  granteeUserId: z.string().min(3).max(128),
  purpose: z.string().min(10).max(500),
  expiresAt: z.date(),
}).strict();

export class MemoryExceptionError extends Error {
  constructor(readonly code: "PERMISSION_DENIED" | "INVALID_GRANTEE" | "INVALID_EXPIRY" | "NOT_FOUND", message: string) {
    super(message);
    this.name = "MemoryExceptionError";
  }
}

function requireMemoryAuthority(principal: Principal): void {
  const decision = can(principal, "ai:memory.write", { tenantId: principal.tenantId, entityId: null, countryCode: null });
  if (!decision.allowed) throw new MemoryExceptionError("PERMISSION_DENIED", "Memory authority is required.");
}

export async function grantMemoryException(
  principal: Principal,
  input: z.input<typeof GRANT_INPUT>,
  traceId: string,
): Promise<{ id: string }> {
  requireMemoryAuthority(principal);
  const parsed = GRANT_INPUT.parse(input);
  const lifetime = parsed.expiresAt.getTime() - Date.now();
  if (lifetime <= 0 || lifetime > MEMORY_EXCEPTION_MAX_DAYS * 86_400_000) {
    throw new MemoryExceptionError("INVALID_EXPIRY", `An exception must expire within ${MEMORY_EXCEPTION_MAX_DAYS} days.`);
  }
  return withTenantDatabaseContext(principal, async () => {
    const [grantee] = await db.select({ id: users.id }).from(users).where(and(
      eq(users.id, parsed.granteeUserId),
      eq(users.primaryTenantId, principal.tenantId),
    )).limit(1);
    if (!grantee || grantee.id === principal.userId) {
      throw new MemoryExceptionError("INVALID_GRANTEE", "The grantee must be another person in the same tenant.");
    }
    const id = newId(ID_PREFIX.memoryException);
    await db.transaction(async (rawTx) => {
      const tx = rawTx as unknown as typeof db;
      await tx.insert(noeliaMemoryExceptions).values({
        id,
        tenantId: principal.tenantId,
        ownerUserId: principal.userId,
        granteeUserId: grantee.id,
        purpose: parsed.purpose,
        expiresAt: parsed.expiresAt,
      });
      await recordAuditTx(tx, {
        tenantId: principal.tenantId,
        actorUserId: principal.userId,
        actorType: "HUMAN",
        action: "ai.noelia.memory.exception_grant",
        objectType: "NOELIA_MEMORY_EXCEPTION",
        objectId: id,
        reason: "Owner granted time-limited read access to their private memory.",
        aiVersion: NOELIA_IDENTITY,
        traceId,
        newValue: { granteeUserId: grantee.id, purpose: parsed.purpose, expiresAt: parsed.expiresAt.toISOString() },
      });
    });
    return { id };
  });
}

export async function revokeMemoryException(principal: Principal, id: string, traceId: string): Promise<void> {
  requireMemoryAuthority(principal);
  await withTenantDatabaseContext(principal, async () => {
    await db.transaction(async (rawTx) => {
      const tx = rawTx as unknown as typeof db;
      const revoked = await tx.update(noeliaMemoryExceptions)
        .set({ revokedAt: new Date() })
        .where(and(
          eq(noeliaMemoryExceptions.id, id),
          eq(noeliaMemoryExceptions.ownerUserId, principal.userId),
          isNull(noeliaMemoryExceptions.revokedAt),
        ))
        .returning({ tenantId: noeliaMemoryExceptions.tenantId });
      if (revoked.length !== 1) throw new MemoryExceptionError("NOT_FOUND", "No active exception of yours has that id.");
      await recordAuditTx(tx, {
        tenantId: revoked[0].tenantId,
        actorUserId: principal.userId,
        actorType: "HUMAN",
        action: "ai.noelia.memory.exception_revoke",
        objectType: "NOELIA_MEMORY_EXCEPTION",
        objectId: id,
        reason: "Owner revoked access to their private memory.",
        aiVersion: NOELIA_IDENTITY,
        traceId,
      });
    });
  });
}
