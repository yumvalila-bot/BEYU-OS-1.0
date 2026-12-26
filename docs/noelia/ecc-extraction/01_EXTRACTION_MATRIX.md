# ECC Capability Extraction Matrix

**Deliverable 2.** Every ECC capability examined, classified, and mapped to a BEYU decision.

Classification vocabulary (as mandated):
`EXTRACT` · `ADAPT` · `REBUILD` · `REFERENCE ONLY` · `EXCLUDE` · `DEFER` · `ALREADY EXISTS`.

Source revision: `affaan-m/ECC` @ `88e768f` (`main`, 2026-12-23), `ecc-universal@2.2.3`, MIT.

---

## 1. Summary counts

| Classification | Count | Items |
|---|---|---|
| **REBUILD** | 1 | Pre-flight destructive/dangerous operation classification (A1) |
| **ADAPT** | 2 | Task-level agent benchmark (A2); catalogue-freshness validators (A3) |
| **REFERENCE ONLY** | 6 | Planning/TDD/review workflow patterns; context-budget discipline; evidence-led completion reports; structured regression analysis; prompt-injection test ideas; docs-governance checklists |
| **ALREADY EXISTS** | 7 | Guardrails in CI; test/quality gates; capability registry; skill lifecycle; governed learning; memory architecture; provider/cost routing |
| **EXCLUDE** | 8 | Hook layer; instincts engine; memory vault; `ecc-memory-mcp`; MCP servers; `ecc2` daemon; multi-harness configs; AgentShield-as-gate today |
| **DEFER** | 2 | AgentShield (if MCP/hooks are ever adopted); competency scoring across providers |

---

## 2. Category-by-category matrix

### A. Pre-flight command and operation inspection

| Field | Value |
|---|---|
| ECC source | `scripts/hooks/gateguard-fact-force.js` (2,900+ lines), `block-destructive-ops.js`, `bash-hook-dispatcher.js`, `hook-input.js` |
| Purpose | Intercept a tool call before execution and decide whether to block it |
| How it works | Hook receives JSON on stdin → token-level argv analysis of shell commands → returns exit code 2 + stderr to deny; optional `GATEGUARD_BASH_EXTRA_DESTRUCTIVE` regex extension |
| Existing BEYU equivalent | **None pre-execution.** CI gates, migration ledger, drift gate, RLS assertions and audit are all after the act |
| Actual gap | A documented, testable pre-flight classification of risky operations |
| Duplication risk | Low as a function; **high** as a hook framework (see D2/L) |
| Security implications | A hook executes on every tool use; a function executes only when called |
| Governance implications | A classifier may identify risk; it must not grant authority |
| Dependencies | ECC: Node + hook protocol + agent settings. BEYU rebuild: none |
| Licence/provenance | MIT. Idea reused, **zero source copied** |
| BEYU implementation | **`src/lib/safety/preflight.ts`** — A1 |
| Tests | 68 (`tests/safety/preflight.test.ts`) |
| Decision | **REBUILD** |

### B. Destructive-operation classification

| Field | Value |
|---|---|
| ECC source | same classifier; pattern list covers force-push, `reset --hard`, `clean -fd`, recursive deletes, destructive SQL, PowerShell deletes |
| Measured behaviour | On BEYU's forbidden classes: recall **1/5**; one false positive on `rm -rf node_modules && npm ci` (audit evidence §4.4) |
| Existing BEYU equivalent | `offline/policy.ts` (offline action registry) and CONTRIBUTING rules — both declarative, neither pre-flight |
| Actual gap | BEYU's specific high-risk classes (mass `UPDATE`, `drizzle-kit push/drop`, history rewrite, publish, deploy, secrets, RLS) |
| Decision | **REBUILD** — the rule set is BEYU-native, not a port |

### C. Engineering workflow automation patterns

| Field | Value |
|---|---|
| ECC source | `skills/{plan,blueprint,contract-first,task-decomposition,...}`, `commands/*.md`, planning canopies |
| Existing BEYU equivalent | `SKILL_LIFECYCLE_STAGES` (SPECIFY → PLAN → BUILD → TEST → REVIEW → SIMPLIFY → SHIP) with per-stage evidence |
| Actual gap | None proven. BEYU's lifecycle is stricter (ordered, evidence-bearing, human-gated) |
| Decision | **REFERENCE ONLY** (A4) |

### D. Test-driven development and verification

