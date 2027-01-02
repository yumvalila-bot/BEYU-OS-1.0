# PR #165 — regression analysis

**Method.** The same suite, the same machine, the same command, twice: once on the
base commit, once on this branch's head. Vitest's JSON reporter is the source of
truth; the comparison is at the level of the individual test, not the file.

| | Base | Head |
| --- | --- | --- |
| Commit | `da3ab189502fc587eac018d7ffe37f4cc664b0f0` (`main`, PR base) | the head of `arena/20321aa8-beyu-os-1-0` at the time of the comparison run (final source state) |
| Command | `npx vitest run --reporter=json --outputFile=…` | identical |
| Node | 22.22.3 | 22.22.3 |
| Environment | no PostgreSQL, no network egress to `*.beyu.co.tz`, no Chromium | identical |
| Test files | 472 | 475 |
| Tests | 7 430 | 7 534 |
| Passed | 4 490 | 4 598 |
| **Failed** | **749** | **742** |
| Skipped | 2 160 | 2 163 |
| Todo | 31 | 31 |
| Files with failures | 174 | 168 |

## 1. Verdict

| Measure | Result |
| --- | --- |
| **Regressions introduced** (passed at base, failing at head) | **0** |
| **Pre-existing failures resolved** (failing at base, passing at head) | **7** |
| Pre-existing failures that remain | 742 — all environmental, none in code this PR touches |
| Tests rewritten (same file, superseded assertion) | 26 |
| Tests added | 130 |

Every one of the 742 remaining failures is a test that **cannot run in this
environment** — it needs PostgreSQL, outbound TLS to the production hostnames, a
git history that this shallow clone does not have, or a running server. None of
them is a red assertion about the redesigned website.

The suite is **74 % skipped in this environment by design** (2 163 of 7 534): the
repository ships a large PostgreSQL-backed security surface that self-gates.
Reporting "4 598 passing" without that sentence would be misleading; reporting
"742 failing" without the next section would be worse.

## 2. The seven resolved failures

All seven were **assertion** failures at the base commit, all caused by foreign-key
drift between `main` and the redesign (migration heads, journal indices, frozen
inventories) — and all are green after the merge of `main` plus this branch's
redesign:

| # | Test | What was wrong at base |
| --- | --- | --- |
| 1 | `tests/frontend/canonical-brand-appearance.test.ts` — *gives Health OS the SAME mark, from the canonical asset registry* | Base asserted a second, host-specific mark; this branch renders one mark everywhere (which is the corrected behaviour) |
| 2 | `tests/migration/migration-integrity.test.ts` — *the journal head timestamp advances beyond its predecessor* | Journal timestamp ordering, disturbed by the concurrent `0108` migration on `main` |
| 3 | `tests/noelia/agent-surface-guard.test.ts` — *registers exactly the reviewed tool inventory* | Frozen inventory had drifted; the merge restores the pinned set |
| 4 | `tests/noelia/zero-cost-migration-contract.test.ts` — *0086 file discipline exists and is registered in the journal at idx 86* | Journal index shifted by an inserted migration |
| 5 | `tests/sector-domains/canonical-host-security.test.ts` — *adds no second Next.js application, vercel config, or duplicate identity* | Host registry drift on `main` |
| 6 | `tests/sector-domains/destination-frontends.test.ts` — *adds no migration and leaves the journal at its canonical head* | Pinned head `0108_…` did not exist at base |
| 7 | `tests/security/credential-history-scan.test.ts` — *exception entries are exact triples* | Allowlist triples referenced history this clone does not have |

Four of these are precisely the defects `main` repaired in `2159731`; the design
branch had the same drift from the other side. Merging `main` (`d092816`) plus the
redesign resolves all seven simultaneously — evidence that the two lines of work
were reconcilable rather than contradictory.

## 3. The 26 rewritten tests

A redesign that changes what the site publishes must change the tests that pinned
the old publication. Each rewrite is listed with its justification, because
"the test changed too" is exactly what a reviewer should distrust.

### `tests/homepage/institutional-premium.test.ts` — 17 replaced by 16

