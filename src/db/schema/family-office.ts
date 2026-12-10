/**
 * BEYU OS — Family Office NEUTRAL mechanism tables (policy/ratification
 * registry, task lifecycle register, delegation register).
 *
 * STATUS: MATERIALIZED (migration 0101).
 *
 * These tables are policy-NEUTRAL: they store the ratification mechanism
 * itself (references, statuses, periods, and the ratified values that arrive
 * with the authoritative act), the governed task lifecycle, and delegations.
 * They encode no family policy — no membership rule, no quorum, no voting
 * threshold, no beneficiary entitlement, no eligibility, no financial state.
 * Policy VALUES only ever arrive through a registered ratification
 * (familyPolicyRatifications) with an evidence document reference.
 *
 * Invariant (app-enforced in src/lib/family/office/policy.ts and tested,
 * plus a SQL CHECK added in migration 0101): a version whose status is
 * UNRESOLVED or PROPOSED carries NO parameters. No default permissions
 * exist where policy is unresolved.
 *
 * Boundary (app-enforced in src/lib/family/office/family-office-service.ts):
 * the Family Office coordinates AUTHORISED TASKS only. It never owns Trust or
 * company assets, never replaces trustees, never changes deeds, never approves
 * its own material transactions, never executes unauthorised transfers and
 * never replaces advisers. Every Family Office expense names the correct
 * legal payer — the Trust is never auto-charged.
 */

