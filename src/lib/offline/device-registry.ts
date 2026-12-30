/**
 * BEYU OS — DEVICE TRUST REGISTRY service (X10THINK executable upgrade, P0).
 *
 * The authoritative backend behind `src/lib/offline/policy.ts`:
 *   - `deviceRevoked` is answered HERE, from the `devices` table, never from a
 *     client claim;
 *   - the ≤24h offline authorization window is issued HERE, clamped in code
 *     AND bounded by a database CHECK constraint (migration 0109);
 *   - offline authorization scope may contain OFFLINE_SAFE registry actions
 *     ONLY — a PROHIBITED or unregistered action id is refused at issuance.
 *
 * CONSTITUTIONAL POSITION
 *   - One GlobalUserID: a device binds to the canonical `users.id`. This module
 *     creates no identity, no credential and no session.
 *   - Trust confers NO permission. A TRUSTED device merely becomes eligible to
 *     queue PROVISIONAL mutations that the authoritative backend still
 *     revalidates in full (AUTHORITATIVE_REVALIDATION_CHECKS).
 *   - DEVICE_REGISTRATION_CHANGE stays a PROHIBITED offline action: every
 *     function here runs on the authenticated ONLINE path, inside the caller's
 *     tenant-scoped RLS context.
 *   - Atomicity: every mutation and its audit row commit in ONE transaction
 *     (CONTRIBUTING.md rule 3) via `recordAuditTx`.
 *   - History is never erased: revocation and suspension are UPDATEs; the
 *     runtime role holds no DELETE on either table.
 */
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { deviceOfflineAuthorizations, devices } from "@/db/schema";
import { recordAuditTx, type Tx } from "@/lib/audit";
import { sha256 } from "@/lib/crypto";
import { ID_PREFIX, newId } from "@/lib/ids";
import { DEFAULT_OFFLINE_POLICY, findOfflineAction } from "@/lib/offline/policy";

export const DEVICE_PLATFORMS = ["WEB", "ANDROID", "IOS", "WINDOWS", "MACOS", "LINUX"] as const;
export type DevicePlatform = (typeof DEVICE_PLATFORMS)[number];

export const DEVICE_TRUST_STATUSES = ["PENDING", "TRUSTED", "SUSPENDED", "REVOKED"] as const;
export type DeviceTrustStatus = (typeof DEVICE_TRUST_STATUSES)[number];

/** Server-resolved actor context. NEVER constructed from client-declared ids. */
export type DeviceActorContext = {
  tenantId: string;
  userId: string;
  traceId: string;
  ip?: string | null;
  userAgent?: string | null;
};

export type DeviceRecord = {
  id: string;
  tenantId: string;
  userId: string;
  deviceName: string;
  platform: string;
  trustStatus: string;
  registeredAt: Date;
  lastSeenAt: Date | null;
  revokedAt: Date | null;
  revokedReason: string | null;
};

export class DeviceRegistryError extends Error {
  constructor(
    readonly code:
      | "DEVICE_NOT_FOUND"
      | "DEVICE_PREVIOUSLY_REVOKED"
      | "DEVICE_NOT_TRUSTED"
      | "DEVICE_NOT_OWNED"
      | "INVALID_PLATFORM"
      | "INVALID_FINGERPRINT"
      | "OFFLINE_SCOPE_REFUSED",
    message: string,
  ) {
    super(message);
    this.name = "DeviceRegistryError";
  }
}

function toPublicDevice(row: typeof devices.$inferSelect): DeviceRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    userId: row.userId,
    deviceName: row.deviceName,
    platform: row.platform,
    trustStatus: row.trustStatus,
    registeredAt: row.registeredAt,
    lastSeenAt: row.lastSeenAt,
    revokedAt: row.revokedAt,
    revokedReason: row.revokedReason,
  };
}