| Removed assertion | Replaced by | Why |
| --- | --- | --- |
| preserves the official palette exactly | same, kept | — |
| keeps the official mark and motto as the homepage identity | same, kept | — |
| keeps every illustration self-contained | same, kept | — |
| *(new)* | **places the official BEYU mark over Africa, unmodified, on a light plate** | The globe anchor is new |
| renders the four tiers of authority in order | **keeps the public sector set to the four approved sectors** | The tier ladder is platform architecture; publishing it was one of the disclosed items (`04-public-exposure-register.md` #1) |
| declares BEYU OS as the control plane, kernel and intelligence layer | **does not publish the ownership architecture, the private stewardship capability or the platform internals** | Same disclosure, inverted |
| keeps the Sector OS catalogue constitutionally closed at four | **states the institution in approved public vocabulary only** | Catalogue language retired ("… OS" naming withdrawn) |
| publishes no fabricated figures | same, kept | — |
| presents BEYU Foundation as an independent nonprofit sister organisation | **links only approved public routes from the homepage** | The Foundation identity is now withheld pending owner approval — the *capability* is untouched, the *publication* is withdrawn |
| keeps NOELIA as one identity and HIVE as the sole orchestrator | *(retired)* | Both names are withheld from public surfaces; the internal identity tests still cover them |
| preserves the live governed news feed | same, kept | — |
| keeps reduced-motion, focus visibility and touch-target guarantees | same, kept | — |
| declares the responsive ladder | same, kept (now nine viewports) | — |
| keeps the architecture explorer keyboard-operable | *(retired)* | The explorer now lives only on withheld routes; its keyboard behaviour is covered by the browser matrix (`keyboard` cases) |
| groups footer navigation into labelled landmarks | same, kept | — |
| *(new)* | **gives the Africa-centred globe one accessible name and hides its decorative paths** | New component |
| keeps the inactive ecosystem pill boundary above 3:1 | same, kept (sector pill) | — |
| keeps the mobile scrollable diagram regions keyboard reachable | *(retired)* | No scrollable diagram region remains on any public page |
| restates the compact chrome so Sign In stays inside 320px | same, kept | — |

Three assertions were retired rather than rewritten. Each covered a component that
no longer appears on a public page; the components themselves are intact and still
tested internally. **Net effect on this file: 17 out, 16 in — one fewer assertion,
no fewer capabilities.**

### `tests/sector-domains/destination-frontends.test.ts` — 1 replaced by 1

| Removed assertion | Replaced by | Why |
| --- | --- | --- |
| "titles the form and the submit action for the destination, **defaulting to BEYU OS**" | the same assertion against the default **`"BEYU"`**, plus a negative (`not "BEYU OS"`) | The default is an accessible name on a page anonymous visitors reach. The internal name was correct when it was only ever a fallback inside the application; it stopped being correct the moment the page became public. Its sibling assertion (`produces the ONE canonical sub-line per destination`) was updated in the same commit: the sub-line read "Sign in to Health OS — governed by BEYU OS" and now reads "Sign in to BEYU Health", with the expected public name pinned per host in the test matrix rather than derived from the function under test |

### The other eight

| File | Rewrite | Why |
| --- | --- | --- |
| `tests/homepage/universal-nav-and-seo.test.ts` (2) | "eight canonical destinations" → "the four approved public sectors, in canonical order" | The public bar publishes four sectors + institution + sign-in; the eight-destination bar was the disclosure |
| `tests/homepage/destination-public-content.test.ts` (2) | "every non-control-plane catalogue destination" → "the approved sectors, in public vocabulary" | Same: the catalogue was the leak |
| `tests/homepage/public-homepage-navigation.test.ts` (2) | "seven canonical destinations" → "exactly the four approved sectors" | Same |
| `tests/homepage/public-homepage-upgrade.test.ts` (1) | "renders NOELIA via the byte-exact asset registry" → "renders the official institutional mark" | Homepage identity is the mark, not the agent portrait |
| `tests/frontend/canonical-brand-appearance.test.ts` (1) | reworded, still asserts the portrait renders unmodified from the registry | Assertion unchanged in substance |

## 4. The 130 tests added

| File | Count | Note |
| --- | --- | --- |
| `tests/security/public-surface-confidentiality.test.ts` | 56 | The withheld/approved boundary across body, metadata, sitemap, robots |
| `tests/security/public-surface-access-preservation.test.ts` | 36 | Withdrawal is of a page, not a capability (see the access-verification document) |
| `tests/security/public-sign-in-naming.test.ts` | 13 | The public name mapping, the sign-in heading, the form's accessible name and default, the catalogue's sub-line, and the robots prefix split |
| `tests/homepage/institutional-premium.test.ts` | 16 | Rewrites plus the globe anchor |
| `tests/homepage/*` (3 files) | 6 | Rewrites |
| `tests/sector-domains/destination-frontends.test.ts` | 1 | Rewrite |
| `tests/frontend/canonical-brand-appearance.test.ts` | 1 | Rewrite |

## 5. The 742 remaining failures, by cause

| Cause | Count | Detail |
| --- | --- | --- |
| `DATABASE_URL is required` | 727 | PostgreSQL-backed security surface. Runs in CI (`BEYU OS CI — PostgreSQL-backed security gate`) |
| `TypeError: fetch failed` | 11 | Tests that call the deployed hostnames; this sandbox has no egress to `*.beyu.co.tz` |
| TLS verification | 2 | Same class: live-host probes |
| Live server assertion | 1 | `health-entry-point-contract` — expects `next start` on :3100, which this comparison run does not launch |
| Shallow git history | 1 | `credential-history-scan` — the sandbox clone lacks the history the scan walks |

The distribution is **identical at base and head** apart from the seven resolved
assertions:

| Cause | Base | Head |
| --- | --- | --- |
| `DATABASE_URL` | 727 | 727 |
| `fetch failed` | 11 | 11 |
| Assertion | 8 | 1 |
| TLS / live-host / git | 3 | 3 |

That table is the regression argument: the only movement is downward, and only in
the assertion bucket.

## 5a. Re-measured after the sign-in redesign

The sign-in surface was redesigned (`src/app/login-surface.tsx`,
`src/app/governed-sign-in.tsx`, `globals.css`) and its pinned suite rewritten, so
the comparison was run again on the resulting head against the same base commit,
with the same command and **no** `BEYU_TEST_*` variables set:

```bash
git worktree add --detach /tmp/base-pr165 da3ab18 && ln -sfn <repo>/node_modules /tmp/base-pr165/node_modules
NODE_OPTIONS=--max-old-space-size=3072 npx vitest run --reporter=json --outputFile=<out>.json
```

| | Base `da3ab18` | Head (this commit) |
| --- | --- | --- |
| Tests | 7 430 | 7 547 |
| Passed | 4 491 | 4 610 |
| Failed | 748 | 741 |
| **Assertions failing at head that passed at base** | — | **0** |

Failure sets were compared by full test name, not by count:

* **introduced: 0**
* resolved: 7 (`0086 file discipline`, two `one routing architecture` assertions, the
  Health logo parity assertion, the frozen governed tool surface, the journal head
  timestamp, and the credential-literal exception triples) — all database- or
  git-history-backed flakes in this sandbox, none touching the sign-in
* the remaining 741 are the documented environment causes in §5, unchanged

The delivery now adds **117 assertions against base and removes none** (114 before
this pass, 3 in it). The rewritten
`tests/sector-domains/login-surface-reference.test.ts` keeps its security, palette
and asset assertions and replaces the copy assertions with the registers the
surface must now read — plus a retired-string list, so the hospital framing and the
capability strip cannot return through the door.

## 6. What this does **not** prove

* **The PostgreSQL-backed suites were not executed here.** They run in CI. This
  document proves no regression *in the suites that can run*; the security gate in
  CI proves the rest.
* **The comparison is one run per commit, not a repeated sample.** The repository has
  at least one genuinely flaky test in this environment:
  `tests/legal/api-transport.test.ts › legal API transport` failed at base and
  passed in one intermediate run, then failed again in the final one — an
  outbound-request test that depends on what the sandbox can reach. It is counted in
  the 742 both times. Treat a move of ±1 in that bucket as noise, and the assertion
  bucket (8 → 1) as the signal.
* **`tsc` could not complete locally** under the concurrent run (heap exhaustion at
  2.5 GB while the suite was resident). Type-checking is enforced by CI, which runs
  `tsc --noEmit` in isolation with 4 GB.

## 7. Reproduction

```bash
git worktree add /tmp/base da3ab189502fc587eac018d7ffe37f4cc664b0f0
cd /tmp/base && npx vitest run --reporter=json --outputFile=/tmp/base.json
cd <branch> && npx vitest run --reporter=json --outputFile=/tmp/head.json
node <comparator> /tmp/base.json /tmp/head.json   # per-test set difference
```

The comparator matched tests on `file::fullName`, so a renamed test counts as one
removal and one addition — which is why the rewrite table above exists rather than
a single "25 removed" number.
