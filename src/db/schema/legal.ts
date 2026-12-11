/**
 * BEYU OS — ENTERPRISE LEGAL, CONTRACTUAL & SMART-CONTRACT GOVERNANCE tables
 * (X10THINK legal infrastructure, additive).
 *
 * ============================== WHAT THIS DOMAIN IS ============================
 * The master registry for every legal document in the BEYU ecosystem (Family
 * Trust → Holding → Country Holdings → Sector OSs → Family Office → Foundation
 * → HCM → NOELIA/HIVE), its governed lifecycle with transition evidence, the
 * legal-to-code consistency register linking legal instruments to deployed
 * smart-contract behaviour, and the governed network catalogue with its status
 * ladder.
 *
 * ============================== WHAT THIS DOMAIN IS NOT ========================
 *   - NOT a second document store. Bytes, checksum, storage URI, retention
 *     code and legal hold remain canonical in `documents` (platform.ts); this
 *     registry references them through `documentId`.
 *   - NOT a second contract register. Contract records stay in
 *     `contract_records`; the registry links to them by reference.
 *   - NOT a legal opinion. `lifecycle_state` records a governed workflow
 *     position; enforceability, filing acceptance and registration outcomes are
 *     human/regulator determinations recorded as evidence, never asserted.
 *   - NOT a key custodian. Signing, custody and multisig configuration live in
 *     `src/lib/contracts/signing.ts` interfaces and human-controlled systems;
 *     nothing here stores or implies a private key.
 *   - NOT an accounting authority. No amount carried here is ever posted;
 *     Finance OS and the locked CAP_POSTING gate remain untouched.
 *
 * ============================== ISOLATION =====================================
 * Every table carries `tenant_id` (references `tenants`) and RLS scoping in
 * the same style as the contracts domain. All writes go through the guarded
 * API/service layer with `authz.can` checks; deny by default.
 */
