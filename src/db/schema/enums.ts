/**
 * BEYU OS — Canonical enumerations.
 * Constitutional rule: one vocabulary across the whole control plane.
 * Every enum defined here is authoritative for the entire ecosystem and MUST
 * NOT be redefined by a Sector OS.
 */
import { pgEnum } from "drizzle-orm/pg-core";

export const classificationEnum = pgEnum("beyu_classification", [
  "PUBLIC",
  "INTERNAL",
  "CONFIDENTIAL",
  "RESTRICTED",
  "HIGHLY_RESTRICTED",
]);

export const lifecycleStatusEnum = pgEnum("beyu_lifecycle_status", [
  "CREATED",
  "VERIFIED",
  "ACTIVE",
  "MODIFIED",
  "SUSPENDED",
  "REVOKED",
  "DEACTIVATED",
  "ARCHIVED",
]);

export const tenantTypeEnum = pgEnum("beyu_tenant_type", [
  "ENTERPRISE",
  "COUNTRY",
  "SECTOR",
  "LEGAL_ENTITY",
  "BRANCH",
  "DEPARTMENT",
]);

export const entityTypeEnum = pgEnum("beyu_entity_type", [
  "TRUST",
  "FOUNDATION",
  "HOLDING",
  "COUNTRY_HOLDING",
  "OPERATING_COMPANY",
  "SUBSIDIARY",
  "ASSOCIATE",
  "JOINT_VENTURE",
  "PARTNERSHIP",
  "BRANCH",
  "NON_PROFIT",
  /**
   * MCM — APPENDED labels (migration 0076). `ALTER TYPE … ADD VALUE` appends, so
   * no existing label, row or behaviour moves:
   *
   *   SPECIAL_PURPOSE_VEHICLE  a bankruptcy-remote vehicle. Legally distinct from
   *                            an ASSOCIATE or JOINT_VENTURE, which are ownership
   *                            stakes in someone else's entity.
   *   BUSINESS_UNIT            a registered trading division inside ONE legal
   *                            entity that is not itself a separate registration.
   *                            Distinct from `org_units`, which model internal
   *                            divisional structure without any registration.
   */
  "SPECIAL_PURPOSE_VEHICLE",
  "BUSINESS_UNIT",
]);

export const partyTypeEnum = pgEnum("beyu_party_type", [
  "PERSON",
  "ORGANIZATION",
  "SERVICE_ACCOUNT",
  "AI_AGENT",
  "DEVICE",
]);

export const ownershipTypeEnum = pgEnum("beyu_ownership_type", [
  "DIRECT",
  "INDIRECT",
  "BENEFICIAL",
  "CONTROL_ONLY",
]);

export const policyLevelEnum = pgEnum("beyu_policy_level", [
  "CONSTITUTION",
  "ENTERPRISE",
  "DOMAIN",
  "SECTOR",
  "ENTITY",
  "TENANT",
  "WORKFLOW_RULE",
  "TRANSACTION_CONTROL",
]);

export const versionStatusEnum = pgEnum("beyu_version_status", [
  "DRAFT",
  "IN_REVIEW",
  "APPROVED",
  "ACTIVE",
  "SUSPENDED",
  "SUPERSEDED",
  "RETIRED",
]);

/**
 * Canonical decision lifecycle.
 *
 * DRAFT      — proposed; not yet before the body. No votes may be cast.
 * TABLED     — placed before the body by a presiding officer; voting is OPEN.
 * VOTED      — voting concluded (the window closed, or every eligible member
 *              voted). The ballots are final but NO decision has been taken.
 *              Produced by the vote endpoint as its terminal state; only the
 *              decision authority (`governance:resolution.approve`) may move a
 *              resolution out of VOTED.
 * APPROVED   — carried under the body's majority rule.
 * REJECTED   — failed the body's majority rule.
 * DEADLOCKED — FOR and AGAINST are tied. There is NO automatic tie-break and no
 *              chair casting vote; escalation is a separate governed action.
 * WITHDRAWN  — withdrawn before decision.
 * DEFERRED   — voting closed without quorum; no decision was reachable.
 *
 * APPROVED, REJECTED, DEADLOCKED, DEFERRED and WITHDRAWN are TERMINAL: no vote,
 * tabling or decision may alter a resolution that has reached one. Reversal, if
 * it is ever permitted, must be its own governed amendment transaction.
 *
 * Only DRAFT → TABLED → VOTED → (terminal) is reachable, and each arrow is a
 * distinct governed mutation with its own authority:
 *   DRAFT  → TABLED   `tableResolution`         presiding seat + .approve
 *   TABLED → VOTED    `castVote`                eligible seat  + .vote
 *   TABLED |
 *   VOTED  → terminal `decideResolutionClosure` presiding seat + .approve
 */
