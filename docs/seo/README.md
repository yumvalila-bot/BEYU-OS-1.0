# BEYU Enterprise SEO & Public Discoverability Framework

## Scope and constitutional boundary

This framework makes only explicitly approved public information discoverable. It is not an authority layer and does not change authentication, authorization, tenant isolation, RLS, audit, publication approval, financial authority, health-data access, Family Office access, or NOELIA's advisory-only role.

The canonical public ecosystem is one registry with eight host-scoped destinations:

| Destination | Canonical host | Public identity | Sitemap |
| --- | --- | --- | --- |
| BEYU Central | `www.beyu.co.tz` | BEYU institutional identity | `https://www.beyu.co.tz/sitemap.xml` |
| Health OS | `health.beyu.co.tz` | Governed healthcare operations | `https://health.beyu.co.tz/sitemap.xml` |
| Finance OS | `finance.beyu.co.tz` | Governed financial operations | `https://finance.beyu.co.tz/sitemap.xml` |
| Agriculture OS | `agriculture.beyu.co.tz` | Governed agriculture operations | `https://agriculture.beyu.co.tz/sitemap.xml` |
| Ujenzi OS | `ujenzi.beyu.co.tz` | Governed construction operations | `https://ujenzi.beyu.co.tz/sitemap.xml` |
| Noelia AI | `noelia.beyu.co.tz` | Single governed BEYU AI identity | `https://noelia.beyu.co.tz/sitemap.xml` |
| Family Office | `familyoffice.beyu.co.tz` | Shared family-stewardship capability, not an OS | `https://familyoffice.beyu.co.tz/sitemap.xml` |
| BEYU Foundation | `foundation.beyu.co.tz` | Separate nonprofit sister organization, not a BEYU Holding subsidiary or Sector OS | `https://foundation.beyu.co.tz/sitemap.xml` |

`beyu.co.tz` is a central entry host and its canonical public URL is `https://www.beyu.co.tz/`. The redirect behavior is deployment infrastructure: this repository does not change it.

## Capability inventory

| Capability | Existing baseline | Framework action |
| --- | --- | --- |
| Canonical URLs | Canonical-host contract and strict host resolution existed | Reused; added host-scoped canonical URL builder and hostile-host noindex behavior |
| Robots.txt | No host-aware route in the baseline | Dynamic eight-host robots policy; unknown hosts deny crawling |
| XML sitemaps | No host-aware route in the baseline | Dynamic host-scoped sitemaps using only approved static routes and governed published Central articles |
| Google Search Console | No repository-owned verification/API integration | Documented domain-property workflow; status remains **not configured/verified by this code** |
| JSON-LD | No public schema component found | Minimal fact-grounded destination graph and approved Central Article schema |
| Open Graph / X | Root-level Open Graph only | Central metadata builder with canonical URL, Open Graph, and `summary_large_image` X cards |
| Public documentation | Governed `public_content` maker-checker news workflow existed | Linked its approved publication condition to article metadata and Central sitemap inclusion |
| Private-route exclusion | Route gates and some page metadata existed | Central default-deny route policy, sitemap exclusion, robots directives, and proxy `X-Robots-Tag` defense in depth |
| Broken-link monitoring | No SEO monitor found | Read-only source/HTTP monitor plus scheduled GitHub Actions workflows |
| SEO monitoring | No SEO report found | `npm run seo:validate` produces an evidence-labelled health report |

## Architecture

- `src/lib/canonical-hosts.ts` is the only resolver from a raw Host header to a BEYU destination. It fails closed for preview, tenant, malformed, unknown, and hostile hosts.
- `src/lib/seo/seo-registry.ts` holds public identity facts keyed by existing catalogue codes, not hostname literals. It cannot resolve a host itself.
- `src/lib/seo/public-route-policy.ts` uses `PUBLIC_INDEXABLE`, `PUBLIC_NOINDEX`, `AUTHENTICATED`, `INTERNAL`, and `RESTRICTED` visibility states. The effective default is deny-indexing.
- `src/lib/seo/metadata.ts` adds canonical, Open Graph, and X metadata only after canonical-host resolution succeeds. Query strings do not form a new canonical document.
- `src/lib/seo/structured-data.ts` generates a minimal JSON-LD graph. It deliberately omits legal names, registrations, certifications, ratings, pricing, app-store availability, addresses, contact points, ownership claims, and unverified `sameAs` profiles.
- `src/app/robots.ts` and `src/app/sitemap.ts` consume the same canonical host and route policy. Static routes do not receive artificial `lastmod` timestamps. Dynamic articles use the actual governed `updated_at`/`published_at` record.
- `src/proxy.ts` adds `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet` to protected namespaces as a crawler-facing defense in depth. It does not replace route authorization.

### Indexability rule

Only these static paths are route-approved for public indexing:

```text
BEYU Central (`www.beyu.co.tz`) & Connected Destinations:
  /
  /contact
  /news
  /privacy
  /terms
  /security

BEYU Central (`www.beyu.co.tz`) Institutional Corpus (`centralOnly: true`):
  /about
  /our-story
  /governance
  /ecosystem
  /sectors
  /innovation
  /noelia
  /foundation
  /family-office
```

`/news/<slug>` is indexable only when the governed record is `PUBLIC`, independently approved, `PUBLISHED`, and released; it is included only in the BEYU Central sitemap. Institutional subpages marked `centralOnly: true` emit `noindex, nofollow` on non-central destination hosts so search engines index them once on `https://www.beyu.co.tz/`. All other routes are noindex by default. Search/filter parameters canonicalize to the pathname and are not separately listed in a sitemap.

