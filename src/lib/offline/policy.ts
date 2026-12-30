/**
 * BEYU OS — OFFLINE MUTATION POLICY (one authority for "may this happen offline?").
 *
 * WHY THIS MODULE EXISTS
 *   BEYU already has a real, working offline ingest path: the Agriculture OS sync
 *   envelope (`src/lib/agriculture/index.ts#acceptSyncEnvelope`) with idempotent
 *   replay, a 7-day staleness window, clock-skew rejection and audit. That path
 *   solves *transport* correctness for ONE operation (`RECORD_HARVEST`).
 *
 *   What did not exist anywhere in the repository was the *institutional* rule: a
 *   canonical statement of which actions may be performed while disconnected and
 *   which must never be, independent of which sector's envelope carries them.
 *   Without that rule, each new offline-capable domain would re-derive its own
 *   answer — and the first domain to guess wrong would introduce an offline route
 *   to a financial posting or a governance approval.
 *
 *   The addendum to the transformation programme is explicit: offline changes are
 *   PROVISIONAL until authoritative acceptance; no synchronization engine may
 *   authorize a business transaction; financial posting, payment authorization,
 *   capital approval, final clinical decisions and governance approvals remain
 *   restricted to their established online workflows.
 *
 * WHAT THIS MODULE IS
 *   • A closed registry of offline action classes (fail-closed: unregistered is
 *     denied, mirroring the UNKNOWN-is-blocked convention of `zero-cost-policy`).
 *   • A pure evaluation function returning a verdict plus the revalidation the
 *     authoritative backend MUST perform before the mutation is accepted.
 *   • Conflict arithmetic for stale writes and duplicate replays.
 *
 * WHAT IT IS NOT
 *   It is not a sync engine, a queue, a device registry, an authorization engine or
 *   a second CAP_POSTING gate. It grants nothing: `ALLOWED_PROVISIONAL` means "may
 *   be queued", never "may be committed". Every write still passes the existing
 *   authenticated, tenant-scoped, audited server path.
 *
 *   It performs no I/O: no database, no network, no clock read. Callers pass `now`.
 */

/* --------------------------------------------------------------------------
 * Action classes
 * ------------------------------------------------------------------------ */

export const OFFLINE_ACTION_CLASSES = [
  /** May be captured while disconnected and queued as PROVISIONAL. */
  "OFFLINE_SAFE",
  /**
   * May be drafted offline but must be submitted through the online authorization
   * path; the server rejects it if it arrives without that authorization.
   */
  "REQUIRES_ONLINE_AUTHORIZATION",
  /** Must never be originated on a disconnected device. */
  "PROHIBITED",
] as const;

export type OfflineActionClass = (typeof OFFLINE_ACTION_CLASSES)[number];

export type OfflineActionDefinition = {
  id: string;
  class: OfflineActionClass;
  /** Institutional owner of the capability this action mutates. */
  owner: string;
  /** Permission the online path already requires. Never a new grant. */
  permission: string;
  /** Why the class was chosen. Rendered to operators; contains no secrets. */
  rationale: string;
};

/**
 * The canonical registry.
 *
 * Deliberately small and explicit. Adding an action here is a governance decision,
 * not a configuration change — which is why the list is code, reviewed like code.
 */
