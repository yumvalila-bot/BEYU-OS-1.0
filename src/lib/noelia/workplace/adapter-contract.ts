/**
 * BEYU OS — governed workplace adapter contract (X10THINK P5).
 *
 * The ONE contract any "workplace" capability (notes, tasks, documents,
 * calendar drafts, email drafts) must satisfy before NOELIA can touch it.
 * It encodes the constitutional position of the X10THINK upgrade:
 *
 *   1. HIVE-ONLY DISPATCH. A workplace capability is reachable exclusively as
 *      a tool registered in `NoeliaToolRegistry` — the registry's
 *      authorization chain (identity → authz → classification → policy →
 *      kill switch) runs on every call. There is no second dispatch path.
 *   2. DRAFT-ONLY OFFLINE. Every offline-capable workplace action maps to an
 *      OFFLINE_SAFE registry entry (a DRAFT). Committing anything to an
 *      external system is EXTERNAL_COMMUNICATION_SEND / EXTERNAL_EXECUTION_A7
 *      — PROHIBITED offline, and online it requires an explicit human
 *      approval reference. This module cannot express an adapter that sends.
 *   3. NO EXTERNAL INTEGRATION BY DEFAULT. The contract describes shape, not
 *      connections: this repository ships ZERO external workplace
 *      integrations. Each future integration is its own reviewed,
 *      licence-checked, residency-assessed change.
 */
import { evaluateOfflineActionClass, type OfflineActionClassDecision } from "@/lib/offline/policy";
import { sha256 } from "@/lib/crypto";

/** The only draft kinds a workplace adapter may produce. */
export const WORKPLACE_DRAFT_KINDS = [
  "NOTE",
  "TASK",
  "DOCUMENT",
  "CALENDAR_EVENT",
  "EMAIL",
] as const;
export type WorkplaceDraftKind = (typeof WORKPLACE_DRAFT_KINDS)[number];

/** Draft kind → the offline action registry id that governs it. */
export const WORKPLACE_DRAFT_OFFLINE_ACTION: Record<WorkplaceDraftKind, string> = {
  NOTE: "TASK_NOTE",
  TASK: "TASK_NOTE",
  DOCUMENT: "DOCUMENT_DRAFT",
  CALENDAR_EVENT: "CALENDAR_EVENT_DRAFT",
  EMAIL: "EMAIL_DRAFT",
};

export type WorkplaceAdapterDescriptor = {
  adapterId: string;
  displayName: string;
  /** Draft kinds this adapter can compose. Nothing else exists. */
  draftKinds: readonly WorkplaceDraftKind[];
  /**
   * Whether the adapter is wired to an EXTERNAL system. Always false in this
   * repository; a true value requires its own reviewed integration change,
   * and even then every outbound commit carries an approval reference.
   */
  external: boolean;
  /** Tool names through which the adapter is dispatched — HIVE registry only. */
  toolNames: readonly string[];
};

export type WorkplaceDraftArtifact = {
  kind: WorkplaceDraftKind;
  offlineActionId: string;
  /** The offline policy's own class decision, verbatim. */
  offlineClass: OfflineActionClassDecision;
  /** SHA-256 of the canonical draft content for queue integrity. */
  payloadHash: string;
  /** Explicit provisional banner every surface must render with the draft. */
  provisionalNotice: string;
  title: string;
  body: string;
  composedAt: string;
};

export class WorkplaceContractViolation extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorkplaceContractViolation";
  }
}

/** Validate a descriptor against the contract. Fail-closed. */
export function assertWorkplaceAdapterContract(descriptor: WorkplaceAdapterDescriptor): void {
  if (descriptor.external) {
    throw new WorkplaceContractViolation(
      `Adapter '${descriptor.adapterId}' declares an external connection; no external workplace integration is authorized in this repository.`,
    );
  }
  if (descriptor.toolNames.length === 0) {
    throw new WorkplaceContractViolation(
      `Adapter '${descriptor.adapterId}' declares no registry tools; a workplace capability is reachable only through NoeliaToolRegistry.`,
    );
  }
  for (const kind of descriptor.draftKinds) {
    if (!WORKPLACE_DRAFT_KINDS.includes(kind)) {
      throw new WorkplaceContractViolation(`Adapter '${descriptor.adapterId}' declares unknown draft kind '${kind}'.`);
    }
    const decision = evaluateOfflineActionClass(WORKPLACE_DRAFT_OFFLINE_ACTION[kind]);
    if (decision.actionClass !== "OFFLINE_SAFE") {
      throw new WorkplaceContractViolation(
        `Draft kind '${kind}' maps to offline action '${WORKPLACE_DRAFT_OFFLINE_ACTION[kind]}' which is not OFFLINE_SAFE; the contract forbids it.`,
      );
    }
  }
}

/**
 * Compose a PROVISIONAL draft artifact. Pure: persists nothing, sends
 * nothing, calls no external system. The caller (a registered tool or an
 * offline client) stores it in the encrypted provisional store and submits
 * it through the authoritative online path.
 */
export function composeWorkplaceDraft(input: {
  kind: WorkplaceDraftKind;
  title: string;
  body: string;
}): WorkplaceDraftArtifact {
  const offlineActionId = WORKPLACE_DRAFT_OFFLINE_ACTION[input.kind];
  if (!offlineActionId) {
    throw new WorkplaceContractViolation(`Unknown workplace draft kind '${String(input.kind)}'.`);
  }
  const offlineClass = evaluateOfflineActionClass(offlineActionId);
  if (!offlineClass.allowed) {
    // Defence in depth: the mapping above only targets OFFLINE_SAFE actions,
    // but if the registry ever reclassifies one, composition fails closed.
    throw new WorkplaceContractViolation(
      `Offline action '${offlineActionId}' is no longer OFFLINE_SAFE; draft composition is refused.`,
    );
  }

  const title = input.title.trim().slice(0, 200);
  const body = input.body.trim().slice(0, 20_000);
  const composedAt = new Date().toISOString();

  return {
    kind: input.kind,
    offlineActionId,
    offlineClass,
    payloadHash: sha256(JSON.stringify({ kind: input.kind, title, body })),
    provisionalNotice:
      input.kind === "EMAIL"
        ? "PROVISIONAL DRAFT — composing is local and reversible. Sending is EXTERNAL_COMMUNICATION_SEND: prohibited offline, and online it requires the human consent and review path."
        : "PROVISIONAL DRAFT — not an institutional record until submitted through the authenticated online path and accepted by the authoritative backend.",
    title,
    body,
    composedAt,
  };
}

/** The ONE adapter this repository ships: internal drafts, no external system. */
export const INTERNAL_WORKPLACE_ADAPTER: WorkplaceAdapterDescriptor = {
  adapterId: "beyu-internal-drafts",
  displayName: "BEYU internal draft composer",
  draftKinds: WORKPLACE_DRAFT_KINDS,
  external: false,
  toolNames: ["workplace.draft.compose", "workplace.offline.capability"],
};
