# 06 — Design system

The redesign extends the existing design system. It does not introduce a second
one: no new framework, no component library, no parallel token file.

## Where the design lives

| Layer | File | Content |
| --- | --- | --- |
| Base tokens | `src/app/globals.css` lines 32–75 | Navy, gold, green, ivory, deep navy |
| Institutional layer | `globals.css` §"BEYU INSTITUTIONAL PREMIUM 2.0" | Homepage layout tokens from the previous generation, retained |
| **X10 layer (new)** | `globals.css` §"BEYU X10THINK" (end of file, ~470 lines) | Hero, globe medallion, sector grid, values, footer, mobile drawer, breakpoints, reduced motion |
| Shared components | `src/components/public-design-system.tsx` | `SectionHeader`, `InstitutionalCard`, `ValuePillarCard`, `GovernanceCallout`, `BreadcrumbTrail` |
| Public chrome | `src/components/public-navigation.tsx` | Utility bar, sector bar, institutional footer |
| Hero | `src/components/hero-africa-globe.tsx` | The Africa-centred globe |
| Content | `src/lib/public-site-content.ts` | The allowlist: institution, sectors, values, routes |

## The hero

The hero is the identity of the site, so it is a real generated vector, not a
picture.

**Geometry is generated, not hand-drawn.** `scripts/brand/build-hero-globe.mjs`
projects Natural Earth country geometry with `d3-geo` orthographic projection and
emits `src/components/hero-globe-geometry.generated.ts`:

| Property | Value |
| --- | --- |
| View box | `1000 × 1000`, centre `500/500` |
| Sphere radius | `430` |
| Rotation | `[-19, -2, 0]` — Africa centred, tilted for the southern hemisphere |
| Clip angle | `90` (true orthographic disc) |
| Precision | `0.4`, one decimal digit |
| Dar es Salaam | `x = 648`, `y = 564.8` |
| Render order | `land → graticule → africa → madagascar → tanzania` |

Africa is filled gold, the surrounding landmass a muted stone, the ocean a navy
radial gradient with a gold rim and a slow orbital ring. **Madagascar is drawn as
its own path** deliberately: it is the acceptance marker for "Africa centred".

The official BEYU mark sits at the centre of the sphere over Africa, on a warm
ivory plate at 28% of the sphere diameter. See `03-brand-and-asset-inventory.md`
for the rules that keep it unmodified.

A raster of the component's own served markup is in
`evidence/x10think-redesign/hero-globe-component-render-900.png`.

## The sector card

One card composition, used on the homepage and on `/sectors`:

```
media (native crop, 221×72, srcSet 1×/2×/3×, lazy, async)
index (01…04, decorative)
name · category
description (two lines)
cta ("Explore Health ›")
```

The card is presentational only. It carries no operating-system vocabulary, no
posture claim and no metric.

## Responsive ladder

| Breakpoint | Behaviour |
| --- | --- |
| > 1180px | Four-column sector grid, two-column hero |
| ≤ 1180px | Hero stacks; globe moves above the copy |
| ≤ 980px | Sector grid 2×2; footer 2 columns to 1 |
| ≤ 720px | Single-column sector grid; mobile drawer becomes the primary navigation |
| ≤ 420px | Compact hero type scale; sector card media shortens |
| ≤ 360px | Minimum viable composition at 320px width |

`overflow-x: clip` on the shell guarantees no sideways scrollbar from a stray
child, and `@media (prefers-reduced-motion: reduce)` disables the orbit and all
reveal transitions.

## Motion

Three primitives, all optional: a scroll reveal (`ScrollReveal`), a hover lift on
cards, and the hero orbit. Each degrades to a static state under reduced motion
and each is CSS-only, so the page is complete before JavaScript runs.

## Accessibility built into the components

* One `role="img"` with a written `aria-label` on the globe; every decorative
  layer inside it is `aria-hidden`.
* The sector bar is a `<nav aria-label="BEYU sectors">` with
  `aria-current="page"`.
* The footer is three labelled `<nav>` landmarks (`beyu-footer-sectors`,
  `beyu-footer-institution`, `beyu-footer-legal`).
* The mobile drawer is a `<details>` element with a 44px summary target, so it
  works with no JavaScript.
* Focus visibility is a global guarantee for `:is(a, button, input, summary)`.
