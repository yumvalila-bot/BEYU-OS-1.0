/**
 * Shared fixtures for the Enterprise Cash Waterfall and Investment &
 * Distribution Waterfall suites. All ids are unique per run; cleanup is
 * children-first and unconditional in `afterAll`.
 */
import { randomBytes } from "node:crypto";
import type { Client } from "pg";

export const ACTOR_CREATOR = "USR_AMANI_BEYU";
export const ACTOR_APPROVER = "USR_PETER_OKELLO";
export const REVIEW_PRINCIPALS = [
  "USR_ASHA_NDULU", // FINANCE
  "USR_DAUDI_MOSHI", // TAX
  "USR_FATMA_JUMA", // LEGAL
  "USR_GRACE_KILELE", // INVESTMENT
  "USR_JOHN_MREMA", // ENTITY_MANAGEMENT
  "USR_JOSEPHINE_KIMARO", // TREASURY
] as const;
export const RELEASE_PRINCIPAL = "USR_NEEMA_BEYU";

export function uniqueSuffix(): string {
  return randomBytes(4).toString("hex");
}

export type WaterfallFixtures = {
  suffix: string;
  entityId: string;
  entityId2: string;
  fundId: string;
  lp1: string;
  lp2: string;
  gp: string;
};

export async function createFixtures(admin: Client, suffix: string): Promise<WaterfallFixtures> {
  const entityId = `LEN_WF_${suffix}`;
  const entityId2 = `LEN_WF2_${suffix}`;
  const fundId = `FUND_WF_${suffix}`;
  const lp1 = `PART_WF_LP1_${suffix}`;
  const lp2 = `PART_WF_LP2_${suffix}`;
  const gp = `PART_WF_GP_${suffix}`;
  for (const [id, code] of [
    [entityId, `WF-${suffix}`],
    [entityId2, `WF2-${suffix}`],
  ] as const) {
    await admin.query(
      `insert into legal_entities (id, tenant_id, code, legal_name, entity_type, country_code, functional_currency, effective_from)
       values ($1,'TEN_BEYU_TZ',$2,$3,'HOLDING','TZ','TZS',current_date)`,
      [id, code, `Waterfall Test Entity ${code}`],
    );
  }
  await admin.query(
    `insert into private_funds (id, tenant_id, legal_entity_id, code, name, strategy, vintage_year, currency, created_by)
     values ($1,'TEN_BEYU_TZ',$2,$3,$4,'BUYOUT',2024,'TZS',$5)`,
    [fundId, entityId, `WFF-${suffix}`, `Waterfall Test Fund ${suffix}`, ACTOR_CREATOR],
  );
  for (const [id, party, cls] of [
    [lp1, `LP1-${suffix}`, "LP"],
    [lp2, `LP2-${suffix}`, "LP"],
    [gp, `GP-${suffix}`, "GP"],
  ] as const) {
    await admin.query(
      `insert into private_fund_participants
         (id, tenant_id, fund_id, party_id, account_class, currency, commitment_minor, paid_in_minor, distributed_minor)
       values ($1,'TEN_BEYU_TZ',$2,$3,$4,'TZS',$5,$5,'0')`,
      [id, fundId, party, cls, cls === "GP" ? "10000000" : "100000000"],
    );
  }
  return { suffix, entityId, entityId2, fundId, lp1, lp2, gp };
}

/** Children-first cleanup; never touches rows it did not create. */
export async function dropFixtures(admin: Client, f: WaterfallFixtures | undefined): Promise<void> {
  if (!f) return;
  const like = `%${f.suffix}%`;
  await admin.query(
    `delete from investment_distribution_allocations where run_id in (select id from investment_distribution_runs where fund_id = $1)`,
    [f.fundId],
  );
  await admin.query(`delete from distribution_run_approvals where run_id in (select id from investment_distribution_runs where fund_id = $1)`, [f.fundId]);
  await admin.query(`delete from investment_escrow_holds where fund_id = $1`, [f.fundId]);
  await admin.query(`delete from investment_clawbacks where fund_id = $1`, [f.fundId]);
  await admin.query(`delete from investment_distribution_runs where fund_id = $1`, [f.fundId]);
  await admin.query(`delete from investor_capital_account_movements where fund_id = $1`, [f.fundId]);
  await admin.query(`delete from investment_realized_proceeds where fund_id = $1`, [f.fundId]);
  await admin.query(`delete from investment_waterfall_tiers where terms_id in (select id from investment_agreement_terms where fund_id = $1)`, [f.fundId]);
  await admin.query(`delete from investment_agreement_terms where fund_id = $1`, [f.fundId]);
  await admin.query(`delete from private_fund_distributions where fund_id = $1`, [f.fundId]);
  await admin.query(`delete from private_fund_participants where fund_id = $1`, [f.fundId]);
  await admin.query(`delete from private_funds where id = $1`, [f.fundId]);

  await admin.query(`delete from cash_waterfall_run_lines where run_id in (select id from cash_waterfall_runs where legal_entity_id in ($1,$2))`, [f.entityId, f.entityId2]);
  await admin.query(`delete from cash_waterfall_runs where legal_entity_id in ($1,$2)`, [f.entityId, f.entityId2]);
  await admin.query(`delete from cash_forecast_lines where forecast_id in (select id from cash_forecasts where legal_entity_id in ($1,$2))`, [f.entityId, f.entityId2]);
  await admin.query(`delete from cash_forecasts where legal_entity_id in ($1,$2)`, [f.entityId, f.entityId2]);
  await admin.query(`delete from cash_obligations where legal_entity_id in ($1,$2)`, [f.entityId, f.entityId2]);
  await admin.query(`delete from cash_allocation_stages where policy_id in (select id from cash_allocation_policies where code like $1)`, [like]);
  await admin.query(`delete from cash_allocation_policies where code like $1`, [like]);
  await admin.query(`delete from cash_flow_events where legal_entity_id in ($1,$2)`, [f.entityId, f.entityId2]);
  await admin.query(`delete from cash_positions where legal_entity_id in ($1,$2)`, [f.entityId, f.entityId2]);
  await admin.query(`delete from legal_entities where id in ($1,$2)`, [f.entityId, f.entityId2]);
}

export function localDisposable(dsn: string | undefined): boolean {
  if (!dsn) return false;
  try {
    const url = new URL(dsn);
    return ["127.0.0.1", "localhost", "::1"].includes(url.hostname) && url.pathname !== "/postgres";
  } catch {
    return false;
  }
}