| Field | Value |
|---|---|
| ECC source | `skills/{tdd,verification,ai-regression-testing,...}`, `scripts/ci/*` |
| Existing BEYU equivalent | 461 test files, 79 CI steps, drift gate, DR drill, browser tests |
| Actual gap | No task-level *effectiveness* measurement (not "did tests run" but "did the agent do the job") |
| Decision | **ADAPT** → A2 (measurement), **REFERENCE ONLY** for TDD prose (A4) |

### E. Independent code review

| Field | Value |
|---|---|
| ECC source | `agents/code-reviewer.md`, `commit-reviewer.md`, `security-reviewer.md` and ~60 language reviewers |
| Existing BEYU equivalent | `CONTRIBUTING.md` nine rules, PR review by humans, `AGENTS.md`/`CLAUDE.md` for assistants |
| Duplication risk | **High** — 72 agent personas as a second workforce |
| Decision | **REFERENCE ONLY** (a review checklist may be cited; no agent imported) |

### F. Security testing

| Field | Value |
|---|---|
| ECC source | `skills/agent-security-hardening`, `agents/security-*`, `scripts/ci/scan-supply-chain-iocs.js`, `check-unicode-safety.js`, gitleaks config |
| Existing BEYU equivalent | `NOELIA_SECURITY_ATTACK_MATRIX.md` (18 attacks, 20 tests), `adversarial-ai-security.test.ts`, RLS isolation suites, committed-secret scan, dependency audits, `sbom` |
| Actual gap | Not established. Unicode-safety and IOC scanning are the only ideas not already covered |
| Decision | **REFERENCE ONLY** (A5); two specific validators noted as candidates, not implemented |

### G. Agent effectiveness evaluation

| Field | Value |
|---|---|
| ECC source | `skills/agent-eval` (YAML tasks + executable judges), `skills/benchmark*`, `agents/agent-evaluator.md` |
| Existing BEYU equivalent | `evaluation-engine.ts`, `cognitive/learning.ts` golden cases + baseline comparison, `retrieval-bench.ts` |
| Actual gap | **Real**: no task-completion/pass-rate benchmark for agents against BEYU's own architecture |
| Duplication risk | Low if no agent runtime is introduced |
| BEYU implementation | **`src/lib/noelia/benchmark/task-bench.ts`** — A2 |
| Decision | **ADAPT** |

### H. Skill validation and registry integrity

| Field | Value |
|---|---|
| ECC source | `scripts/ci/validate-{skills,agents,commands,rules,hooks,install-manifests,context-profiles,carrier-closure,no-personal-paths,locale-counts}.js`, `check-spec-freshness.js` |
| Existing BEYU equivalent | `assertSkillRegistryIntegrity()`, `assertSkillLifecycleOrder()`, `skillCapabilitiesWithinWorkforce()` — **unit-level only** |
| Actual gap | **Real**: the assertion runs in a test, not in CI; nothing checks that cited evidence files still exist |
| BEYU implementation | **`src/lib/noelia/cognitive/skill-registry-gate.ts`** + `scripts/verify-skill-registry.ts` + CI step — A3 |
| Decision | **ADAPT** |

### I. Context optimisation

| Field | Value |
|---|---|
| ECC source | `skills/context-budget`, `scripts/hooks/context-{gate,monitor,routing-index}.js`, `scripts/ci/evaluate-context-routing.js` |
| Existing BEYU equivalent | `context-resolver.ts`, `knowledge-retrieval.ts`, `retrieval-bench.ts` |
| Actual gap | Token accounting — **unmeasurable here** (no tokenizer) and therefore not claimed |
| Best idea worth keeping | The discipline of refusing to fake a measurement ("never replace the native command with an estimated scan") |
| Decision | **REFERENCE ONLY** (A5) |

### J. Learning and correction proposal workflows

| Field | Value |
|---|---|
| ECC source | `skills/continuous-learning-v2` (instincts, confidence 0.3–0.9, background observer agent, promotion), `commands/instinct-{status,export,import}.md` |
| Existing BEYU equivalent | `prepareCorrectionProposal()` → `PENDING_APPROVAL`, governance blocklist (permissions, authorization, policy, RLS, tenant scope, approvals), `evaluateAnswer`, `compareToBaseline` |
| Duplication risk | **Critical** — a second learning engine with an automatic promotion path that bypasses the human gate, and a second store under `~/.local/share/ecc-homunculus` |
| Security implication | The observer runs a paid model; the store is outside BEYU's audit boundary |
| Decision | **EXCLUDE** (D4) |

### K. Memory and knowledge management