export const OFFLINE_ACTIONS: readonly OfflineActionDefinition[] = [
  {
    id: "AGRICULTURE_HARVEST_OBSERVATION",
    class: "OFFLINE_SAFE",
    owner: "Agriculture OS",
    permission: "agriculture:data.manage",
    rationale:
      "A recorded harvest is an operational observation with an existing idempotent envelope, a 7-day staleness window and an audit trail. It posts no journal entry.",
  },
  {
    id: "FIELD_OBSERVATION",
    class: "OFFLINE_SAFE",
    owner: "Agriculture OS",
    permission: "agriculture:data.manage",
    rationale: "Observation capture is additive, non-financial and already audited on acceptance.",
  },
  {
    id: "PROJECT_PROGRESS_UPDATE",
    class: "OFFLINE_SAFE",
    owner: "Ujenzi OS",
    permission: "ujenzi:project.update",
    rationale:
      "Progress against an existing work item is non-final operational reporting; it cannot authorise a payment, variation or completion certificate.",
  },
  {
    id: "DOCUMENT_DRAFT",
    class: "OFFLINE_SAFE",
    owner: "BEYU OS",
    permission: "documents:write",
    rationale: "An unpublished draft is neither evidence nor an approved record until it is submitted and accepted online.",
  },
  {
    id: "TASK_NOTE",
    class: "OFFLINE_SAFE",
    owner: "BEYU OS",
    permission: "tasks:write",
    rationale: "Personal or team notes carry no institutional effect.",
  },
  {
    id: "CALENDAR_EVENT_DRAFT",
    class: "OFFLINE_SAFE",
    owner: "BEYU OS (workplace)",
    permission: "tasks:write",
    rationale:
      "A draft calendar entry is a personal planning artifact. It invites nobody, notifies nobody and books nothing until it is submitted and accepted online.",
  },
  {
    id: "EMAIL_DRAFT",
    class: "OFFLINE_SAFE",
    owner: "BEYU OS (workplace)",
    permission: "documents:write",
    rationale:
      "Composing a draft is reversible and local. SENDING remains EXTERNAL_COMMUNICATION_SEND — a PROHIBITED offline action in every circumstance — so a draft can never leave the device while disconnected.",
  },
  {
    id: "FINANCIAL_POSTING",
    class: "PROHIBITED",
    owner: "Finance OS",
    permission: "finance:journal.post",
    rationale:
      "CAP_POSTING is fail-closed and requires an authenticated online authorization context. A posting originated offline could not prove that context.",
  },
  {
    id: "PAYMENT_AUTHORIZATION",
    class: "PROHIBITED",
    owner: "Finance OS",
    permission: "finance:payment.authorize",
    rationale: "Payment authorization is a consequential financial act and requires a live authority check.",
  },
  {
    id: "CAPITAL_ALLOCATION_APPROVAL",
    class: "PROHIBITED",
    owner: "BEYU OS (strategic capital governance)",
    permission: "capital:allocation.approve",
    rationale: "Capital approval is reserved to the institutional governance path; it may not be exercised from a disconnected device.",
  },
  {
    id: "GOVERNANCE_APPROVAL",
    class: "PROHIBITED",
    owner: "BEYU OS (constitutional control plane)",
    permission: "governance:resolution.approve",
    rationale: "Board and committee authority attaches to a convened, authenticated body, not to a queued client mutation.",
  },
  {
    id: "CLINICAL_FINAL_DECISION",
    class: "PROHIBITED",
    owner: "Health OS",
    permission: "health:clinical.authorize",
    rationale:
      "Final clinical decisions require the professional's live authenticated authority and record integrity; offline capture may hold observations only.",
  },
  {
    id: "PRIVILEGED_IDENTITY_CHANGE",
    class: "PROHIBITED",
    owner: "BEYU OS (identity)",
    permission: "identity:admin",
    rationale: "Identity, role and MFA changes must be validated against live state; a queued privilege grant would defeat revocation.",
  },
  {
    id: "DEVICE_REGISTRATION_CHANGE",
    class: "PROHIBITED",
    owner: "BEYU OS (identity)",
    permission: "identity:device.admin",
    rationale: "A device may not register, extend or reinstate itself while disconnected.",
  },
  {
    id: "EXTERNAL_COMMUNICATION_SEND",
    class: "PROHIBITED",
    owner: "BEYU OS (communications)",
    permission: "communications:send",
    rationale: "Outbound messages are irreversible external acts and require the online consent and review path.",
  },
  {
    id: "EXTERNAL_EXECUTION_A7",
    class: "PROHIBITED",
    owner: "BEYU OS (governed intelligence)",
    permission: "ai:external.execute",
    rationale: "A7 external execution remains prohibited in every connectivity state.",
  },
  {
    id: "ASSET_TRANSFER",
    class: "PROHIBITED",
    owner: "Family Office / BEYU OS (ownership registry)",
    permission: "assets:transfer.authorize",
    rationale: "A material asset transaction requires live authority, dual control and an online approval reference.",
  },
  {
    id: "FOUNDATION_GRANT_DECISION",
    class: "PROHIBITED",
    owner: "Foundation OS",
    permission: "foundation:grant.approve",
    rationale:
      "The Foundation's governing body decides grants under its own lawful authority; that decision may not originate from a disconnected client.",
  },
];

const ACTION_BY_ID = new Map<string, OfflineActionDefinition>(OFFLINE_ACTIONS.map((action) => [action.id, action]));

