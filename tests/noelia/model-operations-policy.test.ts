import { describe, expect, it } from "vitest";
import { isVerifiedModelProvenance } from "@/lib/noelia/model-operations";

describe("model provenance verification predicate", () => {
  const complete = {
    verificationStatus: "VERIFIED",
    origin: "PUBLISHER_RELEASE",
    publisher: "Example Model Publisher",
    verifier: "USR_MODEL_REVIEWER",
  };

  it("requires explicit VERIFIED status and accountable provenance identities", () => {
    expect(isVerifiedModelProvenance(complete)).toBe(true);
    expect(isVerifiedModelProvenance({ ...complete, verificationStatus: "SECURITY_REVIEW_PENDING" })).toBe(false);
    expect(isVerifiedModelProvenance({ ...complete, verificationStatus: "FAILED" })).toBe(false);
    expect(isVerifiedModelProvenance({ ...complete, verificationStatus: "ARBITRARY_NONEMPTY_STATUS" })).toBe(false);
    expect(isVerifiedModelProvenance({ ...complete, verifier: "  " })).toBe(false);
    expect(isVerifiedModelProvenance({ ...complete, origin: "  " })).toBe(false);
    expect(isVerifiedModelProvenance({ ...complete, publisher: "" })).toBe(false);
  });
});
