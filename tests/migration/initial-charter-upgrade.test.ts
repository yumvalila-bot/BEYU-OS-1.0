import { expect, it } from "vitest";
import { Client } from "pg";
import { randomUUID } from "node:crypto";
import { mkdtempSync, mkdirSync, copyFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";
const adminUrl = process.env.BEYU_ADMIN_DATABASE_URL;
it.skipIf(!adminUrl)("0053 preserves actual pre-upgrade charter history without guessing missing authority identities", async () => {
 const root = process.cwd(), name = `beyu_charter_upgrade_${randomUUID().replaceAll("-", "")}`;
 const master = new Client({ connectionString: adminUrl }); await master.connect();
 const url = new URL(adminUrl!); url.pathname = `/${name}`;
 const runtime = new URL(process.env.BEYU_RUNTIME_DATABASE_URL!); runtime.pathname = `/${name}`;
 const env = { ...process.env, BEYU_ADMIN_DATABASE_URL: url.href, BEYU_TEST_DATABASE_URL: url.href, DATABASE_URL: runtime.href, BEYU_RUNTIME_DATABASE_URL: runtime.href };
 mkdirSync(join(root, "tmp/governance"), { recursive: true });
 const dir = mkdtempSync(join(root, "tmp/governance/charter-upgrade-")); mkdirSync(join(dir, "drizzle"));
 // 0066 (Shared Search FTS) is additive-only and independent of 0056-0065; the
 // current seed's drizzle inserts reference the mirrored search_tsv column, so
 // 0066 belongs in the predecessor baseline. The migration under test (0053)
 // remains the ONLY upgrade step applied after the predecessor state.
  // 0087 (standards & accreditation) is additive-only: four new tables, their
  // RLS policies, and reference-data seeds. Nothing in 0053-0059 depends on it,
  // but `src/db/seed.ts` now seeds `standards_catalogue`, so the predecessor
  // baseline must contain the schema the current seed writes to — otherwise the
  // harness seeds today's data into a pre-0087 schema and fails with
  // 'relation "standards_catalogue" does not exist'. This is the same reason
  // 0066/0071/0073/0080 are already here.

 // 0106 is the additive health-standards baseline: the current seed inserts
 // HEALTH_INTEROPERABILITY_STANDARD rows, so apply it before seeding the legacy 005x fixture.
 for (const f of readdirSync(join(root, "drizzle")).filter((f) => /^\d+.*\.sql$/.test(f) && (Number(f.slice(0,4)) <= 52 || f === "0066_shared_search_fulltext.sql" || f === "0071_federation_trust.sql" || f === "0073_canonical_family_registry.sql" || f === "0080_tax_legal_authority_metadata.sql" || f === "0087_standards_accreditation_framework.sql" || f === "0089_international_standards_foundation.sql" || f === "0106_health_digital_interoperability_standards.sql"))) copyFileSync(join(root,"drizzle",f),join(dir,"drizzle",f));
 const run = (script: string, cwd: string, label: string) => {
  const r = spawnSync(process.execPath, [join(root,"node_modules/tsx/dist/cli.mjs"),join(root,script)], { cwd, env, encoding:"utf8", timeout: 60000 });
  writeFileSync(join(dir,`${label}.log`),(r.stdout ?? "") + (r.stderr ?? ""));
  expect(r.status, `see ${join(dir,`${label}.log`)}`).toBe(0);
 };
 let created = false; const client = new Client({ connectionString: url.href });
 try {
  await master.query(`create database ${name} owner postgres`); created = true;
  run("scripts/migrate.ts",dir,"predecessor"); run("src/db/seed.ts",root,"seed"); await client.connect();
  await client.query("insert into governance_charters(id,body_id,version,created_by_user_id) values('GCH_UPGRADE_HISTORY','GOV_GROUP_BOARD',10000,'USR_AMANI_BEYU')");
  await client.query(`insert into governance_charter_terms(id,document_id,document_version,document_checksum,purpose,rules,classification)
    select 'GCH_UPGRADE_HISTORY',id,version,checksum,'Preserved historical charter terms',$1::jsonb,classification from documents where id='DOC_D4'`, [JSON.stringify({quorumMinimum:4,majorityRule:"SIMPLE",minimumVotingMembers:4,maximumVotingMembers:8,requiredSeats:[{role:"CHAIR",minimum:1,maximum:1}]})]);
  const originalTerms = (await client.query("select * from governance_charter_terms where id='GCH_UPGRADE_HISTORY'")).rows[0];
  const before = (await client.query("select * from governance_charters where id='GCH_UPGRADE_HISTORY'")).rows[0];
  copyFileSync(join(root,"drizzle/0053_governance_initial_charters.sql"),join(dir,"drizzle/0053_governance_initial_charters.sql"));
  run("scripts/migrate.ts",dir,"upgrade"); run("scripts/migrate.ts",dir,"noop"); run("scripts/setup-db-role.ts",root,"runtime");
  const after = (await client.query("select * from governance_charters where id='GCH_UPGRADE_HISTORY'")).rows[0];
  const { authority_body_id, created_by_party_id, ...preserved } = after;
  expect((await client.query("select * from governance_charter_terms where id='GCH_UPGRADE_HISTORY'")).rows[0]).toEqual(originalTerms);
  expect(preserved).toEqual(before); expect(authority_body_id).toBeNull(); expect(created_by_party_id).toBeNull();
  // 60 = 0000-0052 (53) + 0066 shared-search baseline (1) + 0071 federation-trust baseline (1) + 0073 canonical-family-registry baseline (1, additive on people/family tables — same independent-baseline pattern as 0066/0071; the current seed targets the current drizzle schema) + 0080 tax-legal-authority metadata baseline (1, additive on knowledge_sources only — the current seed writes the tax/legal knowledge columns; same independent-baseline pattern as 0066/0071/0073) + 0053 under test (1). + 0087 standards-accreditation baseline (1, additive: four tables + RLS + reference seeds — the current seed writes standards_catalogue; same independent-baseline pattern as 0066/0071/0073/0080)
  // + 0089 international-standards baseline (additive on standards_catalogue: effective_from/effective_to/jurisdiction_scope/superseded_edition — the current drizzle schema and seed write these; same independent-baseline pattern as 0066/0071/0073/0080/0087).
  // + 0106 health digital-interoperability baseline (1; additive source-class constraint and reference rows required by the current seed).
  expect(Number((await client.query("select count(*) as n from beyu_migrations where mode='APPLIED'")).rows[0].n)).toBe(61);
  await client.query("begin");
  const tenant = (await client.query("select tenant_id from governance_bodies where id='GOV_GROUP_BOARD'")).rows[0].tenant_id;
  await client.query("set local role beyu_runtime");
  await client.query(`select set_config('beyu.current_tenant_ids',$1,true),set_config('beyu.governance_context','on',true),set_config('beyu.governance_actions_read','on',true),set_config('beyu.governance_entity_ids','',true),set_config('beyu.governance_classifications','PUBLIC,INTERNAL,CONFIDENTIAL,RESTRICTED,HIGHLY_RESTRICTED',true),set_config('beyu.governance_charter_actor','USR_AMANI_BEYU',true)`,[tenant]);
  expect((await client.query("select id from governance_charters where id='GCH_UPGRADE_HISTORY'")).rowCount).toBe(1);
  await expect(client.query("update governance_charters set status='IN_REVIEW',revision=revision+1 where id='GCH_UPGRADE_HISTORY'")).rejects.toMatchObject({ code: "23514", message: expect.stringContaining("Recorded charter authority") });
  await client.query("rollback");
 } finally {
  await client.end();
  if (created) await master.query(`drop database ${name} with (force)`);
  await master.end();
 }
}, 180000);
