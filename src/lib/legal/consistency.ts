/**
 * BEYU OS — Legal-to-code consistency register (X10THINK).
 *
 * One link row binds one legal instrument (at a specific version) to one
 * deployed smart contract's behaviour: clauses → functions, parameters,
 * expected events, exceptions, manual-intervention points, legal limitations,
 * security assumptions, unimplemented provisions. The status is a HUMAN
 * verification claim, never an automated legal conclusion.
 *
 * Amendment rule (mandate): when a linked legal document reaches AMENDED, every
 * link to it moves to AMENDMENT_PENDING until a human re-verifies — the
 * registry transition service calls `markLinksAmendmentPending`.
 */
import { and, desc, eq, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { legalDocumentRegistry, smartContractLegalLinks } from "@/db/schema";
import { can, type Principal } from "@/lib/authz";
import { ID_PREFIX, newId } from "@/lib/ids";
import { LegalRegistryError, type MutationContext } from "./errors";

export type ConsistencyStatus = "NOT_VERIFIED" | "CONSISTENT" | "REVIEW_REQUIRED" | "AMENDMENT_PENDING" | "INCONSISTENT";

const STATUSES: readonly ConsistencyStatus[] = ["NOT_VERIFIED", "CONSISTENT", "REVIEW_REQUIRED", "AMENDMENT_PENDING", "INCONSISTENT"];

function authorize(principal: Principal, permission: "contracts:read" | "contracts:manage"): void {
  const decision = can(principal, permission, { tenantId: principal.tenantId });
  if (!decision.allowed) {
    throw new LegalRegistryError("FORBIDDEN", decision.reason);
  }
}

function requireStr(value: unknown, field: string, max = 500): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.trim().length > max) {
    throw new LegalRegistryError("VALIDATION_FAILED", `${field} is required (1–${max} chars).`, { field });
  }
  return value.trim();
}

function strArray(value: unknown, field: string, max = 200): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string" || !v.trim())) {
    throw new LegalRegistryError("VALIDATION_FAILED", `${field} must be an array of non-empty strings.`, { field });
  }
  if (value.length > max) throw new LegalRegistryError("VALIDATION_FAILED", `${field} exceeds ${max} entries.`, { field });
  return (value as string[]).map((v) => v.trim());
}

export interface CreateConsistencyLinkInput {
  smartContractId: string;
  legalDocumentId: string;
  agreementVersion: string;
  clauseRefs?: string[];
  executableFunctions?: string[];
  parameterBindings?: Array<{ clause: string; function: string; parameter: string }>;
  expectedEventsOutcomes?: string[];
  exceptions?: string[];
  manualIntervention?: string[];
  legalLimitations?: string[];
  securityAssumptions?: string[];
  unimplementedProvisions?: string[];
}

export async function createConsistencyLink(
  principal: Principal,
  input: CreateConsistencyLinkInput,
  _ctx: MutationContext,
): Promise<{ id: string }> {
  authorize(principal, "contracts:manage");
  const agreementVersion = requireStr(input.agreementVersion, "agreementVersion", 40);

  const doc = await db
    .select({ id: legalDocumentRegistry.id, tenantId: legalDocumentRegistry.tenantId })
    .from(legalDocumentRegistry)
    .where(and(eq(legalDocumentRegistry.id, input.legalDocumentId), eq(legalDocumentRegistry.tenantId, principal.tenantId)))
    .limit(1);
  if (doc.length === 0) {
    throw new LegalRegistryError("NOT_FOUND", "Legal document not found in this tenant.", { legalDocumentId: input.legalDocumentId });
  }

  const id = newId(ID_PREFIX.legalConsistencyLink);
  try {
    await db.insert(smartContractLegalLinks).values({
      id,
      tenantId: principal.tenantId,
      smartContractId: requireStr(input.smartContractId, "smartContractId", 100),
      legalDocumentId: input.legalDocumentId,
      agreementVersion,
      clauseRefs: strArray(input.clauseRefs, "clauseRefs"),
      executableFunctions: strArray(input.executableFunctions, "executableFunctions"),
      parameterBindings: Array.isArray(input.parameterBindings) ? (input.parameterBindings as never) : [],
      expectedEventsOutcomes: strArray(input.expectedEventsOutcomes, "expectedEventsOutcomes"),
      exceptions: strArray(input.exceptions, "exceptions"),
      manualIntervention: strArray(input.manualIntervention, "manualIntervention"),
      legalLimitations: strArray(input.legalLimitations, "legalLimitations"),
      securityAssumptions: strArray(input.securityAssumptions, "securityAssumptions"),
      unimplementedProvisions: strArray(input.unimplementedProvisions, "unimplementedProvisions"),
      consistencyStatus: "NOT_VERIFIED",
      reviewedBy: principal.userId,
      reviewNotes: "Link created; verification pending human review.",
    });
  } catch (err) {
    // Drizzle wraps the driver error; walk the cause chain for the unique
    // violation (SQLSTATE 23505) on our link index.
    let seen: unknown = err;
    for (let depth = 0; depth < 5 && seen; depth++) {
      const message = seen instanceof Error ? seen.message : String(seen);
      const code = (seen as { code?: string } | null)?.code;
      if (code === "23505" || message.includes("smart_contract_legal_links_uidx")) {
        throw new LegalRegistryError("CONFLICT", "This contract/version/document link already exists.", {
          smartContractId: input.smartContractId,
          legalDocumentId: input.legalDocumentId,
          agreementVersion,
        });
      }
      seen = (seen as { cause?: unknown } | null)?.cause;
    }
    throw err;
  }
  return { id };
}

