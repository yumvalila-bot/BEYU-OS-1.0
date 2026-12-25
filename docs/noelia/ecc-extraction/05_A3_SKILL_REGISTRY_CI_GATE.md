# A3 — Skill Registry Integrity CI Gate

**Deliverable 6.** Validator location, CI wiring, invocation evidence, passing and failing fixtures.

| Field | Value |
|---|---|
| Validator (logic) | `src/lib/noelia/cognitive/skill-registry-gate.ts` |
| Validator (CLI) | `scripts/verify-skill-registry.ts` → `npm run verify:skills` |
| CI step | `.github/workflows/ci.yml` → job `release-governance` → step **“NOELIA skill registry integrity gate”** |
| Tests | `tests/noelia/skill-registry-gate.test.ts` — **25 passing** |
| Reuses | `assertSkillRegistryIntegrity()`, `assertSkillLifecycleOrder()`, `skillCapabilitiesWithinWorkforce()`, `skillRegistrySummary()` — **no competing validator was written** |
| DB / network | None. `createDefaultNoeliaToolRegistry()` declares tools without opening a connection |

---

## 1. Why a gate and not another assertion

`assertSkillRegistryIntegrity()` already existed and was already tested. It had two properties that
made it useless as an enforcement mechanism:

1. it **throws a string**, so a failure is a stack trace rather than a finding;
2. it ran **only in a unit test**, so the catalogue could drift from the codebase between test runs
   with nothing to stop it.

The gate wraps that assertion, adds the checks a CI gate needs, and — critically — is *invoked by
the pipeline*. A unit test proving a validator works is not evidence that CI enforces it; a test
that reads the workflow file is.

## 2. Rules

| Rule | Severity | Checks |
|---|---|---|
| R-1 canonical-integrity | BLOCKING | delegates to `assertSkillRegistryIntegrity()` (structure, brain ids, capability registration, stage count/order, human-gate reachability, workforce containment) |
| R-2 capability-containment | BLOCKING | every capability is in the live registry |
| R-3 workforce-containment | BLOCKING | every capability is held by a declared specialist profile |
| R-4 unique-code | BLOCKING | duplicate skill codes |
| R-5 unique-capability-per-skill | BLOCKING | a skill declaring the same capability twice |
| R-6 lifecycle-order | BLOCKING | exact `SPECIFY → PLAN → BUILD → TEST → REVIEW → SIMPLIFY → SHIP` |
| R-7 blocked-reason | BLOCKING | `BLOCKED` requires `blockedReason` |
| R-8 completion-evidence | BLOCKING | `COMPLETE` requires an evidence pointer |
| R-9 evidence-without-state | ADVISORY | evidence attached to `NOT_STARTED` |
| R-10 evidence-exists | BLOCKING | every cited path exists on disk (migration prefixes resolved by prefix match) |
| R-11 no-authority-claim | BLOCKING | purpose text may not claim approval, posting, signature, execution or grant authority |
| R-12 human-gate-reachable | BLOCKING | `readyForHumanGate` without reaching SHIP |
| R-13 gate-with-blocked-stage | ADVISORY | human gate claimed while a pre-SHIP stage is blocked |
| R-14 summary-consistency | BLOCKING | `skillRegistrySummary()` describes the same catalogue |

R-9/R-13 are advisory because they describe a *state to look at*, not a contradiction. SHIP being
`BLOCKED` while awaiting human merge is normal and is excluded from R-13 by design.

## 3. The gate found a real defect on its first execution

```
FAIL  R-10 evidence-exists [TENANT_ISOLATION_HARDENING] — stage BUILD cites
      'src/lib/scope-service.ts', which does not exist under the repository root
NOELIA skill registry gate: 1 findings, 1 blocking, 0 advisory.
EXIT=1
```

The file is `src/lib/noelia/scope-service.ts`. The catalogue had been pointing at a path that never
existed — precisely the drift this gate is for. It was corrected in
`src/lib/noelia/cognitive/agent-skills.ts` (one string), and the gate then returned:

```
NOELIA skill registry gate: 0 findings, 0 blocking, 0 advisory.
No blocking findings. This proves the catalogue is internally consistent — not that its evidence is true.
```

That trailing line is deliberate: the gate validates structure, not truth.

## 4. CI wiring

```yaml
      - name: Migration integrity — includes 0046 release governance
        run: npx tsx scripts/migration/integrity.ts

      # A3 — NOELIA skill registry integrity. DB-free, no network, no credentials.
      - name: NOELIA skill registry integrity gate
        run: npm run verify:skills
```

Placed in the `release-governance` job (`P3 Release Governance — DB-free verification`) because
that job already installs dependencies and runs no database. The step:

* runs automatically on every PR touching the workflow's triggers;
* exits **1** on any blocking finding (verified locally: exit code 1 observed on the stale pointer);
* prints one line per finding with rule, skill code and reason;
* performs no writes, no migrations, no network calls and requires no credentials.

## 5. Evidence that CI actually invokes it

`tests/noelia/skill-registry-gate.test.ts` asserts three things about the repository itself:

| Assertion | Why it matters |
|---|---|
| `ci.yml` contains `npm run verify:skills` and the step name | the pipeline calls the script |
| the step lives inside `release-governance` and that job slice contains **no** `DATABASE_URL` | it cannot have been quietly attached to a DB step |
| `package.json` declares `verify:skills` → `tsx scripts/verify-skill-registry.ts` | the called script exists and is what CI runs |

A future removal of the step, the script or the job placement fails these tests.

## 6. Passing and failing fixtures

| Scenario | Expected | Test |
|---|---|---|
| Shipped catalogue | pass (0 blocking) | ✅ |
| Duplicate skill code | BLOCKING `R-4` | ✅ |
| Capability nobody registers | BLOCKING `R-2`/`R-3` | ✅ |
| Lifecycle out of order | BLOCKING `R-6` | ✅ |
| Lifecycle missing a stage | BLOCKING `R-6` | ✅ |
| `BLOCKED` with no reason | BLOCKING `R-7` | ✅ |
| `COMPLETE` with no evidence | BLOCKING `R-8` | ✅ |
| Evidence file missing | BLOCKING `R-10` | ✅ |
| Purpose claims approval authority | BLOCKING `R-11` | ✅ |
| Purpose claims external execution (A7) | BLOCKING `R-11` | ✅ |
| Duplicate capability inside a skill | BLOCKING `R-5` | ✅ |
| Human gate without SHIP | BLOCKING `R-12` | ✅ |
| Pre-SHIP stage blocked while gate claimed | ADVISORY `R-13` | ✅ |
| Mutated catalogue is validated as given (not rescued by the default) | BLOCKING with the injected skill code | ✅ |
| Determinism | identical findings across runs | ✅ |

## 7. Confirmation

* **Invalid registry states fail CI**: proven locally by exit code 1 on the real stale pointer, and
  by 12 defect-injection unit tests.
* **No competing validator**: R-1 delegates to the existing canonical assertion.
* **No new dependency**, no schema change, no network, no credentials.
* **Not weakened**: the gate only adds checks. Nothing was removed from
  `assertSkillRegistryIntegrity()`, and no assertion was relaxed to make the pipeline green.
