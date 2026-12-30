/**
 * X10THINK P0 — Device Trust Registry (migration 0109 + src/lib/offline/device-registry.ts).
 *
 * Negative-first: the exit gate for P0 is that revoked/suspended devices are
 * refused BEFORE action class, forged/unknown devices count as revoked,
 * over-long and expired windows are refused, and every consequential act
 * leaves an audit row in the SAME transaction.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../src/db";
import { auditLog, deviceOfflineAuthorizations, devices, tenants, users } from "../../src/db/schema";
import {
  DeviceRegistryError,
  getDeviceTrust,
  issueOfflineAuthorization,
  listOwnDevices,
  registerDevice,
  revokeDevice,
} from "../../src/lib/offline/device-registry";
import { DEFAULT_OFFLINE_POLICY, evaluateOfflineMutation } from "../../src/lib/offline/policy";

const TRACE = "DEVICE_REGISTRY_TEST";
let tenantId: string;
let ownerId: string;
let otherUserId: string;
const createdDeviceIds: string[] = [];

function actor(userId: string) {
  return { tenantId, userId, traceId: TRACE };
}

async function freshDevice(userId: string) {
  const result = await registerDevice(actor(userId), {
    deviceName: "Test field tablet",
    platform: "ANDROID",
    fingerprint: `fp-${randomUUID()}-${randomUUID()}`,
  });
  createdDeviceIds.push(result.device.id);
  return result;
}

beforeAll(async () => {
  const [owner] = await db.select().from(users).where(eq(users.id, "USR_AMANI_BEYU"));
  expect(owner, "seeded user USR_AMANI_BEYU must exist").toBeTruthy();
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, owner.primaryTenantId!));
  tenantId = tenant.id;
  ownerId = owner.id;
  const [other] = await db.select().from(users).where(eq(users.id, "USR_GRACE_KILELE"));
  otherUserId = other.id;
});

afterAll(async () => {
  if (createdDeviceIds.length > 0) {
    await db
      .delete(deviceOfflineAuthorizations)
      .where(inArray(deviceOfflineAuthorizations.deviceId, createdDeviceIds));
    await db.delete(devices).where(inArray(devices.id, createdDeviceIds));
  }
});

describe("DR1 — registration", () => {
  it("registers the caller's own device as TRUSTED and audits it", async () => {
    const { device, created } = await freshDevice(ownerId);
    expect(created).toBe(true);
    expect(device.trustStatus).toBe("TRUSTED");
    expect(device.userId).toBe(ownerId);
    expect(device.tenantId).toBe(tenantId);

    const [audit] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.objectId, device.id), eq(auditLog.action, "DEVICE_REGISTER")));
    expect(audit?.outcome).toBe("SUCCESS");
  });

  it("re-presenting the same fingerprint is idempotent, not a second device", async () => {
    const fingerprint = `fp-${randomUUID()}-${randomUUID()}`;
    const first = await registerDevice(actor(ownerId), { deviceName: "A", platform: "WEB", fingerprint });
    createdDeviceIds.push(first.device.id);
    const second = await registerDevice(actor(ownerId), { deviceName: "A", platform: "WEB", fingerprint });
    expect(second.created).toBe(false);
    expect(second.device.id).toBe(first.device.id);
  });

  it("never stores the raw fingerprint", async () => {
    const fingerprint = `raw-material-${randomUUID()}`;
    const { device } = await registerDevice(actor(ownerId), { deviceName: "B", platform: "LINUX", fingerprint });
    createdDeviceIds.push(device.id);
    const [row] = await db.select().from(devices).where(eq(devices.id, device.id));
    expect(row.fingerprintHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.fingerprintHash).not.toContain("raw-material");
  });

  it("refuses an unknown platform and a trivial fingerprint", async () => {
    await expect(
      registerDevice(actor(ownerId), { deviceName: "X", platform: "SMARTWATCH", fingerprint: `fp-${randomUUID()}` }),
    ).rejects.toMatchObject({ code: "INVALID_PLATFORM" });
    await expect(
      registerDevice(actor(ownerId), { deviceName: "X", platform: "WEB", fingerprint: "short" }),
    ).rejects.toMatchObject({ code: "INVALID_FINGERPRINT" });
  });
});

describe("DR2 — offline authorization issuance", () => {
  it("issues a window ≤ 24h for a TRUSTED device, clamping an over-long request", async () => {
    const { device } = await freshDevice(ownerId);
    const authorization = await issueOfflineAuthorization(actor(ownerId), {
      deviceId: device.id,
      actionIds: ["AGRICULTURE_HARVEST_OBSERVATION", "TASK_NOTE"],
      requestedDurationMs: 48 * 60 * 60 * 1000,
    });
    expect(authorization.clampedToPolicyMaximum).toBe(true);
    const windowMs = Date.parse(authorization.expiresAt) - Date.parse(authorization.issuedAt);
    expect(windowMs).toBeLessThanOrEqual(DEFAULT_OFFLINE_POLICY.maximumOfflineAuthorizationMs);
  });

  it("refuses a scope containing a PROHIBITED action — the whole issuance fails", async () => {
    const { device } = await freshDevice(ownerId);
    await expect(
      issueOfflineAuthorization(actor(ownerId), {
        deviceId: device.id,
        actionIds: ["TASK_NOTE", "FINANCIAL_POSTING"],
      }),
    ).rejects.toMatchObject({ code: "OFFLINE_SCOPE_REFUSED" });
  });

  it("refuses an unregistered action id and an empty scope", async () => {
    const { device } = await freshDevice(ownerId);
    await expect(
      issueOfflineAuthorization(actor(ownerId), { deviceId: device.id, actionIds: ["NOT_A_REAL_ACTION"] }),
    ).rejects.toMatchObject({ code: "OFFLINE_SCOPE_REFUSED" });
    await expect(
      issueOfflineAuthorization(actor(ownerId), { deviceId: device.id, actionIds: [] }),
    ).rejects.toMatchObject({ code: "OFFLINE_SCOPE_REFUSED" });
  });

  it("refuses issuance for another user's device", async () => {
    const { device } = await freshDevice(ownerId);
    await expect(
      issueOfflineAuthorization(actor(otherUserId), { deviceId: device.id, actionIds: ["TASK_NOTE"] }),
    ).rejects.toMatchObject({ code: "DEVICE_NOT_OWNED" });
  });

  it("the database CHECK refuses a window beyond 24h even if application code regresses", async () => {
    const { device } = await freshDevice(ownerId);
    const issuedAt = new Date();
    let refused: unknown = null;
    try {
      await db.insert(deviceOfflineAuthorizations).values({
        id: `DOA_TEST_${randomUUID().slice(0, 8)}`,
        tenantId,
        deviceId: device.id,
        userId: ownerId,
        issuedBy: ownerId,
        issuedAt,
        expiresAt: new Date(issuedAt.getTime() + 25 * 60 * 60 * 1000),
        scopeActionIds: ["TASK_NOTE"],
      });
    } catch (error) {
      refused = error;
    }
    expect(refused, "a 25h window must be refused at the database boundary").toBeTruthy();
    const chain = `${String(refused)} ${String((refused as Error)?.cause ?? "")}`;
    expect(chain).toMatch(/device_offline_auth_window_chk|check constraint/i);
  });
});

describe("DR3 — revocation outranks everything", () => {
  it("revokes a device, revokes its authorizations, audits, and refuses re-registration", async () => {
    const fingerprint = `fp-${randomUUID()}-${randomUUID()}`;
    const { device } = await registerDevice(actor(ownerId), { deviceName: "C", platform: "WINDOWS", fingerprint });
    createdDeviceIds.push(device.id);
    await issueOfflineAuthorization(actor(ownerId), { deviceId: device.id, actionIds: ["TASK_NOTE"] });

    const revoked = await revokeDevice(actor(ownerId), { deviceId: device.id, reason: "Lost device" });
    expect(revoked.trustStatus).toBe("REVOKED");

    const trust = await getDeviceTrust(tenantId, device.id);
    expect(trust.revoked).toBe(true);
    expect(trust.activeAuthorization).toBeNull();

    // A revoked fingerprint cannot silently re-pair.
    await expect(
      registerDevice(actor(ownerId), { deviceName: "C again", platform: "WINDOWS", fingerprint }),
    ).rejects.toMatchObject({ code: "DEVICE_PREVIOUSLY_REVOKED" });

    // And issuance is refused.
    await expect(
      issueOfflineAuthorization(actor(ownerId), { deviceId: device.id, actionIds: ["TASK_NOTE"] }),
    ).rejects.toMatchObject({ code: "DEVICE_NOT_TRUSTED" });

    const [audit] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.objectId, device.id), eq(auditLog.action, "DEVICE_REVOKE")));
    expect(audit?.outcome).toBe("SUCCESS");
  });

  it("a non-owner without identity administration cannot revoke", async () => {
    const { device } = await freshDevice(ownerId);
    await expect(
      revokeDevice(actor(otherUserId), { deviceId: device.id, reason: "not mine" }),
    ).rejects.toMatchObject({ code: "DEVICE_NOT_OWNED" });
  });

  it("an unknown (forged) device id counts as revoked for the sync gate", async () => {
    const trust = await getDeviceTrust(tenantId, "DVC_FORGED_DOES_NOT_EXIST");
    expect(trust.exists).toBe(false);
    expect(trust.revoked).toBe(true);

    const decision = evaluateOfflineMutation({
      actionId: "AGRICULTURE_HARVEST_OBSERVATION",
      principal: { userId: ownerId, tenantId, sessionValid: true },
      deviceId: "DVC_FORGED_DOES_NOT_EXIST",
      deviceRevoked: trust.revoked || !trust.exists,
      occurredAt: new Date().toISOString(),
      now: Date.now(),
    });
    expect(decision.allowed).toBe(false);
    expect(decision.verdict).toBe("DENIED_DEVICE_REVOKED");
  });
});

describe("DR4 — inventory", () => {
  it("lists only the caller's own devices", async () => {
    const mine = await listOwnDevices(actor(ownerId));
    expect(mine.every((device) => device.userId === ownerId)).toBe(true);
  });
});
