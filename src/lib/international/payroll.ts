/**
 * BIEG-FMT — payroll control state machine with mandatory segregation of
 * duties.
 *
 * Chain: HCM -> Payroll -> Statutory Deductions -> Tax Reconciliation ->
 * Finance OS -> General Ledger.
 *
 * States: PREPARATION -> PREPARED -> REVIEWED -> HR_AUTHORIZED ->
 * FINANCE_AUTHORIZED -> PAID -> REMITTED -> GL_POSTED, with REVERSED
 * reachable from any state through an approved correction.
 *
 * Enforcement (service + DB CHECK in migration 0092):
 *   * the independent reviewer, HR authorizer and finance authorizer are each
 *     a different principal from the preparer (and finance differs from HR);
 *   * GL_POSTED requires a referenced Finance OS journal;
 *   * REVERSED requires a reversal reference and timestamp;
 *   * line arithmetic (net = gross - deductionTotal) is validated on write and
 *     enforced by the database;
 *   * statutory deductions link to reproducible tax_determinations.
 *
 * Sensitive employee/payroll data: the tables are RESTRICTED-classified and
 * tenant-RLS scoped; permission-layer least privilege (payroll:*) is the
 * runtime's authorization filter — this module never bypasses it.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { payrollRunLines, payrollRuns, taxDeterminations } from "@/db/schema";
import { withAuditTransaction } from "@/lib/audit";

export const PAYROLL_CONTROL_VERSION = "payroll-controls-1.0.0";

export type PayrollAction =
  | "PREPARE"
  | "REVIEW"
  | "HR_AUTHORIZE"
  | "FINANCE_AUTHORIZE"
  | "PAY"
  | "REMIT"
  | "POST_TO_GL"
  | "REVERSE";

const NEXT_STATE: Record<PayrollAction, string | null> = {
  PREPARE: "PREPARED",
  REVIEW: "REVIEWED",
  HR_AUTHORIZE: "HR_AUTHORIZED",
  FINANCE_AUTHORIZE: "FINANCE_AUTHORIZED",
  PAY: "PAID",
  REMIT: "REMITTED",
  POST_TO_GL: "GL_POSTED",
  REVERSE: "REVERSED",
};

const LEGAL_FROM: Record<PayrollAction, string[]> = {
  PREPARE: ["PREPARATION"],
  REVIEW: ["PREPARED"],
  HR_AUTHORIZE: ["REVIEWED"],
  FINANCE_AUTHORIZE: ["HR_AUTHORIZED"],
  PAY: ["FINANCE_AUTHORIZED"],
  REMIT: ["PAID"],
  POST_TO_GL: ["REMITTED"],
  REVERSE: [
    "PREPARATION",
    "PREPARED",
    "REVIEWED",
    "HR_AUTHORIZED",
    "FINANCE_AUTHORIZED",
    "PAID",
    "REMITTED",
    "GL_POSTED",
  ],
};

export async function createPayrollRun(input: {
  tenantId: string;
  legalEntityId: string;
  periodCode: string;
  currency: string;
  preparedBy: string;
}): Promise<{ id: string; status: "PREPARATION" }> {
  const id = `PR_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return withAuditTransaction(
    async (tx) => {
      await tx.insert(payrollRuns).values({
        id,
        tenantId: input.tenantId,
        legalEntityId: input.legalEntityId,
        periodCode: input.periodCode,
        currency: input.currency,
        status: "PREPARATION",
        preparedBy: input.preparedBy,
      });
      return { id, status: "PREPARATION" as const };
    },
    (r) => ({
      tenantId: input.tenantId,
      actorUserId: input.preparedBy,
      action: "PAYROLL_RUN_CREATED",
      objectType: "payroll_run",
      objectId: r.id,
      outcome: "SUCCESS",
      reason: `Payroll run for ${input.legalEntityId} / ${input.periodCode} opened in PREPARATION.`,
    }),
  );
}

export async function addPayrollLine(input: {
  payrollRunId: string;
  employeeId: string;
  assignmentId?: string | null;
  gross: string;
  deductions: Record<string, string>;
  taxDeterminationId?: string | null;
}): Promise<{ id: string; net: string }> {
  const deductionTotal = Object.values(input.deductions).reduce(
    (sum, v) => sum + Number(v),
    0,
  );
  const net = (Number(input.gross) - deductionTotal).toFixed(2);
  if (Number(net) < 0) {
    throw new Error(`Net pay cannot be negative (gross ${input.gross}, deductions ${deductionTotal}).`);
  }
  const id = `PRL_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return withAuditTransaction(
    async (tx) => {
      const [run] = await tx
        .select()
        .from(payrollRuns)
        .where(eq(payrollRuns.id, input.payrollRunId))
        .limit(1);
      if (!run) throw new Error(`Payroll run ${input.payrollRunId} not found.`);
      if (run.status !== "PREPARATION") {
        throw new Error(`Payroll run ${input.payrollRunId} is ${run.status}; lines can only be added in PREPARATION.`);
      }
      if (input.taxDeterminationId) {
        const [det] = await tx
          .select()
          .from(taxDeterminations)
          .where(eq(taxDeterminations.id, input.taxDeterminationId))
          .limit(1);
        if (!det) throw new Error(`Tax determination ${input.taxDeterminationId} not found.`);
      }
      await tx.insert(payrollRunLines).values({
        id,
        payrollRunId: input.payrollRunId,
        employeeId: input.employeeId,
        assignmentId: input.assignmentId ?? null,
        gross: input.gross,
        deductions: input.deductions,
        deductionTotal: deductionTotal.toFixed(2),
        net,
        taxDeterminationId: input.taxDeterminationId ?? null,
        reviewStatus: "PENDING",
      });
      return { id, net, tenantId: run.tenantId };
    },
    (r) => ({
      tenantId: r.tenantId,
      actorUserId: "PAYROLL_PREPARER",
      action: "PAYROLL_LINE_ADDED",
      objectType: "payroll_run_line",
      objectId: r.id,
      outcome: "SUCCESS",
      reason: `Line added to ${input.payrollRunId}; net ${r.net}.`,
    }),
  );
}

export type TransitionResult = {
  id: string;
  status: string;
};

/**
 * Walk the payroll run through its control chain. Each step records the
 * acting principal; the DB CHECK constraints independently enforce that the
 * reviewer/HR/finance approvers differ from each other and the preparer.
 */