/**
 * Register (or idempotently re-present) the calling user's own device.
 *
 * - The fingerprint is hashed with SHA-256 before storage; the raw material
 *   never reaches a table or a log.
 * - A fingerprint that was previously REVOKED is refused: reinstatement is a
 *   deliberate administrative act, not a silent re-registration.
 * - Re-presenting a known, non-revoked fingerprint refreshes `last_seen_at`
 *   and returns the existing row (idempotent pairing).
 */
export async function registerDevice(
  actor: DeviceActorContext,
  input: { deviceName: string; platform: string; fingerprint: string },
): Promise<{ device: DeviceRecord; created: boolean }> {
  if (!DEVICE_PLATFORMS.includes(input.platform as DevicePlatform)) {
    throw new DeviceRegistryError("INVALID_PLATFORM", `Platform '${input.platform}' is not a recognised device platform.`);
  }
  if (typeof input.fingerprint !== "string" || input.fingerprint.trim().length < 16) {
    throw new DeviceRegistryError(
      "INVALID_FINGERPRINT",
      "A device fingerprint of at least 16 characters is required; it is stored only as a SHA-256 hash.",
    );
  }
  const fingerprintHash = sha256(input.fingerprint.trim());
  const deviceName = input.deviceName.trim().slice(0, 120) || "Unnamed device";

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(devices)
      .where(
        and(
          eq(devices.tenantId, actor.tenantId),
          eq(devices.userId, actor.userId),
          eq(devices.fingerprintHash, fingerprintHash),
        ),
      )
      .limit(1);

    if (existing) {
      if (existing.trustStatus === "REVOKED") {
        await recordAuditTx(tx as unknown as Tx, {
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          action: "DEVICE_REGISTER",
          objectType: "DEVICE",
          objectId: existing.id,
          outcome: "DENIED",
          reason: "DEVICE_PREVIOUSLY_REVOKED",
          traceId: actor.traceId,
          ipAddress: actor.ip ?? null,
          userAgent: actor.userAgent ?? null,
        });
        throw new DeviceRegistryError(
          "DEVICE_PREVIOUSLY_REVOKED",
          "This device was revoked. Reinstatement is an administrative decision; re-registration is refused.",
        );
      }
      const [updated] = await tx
        .update(devices)
        .set({ lastSeenAt: new Date(), updatedAt: new Date() })
        .where(eq(devices.id, existing.id))
        .returning();
      return { device: toPublicDevice(updated), created: false };
    }

    const id = newId(ID_PREFIX.device);
    const [created] = await tx
      .insert(devices)
      .values({
        id,
        tenantId: actor.tenantId,
        userId: actor.userId,
        deviceName,
        platform: input.platform,
        fingerprintHash,
        // An authenticated online self-registration is the trust ceremony: the
        // user proved the session; the device still holds NO permission.
        trustStatus: "TRUSTED",
        lastSeenAt: new Date(),
        createdBy: actor.userId,
      })
      .returning();

    await recordAuditTx(tx as unknown as Tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "DEVICE_REGISTER",
      objectType: "DEVICE",
      objectId: id,
      outcome: "SUCCESS",
      newValue: { deviceName, platform: input.platform, trustStatus: "TRUSTED" },
      traceId: actor.traceId,
      ipAddress: actor.ip ?? null,
      userAgent: actor.userAgent ?? null,
    });

    return { device: toPublicDevice(created), created: true };
  });
}

/** List the calling user's own devices, newest first. */
export async function listOwnDevices(actor: DeviceActorContext): Promise<DeviceRecord[]> {
  const rows = await db
    .select()
    .from(devices)
    .where(and(eq(devices.tenantId, actor.tenantId), eq(devices.userId, actor.userId)))
    .orderBy(desc(devices.registeredAt));
  return rows.map(toPublicDevice);
}

/**
 * Revoke a device and every outstanding offline authorization it holds, in one
 * transaction. A non-owner may revoke only with `identity:user.manage`; that
 * decision is made by the caller (route layer) — this function enforces
 * ownership unless `allowForeign` is explicitly set by that authorized path.
 */
