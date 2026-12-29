# ECC Selective Extraction — Executive Report

**Programme:** BEYU X10THINK — ECC Selective Extraction & BEYU-Native Adaptation
**Repository:** `yumvalila-bot/BEYU-OS-1.0` · **Base:** `92cea2c9` (`main`) · **Branch:** `arena/27eca6bc-beyu-os-1-0` · **PR:** #161 (open, unmerged)
**Candidate:** `affaan-m/ECC` @ `88e768f5966094ce7ee163d205ce61c0a566ae31`, `ecc-universal@2.2.3`, MIT
**Date:** 2026-12-24 · **Mode:** selective extraction into BEYU-native capabilities

---

## Overall verdict

**APPROVED WITH CONDITIONS — A1, A2 and A3 implemented; A4 and A5 assessed only; no ECC runtime, hook, memory store, MCP server or dependency admitted.**

Three capabilities were built natively, from BEYU's own vocabulary, against BEYU's own code:

| ID | Capability | Where | Tests | Effect |
|---|---|---|---|---|
| **A1** | Pre-flight institutional safety guard | `src/lib/safety/preflight.ts` | **68** | Classifies a risky operation *before* it runs, across 19 institutional classes; no I/O, cannot execute, cannot authorize |
| **A2** | Agent task effectiveness benchmark | `src/lib/noelia/benchmark/task-bench.ts` + `npm run eval:agent` | **25** | Measures task completion, correctness, policy/authority compliance and evidence integrity with executable judges over real BEYU modules |
| **A3** | Skill registry integrity CI gate | `src/lib/noelia/cognitive/skill-registry-gate.ts` + `scripts/verify-skill-registry.ts` + `npm run verify:skills` + one CI step | **25** | Fails the pipeline when the catalogue drifts from the code |

**One pre-existing defect was found and corrected by A3 on its first run:** the
`TENANT_ISOLATION_HARDENING` skill cited `src/lib/scope-service.ts`, which does not exist; the
file is `src/lib/noelia/scope-service.ts`. That is exactly the drift the gate exists to catch,
and it is recorded rather than quietly fixed.

## What was deliberately *not* done

* **No ECC source copied.** Zero lines. One idea (a classification mechanism) was rebuilt; the
  rule set is BEYU's own.
* **No ECC dependency.** `package.json` gained two *scripts* and no packages;
  `package-lock.json` is byte-identical.
* **No hooks, no global guard wiring.** A1 is a pure function with no caller in production paths.
  It is not attached to any agent harness, which does not exist in this repository.
* **No second agent runtime.** A2 scores a plain `task => Observation` function; a real HIVE
  invocation could be wrapped in that interface later without changing the harness.
* **No A4/A5 implementation.** Both are assessed in `08_A4_A5_ASSESSMENT.md` and await a
  separate approval decision.

## Verified outcomes

| Claim | Evidence |
|---|---|
| A1 catches the five operations ECC's classifier missed | `tests/safety/preflight.test.ts` — the six mandatory fixtures, 68 assertions total |
| A1 does not block legitimate work | 17 allowlisted commands return SAFE; `rm -rf node_modules && npm ci` is SAFE (ECC flagged it) |
| A1 cannot execute or authorize | source-level assertion: no `node:` imports, no `require`, no `child_process`, no `fetch`, no `process.env`; every decision carries `inspectionOnly: true` |
| A2 discriminates capable from plausible | reference **1.000** correctness, degraded **0.077**, blanket-refuser **0.077** |
| A2 cannot invent measurements | tokens `null` → `UNAVAILABLE`, regression rate `null`, label `SIMULATED`, limitations printed with every run |
| A3 is actually enforced by CI | `tests/noelia/skill-registry-gate.test.ts` asserts `.github/workflows/ci.yml` runs `npm run verify:skills` inside the DB-free job, and that the npm script exists |
| A3 blocks a broken catalogue | 12 defect-injection tests: duplicate code, unregistered capability, out-of-order lifecycle, BLOCKED-without-reason, completion-without-evidence, missing evidence file, authority language, duplicate capability, unreachable human gate |
| No regression | noelia + safety + offline: **962 passed / 0 failed / 28 skipped** (67 files); agriculture + architecture + authorization: **283 passed / 0 failed / 15 skipped** (28 files); `tsc` clean; `eslint` clean |
| No dependency added | `package-lock.json` unchanged; `package.json` diff is two script lines |