export async function transitionPayrollRun(input: {
  payrollRunId: string;
  action: PayrollAction;
  actor: string;
  glJournalId?: string | null;
  reversalRef?: string | null;
  reconciliationRef?: string | null;
}): Promise<TransitionResult> {
  return withAuditTransaction(
    async (tx) => {
      const [run] = await tx
        .select()
        .from(payrollRuns)
        .where(eq(payrollRuns.id, input.payrollRunId))
        .limit(1);
      if (!run) throw new Error(`Payroll run ${input.payrollRunId} not found.`);
      if (!LEGAL_FROM[input.action].includes(run.status)) {
        throw new Error(
          `Illegal payroll transition: ${input.action} from ${run.status} (allowed from ${LEGAL_FROM[input.action].join("/")}).`,
        );
      }
      // Segregation of duties.
      if (input.action === "REVIEW" && input.actor === run.preparedBy) {
        throw new Error("Segregation of duties: the preparer cannot review their own payroll run.");
      }
      if (input.action === "HR_AUTHORIZE" && input.actor === run.preparedBy) {
        throw new Error("Segregation of duties: the preparer cannot HR-authorize their own payroll run.");
      }
      if (
        input.action === "FINANCE_AUTHORIZE" &&
        (input.actor === run.preparedBy || input.actor === run.hrAuthorizedBy)
      ) {
        throw new Error(
          "Segregation of duties: the finance authorizer must differ from the preparer and the HR authorizer.",
        );
      }
      if (input.action === "POST_TO_GL" && !input.glJournalId) {
        throw new Error("GL_POSTED requires a referenced Finance OS journal (glJournalId).");
      }
      if (input.action === "REVERSE" && !input.reversalRef) {
        throw new Error("REVERSED requires a reversal reference; corrections never vanish silently.");
      }

      const now = new Date();
      const patch: Partial<typeof payrollRuns.$inferInsert> = {
        status: NEXT_STATE[input.action] as string,
      };
      switch (input.action) {
        case "PREPARE":
          patch.preparedAt = now;
          break;
        case "REVIEW":
          patch.reviewedBy = input.actor;
          patch.reviewedAt = now;
          break;
        case "HR_AUTHORIZE":
          patch.hrAuthorizedBy = input.actor;
          patch.hrAuthorizedAt = now;
          break;
        case "FINANCE_AUTHORIZE":
          patch.financeAuthorizedBy = input.actor;
          patch.financeAuthorizedAt = now;
          break;
        case "PAY":
          patch.paidBy = input.actor;
          patch.paidAt = now;
          break;
        case "REMIT":
          patch.remittedAt = now;
          break;
        case "POST_TO_GL":
          patch.glJournalId = input.glJournalId ?? null;
          patch.glPostedAt = now;
          patch.reconciliationRef = input.reconciliationRef ?? null;
          break;
        case "REVERSE":
          patch.reversalRef = input.reversalRef ?? null;
          patch.reversedAt = now;
          break;
      }
      await tx.update(payrollRuns).set(patch).where(eq(payrollRuns.id, input.payrollRunId));
      return { id: input.payrollRunId, status: patch.status as string, tenantId: run.tenantId };
    },
    (r) => ({
      tenantId: r.tenantId,
      actorUserId: input.actor,
      action: `PAYROLL_${input.action}`,
      objectType: "payroll_run",
      objectId: r.id,
      outcome: "SUCCESS",
      reason: `Payroll run ${r.id} -> ${r.status}.`,
    }),
  );
}

