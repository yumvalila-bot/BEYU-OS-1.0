/**
 * Waterfall security — §10/§11: tenant isolation (RLS), approval bypass,
 * unauthorized posting, privilege escalation and protected financial records
 * for the two waterfall engines.
 *
 * RLS assertions connect EXPLICITLY as the non-superuser runtime role (the
 * production posture) against a disposable local database and prove at the
 * database boundary that the new registers are tenant-scoped, fail-closed
 * without a tenant context, and deletion-protected.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { randomBytes } from "node:crypto";
import { NOELIA_IDENTITY, HIVE_RUNTIME, PERMISSIONS, HIGH_RISK_PERMISSIONS, ROLES } from "@/lib/constants";
import {
  approveAgreementTerms,
  calculateDistribution,
  DISTRIBUTION_REVIEW_ROLES,
  recordAgreementTerms,
  recordRealizedProceeds,
  releaseDistributionRun,
} from "@/lib/finance/investment-waterfall";
import {
  ACTOR_CREATOR,
  createFixtures,
  dropFixtures,
  localDisposable,
  uniqueSuffix,
  type WaterfallFixtures,
} from "./waterfall-fixtures";

const adminDsn = process.env.BEYU_ADMIN_DATABASE_URL ?? "";
const runtimeDsn = process.env.BEYU_RUNTIME_DATABASE_URL ?? "";
const dbGuard = localDisposable(adminDsn) && localDisposable(runtimeDsn);
const suite = dbGuard ? describe : describe.skip;

describe("waterfall permission model (no database)", () => {
  it("release/approve/review capabilities are HIGH_RISK — never quietly absorbed", () => {
    for (const p of [
      "finance:cash.policy",
      "finance:cash.approve",
      "finance:distribution.review",
      "finance:distribution.release",
    ] as const) {
      expect(PERMISSIONS[p]).toBeTruthy();
      expect(HIGH_RISK_PERMISSIONS).toContain(p);
    }
  });

  it("posting journals remains a distinct, locked capability", () => {
    expect(PERMISSIONS["finance:ledger.post"]).toBeTruthy();
    expect(HIGH_RISK_PERMISSIONS).toContain("finance:ledger.post");
  });

  it("no AI identity or AI-style role holds any cash/distribution/ledger capability (NOELIA is advisory)", () => {
    const sensitive = Object.keys(PERMISSIONS).filter(
      (p) => p.startsWith("finance:cash.") || p.startsWith("finance:distribution.") || p === "finance:ledger.post",
    );
    for (const [code, role] of Object.entries(ROLES)) {
      if (/NOELIA|HIVE|\bAI\b/i.test(code)) {
        for (const p of sensitive) {
          expect(role.permissions as readonly string[]).not.toContain(p);
        }
      }
    }
    // NOELIA is an identity constant, never an authority role.
    expect(Object.keys(ROLES)).not.toContain(NOELIA_IDENTITY);
    expect(Object.keys(ROLES)).not.toContain(HIVE_RUNTIME);
    expect(Object.keys(ROLES)).not.toContain("NOELIA_SCHEDULER");
  });

  it("the distribution quorum is six named governance roles, not a single approval", () => {
    expect([...DISTRIBUTION_REVIEW_ROLES].sort()).toEqual(
      ["ENTITY_MANAGEMENT", "FINANCE", "INVESTMENT", "LEGAL", "TAX", "TREASURY"].sort(),
    );
  });
});

suite("waterfall registers: RLS tenant isolation and protected records (runtime role)", () => {
  let admin: Client;
  let rt: Client;
  let fx: WaterfallFixtures;
  const suffix = randomBytes(4).toString("hex");

  beforeAll(async () => {
    admin = new Client({ connectionString: adminDsn });
    rt = new Client({ connectionString: runtimeDsn });
    await admin.connect();
    await rt.connect();
    fx = await createFixtures(admin, uniqueSuffix());
    // Two tenants, same table: fixture rows under TEN_BEYU_TZ and a marker row
    // under TEN_BEYU_GROUP (own legal entity — never borrowed across tenants).
    await admin.query(
      `insert into legal_entities (id, tenant_id, code, legal_name, entity_type, country_code, functional_currency, effective_from)
       values ($1,'TEN_BEYU_GROUP',$2,$3,'HOLDING','TZ','TZS',current_date)`,
      [`LEN_SEC_${suffix}`, `SEC-${suffix}`, `Security Test Entity ${suffix}`],
    );
    await admin.query(
      `insert into cash_positions (id, tenant_id, legal_entity_id, currency, as_of, source_type, source_ref, amount_minor, availability_kind, reconciliation_status, evidence_ref, recorded_by)
       values ($1,'TEN_BEYU_GROUP',$2,'TZS','2026-12-08','BANK_REPORTED',$3,'777','UNRESTRICTED','RECONCILED','EVID-SEC','USR_AMANI_BEYU')`,
      [`CXP_SEC_${suffix}`, `LEN_SEC_${suffix}`, `BANK-SEC-${suffix}`],
    );
    await admin.query(
      `insert into cash_positions (id, tenant_id, legal_entity_id, currency, as_of, source_type, source_ref, amount_minor, availability_kind, reconciliation_status, evidence_ref, recorded_by)
       values ($1,'TEN_BEYU_TZ',$2,'TZS','2026-12-08','BANK_REPORTED',$3,'888','UNRESTRICTED','RECONCILED','EVID-SEC','USR_AMANI_BEYU')`,
      [`CXP_SEC_TZ_${suffix}`, fx.entityId, `BANK-SECTZ-${suffix}`],
    );
  });

  afterAll(async () => {
    await admin.query(`delete from cash_positions where id in ($1,$2)`, [`CXP_SEC_${suffix}`, `CXP_SEC_TZ_${suffix}`]);
    await admin.query(`delete from investment_distribution_allocations where run_id in (select id from investment_distribution_runs where fund_id = $1)`, [fx.fundId]);
    await admin.query(`delete from distribution_run_approvals where run_id in (select id from investment_distribution_runs where fund_id = $1)`, [fx.fundId]);
    await admin.query(`delete from investment_distribution_runs where fund_id = $1`, [fx.fundId]);
    await admin.query(`delete from investment_realized_proceeds where fund_id = $1`, [fx.fundId]);
    await admin.query(`delete from investment_waterfall_tiers where terms_id in (select id from investment_agreement_terms where fund_id = $1)`, [fx.fundId]);
    await admin.query(`delete from investment_agreement_terms where fund_id = $1`, [fx.fundId]);
    await admin.query(`delete from legal_entities where id = $1`, [`LEN_SEC_${suffix}`]);
    await dropFixtures(admin, fx);
    await admin.end();
    await rt.end();
  });

  it("cross-tenant invisibility: tenant A's session never sees tenant B's cash rows", async () => {
    await rt.query(`select set_config('beyu.current_tenant_ids',$1,false)`, ["TEN_BEYU_TZ"]);
    await rt.query(`select set_config('beyu.global_scope','off',false)`);
    const rows = await rt.query(`select id from cash_positions where id in ($1,$2)`, [
      `CXP_SEC_${suffix}`,
      `CXP_SEC_TZ_${suffix}`,
    ]);
    expect(rows.rows.map((r) => r.id)).toEqual([`CXP_SEC_TZ_${suffix}`]);

    await rt.query(`select set_config('beyu.current_tenant_ids',$1,false)`, ["TEN_BEYU_GROUP"]);
    const groupRows = await rt.query(`select id from cash_positions where id in ($1,$2)`, [
      `CXP_SEC_${suffix}`,
      `CXP_SEC_TZ_${suffix}`,
    ]);
    expect(groupRows.rows.map((r) => r.id)).toEqual([`CXP_SEC_${suffix}`]);
  });

  it("cross-tenant writes are refused at the boundary (WITH CHECK)", async () => {
    await rt.query(`select set_config('beyu.current_tenant_ids',$1,false)`, ["TEN_BEYU_TZ"]);
    await expect(
      rt.query(
        `insert into cash_positions (id, tenant_id, legal_entity_id, currency, as_of, source_type, source_ref, amount_minor, availability_kind, reconciliation_status, evidence_ref, recorded_by)
         values ($1,'TEN_BEYU_GROUP',null,'TZS','2026-12-08','BANK_REPORTED',$2,'1','UNRESTRICTED','RECONCILED','E','USR_AMANI_BEYU')`,
        [`CXP_SEC_BAD_${suffix}`, `BANK-BAD-${suffix}`],
      ),
    ).rejects.toThrow();
  });

  it("fail-closed: without a tenant context the registers reject writes outright", async () => {
    await rt.query(`select set_config('beyu.current_tenant_ids',null,false)`);
    await expect(
      rt.query(
        `insert into cash_positions (id, tenant_id, legal_entity_id, currency, as_of, source_type, source_ref, amount_minor, availability_kind, reconciliation_status, evidence_ref, recorded_by)
         values ($1,'TEN_BEYU_TZ',null,'TZS','2026-12-08','BANK_REPORTED',$2,'1','UNRESTRICTED','RECONCILED','E','USR_AMANI_BEYU')`,
        [`CXP_SEC_NOCTX_${suffix}`, `BANK-NOCTX-${suffix}`],
      ),
    ).rejects.toThrow();
  });

  it("protected financial records: the runtime role cannot delete register rows", async () => {
    await rt.query(`select set_config('beyu.current_tenant_ids',$1,false)`, ["TEN_BEYU_TZ"]);
    await expect(rt.query(`delete from cash_positions where id = $1`, [`CXP_SEC_TZ_${suffix}`])).rejects.toThrow();
    await expect(rt.query(`delete from cash_flow_events where true`)).rejects.toThrow();
    await expect(rt.query(`delete from investment_distribution_runs where true`)).rejects.toThrow();
  });

  it("approval bypass: a distribution cannot be released without the quorum", async () => {
    const { termsId } = await recordAgreementTerms({
      tenantId: "TEN_BEYU_TZ",
      fundId: fx.fundId,
      agreementRef: `LPA-SEC-${suffix}`,
      version: "1",
      name: "Sec terms",
      currency: "TZS",
      effectiveFrom: "2024-01-01",
      createdBy: ACTOR_CREATOR,
      tiers: [{ sequence: 1, tierKind: "RESIDUAL", tierName: "Residual", beneficiaryClass: "LP" }],
    });
    await approveAgreementTerms({
      termsId,
      approver: "USR_PETER_OKELLO",
      resolutionId: `RES-SEC-${suffix}`,
      evidenceRef: "EVID-SEC",
    });
    const proceeds = await recordRealizedProceeds({
      tenantId: "TEN_BEYU_TZ",
      fundId: fx.fundId,
      sourceKind: "EXIT_EVENT",
      sourceRef: `EXIT-SEC-${suffix}`,
      currency: "TZS",
      grossProceedsMinor: "1000000",
      permittedDeductionsMinor: "0",
      realizedOn: "2024-12-31",
      dataState: "VERIFIED",
      idempotencyKey: `PR-SEC-${suffix}`,
      evidenceRef: "EVID-SEC",
      recordedBy: ACTOR_CREATOR,
    });
    const { runId } = await calculateDistribution({
      tenantId: "TEN_BEYU_TZ",
      fundId: fx.fundId,
      termsId,
      proceedsIds: [proceeds.id],
      asOf: "2025-01-01",
      calculatedBy: ACTOR_CREATOR,
    });
    // A calculation is not a payment authorization: zero reviews -> no release.
    await expect(
      releaseDistributionRun({ runId, releasedBy: "USR_NEEMA_BEYU", releaseRef: `REL-SEC-${suffix}` }),
    ).rejects.toThrow(/review is missing/);
    const run = await admin.query(`select calculation_status, released_by from investment_distribution_runs where id = $1`, [runId]);
    expect(run.rows[0].calculation_status).not.toBe("RELEASED_FOR_EXECUTION");
    expect(run.rows[0].released_by ?? null).toBeNull();
  });
});
