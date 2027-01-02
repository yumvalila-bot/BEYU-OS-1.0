# 13 — Human approval register

**Nothing on this page is an engineering question. Everything on it needs the
owner's signature before it is treated as final.**

This register separates three kinds of decision that were previously mixed
together, because mixing them is how a technical default becomes an unexamined
institutional fact:

| Section | Kind | Who can close it |
| --- | --- | --- |
| **A** | Technically completed and evidenced | Engineering — already closed, listed for visibility |
| **B** | Institutional decisions only the owner can make | BEYU ownership |
| **C** | External configuration actions outside the repository | BEYU ownership + operations |

Section B is the reason the verdict cannot be "READY TO PUBLISH": the site is
built, measured and safe, but four decisions about *what BEYU says about itself*
are not an engineer's to make.

---

## A. Technically completed (evidenced, not requiring a signature)

| # | Item | Evidence |
| --- | --- | --- |
| A-01 | The public allowlist is the single source of approved public surfaces, and unknown routes are denied by absence | `src/lib/public-site-content.ts`, `tests/security/public-surface-confidentiality.test.ts` |
| A-02 | Six superseded public routes answer `404` from body **and** metadata | 6/6 in `evidence/x10think-redesign/capture-report.md`; `tests/security/public-surface-access-preservation.test.ts` |
| A-03 | The three withdrawn hostnames serve a neutral, `noindex` institutional sign-in with no institutional naming | 3/3 in `capture-report.md` |
| A-04 | No forbidden institutional or platform term appears on any anonymous surface | 0 occurrences across 15 routes/hosts; sitemap, robots, feed and JSON-LD scanned too — `capture-report.md` |
| A-05 | The capability behind every withheld page still exists and is still guarded | `tests/security/public-surface-access-preservation.test.ts`, `pr-165-authorized-access-verification.md` |
| A-06 | WCAG 2.2 AA: axe-core returns zero violations on every approved surface, both colour schemes, mobile and desktop | `evidence/x10think-redesign/axe-and-layout.txt` (7/7) |
| A-07 | Rendered layout at nine viewports: no overflow, no clipped content, globe undistorted, Madagascar present | `evidence/x10think-redesign/screenshot-matrix.md` (90/90) |
| A-08 | Screenshots of the implemented site at the review viewports | `evidence/pr-165-final/` + `pr-165-screenshot-manifest.md` |
| A-09 | Regression integrity: failure-level comparison against the base commit | `docs/quality/pr-165-regression-analysis.md` |
| A-10 | No production change of any kind | PR body; this register §C |

A-01 to A-10 are closed. They are listed so the owner can see what is already
true and does not have to take an engineer's word for it.

---

## B. Institutional decisions requiring the owner's approval

### Decision 1 — The three withdrawn hostnames

**Question.** `foundation.beyu.co.tz`, `familyoffice.beyu.co.tz` and
`noelia.beyu.co.tz` currently resolve to a neutral institutional sign-in with
`noindex, nofollow, nocache` and no institutional naming. What is their status?

**Recommended interim policy — remain gated.**

| Hostname | Interim treatment | What it means in practice |
| --- | --- | --- |
| `foundation.beyu.co.tz` | **Remain gated** | Resolves; publishes nothing; offers the institutional sign-in |
| `familyoffice.beyu.co.tz` | **Remain gated** | As above |
| `noelia.beyu.co.tz` | **Remain gated** | As above |

This is an **interim** policy, not a decision to retire. Nothing has been done to
DNS, certificates, mail routing or any integration, and this delivery does not
change them.

**Decision process for a later, deliberate choice.** Before any hostname is
retired or republished, the owner needs answers to:

1. **Existing integrations** — does any partner, portal, API client or single
   sign-on flow begin at that hostname?
2. **Certificates** — what is issued for the name, by whom, and when does it
   expire?
3. **Email and service dependencies** — is the domain used for mail (SPF/DKIM/
   DMARC, transactional senders) or for any hosted service?
4. **Historical links** — what printed material, tender documents, business
   cards, contracts or press references point at it?
5. **Ownership** — which legal entity or organ is the registrant of record?
6. **Business continuity** — if the name stops resolving, what breaks for whom,
   and who answers the telephone?
7. **Legal and institutional obligations** — Tanzanian company, nonprofit and
   data-protection obligations that attach to the published name; for the
   Foundation, the nonprofit disclosure regime that applies to it specifically.

