/**
 * BEYU OS — Enterprise legal-document lifecycle (X10THINK legal infrastructure).
 *
 * PURE module: no DB, no clock, no actor. The full lifecycle, from document
 * identification through archival and disposal, including exception and hold
 * states, with document-type-specific applicability. The DB service in
 * `registry.ts` executes whatever this engine allows and refuses everything
 * else; the enum in `src/db/schema/enums.ts` mirrors this state list exactly.
 *
 * Design rules (mandate):
 *   - every state change has a clear reason, authorized actor, complete audit
 *     trail (the service enforces those; this module enforces STRUCTURE);
 *   - exception transitions exist but are explicit: BLOCKED resumes, LEGAL_HOLD
 *     resumes, DISPUTED resolves — never silently;
 *   - consequential states (real-world legal effect) are flagged so the
 *     service can demand `contracts:authority` + a human actor;
 *   - nothing here asserts legal effect: EXECUTED/FILED/REGISTERED are
 *     workflow positions whose evidence a human recorded.
 */

/** The complete enterprise legal-document lifecycle. */
export const LEGAL_LIFECYCLE_STATES = [
  "IDENTIFIED",
  "REQUIRED",
  "PLANNED",
  "DRAFTING",
  "INTERNAL_REVIEW",
  "LEGAL_REVIEW",
  "APPROVAL_PENDING",
  "APPROVED",
  "EXECUTION_PENDING",
  "EXECUTED",
  "FILING_PENDING",
  "FILED",
  "REGISTRATION_PENDING",
  "REGISTERED",
  "ACTIVE",
  "REVIEW_DUE",
  "AMENDMENT_PENDING",
  "AMENDED",
  "RENEWAL_PENDING",
  "RENEWED",
  "TERMINATED",
  "SUPERSEDED",
  "EXPIRED",
  "ARCHIVED",
  "REJECTED",
  "WITHDRAWN",
  "BLOCKED",
  "DISPUTED",
  "LEGAL_HOLD",
  "VOIDED",
  "NOT_APPLICABLE",
  "DISPOSED",
] as const;

export type LegalLifecycleState = (typeof LEGAL_LIFECYCLE_STATES)[number];

export class LegalLifecycleError extends Error {
  constructor(
    public readonly code:
      | "UNKNOWN_STATE"
      | "INVALID_TRANSITION"
      | "STATE_NOT_APPLICABLE_TO_TYPE"
      | "CONSEQUENTIAL_STATE_REQUIRES_AUTHORITY"
      | "MACHINE_INITIATED_REFUSED"
      | "EVIDENCE_REQUIRED"
      | "REASON_REQUIRED"
      | "LEGAL_HOLD_ACTIVE",
    message: string,
    public readonly detail?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "LegalLifecycleError";
  }
}

/**
 * Base transition graph. Exception paths (BLOCKED resume, LEGAL_HOLD resume,
 * DISPUTED resolution) are edges here — explicit, auditable, never implicit.
 */
