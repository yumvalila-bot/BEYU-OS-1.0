/**
 * Clean-install grant guard (regression test for the CI failure at
 * run 48076774531 / 48076774586: "Clean install of all repository migrations"
 * and "Apply canonical root migrations").
 *
 * The beyu_runtime role is provisioned by scripts/setup-db-role.ts AFTER the
 * migrations run (see ci.yml step "Provision non-superuser runtime role" and
 * db-release.yml step "Provision finite-privilege application roles in
 * scratch"). A bare `GRANT ... TO beyu_runtime` inside a migration therefore
 * fails a from-scratch clean install with SQLSTATE 42704
 * (role "beyu_runtime" does not exist). Migration 0088 documents this exact
 * defect and the canonical remedy: a DO block guarded by
 * `IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'beyu_runtime')`.
 *
 * This test pins the doctrine: every GRANT addressed to beyu_runtime in
 * drizzle/*.sql must sit inside such a guarded block. It failed against the
 * unguarded grants first shipped in 0098/0099/0100 (reproducing the CI
 * failure at statement level) and passes with the guarded form.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DRIZZLE_DIR = join(process.cwd(), "drizzle");

/** A DO block (plpgsql): anonymous `$$ ... $$` or named `$tag$ ... $tag$`. */
const DO_BLOCK = /\bDO\s+(\$\$|\$[A-Za-z_]\w*\$)[\s\S]*?\1/gi;

const ROLE_GUARD = /IF\s+EXISTS\s*\(\s*SELECT\s+1\s+FROM\s+pg_roles\s+WHERE\s+rolname\s*=\s*'beyu_runtime'\s*\)/i;

/** GRANT statements addressed to the runtime role (EXECUTE-wrapped or bare). */
const RUNTIME_GRANT = /GRANT\s+[^;]*?\bTO\s+(?:beyu_runtime|"beyu_runtime")/gi;

/** Remove `--` line comments so prose about GRANTs is never scanned as SQL. */
const stripComments = (sql: string) =>
  sql
    .split("\n")
    .map((line) => line.replace(/--.*$/, ""))
    .join("\n");

describe("migration runtime grants are role-existence-guarded (clean-install safety)", () => {
  const files = readdirSync(DRIZZLE_DIR).filter((f) => /^\d+_.*\.sql$/.test(f)).sort();

  it("finds the migration corpus", () => {
    expect(files.length).toBeGreaterThan(100);
    expect(files).toContain("0088_standards_catalogue_read_only.sql");
    expect(files).toContain("0098_trust_savings_investments_income.sql");
    expect(files).toContain("0099_trust_beneficiary_distribution_administration.sql");
    expect(files).toContain("0100_banking_registry_connectors_transactions.sql");
    expect(files).toContain("0101_family_office_policy_tasks_delegations.sql");
  });

  it("never issues a bare GRANT to beyu_runtime outside a role-guarded DO block", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const sql = stripComments(readFileSync(join(DRIZZLE_DIR, file), "utf8"));
      // Remove every guarded DO block; anything left must not grant to beyu_runtime.
      const stripped = sql.replace(DO_BLOCK, (block) => (ROLE_GUARD.test(block) ? "" : block));
      for (const match of stripped.matchAll(RUNTIME_GRANT)) {
        offenders.push(`${file}: ${match[0].replace(/\s+/g, " ").slice(0, 80)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("guards every beyu_runtime grant block with the pg_roles existence check", () => {
    const unguarded: string[] = [];
    for (const file of files) {
      const sql = stripComments(readFileSync(join(DRIZZLE_DIR, file), "utf8"));
      for (const match of sql.matchAll(DO_BLOCK)) {
        const block = match[0];
        RUNTIME_GRANT.lastIndex = 0;
        if (!RUNTIME_GRANT.test(block)) continue;
        RUNTIME_GRANT.lastIndex = 0;
        if (!ROLE_GUARD.test(block)) {
          unguarded.push(`${file}: unguarded DO block granting to beyu_runtime`);
        }
      }
    }
    expect(unguarded).toEqual([]);
  });

  it("keeps the 0088 canonical remedy comment as the documented precedent", () => {
    const sql = readFileSync(join(DRIZZLE_DIR, "0088_standards_catalogue_read_only.sql"), "utf8");
    expect(sql).toMatch(/role "beyu_runtime" does not exist/);
    expect(ROLE_GUARD.test(sql)).toBe(true);
  });
});
