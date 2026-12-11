/**
 * BEYU OS — Enterprise legal-document registry service (X10THINK).
 *
 * The governed write/read layer over `legal_document_registry` +
 * `legal_document_transitions`. Structure is decided by the pure engine in
 * `./lifecycle.ts`; authorization by `authz.can` (RBAC/ABAC, deny by default);
 * concurrency by optimistic state guards. Every accepted transition persists an
 * evidence row (actor, roles, authority ref, reason, evidence refs) and, when
 * the row carries a canonical `documentId`, mirrors the §22 state onto
 * `legal_document_lifecycle` — that is how the pre-existing table stops being
 * EXISTS_BUT_NOT_INTEGRATED.
 *
 * What this service never does: assert legal effect (states are workflow
 * positions), fabricate dates (only caller-supplied dates are stored), decide
 * authority (it demands `contracts:authority` for consequential moves and
 * refuses machine-initiated ones), or touch Finance OS / CAP_POSTING.
 */
import { and, asc, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  legalDocumentLifecycle,
  legalDocumentRegistry,
  legalDocumentTransitions,
} from "@/db/schema";
import { can, type Principal } from "@/lib/authz";
import { ID_PREFIX, newId } from "@/lib/ids";
import {
  LEGAL_CATEGORIES,
  LEGAL_DOCUMENT_TYPES,
  LegalLifecycleError,
  REGISTRY_ENTITY_CODES,
  SUB_JURISDICTIONS,
  evaluateLegalLifecycleTransition,
  mapToSection22State,
  type LegalCategory,
  type LegalDocumentType,
  type LegalLifecycleState,
} from "./lifecycle";
import { markLinksAmendmentPending } from "./consistency";
import { LegalRegistryError, type MutationContext } from "./errors";

export type { LegalLifecycleState };
export { LegalRegistryError };
export type { MutationContext };

/** SCOPE → RBAC → ABAC. DENY is final at every step. */
function authorizeRead(principal: Principal, permission: "documents:registry.read", classification: string): void {
  const decision = can(principal, permission, {
    classification: classification as never,
    tenantId: principal.tenantId,
  });
  if (!decision.allowed) {
    throw new LegalRegistryError("FORBIDDEN", decision.reason);
  }
}

function authorizeManage(principal: Principal, permission: "documents:registry.manage" | "contracts:authority", classification: string): void {
  const decision = can(principal, permission, {
    classification: classification as never,
    tenantId: principal.tenantId,
  });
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

function optionalStr(value: unknown, field: string, max = 500): string | null {
  if (value === undefined || value === null || value === "") return null;
  return requireStr(value, field, max);
}

function optionalIsoDate(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new LegalRegistryError("VALIDATION_FAILED", `${field} must be YYYY-MM-DD.`, { field });
  }
  return value;
}

function strArray(value: unknown, field: string, max = 100): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string" || v.trim().length === 0 || v.length > 300)) {
    throw new LegalRegistryError("VALIDATION_FAILED", `${field} must be an array of non-empty strings.`, { field });
  }
  if (value.length > max) {
    throw new LegalRegistryError("VALIDATION_FAILED", `${field} exceeds ${max} entries.`, { field });
  }
  return (value as string[]).map((v) => v.trim());
}

/* ------------------------------------------------------------------ */
/* Registration                                                        */
/* ------------------------------------------------------------------ */

export interface RegisterLegalDocumentInput {
  title: string;
  documentType: string;
  category?: string;
  entityCode: string;
  parentEntityCode?: string | null;
  country?: string | null;
  jurisdictionCode?: string | null;
  subJurisdiction?: string | null;
  governingLaw?: string | null;
  regulatoryAuthority?: string | null;
  responsibleDepartment?: string | null;
  responsibleOfficerRole?: string | null;
  ownerRef?: string | null;
  counterparties?: string[];
  classification?: string;
  version?: string;
  inventoryId?: string | null;
  source?: string;
  frameworkDisposition?: string | null;
  frameworkNote?: string | null;
  approvalAuthority?: string | null;
  legalReviewAuthority?: string | null;
  documentId?: string | null;
  createdDate?: string | null;
  effectiveDate?: string | null;
  expiryDate?: string | null;
  renewalDueDate?: string | null;
  reviewDueDate?: string | null;
  retentionPolicyCode?: string | null;
  retentionPeriodMonths?: number | null;
  relatedDocuments?: string[];
  relatedContracts?: string[];
  relatedResolutions?: string[];
  relatedApprovals?: string[];
  relatedOpinions?: string[];
  relatedObligations?: string[];
  relatedSmartContracts?: string[];
  initialNoteState?: LegalLifecycleState;
}

