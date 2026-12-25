# Visual evidence — Institutional Premium 2.0

These PNGs are **renders of the artwork components**, produced by extracting the live
`<svg>` markup from the running development server (`GET /` on the public homepage shell)
and rasterising it with `@resvg/resvg-js` at 1100 px width. The four Sector OS
banners are drawn from the reference appearance `Beyu home page .png` — that page
uses photography for these cards, and licensed photography is unavailable while
generic stock imagery is prohibited, so the same subject matter is drawn as a
scene in the brand palette. They show exactly the vector
markup that ships in `src/components/homepage-artwork.tsx` and
`src/components/public-interactive-diagrams.tsx`.

They are **not** full-page screenshots. Headless browser rendering (Playwright, Chromium,
axe-core) could not run in the delivery sandbox — Chromium's shared-library dependencies
are absent (`libnspr4.so`) and cannot be installed without root. See
`../institutional-premium-2-0.md` → BLOCKERS. Full-page capture at 1920/1440/1366/768/390/360 px
must be produced by a reviewer machine or CI with browser support.

| File | What it shows |
| --- | --- |
| `hero-globe-before.png` | Hero ecosystem globe as it renders on `main` @ `92cea2c` (extracted from `git show HEAD:src/components/homepage-artwork.tsx`). |
| `hero-globe-after.png` | The re-drawn hero globe: recognisable African continent, gold East Africa node, lowered `BEYU ECOSYSTEM` medallion, calmer orbit geometry. |
| `hero-globe-compact-after.png` | Compact globe used below 767 px (corner-pinned Sector OS labels, same ivory medallion). |
| `headquarters-after.png` | Institutional headquarters illustration (curtain-wall mullions, gold cornice, entrance canopy, landscaped campus, palms, flag mast). |
| `sector-health-after.png` | Health OS banner: dusk hospital campus, cross signage, lit wards, palms, vital-sign trace. |
| `sector-finance-after.png` | Finance OS banner: finance-district skyline, ledger columns and the growth curve. |
| `sector-agriculture-after.png` | Agriculture OS banner: cultivated rows at dawn, acacia, tractor. |
| `sector-ujenzi-after.png` | Ujenzi OS banner: tower crane, braced frame under construction, delivered materials. |
| `noelia-hive-governance-after.png` | HIVE / NOELIA governance schematic: one governed identity, four gates (identity, data tier, provenance, human authority). |
| `ecosystem-topology-after.png` | Ecosystem topology: BEYU Central control plane → four Sector Operating Systems → Foundation (sister nonprofit), Family Office and NOELIA as a governed AI interface. |

Reproduce:

```bash
# with the dev server running on the canonical host (see the repo preview harness)
curl -s http://127.0.0.1:3000/ > /tmp/home.html
# extract <svg class="beyu-hero-globe-full"> … and render with @resvg/resvg-js
```
