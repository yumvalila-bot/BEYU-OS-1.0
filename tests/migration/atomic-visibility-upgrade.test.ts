import { predecessorInitialHistory } from "../helpers/predecessor-initial-history";
import { expect, it } from "vitest";
import { Client } from "pg";
import { randomUUID } from "node:crypto";
import { mkdtempSync, mkdirSync, copyFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
const adminUrl=process.env.BEYU_ADMIN_DATABASE_URL;
it.skipIf(!adminUrl)("0059 preserves all predecessor history while hardening deferred visibility",async()=>{
 const root=process.cwd(),name=`beyu_atomic_visibility_upgrade_${randomUUID().replaceAll("-","")}`;
 const master=new Client({connectionString:adminUrl});await master.connect();
 const admin=new URL(adminUrl!);admin.pathname=`/${name}`;
 const runtime=new URL(process.env.BEYU_RUNTIME_DATABASE_URL!);runtime.pathname=`/${name}`;
 const env={...process.env,BEYU_ADMIN_DATABASE_URL:admin.href,BEYU_TEST_DATABASE_URL:admin.href,DATABASE_URL:runtime.href,BEYU_RUNTIME_DATABASE_URL:runtime.href};
 mkdirSync(join(root,"tmp/governance"),{recursive:true});const dir=mkdtempSync(join(root,"tmp/governance/atomic-visibility-upgrade-"));mkdirSync(join(dir,"drizzle"));
 // 0066 (Shared Search FTS) is additive-only and independent of 0056-0065; the
// current seed's drizzle inserts reference the mirrored search_tsv column, so
// 0066 belongs in the predecessor baseline. The migration under test (0059)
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
for(const f of readdirSync(join(root,"drizzle")).filter(f=>/^\d+.*\.sql$/.test(f)&&(Number(f.slice(0,4))<=58||f==="0066_shared_search_fulltext.sql"||f==="0071_federation_trust.sql"||f==="0073_canonical_family_registry.sql"||f==="0080_tax_legal_authority_metadata.sql"||f==="0087_standards_accreditation_framework.sql"||f === "0089_international_standards_foundation.sql" || f === "0106_health_digital_interoperability_standards.sql")))copyFileSync(join(root,"drizzle",f),join(dir,"drizzle",f));
 const run=(script:string,cwd:string,label:string)=>{const r=spawnSync(process.execPath,[join(root,"node_modules/tsx/dist/cli.mjs"),script],{cwd,env,encoding:"utf8",timeout:90000});writeFileSync(join(dir,`${label}.log`),(r.stdout??"")+(r.stderr??""));expect(r.status,`see ${join(dir,`${label}.log`)}`).toBe(0);};
 const client=new Client({connectionString:admin.href});let created=false;
 try{
  await master.query(`create database ${name} owner postgres`);created=true;
  run(join(root,"scripts/migrate.ts"),dir,"predecessor");run(join(root,"scripts/setup-db-role.ts"),root,"runtime-before");run(join(root,"src/db/seed.ts"),root,"seed");
  await client.connect();
  await predecessorInitialHistory(client);
  const tables=["governance_bodies","governance_body_establishments","governance_charters","governance_charter_terms","governance_appointments","governance_members","governance_membership_changes","governance_body_changes","resolutions","resolution_votes","role_assignments","governance_capability_registry","audit_log","enterprise_events"];
  const snapshot=async()=>{const result:Record<string,unknown>={};for(const t of tables)result[t]=(await client.query(`select * from ${t} t order by to_jsonb(t)::text`)).rows;return result;};
  const before=await snapshot();
  expect((await client.query("select status from governance_appointments")).rows).toEqual(Array.from({length:4},()=>({status:"ACCEPTED"})));
  copyFileSync(join(root,"drizzle/0059_governance_atomic_visibility.sql"),join(dir,"drizzle/0059_governance_atomic_visibility.sql"));
  run(join(root,"scripts/migrate.ts"),dir,"upgrade");run(join(root,"scripts/migrate.ts"),dir,"noop");run(join(root,"scripts/setup-db-role.ts"),root,"runtime-after");
  expect(await snapshot()).toEqual(before);
  expect((await client.query("select id from governance_body_changes")).rowCount).toBe(0);
  // 66 = 0000-0058 (59) + 0066 shared-search baseline (1) + 0071 federation-trust baseline (1) + 0073 canonical-family-registry baseline (1, additive on people/family tables — same independent-baseline pattern as 0066/0071; the current seed targets the current drizzle schema) + 0080 tax-legal-authority metadata baseline (1, additive on knowledge_sources only — the current seed writes the tax/legal knowledge columns; same independent-baseline pattern as 0066/0071/0073) + 0059 under test (1). + 0087 standards-accreditation baseline (1, additive: four tables + RLS + reference seeds — the current seed writes standards_catalogue; same independent-baseline pattern as 0066/0071/0073/0080)
  // + 0089 international-standards baseline (additive on standards_catalogue: effective_from/effective_to/jurisdiction_scope/superseded_edition — the current drizzle schema and seed write these; same independent-baseline pattern as 0066/0071/0073/0080/0087).
  // + 0106 health digital-interoperability baseline (1; additive source-class constraint and reference rows required by the current seed).
  expect(Number((await client.query("select count(*) as n from beyu_migrations where mode='APPLIED'")).rows[0].n)).toBe(67);
  expect((await client.query("select relrowsecurity,relforcerowsecurity from pg_class where relname='governance_body_changes'")).rows).toEqual([{relrowsecurity:true,relforcerowsecurity:true}]);
  await client.query("begin");await client.query("set local role beyu_runtime");
  expect((await client.query("select rolsuper,rolbypassrls from pg_roles where rolname=current_user")).rows[0]).toEqual({rolsuper:false,rolbypassrls:false});
  expect((await client.query("select id from governance_body_changes")).rowCount).toBe(0);
  await client.query("rollback");
  const group=(await client.query("select tenant_id from governance_bodies where id='GOV_GROUP_BOARD'")).rows[0];
  await client.query("begin");await client.query("set local role beyu_runtime");
  await client.query("select set_config('beyu.current_tenant_ids',$1,true),set_config('beyu.governance_context','on',true),set_config('beyu.governance_actions_read','on',true),set_config('beyu.governance_entity_ids','',true),set_config('beyu.governance_classifications','PUBLIC,INTERNAL,CONFIDENTIAL,RESTRICTED,HIGHLY_RESTRICTED',true),set_config('beyu.body_change_actor','USR_AMANI_BEYU',true),set_config('beyu.body_change_id','FORGED',true)",[group.tenant_id]);
  await expect(client.query("update governance_bodies set status='SUSPENDED' where id='GOV_GROUP_BOARD'")).rejects.toHaveProperty("code","42501");
  await client.query("rollback");expect(await snapshot()).toEqual(before);
 }finally{await client.end();if(created)await master.query(`drop database ${name} with (force)`);await master.end();}
},180000);
