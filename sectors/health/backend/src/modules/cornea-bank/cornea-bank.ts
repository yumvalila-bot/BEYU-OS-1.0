/**
 * Cornea Bank — governed tissue lifecycle domain core (Health OS).
 *
 * Bounded context: sectors/health/backend/src/modules/cornea-bank/
 *
 * This module is the single canonical Cornea Bank lifecycle engine. It is a
 * PURE domain core: no NestJS, database, HTTP or AI imports. Persistence,
 * authorization and audit wiring belong to the (future) repository/service
 * layer, which must call these transitions and persist the returned record.
 * No other module may re-implement tissue lifecycle rules.
 *
 * Constitutional / safety properties (fail-closed by construction):
 *  - Tissue moves only through the governed lifecycle:
 *      DONOR -> CONSENT -> ELIGIBILITY -> RETRIEVAL -> PROCESSING -> STORAGE
 *      -> QUALITY_REVIEW -> RELEASE -> ALLOCATION -> TRANSPLANTATION -> FOLLOW_UP
 *    plus QUARANTINED (from any non-terminal state) and DISPOSED (terminal).
 *  - No automated release: RELEASE requires an authorized human reviewer who is
 *    distinct from both the processing actor and the requesting actor. System
 *    and AI actors are rejected explicitly. There is no code path by which an
 *    automated system can release tissue.
 *  - Eligibility requires recorded consent AND a complete infectious-disease
 *    screen panel. A missing screen blocks eligibility; a reactive screen
 *    makes the tissue ineligible (QUARANTINED).
 *  - Temperature excursions and recalls force quarantine. Disposal requires a
 *    human authorizer and a reason, and only from QUARANTINED / REJECTED.
 *  - Every transition is tenant-checked and appends to a hash-chained,
 *    append-only event log. Inputs are never mutated; transitions return new
 *    records so history cannot be silently overwritten.
 *
 * Regulatory note: REQUIRED_SCREENS is a configurable clinical panel, NOT a
 * statement of Tanzanian law. Activation of a live cornea bank requires human
 * regulatory/legal confirmation of applicable licensing, screening and
 * traceability requirements (see docs/implementation/BEYU_X10THINK_CAPABILITY_MATRIX.md).
 * Until that confirmation exists this engine must remain in
 * EXTERNAL_BLOCKED / non-operational status and must not be wired to real
 * donors or recipients.
 */
import { createHash } from "node:crypto";

export const CORNEA_BANK_ENGINE_VERSION = "cornea-bank-1.0.0";

export type TissueStatus =
  | "DONOR"
  | "CONSENT"
  | "ELIGIBILITY"
  | "RETRIEVAL"
  | "PROCESSING"
  | "STORAGE"
  | "QUALITY_REVIEW"
  | "RELEASE"
  | "ALLOCATION"
  | "TRANSPLANTATION"
  | "FOLLOW_UP"
  | "QUARANTINED"
  | "REJECTED"
  | "DISPOSED";

/** Terminal states: no further transition is permitted. */
export const TERMINAL_STATUSES: ReadonlySet<TissueStatus> = new Set([
  "FOLLOW_UP",
  "DISPOSED",
]);

/** Roles permitted to perform a human quality release. */
export const RELEASE_AUTHORIZED_ROLES: ReadonlySet<string> = new Set([
  "cornea_bank_quality_officer",
  "eye_bank_director",
  "responsible_practitioner",
]);

/** Infectious-disease screens required before eligibility. Configurable panel. */
export const REQUIRED_SCREENS = [
  "HIV",
  "HBV",
  "HCV",
  "SYPHILIS",
  "HTLV",
] as const;
export type ScreenName = (typeof REQUIRED_SCREENS)[number];

export interface Actor {
  /** GlobalUserID of the human actor. Never "SYSTEM" or an AI identity. */
  actorId: string;
  role: string;
  tenantId: string;
  /** Facility code, e.g. "HNH-01". Used only in the tissue identifier. */
  facilityCode: string;
}

