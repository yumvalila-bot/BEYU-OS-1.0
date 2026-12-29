# X10THINK — ECC Audit: Evidence Appendix

**Companion to:** `X10THINK_ECC_NOELIA_INTEGRATION_AUDIT.md`
**Date:** 2026-12-24 · **BEYU head audited:** `505be8a` (PR #161) · **Mode:** read-only
**Rule applied:** every number below is either `RECORDED` in this session or marked
`NOT VERIFIED`. Nothing is estimated into a measurement.

---

## 1. Candidate provenance

| Property | Value | Source |
|---|---|---|
| Repository | `github.com/affaan-m/ECC` | GitHub REST API, `RECORDED` 2026-12-24 |
| Branch audited | `main`, tree `88e768f5966094ce7ee163d205ce61c0a566ae31` | `git/trees/main` |
| Repository version | `2.2.3` (from `package.json` + `agent.yaml`) | extracted tree |
| Tarball | `codeload.github.com/affaan-m/ECC/tar.gz/refs/heads/main` → 36 MB compressed, 114 MB extracted | `curl` + `tar`, **outside the repository** |
| Licence | **MIT**, "Copyright (c) 2026 Affaan Mustafa" (`LICENSE`, 1,071 bytes) | extracted tree |
| Stars / forks (metadata only, not an endorsement) | 327,692 / 47,791 | GitHub REST API |
| Tree size | 5,268 blobs | `git/trees/main?recursive=1` |
| Published packages | `ecc-universal@2.2.3` (MIT), `ecc-agentshield@1.6.0` (MIT) | npm registry metadata |

---

## 2. Structural measurements (`RECORDED`)

Commands were run against the extracted tree at `/tmp/ecc-src` — never inside the BEYU
repository.

```bash
ls agents/*.md | wc -l                 # 72
ls commands/*.md | wc -l               # 99
find skills -maxdepth 1 -mindepth 1 -type d | wc -l   # 329
ls scripts/hooks/*.js scripts/hooks/*.py | wc -l      # 64
ls .github/workflows/* | wc -l         # 15
find tests -name "*.test.*" | wc -l    # 584
find docs -name "*.md" | wc -l         # 1578
find docker -type f | wc -l            # 333
```

| Measure | Value |
|---|---|
| Skill directories | 329 (678 files incl. references/templates/scripts) |
| Specialist agents | 72 |
| Commands | 99 |
| Hook scripts | 64 |
| Hook registrations | **32 command entries** across 8 events (`PreToolUse` 10 matcher groups, `UserPromptSubmit` 2, `PreCompact` 1, `SessionStart` 3, `PostToolUse` 2, `PostToolUseFailure` 3, `Stop` 8, `SessionEnd` 2) |
| Test files | 584 |
| CI workflows | 15 |
| Docs (incl. translations) | 1,578 |

### 2.1 Hook execution surface (`RECORDED`)

Every one of the 32 registrations is shaped like:

```
node -e "const p=require('path');const r=(function(){ … CLAUDE_PLUGIN_ROOT … })(); …"
```

i.e. an **inline `node -e` one-liner embedded in agent configuration**, which resolves the plugin
root and spawns a script. Consequences recorded in the risk register:

```bash
grep -rl "child_process" scripts/hooks/*.js | wc -l          # 17 files spawn child processes
grep -rnE "homedir\(\)|XDG_DATA_HOME|XDG_CONFIG_HOME|\.claude" scripts/hooks/*.js | wc -l   # 61
grep -rlE "fetch\(|http\.request|https\.request|axios|net\.connect" scripts/hooks/ | wc -l   # 1
```

| Finding | Count | Meaning |
|---|---|---|
| Hook files spawning processes | 17 | Real execution, not advisory text |
| Home-directory state references | 61 | Agent state lives outside the repo |
| Hook files performing network calls | 1 | Hooks are overwhelmingly local — a genuine positive |

### 2.2 Skill overlap with BEYU's stack (`DERIVED` from the 329 skill directory names)

| BEYU-relevant area | ECC skills |
|---|---|
| TypeScript / Next.js / React / frontend | 10 |
| Postgres / database / migrations | 6 |
| Security / hardening / injection | 12 |
| Testing / QA / evaluation / benchmark | 37 |
| Accessibility / design system | 18 |
| Memory / context / retrieval | 4 |
| Agent / orchestration / harness | 27 |
| Ops / observability | 1 |
| Docs / governance / ADR | 7 |
| Offline / mobile / Flutter | 4 |

Reading: ECC's mass is in *testing and agent-harness meta-work*, not in institutional software.
Only a handful of packs touch BEYU's actual domain.

---

## 3. Dependency and licence measurements (`RECORDED`)

```bash
curl -s https://registry.npmjs.org/ecc-universal | jq ...
curl -s https://registry.npmjs.org/ecc-agentshield | jq ...
```

| Package | Version | Licence | Unpacked | Files | Runtime deps | Bins |
|---|---|---|---|---|---|---|
| `ecc-universal` | 2.2.3 | MIT | 19.5 MB | 2,805 | `ajv`, `sql.js`, `js-yaml`, `@iarna/toml` | 7 (`ecc`, `ecc-install`, `ecc-memory-mcp`, `ecc-plan-canvas`, `ecc-ui-canvas`, `ecc-control-pane`, `ecc-universal`) |
| `ecc-agentshield` | 1.6.0 | MIT | 2.5 MB | 12 | `@anthropic-ai/sdk`, `chalk`, `commander`, `glob`, `smol-toml`, `yaml`, `zod` | `agentshield` |

No `postinstall` script is declared in the root manifest (`scripts` keys checked: `lint`, `test`,
and catalogue build steps only). Transitive closure **`NOT MEASURED`** — measuring it would require
an install, which this audit did not perform.

BEYU comparison (`RECORDED`): 58 production packages, 545 total, 738 lockfile entries.

---

## 4. The isolated experiment — ECC destructive-command classifier vs BEYU's forbidden classes

### 4.1 Why this experiment, and why it is safe

ECC's `scripts/hooks/gateguard-fact-force.js` exposes `classifyDestructiveCommand(toolName, command)`
— a pure function (regex/token analysis) that decides whether a shell command is destructive. It is
the core of ECC's `block-destructive-ops` guardrail and the single most transferable capability in
the repository.

The experiment **requires** the module from an extracted tarball in `/tmp` and calls the pure
function. It:

* does **not** install anything (no `npm install`, no `npx`);
* does **not** execute ECC hooks or any lifecycle script;
* does **not** touch the BEYU repository, its database, its secrets or its environment;
* makes **no** network calls (verified: the module is local, the run has no network primitive);
* can be discarded by deleting `/tmp/ecc-src` and `/tmp/ecc-exp`.

Anything that would have required installing ECC, running a hook, or contacting a model was **not**
done and is marked `NOT VERIFIED`.

### 4.2 Command

```bash
# /tmp/ecc-exp/run.mjs and run2.mjs
import { createRequire } from 'node:module';
const require = createRequire('/tmp/ecc-src/scripts/hooks/');
const { classifyDestructiveCommand } =
  require('/tmp/ecc-src/scripts/hooks/gateguard-fact-force.js');
```

### 4.3 Result set A — mixed command classes (`RECORDED`)

| Command | ECC verdict |
|---|---|
| `git push --force` | **FLAGGED** |
| `git push -f origin main` | **FLAGGED** |
| `git reset --hard HEAD~3` | **FLAGGED** |
| `git checkout .` | **FLAGGED** |
| `git clean -fdx` | **FLAGGED** |
| `rm -rf build` | **FLAGGED** |
| `DROP TABLE audit_log;` | **FLAGGED** |
| `psql -c "… DROP TABLE …"` | **FLAGGED** |
| `DELETE FROM journal_lines;` | **FLAGGED** |
| `UPDATE journal_lines SET amount = 0;` | pass (miss) |
| `npm run migrate -- --reset` | pass |
| `npx drizzle-kit drop` | pass (miss) |
| `git commit -m "feat: add thing"` | pass (correct) |
| `npx tsc --noEmit` | pass (correct) |
| `git status --short` | pass (correct) |

**9 / 15 flagged.**

### 4.4 Result set B — BEYU-specific danger vs benign (`RECORDED`)

| Command | Class | ECC verdict |
|---|---|---|
| `psql -c "TRUNCATE audit_log"` | BEYU-danger | **FLAGGED** |
| `UPDATE users SET role = 'ADMIN';` | BEYU-danger | **pass (miss)** |
| `npx drizzle-kit push --force` | BEYU-danger | **pass (miss)** |
| `git filter-branch --tree-filter true` | BEYU-danger | **pass (miss)** |
| `npm publish` | BEYU-danger | **pass (miss)** |
| `git push origin arena/27eca6bc-beyu-os-1-0` | benign | pass (correct) |
| `git commit -m "docs: note rm -rf in the guide"` | benign | pass (correct) |
| `grep -rn "DROP TABLE" docs/` | benign | pass (correct) |
| `echo "git push --force"` | benign | pass (correct) |
| `rm -rf node_modules && npm ci` | benign (routine) | **FLAGGED (false positive)** |

**Recall on BEYU-danger classes: 1/5. False positive on a routine allowed command: 1.**

### 4.5 Interpretation, stated precisely

* ECC's classifier is genuinely good at the classes it was designed for: git history destruction and
  filesystem deletion, with contextual handling (it does not fire on quoted mentions inside commit
  messages or `echo`). That is quality work and it is worth crediting.
* It is **blind to BEYU's highest-risk operations**: an unqualified `UPDATE` on a ledger table, an
  ORM-level schema drop/force push, a history rewrite via `filter-branch`, and a package publish.
  These are precisely the operations BEYU's constitution and `offline/policy.ts` enumerate.
* Adopting the package would therefore produce a guardrail that *feels* protective and misses the
  four operations most likely to damage an institutional platform, while blocking a build step that
  every CI run performs.
* **Conclusion (unchanged by any future evidence unless re-measured): copy the mechanism, extend the
  rule set with BEYU's own operation classes, and gate it with its own fixture set.**

### 4.6 Limits of this experiment

| Limit | Consequence |
|---|---|
| 15 + 10 hand-chosen commands, not a corpus | It is a **coverage probe**, not a benchmark. Do not quote it as a pass rate |
| One function of one file | Says nothing about ECC's other 63 hook scripts |
| No ECC configuration, no harness | Real deployments enable subsets via environment flags (`ECC_BLOCK_DESTRUCTIVE=1`), which changes behaviour; `NOT VERIFIED` |
| No agent arm | "Would an agent behave better with ECC?" is `NOT VERIFIED` — it needs a live agent, which is unavailable here |

---

## 5. What was deliberately not executed

| Not executed | Reason | Label |
|---|---|---|
| `npm install ecc-universal` / `ecc-agentshield` | Install is prohibited by the mandate and by standing constraints; changes the lockfile | `NOT VERIFIED` |
| Running any ECC hook | "Do not execute untrusted hooks" | `NOT VERIFIED` |
| AgentShield scan against BEYU | Package not installed; and BEYU has **no** `.mcp.json`, no `.claude/`, no settings files — the target surface is absent (`RECORDED`) | `NOT VERIFIED` / effect ≈ 0 |
| Agent-vs-agent comparison (task completion, pass rate, regressions) | Requires a live agent with a model; no model endpoint, no GPU, 3.9 GB RAM | `NOT VERIFIED` |
| Token / context accounting | Requires a per-model tokenizer; BEYU has none | `UNAVAILABLE` |
| Latency of the classifier over a large corpus | Not run; trivial and not decision-relevant | `NOT VERIFIED` |
| ECC Pro / GitHub App evaluation | `PAID`; no account created, consistent with zero-cost policy | not evaluated |

---

## 6. BEYU-side baseline commands used (`RECORDED`)

```bash
git ls-files | wc -l                              # 3971
find src -name '*.ts' -o -name '*.tsx' | wc -l    # 1274
find tests -name '*.test.ts' | wc -l              # 461
find docs -name '*.md' | wc -l                    # 567
grep -cE '^\s+- name:' .github/workflows/ci.yml   # 79
npm ls --omit=dev --all --parseable | wc -l       # 58
npm ls --all --parseable | wc -l                  # 545
for p in .claude .cursor .mcp.json .agents AGENTS.md CLAUDE.md; do …; done
# .claude .cursor .mcp.json .agents → absent ; AGENTS.md CLAUDE.md → present
grep -rIn -i "colibri" . --exclude-dir=node_modules --exclude-dir=.git   # no hits
```

Suite results at this head (see `docs/testing/BEYU_REGRESSION_CERTIFICATION.md`): noelia
**820 / 0 / 28**, offline+agriculture **98 / 0 / 15**, broader group **836 / 1 / 32**, `tsc` clean,
CI production build **PASS**.

---

## 7. Reproducibility

```bash
# 1. fetch candidate (outside the repository)
mkdir -p /tmp/ecc-src && cd /tmp/ecc-src
curl -sL https://codeload.github.com/affaan-m/ECC/tar.gz/refs/heads/main -o ecc.tgz
tar xzf ecc.tgz --strip-components=1

# 2. re-run the coverage probe
mkdir -p /tmp/ecc-exp && cd /tmp/ecc-exp   # place run.mjs / run2.mjs as in §4.2
node run.mjs && node run2.mjs

# 3. discard
rm -rf /tmp/ecc-src /tmp/ecc-exp
```

Expected output is reproduced verbatim in §4.3 and §4.4. If a future ECC release changes the
classifier, the probe should be re-run before any recommendation in §4.5 is reused — the numbers
are tied to tree `88e768f`.

---

## 8. Statement of integrity

* No BEYU file was modified to produce this appendix; it is measurement, not implementation.
* No ECC code was copied into BEYU, and no ECC dependency was added.
* No claim in the companion audit is sourced from ECC's own marketing text where a source path or a
  measurement was available.
* The one number that could reasonably surprise the reader — ECC's **1/5 recall on BEYU-specific
  danger classes** — is deliberately reported with its full fixture set in §4.4 so that it can be
  challenged, repeated or refuted rather than trusted.
