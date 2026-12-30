/**
 * BEYU OS — DEVICE TRUST REGISTRY schema (migration 0109, X10THINK P0).
 *
 * WHY THIS EXISTS
 *   `src/lib/offline/policy.ts` already refuses a mutation from a revoked
 *   device (`DENIED_DEVICE_REVOKED`) and bounds an offline authorization at
 *   24 hours — but until this migration there was no authoritative store the
 *   backend could consult to decide `deviceRevoked` or to verify a declared
 *   authorization window. The policy had the rule; the institution had no
 *   registry. This module is that registry.
 *
 * WHAT IT IS NOT
 *   - NOT a second identity system: a device row is always bound to the ONE
 *     canonical `users.id` (GlobalUserID) and a canonical tenant.
 *   - NOT an authorization grant: a TRUSTED device confers no permission; it
 *     only makes the device eligible to queue PROVISIONAL offline mutations
 *     that the authoritative backend still revalidates in full
 *     (`AUTHORITATIVE_REVALIDATION_CHECKS`).
 *   - NOT self-service while offline: `DEVICE_REGISTRATION_CHANGE` is a
 *     PROHIBITED offline action; registration, extension and reinstatement
 *     happen only on the authenticated online path.
 *
 * SECURITY
 *   - Only a SHA-256 fingerprint hash of the client-declared device material
 *     is stored — never raw identifiers, never a secret.
 *   - Trust-state history is never erased: the runtime role receives no
 *     DELETE on either table (see scripts/runtime-privilege-allowlist.ts);
 *     revocation is an UPDATE that sets `revoked_*` and flips the status.
 *   - The ≤24h offline-authorization ceiling is enforced at the DATABASE
 *     boundary by a CHECK constraint, mirroring
 *     DEFAULT_OFFLINE_POLICY.maximumOfflineAuthorizationMs — the application
 *     cannot issue a longer window even if its clamp regresses.
 *   - Both tables are tenant-isolated with ENABLE + FORCE ROW LEVEL SECURITY
 *     and the canonical beyu_tenant_ids()/beyu_global_scope() policy.
 */
import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { tenants } from "./core";
import { users } from "./identity";

export const devices = pgTable(
  "devices",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    /** The ONE GlobalUserID this device is bound to. Never a device-local identity. */
    userId: text("user_id").notNull().references(() => users.id),
    deviceName: text("device_name").notNull(),
    platform: text("platform").notNull(),
    /** SHA-256 hex of the client-declared device material. Never the raw value. */
    fingerprintHash: text("fingerprint_hash").notNull(),
    trustStatus: text("trust_status").notNull().default("PENDING"),
    registeredAt: timestamp("registered_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: text("revoked_by").references(() => users.id),
    revokedReason: text("revoked_reason"),
    createdBy: text("created_by").notNull().references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("devices_tenant_user_fingerprint_uidx").on(t.tenantId, t.userId, t.fingerprintHash),
    index("devices_tenant_status_idx").on(t.tenantId, t.trustStatus),
    check("devices_platform_chk", sql`platform IN ('WEB','ANDROID','IOS','WINDOWS','MACOS','LINUX')`),
    check("devices_trust_status_chk", sql`trust_status IN ('PENDING','TRUSTED','SUSPENDED','REVOKED')`),
    check("devices_fingerprint_sha256_chk", sql`fingerprint_hash ~ '^[0-9a-f]{64}$'`),
    // A REVOKED device always carries its revocation evidence, and vice versa.
    check(
      "devices_revocation_evidence_chk",
      sql`(trust_status = 'REVOKED') = (revoked_at IS NOT NULL AND revoked_by IS NOT NULL)`,
    ),
  ],
);

export const deviceOfflineAuthorizations = pgTable(
  "device_offline_authorizations",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    deviceId: text("device_id").notNull().references(() => devices.id),
    userId: text("user_id").notNull().references(() => users.id),
    issuedBy: text("issued_by").notNull().references(() => users.id),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: text("revoked_by").references(() => users.id),
    /**
     * Action ids the window was issued for. Validated by the application to be
     * OFFLINE_SAFE registry entries only; stored for audit and reconciliation.
     */
    scopeActionIds: jsonb("scope_action_ids").$type<string[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("device_offline_auth_tenant_device_idx").on(t.tenantId, t.deviceId, t.expiresAt),
    index("device_offline_auth_user_idx").on(t.tenantId, t.userId),
    // The ≤24h ceiling of DEFAULT_OFFLINE_POLICY, enforced at the database boundary.
    check(
      "device_offline_auth_window_chk",
      sql`expires_at > issued_at AND expires_at <= issued_at + interval '24 hours'`,
    ),
  ],
);
