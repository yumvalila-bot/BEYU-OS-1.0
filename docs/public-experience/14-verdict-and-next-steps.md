# 14 — Verdict and next steps

## Verdict

> ## READY FOR HUMAN REVIEW
> ### for the nine registered public routes and the four approved sector homepages only — the sign-in is excluded, see the next section

The rendered verification that the first verdict could not perform has now been
performed, in a real browser, against the artefact that ships. The confidentiality
objective is met and mechanically enforced; the public surfaces pass axe-core
WCAG 2.2 A/AA on every approved host in both colour schemes; and ninety captures
across five surfaces, two colour schemes and nine viewports are committed in
`evidence/x10think-redesign/`.

Two things still stand between this branch and publication, and neither of them is
an engineering question this environment can answer.

## What changed since the conditional verdict

**Condition 1 — rendered verification — is resolved.** The URL that was a blank
in the first delivery now has contents:

- `.github/workflows/public-experience-evidence.yml` — `next build` + `next start`
  on a hosted runner, Chromium 1.63, canonical host names mapped to `127.0.0.1`,
  nothing deployed and no secret used.
- `evidence/x10think-redesign/screenshot-matrix.md` — **90 captures, 90 clean**:
  zero horizontal overflow, zero clipped text or controls, the globe square at
  every width, Madagascar painted in every capture, the logo inside the viewport.
- `evidence/x10think-redesign/axe-and-layout.txt` — **7/7 passing** (five hosts ×
  two schemes × mobile and desktop, nine information pages, CTA and containment).
- `evidence/x10think-redesign/confidentiality-rendered.txt` — **56/56 passing**
  against the rendered site, including "returns 404 for every withheld route".
- `evidence/x10think-redesign/after/` and `before/` — the curated before/after
  JPEGs, plus `before-matrix.md` for the branch point.

Running it found six defects that no static assertion could see, two of which this
delivery had introduced (a 3.85:1 and a 1.58:1 contrast failure, a skeleton-only
announcement strip, a clipped utility row at 320px, a collapsed brand lockup, and
evidence that was never hydrated because it was captured from `next dev`). All six
are fixed on the branch and re-measured; the finding-by-finding record is in
`09-accessibility-responsive-validation.md`.

**Condition 2 — the owner's words — remains, and is not an engineering
condition.** The hero copy, the four sector descriptions and the rewritten
institutional pages are proposed prose. They are drafted to be true and
non-claiming, but they are not the owner's.
→ `13-human-approval-register.md`

## The one surface this verdict excludes

`/sign-in` is not a registered public page (it is a function, served anonymously on
every canonical host, outside the nine-route allowlist), and the redesign never
reached it. Looking at it — rather than at its markup — found the last public-surface
defect of this delivery:

* the `<h1>` read **"Authorised access to BEYU OS"**, and the shared form's
  accessible name read "Sign in to BEYU OS". Internal product naming on an
  anonymous page, which Decision 2 forbids. **Fixed**: `publicDestinationName()`
  now supplies the public name, the form defaults to "BEYU", and
  `tests/security/public-sign-in-naming.test.ts` locks both. The exposure capture
  scans `/sign-in` anonymously and treats a naming-rule hit as a failure.
