/**
 * BEYU OS — Banking register plane (PR #145 continuation, X10THINK mandate
 * §10–§11). Migration 0100.
 *
 * Bank relationship registers: connector registry (CRDB/NMB; sandbox is never
 * production), account registry with correct legal ownership, the §11.4
 * account-opening lifecycle (submission is never "open"), granular
 * non-interchangeable consents, effective-dated signatory mandates with
 * revocation, the canonical §10.4 transaction model with per-account
 * idempotency, and ingest-batch sync health. No payment capability lives
 * here; uncertain payment status is recorded to be QUERIED at the bank, never
 * resubmitted. Money is numeric(38,0) minor units. FK/unique/index shapes
 * mirror the SQL exactly (schema-drift gate).
 */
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
  unique,
} from "drizzle-orm/pg-core";

const minor = (name: string) => numeric(name, { precision: 38, scale: 0 });

export const bankConnectors = pgTable("bank_connectors", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull(),
  bankCode: text("bank_code").notNull(),
  bankName: text("bank_name").notNull(),
  adapterMode: text("adapter_mode").notNull().default("MANUAL"),
  certificationStatus: text("certification_status").notNull().default("NOT_INVESTIGATED"),
  documentationRef: text("documentation_ref"),
  capabilities: jsonb("capabilities").$type<Record<string, unknown>>().notNull().default({}),
  productionEnabled: boolean("production_enabled").notNull().default(false),
  notes: text("notes"),
  updatedBy: text("updated_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("bank_connectors_bank_uidx").on(t.tenantId, t.bankCode)]);

export const bankAccounts = pgTable("bank_accounts", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull(),
  accountRef: text("account_ref").notNull(),
  holderKind: text("holder_kind").notNull(),
  legalEntityId: text("legal_entity_id"),
  holderPartyId: text("holder_party_id"),
  bankCode: text("bank_code").notNull(),
  accountNumberMasked: text("account_number_masked").notNull(),
  accountType: text("account_type").notNull(),
  currency: text("currency").notNull(),
  purposeNote: text("purpose_note"),
  status: text("status").notNull().default("DRAFT"),
  bankConfirmationRef: text("bank_confirmation_ref"),
  bankConfirmedOn: date("bank_confirmed_on"),
  mandateRef: text("mandate_ref"),
  openedVia: text("opened_via").notNull().default("APPLICATION"),
  evidenceRef: text("evidence_ref").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("bank_accounts_ref_uidx").on(t.tenantId, t.accountRef)]);

export const bankAccountApplications = pgTable("bank_account_applications", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull(),
  applicationRef: text("application_ref").notNull(),
  holderKind: text("holder_kind").notNull(),
  legalEntityId: text("legal_entity_id"),
  holderPartyId: text("holder_party_id"),
  bankCode: text("bank_code").notNull(),
  accountType: text("account_type").notNull(),
  status: text("status").notNull().default("DRAFT"),
  documentChecklist: jsonb("document_checklist").$type<Record<string, unknown>>().notNull().default({}),
  corporateAuthorityRef: text("corporate_authority_ref"),
  consentRef: text("consent_ref"),
  submittedOn: date("submitted_on"),
  decidedOn: date("decided_on"),
  bankConfirmationRef: text("bank_confirmation_ref"),
  registeredAccountId: text("registered_account_id"),
  evidenceRef: text("evidence_ref").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("bank_account_applications_ref_uidx").on(t.tenantId, t.applicationRef)]);

export const bankingConsents = pgTable("banking_consents", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull(),
  subjectPartyId: text("subject_party_id").notNull(),
  consentKind: text("consent_kind").notNull(),
  scopeNote: text("scope_note"),
  status: text("status").notNull().default("GRANTED"),
  grantedOn: date("granted_on").notNull(),
  withdrawnOn: date("withdrawn_on"),
  evidenceRef: text("evidence_ref").notNull(),
  recordedBy: text("recorded_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const bankSignatoryMandates = pgTable(
  "bank_signatory_mandates",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    accountId: text("account_id").notNull(),
    partyId: text("party_id").notNull(),
    mandateRole: text("mandate_role").notNull(),
    signingLimitMinor: minor("signing_limit_minor"),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    status: text("status").notNull().default("ACTIVE"),
    boardResolutionRef: text("board_resolution_ref").notNull(),
    revocationRef: text("revocation_ref"),
    evidenceRef: text("evidence_ref").notNull(),
    recordedBy: text("recorded_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("bank_signatory_mandates_account_idx").on(t.accountId)],
);

export const bankTransactions = pgTable(
  "bank_transactions",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    accountId: text("account_id").notNull(),
    bankCode: text("bank_code").notNull(),
    bankTransactionId: text("bank_transaction_id").notNull(),
    paymentReference: text("payment_reference"),
    direction: text("direction").notNull(),
    amountMinor: minor("amount_minor").notNull(),
    currency: text("currency").notNull(),
    transactionDate: date("transaction_date").notNull(),
    valueDate: date("value_date"),
    counterpartyName: text("counterparty_name"),
    narration: text("narration"),
    bankStatus: text("bank_status").notNull().default("BOOKED"),
    reconciliationStatus: text("reconciliation_status").notNull().default("UNRECONCILED"),
    sourceEvidenceRef: text("source_evidence_ref").notNull(),
    importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(),
    idempotencyKey: text("idempotency_key").notNull(),
  },
  (t) => [
    unique("bank_transactions_idem_uidx").on(t.accountId, t.idempotencyKey),
    index("bank_transactions_account_date_idx").on(t.accountId, t.transactionDate),
  ],
);

export const bankIngestBatches = pgTable(
  "bank_ingest_batches",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    accountId: text("account_id").notNull(),
    bankCode: text("bank_code").notNull(),
    sourceKind: text("source_kind").notNull(),
    cursorRef: text("cursor_ref"),
    status: text("status").notNull().default("RUNNING"),
    rowsIngested: integer("rows_ingested").notNull().default(0),
    duplicatesSkipped: integer("duplicates_skipped").notNull().default(0),
    errorNote: text("error_note"),
    replayedFromId: text("replayed_from_id"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [index("bank_ingest_batches_account_idx").on(t.accountId)],
);

export type BankConnector = typeof bankConnectors.$inferSelect;
export type BankAccount = typeof bankAccounts.$inferSelect;
export type BankAccountApplication = typeof bankAccountApplications.$inferSelect;
export type BankingConsent = typeof bankingConsents.$inferSelect;
export type BankSignatoryMandate = typeof bankSignatoryMandates.$inferSelect;
export type BankTransaction = typeof bankTransactions.$inferSelect;
export type BankIngestBatch = typeof bankIngestBatches.$inferSelect;
