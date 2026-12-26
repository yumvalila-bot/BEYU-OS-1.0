/**
 * NOELIA MULTIMODAL PERMISSIONS — explicit, revocable, purpose-bound grants.
 *
 * WHAT THIS IS
 *   The device-modality permission ledger for the shared NOELIA multimodal
 *   interaction layer. It is the single place that answers "may this modality
 *   be used for this purpose right now?" for voice, camera, screen context,
 *   gesture and the other interaction channels.
 *
 * CONSTITUTIONAL INVARIANTS (asserted by test)
 *   1. DEFAULT DENY. A fresh ledger grants nothing. There is no implicit
 *      grant, no construction-time grant and no "probably fine" state.
 *   2. EXPLICIT GRANT. A grant exists only because `request()` recorded an
 *      explicit user action for one modality AND one purpose.
 *   3. PURPOSE BOUND. A grant for purpose A never satisfies purpose B.
 *   4. REVOCABLE. `revoke()` and `deny()` take effect immediately and
 *      `has()` fails closed afterwards.
 *   5. EXPIRY. A grant past `expiresAt` fails closed and is recorded as
 *      revoked with reason EXPIRED.
 *   6. VISIBLE. `indicators()` reports every active grant so the interface
 *      can show a microphone/camera-active indicator at all times.
 *   7. NO RETENTION BY DEFAULT. Camera and screen grants default to
 *      retention "NONE": the interaction layer may observe a frame for the
 *      request in flight and must not keep it.
 *
 * WHAT THIS IS NOT
 *   - Not an authorization system. RBAC/ABAC, tenant scope, classification
 *     and human approval remain BEYU kernel concerns (src/lib/authz.ts,
 *     tool-registry.ts). This ledger only records *device modality* consent;
 *     it can never widen a capability grant.
 *   - Not a browser permission store. Browser-level denial (NotAllowedError)
 *     is reported through `deny()`, which is an explicit recorded refusal,
 *     never silently re-requested by the runtime.
 */

/** Interaction modalities of the shared multimodal layer. */
export const NOELIA_MODALITIES = [
  "TEXT",
  "VOICE",
  "STREAMING_AUDIO",
  "CAMERA",
  "VISION",
  "SCREEN_CONTEXT",
  "GESTURE",
  "SPATIAL",
  "DESKTOP",
  "BROWSER",
  "ANDROID",
] as const;

export type NoeliaModality = (typeof NOELIA_MODALITIES)[number];

export const MODALITY_PERMISSION_STATES = [
  "NOT_REQUESTED",
  "DENIED",
  "GRANTED",
  "REVOKED",
  "SUSPENDED",
] as const;

export type ModalityPermissionState = (typeof MODALITY_PERMISSION_STATES)[number];

/** Why a grant is no longer active. Stable machine keys; never localized. */
export type GrantEndReason = "USER_REVOKED" | "USER_DENIED" | "EXPIRED" | "SUSPENDED";

/**
 * Retention policy for data captured through the modality.
 *   NONE    — observe-and-discard; nothing is written anywhere (camera default).
 *   SESSION — may live only for the lifetime of the current interaction session.
 */
export type ModalityRetention = "NONE" | "SESSION";

export type ModalityGrant = {
  modality: NoeliaModality;
  purpose: string;
  state: ModalityPermissionState;
  retention: ModalityRetention;
  requestedAt: number;
  expiresAt: number | null;
  endedAt: number | null;
  endReason: GrantEndReason | null;
};

export type PermissionDecision = {
  allowed: boolean;
  state: ModalityPermissionState;
  /** Stable machine key explaining the decision; always present. */
  reason: string;
  grant: ModalityGrant | null;
};

export type ModalityIndicator = {
  modality: NoeliaModality;
  purpose: string;
  retention: ModalityRetention;
  active: true;
};

const MAX_PURPOSE_LENGTH = 128;

function normalizePurpose(purpose: string): string {
  return purpose.trim().replace(/\s+/g, " ");
}

function isModality(value: string): value is NoeliaModality {
  return (NOELIA_MODALITIES as readonly string[]).includes(value);
}

export class NoeliaModalityPermissions {
  private readonly grants = new Map<string, ModalityGrant>();
  private readonly now: () => number;

  constructor(options?: { now?: () => number }) {
    this.now = options?.now ?? (() => Date.now());
  }

  private key(modality: string, purpose: string): string {
    return `${modality}::${normalizePurpose(purpose)}`;
  }

  private live(modality: NoeliaModality, purpose: string): ModalityGrant | null {
    const grant = this.grants.get(this.key(modality, purpose)) ?? null;
    if (!grant || grant.state !== "GRANTED") return grant;
    if (grant.expiresAt !== null && grant.expiresAt <= this.now()) {
      grant.state = "REVOKED";
      grant.endedAt = this.now();
      grant.endReason = "EXPIRED";
      return grant;
    }
    return grant;
  }