function validateRegistration(input: RegisterLegalDocumentInput): void {
  requireStr(input.title, "title", 300);
  if (!LEGAL_DOCUMENT_TYPES.includes(input.documentType as LegalDocumentType)) {
    throw new LegalRegistryError("VALIDATION_FAILED", `Unknown document type ${input.documentType}.`, {
      documentType: input.documentType,
    });
  }
  if (input.category !== undefined && !LEGAL_CATEGORIES.includes(input.category as LegalCategory)) {
    throw new LegalRegistryError("VALIDATION_FAILED", `Unknown category ${input.category}.`, { category: input.category });
  }
  if (!REGISTRY_ENTITY_CODES.includes(input.entityCode as never)) {
    throw new LegalRegistryError("VALIDATION_FAILED", `Unknown entity code ${input.entityCode}.`, { entityCode: input.entityCode });
  }
  if (input.parentEntityCode && !REGISTRY_ENTITY_CODES.includes(input.parentEntityCode as never)) {
    throw new LegalRegistryError("VALIDATION_FAILED", `Unknown parent entity code ${input.parentEntityCode}.`, {
      parentEntityCode: input.parentEntityCode,
    });
  }
  if (input.subJurisdiction && !SUB_JURISDICTIONS.includes(input.subJurisdiction as never)) {
    throw new LegalRegistryError("VALIDATION_FAILED", `Unknown sub-jurisdiction ${input.subJurisdiction}.`, {
      subJurisdiction: input.subJurisdiction,
    });
  }
  if (input.initialNoteState && !evaluateLegalLifecycleTransition(input.documentType, "IDENTIFIED", input.initialNoteState).allowed) {
    throw new LegalRegistryError("VALIDATION_FAILED", `Initial state ${input.initialNoteState} is not reachable from IDENTIFIED.`, {
      initialNoteState: input.initialNoteState,
    });
  }
}

/**
 * Register a governed legal document. Starts every row at IDENTIFIED (or a
 * state reachable from it) — approval/execution claims require a subsequent
 * transition with evidence, never a registration shortcut.
 */
