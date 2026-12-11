/**
 * Jurisdiction / entity applicability for the enterprise legal registry
 * (Phase 0 gap G-12).
 *
 * A PURE module: no I/O, no DB, no clock. It answers one question —
 * "does this registry document apply to this target context?" — from the
 * facets already stored on registry rows (entity code, jurisdiction facet,
 * optional sector facet).
 *
 * Design rules (fail-closed, nothing invented):
 *  - Deny by default: any unknown or missing facet yields `applicable: false`
 *    with an explicit reason — an empty view, never a wrong grant.
 *  - Tanzania-first with Mainland and Zanzibar SEPARATED: the Union-wide
 *    instrument ("TZ") covers both contexts; a Mainland facet never applies in
 *    Zanzibar and vice versa; foreign facets apply only to their own country.
 *  - Entity scoping: a document applies to its own entity, to any entity that
 *    lists it as an ancestor (parent chain supplied by the caller), or to
 *    every entity when the document is tagged MULTI_INSTITUTION.
 *  - Sectors only ever narrow: a document with no sector facet is not
 *    sector-bound; a conflict denies.
 *
 * This module never decides legal validity — only facet compatibility. Legal
 * effect remains a human/counsel question (`PENDING_COUNSEL`).
 */

/** Jurisdiction facets used by the registry seed. */
export type JurisdictionFacet =
  | "TZ" // Union-wide (covers Mainland + Zanzibar unless narrowed)
  | "TZ_MAINLAND"
  | "TZ_ZANZIBAR"
  | "KE"
  | "UG"
  | "RW"
  | "BD"
  | string; // unknown string → fail-closed below

export type ApplicabilityDenyReason =
  | "DOCUMENT_ENTITY_UNKNOWN"
  | "TARGET_ENTITY_UNKNOWN"
  | "ENTITY_MISMATCH"
  | "DOCUMENT_JURISDICTION_UNKNOWN"
  | "TARGET_JURISDICTION_UNKNOWN"
  | "JURISDICTION_MISMATCH"
  | "SECTOR_MISMATCH";

export type ApplicabilityVerdict =
  | { applicable: true; reason: "ENTITY_AND_JURISDICTION_MATCH" | "MULTI_INSTITUTION_DOCUMENT" }
  | { applicable: false; reason: ApplicabilityDenyReason; detail: string };

export interface ApplicabilityInput {
  /** Entity code of the document row (LEGAL_ENTITY_CODES member or MULTI_INSTITUTION). */
  documentEntityCode: string;
  /** Entity the reader is asking about. */
  targetEntityCode: string;
  /**
   * Ancestry of the target entity, nearest first, EXCLUDING the target
   * itself (e.g. ["BEYU_HOLDING"] for a Country Holdings entity). Lets a
   * group-level document apply downward without hard-coding the hierarchy.
   */
  targetEntityAncestry?: readonly string[];
  /** Jurisdiction facet stored on the document row. */
  documentJurisdiction: JurisdictionFacet;
  /** Jurisdiction of the target context (TZ_MAINLAND | TZ_ZANZIBAR | KE | …). */
  targetJurisdiction: JurisdictionFacet;
  /** Optional sector facet on the document row (e.g. "HEALTH"). */
  documentSector?: string | null;
  /** Optional sector of the target context. */
  targetSector?: string | null;
}

const TZ_CONTEXTS = new Set(["TZ", "TZ_MAINLAND", "TZ_ZANZIBAR"]);
const KNOWN_JURISDICTIONS = new Set(["TZ", "TZ_MAINLAND", "TZ_ZANZIBAR", "KE", "UG", "RW", "BD"]);

function isKnownJurisdiction(facet: string): boolean {
  return KNOWN_JURISDICTIONS.has(facet);
}

/**
 * Does `documentJurisdiction` cover `targetJurisdiction`?
 * Mainland and Zanzibar are separate contexts; only a "TZ" document facet
 * spans both.
 */
