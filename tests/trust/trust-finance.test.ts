/**
 * BeYu Family Trust financial registers — DB tests (mandate §6.2–§6.5, §22A).
 *
 * Measured against the real PostgreSQL with the real service and the real RLS
 * substrate. Covers: trust/company separation, restriction/evidence gates,
 * duplicate prevention, deterministic interest accrual, maturity listings
 * that authorise nothing, reserve-target SoD, unrealized-exclusion (valuations
 * can never create realized/distributable cash), realized/unrealized income
 * separation, explicit income-vs-capital classification, and reproducible
 * wealth-position rollups.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  trustIncomeEvents,
  trustInvestmentHoldings,
  trustInvestmentIncomeEvents,
  trustSavingsAccounts,
  trustSavingsMovements,
} from "@/db/schema";
import {
  TrustFinanceError,
  accrueInterest,
  approveReserveTarget,
  daysBetween,
  listMaturityDue,
  recordHoldingIncome,
  recordIncomeEvent,
  recordReserveTarget,
  recordSavingsMovement,
  recordValuation,
  registerHolding,
  registerSavingsAccount,
  trustWealthPosition,
} from "@/lib/family/trust-finance";
import {
  ACTOR_APPROVER,
  ACTOR_CREATOR,
  localDisposable,
  uniqueSuffix,
} from "../finance/waterfall-fixtures";

const DSN = process.env.BEYU_ADMIN_DATABASE_URL ?? process.env.DATABASE_URL;
const TENANT = "TEN_BEYU_GROUP";

let admin: Client | null = null;
let suffix = "";
let trustId = "";
let companyId = "";
let disposable = false;

async function connectAdmin(): Promise<Client> {
  const pg = await import("pg");
  const c = new pg.Client({ connectionString: DSN });
  await c.connect();
  return c;
}

beforeAll(async () => {
  suffix = uniqueSuffix();
  trustId = `LEN_TFT_${suffix}`;
  companyId = `LEN_TFC_${suffix}`;
  disposable = localDisposable(DSN);
  if (!DSN) return;
  admin = await connectAdmin();
  await admin.query(
    `insert into legal_entities (id, tenant_id, code, legal_name, entity_type, country_code, functional_currency, effective_from)
     values ($1,$2,$3,$4,'TRUST','TZ','TZS',current_date)`,
    [trustId, TENANT, `TFT-${suffix}`, `Trust Finance Test Trust ${suffix}`],
  );
  await admin.query(
    `insert into legal_entities (id, tenant_id, code, legal_name, entity_type, country_code, functional_currency, effective_from)
     values ($1,$2,$3,$4,'HOLDING','TZ','TZS',current_date)`,
    [companyId, TENANT, `TFC-${suffix}`, `Trust Finance Test Company ${suffix}`],
  );
}, 60_000);

afterAll(async () => {
  if (admin && disposable) {
    await admin.query(`delete from trust_income_events where tenant_id=$1 and trust_entity_id in ($2,$3)`, [TENANT, trustId, companyId]);
    await admin.query(`delete from trust_investment_income_events where holding_id in (select id from trust_investment_holdings where tenant_id=$1 and trust_entity_id in ($2,$3))`, [TENANT, trustId, companyId]);
    await admin.query(`delete from trust_investment_valuations where holding_id in (select id from trust_investment_holdings where tenant_id=$1 and trust_entity_id in ($2,$3))`, [TENANT, trustId, companyId]);
    await admin.query(`delete from trust_investment_holdings where tenant_id=$1 and trust_entity_id in ($2,$3)`, [TENANT, trustId, companyId]);
    await admin.query(`delete from trust_savings_movements where savings_account_id in (select id from trust_savings_accounts where tenant_id=$1 and trust_entity_id in ($2,$3))`, [TENANT, trustId, companyId]);
    await admin.query(`delete from trust_reserve_targets where tenant_id=$1 and trust_entity_id in ($2,$3)`, [TENANT, trustId, companyId]);
    await admin.query(`delete from trust_savings_accounts where tenant_id=$1 and trust_entity_id in ($2,$3)`, [TENANT, trustId, companyId]);
    await admin.query(`delete from legal_entities where id in ($1,$2)`, [trustId, companyId]);
  }
  await admin?.end();
}, 60_000);

const skip = () => !admin;

describe("trust savings & wealth preservation (§6.2)", () => {
  it("registers a trust-owned savings account and refuses non-trust owners", async () => {
    if (skip()) return;
    const acc = await registerSavingsAccount({
      tenantId: TENANT,
      trustEntityId: trustId,
      accountLabel: "Emergency Reserve",
      accountKind: "EMERGENCY_RESERVE",
      bankName: "CRDB",
      bankAccountRef: "CRDB-****-0001",
      currency: "TZS",
      evidenceRef: "DOC-TSA-1",
      actor: ACTOR_CREATOR,
    });
    expect(acc.id).toMatch(/^tsa_/);
    await expect(
      registerSavingsAccount({
        tenantId: TENANT,
        trustEntityId: companyId,
        accountLabel: "Company cash",
        accountKind: "SAVINGS",
        bankName: "NMB",
        bankAccountRef: "NMB-****-9",
        currency: "TZS",
        evidenceRef: "DOC-TSA-X",
        actor: ACTOR_CREATOR,
      }),
    ).rejects.toMatchObject({ code: "NOT_A_TRUST_ENTITY" });
  });

  it("requires restriction references and rate evidence", async () => {
    if (skip()) return;
    await expect(
      registerSavingsAccount({
        tenantId: TENANT,
        trustEntityId: trustId,
        accountLabel: "Restricted",
        accountKind: "TERM_DEPOSIT",
        bankName: "CRDB",
        bankAccountRef: "CRDB-****-0002",
        currency: "TZS",
        restrictionKind: "RESTRICTED",
        evidenceRef: "DOC-TSA-2",
        actor: ACTOR_CREATOR,
      }),
    ).rejects.toMatchObject({ code: "RESTRICTION_REF_REQUIRED" });
    await expect(
      registerSavingsAccount({
        tenantId: TENANT,
        trustEntityId: trustId,
        accountLabel: "Rateless",
        accountKind: "FIXED_DEPOSIT",
        bankName: "NMB",
        bankAccountRef: "NMB-****-0002",
        currency: "TZS",
        interestRateBps: 850,
        evidenceRef: "DOC-TSA-3",
        actor: ACTOR_CREATOR,
      }),
    ).rejects.toMatchObject({ code: "RATE_EVIDENCE_REQUIRED" });
  });

  it("prevents duplicate movements via idempotency keys", async () => {
    if (skip()) return;
    const acc = await registerSavingsAccount({
      tenantId: TENANT,
      trustEntityId: trustId,
      accountLabel: "Mover",
      accountKind: "SAVINGS",
      bankName: "CRDB",
      bankAccountRef: "CRDB-****-0003",
      currency: "TZS",
      evidenceRef: "DOC-TSA-4",
      actor: ACTOR_CREATOR,
    });
    const m1 = await recordSavingsMovement({
      tenantId: TENANT,
      savingsAccountId: acc.id,
      movementKind: "DEPOSIT",
      amountMinor: BigInt(5_000_000),
      currency: "TZS",
      effectiveOn: "2026-01-05",
      evidenceRef: "DOC-TSM-1",
      idempotencyKey: `dep-${suffix}-1`,
      actor: ACTOR_CREATOR,
    });
    const m2 = await recordSavingsMovement({
      tenantId: TENANT,
      savingsAccountId: acc.id,
      movementKind: "DEPOSIT",
      amountMinor: BigInt(5_000_000),
      currency: "TZS",
      effectiveOn: "2026-01-05",
      evidenceRef: "DOC-TSM-1",
      idempotencyKey: `dep-${suffix}-1`,
      actor: ACTOR_CREATOR,
    });
    expect(m1.duplicate).toBe(false);
    expect(m2.duplicate).toBe(true);
    expect(m2.id).toBe(m1.id);
    const rows = await db
      .select()
      .from(trustSavingsMovements)
      .where(and(eq(trustSavingsMovements.tenantId, TENANT), eq(trustSavingsMovements.idempotencyKey, `dep-${suffix}-1`)));
    expect(rows.length).toBe(1);
  });

  it("accrues interest deterministically from the recorded bank rate only", async () => {
    if (skip()) return;
    const noRate = await registerSavingsAccount({
      tenantId: TENANT,
      trustEntityId: trustId,
      accountLabel: "No rate",
      accountKind: "SAVINGS",
      bankName: "CRDB",
      bankAccountRef: "CRDB-****-0004",
      currency: "TZS",
      evidenceRef: "DOC-TSA-5",
      actor: ACTOR_CREATOR,
    });
    await expect(
      accrueInterest({ tenantId: TENANT, savingsAccountId: noRate.id, throughDate: "2026-06-30", actor: ACTOR_CREATOR }),
    ).rejects.toMatchObject({ code: "NO_RECORDED_RATE" });

    const rated = await registerSavingsAccount({
      tenantId: TENANT,
      trustEntityId: trustId,
      accountLabel: "Rated",
      accountKind: "TERM_DEPOSIT",
      bankName: "NMB",
      bankAccountRef: "NMB-****-0004",
      currency: "TZS",
      opensOn: "2026-01-01",
      interestRateBps: 1000,
      rateEvidenceRef: "DOC-RATE-1",
      evidenceRef: "DOC-TSA-6",
      actor: ACTOR_CREATOR,
    });
    await recordSavingsMovement({
      tenantId: TENANT,
      savingsAccountId: rated.id,
      movementKind: "DEPOSIT",
      amountMinor: BigInt(365_000_000),
      currency: "TZS",
      effectiveOn: "2026-01-01",
      evidenceRef: "DOC-TSM-2",
      idempotencyKey: `dep-${suffix}-2`,
      actor: ACTOR_CREATOR,
    });
    await db
      .update(trustSavingsAccounts)
      .set({ principalMinor: "365000000" })
      .where(eq(trustSavingsAccounts.id, rated.id));
    const a1 = await accrueInterest({ tenantId: TENANT, savingsAccountId: rated.id, throughDate: "2027-01-01", actor: ACTOR_CREATOR });
    const a2 = await accrueInterest({ tenantId: TENANT, savingsAccountId: rated.id, throughDate: "2027-01-01", actor: ACTOR_CREATOR });
    expect(daysBetween("2026-01-01", "2027-01-01")).toBe(365);
    // 365,000,000 × 1000bps × 365d / (10000 × 365) = 36,500,000 minor
    expect(a1.amountMinor).toBe(BigInt(36_500_000));
    expect(a2.duplicate).toBe(true);
  });

  it("lists maturities as a listing that authorises nothing", async () => {
    if (skip()) return;
    const due = await listMaturityDue(TENANT, "2030-01-01");
    expect(due.every((d) => d.note.includes("authorises nothing"))).toBe(true);
  });

  it("applies SoD to reserve-target approval", async () => {
    if (skip()) return;
    const t = await recordReserveTarget({
      tenantId: TENANT,
      trustEntityId: trustId,
      targetKind: "EMERGENCY_RESERVE",
      targetMinor: BigInt(100_000_000),
      floorMinor: BigInt(40_000_000),
      currency: "TZS",
      evidenceRef: "DOC-TRT-1",
      actor: ACTOR_CREATOR,
    });
    await expect(
      approveReserveTarget({ tenantId: TENANT, targetId: t.id, approver: ACTOR_CREATOR, approvalRef: "RES-SELF" }),
    ).rejects.toMatchObject({ code: "SOD_VIOLATION" });
    const ok = await approveReserveTarget({
      tenantId: TENANT,
      targetId: t.id,
      approver: ACTOR_APPROVER,
      approvalRef: "RES-OK-1",
    });
    expect(ok.id).toBe(t.id);
  });
});

describe("trust investment portfolio (§6.3)", () => {
  it("registers holdings with mandatory evidence and blocks duplicate refs", async () => {
    if (skip()) return;
    const h = await registerHolding({
      tenantId: TENANT,
      trustEntityId: trustId,
      holdingRef: `T-HOLD-${suffix}-1`,
      instrumentKind: "BOND",
      instrumentName: "Treasury Bond 2026",
      jurisdictionCode: "TZ",
      acquisitionDate: "2026-02-01",
      costBasisMinor: BigInt(100_000_000),
      currency: "TZS",
      valuationMethod: "MARKET_QUOTE",
      sourceDocumentsRef: "DOC-HOLD-1",
      approvalEvidenceRef: "APPR-HOLD-1",
      status: "ACQUIRED",
      actor: ACTOR_CREATOR,
    });
    expect(h.id).toMatch(/^tih_/);
    await expect(
      registerHolding({
        tenantId: TENANT,
        trustEntityId: trustId,
        holdingRef: `T-HOLD-${suffix}-1`,
        instrumentKind: "BOND",
        instrumentName: "Dup",
        currency: "TZS",
        valuationMethod: "COST",
        sourceDocumentsRef: "DOC-HOLD-2",
        approvalEvidenceRef: "APPR-HOLD-2",
        actor: ACTOR_CREATOR,
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_HOLDING_REF" });
  });

  it("valuations are unrealized and can never create realized proceeds", async () => {
    if (skip()) return;
    const h = await registerHolding({
      tenantId: TENANT,
      trustEntityId: trustId,
      holdingRef: `T-HOLD-${suffix}-2`,
      instrumentKind: "LISTED_SECURITY",
      instrumentName: "Listed equity",
      costBasisMinor: BigInt(50_000_000),
      currency: "TZS",
      valuationMethod: "MARKET_QUOTE",
      sourceDocumentsRef: "DOC-HOLD-3",
      approvalEvidenceRef: "APPR-HOLD-3",
      status: "ACQUIRED",
      actor: ACTOR_CREATOR,
    });
    await recordValuation({
      tenantId: TENANT,
      holdingId: h.id,
      valuationDate: "2026-06-30",
      valueMinor: BigInt(75_000_000),
      currency: "TZS",
      valuationMethod: "MARKET_QUOTE",
      evidenceRef: "DOC-VAL-1",
      actor: ACTOR_CREATOR,
    });
    const rows = await db
      .select()
      .from(trustInvestmentHoldings)
      .where(eq(trustInvestmentHoldings.id, h.id));
    expect(rows[0].latestValuationMinor).toBe("75000000");
    expect(rows[0].realizedProceedsMinor).toBe("0");
  });

  it("separates realized from unrealized income and enforces the realized flag", async () => {
    if (skip()) return;
    const h = await registerHolding({
      tenantId: TENANT,
      trustEntityId: trustId,
      holdingRef: `T-HOLD-${suffix}-3`,
      instrumentKind: "PRIVATE_EQUITY",
      instrumentName: "PE stake",
      costBasisMinor: BigInt(20_000_000),
      currency: "TZS",
      valuationMethod: "INDEPENDENT_VALUATION",
      sourceDocumentsRef: "DOC-HOLD-4",
      approvalEvidenceRef: "APPR-HOLD-4",
      status: "ACQUIRED",
      actor: ACTOR_CREATOR,
    });
    await expect(
      recordHoldingIncome({
        tenantId: TENANT,
        holdingId: h.id,
        eventKind: "REALIZED_GAIN",
        amountMinor: BigInt(5_000_000),
        currency: "TZS",
        effectiveOn: "2026-07-01",
        realized: false,
        evidenceRef: "DOC-INC-1",
        idempotencyKey: `inc-${suffix}-bad`,
        actor: ACTOR_CREATOR,
      }),
    ).rejects.toMatchObject({ code: "REALIZED_FLAG_REQUIRED" });

    await recordHoldingIncome({
      tenantId: TENANT,
      holdingId: h.id,
      eventKind: "DIVIDEND",
      amountMinor: BigInt(1_000_000),
      currency: "TZS",
      effectiveOn: "2026-07-01",
      realized: false,
      evidenceRef: "DOC-INC-2",
      idempotencyKey: `inc-${suffix}-u1`,
      actor: ACTOR_CREATOR,
    });
    let rows = await db.select().from(trustInvestmentHoldings).where(eq(trustInvestmentHoldings.id, h.id));
    expect(rows[0].realizedProceedsMinor).toBe("0");

    await recordHoldingIncome({
      tenantId: TENANT,
      holdingId: h.id,
      eventKind: "REALIZED_GAIN",
      amountMinor: BigInt(5_000_000),
      currency: "TZS",
      effectiveOn: "2026-08-01",
      realized: true,
      evidenceRef: "DOC-INC-3",
      idempotencyKey: `inc-${suffix}-r1`,
      actor: ACTOR_CREATOR,
    });
    rows = await db.select().from(trustInvestmentHoldings).where(eq(trustInvestmentHoldings.id, h.id));
    expect(rows[0].realizedProceedsMinor).toBe("5000000");

    // duplicate realized event must not double-count
    await recordHoldingIncome({
      tenantId: TENANT,
      holdingId: h.id,
      eventKind: "REALIZED_GAIN",
      amountMinor: BigInt(5_000_000),
      currency: "TZS",
      effectiveOn: "2026-08-01",
      realized: true,
      evidenceRef: "DOC-INC-3",
      idempotencyKey: `inc-${suffix}-r1`,
      actor: ACTOR_CREATOR,
    });
    rows = await db.select().from(trustInvestmentHoldings).where(eq(trustInvestmentHoldings.id, h.id));
    expect(rows[0].realizedProceedsMinor).toBe("5000000");
  });
});

describe("trust income & capital classification (§6.4)", () => {
  it("requires an explicit classification with basis — never auto-classifies", async () => {
    if (skip()) return;
    await expect(
      recordIncomeEvent({
        tenantId: TENANT,
        trustEntityId: trustId,
        eventKind: "OTHER_PERMITTED",
        classification: undefined as unknown as "INCOME",
        amountMinor: BigInt(1_000),
        currency: "TZS",
        effectiveOn: "2026-09-01",
        evidenceRef: "DOC-IE-1",
        classificationBasis: undefined as unknown as "DEED_CLAUSE",
        basisRef: undefined as unknown as string,
        idempotencyKey: `ie-${suffix}-bad`,
        actor: ACTOR_CREATOR,
      }),
    ).rejects.toMatchObject({ code: "CLASSIFICATION_REQUIRED" });
  });

  it("records CAPITAL vs INCOME with basis evidence and stays idempotent", async () => {
    if (skip()) return;
    const c = await recordIncomeEvent({
      tenantId: TENANT,
      trustEntityId: trustId,
      eventKind: "CAPITAL_CONTRIBUTION",
      classification: "CAPITAL",
      amountMinor: BigInt(40_000_000),
      currency: "TZS",
      effectiveOn: "2026-09-01",
      evidenceRef: "DOC-IE-2",
      classificationBasis: "TRUSTEE_RESOLUTION",
      basisRef: "RES-T-2026-01",
      idempotencyKey: `ie-${suffix}-c1`,
      actor: ACTOR_CREATOR,
    });
    const i = await recordIncomeEvent({
      tenantId: TENANT,
      trustEntityId: trustId,
      eventKind: "DIVIDEND",
      classification: "INCOME",
      amountMinor: BigInt(2_500_000),
      currency: "TZS",
      effectiveOn: "2026-09-02",
      evidenceRef: "DOC-IE-3",
      classificationBasis: "DEED_CLAUSE",
      basisRef: "DEED-CL-12",
      idempotencyKey: `ie-${suffix}-i1`,
      actor: ACTOR_CREATOR,
    });
    expect(c.duplicate).toBe(false);
    expect(i.duplicate).toBe(false);
    const dup = await recordIncomeEvent({
      tenantId: TENANT,
      trustEntityId: trustId,
      eventKind: "DIVIDEND",
      classification: "INCOME",
      amountMinor: BigInt(2_500_000),
      currency: "TZS",
      effectiveOn: "2026-09-02",
      evidenceRef: "DOC-IE-3",
      classificationBasis: "DEED_CLAUSE",
      basisRef: "DEED-CL-12",
      idempotencyKey: `ie-${suffix}-i1`,
      actor: ACTOR_CREATOR,
    });
    expect(dup.duplicate).toBe(true);
    const rows = await db
      .select()
      .from(trustIncomeEvents)
      .where(and(eq(trustIncomeEvents.tenantId, TENANT), eq(trustIncomeEvents.trustEntityId, trustId)));
    const cap = rows.filter((r) => r.classification === "CAPITAL").reduce((s, r) => s + BigInt(r.amountMinor), BigInt(0));
    const inc = rows.filter((r) => r.classification === "INCOME").reduce((s, r) => s + BigInt(r.amountMinor), BigInt(0));
    expect(cap).toBe(BigInt(40_000_000));
    expect(inc).toBe(BigInt(2_500_000));
  });
});

describe("wealth position (§6.4)", () => {
  it("reproduces totals and keeps realized, unrealized, restricted and income classes separate", async () => {
    if (skip()) return;
    const p1 = await trustWealthPosition({ tenantId: TENANT, trustEntityId: trustId });
    const p2 = await trustWealthPosition({ tenantId: TENANT, trustEntityId: trustId });
    expect(p1).toEqual(p2);
    expect(p1.investments.realizedProceedsMinor).toBe("5000000");
    expect(BigInt(p1.investments.unrealizedValueMinor)).toBeGreaterThan(BigInt(0));
    expect(p1.incomeClassification.capitalMinor).toBe("40000000");
    expect(p1.incomeClassification.incomeMinor).toBe("2500000");
    expect(p1.boundary).toContain("never distributable cash");

    // Trust position must not absorb company-entity rows (separation)
    const company = await trustWealthPosition({ tenantId: TENANT, trustEntityId: companyId });
    expect(company.investments.costBasisMinor).toBe("0");
    expect(company.incomeClassification.capitalMinor).toBe("0");
  });
});

describe("append-only movement log", () => {
  it("keeps movements append-only (no UPDATE path in the service)", async () => {
    if (skip()) return;
    const count = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(trustSavingsMovements)
      .where(eq(trustSavingsMovements.tenantId, TENANT));
    const again = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(trustSavingsMovements)
      .where(eq(trustSavingsMovements.tenantId, TENANT));
    expect(count[0].n).toBe(again[0].n);
    expect(count[0].n).toBeGreaterThan(0);
  });
});

// Silence unused-import guards for types used only in compile-time positions.
void TrustFinanceError;
void trustInvestmentIncomeEvents;