export async function registerLegalDocument(
  principal: Principal,
  input: RegisterLegalDocumentInput,
  _ctx: MutationContext,
): Promise<{ id: string; registryCode: string }> {
  authorizeManage(principal, "documents:registry.manage", input.classification ?? "CONFIDENTIAL");
  validateRegistration(input);

  const inventoryId = optionalStr(input.inventoryId, "inventoryId", 20);
  if (inventoryId) {
    const existing = await db
      .select({ id: legalDocumentRegistry.id })
      .from(legalDocumentRegistry)
      .where(and(eq(legalDocumentRegistry.tenantId, principal.tenantId), eq(legalDocumentRegistry.inventoryId, inventoryId)))
      .limit(1);
    if (existing.length > 0) {
      throw new LegalRegistryError("DUPLICATE_INVENTORY_ID", `Inventory id ${inventoryId} is already registered.`, {
        inventoryId,
        existingId: existing[0].id,
      });
    }
  }

  const registryCode = inventoryId
    ? `BEYU-LGL-${inventoryId}`
    : `BEYU-LGL-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  const id = newId(ID_PREFIX.legalRegistry);
  const initialState: LegalLifecycleState = input.initialNoteState ?? "IDENTIFIED";

  await db.insert(legalDocumentRegistry).values({
    id,
    tenantId: principal.tenantId,
    registryCode,
    inventoryId,
    source: input.source ?? "NATIVE",
    title: requireStr(input.title, "title", 300),
    documentType: input.documentType,
    category: (input.category ?? "SUPPORTING") as LegalCategory,
    entityCode: input.entityCode,
    parentEntityCode: optionalStr(input.parentEntityCode, "parentEntityCode", 60),
    country: optionalStr(input.country, "country", 2) ?? "TZ",
    jurisdictionCode: optionalStr(input.jurisdictionCode, "jurisdictionCode", 8) ?? "TZA",
    subJurisdiction: optionalStr(input.subJurisdiction, "subJurisdiction", 20),
    governingLaw: optionalStr(input.governingLaw, "governingLaw", 200),
    regulatoryAuthority: optionalStr(input.regulatoryAuthority, "regulatoryAuthority", 200),
    responsibleDepartment: optionalStr(input.responsibleDepartment, "responsibleDepartment", 100),
    responsibleOfficerRole: optionalStr(input.responsibleOfficerRole, "responsibleOfficerRole", 60),
    ownerRef: optionalStr(input.ownerRef, "ownerRef", 100),
    counterparties: strArray(input.counterparties, "counterparties"),
    classification: (input.classification ?? "CONFIDENTIAL") as never,
    version: optionalStr(input.version, "version", 20) ?? "1.0.0",
    frameworkDisposition: optionalStr(input.frameworkDisposition, "frameworkDisposition", 40),
    frameworkNote: optionalStr(input.frameworkNote, "frameworkNote", 4000),
    approvalAuthority: optionalStr(input.approvalAuthority, "approvalAuthority", 300),
    legalReviewAuthority: optionalStr(input.legalReviewAuthority, "legalReviewAuthority", 300),
    documentId: optionalStr(input.documentId, "documentId", 100),
    createdDate: optionalIsoDate(input.createdDate, "createdDate"),
    effectiveDate: optionalIsoDate(input.effectiveDate, "effectiveDate"),
    expiryDate: optionalIsoDate(input.expiryDate, "expiryDate"),
    renewalDueDate: optionalIsoDate(input.renewalDueDate, "renewalDueDate"),
    reviewDueDate: optionalIsoDate(input.reviewDueDate, "reviewDueDate"),
    retentionPolicyCode: optionalStr(input.retentionPolicyCode, "retentionPolicyCode", 60),
    retentionPeriodMonths:
      input.retentionPeriodMonths === undefined || input.retentionPeriodMonths === null
        ? null
        : Math.trunc(Number(input.retentionPeriodMonths)),
    relatedDocuments: strArray(input.relatedDocuments, "relatedDocuments"),
    relatedContracts: strArray(input.relatedContracts, "relatedContracts"),
    relatedResolutions: strArray(input.relatedResolutions, "relatedResolutions"),
    relatedApprovals: strArray(input.relatedApprovals, "relatedApprovals"),
    relatedOpinions: strArray(input.relatedOpinions, "relatedOpinions"),
    relatedObligations: strArray(input.relatedObligations, "relatedObligations"),
    relatedSmartContracts: strArray(input.relatedSmartContracts, "relatedSmartContracts"),
    lifecycleState: initialState,
    registeredBy: principal.userId,
  });

  return { id, registryCode };
}

/* ------------------------------------------------------------------ */
/* Transitions                                                         */
/* ------------------------------------------------------------------ */

export interface TransitionLegalDocumentInput {
  registryId: string;
  to: LegalLifecycleState;
  reason: string;
  evidenceRefs?: string[];
  authorityRef?: string | null;
  actionCode?: string | null;
  /** Must be true only for human-initiated moves; consequential states refuse machine proposals. */
  initiatedBy?: "HUMAN" | "MACHINE";
  machineInitiated?: boolean;
  correlationId?: string | null;
}

/**
 * Move a registered document along the lifecycle. The evidence row is written
 * only after every gate passes; a refused transition writes nothing here (the
 * guarded audit layer records the refusal separately).
 */
export async function transitionLegalDocument(
  principal: Principal,
  input: TransitionLegalDocumentInput,
  _ctx: MutationContext,
): Promise<{ transitionId: string; from: LegalLifecycleState; to: LegalLifecycleState; mirroredSection22: boolean }> {
  const reason = requireStr(input.reason, "reason", 2000);
  if (reason.length < 5) {
    throw new LegalRegistryError("REASON_REQUIRED", "A transition reason of at least 5 characters is required.");
  }
  const evidenceRefs = strArray(input.evidenceRefs, "evidenceRefs", 50);

  const rows = await db
    .select()
    .from(legalDocumentRegistry)
    .where(and(eq(legalDocumentRegistry.id, input.registryId), eq(legalDocumentRegistry.tenantId, principal.tenantId)))
    .limit(1);
  const row = rows[0];
  if (!row) {
    throw new LegalRegistryError("NOT_FOUND", "Legal document not found in this tenant.", { registryId: input.registryId });
  }

  authorizeManage(principal, "documents:registry.manage", row.classification);

  const from = row.lifecycleState as LegalLifecycleState;
  const to = input.to;

  let verdict;
  try {
    verdict = evaluateLegalLifecycleTransition(row.documentType, from, to);
  } catch (err) {
    if (err instanceof LegalLifecycleError) {
      throw new LegalRegistryError("INVALID_TRANSITION", err.message, { code: err.code, ...err.detail });
    }
    throw err;
  }
  if (!verdict.allowed) {
    throw new LegalRegistryError(
      verdict.reason.startsWith("STATE_NOT_APPLICABLE") ? "INVALID_TRANSITION" : "INVALID_TRANSITION",
      `Transition ${from} → ${to} refused: ${verdict.reason}`,
      { from, to, reason: verdict.reason, documentType: row.documentType },
    );
  }
  if (verdict.requiresEvidence && evidenceRefs.length === 0) {
    throw new LegalRegistryError("EVIDENCE_REQUIRED", `Entering ${to} requires at least one evidence reference.`, { to });
  }

  const machineInitiated = input.machineInitiated === true || input.initiatedBy === "MACHINE";
  if (verdict.requiresAuthority) {
    // Consequential movement: manage rights are not enough — authority, human only.
    const authorityDecision = can(principal, "contracts:authority", {
      classification: row.classification as never,
      tenantId: principal.tenantId,
    });
    if (!authorityDecision.allowed) {
      throw new LegalRegistryError(
        "AUTHORITY_REQUIRED",
        `Entering ${to} requires contracts:authority. ${authorityDecision.reason}`,
        { to },
      );
    }
    if (machineInitiated) {
      throw new LegalRegistryError(
        "MACHINE_INITIATED_REFUSED",
        `Entering ${to} is a consequential legal transition; machine-initiated moves are refused.`,
        { to },
      );
    }
  }

  const transitionId = newId(ID_PREFIX.legalTransition);

  const updated = await db
    .update(legalDocumentRegistry)
    .set({
      lifecycleState: to,
      legalHold: to === "LEGAL_HOLD" ? true : from === "LEGAL_HOLD" ? false : row.legalHold,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(legalDocumentRegistry.id, row.id),
        eq(legalDocumentRegistry.tenantId, principal.tenantId),
        eq(legalDocumentRegistry.lifecycleState, from),
      ),
    )
    .returning({ id: legalDocumentRegistry.id });
  if (updated.length === 0) {
    throw new LegalRegistryError("CONFLICT", "The document state changed concurrently; reload and retry.", {
      expected: from,
    });
  }

  await db.insert(legalDocumentTransitions).values({
    id: transitionId,
    tenantId: principal.tenantId,
    registryId: row.id,
    fromState: from,
    toState: to,
    actionCode: optionalStr(input.actionCode, "actionCode", 40),
    actorUserId: principal.userId,
    actorRoles: principal.roles,
    authorityRef: verdict.requiresAuthority ? (optionalStr(input.authorityRef, "authorityRef", 200) ?? "contracts:authority") : optionalStr(input.authorityRef, "authorityRef", 200),
    reason,
    evidenceRefs,
    machineInitiated,
    correlationId: optionalStr(input.correlationId, "correlationId", 100),
  });

  // §22 mirror: drive the pre-existing legal_document_lifecycle table when the
  // registry row carries a canonical documentId and a faithful state exists.
  let mirroredSection22 = false;
  const section22 = mapToSection22State(to);
  if (row.documentId && section22) {
    const existing = await db
      .select({ id: legalDocumentLifecycle.id, state: legalDocumentLifecycle.state })
      .from(legalDocumentLifecycle)
      .where(
        and(
          eq(legalDocumentLifecycle.tenantId, principal.tenantId),
          eq(legalDocumentLifecycle.documentId, row.documentId),
          eq(legalDocumentLifecycle.versionNumber, 1),
        ),
      )
      .limit(1);
    if (existing.length > 0) {
      await db
        .update(legalDocumentLifecycle)
        .set({ state: section22, updatedAt: new Date(), recordedBy: principal.userId })
        .where(eq(legalDocumentLifecycle.id, existing[0].id));
    } else {
      await db.insert(legalDocumentLifecycle).values({
        id: newId(ID_PREFIX.legalDocumentLifecycle),
        tenantId: principal.tenantId,
        documentId: row.documentId,
        state: section22,
        documentClass: "OTHER_LEGAL",
        versionNumber: 1,
        provenance: { registryId: row.id, transitionId, mirroredBy: "legal-registry-service" },
        recordedBy: principal.userId,
        classification: row.classification as never,
      });
    }
    mirroredSection22 = true;
  }

  // Amendment rule (mandate): an amended instrument invalidates every prior
  // legal-to-code verification against it until a human re-verifies.
  if (to === "AMENDED") {
    await markLinksAmendmentPending(principal.tenantId, row.id);
  }

  return { transitionId, from, to, mirroredSection22 };
}

/* ------------------------------------------------------------------ */
/* Reads                                                               */
/* ------------------------------------------------------------------ */

export interface RegistryFilters {
  entityCode?: string | null;
  jurisdictionCode?: string | null;
  subJurisdiction?: string | null;
  category?: string | null;
  lifecycleState?: string | null;
  documentType?: string | null;
  inventoryId?: string | null;
  search?: string | null;
  legalHold?: boolean | null;
  limit?: number;
  offset?: number;
}

export async function readLegalRegistry(principal: Principal, filters: RegistryFilters = {}) {
  authorizeRead(principal, "documents:registry.read", "CONFIDENTIAL");
  const conds: SQL[] = [eq(legalDocumentRegistry.tenantId, principal.tenantId)];
  if (filters.entityCode) conds.push(eq(legalDocumentRegistry.entityCode, filters.entityCode));
  if (filters.jurisdictionCode) conds.push(eq(legalDocumentRegistry.jurisdictionCode, filters.jurisdictionCode));
  if (filters.subJurisdiction) conds.push(eq(legalDocumentRegistry.subJurisdiction, filters.subJurisdiction));
  if (filters.category) conds.push(eq(legalDocumentRegistry.category, filters.category as LegalCategory));
  if (filters.lifecycleState) conds.push(eq(legalDocumentRegistry.lifecycleState, filters.lifecycleState as LegalLifecycleState));
  if (filters.documentType) conds.push(eq(legalDocumentRegistry.documentType, filters.documentType));
  if (filters.inventoryId) conds.push(eq(legalDocumentRegistry.inventoryId, filters.inventoryId));
  if (filters.legalHold !== undefined && filters.legalHold !== null) {
    conds.push(eq(legalDocumentRegistry.legalHold, filters.legalHold));
  }
  if (filters.search) {
    conds.push(sql`(${legalDocumentRegistry.title} ilike ${`%${filters.search}%`} or ${legalDocumentRegistry.registryCode} ilike ${`%${filters.search}%`})`);
  }
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 200);
  const offset = Math.max(filters.offset ?? 0, 0);
  const items = await db
    .select()
    .from(legalDocumentRegistry)
    .where(and(...conds))
    .orderBy(asc(legalDocumentRegistry.registryCode))
    .limit(limit)
    .offset(offset);
  return { items, limit, offset };
}

export async function readLegalDocument(principal: Principal, registryId: string) {
  authorizeRead(principal, "documents:registry.read", "CONFIDENTIAL");
  const rows = await db
    .select()
    .from(legalDocumentRegistry)
    .where(and(eq(legalDocumentRegistry.id, registryId), eq(legalDocumentRegistry.tenantId, principal.tenantId)))
    .limit(1);
  const row = rows[0];
  if (!row) throw new LegalRegistryError("NOT_FOUND", "Legal document not found in this tenant.", { registryId });
  const transitions = await db
    .select()
    .from(legalDocumentTransitions)
    .where(and(eq(legalDocumentTransitions.registryId, registryId), eq(legalDocumentTransitions.tenantId, principal.tenantId)))
    .orderBy(desc(legalDocumentTransitions.createdAt));
  return { row, transitions };
}

export interface RegistrySummary {
  total: number;
  byState: Record<string, number>;
  byEntity: Record<string, number>;
  byJurisdiction: Record<string, number>;
  legalHold: number;
  framework: { expected: number; present: number; missing: string[] };
  asOf: string;
}

/**
 * Dashboard counts plus framework reconciliation. `expected` comes from the
 * committed inventory JSON (255 numbered + 13 supporting = 268) — a missing row
 * is reported by id, never papered over.
 */
export async function legalRegistrySummary(principal: Principal, asOf: string): Promise<RegistrySummary> {
  authorizeRead(principal, "documents:registry.read", "CONFIDENTIAL");
  const all = await db
    .select({
      state: legalDocumentRegistry.lifecycleState,
      entity: legalDocumentRegistry.entityCode,
      jurisdiction: legalDocumentRegistry.jurisdictionCode,
      hold: legalDocumentRegistry.legalHold,
      inventoryId: legalDocumentRegistry.inventoryId,
    })
    .from(legalDocumentRegistry)
    .where(eq(legalDocumentRegistry.tenantId, principal.tenantId));

  const byState: Record<string, number> = {};
  const byEntity: Record<string, number> = {};
  const byJurisdiction: Record<string, number> = {};
  let legalHold = 0;
  const present = new Set<string>();
  for (const r of all) {
    byState[r.state] = (byState[r.state] ?? 0) + 1;
    byEntity[r.entity] = (byEntity[r.entity] ?? 0) + 1;
    byJurisdiction[r.jurisdiction] = (byJurisdiction[r.jurisdiction] ?? 0) + 1;
    if (r.hold) legalHold += 1;
    if (r.inventoryId) present.add(r.inventoryId);
  }

  const inventory = await loadFrameworkInventory();
  const missing = inventory.rows.map((r) => r.inventoryId).filter((id) => !present.has(id));

  return {
    total: all.length,
    byState,
    byEntity,
    byJurisdiction,
    legalHold,
    framework: { expected: inventory.rowCount, present: inventory.rowCount - missing.length, missing },
    asOf,
  };
}

/* ------------------------------------------------------------------ */
/* Framework seed (idempotent: existing rows are never overwritten)     */
/* ------------------------------------------------------------------ */

export interface FrameworkInventoryRow {
  inventoryId: string;
  num: number | null;
  title: string;
  entityCode: string;
  entityName: string;
  legalClass: string;
  priority: number;
  disposition: string;
  dirKey: string;
  directory: string;
  related: string;
  note: string;
  jurisdiction: string;
  approvalAuthority: string;
  legalReviewAuthority: string;
  outName: string;
}

interface FrameworkInventoryFile {
  generatedFrom: string;
  numberedCount: number;
  supportingCount: number;
  rowCount: number;
  rows: FrameworkInventoryRow[];
}

let inventoryCache: FrameworkInventoryFile | null = null;

export async function loadFrameworkInventory(): Promise<FrameworkInventoryFile> {
  if (inventoryCache) return inventoryCache;
  const mod = (await import("./framework-inventory.json")) as { default: FrameworkInventoryFile };
  inventoryCache = mod.default;
  return inventoryCache;
}

const ENTITY_CODE_BY_INVENTORY_ENTITY: Record<string, string> = {
  TRUST: "BEYU_FAMILY_TRUST",
  FAMILY: "BEYU_FAMILY",
  PERSONAL: "INDIVIDUAL_FAMILY_MEMBER",
  HOLDING: "BEYU_HOLDING",
  FO: "BEYU_FAMILY_OFFICE",
  MULTI: "MULTI_INSTITUTION",
  NOELIA: "BEYU_HIVE",
};

function categoryFor(inventoryId: string): LegalCategory {
  const letter = inventoryId[0]?.toUpperCase();
  if (letter && LEGAL_CATEGORIES.includes(letter as LegalCategory)) return letter as LegalCategory;
  return "SUPPORTING";
}

/** Heuristic document typing from the framework title — conservative, default OTHER_LEGAL. */
function documentTypeFor(title: string): LegalDocumentType {
  const t = title.toLowerCase();
  const has = (...words: string[]) => words.some((w) => t.includes(w));
  if (has("trust deed", "trust constitution", "settlement agreement", "declaration of intention", "establishment instrument", "trust instrument")) return "TRUST_INSTRUMENT";
  if (has("power of attorney")) return "POWER_OF_ATTORNEY";
  if (has("memorandum of understanding", "mou")) return "MOU";
  if (has("employment contract", "employment agreement")) return "EMPLOYMENT_CONTRACT";
  if (has("procurement", "supplier agreement", "purchase order")) return "PROCUREMENT_CONTRACT";
  if (has("charter")) return "CHARTER";
  if (has("affidavit")) return "AFFIDAVIT";
  if (has("certificate")) return "CERTIFICATE";
  if (has("resolution")) return "RESOLUTION";
  if (has("minutes")) return "MINUTES";
  if (has("consent")) return "CONSENT";
  if (has("opinion")) return "OPINION";
  if (has("disclosure")) return "DISCLOSURE";
  if (has("notice")) return "NOTICE";
  if (has("licence", "license")) return "LICENSE";
  if (has("permit")) return "PERMIT";
  if (has("registration")) return "REGISTRATION";
  if (has("filing")) return "FILING";
  if (has("register")) return "REGISTER";
  if (has("will")) return "WILL";
  if (has("policy", "policies", "manual", "code of", "guidelines", "standard")) return "POLICY";
  if (has("agreement", "contract", "covenant", "terms of reference", "deed")) return "AGREEMENT";
  if (has("accounting", "financial statement", "tax")) return "ACCOUNTING_POLICY";
  return "OTHER_LEGAL";
}

function jurisdictionFacet(jurisdictionText: string): { country: string; jurisdictionCode: string; subJurisdiction: string | null } {
  const t = jurisdictionText.toLowerCase();
  const country = t.includes("kenya")
    ? { country: "KE", jurisdictionCode: "KEN" }
    : t.includes("uganda")
      ? { country: "UG", jurisdictionCode: "UGA" }
      : t.includes("rwanda")
        ? { country: "RW", jurisdictionCode: "RWA" }
        : t.includes("burundi")
          ? { country: "BD", jurisdictionCode: "BDI" }
          : { country: "TZ", jurisdictionCode: "TZA" };
  const subJurisdiction = t.includes("zanzibar") && !t.includes("mainland") ? "ZANZIBAR" : t.includes("mainland") ? "MAINLAND" : null;
  return { ...country, subJurisdiction };
}

export interface SeedResult {
  inserted: number;
  skipped: number;
  failed: Array<{ inventoryId: string; reason: string }>;
}

/**
 * Idempotent seed of the institutional framework into the registry. Existing
 * rows (by inventory id) are SKIPPED, never overwritten — human edits win over
 * the seed. Safe to run repeatedly; used by tests and the dev seed script.
 */
export async function seedFrameworkRegistry(
  principal: Principal,
  options: { max?: number } = {},
): Promise<SeedResult> {
  authorizeManage(principal, "documents:registry.manage", "CONFIDENTIAL");
  const inventory = await loadFrameworkInventory();
  const result: SeedResult = { inserted: 0, skipped: 0, failed: [] };

  for (const row of inventory.rows) {
    if (options.max !== undefined && result.inserted >= options.max) break;
    const existing = await db
      .select({ id: legalDocumentRegistry.id })
      .from(legalDocumentRegistry)
      .where(and(eq(legalDocumentRegistry.tenantId, principal.tenantId), eq(legalDocumentRegistry.inventoryId, row.inventoryId)))
      .limit(1);
    if (existing.length > 0) {
      result.skipped += 1;
      continue;
    }
    const facet = jurisdictionFacet(row.jurisdiction);
    const related = row.related
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await registerLegalDocument(
        principal,
        {
          title: row.title,
          documentType: documentTypeFor(row.title),
          category: categoryFor(row.inventoryId),
          entityCode: ENTITY_CODE_BY_INVENTORY_ENTITY[row.entityCode] ?? "MULTI_INSTITUTION",
          parentEntityCode: "BEYU_HOLDING",
          country: facet.country,
          jurisdictionCode: facet.jurisdictionCode,
          subJurisdiction: facet.subJurisdiction,
          inventoryId: row.inventoryId,
          source: "FRAMEWORK",
          frameworkDisposition: row.disposition,
          frameworkNote: `legalClass=${row.legalClass}; priority=${row.priority}; ${row.note}`.slice(0, 4000),
          approvalAuthority: row.approvalAuthority,
          legalReviewAuthority: row.legalReviewAuthority,
          relatedDocuments: related,
          createdDate: null,
        },
        { traceId: `SEED_${row.inventoryId}` },
      );
      result.inserted += 1;
    } catch (err) {
      result.failed.push({
        inventoryId: row.inventoryId,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return result;
}
