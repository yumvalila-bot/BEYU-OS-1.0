/**
 * G-12 — pure applicability module (ENTITY × JURISDICTION × SECTOR facets).
 * Fail-closed by construction: unknown facets must deny, Mainland and
 * Zanzibar must never bleed into each other, and entity scope must respect
 * the declared ancestry chain.
 */
import { describe, expect, it } from "vitest";
import { evaluateApplicability, filterApplicable, jurisdictionCovers } from "@/lib/legal/applicability";

const base = {
  documentEntityCode: "BEYU_FAMILY_TRUST",
  targetEntityCode: "BEYU_FAMILY_TRUST",
  documentJurisdiction: "TZ",
  targetJurisdiction: "TZ_MAINLAND",
} as const;

describe("jurisdictionCovers — Mainland and Zanzibar are separate contexts", () => {
  it("a Union-wide (TZ) document covers both contexts", () => {
    expect(jurisdictionCovers("TZ", "TZ_MAINLAND")).toBe(true);
    expect(jurisdictionCovers("TZ", "TZ_ZANZIBAR")).toBe(true);
    expect(jurisdictionCovers("TZ", "TZ")).toBe(true);
  });

  it("a Mainland document never covers Zanzibar, and vice versa", () => {
    expect(jurisdictionCovers("TZ_MAINLAND", "TZ_ZANZIBAR")).toBe(false);
    expect(jurisdictionCovers("TZ_ZANZIBAR", "TZ_MAINLAND")).toBe(false);
    expect(jurisdictionCovers("TZ_MAINLAND", "TZ_MAINLAND")).toBe(true);
  });

  it("foreign facets apply only to their own country, never to TZ contexts", () => {
    expect(jurisdictionCovers("KE", "KE")).toBe(true);
    expect(jurisdictionCovers("KE", "TZ_MAINLAND")).toBe(false);
    expect(jurisdictionCovers("TZ", "KE")).toBe(false);
  });

  it("unknown facets never cover anything", () => {
    expect(jurisdictionCovers("XX", "TZ_MAINLAND")).toBe(false);
    expect(jurisdictionCovers("TZ", "ZZ")).toBe(false);
  });
});

describe("evaluateApplicability — entity scope", () => {
  it("applies when the target is the document's own entity", () => {
    const v = evaluateApplicability(base);
    expect(v).toEqual({ applicable: true, reason: "ENTITY_AND_JURISDICTION_MATCH" });
  });

  it("applies downward through the declared ancestry chain", () => {
    const v = evaluateApplicability({
      ...base,
      documentEntityCode: "BEYU_HOLDING",
      targetEntityCode: "HEALTH_OS_HOLDING",
      targetEntityAncestry: ["BEYU_HOLDING"],
    });
    expect(v.applicable).toBe(true);
  });

  it("denies when the entity is neither self nor ancestry", () => {
    const v = evaluateApplicability({
      ...base,
      targetEntityCode: "BEYU_FAMILY_OFFICE",
      targetEntityAncestry: ["BEYU_HOLDING"],
    });
    expect(v).toMatchObject({ applicable: false, reason: "ENTITY_MISMATCH" });
  });

  it("a MULTI_INSTITUTION document applies to every entity", () => {
    const v = evaluateApplicability({
      ...base,
      documentEntityCode: "MULTI_INSTITUTION",
      targetEntityCode: "BEYU_FOUNDATION",
    });
    expect(v).toEqual({ applicable: true, reason: "MULTI_INSTITUTION_DOCUMENT" });
  });
});

describe("evaluateApplicability — jurisdiction separation", () => {
  it("denies a Mainland-facet document for a Zanzibar target", () => {
    const v = evaluateApplicability({ ...base, documentJurisdiction: "TZ_MAINLAND", targetJurisdiction: "TZ_ZANZIBAR" });
    expect(v).toMatchObject({ applicable: false, reason: "JURISDICTION_MISMATCH" });
  });

  it("denies a Zanzibar-facet document for a Mainland target", () => {
    const v = evaluateApplicability({ ...base, documentJurisdiction: "TZ_ZANZIBAR", targetJurisdiction: "TZ_MAINLAND" });
    expect(v).toMatchObject({ applicable: false, reason: "JURISDICTION_MISMATCH" });
  });

  it("denies a foreign document for a TZ target and vice versa", () => {
    expect(evaluateApplicability({ ...base, documentJurisdiction: "KE" })).toMatchObject({
      applicable: false,
      reason: "JURISDICTION_MISMATCH",
    });
    expect(
      evaluateApplicability({ ...base, documentJurisdiction: "TZ", targetJurisdiction: "UG" }),
    ).toMatchObject({ applicable: false, reason: "JURISDICTION_MISMATCH" });
  });
});

