/**
 * BEYU OS — HCM professional credential, competency and CPD services
 * (additive, migration 0105).
 *
 * HCM is the ONE employee master. This module extends that bounded context
 * with the regulated-professional register Health OS and the sector OSs need
 * to answer one question lawfully: "is this professional registered, current
 * and verified for what they are about to do?" It never grants clinical,
 * practising or financial authority — the issuing council grants that; BEYU
 * records the verification of the fact.
 *
 * HONESTY RULES (mirrored at the database boundary in migration 0105):
 *   * a credential can never read as verified without evidence: the service
 *     refuses VERIFIED without non-empty verification_evidence, verified_at,
 *     verified_by and verification_method, and the CHECK constraint enforces
 *     the same on every write path including SQL;
 *   * verification FAILURE is recorded (VERIFICATION_FAILED /
 *     VERIFICATION_UNAVAILABLE), never dropped, never downgraded to
 *     "pending" silence;
 *   * the register path FORCES UNVERIFIED — no client can self-verify;
 *   * NOELIA reads posture counts only. It cannot verify, cannot grade
 *     professional competence and cannot authorise practice.
 *
 * Data protection (Tanzania PDPA 2022 posture): professional registration
 * numbers are RESTRICTED/CONFIDENTIAL personal data; reads are tenant-scoped
 * (RLS) with audit on every write; posture outputs carry NO personal data —
 * counts only.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  employees,
  legalEntities,
  workforceCredentials,
  workforceCompetencies,
  workforceCpdRecords,
  WORKFORCE_CREDENTIAL_CLASSES,
  CREDENTIAL_VERIFICATION_STATUSES,
  CREDENTIAL_VERIFICATION_METHODS,
  COMPETENCY_DOMAINS,
  COMPETENCY_LEVELS,
  type CredentialVerificationStatus,
} from "@/db/schema";
import { can, type Principal } from "./authz";
import { classificationRank, isKnownClassification } from "./constants";
import { withAuditTransaction } from "./audit";
import { newId, ID_PREFIX } from "./ids";
import { tenantScopeIds } from "./tenant-scope";
import { HcmError } from "./hcm";

export const CREDENTIAL_EXPIRY_WARNING_DAYS = 90;

/* ---------------------------------------------------------------- pure core */

export type CredentialEffectiveStatus =
  | "CURRENT"
  | "EXPIRING_SOON"
  | "EXPIRED"
  | "UNVERIFIED"
  | "VERIFICATION_FAILED"
  | "VERIFICATION_UNAVAILABLE"
  | "SUPERSEDED";

function isoDay(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function requireIsoDate(value: string, label: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HcmError("INTEGRITY", `${label} must be an ISO date (YYYY-MM-DD).`);
  }
  return value;
}

/**
 * Deterministic effective status. Precedence is deliberate:
 *   SUPERSEDED (terminal) > VERIFICATION_FAILED > EXPIRED (date) >
 *   VERIFIED ? (expires within the warning window ? EXPIRING_SOON : CURRENT) >
 *   VERIFICATION_UNAVAILABLE > UNVERIFIED.
 * An expired credential never reads CURRENT; an unverified one never reads
 * VERIFIED. Date-only evaluation, no clock ambiguity: `today` is injectable.
 */
export function evaluateCredentialStatus(input: {
  verificationStatus: string;
  expiresOn: string | Date | null;
  today?: string;
}): CredentialEffectiveStatus {
  const today = input.today ?? new Date().toISOString().slice(0, 10);
  requireIsoDate(today, "today");
  if (input.verificationStatus === "SUPERSEDED") return "SUPERSEDED";
  if (input.verificationStatus === "VERIFICATION_FAILED") return "VERIFICATION_FAILED";
  const exp = isoDay(input.expiresOn);
  if (exp && exp < today) return "EXPIRED";
  if (input.verificationStatus === "VERIFIED") {
    if (exp && exp <= addDays(today, CREDENTIAL_EXPIRY_WARNING_DAYS)) return "EXPIRING_SOON";
    return "CURRENT";
  }
  if (input.verificationStatus === "VERIFICATION_UNAVAILABLE") return "VERIFICATION_UNAVAILABLE";
  return "UNVERIFIED";
}