export type ScreenResult = "NEGATIVE" | "REACTIVE" | "INDETERMINATE";

export interface ScreenRecord {
  screen: ScreenName;
  result: ScreenResult;
  recordedBy: string;
  recordedAt: string;
}

export interface TissueEvent {
  seq: number;
  type: string;
  from: TissueStatus | null;
  to: TissueStatus;
  actorId: string;
  role: string;
  tenantId: string;
  at: string;
  detail: Record<string, unknown>;
  prevHash: string;
  hash: string;
}

export interface TissueRecord {
  tissueId: string;
  tenantId: string;
  facilityCode: string;
  donorRef: string; // pseudonymous donor reference — never a name/NIDA number
  status: TissueStatus;
  consent: { recorded: boolean; recordedBy: string; recordedAt: string } | null;
  screens: ScreenRecord[];
  processingBy: string | null;
  requestingBy: string | null;
  releasedBy: string | null;
  storageLocation: string | null;
  history: TissueEvent[];
  createdAt: string;
}

export class CorneaBankError extends Error {
  constructor(
    public readonly code:
      | "INVALID_TRANSITION"
      | "TENANT_MISMATCH"
      | "CONSENT_REQUIRED"
      | "SCREEN_MISSING"
      | "SCREEN_REACTIVE"
      | "RELEASE_NOT_AUTHORIZED"
      | "RELEASE_REQUIRES_INDEPENDENT_HUMAN"
      | "AUTOMATED_RELEASE_FORBIDDEN"
      | "DISPOSAL_NOT_AUTHORIZED"
      | "TERMINAL_STATE",
    message: string,
  ) {
    super(message);
    this.name = "CorneaBankError";
  }
}

const GENESIS_HASH = "0".repeat(64);

function hashEvent(e: Omit<TissueEvent, "hash">): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        seq: e.seq,
        type: e.type,
        from: e.from,
        to: e.to,
        actorId: e.actorId,
        role: e.role,
        tenantId: e.tenantId,
        at: e.at,
        detail: e.detail,
        prevHash: e.prevHash,
      }),
    )
    .digest("hex");
}

function isSystemOrAiActor(actor: Actor): boolean {
  const id = actor.actorId.toLowerCase();
  return (
    id === "system" ||
    id === "hive" ||
    id.startsWith("ai:") ||
    id.startsWith("noelia") ||
    id === "automated"
  );
}

function assertTenant(record: TissueRecord, actor: Actor): void {
  if (record.tenantId !== actor.tenantId) {
    throw new CorneaBankError(
      "TENANT_MISMATCH",
      "Actor tenant does not match tissue tenant.",
    );
  }
}

function assertNotTerminal(record: TissueRecord): void {
  if (TERMINAL_STATUSES.has(record.status)) {
    throw new CorneaBankError(
      "TERMINAL_STATE",
      `Tissue ${record.tissueId} is in terminal state ${record.status}.`,
    );
  }
}

function appendEvent(
  record: TissueRecord,
  type: string,
  to: TissueStatus,
  actor: Actor,
  at: string,
  detail: Record<string, unknown>,
  /**
   * Previous status. Defaults to the record's current status; the genesis
   * event passes null so the chain never claims tissue came from a state it
   * was never in.
   */
  from: TissueStatus | null = record.status,
): TissueRecord {
  const prev = record.history[record.history.length - 1];
  const event: Omit<TissueEvent, "hash"> = {
    seq: record.history.length + 1,
    type,
    from,
    to,
    actorId: actor.actorId,
    role: actor.role,
    tenantId: actor.tenantId,
    at,
    detail,
    prevHash: prev ? prev.hash : GENESIS_HASH,
  };
  const next: TissueRecord = {
    ...record,
    status: to,
    history: [...record.history, { ...event, hash: hashEvent(event) }],
  };
  return next;
}

