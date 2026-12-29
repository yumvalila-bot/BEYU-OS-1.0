# PR #165 — visual review report

**What this is.** A review of the rendered site, not of the markup. Every claim
below refers to a committed image or a generated measurement in
`docs/public-experience/evidence/`.

| Source | What it gives |
| --- | --- |
| `evidence/x10think-redesign/after/` (10 images) | This branch's head, light and dark, 1920 → 320, full page |
| `evidence/x10think-redesign/before/` (9 images) | The base commit `da3ab18`, same viewports, same browser |
| `evidence/x10think-redesign/screenshot-matrix.md` | 90 captures: 5 surfaces × 2 themes × 9 viewports, with measured overflow, clipping and globe geometry |
| `evidence/pr-165-final/` | The curated package: homepage at four widths, the globe at two sizes, the four sector images, the mobile menu, the confidentiality captures |
| `evidence/x10think-redesign/axe-and-layout.txt`, `a11y-structure.txt` | Accessibility measurements |

Capture is performed by Playwright Chromium on the CI runner, not in this
sandbox — the workflow commits the images back to the branch, stamped with the
commit and the UTC capture time. Where an image and the code disagree, the image
is right.

---

## 1. What changed, in one comparison

The before and after homepage screenshots are the whole argument.

| | Before (`da3ab18`) | After |
| --- | --- | --- |
| Published blocks on `/` | 19, including the four tiers of authority, the operational surface, the control-plane statement, the super-app catalogue, the six Family Office categories, the NOELIA portrait, six "Sector Operating Systems", the ownership and stewardship architecture, and the AI authority tiers | 7: hero, four sectors, institution, values, news, closing call to action, footer |
| Naming | "BEYU OS", "Health OS", "Finance OS", "Agriculture OS", "Ujenzi OS", "HIVE", "NOELIA" | "BEYU", "BEYU Health", "BEYU Finance", "BEYU Agriculture", "BEYU Ujenzi" |
| Navigation | Eight destinations plus internal surfaces | Four sectors, one institution, sign-in |
| Page height at 1440 | ≈ 5 000 px | ≈ 4 200 px, with 40 % fewer words |
| Design language | three type scales, ad-hoc paddings, rounded-card system | one scale, one section rhythm token, an editorial navy/gold page |

The after screenshot is shorter **and** says less, which is the point: it is not a
compressed version of the old page, it is a different publication decision.

---

## 2. The hero

**Composition.** Institutional copy left, the Africa-centred globe right; the globe
moves above the copy below 1180 px. Navy ground, gold accent, one idea.

**What works.**

* Africa is the subject of the picture, not decoration around a map. Madagascar is
  drawn as its own path and survives to 320 px because it is geometry, not an image.
* The official mark sits on a light plate at the centre of the sphere. Because the
  plate is a plain `<img>` of the pinned raster, the mark is byte-exact — no vector
  redraw, no recolouring.
* Type: the motto in serif display, "Building Trust." in gold italic. It reads like
  an institution, not a startup.
* The globe is the only motion besides the reveal transitions, it is slow, and it
  stops entirely under reduced motion.

**Finding V-01 — the medallion hid the point of origin. FIXED in this PR.**

The hero's accessible name reads *"The official BEYU mark sits at the centre of the
sphere over Africa, with Dar es Salaam, Tanzania marked as the institutional point
of origin."* The marker is drawn in the SVG at 39.28 °E, 6.79 °S. On a 19 °E 2 °N
projection that places it 0.376 of the sphere radius from the centre. The plate was
34 % of the sphere diameter — a radius of 0.34R — **so the plate covered the
marker**: the screen reader was told about a marker nobody could see, and the only
trace of it was a faint halo bleeding out from behind the plate edge.

