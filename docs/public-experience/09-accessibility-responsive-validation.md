# 09 — Accessibility and responsive validation

Target: **WCAG 2.2 AA**.

## What was validated, and how

| Area | Instrument | Runs without a browser | Result |
| --- | --- | --- | --- |
| Reduced motion honoured | source assertion on the X10 CSS layer | yes | pass |
| Focus visibility | source assertion on the global `:focus-visible` rule | yes | pass |
| Touch target minimum | source assertion on `min-height: 44px` in the X10 layer | yes | pass |
| Labelled footer landmarks | source assertion: three `<nav aria-labelledby>` | yes | pass |
| Globe accessible name | source assertion: exactly one `role="img"` + `aria-label`, decoration `aria-hidden` | yes | pass |
| Mobile drawer without JavaScript | source assertion: `<details class="beyu-mobile-nav">` + 44px summary | yes | pass |
| Responsive ladder declared | source assertion: five breakpoints + `overflow-x: clip` | yes | pass |
| Contrast of sector pills on the navy bar | CSS value assertion (`rgba(238,244,252,0.4)` → ≥3:1) | partially | pass (value measured at baseline) |
| **axe-core WCAG 2.2 A/AA scan** | `tests/browser/homepage-accessibility.spec.ts` | **no — needs Chromium** | **NOT RUN** |
| **Rendered overflow at nine viewports** | same Playwright spec | **no** | **NOT RUN** |

## The blocker, precisely

The brief asks for the nine viewports 320×720 through 1920×1080, validated for
horizontal overflow, logo clipping, globe distortion and Madagascar visibility,
with before/after screenshots.

**None of that can be produced in this environment**, for a specific and
reproducible reason:

1. `npx playwright install chromium` fails with `ECONNRESET` connecting to
   `cdn.playwright.dev`. The sandbox's egress allowlist covers `github.com`,
   `codeload.github.com`, `api.github.com`, `registry.npmjs.org`, `pypi.org` and
   `files.pythonhosted.org` — not the Playwright CDN.
2. `@sparticuz/chromium` installs from npm but cannot run: it requires `libnss3`
   and `libnspr4`, which are absent. `apt-get` is unavailable (no root), and the
   repository's LFS-tracked `libnss*` entries are pointers, not libraries.
3. `@zshot/cli` with `@zshot/cef-linux-x64` loads and prints `--help`, then traps
   (`Trace/breakpoint trap`, exit 133) immediately after CEF's zygote launch, on
   both `file://` and `http://127.0.0.1` URLs. No PNG is produced and no
   `chrome.log` is written.

The existing repository test `tests/responsive-viewports.test.ts` documents the
same limitation independently.

Per the brief, the response is to **document the blocker instead of substituting a
conceptual image** — see `evidence/x10think-redesign/screenshot-manifest.md`.

## What *was* validated in place of a browser

1. **The hero globe was rasterised from its own served markup.** The `<svg>` that
   the running site emits was extracted verbatim, given an XML namespace, and
   rendered at 900×900 with `@resvg/resvg-js`. The result
   (`evidence/x10think-redesign/hero-globe-component-render-900.png`) shows the
   Africa-centred sphere, Madagascar as a separate landmass, the Dar es Salaam
   marker on the Tanzanian coast, the graticule, the orbit ring and the gold rim.
   This is a real render of the production component, not a drawing of it.
2. **Rendered markup was captured for every approved route and host**
   (`capture-report.md`): status, robots directive, hero-globe node count and
   sector-image references, so the composition is evidenced even without pixels.
3. **Responsive behaviour is asserted at the CSS level**: the breakpoints exist,
   the compact chrome rules are pinned by
   `tests/homepage/institutional-premium.test.ts` (including the 320px Sign In
   containment rule), and `overflow-x: clip` is asserted on the shell.
4. **The Playwright spec was updated to the new contract** (five sector-bar
   entries, nine approved subpages, 320–1920 widths) so it is ready to run the
   moment a browser is available — it is not deleted, and it is not skipped
   silently: it skips with a written reason when `BEYU_TEST_CANONICAL_DOMAIN` is
   unset.

## Honest statement of the accessibility position

* Reduced motion, focus visibility, touch sizing, labels, landmarks and semantics
  are **implemented and asserted**.
* Contrast ratios are **asserted at the value level** for the controls whose
  colours are fixed, and were measured for the sector pills.
* **No axe-core scan and no rendered-viewport assertion has been executed** for
  the new pages. Any claim that this redesign "passes WCAG 2.2 AA" would be
  unsupported until that runs.

This is the principal condition on the delivery verdict.