export async function revokeDevice(
  actor: DeviceActorContext,
  input: { deviceId: string; reason: string; allowForeign?: boolean },
): Promise<DeviceRecord> {
  return db.transaction(async (tx) => {
    const [device] = await tx
      .select()
      .from(devices)
      .where(and(eq(devices.tenantId, actor.tenantId), eq(devices.id, input.deviceId)))
      .limit(1);

    if (!device) {
      throw new DeviceRegistryError("DEVICE_NOT_FOUND", "No such device in the caller's tenant scope.");
    }
    if (device.userId !== actor.userId && input.allowForeign !== true) {
      throw new DeviceRegistryError("DEVICE_NOT_OWNED", "Only the device owner or an identity administrator may revoke a device.");
    }
    if (device.trustStatus === "REVOKED") {
      return toPublicDevice(device);
    }

    const now = new Date();
    const reason = input.reason.trim().slice(0, 500) || "Revoked by owner";

    const [updated] = await tx
      .update(devices)
      .set({
        trustStatus: "REVOKED",
        revokedAt: now,
        revokedBy: actor.userId,
        revokedReason: reason,
        updatedAt: now,
      })
      .where(eq(devices.id, device.id))
      .returning();

    await tx
      .update(deviceOfflineAuthorizations)
      .set({ revokedAt: now, revokedBy: actor.userId })
      .where(
        and(
          eq(deviceOfflineAuthorizations.tenantId, actor.tenantId),
          eq(deviceOfflineAuthorizations.deviceId, device.id),
          isNull(deviceOfflineAuthorizations.revokedAt),
        ),
      );

    await recordAuditTx(tx as unknown as Tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "DEVICE_REVOKE",
      objectType: "DEVICE",
      objectId: device.id,
      outcome: "SUCCESS",
      oldValue: { trustStatus: device.trustStatus },
      newValue: { trustStatus: "REVOKED", reason },
      traceId: actor.traceId,
      ipAddress: actor.ip ?? null,
      userAgent: actor.userAgent ?? null,
    });

    return toPublicDevice(updated);
  });
}

/**
 * Issue an offline authorization window for the caller's own TRUSTED device.
 *
 * - Window is clamped to DEFAULT_OFFLINE_POLICY.maximumOfflineAuthorizationMs
 *   (24h) in code; the 0109 CHECK constraint enforces the same ceiling at the
 *   database boundary.
 * - `actionIds` must each resolve to an OFFLINE_SAFE registry action. A
 *   PROHIBITED or unregistered id refuses the WHOLE issuance — a window is a
 *   reviewed scope, not a shopping basket with the bad items removed silently.
 */