const BASE_EDGES: Record<LegalLifecycleState, readonly LegalLifecycleState[]> = {
  IDENTIFIED: ["REQUIRED", "PLANNED", "NOT_APPLICABLE"],
  REQUIRED: ["PLANNED", "BLOCKED", "NOT_APPLICABLE", "WITHDRAWN"],
  PLANNED: ["DRAFTING", "BLOCKED", "WITHDRAWN"],
  DRAFTING: ["INTERNAL_REVIEW", "BLOCKED", "WITHDRAWN"],
  INTERNAL_REVIEW: ["DRAFTING", "LEGAL_REVIEW", "REJECTED", "BLOCKED", "LEGAL_HOLD"],
  LEGAL_REVIEW: ["INTERNAL_REVIEW", "APPROVAL_PENDING", "REJECTED", "BLOCKED", "LEGAL_HOLD"],
  APPROVAL_PENDING: ["APPROVED", "LEGAL_REVIEW", "REJECTED", "BLOCKED", "LEGAL_HOLD"],
  APPROVED: ["EXECUTION_PENDING", "FILING_PENDING", "REGISTRATION_PENDING", "ACTIVE", "AMENDMENT_PENDING", "WITHDRAWN", "SUPERSEDED", "LEGAL_HOLD"],
  EXECUTION_PENDING: ["EXECUTED", "APPROVED", "BLOCKED", "WITHDRAWN", "LEGAL_HOLD"],
  EXECUTED: ["FILING_PENDING", "REGISTRATION_PENDING", "ACTIVE", "AMENDMENT_PENDING", "TERMINATED", "SUPERSEDED", "EXPIRED", "LEGAL_HOLD"],
  FILING_PENDING: ["FILED", "EXECUTED", "BLOCKED", "LEGAL_HOLD"],
  FILED: ["REGISTRATION_PENDING", "ACTIVE", "BLOCKED", "LEGAL_HOLD"],
  REGISTRATION_PENDING: ["REGISTERED", "FILED", "BLOCKED", "LEGAL_HOLD"],
  REGISTERED: ["ACTIVE", "AMENDMENT_PENDING", "RENEWAL_PENDING", "TERMINATED", "SUPERSEDED", "EXPIRED", "LEGAL_HOLD"],
  ACTIVE: ["REVIEW_DUE", "AMENDMENT_PENDING", "RENEWAL_PENDING", "TERMINATED", "EXPIRED", "SUPERSEDED", "DISPUTED", "LEGAL_HOLD"],
  REVIEW_DUE: ["ACTIVE", "AMENDMENT_PENDING", "RENEWAL_PENDING", "LEGAL_HOLD"],
  AMENDMENT_PENDING: ["AMENDED", "ACTIVE", "REJECTED", "BLOCKED", "LEGAL_HOLD"],
  AMENDED: ["ACTIVE", "EXECUTION_PENDING", "FILING_PENDING", "REGISTRATION_PENDING", "SUPERSEDED", "LEGAL_HOLD"],
  RENEWAL_PENDING: ["RENEWED", "ACTIVE", "EXPIRED", "TERMINATED", "LEGAL_HOLD"],
  RENEWED: ["ACTIVE", "REVIEW_DUE", "LEGAL_HOLD"],
  TERMINATED: ["ARCHIVED", "DISPUTED", "LEGAL_HOLD"],
  SUPERSEDED: ["ARCHIVED", "LEGAL_HOLD"],
  EXPIRED: ["ARCHIVED", "RENEWAL_PENDING", "LEGAL_HOLD"],
  ARCHIVED: ["DISPOSED", "LEGAL_HOLD"],
  REJECTED: ["DRAFTING", "WITHDRAWN", "ARCHIVED"],
  WITHDRAWN: ["ARCHIVED", "LEGAL_HOLD"],
  BLOCKED: ["PLANNED", "DRAFTING", "INTERNAL_REVIEW", "LEGAL_REVIEW", "APPROVAL_PENDING", "EXECUTION_PENDING", "FILING_PENDING", "REGISTRATION_PENDING", "AMENDMENT_PENDING", "RENEWAL_PENDING", "WITHDRAWN", "LEGAL_HOLD"],
  DISPUTED: ["ACTIVE", "TERMINATED", "ARCHIVED", "LEGAL_HOLD"],
  LEGAL_HOLD: [
    // Resumption: the pre-hold position is recoverable from the transition
    // history; the engine refuses only positions that can never be resumed.
    "INTERNAL_REVIEW",
    "LEGAL_REVIEW",
    "APPROVAL_PENDING",
    "APPROVED",
    "EXECUTION_PENDING",
    "EXECUTED",
    "FILING_PENDING",
    "FILED",
    "REGISTRATION_PENDING",
    "REGISTERED",
    "ACTIVE",
    "REVIEW_DUE",
    "AMENDMENT_PENDING",
    "AMENDED",
    "RENEWAL_PENDING",
    "RENEWED",
    "TERMINATED",
    "SUPERSEDED",
    "EXPIRED",
    "ARCHIVED",
    "DISPUTED",
    "WITHDRAWN",
    "REJECTED",
    "BLOCKED",
  ],
  VOIDED: ["ARCHIVED"],
  NOT_APPLICABLE: [],
  DISPOSED: [],
};

/**
 * States whose movement carries real-world legal effect. The service refuses
 * these unless the actor holds `contracts:authority` (human only) and the
 * request is not machine-initiated.
 */
export const CONSEQUENTIAL_STATES: ReadonlySet<LegalLifecycleState> = new Set([
  "APPROVED",
  "EXECUTED",
  "FILED",
  "REGISTERED",
  "ACTIVE",
  "AMENDED",
  "RENEWED",
  "TERMINATED",
  "SUPERSEDED",
  "ARCHIVED",
  "REJECTED",
  "VOIDED",
  "DISPOSED",
]);

/** States that require at least one evidence reference to enter. */
export const EVIDENCE_REQUIRED_STATES: ReadonlySet<LegalLifecycleState> = new Set([
  "DISPUTED",
  "EXECUTED",
  "FILED",
  "REGISTERED",
]);

