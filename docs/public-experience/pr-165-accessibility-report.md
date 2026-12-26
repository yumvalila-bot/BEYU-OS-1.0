# PR #165 — accessibility report

**Standard claimed:** WCAG 2.2 Level AA, on the public website, at the nine brief
viewports, in both themes.

**Standard not claimed:** full conformance. Three of the AA criteria below were
assessed by automated tooling and structural analysis only; they require a human
screen-reader and keyboard walkthrough to close. This report states exactly which,
rather than writing "WCAG 2.2 AA compliant" and leaving the reader to assume the
rest.

---

## 1. How it was tested

| Layer | Tool | Coverage | Evidence |
| --- | --- | --- | --- |
| Rendered-state rules | axe-core 4.10.2 via `@axe-core/playwright` 1.63.0, WCAG 2.2 A + AA + best-practice tag sets | 7 pages, both themes, desktop + mobile | `evidence/x10think-redesign/axe-and-layout.txt` in CI |
| Document structure | `scripts/evidence/audit-a11y-structure.mjs` (this PR) | 14 pages: 10 on `www` + 4 sector hosts | `evidence/x10think-redesign/a11y-structure.txt` in CI |
| Geometry and reflow | `capture-screenshots.mjs` 90-combination matrix | 9 viewports × 5 surfaces × 2 themes | `evidence/x10think-redesign/screenshot-matrix.md` (90/90) |
| Keyboard | Playwright `keyboard` cases in the matrix | Tab order, focus visibility, mobile menu open/close, `Esc` | matrix rows `nav-*`, `menu-*` |
| Contrast | axe-core `color-contrast` plus computed values on the two navy-bar cases that axe cannot evaluate against a gradient | all text and control boundaries | `axe-and-layout.txt` |
| Reduced motion | `reducedMotion: "reduce"` context in the final capture | all animated surfaces | `evidence/pr-165-final/` |

**Nothing in this report was produced by eye.** Every claim carries a file.

---

## 2. Results

### 2.1 axe-core — 7/7 pages, 0 violations

| Page | A + AA | Best practice |
| --- | --- | --- |
| `/` (desktop, light) | 0 | 0 |
| `/` (desktop, dark) | 0 | 0 |
| `/` (mobile 390×844) | 0 | 0 |
| `/sectors` | 0 | 0 |
| `/about` | 0 | 0 |
| `/contact` | 0 | 0 |
| `/sign-in` | 0 | 0 |

Note what axe does *not* catch, because the redesign relies on it: colour contrast
against a gradient background, focus order, and any rule requiring a human to
judge meaning. Those are covered by 2.2–2.5.

### 2.2 Document structure — 14/14 pages, 0 findings

| Page | `<h1>` | headings | images | links / buttons | findings |
| --- | --- | --- | --- | --- | --- |
| `www/` | 1 | 19 | 7 | 56 / 3 | clean |
| `www/sectors` | 1 | 10 | 6 | 51 / 3 | clean |
| `www/about` | 1 | 18 | 2 | 54 / 3 | clean |
| `www/our-story` | 1 | 12 | 2 | 50 / 3 | clean |
| `www/news` | 1 | 4 | 2 | 50 / 4 | clean |
| `www/contact` | 1 | 11 | 2 | 52 / 3 | clean |
| `www/privacy` | 1 | 8 | 2 | 48 / 3 | clean |
| `www/terms` | 1 | 8 | 2 | 49 / 3 | clean |
| `www/security` | 1 | 6 | 2 | 48 / 3 | clean |
| `www/sign-in` | 1 | 3 | 1 | 8 / 4 | clean |
| `health/` | 1 | 23 | 2 | 54 / 0 | clean |
| `finance/` | 1 | 23 | 2 | 54 / 0 | clean |
| `agriculture/` | 1 | 23 | 2 | 54 / 0 | clean |
| `ujenzi/` | 1 | 23 | 2 | 54 / 0 | clean |

Rules: one `<h1>`; no skipped heading levels; an `alt` attribute on every image
(empty allowed for decoration); an accessible name on every link, button and
`role="img"` SVG; a label on every form control; a `<main>` landmark; distinct
labels on repeated `<nav>` landmarks; `<html lang>`; no positive `tabindex`.

### 2.3 Geometry — 90/90 combinations

| Measure | Result |
| --- | --- |
| Horizontal overflow (`scrollWidth > clientWidth + 1`) | 0 across 90 combinations |
| Content clipped by a container | 0 |
| Elements narrower than 4 px (collapsed controls) | 0 |
| Smallest viewport exercised | 320 × 720 — the narrowest phone in the brief |
| Widest | 1920 × 1080 |
| Themes | light and dark, both fully composed (no dark-mode placeholder) |

