# PR #165 — public exposure verification

**Scope.** This is the independent check that the public boundary holds across
every anonymous surface PR #165 touches — not just the HTML pages. It answers one
question per row: *can an anonymous client obtain material that the institutional
owner has not approved for publication?*

**Governing rule.** **PUBLIC BY APPROVAL. PRIVATE BY DEFAULT.**
`src/lib/public-site-content.ts` is the register; `src/lib/public-surface-gate.ts`
is the enforcement; `tests/security/public-surface-confidentiality.test.ts` and
`tests/security/public-surface-access-preservation.test.ts` are the regression
locks.

**Commit under test** is recorded in
[`docs/public-experience/evidence/x10think-redesign/capture.json`](../public-experience/evidence/x10think-redesign/capture.json)
(`capturedAt`, and the workflow run carries the SHA).

---

## 1. Surfaces examined

| # | Surface | How it was examined | Result |
| --- | --- | --- | --- |
| 1 | **HTML body** of 9 approved + 6 withheld routes | fetched as an anonymous client with the canonical `Host`, scripts stripped, scanned for 15 forbidden terms | 9/9 approved served · 6/6 withheld `404` · 0 forbidden occurrences |
| 2 | **Metadata** (`<title>`, description, canonical, robots) | same fetch, tag-by-tag extraction | withheld routes publish nothing; approved routes publish only approved copy |
| 3 | **Open Graph / social card** | extracted from the same responses | same text as the page; no internal vocabulary |
| 4 | **JSON-LD** | `<script type="application/ld+json">` blocks extracted from `/` and scanned | present, scanned, clean |
| 5 | **`/sitemap.xml`** | fetched and parsed for `<loc>` entries | withheld routes listed: **none**; approved routes missing: **none** |
| 6 | **`/robots.txt`** | fetched, parsed **as directives** (not substring-matched) and read | withheld routes **not named**; internal namespaces **not disclosed**; sitemap referenced |
| 7 | **`/api/public/content`** | fetched anonymously | returns only `/public-content`-shaped rows, and fails closed when the database is unavailable; scanned clean |
| 7a | **`/sign-in`** on the apex, on a sector host, and on a withdrawn host (re-run after the sign-in redesign) | fetched anonymously, visible text scanned, `<h1>` read from the element | public name only, no internal product naming, no forbidden terms — and the redesign added no new exposure: it names the four **approved** sectors, the institution's values from `PUBLIC_VALUES`, and no destination the register withholds |
| 8 | **Server-rendered payload** (React flight data) | the capture strips `<script>` before scanning *because* the flight payload duplicates copy; the raw payload was also scanned in the earlier capture | clean |
| 9 | **Static JSON / public assets** | `public/brand/**` inventory; no institutional document is published as a static file | clean — only logos and sector imagery |
| 10 | **Image metadata** | sector imagery derived from the owner's reference; EXIF-stripped during derivation (`07-sector-imagery-provenance.md`) | no capture location, device or authoring data |
| 11 | **Route directories** | `/sectors` and the navigation bar are generated from the allowlist, not hand-listed | 4 sectors + institution + sign-in only |
| 12 | **Hostname routing** | 8 canonical hosts fetched with their own `Host` header | 5 approved hosts serve the public site; 3 withdrawn hosts serve a neutral `noindex` sign-in with no institutional naming |
| 13 | **Sign-in surface** | fetched and read | no control-plane strip, no catalogue description, no role directory; bootstrap identities are an explicit local opt-in (`BEYU_SHOW_BOOTSTRAP_IDENTITIES=1`) |
| 14 | **Error pages** | withheld route responses | the framework `404`; it names nothing and offers no "restricted" notice |
| 15 | **Cached responses** | response headers on public routes | `force-dynamic` + `no-store` on the API; no shared cache can serve a stale public page after a policy change |

Row numbering is the register the rest of this document refers to.

---

## 2. The forbidden-term register

The scan is **surface-specific**, not a repository-wide ban: internal vocabulary
is legitimate in private source, internal documentation and authenticated
application screens. Only the anonymous surfaces are scanned.

