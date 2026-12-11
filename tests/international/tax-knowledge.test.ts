/**
 * BIEG-FMT — tax knowledge and determination acceptance tests (mandate
 * Part XV §3).
 *
 * Proves, against the real database:
 *   * effective-dated rule selection (the rule covering the transaction date),
 *   * jurisdiction-specific rules (TZ_MAINLAND vs TZ_ZANZIBAR),
 *   * expired rules are REJECTED with a recorded reason,
 *   * rules on unverified sources are REJECTED and cannot be activated,
 *   * tax calculations are reproducible (identical traces for identical
 *     inputs) and explainable (full computation trace + rule version
 *     snapshot),
 *   * filing-deadline escalation surfaces open obligations.
 */
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  taxDeterminationRules,
  taxDeterminations,
  taxKnowledgeSources,
  taxObligations,
} from "@/db/schema";
import {
  determineTax,
  escalateDueObligations,
  recordTaxKnowledgeSource,
  recordTaxRule,
  selectTaxRule,
} from "@/lib/international/tax";

const RUN = `TAX${Date.now().toString(36)}`.toUpperCase();
const TENANT = "TEN_BEYU_TZ";
const ENTITY = "LEN_BEYU_TZ_HOLDING";

const created = {
  sources: [] as string[],
  rules: [] as string[],
  determinations: [] as string[],
  obligations: [] as string[],
};

afterAll(async () => {
  for (const id of created.determinations)
    await db.delete(taxDeterminations).where(eq(taxDeterminations.id, id));
  for (const id of created.rules)
    await db.delete(taxDeterminationRules).where(eq(taxDeterminationRules.id, id));
  for (const id of created.sources)
    await db.delete(taxKnowledgeSources).where(eq(taxKnowledgeSources.id, id));
  for (const id of created.obligations)
    await db.delete(taxObligations).where(eq(taxObligations.id, id));
});

