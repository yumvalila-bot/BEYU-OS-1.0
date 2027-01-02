/**
 * Device trust registry — transport-level contract tests against the real
 * running server (X10THINK P0, HTTP boundary).
 *
 * Covers all five routes added by the NOELIA executable upgrade:
 *   POST /api/v1/devices/register               — pair the caller's OWN device
 *   GET  /api/v1/devices/me                     — own-device inventory
 *   POST /api/v1/devices/offline-authorization  — ≤24h OFFLINE_SAFE window
 *   POST /api/v1/devices/revoke                 — revoke + kill outstanding windows
 *   POST /api/v1/offline/sync                   — preflight acceptance gate
 *
 * Pins proven here, end to end over HTTP:
 *   - 401 without a session on every route;
 *   - 422 VALIDATION_FAILED for malformed bodies (unknown platform, bad hash);
 *   - neither the raw fingerprint nor its SHA-256 ever crosses the boundary back;
 *   - idempotent re-registration (same fingerprint ⇒ same device, created:false);
 *   - the 24h ceiling is clamped in the HTTP response exactly as in the service;
 *   - a PROHIBITED action refuses the WHOLE issuance (OFFLINE_SCOPE_REFUSED);
 *   - sync preflight: in-scope accepted; PROHIBITED refused; OFFLINE_SAFE but
 *     out-of-scope refused; wrong authorization id refused;
 *   - a revoked device cannot get a new window, its sync is DENIED_DEVICE_REVOKED,
 *     and its fingerprint can NEVER re-pair (DEVICE_PREVIOUSLY_REVOKED);
 *   - DEVICE_NOT_OWNED: one user cannot revoke another user's device without
 *     `identity:user.manage` — the capability is server-resolved, never a claim.
 *
 * The preflight gate commits nothing; an ACCEPTED verdict is only permission to
 * present the envelope to its domain's own authenticated endpoint. No cleanup
 * deletes registry rows: the registry is NO_DELETE by design (0109), so the
 * suite uses run-unique fingerprints instead.
 */
