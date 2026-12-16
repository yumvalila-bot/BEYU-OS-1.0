/**
 * HCM — regulated-professional credentials, clinical competencies and
 * continuing professional development (additive, migration 0105).
 *
 * THE PROBLEM THIS EXTENDS. The canonical employee master (people.ts) and the
 * BIEG-FMT workforce assignments/payroll control chain (workforce.ts) cover
 * identity, employment relationships and pay. They carry NO record of the
 * credentials that make a healthcare or regulated-professional hire lawful to
 * practise in Tanzania: council registration (Medical Council of Tanganyika,
 * Tanzania Nursing and Midwifery Council, Pharmacy Council of Tanzania,
 * Health Laboratory Practitioners Council, Medical Radiology and Imaging
 * Practitioners Council, Environmental Health Practitioners Registration
 * Council, Traditional and Alternative Health Practitioners Council), licences,
 * specialty certificates, assessed clinical competencies and CPD hours.
 *
 * WHAT THIS IS. The ONE credential register for every BEYU professional, sized
 * for the healthcare case first: tenant-scoped, employee-scoped, classification
 * RESTRICTED/CONFIDENTIAL, governed like the rest of HCM (write path is the
 * guarded API + hcm:employee.manage; audit trail via withAuditTransaction).
 * Sector OSs and Health OS consume the HCM API; they never hold an
 * independent credential store.
 *
 * HONESTY RULES (database-enforced, same pattern as the standards framework):
 *   * verification_status = 'VERIFIED' is impossible without verified_at,
 *     verified_by, verification_method and NON-EMPTY verification_evidence.
 *     An unverified note, a verbal claim or an empty evidence object can never
 *     present as verified — enforced by CHECK constraint, not convention.
 *   * verification evidence is retained, never overwritten silently: the
 *     verify path records exactly what was checked, by whom, when and on what
 *     basis; failures are recorded as VERIFICATION_FAILED, never dropped.
 *   * CPD rows with verified = true require non-empty verification evidence.
 *   * No table here authorises clinical practice by itself. Authority to
 *     practise derives from the issuing council; BEYU records the verification
 *     of that fact. BEYU OS and NOELIA never grant clinical authority.
 *
 * Row classification: RESTRICTED default (professional registration numbers
 * are personal data). CPD and competency rows sit at CONFIDENTIAL by default.
 * Personal data protection follows the PDPA 2022 posture: minimum necessary
 * fields, tenant isolation (RLS), no cross-tenant reads, audit on every write.
 */
import {
  boolean,
  date,
  index,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { classificationEnum } from "./enums";
import { legalEntities, tenants } from "./core";
import { employees } from "./people";

/** Credential classes (closed vocabulary). */
export const WORKFORCE_CREDENTIAL_CLASSES = [
  "PROFESSIONAL_REGISTRATION",
  "LICENSURE",
  "CERTIFICATION",
  "QUALIFICATION",
] as const;
export type WorkforceCredentialClass = (typeof WORKFORCE_CREDENTIAL_CLASSES)[number];

/** Verification lifecycle (closed vocabulary). */
export const CREDENTIAL_VERIFICATION_STATUSES = [
  "UNVERIFIED",
  "VERIFIED",
  "VERIFICATION_FAILED",
  "VERIFICATION_UNAVAILABLE",
  "SUPERSEDED",
] as const;
export type CredentialVerificationStatus = (typeof CREDENTIAL_VERIFICATION_STATUSES)[number];

/** How verification was performed (closed vocabulary). */
export const CREDENTIAL_VERIFICATION_METHODS = [
  "PRIMARY_SOURCE_VERIFICATION",
  "REGISTRY_LOOKUP",
  "EVIDENCE_REVIEW",
] as const;
export type CredentialVerificationMethod = (typeof CREDENTIAL_VERIFICATION_METHODS)[number];

/** Competency domains (closed vocabulary). */
export const COMPETENCY_DOMAINS = [
  "CLINICAL",
  "PROCEDURAL",
  "TECHNICAL",
  "BEHAVIOURAL",
  "RESEARCH",
  "QUALITY",
] as const;
export type CompetencyDomain = (typeof COMPETENCY_DOMAINS)[number];

/** Competency levels (closed vocabulary, lowest to highest). */
export const COMPETENCY_LEVELS = [
  "AWARENESS",
  "FOUNDATION",
  "PRACTITIONER",
  "ADVANCED",
  "EXPERT",
] as const;
export type CompetencyLevel = (typeof COMPETENCY_LEVELS)[number];

/** Professional registration / licence / certificate / qualification register. */
export const workforceCredentials = pgTable(
  "workforce_credentials",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id),
    legalEntityId: text("legal_entity_id").references(() => legalEntities.id),
    credentialClass: text("credential_class").notNull(),
    /** Federation-data authority code where one exists (e.g. MCT, TNMC, PHARMACY_COUNCIL). */
    issuingAuthorityCode: text("issuing_authority_code").notNull(),
    issuingAuthorityName: text("issuing_authority_name").notNull(),
    credentialNumber: text("credential_number"),
    title: text("title").notNull(),
    specialty: text("specialty"),
    issuedOn: date("issued_on"),
    expiresOn: date("expires_on"),
    verificationStatus: text("verification_status").notNull().default("UNVERIFIED"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    verifiedBy: text("verified_by"),
    verificationMethod: text("verification_method"),
    verificationEvidence: jsonb("verification_evidence").$type<Record<string, unknown>>().notNull().default({}),
    classification: classificationEnum("classification").notNull().default("RESTRICTED"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("workforce_credentials_employee_idx").on(t.employeeId),
    index("workforce_credentials_tenant_status_idx").on(t.tenantId, t.verificationStatus),
  ],
);

/** Assessed competency register — reassessments are new rows, never edits. */
export const workforceCompetencies = pgTable(
  "workforce_competencies",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id),
    competencyCode: text("competency_code").notNull(),
    domain: text("domain").notNull(),
    level: text("level").notNull(),
    assessedOn: date("assessed_on").notNull(),
    assessedBy: text("assessed_by").notNull(),
    evidenceRef: text("evidence_ref"),
    classification: classificationEnum("classification").notNull().default("CONFIDENTIAL"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("workforce_competencies_employee_idx").on(t.employeeId),
    index("workforce_competencies_tenant_idx").on(t.tenantId),
  ],
);

/** CPD learning records — verified CPD requires non-empty evidence. */
export const workforceCpdRecords = pgTable(
  "workforce_cpd_records",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id),
    activityTitle: text("activity_title").notNull(),
    provider: text("provider"),
    professionalBody: text("professional_body"),
    hours: numeric("hours", { precision: 6, scale: 2 }).notNull(),
    completedOn: date("completed_on").notNull(),
    evidenceRef: text("evidence_ref"),
    verified: boolean("verified").notNull().default(false),
    verificationEvidence: jsonb("verification_evidence").$type<Record<string, unknown>>().notNull().default({}),
    classification: classificationEnum("classification").notNull().default("CONFIDENTIAL"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("workforce_cpd_records_employee_idx").on(t.employeeId),
    index("workforce_cpd_records_tenant_date_idx").on(t.tenantId, t.completedOn),
  ],
);
