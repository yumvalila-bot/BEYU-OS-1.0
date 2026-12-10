/**
 * Enterprise legal-document lifecycle — pure engine tests (no database).
 *
 * Proves the structural rules the mandate demands: the full state set exists,
 * illegal edges fail closed, document types filter applicability, consequential
 * states are flagged for authority, evidence-required states are explicit,
 * exception paths (BLOCKED / LEGAL_HOLD / DISPUTED) are edges rather than
 * back doors, and the §22 bridge maps only faithful equivalents.
 */
import { describe, expect, it } from "vitest";
import {
  CONSEQUENTIAL_STATES,
  EVIDENCE_REQUIRED_STATES,
  LEGAL_CATEGORIES,
  LEGAL_DOCUMENT_TYPES,
  LEGAL_LIFECYCLE_STATES,
  LegalLifecycleError,
  REGISTRY_ENTITY_CODES,
  SUB_JURISDICTIONS,
  applicableStates,
  evaluateLegalLifecycleTransition,
  mapToSection22State,
} from "../../src/lib/legal/lifecycle";

describe("legal lifecycle state set", () => {
  it("contains the complete mandated lifecycle (32 states)", () => {
    expect(LEGAL_LIFECYCLE_STATES).toHaveLength(32);
    for (const s of [
      "IDENTIFIED", "REQUIRED", "PLANNED", "DRAFTING", "INTERNAL_REVIEW", "LEGAL_REVIEW",
      "APPROVAL_PENDING", "APPROVED", "EXECUTION_PENDING", "EXECUTED", "FILING_PENDING", "FILED",
      "REGISTRATION_PENDING", "REGISTERED", "ACTIVE", "REVIEW_DUE", "AMENDMENT_PENDING", "AMENDED",
      "RENEWAL_PENDING", "RENEWED", "TERMINATED", "SUPERSEDED", "EXPIRED", "ARCHIVED", "REJECTED",
      "WITHDRAWN", "BLOCKED", "DISPUTED", "LEGAL_HOLD", "VOIDED", "NOT_APPLICABLE", "DISPOSED",
    ]) {
      expect(LEGAL_LIFECYCLE_STATES).toContain(s);
    }
  });

  it("categories cover A–L plus SUPPORTING", () => {
    expect(LEGAL_CATEGORIES).toEqual(["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "SUPPORTING"]);
  });

  it("entity codes cover the institutional structure", () => {
    for (const code of ["BEYU_FAMILY_TRUST", "BEYU_HOLDING", "SECTOR_HEALTH", "SECTOR_FINANCE", "SECTOR_AGRICULTURE", "SECTOR_UJENZI", "BEYU_FOUNDATION", "BEYU_FAMILY_OFFICE", "BEYU_HIVE", "HCM", "BEYU_FAMILY", "MULTI_INSTITUTION", "INDIVIDUAL_FAMILY_MEMBER"]) {
      expect(REGISTRY_ENTITY_CODES).toContain(code);
    }
  });

  it("Tanzania dual jurisdiction is modelled explicitly", () => {
    expect(SUB_JURISDICTIONS).toEqual(["MAINLAND", "ZANZIBAR"]);
  });
});

describe("happy path through the whole lifecycle", () => {
  it("walks identification → drafting → approval → execution → active → archival → disposal", () => {
    const path = [
      "IDENTIFIED", "REQUIRED", "PLANNED", "DRAFTING", "INTERNAL_REVIEW", "LEGAL_REVIEW",
      "APPROVAL_PENDING", "APPROVED", "EXECUTION_PENDING", "EXECUTED", "ACTIVE",
      "REVIEW_DUE", "ACTIVE", "RENEWAL_PENDING", "RENEWED", "ACTIVE",
      "TERMINATED", "ARCHIVED", "DISPOSED",
    ] as const;
    for (let i = 0; i < path.length - 1; i++) {
      const verdict = evaluateLegalLifecycleTransition("AGREEMENT", path[i], path[i + 1]);
      expect(verdict.allowed, `${path[i]} → ${path[i + 1]}`).toBe(true);
    }
  });
});

describe("illegal edges fail closed", () => {
  it("refuses skipping the review gate", () => {
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "DRAFTING", "EXECUTED").allowed).toBe(false);
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "DRAFTING", "EXECUTED").reason).toContain("INVALID_TRANSITION");
  });

  it("refuses resurrection of terminal states", () => {
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "DISPOSED", "ARCHIVED").allowed).toBe(false);
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "NOT_APPLICABLE", "DRAFTING").allowed).toBe(false);
  });

  it("refuses a no-op transition", () => {
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "ACTIVE", "ACTIVE").reason).toBe("SAME_STATE");
  });

  it("throws on unknown states and unknown document types", () => {
    expect(() => evaluateLegalLifecycleTransition("AGREEMENT", "NOPE" as never, "ACTIVE")).toThrow(LegalLifecycleError);
    expect(() => evaluateLegalLifecycleTransition("NOT_A_TYPE", "IDENTIFIED", "REQUIRED")).toThrow(LegalLifecycleError);
  });
});