export function findOfflineAction(actionId: string): OfflineActionDefinition | null {
  return ACTION_BY_ID.get(actionId) ?? null;
}

/* --------------------------------------------------------------------------
 * Policy limits
 * ------------------------------------------------------------------------ */

/**
 * Defaults mirror the limits the Agriculture envelope already enforces, so this
 * module ratifies existing behaviour rather than inventing parallel rules.
 */
export const DEFAULT_OFFLINE_POLICY = {
  /** An envelope older than this is refused, however safe the action class. */
  staleWindowMs: 7 * 24 * 60 * 60 * 1000,
  /** A client clock this far ahead of the server is untrustworthy. */
  maximumFutureClockSkewMs: 5 * 60 * 1000,
  /** Longest offline authorization window a device may be granted. */
  maximumOfflineAuthorizationMs: 24 * 60 * 60 * 1000,
  /** Beyond this the device is out of policy and must come online. */
  maximumQueueDepth: 500,
} as const;

export type OfflinePolicy = {
  staleWindowMs: number;
  maximumFutureClockSkewMs: number;
  maximumOfflineAuthorizationMs: number;
  maximumQueueDepth: number;
};

/* --------------------------------------------------------------------------
 * Verdicts
 * ------------------------------------------------------------------------ */

export const OFFLINE_VERDICTS = [
  "ALLOWED_PROVISIONAL",
  "DENIED_ACTION_PROHIBITED",
  "DENIED_ACTION_UNREGISTERED",
  "DENIED_STALE",
  "DENIED_CLOCK_SKEW",
  "DENIED_MISSING_CONTEXT",
  "DENIED_OFFLINE_AUTHORIZATION_EXPIRED",
  "DENIED_OFFLINE_AUTHORIZATION_TOO_LONG",
  "DENIED_QUEUE_LIMIT",
  "DENIED_DEVICE_REVOKED",
] as const;

export type OfflineVerdict = (typeof OFFLINE_VERDICTS)[number];

/**
 * The checks the AUTHORITATIVE backend must still perform before it accepts a
 * provisional mutation. This list is the contract: it is returned on every
 * verdict, because "we accepted it in the queue" is not "we validated it".
 */
export const AUTHORITATIVE_REVALIDATION_CHECKS = [
  "AUTHENTICATION",
  "PERMISSION",
  "POLICY_VERSION",
  "TENANT_SCOPE",
  "LEGAL_ENTITY_SCOPE",
  "RECORD_VERSION",
  "APPROVAL_STATUS",
  "IDEMPOTENCY",
] as const;

export type RevalidationCheck = (typeof AUTHORITATIVE_REVALIDATION_CHECKS)[number];

export type OfflineMutationRequest = {
  actionId: string;
  /** Server-resolved identity context. Never the device's claim. */
  principal: {
    userId: string | null;
    tenantId: string | null;
    legalEntityId?: string | null;
    /** True when the server session is still valid at evaluation time. */
    sessionValid: boolean;
  };
  deviceId?: string | null;
  /** Set when the backend has recorded a revocation for this device. */
  deviceRevoked?: boolean;
  /** When the offline authorization was issued, if one was issued at all. */
  offlineAuthorization?: { issuedAt: string; expiresAt: string } | null;
  /** Pending mutations already held on the device. */
  queueDepth?: number;
  /** When the client says the action happened. */
  occurredAt: string;
  /** Server clock. Passed explicitly so the function stays pure. */
  now: string | number;
};

export type OfflineMutationDecision = {
  allowed: boolean;
  verdict: OfflineVerdict;
  actionClass: OfflineActionClass | null;
  actionId: string;
  /**
   * Always true for an allowed decision. A provisional acceptance is never an
   * authorization, and callers must show it as pending.
   */
  provisional: true;
  /** Stable machine key; never localized. */
  reason: string;
  /** Human-readable explanation. Contains no secrets. */
  explanation: string;
  /** What the authoritative backend must still verify. */
  revalidation: readonly RevalidationCheck[];
};

function deny(
  request: OfflineMutationRequest,
  verdict: OfflineVerdict,
  reason: string,
  explanation: string,
  actionClass: OfflineActionClass | null,
): OfflineMutationDecision {
  return {
    allowed: false,
    verdict,
    actionClass,
    actionId: request.actionId,
    provisional: true,
    reason,
    explanation,
    revalidation: AUTHORITATIVE_REVALIDATION_CHECKS,
  };
}