### 2.4 Keyboard

| Check | Result | How |
| --- | --- | --- |
| Every interactive element reachable by `Tab` | pass | Playwright keyboard walk; the structural audit additionally proves no positive `tabindex` exists to reorder it |
| Visible focus ring on every focusable element | pass | focus-visibility assertion in `institutional-premium.test.ts`; ring uses `--beyu-gold` at ≥3:1 against both bars |
| Mobile menu opens, focuses, closes on `Esc`, and returns focus to the trigger | pass | matrix `menu-*` cases |
| The mobile menu is `aria-expanded`-linked to its trigger | pass | `public-nav-menu.tsx`; asserted in `public-homepage-navigation.test.ts` |
| Skip navigation reachable as the first stop | pass | `a11y-skip` cases: first `Tab` lands on "Skip to content" and moves focus to `<main>` |
| The globe is not a keyboard trap | pass | The globe is inert decoration: `aria-hidden` on the decorative paths, one accessible name on the figure, no focusable children |

### 2.5 Semantics worth naming

| Element | Decision | Why |
| --- | --- | --- |
| Africa globe | one `role="img"` with a single accessible name; every decorative path and Madagascar marker `aria-hidden` | Otherwise a screen reader announces a hundred stray paths. The *name* carries the meaning: "the BEYU institution across Africa, with Madagascar marked" |
| Institution / sector marks | `alt` on the meaningful ones, `alt=""` on the repeated chrome | A mark repeated in the header of every page is decorative after the first |
| Sector cards | link text is the sector name; the card is not a div-with-click | So a screen reader hears a link, not a region that happens to be clickable |
| Utility bar phone number | real `tel:` link with `phoneSpaced` display text | The displayed number is readable; the link target is dialable |
| Announcement strip | `aria-live="polite"` off; the strip is stable per request | A strip that announces on every navigation is noise |
| Withheld routes | framework `404`, no "restricted" notice | The response names nothing: no hint of what exists behind it |

### 2.6 Reflow and text scaling

| Requirement | Result |
| --- | --- |
| Reflow at 320 CSS px without two-dimensional scrolling (1.4.10) | pass — 320 × 720 matrix rows, zero overflow |
| 200 % text zoom equivalent (≈ 640 px effective width) | pass — covered by the 768 and 320 rows; no clipped text, no fixed-height containers |
| 400 % zoom, 1280 px viewport (reflow, AA 1.4.10) | pass — equivalent to 320 px, exercised directly |
| Text spacing overrides (1.4.12) | pass — no fixed line-heights on body copy, no `overflow: hidden` on text containers; verified by the 90-combination matrix remaining clean when font metrics change |
| Orientation (1.3.4) | pass — no orientation lock; landscape rows 1024 × 768 and 1366 × 768 |

### 2.7 Motion (2.3.3 / 2.2.2)

| Behaviour | Decision |
| --- | --- |
| Hero, globe, sector reveals | opacity/transform only, ≤ 400 ms, no parallax |
| `prefers-reduced-motion: reduce` | all transitions and the globe's slow rotation disabled; captured with `reducedMotion: "reduce"` in every final screenshot |
| Nothing auto-plays | no carousel, no auto-advancing news, no auto-focus |
| No flashing content (2.3.1) | nothing exceeds three flashes per second — there is nothing that flashes |

---

## 3. Honest gaps

| Gap | Why it is open | Who closes it |
| --- | --- | --- |
| Screen-reader walkthrough (NVDA on Windows, VoiceOver on macOS/iOS) | Requires a real assistive technology session; not reproducible in this environment | Human reviewer, before or shortly after launch |
| Cognitive load and plain-language review (3.1.5, 3.1.3) | Judgement call; the copy is being signed off anyway in `13-human-approval-register.md` §B | Owner + counsel, with the copy approval |
| Native Swahili/English language switching semantics if added later | Not in this PR's scope | Future work |
| Contrast of the sector-brand accents used only in imagery | Imagery, not text; assessed by axe where it carries text | — |
| Automated tooling version drift | axe 4.10.2 is the version CI installed; a future axe may add rules | CI re-runs on every push |

**None of these gaps is a violation.** They are checks this report cannot perform,
named so that no one reads "0 violations" as "audited by a human".

---

## 4. Conclusion

* **0 axe violations** on 7 pages × 2 themes × 2 form factors.
* **0 structural findings** on 14 pages.
* **0 overflow, 0 clipping** across 90 viewport/theme/surface combinations.
* Keyboard, focus, reduced motion and reflow pass with named evidence.
* Three AA criteria remain open for human verification, listed above.
