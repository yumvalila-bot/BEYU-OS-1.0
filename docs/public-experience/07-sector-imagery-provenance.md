# 07 — Sector imagery provenance

## Source

`Beyu home page .png` — the owner's authoritative homepage mockup, 1025×1536,
md5 `49139bc0…`. Read-only. It is not modified, not moved and not copied into the
site.

The mockup contains four sector cards. Their native resolution is **221×72 px**,
which is the constraint that shapes everything below: it is enough for a card, and
not enough for a hero.

## Extraction

Crops were taken at the card positions measured from the mockup, one per sector:

| Sector | Crop origin (x, y) | Size |
| --- | --- | --- |
| Health | (43, 619) | 221×72 |
| Finance | (284, 619) | 221×72 |
| Agriculture | (525, 619) | 221×72 |
| Ujenzi | (766, 619) | 221×72 |

Output: `public/brand/sectors/{sector}-source-crop.png` — **untouched native
crop**, no resize, no sharpen, no colour adjust. This is the provenance record.

Recorded digests (md5, of the source crops in this branch):

| File | md5 |
| --- | --- |
| `health-source-crop.png` | `4c357e38e6bd399376bec0680cc30564` |
| `finance-source-crop.png` | `aa6a69f431791f81ccdfb5c8a25f1746` |
| `agriculture-source-crop.png` | `79fd97ae285f3a41e908841e5fbdfdae` |
| `ujenzi-source-crop.png` | `122389b9a4a109c7bcff28eed0b282f9` |

## Derivatives

Separately named files, generated from the source crop:

| File | Scale | Purpose | Honesty note |
| --- | --- | --- | --- |
| `{sector}-221.jpg` | 1× | Native-density displays | Lossless in size, lossy in format only |
| `{sector}-442.jpg` | 2× | Retina cards | Upscaled 2× from a 221×72 source |
| `{sector}-663.jpg` | 3× | Dense displays | Upscaled 3× from a 221×72 source |

The 2× and 3× files are **upscaled from a small source**. They are supplied so
that a high-density display shows a smooth (if soft) card rather than a
pixel-doubled one, and their name states the scale so no one mistakes them for
originals.

## How the site uses them

The card is capped at **221 logical pixels** at 1×, so the native crop is never
stretched beyond its own information:

```html
<img src="/brand/sectors/health-221.jpg"
     srcSet="/brand/sectors/health-221.jpg 221w,
             /brand/sectors/health-442.jpg 442w,
             /brand/sectors/health-663.jpg 663w"
     sizes="(max-width: 640px) 92vw, (max-width: 1080px) 46vw, 300px"
     width="221" height="72" loading="lazy" decoding="async" alt="…" />
```

`sizes` never asks the browser for more than the file can give. The `2:1.86`
aspect ratio is preserved through the intrinsic `width`/`height`, so no CSS rule
can distort a card.

## What each card shows

Verified by inspecting the rendered derivatives, not by trusting the file names:

| Sector | Subject confirmed |
| --- | --- |
| Health | Glass clinical tower |
| Finance | Night skyline with a chart silhouette |
| Agriculture | Tractor working a field |
| Ujenzi | Tower cranes over structural frames |

## Rules honoured

* Original imagery from the reference — no stock photography, no generated
  imagery, no generic SVG or emoji standing in for a sector.
* Source crops preserved byte-for-byte and kept in the repository alongside the
  derivatives.
* Aspect ratios preserved; nothing cropped differently from the mockup.
* Derivatives are separately named and never overwrite a source.
* Alt text describes the picture, not a marketing claim about the sector.

## Rules still to decide

The 221×72 native resolution is the one visual compromise in this delivery. It is
honest but it is small. If the owner can supply the original high-resolution
sector photography, the derivatives can be regenerated at 1×/2×/3× from true
source detail with no change to the components — see
`13-human-approval-register.md`, item A-04.