**Why not just retire them now.** Retiring a hostname is cheap to say and
expensive to undo: certificates, mail, integrations, printed references and
search history all outlive the decision, and none of those consequences are
visible from inside a repository.

**Owner signature:** ☐ approved as recommended · ☐ different treatment (state
below) · ☐ defer

---

### Decision 2 — Public sector naming

**Question.** The internal operating platforms are called *Health OS*, *Finance
OS*, *Agriculture OS*, *Ujenzi OS*, and the repository is *BEYU OS 1.0*. What does
the public website call them?

**Recommended public brand names.**

| Public name | Internal platform | Does the public name appear on the site today? |
| --- | --- | --- |
| **BEYU Health** | Health OS | yes |
| **BEYU Finance** | Finance OS | yes |
| **BEYU Agriculture** | Agriculture OS | yes |
| **BEYU Ujenzi** | Ujenzi OS | yes |

**The principle being recommended:** an internal platform name is an engineering
identifier, not a product promise. "Health OS" tells a visitor that BEYU has
software; "BEYU Health" tells them BEYU serves healthcare. The first is a fact
about the institution's tooling that the public does not need; the second is the
institutional statement the site exists to make.

**What this PR already does.** The public surfaces use the sector names and do
not use the "… OS" suffix anywhere a visitor can see. The repository, the code
identifiers, the internal documentation and the authenticated application keep
their existing names — this is a public-naming decision, not a rename.

**What the owner is being asked.** (a) confirm the four public names; (b) say
whether the "… OS" naming may appear publicly at all; (c) say whether the
institutional wordmark ever carries "OS".

**Owner signature:** ☐ approved as recommended · ☐ different names (state below) ·
☐ defer

---

### Decision 3 — The proposed public copy

**Question.** Every sentence a visitor reads is proposed prose written to be true
and non-claiming. It is not the owner's words. Which of it may BEYU say?

**The statements that carry the most weight, and what each is claiming:**

| # | Proposed wording (verbatim) | Where | Intended public meaning | Evidence for the claim | Legal / commercial exposure | Status |
| --- | --- | --- | --- | --- | --- | --- |
| C-01 | "Bridging Care. *Building Trust.*" | homepage hero, site-wide motto | the institution's purpose in five words | an institutional self-description, not a factual claim | none identified; it is the existing motto | ☐ approve |
| C-02 | "Connecting healthcare, finance, agriculture and infrastructure to advance sustainable development and create lasting value." | homepage hero lede | who BEYU serves and why | describes sectors of activity; claims no metric | "sustainable development" and "lasting value" are aspirational; no figure is asserted | ☐ approve |
| C-03 | "One Institution. Four Sectors. One Standard of Care." | homepage, `/sectors` | a single institution with four sector practices under one standard | structural statement; no metric | none identified | ☐ approve |
| C-04 | "Headquartered in Dar es Salaam, Tanzania" | homepage, `/about`, footer, `/contact` | registered/operating location | owner's provided contact details | a location claim; must match the registered address | ☐ approve |
| C-05 | "An African institution built for long-term stewardship across healthcare, finance, agriculture and infrastructure." | homepage | scope of activity | structural, no metric | none identified | ☐ approve |
| C-06 | Values: Trust, Care, Integrity, Innovation, Impact — each with a statement and a detail line | homepage, `/about` | the five commitments | self-description | none identified | ☐ approve |
| C-07 | Health: "Care services and healthcare operations built around dignity, safety and continuity of care for the people and communities we serve." | `health.beyu.co.tz` | what the Health sector does | activity description; no patient, bed or facility figure | no clinical, licensing or accreditation claim is made | ☐ approve |
| C-08 | Finance: "Financial solutions grounded in disciplined stewardship, transparent reporting and the long view that responsible finance requires." | `finance.beyu.co.tz` | what the Finance sector does | activity description | **must not read as an offer of financial services**; the page carries an explicit notice that it is not one. Legal review recommended where regulated activity is implied | ☐ approve |
| C-09 | Agriculture: "Agriculture and agribusiness developed for food security, dependable value chains and lasting livelihoods across the region." | `agriculture.beyu.co.tz` | what the Agriculture sector does | activity description; **no acreage, tonnage, volume or coverage figure** | "across the region" is a geographic scope statement, not a market-share claim; confirm it is intended | ☐ approve |
| C-10 | Ujenzi: "Construction and infrastructure delivered to endure — engineered for the communities, economies and generations that depend on them." | `ujenzi.beyu.co.tz` | what the Ujenzi sector does | activity description; **no project list, contract value or licence claim** | a contractor registration/licence regime may apply to public-facing construction advertising in Tanzania; confirm with counsel before publication | ☐ approve |
| C-11 | "Institutional partnerships, supplier enquiries and career questions all begin with the official contact channel." | `/sectors`, `/contact` | how to reach the institution | process description | none identified | ☐ approve |
| C-12 | "Partner with BEYU for healthier communities, dependable food systems, sound infrastructure and financial solutions that hold their value over time." | homepage engagement card | an invitation to partner | invitation; no metric | "financial solutions that hold their value over time" borders on an investment-performance implication; consider softening | ☐ approve or amend |
| C-13 | The `/security` page: five public commitments, and the deliberate statement that implementation detail is not published | `/security` | what BEYU commits to publicly, and what it will not describe | commitments, not capabilities | committing publicly to a security posture creates an expectation; confirm the commitments are operationally true | ☐ approve |
| C-14 | `/privacy`, `/terms` | public pages | how visitor data is treated; the terms of use of the public site | drafted from the site's actual behaviour (no trackers, no accounts on public pages) | **legal review of both texts is recommended before publication**; they are not legal advice and are not marked as legally reviewed | ☐ approve · ☐ send to counsel |
| C-15 | The four explicit "this page does not claim…" notices on each sector page | all four sector destinations | states what the page deliberately does not assert (no licence, no accreditation, no coverage, no project list) | matches the site's own content | none identified; these notices are protective and are recommended to remain | ☐ approve |