export const decisionStatusEnum = pgEnum("beyu_decision_status", [
  "DRAFT",
  "TABLED",
  "VOTED",
  "APPROVED",
  "REJECTED",
  "WITHDRAWN",
  "DEFERRED",
  "DEADLOCKED",
]);

export const approvalDecisionEnum = pgEnum("beyu_approval_decision", [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "DELEGATED",
  "ESCALATED",
]);

export const complianceStateEnum = pgEnum("beyu_compliance_state", [
  "COMPLIANT",
  "NON_COMPLIANT",
  "PARTIALLY_COMPLIANT",
  "NOT_ASSESSED",
  "NOT_APPLICABLE",
  "REQUIRES_HUMAN_REVIEW",
]);

export const riskCategoryEnum = pgEnum("beyu_risk_category", [
  "STRATEGIC",
  "OPERATIONAL",
  "FINANCIAL",
  "LEGAL",
  "REGULATORY",
  "CYBERSECURITY",
  "PRIVACY",
  "INVESTMENT",
  "LIQUIDITY",
  "REPUTATIONAL",
  "THIRD_PARTY",
  "AI",
  "CLINICAL",
  "COUNTRY",
  "GEOPOLITICAL",
  "CONCENTRATION",
]);

export const authorityStatusEnum = pgEnum("beyu_authority_status", [
  "AUTHORITATIVE",
  "UNDER_REVIEW",
  "SUPERSEDED",
  "EXPIRED",
  "REJECTED",
]);

/**
 * Activation lifecycle of a governance decision in the pre-ratification registry.
 *
 * Phase 6C. A new enum was required rather than reusing an existing one, and the analysis is
 * recorded here because adding a status is otherwise prohibited:
 *
 *   - `beyu_version_status` (DRAFT|IN_REVIEW|APPROVED|ACTIVE|SUSPENDED|SUPERSEDED|RETIRED)
 *     describes a *document version*. It cannot distinguish EFFECTIVE from RATIFIED, and has no
 *     concept of activation readiness.
 *   - `beyu_decision_status` (DRAFT|TABLED|VOTED|APPROVED|...) is the *resolution voting*
 *     lifecycle. It ends at the vote and never reaches execution.
 *   - `beyu_authority_status` (AUTHORITATIVE|UNDER_REVIEW|SUPERSEDED|EXPIRED|REJECTED) is the
 *     closest fit but collapses RATIFIED and ACTIVATED into a single AUTHORITATIVE value, and is
 *     already in use on four unrelated tables — widening it would silently change their meaning.
 *
 * The distinctions this enum must preserve, and which no existing enum expresses:
 *   PENDING != RATIFIED · RATIFIED != ACTIVATED · APPROVED != EXECUTION AUTHORITY
 *
 * This enum describes only the *authority state* of a decision. It never encodes accounting
 * content.
 */
export const decisionActivationStateEnum = pgEnum("beyu_decision_activation_state", [
  "PENDING",
  "APPROVED",
  "EFFECTIVE",
  "RATIFIED",
  "ACTIVATION_READY",
  "ACTIVATED",
  "SUSPENDED",
  "SUPERSEDED",
  "RETIRED",
]);

