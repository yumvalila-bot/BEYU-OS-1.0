# 03 — Brand and asset inventory

Every asset the public site touches, where it came from, and the rule that
protects it. Source files are **unmodified**; derivatives are separately named.

## Protected source assets (read-only, never edited)

| Asset | Dimensions | Role | Rule |
| --- | --- | --- | --- |
| `BEYU HOME PAGE appeareance.png` | — | Primary visual reference | Read-only. Never cropped into the product. |
| `Beyu home page .png` | 1025×1536 | Authoritative homepage mockup | Read-only. Source of the four sector card crops. |
| `BEYU LOGIN PAGE .png` | 1024×1536 | Authoritative sign-in mockup | Read-only. |
| `public/brand/beyu-os-logo.png` | 1254×1254 (content 1078×1016 at +85+53) | The official BEYU mark | Never redrawn, recoloured, cropped, merged or overwritten (`docs/branding/README.md`). |
| `public/brand/beyu-family-trust-logo.png` | — | Family trust mark | **Not** the public institutional identity. Must not appear on a public page. |
| `public/brand/favicon*`, legacy SVGs | — | Site chrome | Provenance pinned by `npm run brand:check`. |

## The institutional identity on the public site

The official BEYU mark is rendered two ways, both unmodified:

1. **Header and footer** through the shared `<BeyuOsLogo>` component.
2. **Hero medallion** — the same PNG, unaltered, on a warm light plate at 28% of
   the globe diameter, with `object-fit: contain` and a 128% inset to clip the
   mark's own ring. No filter, no hue rotation, no blend mode. The plate is what
   makes the mark legible over the navy sphere; the mark itself is untouched.

## Sector imagery (derived, provenance recorded)

Native crops taken from the owner's mockup at +43/+284/+525/+766 x, y 619, each
221×72:

| Sector | Source crop | What it depicts |
| --- | --- | --- |
| Health | `health-source-crop.png` | Glass tower, clinical architecture |
| Finance | `finance-source-crop.png` | Night skyline with a chart silhouette |
| Agriculture | `agriculture-source-crop.png` | Tractor working a field |
| Ujenzi | `ujenzi-source-crop.png` | Tower cranes over structural frames |

Each has `-221.jpg` (1×), `-442.jpg` (2×) and `-663.jpg` (3×) derivatives,
exposed through `srcSet` with `sizes`, so the browser picks the smallest honest
copy. Full detail in `07-sector-imagery-provenance.md`.

## Typography and colour

No web-font request is made by any public page: the typography is the system
stack already declared in `globals.css`. No CDN, no tracker, no third-party
script is introduced by this delivery.

| Token | Value | Use |
| --- | --- | --- |
| `--beyu-institutional-navy` | `#0B1F4D` | Primary institutional ink |
| `--beyu-institutional-gold` | `#D4A017` | Accent, rules, the globe's landmass |
| `--beyu-institutional-green` | `#536D46` | Agriculture / secondary accent |
| `--beyu-warm-ivory` | `#F7F5EF` | Page ground |
| `--beyu-deep-navy` | `#07152F` | Hero ground |

The X10 layer adds layout tokens (`--x10-radius-*`, `--x10-line`, `--x10-space-*`)
and colour aliases (`--x10-navy`, `--x10-gold`, `--x10-ivory`). It introduces **no
new palette entry**.

## What was deliberately not done

* No new logo, wordmark, monogram or "modernised" mark.
* No stock photography, no generated sector imagery, no emoji or generic SVG
  standing in for a sector.
* No screenshot of the mockup used as a page element.
* No change to the favicon set or the brand asset pipeline.