### Decision 3b — The sign-in surface (added after the rendered review)

The sign-in was **not** part of the redesign, and a screenshot of it is what found
the last public-surface defect of this delivery
(`pr-165-visual-review-report.md`, §7). The naming violation is fixed in code; the
copy and the surface still need the owner.

| # | Where | What it says today | Problem | Proposal | Status |
| --- | --- | --- | --- | --- | --- |
| C-16 | `www/sign-in` and every sector host | ~~"Authorised access to BEYU OS"~~ | internal product name on an anonymous page | changed to "Authorised access to BEYU" / "… to BEYU Health" etc. — **no signature needed, it now matches Decision 2** | ✅ done |
| C-17 | Sign-in headline and quote banner | "Bridging Care. Building Trust. Transforming Healthcare for Generations." and "A legacy of trust. A future of better health." | describes a hospital, not the institution; wrong on the Finance, Agriculture and Ujenzi doors | "Bridging Care. Building Trust." alone, with a line naming the destination | ☐ approve · implemented as proposed |
| C-18 | Sign-in eyebrow | "HEALTHCARE ● GOVERNANCE ● TRUST ● INNOVATION" | three of the four are not sectors; the fourth is missing | "BEYU HEALTH · FINANCE · AGRICULTURE · UJENZI" (institution) or the destination's own name (sector hosts) | ☐ approve · implemented as proposed |
| C-19 | Sign-in capability band | "AI Powered Insights", "Cloud Native", "Connected Ecosystem" | platform marketing claims on an anonymous door; not in the approved vocabulary | remove the labels, keep the artwork, or remove the band | ☐ approve · implemented as proposed |
| C-20 | Sign-in pillars | five pillars whose copy is health-specific ("Shaping a healthier environment") | same as C-17 | reuse the approved values copy (C-06 … C-10) | ☐ approve · implemented as proposed |
| C-21 | Homepage institution band caption | "Institutional headquarters · Dar es Salaam, Tanzania", beside an illustration | reads as a photograph of a building the institution may not occupy | "Illustrated impression" added to the caption, or a real photograph | ☐ approve · implemented as proposed |
| C-22 | Footer contact label | "Investor contact" | may invite enquiries a private institution does not want | "Institutional enquiries" | ☐ approve or keep · implemented as proposed |

**Why these are listed separately.** C-01 … C-15 were signed off as *the redesign's*
copy. C-16 … C-22 are copy the redesign either inherited or newly exposed. Grouping
them apart means the first signature is not silently extended to text nobody
reviewed.