/** Verify the append-only hash chain of a tissue record. */
export function verifyHistory(record: TissueRecord): boolean {
  let prevHash = GENESIS_HASH;
  for (const [i, event] of record.history.entries()) {
    if (event.seq !== i + 1 || event.prevHash !== prevHash) return false;
    const { hash, ...rest } = event;
    if (hashEvent(rest) !== hash) return false;
    prevHash = hash;
  }
  return true;
}

/** Deterministic, PHI-free tissue identifier. Sequence is caller-supplied. */
export function makeTissueId(facilityCode: string, sequence: number): string {
  const base = `CB-${facilityCode.toUpperCase()}-${sequence.toString(36).toUpperCase().padStart(6, "0")}`;
  const checksum = createHash("sha256")
    .update(base)
    .digest("hex")
    .slice(0, 4)
    .toUpperCase();
  return `${base}-${checksum}`;
}

export function registerDonor(
  input: { donorRef: string; sequence: number; at: string },
  actor: Actor,
): TissueRecord {
  if (!input.donorRef || input.donorRef.length > 64) {
    throw new CorneaBankError(
      "INVALID_TRANSITION",
      "donorRef must be a non-empty pseudonymous reference.",
    );
  }
  const record: TissueRecord = {
    tissueId: makeTissueId(actor.facilityCode, input.sequence),
    tenantId: actor.tenantId,
    facilityCode: actor.facilityCode.toUpperCase(),
    donorRef: input.donorRef,
    status: "DONOR",
    consent: null,
    screens: [],
    processingBy: null,
    requestingBy: null,
    releasedBy: null,
    storageLocation: null,
    history: [],
    createdAt: input.at,
  };
  return appendEvent(
    record,
    "DONOR_REGISTERED",
    "DONOR",
    actor,
    input.at,
    {
      donorRef: input.donorRef,
    },
    null,
  );
}

export function recordConsent(
  record: TissueRecord,
  actor: Actor,
  at: string,
  detail: Record<string, unknown> = {},
): TissueRecord {
  assertTenant(record, actor);
  assertNotTerminal(record);
  if (record.status !== "DONOR") {
    throw new CorneaBankError(
      "INVALID_TRANSITION",
      `Consent requires status DONOR, got ${record.status}.`,
    );
  }
  const withConsent: TissueRecord = {
    ...record,
    consent: { recorded: true, recordedBy: actor.actorId, recordedAt: at },
  };
  return appendEvent(
    withConsent,
    "CONSENT_RECORDED",
    "CONSENT",
    actor,
    at,
    detail,
  );
}

export function recordScreen(
  record: TissueRecord,
  actor: Actor,
  at: string,
  screen: ScreenName,
  result: ScreenResult,
): TissueRecord {
  assertTenant(record, actor);
  assertNotTerminal(record);
  if (record.status !== "CONSENT") {
    throw new CorneaBankError(
      "INVALID_TRANSITION",
      `Screens require status CONSENT, got ${record.status}.`,
    );
  }
  if (record.screens.some((s) => s.screen === screen)) {
    throw new CorneaBankError(
      "INVALID_TRANSITION",
      `Screen ${screen} already recorded; corrections require a new record, not overwrite.`,
    );
  }
  const next: TissueRecord = {
    ...record,
    screens: [
      ...record.screens,
      { screen, result, recordedBy: actor.actorId, recordedAt: at },
    ],
  };
  return appendEvent(next, "SCREEN_RECORDED", "CONSENT", actor, at, {
    screen,
    result,
  });
}

/**
 * Advance CONSENT -> ELIGIBILITY. Fail-closed: consent must be recorded and
 * every required screen must be present. Any reactive screen quarantines.
 */
