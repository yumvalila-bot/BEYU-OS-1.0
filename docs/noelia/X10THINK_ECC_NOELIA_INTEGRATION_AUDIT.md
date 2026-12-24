# X10THINK — ECC × NOELIA EFFECTIVENESS AND INTEGRATION AUDIT

**BEYU repository:** `yumvalila-bot/BEYU-OS-1.0` · base commit `92cea2c9` · audited at branch head `505be8a`
**PR:** #161 (open, unmerged) · **Audit date:** 2026-12-24 · **Mode:** READ-ONLY discovery and audit
**Candidate:** `affaan-m/ECC` — main branch tree `88e768f5966094ce7ee163d205ce61c0a566ae31`, `ecc-universal@2.2.3`
**Licence of candidate:** MIT (© 2026 Affaan Mustafa) — recorded from `LICENSE` in the extracted tree
**Nothing was installed, executed inside BEYU, or merged.** One isolated, network-free experiment was run outside the repository against an extracted source tarball; it is documented in `X10THINK_ECC_EXPERIMENT_EVIDENCE.md`.

Evidence vocabulary: `RECORDED` (observed in this session) · `DERIVED` (computed from recorded data) ·
`ESTIMATED` (reasoned, not measured) · `SIMULATED` · `PREDICTED` · `UNAVAILABLE` · `NOT VERIFIED`.

---

# 1. Executive technical assessment

**Verdict: CONDITIONAL GO for three narrow adoptions, all delivered as in-repo patterns and
documentation — zero ECC installation. NO-GO for ECC as a runtime, hook layer, memory store,
learning engine or MCP layer inside BEYU.**

ECC is a high-quality, genuinely engineered *developer-agent harness* (72 specialist agents,
329 skills, 99 commands, 64 hook scripts, 584 tests, 15 CI workflows, a Rust multi-session
daemon, a scanner product). It is not an institutional intelligence layer and it was never
designed to be one. Its design centre — *maximise what a coding agent can do autonomously in a
developer's repository* — is the exact inverse of NOELIA's design centre, *bound what an
intelligence layer may do inside a governed institution*.

That inversion is the whole finding. The three things ECC does that BEYU does not, and that are
worth having, are small, local and mechanism-shaped:

| # | Adoptable idea | Why it is genuinely missing in BEYU | What it must not become |
|---|---|---|---|
| A1 | **Pre-flight destructive-operation classifier** for AI-authored commands | BEYU's guardrails are *after the act* (CI, drift gate, migration ledger, RLS audit). A force-push or `drizzle-kit drop` issued by an assistant is caught only after damage | Not a hook framework, not an installed dependency |
| A2 | **Task-level agent pass-rate benchmark** (declarative task + executable judge) | BEYU measures *retrieval* (`eval:retrieval`), *golden answers* (`learning.ts`) and *suites*, but not "can an agent complete task X in this repo, and did it regress?" | Not a second orchestrator or an agent runtime |
| A3 | **Skill/agent catalogue freshness validators** as CI gates | BEYU has `assertSkillRegistryIntegrity()` at unit level; it has no CI gate that fails when the catalogue references files, capabilities or stages that no longer exist | Not a second skill registry |

Everything else in ECC is either already implemented in BEYU in a stricter form, or would
introduce a competing core. Measured, not assumed: BEYU already holds the equivalents of ECC's
memory, learning, evaluation, tool registry, guardrails-in-CI, and quality gates — with
authorization, tenant isolation and audit attached, which ECC's equivalents have no notion of.

**The one measurable thing ECC's guardrails actually got wrong for BEYU** (isolated experiment,
reproducible, §7 of the evidence appendix): against five command classes that BEYU's own
constitution forbids, ECC's classifier recalled **1/5** — it missed `UPDATE … SET` without a
predicate, `drizzle-kit push --force`, `git filter-branch` and `npm publish` — and it **flagged a
routine allowed command** (`rm -rf node_modules && npm ci`) as destructive. ECC's guardrail is
good engineering pointed at a different threat model. Copying its list would not protect BEYU;
copying its *shape* — plus BEYU's own operation classes — would.

**Final objective status:** NOELIA becomes marginally more secure and more measurable (A1, A2, A3
are all additive and removable). Its architecture does not become more fragmented, because no
new authority, store, gateway, orchestrator or identity is introduced. **ONE NOELIA. ONE HIVE.
ONE GOVERNED INTELLIGENCE ARCHITECTURE.**

---

# 2. Verified repository baseline

Everything in this section was observed in this session (`RECORDED`); nothing is taken from a
document's claim about itself.

## 2.1 BEYU shape

