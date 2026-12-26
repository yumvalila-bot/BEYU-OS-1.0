# 02 — Repository intelligence

What this repository is, established by reading it rather than assuming.

## Stack

| Layer | Reality |
| --- | --- |
| Framework | Next.js 16.4.6 (App Router, Turbopack), React 19.2.6 |
| Styling | Tailwind CSS 4.1.17 plus a large hand-written layer in `src/app/globals.css` (5.4k lines) |
| Data | Drizzle ORM over PostgreSQL; many behaviours require `DATABASE_URL` |
| Tests | Vitest (472 files) plus Playwright specs that need a browser |
| Node | v22.22.3 |
| Brand scripts | `scripts/sync-brand-assets.mjs` (`brand:check`), `scripts/seo-validate.mjs` (`seo:validate`) |

## The thing that surprises you: there is no middleware

`src/middleware.ts` does not exist. Host resolution happens **inside server
components**, through the `Host` header, in `@/lib/canonical-hosts`. That has a
direct consequence for the redesign:

```
resolveCanonicalHost(hostname, options)
  ├─ CONTROL_PLANE  → beyu.co.tz / www.beyu.co.tz
  ├─ SECTOR_OS      → health|finance|agriculture|ujenzi . beyu.co.tz
  ├─ SURFACE        → foundation|familyoffice|noelia . beyu.co.tz
  └─ NEUTRAL        → anything else (preview hosts, localhost, hostile hosts)
```

`NEUTRAL` means the request has no institutional identity, so it is served the
control-plane behaviour. A preview URL such as
`https://<port>-<id>.e2b.app` is `NEUTRAL`; to review the real public site on a
preview host you must send the canonical `Host` header (a six-line local shim was
used for exactly this and is described in §"Reproducing the review" of
`14-verdict-and-next-steps.md`).

## One catalogue, and what it is for

`src/lib/operating-system-catalog.ts` is the internal registry of destinations:
the control plane, the four Sector Operating Systems, the nonprofit
organisation, and two canonical surfaces (family stewardship and the AI layer).
It carries internal descriptions, `highlights`, registry codes and statuses.

**It is an internal record and it is still correct.** The redesign does not
change it. What changed is that public pages no longer *render* it: the public
site reads `src/lib/public-site-content.ts` instead. Two registries, two
purposes — an internal one that describes the platform, and a public allowlist
that describes the institution.

## The public surface before X10

| Route | What it was |
| --- | --- |
| `/` | A five-to-ten section institutional homepage including governance, capabilities, sector-OS and stewardship sections |
| `/about`, `/our-story`, `/governance`, `/ecosystem`, `/innovation`, `/noelia`, `/foundation`, `/family-office` | Narrative pages describing the internal architecture and the ownership chain |
| `/sectors` | An eight-destination directory (four sectors + nonprofit + family office + AI) |
| `/contact`, `/news`, `/privacy`, `/terms`, `/security` | Institutional pages, several of which described internal controls |
| `/sign-in` | The governed sign-in, including a trust strip naming the internal control set |
| 8 canonical hostnames | `www` plus seven destinations, each with its own public homepage |

## Where the leak actually came from

Not one place. Five, in order of how much they disclosed:

1. **Hand-written page copy** that was written for staff and published verbatim.
2. **The internal catalogue rendered directly** — `d.description` and
   `d.highlights` were printed on the public sign-in and on every sector page.
3. **`DESTINATION_TYPE_LABEL`** — `"Constitutional control plane"`,
   `"Nonprofit sister organization"`, `"Governed AI interface"` used as public
   eyebrow text.
4. **The SEO registry**, which still held profiles for the withheld destinations
   and named them in `<title>`, description and keywords.
5. **`sitemap.ts` / `public-route-policy.ts`**, which submitted withheld routes
   to search engines.

Fixing copy alone would have fixed (1) and left (2)–(5) intact. That is why the
delivery is a gate and an allowlist, not a proofread.

## Constraint discovered late, and honoured

The generative source of the visual language is the owner's reference mockup
(`Beyu home page .png`, 1025×1536). The native sector cards in that mockup are
**221×72 px**. That is not enough for a full-bleed hero; it is enough for a card
at up to 221 logical pixels. Rather than upscale into mush or invent stock
photography, the cards use the native crop at native scale and the derivatives
are labelled with their factor (see `07-sector-imagery-provenance.md`).
