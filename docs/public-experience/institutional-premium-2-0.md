# BEYU Institutional Premium 2.0 — Homepage Visual Refinement

Public presentation-layer refinement of the BEYU homepage, destination homepages and
institutional subpage chrome on the shared `.beyu-home-shell` shell.

Evidence labels used below: **VERIFIED** (executed here, evidence quoted), **TESTED**
(covered by an automated test that ran), **IMPLEMENTED** (written, not independently
verified), **BLOCKED** (could not execute in the delivery environment), **NOT TESTED**.

---

## EXECUTION STATUS

`IMPLEMENTED + PARTIALLY VERIFIED` — presentation-layer work is complete and every
locally runnable gate is green; browser-rendered and production-build evidence is
`BLOCKED` by the delivery sandbox (see BLOCKERS). Nothing has been merged, deployed, or
pushed to `main`.

## BASELINE COMMIT

`92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66` (merge of PR #156 on `main`) —
`VERIFIED` via `git log -1`.

`main` was then merged into the branch on request, at
`1fa6bb8` (merge of PR #163, “governed Health OS 2.0 optometry and MTUHA workflows”).
Merge commit on this branch: `a6c0827` — **no conflicts**, automatic merge.
`main`'s changes were confined to `sectors/health/**`, `docs/implementation/**`,
`docs/healthcare/**`, `tests/health/cornea-bank.test.ts` and one workflow file; none of
them touch the public shell.

## DEVELOPMENT BRANCH

`arena/4d1b79be-beyu-os-1-0` — `VERIFIED`.

**Deviation from the directive:** the requested branch name
`arena/beyu-institutional-premium-2-0` was **not** created. This session is bound to the
existing branch above; creating or switching branches would detach the work from the
session and is prohibited by the operating rules of the environment. History is
preserved (fast-forward from `92cea2c`, no force-push, no rebase of existing commits),
and the PR targets `main` with no auto-merge. `REQUIRES HUMAN REVIEW` if the branch name
itself is a governance requirement — rename at merge time if so.

Overlap check: no open PR or branch was touched; the change set is confined to public
presentation files.

## FILES MODIFIED

| File | Change | Purpose |
| --- | --- | --- |
| `src/app/page.tsx` | +333 / −108 (1023 lines) | Re-composed homepage `MarketingPage` (hero, introduction, constitutional chain, ecosystem, NOELIA/HIVE, pillars, Foundation, vision, news, gateway). |
| `src/app/globals.css` | +1462 | New scoped `BEYU INSTITUTIONAL PREMIUM 2.0` block: one token set, 13 sub-sections, breakpoints 1180/960/767/600/480/359. |
| `src/components/homepage-artwork.tsx` | +882 / −110 (988 lines) | Re-drawn hero ecosystem globe (+ compact mobile variant), headquarters illustration, sector banners, ecosystem emblems, vision scene, icon set. |
| `src/components/public-interactive-diagrams.tsx` | +123 (594 lines) | New `ConstitutionalChainSchematic`; quieter geometry for the architecture / HIVE / topology schematics. |
| `src/components/public-navigation.tsx` | +172 (342 lines) | Grouped six-column institutional footer (`PublicInstitutionalFooter`). |
| `src/components/public-design-system.tsx` | +16 | `ValuePillarCard` gains an optional `ordinal` for the five pillars. |
| `tests/homepage/institutional-premium.test.ts` | new (171 lines) | 14 guard tests for the new composition (see TEST RESULTS). |
| `docs/public-experience/*` | new | This report plus rendered artwork evidence. |

No route, API, schema, migration, auth, authorization, tenant-isolation, canonical host,
SEO metadata, structured-data or CSP file was touched — `VERIFIED` by the file list
(no path under `src/app/api`, `src/db`, `middleware`/`proxy`, `src/lib`, `vercel.json`,
`next.config.ts`).

## VISUAL IMPROVEMENTS

**A. Executive hero.** Spacious asymmetric measure, headline hierarchy with a gold rule
above and a two-line promise below, official `BEYU OS` mark (`/brand/beyu-os-logo.png`,
untouched asset) plus the motto *Bridging Care. Building Trust.* The Africa-centred globe
was redrawn: recognisable continental silhouette (north-west bulge, Gulf of Guinea
concavity, Horn of Africa, narrowing southern tip), a gold East Africa node with halo at
the Tanzanian seaboard, a lowered `BEYU ECOSYSTEM` medallion so the continent is no longer
bisected, calmer orbit rings, and a bare centred `TANZANIA · EAST AFRICA` caption.
A separate compact globe (labels pinned to the four corners, no connector clutter) is
used below 767 px so the identity survives at 360 px. Evidence:
`docs/public-experience/evidence/hero-globe-before.png` / `hero-globe-after.png`.

**B. Institutional introduction.** Editorial two-column layout with a numbered
stewardship / governance / sustainable-development triptych and the headquarters
illustration (curtain-wall mullions, gold cornice, entrance canopy, landscaping, flag
mast). Evidence: `headquarters-after.png`.

**C. Constitutional architecture.** New semantic `<ol>`-based `ConstitutionalChainSchematic`
(BeYu Family Trust → BEYU Holding Company → Country Holding Companies → Sector Operating
Companies) plus an explicit *“BEYU OS is the constitutional control plane — not a holding
company”* band, and the interactive explorer retained beneath it.

**D. Ecosystem.** One emblem language for Finance OS, Health OS, Agriculture OS, Ujenzi OS,
BEYU Foundation, Family Office and NOELIA; the canonical four-Sector-OS boundary is
preserved (Foundation listed separately as a sister nonprofit, never as a Sector OS).

**E. NOELIA / HIVE.** Single canonical NOELIA identity, HIVE as sole orchestrator, four
governance gates (identity scope, data tier, provenance, human authority) — no competing
personas.

**F. Five pillars.** Trust / Care / Integrity / Innovation / Impact as numbered ivory
cards with restrained emblem plates, hairline dividers and reduced-motion-aware reveal.

**G. Foundation.** Rendered as an *independent nonprofit sister organisation* with its own
governance note; never as a subsidiary.

**H. Enterprise-intelligence and impact illustrations.** Refined schematics and vision
scene; **no** financial, asset, return, project, partnership or impact figures were
introduced (`TESTED` by the guard test that scans homepage copy for `%`, currency and
fabricated-stat tokens).

**I. Content API.** `<PublicNewsEvents />` remains the only news source (API-driven, live);
no static replacement content was added.

**J. Footer.** Six grouped columns with visible headings (Institution, Ecosystem,
Governance & Trust, Access, Legal) and `aria-labelledby` landmarks; official contact block
(phone, email, Dar es Salaam, WhatsApp) unchanged.

## REFERENCE-APPEARANCE ALIGNMENT (`Beyu home page .png`)

The reference the institution supplied is a photographic composite. It is used here as
**art direction for the imagery only** — the page itself remains semantic HTML with
inline SVG, never an image of a page, and no screenshot is embedded anywhere.

| Reference element | How it is realised in code |
| --- | --- |
| Glowing blue globe with a large ivory BEYU medallion and gold orbit arcs | `HeroEcosystemGlobe`: lit sphere (`#4a9ae8 → #061430`), radial atmosphere, ivory disc with gold rim and navy `BEYU` / gold `ECOSYSTEM`, gold great-circle rings, sparse sparkle field |
| Four Sector OS pills on the orbit arcs | Four bordered cards with circular gold icon badges, joined to the sphere by gold filaments |
| Africa highlighted, Tanzania as the origin | Continental silhouette inside the sphere, gold Tanzania node + halo, `TANZANIA · EAST AFRICA` caption (this is the institutional differentiator the reference does not carry) |
| Photographic hospital / finance / farm / construction thumbnails | Four drawn scenes: hospital campus with cross signage and palms; finance-district skyline with ledger columns and growth curve; cultivated rows with acacia and tractor; tower crane over a braced frame with delivered materials |
| Glass headquarters with palms | `AboutHeadquartersIllustration`: curtain-wall mullions, gold cornice, canopy, landscaped palms, flag mast |
| Savanna sunset for “Our Institutional Vision” | `VisionSavannaArtwork`: acacia silhouette over a warm horizon behind the copy scrim |
| Gold wave in the footer | `FooterWaveAccent` (unchanged) |

Why illustrations rather than photographs: no licensed photography exists in the
repository, and the brief forbids replacing official assets with generic stock imagery.
Drawing the same subject matter keeps the reference's composition and warmth while
staying dependency-free, sharp at every density listed in the responsive ladder, and
consistent with the one illustration language used across the seven destination
homepages. `REQUIRES HUMAN REVIEW`: if the institution licenses photographs for these
four cards, they can be swapped in without touching layout — each banner sits in a
fixed `360 / 156` frame.

## ARCHITECTURAL PRESERVATION

- Constitutional chain wording unchanged: **Family Trust → BEYU Holding → Country Holdings → Sector Operating Companies**; BEYU OS is the control plane, never a holding company (`TESTED` by `constitutional-chain` assertions and the new schematic test).
- Bootstrap/authorization gating untouched: `resolvePrincipal()`, `authorizedGovernedDestinations()`, `canonicalHostForRequest()`, `entryHrefForRequest()`, `CONTROL_PLANE_DESTINATION` and the production hiding of `BOOTSTRAP_IDENTITIES` are byte-identical.
- Destination resolution, SEO metadata, JSON-LD graph, canonical registry, sitemap policy and CSP surface untouched (`VERIFIED`: `npm run seo:validate:source` → 22 PASS / 0 FAIL; `npm run brand:check` → provenance verified).
- All existing routes, in-page anchors and pinned nav labels preserved (`TESTED`: zero `href="#"`, zero broken in-page anchors, `beyu-mobile-nav` `<details>`/`<summary>` retained).

## TESTS EXECUTED

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `NODE_OPTIONS=--max-old-space-size=3072 npx tsc --noEmit` | **VERIFIED** exit 0 (incremental: reuses `tsconfig.tsbuildinfo`; CI runs it cold) |
| Typecheck (gate script) | `node scripts/verify.mjs` | **VERIFIED** `PASS typecheck` |
| Lint | `npx eslint <changed files>` | **VERIFIED** exit 0, 0 errors |
| Lint (gate script) | `node scripts/verify.mjs` | **VERIFIED** `PASS lint` |
| Governance checks | `node scripts/verify.mjs` | **VERIFIED** `PASS BEYU-SCG governance checks` |
| Homepage suite | `npx vitest run tests/homepage` | **VERIFIED** 6 files / 37 tests → 34 passed, 3 skipped, 0 failed |
| Frontend suites | `npx vitest run tests/frontend` | 21 passed, 1 failed (`admin-frontend-preview`, `DATABASE_URL is required`) |
| Full suite | `npx vitest run` | 225 files passed / 167 failed, 4261 tests passed / 742 failed — **all 742 failures are database-backed suites** (`tests/finance`, `tests/governance`, `tests/security`, `tests/bootstrap`, …); first stack frame is `src/db/index.ts:13 throw new Error("DATABASE_URL is required")`. `BLOCKED` (no PostgreSQL in the sandbox) |
| Brand provenance | `npm run brand:check` | **VERIFIED** pass |
| SEO/route policy | `npm run seo:validate:source` | **VERIFIED** 22 PASS, 0 FAIL, 1 NOT_RUN (network monitor) |
| Production build | `npm run build` / `npx next build` | `BLOCKED` — see BLOCKERS |
| Post-merge lint | `npm run lint` (`eslint .`) | **VERIFIED** 0 errors, 1 pre-existing `no-img-element` warning in `src/components/noelia-cross-os-visual.tsx` |
| Post-merge typecheck | `NODE_OPTIONS=--max-old-space-size=3072 npx tsc --noEmit` | **VERIFIED** exit 0 |
| Post-merge homepage suite | `npx vitest run tests/homepage` | **VERIFIED** 34 passed, 3 skipped, 0 failed |
| Post-merge frontend/health/sector-domains | `npx vitest run tests/frontend tests/health tests/sector-domains` | 30 files passed, 2 failed, 519 tests passed / 6 failed — both failures **reproduce on pristine `origin/main`** (verified in a clean worktree: 50 passed / 6 failed / 13 skipped) |
| Post-merge gate script | `node scripts/verify.mjs` | `PASS typecheck`, `PASS lint`, `PASS BEYU-SCG governance checks`, `FAIL build` (same OOM) |
| CI browser gate (Playwright + axe) | `tests/browser/homepage-accessibility.spec.ts` in actions run `51767370788` | 65 passed / 9 failed → 2 root causes, both fixed in `bb7bc09` and pinned by tests; re-run pending on the fix commit |

New test file `tests/homepage/institutional-premium.test.ts` (14 tests, **all green**)
asserts: exact palette literals; official mark + motto; no external asset references;
four tiers in constitutional order; “not a holding company” statement; the four-Sector-OS
boundary; no fabricated figures in homepage copy; Foundation independence; single
NOELIA/HIVE identity; live news feed (API-driven); reduced-motion, focus-visible and
44 px touch-target literals; responsive ladder + compact globe; tablist and `<ol>`
semantics; grouped footer landmarks.

Live render smoke test (dev server, canonical host `www.beyu.co.tz` via host-rewriting
proxy): `GET /` → **200**, 246 372 bytes, exactly 1 `<h1>`, 13 `<h2>`, 25 `<h3>`,
10 section landmarks (`about, architecture, capabilities, sector-os, stewardship,
innovation, values, vision, news-section, gateway`), 1 `<footer`, 5 labelled footer navs,
43 inline SVGs, 0 `href="#"`, 0 external image references (`img` srcs are
`/NOELIA.png`, `/brand/beyu-os-logo.png` only). `/about`, `/ecosystem`, `/noelia` → 200;
`health.`/`foundation.`/`noelia.beyu.co.tz` destination homepages → 200.

## TEST RESULTS

- **VERIFIED:** typecheck, lint, governance checks, brand provenance, SEO route policy, homepage suite, frontend suite (except one DB-gated file).
- **TESTED (guard tests, not browser):** palette, identity, architecture wording, footer landmarks, touch targets, reduced motion, no fabricated statistics, no static news.
- **BLOCKED:** full integration suite (needs PostgreSQL), Playwright browser suites, axe-core.
- **NOT TESTED:** cross-browser rendering (Safari/Firefox), real-device touch behaviour, visual regression diffing.

## CI-DEFECTS FOUND AND FIXED

The browser gate that could not run locally did run in CI and found two real defects:

| Defect | Measured | Fix |
| --- | --- | --- |
| Inactive ecosystem pill boundary | `rgba(238,244,252,0.28)` over `#071535` = **2.35:1** (floor is 3:1) — the premium layer had lowered the documented 0.4 value | restored to `0.4` → composite `#636e85` = **3.51:1**; pinned by a guard test |
| Sign In containment at 320 px | right edge **341.875 px** (limit 320) — the premium layer's taller bar, 20 px gap and 22 px brand outranked the legacy `<=400px` rules | compact values restated inside the layer at `<=600px` and `<=400px`; pinned by a guard test |
| `scrollable-region-focusable` (axe, serious) | second run: `.beyu-topology-wrap` / `.beyu-hive-diagram-wrap` became horizontal scroll containers below 767 px without a keyboard entry point | both wrappers now carry `tabIndex={0}`, `role="group"`, a scroll hint and a visible `:focus-visible` ring; pinned by a guard test |

Runs after each fix: `51767370788` → 65 passed / 9 failed; next run → 73 passed / 1 failed
(the axe `scrollable-region-focusable` finding above); the confirmation run follows the
`scrollable-region-focusable` fix.

## ACCESSIBILITY RESULTS

- **VERIFIED (computed):** WCAG 2.1 contrast ratios for every text/background pair introduced — body ink `#34455f` 9.71:1 on white and 8.91:1 on ivory; muted `#4b5d7a` 6.68:1 / 6.12:1; eyebrow gold `#8a6a12` 5.06:1 / 4.64:1; white on navy `#0b1f4d` 15.94:1; gold on deep navy 9.65:1; navy on gold 7.64:1; green `#536D46` 5.29:1 on ivory. All ≥ 4.5:1 for normal text.
- **IMPLEMENTED:** focus-visible rings (2 px gold, ≥ 3:1 on both ivory and navy), 44 px minimum targets for the mobile nav summary, its links and every primary CTA, decorative SVGs `aria-hidden` with meaningful `role="img"` + `aria-label` only where the artwork carries information, `prefers-reduced-motion` honoured by the existing canonical block (all new transitions are colour/lift ≤ 200 ms).
- **EXECUTED IN CI (this is the authoritative evidence):** the repository's own Playwright
  + axe-core gate (`tests/browser/homepage-accessibility.spec.ts`) runs inside the
  “Root BEYU OS — PostgreSQL security gate” job. First run on this branch (actions run
  `51767370788`): **65 passed, 9 failed**. All eight axe sweeps themselves passed — the
  failures were one control-boundary assertion (repeated per host) and one header
  containment assertion. Both are defects this change introduced and both are now fixed
  and pinned by guard tests (see “CI-defects found and fixed” below).
- **BLOCKED locally:** Chromium cannot start in this sandbox, so the same spec cannot be
  re-run here; the confirmation run is the CI job triggered by the fix commit.
- **REQUIRES HUMAN REVIEW:** run `npm run test:browser` (Playwright) before merge — it is the authoritative a11y gate for this change.

## RESPONSIVE SCREENSHOTS

- **BLOCKED:** no browser, no image capture of full pages.
- **Substitute evidence:** artwork renders at 1100 px in `docs/public-experience/evidence/`, plus source-level responsive assertions in `tests/homepage/institutional-premium.test.ts` (breakpoint ladder 1180/960/767/600/480/359, full globe hidden / compact globe shown below 767 px, single-column collapse of the footer and chain).
- **REQUIRES HUMAN REVIEW:** capture 1920, 1440, 1366, 768, 390, 360 px on the preview deployment and confirm no horizontal overflow, no overlap, readable type and working diagrams.

## PERFORMANCE OBSERVATIONS

- No new network request, font, image or third-party dependency: all new artwork is inline SVG; the two brand images that already shipped are unchanged (still preloaded by `next/image` priority).
- `GET /` server render measured at 246 372 bytes on the dev server with 43 inline SVGs; the previous homepage shipped comparable inline SVG volume, so payload is of the same order (**NOT a production measurement** — dev-mode HTML includes HMR scaffolding).
- Diagrams now scroll horizontally inside their own container below 767 px instead of being scaled to ~5 px type; this keeps them off the main scroll axis.
- CSS grew by ~1.4 k lines of scoped rules but uses no new gradients/filters on large surfaces; animations remain colour + 1 px lift.
- `REQUIRES HUMAN REVIEW`: Lighthouse/CWV comparison on the preview deployment.

## SECURITY REVIEW

- **VERIFIED:** no change to authentication, authorization, RBAC/ABAC, tenant isolation, database schema, migrations, API contracts, canonical hostname, DNS, Vercel configuration, environment variables, secrets, or institutional authority boundaries (file list contains none of those paths; no `process.env` additions).
- **VERIFIED:** no external asset, script, font or iframe added — no new third-party origin, so the existing CSP surface is unchanged.
- **VERIFIED:** every new CSS selector is prefixed with `.beyu-home-shell`, so nothing can reach a governed workspace shell.
- **VERIFIED:** no user-controlled value is interpolated into markup by the new components; all new strings are literals or existing registry values.

## KNOWN LIMITATIONS

1. Branch name differs from the directive (see DEVELOPMENT BRANCH).
2. No browser-rendered evidence: Playwright, axe-core and screenshots are unpinned to CI.
3. Production build could not complete in the sandbox (OOM during Next.js' TypeScript phase).
4. Full integration suite requires PostgreSQL and was not run.
5. The compact hero globe is a distinct composition (not a scaled copy of the full globe) — verify the 767 px hand-over visually.
6. Artwork is hand-authored vector geometry, not cartography; the continent is a stylised silhouette that must remain legible, not survey-accurate.

## BLOCKERS

- **No browser in the sandbox.** `@sparticuz/chromium` / `playwright-core` abort with
  `libnspr4.so: cannot open shared object file`; installing system libraries needs root.
  Playwright suites and axe-core were therefore never executed; no screenshot was claimed.
- **`next build` OOM.** The machine has ~3.9 GB RAM and no swap. `next build` compiles
  successfully (`✓ Compiled successfully`) and then dies in *Running TypeScript* with
  `FATAL ERROR: Ineffective mark-compacts near heap limit` at 2 GB, 2.8 GB and 7 GB heaps.
  `node scripts/verify.mjs` reports `PASS typecheck` / `PASS lint` /
  `PASS BEYU-SCG governance checks` and `FAIL build (exit 1)` for exactly this reason.
  A standalone `tsc --noEmit` with a 3 GB heap passes, so this is a resource limit, not a
  type error. CI has more memory and is expected to pass.
- **No PostgreSQL.** 742 database-backed tests fail at
  `src/db/index.ts:13 throw new Error("DATABASE_URL is required")`. This is environmental
  and unrelated to the change set (no database file was modified).
- **Same two failures exist on `main`.** After the sync, the only two failing files in the
  public/frontend/health/sector-domain scope are `tests/frontend/admin-frontend-preview.test.ts`
  (needs `DATABASE_URL`) and `tests/sector-domains/health-entry-point-contract.test.ts`
  block G (needs `BEYU_TEST_BASE_URL` pointing at a running production server). Both were
  run in a clean worktree of pristine `origin/main` and failed identically (6 failed /
  50 passed / 13 skipped), so the merge introduced no regression.

## PULL REQUEST URL

https://github.com/yumvalila-bot/BEYU-OS-1.0/pull/160

Opened as a human-review PR against `main`; auto-merge is **not** enabled, nothing was
merged, nothing was deployed, and `main` was never pushed to.

## HUMAN REVIEW REQUIREMENTS

1. Run `npm run test:browser` (Playwright + axe-core) on a machine with browsers; attach the
   WCAG report and the 1920/1440/1366/768/390/360 px captures. This is the only gate this
   change has not been able to execute.
2. Run `npm run build` in CI or locally (≥ 8 GB heap available) and confirm the production
   build passes.
3. Visually review the 767 px hand-over between the full and compact hero globe, the new
   headquarters illustration, and the three redrawn governance schematics against the
   reference appearance `BEYU HOME PAGE appeareance.png`.
4. Confirm the branch-name deviation is acceptable, or rename the branch at merge time.
5. Confirm the footer grouping (Institution / Ecosystem / Governance & Trust / Access /
   Legal) matches the institution's public-information expectations, and that the official
   contact details are current.
6. Approve merge manually — no auto-merge, no deploy, no push to `main` has been performed.