describe("evaluateApplicability — sectors narrow, never widen", () => {
  it("denies a sector-bound document for a different sector", () => {
    const v = evaluateApplicability({ ...base, documentSector: "HEALTH", targetSector: "FINANCE" });
    expect(v).toMatchObject({ applicable: false, reason: "SECTOR_MISMATCH" });
  });

  it("allows a sector-bound document when the target matches or declares no sector", () => {
    expect(evaluateApplicability({ ...base, documentSector: "HEALTH", targetSector: "HEALTH" }).applicable).toBe(true);
    expect(evaluateApplicability({ ...base, documentSector: "HEALTH" }).applicable).toBe(true);
    expect(evaluateApplicability({ ...base, targetSector: "HEALTH" }).applicable).toBe(true);
  });
});

describe("evaluateApplicability — fail-closed on unknown or missing facets", () => {
  it("denies when the document entity facet is missing", () => {
    const v = evaluateApplicability({ ...base, documentEntityCode: "" });
    expect(v).toMatchObject({ applicable: false, reason: "DOCUMENT_ENTITY_UNKNOWN" });
  });

  it("denies when the target entity facet is missing", () => {
    const v = evaluateApplicability({ ...base, targetEntityCode: "  " });
    expect(v).toMatchObject({ applicable: false, reason: "TARGET_ENTITY_UNKNOWN" });
  });

  it("denies on an unknown document jurisdiction facet", () => {
    const v = evaluateApplicability({ ...base, documentJurisdiction: "NOT_A_FACET" });
    expect(v).toMatchObject({ applicable: false, reason: "DOCUMENT_JURISDICTION_UNKNOWN" });
  });

  it("denies on an unknown target jurisdiction facet", () => {
    const v = evaluateApplicability({ ...base, targetJurisdiction: "" });
    expect(v).toMatchObject({ applicable: false, reason: "TARGET_JURISDICTION_UNKNOWN" });
  });

  it("unknown-facet denials come BEFORE entity matching (no accidental grant)", () => {
    const v = evaluateApplicability({
      ...base,
      documentEntityCode: "SOMETHING_ELSE",
      documentJurisdiction: "BAD_FACET",
    });
    expect(v).toMatchObject({ applicable: false, reason: "DOCUMENT_JURISDICTION_UNKNOWN" });
  });
});

describe("filterApplicable — the fail-closed view", () => {
  const rows = [
    { id: "trust-deed", documentEntityCode: "BEYU_FAMILY_TRUST", documentJurisdiction: "TZ", documentSector: null },
    { id: "mainland-only", documentEntityCode: "BEYU_FAMILY_TRUST", documentJurisdiction: "TZ_MAINLAND", documentSector: null },
    { id: "zanzibar-only", documentEntityCode: "BEYU_FAMILY_TRUST", documentJurisdiction: "TZ_ZANZIBAR", documentSector: null },
    { id: "ke-only", documentEntityCode: "MULTI_INSTITUTION", documentJurisdiction: "KE", documentSector: null },
    { id: "garbage", documentEntityCode: "BEYU_FAMILY_TRUST", documentJurisdiction: "???", documentSector: null },
    { id: "health-bound", documentEntityCode: "BEYU_FAMILY_TRUST", documentJurisdiction: "TZ", documentSector: "HEALTH" },
  ];

  it("returns only applicable rows, in input order, dropping denials", () => {
    const view = filterApplicable(rows, {
      targetEntityCode: "BEYU_FAMILY_TRUST",
      targetJurisdiction: "TZ_MAINLAND",
      targetSector: "HEALTH",
    });
    expect(view.map((r) => r.id)).toEqual(["trust-deed", "mainland-only", "health-bound"]);
  });

  it("a Zanzibar target sees the Zanzibar row and never the Mainland row", () => {
    const view = filterApplicable(rows, {
      targetEntityCode: "BEYU_FAMILY_TRUST",
      targetJurisdiction: "TZ_ZANZIBAR",
    });
    // health-bound has a TZ (Union-wide) jurisdiction and the target declares
    // no sector, so there is no conflict — sector narrowing only applies when
    // BOTH sides declare a sector.
    expect(view.map((r) => r.id)).toEqual(["trust-deed", "zanzibar-only", "health-bound"]);
  });

  it("a target that declares a sector drops conflicting sector-bound rows", () => {
    const view = filterApplicable(rows, {
      targetEntityCode: "BEYU_FAMILY_TRUST",
      targetJurisdiction: "TZ_MAINLAND",
      targetSector: "FINANCE",
    });
    expect(view.map((r) => r.id)).toEqual(["trust-deed", "mainland-only"]);
  });

  it("an empty or garbage target context yields an empty view (deny-by-default)", () => {
    expect(filterApplicable(rows, { targetEntityCode: "BEYU_FAMILY_TRUST", targetJurisdiction: "" })).toEqual([]);
    expect(
      filterApplicable(rows, { targetEntityCode: "", targetJurisdiction: "TZ_MAINLAND" }),
    ).toEqual([]);
  });
});
