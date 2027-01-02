/**
 * BEYU OS — NOELIA workplace draft tools (X10THINK P5).
 *
 * Two capabilities, both `sideEffects: "NONE"`, both dispatched ONLY through
 * `NoeliaToolRegistry` (the one authorization gate):
 *
 *   - `workplace.draft.compose`   — compose a PROVISIONAL draft artifact
 *     (note/task/document/calendar/email). Pure: persists nothing, sends
 *     nothing. The artifact carries its offline action class and an explicit
 *     provisional banner. Sending remains EXTERNAL_COMMUNICATION_SEND —
 *     prohibited offline and human-governed online — and has NO tool path.
 *   - `workplace.offline.capability` — report `describeOfflineCapability()`
 *     and the draft-kind → offline-action mapping VERBATIM, so every surface
 *     renders the same honest statement.
 */
import { z } from "zod";
import {
  INTERNAL_WORKPLACE_ADAPTER,
  WORKPLACE_DRAFT_KINDS,
  WORKPLACE_DRAFT_OFFLINE_ACTION,
  assertWorkplaceAdapterContract,
  composeWorkplaceDraft,
} from "@/lib/noelia/workplace/adapter-contract";
import { describeOfflineCapability, evaluateOfflineActionClass } from "@/lib/offline/policy";
import type { NoeliaToolRegistry } from "./tool-registry";
import { noeliaToolOutputSchema } from "./default-tools";

const AUDIT = { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" } as const;

const COMPOSE_INPUT = z
  .object({
    kind: z.enum(WORKPLACE_DRAFT_KINDS),
    title: z.string().min(1).max(200),
    body: z.string().min(1).max(20_000),
    question: z.string().optional(),
  })
  .passthrough();

const ENVELOPE = z.object({ question: z.string().optional() }).passthrough().optional();

export function registerWorkplaceTools(registry: NoeliaToolRegistry): void {
  // The contract is asserted at registration time: if the shipped adapter
  // ever declares an external connection or a non-OFFLINE_SAFE draft kind,
  // the registry refuses to even expose the tools.
  assertWorkplaceAdapterContract(INTERNAL_WORKPLACE_ADAPTER);

  registry.register({
    name: "workplace.draft.compose",
    permission: "ai:noelia.query",
    classification: "INTERNAL",
    risk: "LOW",
    description:
      "Compose a PROVISIONAL workplace draft (note, task, document, calendar event or email draft). Pure composition: persists nothing, sends nothing, and the artifact itself states that sending/submission requires the authenticated online path.",
    metadata: {
      stableId: "cap-workplace-draft-compose",
      version: "1.0.0",
      ownerRole: "GROUP_CEO",
      domain: "WORKPLACE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 4000,
      retryPolicy: { maxRetries: 1, backoffMs: 100 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: AUDIT,
      inputSchema: COMPOSE_INPUT,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: async (_context, input) => {
      const parsed = COMPOSE_INPUT.parse(input ?? {});
      const draft = composeWorkplaceDraft({ kind: parsed.kind, title: parsed.title, body: parsed.body });
      return {
        headline: `Provisional ${draft.kind.toLowerCase().replace("_", " ")} draft composed`,
        narrative: draft.provisionalNotice,
        findings: [
          {
            label: "Draft kind",
            value: draft.kind,
            kind: "FACT" as const,
            provenance: "workplace.adapter-contract",
          },
          {
            label: "Offline action class",
            value: `${draft.offlineActionId} → ${draft.offlineClass.actionClass ?? "UNREGISTERED"}`,
            kind: "FACT" as const,
            provenance: "src/lib/offline/policy.ts",
          },
          {
            label: "Payload integrity hash (SHA-256)",
            value: draft.payloadHash,
            kind: "FACT" as const,
            provenance: "workplace.draft.compose",
          },
        ],
        limitations: [
          "This draft is PROVISIONAL and is not an institutional record.",
          "Sending or submitting it is a separate, human-authorized online act; EXTERNAL_COMMUNICATION_SEND has no NOELIA tool path.",
        ],
        observedFacts: [draft.title ? `Title: ${draft.title}` : "Untitled draft"],
      };
    },
  });

  registry.register({
    name: "workplace.offline.capability",
    permission: "ai:noelia.query",
    classification: "INTERNAL",
    risk: "LOW",
    description:
      "Report BEYU's honest offline capability statement (describeOfflineCapability) and the workplace draft-kind to offline-action mapping, verbatim. Read-only.",
    metadata: {
      stableId: "cap-workplace-offline-capability",
      version: "1.0.0",
      ownerRole: "GROUP_CEO",
      domain: "WORKPLACE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 4000,
      retryPolicy: { maxRetries: 1, backoffMs: 100 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: AUDIT,
      inputSchema: ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: async () => {
      const capability = describeOfflineCapability();
      return {
        headline: `Offline capability: ${capability.status}`,
        narrative: capability.notes.join(" "),
        findings: WORKPLACE_DRAFT_KINDS.map((kind) => {
          const actionId = WORKPLACE_DRAFT_OFFLINE_ACTION[kind];
          const decision = evaluateOfflineActionClass(actionId);
          return {
            label: `Draft kind ${kind}`,
            value: `${actionId} → ${decision.actionClass ?? "UNREGISTERED"}`,
            kind: "FACT" as const,
            provenance: "src/lib/offline/policy.ts",
          };
        }),
        limitations: [
          `${capability.prohibitedCount} action classes remain PROHIBITED offline, including external communication send and A7 external execution.`,
        ],
      };
    },
  });
}