/** Controlled document-type vocabulary for the registry. */
export const LEGAL_DOCUMENT_TYPES = [
  "AGREEMENT",
  "AMENDMENT",
  "DEED_OF_SETTLEMENT",
  "TRUST_INSTRUMENT",
  "CHARTER",
  "BYLAW",
  "POLICY",
  "RESOLUTION",
  "MINUTES",
  "REGISTRATION",
  "FILING",
  "STATUTORY_FORM",
  "ACCOUNTING_POLICY",
  "DISCLOSURE",
  "CONSENT",
  "OPINION",
  "REGISTER",
  "EVIDENCE",
  "LICENSE",
  "PERMIT",
  "POWER_OF_ATTORNEY",
  "WILL",
  "AFFIDAVIT",
  "MOU",
  "EMPLOYMENT_CONTRACT",
  "PROCUREMENT_CONTRACT",
  "SECTOR_AGREEMENT",
  "NOTICE",
  "CERTIFICATE",
  "OTHER_LEGAL",
] as const;
export type LegalDocumentType = (typeof LEGAL_DOCUMENT_TYPES)[number];

/**
 * Document-type-specific applicability. Types define which states apply to
 * them; a state outside the type's set is refused with a structural reason,
 * not silently accepted. Types absent from this map receive the base set
 * (everything except filing/registration/renewal specialisation).
 */
const FILING_STATES: readonly LegalLifecycleState[] = ["FILING_PENDING", "FILED", "REGISTRATION_PENDING", "REGISTERED"];
const RENEWAL_STATES: readonly LegalLifecycleState[] = ["RENEWAL_PENDING", "RENEWED"];

const TYPE_STATE_EXCLUSIONS: Partial<Record<LegalDocumentType, readonly LegalLifecycleState[]>> = {
  // Internal governance records are never filed with a regulator.
  MINUTES: [...FILING_STATES, ...RENEWAL_STATES],
  CHARTER: [...FILING_STATES, ...RENEWAL_STATES],
  BYLAW: [...FILING_STATES, ...RENEWAL_STATES],
  POLICY: [...FILING_STATES, ...RENEWAL_STATES],
  ACCOUNTING_POLICY: [...FILING_STATES, ...RENEWAL_STATES],
  REGISTER: [...FILING_STATES, ...RENEWAL_STATES],
  EVIDENCE: [...FILING_STATES, ...RENEWAL_STATES],
  OPINION: [...FILING_STATES, ...RENEWAL_STATES],
  NOTICE: [...FILING_STATES, ...RENEWAL_STATES],
  // Employment/procurement contracts file only where a filing regime applies —
  // the filing states stay available because statutory filings do attach to them.
};

/** Types whose lifecycle centres on statutory filing/registration. */
const FILING_CENTRIC_TYPES: ReadonlySet<LegalDocumentType> = new Set([
  "REGISTRATION",
  "FILING",
  "STATUTORY_FORM",
  "CERTIFICATE",
  "LICENSE",
  "PERMIT",
]);

/** Types that never execute (no counterparty signature ceremony). */
const NON_EXECUTING_TYPES: ReadonlySet<LegalDocumentType> = new Set([
  "MINUTES",
  "REGISTER",
  "EVIDENCE",
  "NOTICE",
  "CERTIFICATE",
]);

/** States excluded for non-executing types (there is nothing to execute). */
const NON_EXECUTING_EXCLUSIONS: readonly LegalLifecycleState[] = ["EXECUTION_PENDING", "EXECUTED"];

export function applicableStates(documentType: string): LegalLifecycleState[] {
  const excluded = new Set<LegalLifecycleState>([
    ...(TYPE_STATE_EXCLUSIONS[documentType as LegalDocumentType] ?? []),
    ...(NON_EXECUTING_TYPES.has(documentType as LegalDocumentType) ? NON_EXECUTING_EXCLUSIONS : []),
  ]);
  return LEGAL_LIFECYCLE_STATES.filter((s) => !excluded.has(s));
}

export interface TransitionVerdict {
  allowed: boolean;
  reason: string;
  /** The move needs `contracts:authority` (human) in addition to manage rights. */
  requiresAuthority: boolean;
  /** The move needs at least one evidence reference. */
  requiresEvidence: boolean;
}

/**
 * Evaluate a transition for a document type. Fail-closed: unknown states,
 * unknown types (outside the controlled vocabulary), structurally absent
 * states and illegal edges are all refusals with an explicit reason.
 */