describe("BIEG-FMT tax knowledge and determinations", () => {
  it("§3: rejects an unverified source and refuses to activate rules on it", async () => {
    const src = await recordTaxKnowledgeSource({
      tenantId: TENANT,
      countryCode: "TZ",
      subnationalJurisdiction: "TZ_MAINLAND",
      taxAuthority: "TRA (fixture)",
      taxCategory: "VALUE_ADDED_TAX",
      instrumentType: "LEGISLATION",
      title: `Fixture VAT Act excerpt ${RUN} (UNVERIFIED)`,
      effectiveFrom: "2020-01-01",
      sourceUrl: "https://www.tra.go.tz",
      verificationStatus: "UNVERIFIED",
      recordedBy: `REC_${RUN}`,
    });
    created.sources.push(src.id);
    expect(src.verificationStatus).toBe("UNVERIFIED");

    await expect(
      recordTaxRule({
        tenantId: TENANT,
        ruleCode: `VAT-MAIN-${RUN}`,
        knowledgeSourceId: src.id,
        countryCode: "TZ",
        subnationalJurisdiction: "TZ_MAINLAND",
        taxCategory: "VALUE_ADDED_TAX",
        ruleKind: "RATE",
        parameters: { rate: 0.18 },
        effectiveFrom: "2020-01-01",
        status: "ACTIVE",
        createdBy: `REC_${RUN}`,
        approvedBy: `APPR_${RUN}`,
      }),
    ).rejects.toThrow(/not SOURCE_VERIFIED/i);

    // A source cannot claim SOURCE_VERIFIED without a named verifier.
    await expect(
      recordTaxKnowledgeSource({
        tenantId: TENANT,
        countryCode: "TZ",
        taxAuthority: "TRA (fixture)",
        taxCategory: "VALUE_ADDED_TAX",
        instrumentType: "LEGISLATION",
        title: `Fixture dishonest source ${RUN}`,
        effectiveFrom: "2020-01-01",
        sourceUrl: "https://www.tra.go.tz",
        verificationStatus: "SOURCE_VERIFIED",
        recordedBy: `REC_${RUN}`,
      }),
    ).rejects.toThrow(/named verifier/i);
  });

  it("§3: effective-dated, jurisdiction-specific selection; expired rules rejected", async () => {
    // Two verified sources: Mainland and Zanzibar.
    const main = await recordTaxKnowledgeSource({
      tenantId: TENANT,
      countryCode: "TZ",
      subnationalJurisdiction: "TZ_MAINLAND",
      taxAuthority: "TRA (fixture)",
      taxCategory: "VALUE_ADDED_TAX",
      instrumentType: "LEGISLATION",
      title: `Fixture Mainland VAT ${RUN}`,
      effectiveFrom: "2020-01-01",
      sourceUrl: "https://www.tra.go.tz",
      verificationStatus: "SOURCE_VERIFIED",
      verifiedBy: `VERIFIER_${RUN}`,
      recordedBy: `REC_${RUN}`,
    });
    created.sources.push(main.id);
    const zanz = await recordTaxKnowledgeSource({
      tenantId: TENANT,
      countryCode: "TZ",
      subnationalJurisdiction: "TZ_ZANZIBAR",
      taxAuthority: "ZRA (fixture)",
      taxCategory: "VALUE_ADDED_TAX",
      instrumentType: "LEGISLATION",
      title: `Fixture Zanzibar VAT ${RUN}`,
      effectiveFrom: "2020-01-01",
      sourceUrl: "https://www.zra.go.tz",
      verificationStatus: "SOURCE_VERIFIED",
      verifiedBy: `VERIFIER_${RUN}`,
      recordedBy: `REC_${RUN}`,
    });
    created.sources.push(zanz.id);

    // Expired Mainland rule (2018-2019) and current Zanzibar rule.
    const expired = await recordTaxRule({
      tenantId: TENANT,
      ruleCode: `VAT-MAIN-OLD-${RUN}`,
      version: 1,
      knowledgeSourceId: main.id,
      countryCode: "TZ",
      subnationalJurisdiction: "TZ_MAINLAND",
      taxCategory: "VALUE_ADDED_TAX",
      ruleKind: "RATE",
      parameters: { rate: 0.15 },
      effectiveFrom: "2018-01-01",
      effectiveTo: "2019-12-31",
      status: "EXPIRED",
      createdBy: `REC_${RUN}`,
    });
    created.rules.push(expired.id);
    const zanzRule = await recordTaxRule({
      tenantId: TENANT,
      ruleCode: `VAT-ZNZ-${RUN}`,
      version: 1,
      knowledgeSourceId: zanz.id,
      countryCode: "TZ",
      subnationalJurisdiction: "TZ_ZANZIBAR",
      taxCategory: "VALUE_ADDED_TAX",
      ruleKind: "RATE",
      parameters: { rate: 0.15 },
      effectiveFrom: "2020-01-01",
      status: "ACTIVE",
      createdBy: `REC_${RUN}`,
      approvedBy: `APPR_${RUN}`,
    });
    created.rules.push(zanzRule.id);

    // Expired-window selection: no rule covers 2019 Mainland (expired rule is
    // not ACTIVE and is reported in `rejected`).
    const expiredSelection = await selectTaxRule({
      tenantId: TENANT,
      countryCode: "TZ",
      subnationalJurisdiction: "TZ_MAINLAND",
      taxCategory: "VALUE_ADDED_TAX",
      transactionDate: "2019-06-30",
    });
    expect(expiredSelection.selected).toBe(false);
    if (!expiredSelection.selected) {
      expect(expiredSelection.rejected.some((r) => r.reason.includes("EXPIRED"))).toBe(true);
    }

    // Current Zanzibar transaction selects the Zanzibar rule — the Mainland
    // rule is jurisdiction-specific and never bleeds across.
    const current = await selectTaxRule({
      tenantId: TENANT,
      countryCode: "TZ",
      subnationalJurisdiction: "TZ_ZANZIBAR",
      taxCategory: "VALUE_ADDED_TAX",
      transactionDate: "2026-12-08",
    });
    expect(current.selected).toBe(true);
    if (current.selected) {
      expect(current.ruleId).toBe(zanzRule.id);
      expect(current.sourceVerificationStatus).toBe("SOURCE_VERIFIED");
    }

    // A Mainland transaction finds no eligible Mainland rule (only the
    // expired one covers Mainland) — never a Zanzibar fallback.
    const mainland = await selectTaxRule({
      tenantId: TENANT,
      countryCode: "TZ",
      subnationalJurisdiction: "TZ_MAINLAND",
      taxCategory: "VALUE_ADDED_TAX",
      transactionDate: "2026-12-08",
    });
    expect(mainland.selected).toBe(false);
    if (!mainland.selected) {
      expect(mainland.rejected.some((r) => r.reason.includes("Jurisdiction mismatch") || r.reason.includes("EXPIRED"))).toBe(true);
    }
  });

  it("§3: determinations are reproducible and carry full computation traces", async () => {
    const src = await recordTaxKnowledgeSource({
      tenantId: TENANT,
      countryCode: "TZ",
      subnationalJurisdiction: "TZ_MAINLAND",
      taxAuthority: "TRA (fixture)",
      taxCategory: "WITHHOLDING_TAX",
      instrumentType: "REGULATION",
      title: `Fixture WHT regulation ${RUN}`,
      effectiveFrom: "2020-01-01",
      sourceUrl: "https://www.tra.go.tz",
      verificationStatus: "SOURCE_VERIFIED",
      verifiedBy: `VERIFIER_${RUN}`,
      recordedBy: `REC_${RUN}`,
    });
    created.sources.push(src.id);
    const rule = await recordTaxRule({
      tenantId: TENANT,
      ruleCode: `WHT-SVC-${RUN}`,
      knowledgeSourceId: src.id,
      countryCode: "TZ",
      subnationalJurisdiction: "TZ_MAINLAND",
      taxCategory: "WITHHOLDING_TAX",
      ruleKind: "RATE",
      parameters: { rate: 0.05 },
      computationExpression: "taxable_base * rate",
      appliesToTransactionTypes: ["SERVICE_FEE"],
      effectiveFrom: "2020-01-01",
      status: "ACTIVE",
      createdBy: `REC_${RUN}`,
      approvedBy: `APPR_${RUN}`,
    });
    created.rules.push(rule.id);

    const first = await determineTax({
      tenantId: TENANT,
      legalEntityId: ENTITY,
      transactionRef: `TX-${RUN}-1`,
      transactionDate: "2026-12-08",
      jurisdictionCode: "TZ",
      subnationalJurisdiction: "TZ_MAINLAND",
      taxCategory: "WITHHOLDING_TAX",
      taxableBase: "100000.00",
      currency: "TZS",
      recordedBy: `REC_${RUN}`,
      transactionType: "SERVICE_FEE",
    });
    created.determinations.push(first.id);
    const second = await determineTax({
      tenantId: TENANT,
      legalEntityId: ENTITY,
      transactionRef: `TX-${RUN}-2`,
      transactionDate: "2026-12-08",
      jurisdictionCode: "TZ",
      subnationalJurisdiction: "TZ_MAINLAND",
      taxCategory: "WITHHOLDING_TAX",
      taxableBase: "100000.00",
      currency: "TZS",
      recordedBy: `REC_${RUN}`,
      transactionType: "SERVICE_FEE",
    });
    created.determinations.push(second.id);

    expect(first.taxAmount).toBe("5000.00");
    expect(second.taxAmount).toBe(first.taxAmount);
    // Reproducibility: identical computation traces (minus wall-clock stamp).
    const strip = (t: Record<string, unknown>) => {
      const clone = { ...t } as Record<string, unknown>;
      delete clone.computedAt;
      return JSON.stringify(clone);
    };
    expect(strip(second.computationTrace)).toBe(strip(first.computationTrace));
    expect(first.ruleVersion).toBe(1);
    const trace = first.computationTrace as Record<string, unknown>;
    expect(trace.sourceVerificationStatus).toBe("SOURCE_VERIFIED");
    expect((trace.computation as Record<string, unknown>).result).toBe(5000);

    // Rule version snapshot is retained on the determination row.
    const [row] = await db
      .select()
      .from(taxDeterminations)
      .where(eq(taxDeterminations.id, first.id));
    expect(row.ruleVersion).toBe(1);
    expect(row.ruleId).toBe(rule.id);
    expect(row.reviewStatus).toBe("PENDING_REVIEW");
  });

  it("§3: transaction-type scoping is enforced by rule selection", async () => {
    const selection = await selectTaxRule({
      tenantId: TENANT,
      countryCode: "TZ",
      subnationalJurisdiction: "TZ_MAINLAND",
      taxCategory: "WITHHOLDING_TAX",
      transactionDate: "2026-12-08",
      transactionType: "RENT",
    });
    // The WHT rule scoped to SERVICE_FEE must not drive a RENT determination.
    expect(selection.selected).toBe(false);
    if (!selection.selected) {
      expect(
        selection.rejected.some((r) => r.reason.includes("does not apply to transaction type")),
      ).toBe(true);
    }
    await expect(
      determineTax({
        tenantId: TENANT,
        legalEntityId: ENTITY,
        transactionRef: `TX-${RUN}-RENT`,
        transactionDate: "2026-12-08",
        jurisdictionCode: "TZ",
        subnationalJurisdiction: "TZ_MAINLAND",
        taxCategory: "WITHHOLDING_TAX",
        taxableBase: "1000.00",
        currency: "TZS",
        recordedBy: `REC_${RUN}`,
        transactionType: "RENT",
      }),
    ).rejects.toThrow(/Tax determination refused/i);
  });

  it("§3: filing-deadline escalation surfaces undischarged obligations", async () => {
    const id = `TO_${RUN}`;
    await db.insert(taxObligations).values({
      id,
      tenantId: TENANT,
      legalEntityId: ENTITY,
      countryCode: "TZ",
      subnationalJurisdiction: "TZ_MAINLAND",
      taxCategory: "VALUE_ADDED_TAX",
      obligationType: "RETURN",
      reference: `VAT-RETURN-${RUN}`,
      description: "Fixture VAT return",
      dueDate: "2026-01-31",
      status: "OPEN",
    });
    created.obligations.push(id);

    const due = await escalateDueObligations({ tenantId: TENANT, asOfDate: "2026-12-08" });
    expect(due.some((o) => o.id === id)).toBe(true);
  });
});