| Class | Terms |
| --- | --- |
| Ownership / institutional structure | `Family Trust` · `Holding Company` · `Country Holding` · `Family Office` · `BEYU Foundation` · `Foundation` |
| Platform internals | `NOELIA` · `HIVE` · `RBAC` · `ABAC` · `Row Level Security` · `TENANT ISOLATION` · `tenant-isolated` · `GlobalUserID` · `hash-chained` · `control plane` · `constitutional kernel` · `Global Campus` |
| Claim patterns | numeric patient/bed/facility/hectare/project figures · currency sums · `market-leading` · `ISO|IEC|LEED|EFQM \d{3,}` · `licensed by` · `accredited by` |

Two notes that matter for honesty:

* **`Foundation` is matched as the proper noun, and the homepage legitimately
  contains the word "foundation" once** — in "the foundation of a long-term
  institution", lower-case, inside the values copy. The scan is case-sensitive on
  purpose; a case-insensitive match would force the copy to avoid an ordinary
  English word.
* **The claim patterns are not "no numbers ever".** "Four sectors", "five values"
  and "three commitments" are structural counts the site is entitled to state. The
  patterns target *operational* figures — patients, beds, hectares, contract
  values — which the site asserts nowhere.

---

## 3. What the allowlist actually decides

| Property | Where | Verified by |
| --- | --- | --- |
| Deny by absence: a route not in `PUBLIC_SURFACE_REGISTER` is not public | `src/lib/public-site-content.ts` | `publicSurfaceStatus()` returns `WITHHELD_PENDING_APPROVAL` for the six |
| A page cannot become public by existing | `src/lib/public-surface-gate.ts` | gate called in body and metadata of all six |
| Metadata follows the same policy | `generateMetadata()` in each withheld page | confidentiality suite + rendered capture |
| New pages cannot appear accidentally in navigation | navigation is generated from `PUBLIC_SECTORS` / the allowlist, not hand-written | `tests/security/public-surface-access-preservation.test.ts` |
| Public components never receive the full institutional object | the homepage imports `PUBLIC_INSTITUTION`, `PUBLIC_SECTORS`, `PUBLIC_VALUES` — approved slices only | source inspection; no `operating-system-catalog` walk on any anonymous page |
| The public API cannot return unapproved rows | `/api/public/content` filters `classification = PUBLIC`, `status = PUBLISHED`, `published_at <= now()`, with RLS as the independent second gate | `src/app/api/public/content/route.ts` + the RLS suites in CI |

---

## 4. Findings

**No exposure was found on any anonymous surface.** The material that was exposed
before this PR is catalogued in
[`docs/public-experience/04-public-exposure-register.md`](../public-experience/04-public-exposure-register.md);
all 25 findings there are recorded as remediated, and the rendered evidence is the
capture report named above.

Findings *created by this review* — three, all closed:

