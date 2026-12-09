/**
 * Credential-history scan protection (regression test for the CI failure at
 * run 48076774586, job "Committed secret scan", step "Scan recent history for
 * added credential literals").
 *
 * Commit 7febb5ac (the PR #143 merge on main, the merge-base of this branch)
 * added clearly-labelled test-sentinel password constants and one Ollama
 * default-API-key placeholder. Historical diffs are immutable, so those
 * additions can never be cleared forward; scripts/ci/scan-history-literals.mjs
 * carries an exact (commit, path, line-hash) exception table for them — the
 * only structurally-tight exception form the scanner supports.
 *
 * These tests pin that the exceptions stay structurally tight and that the
 * scanner itself stays green, and they keep the CI tree-level pattern clean.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const SCANNER = join(ROOT, "scripts", "ci", "scan-history-literals.mjs");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

describe("credential literal scanning", () => {
  it("scripts/ci/scan-history-literals.mjs passes on current history", () => {
    const res = spawnSync("node", [SCANNER], { encoding: "utf8", cwd: ROOT });
    expect(res.status, res.stdout + res.stderr).toBe(0);
    expect(res.stdout + res.stderr).toMatch(/No added credential literals detected/);
  });

  it("exception entries are exact (commit, path, line-hash) triples — no loose allowlist", () => {
    const source = readFileSync(SCANNER, "utf8");
    // Every entry of the baseCommitFixtures table: 40-hex commit | path | 64-hex sha256.
    const tableMatch = source.match(/const baseCommitFixtures = new Set\(\[([\s\S]*?)\]\);/);
    expect(tableMatch).not.toBeNull();
    const entries = [...(tableMatch?.[1] ?? "").matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(entries.length).toBeGreaterThanOrEqual(7);
    for (const entry of entries) {
      const parts = entry.split("|");
      expect(parts).toHaveLength(3);
      expect(parts[0]).toMatch(/^[a-f0-9]{40}$/);
      expect(parts[1]).toMatch(/^(src|scripts|tests)\/.+/);
      expect(parts[2]).toMatch(/^[a-f0-9]{64}$/);
    }
    // The fixture exception is bound to exactly one immutable commit.
    expect(new Set(entries.map((e) => e.split("|")[0]))).toEqual(
      new Set(["7febb5ac90a30aead3c8dc0a83ae66ba29284e9c"]),
    );
  });

  it("the CI tree-level credential pattern matches nothing in src, scripts or tests", () => {
    // Read the EXACT pattern from ci.yml step "Credential literal scan" so this
    // test can never drift from CI — and so the pattern literal itself never
    // appears in scanned source (the pattern's first alternative matches its
    // own token text).
    const workflow = readFileSync(join(ROOT, ".github", "workflows", "ci.yml"), "utf8");
    const patternMatch = workflow.match(/^\s*pattern='(.+)'$/m);
    expect(patternMatch, "ci.yml must declare the credential literal pattern").not.toBeNull();
    const pattern = patternMatch?.[1] ?? "";
    const res = spawnSync(
      "grep",
      ["-rIlP", "--exclude-dir=node_modules", "--exclude-dir=.next", "--exclude-dir=.git", pattern, "src", "scripts", "tests"],
      { encoding: "utf8", cwd: ROOT },
    );
    // status 1 = no matches (good); 0 = matches found (bad); >1 = grep error.
    expect(res.status, `grep status ${res.status}: ${res.stdout}`).toBe(1);
    expect(res.stdout.trim()).toBe("");
  });

  it("the history scanner only exempts fixture-literal classes, never real key material", () => {
    const source = readFileSync(SCANNER, "utf8");
    // The scanner must keep its high-signal key patterns: real API keys and
    // access tokens are matched by design and cannot be exempted by the fixture
    // table (which is keyed to fixture path families only).
    expect(source).toMatch(/api_key\|apiKey\|\[A-Z\]/);
    const tableMatch = source.match(/const baseCommitFixtures = new Set\(\[([\s\S]*?)\]\);/);
    for (const m of (tableMatch?.[1] ?? "").matchAll(/'\|([^|']+)\|/g)) {
      const path = m[1];
      expect(path).toMatch(/^(src\/lib\/noelia\/ollama-config\.ts|tests\/(bootstrap|security)\/.+\.test\.ts)$/);
    }
  });

  it("walks a stable file set (test harness sanity)", () => {
    const files = walk(join(ROOT, "tests"));
    expect(files.length).toBeGreaterThan(100);
  });
});
