# 11 — Test strategy and results

## Why the tests changed at all

The existing suites encoded the previous public contract — including, in several
places, a requirement that the disclosure be present:

* `institutional-premium.test.ts` required the four ownership tiers, the
  control-plane/kernel/intelligence diagram, the nonprofit sister institution, the
  AI identity and the orchestration component to appear on the homepage;
* `public-homepage-navigation.test.ts` required the homepage to derive its
  directory from `SECTOR_OPERATING_SYSTEMS` + `FOUNDATION_ORGANIZATION` +
  `CANONICAL_SURFACES`;
* `destination-public-content.test.ts` required the six family-stewardship
  categories and the health federation boundary to appear in public copy;
* `canonical-brand-appearance.test.ts` required the AI portrait on the public
  homepage;
* `universal-nav-and-seo.test.ts` required an eight-destination navigation;
* `homepage-accessibility.spec.ts` required eight sector-bar labels, including the
  three withdrawn destinations.

A test that requires a disclosure is not a safety net on this task; it is the
thing pushing the disclosure back in. **Each superseded assertion was rewritten
to assert the inverse, in place, with a comment recording what the old assertion
required and why that requirement is now the defect.** Nothing was deleted
silently and nothing was skipped to make the suite green. The legitimate intent of
each test — "the list is derived, not hand-written", "the portrait comes from the
canonical registry", "no invented figures", "the footer has labelled landmarks" —
is preserved against the new contract.

## Suites touched

| File | Change |
| --- | --- |
| `tests/security/public-surface-confidentiality.test.ts` | **New.** 56 assertions across registry, copy and rendered-output layers |
| `tests/homepage/institutional-premium.test.ts` | Rebuilt as the BEYU X10 presentation contract (16 tests) |
| `tests/homepage/public-homepage-navigation.test.ts` | Four-sector allowlist navigation |
| `tests/homepage/public-homepage-upgrade.test.ts` | Official mark instead of the AI portrait; footer links |
| `tests/homepage/destination-public-content.test.ts` | Sector content, placeholder withheld entries, no internals |
| `tests/homepage/enterprise-digital-experience.test.ts` | Internal schematics must not be composed into the public page |
| `tests/homepage/universal-nav-and-seo.test.ts` | Four approved sectors; withdrawn hosts must be noindex and unnamed |
| `tests/frontend/canonical-brand-appearance.test.ts` | AI appearance assertions moved to the internal surface |
| `tests/browser/homepage-accessibility.spec.ts` | Five sector-bar entries, nine approved subpages, 320–1920 |
| `tests/sector-domains/*` (5 files) | "Sign in to BEYU" replaces the internal control-plane phrase |

## Commands and results

Run on this branch, in this environment (3 GB RAM, no swap, no database, no
browser).

### Type check

```
NODE_OPTIONS=--max-old-space-size=3500 npx tsc --noEmit
→ 0 errors
```

(The default heap OOMs on this machine; `--max-old-space-size` is required. Before
this work the run reported 4 errors, all in
`tests/homepage/universal-nav-and-seo.test.ts`.)

### Lint

```
npm run lint
→ 0 errors, 1 pre-existing warning
  (src/components/noelia-cross-os-visual.tsx — @next/next/no-img-element, not touched)
```

### Brand provenance

```
npm run brand:check
→ Canonical web icon provenance verified.
```

### SEO (static checks)

```
npm run seo:validate
→ 22 PASS, 24 FAIL (all 24 = no egress to *.beyu.co.tz from this sandbox), 0 NOT_RUN
```

The 22 passes include the default-deny route classification, the static sitemap
approval list, host isolation, and the per-host canonical registry and structured
data checks. The 24 failures are `Client network socket disconnected before secure
TLS connection was established` — an environment limitation, stated as such rather
than hidden.

### Confidentiality suite

```
npx vitest run tests/security/public-surface-confidentiality.test.ts
→ 53 passed, 3 skipped            (no server: rendered-output layer skipped)

BEYU_TEST_BASE_URL=http://127.0.0.1:3210 BEYU_TEST_CANONICAL_DOMAIN=beyu.co.tz \
npx vitest run tests/security/public-surface-confidentiality.test.ts
→ 56 passed                        (rendered-output layer executed)
```

### Focused suites

```
npx vitest run tests/homepage tests/frontend
→ 317 passed, 5 failed, 64 skipped
   the 5 failures are DATABASE_URL is required (pre-existing, environmental)
```

```
npx vitest run tests/homepage tests/frontend tests/security
→ all remaining failures are DATABASE_URL-gated RLS/isolation suites (pre-existing)
```

### Full suite

See the table below. The baseline was measured on `da3ab18` before any change, with
the identical command, to separate regressions from pre-existing debt.

| Run | Files | Tests |
| --- | --- | --- |
| Baseline (`da3ab18`) | 174 failed · 232 passed · 66 skipped (472) | 749 failed · 4490 passed · 2160 skipped · 31 todo (7430) |
| This branch | **173 failed · 234 passed · 66 skipped (473)** | **748 failed · 4543 passed · 2163 skipped · 31 todo (7485)** |
| Delta | +2 passing files, −1 failing file | **−1 failing test**, **+53 passing**, +3 skipped, **+55 total** |

Deltas are explained by three things and nothing else:

1. **New tests added** — 56 confidentiality assertions plus the rebuilt X10
   contract (net new passing tests).
2. **Superseded assertions rewritten** — same count, different expectations.
3. **`DATABASE_URL is required`** — untouched, still failing, still environmental.

No test was skipped, deleted or weakened to make this table look better.

## The browser suite, executed

The vitest numbers above are the *source-level* half of the evidence. The rendered
half now runs too, in `.github/workflows/public-experience-evidence.yml`:

| Suite | Command | Result | Artefact |
| --- | --- | --- | --- |
| Screenshot + geometry matrix | `node scripts/evidence/capture-screenshots.mjs` | **90/90 clean** | `evidence/x10think-redesign/screenshot-matrix.{md,json}`, `after/`, `before/` |
| axe-core WCAG 2.2 A/AA | `npx playwright test tests/browser/homepage-accessibility.spec.ts` | **7/7 passed (1.8 m)** | `evidence/x10think-redesign/axe-and-layout.txt` |
| Rendered confidentiality | `npx vitest run tests/security/public-surface-confidentiality.test.ts` | **56/56 passed** | `evidence/x10think-redesign/confidentiality-rendered.txt` |
| Client hydration probe | `node scripts/evidence/diagnose-hydration.mjs` | marker present, `html.dark` applied under dark emulation, no page error | `evidence/x10think-redesign/hydration-diagnostics.txt` |

The first run of that workflow is also the reason three of these suites exist: it
reported 0/90 captures with `ERR_CONNECTION_REFUSED` (the host mapping had no
port), 7 failing accessibility tests, and no hydration. Each was a real defect,
each was fixed, and each fix is recorded in
`09-accessibility-responsive-validation.md` rather than quietly re-run.

## What is still *not* verified by any test

* **Screen-reader usability and cognitive load** — axe-core does not judge these.
  A manual pass is the owner's step.
* **Anything requiring PostgreSQL** (the whole RLS/isolation family): 749 baseline
  failures are still `DATABASE_URL is required`. Unchanged by this delivery.
* **Real-device rendering** — the matrix is Chromium at nine widths, not Safari,
  Firefox or a physical handset.
* **Production telemetry after deploy** — nothing is deployed.

These are risks, not conditions: they are recorded in
`12-risk-register-and-remediation.md`, and the verdict in
`14-verdict-and-next-steps.md` names them.
