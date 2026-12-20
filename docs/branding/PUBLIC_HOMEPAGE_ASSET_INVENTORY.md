# Public Homepage Visual Asset Inventory

Last reviewed: 2026-12-20

This library records assets used by the public homepage and the provenance of its custom vector artwork. No third-party photographs or reference screenshots are used as production page backgrounds. The two repository design-reference PNGs are guidance only.

| Asset / source | Purpose and use | Provenance / license | Dimensions / format |
|---|---|---|---|
| `src/components/homepage-artwork.tsx` — `HeroEcosystemGlobe` | Homepage signature globe, orbital rings, Africa and Madagascar, Tanzania accent, four sector links | Original inline SVG authored in this repository for BEYU. No external map or image dependency. | `560 × 440` viewBox; inline SVG; transparent canvas beyond globe/orbits |
| `public/brand/beyu-logo-mark.svg` | Official tree-and-B mark overlay in the globe | Existing official BEYU brand asset from this repository. Kept as a separate asset; not re-drawn. | `100 × 100` viewBox; SVG with transparent background |
| `src/components/homepage-artwork.tsx` — `AboutHeadquartersIllustration` | Generic contemporary African institutional architecture | Original inline SVG authored in this repository. It is explicitly described as illustrative, not a depiction of BEYU premises. | `540 × 340` viewBox; inline SVG |
| `src/components/homepage-artwork.tsx` — `SectorBannerArtwork` | Four consistent Health OS, Finance OS, Agriculture OS and Ujenzi OS illustrations | Original inline SVG authored in this repository; no photo, third-party image, or licensed-image dependency. | Each `360 × 156` viewBox; inline SVG |
| `src/components/homepage-artwork.tsx` — `VisionSavannaArtwork` | African landscape / institutional vision panel | Original inline SVG authored in this repository. | `640 × 300` viewBox; inline SVG |
| `src/components/homepage-artwork.tsx` — `CapabilityIcon`, `QuickAccessIcon`, `ValueEmblemIcon` and related icon helpers | Shared capabilities, five values, quick access, engagement and interface icons | Original inline SVG authored in this repository. | Responsive inline SVG; purpose-sized viewBoxes (mostly `28 × 28` or `40 × 40`) |
| `src/components/public-interactive-diagrams.tsx` — architecture, topology and HIVE schematics | Constitutional layers, ecosystem relationships, and NOELIA governance visualizations | Original inline SVG/HTML authored in this repository; does not replace text content with images. | Responsive SVG viewBoxes: architecture `560 × 250`, HIVE `600 × 320`, topology `760 × 330` |
| `public/NOELIA.png` | Canonical NOELIA portrait in the homepage identity card | Existing repository NOELIA appearance asset; the canonical registry supplies path, dimensions and accessible description. No alternate persona or generated portrait is substituted. | `1119 × 1405` PNG; approximately 1.88 MiB |
| `public/brand/beyu-os-logo.png` | Existing BEYU OS identity in relevant public chrome | Existing official repository asset. Its source includes a light/white matte; it is not used as the transparent globe overlay. | `1254 × 1254` PNG; approximately 0.96 MiB |
| `public/brand/beyu-family-trust-logo.png` | Existing BEYU Family Trust identity where appropriate | Existing official repository asset; distinct from BEYU OS identity. | `1239 × 1254` PNG; approximately 0.85 MiB |
| `Beyu home page .png`, `BEYU HOME PAGE appeareance.png` | Design references used for visual comparison only | Supplied in the repository as reference materials; not incorporated into the website or redistributed as page imagery. | PNG reference screenshots |

## Delivery and optimization notes

- The signature globe and diagrams are inline vector source in the application bundle, not opaque raster composites. The globe canvas has no background rectangle; its ambient gradients fade to zero opacity.
- The globe embeds the existing official transparent mark asset over a separate white medallion for contrast. Its four SVG nodes and compact mobile links use destinations resolved from the existing canonical destination registry.
- The generic architecture illustration does not display BEYU signage and carries an accessible clarification that it is not a depiction of BEYU premises.
- NOELIA's existing image remains byte-exact through a plain `<img>` reference as required by its canonical appearance registry. It is not recompressed as part of this visual update.
- No new npm dependency, generated photographic asset, or third-party artwork was added.
- License evidence for existing repository brand/portrait files is not separately recorded in this inventory; they are reused as supplied and no broader license is asserted here.