function toMillis(value: string | number): number | null {
  const millis = typeof value === "number" ? value : Date.parse(value);
  return Number.isFinite(millis) ? millis : null;
}

/**
 * Decide whether an offline mutation may be QUEUED.
 *
 * Ordering is deliberate:
 *   1. context (an unknown principal is an authentication bug, not a policy case),
 *   2. device revocation (a revoked device must not queue anything at all),
 *   3. action class (a prohibited action outranks any freshness argument),
 *   4. offline authorization window,
 *   5. queue pressure,
 *   6. time (skew, then staleness).
 *
 * A prohibited action is refused even when every other condition is perfect — that
 * is the point of the registry being closed.
 */
export function evaluateOfflineMutation(
  request: OfflineMutationRequest,
  policy: OfflinePolicy = DEFAULT_OFFLINE_POLICY,
): OfflineMutationDecision {
  const action = findOfflineAction(request.actionId);

  if (!request.principal.userId || !request.principal.tenantId || !request.principal.sessionValid) {
    return deny(
      request,
      "DENIED_MISSING_CONTEXT",
      "NO_AUTHENTICATED_CONTEXT",
      "An offline mutation requires a server-resolved user, tenant and a session that is still valid at acceptance time.",
      action?.class ?? null,
    );
  }

  if (request.deviceRevoked === true) {
    return deny(
      request,
      "DENIED_DEVICE_REVOKED",
      "DEVICE_REVOKED",
      "The device carrying this mutation has been revoked. Revocation outranks any action's offline class.",
      action?.class ?? null,
    );
  }

  if (!action) {
    return deny(
      request,
      "DENIED_ACTION_UNREGISTERED",
      "ACTION_UNKNOWN",
      `Action '${request.actionId}' is not in the offline action registry. An unclassified action is treated as prohibited.`,
      null,
    );
  }

  if (action.class === "PROHIBITED") {
    return deny(
      request,
      "DENIED_ACTION_PROHIBITED",
      "ACTION_PROHIBITED_OFFLINE",
      `${action.id} is owned by ${action.owner} and must never originate on a disconnected device: ${action.rationale}`,
      action.class,
    );
  }

  const now = toMillis(request.now);
  const occurredAt = toMillis(request.occurredAt);
  if (now === null || occurredAt === null) {
    return deny(
      request,
      "DENIED_MISSING_CONTEXT",
      "MALFORMED_TIME",
      "Either the server clock or the client occurrence time is not a valid timestamp, so freshness cannot be established.",
      action.class,
    );
  }

  if (request.offlineAuthorization) {
    const issuedAt = toMillis(request.offlineAuthorization.issuedAt);
    const expiresAt = toMillis(request.offlineAuthorization.expiresAt);
    if (issuedAt === null || expiresAt === null) {
      return deny(
        request,
        "DENIED_MISSING_CONTEXT",
        "MALFORMED_OFFLINE_AUTHORIZATION",
        "The declared offline authorization window is not parseable, so its validity cannot be established.",
        action.class,
      );
    }
    if (expiresAt - issuedAt > policy.maximumOfflineAuthorizationMs) {
      return deny(
        request,
        "DENIED_OFFLINE_AUTHORIZATION_TOO_LONG",
        "OFFLINE_AUTH_WINDOW_EXCEEDED",
        `An offline authorization may not exceed ${Math.round(policy.maximumOfflineAuthorizationMs / 3_600_000)} hours; the declared window is longer.`,
        action.class,
      );
    }
    if (now >= expiresAt) {
      return deny(
        request,
        "DENIED_OFFLINE_AUTHORIZATION_EXPIRED",
        "OFFLINE_AUTH_EXPIRED",
        "The offline authorization for this device has expired. Presented mutations must be re-authorized online before they are queued.",
        action.class,
      );
    }
  }

  if ((request.queueDepth ?? 0) > policy.maximumQueueDepth) {
    return deny(
      request,
      "DENIED_QUEUE_LIMIT",
      "QUEUE_LIMIT_EXCEEDED",
      `The device holds more than ${policy.maximumQueueDepth} pending mutations. It must synchronize and be reconciled before adding more.`,
      action.class,
    );
  }

  if (occurredAt - now > policy.maximumFutureClockSkewMs) {
    return deny(
      request,
      "DENIED_CLOCK_SKEW",
      "CLOCK_SKEW_EXCEEDED",
      "The client timestamp is further in the future than the accepted clock skew allows, so the device clock cannot be trusted for ordering.",
      action.class,
    );
  }

  if (now - occurredAt > policy.staleWindowMs) {
    return deny(
      request,
      "DENIED_STALE",
      "OPERATION_STALE",
      `The mutation is older than the ${Math.round(policy.staleWindowMs / 86_400_000)}-day offline window and must be re-captured against current state.`,
      action.class,
    );
  }

  return {
    allowed: true,
    verdict: "ALLOWED_PROVISIONAL",
    actionClass: action.class,
    actionId: action.id,
    provisional: true,
    reason: action.class === "OFFLINE_SAFE" ? "OFFLINE_SAFE_PROVISIONAL" : "ONLINE_AUTHORIZATION_REQUIRED_ON_ACCEPTANCE",
    explanation:
      action.class === "OFFLINE_SAFE"
        ? `${action.id} may be captured offline as PROVISIONAL. It is not an institutional record until the authoritative backend accepts it.`
        : `${action.id} may be drafted offline but must carry an online authorization reference when it is accepted; the server refuses it otherwise.`,
    revalidation: AUTHORITATIVE_REVALIDATION_CHECKS,
  };
}