import { boolean, date, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { tenants } from "./core";
import { smartContractRegistry } from "./blockchain";
import { classificationEnum, legalConsistencyStatusEnum, legalDocumentCategoryEnum, legalDocumentStateEnum, networkGovernanceStatusEnum } from "./enums";

/** Canonical entity keys across the BEYU institutional structure. */
export const LEGAL_ENTITY_CODES = [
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
export type LegalEntityCode = (typeof LEGAL_ENTITY_CODES)[number];

/**
 * Master legal-document registry — one row per governed legal instrument.
 *
 * `inventoryId` ties a row to the institutional framework document set
 * (A01…L14 + five supporting rows) without renumbering; it is unique per
 * tenant when present. Rows created natively (outside the framework) simply
 * leave it null.
 */
export const legalDocumentRegistry = pgTable(
  "legal_document_registry",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    /** Stable human-facing registry code, unique per tenant (e.g. BEYU-LGL-A01). */
    registryCode: text("registry_code").notNull(),
    /** Framework inventory id (A01…L14, SUP1…SUP5) when this row is a framework document. */
    inventoryId: text("inventory_id"),
    /** Where the record came from: FRAMEWORK | NATIVE | EXTERNAL. */
    source: text("source").notNull().default("NATIVE"),
    title: text("title").notNull(),
    documentType: text("document_type").notNull(),
    category: legalDocumentCategoryEnum("category").notNull().default("SUPPORTING"),
    entityCode: text("entity_code").notNull(),
    parentEntityCode: text("parent_entity_code"),
    country: text("country").notNull().default("TZ"),
    jurisdictionCode: text("jurisdiction_code").notNull().default("TZA"),
    /** MAINLAND | ZANZIBAR | null — Tanzania dual-jurisdiction facet. */
    subJurisdiction: text("sub_jurisdiction"),
    governingLaw: text("governing_law"),
    regulatoryAuthority: text("regulatory_authority"),
    responsibleDepartment: text("responsible_department"),
    /** Role key, never a personal name (personnel change must not break the register). */
    responsibleOfficerRole: text("responsible_officer_role"),
    ownerRef: text("owner_ref"),
    counterparties: jsonb("counterparties").$type<string[]>().notNull().default([]),
    classification: classificationEnum("classification").notNull().default("CONFIDENTIAL"),
    version: text("version").notNull().default("1.0.0"),
    originalDocumentRef: text("original_document_ref"),
    currentDocumentRef: text("current_document_ref"),
    relatedDocuments: jsonb("related_documents").$type<string[]>().notNull().default([]),
    relatedContracts: jsonb("related_contracts").$type<string[]>().notNull().default([]),
    relatedResolutions: jsonb("related_resolutions").$type<string[]>().notNull().default([]),
    relatedApprovals: jsonb("related_approvals").$type<string[]>().notNull().default([]),
    relatedOpinions: jsonb("related_opinions").$type<string[]>().notNull().default([]),
    relatedObligations: jsonb("related_obligations").$type<string[]>().notNull().default([]),
    relatedSmartContracts: jsonb("related_smart_contracts").$type<string[]>().notNull().default([]),
    /** Governance-relevant dates (all nullable: unknown is unknown, never fabricated). */
    createdDate: date("created_date"),
    effectiveDate: date("effective_date"),
    expiryDate: date("expiry_date"),
    renewalDueDate: date("renewal_due_date"),
    reviewDueDate: date("review_due_date"),
    executionDate: date("execution_date"),
    filingDate: date("filing_date"),
    registrationDate: date("registration_date"),
    custodyLocation: text("custody_location"),
    evidenceRefs: jsonb("evidence_refs").$type<string[]>().notNull().default([]),
    /** Content hash of the current version (sha256 hex when known; null when not yet computed). */
    digitalIntegrityHash: text("digital_integrity_hash"),
    supersessionHistory: jsonb("supersession_history")
      .$type<Array<{ from: string; to: string; date: string; reason: string }>>()
      .notNull()
      .default([]),
    retentionPolicyCode: text("retention_policy_code"),
    retentionPeriodMonths: integer("retention_period_months"),
    legalHold: boolean("legal_hold").notNull().default(false),
    /** Governed workflow position — decided only by the pure engine in src/lib/legal/lifecycle.ts. */
    lifecycleState: legalDocumentStateEnum("lifecycle_state").notNull().default("IDENTIFIED"),
    /** Disposition within the institutional framework (FULL | TEMPLATE | XLSX | DEFERRAL | CONSOLIDATED | SUPPORTING | NOTED). */
    frameworkDisposition: text("framework_disposition"),
    /** Free-text governance note carried from the framework register (never a legal conclusion). */
    frameworkNote: text("framework_note"),
    /** Approval authority named by the framework register (free text, e.g. "Board / Shareholders"). */
    approvalAuthority: text("approval_authority"),
    /** Legal-review authority named by the framework register (free text). */
    legalReviewAuthority: text("legal_review_authority"),
    /** Canonical `documents` row when the instrument's bytes are held there. */
    documentId: text("document_id"),
    registeredBy: text("registered_by").notNull(),
    registeredAt: timestamp("registered_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("legal_document_registry_code_uidx").on(t.tenantId, t.registryCode),
    uniqueIndex("legal_document_registry_inventory_uidx")
      .on(t.tenantId, t.inventoryId)
      .where(sql`${t.inventoryId} is not null`),
    index("legal_document_registry_entity_idx").on(t.tenantId, t.entityCode),
    index("legal_document_registry_state_idx").on(t.tenantId, t.lifecycleState),
    index("legal_document_registry_jurisdiction_idx").on(t.tenantId, t.jurisdictionCode),
  ],
);

/**
 * Append-only transition evidence for the registry: who moved which document
 * from which state to which state, why, under what authority, with which
 * evidence. A refusal does not write a row here — refusals are audited by the
 * guarded audit chain (`audit_events`), never recorded as a transition.
 */
export const legalDocumentTransitions = pgTable(
  "legal_document_transitions",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    registryId: text("registry_id")
      .notNull()
      .references(() => legalDocumentRegistry.id),
    fromState: legalDocumentStateEnum("from_state").notNull(),
    toState: legalDocumentStateEnum("to_state").notNull(),
    actionCode: text("action_code"),
    actorUserId: text("actor_user_id").notNull(),
    actorRoles: jsonb("actor_roles").$type<string[]>().notNull().default([]),
    /** Authority determination / approval reference for consequential moves. */
    authorityRef: text("authority_ref"),
    reason: text("reason").notNull(),
    evidenceRefs: jsonb("evidence_refs").$type<string[]>().notNull().default([]),
    /** True only when a machine proposed the move; consequential states refuse these. */
    machineInitiated: boolean("machine_initiated").notNull().default(false),
    correlationId: text("correlation_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("legal_document_transitions_registry_idx").on(t.registryId),
    index("legal_document_transitions_tenant_idx").on(t.tenantId, t.createdAt),
  ],
);

/**
 * Legal-to-code consistency register: one row links one legal instrument
 * (specific version) to the behaviour of one smart contract, with an explicit
 * verification status. When a linked legal document is amended, every link to
 * it is moved to AMENDMENT_PENDING until a human re-verifies.
 */
export const smartContractLegalLinks = pgTable(
  "smart_contract_legal_links",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    smartContractId: text("smart_contract_id")
      .notNull()
      .references(() => smartContractRegistry.id),
    legalDocumentId: text("legal_document_id")
      .notNull()
      .references(() => legalDocumentRegistry.id),
    /** Version of the legal instrument this link was verified against. */
    agreementVersion: text("agreement_version").notNull(),
    clauseRefs: jsonb("clause_refs").$type<string[]>().notNull().default([]),
    executableFunctions: jsonb("executable_functions").$type<string[]>().notNull().default([]),
    parameterBindings: jsonb("parameter_bindings")
      .$type<Array<{ clause: string; function: string; parameter: string }>>()
      .notNull()
      .default([]),
    expectedEventsOutcomes: jsonb("expected_events_outcomes").$type<string[]>().notNull().default([]),
    exceptions: jsonb("exceptions").$type<string[]>().notNull().default([]),
    manualIntervention: jsonb("manual_intervention").$type<string[]>().notNull().default([]),
    legalLimitations: jsonb("legal_limitations").$type<string[]>().notNull().default([]),
    securityAssumptions: jsonb("security_assumptions").$type<string[]>().notNull().default([]),
    unimplementedProvisions: jsonb("unimplemented_provisions").$type<string[]>().notNull().default([]),
    consistencyStatus: legalConsistencyStatusEnum("consistency_status").notNull().default("NOT_VERIFIED"),
    lastReviewedAt: timestamp("last_reviewed_at", { withTimezone: true }),
    reviewedBy: text("reviewed_by"),
    reviewNotes: text("review_notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("smart_contract_legal_links_uidx").on(t.smartContractId, t.legalDocumentId, t.agreementVersion),
    index("smart_contract_legal_links_doc_idx").on(t.legalDocumentId),
  ],
);

/**
 * Governed network catalogue: the status ladder and governance metadata for
 * every chain the platform may ever talk to. The connectivity facts (chain id,
 * production flag, confirmations) stay code-owned in `SUPPORTED_NETWORKS`
 * (blockchain/model.ts); this table owns the GOVERNANCE decision — which
 * networks are approved, for what, under which legal/privacy posture.
 */
export const blockchainNetworkGovernance = pgTable(
  "blockchain_network_governance",
  {
    id: text("id").primaryKey(),
    networkKey: text("network_key").notNull().unique(),
    chainId: integer("chain_id").notNull(),
    networkType: text("network_type").notNull(),
    environment: text("environment").notNull(),
    status: networkGovernanceStatusEnum("status").notNull().default("PROPOSED"),
    finalityModel: text("finality_model"),
    rpcConfiguration: jsonb("rpc_configuration").$type<Record<string, unknown>>().notNull().default({}),
    securityAssumptions: text("security_assumptions"),
    costModelConsiderations: text("cost_model_considerations"),
    dataProtectionConsiderations: text("data_protection_considerations"),
    legalSuitability: text("legal_suitability"),
    approvedUseCases: jsonb("approved_use_cases").$type<string[]>().notNull().default([]),
    lastReviewedAt: timestamp("last_reviewed_at", { withTimezone: true }),
    reviewNotes: text("review_notes"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("blockchain_network_governance_status_idx").on(t.status)],
);
