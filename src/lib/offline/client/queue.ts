/**
 * BEYU OS — provisional mutation queue (X10THINK P1).
 *
 * The client half of the offline contract defined by
 * `src/lib/offline/policy.ts`. Everything queued here is PROVISIONAL: the
 * queue grants nothing, commits nothing and expires. Acceptance is decided by
 * the authoritative backend (`/api/v1/offline/sync` preflight, then the
 * domain's own endpoint with every AUTHORITATIVE_REVALIDATION_CHECK).
 *
 * ENFORCED LOCALLY (fail-closed, same code the server uses):
 *   - ONLY `OFFLINE_SAFE` registry actions may be enqueued. PROHIBITED and
 *     unregistered actions are refused at the device — before they are even
 *     persisted — and REQUIRES_ONLINE_AUTHORIZATION actions are refused here
 *     because this queue cannot attach an online authorization.
 *   - Queue depth is capped at DEFAULT_OFFLINE_POLICY.maximumQueueDepth (500).
 *   - Every envelope records the record version it edited
 *     (`expectedRecordVersion`) — unversioned writes are refused locally with
 *     the same rule the server applies (REJECT_UNVERSIONED_WRITE).
 *   - Payloads are stored ONLY in the EncryptedOfflineStore (AES-256-GCM at
 *     rest) and hashed (SHA-256) so the server can verify integrity.
 *
 * Reconciliation applies the server's verdicts: ACCEPT/DUPLICATE_REPLAY
 * remove the envelope; CONFLICT_STALE_WRITE parks it for a HUMAN decision —
 * the queue never merges, retries-with-force or last-write-wins.
 */
import {
  DEFAULT_OFFLINE_POLICY,
  evaluateOfflineActionClass,
  type OfflinePolicy,
  type SyncConflictVerdict,
} from "@/lib/offline/policy";
import { sha256Hex } from "./crypto";
import type { EncryptedOfflineStore } from "./store";

export type QueuedMutationStatus = "PENDING" | "CONFLICT" | "REFUSED";

export type QueuedMutation = {
  envelopeId: string;
  actionId: string;
  /** Client-declared occurrence time (ISO 8601). The server re-checks it. */
  occurredAt: string;
  /** The authoritative record version this edit was made against. */
  expectedRecordVersion: number;
  /** The offline authorization window the device held when it queued this. */
  offlineAuthorizationId: string | null;
  /** SHA-256 hex of the canonical payload JSON. */
  payloadHash: string;
  payload: unknown;
  queuedAt: string;
  status: QueuedMutationStatus;
  statusReason: string | null;
};

export type EnqueueResult =
  | { queued: true; envelopeId: string; payloadHash: string }
  | { queued: false; reason: string; explanation: string };

const QUEUE_KEY_PREFIX = "queue/";

export class ProvisionalMutationQueue {
  constructor(
    private readonly store: EncryptedOfflineStore,
    private readonly policy: OfflinePolicy = DEFAULT_OFFLINE_POLICY,
  ) {}

  private key(envelopeId: string): string {
    return `${QUEUE_KEY_PREFIX}${envelopeId}`;
  }

  async depth(): Promise<number> {
    const keys = await this.store.keys();
    return keys.filter((k) => k.startsWith(QUEUE_KEY_PREFIX)).length;
  }

  async enqueue(input: {
    actionId: string;
    payload: unknown;
    occurredAt: string;
    expectedRecordVersion: number | null;
    offlineAuthorizationId: string | null;
  }): Promise<EnqueueResult> {
    const classDecision = evaluateOfflineActionClass(input.actionId);
    if (!classDecision.allowed || classDecision.actionClass !== "OFFLINE_SAFE") {
      return {
        queued: false,
        reason: classDecision.actionClass === "REQUIRES_ONLINE_AUTHORIZATION"
          ? "ONLINE_AUTHORIZATION_REQUIRED"
          : classDecision.reason,
        explanation:
          classDecision.actionClass === "REQUIRES_ONLINE_AUTHORIZATION"
            ? "This action may only be drafted against the online authorization path; the offline queue cannot carry it."
            : classDecision.explanation,
      };
    }

    if (input.expectedRecordVersion === null || !Number.isInteger(input.expectedRecordVersion)) {
      return {
        queued: false,
        reason: "REJECT_UNVERSIONED_WRITE",
        explanation:
          "The mutation does not declare the record version it was created against; the server would refuse it and so does the queue.",
      };
    }

    if ((await this.depth()) >= this.policy.maximumQueueDepth) {
      return {
        queued: false,
        reason: "QUEUE_LIMIT_EXCEEDED",
        explanation: `The device already holds ${this.policy.maximumQueueDepth} pending mutations and must synchronize before adding more.`,
      };
    }

    const envelopeId = globalThis.crypto.randomUUID();
    const payloadHash = await sha256Hex(JSON.stringify(input.payload ?? null));

    const mutation: QueuedMutation = {
      envelopeId,
      actionId: input.actionId,
      occurredAt: input.occurredAt,
      expectedRecordVersion: input.expectedRecordVersion,
      offlineAuthorizationId: input.offlineAuthorizationId,
      payloadHash,
      payload: input.payload ?? null,
      queuedAt: new Date().toISOString(),
      status: "PENDING",
      statusReason: null,
    };

    await this.store.put(this.key(envelopeId), mutation);
    return { queued: true, envelopeId, payloadHash };
  }

  async list(status?: QueuedMutationStatus): Promise<QueuedMutation[]> {
    const keys = (await this.store.keys()).filter((k) => k.startsWith(QUEUE_KEY_PREFIX));
    const mutations: QueuedMutation[] = [];
    for (const key of keys) {
      const mutation = await this.store.get<QueuedMutation>(key);
      if (mutation && (status === undefined || mutation.status === status)) mutations.push(mutation);
    }
    return mutations.sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
  }

  /**
   * Apply authoritative verdicts. The queue NEVER merges or forces:
   *   - ACCEPT / DUPLICATE_REPLAY → envelope removed (done);
   *   - CONFLICT_STALE_WRITE      → parked as CONFLICT for a human;
   *   - REJECT_UNVERSIONED_WRITE  → parked as REFUSED (a bug — surfaced, kept
   *                                 for diagnosis, never retried silently).
   */
  async reconcile(
    outcomes: ReadonlyArray<{ envelopeId: string; verdict: SyncConflictVerdict; explanation?: string }>,
  ): Promise<{ removed: number; conflicts: number; refused: number }> {
    let removed = 0;
    let conflicts = 0;
    let refused = 0;

    for (const outcome of outcomes) {
      const key = this.key(outcome.envelopeId);
      const mutation = await this.store.get<QueuedMutation>(key);
      if (!mutation) continue;

      if (outcome.verdict === "ACCEPT" || outcome.verdict === "DUPLICATE_REPLAY") {
        await this.store.delete(key);
        removed += 1;
      } else if (outcome.verdict === "CONFLICT_STALE_WRITE") {
        await this.store.put(key, {
          ...mutation,
          status: "CONFLICT",
          statusReason: outcome.explanation ?? "The authoritative record moved on; a human must decide.",
        } satisfies QueuedMutation);
        conflicts += 1;
      } else {
        await this.store.put(key, {
          ...mutation,
          status: "REFUSED",
          statusReason: outcome.explanation ?? outcome.verdict,
        } satisfies QueuedMutation);
        refused += 1;
      }
    }

    return { removed, conflicts, refused };
  }
}
