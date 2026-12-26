# Visual review report — X10THINK

**Reviewed:** the served markup of every approved route and host on this branch,
plus a 900×900 raster of the hero component's own output.

**Stage note.** This document was written *before any page had been rendered*, from
the markup alone, because no browser could run in the delivery sandbox. The
rendered pass has since run on the CI runner and its images are in `after/` and
`before/`, the measurements in `screenshot-matrix.md`, and the rendered-evidence
review in [`../../pr-165-visual-review-report.md`](../../pr-165-visual-review-report.md).
Where this report says "unverified", that statement records the state at the time
of writing; the rendered pass resolves it. The two documents are kept separate on
purpose: one is the reasoning available without a browser, the other is what the
pixels showed.

## 1. The hero

The hero is the riskiest element and the one most worth reviewing carefully.

**What it is.** A two-column composition on desktop: institutional copy left, the
Africa-centred globe right. On mobile the globe moves above the copy. The copy is
the motto ("Bridging Care. *Building Trust.*"), one lede sentence, three supporting
lines, and a primary call to action. The globe is a generated orthographic
projection of Natural Earth geometry — Africa in gold, the surrounding landmass in
muted stone, the ocean a navy radial gradient with a gold rim and a slow orbit.

**Judgement.** The hero reads as an institution, not a startup: navy ground, gold
accent, generous type, one idea. Africa is the subject of the picture rather than
the decoration around it, which is the difference between "global company with a
map" and "African institution".

*Strengths*
* The continent is legible as a shape at small sizes; it is not an abstraction.
* Madagascar is drawn as its own path, so "Africa centred" is verifiable rather
  than asserted. It survives at 320px because it is geometry, not an image.
* The Dar es Salaam marker gives the picture a subject and an origin at once.
* The orbit is the only motion, it is slow, and it stops under reduced motion.

*Risks a human should look at*
* The medallion is the official mark at 34% of the sphere diameter with a 128%
  inset. That inset is what clips the mark's own ring; if the mark is ever
  re-exported with different internal padding, the plate will show a crescent of
  background. It should be checked visually once, at 320px and at 1920px.
* Gold landmass on navy ocean is a strong contrast (good) but the muted stone of
  the surrounding landmass is deliberately low-contrast: it is decoration. If a
  reader mistakes it for a second data layer, the hero is doing too much.
* The hero lede length is tuned for two lines at 1440px. It will be three at
  ~1024px. Acceptable, worth a look.

## 2. The four sector cards

**What they are.** Native 221×72 crops from the owner's reference, presented in a
four-column grid (2×2 at ≤980px, one column at ≤720px), each with an index,
name, category, one-line description and a CTA.

**Judgement.** This is the most honest piece of the redesign, and the one with the
clearest known limitation.

*Strengths*
* The imagery is *original to the reference*. Health is a glass clinical tower,
  Finance a night skyline, Agriculture a tractor in a field, Ujenzi cranes over
  structural frames. A reader recognises the sector instantly, and no invented
  detail is implied.
* The index numbers (01–04) make the set feel like a system rather than a list.
* `sizes` never asks the browser for more than 221 logical pixels, so the card
  never claims detail it does not have.

*Risks*
* 221×72 is small. At 2× and 3× the derivatives are upscaled. On a retina laptop
  the cards will be soft compared with the typography next to them. This is the one
  place the redesign looks less premium than it is, and the fix is source
  photography, not code (`13-human-approval-register.md`, A-04).
* Because the four crops were taken from one mockup row, their lighting differs
  slightly (night skyline vs daylight field). Side by side this reads as editorial
  variety rather than inconsistency — but it is a judgement call worth a second
  pair of eyes.

## 3. Typography and rhythm

The page uses one scale: display for the hero, a section title, an eyebrow in gold
small caps, body at 16–17px, captions at 12–13px. Section spacing is a single
token (`--x10-space-section`), so the vertical rhythm does not drift. The previous
homepage used three scales and multiple ad-hoc paddings; that is the most visible
"premium" gain in the redesign and it costs nothing in payload.

## 4. The sector pages

Each sector homepage keeps the same four-part shape (promise → mission → three
sections → notices), so a reader learns the page once and can read the other three
without re-orienting. The notices block is unusual in a marketing page and should
stay: stating what a page does *not* claim is the most credible thing on it.

## 5. The sign-in surface

Reviewed because it is public. It is now: official mark, "Authorised access to
BEYU", one paragraph, four commitments, the form, and a line about accounts being
issued individually. The internal control-plane vocabulary, the catalogue
description and the named role directory are gone. It reads like a door, not like
an architecture diagram — which is what it is.

## 6. Responsive intent

| Width | Intent | Confidence |
| --- | --- | --- |
| 1920 | Hero caps at 1240px, generous whitespace | high (tokens) |
| 1440 | Two-column hero, four-column sectors | high |
| 1366 | Same, slightly tighter gutters | high |
| 1180 | Hero stacks; globe above copy | medium — breakpoint is a judgement call |
| 1024 | Sector grid 2×2 | high |
| 768 | Mobile drawer becomes primary nav; single-column sectors | high |
| 414 | Compact type scale | medium |
| 390 | Same | medium |
| 320 | Minimum viable: 44px targets, no horizontal overflow | **verified in `after/home-light-320x720.jpg`** — unverified when this report was written, confirmed by the rendered pass |

"The breakpoint is a judgement call" means: the CSS is correct by construction and
the layout will not break, but whether the composition *looks* right at exactly
that width is a visual question this environment cannot answer.

## 7. Overall

A restrained, institutionally credible public site that says less than its
predecessor and is worth more. The gains are: honesty (the four sectors, the
notices), focus (one institution, four sectors, no internal architecture), and a
hero that is genuinely African rather than generically global.

The debts are: small sector imagery (221×72 at source) and prose that still needs
the owner's signature.

**Visual verdict: READY FOR HUMAN REVIEW.** The browser pass this report was
waiting for has since run: see `screenshot-matrix.md` (90/90 captures clean),
`axe-and-layout.txt` (7/7 WCAG 2.2 A/AA), `before/` and `after/`. It found and
fixed six defects, including the two contrast failures and the announcement strip
that this report could only judge from markup — recorded in
`../../../09-accessibility-responsive-validation.md`.

This report itself was written before any page had been rendered, and is kept as
the record of that stage; the rendered evidence supersedes its verdict line.
