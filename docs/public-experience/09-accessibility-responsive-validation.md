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

| Area | Instrument | Ran in | Result |
| --- | --- | --- | --- |
| Reduced motion honoured | source assertion on the X10 CSS layer | this sandbox | pass |
| Focus visibility | source assertion on the global `:focus-visible` rule | this sandbox | pass |
| Touch target minimum | source assertion on `min-height: 44px` in the X10 layer | this sandbox | pass |
| Labelled footer landmarks | source assertion: three `<nav aria-labelledby>` | this sandbox | pass |
| Globe accessible name | source assertion: exactly one `role="img"` + `aria-label`, decoration `aria-hidden` | this sandbox | pass |
| Mobile drawer without JavaScript | source assertion: `<details class="beyu-mobile-nav">` + 44px summary | this sandbox | pass |
| Responsive ladder declared | source assertion: five breakpoints + `overflow-x: clip` | this sandbox | pass |
| Contrast of sector pills on the navy bar | CSS value assertion (`rgba(238,244,252,0.4)` → ≥3:1) | this sandbox | pass (value measured at baseline) |
| **axe-core WCAG 2.2 A/AA scan** | `tests/browser/homepage-accessibility.spec.ts` | **GitHub Actions, Chromium 1.63** | **7/7 pass** |
| **Rendered overflow + geometry at nine viewports** | `scripts/evidence/capture-screenshots.mjs` | **GitHub Actions, Chromium 1.63** | **90/90 captures clean** |
| **Hydration of the shipped bundle** | `scripts/evidence/diagnose-hydration.mjs` | **GitHub Actions, Chromium 1.63** | **hydrates: `data-beyu-theme`, `html.dark`, no page error** |

Evidence files, all committed under
[`evidence/x10think-redesign/`](evidence/x10think-redesign/):
`screenshot-matrix.md` (ninety captures with geometry),
`axe-and-layout.txt` (the Playwright log),
`confidentiality-rendered.txt` (the rendered confidentiality suite),
`hydration-diagnostics.txt` (the client-runtime probe),
`after/` and `before/` (the curated JPEGs), `before-matrix.md`.

## How the browser was obtained, after it could not be run here

The delivery sandbox cannot run Chromium: `npx playwright install chromium` fails
with `ECONNRESET` connecting to `cdn.playwright.dev` (outside its egress
allowlist), `@sparticuz/chromium` requires `libnss3`/`libnspr4` which are absent,
`apt-get` is unavailable, and `@zshot/cli` traps at CEF zygote launch (exit 133).

The resolution is `.github/workflows/public-experience-evidence.yml`: the same
repository, a real Chromium on a hosted runner, `next build` + `next start` on
loopback, the canonical host names mapped to `127.0.0.1` with Chromium
host-resolver rules, and the output committed back into the branch so it is
readable wherever the review happens. The job deploys nothing, needs no secret
and touches no real domain.

## What the browser found

Running it was not a formality. Six defects were invisible to every
static assertion and to the sandbox, and two of them were regressions this
delivery had introduced:

| # | Found | Severity | Fixed by |
| --- | --- | --- | --- |
| 1 | `.beyu-x10-sector-index` measured **3.85:1** (12px/700, translucent gold on white) — a real WCAG 2.2 AA failure on `/` and `/sectors` | serious | solid `#7a5c10` → **6.2:1** on white, 5.7:1 on ivory |
| 2 | `.beyu-ds-value-ordinal` measured **1.58:1** (0.22 navy at 20px/700) | serious | 0.62 navy → **4.67:1** on white, 4.29:1 on ivory |
| 3 | The announcement strip was three **skeleton placeholders** on first paint, because it was client-only | high (premium impression, and every crawler sees it) | server-read feed through the same governed predicates; honest empty state; skeletons only while a configured database is being read |
| 4 | At **320px** the utility row ran past the viewport and "Tanzania" lost its last letter; the sector switcher clipped its first pill | medium | country and second language stand down below 560/420px; the switcher stops centring when it overflows |
| 5 | The brand lockup rendered as `BEYUBRIDGING CARE. BUILDING TRUST.` on the information pages | medium | the lockup is a column on every public surface |
| 6 | Evidence captured from `next dev` was **never hydrated** — Turbopack's HMR websocket cannot complete a handshake through the host mapping, and development hydration waits on it | high (the evidence showed a page that does not ship) | evidence is now captured against `next build` + `next start` |

None of these would have been found by the source-level assertions that were the
only instrument available in the sandbox — which is the argument for the workflow
existing at all.

## Responsive and geometry facts now measured, not asserted

- **Ninety captures**: five surfaces × two colour schemes × nine viewports
  (320×720, 390×844, 414×896, 768×1024, 1024×768, 1180×820, 1366×768, 1440×900,
  1920×1080).
- **Horizontal overflow: 0px at every viewport**, and no visible text or control
  is clipped at any width (the capture measures painted right edges, because
  `overflow-x: clip` hides overflow from `scrollWidth`).
- **The globe stays square** at every width — 296×296 at 320px, 420×420 at 768,
  560×560 from 1366 up — so it is never distorted.
- **Madagascar is painted** in all ninety captures, as a separate landmass off
  the south-east coast, never merged into the mainland silhouette.
- **The logo stays inside the viewport** at every width.
- **axe-core: 7/7** — five approved hosts × two emulated colour schemes × mobile
  and desktop, all nine public information pages, plus the CTA-contrast and
  containment probe.

## Honest statement of the accessibility position

- **axe-core WCAG 2.2 A/AA returns zero violations** on every approved public
  surface, in both emulated colour schemes, at mobile and desktop widths.
- Reduced motion, focus visibility, touch sizing, labels, landmarks and semantics
  are implemented and asserted.
- Contrast for the sector pills and the two ordinals is now measured in a browser,
  not derived from CSS values.
- The public surfaces are deliberately **single-palette**: they render the same
  institutional navy, ivory and gold in light and dark OS schemes. The dark theme
  (`html.dark`) still applies to the shells' base surface, which is why the
  hydration marker is asserted before the colour-scheme assertions run.
- **Residual, not excludable here**: WCAG conformance is a human judgement. axe
  catches a large class of machine-detectable failures, not all of them; a manual
  review with a screen reader remains the owner's step, recorded in
  `13-human-approval-register.md`.
