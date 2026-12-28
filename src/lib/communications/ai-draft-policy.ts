/**
 * Approval rules for AI-drafted messages. Pure functions, no database.
 *
 * Every AI draft needs approval by a second person before it can be sent. The
 * server decides this from its own draft evidence; a caller can add the
 * requirement but never remove it.
 */
import { checksumOf } from "@/lib/crypto";

export type AiDraftRef = { id: string; userId: string | null; model: string };

/** Ignores case and spacing, so trivial reformatting does not lose the match. */
export function draftBodyDigest(body: string): string {
  return checksumOf({ body: body.replace(/\s+/g, " ").trim().toLowerCase() });
}

export function applyAiDraftPolicy(
  intent: {
    requiresHumanApproval?: boolean;
    structuredPayload?: Record<string, unknown> | null;
    metadata?: Record<string, unknown>;
  },
  drafts: AiDraftRef[],
): {
  aiDrafted: boolean;
  aiModel: string | null;
  requiresHumanApproval: boolean;
  structuredPayload: Record<string, unknown> | null;
} {
  const declared = intent.metadata?.ai_drafted === true || typeof intent.metadata?.ai_draft_id === "string";
  const aiDrafted = declared || drafts.length > 0;
  const requestedBy = [...new Set(drafts.map((draft) => draft.userId).filter((id): id is string => Boolean(id)))];
  return {
    aiDrafted,
    aiModel: drafts[0]?.model ?? ((intent.metadata?.ai_model as string | undefined) ?? null),
    requiresHumanApproval: aiDrafted || intent.requiresHumanApproval === true,
    structuredPayload: drafts.length
      ? { ...(intent.structuredPayload ?? {}), noeliaDraft: { draftIds: drafts.map((draft) => draft.id), requestedBy } }
      : intent.structuredPayload ?? null,
  };
}

/** Why this person may not approve an AI draft, or null when they may. */
export function approvalBlockedReason(
  approverUserId: string,
  message: { aiDrafted: boolean; createdBy: string; structuredPayload?: unknown },
): string | null {
  if (!message.aiDrafted) return null;
  const draft = (message.structuredPayload as { noeliaDraft?: { requestedBy?: unknown } } | null | undefined)?.noeliaDraft;
  const requesters = Array.isArray(draft?.requestedBy) ? draft.requestedBy : [];
  if (approverUserId === message.createdBy || requesters.includes(approverUserId)) {
    return "An AI draft must be approved by someone other than the person who requested or submitted it.";
  }
  return null;
}
