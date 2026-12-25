# BEYU X10THINK PR Dependency Register

**Fetched live:** 23 Dec 2026 via `gh pr list --state open`. **Baseline main:** `92cea2c`.
Mergeability reflects GitHub's assessment at fetch time. All 27 open PRs target `main` except
#125 (base `integrate/deployment-homepage-into-root`) and #124 (base `fix/public-homepage-root`).
No PR in this register was merged, closed, rebased or modified by this programme run.

| PR | Title (short) | Head | Mergeable | Stacked / depends on | Duplicates | In main already? | Action |
|---|---|---|---|---|---|---|---|
| #157 | Family Office parallel oversight (docs) | `cc18028` | MERGEABLE | No | No | No | Reviewable; docs-only. Candidate for human review. |
| #155 | HCM professional-credential security | `fbc319d` | MERGEABLE | No | Overlaps #120 topic (credentials) but distinct files | No | Do not duplicate. Human review. |
| #150 | NOELIA P0: message drafting, second approver | `5984282` | MERGEABLE | #147/#148/#149 are siblings, not dependencies | No | No | P0 — human review, then merge in P0 order. |
| #149 | NOELIA P0: private memory owner-scoping | `7c674b1` | **CONFLICTING** | Conflicts with main since #156-era changes | No | No | **Reconciliation plan required** — do not force-merge. Rebase onto current main, re-run tests, re-check owner-scoping logic. |
| #148 | NOELIA council evidence integrity (P0-2) | `f3386e7` | MERGEABLE | No | No | No | P0 — human review. |
| #147 | NOELIA tenant isolation for human stop controls (P0-1) | `db3f3ea` | **CONFLICTING** | Conflicts with main | No | No | **Reconciliation plan required** as #149. Sequence P0-1 before P0-2. |
| #144 | NOELIA provider adapters (Gemini/Groq/OpenRouter) | `3eadc70` | **CONFLICTING** | May depend on P0 fixes landing first | No | No | Hold until P0 set merges; rebase; gate on cost/failover policy. |
| #128 | Upgraded public homepage | `c991dd2` | CONFLICTING | Competes with #123–#125 chain | Yes — homepage work duplicated across #114/#112/#123–#128 | No | Human sequencing decision needed; do not build a new homepage. |
| #125 | Adopt corporate homepage design | `f04ccd2` | MERGEABLE | Base: `integrate/deployment-homepage-into-root` (i.e. depends on #124) | Yes (homepage chain) | No | Stacked PR — merge only after #124. |
| #124 | Integrate deployment homepage into canonical root | `4f423c4` | MERGEABLE | Base: `fix/public-homepage-root` (depends on #123) | Yes (homepage chain) | No | Stacked PR — merge only after #123. |
| #123 | Keep public homepage at canonical root | `4ebce80` | MERGEABLE | No | Homepage chain root | No | Entry point of the homepage stack. |
| #120 | Harden Finance RLS and Health identity boundary | `70660a8` | CONFLICTING | Conflicts with main | Partially overlaps #155 (credential scope) | No | Reconciliation required; security-critical — verify RLS diffs against current schema before rebasing. |
| #118 | Executive Command Centre navigation reorganization | `1ecde2f` | CONFLICTING | No | No | No | Rebase + IA review. |
| #116 | BEYU CONNECT social integration contract (docs) | `577cf2a` | MERGEABLE | No | No | No | Docs-only contract; reviewable. |
| #114 | BEYU public institutional homepage | `f67cf92` | CONFLICTING | Competes with homepage chain | Yes | No | Likely superseded by #123–#125 stack; human decision. |
| #112 | Complete corporate website, auth, workspace routing | `809ab9c` | CONFLICTING | Large; overlaps #110/#114 | Yes (website surface) | No | Reconciliation/overlap review required. |
| #111 | Harden release handling; governed sector read-only access | `5a1e734` | CONFLICTING | No | No | No | Security review before merge. |
| #110 | Website quality: PWA, SEO, icons, contact, consent, headers, a11y | `2e9a3c0` | CONFLICTING | Overlaps #112 | Yes (website surface) | No | Reconciliation required. |
| #109 | MFA fail-closed ordering; CI no-prod-read job | `f841fd6` | CONFLICTING | No | No | No | Security/CI — rebase, verify fail-closed ordering still holds. |
| #103 | health.beyu.co.tz serves real Health OS frontend | `29d509c` | CONFLICTING | Host routing (`src/lib/canonical-hosts.ts`) | No | No | Verify against current host-routing code before merge. |
| #68 | Reconcile Ujenzi and Agriculture integration | `0c0b798` | CONFLICTING | No | No | No | Stale (Sep) — rebase review. |
| #67 | — | `1036819` | MERGEABLE | — | — | No | Title not enumerated in this fetch; inspect before any action. |
| #61 | — | `94abed5` | CONFLICTING | — | — | No | Inspect before any action. |
| #54 | — | `0fef408` | MERGEABLE | — | — | No | Inspect before any action. |
| #41 | — | `eb4538a` | MERGEABLE | — | — | No | Inspect before any action. |
| #31 | — | `ba9eaa3` | MERGEABLE | — | — | No | Inspect before any action. |
| #20 | — | `d8809da` | MERGEABLE | — | — | No | Inspect before any action. |
| #14 | — | `f63c206` | CONFLICTING | — | — | No | Stale — inspect before any action. |

## Dependency graph (material edges)

```
#123 ──► #124 ──► #125          (homepage stack, base-chained)
#147 (P0-1) ──► #148 (P0-2) ──► #149 (P0) ──► #150 (P0)     (NOELIA P0 sequence, advisory ordering)
#147/#148/#149/#150 ──► #144 (provider adapters, hold until P0 merges)
#110 ⇄ #112 ⇄ #114 ⇄ #128       (website surface overlap — single human decision required)
#120 ──► overlaps #155 (credential scope) — verify both against current schema
```

## Overlap matrix (high-level)

| Area | Overlapping PRs | Resolution needed |
|---|---|---|
| Public homepage | #123, #124, #125, #128, #114, #112 | Pick one stack; retire the rest only with human authorization. |
| NOELIA P0 security | #147, #148, #149, #150 | Merge in P0 order after conflict reconciliation; no duplication. |
| Website quality/SEO/a11y | #110, #112, #114 | Reconcile into one coherent change set. |
| Credential scope | #120, #155 | Cross-check RLS + application checks; both may be needed. |

**This programme run deliberately implemented no work duplicated by any open PR.** Its only
implementation is the Cornea Bank domain core, for which a repository-wide search found zero
prior implementation and no open PR.
