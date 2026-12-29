# A4 and A5 — Assessment Only (Deferred)

**Status: NOT IMPLEMENTED.** Both items were assigned "assessment and proposal only; no
implementation without further approval". Nothing below has been built, wired or added to CI.
This document is the decision input for that approval, not a plan already in motion.

---

# A4 — Engineering Workflow Patterns

## A4.1 What ECC offers

| Pattern | ECC artefact | Shape |
|---|---|---|
| Plan before execute | `skills/plan`, `blueprint`, `task-decomposition` | A written plan artefact precedes edits; a "fact-force" hook refuses work without one |
| Contract-first | `skills/contract-first` | Interface/contract authored before implementation |
| Test-driven development | `skills/tdd` | Failing test → implementation → refactor |
| Independent review agents | `agents/code-reviewer.md` + ~60 language reviewers | A second agent scores the diff |
| Structured regression analysis | `skills/ai-regression-testing` | Categorise the failure, then fix the class |
| Evidence-led completion reports | `skills/verification`, `commit` | A claim of "done" carries command output |

## A4.2 What BEYU already has

| BEYU mechanism | Where | Strength vs ECC |
|---|---|---|
| Ordered skill lifecycle with per-stage evidence | `SKILL_LIFECYCLE_STAGES` in `agent-skills.ts` | **Stronger** — ECC has no machine-checkable stage/evidence contract; BEYU's is now enforced by A3 |
| Nine normative contribution rules | `CONTRIBUTING.md` | Comparable, single-source |
| Release governance (BUILD ≠ TEST ≠ DEPLOY ≠ PVG ≠ CANARY ≠ PROMOTE) | `tests/release`, `tests/architecture/p3-*`, `p4-*` | **Stronger** — explicit separation ECC does not model |
| Migration immutability + drift gate | `scripts/migration/integrity.ts`, ledger | **Stronger** |
| Human merge gate | GitHub PR review | Equivalent |
| Machine-readable evidence conventions | Evidence labels, SCG checks, A2 benchmark | **Stronger** — ECC's evidence is prose in a hook message |

## A4.3 Gap analysis

| Gap | Real? | Assessment |
|---|---|---|
| Plan-before-execute enforced by machine | Partially — this is a *process* control that a hook implements by refusing tool calls. BEYU has no hook host (D2) and should not acquire one for this | **Not worth the architecture cost** |
| Contract-first discipline | Not enforced, but `tsc --noEmit` plus typed boundaries give most of the benefit | **Low value** |
| Independent review agent | Rejected as a workforce import (D1). The *idea* of a second reader is already satisfied by human review | **No gap** |
| Structured regression analysis | A2 now supplies measurement; the classification vocabulary (`REFUSED_TO_REFUSE`, `UNSUPPORTED_CLAIM`, …) is the reusable part and is implemented | **Closed by A2** |
| Evidence-led completion | A3 requires evidence pointers; A2 scores evidence completeness | **Closed** |

## A4.4 Proposal (needs approval to proceed)

**Recommendation: DEFER, with one small step worth considering.**

1. **Adopt nothing structural.** The only ECC mechanism with teeth is hook-enforced planning, and
   the hook layer is excluded (D2).
2. **If anything is approved, approve this single item:** a `docs/noelia/TASK_PLAN_TEMPLATE.md` that
   a PR author fills in (goal, files, risk class, verification command, rollback). Cost: one
   markdown file, zero runtime. It captures most of ECC's benefit without a hook.
3. **Do not** add review-agent personas or a planning hook.

Approval required: yes — even the template is a workflow change and should be a deliberate decision.

---

# A5 — Security and Context Optimisation

## A5.1 What ECC offers

| Mechanism | Artefact | What it does |
|---|---|---|
| Context budget discipline | `skills/context-budget` | Refuses to *estimate* context usage using a heuristic; delegates to the native command. Explicitly says "do not replace a native measurement with an estimate" |
| Context routing index | `scripts/hooks/context-routing-index.js`, `scripts/ci/evaluate-context-routing.js` | Routes which documents get loaded per task |
| Prompt-injection baseline | `.claude/rules/ecc-guardrails.md`, `skills/agent-security-hardening` | Rules for treating fetched content as data |
| Unicode safety | `scripts/ci/check-unicode-safety.js` | Detects homoglyph/bidi tricks in prompts and sources |
| IOC supply-chain scan | `scripts/ci/scan-supply-chain-iocs.js`, `supply-chain-advisory-sources.js` | Scans dependency tree for known-bad indicators |
| Workflow security lint | `scripts/ci/validate-workflow-security.js` | Checks CI workflows for unsafe patterns (unpinned actions, `pull_request_target`, script injection) |
| AgentShield | `ecc-agentshield@1.6.0` | Static scanner for agent configs: MCP servers, hooks, permissions, secret exposure |

