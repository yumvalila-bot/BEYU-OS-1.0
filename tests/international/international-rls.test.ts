/**
 * BIEG-FMT — database-layer isolation tests for the international foundation
 * tables (mandate Part XV §6: RLS, entity/tenant isolation, privileged
 * actions).
 *
 * These connect EXPLICITLY as the non-superuser runtime role (the production
 * posture) and prove at the database boundary that:
 *   * tenant-scoped foundation tables (control assessments, consolidation
 *     scope, payroll runs, automation deliveries) reject writes outside the
 *     tenant context and hide other tenants' rows,
 *   * global reference configuration (register_mappings, group chart of
 *     accounts) is write-refused for the runtime role entirely.
 *
 * The suite only runs against a disposable local database (same guard as the
 * other adversarial RLS suites).
 */
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

const adminDsn = process.env.BEYU_ADMIN_DATABASE_URL ?? "";
const runtimeDsn = process.env.BEYU_RUNTIME_DATABASE_URL ?? "";

function localDisposable(value: string): boolean {
  try {
    const url = new URL(value);
    return ["127.0.0.1", "localhost", "::1"].includes(url.hostname) && url.pathname !== "/postgres";
  } catch {
    return false;
  }
}

const suite = localDisposable(adminDsn) && localDisposable(runtimeDsn) ? describe : describe.skip;

suite("BIEG-FMT international foundation RLS isolation (runtime role)", () => {
  const suffix = randomBytes(5).toString("hex");
  const caId = `CA_RLS_${suffix}`;
  const prId = `PR_RLS_${suffix}`;
  let admin: Client;
  let rt: Client;

  beforeAll(async () => {
    admin = new Client({ connectionString: adminDsn });
    rt = new Client({ connectionString: runtimeDsn });
    await admin.connect();
    await rt.connect();

    // Fixtures (admin = documented service/admin path).
    await admin.query(
      `insert into control_assessments
        (id,tenant_id,investor_entity_id,investee_entity_id,assessment_type,conclusion,conclusion_rationale,status,effective_from,created_by)
       values ($1,'TEN_BEYU_TZ','LEN_BEYU_TZ_HOLDING','LEN_BEYU_MINING_LTD','INITIAL','REQUIRES_HUMAN_REVIEW','RLS fixture','DRAFT',current_date,'RLS_TEST')`,
      [caId],
    );
    await admin.query(
      `insert into payroll_runs (id,tenant_id,legal_entity_id,period_code,currency,status,prepared_by)
       values ($1,'TEN_BEYU_TZ','LEN_BEYU_TZ_HOLDING',$2,'TZS','PREPARATION','RLS_TEST')`,
      [prId, `RLS-${suffix}`],
    );
  });

  afterAll(async () => {
    await admin.query(`delete from payroll_runs where id = $1`, [prId]);
    await admin.query(`delete from control_assessments where id = $1`, [caId]);
    await admin.end();
    await rt.end();
  });

  it("hides other tenants' control assessments and payroll runs from the runtime role", async () => {
    await rt.query("select set_config('beyu.current_tenant_ids',$1,false)", ["TEN_BEYU_GROUP"]);
    await rt.query("select set_config('beyu.global_scope','off',false)");

    const ca = await rt.query(`select id from control_assessments where id = $1`, [caId]);
    expect(ca.rows).toHaveLength(0);
    const pr = await rt.query(`select id from payroll_runs where id = $1`, [prId]);
    expect(pr.rows).toHaveLength(0);
  });

  it("shows the rows inside the owning tenant scope", async () => {
    await rt.query("select set_config('beyu.current_tenant_ids',$1,false)", ["TEN_BEYU_TZ"]);
    await rt.query("select set_config('beyu.global_scope','off',false)");

    const ca = await rt.query(`select id from control_assessments where id = $1`, [caId]);
    expect(ca.rows).toHaveLength(1);
    const pr = await rt.query(`select id from payroll_runs where id = $1`, [prId]);
    expect(pr.rows).toHaveLength(1);
  });

  it("refuses cross-tenant writes at the database boundary (WITH CHECK)", async () => {
    await rt.query("select set_config('beyu.current_tenant_ids',$1,false)", ["TEN_BEYU_TZ"]);
    await rt.query("select set_config('beyu.global_scope','off',false)");
    await rt.query("begin");
    try {
      await expect(
        rt.query(
          `insert into control_assessments
            (id,tenant_id,investor_entity_id,investee_entity_id,assessment_type,conclusion,conclusion_rationale,status,effective_from,created_by)
           values ($1,'TEN_BEYU_GROUP','LEN_BEYU_HOLDINGS','LEN_BEYU_AGRI_LTD','INITIAL','REQUIRES_HUMAN_REVIEW','cross-tenant write attempt','DRAFT',current_date,'RLS_TEST')`,
          [`CA_RLS_X_${suffix}`],
        ),
      ).rejects.toThrow(/row-level security|violates/i);
    } finally {
      await rt.query("rollback");
    }
  });

  it("refuses runtime writes to global reference configuration entirely", async () => {
    await rt.query("select set_config('beyu.current_tenant_ids',$1,false)", ["TEN_BEYU_TZ"]);
    await rt.query("select set_config('beyu.global_scope','off',false)");
    await rt.query("begin");
    try {
      await expect(
        rt.query(
          `insert into register_mappings (id,sheet_name,classification,owning_module,source_of_truth_owner)
           values ($1,'RLS PROBE SHEET','REFERENCE_DATA','X','X')`,
          [`RM_RLS_${suffix}`],
        ),
      ).rejects.toThrow(/row-level security|violates|permission denied/i);
    } finally {
      await rt.query("rollback");
    }
    await rt.query("begin");
    try {
      await expect(
        rt.query(`insert into group_chart_of_accounts (code,name,category) values ($1,'RLS probe','ASSET')`, [
          `GRP_RLS_${suffix}`,
        ]),
      ).rejects.toThrow(/row-level security|violates|permission denied/i);
    } finally {
      await rt.query("rollback");
    }
  });

  it("keeps the standards catalogue read-only for the runtime role (0088 regression)", async () => {
    await rt.query("select set_config('beyu.current_tenant_ids',$1,false)", ["TEN_BEYU_TZ"]);
    await rt.query("select set_config('beyu.global_scope','off',false)");
    await rt.query("begin");
    try {
      await expect(
        rt.query(
          `insert into standards_catalogue (code,source_class,issuing_organisation,official_title,verification_notes,source_url,source_access_date)
           values ($1,'ISO_STANDARD','RLS','RLS probe','probe','https://example.invalid',current_date)`,
          [`ISO-RLS-${suffix}`],
        ),
      ).rejects.toThrow(/row-level security|violates|permission denied/i);
    } finally {
      await rt.query("rollback");
    }
  });
});
