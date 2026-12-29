# Contraindicated Feature Exclusion Register

**Deliverable 3.** Each exclusion names what would break if the feature were admitted, and what is
used instead. Exclusions are architectural decisions, not temporary deferrals.

---

## D1 — Second agent workforce (`agents/*.md`, 72 personas)

| Field | Value |
|---|---|
| What it is | Markdown personas (architect, reviewers, build-resolvers, e2e-runner, healthcare-reviewer…) invoked by a coding harness |
| Why excluded | BEYU's specialists are `HIVE_WORKFORCE_PROFILES` with declared capabilities, supervision level, risk ceiling and `mayPost`/`mayProposeWorkflow` flags. Importing 72 ungoverned personas would create a second workforce with no capability contract and no supervision class |
| What breaks | `cognitive/workforce.ts` authority model; the "AI never becomes an approver" boundary; the audit trail that binds a capability to a permission |
| Used instead | Existing workforce profiles; review guidance stays in `CONTRIBUTING.md` / `AGENTS.md` |

## D2 — Hook layer (32 registrations, 64 scripts)

| Field | Value |
|---|---|
| What it is | Executable code wired to agent lifecycle events, including `PreToolUse` on **every** tool call, as inline `node -e "…"` one-liners |
| Why excluded | (1) It is an execution path that does not pass through HIVE's chain. (2) The registrations are inline code inside configuration, not reviewable files. (3) 17 hook scripts spawn child processes. (4) BEYU has no hook host — installing one would be inventing the very harness dependency `AGENTS.md` forbids ("NOELIA must never depend on a specific coding assistant") |
| What breaks | HIVE as sole orchestrator; the rule that no adaptation adds an independent execution path |
| Used instead | **A1** as a pure, caller-invoked function; CI gates remain the enforcement point |

## D3 — Memory vault / `ecc-memory-mcp` / `ecc-homunculus`

| Field | Value |
|---|---|
| What it is | Markdown `ecc.memory.v1` documents in a local vault, an MCP server over them, and a per-project instinct store under `~/.local/share/ecc-homunculus` |
| Why excluded | A second memory source of truth, outside tenant scoping, outside classification and outside the audit chain. Cross-harness handoff is a developer convenience that BEYU achieves through the repository itself |
| What breaks | "One canonical memory architecture"; data-authority matrix; the ability to answer "where is this fact recorded?" |
| Used instead | `enterprise-memory.ts` / `memory.ts` / `knowledge-fabric.ts`, all tenant-scoped and audited |

## D4 — Continuous-learning instincts engine

| Field | Value |
|---|---|
| What it is | Hook-observed atomic "instincts" with confidence 0.3–0.9, analysed by a background agent, promoted to skills/commands/agents |
| Why excluded | Promotion is by confidence score, not by a human gate. BEYU's `prepareCorrectionProposal()` **always** returns `PENDING_APPROVAL` with `requiresHumanApproval: true` and refuses any proposal touching permissions, authorization, policy, RLS, tenant scope or approval requirements. An instinct that could adjust behaviour without that gate is precisely the mechanism BEYU forbade |
| Secondary reasons | The observer uses a paid model; the store is per-project on the developer's machine, so the institution cannot see what was "learned" |
| What breaks | The governed learning boundary; the "no autonomous promotion of learned behaviour" rule |
| Used instead | `cognitive/learning.ts` (golden cases, baseline comparison, correction proposals); A2 measures whether changes actually help |

## D5 — Second model gateway / MCP tool surface

| Field | Value |
|---|---|
| What it is | ECC's `.mcp.json` (installs `chrome-devtools-mcp@1.15.0` via `npx`), `src/llm/` provider stack, memory MCP server |
| Why excluded | `tool-registry.ts` is the governed capability gateway: every tool declares permission, risk, classification, approver role, side effects, timeout, retry policy and audit requirement, and every invocation re-checks authorization. An MCP server bypasses all of it. A second provider stack duplicates `model-gateway.ts` and would import a paid-by-default assumption |
| What breaks | Tool governance; zero-cost policy (`UNKNOWN` blocked); provider independence |
| Used instead | Existing registry and gateway; A2 judges call the same governed modules |

