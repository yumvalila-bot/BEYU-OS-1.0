/**
 * BIEG-FMT — HCM workforce and payroll-control acceptance tests (mandate
 * Part XV §4, plus payroll authorization separation and tax integration).
 *
 * Proves, against the real database:
 *   * Global Employee ID integrity (one employee master row per person),
 *   * multi-entity assignment support (primary + secondment concurrently),
 *     one ACTIVE primary employment per person,
 *   * transfer and termination as assignment state changes (records are
 *     superseded/ended, never erased),
 *   * payroll state machine legal/illegal transitions,
 *   * mandatory authorization separation (preparer / reviewer / HR / finance),
 *   * GL posting requires a real Finance OS journal reference,
 *   * reversal requires a reversal reference,
 *   * payroll-to-GL reconciliation totals and tax-determination linkage.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  employees,
  journalEntries,
  parties,
  payrollRunLines,
  payrollRuns,
  taxDeterminationRules,
  taxDeterminations,
  taxKnowledgeSources,
  workforceAssignments,
} from "@/db/schema";
import {
  addPayrollLine,
  createPayrollRun,
  finalizePayrollTotals,
  reconcilePayrollRun,
  transitionPayrollRun,
} from "@/lib/international/payroll";
import {
  recordTaxKnowledgeSource,
  recordTaxRule,
  determineTax,
} from "@/lib/international/tax";

const RUN = `HCM${Date.now().toString(36)}`.toUpperCase();
const TENANT = "TEN_BEYU_TZ";
const ENTITY_A = "LEN_BEYU_TZ_HOLDING";
const ENTITY_B = "LEN_BEYU_MINING_LTD";

const created = {
  parties: [] as string[],
  employees: [] as string[],
  assignments: [] as string[],
  runs: [] as string[],
  lines: [] as string[],
  journals: [] as string[],
  taxSources: [] as string[],
  taxRules: [] as string[],
  taxDets: [] as string[],
};

/**
 * drizzle-orm wraps driver errors as "Failed query: ..." with the real
 * PostgreSQL error on `cause`, so assert on BOTH layers before believing a
 * uniqueness rejection fired.
 */
async function expectUniqueViolation(promise: Promise<unknown>): Promise<void> {
  let caught: { message?: string; cause?: { message?: string } } | undefined;
  try {
    await promise;
  } catch (err) {
    caught = err as { message?: string; cause?: { message?: string } };
  }
  expect(caught, "expected the insert to be structurally refused").toBeTruthy();
  const msg = `${caught?.message ?? ""} ${caught?.cause?.message ?? ""}`;
  expect(msg).toMatch(/duplicate key|unique/i);
}

async function makeEmployee(key: string): Promise<string> {
  const partyId = `PTY_${RUN}_${key}`;
  await db.insert(parties).values({
    id: partyId,
    type: "PERSON",
    displayName: `Fixture Person ${RUN} ${key}`,
  });
  created.parties.push(partyId);
  const employeeId = `EMP_${RUN}_${key}`;
  await db.insert(employees).values({
    id: employeeId,
    tenantId: TENANT,
    employeeNo: `E-${RUN}-${key}`,
    partyId,
    legalEntityId: ENTITY_A,
    countryCode: "TZ",
    employmentType: "PERMANENT",
    hireDate: "2024-01-01",
    status: "ACTIVE",
  });
  created.employees.push(employeeId);
  return employeeId;
}

beforeAll(async () => {
  // Employees for the payroll chain.
  await makeEmployee("PREP");
  await makeEmployee("STAFF1");
});