**What "implemented as proposed" means, and what it does not.** Each row above has
been built exactly as the Proposal column describes, so the owner reviews the
rendered page rather than an intention. It does **not** mean approved: the row
stays ☐ until BEYU signs it, and no verdict in this package treats the copy as
final. Where the proposal was implemented, and where to look:

| # | Implemented in | Rendered on | Locked by |
| --- | --- | --- | --- |
| C-17 | `src/app/login-surface.tsx` (`LoginHero`) | the motto alone, with the door's public name beneath it | `tests/sector-domains/login-surface-reference.test.ts` §B |
| C-18 | `src/app/login-surface.tsx` (default eyebrow), `src/app/governed-sign-in.tsx` (sector hosts) | the four sectors at the apex, the host's own name on a sector door | same, §B; `tests/security/public-sign-in-naming.test.ts` |
| C-19 | `src/app/login-surface.tsx` (`LoginInstitutionalBand`) | the six labels and the drawn campus are gone; the four sectors and their categories take their place | same, §B (retired-string list) |
| C-20 | `src/app/login-surface.tsx` (`BEYU_LOGIN_PILLARS` = `PUBLIC_VALUES`) | the five approved values, verbatim | same, §B |
| C-21 | `src/app/page.tsx`, `src/app/globals.css` (`.beyu-x10-about-caption-note`) | "Illustrated impression" beneath the headquarters caption | `tests/homepage/enterprise-digital-experience.test.ts` |
| C-22 | `src/app/login-surface.tsx` (band footer) | "Institutional enquiries" in place of a generic contact route | `tests/sector-domains/login-surface-reference.test.ts` §B |

One deliberate deviation from the letter of C-19: the proposal offered "remove the
labels, keep the artwork" as an option. The artwork was a **hospital** campus — the
same defect as C-17, one layer down — so the band itself was replaced rather than
stripped. If the owner wants that illustration kept, it needs a figure that is not
a hospital, which is a new commission, not a revert.

**What the owner is not being asked.** The owner is not being asked to certify
that every sentence is legally perfect. The owner is being asked: *is this what
BEYU wants to say, and is it true?*

**Owner signature (per row, in the Status column):** ☐

---

### Decision 4 — The Foundation's public presence

**Question.** `foundation.beyu.co.tz` and the `/foundation` page are withheld.
What is the Foundation's public identity going forward?

**Recommendation: maintain the Foundation's independence. Do not present it as a
commercial sector or a subsidiary of the operating business.**

Reasons this is the recommendation, stated plainly:

* A nonprofit's public communication carries obligations a commercial site does
  not: charitable-status disclosure, separate governance, and in many
  jurisdictions a prohibition on implying that donations or grants support the
  commercial entity (or the reverse).
* Grouping the Foundation with Health, Finance, Agriculture and Ujenzi would say
  "five sectors of one business", which is not what a nonprofit is.
* The Foundation's own approval is required for anything that describes it — this
  register cannot supply it, because it is a different organ with its own
  governance.

**Therefore:** the Foundation stays gated, unindexed and unnamed on the group
site; any future public presence is a separate, independently approved piece of
work with its own review.

**Owner signature:** ☐ approved as recommended · ☐ Foundation to be presented
differently (state below) · ☐ defer

---

## C. External configuration decisions (outside this repository)

Listed so that nobody assumes these were done. **None of them has been done**, and
none of them should be done from a pull request.

| # | Decision | Owner action required | Why it is not in this PR |
| --- | --- | --- | --- |
| X-01 | Publish the site to production | Merge + deploy, after §B is signed | Deployment is prohibited for this delivery |
| X-02 | DNS for the three withdrawn hostnames | Decide per Decision 1; change DNS only after | DNS is production infrastructure |
| X-03 | TLS certificates for the withdrawn names | Review validity and renewal ownership | Certificate management is operational |
| X-04 | Vercel project settings for the canonical hosts | Confirm domain assignments and redirects | Production configuration |
| X-05 | Environment variables and secrets | Confirm the production set is complete for the public site | Secrets are never handled in a PR |
| X-06 | Search-engine properties (Search Console / Bing) | Submit the sitemap after deploy; request removal only if a withdrawn URL was ever indexed | External service |
| X-07 | Mail routing on the withdrawn domains | Confirm nothing depends on it before any retirement | Operational |
| X-08 | Legal review of `/privacy` and `/terms` | Commission review before publication | Legal, not engineering |
| X-09 | Regulated-activity review of the Finance and Ujenzi copy | Confirm no licensing implication (C-08, C-10) | Legal/regulatory |
| X-10 | Accessibility sign-off by a human reviewer | Screen-reader pass on the published site | A person must do it; see `12-risk-register-and-remediation.md` |