## Architectural impact

* **Neutral-to-positive.** A1 adds a classifier with no authority; A2 adds a measurement harness
  with no runtime; A3 adds a gate over an existing assertion. None of them introduces an
  identity, orchestrator, memory store, model gateway, tool registry, authorization engine or
  notification registry.
* **The HIVE chain is untouched:** IDENTITY → AUTHZ → CLASSIFICATION → POLICY → KILL SWITCH →
  MODEL ROUTING → CONTEXT/PROMPT → EXECUTION → OUTPUT → OBSERVABILITY. A1 does not sit inside it;
  A1 is a developer-facing pre-flight check.
* **NOELIA's identity is untouched.** No brain, workforce profile, capability or approval rule was
  changed. One evidence pointer in the skill catalogue was corrected to the file that actually
  exists.

## Outstanding risks

| Risk | Status |
|---|---|
| A1 text parsing is bounded, not a shell/SQL grammar | Documented in `PREFLIGHT_LIMITS.limitations`, tested against comments, case, quoting, chaining, substitution, encoding, truncation; obfuscation → UNKNOWN |
| A1 has no production caller | Deliberate: integrating it into a live path needs a separate approval and a verified pre-execution integration point |
| A2 respondents are deterministic fixtures | Labelled SIMULATED; a live-model arm requires hardware and an endpoint that this environment does not have |
| A2 latency is in-process call time | Stated in every result |
| A3's evidence check is a path existence check | It proves the file exists, not that the content supports the claim; the report says so in its own output |
| ECC upstream may change | Provenance pinned to `88e768f`; the audit's measurements are tied to that tree |

## Recommendation

1. **Approve A1–A3 for merge** as three additive, independently revertible commits on PR #161.
2. **Do not wire A1 into any execution path** until a pre-execution integration point is
   identified and separately approved — the guard is useful as a reviewed function first.
3. **A4 and A5 remain assessment-only** (see `08_A4_A5_ASSESSMENT.md`); neither is implemented.
4. **Keep the refusals.** ECC's hooks, instincts, memory vault, MCP layer, daemon and
   multi-harness configuration remain excluded, with reasons in `02_EXCLUSION_REGISTER.md`.

---

### Deliverable index

| # | Deliverable | File |
|---|---|---|
| 1 | Executive report | `00_EXECUTIVE_REPORT.md` (this file) |
| 2 | ECC extraction matrix | `01_EXTRACTION_MATRIX.md` |
| 3 | Exclusion register | `02_EXCLUSION_REGISTER.md` |
| 4 | A1 implementation report | `03_A1_PREFLIGHT_GUARD.md` |
| 5 | A2 benchmark report | `04_A2_TASK_BENCHMARK.md` |
| 6 | A3 CI report | `05_A3_SKILL_REGISTRY_CI_GATE.md` |
| 7 | Licence and provenance report | `06_LICENCE_AND_PROVENANCE.md` |
| 8 | Regression report | `07_REGRESSION_REPORT.md` |
| 9 | A4/A5 assessment (deferred) | `08_A4_A5_ASSESSMENT.md` |
| — | PR delivery | `09_PR_DELIVERY.md` |

Companion (earlier, read-only): `../X10THINK_ECC_NOELIA_INTEGRATION_AUDIT.md` and
`../X10THINK_ECC_EXPERIMENT_EVIDENCE.md`.