The protected namespace registry includes real platform paths such as `/os`, `/launcher`, `/sign-in`, `/enroll`, `/api`, `/health/os`, and sensitive illustrative namespaces such as `/hive`, `/dashboard`, `/settings`, and NOELIA internals. `robots.txt` is never treated as access control.

## Structured-data policy

- BEYU Central emits `Organization` plus `WebSite`.
- Health OS, Finance OS, Agriculture OS, Ujenzi OS, and Noelia AI emit minimal `SoftwareApplication` plus `WebSite` entities.
- Family Office and BEYU Foundation emit minimal `Organization` plus `WebSite` entities. The Foundation is **not** labelled `NonprofitOrganization` until charitable/legal status is independently verified for public release.
- Stable IDs are host-scoped (for example `https://health.beyu.co.tz/#software`).
- No schema declares the Foundation a subsidiary, Noelia a separate legal organization, Finance OS a commercial bank, or a product rich-result claim.

All eight destinations use the existing approved BEYU OS brand asset for social sharing. No generated logo, private NOELIA/HIVE interface, Health record, dashboard, or control-plane imagery is used.

## Governed public-document workflow

The existing public-content workflow is the only dynamic publication source:

```text
Draft
  -> Editorial / maker review
  -> PUBLIC classification
  -> Independent authorized approval (maker-checker)
  -> PUBLISHED with approved_by, approved_at, published_at
  -> Public release
  -> Metadata and Central sitemap eligibility
  -> Read-only monitoring
```

Database constraints and RLS enforce that published public content has a different approver from its author. Draft, pending, archived, internal, confidential, and unreleased content never enters an article sitemap or Article JSON-LD. The static documentation route policy records its owner and route approval; adding a new public document requires the same institutional approval process before adding it to `PUBLIC_ROUTE_POLICIES`.

## Google Search Console runbook

### Current status

**Not configured / not verified by this repository.** Generating a sitemap does not verify Search Console ownership, submit a sitemap, or prove indexing. No Google verification token is generated or stored here.

### Recommended property

Register the Domain property:

```text
beyu.co.tz
```

It can cover the apex and subdomains after DNS ownership is verified. Optional URL-prefix properties for diagnostics are:

```text
https://www.beyu.co.tz/
https://health.beyu.co.tz/
https://finance.beyu.co.tz/
https://agriculture.beyu.co.tz/
https://ujenzi.beyu.co.tz/
https://noelia.beyu.co.tz/
https://familyoffice.beyu.co.tz/
https://foundation.beyu.co.tz/
```

### Human-operated DNS verification steps

1. In the authorized Google Search Console account, choose the `beyu.co.tz` Domain property and request DNS TXT verification.
2. Copy the Google-provided TXT record exactly from Search Console. Do **not** place a token in source control, an application variable, or this document.
3. Add the new TXT record at the DNS provider alongside existing records. Do not overwrite existing A, AAAA, CNAME, MX, SPF, DKIM, DMARC, or other TXT records; do not change nameservers.
4. Do not alter Vercel project-domain bindings as part of Google verification.
5. Wait for DNS propagation, then select Verify in Search Console. Record a successful Google UI/API result as evidence before changing status to Verified.
6. Submit the eight sitemap URLs only after ownership succeeds. Monitor coverage and exclusions separately; submission is not indexing.

### API and analytics posture

There is no Search Console OAuth client, refresh token, or GA4 measurement ID in this public framework. An internal dashboard is intentionally not introduced because no existing authorized SEO-admin role, OAuth credential store, consent model, or audit model was found for it. When governance approves it, a server-only integration must use a least-privilege OAuth flow, store credentials outside browser bundles, surface `NOT_CONFIGURED`, `PENDING_AUTHORIZATION`, `VERIFIED`, `DATA_UNAVAILABLE`, `OPERATIONAL`, or `ERROR` states from evidence, and log authorized access. It must never manufacture metrics.

## Validation and monitoring

```bash
# Pure registry/policy/schema validation; no network checks are claimed.
npm run seo:validate:source

# Read-only HTTP sitemap, metadata, robots, JSON-LD and internal-link monitor.
# Defaults to canonical production hosts.
npm run seo:validate

# Test a local Next server while preserving host isolation.
BEYU_SEO_BASE_URL=http://127.0.0.1:3100 npm run seo:validate
```

The monitor reports `PASS`, `FAIL`, and `NOT_RUN` distinctly. It validates HTTPS sitemap entries, host scope, duplicates, private-route leakage, homepage canonical/Open Graph/X/JSON-LD output, robots policy, and HTTP status of discovered BEYU links. It neither writes to production nor follows/exercises authenticated routes as a user.

GitHub Actions are read-only:

- `seo-validation.yml` runs source validation on pull requests and `main` pushes.
- `seo-sitemap-monitor.yml` runs a scheduled/production-deployment sitemap and robots probe.
- `seo-link-monitor.yml` runs a scheduled/production-deployment link probe.

## Operational ownership

Institutional Communications owns public announcements and content approval. Legal & Trust owns static legal/security documents. Public Platform owns the technical registry and monitoring code. Search Console ownership, DNS changes, publication approval, OAuth authorization, and any analytics activation remain human-authorized operations.