export function assessEligibility(
  record: TissueRecord,
  actor: Actor,
  at: string,
): TissueRecord {
  assertTenant(record, actor);
  assertNotTerminal(record);
  if (record.status !== "CONSENT") {
    throw new CorneaBankError(
      "INVALID_TRANSITION",
      `Eligibility requires status CONSENT, got ${record.status}.`,
    );
  }
  if (!record.consent?.recorded) {
    throw new CorneaBankError(
      "CONSENT_REQUIRED",
      "Consent must be recorded before eligibility.",
    );
  }
  const missing = REQUIRED_SCREENS.filter(
    (s) => !record.screens.some((r) => r.screen === s),
  );
  if (missing.length > 0) {
    throw new CorneaBankError(
      "SCREEN_MISSING",
      `Missing required screens: ${missing.join(", ")}.`,
    );
  }
  if (record.screens.some((r) => r.result !== "NEGATIVE")) {
    return appendEvent(
      record,
      "ELIGIBILITY_REJECTED_REACTIVE_SCREEN",
      "QUARANTINED",
      actor,
      at,
      {
        reason: "reactive_or_indeterminate_screen",
      },
    );
  }
  return appendEvent(
    record,
    "ELIGIBILITY_ASSESSED",
    "ELIGIBILITY",
    actor,
    at,
    {},
  );
}

function advance(
  record: TissueRecord,
  actor: Actor,
  at: string,
  from: TissueStatus,
  to: TissueStatus,
  type: string,
  detail: Record<string, unknown> = {},
): TissueRecord {
  assertTenant(record, actor);
  assertNotTerminal(record);
  if (record.status !== from) {
    throw new CorneaBankError(
      "INVALID_TRANSITION",
      `${type} requires status ${from}, got ${record.status}.`,
    );
  }
  return appendEvent(record, type, to, actor, at, detail);
}

export const authorizeRetrieval = (r: TissueRecord, a: Actor, at: string) =>
  advance(r, a, at, "ELIGIBILITY", "RETRIEVAL", "RETRIEVAL_AUTHORIZED");

export function completeProcessing(
  record: TissueRecord,
  actor: Actor,
  at: string,
): TissueRecord {
  const next = advance(
    record,
    actor,
    at,
    "RETRIEVAL",
    "PROCESSING",
    "PROCESSING_COMPLETED",
  );
  return { ...next, processingBy: actor.actorId };
}

export function storeTissue(
  record: TissueRecord,
  actor: Actor,
  at: string,
  storageLocation: string,
): TissueRecord {
  if (!storageLocation) {
    throw new CorneaBankError(
      "INVALID_TRANSITION",
      "storageLocation is required.",
    );
  }
  const next = advance(
    record,
    actor,
    at,
    "PROCESSING",
    "STORAGE",
    "TISSUE_STORED",
    { storageLocation },
  );
  return { ...next, storageLocation };
}

export const submitForQualityReview = (r: TissueRecord, a: Actor, at: string) =>
  advance(r, a, at, "STORAGE", "QUALITY_REVIEW", "QUALITY_REVIEW_SUBMITTED");

export function requestRelease(
  record: TissueRecord,
  actor: Actor,
  at: string,
): TissueRecord {
  const next = advance(
    record,
    actor,
    at,
    "QUALITY_REVIEW",
    "QUALITY_REVIEW",
    "RELEASE_REQUESTED",
  );
  return { ...next, requestingBy: actor.actorId };
}

/**
 * Human-only quality release. Fail-closed on every dimension:
 * automated/AI actors, unauthorized roles, and reviewers who processed or
 * requested the tissue are all rejected.
 */
export function releaseTissue(
  record: TissueRecord,
  actor: Actor,
  at: string,
): TissueRecord {
  assertTenant(record, actor);
  assertNotTerminal(record);
  if (isSystemOrAiActor(actor)) {
    throw new CorneaBankError(
      "AUTOMATED_RELEASE_FORBIDDEN",
      "Tissue release may never be performed by an automated or AI actor.",
    );
  }
  if (record.status !== "QUALITY_REVIEW") {
    throw new CorneaBankError(
      "INVALID_TRANSITION",
      `Release requires status QUALITY_REVIEW, got ${record.status}.`,
    );
  }
  if (!RELEASE_AUTHORIZED_ROLES.has(actor.role)) {
    throw new CorneaBankError(
      "RELEASE_NOT_AUTHORIZED",
      `Role ${actor.role} may not release tissue.`,
    );
  }
  if (
    actor.actorId === record.processingBy ||
    actor.actorId === record.requestingBy
  ) {
    throw new CorneaBankError(
      "RELEASE_REQUIRES_INDEPENDENT_HUMAN",
      "Release reviewer must be independent of the processing and requesting actors.",
    );
  }
  const next = appendEvent(record, "TISSUE_RELEASED", "RELEASE", actor, at, {});
  return { ...next, releasedBy: actor.actorId };
}

