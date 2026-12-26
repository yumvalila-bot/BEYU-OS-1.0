# 12 — Risk register and remediation

Risks that remain after this delivery, ordered by what they cost if they land.

## R-01 — Rendered layout and WCAG conformance are unverified · **High**

**What.** No browser exists in this environment, so no viewport was rendered and
no axe-core scan ran. The CSS is asserted at the value level and the components
are asserted at the source level, but "it looks right at 320px" is not something
this delivery can claim.

**Exposure.** A layout defect at a phone width, a clipped hero, a distorted
medallion, an unseen focus ring, or an axe violation could reach production
looking fine to the author and wrong to a user.

**Remediation.** Run `npm run test:browser` on a machine with Chromium. The spec
is updated and waiting: five sector-bar entries, nine approved subpages, widths
320/390/768/1024/1366/1440/1920, light and dark, axe tags
`wcag2a/2aa/21a/21aa/22a/22aa`, plus the CTA-contrast and containment regressions.
**This is the single blocking item for the verdict.**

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
