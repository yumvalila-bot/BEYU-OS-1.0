/**
 * BIEG-FMT Single-Entry Multi-Register Automation plane and data dictionary
 * (additive, migration 0093).
 *
 * The reliable event PUBLICATION layer is REUSED, never duplicated:
 * enterprise_events (hash-chained governed events with correlation/causation),
 * internal_event_receipts (at-most-once ingestion), idempotency_records
 * (request idempotency). This module adds the PROCESSING / SYNCHRONISATION
 * plane the mandate requires:
 *
 *   integration_mappings    — source register -> destination register rules
 *                             with trigger stage, validation requirements,
 *                             approval gate (NONE / APPROVER_REQUIRED /
 *                             TWO_PERSON), sync direction and reconciliation.
 *                             Business state separation is explicit: a
 *                             requisition never becomes a payable; a purchase
 *                             order never inflates inventory; a quotation
 *                             never recognises revenue. Mappings fire at
 *                             lifecycle stages, and a stage whose approval
 *                             gate is unmet raises an exception, not a record.
 *   register_mappings       — the workbook-register crosswalk (classification,
 *                             canonical table, owning module, source-of-truth
 *                             owner, triggers, validation, gates, sync
 *                             direction, reconciliation, access). Global
 *                             reference configuration: runtime write-refused.
 *   automation_deliveries   — per-destination delivery state machine
 *                             (PENDING -> PROCESSING -> DELIVERED / FAILED ->
 *                             retry -> DEAD_LETTER, replay lineage) with a
 *                             uniqueness guarantee: one (event, destination)
 *                             delivered at most once, so duplicate event
 *                             delivery can never create duplicate records.
 *   reconciliation_exceptions — detectable, recoverable exceptions across
 *                             domains; RESOLVED requires a resolution
 *                             reference — an exception can never silently
 *                             disappear.
 *   data_dictionary_entries — the canonical enterprise data dictionary
 *                             (owner, steward, source of truth, classification,
 *                             permitted destinations, validation, retention,
 *                             legal basis, access scope, change history).
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { tenants } from "./core";

/** Register classification vocabulary (closed). */
export const REGISTER_CLASSIFICATIONS = [
  "MASTER_DATA",
  "TRANSACTIONAL_REGISTER",
  "SUBLEDGER",
  "GL_INTERFACE",
  "REPORTING_VIEW",
  "CONTROL_REGISTER",
  "REFERENCE_DATA",
  "EVIDENCE_REGISTER",
  "DASHBOARD",
  "IMPORT_EXPORT_TEMPLATE",
] as const;
export type RegisterClassification = (typeof REGISTER_CLASSIFICATIONS)[number];

/** Delivery state machine states (closed). */
export const DELIVERY_STATES = [
  "PENDING",
  "PROCESSING",
  "DELIVERED",
  "FAILED",
  "DEAD_LETTER",
  "REPLAYED",
  "DISCARDED",
] as const;
export type DeliveryState = (typeof DELIVERY_STATES)[number];

/** Register-to-register automation rules. */
export const integrationMappings = pgTable(
  "integration_mappings",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    mappingCode: text("mapping_code").notNull(),
    sourceRegister: text("source_register").notNull(),
    sourceEvent: text("source_event").notNull(),
    destinationRegister: text("destination_register").notNull(),
    triggerStage: text("trigger_stage").notNull(),
    validationRules: jsonb("validation_rules")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    approvalGate: text("approval_gate").notNull().default("NONE"),
    syncDirection: text("sync_direction").notNull().default("SOURCE_TO_DEST"),
    reconciliationRequirement: text("reconciliation_requirement"),
    active: boolean("active").notNull().default(true),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("integration_mappings_code_uidx").on(t.tenantId, t.mappingCode),
  ],
);

/** Workbook register crosswalk (global reference; runtime write-refused). */
export const registerMappings = pgTable("register_mappings", {
  id: text("id").primaryKey(),
  sheetName: text("sheet_name").notNull(),
  sheetGroup: text("sheet_group"),
  classification: text("classification").notNull(),
  canonicalTable: text("canonical_table"),
  owningModule: text("owning_module").notNull(),
  sourceOfTruthOwner: text("source_of_truth_owner").notNull(),
  triggerEvents: jsonb("trigger_events")
    .$type<string[]>()
    .notNull()
    .default(sql`'[]'::jsonb`),
  validationRequirements: jsonb("validation_requirements")
    .$type<string[]>()
    .notNull()
    .default(sql`'[]'::jsonb`),
  approvalGates: jsonb("approval_gates")
    .$type<string[]>()
    .notNull()
    .default(sql`'[]'::jsonb`),
  syncDirection: text("sync_direction").notNull().default("SOURCE_TO_DEST"),
  reconciliationRequirement: text("reconciliation_requirement"),
  accessRestrictions: text("access_restrictions"),
  mappingStatus: text("mapping_status").notNull().default("PENDING_BASELINE_WORKBOOK"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** Per-destination delivery state machine (at-most-once per event/destination). */
export const automationDeliveries = pgTable(
  "automation_deliveries",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    eventId: text("event_id").notNull(),
    mappingId: text("mapping_id").references(() => integrationMappings.id),
    destinationRegister: text("destination_register").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    status: text("status").notNull().default("PENDING"),
    attemptCount: integer("attempt_count").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    lastError: text("last_error"),
    deliveredRecordRef: text("delivered_record_ref"),
    replayOfId: text("replay_of_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("automation_deliveries_idem_uidx").on(t.idempotencyKey),
    index("automation_deliveries_event_idx").on(t.eventId),
    index("automation_deliveries_status_idx").on(t.status),
  ],
);

/** Reconciliation exceptions (detectable, recoverable, never silently lost). */
export const reconciliationExceptions = pgTable(
  "reconciliation_exceptions",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    domain: text("domain").notNull(),
    reference: text("reference").notNull(),
    description: text("description").notNull(),
    differenceAmount: numeric("difference_amount", { precision: 18, scale: 2 }),
    currency: text("currency"),
    status: text("status").notNull().default("OPEN"),
    detectedBy: text("detected_by").notNull().default("ENGINE"),
    detectedAt: timestamp("detected_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    assignedTo: text("assigned_to"),
    resolutionRef: text("resolution_ref"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    evidenceRef: text("evidence_ref"),
  },
  (t) => [
    index("reconciliation_exceptions_domain_idx").on(t.tenantId, t.domain, t.status),
  ],
);

/** Canonical enterprise data dictionary. */
export const dataDictionaryEntries = pgTable(
  "data_dictionary_entries",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    canonicalId: text("canonical_id").notNull(),
    businessMeaning: text("business_meaning").notNull(),
    dataType: text("data_type").notNull(),
    ownerRole: text("owner_role").notNull(),
    stewardRole: text("steward_role").notNull(),
    sourceOfTruth: text("source_of_truth").notNull(),
    classification: text("classification").notNull().default("INTERNAL"),
    permittedDestinations: jsonb("permitted_destinations")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    validationRules: text("validation_rules"),
    retentionRule: text("retention_rule"),
    legalBasis: text("legal_basis"),
    accessScope: text("access_scope").notNull().default("TENANT"),
    changeHistory: jsonb("change_history")
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    status: text("status").notNull().default("ACTIVE"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("data_dictionary_entries_uidx").on(t.tenantId, t.canonicalId),
  ],
);
