# Main Sync and CI Repair

**Record.** `main` merged into the session branch `arena/27eca6bc-beyu-os-1-0`, plus the repair of the
defects that made `main`'s own CI red.

Date: 2026-12-25 · Base after sync: `da3ab18` · Evidence labels: `RECORDED` unless stated.

---

## 1. What "update main into PR" actually was

PR **#161 was already merged** (`2026-12-25T14:46:40Z`, merge commit `5193a44`), so the branch was an
**ancestor** of `main` and 29 commits behind it. Merging `main` was therefore a **fast-forward**: no
merge commit, no conflicts, no possible conflict.

```
git merge-base --is-ancestor HEAD origin/main   →  true
git merge origin/main --ff-only                 →  29 commits, clean
```

Nothing was rewritten, rebased, force-pushed or reordered. The branch now equals `main` plus the
repair commits below.

Correction to the earlier delivery record: `09_PR_DELIVERY.md` describes #161 as "open, unmerged".
That was true when it was written and is **no longer true**. It is superseded by this document, not
edited, so the earlier record stays auditable.

## 2. Errors found and fixed

`main`'s CI was already failing before this sync. `RECORDED` from run **`51806255216`** (head
`984e8b5`) — the log-download path is unreachable from this environment, so the failures were read
from the check-run **annotations** API, which is reachable:

```
tests/specialist/audit-intel.test.ts:900            expected [10 tables] to deeply equal [9]
tests/payments/human-review-assurance.test.ts:244   fixture teardown refused: commerce_orders -> payment_transactions uncovered
tests/migration/migration-integrity.test.ts:147     '0108…' to be '0107…'
tests/sector-domains/destination-frontends.test.ts:509        same
tests/sector-domains/canonical-host-security.test.ts:414      same
tests/noelia/zero-cost-migration-contract.test.ts:31          108 to be 107
tests/noelia/agent-surface-guard.test.ts:153        4 unexpected governed tools (commerce.*)
tests/finance/finance-os-domains.test.ts:324/448/649          11 to be 9, 9 to be 7, 11 to be 9
```

Eight fixes, in three groups.

### 2.1 A real fixture leak (the finance failures)

`tests/commerce/integration-e2e-simulated.test.ts` created two tenants, two legal entities, three
parties, three users and a full simulated order book — and its `afterAll` only closed the pool. Every
suite that asserts exact substrate counts then failed when it ran afterwards:

```
clean DB  → finance suite: 72 passed
run commerce suite (leaks) → finance suite: expected 17 to be 9, expected 15 to be 7, expected 15 to be 9
```

That is exactly the `+2` CI saw (11 entities, 9 excluded) — **the finance literals were correct and
were not touched.**

Fix: a real teardown in `afterAll` that deletes, in foreign-key order derived from `pg_constraint`
(children first), every row the suite created, scoped to its two generated tenant ids — then a
post-condition query asserting **zero** rows remain, so a future leak fails in the suite that caused
it rather than in someone else's.

Two details worth recording:

* `distribution_run_approvals` has no `tenant_id`; it is scoped through the settlement run it
  approves, so it is deleted before `distribution_settlements`.
* The commerce history tables are **append-only** — `commerce_order_events` refuses `DELETE`, which
  is correct. The teardown therefore runs on the admin handle with
  `set local session_replication_role = replica`, the same deliberate pattern
  `src/lib/payments/fixture-reset.ts` already uses. Scoped to simulated rows in two generated
  tenants; never used on the request path.

### 2.2 Migration head moved to 0108 (four assertions)