afterAll(async () => {
  for (const id of created.lines) await db.delete(payrollRunLines).where(eq(payrollRunLines.id, id));
  for (const id of created.runs) await db.delete(payrollRuns).where(eq(payrollRuns.id, id));
  // Journal fixtures follow the Phase 5R purge discipline (see
  // tests/finance/ledger-integrity.test.ts): the immutability triggers guard
  // production history, so they are disabled only inside a try/finally to
  // remove this suite's own fixture rows and are always re-enabled.
  try {
    await db.execute(sql`alter table journal_lines disable trigger user`);
    await db.execute(sql`alter table journal_entries disable trigger user`);
    for (const id of created.journals) await db.delete(journalEntries).where(eq(journalEntries.id, id));
  } finally {
    await db.execute(sql`alter table journal_entries enable trigger user`);
    await db.execute(sql`alter table journal_lines enable trigger user`);
  }
  for (const id of created.assignments) await db.delete(workforceAssignments).where(eq(workforceAssignments.id, id));
  for (const id of created.taxDets) await db.delete(taxDeterminations).where(eq(taxDeterminations.id, id));
  for (const id of created.taxRules) await db.delete(taxDeterminationRules).where(eq(taxDeterminationRules.id, id));
  for (const id of created.taxSources) await db.delete(taxKnowledgeSources).where(eq(taxKnowledgeSources.id, id));
  // journal_entries is an APPEND-ONLY hash-chained ledger: a database trigger
  // rejects every mutation (beyu_reject_journal_mutation), so the fixture
  // journal rows stay by design — exactly like the repo's own ledger tests.
  for (const id of created.employees) await db.delete(employees).where(eq(employees.id, id));
  for (const id of created.parties) await db.delete(parties).where(eq(parties.id, id));
});