/**
 * Amendment rule: every link to the amended document becomes AMENDMENT_PENDING.
 * Called from the registry transition service AFTER the AMENDED transition has
 * passed all gates. Returns the number of links flagged.
 */
export async function markLinksAmendmentPending(tenantId: string, legalDocumentId: string): Promise<number> {
  const updated = await db
    .update(smartContractLegalLinks)
    .set({ consistencyStatus: "AMENDMENT_PENDING", updatedAt: new Date() })
    .where(
      and(
        eq(smartContractLegalLinks.tenantId, tenantId),
        eq(smartContractLegalLinks.legalDocumentId, legalDocumentId),
      ),
    )
    .returning({ id: smartContractLegalLinks.id });
  return updated.length;
}

export interface ConsistencyReviewInput {
  linkId: string;
  status: "CONSISTENT" | "INCONSISTENT" | "REVIEW_REQUIRED" | "NOT_VERIFIED";
  reviewNotes?: string | null;
  initiatedBy?: "HUMAN" | "MACHINE";
  machineInitiated?: boolean;
}

/**
 * A human records a verification outcome. CONSISTENT/INCONSISTENT are claims
 * about reality — machine-initiated reviews are refused (AI may propose
 * findings; it may not verify).
 */
export async function recordConsistencyReview(
  principal: Principal,
  input: ConsistencyReviewInput,
  _ctx: MutationContext,
): Promise<{ id: string; status: ConsistencyStatus }> {
  authorize(principal, "contracts:manage");
  if (!STATUSES.includes(input.status)) {
    throw new LegalRegistryError("VALIDATION_FAILED", `Unknown consistency status ${input.status}.`, { status: input.status });
  }
  const machineInitiated = input.machineInitiated === true || input.initiatedBy === "MACHINE";
  if (machineInitiated && (input.status === "CONSISTENT" || input.status === "INCONSISTENT")) {
    throw new LegalRegistryError(
      "MACHINE_INITIATED_REFUSED",
      "Consistency verdicts are human determinations; machine-initiated reviews are refused.",
    );
  }
  const rows = await db
    .select({ id: smartContractLegalLinks.id })
    .from(smartContractLegalLinks)
    .where(and(eq(smartContractLegalLinks.id, input.linkId), eq(smartContractLegalLinks.tenantId, principal.tenantId)))
    .limit(1);
  if (rows.length === 0) {
    throw new LegalRegistryError("NOT_FOUND", "Consistency link not found in this tenant.", { linkId: input.linkId });
  }
  await db
    .update(smartContractLegalLinks)
    .set({
      consistencyStatus: input.status as ConsistencyStatus,
      lastReviewedAt: new Date(),
      reviewedBy: principal.userId,
      reviewNotes: input.reviewNotes ?? null,
      updatedAt: new Date(),
    })
    .where(eq(smartContractLegalLinks.id, input.linkId));
  return { id: input.linkId, status: input.status as ConsistencyStatus };
}

export async function readConsistencyLinks(
  principal: Principal,
  filters: { legalDocumentId?: string | null; smartContractId?: string | null; status?: string | null } = {},
) {
  authorize(principal, "contracts:read");
  const conds: SQL[] = [eq(smartContractLegalLinks.tenantId, principal.tenantId)];
  if (filters.legalDocumentId) conds.push(eq(smartContractLegalLinks.legalDocumentId, filters.legalDocumentId));
  if (filters.smartContractId) conds.push(eq(smartContractLegalLinks.smartContractId, filters.smartContractId));
  if (filters.status) conds.push(eq(smartContractLegalLinks.consistencyStatus, filters.status as ConsistencyStatus));
  const items = await db
    .select()
    .from(smartContractLegalLinks)
    .where(and(...conds))
    .orderBy(desc(smartContractLegalLinks.updatedAt))
    .limit(200);
  return { items };
}