0108 (Enterprise Commerce/Distribution/Telecom, 21 additive tables) became the journal head. Four
guards name the head deliberately so a new migration must move them consciously. All four were
updated to `0108_enterprise_commerce_distribution_telecom` **and their explanatory comments
extended**; the independent checks in those same tests ("adds no migration", "no destination/host
migration file", "head timestamp advances") were left untouched.

### 2.3 Two registries that did not know about the new capability

* **`tests/noelia/agent-surface-guard.test.ts`** — the frozen governed-tool inventory did not list
  the four `commerce.*` tools. The guard fired exactly as designed ("unexpected new governed
  tool(s)"), so the four entries were **registered** — `sideEffects: NONE`, `risk: LOW`,
  `commerce:read`/`distribution:read`/`telecom:read`, `CAP_POSTING` still locked. The no-authority
  assertions in that suite apply to them unchanged.
* **`tests/specialist/audit-intel.test.ts`** — the audit-module guard scans every `%audit%`/`%event%`
  table and excludes other domains' append-only ledgers by exact name. `commerce_order_events` is
  the commerce domain's order-lifecycle ledger (no-DELETE trigger, tenant RLS, writes nothing to
  `audit_log`), so it is **excluded by exact name** with a comment, following the existing pattern
  for 15 other domain ledgers.

### 2.4 The payments fixture reset refused the new foreign key

`commerce_orders.payment_transaction_id -> payment_transactions` was in neither of the reset's two
lists, so `assertCoveredForeignKeys` **refused** — again, the guard working correctly.

Classification: an order's payment reference is **financial truth**, not fixture noise. Deleting the
payment row would leave the order pointing at a payment the reset removed. So `commerce_orders` is
added to `FOREIGN_FINANCIAL_CHILDREN.payment_transactions` plus a counted
`FINANCIAL_REFERENCES` triple, which makes the reset **refuse** when a scoped order references a
scoped payment instead of detaching it.

Verified as the only new reference:

```
commerce_orders.payment_transaction_id -> payment_transactions     (new)
+ 13 pre-existing children, all already classified
```

### 2.5 The credential-history guard's own parser (found by CI, then fixed)

CI run `51857304775` (head `2159731`) came back with **two** failures — `compliance.test.ts` and this
one. The second is a defect inside the guard itself:

```
tests/security/credential-history-scan.test.ts:50
  expected [ Array(1) ] to have a length of 3 but got 1
```

The test extracts the scanner's exception table with `/'([^']+)'/g` and asserts each entry is a
`commit|path|line-hash` triple. The table is **commented inline**, and one comment contains an
apostrophe ("the scanner's generic assignment heuristic…"). The naive quoted-string scan read that
apostrophe as the start of an entry, producing one pipe-less "entry" — so the guard failed for a
reason that had nothing to do with the exceptions.

Fix: strip `//` commentary from the table body **before** extracting entries, and extend the pinned
commit set to the five commits the table actually covers (the two original fixture commits plus the
three that carry the Colibri false-positive exception, `552d3a18`/`9a0e99fc`/`9d08de27` — the code
already carried those entries, the pinned expectation had not been updated).

Verified by re-parsing the table directly (**13 entries, 0 non-triples**, every path and hash
well-formed, exactly five commits) and by running the suite on a **full** history (`git fetch
--unshallow`): **9/9 passing**, including the scanner-is-green assertion.

## 3. Environment-only failures (not defects, not "fixed" by editing tests)

| Symptom | Cause | Resolution |
|---|---|---|
| `tests/health/schema-state.test.ts` expected `0107`, artifact said… | `src/lib/release/generated-identity.json` is **gitignored** and was stale in this sandbox | ran the CI step `node scripts/build-identity.mjs` — the artifact now says `0108`, count `109` |
| `permission denied for table commerce_orders` | the local `beyu_runtime` role predates 0108; grants are managed by `scripts/setup-db-role.ts` (the migration deliberately contains **zero** `GRANT`s) | ran `scripts/setup-db-role.ts` + `db:setup-governance-role`, as CI does |
| finance counts 17/15 locally | my development database had accumulated rows from repeated seeding across branches | verified against a **fresh scratch database**: migrate → seed → provision role → the literals 9/7 are correct |
| `tests/sector-domains/health-entry-point-contract.test.ts` "answers the liveness probe" | needs a booted production server; not provided in this sandbox | left as **NOT TESTED**; not a code defect |

The scratch database is how the finance numbers were proven rather than assumed:

```
CREATE DATABASE beyu_os_clean → npm run migrate (109) → npm run seed
  legal_entities = 9, tenants = 7, TEN_BEYU_GROUP scope = [FAMILY_TRUST, HOLDINGS], excluded = 7
```

## 4. Verification of the repaired tree

| Check | Result |
|---|---|
| `tsc --noEmit` (4096 MB) | **0** |
| `eslint` over the 8 changed files | **0 errors, 0 warnings** |
| `tests/commerce` | **23/23** |
| `tests/finance/finance-os-domains` | **72/72** (also immediately *after* commerce, which is the regression that matters) |
| `tests/payments/human-review-assurance`, `tests/specialist/audit-intel`, `tests/migration/migration-integrity`, `tests/noelia/agent-surface-guard`, `tests/noelia/zero-cost-migration-contract`, both `tests/sector-domains` guards | **pass** |
| Full `vitest run` on a clean database (472 files) | **6951 passed / 21 failed / 427 skipped / 31 todo (7430)** — every remaining failure classified in §3 as environment-only |

## 5. Honest status

* The repair is **verified locally against a freshly migrated and seeded database**, which is the
  same starting state CI uses.
* The 21 remaining failures in the full local run are **all environment**, not code:
  * 7 × `tests/migration/*-upgrade.test.ts` — each spawns `scripts/setup-db-role.ts` for its own
    scratch database and needs `BEYU_RUNTIME_DB_PASSWORD`; that variable was absent from the batch
    run's environment. Re-run with it set: `appointment-origin-upgrade` and
    `atomic-visibility-upgrade` pass (2/2). CI sets it (`ci.yml:304`).
  * `tests/legal/api-transport.test.ts` and `tests/sector-domains/health-entry-point-contract.test.ts`
    — `ECONNREFUSED 127.0.0.1:3100`: they need a booted production build, which this sandbox does not
    run. CI boots one. **NOT TESTED locally.**
  * `tests/security/credential-history-scan.test.ts` — refuses on a shallow clone by design ("a
    history scan requires the reviewed history (fetch-depth: 0)"). This checkout was shallow; after
    `git fetch --unshallow` the suite passes **9/9**, which is also how the §2.5 parser defect was
    confirmed and then verified fixed.
* A tenth file, `tests/specialist/compliance.test.ts`, failed in the same run for a real reason
  (`commerce_financial_evidence` was missing from the compliance-table guard) and is **fixed** —
  the fix is the commit after the full run, verified 93/93.
* It is **verified in CI** on `a19e863` — run **`51863424099`: success**, every job green:

  | Job | Result |
  |---|---|
  | Root BEYU OS — PostgreSQL security gate (the full regression that was red on `main`) | **success** |
  | Health OS backend — real PostgreSQL gate | **success** (after re-running an `Initialize containers` flake, §5) |
  | P3 Release Governance — DB-free verification (includes the A3 skill-registry gate) | **success** |
  | Committed secret scan (full history, the guard repaired in §2.5) | **success** |
  | Health OS frontend verification, 3 × production dependency audit | **success** |

  The preceding attempt, `51863192848`, failed the Root job at **"Initialize containers"** — the
  service container never started and no test ran. That is infrastructure, not code: it is the third
  occurrence of the same step in this repository (also `51592765180` and the Health job in
  `51863424099`, which passed on re-run).
* No assertion was weakened to get here. Four head literals moved with the migration, two registries
  gained entries the code already had, one leak was closed, and one foreign key was classified as
  financial truth so the reset refuses rather than detaches.
* No dependency, schema change, migration, secret, deploy or production action was involved.
* Run `51863192848` (head `757e217`) failed its Root job at **"Initialize containers"** — the
  PostgreSQL service container did not start. That is the same infrastructure flake this repository
  showed earlier (run `51592765180` failed the identically-named step): no test ran, so it is not
  evidence about the code either way. GitHub refused to re-run that attempt ("cannot be rerun"), so
  the next commit re-triggers a fresh run.
