/**
 * BIEG-FMT HCM workforce and payroll-control foundation (additive,
 * migration 0092).
 *
 * One person — one canonical Global Employee ID (employees.id; the legacy
 * employees.party_id uniqueness keeps one employee master row per person) —
 * may hold MANY concurrent `workforce_assignments`: primary employment,
 * secondment, transfer, contracting, temporary engagement, directorship or
 * officership, each entity-scoped, effective-dated and independently
 * terminable. At most one ACTIVE PRIMARY_EMPLOYMENT per person (partial
 * unique index). Multi-employment is modelled as assignments; relaxing the
 * legacy party uniqueness would be a governed contraction, recorded as a
 * future decision, not done silently here.
 *
 * `payroll_runs` implements the mandated control chain
 * HCM -> Payroll -> Statutory Deductions -> Tax Reconciliation -> Finance OS ->
 * General Ledger as a DB-enforced state machine with MANDATORY actor
 * separation (preparer, independent reviewer, HR authorizer, finance
 * authorizer, payment authorizer are distinct principals) and evidence
 * retention: GL_POSTED requires a referenced Finance OS journal; REVERSED
 * requires a reversal reference. `payroll_run_lines` carries the statutory
 * deduction breakdown linked to reproducible `tax_determinations` (0091).
 *
 * Sensitive payroll data is RESTRICTED-classified and sits behind canonical
 * tenant RLS; least-privilege payroll:* permissions are enforced by the
 * runtime authorization layer.
 */
import { sql } from "drizzle-orm";
import {
  date,
  index,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { legalEntities, tenants } from "./core";
import { employees } from "./people";
import { taxDeterminations } from "./tax-knowledge";

/** Workforce relationship types (closed vocabulary). */
export const ASSIGNMENT_TYPES = [
  "PRIMARY_EMPLOYMENT",
  "SECONDMENT",
  "TRANSFER",
  "CONTRACTOR",
  "TEMPORARY",
  "DIRECTORSHIP",
  "OFFICERSHIP",
] as const;
export type AssignmentType = (typeof ASSIGNMENT_TYPES)[number];

/** Payroll run control states (closed state machine). */
export const PAYROLL_RUN_STATES = [
  "PREPARATION",
  "PREPARED",
  "REVIEWED",
  "HR_AUTHORIZED",
  "FINANCE_AUTHORIZED",
  "PAID",
  "REMITTED",
  "GL_POSTED",
  "REVERSED",
] as const;
export type PayrollRunState = (typeof PAYROLL_RUN_STATES)[number];

/** Employee-to-entity assignments (multi-relationship, effective-dated). */
export const workforceAssignments = pgTable(
  "workforce_assignments",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id),
    legalEntityId: text("legal_entity_id")
      .notNull()
      .references(() => legalEntities.id),
    assignmentType: text("assignment_type").notNull(),
    positionId: text("position_id"),
    countryCode: text("country_code").notNull(),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on"),
    status: text("status").notNull().default("ACTIVE"),
    secondmentSourceEntityId: text("secondment_source_entity_id"),
    contractRef: text("contract_ref"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("workforce_assignments_primary_uidx")
      .on(t.employeeId)
      .where(sql`"assignment_type" = 'PRIMARY_EMPLOYMENT' AND "status" = 'ACTIVE'`),
    index("workforce_assignments_entity_idx").on(t.tenantId, t.legalEntityId),
  ],
);

/** Payroll runs — control state machine with mandatory actor separation. */
export const payrollRuns = pgTable(
  "payroll_runs",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    legalEntityId: text("legal_entity_id")
      .notNull()
      .references(() => legalEntities.id),
    periodCode: text("period_code").notNull(),
    currency: text("currency").notNull(),
    grossTotal: numeric("gross_total", { precision: 18, scale: 2 })
      .notNull()
      .default("0"),
    deductionTotal: numeric("deduction_total", { precision: 18, scale: 2 })
      .notNull()
      .default("0"),
    netTotal: numeric("net_total", { precision: 18, scale: 2 })
      .notNull()
      .default("0"),
    status: text("status").notNull().default("PREPARATION"),
    preparedBy: text("prepared_by").notNull(),
    preparedAt: timestamp("prepared_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    reviewedBy: text("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    hrAuthorizedBy: text("hr_authorized_by"),
    hrAuthorizedAt: timestamp("hr_authorized_at", { withTimezone: true }),
    financeAuthorizedBy: text("finance_authorized_by"),
    financeAuthorizedAt: timestamp("finance_authorized_at", { withTimezone: true }),
    paidBy: text("paid_by"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    remittedAt: timestamp("remitted_at", { withTimezone: true }),
    glJournalId: text("gl_journal_id"),
    glPostedAt: timestamp("gl_posted_at", { withTimezone: true }),
    reconciliationRef: text("reconciliation_ref"),
    reversalRef: text("reversal_ref"),
    reversedAt: timestamp("reversed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("payroll_runs_entity_period_uidx").on(
      t.tenantId,
      t.legalEntityId,
      t.periodCode,
    ),
    index("payroll_runs_status_idx").on(t.status),
  ],
);

/** Per-employee payroll lines with statutory deduction determinations. */
export const payrollRunLines = pgTable(
  "payroll_run_lines",
  {
    id: text("id").primaryKey(),
    payrollRunId: text("payroll_run_id")
      .notNull()
      .references(() => payrollRuns.id),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id),
    assignmentId: text("assignment_id").references(() => workforceAssignments.id),
    gross: numeric("gross", { precision: 18, scale: 2 }).notNull(),
    deductions: jsonb("deductions")
      .$type<Record<string, string>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    deductionTotal: numeric("deduction_total", { precision: 18, scale: 2 }).notNull(),
    net: numeric("net", { precision: 18, scale: 2 }).notNull(),
    taxDeterminationId: text("tax_determination_id").references(
      () => taxDeterminations.id,
    ),
    reviewStatus: text("review_status").notNull().default("PENDING"),
    reviewNote: text("review_note"),
  },
  (t) => [
    index("payroll_run_lines_run_idx").on(t.payrollRunId),
    index("payroll_run_lines_employee_idx").on(t.employeeId),
  ],
);
