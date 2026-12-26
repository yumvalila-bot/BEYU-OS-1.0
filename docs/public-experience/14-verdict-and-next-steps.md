# 14 — Verdict and next steps

## Verdict

> ## CONDITIONALLY READY FOR HUMAN REVIEW

Not BLOCKED: the work exists, compiles, lints, and is evidenced; the confidentiality
objective is met and mechanically enforced.

Not READY: two things cannot be claimed from this environment, and one of them is a
release gate.

## Why "conditionally"

**Condition 1 — rendered verification (blocking).**
No browser can run here. The nine viewports have not been rendered, no axe-core
scan has been executed, and no screenshots exist. The Playwright spec is updated
and waiting; until it runs, nobody can say the redesign looks right at 320px or
passes WCAG 2.2 AA.
→ `09-accessibility-responsive-validation.md`, `evidence/x10think-redesign/screenshot-manifest.md`

**Condition 2 — the owner's words (non-blocking, but must precede publication).**
The hero copy, the four sector descriptions and the rewritten institutional pages
are proposed prose. They are drafted to be true and non-claiming, but they are not
the owner's.
→ `13-human-approval-register.md`

## What is done and defensible

| Area | State |
| --- | --- |
| Public exposure register | 25 findings classified S1–S4, each with its remediation; 0 forbidden terms remain on any anonymous surface |
| Confidentiality enforcement | Allowlist + server gate + 56 regression tests, three layers |
| Public information architecture | One institution, four sectors, nine routes, five host presentations |
| Hero | Africa-centred generated globe, Madagascar visible, Dar es Salaam marked, official mark unmodified |
| Sector imagery | Original crops from the owner's reference, provenance recorded, sources untouched |
| Copy remediation | Seven pages rewritten; internal vocabulary removed from every anonymous surface |
| Sign-in surface | Internal control-plane strip, catalogue description and role directory removed |
| SEO | Withheld routes out of the policy and the sitemap; withdrawn hosts neutral + noindex |
| Type check | 0 errors |
| Lint | 0 errors, 1 pre-existing warning |
| Brand provenance | `brand:check` passes |
| Tests | Baseline compared like-for-like; no regressions; net new passing tests |
| Delivery | One pull request. No merge, no deploy, no DNS, no env, no secrets |

## The shortest path to READY

1. **Run the browser gate** on a machine with Chromium:
   ```bash
   npx playwright install chromium
   BEYU_TEST_CANONICAL_DOMAIN=beyu.co.tz BEYU_TEST_BASE_URL=http://127.0.0.1:3100 npm run test:browser
   ```
   Fix anything it reports, then re-run. This converts Condition 1 from unknown to
   known either way.
2. **Capture the screenshots** at the nine viewports into
   `evidence/x10think-redesign/` (`screenshot-manifest.md` has the exact matrix).
3. **Owner reads the copy** and signs or amends `13-human-approval-register.md`
   sections B–D.
4. **Decide A-01**: publish, retire DNS, or leave the three withdrawn hosts gated.
5. **Decide A-03**: keep or retire the "… OS" product naming on public hosts.
6. Merge. Then, separately and with explicit approval, deploy.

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