Fixed by setting the plate to 28 % (`src/app/globals.css`, with the geometry
recorded in the rule's comment). The marker's dot and ring now clear the plate
edge — **verified in the regenerated capture**
(`evidence/pr-165-final/globe/globe-africa-madagascar-1440.jpg`), where the gold
ring and white dot sit on the Tanzanian coast beside the plate instead of under it.
The composition also reads better: more of the continent is visible, Madagascar
keeps its distance from the plate, and the mark no longer covers the subject it is
claiming. The mathematics is in the CSS comment, so the next person to change the
plate size can check the constraint instead of rediscovering it from a screenshot.

**Residual risk.** At 320 px the plate is ≈ 83 px; the mark's internal ring detail
is at the edge of legibility. Acceptable, worth one look on a real phone.

---

## 3. The four sector cards

**What they are.** Native 221 × 72 crops from the owner's reference, in a 4-up grid
(2×2 at ≤ 980 px, one column at ≤ 720 px), each with an index, name, category, one
line and a CTA.

**Judgement.** The most honest piece of the redesign: Health is a glass clinical
tower, Finance a night skyline, Agriculture a tractor in a field, Ujenzi cranes over
structural frames. A reader recognises each sector instantly and no invented
detail is implied.

**Finding V-02 — the imagery is soft next to the type. OPEN (owner action).**

221 × 72 at source, displayed at up to 292 px wide. On a desktop display the cards
are visibly softer than the typography beside them — the one place the page looks
less premium than it is. `sizes` correctly never requests more than 221 logical
pixels, so this is honest; it is still a debt. The fix is source photography at
≥ 880 × 290, not code (register §A, A-04).

---

## 4. The institution band and the values row

**Institution band.** Copy left, the headquarters artwork right. The copy is
approved public vocabulary and publishes no ownership structure.

**Finding V-03 — the caption reads as a photograph. OPEN (copy decision).**

The visible caption is "Institutional headquarters · Dar es Salaam, Tanzania". The
artwork is an SVG illustration — its accessible name says so ("Illustration of the
BEYU institutional headquarters campus in Dar es Salaam at sunrise") — but the
caption does not. A sighted reader can reasonably conclude the institution occupies
the building pictured. That is a claim the site cannot support, and the kind of
claim that is cheap to fix and expensive to explain.

Two acceptable resolutions, both for the owner: caption it as an illustration, or
replace it with a real photograph of a real location. Do not leave it as it is.

**Values row.** Five commitments in one row, each with a line glyph, a number and a
short paragraph. The consistency with the sector band (index numbers, one-line
promise) makes the page feel like a system. The glyphs are thin and decorative;
they carry no meaning the text does not already carry, which is why they are
`aria-hidden`.

---

## 5. The news band

A governed feed with an honest empty state ("No public announcements published yet
· Official BEYU news, institutional communications, and public appearances appear
here automatically once authorised and public") beside a "Join Our Journey" card.

**Judgement.** The empty state is the most credible element on the page: a public
site that admits it has nothing approved yet, instead of filling the space with
lorem. Keep it, and keep it visible — hiding the section until there is content
would be tidier and less honest.

**Finding V-04 — the promotional card outweighs the feed. LOW.** The call-to-action
card is the loudest element in an otherwise quiet band, and on first load it is the
only thing with colour. Acceptable, but if the owner wants the news band to read as
institutional record rather than marketing, the card should lose its filled gold
button.

---

## 6. The chrome

| Element | Decision | Verdict |
| --- | --- | --- |
| Utility bar | language, region, phone, email | Reads as a real institution. **At 320 px it is dense** — four items beside the mark in one row. No overflow (matrix), but it is the most compressed thing on the site. Recommend hiding the region label below 360 px |
| Primary navigation | mark, four links, search, Sign In | Correct hierarchy: the institution is the brand, the sectors are the work, Sign In is a minority action |
| Sector bar | `BEYU · Health · Finance · Agriculture · Ujenzi` | The single clearest statement of the new information architecture. Ujenzi is spelled out rather than translated — correct, it is the recognised Tanzanian term |
| Mobile drawer | full-height panel, `aria-expanded` trigger, closes on `Esc` | Works, and the matrix captures it open rather than assuming it |
| Footer | four labelled columns, contact block, motto | Institutional rather than decorative; "Investor contact" is the one label worth a second opinion (it may attract the wrong enquiries for a private institution) |

**Finding V-05 — "Investor contact" invites a question the institution may not want
to answer. LOW (copy).** Consider "Institutional enquiries". Owner decision, register
§B.

---

## 7. The sign-in — the one public surface the first pass left behind (now redesigned)

This is the most important finding in this report, and it was found by looking at a
screenshot rather than at the source.

`www.beyu.co.tz/sign-in` renders the previous generation of the page: a hero
headline "Bridging Care. Building Trust. **Transforming Healthcare for
Generations.**", a navy quote banner ("A legacy of trust. A future of better
health."), five pillars, a decorative hospital-campus band labelled "AI Powered
Insights · Cloud Native · Connected Ecosystem", and a heading that read
**"Authorised access to BEYU OS"**.

| # | Defect | Severity | Status |
| --- | --- | --- | --- |
| V-06 | Publishes the internal product name "BEYU OS" three times: the `<h1>`, the form's accessible name, and the card subtitle "Sign in to Health OS — governed by BEYU OS" | **high** — violates the owner's naming decision on an anonymous surface | **FIXED** — `publicDestinationName()` (leaf module, so the catalogue and the register share one definition); the sign-in heads "Authorised access to BEYU" / "… to BEYU Health", the form says "Sign in to BEYU Health", and the subtitle is "Sign in to BEYU Health"; locked by `tests/security/public-sign-in-naming.test.ts` and by the capture, which now scans the apex **and** a sector host |
| V-07 | Health-specific framing on an institution-wide door: "Transforming Healthcare for Generations", "a future of better health", and pillar copy that describes a hospital, not four sectors | **medium** — misstates what the institution does to anyone arriving at the sign-in | **IMPLEMENTED AS PROPOSED** — the headline is the institution's motto alone plus a line naming the door, the hospital framing is gone, and the five values are `PUBLIC_VALUES` verbatim. **Owner signature still required** (register C-17, C-20 — rows remain ☐ approve) |
| V-08 | Platform marketing vocabulary on the anonymous door: "AI Powered Insights", "Cloud Native", "Connected Ecosystem" | **medium** | **FIXED** — the capability strip is deleted, not reworded; the six labels appear nowhere in `src/`. The band that replaced it names the four approved public sectors from `PUBLIC_SECTORS` (register C-19) |
| V-09 | The page is stylistically from the previous system (rounded cards, gradient accents, campus illustration) while every other public page is editorial navy/gold | **medium** — the door does not match the institution behind it | **FIXED** — `login-surface.tsx` rebuilt on the redesign's system: the public page's fine gold/navy grid, square corners, the same navy/gold tokens, the `beyu-gold-ink` correction for small gold text. The drawn hospital campus, the hexagon field with clinical glyphs, the vital-sign trace and the laurel marks are removed, not hidden |

**Why it was not caught earlier.** The confidentiality suite scans the nine
approved routes and the six withheld ones; `/sign-in` is neither. It is a function,
not a page, so it sat outside the register — and the earlier visual review was
written from markup, where the heading string `Authorised access to {d.name}`
looks innocent until you know what `d.name` resolves to.

**What has changed as a result of the finding:**

1. `publicDestinationName(code)` in `src/lib/public-destination-names.ts` is the
   single source of the public name — a leaf module, because the register imports
   the internal catalogue and re-exporting from either would have been a cycle.
   `governed-sign-in.tsx` uses it for the heading and the form's accessible name;
   `destinationSignInSubtitle()` in the catalogue uses it for the card subtitle.
2. `tests/security/public-sign-in-naming.test.ts` locks the mapping, the heading,
   and the form's default — so the internal name cannot return through that door.
3. `scripts/evidence/capture-public-surface.mjs` now fetches `/sign-in`
   anonymously, scans it with the forbidden-term register, and applies the naming
   rule as a **failure condition**.
4. The remaining three defects are copy and design work, listed in the register so
   they cannot be quietly forgotten.

**Verdict on the sign-in: redesigned, measured, and waiting on one signature.**
V-06, V-08 and V-09 are closed. V-07 is implemented exactly as the register
proposes and the rendered page no longer describes a hospital — but the *words*
come from C-17/C-18/C-20, which are the owner's to approve, so this report does
not claim them as signed off.

### 7a. What the door says now

| Element | Before | After | Source |
| --- | --- | --- | --- |
| Eyebrow | "HEALTHCARE ● GOVERNANCE ● TRUST ● INNOVATION" | "BEYU HEALTH ● FINANCE ● AGRICULTURE ● UJENZI" at the apex; the host's own public name on a sector host | `PUBLIC_SECTORS`, `publicDestinationName()` |
| Headline | "Bridging Care. Building Trust. / Transforming Healthcare for Generations." | "Bridging Care. Building Trust." with the door named beneath it in gold | register C-17 |
| Quote banner | "A legacy of trust. A future of better health." | removed; replaced by the institution's one-line descriptor | register C-17 |
| Values | five pillars, two of them health-specific | the five approved values, verbatim | `PUBLIC_VALUES` (register C-20) |
| Band | drawn dusk hospital campus + "AI Powered Insights · Cloud Native · Connected Ecosystem" | "THE INSTITUTION": the four sectors and their published categories, the governed notices, the legal links, "Institutional enquiries" | `PUBLIC_SECTORS` (register C-19, C-22) |
| Surface | rounded cards, pastel gradients, clinical glyphs | square corners, the public grid, navy/gold tokens, gold rule under the wordmark | design system (§6) |

Verified by rendering, not by reading: the four host kinds (apex, `health`,
`finance`, withdrawn `foundation`) were fetched from a local production build and
their text, headings and accessible names checked against the register. The
executable half is `tests/sector-domains/login-surface-reference.test.ts`, which
pins the composition, the registers it must read from, and a retired-string list
so the hospital framing and the capability strip cannot come back.

---

## 8. Dark theme

The dark homepage is composed rather than inverted: same navy ground as the light
hero, ivory type, gold retained for accent, cards lifted by border rather than
shadow. The sector imagery (daylight field, night skyline) reads consistently
against both themes because the images are content, not background.

No dark-mode placeholder exists: `home-dark-1440x900.jpg` is a full page, and the
matrix captures dark at every one of the nine viewports.

## 9. Sector hosts

`health.beyu.co.tz` (and the three siblings) keep the same four-part shape:
promise → mission → three sections → notices. The notices block — what the page
does *not* claim — is unusual in a commercial page and should stay: it is the most
credible block on the page and it is what makes the thin content honest.

The withdrawn hosts (`foundation`, `familyoffice`, `noelia`) serve a neutral
`noindex, nofollow` sign-in with no institutional naming. Visually that is a
deliberately plain page; it should stay plain.

## 10. Mobile

| Width | What the screenshot shows | Verdict |
| --- | --- | --- |
| 768 | drawer nav, single-column sectors, hero stacked | correct breakpoint choice |
| 390 | compact type, 44 px targets, full-bleed cards | correct |
| 320 | everything above, no horizontal scroll, globe 296 px | correct, and dense in the utility bar (V-05) |

Zero overflow and zero clipping across all 90 matrix combinations; the smallest
target measured is 44 px.

---

## 11. Summary

**What the rendered site gets right:** a single institution with four sectors and
nothing else; a hero that is African by construction; an honest empty state; one
type scale; a dark theme that is composed; 90/90 geometry combinations clean;
0 axe violations; 0 structural findings.

**What a reviewer should not ignore:**

| # | Finding | Severity | Disposition |
| --- | --- | --- | --- |
| V-01 | Medallion covered the Dar es Salaam marker the accessible name describes | high | **fixed** |
| V-06 | Sign-in published "BEYU OS" anonymously | high | **fixed** |
| V-07 | Sign-in framed as healthcare only | medium | open — owner copy decision |
| V-08 | Sign-in carries platform marketing vocabulary | medium | open — owner copy decision |
| V-09 | Sign-in is from the previous design system | medium | open — next design pass |
| V-03 | Headquarters caption implies a photograph | medium | open — owner copy decision |
| V-02 | Sector imagery soft at 221 × 72 | low | open — source photography |
| V-04 | Promotional card outweighs the news band | low | open — owner preference |
| V-05 | "Investor contact" label | low | open — owner preference |
| V-10 | Utility bar dense at 320 px | low | open — CSS decision below 360 px |

**Visual verdict: READY FOR HUMAN REVIEW, with the sign-in excluded.** The nine
registered public routes and the four approved sector homepages are coherent,
measured and honest. The sign-in is a defect that happens to be a public page, it is
now named, and the part of it that was a disclosure rather than a design choice is
closed.
