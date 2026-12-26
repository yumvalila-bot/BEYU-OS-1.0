# 10 — SEO and metadata

## Policy

Indexing follows the publication policy — one source of truth, not two.

```
public-route-policy.ts  ──▶  sitemap.ts
        │                        │
        └──▶  approved routes only
```

The six withheld routes were previously **in** the approved SEO policy, which
meant they were submitted to search engines even though they were the pages that
should not be read. They are now absent, so they cannot appear in the sitemap.

`npm run seo:validate` confirms the static side:

```
PASS  Route policy — private-route exclusion: default-deny route classification
PASS  Route policy — static sitemap approval: /, /about, /our-story, /sectors,
                                         /contact, /news, /privacy, /terms, /security
PASS  Host isolation — unknown/tenant/hostile hosts: no canonical SEO identity may resolve
PASS  Framework — eight-destination registry: 8/8 profiles
PASS  Framework — unique homepage titles / descriptions: 8/8
```

(The eight-destination registry check is about the internal SEO registry still
being complete and unique; it is not a statement that eight destinations are
public. Presentation is gated by the allowlist.)

The 24 HTTP checks in `seo:validate` (`homepage HTTP`, `sitemap HTTP`,
`robots policy` for each host) **could not run**: the sandbox has no egress to
`*.beyu.co.tz`, and every one failed with
`Client network socket disconnected before secure TLS connection was established`.
That is a network limitation of this environment, not a defect in the site.

## Metadata by surface

| Surface | Title | Robots | Canonical |
| --- | --- | --- | --- |
| `www` and the four sector hosts | Per-surface title from the SEO registry | `index, follow` | `https://<host>/` |
| Withheld routes on any host | none (404) | `noindex` | — |
| Withdrawn hosts (`foundation.`, `familyoffice.`, `noelia.`) | layout default `BEYU — Bridging Care. Building Trust.` | `noindex, nofollow, nocache` | not the destination |

The withdrawn hosts get `NEUTRAL` metadata deliberately. A page that offers only
a sign-in must not carry a social card, a description or a title that names an
institution.

## Structured data

Each public host keeps its own host-scoped JSON-LD graph (`Organization` +
`WebSite`), with the official mark as the only image. No new schema type was
added, and no internal entity (holding company, family office, foundation) is
described in any graph.

## What was removed from metadata

| Where | Removed |
| --- | --- |
| `src/app/layout.tsx` | "constitutional enterprise operating ecosystem" from title template, description and keywords |
| `src/lib/seo/seo-registry.ts` | The same phrase from the BEYU profile description and keywords |
| `src/app/about/page.tsx` | "constitutional enterprise architecture" from the description |
| `src/app/terms/page.tsx` | "constitutional" from the description |
| `src/app/sectors/page.tsx` | A description enumerating all eight destinations |

## Not done, on purpose

* No `noindex` on the public pages (they are meant to be found).
* No host-level redirect of the withdrawn hostnames (DNS is out of scope, and a
  redirect would confirm the destination).
* No change to `robots.txt` semantics: private prefixes remain disallowed, and the
  sitemap remains host-specific.