/** True when expiresOn falls inside [today, today + days]. */
export function isExpiringWithin(expiresOn: string | Date | null, days: number, today?: string): boolean {
  const t = today ?? new Date().toISOString().slice(0, 10);
  const exp = isoDay(expiresOn);
  if (!exp) return false;
  return exp >= t && exp <= addDays(t, days);
}

export type CredentialPostureCounts = {
  total: number;
  current: number;
  expiringSoon: number;
  expired: number;
  unverified: number;
  verificationFailed: number;
  verificationUnavailable: number;
  superseded: number;
};

/** Aggregate posture for principals and NOELIA: counts only, never personal data. */
export function summarizeCredentialPosture(
  rows: ReadonlyArray<{ verificationStatus: string; expiresOn: string | Date | null }>,
  today?: string,
): CredentialPostureCounts {
  const counts: CredentialPostureCounts = {
    total: rows.length,
    current: 0,
    expiringSoon: 0,
    expired: 0,
    unverified: 0,
    verificationFailed: 0,
    verificationUnavailable: 0,
    superseded: 0,
  };
  for (const row of rows) {
    const status = evaluateCredentialStatus({ ...row, today });
    switch (status) {
      case "CURRENT": counts.current += 1; break;
      case "EXPIRING_SOON": counts.expiringSoon += 1; break;
      case "EXPIRED": counts.expired += 1; break;
      case "UNVERIFIED": counts.unverified += 1; break;
      case "VERIFICATION_FAILED": counts.verificationFailed += 1; break;
      case "VERIFICATION_UNAVAILABLE": counts.verificationUnavailable += 1; break;
      case "SUPERSEDED": counts.superseded += 1; break;
    }
  }
  return counts;
}

/** CPD standing: only VERIFIED hours satisfy a requirement — self-declared does not count. */
export function evaluateCpdStanding(
  records: ReadonlyArray<{ hours: string | number; completedOn: string | Date; verified: boolean }>,
  policy: { year: string; requiredHours: number },
): {
  year: string;
  requiredHours: number;
  totalHours: number;
  verifiedHours: number;
  unverifiedHours: number;
  metOnVerifiedHours: boolean;
  metOnTotalHours: boolean;
} {
  if (!/^\d{4}$/.test(policy.year)) throw new HcmError("INTEGRITY", "year must be YYYY.");
  if (!(policy.requiredHours > 0)) throw new HcmError("INTEGRITY", "requiredHours must be positive.");
  let total = 0;
  let verified = 0;
  for (const r of records) {
    const completed = isoDay(r.completedOn);
    if (!completed || completed.slice(0, 4) !== policy.year) continue;
    const hours = Number(r.hours);
    if (!Number.isFinite(hours) || hours <= 0) continue;
    total += hours;
    if (r.verified) verified += hours;
  }
  return {
    year: policy.year,
    requiredHours: policy.requiredHours,
    totalHours: Math.round(total * 100) / 100,
    verifiedHours: Math.round(verified * 100) / 100,
    unverifiedHours: Math.round((total - verified) * 100) / 100,
    metOnVerifiedHours: verified >= policy.requiredHours,
    metOnTotalHours: total >= policy.requiredHours,
  };
}

/** Verification lifecycle transitions. SUPERSEDED is terminal. */
const VERIFICATION_TRANSITIONS: Readonly<Record<CredentialVerificationStatus, readonly CredentialVerificationStatus[]>> = {
  UNVERIFIED: ["VERIFIED", "VERIFICATION_FAILED", "VERIFICATION_UNAVAILABLE", "SUPERSEDED"],
  VERIFIED: ["SUPERSEDED", "VERIFICATION_FAILED"],
  VERIFICATION_FAILED: ["VERIFIED", "VERIFICATION_UNAVAILABLE", "SUPERSEDED"],
  VERIFICATION_UNAVAILABLE: ["VERIFIED", "VERIFICATION_FAILED", "SUPERSEDED"],
  SUPERSEDED: [],
};