export type PayrollReconciliation = {
  runId: string;
  linesTotal: { gross: string; deductionTotal: string; net: string };
  runTotals: { gross: string; deductionTotal: string; net: string };
  totalsAgree: boolean;
  unreviewedLines: number;
  linesMissingTaxDetermination: number;
};

/** Payroll-to-GL reconciliation inputs: totals, review state, tax linkage. */
export async function reconcilePayrollRun(payrollRunId: string): Promise<PayrollReconciliation> {
  const [run] = await db
    .select()
    .from(payrollRuns)
    .where(eq(payrollRuns.id, payrollRunId))
    .limit(1);
  if (!run) throw new Error(`Payroll run ${payrollRunId} not found.`);
  const lines = await db
    .select()
    .from(payrollRunLines)
    .where(eq(payrollRunLines.payrollRunId, payrollRunId));

  const sum = (f: (l: (typeof lines)[number]) => number) =>
    lines.reduce((acc, l) => acc + f(l), 0).toFixed(2);
  const linesTotal = {
    gross: sum((l) => Number(l.gross)),
    deductionTotal: sum((l) => Number(l.deductionTotal)),
    net: sum((l) => Number(l.net)),
  };
  const runTotals = {
    gross: Number(run.grossTotal).toFixed(2),
    deductionTotal: Number(run.deductionTotal).toFixed(2),
    net: Number(run.netTotal).toFixed(2),
  };
  return {
    runId: payrollRunId,
    linesTotal,
    runTotals,
    totalsAgree:
      linesTotal.gross === runTotals.gross &&
      linesTotal.deductionTotal === runTotals.deductionTotal &&
      linesTotal.net === runTotals.net,
    unreviewedLines: lines.filter((l) => l.reviewStatus === "PENDING").length,
    linesMissingTaxDetermination: lines.filter((l) => !l.taxDeterminationId).length,
  };
}

/** Recompute and persist run totals from lines (preparation step). */
export async function finalizePayrollTotals(payrollRunId: string): Promise<{
  gross: string;
  deductionTotal: string;
  net: string;
}> {
  const rec = await reconcilePayrollRun(payrollRunId);
  await db
    .update(payrollRuns)
    .set({
      grossTotal: rec.linesTotal.gross,
      deductionTotal: rec.linesTotal.deductionTotal,
      netTotal: rec.linesTotal.net,
    })
    .where(eq(payrollRuns.id, payrollRunId));
  return rec.linesTotal;
}

/** Runs in a tenant (visibility is RLS-scoped at the database). */
export async function listPayrollRuns(tenantId: string): Promise<
  Array<{ id: string; status: string; periodCode: string; legalEntityId: string }>
> {
  const rows = await db
    .select()
    .from(payrollRuns)
    .where(
      and(eq(payrollRuns.tenantId, tenantId), inArray(payrollRuns.status, [
        "PREPARATION",
        "PREPARED",
        "REVIEWED",
        "HR_AUTHORIZED",
        "FINANCE_AUTHORIZED",
        "PAID",
        "REMITTED",
        "GL_POSTED",
        "REVERSED",
      ])),
    )
    .orderBy(sql`${payrollRuns.periodCode}`);
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    periodCode: r.periodCode,
    legalEntityId: r.legalEntityId,
  }));
}