export function evaluateLegalLifecycleTransition(
  documentType: string,
  from: LegalLifecycleState,
  to: LegalLifecycleState,
): TransitionVerdict {
  if (!LEGAL_LIFECYCLE_STATES.includes(from)) {
    throw new LegalLifecycleError("UNKNOWN_STATE", `Unknown lifecycle state ${from}.`, { from });
  }
  if (!LEGAL_LIFECYCLE_STATES.includes(to)) {
    throw new LegalLifecycleError("UNKNOWN_STATE", `Unknown lifecycle state ${to}.`, { to });
  }
  if (!LEGAL_DOCUMENT_TYPES.includes(documentType as LegalDocumentType)) {
    // Controlled vocabulary check: the service validates against the list too;
    // here an unknown type fails closed rather than receiving base behaviour.
    throw new LegalLifecycleError("STATE_NOT_APPLICABLE_TO_TYPE", `Unknown document type ${documentType}.`, { documentType });
  }
  if (from === to) {
    return { allowed: false, reason: "SAME_STATE", requiresAuthority: false, requiresEvidence: false };
  }
  const applicable = applicableStates(documentType);
  if (!applicable.includes(to)) {
    return {
      allowed: false,
      reason: `STATE_NOT_APPLICABLE_TO_TYPE:${documentType}:${to}`,
      requiresAuthority: false,
      requiresEvidence: false,
    };
  }
  const edges = BASE_EDGES[from];
  if (!edges) {
    throw new LegalLifecycleError("UNKNOWN_STATE", `Unknown lifecycle state ${from}.`, { from });
  }
  if (!edges.includes(to)) {
    return { allowed: false, reason: `INVALID_TRANSITION:${from}->${to}`, requiresAuthority: false, requiresEvidence: false };
  }
  return {
    allowed: true,
    reason: "OK",
    requiresAuthority: CONSEQUENTIAL_STATES.has(to),
    requiresEvidence: EVIDENCE_REQUIRED_STATES.has(to),
  };
}

/**
 * §22 bridge: map a registry state onto the canonical legal-document state
 * used by `legal_document_lifecycle` (documents.ts LEGAL_DOC_EDGES). Returns
 * null when no faithful counterpart exists — the mirror then leaves the §22
 * row untouched rather than inventing an equivalence.
 */
const SECTION22_MAP: Partial<Record<LegalLifecycleState, string>> = {
  DRAFTING: "DRAFT",
  INTERNAL_REVIEW: "UNDER_REVIEW",
  LEGAL_REVIEW: "UNDER_REVIEW",
  APPROVAL_PENDING: "UNDER_REVIEW",
  APPROVED: "APPROVED",
  EXECUTION_PENDING: "EXECUTED",
  EXECUTED: "EXECUTED",
  FILING_PENDING: "EXECUTED",
  FILED: "EXECUTED",
  REGISTRATION_PENDING: "EXECUTED",
  REGISTERED: "EXECUTED",
  ACTIVE: "EXECUTED",
  AMENDMENT_PENDING: "UNDER_REVIEW",
  AMENDED: "EXECUTED",
  RENEWAL_PENDING: "UNDER_REVIEW",
  RENEWED: "EXECUTED",
  REVIEW_DUE: "UNDER_REVIEW",
  TERMINATED: "EXPIRED",
  EXPIRED: "EXPIRED",
  SUPERSEDED: "SUPERSEDED",
  WITHDRAWN: "WITHDRAWN",
  ARCHIVED: "ARCHIVED",
  LEGAL_HOLD: "LEGAL_HOLD",
};

export function mapToSection22State(state: LegalLifecycleState): string | null {
  return SECTION22_MAP[state] ?? null;
}

/** The canonical entity keys the registry accepts (institutional structure). */
export const REGISTRY_ENTITY_CODES = [
  "BEYU_FAMILY_TRUST",
  "BEYU_FAMILY",
  "BEYU_HOLDING",
  "MULTI_INSTITUTION",
  "INDIVIDUAL_FAMILY_MEMBER",
  "BEYU_COUNTRY_TANZANIA",
  "BEYU_COUNTRY_UGANDA",
  "BEYU_COUNTRY_RWANDA",
  "BEYU_COUNTRY_BURUNDI",
  "BEYU_COUNTRY_KENYA",
  "SECTOR_HEALTH",
  "SECTOR_FINANCE",
  "SECTOR_AGRICULTURE",
  "SECTOR_UJENZI",
  "BEYU_FOUNDATION",
  "BEYU_FAMILY_OFFICE",
  "BEYU_HIVE",
  "HCM",
  "BEYU_OPERATIONAL_COMPANIES",
] as const;

export const LEGAL_CATEGORIES = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "SUPPORTING"] as const;
export type LegalCategory = (typeof LEGAL_CATEGORIES)[number];

/** Tanzania dual-jurisdiction facet: Mainland and Zanzibar stay separate. */
export const SUB_JURISDICTIONS = ["MAINLAND", "ZANZIBAR"] as const;
