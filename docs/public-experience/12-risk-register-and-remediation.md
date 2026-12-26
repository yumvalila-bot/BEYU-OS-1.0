# 12 — Risk register and remediation

Risks that remain after this delivery, ordered by what they cost if they land.

## R-01 — Rendered layout and WCAG conformance · **Resolved, with a residual** · was **High**

**Was.** No browser existed in the delivery environment, so no viewport had been
rendered and no axe-core scan had run.

**Now.** Both run in `.github/workflows/public-experience-evidence.yml` and both
pass: **90/90 captures clean** (zero overflow, no clipped text or control, the
globe square at every width, Madagascar painted, logo contained) and **axe-core
WCAG 2.2 A/AA 7/7** across five hosts, two colour schemes, mobile and desktop,
plus nine information pages. Running them found six defects, all fixed and
re-measured — a 3.85:1 and a 1.58:1 contrast failure, a skeleton-only announcement
strip, a clipped utility row at 320px, a collapsed brand lockup, and evidence that
had been captured from an unhydrated development server.

**Residual (not excludable by this workflow).**
* axe-core detects a large class of failures, not all of them. Screen-reader
  judgement and cognitive load are human reviews — `13-human-approval-register.md`.
* The matrix is Chromium at nine widths, not Safari, Firefox or a physical device.
* The workflow serves a production build on loopback; it does not touch a real
  domain, so TLS, HSTS and CDN behaviour remain unverified until deployment.

**Owner action.** Nothing blocking. Optionally re-run the workflow after any
future change to `src/app/**`, `src/components/**` or `globals.css`; it is the
browser gate and it needs no approval.

## R-02 — Withdrawn hostnames still resolve · **Medium**

**What.** `foundation.beyu.co.tz`, `familyoffice.beyu.co.tz` and
`noelia.beyu.co.tz` still answer. They serve the institutional sign-in with a hard
noindex and no institutional naming, so the page itself discloses nothing — but
the hostname exists, and a DNS lookup reveals it.

**Exposure.** Anyone who guesses or has seen the name learns that an institution
by that name exists. Disclosure by hostname, not by content.

**Remediation, in order of preference.**

1. **Owner decision**: are these three destinations to have public presences? If
   yes, that is a separate approval and content task. If no, retire the DNS records
   at the edge (out of scope for this delivery — no DNS changes were made).
2. Until then, the current state is the safe one: resolvable for staff, unindexed,
   unnamed and gated.

## R-03 — Public prose is proposed, not approved · **Medium**

**What.** The homepage hero, the four sector descriptions, the institutional pages
and the sector notices were written for this engagement. They are drafted to be
true, unembellished and non-claiming, but they are not the owner's words.

**Exposure.** Published language that the institution would not have chosen, or
that over-states something.

**Remediation.** `13-human-approval-register.md` lists every string that needs a
signature, in priority order. The copy lives in two places only —
`src/lib/public-site-content.ts` and `src/lib/destination-homepages.ts` — so
approval edits are small and localised.

## R-04 — Sector imagery is 221×72 at source · **Medium**

**What.** The reference mockup's sector cards are small. Derivatives at 2× and 3×
are upscaled from that source.

**Exposure.** Soft imagery on a high-density display. Nothing false, but not
premium.

**Remediation.** Supply the original photography; regenerate the derivatives from
true detail (names and `<img>` markup do not change). See
`07-sector-imagery-provenance.md`.

## R-05 — Pre-existing test debt obscures signal · **Medium**

**What.** 749 tests fail on a clean checkout of the baseline, overwhelmingly
`DATABASE_URL is required`. Any new failure has to be found by eye against that
noise.

**Exposure.** A real regression could hide in the 749.

**Remediation.** Provide a database-bearing CI job for the RLS/authz families, or
mark them explicitly as environment-gated so the difference between "cannot run
here" and "broke" is machine-readable.

## R-06 — The gate is a publication control, not a security control · **Low**

**What.** `enforcePublicSurface` stops an anonymous visitor reading a withheld
page. It does not authorise anything, and it was never meant to.

**Exposure.** If someone later treats it as an authorisation check, they will
build on sand.

**Remediation.** The module says so in its own header comment, and the
confidentiality suite asserts that the gate uses `notFound()` and never
`redirect()`. Authenticated authorisation remains in `@/lib/authz`.

## R-07 — Copy drift · **Low**

**What.** Someone adds an appealing sentence to a public module that discloses an
internal structure.

**Exposure.** Gradual re-leak.

**Remediation.** The copy scan fails the build on the specific institutional and
platform terms. It is deliberately scoped to rendered copy (whitespace-bearing
string literals and JSX text, comments stripped) so it stays credible and does not
get weakened the first time it fires on an identifier.

## R-08 — Preview environments can show internal conveniences · **Low (fixed here)**

**What.** The sign-in form listed named internal roles whenever `NODE_ENV` was not
`production` — which includes every staging and preview deployment.

**Exposure.** A public preview published a role directory.

**Remediation.** Now an explicit local opt-in
(`BEYU_SHOW_BOOTSTRAP_IDENTITIES=1`), role labels genericised, empty everywhere
else. Nothing internal was weakened: local development still has the convenience,
it just has to ask for it.