export function canTransitionVerification(from: CredentialVerificationStatus, to: CredentialVerificationStatus): boolean {
  return (VERIFICATION_TRANSITIONS[from] ?? []).includes(to);
}

export function assertVerificationTransition(from: CredentialVerificationStatus, to: CredentialVerificationStatus): void {
  if (!canTransitionVerification(from, to)) {
    throw new HcmError(
      "INVALID_LIFECYCLE_TRANSITION",
      `Credential verification may not move from ${from} to ${to}.`,
    );
  }
}

export type VerificationEvidence = {
  source: string;
  checkedOn: string;
  checkedBy: string;
  reference: string;
  outcome?: string;
};

/**
 * Evidence gate for any verification outcome. Nothing is ever recorded as
 * checked without naming the source, the date (not the future), the checker
 * and the reference. Throws HcmError('INTEGRITY') on a malformed evidence
 * object — a verification without evidence is refused, not stored.
 */
export function assertVerificationEvidence(evidence: Record<string, unknown> | null | undefined, today?: string): VerificationEvidence {
  const t = today ?? new Date().toISOString().slice(0, 10);
  if (!evidence || typeof evidence !== "object" || Array.isArray(evidence)) {
    throw new HcmError("INTEGRITY", "Verification requires a structured evidence object.");
  }
  const missing = ["source", "checkedOn", "checkedBy", "reference"].filter(
    (k) => typeof evidence[k] !== "string" || !String(evidence[k]).trim(),
  );
  if (missing.length > 0) {
    throw new HcmError("INTEGRITY", `Verification evidence is missing: ${missing.join(", ")}.`);
  }
  const checkedOn = String(evidence.checkedOn).slice(0, 10);
  requireIsoDate(checkedOn, "checkedOn");
  if (checkedOn > t) {
    throw new HcmError("INTEGRITY", "Verification evidence cannot be dated in the future.");
  }
  return {
    source: String(evidence.source).trim(),
    checkedOn,
    checkedBy: String(evidence.checkedBy).trim(),
    reference: String(evidence.reference).trim(),
    outcome: typeof evidence.outcome === "string" ? evidence.outcome : undefined,
  };
}

/* ------------------------------------------------------------- DB services */

function requireManage(principal: Principal): void {
  const decision = can(principal, "hcm:employee.manage");
  if (!decision.allowed) throw new HcmError("DENIED", decision.reason);
}

function requireRead(principal: Principal): void {
  const decision = can(principal, "hcm:employee.read");
  if (!decision.allowed) throw new HcmError("DENIED", decision.reason);
}

/** Employees the principal may address (tenant + entity scope). Never wider. */
async function scopedEmployeeIds(principal: Principal): Promise<Array<{ employeeId: string; legalEntityId: string }>> {
  const scope = await tenantScopeIds(principal);
  const conditions = [inArray(legalEntities.tenantId, scope)];
  if (principal.entityScope.length > 0) {
    conditions.push(inArray(employees.legalEntityId, principal.entityScope));
  }
  const rows = await db
    .select({ employeeId: employees.id, legalEntityId: employees.legalEntityId })
    .from(employees)
    .innerJoin(legalEntities, eq(legalEntities.id, employees.legalEntityId))
    .where(and(...conditions));
  return rows;
}

export type CredentialRecord = {
  id: string;
  tenantId: string;
  employeeId: string;
  legalEntityId: string | null;
  credentialClass: string;
  issuingAuthorityCode: string;
  issuingAuthorityName: string;
  credentialNumber: string | null;
  title: string;
  specialty: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  verificationStatus: string;
  effectiveStatus: CredentialEffectiveStatus;
  expiringSoon: boolean;
  verifiedAt: string | null;
  verifiedBy: string | null;
  verificationMethod: string | null;
  classification: string;
  createdAt: string;
};