import { boolean, index, integer, jsonb, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";
import { tenants } from "./core";

export const familyPolicyDefinitions = pgTable(
  "family_policy_definitions",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    /** Stable namespaced key, e.g. "governance.quorum". */
    policyKey: text("policy_key").notNull(),
    domain: text("domain").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    /** Explicit scope: null = tenant-wide (a choice, not a default). */
    scopeEntityId: text("scope_entity_id"),
    scopeJurisdictionRef: text("scope_jurisdiction_ref"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [uniqueIndex("family_policy_definitions_key_uidx").on(t.tenantId, t.policyKey)],
);

export const familyPolicyVersions = pgTable(
  "family_policy_versions",
  {
    id: text("id").primaryKey(),
    policyId: text("policy_id").notNull().references(() => familyPolicyDefinitions.id),
    version: integer("version").notNull(),
    /** UNRESOLVED | PROPOSED | RATIFIED | ACTIVE | SUPERSEDED | REVOKED (app-enforced state machine). */
    status: text("status").notNull(),
    effectiveFrom: text("effective_from").notNull(),
    effectiveTo: text("effective_to"),
    // Self-reference and versions↔ratifications reference: kept as plain
    // columns here because drizzle table inference cannot follow a two-way
    // FK cycle; the constraints are added in the materialization migration
    // (which is itself gated on the first registered ratification).
    supersedesVersionId: text("supersedes_version_id"),
    ratificationId: text("ratification_id"),
    /**
     * The ratified parameter set. INVARIANT: NULL unless status is
     * RATIFIED/ACTIVE/SUPERSEDED/REVOKED — unratified versions carry no
     * values. (Enforced in the policy engine; a SQL CHECK is added at
     * materialization.)
     */
    parametersJson: jsonb("parameters_json"),
    auditRef: text("audit_ref").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    uniqueIndex("family_policy_versions_version_uidx").on(t.policyId, t.version),
    index("family_policy_versions_status_idx").on(t.status),
  ],
);

export const familyPolicyRatifications = pgTable(
  "family_policy_ratifications",
  {
    id: text("id").primaryKey(),
    /** Stable decision ID of the authoritative act. */
    decisionId: text("decision_id").notNull(),
    // (versions↔ratifications cycle — see familyPolicyVersions note.)
    policyVersionId: text("policy_version_id").notNull(),
    /** RESOLUTION | DELEGATION (the §26.4 authority-proof model). */
    authorityRefKind: text("authority_ref_kind").notNull(),
    authorityRefId: text("authority_ref_id").notNull(),
    instrumentRef: text("instrument_ref").notNull(),
    evidenceDocumentId: text("evidence_document_id").notNull(),
    evidenceDocumentChecksum: text("evidence_document_checksum").notNull(),
    jurisdictionRef: text("jurisdiction_ref"),
    effectiveFrom: text("effective_from").notNull(),
    effectiveTo: text("effective_to"),
    // Self-reference: plain column (see cycle note above); constraint lands
    // in the materialization migration.
    supersedesRatificationId: text("supersedes_ratification_id"),
    /** PROPOSED | RATIFIED | SUPERSEDED | REVOKED. */
    status: text("status").notNull(),
    version: integer("version").notNull(),
    /** The accountable human who ratified (never an AI actor). */
    decisionMaker: text("decision_maker").notNull(),
    auditRef: text("audit_ref").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [uniqueIndex("family_policy_ratifications_decision_uidx").on(t.decisionId)],
);

/**
 * Governed Family Office task register. The lifecycle column set is the
 * mandate's chain: REQUEST -> CLASSIFY -> ASSIGN -> VERIFY_AUTHORITY ->
 * priority/deadline -> COLLECT_EVIDENCE -> REVIEW -> REQUIRED_APPROVAL ->
 * AUTHORIZE_EXECUTION -> VERIFY_EVIDENCE -> CLOSE (+ append-only transition
 * audit). Status vocabulary is closed; transitions are service-mediated.
 */
export const familyOfficeTasks = pgTable(
  "family_office_tasks",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    /** STANDARD | RECURRING | SCHEDULED | CONFIDENTIAL | APPROVAL_DEPENDENT | MULTI_PARTY | EXTERNAL_ADVISER. */
    taskKind: text("task_kind").notNull(),
    /** REQUEST | CLASSIFY | ASSIGN | VERIFY_AUTHORITY | COLLECT_EVIDENCE | REVIEW | REQUIRED_APPROVAL | AUTHORIZE_EXECUTION | VERIFY_EVIDENCE | CLOSE | CLOSED | REJECTED | RETURNED. */
    status: text("status").notNull(),
    /** LOW | NORMAL | HIGH | URGENT. */
    priority: text("priority").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    classification: text("classification").notNull(),
    requesterPartyId: text("requester_party_id").notNull(),
    assigneePartyId: text("assignee_party_id"),
    externalAdviserPartyId: text("external_adviser_party_id"),
    /** The delegation under which the assignee acts (source/scope/period/revocation live there). */
    delegationId: text("delegation_id").references(() => familyOfficeDelegations.id),
    /** Recorded at VERIFY_AUTHORITY: the authority REFERENCE — never inferred from titles or relationships. */
    authorityRef: text("authority_ref"),
    authorityVerifiedAt: text("authority_verified_at"),
    approvalRequired: boolean("approval_required").notNull().default(false),
    approvedByPartyId: text("approved_by_party_id"),
    approvedAt: text("approved_at"),
    approvalRef: text("approval_ref"),
    deadlineAt: text("deadline_at"),
    /** Expense tasks MUST name the correct legal payer entity; the Trust is never auto-charged. */
    legalPayerEntityId: text("legal_payer_entity_id"),
    evidenceDocumentIds: jsonb("evidence_document_ids"),
    closedAt: text("closed_at"),
    closeNote: text("close_note"),
    auditRef: text("audit_ref").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    index("family_office_tasks_status_idx").on(t.tenantId, t.status),
    index("family_office_tasks_kind_idx").on(t.tenantId, t.taskKind),
    index("family_office_tasks_deadline_idx").on(t.tenantId, t.deadlineAt),
  ],
);

/**
 * Append-only lifecycle audit for Family Office tasks. Rows record every
 * status transition with the accountable human actor; the table refuses
 * UPDATE and DELETE (migration 0101 trigger).
 */
export const familyOfficeTaskTransitions = pgTable(
  "family_office_task_transitions",
  {
    id: text("id").primaryKey(),
    taskId: text("task_id").notNull().references(() => familyOfficeTasks.id),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    /** The accountable human party. An AI adviser may prepare; a human decides. */
    actorPartyId: text("actor_party_id").notNull(),
    note: text("note"),
    evidenceRef: text("evidence_ref"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("family_office_task_transitions_task_idx").on(t.taskId, t.createdAt)],
);

/**
 * Delegation register. A delegation is only valid with source authority,
 * explicit scope, a period and a revocation path — no title-based authority,
 * no evergreen delegations.
 */
export const familyOfficeDelegations = pgTable(
  "family_office_delegations",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    /** The instrument that authorises the delegation (resolution/deed/power reference). */
    sourceAuthorityRef: text("source_authority_ref").notNull(),
    scopeText: text("scope_text").notNull(),
    responsiblePartyId: text("responsible_party_id").notNull(),
    startsAt: text("starts_at").notNull(),
    endsAt: text("ends_at").notNull(),
    /** ACTIVE | EXPIRED | REVOKED. */
    status: text("status").notNull(),
    revokedAt: text("revoked_at"),
    revokedByPartyId: text("revoked_by_party_id"),
    revocationReason: text("revocation_reason"),
    auditRef: text("audit_ref").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    index("family_office_delegations_status_idx").on(t.tenantId, t.status),
    uniqueIndex("family_office_delegations_source_uidx").on(t.tenantId, t.sourceAuthorityRef, t.responsiblePartyId, t.startsAt),
  ],
);
