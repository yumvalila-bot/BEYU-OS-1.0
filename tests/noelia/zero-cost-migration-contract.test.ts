/**
 * Migration 0086 contract — zero-cost policy and the embedding store.
 *
 * A migration is not "done" because it applied. It is done when the state it
 * claims is present can be observed, the controls it added actually refuse what
 * they are supposed to refuse, and the next migration cannot silently undo it.
 * These tests assert that state against a real database.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";

const ADMIN_URL = process.env.BEYU_ADMIN_DATABASE_URL ?? process.env.DATABASE_URL;
const MIGRATION_FILE = "0086_zero_cost_model_policy_and_local_embeddings.sql";

describe("0086 file discipline", () => {
  const sqlPath = join(process.cwd(), "drizzle", MIGRATION_FILE);
  const source = readFileSync(sqlPath, "utf8");

  it("exists and is registered in the journal at idx 86", () => {
    const journal = JSON.parse(readFileSync(join(process.cwd(), "drizzle/meta/_journal.json"), "utf8")) as {
      entries: Array<{ idx: number; tag: string }>;
    };
    const entry = journal.entries.find((e) => e.idx === 86);
    expect(entry?.tag).toBe("0086_zero_cost_model_policy_and_local_embeddings");
    // The head moved again deliberately: 0105 adds the classified HCM
    // credentials register; 0106 adds digital-health standards; 0107 only
    // hardens FORCE RLS on existing Agriculture tables; 0108 adds the Enterprise
    // Commerce/Distribution/Telecom tables (additive); 0109 is the entity-aware
    // RLS correction for the 0105 workforce register (policy-only); 0110 adds
    // the Device Trust Registry (X10THINK P0, additive). None touches the 0086
    // zero-cost policy/embedding contract.
    expect(journal.entries.at(-1)?.idx).toBe(110);
    expect(journal.entries.at(-1)?.tag).toBe("0110_device_trust_registry");
  });

  it("never hides the breakpoint token inside a comment", () => {
    // A breakpoint-shaped token inside a comment splits a statement in half and
    // produces SQLSTATE 42601 at apply time. This was caught in authoring; the
    // assertion stops it coming back.
    const offenders = source
      .split("\n")
      .filter((line) => line.trim().startsWith("--") && line.includes("-->"))
      .map((line) => line.trim());
    expect(offenders).toEqual([]);
  });

  it("contains no GRANT statement (privileges come from the allowlist only)", () => {
    // setup-db-role.ts revokes everything and re-grants only what
    // runtime-privilege-allowlist.ts classifies, so a GRANT here would be
    // silently reverted. 0085 learned this the hard way.
    const grantStatements = source
      .split("--> statement-breakpoint")
      .map((fragment) => fragment.trim())
      .filter((fragment) =>
        fragment
          .split("\n")
          .filter((line) => !line.trim().startsWith("--"))
          .some((line) => /\bgrant\b/i.test(line)),
      );
    expect(grantStatements).toEqual([]);
  });

  it("is additive: no DROP TABLE, DROP COLUMN or destructive DDL", () => {
    const executable = source
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n");
    expect(executable).not.toMatch(/drop\s+table/i);
    expect(executable).not.toMatch(/drop\s+column/i);
    expect(executable).not.toMatch(/truncate/i);
  });
});

describe("0086 applied state", () => {
  let client: Client | null = null;

  beforeAll(async () => {
    if (!ADMIN_URL) return;
    client = new Client({ connectionString: ADMIN_URL });
    await client.connect();
  });

  afterAll(async () => {
    await client?.end().catch(() => undefined);
  });

  it("records a verified ledger row", async () => {
    if (!client) return;
    const { rows } = await client.query<{ version: string; checksum: string }>(
      "select version, checksum from beyu_migrations where version like $1",
      ["0086%"],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].checksum).toMatch(/^[a-f0-9]{64}$/);
  });

  it("adds the three cost-governance columns with fail-closed defaults", async () => {
    if (!client) return;
    const { rows } = await client.query<{ column_name: string; column_default: string }>(
      `select column_name, column_default from information_schema.columns
        where table_name = 'model_registry'
          and column_name in ('cost_class', 'deployment_kind', 'zero_cost_status')
        order by column_name`,
    );
    expect(rows.map((r) => r.column_name)).toEqual(["cost_class", "deployment_kind", "zero_cost_status"]);
    // The defaults must be the DENY path, not a permissive one.
    const byName = Object.fromEntries(rows.map((r) => [r.column_name, r.column_default]));
    expect(byName.cost_class).toContain("UNKNOWN");
    expect(byName.deployment_kind).toContain("REMOTE");
    expect(byName.zero_cost_status).toContain("DENIED_COST_UNKNOWN");
  });

  it("forbids a knowingly billed model from being approved and active", async () => {
    if (!client) return;
    await client.query("begin");
    try {
      await expect(
        client.query(
          `update model_registry set status = 'ACTIVE', approval_status = 'APPROVED', cost_class = 'PAID'
            where model = 'beyu-hive-deterministic-analyst'`,
        ),
      ).rejects.toThrow(/model_registry_zero_cost_executable_check/);
    } finally {
      await client.query("rollback");
    }
  });

  it("forbids a trial-credit model from being approved and active", async () => {
    if (!client) return;
    await client.query("begin");
    try {
      await expect(
        client.query(
          `update model_registry set status = 'ACTIVE', approval_status = 'APPROVED', cost_class = 'TRIAL'
            where model = 'beyu-hive-deterministic-analyst'`,
        ),
      ).rejects.toThrow(/model_registry_zero_cost_executable_check/);
    } finally {
      await client.query("rollback");
    }
  });

  it("permits RECORDING a paid model that is not executable, so an inventory stays honest", async () => {
    // The complement of the two tests above, and the reason the constraint was
    // narrowed. A registry that refused to store a paid model could not report
    // it, refuse it on screen, or keep the evidence it was assessed and
    // declined. Recording is allowed; EXECUTION is what the gate forbids.
    if (!client) return;
    await client.query("begin");
    try {
      await client.query(
        `insert into model_registry
           (id, provider, model, version, status, max_classification, approved_by,
            approval_status, cost_class, deployment_kind, zero_cost_status)
         values
           ('MOD_TEST_PAID_NOT_EXECUTABLE', 'vendor', 'frontier', '1', 'SUSPENDED', 'RESTRICTED',
            'TEST_USER', 'NOT_APPROVED', 'PAID', 'REMOTE', 'DENIED_COST_UNKNOWN')`,
      );
      const { rows } = await client.query<{ cost_class: string; status: string }>(
        `select cost_class, status from model_registry where id = 'MOD_TEST_PAID_NOT_EXECUTABLE'`,
      );
      expect(rows[0]).toEqual({ cost_class: "PAID", status: "SUSPENDED" });
    } finally {
      await client.query("rollback");
    }
  });

  it("the gate keys on EXECUTABILITY, not on the mere presence of a paid class", async () => {
    // Guards against a future edit that makes the constraint reject PAID
    // outright — which would break the honest-inventory property above while
    // still looking like a passing security test.
    if (!client) return;
    const { rows } = await client.query<{ def: string }>(
      `select pg_get_constraintdef(oid) as def from pg_constraint
        where conrelid = 'model_registry'::regclass
          and conname = 'model_registry_zero_cost_executable_check'`,
    );
    expect(rows).toHaveLength(1);
    // The definition must mention both executability attributes, or the gate is
    // firing on the wrong condition.
    expect(rows[0].def).toMatch(/APPROVED/);
    expect(rows[0].def).toMatch(/ACTIVE/);
    expect(rows[0].def).toMatch(/PAID/);
    expect(rows[0].def).toMatch(/TRIAL/);
  });

  it("guards every CREATE EXTENSION, so a missing contrib cannot abort the migration", async () => {
    // REGRESSION TEST for a real CI failure. 0086 originally ran
    //   CREATE EXTENSION IF NOT EXISTS pg_trgm;
    // unguarded. pg_trgm is a contrib extension, not core PostgreSQL, so on a
    // build without it — or under a role without the privilege to install it —
    // that statement raised 42704/42501 and aborted the ENTIRE migration run.
    // Losing fuzzy matching must cost the fuzzy channel, not the schema.
    //
    // Proven both ways: the bare form failed 42501 as a constrained role while
    // the guarded DO block succeeded.
    const sql = readFileSync(join(process.cwd(), "drizzle/0086_zero_cost_model_policy_and_local_embeddings.sql"), "utf8");

    // Strip comments so a mention inside prose does not count as a statement.
    const executable = sql
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("--"))
      .join("\n");

    const extensionStatements = executable.match(/CREATE\s+EXTENSION[^;]*;/gi) ?? [];
    expect(extensionStatements.length).toBeGreaterThan(0);

    // Every extension creation must live inside a DO block body, which is the
    // only construct here that can catch insufficient_privilege.
    const doBlocks = executable.match(/DO\s+\$\$[\s\S]*?\$\$;/g) ?? [];
    const insideDoBlock = doBlocks.join("\n");
    for (const statement of extensionStatements) {
      expect(insideDoBlock).toContain(statement.trim());
    }

    // And the guard must name the privilege failures it handles.
    expect(insideDoBlock).toMatch(/insufficient_privilege/);
    expect(insideDoBlock).toMatch(/undefined_file|feature_not_supported/);

    // The trigram index must also be guarded: with the extension present but
    // gin_trgm_ops missing, an unguarded index still fails.
    expect(insideDoBlock).toMatch(/undefined_object/);
  });

  it("never names an application role outside a pg_roles guard, in ANY migration", async () => {
    // REGRESSION TEST for a real CI failure — the fifth defect.
    //
    // FALSIFIED HYPOTHESIS FIRST, so the record is honest: this was initially
    // blamed on 0086's pg_trgm extension. Guarding that extension was correct
    // and was done, but CI kept failing with the SAME error, which proved the
    // diagnosis wrong. The real statement was seven bare, lowercase
    //   grant select, insert, update on noelia_* to beyu_runtime;
    // lines at the end of 0084.
    //
    // Why it never reproduced locally: setup-db-role.ts had already created
    // beyu_runtime in the local cluster, so the GRANT always found its grantee.
    // CI's container is brand new and the pipeline provisions the runtime role
    // in a LATER step (ci.yml "Provision non-superuser runtime role" runs after
    // "Apply canonical root migrations"), so on a clean install the role does
    // not exist and PostgreSQL raises 42704 naming the missing role.
    //
    // Why the first greps missed it: every earlier search used uppercase
    // GRANT/TO/OWNER. These statements are lowercase, so `\bTO\s+role` never
    // matched. A case-sensitive scan is not a scan.
    //
    // The invariant: a migration may only name an application role inside a
    // construct that is conditional on that role existing. 0030-0047 use
    // `FOR r IN SELECT rolname FROM pg_roles WHERE rolname = '...'`, which
    // yields zero iterations when the role is absent — the correct shape.
    const dir = join(process.cwd(), "drizzle");
    const files = readdirSync(dir).filter((f) => /^\d+_.*\.sql$/.test(f)).sort();

    const ROLE_NAMES = ["beyu_runtime", "beyu_governance"];

    // Statements that reference a role by name where PostgreSQL resolves the
    // name to an OID and therefore REQUIRES it to exist.
    const OFFENDING = [
      /\bgrant\b[^;]*\bto\s+(beyu_[a-z_]+)/i,
      /\brevoke\b[^;]*\bfrom\s+(beyu_[a-z_]+)/i,
      /\balter\s+(?:default\s+privileges\s+)?[^;]*\b(?:to|from)\s+(beyu_[a-z_]+)/i,
      /\bhas_[a-z_]*privilege\s*\(\s*'(beyu_[a-z_]+)'/i,
      /\bpg_has_role\s*\(\s*'(beyu_[a-z_]+)'/i,
      /'\s*(beyu_[a-z_]+)\s*'\s*::\s*regrole/i,
    ];

    const offenders: string[] = [];

    for (const file of files) {
      const raw = readFileSync(join(dir, file), "utf8");
      // Drop comments so prose that mentions a role is not a statement.
      const executable = raw
        .split("\n")
        .filter((line) => !line.trimStart().startsWith("--"))
        .join("\n");

      // Collapse to one line so a multi-line GRANT list is still caught.
      const flat = executable.replace(/\s+/g, " ");

      for (const pattern of OFFENDING) {
        const match = flat.match(pattern);
        if (!match) continue;
        const role = match[1];
        if (!ROLE_NAMES.includes(role)) continue;

        // Acceptable only when the same file gates the role on pg_roles.
        const guarded =
          new RegExp(`FROM\\s+pg_roles\\s+WHERE\\s+rolname\\s*=\\s*'${role}'`, "i").test(flat) ||
          new RegExp(`EXISTS\\s*\\(\\s*SELECT\\s+1\\s+FROM\\s+pg_roles\\s+WHERE\\s+rolname\\s*=\\s*'${role}'`, "i").test(flat);
        if (!guarded) offenders.push(`${file}: ${pattern.source.slice(0, 40)} -> ${role}`);
      }
    }

    expect(offenders).toEqual([]);

    // The guarded shape must actually exist somewhere, so this test cannot pass
    // vacuously if every grant were deleted.
    const allFlat = files
      .map((f) => readFileSync(join(dir, f), "utf8"))
      .join("\n")
      .replace(/\s+/g, " ");
    expect(allFlat).toMatch(/FROM\s+pg_roles\s+WHERE\s+rolname\s*=\s*'beyu_runtime'/i);
  });

  it("declares the deterministic analyst as LOCAL_FREE and ALLOWED", async () => {
    if (!client) return;
    const { rows } = await client.query<{
      cost_class: string;
      deployment_kind: string;
      zero_cost_status: string;
    }>(
      `select cost_class, deployment_kind, zero_cost_status from model_registry
        where model = 'beyu-hive-deterministic-analyst'`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].cost_class).toBe("LOCAL_FREE");
    expect(rows[0].deployment_kind).toBe("SELF_HOSTED");
    expect(rows[0].zero_cost_status).toBe("ALLOWED");
  });

  it("creates the embedding store with FORCE RLS and four command policies", async () => {
    if (!client) return;
    const rls = await client.query<{ relrowsecurity: boolean; relforcerowsecurity: boolean }>(
      "select relrowsecurity, relforcerowsecurity from pg_class where relname = 'noelia_knowledge_embeddings'",
    );
    expect(rls.rows).toHaveLength(1);
    expect(rls.rows[0].relrowsecurity).toBe(true);
    expect(rls.rows[0].relforcerowsecurity).toBe(true);

    const policies = await client.query<{ polname: string; cmd: string }>(
      `select p.polname, case p.polcmd when 'r' then 'SELECT' when 'a' then 'INSERT'
              when 'w' then 'UPDATE' when 'd' then 'DELETE' else p.polcmd::text end as cmd
         from pg_policy p where p.polrelid = 'noelia_knowledge_embeddings'::regclass
        order by p.polname`,
    );
    expect(policies.rows.map((r) => r.cmd).sort()).toEqual(["DELETE", "INSERT", "SELECT", "UPDATE"]);
    // Every policy must be tenant-scoped, not USING(true).
    //
    // Both expressions must be coalesced INDIVIDUALLY before concatenation: an
    // INSERT policy has no polqual, and `text || null` is null in PostgreSQL —
    // so concatenating first silently produced a null that looked like "no
    // policy expression" rather than "an INSERT policy".
    const defs = await client.query<{ polname: string; def: string }>(
      `select p.polname,
              coalesce(pg_get_expr(p.polqual, p.polrelid), '') || ' ' ||
              coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') as def
         from pg_policy p where p.polrelid = 'noelia_knowledge_embeddings'::regclass
        order by p.polname`,
    );
    expect(defs.rows).toHaveLength(4);
    for (const row of defs.rows) {
      expect(row.def, `policy ${row.polname} must be tenant-scoped`).toMatch(/beyu_tenant_ids/);
      // And must never be an unconditional allow.
      expect(row.def, `policy ${row.polname} must not be USING(true)`).not.toMatch(/^\s*true\s*$/);
    }
  });

  it("installs pg_trgm and the trigram index for fuzzy matching", async () => {
    if (!client) return;
    const ext = await client.query<{ extversion: string }>(
      "select extversion from pg_extension where extname = 'pg_trgm'",
    );
    expect(ext.rows).toHaveLength(1);

    const index = await client.query<{ indexname: string }>(
      "select indexname from pg_indexes where indexname = 'knowledge_sources_title_trgm_idx'",
    );
    expect(index.rows).toHaveLength(1);
  });

  it("grants the runtime role full control of the embedding store (re-index needs it)", async () => {
    if (!client) return;
    const { rows } = await client.query<{ privilege_type: string }>(
      `select privilege_type from information_schema.role_table_grants
        where table_name = 'noelia_knowledge_embeddings' and grantee = 'beyu_runtime'
        order by privilege_type`,
    );
    expect(rows.map((r) => r.privilege_type)).toEqual(["DELETE", "INSERT", "SELECT", "UPDATE"]);
  });

  it("keeps model_registry read-only for the runtime role (cost governance is admin-side)", async () => {
    if (!client) return;
    const sel = await client.query<{ x: boolean }>(
      "select has_table_privilege('beyu_runtime', 'model_registry', 'SELECT') as x",
    );
    const upd = await client.query<{ x: boolean }>(
      "select has_table_privilege('beyu_runtime', 'model_registry', 'UPDATE') as x",
    );
    expect(sel.rows[0].x).toBe(true);
    expect(upd.rows[0].x).toBe(false);
  });

  it("leaves the knowledge_sources immutability trigger armed", async () => {
    if (!client) return;
    const { rows } = await client.query<{ enabled: string }>(
      `select tgenabled::text as enabled from pg_trigger t
        where t.tgrelid = 'knowledge_sources'::regclass
          and t.tgname = 'protect_knowledge_original'`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].enabled).toBe("O");
  });
});
