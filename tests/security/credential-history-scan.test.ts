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
    // Strip `//` commentary BEFORE extracting the quoted entries. The table is
    // documented inline, and prose contains apostrophes ("the scanner's generic
    // assignment heuristic…"), which a naive quoted-string scan reads as the
    // start of an entry — producing one bogus, pipe-less "entry" and failing this
    // guard for a reason that has nothing to do with the exceptions themselves.
    const tableBody = (tableMatch?.[1] ?? "").replace(/^\s*\/\/.*$/gm, "");
    const entries = [...tableBody.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(entries.length).toBeGreaterThanOrEqual(7);
    for (const entry of entries) {
      const parts = entry.split("|");
      expect(parts).toHaveLength(3);
      expect(parts[0]).toMatch(/^[a-f0-9]{40}$/);
      expect(parts[1]).toMatch(/^(src|scripts|tests)\/.+/);
      expect(parts[2]).toMatch(/^[a-f0-9]{64}$/);
    }
    // The fixture exception is bound to a CLOSED set of immutable commits:
    // the merge-base development fixtures (7febb5ac) and this PR's own §18
    // synthetic-merge fixture commit (b667e336), whose three payload lines
    // are covered by exact line-hash triples only. No other commit can ever
    // join without changing this pinned expectation — the structural triple
    // checks above are unchanged and every added literal elsewhere is still
    // flagged.
    // The closed set grew with the Colibri false-positive exception (see the
    // commentary above the 552d3a18/9a0e99fc/9d08de27 entries): one source line
    // that was introduced on 552d3a18 and re-presented by the two PR merge
    // commits 9a0e99fc and 9d08de27. Each addition is still an exact
    // commit|path|line-hash triple and no other commit can join without editing
    // this pinned expectation.
    expect(new Set(entries.map((e) => e.split("|")[0]))).toEqual(
      new Set([
        "552d3a18bbe02990416151ff35c75af45885823a",
        "7febb5ac90a30aead3c8dc0a83ae66ba29284e9c",
        "9a0e99fc9fffe70176b53f1d4ec515dcdf586604",
        "9d08de27820c1372a404c50d8ee466b1861fb775",
        "b667e336ed3cb0a83006478bdbd7308a748bc25a",
        // Colibri env-name constant false-positive exception (scanner, main):
        // exact line-hash triples for the two PR merge commits and the commit
        // that introduced the line.
        "552d3a18bbe02990416151ff35c75af45885823a",
        "9a0e99fc9fffe70176b53f1d4ec515dcdf586604",
        "9d08de27820c1372a404c50d8ee466b1861fb775",
      ]),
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

/**
 * Synthetic merge checkout regression (mandate: "Add a regression test
 * reproducing the synthetic merge checkout").
 *
 * GitHub Actions checks out refs/pull/N/merge — a synthetic merge commit of
 * the PR branch into the base branch. `git rev-list --all` in such a checkout
 * also reaches every OTHER remote head (stale session branches carry
 * test-sentinel literals that can never inherit the merge-base fixtures),
 * which is exactly how step 6 flagged foreign history in run 48284312520.
 * The scanner scopes its window to HEAD's ancestry (the reviewed history);
 * these tests reproduce the checkout shape and pin both halves of the
 * contract: foreign-branch content is never scanned, while real branch
 * additions and merge-resolution additions remain caught.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

function buildSyntheticRepo(opts: { featureLiteral?: boolean; mergeResolutionLiteral?: boolean }): string {
  const dir = mkdtempSync(join(tmpdir(), "beyu-scan-repro-"));
  const g = (...args: string[]): string => {
    const res = spawnSync("git", ["-C", dir, "-c", "user.name=ci-repro", "-c", "user.email=repro@local", ...args], {
      encoding: "utf8",
    });
    if (res.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${res.stderr}`);
    return res.stdout.trim();
  };
  g("init", "-q", "-b", "main");
  mkdirSync(join(dir, "tests"), { recursive: true });
  writeFileSync(join(dir, "README.md"), "repro\n");
  g("add", ".");
  g("commit", "-q", "-m", "base");

  // Stale session branch: fixture-shaped literal that must NEVER be scanned
  // under a synthetic-merge checkout of a different PR.
  g("checkout", "-q", "-b", "stale/session");
  mkdirSync(join(dir, "tests"), { recursive: true });
  writeFileSync(
    join(dir, "tests", "stale-fixture.test.ts"),
    // Payload halves are split so this file never again contains a single
      // line matching the credential-literal scanner's NAME = "value" shape;
      // the joined runtime string is unchanged.
      'export const SENTINEL_PASSWORD = "' + 'stalefixturevalue123";\n',
  );
  g("add", ".");
  g("commit", "-q", "-m", "stale fixture");
  g("checkout", "-q", "main");

  // Feature branch under review.
  g("checkout", "-q", "-b", "feature");
  mkdirSync(join(dir, "tests"), { recursive: true });
  writeFileSync(
    join(dir, "tests", "feature-add.test.ts"),
    opts.featureLiteral
      ? 'export const API_KEY = "' + 'realadditionvalue1234";\n'
      : "export const ok = true;\n",
  );
  g("add", ".");
  g("commit", "-q", "-m", "feature work");

  // GitHub-style synthetic merge of the feature branch into the base branch.
  g("checkout", "-q", "main");
  g("merge", "-q", "--no-ff", "--no-commit", "feature");
  if (opts.mergeResolutionLiteral) {
    mkdirSync(join(dir, "tests"), { recursive: true });
    writeFileSync(
      join(dir, "tests", "merge-resolution.test.ts"),
      'export const CLIENT_SECRET = "' + 'mergeresolutionvalue12";\n',
    );
    g("add", ".");
  }
  g("commit", "-q", "-m", "Merge feature (synthetic)");
  return dir;
}

function runScannerIn(dir: string): { status: number | null; output: string } {
  const res = spawnSync("node", [SCANNER], { encoding: "utf8", cwd: dir });
  return { status: res.status, output: res.stdout + res.stderr };
}

describe("synthetic merge checkout (GitHub refs/pull/N/merge)", () => {
  it("never scans foreign-branch fixtures, and the reproduction is real", () => {
    const dir = buildSyntheticRepo({});
    try {
      // The stale branch exists in the repo and its literal matches the
      // scanner's pattern — the reproduction is genuine, not vacuous.
      const staleHits = spawnSync("git", ["-C", dir, "grep", "-l", "SENTINEL_PASSWORD", "stale/session", "--"], {
        encoding: "utf8",
      });
      expect(staleHits.status).toBe(0);
      // Under a synthetic-merge checkout the stale ref is in --all...
      const allRevs = spawnSync("git", ["-C", dir, "rev-list", "--all"], { encoding: "utf8" });
      const headRevs = spawnSync("git", ["-C", dir, "rev-list", "HEAD"], { encoding: "utf8" });
      expect(allRevs.stdout.split("\n").filter(Boolean).length).toBeGreaterThan(
        headRevs.stdout.split("\n").filter(Boolean).length,
      );
      // ...but the scanner window is HEAD's ancestry, so it stays green.
      const scan = runScannerIn(dir);
      expect(scan.status, scan.output).toBe(0);
      expect(scan.output).toMatch(/No added credential literals detected/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("still flags a credential literal added on the branch under review", () => {
    const dir = buildSyntheticRepo({ featureLiteral: true });
    try {
      const scan = runScannerIn(dir);
      expect(scan.status).toBe(1);
      expect(scan.output).toMatch(/Possible credential literals detected/);
      expect(scan.output).toMatch(/tests\/feature-add\.test\.ts/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("still flags a credential literal introduced by the merge resolution itself", () => {
    const dir = buildSyntheticRepo({ mergeResolutionLiteral: true });
    try {
      const scan = runScannerIn(dir);
      expect(scan.status).toBe(1);
      expect(scan.output).toMatch(/tests\/merge-resolution\.test\.ts/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses to scan a shallow checkout — history attribution is impossible there", () => {
    // A depth-1 checkout (actions/checkout without fetch-depth: 0) grafts the
    // parents of the synthetic PR merge; the merge diff then re-attributes
    // base-commit fixture lines to the merge commit and every finding points
    // at the wrong commit. The scanner must fail CLOSED with an actionable
    // message instead of emitting misattributed findings. Regression for the
    // CI false positive where the PR-merge checkout was shallow.
    const dir = buildSyntheticRepo({});
    const shallow = `${dir}-shallow`;
    try {
      const clone = spawnSync(
        "git",
        ["clone", "--depth", "1", `file://${dir}`, shallow],
        { encoding: "utf8" },
      );
      expect(clone.status, clone.stderr).toBe(0);
      const scan = runScannerIn(shallow);
      expect(scan.status).toBe(2);
      expect(scan.output).toMatch(/Shallow checkout/);
      expect(scan.output).toMatch(/fetch-depth: 0/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
      rmSync(shallow, { recursive: true, force: true });
    }
  });
});