* the page **still frames the institution as a hospital** ("Transforming Healthcare
  for Generations", "a future of better health") and still carries platform
  marketing vocabulary ("AI Powered Insights", "Cloud Native", "Connected
  Ecosystem"). Fixing that is copy the owner has to approve (register C-17 … C-20)
  and a variant of the sign-in hero, not a string substitution.
* the page **is still from the previous design system**, so the door does not match
  the institution behind it.

The rest of this delivery does not depend on those three items, but they are
public-facing and they are not signed off here. Detail:
`pr-165-visual-review-report.md` §7.

## What is done and defensible

| Area | State |
| --- | --- |
| Public exposure register | 25 findings classified S1–S4, each with its remediation; 0 forbidden terms remain on any anonymous surface |
| Confidentiality enforcement | Allowlist + server gate + 56 regression tests, three layers |
| Public information architecture | One institution, four sectors, nine routes, five host presentations |
| Hero | Africa-centred generated globe, Madagascar visible, Dar es Salaam marked, official mark unmodified |
| Sector imagery | Original crops from the owner's reference, provenance recorded, sources untouched |
| Copy remediation | Seven pages rewritten; internal vocabulary removed from every anonymous surface |
| Sign-in surface | Internal product name removed from the heading and the form's accessible name (naming rule enforced by test + capture). **Still carries health-only framing, platform vocabulary and the previous design system** — see the exclusion above |
| SEO | Withheld routes out of the policy and the sitemap; withdrawn hosts neutral + noindex |
| Rendered verification | 90/90 captures clean in Chromium; axe-core 7/7 WCAG 2.2 A/AA; hydration confirmed |
| Type check | 0 errors |
| Lint | 0 errors, 1 pre-existing warning |
| Brand provenance | `brand:check` passes |
| Tests | Baseline compared like-for-like; no regressions; net new passing tests |
| Delivery | One pull request. No merge, no deploy, no DNS, no env, no secrets |

## The shortest path to publication

1. **Re-run the evidence workflow** whenever the branch moves — it is
   `workflow_dispatch`-able and re-runs on any change to `src/app/**`,
   `src/components/**`, `src/lib/public-site-content.ts`, `globals.css`,
   `scripts/evidence/**`, `tests/browser/**` or the workflow itself. It is the
   browser gate; it needs no secret and no approval to run.
   ```bash
   gh workflow run public-experience-evidence.yml --ref <branch>
   ```
2. **Read the two artefacts that matter**: `screenshot-matrix.md` (must be 90/90)
   and `axe-and-layout.txt` (must be 7 passed). Both are committed, not attached.
3. **Owner reads the copy** and signs or amends `13-human-approval-register.md`
   sections B–D.
4. **Decide A-01**: publish, retire DNS, or leave the three withdrawn hosts gated.
5. ~~Decide A-03: keep or retire the "… OS" product naming on public hosts.~~ **Taken
   and enforced** (Decision 2): public names are BEYU and BEYU Health/Finance/
   Agriculture/Ujenzi. What is left is copy, not policy — C-17 … C-20.
6. **Decide the sign-in** (§"The one surface this verdict excludes"): ship it as it
   is, or hold it for the redesign and the copy in C-17 … C-20. The naming violation
   is already closed; the framing is the owner's call.
7. Merge. Then, separately and with explicit approval, deploy.

## Reproducing the review

The public site is host-routed: `resolveCanonicalHost` returns `NEUTRAL` for any
hostname it does not recognise, so a preview URL shows the control-plane branch
rather than the public homepage. To review the real thing locally:

```bash
# 1. The site
BEYU_CANONICAL_DOMAIN=beyu.co.tz npx next dev -p 3210 -H 0.0.0.0

# 2. A six-line proxy that sends the canonical Host header to it
node -e '
const http=require("node:http");
http.createServer((q,s)=>{const p=http.request({host:"127.0.0.1",port:3210,path:q.url,method:q.method,
headers:{...q.headers,host:"beyu.co.tz"}},r=>{s.writeHead(r.statusCode,r.headers);r.pipe(s)});p.on("error",e=>{s.writeHead(502);s.end(String(e))});q.pipe(p)})
.listen(3211,"0.0.0.0")'

# 3. The capture report
node scripts/evidence/capture-public-surface.mjs --base http://127.0.0.1:3210 --host beyu.co.tz

# 4. The rendered-output confidentiality layer
BEYU_TEST_BASE_URL=http://127.0.0.1:3210 BEYU_TEST_CANONICAL_DOMAIN=beyu.co.tz \
  npx vitest run tests/security/public-surface-confidentiality.test.ts
```

The proxy is a review aid only. It is not part of the application and is not
committed.

## What this delivery did not do

* Did not merge, deploy, or touch production.
* Did not change DNS, Vercel settings, environment variables, secrets, the payment
  gateway or the authentication provider.
* Did not delete, disable or weaken any authorised internal function; the six
  withheld pages still exist and still work for authorised users.
* Did not weaken authentication, authorisation, tenant isolation, audit logging,
  rate limiting or security headers.
* Did not redraw, recolour, crop, merge or overwrite a protected brand asset.
* Did not invent a legal name, licence, location, acreage, project count, contract
  value, certification, ranking or coverage claim.
* Did not add a parallel framework, a second brand registry, a duplicate homepage,
  a paid service, a tracker or a new dependency to `package.json`.