export function jurisdictionCovers(document: string, target: string): boolean {
  if (!isKnownJurisdiction(document) || !isKnownJurisdiction(target)) return false;
  if (document === "TZ") return TZ_CONTEXTS.has(target);
  return document === target;
}

/**
 * Evaluate whether a registry document applies to a target context.
 * Fail-closed: unknown facets deny with an explicit reason.
 */
export function evaluateApplicability(input: ApplicabilityInput): ApplicabilityVerdict {
  const docEntity = input.documentEntityCode?.trim() ?? "";
  const tgtEntity = input.targetEntityCode?.trim() ?? "";
  const docJur = input.documentJurisdiction?.trim() ?? "";
  const tgtJur = input.targetJurisdiction?.trim() ?? "";

  if (!docEntity) {
    return { applicable: false, reason: "DOCUMENT_ENTITY_UNKNOWN", detail: "document row has no entity facet" };
  }
  if (!tgtEntity) {
    return { applicable: false, reason: "TARGET_ENTITY_UNKNOWN", detail: "target context has no entity facet" };
  }
  if (!isKnownJurisdiction(docJur)) {
    return {
      applicable: false,
      reason: "DOCUMENT_JURISDICTION_UNKNOWN",
      detail: `document jurisdiction facet "${docJur}" is not a known facet`,
    };
  }
  if (!isKnownJurisdiction(tgtJur)) {
    return {
      applicable: false,
      reason: "TARGET_JURISDICTION_UNKNOWN",
      detail: `target jurisdiction facet "${tgtJur}" is not a known facet`,
    };
  }

  // Entity scope: self, declared ancestry, or a MULTI_INSTITUTION document.
  const entityApplies =
    docEntity === tgtEntity ||
    docEntity === "MULTI_INSTITUTION" ||
    (input.targetEntityAncestry ?? []).includes(docEntity);

  if (!entityApplies) {
    return {
      applicable: false,
      reason: "ENTITY_MISMATCH",
      detail: `document belongs to ${docEntity}, target is ${tgtEntity} (ancestry: ${(input.targetEntityAncestry ?? []).join(", ") || "none"})`,
    };
  }

  // Sector narrows only when BOTH sides declare one and they differ.
  const docSector = input.documentSector?.trim() || null;
  const tgtSector = input.targetSector?.trim() || null;
  if (docSector && tgtSector && docSector !== tgtSector) {
    return {
      applicable: false,
      reason: "SECTOR_MISMATCH",
      detail: `document is sector-bound to ${docSector}, target is ${tgtSector}`,
    };
  }

  if (!jurisdictionCovers(docJur, tgtJur)) {
    return {
      applicable: false,
      reason: "JURISDICTION_MISMATCH",
      detail: `document facet ${docJur} does not cover target ${tgtJur} (Mainland and Zanzibar are separate contexts)`,
    };
  }

  return {
    applicable: true,
    reason: docEntity === "MULTI_INSTITUTION" ? "MULTI_INSTITUTION_DOCUMENT" : "ENTITY_AND_JURISDICTION_MATCH",
  };
}

/**
 * Filter a list of registry-facet rows down to those applicable to a target
 * context. Rows keep their input order; denials are dropped (fail-closed
 * view), and `evaluateApplicability` can be called per row for diagnostics.
 */
export function filterApplicable<T extends Pick<ApplicabilityInput, "documentEntityCode" | "documentJurisdiction" | "documentSector">>(
  rows: readonly T[],
  target: Omit<ApplicabilityInput, "documentEntityCode" | "documentJurisdiction" | "documentSector">,
): T[] {
  return rows.filter((row) =>
    evaluateApplicability({
      documentEntityCode: row.documentEntityCode,
      documentJurisdiction: row.documentJurisdiction,
      documentSector: row.documentSector,
      targetEntityCode: target.targetEntityCode,
      targetEntityAncestry: target.targetEntityAncestry,
      targetJurisdiction: target.targetJurisdiction,
      targetSector: target.targetSector,
    }).applicable,
  );
}