---

## Appendix 1 — Homepage copy inventory (for signing Decision 3)

| # | String | File |
| --- | --- | --- |
| B-01 | "Bridging Care. *Building Trust.*" (hero) | `src/app/page.tsx` |
| B-02 | The hero lede — one sentence on who BEYU serves and how | `src/app/page.tsx` |
| B-03 | "One Institution. Four Sectors. One Standard of Care." | `src/app/page.tsx` |
| B-04 | "Four sectors, one institution · Care-led and community-rooted · Accountable by design" | `src/app/page.tsx` |
| B-05 | The five values: Trust, Care, Integrity, Innovation, Impact, with statements and details | `src/lib/public-site-content.ts` |
| B-06 | The institutional introduction (`PUBLIC_INSTITUTION.lead` / `.body`) | `src/lib/public-site-content.ts` |
| B-07 | The four destination facts ("CARE-LED SERVICE", "PROFESSIONAL STANDARDS", "ACCOUNTABLE OPERATION", "HUMAN DECISION-MAKING") | `src/app/destination-homepage.tsx` |
| B-08 | The engagement card — "Join Our Journey" and its paragraph | `src/app/page.tsx` |
| B-09 | The announcement strip's empty state — "No public announcements published yet" and its explanation | `src/components/public-news-events.tsx` |

## Appendix 2 — Sector copy inventory

Numbered `S-`, not `C-`: the copy items that need a signature are `C-01 … C-22` in
§B, and reusing that prefix here would make "C-03" ambiguous inside the one
document whose purpose is itemised approval. These rows are pointers to the text,
not items to sign individually.

| # | Surface | File |
| --- | --- | --- |
| S-01 | Health — promise, mission, 12 areas, 3 notices | `src/lib/destination-homepages.ts` |
| S-02 | Finance — same shape, including the notice that this is not an offer of financial services | `src/lib/destination-homepages.ts` |
| S-03 | Agriculture — same shape, including "no acreage/volume/coverage claims" | `src/lib/destination-homepages.ts` |
| S-04 | Ujenzi — same shape, including "no project list/contract values/licence claims" | `src/lib/destination-homepages.ts` |
| S-05 | The four sector names, categories and one-line descriptions | `src/lib/public-site-content.ts` |

## Appendix 3 — Institutional pages

| # | Surface | What to review |
| --- | --- | --- |
| D-01 | `/about` | Purpose, "how we hold ourselves to account", the four sectors, the five values |
| D-02 | `/our-story` | The three narrative sections and the three "convictions" |
| D-03 | `/security` | The five public commitments, and the deliberate statement that implementation detail is not published |
| D-04 | `/privacy` | The privacy principle and the public-visitor paragraph |
| D-05 | `/terms` | Scope, authorised access, automated assistance |
| D-06 | `/contact` | The official contact details (+255 615 766 716 · info@beyu.co.tz · Dar es Salaam, Tanzania) |

## Appendix 4 — Decisions already taken inside this delivery (for visibility)

| # | Decision | Rationale |
| --- | --- | --- |
| E-01 | Withhold six routes and three destination hosts pending approval | "PUBLIC BY APPROVAL. PRIVATE BY DEFAULT." |
| E-02 | 404 rather than redirect or a "restricted" notice | A notice confirms the material exists |
| E-03 | Remove the security-architecture trust strip from the sign-in | Publishing a defensive design adds no verifiable assurance and gives an attacker a map |
| E-04 | "Sign in to BEYU" replaces "Sign in to the control plane" | Internal architecture vocabulary on a public page |
| E-05 | Bootstrap identities become a local opt-in | A preview deployment was publishing a named internal role directory |
| E-06 | Keep "Step-up code (MFA)" as a form label | It labels a control the visitor must use; it discloses nothing architectural |
| E-07 | Do not delete the withheld pages | Institutional record and authorised internal functionality are preserved |
| E-08 | Public names are sector names, never "… OS" | See Decision 2 |
| E-09 | The Foundation is not presented as a sector or subsidiary | See Decision 4 |