describe("BIEG-FMT HCM workforce and payroll controls", () => {
  it("§4: one Global Employee ID per person; multi-entity assignments; one active primary", async () => {
    const employeeId = `${`EMP_${RUN}_STAFF1`}`;
    // Primary employment in entity A.
    const a1 = await db
      .insert(workforceAssignments)
      .values({
        id: `WA_${RUN}_A1`,
        tenantId: TENANT,
        employeeId,
        legalEntityId: ENTITY_A,
        assignmentType: "PRIMARY_EMPLOYMENT",
        countryCode: "TZ",
        startsOn: "2024-01-01",
        status: "ACTIVE",
      })
      .returning();
    created.assignments.push(a1[0].id);

    // Concurrent secondment to entity B: multi-entity assignment works.
    const b1 = await db
      .insert(workforceAssignments)
      .values({
        id: `WA_${RUN}_B1`,
        tenantId: TENANT,
        employeeId,
        legalEntityId: ENTITY_B,
        assignmentType: "SECONDMENT",
        countryCode: "TZ",
        startsOn: "2025-01-01",
        status: "ACTIVE",
        secondmentSourceEntityId: ENTITY_A,
      })
      .returning();
    created.assignments.push(b1[0].id);

    const rows = await db
      .select()
      .from(workforceAssignments)
      .where(eq(workforceAssignments.employeeId, employeeId));
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.legalEntityId)).size).toBe(2);

    // A second ACTIVE PRIMARY_EMPLOYMENT for the same person is structurally
    // refused (partial unique index).
    await expectUniqueViolation(
      db.insert(workforceAssignments).values({
        id: `WA_${RUN}_A2`,
        tenantId: TENANT,
        employeeId,
        legalEntityId: ENTITY_B,
        assignmentType: "PRIMARY_EMPLOYMENT",
        countryCode: "TZ",
        startsOn: "2025-06-01",
        status: "ACTIVE",
      }),
    );

    // Employee master uniqueness: the same person cannot hold a second
    // employee master row (legacy employees.party_id uniqueness).
    const [emp] = await db.select().from(employees).where(eq(employees.id, employeeId));
    await expectUniqueViolation(
      db.insert(employees).values({
        id: `EMP_${RUN}_DUP`,
        tenantId: TENANT,
        employeeNo: `E-${RUN}-DUP`,
        partyId: emp.partyId,
        legalEntityId: ENTITY_A,
        countryCode: "TZ",
        hireDate: "2024-01-01",
      }),
    );
  });

  it("§4: transfer and termination are recorded state changes, never erasures", async () => {
    const employeeId = `EMP_${RUN}_PREP`;
    const primary = await db
      .insert(workforceAssignments)
      .values({
        id: `WA_${RUN}_P1`,
        tenantId: TENANT,
        employeeId,
        legalEntityId: ENTITY_A,
        assignmentType: "PRIMARY_EMPLOYMENT",
        countryCode: "TZ",
        startsOn: "2024-01-01",
        status: "ACTIVE",
      })
      .returning();
    created.assignments.push(primary[0].id);

    // Transfer: the original assignment ENDS on a date; a TRANSFER row begins.
    await db
      .update(workforceAssignments)
      .set({ status: "ENDED", endsOn: "2026-03-31" })
      .where(eq(workforceAssignments.id, primary[0].id));
    const transfer = await db
      .insert(workforceAssignments)
      .values({
        id: `WA_${RUN}_P2`,
        tenantId: TENANT,
        employeeId,
        legalEntityId: ENTITY_B,
        assignmentType: "TRANSFER",
        countryCode: "TZ",
        startsOn: "2026-04-01",
        status: "ACTIVE",
      })
      .returning();
    created.assignments.push(transfer[0].id);

    const history = await db
      .select()
      .from(workforceAssignments)
      .where(eq(workforceAssignments.employeeId, employeeId));
    expect(history).toHaveLength(2);
    expect(history.find((h) => h.id === primary[0].id)?.status).toBe("ENDED");

    // Termination: the active assignment ends; the row remains as history.
    await db
      .update(workforceAssignments)
      .set({ status: "ENDED", endsOn: "2026-12-31" })
      .where(eq(workforceAssignments.id, transfer[0].id));
    const after = await db
      .select()
      .from(workforceAssignments)
      .where(eq(workforceAssignments.employeeId, employeeId));
    expect(after.every((r) => r.status === "ENDED")).toBe(true);
  });

  it("§4: payroll authorization separation and controlled transitions", async () => {
    // A payroll tax determination for the statutory deduction link.
    const src = await recordTaxKnowledgeSource({
      tenantId: TENANT,
      countryCode: "TZ",
      subnationalJurisdiction: "TZ_MAINLAND",
      taxAuthority: "TRA (fixture)",
      taxCategory: "PAYROLL_TAX",
      instrumentType: "LEGISLATION",
      title: `Fixture PAYE ${RUN}`,
      effectiveFrom: "2020-01-01",
      sourceUrl: "https://www.tra.go.tz",
      verificationStatus: "SOURCE_VERIFIED",
      verifiedBy: `VERIFIER_${RUN}`,
      recordedBy: `REC_${RUN}`,
    });
    created.taxSources.push(src.id);
    const rule = await recordTaxRule({
      tenantId: TENANT,
      ruleCode: `PAYE-${RUN}`,
      knowledgeSourceId: src.id,
      countryCode: "TZ",
      subnationalJurisdiction: "TZ_MAINLAND",
      taxCategory: "PAYROLL_TAX",
      ruleKind: "RATE",
      parameters: { rate: 0.09 },
      effectiveFrom: "2020-01-01",
      status: "ACTIVE",
      createdBy: `REC_${RUN}`,
      approvedBy: `APPR_${RUN}`,
    });
    created.taxRules.push(rule.id);
    const det = await determineTax({
      tenantId: TENANT,
      legalEntityId: ENTITY_A,
      transactionRef: `PAYROLL-${RUN}`,
      transactionDate: "2026-12-08",
      jurisdictionCode: "TZ",
      subnationalJurisdiction: "TZ_MAINLAND",
      taxCategory: "PAYROLL_TAX",
      taxableBase: "1000000.00",
      currency: "TZS",
      recordedBy: `REC_${RUN}`,
    });
    created.taxDets.push(det.id);
    expect(det.taxAmount).toBe("90000.00");

    const run = await createPayrollRun({
      tenantId: TENANT,
      legalEntityId: ENTITY_A,
      periodCode: `2026-12-${RUN}`,
      currency: "TZS",
      preparedBy: `PREPARER_${RUN}`,
    });
    created.runs.push(run.id);

    const line = await addPayrollLine({
      payrollRunId: run.id,
      employeeId: `EMP_${RUN}_STAFF1`,
      gross: "1000000.00",
      deductions: { PAYE: "90000.00", NSSF: "20000.00" },
      taxDeterminationId: det.id,
    });
    created.lines.push(line.id);
    expect(line.net).toBe("890000.00");

    // Reconciliation: totals computed from lines; review state visible.
    await finalizePayrollTotals(run.id);
    const rec = await reconcilePayrollRun(run.id);
    expect(rec.totalsAgree).toBe(true);
    expect(rec.unreviewedLines).toBe(1);
    expect(rec.linesMissingTaxDetermination).toBe(0);

    // Illegal: skipping the chain.
    await expect(
      transitionPayrollRun({ payrollRunId: run.id, action: "PAY", actor: `PAYER_${RUN}` }),
    ).rejects.toThrow(/Illegal payroll transition/i);

    // The state machine rejects REVIEW from PREPARATION before SoD is even
    // evaluated (both guards hold; the transition guard fires first).
    await expect(
      transitionPayrollRun({ payrollRunId: run.id, action: "REVIEW", actor: `PREPARER_${RUN}` }),
    ).rejects.toThrow(/Illegal payroll transition/i);
    await expect(
      transitionPayrollRun({ payrollRunId: run.id, action: "HR_AUTHORIZE", actor: `PREPARER_${RUN}` }),
    ).rejects.toThrow(/Illegal payroll transition/i); // still PREPARATION -> must PREPARE first

    await transitionPayrollRun({ payrollRunId: run.id, action: "PREPARE", actor: `PREPARER_${RUN}` });
    await expect(
      transitionPayrollRun({ payrollRunId: run.id, action: "HR_AUTHORIZE", actor: `PREPARER_${RUN}` }),
    ).rejects.toThrow(/Illegal payroll transition/i); // REVIEW must come first

    await expect(
      transitionPayrollRun({ payrollRunId: run.id, action: "REVIEW", actor: `PREPARER_${RUN}` }),
    ).rejects.toThrow(/Segregation of duties/i);
    await transitionPayrollRun({ payrollRunId: run.id, action: "REVIEW", actor: `REVIEWER_${RUN}` });

    await expect(
      transitionPayrollRun({ payrollRunId: run.id, action: "HR_AUTHORIZE", actor: `PREPARER_${RUN}` }),
    ).rejects.toThrow(/Segregation of duties/i);
    await transitionPayrollRun({ payrollRunId: run.id, action: "HR_AUTHORIZE", actor: `HR_${RUN}` });

    // Finance authorization must differ from preparer AND HR authorizer.
    await expect(
      transitionPayrollRun({ payrollRunId: run.id, action: "FINANCE_AUTHORIZE", actor: `PREPARER_${RUN}` }),
    ).rejects.toThrow(/Segregation of duties/i);
    await expect(
      transitionPayrollRun({ payrollRunId: run.id, action: "FINANCE_AUTHORIZE", actor: `HR_${RUN}` }),
    ).rejects.toThrow(/Segregation of duties/i);
    await transitionPayrollRun({
      payrollRunId: run.id,
      action: "FINANCE_AUTHORIZE",
      actor: `FINANCE_${RUN}`,
    });

    await transitionPayrollRun({ payrollRunId: run.id, action: "PAY", actor: `PAYER_${RUN}` });
    await transitionPayrollRun({ payrollRunId: run.id, action: "REMIT", actor: `TREASURY_${RUN}` });

    // GL posting requires a real Finance OS journal.
    await expect(
      transitionPayrollRun({ payrollRunId: run.id, action: "POST_TO_GL", actor: `FINANCE_${RUN}` }),
    ).rejects.toThrow(/requires a referenced Finance OS journal/i);

    const journalId = `JE_${RUN}`;
    await db.insert(journalEntries).values({
      id: journalId,
      tenantId: TENANT,
      legalEntityId: ENTITY_A,
      reference: `JE-REF-${RUN}`,
      description: "Fixture payroll journal",
      currency: "TZS",
      postedBy: `FINANCE_${RUN}`,
      source: "PAYROLL",
    });
    created.journals.push(journalId);
    await transitionPayrollRun({
      payrollRunId: run.id,
      action: "POST_TO_GL",
      actor: `FINANCE_${RUN}`,
      glJournalId: journalId,
      reconciliationRef: `RECON-${RUN}`,
    });

    const [posted] = await db.select().from(payrollRuns).where(eq(payrollRuns.id, run.id));
    expect(posted.status).toBe("GL_POSTED");
    expect(posted.glJournalId).toBe(journalId);

    // Controlled reversal: without a reference it refuses; with one it
    // reverses and KEEPS the record.
    await expect(
      transitionPayrollRun({ payrollRunId: run.id, action: "REVERSE", actor: `FINANCE_${RUN}` }),
    ).rejects.toThrow(/reversal reference/i);
    await transitionPayrollRun({
      payrollRunId: run.id,
      action: "REVERSE",
      actor: `FINANCE_${RUN}`,
      reversalRef: `REV-${RUN}`,
    });
    const [reversed] = await db.select().from(payrollRuns).where(eq(payrollRuns.id, run.id));
    expect(reversed.status).toBe("REVERSED");
    expect(reversed.reversalRef).toBe(`REV-${RUN}`);
    // The lines survive the reversal — history is never erased.
    const lines = await db
      .select()
      .from(payrollRunLines)
      .where(eq(payrollRunLines.payrollRunId, run.id));
    expect(lines).toHaveLength(1);
  });
});