export async function issueOfflineAuthorization(
  actor: DeviceActorContext,
  input: { deviceId: string; actionIds: string[]; requestedDurationMs?: number },
): Promise<{
  id: string;
  deviceId: string;
  issuedAt: string;
  expiresAt: string;
  scopeActionIds: string[];
  clampedToPolicyMaximum: boolean;
}> {
  const refused = input.actionIds.filter((actionId) => findOfflineAction(actionId)?.class !== "OFFLINE_SAFE");
  if (input.actionIds.length === 0 || refused.length > 0) {
    throw new DeviceRegistryError(
      "OFFLINE_SCOPE_REFUSED",
      refused.length > 0
        ? `Offline authorization scope may contain OFFLINE_SAFE actions only; refused: ${refused.join(", ")}.`
        : "An offline authorization requires at least one OFFLINE_SAFE action id.",
    );
  }

  const requested = input.requestedDurationMs ?? DEFAULT_OFFLINE_POLICY.maximumOfflineAuthorizationMs;
  const clamped = Math.min(Math.max(requested, 60_000), DEFAULT_OFFLINE_POLICY.maximumOfflineAuthorizationMs);

  return db.transaction(async (tx) => {
    const [device] = await tx
      .select()
      .from(devices)
      .where(and(eq(devices.tenantId, actor.tenantId), eq(devices.id, input.deviceId)))
      .limit(1);

    if (!device) throw new DeviceRegistryError("DEVICE_NOT_FOUND", "No such device in the caller's tenant scope.");
    if (device.userId !== actor.userId) {
      throw new DeviceRegistryError("DEVICE_NOT_OWNED", "An offline authorization may be issued only for the caller's own device.");
    }
    if (device.trustStatus !== "TRUSTED") {
      await recordAuditTx(tx as unknown as Tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "DEVICE_OFFLINE_AUTHORIZATION_ISSUE",
        objectType: "DEVICE",
        objectId: device.id,
        outcome: "DENIED",
        reason: `DEVICE_NOT_TRUSTED:${device.trustStatus}`,
        traceId: actor.traceId,
        ipAddress: actor.ip ?? null,
        userAgent: actor.userAgent ?? null,
      });
      throw new DeviceRegistryError(
        "DEVICE_NOT_TRUSTED",
        `Offline authorization requires a TRUSTED device; this device is ${device.trustStatus}.`,
      );
    }

    const id = newId(ID_PREFIX.deviceOfflineAuthorization);
    const issuedAt = new Date();
    const expiresAt = new Date(issuedAt.getTime() + clamped);

    await tx.insert(deviceOfflineAuthorizations).values({
      id,
      tenantId: actor.tenantId,
      deviceId: device.id,
      userId: actor.userId,
      issuedBy: actor.userId,
      issuedAt,
      expiresAt,
      scopeActionIds: [...new Set(input.actionIds)].sort(),
    });

    await recordAuditTx(tx as unknown as Tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "DEVICE_OFFLINE_AUTHORIZATION_ISSUE",
      objectType: "DEVICE",
      objectId: device.id,
      outcome: "SUCCESS",
      newValue: { authorizationId: id, expiresAt: expiresAt.toISOString(), scope: input.actionIds },
      traceId: actor.traceId,
      ipAddress: actor.ip ?? null,
      userAgent: actor.userAgent ?? null,
    });

    return {
      id,
      deviceId: device.id,
      issuedAt: issuedAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      scopeActionIds: [...new Set(input.actionIds)].sort(),
      clampedToPolicyMaximum: requested > DEFAULT_OFFLINE_POLICY.maximumOfflineAuthorizationMs,
    };
  });
}

/**
 * Authoritative trust lookup consumed by the offline sync acceptance path:
 * answers `deviceRevoked` and supplies the CURRENT (latest unrevoked,
 * unexpired) offline authorization window for `evaluateOfflineMutation`.
 */
export async function getDeviceTrust(
  tenantId: string,
  deviceId: string,
): Promise<{
  exists: boolean;
  trustStatus: DeviceTrustStatus | null;
  revoked: boolean;
  activeAuthorization: { id: string; issuedAt: string; expiresAt: string; scopeActionIds: string[] } | null;
}> {
  const [device] = await db
    .select()
    .from(devices)
    .where(and(eq(devices.tenantId, tenantId), eq(devices.id, deviceId)))
    .limit(1);

  if (!device) return { exists: false, trustStatus: null, revoked: true, activeAuthorization: null };

  const revoked = device.trustStatus === "REVOKED" || device.trustStatus === "SUSPENDED";

  const [authorization] = await db
    .select()
    .from(deviceOfflineAuthorizations)
    .where(
      and(
        eq(deviceOfflineAuthorizations.tenantId, tenantId),
        eq(deviceOfflineAuthorizations.deviceId, deviceId),
        isNull(deviceOfflineAuthorizations.revokedAt),
        gt(deviceOfflineAuthorizations.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(deviceOfflineAuthorizations.issuedAt))
    .limit(1);

  return {
    exists: true,
    trustStatus: device.trustStatus as DeviceTrustStatus,
    revoked,
    activeAuthorization: authorization
      ? {
          id: authorization.id,
          issuedAt: authorization.issuedAt.toISOString(),
          expiresAt: authorization.expiresAt.toISOString(),
          scopeActionIds: authorization.scopeActionIds,
        }
      : null,
  };
}