| Field | Value |
|---|---|
| ECC source | `skills/unified-memory`, `schemas/memory.schema.json`, `scripts/memory.js`, `scripts/memory-mcp.mjs`, `hooks/memory-persistence` |
| Existing BEYU equivalent | `memory.ts`, `enterprise-memory.ts`, `personalization.ts`, `knowledge-fabric.ts`, `cognitive/decision-memory.ts`, `NOELIA_MEMORY_GOVERNANCE.md` |
| Duplication risk | **Critical** — a second memory source of truth (D3) |
| Decision | **EXCLUDE** |

### L. Hook and event mechanisms

| Field | Value |
|---|---|
| ECC source | `hooks/hooks.json` — **32 registrations** across `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `SessionStart`, `SessionEnd`, `Stop`, `PreCompact`, `UserPromptSubmit`; 64 hook scripts; 17 that spawn child processes |
| Existing BEYU equivalent | Nothing equivalent in-repo, **and that is a deliberate architectural choice**: BEYU has no `.claude/`, no `.mcp.json`, no agent settings files |
| Duplication risk | Would create an independent execution path outside HIVE's chain (§1.5 of the mandate) |
| Decision | **EXCLUDE** (D2/D3) |

### M. Agent orchestration

| Field | Value |
|---|---|
| ECC source | `ecc2/` (Rust session daemon: session manager, worktree module, TUI, comms), `skills/autonomous-loops`, `dmux-workflows` |
| Existing BEYU equivalent | HIVE (`hive-runtime.ts`) + `tool-registry.ts` + workforce profiles — sole orchestrator |
| Decision | **EXCLUDE** (D1) |

### N. Provider and model routing

| Field | Value |
|---|---|
| ECC source | `src/llm/` (Python), `skills/cost-aware-llm-pipeline`, `scripts/hooks/cost-tracker.js` (hard-coded Anthropic prices), `agent.yaml` preferring `claude-opus-4-6` |
| Existing BEYU equivalent | `model-gateway.ts`, `inference-routing.ts`, `zero-cost-policy.ts` (`LOCAL_FREE`/`FREE_HOSTED`/`TRIAL`/`PAID`/`UNKNOWN`), `ollama-provider.ts` |
| Duplication risk | **Critical** — a second gateway, plus an implicit paid-provider assumption |
| Decision | **EXCLUDE** (D5) |

### O. Observability and performance evaluation

| Field | Value |
|---|---|
| ECC source | `ecc-statusline.js`, `ecc-metrics-bridge.js`, `observe-runner.js`, `ecc_dashboard.py`, `capsule-recorder.js` |
| Existing BEYU equivalent | `observability.ts`, `resilience.ts`, `continuous-assurance.ts`, `src/lib/release/*` |
| Actual gap | None for institutional observability; developer-loop telemetry is out of scope |
| Decision | **EXCLUDE** as a service; **REFERENCE ONLY** as an idea |

### P. Supply-chain and dependency security

| Field | Value |
|---|---|
| ECC source | `scripts/ci/scan-supply-chain-iocs.js`, `supply-chain-advisory-sources.js`, `validate-workflow-security.js`, gitleaks, `docs/security/evidence/*.sarif` |
| Existing BEYU equivalent | `npm ci` + lockfile, three production dependency audits in CI, `npm run scan:secrets`, committed-secret scan job, `npm run sbom` |
| Actual gap | IOC-pattern scanning and workflow-security linting are not in BEYU — but neither is justified by an incident here |
| Decision | **REFERENCE ONLY** (A5 candidate) |

---

## 3. Decision-to-code traceability

| Decision | Artefact | Test file |
|---|---|---|
| A1 REBUILD | `src/lib/safety/preflight.ts` | `tests/safety/preflight.test.ts` (68) |
| A2 ADAPT | `src/lib/noelia/benchmark/task-bench.ts`, `scripts/noelia/run-task-benchmark.ts` | `tests/noelia/task-benchmark.test.ts` (25) |
| A3 ADAPT | `src/lib/noelia/cognitive/skill-registry-gate.ts`, `scripts/verify-skill-registry.ts`, `.github/workflows/ci.yml` step | `tests/noelia/skill-registry-gate.test.ts` (25) |
| A4 REFERENCE | `08_A4_A5_ASSESSMENT.md` | — (not implemented) |
| A5 REFERENCE | `08_A4_A5_ASSESSMENT.md` | — (not implemented) |

## 4. What the matrix proves

Every row ends in a BEYU decision that either (a) names the exact new file, or (b) names the
existing BEYU owner that must not be displaced. There is no row whose outcome is "adopt ECC's
component". That is the intended shape of a selective extraction: the mechanisms travel, the
architecture does not.