| Property | Value | How observed |
|---|---|---|
| Tracked files | 3,971 | `git ls-files | wc -l` |
| TypeScript/TSX sources | 1,274 | `find src -name '*.ts*'` |
| Test files | 461 | `find tests -name '*.test.ts'` |
| Docs (Markdown) | 567 | `find docs -name '*.md'` |
| CI workflow steps | 79 named steps | `.github/workflows/ci.yml` |
| Production dependency packages | 58 (545 incl. dev, 738 lockfile entries) | `npm ls --omit=dev/-all --parseable`, `package-lock.json` |
| Dev-agent config present | `CLAUDE.md` (251 lines), `AGENTS.md` (194 lines) | filesystem |
| **Absent** dev-agent config | `.claude/`, `.cursor/`, `.mcp.json`, `.agents/` | filesystem check — **no hook or MCP surface exists in BEYU** |

## 2.2 NOELIA / HIVE identity and control plane

| Capability | Implementation | Status |
|---|---|---|
| Canonical identity | `src/lib/noelia/canonical-identity.ts`, `cognitive/brain-contracts.ts` (`NOELIA_CANONICAL_IDENTITY`, 8 brain ids) | IMPLEMENTED |
| Sole orchestrator | `hive-runtime.ts` → `tool-registry.ts`; `cognitive/queen-bee.ts` | IMPLEMENTED |
| Specialist workforce | `cognitive/workforce.ts` | IMPLEMENTED |
| **Skill registry + lifecycle** | `cognitive/agent-skills.ts` — `SKILL_LIFECYCLE_STAGES = SPECIFY, PLAN, BUILD, TEST, REVIEW, SIMPLIFY, SHIP`; `AGENT_SKILLS` catalogue with per-stage evidence, `BLOCKED` as a first-class state, `assertSkillRegistryIntegrity()` | IMPLEMENTED — **this is the "skill registry" ECC must not duplicate** |
| **Governed learning** | `cognitive/learning.ts` — `evaluateAnswer`, `compareToBaseline`, `prepareCorrectionProposal` returning `PENDING_APPROVAL` with a blocklist that refuses any proposal touching permissions, authorization, policy, RLS, tenant scope, approvals | IMPLEMENTED — **this is the learning gate ECC's instincts would bypass** |
| Memory | `memory.ts`, `enterprise-memory.ts`, `personalization.ts`, `context-resolver.ts`, `knowledge-fabric.ts`, `cognitive/decision-memory.ts` | IMPLEMENTED — **one memory source of truth** |
| Knowledge / retrieval | `knowledge-retrieval.ts`, `knowledge-indexer.ts`, `retrieval-core.ts`, `embedding-spaces.ts`, `retrieval-bench.ts` | IMPLEMENTED (`npm run eval:retrieval`) |
| Model gateway | `model-gateway.ts`, `model-provider.ts`, `inference-routing.ts`, `ollama-provider.ts`, `zero-cost-policy.ts` | IMPLEMENTED — **one gateway, `UNKNOWN` cost class blocked** |
| Injected-prompt defence | `docs/noelia/NOELIA_SECURITY_ATTACK_MATRIX.md` (18 attacks) + `tests/noelia/security/attack-matrix.test.ts` (20 tests) + `tests/noelia/adversarial-ai-security.test.ts` | ENFORCED |
| Governance / approvals | `governance.ts`, `human-approval.ts`, `execution-control.ts`, `compliance-engine.ts`, `nnif.ts` | IMPLEMENTED |
| Observability | `observability.ts`, `resilience.ts`, `continuous-assurance.ts`, `phase5-status.ts`, `src/lib/release/*` | IMPLEMENTED |
| Offline envelope governance | `src/lib/offline/policy.ts` (added PR #161, 24 tests) | IMPLEMENTED |

## 2.3 Measured test / gate state at this head

| Gate | Result |
|---|---|
| `tests/noelia` | **820 passed / 0 failed / 28 skipped** |
| `tests/agriculture` + `tests/offline` | **98 passed / 0 failed / 15 skipped** |
| Broader regression group (architecture, registry, security, authorization, tenant-isolation, system) | **836 passed / 1 failed (shallow-clone secret scan) / 32 skipped** |
| `tsc --noEmit` (4096 MB) | clean |
| CI run `51587021571` for `34bb335` | typecheck, lint, SCG governance, migrations 0000–0107, determinism, drift, expand/contract, DR drill, RLS role boundaries, **production build (with and without runtime secrets)** all `success`; full regression was still running when recorded |
| `next build` in this sandbox | **NOT TESTED** — OOM at 3.9 GB (environmental; CI passed the same gate) |

## 2.4 Existing "ECC, Colibri and related integrations"

Searched the whole repository: **none.** `grep -ri colibri` → no hits. `ecc` appears only as the
elliptic-curve token in a Health OS TLS label. There is no prior ECC integration, no Colibri
integration, no MCP server, no agent hook layer, and no `.claude` directory in BEYU. This audit
therefore starts from zero, and the Graphify precedent
(`docs/noelia/NOELIA_GRAPHIFY_ASSESSMENT.md` — "identify the project precisely, then decide")
is the method followed here.

---

# 3. ECC-to-NOELIA capability matrix

Measurements marked `RECORDED` come from the extracted tree (`docs` = 1,578 files; `tests` = 584;
note that a large share of `docs` is translation of the same content).

| # | ECC component | What it actually does (from source) | BEYU equivalent | Is BEYU's more suitable? | Missing capability in BEYU | Can ECC complement? | Licence / deps / security | Integration + maintenance cost | Expected benefit / limitation | Decision |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | **Agents** (72 `agents/*.md`) | Dev-time specialist personas (architect, reviewer, build-resolver, e2e-runner, healthcare-reviewer…) invoked by a coding assistant | `cognitive/workforce.ts` + 8 brains + `tool-registry.ts` (institutional specialists with permissions) | **Different problem.** BEYU agents act inside authorization; ECC agents edit files | None for the institution; a gap only for *developer* review personas | Prose checklists only | MIT; no runtime | Near zero as documents; high as a second agent registry | Benefit: better codified review prompts. Limit: not enforceable, cannot be granted authority | **REFERENCE** (adopt 2–3 checklists as docs) |
| 2 | **Skills** (329 dirs / 678 files) | Reusable instruction packs (`SKILL.md` + references/scripts/templates) that a harness loads contextually | `cognitive/agent-skills.ts` — a 7-stage **lifecycle/evidence** registry, not an instruction library | Yes for lifecycle; **no** for the "library of coding instructions" role | No curated library of repo-specific coding instructions | Partially — as cited prose, never as a parallel registry | MIT; some skills ship scripts (`.py`, `.sh`) that would have to be reviewed individually | Low if copied by hand, high if imported wholesale | Benefit: ready-made review heuristics. Limit: 329 packs targeting many stacks; opaque heuristic authority | **REFERENCE** (no import; no second registry) |
| 3 | **Continuous Learning v2 / instincts** | Hook-observed atomic "instincts" with confidence 0.3–0.9, stored per-project in `~/.local/share/ecc-homunculus/…`, analysed by a **background Haiku agent**, "evolved" into skills/commands/agents | `cognitive/learning.ts` golden cases + baseline comparison + `prepareCorrectionProposal` → `PENDING_APPROVAL`, governance blocklist; `evaluation-engine.ts` | **Yes, decisively.** BEYU's gate is human approval; ECC's is confidence score | A cheap *observation capture* step (recording "the assistant was corrected here") | No — as an engine it duplicates and bypasses the gate | MIT code; **observer uses a paid model (Haiku)**; writes a **second memory store** outside the DB | High: second store, paid inference, ungoverned promotion path | Benefit: frictionless lesson capture. Limit: exactly the ungoverned learning BEYU forbids | **NO-GO** (engine). Shape may inform A2 |
| 4 | **Persistent memory** (Memory Vault, `unified-memory`, `memory.schema.json`, `ecc-memory-mcp`) | Markdown `ecc.memory.v1` documents in a local vault + an MCP server + CLI; explicitly "not a substitute for governed project documentation" | `enterprise-memory.ts`, `memory.ts`, `knowledge-fabric.ts`, `cognitive/knowledge-graph.ts`, `docs/noelia/NOELIA_MEMORY_GOVERNANCE.md` | Yes — BEYU's memory is tenant-scoped, auditable, permissioned | None that matters | No | MIT; adds a CLI + MCP binary (`ecc-memory-mcp`) + `sql.js` | Medium–high (third store to secure and back up) | Benefit: cross-harness handoff. Limit: a second memory source of truth | **NO-GO** |
| 5 | **Hooks / guardrails** (64 scripts, 32 hook entries over 8 events) | Runs code on `PreToolUse`, `PostToolUse`, `SessionStart/End`, `Stop`, `PreCompact`, `UserPromptSubmit`. Notables: `block-destructive-ops`, `gateguard-fact-force` (token-level argv analysis), `config-protection`, `hook-input-limits`, `hook-watchdog` | CI gates (79 steps), migration ledger, drift gate, RLS assertions, `verify:scg`, secret scan — all **after** the act | Yes for enforcement authority; **no** for pre-flight timing | **A pre-flight guard before an AI-authored destructive command runs** | **Yes — as a pattern**, reimplemented dependency-free | MIT; hooks require 32 inline `node -e` commands in agent settings; 17 hook files spawn child processes; 61 home-directory references | Zero if reimplemented in-repo; **high** if installed | Benefit: stops force-push/drop before damage. Limit: measured recall **1/5** on BEYU-specific classes, 1 false positive | **CONDITIONAL GO — A1** (pattern only) |
| 6 | **AgentShield** (`ecc-agentshield@1.6.0`) | Scans **agent configuration** (hooks, MCP servers, permissions, prompts) for injection risk/misconfig; SARIF/HTML/JSON reports; policy packs; GitHub Action | `npm run scan:secrets`, CI committed-secret scan, `tests/noelia/security/attack-matrix.test.ts`, `adversarial-ai-security.test.ts`, `src/lib/noelia/nnif.ts` | Yes for the surfaces BEYU actually has | Nothing — BEYU has **no** MCP servers, **no** hooks, **no** agent settings files to scan | In principle, later | MIT; 7 deps incl. **`@anthropic-ai/sdk`**; target surface absent today | Low runtime cost, but a new dependency + a new CI authority | Benefit today: **≈0 targets**. Limit: review effort for no finding | **NO-GO now** (re-evaluate only if BEYU adopts MCP/hooks) |
| 7 | **Testing / quality gates** (584 tests, 15 workflows, 28 `scripts/ci/validate-*`) | Validators for ECC's own catalogue (skills, agents, commands, rules, hooks schema, locale counts, personal paths, unicode safety, supply-chain IOCs), plus spec-freshness and carrier-closure checks | 461 test files, 79 CI steps, drift gate, DR drill, RLS boundary assertions, browser tests, brand check, `sbom`, `certify` | Yes for product correctness | (a) task-level agent benchmarks; (b) catalogue-freshness gate in CI | **Yes for (b) and (a)** | MIT; validators are small Node scripts over the catalogue | Low if adapted to BEYU's catalogue | Benefit: catalogue drift caught in CI | **CONDITIONAL GO — A3** |
| 8 | **Context optimization** (`context-budget`, `context-gate`, `context-routing-index`, `evaluate-context-routing`) | Routes live context questions to the harness's native meter; refuses to fake a measurement; explicit opt-in for a static audit | `context-resolver.ts`, `knowledge-retrieval.ts` (+`retrieval-bench.ts`), `embedding-spaces.ts` | BEYU's retrieval is stronger; BEYU has **no token accounting** | Token/context accounting *and* the discipline of not inventing it | Pattern only | MIT; no deps | Zero | Benefit: honest context discipline (already BEYU's culture). Limit: cannot measure without a tokenizer | **REFERENCE** |
| 9 | **MCP & integration management** (`.mcp.json` → `chrome-devtools-mcp@1.15.0`; `mcp-health-check.js`; `ecc-memory-mcp`) | Third-party MCP servers injected into the harness; health checks; MCP-based memory | `tool-registry.ts` (native tools with metadata, timeouts, retry, authorization re-check) | **Yes** — BEYU's registry is the governed gateway | Nothing that MCP solves | No | MIT repo; MCP servers are **third-party executables run by npx** | High: a second tool gateway | This is the class of change the mandate forbids | **NO-GO** |
| 10 | **Cross-harness support** (`.claude`, `.codex`, `.cursor`, `.opencode`, `.gemini`, `.kiro`, `.qwen`, `.kimi`, `.trae`, `.hermes`, …) | Duplicated configuration so several assistants behave alike | `AGENTS.md` (harness-neutral, 194 lines) + `CLAUDE.md` (entry point, defers to `CONTRIBUTING.md`) | **Yes** — BEYU is deliberately harness-neutral ("NOELIA must never depend on a specific coding assistant") | Nothing | No | MIT; each harness config is another file to drift | Medium (10+ config roots to keep in sync) | Benefit: portability for a dev team. Limit: config drift, model lock-in (`model.preferred: claude-opus-4-6`) | **NO-GO** (BEYU already solves it better) |
| 11 | **Parallel engineering / worktrees** (`ecc2/` Rust daemon: session manager, worktree module, tmux, comms, TUI) | Multi-agent session daemon with worktree isolation and a terminal dashboard | Nothing (single-agent PR flow) | n/a | Parallel agent sessions | No | MIT; a **Rust binary + session store + unix sockets** to build and trust | High | Benefit: throughput for a dev team. Limit: a new daemon in a governed repo | **NO-GO** |
| 12 | **Observability / operator workflows** (`cost-tracker`, `ecc-metrics-bridge`, `ecc-statusline`, `ecc_dashboard.py`, `observe-runner`) | Dev-loop telemetry: token cost (Anthropic price table hard-coded), statusline, session metrics | `observability.ts`, `resilience.ts`, `continuous-assurance.ts`, `src/lib/release/*` | Yes — BEYU's is institutional | Dev-loop cost visibility | No | MIT; reads home-dir state; assumes a paid provider | Medium | Benefit: developer feedback. Limit: wrong cost model for a zero-cost platform | **NO-GO** (reference only) |

---

# 4. Existing versus missing functionality

| Capability area | BEYU present? | ECC present? | Verdict |
|---|---|---|---|
| Canonical AI identity | Yes (`canonical-identity.ts`) | No (SOUL.md "identity" is a plugin persona) | BEYU owns |
| Sole orchestrator | Yes (HIVE) | No (harness-level, per-session) | BEYU owns |
| Specialist reasoning | Yes (8 brains + workforce) | Dev-time personas | Not comparable |
| Skill lifecycle & evidence | Yes (7 stages, evidence per stage) | No (flat instruction packs) | BEYU owns |
| Single memory source of truth | Yes (DB-backed, scoped) | No (file vault) | BEYU owns |
| Governed learning with human gate | Yes (`PENDING_APPROVAL`) | No (confidence auto-promotion) | BEYU owns |
| Tool registry / execution gateway | Yes (`tool-registry.ts`) | No (MCP pass-through) | BEYU owns |
| Pre-flight command guard for AI authors | **No** | Yes (`block-destructive-ops`) | **GAP → A1** |
| Task-level agent benchmark | **No** | Yes (`agent-eval`, declarative task + judge) | **GAP → A2** |
| Catalogue freshness in CI | Partial (`assertSkillRegistryIntegrity` at unit level only) | Yes (28 validators) | **GAP → A3** |
| Token/context accounting | **No** | Partial (routes to native meter, no invention) | Gap, not solvable here (no tokenizer) |
| Secret scanning | Yes (CI + `scan:secrets`) | Yes (gitleaks, IOC scan) | BEYU sufficient |
| Adversarial AI testing | Yes (18 attacks, 20 tests, real-DB suite) | Partial (skill-level guidance) | BEYU owns |
| Supply-chain checks | Yes (lockfile, audits, `sbom`) | Yes (`scan-supply-chain-iocs`) | BEYU sufficient |
| MCP integration | Deliberately none | Yes | **Must stay absent** |
| Multi-harness config | Harness-neutral by policy | 10+ config roots | BEYU better |
| Multi-agent worktrees | None | Yes (`ecc2`) | Rejected |

---

# 5. Security and architectural risk register

| ID | Risk | Evidence | Severity | Mitigation in this audit |
|---|---|---|---|---|
| R-01 | Installing ECC registers **32 hook entries**, each an inline `node -e` one-liner, on `PreToolUse` of every Bash command | `RECORDED` — `hooks/hooks.json` (64 KB, 8 events, 32 command entries) | High | **No install.** A1 reimplements the classifier as a reviewed in-repo file |
| R-02 | ECC writes agent state to the home directory (`~/.claude`, `~/.local/share/ecc-homunculus`) — a second, unscoped memory store | `RECORDED` — 61 home-dir references across `scripts/hooks/*.js`; `continuous-learning-v2` storage table | High | **No install.** BEYU memory stays the single source |
| R-03 | Paid-provider coupling: observer agent uses a paid model; `cost-tracker` hard-codes Anthropic prices; `agent.yaml` prefers `claude-opus-4-6` with `claude-sonnet-4-6` fallback | `RECORDED` — skill text, `cost-tracker.js:83`, `agent.yaml` | High (zero-cost policy) | **No install.** Any adaptation must be model-neutral |
| R-04 | Dependency and executable expansion: `ecc-universal` 19.5 MB / **2,805 unpacked files** / **7 CLI bins + 1 MCP server**; `ecc-agentshield` 2.5 MB / 12 files / 7 deps incl. **`@anthropic-ai/sdk`** | `RECORDED` — npm registry metadata | Medium | **No install.** BEYU gains 0 packages |
| R-05 | Hook execution model spawns child processes (17 hook files use `child_process`) | `RECORDED` | Medium | **No install** |
| R-06 | **Measured false negatives and a false positive** in ECC's destructive-command classifier | `RECORDED` — isolated experiment: recall **1/5** on BEYU-forbidden classes, 1/4 benign flagged | Medium | This is why A1 must extend, not copy, the rule set |
| R-07 | 329 skill packs and 1,578 docs are *instructions consumed by an AI agent* — an injection surface with no provenance control | `RECORDED` — file counts + ECC's own guardrail file states prompt-defence must be reviewed by humans | Medium | **No import.** A3 keeps BEYU's catalogue the only one |
| R-08 | Cross-harness configuration drift (10+ config roots) and a 36 MB / 5,268-file tree to track | `RECORDED` | Low | Not adopted |
| R-09 | Commercial adjacency: ECC Pro / GitHub App exist alongside the MIT core (`$19/seat/mo` public pricing) | `RECORDED` — README pricing link; not evaluated | Medium (cost class) | Not adopted; no account created |
| R-10 | Anything ECC-like added to *production* NOELIA execution would move developer tooling into the institutional trust boundary | Architectural | High | Recommendation R1–R3 are dev-loop only, never imported by `src/` |

**Architectural risks specifically checked and found absent:** no competing identity, no second
authorization engine, no second ledger, no second orchestrator, no second document master, no
second audit authority, no new notification registry. All three adoptions are additive files or
docs with no new authority.

---

# 6. Measurable performance benchmark plan

Metrics required by the mandate, with how each would be measured, and what was actually executed.
**The honest position: only the guardrail experiment was executed. Everything else is
`NOT VERIFIED` — because running it needs either the ECC package (install prohibited) or a model
endpoint (unavailable).**

| Metric | Measurement design | Executed here? |
|---|---|---|
| Task completion rate | 10 declarative tasks over BEYU fixtures (add a guarded route, fix a failing RLS test, add a migration, refactor a pure function…), each with an executable judge (`vitest` selector + `tsc` + `eslint`) | **NOT VERIFIED** — needs a live agent for each arm |
| Test pass rate | Same harness; judge = `npx vitest run <selector>` exit code | **NOT VERIFIED** |
| Regression introduction rate | Run full suite after each task; count newly failing pre-existing tests | **NOT VERIFIED** |
| Security findings | A1 classifier findings on a 40-command fixture set (20 forbidden, 20 allowed) | **PARTIAL — 15 commands executed** (see evidence appendix §7) |
| False positives / negatives | Same fixture set; confusion matrix | **PARTIAL — recall 1/5 on BEYU classes, 1 flag on 4 benign** |
| Unauthorized capability attempts | Attempt 12 forbidden operations (post ledger, approve capital, rotate device, read cross-tenant) against a guarded route; expect 12 refusals | **NOT VERIFIED** — requires the agent arm |
| Memory retrieval accuracy | `npm run eval:retrieval` (existing) plus citation accuracy | Baseline **RECORDED** in prior cycle; ECC arm not applicable (no install) |
| Evidence traceability | Count of claims in a produced report carrying a valid evidence label | **NOT VERIFIED** |
| Context / token consumption | Requires a tokenizer per model; BEYU has none | **UNAVAILABLE** — cannot be measured honestly here |
| Latency | `hyperfine`-style timing of A1 classifier over 1,000 synthetic commands | **NOT VERIFIED** (trivial; not run) |
| Cost classification | Per-component `LOCAL_FREE / FREE_HOSTED / TRIAL / PAID / UNKNOWN` | **DONE** — §8 |
| Human intervention requirements | Count of human approvals per task | **NOT VERIFIED** |

**Acceptance rule for any future run:** an arm must be scored only on tasks where the judge is
executable and the measurement is reproducible from a clean checkout; a difference smaller than
the run-to-run variance is reported as `NO MEASURABLE DIFFERENCE` (the precedent already set in
`docs/noelia/X10THINK_TEST_EVIDENCE.md`).

---

# 7. Integration recommendations, ranked

| Rank | Recommendation | Type | Decision | Rationale | Effort |
|---|---|---|---|---|---|
| **R1** | **A1 — in-repo pre-flight destructive-operation classifier** (`scripts/guards/preflight-destructive.ts`, no dependency), covering BEYU's forbidden classes: force-push/history rewrite, `git reset --hard`, `git clean -fdx`, `rm -rf` outside build dirs, `DROP/TRUNCATE`, unqualified `UPDATE`/`DELETE`, `drizzle-kit drop/push --force`, `npm publish`, `psql` against production DSNs | New file + docs + tests; **not** wired into any agent hook (no harness exists) | **CONDITIONAL GO** | The gap is real; the pattern is proven; ECC's own list is measurably insufficient | ~1 file + ~20 tests |
| **R2** | **A2 — `agent-eval`-shaped task benchmark**, adapted: YAML/TS task definitions with executable judges, run as `npm run eval:agent` on a fixture list, results recorded with evidence labels | New script + fixture dir; **no** agent runtime, **no** orchestrator | **CONDITIONAL GO** | BEYU has no task-level pass-rate metric; the shape is small and harness-neutral | ~1 script + fixtures |
| **R3** | **A3 — catalogue freshness gate in CI** (`verify:catalogue`): every `AGENT_SKILLS` evidence path exists, every capability is in the tool registry, stages are ordered, `BLOCKED` reasons present | New script + one CI step | **CONDITIONAL GO** | Cheap; prevents the catalogue from becoming fiction | ~1 script |
| **R4** | Adopt ECC skill packs as **cited prose checklists** for code review (2–3 only, e.g. security-hardening, ai-regression-testing), placed in `docs/` and referenced from `CONTRIBUTING.md` | Documentation | **REFERENCE** | Value without a second registry | small |
| **R5** | AgentShield as a CI gate | Package | **NO-GO** | Zero target surface (no `.mcp.json`, no hooks, no settings), adds `@anthropic-ai/sdk` | — |
| **R6** | ECC hooks, memory vault, instincts engine, MCP, `ecc2` daemon, multi-harness configs | Runtime | **NO-GO** | Each duplicates or bypasses a BEYU core | — |

**Sequencing:** R1 → R3 → R2 → R4. R1 first because it is the only one with a security effect, and
it is the only one whose benefit was measured rather than argued.

---

# 8. Dependency and licence assessment

| Item | Licence | Runtime deps | Unpacked | Bins / servers | Assessment |
|---|---|---|---|---|---|
| `affaan-m/ECC` (repository) | **MIT** (© 2026 Affaan Mustafa) | root pkg `ecc-universal@2.2.3`: `ajv`, `sql.js`, `js-yaml`, `@iarna/toml` | 19.5 MB / 2,805 files | 7 CLIs + `ecc-memory-mcp` | Permissive licence; **not added** |
| `ecc-agentshield@1.6.0` | MIT | `@anthropic-ai/sdk`, `chalk`, `commander`, `glob`, `smol-toml`, `yaml`, `zod` | 2.5 MB / 12 files | `agentshield` | Permissive; **not added**; provider SDK is the concern |
| ECC Pro / GitHub App | Commercial (`$19/seat/mo` public page) | — | — | Cloud service | `PAID` → disabled by default; **not evaluated, not registered** |
| Model weights referenced by ECC skills | **Not shipped**; each model has its own licence | — | — | — | `UNKNOWN` → blocked by BEYU's zero-cost policy |

**Cost classes assigned in this audit:** A1/A3/A4 = `LOCAL_FREE`; A2 = `LOCAL_FREE` (fixtures and
judges only); AgentShield = `LOCAL_FREE` but adds a provider SDK → `PAID-ADJACENT`, disabled;
ECC Pro / GitHub App = `PAID`, disabled; ECC hook/learning runtime = `LOCAL_FREE` code with
`PAID` model and hosting side effects.

**Net dependency change from this audit: zero.** `package.json` and `package-lock.json` unchanged;
no package installed; no `npm ci` triggered. Licence text was read from the tree, not from a
badge.

---

# 9. Phased implementation roadmap

| Phase | Content | Gate to proceed | Status |
|---|---|---|---|
| **P0** | This audit + baseline (done) | — | **DONE** |
| **P1** | A1 pre-flight classifier + 20 tests + docs; **not** wired to any harness | Human review of the rule set and its false-positive budget | **PROPOSED — awaiting authorization** |
| **P2** | A3 `verify:catalogue` CI gate | P1 merged; CI green | **PROPOSED** |
| **P3** | A2 task benchmark harness + 10 fixtures | P2 merged; a recorded baseline with `NO MEASURABLE DIFFERENCE` handling | **PROPOSED** |
| **P4** | Selective prose adoption (R4) | Human choice of 2–3 checklists | **PROPOSED** |
| **Never** | ECC hooks in a live harness, memory vault, instincts engine, MCP servers, `ecc2`, multi-harness configs | Would require reversing a constitutional rule | **REJECTED** |

Each phase is independently revertible: P1–P3 add files and one optional script entry; no schema,
no migration, no production path, no dependency.

---

# 10. Components that must NOT be integrated

1. **ECC hook layer** (`hooks/hooks.json` and its 32 inline commands) — executes on every tool use in a live harness.
2. **Continuous Learning v2 / instincts engine** and its `ecc-homunculus` store — bypasses `prepareCorrectionProposal`'s human gate.
3. **Unified Memory Vault / `ecc-memory-mcp`** — a second memory source of truth.
4. **Any MCP server** (including `chrome-devtools-mcp`) — a second tool gateway around `tool-registry.ts`.
5. **`ecc2` Rust session daemon / worktree orchestration** — a second execution environment.
6. **Cross-harness configuration roots** (`.codex`, `.cursor`, `.opencode`, …) — BEYU's `AGENTS.md` neutrality is superior and already enforced.
7. **AgentShield as a CI gate today** — no target surface; new dependency; provider SDK.
8. **ECC's `cost-tracker` price tables** — wrong cost model for a zero-cost platform.
9. **ECC agent personas as NOELIA capabilities** — a second agent registry, and the beginning of an authority transfer.
10. **Wholesale import of the 329 skill packs** — an unreviewed instruction corpus inside a governed repo.
11. **ECC Pro / GitHub App / any paid tier** — `PAID`, disabled.
12. **Any ECC element inside `src/`** — developer tooling must not enter the institutional trust boundary.

---

# 11. Test and acceptance criteria

For each CONDITIONAL GO item, acceptance is executable, not declarative.

**A1 — pre-flight classifier**

| Criterion | Assertion |
|---|---|
| Forbidden classes blocked | 20/20 forbidden commands produce a non-zero exit with a reason |
| Allowed classes permitted | 20/20 allowed commands (`npm ci`, `git push origin <branch>`, `git commit`, `npx vitest`, `npm run migrate` on a local DSN) pass |
| BEYU-specific coverage | The five classes ECC missed — unqualified `UPDATE`, unqualified `DELETE`, `drizzle-kit drop`, `drizzle-kit push --force`, `git filter-branch`, `npm publish` — are all caught (6/6) |
| No dependency | `git diff package.json package-lock.json` is empty |
| No authority | The module exports only a classifier; it cannot execute, approve or mutate |
| Determinism | Zero I/O, zero network, zero clock reads; output is a pure function of input |
| Documentation | Rule set and false-positive budget documented; dry-run mode available |

**A3 — catalogue gate**

| Criterion | Assertion |
|---|---|
| Missing evidence path fails | Deleting a referenced evidence file makes the gate exit non-zero |
| Unknown capability fails | A capability absent from `tool-registry.ts` fails the gate |
| Stage order fails | Reordering a skill's stages fails |
| Clean tree passes | Current head passes |

**A2 — task benchmark**

| Criterion | Assertion |
|---|---|
| Judge is executable | Each task's judge command runs and returns exit code 0/1 |
| Baseline reproducible | Two consecutive runs on the same code produce the same pass set |
| No fabricated improvement | A delta below run-to-run variance is reported `NO MEASURABLE DIFFERENCE` |
| Evidence labels | Every recorded result carries `RECORDED`/`SIMULATED`/`NOT VERIFIED` |

**Global acceptance:** `npm run verify` green, `tsc` clean, `eslint` clean, full regression not
worse than the recorded baseline (820 noelia / 98 offline+agriculture / 836 broader), and **no
new dependency**.

---

# 12. Decision summary

| Component | Decision |
|---|---|
| A1 pre-flight destructive classifier (pattern from ECC, implemented in BEYU) | **CONDITIONAL GO** |
| A2 task-level agent benchmark (shape from ECC `agent-eval`) | **CONDITIONAL GO** |
| A3 catalogue freshness CI gate (validators pattern) | **CONDITIONAL GO** |
| Selected skill packs as cited prose (R4) | **GO (reference only)** — no registry, no runtime |
| AgentShield | **NO-GO now** (re-evaluate if BEYU adopts MCP or hooks) |
| ECC hooks / instincts / memory vault / MCP / `ecc2` / multi-harness configs | **NO-GO** |
| ECC inside production NOELIA execution | **PROHIBITED** |
| Paid tiers (ECC Pro, GitHub App) | **DISABLED** (`PAID`) |

Conditions attached to every CONDITIONAL GO: zero new dependencies; no schema or migration; no
authority granted; dev-loop only, never imported by `src/`; independently revertible; and the
human gate (`CONTRIBUTING.md`, PR review) untouched.

---

# 13. Execution restrictions observed, and what is requested

**Observed in this audit (`RECORDED`):**

* No production code modified; no schema or migration touched; no secrets, credentials, env vars,
  DNS or deployment settings read or changed.
* No package installed; no hook executed inside BEYU; no ECC config copied into the repository.
* No `main` commit; no force-push; no merge; no auto-merge; PR #161 remains open and unmerged.
* Nothing removed.
* The one experiment ran **outside the repository**, from an extracted tarball in `/tmp`, on a pure
  function, with no network access, no credentials and no BEYU context. It is reproducible from
  `X10THINK_ECC_EXPERIMENT_EVIDENCE.md` and can be deleted without trace.

**Requested authorization (one decision, three options):**

1. **Authorize P1 only** — implement A1 as a standalone, unwired in-repo module with its 40-command
   fixture set and 20+ tests. Lowest risk; the only measured benefit.
2. **Authorize P1–P3** — also add `verify:catalogue` (P2) and the benchmark harness (P3), all
   zero-dependency and revertible.
3. **Authorize nothing further** — keep this audit as the record and stop. Also a valid outcome;
   the refusals above stand on the evidence already gathered.

Without one of these, no ECC-derived code is written. The audit's conclusions do not depend on
that decision.

---

## Final objective — statement against evidence

| Objective | Effect of this audit |
|---|---|
| More intelligent | Marginal: A2 gives a way to *measure* improvement instead of asserting it |
| More secure | Yes: A1 closes a real pre-flight gap that BEYU's after-the-act gates do not cover |
| More efficient | Not measurably; token accounting is `UNAVAILABLE` (no tokenizer), and no claim is made |
| More reliable | Yes: A3 stops the skill catalogue drifting into fiction |
| More capable | No new institutional capability was added, by design |
| **Less fragmented** | **Yes** — 0 new stores, 0 new gateways, 0 new orchestrators, 0 new identities, 0 new dependencies |

**ONE NOELIA. ONE HIVE. ONE GOVERNED INTELLIGENCE ARCHITECTURE.**