/* --------------------------------------------------------------------------
 * Action-class-only evaluation
 * ------------------------------------------------------------------------ */

export type OfflineActionClassDecision = {
  actionId: string;
  actionClass: OfflineActionClass | null;
  allowed: boolean;
  verdict: "ALLOWED_PROVISIONAL" | "DENIED_ACTION_PROHIBITED" | "DENIED_ACTION_UNREGISTERED";
  reason: string;
  explanation: string;
};

/**
 * Answer ONLY "may this kind of action originate offline at all?".
 *
 * This exists for domains that ALREADY own their transport semantics — the
 * Agriculture OS envelope owns staleness, clock skew, idempotent replay and audit,
 * and its behaviour is covered by tests. Re-implementing those windows inside the
 * policy call would either duplicate them or, worse, shadow them: a policy-level
 * staleness refusal would replace a `REJECTED_STALE` evidence row with a thrown
 * error and lose the audit trail.
 *
 * So a domain that owns the time semantics calls this, and a client that does not
 * calls `evaluateOfflineMutation` for the full evaluation. The action CLASS is the
 * same code in both cases, which is the point.
 */
export function evaluateOfflineActionClass(actionId: string): OfflineActionClassDecision {
  const action = findOfflineAction(actionId);
  if (!action) {
    return {
      actionId,
      actionClass: null,
      allowed: false,
      verdict: "DENIED_ACTION_UNREGISTERED",
      reason: "ACTION_UNKNOWN",
      explanation: `Action '${actionId}' is not in the offline action registry. An unclassified action is treated as prohibited.`,
    };
  }
  if (action.class === "PROHIBITED") {
    return {
      actionId,
      actionClass: action.class,
      allowed: false,
      verdict: "DENIED_ACTION_PROHIBITED",
      reason: "ACTION_PROHIBITED_OFFLINE",
      explanation: `${action.id} is owned by ${action.owner} and must never originate on a disconnected device: ${action.rationale}`,
    };
  }
  return {
    actionId,
    actionClass: action.class,
    allowed: true,
    verdict: "ALLOWED_PROVISIONAL",
    reason: action.class === "OFFLINE_SAFE" ? "OFFLINE_SAFE_PROVISIONAL" : "ONLINE_AUTHORIZATION_REQUIRED_ON_ACCEPTANCE",
    explanation: `${action.id} may be queued as PROVISIONAL by ${action.owner}; acceptance is decided by the authoritative backend.`,
  };
}

/* --------------------------------------------------------------------------
 * Conflict arithmetic
 * ------------------------------------------------------------------------ */

export const SYNC_CONFLICT_VERDICTS = [
  /** No authoritative change since the client's base version. */
  "ACCEPT",
  /** Already applied with the same envelope id: return the original outcome. */
  "DUPLICATE_REPLAY",
  /** The authoritative record moved on. Never overwrite. */
  "CONFLICT_STALE_WRITE",
  /** The client did not declare the version it edited. */
  "REJECT_UNVERSIONED_WRITE",
] as const;

