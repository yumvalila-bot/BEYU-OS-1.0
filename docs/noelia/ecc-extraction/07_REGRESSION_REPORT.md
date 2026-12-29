# Regression Report

**Deliverable 8.** What was run, on what, with what result — and what was **not** run.

Environment: this sandbox, PostgreSQL 16 local, 3.9 GB RAM, 2026-12-24. Evidence label
**`RECORDED`** for anything quoted as a command output; **`NOT TESTED`** for anything listed in §6.

---

## 1. Commands executed, in order, after the three commits

```bash
export DATABASE_URL=…  BEYU_RUNTIME_DATABASE_URL=…  BEYU_GOVERNANCE_DATABASE_URL=…
       BEYU_ADMIN_DATABASE_URL=…  BEYU_TEST_DATABASE_URL=…  BEYU_ALLOW_LOCAL_PLAINTEXT_DB=1

NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit            # exit 0
npx eslint <9 changed files>                                        # exit 0, 0 errors, 0 warnings
npm run verify:skills                                               # exit 0, 0 findings
npm run verify:scg                                                  # exit 0, 4 checks, 0 blocking
npm run eval:agent                                                  # exit 0
npx vitest run tests/noelia tests/safety tests/offline               # exit 0
npx vitest run tests/agriculture tests/architecture tests/authorization   # exit 0
```

## 2. Results

| Suite | Files | Tests | Exit |
|---|---|---|---|
| `tsc --noEmit` (4096 MB heap) | — | — | **0** |
| `eslint` (9 changed files) | — | — | **0** (0 errors, 0 warnings) |
| `tests/noelia` + `tests/safety` + `tests/offline` | 67 passed / 4 skipped | **962 passed / 28 skipped / 0 failed** | **0** |
| `tests/agriculture` + `tests/architecture` + `tests/authorization` | 28 passed / 1 skipped | **283 passed / 15 skipped / 0 failed** | **0** |
| `npm run verify:skills` | — | 0 findings, 0 blocking, 0 advisory | **0** |
| `npm run verify:scg` | — | 4 checks, 0 blocking, 0 advisory | **0** |
| `npm run eval:agent` | — | 3 respondents, 13 tasks | **0** |

Skipped tests are pre-existing environmental skips (HTTP suites that need a booted server, DB-gated
arms). **No test was skipped, deleted, renamed or weakened by this work**, and no assertion was
relaxed to reach green. The three new test files add 118 assertions; the only pre-existing line of
code changed in a shipped module is a single evidence pointer in `agent-skills.ts`.

## 3. Per-capability test results

| File | Tests | Result |
|---|---|---|
| `tests/safety/preflight.test.ts` (A1) | 68 | pass |
| `tests/noelia/skill-registry-gate.test.ts` (A3) | 25 | pass |
| `tests/noelia/task-benchmark.test.ts` (A2) | 25 | pass |

## 4. Invariants that had to survive

| Invariant | Check | Result |
|---|---|---|
| Retrieval honesty unchanged | `describeRetrieval()` → `hybrid: true`, `neuralEmbeddings: false`, `annIndex: false` | holds (noelia suite) |
| Chunking unchanged | `chunkText("short text")` → `["short text"]` | holds |
| Agriculture guard intact | `src/lib/agriculture/index.ts` contains no `DENIED_STALE` | holds |
| No harness surface | `.mcp.json`, `.claude/`, `.cursor/`, `.agents/` absent | still absent |
| No dependency change | `package-lock.json` | 0-line diff |
| No schema change | `drizzle/` | untouched |
| No migration added | `npm run migrate` ledger | untouched (107 applied, unchanged) |
| Existing validators intact | `assertSkillRegistryIntegrity()` still called by its original test | unchanged, plus R-1 delegates to it |

## 5. Commit-level verification

Each of the three commits was made on top of `fc30d2f` and the full gate above was re-run **after**
the last commit, so the recorded results describe the committed tree, not a working copy. The
committed tree is clean apart from this documentation directory.

## 6. NOT tested — stated plainly

| Item | Status | Why |
|---|---|---|
| `next build` | **NOT TESTED** | OOM risk in a 3.9 GB sandbox alongside the toolchain; not attempted rather than attempted-and-hidden |
| Full `npm test` (every suite) | **NOT TESTED** | Ran the suites relevant to the change plus the architecture/authorization guards; the remainder was not executed in this session |
| Database migrations `up → down → up` | **NOT TESTED** | No migration in this change |
| GitHub Actions execution | **PENDING** | Recorded in `09_PR_DELIVERY.md` once the run completes; local reproduction of the new step is what is verified here |
| Live-model agent behaviour | **NOT TESTED** | No provider, no budget, and the cost class would change |
| ECC `88e768f` re-measurement | **RECORDED, not re-run** | Commit and version verified unchanged upstream; the earlier experiment evidence stands as recorded |
| Production runtime behaviour of A1 | **NOT APPLICABLE** | A1 is not wired to any runtime path |

## 7. Interpretation

A green suite means the change did not break the tests that exist. It does **not** mean the
capabilities are certified, and it is not an approval. In particular:

* A1 has 68 passing tests and **no production caller**, so it is verified as a function and
  unverified as an integrated control.
* A2 measures simulated respondents; it is a working instrument, not a measurement of NOELIA.
* A3 genuinely fails the pipeline on a broken catalogue (observed exit 1 on a real defect), which is
  the one claim in this report that is end-to-end within the repository.