describe("document-type applicability", () => {
  it("MINUTES never enter filing or renewal states", () => {
    for (const s of ["FILING_PENDING", "FILED", "REGISTRATION_PENDING", "REGISTERED", "RENEWAL_PENDING", "RENEWED"] as const) {
      expect(applicableStates("MINUTES")).not.toContain(s);
      expect(evaluateLegalLifecycleTransition("MINUTES", "ACTIVE", s).reason).toContain("STATE_NOT_APPLICABLE_TO_TYPE");
    }
  });

  it("non-executing types have no execution ceremony", () => {
    expect(applicableStates("EVIDENCE")).not.toContain("EXECUTED");
    expect(applicableStates("CERTIFICATE")).not.toContain("EXECUTION_PENDING");
  });

  it("filing-centric types keep the filing states", () => {
    const states = applicableStates("REGISTRATION");
    expect(states).toContain("FILING_PENDING");
    expect(states).toContain("FILED");
    expect(states).toContain("REGISTERED");
  });
});

describe("consequential and evidence gates are explicit", () => {
  it("flags real-world-effect states for authority", () => {
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "APPROVAL_PENDING", "APPROVED").requiresAuthority).toBe(true);
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "EXECUTION_PENDING", "EXECUTED").requiresAuthority).toBe(true);
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "ARCHIVED", "DISPOSED").requiresAuthority).toBe(true);
  });

  it("ordinary workflow moves carry no authority requirement", () => {
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "DRAFTING", "INTERNAL_REVIEW").requiresAuthority).toBe(false);
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "INTERNAL_REVIEW", "LEGAL_REVIEW").requiresAuthority).toBe(false);
  });

  it("requires evidence for dispute and execution claims", () => {
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "ACTIVE", "DISPUTED").requiresEvidence).toBe(true);
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "EXECUTION_PENDING", "EXECUTED").requiresEvidence).toBe(true);
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "DRAFTING", "INTERNAL_REVIEW").requiresEvidence).toBe(false);
    expect(EVIDENCE_REQUIRED_STATES.has("DISPUTED")).toBe(true);
    expect(CONSEQUENTIAL_STATES.has("DISPUTED")).toBe(false);
  });
});

describe("exception transitions are edges, not back doors", () => {
  it("BLOCKED resumes into explicit pre-hold positions", () => {
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "DRAFTING", "BLOCKED").allowed).toBe(true);
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "BLOCKED", "DRAFTING").allowed).toBe(true);
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "BLOCKED", "DISPOSED").allowed).toBe(false);
  });

  it("LEGAL_HOLD resumes but never reaches disposal directly", () => {
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "ACTIVE", "LEGAL_HOLD").allowed).toBe(true);
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "LEGAL_HOLD", "ACTIVE").allowed).toBe(true);
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "LEGAL_HOLD", "DISPOSED").allowed).toBe(false);
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "LEGAL_HOLD", "IDENTIFIED").allowed).toBe(false);
  });

  it("DISPUTED resolves only to governed outcomes", () => {
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "ACTIVE", "DISPUTED").allowed).toBe(true);
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "DISPUTED", "ACTIVE").allowed).toBe(true);
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "DISPUTED", "DISPOSED").allowed).toBe(false);
    expect(evaluateLegalLifecycleTransition("AGREEMENT", "DISPUTED", "RENEWED").allowed).toBe(false);
  });
});

describe("§22 bridge maps only faithful equivalents", () => {
  it("maps draft/review/approved/executed/expired/hold positions", () => {
    expect(mapToSection22State("DRAFTING")).toBe("DRAFT");
    expect(mapToSection22State("LEGAL_REVIEW")).toBe("UNDER_REVIEW");
    expect(mapToSection22State("APPROVED")).toBe("APPROVED");
    expect(mapToSection22State("ACTIVE")).toBe("EXECUTED");
    expect(mapToSection22State("TERMINATED")).toBe("EXPIRED");
    expect(mapToSection22State("LEGAL_HOLD")).toBe("LEGAL_HOLD");
    expect(mapToSection22State("ARCHIVED")).toBe("ARCHIVED");
  });

  it("returns null where no faithful §22 counterpart exists", () => {
    expect(mapToSection22State("IDENTIFIED")).toBeNull();
    expect(mapToSection22State("DISPUTED")).toBeNull();
    expect(mapToSection22State("BLOCKED")).toBeNull();
    expect(mapToSection22State("VOIDED")).toBeNull();
    expect(mapToSection22State("NOT_APPLICABLE")).toBeNull();
  });
});

describe("controlled vocabularies", () => {
  it("document types are a closed set", () => {
    expect(LEGAL_DOCUMENT_TYPES).toContain("TRUST_INSTRUMENT");
    expect(LEGAL_DOCUMENT_TYPES).toContain("OTHER_LEGAL");
    expect(new Set(LEGAL_DOCUMENT_TYPES).size).toBe(LEGAL_DOCUMENT_TYPES.length);
  });
});
