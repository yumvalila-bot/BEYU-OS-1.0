/**
 * Trust beneficiary distribution administration — DB tests (mandate §6.5,
 * §22A: beneficiary eligibility, income/capital classification, distribution
 * limits, duplicate distribution prevention, payment authorization, trustee
 * approvals).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { trustDistributionRequests } from "@/db/schema";
import {
  TrustDistributionError,
  calculateDistribution,
  correctDistribution,
  decideDistribution,
  listBeneficiaryDistributions,
  preparePayment,
  settleDistribution,
  submitDistributionRequest,
  verifyEligibility,
} from "@/lib/family/trust-beneficiary";
import { ACTOR_APPROVER, ACTOR_CREATOR, localDisposable, uniqueSuffix } from "../finance/waterfall-fixtures";

const DSN = process.env.BEYU_ADMIN_DATABASE_URL ?? process.env.DATABASE_URL;
const TENANT = "TEN_BEYU_GROUP";

let admin: Client | null = null;
let suffix = "";
let trustId = "";
let beneficiaryId = "";
let beneficiary2Id = "";
let disposable = false;

beforeAll(async () => {
  suffix = uniqueSuffix();
  trustId = `LEN_TDT_${suffix}`;
  disposable = localDisposable(DSN);
  if (!DSN) return;
  const pg = await import("pg");
  admin = new pg.Client({ connectionString: DSN });
  await admin.connect();
  await admin.query(
    `insert into legal_entities (id, tenant_id, code, legal_name, entity_type, country_code, functional_currency, effective_from)
     values ($1,$2,$3,$4,'TRUST','TZ','TZS',current_date)`,
    [trustId, TENANT, `TDT-${suffix}`, `Beneficiary Test Trust ${suffix}`],
  );
  await admin.query(
    `insert into parties (id, type, display_name) values ($1,'PERSON',$2)`,
    [`PTY_TDF_${suffix}`, `Beneficiary Test Family ${suffix}`],
  );
  await admin.query(
    `insert into families (id, tenant_id, party_id, code, display_name) values ($1,$2,$3,$4,$5)`,
    [`FAM_TDB_${suffix}`, TENANT, `PTY_TDF_${suffix}`, `FAM-${suffix}`, `Beneficiary Test Family ${suffix}`],
  );
  for (const [pid, fm, ben, name] of [
    [`PTY_TDB1_${suffix}`, `FM_TDB1_${suffix}`, `BEN_TDB1_${suffix}`, `Beneficiary One ${suffix}`],
    [`PTY_TDB2_${suffix}`, `FM_TDB2_${suffix}`, `BEN_TDB2_${suffix}`, `Beneficiary Two ${suffix}`],
  ] as const) {
    await admin.query(
      `insert into parties (id, type, display_name) values ($1,'PERSON',$2)`,
      [pid, name],
    );
    await admin.query(
      `insert into family_members (id, tenant_id, party_id, family_id, family_line, branch, generation) values ($1,$2,$3,$4,'TEST','MAIN',2)`,
      [fm, TENANT, pid, `FAM_TDB_${suffix}`],
    );
    await admin.query(
      `insert into beneficiaries (id, tenant_id, family_member_id, trust_entity_id, beneficiary_class, eligibility, eligibility_rationale, effective_from)
       values ($1,$2,$3,$4,'PRIMARY','ELIGIBLE','test fixture',current_date)`,
      [ben, TENANT, fm, trustId],
    );
    if (ben.startsWith("BEN_TDB1")) beneficiaryId = ben;
    else beneficiary2Id = ben;
  }
}, 60_000);

afterAll(async () => {
  if (admin && disposable) {
    await admin.query(`delete from trust_distribution_requests where tenant_id=$1 and trust_entity_id=$2`, [TENANT, trustId]);
    await admin.query(`delete from beneficiaries where tenant_id=$1 and trust_entity_id=$2`, [TENANT, trustId]);
    await admin.query(`delete from family_members where id in ($1,$2)`, [`FM_TDB1_${suffix}`, `FM_TDB2_${suffix}`]);
    await admin.query(`delete from families where id=$1`, [`FAM_TDB_${suffix}`]);
    await admin.query(`delete from parties where id in ($1,$2,$3)`, [`PTY_TDB1_${suffix}`, `PTY_TDB2_${suffix}`, `PTY_TDF_${suffix}`]);
    await admin.query(`delete from legal_entities where id=$1`, [trustId]);
  }
  await admin?.end();
}, 60_000);

const skip = () => !admin;

async function submit(extra: Record<string, unknown> = {}, ref = `TDR-${suffix}-A`) {
  return submitDistributionRequest({
    tenantId: TENANT,
    trustEntityId: trustId,
    requestRef: ref,
    beneficiaryId,
    requestKind: "INCOME",
    distributionCategory: "PERIODIC_INCOME_DISTRIBUTION",
    incomeCapitalClass: "INCOME",
    legalBasis: "Trust deed cl. 12 — periodic income distribution",
    deedClauseOrPolicyRef: "DEED-CL-12",
    currency: "TZS",
    recordedBy: ACTOR_CREATOR,
    ...extra,
  });
}

describe("trust beneficiary distribution lifecycle (§6.5)", () => {
  it("runs request → verified → calculated → approved → prepared → settled with evidence at each gate", async () => {
    if (skip()) return;
    const r = await submit({}, `TDR-${suffix}-L1`);
    expect(r.id).toMatch(/^tdr_/);
    await verifyEligibility({ tenantId: TENANT, requestId: r.id, verified: true, eligibilityEvidenceRef: "ELIG-1", actor: ACTOR_CREATOR });
    const calc = await calculateDistribution({
      tenantId: TENANT,
      requestId: r.id,
      availableFundsMinor: BigInt(10_000_000),
      calculatedAmountMinor: BigInt(2_500_000),
      calculationNote: "25% of period income per policy",
      withholdingMinor: BigInt(250_000),
      actor: ACTOR_CREATOR,
    });
    expect(calc.authorization).toContain("not payment authorization");
    await decideDistribution({ tenantId: TENANT, requestId: r.id, approve: true, approver: ACTOR_APPROVER, approvalRef: "APPR-1", actor: ACTOR_APPROVER });
    await preparePayment({ tenantId: TENANT, requestId: r.id, paymentAuthorizationRef: "PAYAUTH-1", actor: ACTOR_CREATOR });
    const settled = await settleDistribution({
      tenantId: TENANT,
      requestId: r.id,
      bankReference: "CRDB-TX-1",
      settlementEvidenceRef: "STMT-1",
      settledAmountMinor: BigInt(2_500_000),
      actor: ACTOR_CREATOR,
    });
    expect(settled.status).toBe("SETTLED");
    const rows = await db.select().from(trustDistributionRequests).where(eq(trustDistributionRequests.id, r.id));
    expect(rows[0].bankReference).toBe("CRDB-TX-1");
    expect(rows[0].settlementEvidenceRef).toBe("STMT-1");
    // settlement is idempotent
    const again = await settleDistribution({
      tenantId: TENANT,
      requestId: r.id,
      bankReference: "CRDB-TX-1",
      settlementEvidenceRef: "STMT-1",
      settledAmountMinor: BigInt(2_500_000),
      actor: ACTOR_CREATOR,
    });
    expect(again.duplicate).toBe(true);
  });

  it("refuses duplicate request refs", async () => {
    if (skip()) return;
    await submit({}, `TDR-${suffix}-DUP`);
    await expect(submit({}, `TDR-${suffix}-DUP`)).rejects.toMatchObject({ code: "DUPLICATE_REQUEST_REF" });
  });

  it("prevents over-distribution above available funds", async () => {
    if (skip()) return;
    const r = await submit({}, `TDR-${suffix}-OD`);
    await verifyEligibility({ tenantId: TENANT, requestId: r.id, verified: true, eligibilityEvidenceRef: "ELIG-2", actor: ACTOR_CREATOR });
    await expect(
      calculateDistribution({
        tenantId: TENANT,
        requestId: r.id,
        availableFundsMinor: BigInt(1_000_000),
        calculatedAmountMinor: BigInt(2_000_000),
        calculationNote: "too much",
        actor: ACTOR_CREATOR,
      }),
    ).rejects.toMatchObject({ code: "OVER_DISTRIBUTION" });
  });

  it("separates calculation from authorization and enforces state order", async () => {
    if (skip()) return;
    const r = await submit({}, `TDR-${suffix}-S1`);
    await expect(
      calculateDistribution({
        tenantId: TENANT,
        requestId: r.id,
        availableFundsMinor: BigInt(5_000_000),
        calculatedAmountMinor: BigInt(1_000_000),
        calculationNote: "skip eligibility",
        actor: ACTOR_CREATOR,
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });
    await expect(
      preparePayment({ tenantId: TENANT, requestId: r.id, paymentAuthorizationRef: "X", actor: ACTOR_CREATOR }),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });
  });

  it("applies maker-checker SoD to approval", async () => {
    if (skip()) return;
    const r = await submit({}, `TDR-${suffix}-S2`);
    await verifyEligibility({ tenantId: TENANT, requestId: r.id, verified: true, eligibilityEvidenceRef: "ELIG-3", actor: ACTOR_CREATOR });
    await calculateDistribution({
      tenantId: TENANT,
      requestId: r.id,
      availableFundsMinor: BigInt(5_000_000),
      calculatedAmountMinor: BigInt(1_000_000),
      calculationNote: "ok",
      actor: ACTOR_CREATOR,
    });
    await expect(
      decideDistribution({ tenantId: TENANT, requestId: r.id, approve: true, approver: ACTOR_CREATOR, approvalRef: "SELF", actor: ACTOR_CREATOR }),
    ).rejects.toMatchObject({ code: "SOD_VIOLATION" });
  });

  it("requires conflict declarations for discretionary kinds from submission", async () => {
    if (skip()) return;
    await expect(
      submit({ requestKind: "EMERGENCY", distributionCategory: "EMERGENCY_ASSISTANCE", incomeCapitalClass: "CAPITAL" }, `TDR-${suffix}-CF`),
    ).rejects.toMatchObject({ code: "CONFLICT_DECLARATION_REQUIRED" });
    const r = await submit(
      { requestKind: "EMERGENCY", distributionCategory: "EMERGENCY_ASSISTANCE", incomeCapitalClass: "CAPITAL", conflictDeclarationRef: "COI-1" },
      `TDR-${suffix}-CF2`,
    );
    expect(r.id).toMatch(/^tdr_/);
  });

  it("requires legal basis and deed/policy reference", async () => {
    if (skip()) return;
    await expect(
      submitDistributionRequest({
        tenantId: TENANT,
        trustEntityId: trustId,
        requestRef: `TDR-${suffix}-LB`,
        beneficiaryId,
        requestKind: "INCOME",
        distributionCategory: "X",
        incomeCapitalClass: "INCOME",
        legalBasis: "",
        deedClauseOrPolicyRef: "",
        currency: "TZS",
        recordedBy: ACTOR_CREATOR,
      }),
    ).rejects.toMatchObject({ code: "LEGAL_BASIS_REQUIRED" });
  });

  it("keeps beneficiary views to their own records and preserves corrections", async () => {
    if (skip()) return;
    const r = await submit({}, `TDR-${suffix}-C1`);
    await verifyEligibility({ tenantId: TENANT, requestId: r.id, verified: true, eligibilityEvidenceRef: "ELIG-4", actor: ACTOR_CREATOR });
    await calculateDistribution({
      tenantId: TENANT,
      requestId: r.id,
      availableFundsMinor: BigInt(4_000_000),
      calculatedAmountMinor: BigInt(4_000_000),
      calculationNote: "full period",
      actor: ACTOR_CREATOR,
    });
    await decideDistribution({ tenantId: TENANT, requestId: r.id, approve: true, approver: ACTOR_APPROVER, approvalRef: "APPR-2", actor: ACTOR_APPROVER });
    await preparePayment({ tenantId: TENANT, requestId: r.id, paymentAuthorizationRef: "PAYAUTH-2", actor: ACTOR_CREATOR });
    await settleDistribution({
      tenantId: TENANT,
      requestId: r.id,
      bankReference: "NMB-TX-9",
      settlementEvidenceRef: "STMT-9",
      settledAmountMinor: BigInt(4_000_000),
      actor: ACTOR_CREATOR,
    });
    const corr = await correctDistribution({
      tenantId: TENANT,
      requestId: r.id,
      correctionRef: `TDR-${suffix}-C1-REV`,
      reason: "overpayment reversed per trustee resolution RES-9",
      actor: ACTOR_APPROVER,
    });
    expect(corr.status).toBe("CORRECTED");
    const rows = await db
      .select()
      .from(trustDistributionRequests)
      .where(and(eq(trustDistributionRequests.tenantId, TENANT), eq(trustDistributionRequests.correctionOfId, r.id)));
    expect(rows.length).toBe(1);
    expect(rows[0].status).toBe("REQUESTED");
    const original = await db.select().from(trustDistributionRequests).where(eq(trustDistributionRequests.id, r.id));
    expect(original[0].status).toBe("CORRECTED");

    // beneficiary privacy: one beneficiary's view excludes the other's rows
    const own = await listBeneficiaryDistributions({ tenantId: TENANT, beneficiaryId });
    expect(own.every((x) => x.beneficiaryId === beneficiaryId)).toBe(true);
    const other = await listBeneficiaryDistributions({ tenantId: TENANT, beneficiaryId: beneficiary2Id });
    expect(other.length).toBe(0);
  });
});

void TrustDistributionError;