function toRecord(row: typeof workforceCredentials.$inferSelect): CredentialRecord {
  const expiresOn = isoDay(row.expiresOn);
  return {
    id: row.id,
    tenantId: row.tenantId,
    employeeId: row.employeeId,
    legalEntityId: row.legalEntityId,
    credentialClass: row.credentialClass,
    issuingAuthorityCode: row.issuingAuthorityCode,
    issuingAuthorityName: row.issuingAuthorityName,
    credentialNumber: row.credentialNumber,
    title: row.title,
    specialty: row.specialty,
    issuedOn: isoDay(row.issuedOn),
    expiresOn,
    verificationStatus: row.verificationStatus,
    effectiveStatus: evaluateCredentialStatus({ verificationStatus: row.verificationStatus, expiresOn }),
    expiringSoon: isExpiringWithin(expiresOn, CREDENTIAL_EXPIRY_WARNING_DAYS),
    verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
    verifiedBy: row.verifiedBy,
    verificationMethod: row.verificationMethod,
    classification: row.classification,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Professional registration numbers are RESTRICTED personal data. Mirrors the
 * HCM compensation precedent: a principal without RESTRICTED clearance still
 * sees identity and currency (needed to answer "may this person practise?")
 * but never the registration number itself. Unknown clearance fails closed.
 */
function credentialNumberVisible(principal: Principal): boolean {
  return (
    isKnownClassification(principal.clearance) &&
    classificationRank(principal.clearance) >= classificationRank("RESTRICTED")
  );
}

/** List credentials in the principal's authorized scope. Personal data: RESTRICTED. */
export async function listWorkforceCredentials(
  principal: Principal,
  options: { employeeId?: string; asOf?: string } = {},
): Promise<{ records: CredentialRecord[]; source: "people.workforce_credentials"; suppressedCredentialNumbers: boolean }> {
  requireRead(principal);
  const showNumbers = credentialNumberVisible(principal);
  const today = options.asOf ? requireIsoDate(options.asOf, "asOf") : new Date().toISOString().slice(0, 10);
  const scoped = await scopedEmployeeIds(principal);
  const ids = scoped.map((s) => s.employeeId);
  if (ids.length === 0) return { records: [], source: "people.workforce_credentials", suppressedCredentialNumbers: !showNumbers };
  if (options.employeeId && !ids.includes(options.employeeId)) {
    return { records: [], source: "people.workforce_credentials", suppressedCredentialNumbers: !showNumbers };
  }
  const conditions = [inArray(workforceCredentials.employeeId, options.employeeId ? [options.employeeId] : ids)];
  const rows = await db
    .select()
    .from(workforceCredentials)
    .where(and(...conditions))
    .orderBy(workforceCredentials.employeeId, desc(workforceCredentials.createdAt));
  return {
    source: "people.workforce_credentials",
    suppressedCredentialNumbers: !showNumbers,
    records: rows.map((r) => {
      const record = {
        ...toRecord(r),
        effectiveStatus: evaluateCredentialStatus({ verificationStatus: r.verificationStatus, expiresOn: isoDay(r.expiresOn), today }),
      };
      return showNumbers ? record : { ...record, credentialNumber: null };
    }),
  };
}

/** Aggregate, personal-data-free posture for the authorized scope (and NOELIA). */
export async function credentialPosture(
  principal: Principal,
  options: { asOf?: string } = {},
): Promise<{ asOf: string; scope: "AUTHORIZED_TENANT_SCOPE"; source: "people.workforce_credentials"; counts: CredentialPostureCounts }> {
  requireRead(principal);
  const today = options.asOf ? requireIsoDate(options.asOf, "asOf") : new Date().toISOString().slice(0, 10);
  const scoped = await scopedEmployeeIds(principal);
  const ids = scoped.map((s) => s.employeeId);
  if (ids.length === 0) {
    return { asOf: today, scope: "AUTHORIZED_TENANT_SCOPE", source: "people.workforce_credentials", counts: summarizeCredentialPosture([]) };
  }
  const rows = await db
    .select({ verificationStatus: workforceCredentials.verificationStatus, expiresOn: workforceCredentials.expiresOn })
    .from(workforceCredentials)
    .where(inArray(workforceCredentials.employeeId, ids));
  return { asOf: today, scope: "AUTHORIZED_TENANT_SCOPE", source: "people.workforce_credentials", counts: summarizeCredentialPosture(rows, today) };
}

export type RegisterCredentialInput = {
  employeeId: string;
  legalEntityId?: string | null;
  credentialClass: string;
  issuingAuthorityCode: string;
  issuingAuthorityName: string;
  credentialNumber?: string | null;
  title: string;
  specialty?: string | null;
  issuedOn?: string | null;
  expiresOn?: string | null;
  notes?: string | null;
};

/**
 * Register a credential. ALWAYS lands UNVERIFIED: no client may self-verify.
 * Authority to act derives from hcm:employee.manage; the write commits with
 * its audit record in one transaction (withAuditTransaction).
 */
export async function registerWorkforceCredential(
  principal: Principal,
  input: RegisterCredentialInput,
): Promise<{ id: string; verificationStatus: "UNVERIFIED" }> {
  requireManage(principal);
  const scoped = await scopedEmployeeIds(principal);
  const match = scoped.find((s) => s.employeeId === input.employeeId);
  if (!match) throw new HcmError("NOT_FOUND", "Employee is not in the principal's authorized scope.");
  if (!(WORKFORCE_CREDENTIAL_CLASSES as readonly string[]).includes(input.credentialClass)) {
    throw new HcmError("INTEGRITY", `credentialClass must be one of ${WORKFORCE_CREDENTIAL_CLASSES.join(", ")}.`);
  }
  const authorityCode = input.issuingAuthorityCode?.trim();
  const authorityName = input.issuingAuthorityName?.trim();
  const title = input.title?.trim();
  if (!authorityCode || !authorityName || !title) {
    throw new HcmError("INTEGRITY", "issuingAuthorityCode, issuingAuthorityName and title are required.");
  }
  const issuedOn = input.issuedOn ? requireIsoDate(input.issuedOn, "issuedOn") : null;
  const expiresOn = input.expiresOn ? requireIsoDate(input.expiresOn, "expiresOn") : null;
  if (issuedOn && expiresOn && expiresOn < issuedOn) {
    throw new HcmError("INTEGRITY", "expiresOn may not precede issuedOn.");
  }
  if (input.legalEntityId) {
    const scopedEntity = scoped.find((s) => s.legalEntityId === input.legalEntityId);
    if (!scopedEntity) throw new HcmError("NOT_FOUND", "Legal entity is not in the principal's authorized scope.");
  }
  const id = newId(ID_PREFIX.workforceCredential);
  return withAuditTransaction(
    async (tx) => {
      await tx.insert(workforceCredentials).values({
        id,
        tenantId: principal.tenantId,
        employeeId: input.employeeId,
        legalEntityId: input.legalEntityId ?? null,
        credentialClass: input.credentialClass,
        issuingAuthorityCode: authorityCode,
        issuingAuthorityName: authorityName,
        credentialNumber: input.credentialNumber?.trim() || null,
        title,
        specialty: input.specialty?.trim() || null,
        issuedOn,
        expiresOn,
        verificationStatus: "UNVERIFIED",
        verificationEvidence: {},
        classification: "RESTRICTED",
        notes: input.notes ?? null,
      });
      return { id, verificationStatus: "UNVERIFIED" as const };
    },
    (result) => ({
      tenantId: principal.tenantId,
      actorUserId: principal.userId,
      actorType: "HUMAN",
      action: "hcm.credential.register",
      objectType: "WORKFORCE_CREDENTIAL",
      objectId: result.id,
      outcome: "SUCCESS",
      authority: "hcm:employee.manage",
      newValue: {
        employeeId: input.employeeId,
        credentialClass: input.credentialClass,
        issuingAuthorityCode: authorityCode,
        verificationStatus: "UNVERIFIED",
      },
    }),
  );
}

export type VerifyCredentialInput = {
  outcome: "VERIFIED" | "VERIFICATION_FAILED" | "VERIFICATION_UNAVAILABLE" | "SUPERSEDED";
  method?: "PRIMARY_SOURCE_VERIFICATION" | "REGISTRY_LOOKUP" | "EVIDENCE_REVIEW";
  evidence: Record<string, unknown>;
};

/**
 * Record a verification outcome against a credential, in the authorized scope.
 * VERIFIED requires a closed method and structured evidence (enforced here
 * and by the database CHECK). Failure is recorded, never dropped.
 *
 * The credential row is locked (SELECT … FOR UPDATE) inside the same
 * transaction that appends the audit entry, and the UPDATE is guarded by the
 * pre-lock status. A concurrent verification therefore serializes: the loser
 * re-reads the committed row under the lock, fails the closed-transition
 * assert and the guarded UPDATE matches nothing — the audit chain never
 * records two conflicting successes for one credential.
 *
 * Scope: the credential's tenant must be in the principal's resolved tenant
 * scope AND the credential's employee must be inside the principal's
 * entity-scoped employee set — identical reach to the register path. Anything
 * else reads NOT_FOUND (existence is not disclosed).
 */
export async function verifyWorkforceCredential(
  principal: Principal,
  credentialId: string,
  input: VerifyCredentialInput,
): Promise<{ id: string; verificationStatus: string }> {
  requireManage(principal);
  const evidence = assertVerificationEvidence(input.evidence);
  if (input.outcome === "VERIFIED") {
    if (!input.method || !(CREDENTIAL_VERIFICATION_METHODS as readonly string[]).includes(input.method)) {
      throw new HcmError("INTEGRITY", `VERIFIED requires a method in ${CREDENTIAL_VERIFICATION_METHODS.join(", ")}.`);
    }
  }
  const scope = await tenantScopeIds(principal);
  const scoped = await scopedEmployeeIds(principal);
  const scopedIds = new Set(scoped.map((s) => s.employeeId));
  const committed = await withAuditTransaction(
    async (tx) => {
      const [credential] = await tx
        .select()
        .from(workforceCredentials)
        .where(and(eq(workforceCredentials.id, credentialId), inArray(workforceCredentials.tenantId, scope)))
        .limit(1)
        .for("update");
      if (!credential || !scopedIds.has(credential.employeeId)) {
        throw new HcmError("NOT_FOUND", "Credential not found in the principal's authorized scope.");
      }
      const from = credential.verificationStatus as CredentialVerificationStatus;
      assertVerificationTransition(from, input.outcome);
      const [updated] = await tx
        .update(workforceCredentials)
        .set({
          verificationStatus: input.outcome,
          verifiedAt: new Date(),
          verifiedBy: principal.userId,
          verificationMethod: input.method ?? null,
          verificationEvidence: { ...evidence, outcome: input.outcome },
        })
        .where(and(eq(workforceCredentials.id, credentialId), eq(workforceCredentials.verificationStatus, from)))
        .returning({ id: workforceCredentials.id });
      if (!updated) {
        // The row moved under us despite the lock (e.g. isolation anomaly or a
        // writer outside this service). Refuse loudly rather than audit a
        // false SUCCESS against a status that is no longer true.
        throw new HcmError("INVALID_LIFECYCLE_TRANSITION", "Credential changed state concurrently; retry the verification.");
      }
      return { id: credentialId, verificationStatus: input.outcome, from };
    },
    (result) => ({
      tenantId: principal.tenantId,
      actorUserId: principal.userId,
      actorType: "HUMAN",
      action: input.outcome === "SUPERSEDED" ? "hcm.credential.supersede" : "hcm.credential.verify",
      objectType: "WORKFORCE_CREDENTIAL",
      objectId: credentialId,
      outcome: "SUCCESS",
      authority: "hcm:employee.manage",
      oldValue: { verificationStatus: result.from },
      newValue: { verificationStatus: input.outcome },
    }),
  );
  // Never hand the transition's prior state to callers/HTTP clients.
  return { id: committed.id, verificationStatus: committed.verificationStatus };
}

export type RecordCompetencyInput = {
  employeeId: string;
  competencyCode: string;
  domain: string;
  level: string;
  assessedOn: string;
  assessedBy: string;
  evidenceRef?: string | null;
  notes?: string | null;
};

/** Record a competency assessment. Reassessment is a NEW row — never an edit. */
export async function recordWorkforceCompetency(
  principal: Principal,
  input: RecordCompetencyInput,
): Promise<{ id: string }> {
  requireManage(principal);
  const scoped = await scopedEmployeeIds(principal);
  if (!scoped.some((s) => s.employeeId === input.employeeId)) {
    throw new HcmError("NOT_FOUND", "Employee is not in the principal's authorized scope.");
  }
  if (!(COMPETENCY_DOMAINS as readonly string[]).includes(input.domain)) {
    throw new HcmError("INTEGRITY", `domain must be one of ${COMPETENCY_DOMAINS.join(", ")}.`);
  }
  if (!(COMPETENCY_LEVELS as readonly string[]).includes(input.level)) {
    throw new HcmError("INTEGRITY", `level must be one of ${COMPETENCY_LEVELS.join(", ")}.`);
  }
  const assessedOn = requireIsoDate(input.assessedOn, "assessedOn");
  const today = new Date().toISOString().slice(0, 10);
  if (assessedOn > today) {
    // Same honesty posture as the CPD path: an assessment that has not
    // happened yet cannot be recorded as completed evidence.
    throw new HcmError("INTEGRITY", "assessedOn cannot be in the future.");
  }
  const assessedBy = input.assessedBy?.trim();
  if (!input.competencyCode?.trim() || !assessedBy) {
    throw new HcmError("INTEGRITY", "competencyCode and assessedBy are required.");
  }
  const id = newId(ID_PREFIX.workforceCompetency);
  return withAuditTransaction(
    async (tx) => {
      await tx.insert(workforceCompetencies).values({
        id,
        tenantId: principal.tenantId,
        employeeId: input.employeeId,
        competencyCode: input.competencyCode.trim(),
        domain: input.domain,
        level: input.level,
        assessedOn,
        assessedBy,
        evidenceRef: input.evidenceRef?.trim() || null,
        classification: "CONFIDENTIAL",
        notes: input.notes ?? null,
      });
      return { id };
    },
    (result) => ({
      tenantId: principal.tenantId,
      actorUserId: principal.userId,
      actorType: "HUMAN",
      action: "hcm.competency.record",
      objectType: "WORKFORCE_COMPETENCY",
      objectId: result.id,
      outcome: "SUCCESS",
      authority: "hcm:employee.manage",
      newValue: { employeeId: input.employeeId, competencyCode: input.competencyCode.trim(), domain: input.domain, level: input.level },
    }),
  );
}

export type RecordCpdInput = {
  employeeId: string;
  activityTitle: string;
  provider?: string | null;
  professionalBody?: string | null;
  hours: number;
  completedOn: string;
  evidenceRef?: string | null;
  /** Self-declared hours never satisfy a requirement: verified must carry evidence. */
  verified?: boolean;
  verificationEvidence?: Record<string, unknown>;
};

/** Record a CPD activity for an employee in scope. */
export async function recordCpdActivity(
  principal: Principal,
  input: RecordCpdInput,
): Promise<{ id: string; verified: boolean }> {
  requireManage(principal);
  const scoped = await scopedEmployeeIds(principal);
  if (!scoped.some((s) => s.employeeId === input.employeeId)) {
    throw new HcmError("NOT_FOUND", "Employee is not in the principal's authorized scope.");
  }
  if (!input.activityTitle?.trim()) throw new HcmError("INTEGRITY", "activityTitle is required.");
  const hours = Number(input.hours);
  if (!Number.isFinite(hours) || hours <= 0 || hours > 200) {
    throw new HcmError("INTEGRITY", "hours must be a finite number in (0, 200].");
  }
  const completedOn = requireIsoDate(input.completedOn, "completedOn");
  const today = new Date().toISOString().slice(0, 10);
  if (completedOn > today) throw new HcmError("INTEGRITY", "completedOn cannot be in the future.");
  let verified = input.verified === true;
  let evidence: Record<string, unknown> = {};
  if (verified) {
    const checked = assertVerificationEvidence(input.verificationEvidence);
    evidence = { ...checked, outcome: "VERIFIED" };
  }
  const id = newId(ID_PREFIX.workforceCpdRecord);
  return withAuditTransaction(
    async (tx) => {
      await tx.insert(workforceCpdRecords).values({
        id,
        tenantId: principal.tenantId,
        employeeId: input.employeeId,
        activityTitle: input.activityTitle.trim(),
        provider: input.provider?.trim() || null,
        professionalBody: input.professionalBody?.trim() || null,
        hours: hours.toFixed(2),
        completedOn,
        evidenceRef: input.evidenceRef?.trim() || null,
        verified,
        verificationEvidence: evidence,
        classification: "CONFIDENTIAL",
      });
      return { id, verified };
    },
    (result) => ({
      tenantId: principal.tenantId,
      actorUserId: principal.userId,
      actorType: "HUMAN",
      action: "hcm.cpd.record",
      objectType: "WORKFORCE_CPD_RECORD",
      objectId: result.id,
      outcome: "SUCCESS",
      authority: "hcm:employee.manage",
      newValue: { employeeId: input.employeeId, hours: hours.toFixed(2), completedOn, verified: result.verified },
    }),
  );
}

/** List competency assessments in scope (newest first). CONFIDENTIAL. */
export async function listWorkforceCompetencies(
  principal: Principal,
  options: { employeeId?: string } = {},
) {
  requireRead(principal);
  const scoped = await scopedEmployeeIds(principal);
  const ids = scoped.map((s) => s.employeeId);
  if (ids.length === 0) return [];
  const target = options.employeeId ? (ids.includes(options.employeeId) ? [options.employeeId] : []) : ids;
  if (target.length === 0) return [];
  const rows = await db
    .select()
    .from(workforceCompetencies)
    .where(inArray(workforceCompetencies.employeeId, target))
    .orderBy(workforceCompetencies.employeeId, desc(workforceCompetencies.assessedOn));
  return rows.map((r) => ({
    id: r.id,
    employeeId: r.employeeId,
    competencyCode: r.competencyCode,
    domain: r.domain,
    level: r.level,
    assessedOn: isoDay(r.assessedOn),
    assessedBy: r.assessedBy,
    evidenceRef: r.evidenceRef,
    classification: r.classification,
  }));
}

/** List CPD records in scope (newest first). CONFIDENTIAL. */
export async function listCpdRecords(
  principal: Principal,
  options: { employeeId?: string } = {},
) {
  requireRead(principal);
  const scoped = await scopedEmployeeIds(principal);
  const ids = scoped.map((s) => s.employeeId);
  if (ids.length === 0) return [];
  const target = options.employeeId ? (ids.includes(options.employeeId) ? [options.employeeId] : []) : ids;
  if (target.length === 0) return [];
  const rows = await db
    .select()
    .from(workforceCpdRecords)
    .where(inArray(workforceCpdRecords.employeeId, target))
    .orderBy(workforceCpdRecords.employeeId, desc(workforceCpdRecords.completedOn));
  return rows.map((r) => ({
    id: r.id,
    employeeId: r.employeeId,
    activityTitle: r.activityTitle,
    provider: r.provider,
    professionalBody: r.professionalBody,
    hours: r.hours,
    completedOn: isoDay(r.completedOn),
    evidenceRef: r.evidenceRef,
    verified: r.verified,
    classification: r.classification,
  }));
}

/** CPD standing per employee across the authorized scope (VERIFIED hours govern). */
export async function cpdStanding(
  principal: Principal,
  options: { year: string; requiredHours: number },
): Promise<Array<ReturnType<typeof evaluateCpdStanding> & { employeeId: string; employeeNo: string }>> {
  requireRead(principal);
  const scoped = await scopedEmployeeIds(principal);
  if (scoped.length === 0) return [];
  const employeeIds = scoped.map((s) => s.employeeId);
  const [peopleRows, cpdRows] = await Promise.all([
    db.select({ id: employees.id, employeeNo: employees.employeeNo }).from(employees).where(inArray(employees.id, employeeIds)),
    db.select().from(workforceCpdRecords).where(inArray(workforceCpdRecords.employeeId, employeeIds)),
  ]);
  const byEmployee = new Map<string, typeof cpdRows>();
  for (const row of cpdRows) {
    const list = byEmployee.get(row.employeeId) ?? [];
    list.push(row);
    byEmployee.set(row.employeeId, list);
  }
  return peopleRows.map((p) => ({
    employeeId: p.id,
    employeeNo: p.employeeNo,
    ...evaluateCpdStanding(byEmployee.get(p.id) ?? [], options),
  }));
}