## D6 — `ecc2` Rust multi-session daemon and worktrees

| Field | Value |
|---|---|
| What it is | A local daemon with session manager, worktree isolation, TUI dashboard, comms and notifications |
| Why excluded | A new long-running service, a new session store and a new notification surface — three new authorities in one binary |
| What breaks | Single-orchestrator rule; observability model; operational simplicity |
| Used instead | One agent session per PR, reviewed by humans |

## D7 — Multi-harness configuration roots (`.codex`, `.cursor`, `.opencode`, `.gemini`, `.kiro`, `.qwen`, `.kimi`, `.trae`, `.hermes`, …)

| Field | Value |
|---|---|
| What it is | The same instructions and settings duplicated for 10+ assistants, including a preferred model (`claude-opus-4-6`) and fallback |
| Why excluded | BEYU already solves harness neutrality better: one normative `CONTRIBUTING.md`, one `AGENTS.md` for any agent, one `CLAUDE.md` entry point that defers to them. Ten config roots would drift and would encode a paid provider choice into the repository |
| What breaks | Harness neutrality; cost policy; single source of truth for contributor rules |
| Used instead | `AGENTS.md` / `CLAUDE.md` |

## D8 — AgentShield as a CI gate (today)

| Field | Value |
|---|---|
| What it is | `ecc-agentshield@1.6.0` — scans agent configuration (hooks, MCP servers, permissions) for injection risk; SARIF/HTML reports; policy packs |
| Why excluded | Verified: BEYU has **no** `.mcp.json`, **no** `.claude/`, **no** agent settings and **no** hooks. The target surface is absent, so the gate would produce zero findings while adding a dependency (2.5 MB, 7 deps including `@anthropic-ai/sdk`) and a new CI authority |
| Condition to revisit | If BEYU ever adopts MCP servers or an agent hook layer, re-evaluate **before** that adoption, not after |
| Used instead | Committed-secret scan, dependency audits, attack-matrix tests, RLS isolation suites |

## D9 — Autonomous loops / unattended agent execution

| Field | Value |
|---|---|
| What it is | `skills/autonomous-loops`, `continuous-agent-loop`, `ecc2` session autonomy |
| Why excluded | BEYU's autonomy rule is explicit: an agent may proceed unattended only for low-risk, reversible work; consequential actions require human authority. Unattended loops with commit/push capability are excluded outright |
| What breaks | A7 external-execution prohibition; human approval boundaries |
| Used instead | Single-session work with a human merge gate |

## D10 — Paid tiers and provider assumptions

| Field | Value |
|---|---|
| What it is | ECC Pro / GitHub App (`$19/seat/mo` public pricing), Anthropic SDK dependency, hard-coded provider price table |
| Why excluded | `PAID` and `UNKNOWN` are disabled by default; no paid fallback is authorised |
| What breaks | Zero-cost policy; `ZERO_COST_ATTESTATION` |
| Used instead | `LOCAL_FREE` deterministic tooling only |

---

## Summary

| Excluded | Reason in one line |
|---|---|
| D1 workforce | Second authority, no capability contract |
| D2 hooks | Independent execution path outside HIVE |
| D3 memory | Second source of truth |
| D4 instincts | Automatic promotion bypasses the human gate |
| D5 gateway/MCP | Bypasses tool governance and zero-cost policy |
| D6 daemon | New service, store and notification authority |
| D7 harness configs | Drift + encoded paid provider |
| D8 AgentShield | No target surface; new dependency for zero findings |
| D9 autonomous loops | Violates the human-authority boundary |
| D10 paid tiers | Violates zero-cost policy |

**Nothing in this register is excluded because it is bad engineering.** Most of it is good
engineering aimed at a different problem — a developer's private repository, not an institution's
control plane. The exclusion is about *where* the mechanism would sit, not about its quality.
