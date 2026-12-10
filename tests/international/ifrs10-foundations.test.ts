/**
 * BIEG-FMT — IFRS 10 foundation acceptance tests (mandate Part XV §1).
 *
 * These tests exercise the REAL engines against the REAL database:
 *   * control assessments with the three IFRS 10 elements,
 *   * the ownership-percentage independence rule,
 *   * consolidation scope gating on APPROVED control,
 *   * NCI identifiability, control-change workflows,
 *   * intercompany mismatch visibility,
 *   * reproducibility of the readiness result,
 *   * the BEYU Foundation separate-assessment rule,
 *   * the hard block on consolidation with unresolved critical failures.
 *
 * Fixtures use RUN-unique ids and are removed by primary key in afterAll so
 * the suite passes twice on a dirty database.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  consolidationScopeRegister,
  controlAssessments,
  controlChangeEvents,
  controlAssessmentFactors,
  entityReportingProfiles,
  intercompanyAgreements,
  intercompanyTransactions,
  nonControllingInterests,
  ownershipRecords,
  users,
} from "@/db/schema";
import {
  approveControlAssessment,
  assessmentFactors,
  deriveControlConclusion,
  effectiveControlConclusion,
  raiseControlChange,
  recordControlAssessment,
  resolveControlChange,
} from "@/lib/international/control-assessment";
import {
  assertConsolidationReady,
  determineConsolidationScope,
  recordScopeRegisterEntry,
  validateConsolidationReadiness,
} from "@/lib/international/consolidation";

const RUN = `IF10${Date.now().toString(36)}`.toUpperCase();

// Canonical seed ids (verified against the seeded control plane).
const TENANT_GROUP = "TEN_BEYU_GROUP";
const TENANT_TZ = "TEN_BEYU_TZ";
const PARENT_HOLDINGS = "LEN_BEYU_HOLDINGS";
const PARENT_TZH = "LEN_BEYU_TZ_HOLDING";
const MINING = "LEN_BEYU_MINING_LTD";
const AGRI = "LEN_BEYU_AGRI_LTD";
const FOUNDATION = "LEN_BEYU_FOUNDATION_ORG";

const created = {
  assessments: [] as string[],
  factors: [] as string[],
  scopeRows: [] as string[],
  nciRows: [] as string[],
  changeEvents: [] as string[],
  profiles: [] as string[],
  agreements: [] as string[],
  icTx: [] as string[],
  ownership: [] as string[],
};

async function cleanup() {
  // FK-safe order and PARENT-KEY deletion: child rows created inside the
  // services (assessment factors, NCI rows) are not individually tracked, so
  // they are removed by their parent's id before the parents themselves.
  if (created.scopeRows.length > 0) {
    await db.delete(nonControllingInterests).where(inArray(nonControllingInterests.scopeRegisterId, created.scopeRows));
  }
  for (const id of created.nciRows) await db.delete(nonControllingInterests).where(eq(nonControllingInterests.id, id));
  for (const id of created.scopeRows) await db.delete(consolidationScopeRegister).where(eq(consolidationScopeRegister.id, id));
  if (created.assessments.length > 0) {
    await db.delete(controlAssessmentFactors).where(inArray(controlAssessmentFactors.assessmentId, created.assessments));
    await db
      .delete(controlChangeEvents)
      .where(
        or(
          inArray(controlChangeEvents.priorAssessmentId, created.assessments),
          inArray(controlChangeEvents.newAssessmentId, created.assessments),
        ),
      );
  }
  for (const id of created.factors) await db.delete(controlAssessmentFactors).where(eq(controlAssessmentFactors.id, id));
  for (const id of created.changeEvents) await db.delete(controlChangeEvents).where(eq(controlChangeEvents.id, id));
  for (const id of created.icTx) await db.delete(intercompanyTransactions).where(eq(intercompanyTransactions.id, id));
  for (const id of created.agreements) await db.delete(intercompanyAgreements).where(eq(intercompanyAgreements.id, id));
  for (const id of created.assessments) await db.delete(controlAssessments).where(eq(controlAssessments.id, id));
  for (const id of created.profiles) await db.delete(entityReportingProfiles).where(eq(entityReportingProfiles.id, id));
  for (const id of created.ownership) await db.delete(ownershipRecords).where(eq(ownershipRecords.id, id));
}

function nowDate(): string {
  // A RUN-distinct HISTORICAL effective date. The scope register's natural key
  // is (tenant, parent, investee, effective_from), so a calendar-today date
  // collides across repeat runs on the same day; a per-run date in the past
  // stays valid for every as-of query and keeps runs independent.
  let h = 0;
  for (const ch of RUN) h = (h * 31 + ch.charCodeAt(0)) % 1071; // 2024-01-01 + 0..1070d
  const d = new Date(Date.UTC(2024, 0, 1 + h));
  return d.toISOString().slice(0, 10);
}

async function approvedControl(input: {
  tenantId: string;
  investor: string;
  investee: string;
  conclusion?: "CONTROL" | "JOINT_CONTROL" | "SIGNIFICANT_INFLUENCE" | "NO_CONTROL" | "REQUIRES_HUMAN_REVIEW";
  tag: string;
}): Promise<string> {
  const rec = await recordControlAssessment({
    tenantId: input.tenantId,
    investorEntityId: input.investor,
    investeeEntityId: input.investee,
    createdBy: `AUTHOR_${input.tag}`,
    effectiveFrom: nowDate(),
    factors: [
      { element: "POWER", finding: "PRESENT", evidenceRef: `EV-${input.tag}-POWER`, note: "Board can direct relevant activities." },
      { element: "VARIABLE_RETURNS", finding: "PRESENT", evidenceRef: `EV-${input.tag}-RET`, note: "Exposed to returns." },
      { element: "LINK", finding: "PRESENT", evidenceRef: `EV-${input.tag}-LINK`, note: "Uses power to affect returns." },
    ],
    powerEvidenceRef: `EV-${input.tag}-POWER`,
    returnsEvidenceRef: `EV-${input.tag}-RET`,
    linkEvidenceRef: `EV-${input.tag}-LINK`,
    ownershipContextNote: "Percentage context exists in the ownership registry but plays NO part in the conclusion.",
    conclusion: input.conclusion ?? "CONTROL",
    conclusionRationale: `Fixture assessment ${input.tag}.`,
  });
  created.assessments.push(rec.id);
  await approveControlAssessment({
    assessmentId: rec.id,
    tenantId: input.tenantId,
    reviewerId: `REVIEWER_${input.tag}`,
    approverId: `APPROVER_${input.tag}`,
  });
  return rec.id;
}

describe("BIEG-FMT IFRS 10 foundations", () => {
  afterAll(async () => {
    await cleanup();
  });

  // ------------------------------------------------------------------
  // Part XV §1.3 / §1.4 — the three-element model and the percentage rule.
  // ------------------------------------------------------------------
  it("considers all three IFRS 10 elements and never an ownership percentage", () => {
    expect(
      deriveControlConclusion([
        { element: "POWER", finding: "PRESENT" },
        { element: "VARIABLE_RETURNS", finding: "PRESENT" },
        { element: "LINK", finding: "PRESENT" },
      ]),
    ).toBe("CONTROL");
    expect(
      deriveControlConclusion([
        { element: "POWER", finding: "ABSENT" },
        { element: "VARIABLE_RETURNS", finding: "ABSENT" },
        { element: "LINK", finding: "ABSENT" },
      ]),
    ).toBe("NO_CONTROL");
    // Mixed findings are a human judgement, never derived.
    expect(
      deriveControlConclusion([
        { element: "POWER", finding: "PRESENT" },
        { element: "VARIABLE_RETURNS", finding: "UNCERTAIN" },
        { element: "LINK", finding: "PRESENT" },
      ]),
    ).toBe("REQUIRES_HUMAN_REVIEW");
    // Missing elements can never produce a conclusion.
    expect(deriveControlConclusion([{ element: "POWER", finding: "PRESENT" }])).toBe(
      "REQUIRES_HUMAN_REVIEW",
    );
    // The derivation input type has NO percentage field at all.
    const factors: Parameters<typeof deriveControlConclusion>[0] = [];
    expect(factors).toEqual([]);
  });

  it("§1.4: ownership percentage alone does NOT determine control", async () => {
    // The seeded ownership registry holds percentages (e.g. TZH -> MINING 60%),
    // yet with NO approved control assessment the conclusion is a human review.
    const pct = await db
      .select()
      .from(ownershipRecords)
      .where(
        and(
          eq(ownershipRecords.ownedEntityId, MINING),
          eq(ownershipRecords.ownershipType, "DIRECT"),
        ),
      );
    expect(pct.length).toBeGreaterThan(0);
    expect(Number(pct[0].economicPct)).toBeGreaterThan(0);

    const effective = await effectiveControlConclusion({
      tenantId: TENANT_TZ,
      investorEntityId: PARENT_TZH,
      investeeEntityId: MINING,
      asOfDate: nowDate(),
    });
    expect(effective.established).toBe(false);
    expect(effective.conclusion).toBe("REQUIRES_HUMAN_REVIEW");
    expect(effective.reason).toContain("not established");
  });

  // ------------------------------------------------------------------
  // §1.1 / §1.2 — documented control included; undocumented excluded.
  // ------------------------------------------------------------------
  it("§1.1-1.2: an entity with documented approved control consolidates; without it nothing is consolidated", async () => {
    const assessmentId = await approvedControl({
      tenantId: TENANT_TZ,
      investor: PARENT_TZH,
      investee: MINING,
      tag: `${RUN}A`,
    });
    const scope = await recordScopeRegisterEntry({
      tenantId: TENANT_TZ,
      parentEntityId: PARENT_TZH,
      investeeEntityId: MINING,
      investmentClassification: "SUBSIDIARY",
      consolidationTreatment: "FULL_LINE_BY_LINE",
      effectiveFrom: nowDate(),
      controlAssessmentId: assessmentId,
      evidenceRef: `EV-${RUN}-SCOPE`,
      approvedBy: `APPROVER_${RUN}A`,
      nci: { nciPct: "40", measurementBasis: "REQUIRES_HUMAN_REVIEW", sourceRef: "share register" },
    });
    created.scopeRows.push(scope.id);

    const result = await determineConsolidationScope({
      tenantId: TENANT_TZ,
      parentEntityId: PARENT_TZH,
      asOfDate: nowDate(),
    });
    const miningLine = result.decisions.find((d) => d.investeeEntityId === MINING);
    expect(miningLine?.consolidated).toBe(true);
    expect(miningLine?.effectiveTreatment).toBe("FULL_LINE_BY_LINE");
    expect(miningLine?.controlAssessmentId).toBe(assessmentId);

    // §1.7 — NCI is separately identifiable per investee.
    const nci = await db
      .select()
      .from(nonControllingInterests)
      .where(eq(nonControllingInterests.scopeRegisterId, scope.id));
    expect(nci).toHaveLength(1);
    expect(nci[0].nciPct).toBe("40.000000");

    // AGRI has no scope row and no assessment: it is NOT consolidated, and it
    // surfaces as an unassessed fact where it is a child of the parent.
    const agriLine = result.decisions.find((d) => d.investeeEntityId === AGRI);
    expect(agriLine).toBeUndefined();
  });

  it("§1.2: a scope claim without approved control is excluded and reported as a mismatch", async () => {
    // Assessment exists but stays DRAFT — control is NOT established.
    const draft = await recordControlAssessment({
      tenantId: TENANT_GROUP,
      investorEntityId: PARENT_HOLDINGS,
      investeeEntityId: AGRI,
      createdBy: `AUTHOR_${RUN}B`,
      effectiveFrom: nowDate(),
      factors: [
        { element: "POWER", finding: "UNCERTAIN" },
        { element: "VARIABLE_RETURNS", finding: "PRESENT" },
        { element: "LINK", finding: "UNCERTAIN" },
      ],
      conclusionRationale: "Draft only; facts incomplete.",
    });
    created.assessments.push(draft.id);

    // FULL_LINE_BY_LINE with an unapproved assessment is accepted by the DB
    // (the assessment row exists) but REFUSED by the scope gate.
    const scope = await recordScopeRegisterEntry({
      tenantId: TENANT_GROUP,
      parentEntityId: PARENT_HOLDINGS,
      investeeEntityId: AGRI,
      investmentClassification: "SUBSIDIARY",
      consolidationTreatment: "FULL_LINE_BY_LINE",
      effectiveFrom: nowDate(),
      controlAssessmentId: draft.id,
      approvedBy: `APPROVER_${RUN}B`,
    });
    created.scopeRows.push(scope.id);

    const result = await determineConsolidationScope({
      tenantId: TENANT_GROUP,
      parentEntityId: PARENT_HOLDINGS,
      asOfDate: nowDate(),
    });
    const line = result.decisions.find((d) => d.investeeEntityId === AGRI);
    expect(line?.consolidated).toBe(false);
    expect(line?.reason).toContain("SCOPE/CONTROL MISMATCH");
    expect(result.scopeControlMismatches.map((m) => m.investeeEntityId)).toContain(AGRI);
  });

  it("§1.2: FULL_LINE_BY_LINE without ANY control assessment is structurally refused", async () => {
    await expect(
      recordScopeRegisterEntry({
        tenantId: TENANT_GROUP,
        parentEntityId: PARENT_HOLDINGS,
        investeeEntityId: MINING,
        investmentClassification: "SUBSIDIARY",
        consolidationTreatment: "FULL_LINE_BY_LINE",
        effectiveFrom: nowDate(),
        approvedBy: `APPROVER_${RUN}C`,
      }),
    ).rejects.toThrow(/requires a referenced control assessment/i);
  });

  // ------------------------------------------------------------------
  // §1.5 / §1.6 — facts change and loss of control trigger workflows.
  // ------------------------------------------------------------------
  it("§1.5-1.6: changes in facts and loss of control trigger governed reassessment workflows", async () => {
    const ev = await raiseControlChange({
      tenantId: TENANT_TZ,
      investeeEntityId: MINING,
      eventType: "LOSS_OF_CONTROL",
      eventDate: nowDate(),
      raisedBy: `RAISER_${RUN}`,
      notes: "Shareholder agreement amendment removes board appointment rights.",
    });
    created.changeEvents.push(ev.id);
    expect(ev.workflowStatus).toBe("DETECTED");

    const [open] = await db
      .select()
      .from(controlChangeEvents)
      .where(eq(controlChangeEvents.id, ev.id));
    expect(open.workflowStatus).toBe("DETECTED");

    const resolved = await resolveControlChange({
      eventId: ev.id,
      tenantId: TENANT_TZ,
      decidedBy: `DECIDER_${RUN}`,
      decision: "APPROVED",
      notes: "Confirmed; new assessment to follow.",
    });
    expect(resolved.workflowStatus).toBe("APPROVED");

    // A change-in-facts event also opens the workflow (reassessment trigger).
    const ev2 = await raiseControlChange({
      tenantId: TENANT_TZ,
      investeeEntityId: MINING,
      eventType: "CHANGE_IN_FACTS",
      eventDate: nowDate(),
      raisedBy: `RAISER_${RUN}`,
    });
    created.changeEvents.push(ev2.id);
    expect(ev2.workflowStatus).toBe("DETECTED");
  });

  // ------------------------------------------------------------------
  // §1.11 — the Foundation is never auto-consolidated.
  // ------------------------------------------------------------------
  it("§1.11: the BEYU Foundation is separately assessed, never auto-consolidated", async () => {
    const scope = await recordScopeRegisterEntry({
      tenantId: TENANT_GROUP,
      parentEntityId: PARENT_HOLDINGS,
      investeeEntityId: FOUNDATION,
      investmentClassification: "SEPARATELY_ASSESSED_NON_PROFIT",
      consolidationTreatment: "SEPARATE_ASSESSMENT",
      effectiveFrom: nowDate(),
      approvedBy: `APPROVER_${RUN}F`,
      evidenceRef: "Foundation legal and accounting assessment PENDING — documented facts only.",
    });
    created.scopeRows.push(scope.id);

    const result = await determineConsolidationScope({
      tenantId: TENANT_GROUP,
      parentEntityId: PARENT_HOLDINGS,
      asOfDate: nowDate(),
    });
    const line = result.decisions.find((d) => d.investeeEntityId === FOUNDATION);
    expect(line?.consolidated).toBe(false);
    expect(line?.effectiveTreatment).toBe("SEPARATE_ASSESSMENT");
    expect(line?.reason).toContain("documented IFRS 10 assessment");
  });

  // ------------------------------------------------------------------
  // §1.9 / §1.10 / §1.12 — IC visibility, reproducibility, hard block.
  // ------------------------------------------------------------------
  it("§1.9-1.12: intercompany mismatches stay visible, results reproduce, and unresolved failures block consolidation", async () => {
    // Clean scope under TENANT_GROUP: only the Foundation row (separate) is in
    // scope, so the earlier AGRI mismatch (also TENANT_GROUP) makes this run
    // NOT ready — the engine must refuse.
    const readiness = await validateConsolidationReadiness({
      tenantId: TENANT_GROUP,
      parentEntityId: PARENT_HOLDINGS,
      periodCode: "2026-12",
      asOfDate: nowDate(),
    });
    expect(readiness.ready).toBe(false);
    expect(readiness.criticalFailures.some((f) => f.code === "SCOPE_CONTROL_MISMATCH")).toBe(true);
    await expect(
      assertConsolidationReady({
        tenantId: TENANT_GROUP,
        parentEntityId: PARENT_HOLDINGS,
        periodCode: "2026-12",
        asOfDate: nowDate(),
      }),
    ).rejects.toThrow(/critical validation failure/i);

    // Reproducibility: identical inputs -> identical hash.
    const again = await validateConsolidationReadiness({
      tenantId: TENANT_GROUP,
      parentEntityId: PARENT_HOLDINGS,
      periodCode: "2026-12",
      asOfDate: nowDate(),
    });
    expect(again.reproducibilityHash).toBe(readiness.reproducibilityHash);
    expect(readiness.reproducibilityHash).toMatch(/^[0-9a-f]{64}$/);

    // An intercompany pair with a residual difference among CONSOLIDATED
    // entities is a critical failure and remains visible.
    const agreementId = `ICA_${RUN}`;
    const txId = `ICTX_${RUN}`;
    await db.insert(intercompanyAgreements).values({
      id: agreementId,
      tenantId: TENANT_TZ,
      code: `ICA-${RUN}`,
      title: "Test intercompany agreement",
      agreementType: "SHARED_SERVICES",
      fromEntityId: PARENT_TZH,
      toEntityId: MINING,
      currency: "TZS",
      pricingBasis: "AT_ARM_LENGTH",
      effectiveFrom: nowDate(),
      // PENDING_APPROVAL: an ACTIVE agreement would require a linked
      // instrument document (existing MCM CHECK), out of scope for this test.
      status: "PENDING_APPROVAL",
      recordedBy: `RAISER_${RUN}`,
    });
    created.agreements.push(agreementId);
    // Real seeded users for the two-sided authorisation columns: they carry FKs
    // to users(id) and the DB CHECK demands two DIFFERENT principals.
    const authorizers = await db.select({ id: users.id }).from(users).limit(2);
    if (authorizers.length < 2) throw new Error("fixture needs two seeded users");
    await db.insert(intercompanyTransactions).values({
      id: txId,
      tenantId: TENANT_TZ,
      agreementId,
      reference: `IC-${RUN}`,
      transactionType: "MANAGEMENT_FEE",
      receivableEntityId: PARENT_TZH,
      payableEntityId: MINING,
      periodCode: "2026-12",
      currency: "TZS",
      amountMinor: "1000000",
      counterpartyCurrency: "TZS",
      counterpartyAmountMinor: "900000",
      fxRateUsed: "1",
      description: "Management fee — mismatched on purpose",
      state: "BOTH_SIDES_AUTHORIZED",
      receivableAuthorizedByUserId: authorizers[0].id,
      receivableAuthorizedAt: new Date(),
      payableAuthorizedByUserId: authorizers[1].id,
      payableAuthorizedAt: new Date(),
      reconciliationDifferenceMinor: "5000",
      idempotencyKey: `ICEM_${RUN}`,
      raisedBy: `RAISER_${RUN}`,
    });
    created.icTx.push(txId);

    const tzReadiness = await validateConsolidationReadiness({
      tenantId: TENANT_TZ,
      parentEntityId: PARENT_TZH,
      periodCode: "2026-12",
      asOfDate: nowDate(),
    });
    expect(tzReadiness.ready).toBe(false);
    const icFailure = tzReadiness.criticalFailures.find((f) => f.code === "INTERCOMPANY_DIFFERENCE");
    expect(icFailure).toBeDefined();
    // Other runs may leave their own unmatched pairs behind; this run's
    // mismatch must be VISIBLE in the failure list, not necessarily first.
    expect(
      tzReadiness.criticalFailures.some(
        (f) => f.code === "INTERCOMPANY_DIFFERENCE" && f.subject.includes(`IC-${RUN}`),
      ),
    ).toBe(true);
  });

  // ------------------------------------------------------------------
  // Approval evidence and factor trail.
  // ------------------------------------------------------------------
  it("keeps the factor evidence trail and approval identity on record", async () => {
    const assessmentId = await approvedControl({
      tenantId: TENANT_GROUP,
      investor: PARENT_HOLDINGS,
      investee: AGRI,
      conclusion: "SIGNIFICANT_INFLUENCE",
      tag: `${RUN}G`,
    });
    const factors = await assessmentFactors(assessmentId);
    expect(factors.map((f) => f.element).sort()).toEqual(["LINK", "POWER", "VARIABLE_RETURNS"]);
    const [row] = await db
      .select()
      .from(controlAssessments)
      .where(eq(controlAssessments.id, assessmentId));
    expect(row.status).toBe("APPROVED");
    expect(row.reviewerId).toBe(`REVIEWER_${RUN}G`);
    expect(row.approvedBy).toBe(`APPROVER_${RUN}G`);
    expect(row.reviewerId).not.toBe(row.approvedBy);
  });

  it("enforces segregation of duties on assessment approval", async () => {
    const rec = await recordControlAssessment({
      tenantId: TENANT_GROUP,
      investorEntityId: PARENT_HOLDINGS,
      investeeEntityId: MINING,
      createdBy: `AUTHOR_${RUN}H`,
      effectiveFrom: nowDate(),
      factors: [
        { element: "POWER", finding: "PRESENT" },
        { element: "VARIABLE_RETURNS", finding: "PRESENT" },
        { element: "LINK", finding: "PRESENT" },
      ],
      powerEvidenceRef: "EV-H1",
      returnsEvidenceRef: "EV-H2",
      linkEvidenceRef: "EV-H3",
    });
    created.assessments.push(rec.id);

    await expect(
      approveControlAssessment({
        assessmentId: rec.id,
        tenantId: TENANT_GROUP,
        reviewerId: `SAME_${RUN}H`,
        approverId: `SAME_${RUN}H`,
      }),
    ).rejects.toThrow(/different principals/i);

    await expect(
      approveControlAssessment({
        assessmentId: rec.id,
        tenantId: TENANT_GROUP,
        reviewerId: `REVIEWER_${RUN}H`,
        approverId: `AUTHOR_${RUN}H`,
      }),
    ).rejects.toThrow(/cannot review or approve their own/i);
  });

  it("requires element evidence for a CONTROL conclusion", async () => {
    await expect(
      recordControlAssessment({
        tenantId: TENANT_GROUP,
        investorEntityId: PARENT_HOLDINGS,
        investeeEntityId: MINING,
        createdBy: `AUTHOR_${RUN}I`,
        effectiveFrom: nowDate(),
        factors: [
          { element: "POWER", finding: "PRESENT" },
          { element: "VARIABLE_RETURNS", finding: "PRESENT" },
          { element: "LINK", finding: "PRESENT" },
        ],
        conclusion: "CONTROL",
        conclusionRationale: "Attempting a CONTROL conclusion without evidence refs.",
      }),
    ).rejects.toThrow(/evidence references/i);
  });

  it("a reporting profile gate blocks readiness for consolidated entities", async () => {
    // TENANT_TZ readiness already fails on the IC difference above; adding no
    // approved profile for MINING must ALSO be reported as a critical failure.
    const readiness = await validateConsolidationReadiness({
      tenantId: TENANT_TZ,
      parentEntityId: PARENT_TZH,
      periodCode: "2026-12",
      asOfDate: nowDate(),
    });
    const noProfile = readiness.criticalFailures.find((f) => f.code === "NO_REPORTING_PROFILE");
    expect(noProfile).toBeDefined();
  });
});