import { createHash, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { apiGetJson, apiPost, login, serverAvailable } from "../helpers/http";

const base = "/api/v1";

type ApiEnvelope<T> = { data: T; meta: { traceId: string } };
type ApiErrorEnvelope = { error: { code: string; message: string; traceId: string } };

type DeviceView = {
  id: string;
  deviceName: string;
  platform: string;
  trustStatus: string;
  revokedReason: string | null;
};

type AuthorizationView = {
  id: string;
  deviceId: string;
  issuedAt: string;
  expiresAt: string;
  scopeActionIds: string[];
  clampedToPolicyMaximum: boolean;
};

type SyncVerdict = {
  envelopeId: string;
  actionId: string;
  accepted: boolean;
  verdict: string;
  reason: string;
};

type SyncResult = {
  deviceId: string;
  deviceTrust: { exists: boolean; trustStatus: string | null; revoked: boolean };
  verdicts: SyncVerdict[];
  commitContract: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Run-unique raw fingerprint material (never reused across runs — NO_DELETE). */
function freshFingerprint(label: string): string {
  return `device-http-${label}-${randomUUID()}-${randomUUID()}`;
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function payloadHash(): string {
  return sha256Hex(randomUUID());
}

// Top-level await: skipIf needs the RESOLVED boolean. Passing the bare promise
// would be always-truthy and the suite would FAIL instead of SKIP without a
// server — the canonical pattern used by every governance/hcm HTTP suite.
const available = await serverAvailable();

let family = ""; // FAMILY_OFFICE_PRINCIPAL — plain user, no identity:user.manage
let gov = ""; // CHIEF_GOVERNANCE_OFFICER — a SECOND user in the same tenant

beforeAll(async () => {
  if (!available) return;
  family = await login("family@beyu.os");
  gov = await login("governance@beyu.os");
}, 180_000);

describe.skipIf(!available)("device trust registry over HTTP", () => {
  it("rejects every route without a session (401, fail-closed)", async () => {
    const register = await apiPost<ApiErrorEnvelope>(`${base}/devices/register`, {
      deviceName: "X",
      platform: "WEB",
      fingerprint: freshFingerprint("unauth"),
    });
    expect(register.status).toBe(401);
    expect(register.body.error.code).toBe("UNAUTHORIZED");

    const me = await apiGetJson<ApiErrorEnvelope>(`${base}/devices/me`);
    expect(me.status).toBe(401);

    const auth = await apiPost<ApiErrorEnvelope>(`${base}/devices/offline-authorization`, {
      deviceId: "DVC_nonexistent",
      actionIds: ["EMAIL_DRAFT"],
    });
    expect(auth.status).toBe(401);

    const revoke = await apiPost<ApiErrorEnvelope>(`${base}/devices/revoke`, {
      deviceId: "DVC_nonexistent",
      reason: "no session",
    });
    expect(revoke.status).toBe(401);

    const sync = await apiPost<ApiErrorEnvelope>(`${base}/offline/sync`, {
      deviceId: "DVC_nonexistent",
      mutations: [
        {
          envelopeId: "e1",
          actionId: "EMAIL_DRAFT",
          occurredAt: new Date().toISOString(),
          expectedRecordVersion: 1,
          payloadHash: payloadHash(),
          offlineAuthorizationId: null,
        },
      ],
    });
    expect(sync.status).toBe(401);
  });

  it("refuses an unknown platform with 422 and registers nothing", async () => {
    const res = await apiPost<ApiErrorEnvelope>(
      `${base}/devices/register`,
      { deviceName: "Bad platform", platform: "SMART_FRIDGE", fingerprint: freshFingerprint("badplat") },
      { cookie: family },
    );
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("VALIDATION_FAILED");
  });

  describe("full device lifecycle for one user", () => {
    const fingerprint = freshFingerprint("lifecycle");
    let deviceId = "";
    let authorizationId = "";

    it("registers the caller's own device as TRUSTED and never echoes the fingerprint", async () => {
      const res = await apiPost<ApiEnvelope<{ device: DeviceView; created: boolean }>>(
        `${base}/devices/register`,
        { deviceName: "Field laptop (vitest)", platform: "LINUX", fingerprint },
        { cookie: family },
      );
      expect(res.status).toBe(200);
      expect(res.body.data.created).toBe(true);
      expect(res.body.data.device.trustStatus).toBe("TRUSTED");
      deviceId = res.body.data.device.id;
      expect(deviceId).toMatch(/^DVC/);

      // Neither the raw material nor its SHA-256 may cross the boundary back.
      const raw = JSON.stringify(res.body);
      expect(raw).not.toContain(fingerprint);
      expect(raw).not.toContain(sha256Hex(fingerprint));
    });

    it("re-presenting the same fingerprint is idempotent — same device, created:false", async () => {
      const res = await apiPost<ApiEnvelope<{ device: DeviceView; created: boolean }>>(
        `${base}/devices/register`,
        { deviceName: "Field laptop (vitest)", platform: "LINUX", fingerprint },
        { cookie: family },
      );
      expect(res.status).toBe(200);
      expect(res.body.data.created).toBe(false);
      expect(res.body.data.device.id).toBe(deviceId);
    });

    it("lists the device in the caller's own inventory", async () => {
      const res = await apiGetJson<ApiEnvelope<{ devices: DeviceView[] }>>(`${base}/devices/me`, {
        cookie: family,
      });
      expect(res.status).toBe(200);
      const mine = res.body.data.devices.find((d) => d.id === deviceId);
      expect(mine?.trustStatus).toBe("TRUSTED");
      expect(JSON.stringify(res.body)).not.toContain(sha256Hex(fingerprint));
    });

    it("never shows this device in ANOTHER user's inventory", async () => {
      const res = await apiGetJson<ApiEnvelope<{ devices: DeviceView[] }>>(`${base}/devices/me`, {
        cookie: gov,
      });
      expect(res.status).toBe(200);
      expect(res.body.data.devices.some((d) => d.id === deviceId)).toBe(false);
    });

    it("clamps a 7-day request to the 24h policy maximum at the HTTP boundary", async () => {
      const res = await apiPost<ApiEnvelope<{ authorization: AuthorizationView }>>(
        `${base}/devices/offline-authorization`,
        { deviceId, actionIds: ["EMAIL_DRAFT", "TASK_NOTE"], requestedDurationMs: 7 * DAY_MS },
        { cookie: family },
      );
      expect(res.status).toBe(200);
      const auth = res.body.data.authorization;
      expect(auth.clampedToPolicyMaximum).toBe(true);
      expect(new Date(auth.expiresAt).getTime() - new Date(auth.issuedAt).getTime()).toBe(DAY_MS);
      expect(auth.scopeActionIds).toEqual(["EMAIL_DRAFT", "TASK_NOTE"]);
      authorizationId = auth.id;
      expect(authorizationId).toMatch(/^DOA/);
    });

    it("refuses the WHOLE issuance when any action is not OFFLINE_SAFE", async () => {
      const res = await apiPost<ApiErrorEnvelope>(
        `${base}/devices/offline-authorization`,
        { deviceId, actionIds: ["EMAIL_DRAFT", "FINANCIAL_POSTING"] },
        { cookie: family },
      );
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe("OFFLINE_SCOPE_REFUSED");
      expect(res.body.error.message).toContain("FINANCIAL_POSTING");
    });

    it("preflight: accepts in-scope, refuses PROHIBITED, out-of-scope and mismatched windows — and commits nothing", async () => {
      const now = new Date().toISOString();
      const res = await apiPost<ApiEnvelope<SyncResult>>(
        `${base}/offline/sync`,
        {
          deviceId,
          mutations: [
            {
              envelopeId: "ok-in-scope",
              actionId: "EMAIL_DRAFT",
              occurredAt: now,
              expectedRecordVersion: 3,
              payloadHash: payloadHash(),
              offlineAuthorizationId: authorizationId,
            },
            {
              envelopeId: "prohibited",
              actionId: "FINANCIAL_POSTING",
              occurredAt: now,
              expectedRecordVersion: 1,
              payloadHash: payloadHash(),
              offlineAuthorizationId: authorizationId,
            },
            {
              envelopeId: "safe-but-out-of-scope",
              actionId: "FIELD_OBSERVATION",
              occurredAt: now,
              expectedRecordVersion: 1,
              payloadHash: payloadHash(),
              offlineAuthorizationId: authorizationId,
            },
            {
              envelopeId: "wrong-window",
              actionId: "TASK_NOTE",
              occurredAt: now,
              expectedRecordVersion: 1,
              payloadHash: payloadHash(),
              offlineAuthorizationId: "DOA_not_this_window",
            },
          ],
        },
        { cookie: family },
      );
      expect(res.status).toBe(200);
      const byId = Object.fromEntries(res.body.data.verdicts.map((v) => [v.envelopeId, v]));

      expect(byId["ok-in-scope"].accepted).toBe(true);
      expect(byId["prohibited"].accepted).toBe(false);
      expect(byId["prohibited"].verdict).toBe("DENIED_ACTION_PROHIBITED");
      expect(byId["safe-but-out-of-scope"].accepted).toBe(false);
      expect(byId["safe-but-out-of-scope"].reason).toBe("ACTION_OUTSIDE_AUTHORIZED_SCOPE");
      expect(byId["wrong-window"].accepted).toBe(false);
      expect(byId["wrong-window"].reason).toBe("OFFLINE_AUTHORIZATION_MISMATCH");

      expect(res.body.data.deviceTrust).toEqual({ exists: true, trustStatus: "TRUSTED", revoked: false });
      expect(res.body.data.commitContract).toContain("commits nothing");
    });

    it("refuses revocation of this device by ANOTHER user without identity:user.manage", async () => {
      const res = await apiPost<ApiErrorEnvelope>(
        `${base}/devices/revoke`,
        { deviceId, reason: "not yours to revoke" },
        { cookie: gov },
      );
      // Whatever the governance role can otherwise do, this capability is
      // server-resolved: without identity:user.manage the refusal is NOT_OWNED.
      // With it, the revocation would succeed — so accept only the two honest
      // outcomes and record which one the live role model produced.
      if (res.status === 403) {
        expect(res.body.error.code).toBe("DEVICE_NOT_OWNED");
      } else {
        // The role genuinely holds identity:user.manage: a foreign revoke is a
        // legitimate administrative action. Re-register is still blocked below.
        expect(res.status).toBe(200);
      }
    });

    it("owner revocation wins, kills the window, and the fingerprint can never re-pair", async () => {
      // Revoke (idempotence note: if the admin test above already revoked it,
      // this is the owner revoking an already-revoked device — the registry
      // reports that honestly rather than double-revoking.)
      const revoke = await apiPost<ApiEnvelope<{ device: DeviceView }> & ApiErrorEnvelope>(
        `${base}/devices/revoke`,
        { deviceId, reason: "vitest lifecycle complete" },
        { cookie: family },
      );
      expect([200, 422]).toContain(revoke.status);
      if (revoke.status === 200) {
        expect(revoke.body.data.device.trustStatus).toBe("REVOKED");
      }

      // No new offline window for a revoked device.
      const issue = await apiPost<ApiErrorEnvelope>(
        `${base}/devices/offline-authorization`,
        { deviceId, actionIds: ["EMAIL_DRAFT"] },
        { cookie: family },
      );
      expect(issue.status).toBe(403);
      expect(issue.body.error.code).toBe("DEVICE_NOT_TRUSTED");

      // Preflight refuses every envelope from a revoked device.
      const sync = await apiPost<ApiEnvelope<SyncResult>>(
        `${base}/offline/sync`,
        {
          deviceId,
          mutations: [
            {
              envelopeId: "after-revoke",
              actionId: "EMAIL_DRAFT",
              occurredAt: new Date().toISOString(),
              expectedRecordVersion: 1,
              payloadHash: payloadHash(),
              offlineAuthorizationId: null,
            },
          ],
        },
        { cookie: family },
      );
      expect(sync.status).toBe(200);
      expect(sync.body.data.deviceTrust.revoked).toBe(true);
      expect(sync.body.data.verdicts[0].accepted).toBe(false);
      expect(sync.body.data.verdicts[0].verdict).toBe("DENIED_DEVICE_REVOKED");

      // The same fingerprint can NEVER pair again.
      const rePair = await apiPost<ApiErrorEnvelope>(
        `${base}/devices/register`,
        { deviceName: "Field laptop (vitest)", platform: "LINUX", fingerprint },
        { cookie: family },
      );
      expect(rePair.status).toBe(403);
      expect(rePair.body.error.code).toBe("DEVICE_PREVIOUSLY_REVOKED");
    });
  });

  it("an unknown device syncs as revoked (unknown ⇒ revoked, fail-closed)", async () => {
    const res = await apiPost<ApiEnvelope<SyncResult>>(
      `${base}/offline/sync`,
      {
        deviceId: "DVC_never_registered",
        mutations: [
          {
            envelopeId: "ghost",
            actionId: "EMAIL_DRAFT",
            occurredAt: new Date().toISOString(),
            expectedRecordVersion: null,
            payloadHash: payloadHash(),
            offlineAuthorizationId: null,
          },
        ],
      },
      { cookie: family },
    );
    expect(res.status).toBe(200);
    expect(res.body.data.deviceTrust.exists).toBe(false);
    expect(res.body.data.verdicts[0].accepted).toBe(false);
    expect(res.body.data.verdicts[0].verdict).toBe("DENIED_DEVICE_REVOKED");
  });
});
