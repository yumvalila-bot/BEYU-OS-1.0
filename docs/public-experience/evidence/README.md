# Visual evidence — Institutional Premium 2.0

These PNGs are **renders of the artwork components**, produced by extracting the live
`<svg>` markup from the running development server (`GET /` on the public homepage shell)
and rasterising it with `@resvg/resvg-js` at 1100 px width. They show exactly the vector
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
| `headquarters-after.png` | Refined institutional headquarters illustration (curtain-wall mullions, gold cornice, entrance canopy, landscaped campus, flag mast). |
| `noelia-hive-governance-after.png` | HIVE / NOELIA governance schematic: one governed identity, four gates (identity, data tier, provenance, human authority). |
| `ecosystem-topology-after.png` | Ecosystem topology: BEYU Central control plane → four Sector Operating Systems → Foundation (sister nonprofit), Family Office and NOELIA as a governed AI interface. |

Reproduce:

```bash
# with the dev server running on the canonical host (see the repo preview harness)
curl -s http://127.0.0.1:3000/ > /tmp/home.html
# extract <svg class="beyu-hero-globe-full"> … and render with @resvg/resvg-js
```