export const allocateTissue = (
  r: TissueRecord,
  a: Actor,
  at: string,
  recipientRef: string,
) =>
  advance(r, a, at, "RELEASE", "ALLOCATION", "TISSUE_ALLOCATED", {
    recipientRef,
  });

export const recordTransplantation = (r: TissueRecord, a: Actor, at: string) =>
  advance(
    r,
    a,
    at,
    "ALLOCATION",
    "TRANSPLANTATION",
    "TRANSPLANTATION_RECORDED",
  );

export const recordFollowUp = (r: TissueRecord, a: Actor, at: string) =>
  advance(r, a, at, "TRANSPLANTATION", "FOLLOW_UP", "FOLLOW_UP_RECORDED");

/** Quarantine from any non-terminal state. Irreversible except via release rules. */
export function quarantine(
  record: TissueRecord,
  actor: Actor,
  at: string,
  reason: string,
): TissueRecord {
  assertTenant(record, actor);
  assertNotTerminal(record);
  if (!reason)
    throw new CorneaBankError(
      "INVALID_TRANSITION",
      "Quarantine requires a reason.",
    );
  return appendEvent(record, "TISSUE_QUARANTINED", "QUARANTINED", actor, at, {
    reason,
  });
}

/** Temperature excursion always quarantines — enforced, not advisory. */
export const recordTemperatureExcursion = (
  r: TissueRecord,
  a: Actor,
  at: string,
  _detail: Record<string, unknown>,
) => quarantine(r, a, at, "temperature_excursion");

/** Recall: quarantine every non-terminal tissue matching a donor reference. */
export function recallByDonor(
  records: TissueRecord[],
  donorRef: string,
  actor: Actor,
  at: string,
): TissueRecord[] {
  return records.map((r) =>
    r.donorRef === donorRef && !TERMINAL_STATUSES.has(r.status)
      ? quarantine(r, actor, at, "donor_recall")
      : r,
  );
}

export function rejectTissue(
  record: TissueRecord,
  actor: Actor,
  at: string,
  reason: string,
): TissueRecord {
  assertTenant(record, actor);
  assertNotTerminal(record);
  if (record.status === "QUARANTINED" || record.status === "RELEASE") {
    throw new CorneaBankError(
      "INVALID_TRANSITION",
      `Tissue in ${record.status} cannot be rejected; quarantine or disposal paths apply.`,
    );
  }
  if (!reason)
    throw new CorneaBankError(
      "INVALID_TRANSITION",
      "Rejection requires a reason.",
    );
  return appendEvent(record, "TISSUE_REJECTED", "REJECTED", actor, at, {
    reason,
  });
}

export function disposeTissue(
  record: TissueRecord,
  actor: Actor,
  at: string,
  reason: string,
): TissueRecord {
  assertTenant(record, actor);
  assertNotTerminal(record);
  if (isSystemOrAiActor(actor)) {
    throw new CorneaBankError(
      "AUTOMATED_RELEASE_FORBIDDEN",
      "Tissue disposal may never be performed by an automated or AI actor.",
    );
  }
  if (record.status !== "QUARANTINED" && record.status !== "REJECTED") {
    throw new CorneaBankError(
      "DISPOSAL_NOT_AUTHORIZED",
      `Disposal requires QUARANTINED or REJECTED, got ${record.status}.`,
    );
  }
  if (!reason)
    throw new CorneaBankError(
      "INVALID_TRANSITION",
      "Disposal requires a reason.",
    );
  return appendEvent(record, "TISSUE_DISPOSED", "DISPOSED", actor, at, {
    reason,
  });
}