| # | Finding | Severity | Resolution |
| --- | --- | --- | --- |
| E-01 | A withheld route answering `404` could still be advertised by `sitemap.xml` or confirmed by `robots.txt` — the same disclosure through another door | high if present | Both surfaces are now fetched, parsed and scanned by `capture-public-surface.mjs`; a listed withheld route or a named one in robots.txt **fails the capture** |
| E-02 | The announcement strip rendered skeletons on first paint, so a crawler or a no-JS visitor saw an empty section that looked broken | low (cosmetic, not a disclosure) | Server-read through the same governed predicates; the empty state is honest and styled |
| E-03 | The gate's own documentation claimed identity-independence without a test that pinned it | low (documentation risk) | `public-surface-access-preservation.test.ts` asserts the gate reads no session, cookie, header or principal |
| E-04 | `robots.txt` published internal capability namespaces — `/noelia/cognitive-core`, `/noelia/council`, `/noelia/world-model`, `/noelia/runtime`, `/hive` — every one of them already answering `404`, so the rules protected nothing and named things instead | **high** — an anonymous file listing internal modules is exactly the disclosure this PR exists to stop | `ROBOTS_DISALLOW_PREFIXES` split out of `PRIVATE_ROUTE_PREFIXES` (`src/lib/seo/public-route-policy.ts`); `robots.txt` now names ten harmless prefixes, and the capture fails if an internal namespace reappears |
| E-05 | The sign-in published internal product naming three times — the heading ("Authorised access to BEYU OS"), the form's accessible name, and the card subtitle on every sector host ("Sign in to Health OS — governed by BEYU OS") | **high** | `publicDestinationName()` (leaf module) + `tests/security/public-sign-in-naming.test.ts`; the capture scans `/sign-in` on the apex **and** on a sector host anonymously, and fails on a naming-rule hit |
| E-06 | Fixing the sign-in left the rest of the anonymous chrome naming the platform: `<meta name="application-name" content="BEYU OS">`, the logo's `alt="BEYU OS"`, the 404 copy ("This BEYU OS page could not be found", "BEYU OS home"), the sector nav's two aria-labels (`Health OS public navigation`, `Open Health OS navigation` — spoken aloud by a screen reader), and the sector directory cards, which printed the catalogue name and its internal headline ("Health OS — federated care operations…") | **high** — same class as E-05, on fourteen more strings | Discovery was the lesson: an instance-by-instance fix does not close a rule. `publicDestinationName()` now drives the nav labels, the "About …" link and the directory cards; the application name is "BEYU"; the 404 is institution-neutral; the logo is rendered with an explicit accessible name. `tests/security/public-sign-in-naming.test.ts` scans the public chrome for the rule (comments stripped), and the capture's forbidden register now carries `BEYU OS`, `Health OS`, `Finance OS`, `Agriculture OS`, `Ujenzi OS`, `Foundation OS`, `Family Office OS`, `Noelia OS`, so **every** captured surface fails on an "… OS" token, not just the sign-in |

E-04, E-05 and E-06 share a cause, and it is worth naming: **the register answers
"may this route be public?", not "what is this public route allowed to say?"** All
three surfaces were reachable and all three were outside the nine-route allowlist,
so nothing scanned them. E-05 and E-06 also share a second cause: the naming rule
was applied where a reviewer happened to look (a screenshot of the sign-in) rather
than to the whole shell at once. Both classes are now captured, and both are gated
by the rule rather than by the instances — the capture scans for the token, not for
the four strings that were reported.

---

## 5. What this verification does not cover

| Gap | Why | Where it is addressed |
| --- | --- | --- |
| The deployed production hostnames | This delivery never deploys; `.vercel.app` previews are outside this sandbox's network | After deploy: rerun `capture-public-surface.mjs` against the production host |
| Search-engine index contents | Requires Search Console / Bing access | Owner action, register §C X-06 |
| Internet Archive / third-party caches of the *old* pages | Outside the repository | Owner action; note that unknown third-party copies of previously public pages cannot be recalled by this PR |
| The sign-in's **copy** (register C-17 … C-22) | It is institutional wording awaiting the owner's signature, not a confidentiality matter | `13-human-approval-register.md` §Decision 3b; `pr-165-visual-review-report.md` §7a |
| Authenticated data boundaries (RLS, tenant isolation) | Needs PostgreSQL | The repository's DB-backed CI job |
| Binary asset content beyond metadata | Images are inventoried and provenance-recorded | `03-brand-and-asset-inventory.md`, `07-sector-imagery-provenance.md` |

---

## 6. Conclusion

* Every anonymous surface this PR touches was fetched as an anonymous client and
  read: **no withheld material, in any channel**.
* The sign-in redesign changes **presentation only**. It reads its copy from the
  same approved registers the public pages use (`PUBLIC_SECTORS`,
  `PUBLIC_VALUES`, `publicDestinationName()`), authenticates through the same
  single form, and was re-fetched on all four host kinds after the change: nothing
  it now prints names a withheld destination, an internal product or an
  unapproved capability.
* The two channels that could silently republish a withheld route — sitemap and
  robots — are now **measured and gated**, not assumed.
* The boundary is enforced server-side and locked by **112 assertions** across three
  suites: 56 confidentiality, 36 access preservation, 20 public naming (the sign-in
  heading, the form's accessible name and default, the catalogue sub-line, the robots
  prefix split, and the public chrome — tab title, alt text, 404 copy, nav aria-labels
  and directory cards).