export type SyncConflictVerdict = (typeof SYNC_CONFLICT_VERDICTS)[number];

export type SyncConflictInput = {
  /** Idempotency key of the incoming mutation. */
  envelopeId: string;
  /** Envelope ids already applied for this record. */
  appliedEnvelopeIds: readonly string[];
  /** Version the client edited against, if it declared one. */
  expectedRecordVersion: number | null;
  /** Current authoritative version. */
  authoritativeRecordVersion: number;
};

/**
 * Decide how an arriving mutation relates to authoritative state.
 *
 * Rules, in order:
 *   1. a repeated envelope id is a REPLAY, never a second write;
 *   2. a mutation with no base version is REJECTED (last-write-wins is exactly the
 *      silent overwrite the programme forbids);
 *   3. a base version older than the authoritative one is a CONFLICT;
 *   4. otherwise it may be ACCEPTED — subject to every revalidation check above.
 */
export function evaluateSyncConflict(input: SyncConflictInput): {
  verdict: SyncConflictVerdict;
  accepted: boolean;
  explanation: string;
} {
  if (input.appliedEnvelopeIds.includes(input.envelopeId)) {
    return {
      verdict: "DUPLICATE_REPLAY",
      accepted: false,
      explanation:
        "This envelope id has already been applied. The original outcome must be returned; the mutation must not be applied twice.",
    };
  }
  if (input.expectedRecordVersion === null || !Number.isInteger(input.expectedRecordVersion)) {
    return {
      verdict: "REJECT_UNVERSIONED_WRITE",
      accepted: false,
      explanation:
        "The mutation did not declare the record version it was created against. It cannot be merged without guessing, and guessing is a silent overwrite.",
    };
  }
  if (input.expectedRecordVersion !== input.authoritativeRecordVersion) {
    return {
      verdict: "CONFLICT_STALE_WRITE",
      accepted: false,
      explanation: `The device edited version ${input.expectedRecordVersion}; the authoritative record is at version ${input.authoritativeRecordVersion}. The mutation must be surfaced to a human, not merged.`,
    };
  }
  return {
    verdict: "ACCEPT",
    accepted: true,
    explanation: "The mutation targets the current authoritative version and is not a replay; it may proceed to authoritative validation.",
  };
}

/* --------------------------------------------------------------------------
 * Honest capability description
 * ------------------------------------------------------------------------ */

/**
 * What BEYU actually has for offline operation, for rendering next to any
 * "works offline" claim.
 */
export function describeOfflineCapability(): {
  status: "PARTIAL";
  transportImplementedFor: string[];
  serviceWorker: true;
  localDatabase: true;
  deviceRegistry: true;
  policyRegistry: true;
  prohibitedCount: number;
  notes: string[];
} {
  return {
    status: "PARTIAL",
    transportImplementedFor: ["Agriculture OS — RECORD_HARVEST sync envelope"],
    // X10THINK P0–P2 (migration 0109 and src/lib/offline/client/*): these
    // three capabilities now EXIST in this repository. Their honest limits
    // are stated in the notes below — existence is not blanket coverage.
    serviceWorker: true,
    localDatabase: true,
    deviceRegistry: true,
    policyRegistry: true,
    prohibitedCount: OFFLINE_ACTIONS.filter((action) => action.class === "PROHIBITED").length,
    notes: [
      "Agriculture OS has a working idempotent sync envelope with staleness, clock-skew and audit controls.",
      "A service worker (public/sw.js) precaches ONLY the static tenant-free shell and never touches /api/ traffic; it ships feature-flagged OFF by default (NEXT_PUBLIC_OFFLINE_SHELL=1 enables it).",
      "The local database is an AES-256-GCM encrypted provisional store (src/lib/offline/client) whose key is destroyed on logout; it holds OFFLINE_SAFE queue envelopes only and no surface stores governed records in it.",
      "The device registry (migration 0109) is authoritative for device trust and ≤24h offline authorization windows; registration and reinstatement are online-only acts.",
      "This policy refuses prohibited actions at acceptance; it does not by itself make any client offline-capable.",
      "Remote revocation cannot reach a disconnected device; the server refuses revoked devices on reconnect and that gap is unavoidable.",
    ],
  };
}