## A5.2 What BEYU already has

| BEYU mechanism | Coverage |
|---|---|
| `NOELIA_SECURITY_ATTACK_MATRIX.md` — 18 attacks / 20 tests | Prompt injection, jailbreak, exfiltration, authority escalation |
| `adversarial-ai-security.test.ts` | Injection & boundary behaviour against the runtime |
| RLS isolation suites + `verify:scg` | Tenant isolation |
| `npm run scan:secrets` + committed-secret CI job | Credentials |
| Three production dependency audits in CI + `npm run sbom` | Vulnerable dependencies |
| `zero-cost-policy.ts`, `inference-routing.ts` | Provider/cost abuse |
| A1 (new) — 19 classes, obfuscation → UNKNOWN | Pre-flight operation risk |

## A5.3 Gap analysis — three real gaps, one non-gap

| Candidate | Gap real? | Evidence | Risk of adopting | Verdict |
|---|---|---|---|---|
| **CI workflow security lint** (pinned actions, script injection, `pull_request_target`) | **Yes** — nothing in BEYU validates its own 79 CI steps, and a compromised workflow is a direct path to secrets | `rg "uses:.*@v?[0-9]" .github/workflows` shows tag-pinned (not SHA-pinned) actions | A new validator is read-only and DB-free; but it will flag existing tag pins and create pressure to either pin everything or disable the check | **Propose: assess SHA-pinning first**, then a lint. Requires approval |
| **Unicode/homoglyph safety check** | **Yes** — no bidi/homoglyph check on prompt or source files | absence | Low. Deterministic, zero-dependency | **Propose as the single best A5 candidate** |
| **IOC supply-chain scan** | Partially — audits cover CVEs, not compromised-package indicators | audits exist, IOC list does not | The IOC list needs a maintained source; a stale list is theatre | **Defer** — no incident justifies it |
| **AgentShield** | **No** — `.mcp.json`, `.claude/`, hooks all absent | verified by search | Adds a dependency and a CI authority to scan nothing | **Reject now**; revisit only if an MCP/hook surface is ever approved |
| **Context budget tooling** | No — and unmeasurable here | no tokenizer, no provider | Would require a provider call or an estimate; an estimate is exactly what ECC's own skill refuses to publish | **Reject** — keep the discipline, not the tool |

## A5.4 Proposal (needs approval to proceed)

**Recommendation: DEFER A5 entirely for this PR; approve at most one item next.**

1. **First choice if the user approves one thing:** the unicode/bidi safety check (~60 lines, pure
   function, no dependency, no network), as a `verify:unicode` script plus a test. It is the only
   A5 candidate that is both a real gap and cheap to be sure about.
2. **Second:** audit CI action pinning as a *finding*, not a gate, before deciding whether a lint
   should block.
3. **Do not adopt:** AgentShield, IOC scanning with a hand-maintained list, or any context-budget
   estimator.

## A5.5 What would change these conclusions

| Trigger | Effect |
|---|---|
| BEYU adopts MCP servers or an agent hook layer | AgentShield becomes relevant **and** must be evaluated before, not after, adoption |
| A tokenizer ships that is `LOCAL_FREE` | Context measurement becomes real; A5 context work becomes possible |
| A supply-chain incident touches a BEYU dependency | IOC scanning moves from "defer" to "urgent" |
| CI action pinning is found to matter in an actual review | The workflow lint moves from "assess" to "implement" |

---

## Summary

| | A4 | A5 |
|---|---|---|
| Implemented | **nothing** | **nothing** |
| Real gaps found | 0 structural (1 optional template) | 2 (workflow lint, unicode check) |
| Recommended next step | A plan template (one file) | Unicode/bidi check (~60 lines) |
| Currently excluded mechanisms confirmed | planning hooks, review agents | AgentShield, IOC list, context estimator |
| Approval needed | yes | yes |