export const taxPositionEnum = pgEnum("beyu_tax_position", [
  "LEGAL_TAX_PLANNING",
  "LAWFUL_AVOIDANCE",
  "AGGRESSIVE_UNCERTAIN",
  "PROHIBITED_EVASION",
]);

export const aiOutputClassEnum = pgEnum("beyu_ai_output_class", [
  "FACT",
  "INFERENCE",
  "RECOMMENDATION",
  "PREDICTION",
  "UNCERTAINTY",
  "REQUIRES_HUMAN_REVIEW",
]);

export const verificationStatusEnum = pgEnum("beyu_verification_status", [
  "UNVERIFIED",
  "DOCUMENTED",
  "VERIFIED",
  "DISPUTED",
]);

export const eligibilityEnum = pgEnum("beyu_eligibility", [
  "ELIGIBLE",
  "CONDITIONAL",
  "INELIGIBLE",
  "UNDER_REVIEW",
]);

/**
 * Governed tenant-domain type. A hostname resolves to a tenant ONLY through the
 * canonical registry (`tenant_domains`); the type says what the name IS:
 *
 *   OS_BASE          a SECTOR OS's own origin (e.g. health.beyu.co.tz) — the
 *                    platform-configured base of an operating system. It defines
 *                    the tenant subdomain NAMESPACE and carries no tenant context.
 *   CAPABILITY_BASE  a SHARED CAPABILITY's own origin
 *                    (e.g. familyoffice.beyu.co.tz) — the base of a capability
 *                    that is implemented ONCE inside BEYU OS and is never a Sector
 *                    OS (Family Office, HCM, Governance, Risk/Compliance,
 *                    Audit/Events, Workflow, Security, Noelia/HIVE). Like OS_BASE
 *                    it defines a tenant subdomain NAMESPACE and carries NO tenant
 *                    context; unlike OS_BASE its canonical registry entry is a
 *                    `SHARED_CAPABILITY`, never a `SECTOR_OS`. The base domain
 *                    being a capability must never be reachable as a seventh OS.
 *   TENANT_SUBDOMAIN a tenant's name inside a platform base NAMESPACE
 *                    (e.g. <tenant-slug>.health.beyu.co.tz, or a capability
 *                    tenant host such as <tenant>.familyoffice.beyu.co.tz).
 *   CUSTOM_DOMAIN    an externally owned name mapped to one tenant
 *                    (e.g. www.example-health.co.tz). Never inside a platform base
 *                    namespace, so a custom domain can never impersonate one.
 *
 * OS_BASE and CAPABILITY_BASE together are the PLATFORM NAMESPACE BASES: they
 * answer "which governed namespace is this?" and never "which tenant?".
 */
export const domainTypeEnum = pgEnum("beyu_domain_type", [
  "OS_BASE",
  "TENANT_SUBDOMAIN",
  "CUSTOM_DOMAIN",
  /**
   * Shared-capability base domain (migrations 0064/0065). APPENDED — `ALTER TYPE
   * … ADD VALUE` appends, so this declaration mirrors the live database exactly
   * and no existing label, row or behaviour moves. A capability base is a
   * platform namespace base like OS_BASE: it answers "which governed namespace is
   * this?", never "which tenant?".
   */
  "CAPABILITY_BASE",
]);

/**
 * MCM — MULTI_COMPANY_MANAGEMENT enumerations.
 *
 * These are ADDITIVE and scoped to the MCM capability. No existing enum is
 * widened, so no existing table's meaning moves.
 *
 * `mcmLifecycleStateEnum` exists because `beyu_lifecycle_status` cannot express
 * DORMANT or DISSOLVED, and widening that enum would silently change the
 * meaning of ~40 unrelated tables. The MCM lifecycle is recorded on
 * `legal_entity_profiles.mcm_lifecycle_state` and is DERIVED FROM, never
 * instead of, `legal_entities.status`.
 */
export const mcmLifecycleStateEnum = pgEnum("beyu_mcm_lifecycle_state", [
  "DRAFT",
  "PENDING_VERIFICATION",
  "ACTIVE",
  "SUSPENDED",
  "DORMANT",
  "DISSOLVED",
  "ARCHIVED",
]);

