/** P0 remediation — AI-drafted messages need a second person. Pure rules. */
import { describe, expect, it } from "vitest";
import { applyAiDraftPolicy, approvalBlockedReason, draftBodyDigest } from "@/lib/communications/ai-draft-policy";

const draft = { id: "AID_1", userId: "USR_A", model: "DETERMINISTIC_TEMPLATE" };

describe("AI draft send policy", () => {
  it("cannot be switched off by the caller", () => {
    const policy = applyAiDraftPolicy({ requiresHumanApproval: false, metadata: { ai_drafted: false } }, [draft]);
    expect(policy).toMatchObject({ aiDrafted: true, requiresHumanApproval: true });
    expect(applyAiDraftPolicy({ requiresHumanApproval: false, metadata: { ai_draft_id: "unknown" } }, []).requiresHumanApproval).toBe(true);
  });

  it("leaves a message with no AI involvement as the caller set it", () => {
    expect(applyAiDraftPolicy({}, [])).toMatchObject({ aiDrafted: false, requiresHumanApproval: false, structuredPayload: null });
    expect(applyAiDraftPolicy({ requiresHumanApproval: true }, []).requiresHumanApproval).toBe(true);
  });

  it("matches a draft despite changed case and spacing, not changed words", () => {
    expect(draftBodyDigest("Hello  there\n")).toBe(draftBodyDigest("hello there"));
    expect(draftBodyDigest("hello there")).not.toBe(draftBodyDigest("hello their"));
  });

  it("blocks both the submitter and the draft requester from approving", () => {
    const { structuredPayload } = applyAiDraftPolicy({}, [draft]);
    const message = { aiDrafted: true, createdBy: "USR_B", structuredPayload };
    expect(approvalBlockedReason("USR_A", message)).not.toBeNull();
    expect(approvalBlockedReason("USR_B", message)).not.toBeNull();
    expect(approvalBlockedReason("USR_C", message)).toBeNull();
  });

  it("does not change approval of messages people wrote themselves", () => {
    expect(approvalBlockedReason("USR_B", { aiDrafted: false, createdBy: "USR_B" })).toBeNull();
  });
});
