/** Agriculture-specific database RLS proof using the non-owner runtime role. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { farms, legalEntities, tenants } from "@/db/schema";
import { ID_PREFIX, newId } from "@/lib/ids";

const RUNTIME_URL = process.env.BEYU_RUNTIME_DATABASE_URL;
const RUN = `AGRIRLS${Date.now()}`;
const AGRICULTURE_FOUNDATION_TABLES = [
  "agriculture_farms",
  "agriculture_fields",
  "agriculture_crop_types",
  "agriculture_crop_cycles",
  "agriculture_inputs",
  "agriculture_input_applications",
  "agriculture_harvests",
  "agriculture_livestock_types",
  "agriculture_livestock_herds",
  "agriculture_livestock_events",
] as const;

describe.skipIf(!RUNTIME_URL)("Agriculture database isolation (beyu_runtime)", () => {
  let runtime: Client;
  let agricultureTenantId: string;
  let healthTenantId: string;
  let agricultureEntityId: string;
  let healthEntityId: string;
  let agricultureFarmId: string;
  let healthFarmId: string;

  async function setTenant(tenantId: string): Promise<void> {
    await runtime.query("select set_config('beyu.global_scope', 'off', false)");
    await runtime.query("select set_config('beyu.current_tenant_ids', $1, false)", [tenantId]);
  }

  beforeAll(async () => {
    const [agricultureTenant] = await db.select().from(tenants).where(eq(tenants.code, "BEYU-AGRI")).limit(1);
    const [healthTenant] = await db.select().from(tenants).where(eq(tenants.code, "BEYU-HEALTH")).limit(1);
    const [agricultureEntity] = await db.select().from(legalEntities).where(eq(legalEntities.code, "BEYU-AGR")).limit(1);
    const [healthEntity] = await db.select().from(legalEntities).where(eq(legalEntities.code, "BEYU-HEA")).limit(1);
    if (!agricultureTenant || !healthTenant || !agricultureEntity || !healthEntity) {
      throw new Error("Agriculture RLS fixtures require the canonical seeded Agriculture and Health tenants/entities");
    }
    agricultureTenantId = agricultureTenant.id;
    healthTenantId = healthTenant.id;
    agricultureEntityId = agricultureEntity.id;
    healthEntityId = healthEntity.id;
    agricultureFarmId = newId(ID_PREFIX.agri);
    healthFarmId = newId(ID_PREFIX.agri);

    await db.insert(farms).values([
      {
        id: agricultureFarmId,
        tenantId: agricultureTenantId,
        legalEntityId: agricultureEntityId,
        code: `${RUN}-AGRI`,
        name: "Agriculture RLS fixture",
        countryCode: "TZ",
      },
      {
        id: healthFarmId,
        tenantId: healthTenantId,
        legalEntityId: healthEntity.id,
        code: `${RUN}-HEALTH`,
        name: "Foreign tenant RLS fixture",
        countryCode: "TZ",
      },
    ]);

    runtime = new Client({ connectionString: RUNTIME_URL });
    await runtime.connect();
    const role = await runtime.query("select current_user, rolsuper, rolbypassrls from pg_roles where rolname=current_user");
    expect(role.rows[0]).toEqual({ current_user: "beyu_runtime", rolsuper: false, rolbypassrls: false });
  });

  afterAll(async () => {
    if (runtime) await runtime.end().catch(() => undefined);
    if (agricultureFarmId && healthFarmId) {
      await db.delete(farms).where(eq(farms.id, agricultureFarmId));
      await db.delete(farms).where(eq(farms.id, healthFarmId));
    }
  });

  it("all Agriculture foundation tables use ENABLE + FORCE RLS and canonical tenant policies", async () => {
    const tableNames = sql.join(AGRICULTURE_FOUNDATION_TABLES.map((name) => sql`${name}`), sql`, `);
    const result = await db.execute<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>(sql`
      select c.relname, c.relrowsecurity, c.relforcerowsecurity
        from pg_class c join pg_namespace n on n.oid=c.relnamespace
       where n.nspname='public' and c.relname in (${tableNames})
       order by c.relname
    `);
    expect(result.rows).toHaveLength(AGRICULTURE_FOUNDATION_TABLES.length);
    for (const row of result.rows) {
      expect(row.relrowsecurity, `${row.relname} RLS`).toBe(true);
      expect(row.relforcerowsecurity, `${row.relname} FORCE RLS`).toBe(true);
    }

    const policies = await db.execute<{ tablename: string; qual: string | null; with_check: string | null }>(sql`
      select tablename, qual, with_check from pg_policies
       where schemaname='public' and tablename in (${tableNames})
       order by tablename
    `);
    expect(policies.rows).toHaveLength(AGRICULTURE_FOUNDATION_TABLES.length);
    for (const policy of policies.rows) {
      expect(`${policy.qual} ${policy.with_check}`, `${policy.tablename} tenant policy`).toMatch(/beyu_tenant_ids\(\)/i);
    }
  });

  it("tenant A context hides foreign Agriculture rows from an unfiltered runtime query", async () => {
    await setTenant(agricultureTenantId);
    const result = await runtime.query(
      "select id, tenant_id from agriculture_farms where id = any($1::text[]) order by id",
      [[agricultureFarmId, healthFarmId]],
    );
    expect(result.rows).toEqual([{ id: agricultureFarmId, tenant_id: agricultureTenantId }]);
    const modified = await runtime.query("update agriculture_farms set name='tampered' where id=$1", [healthFarmId]);
    expect(modified.rowCount).toBe(0);
  });

  it("a foreign tenant_id insert is rejected by WITH CHECK", async () => {
    await setTenant(agricultureTenantId);
    await expect(
      runtime.query(
        `insert into agriculture_farms (id, tenant_id, legal_entity_id, code, name, country_code)
         values ($1, $2, $3, $4, 'forged tenant row', 'TZ')`,
        [newId(ID_PREFIX.agri), healthTenantId, healthEntityId, `${RUN}-FORGED`],
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("empty tenant context fails closed", async () => {
    await setTenant("");
    const result = await runtime.query("select count(*)::int as count from agriculture_farms where id = any($1::text[])", [[agricultureFarmId, healthFarmId]]);
    expect(result.rows[0].count).toBe(0);
  });
});