/**
 * Relationship taxonomy. Deliberately SEPARATE from ownership: the mission is
 * explicit that not every organizational relationship is legal ownership.
 * `PARENT_SUBSIDIARY` is the only structural parentage link; `OWNERSHIP` is
 * never recorded here (it lives in `ownership_records`).
 */
export const entityRelationshipTypeEnum = pgEnum("beyu_entity_relationship_type", [
  "PARENT_SUBSIDIARY",
  "MANAGEMENT",
  "GOVERNANCE",
  "BRANCH",
  "OPERATIONAL_AFFILIATION",
  "SHARED_SERVICES",
  "AGENCY",
  "FRANCHISE",
]);

/** Directed-ownership validation outcome for an ownership instrument. */
export const ownershipValidationStateEnum = pgEnum("beyu_ownership_validation_state", [
  "UNVALIDATED",
  "VALID",
  "OVER_ALLOCATED",
  "INSTRUMENT_MISSING",
  "PROVENANCE_MISSING",
  "CIRCULAR",
  "RETURNS_HUMAN_REVIEW",
]);

/** Intercompany transaction lifecycle — both sides must authorise. */
export const intercompanyStateEnum = pgEnum("beyu_intercompany_state", [
  "DRAFT",
  "PROPOSED",
  "AWAITING_COUNTERPARTY",
  "BOTH_SIDES_AUTHORIZED",
  "RECONCILED",
  "DISPUTED",
  "REJECTED",
  "CANCELLED",
]);

/** Consolidation run lifecycle. Analysis only — never a ledger posting. */
export const consolidationStateEnum = pgEnum("beyu_consolidation_state", [
  "DRAFT",
  "COLLECTING",
  "TRANSLATED",
  "ELIMINATED",
  "AWAITING_REVIEW",
  "REVIEWED",
  "REJECTED",
]);

/**
 * Data-state marker for every MCM figure. The mission requires that Actual,
 * Consolidated, Estimated, Pending, Restricted and Unavailable be
 * distinguishable, and that "unavailable" is never rendered as zero.
 */
export const mcmDataStateEnum = pgEnum("beyu_mcm_data_state", [
  "ACTUAL",
  "CONSOLIDATED",
  "ESTIMATED",
  "FORECAST",
  "PENDING",
  "RESTRICTED",
  "UNAVAILABLE",
]);

/** Cross-OS data contract status used by the integration register. */
export const mcmIntegrationStateEnum = pgEnum("beyu_mcm_integration_state", [
  "DECLARED",
  "VERIFIED",
  "DEGRADED",
  "UNAVAILABLE",
  "RETIRED",
]);

/**
 * Enterprise legal-document lifecycle states (X10THINK legal infrastructure).
 * The full lifecycle, from identification through archival, plus exception and
 * hold states. Document-type-specific applicability is enforced by the pure
 * engine in `src/lib/legal/lifecycle.ts`, not by the enum.
 */
export const legalDocumentStateEnum = pgEnum("beyu_legal_document_state", [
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
]);

/** Document-category facet for the enterprise legal registry (A–L + supporting). */
export const legalDocumentCategoryEnum = pgEnum("beyu_legal_doc_category", [
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "I",
  "J",
  "K",
  "L",
  "SUPPORTING",
]);

/** Legal-to-code consistency posture between a legal instrument and deployed behaviour. */
export const legalConsistencyStatusEnum = pgEnum("beyu_legal_consistency_status", [
  "NOT_VERIFIED",
  "CONSISTENT",
  "REVIEW_REQUIRED",
  "AMENDMENT_PENDING",
  "INCONSISTENT",
]);

/** Governed network status ladder for the blockchain network catalogue. */
export const networkGovernanceStatusEnum = pgEnum("beyu_network_governance_status", [
  "PROPOSED",
  "UNDER_EVALUATION",
  "TESTING",
  "APPROVED_NONPRODUCTION",
  "APPROVED_PRODUCTION",
  "SUSPENDED",
  "RETIRED",
]);