  /**
   * Record an EXPLICIT user action granting one modality for one purpose.
   * Calling this without a real user action is a governance violation — the
   * runtime never calls it on the user's behalf.
   */
  request(
    modality: string,
    purpose: string,
    options?: { retention?: ModalityRetention; expiresAt?: number | null },
  ): PermissionDecision {
    if (!isModality(modality)) {
      return { allowed: false, state: "NOT_REQUESTED", reason: "UNKNOWN_MODALITY", grant: null };
    }
    const cleanPurpose = normalizePurpose(purpose);
    if (cleanPurpose.length === 0 || cleanPurpose.length > MAX_PURPOSE_LENGTH) {
      return { allowed: false, state: "NOT_REQUESTED", reason: "INVALID_PURPOSE", grant: null };
    }
    // Camera and screen never persist by default (retention "NONE"); a
    // SESSION opt-in must be passed explicitly by the caller.
    const retention: ModalityRetention = options?.retention ?? "NONE";
    const grant: ModalityGrant = {
      modality,
      purpose: cleanPurpose,
      state: "GRANTED",
      retention,
      requestedAt: this.now(),
      expiresAt: options?.expiresAt ?? null,
      endedAt: null,
      endReason: null,
    };
    this.grants.set(this.key(modality, cleanPurpose), grant);
    return { allowed: true, state: "GRANTED", reason: "GRANTED_EXPLICIT", grant };
  }

  /** Explicit user refusal of a modality for a purpose. */
  deny(modality: string, purpose: string): PermissionDecision {
    if (!isModality(modality)) {
      return { allowed: false, state: "NOT_REQUESTED", reason: "UNKNOWN_MODALITY", grant: null };
    }
    const grant: ModalityGrant = {
      modality,
      purpose: normalizePurpose(purpose),
      state: "DENIED",
      retention: "NONE",
      requestedAt: this.now(),
      expiresAt: null,
      endedAt: this.now(),
      endReason: "USER_DENIED",
    };
    this.grants.set(this.key(modality, grant.purpose), grant);
    return { allowed: false, state: "DENIED", reason: "USER_DENIED", grant };
  }

  /** Immediate revocation. A new explicit `request()` is required to restore. */
  revoke(modality: string, purpose: string): PermissionDecision {
    const existing = this.grants.get(this.key(modality, purpose));
    if (!existing || existing.state !== "GRANTED") {
      return { allowed: false, state: existing?.state ?? "NOT_REQUESTED", reason: "NO_ACTIVE_GRANT", grant: existing ?? null };
    }
    existing.state = "REVOKED";
    existing.endedAt = this.now();
    existing.endReason = "USER_REVOKED";
    return { allowed: false, state: "REVOKED", reason: "USER_REVOKED", grant: existing };
  }

  /** Governance/system suspension (e.g. kill switch, incident response). */
  suspend(modality: string, purpose: string, _reason: string): PermissionDecision {
    const existing = this.grants.get(this.key(modality, purpose));
    if (!existing || existing.state !== "GRANTED") {
      return { allowed: false, state: existing?.state ?? "NOT_REQUESTED", reason: "NO_ACTIVE_GRANT", grant: existing ?? null };
    }
    existing.state = "SUSPENDED";
    existing.endedAt = this.now();
    existing.endReason = "SUSPENDED";
    return { allowed: false, state: "SUSPENDED", reason: "SUSPENDED", grant: existing };
  }

  /** The one question the interaction layer asks. Fails closed on everything. */
  has(modality: string, purpose: string): PermissionDecision {
    if (!isModality(modality)) {
      return { allowed: false, state: "NOT_REQUESTED", reason: "UNKNOWN_MODALITY", grant: null };
    }
    const grant = this.live(modality, purpose);
    if (!grant) {
      return { allowed: false, state: "NOT_REQUESTED", reason: "NOT_REQUESTED", grant: null };
    }
    if (grant.state === "GRANTED") {
      return { allowed: true, state: "GRANTED", reason: "GRANTED_EXPLICIT", grant };
    }
    if (grant.state === "REVOKED" && grant.endReason === "EXPIRED") {
      return { allowed: false, state: "REVOKED", reason: "GRANT_EXPIRED", grant };
    }
    const reason =
      grant.state === "DENIED" ? "USER_DENIED" :
      grant.state === "SUSPENDED" ? "SUSPENDED" :
      grant.state === "REVOKED" ? "USER_REVOKED" :
      "NOT_REQUESTED";
    return { allowed: false, state: grant.state, reason, grant };
  }

  /**
   * The active purpose granted for a modality, if any — used by the gateway
   * to distinguish PURPOSE_MISMATCH (grant exists, wrong purpose) from a
   * plain missing grant.
   */
  activePurposeFor(modality: string): string | null {
    if (!isModality(modality)) return null;
    const now = this.now();
    for (const grant of this.grants.values()) {
      if (grant.modality !== modality || grant.state !== "GRANTED") continue;
      if (grant.expiresAt !== null && grant.expiresAt <= now) {
        grant.state = "REVOKED";
        grant.endedAt = now;
        grant.endReason = "EXPIRED";
        continue;
      }
      return grant.purpose;
    }
    return null;
  }

  /** Every ACTIVE grant, for the always-visible microphone/camera indicators. */
  indicators(): ModalityIndicator[] {
    const now = this.now();
    return [...this.grants.values()]
      .filter((grant) => {
        if (grant.state !== "GRANTED") return false;
        if (grant.expiresAt !== null && grant.expiresAt <= now) {
          grant.state = "REVOKED";
          grant.endedAt = now;
          grant.endReason = "EXPIRED";
          return false;
        }
        return true;
      })
      .map((grant) => ({
        modality: grant.modality,
        purpose: grant.purpose,
        retention: grant.retention,
        active: true as const,
      }))
      .sort((a, b) => a.modality.localeCompare(b.modality) || a.purpose.localeCompare(b.purpose));
  }

  /** Snapshot for audit surfaces. Read-only copy; mutations go through methods. */
  snapshot(): ModalityGrant[] {
    return [...this.grants.values()].map((grant) => ({ ...grant }));
  }
}
