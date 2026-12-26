# 13 — Human approval register

Nothing in this section is wrong; everything in it needs a human signature before
it is treated as final. Wording is the owner's to approve, and three structural
decisions are not an engineer's to make.

## A. Structural decisions

| # | Decision | Options | Recommendation |
| --- | --- | --- | --- |
| A-01 | Public presence of the three withdrawn destinations | (a) publish each with its own approved content (b) retire the DNS records (c) leave gated and unindexed indefinitely | (c) now, then (a) or (b) deliberately |
| A-02 | Whether the sector pages state the institution's ownership at all | none / a one-line "BEYU is a Tanzanian institution" | keep "none" |
| A-03 | Whether to keep the product names "Health OS", "Finance OS", "Agriculture OS", "Ujenzi OS" on public hosts | keep / rename to "BEYU Health", "BEYU Finance", … | keep for now; revisit with brand |
| A-04 | Sector photography | accept the 221×72 native crops / supply high-resolution originals | supply originals |

## B. Homepage copy (highest visibility — sign or amend)

| # | String | File |
| --- | --- | --- |
| B-01 | "Bridging Care. *Building Trust.*" (hero) | `src/app/page.tsx` |
| B-02 | The hero lede — one sentence on who BEYU serves and how | `src/app/page.tsx` |
| B-03 | "One Institution. Four Sectors. One Standard of Care." | `src/app/page.tsx` |
| B-04 | "Four sectors, one institution · Care-led and community-rooted · Accountable by design" | `src/app/page.tsx` |
| B-05 | The five values: Trust, Care, Integrity, Innovation, Impact, with statements and details | `src/lib/public-site-content.ts` |
| B-06 | The institutional introduction (`PUBLIC_INSTITUTION.lead` / `.body`) | `src/lib/public-site-content.ts` |
| B-07 | The four destination facts ("CARE-LED SERVICE", "PROFESSIONAL STANDARDS", "ACCOUNTABLE OPERATION", "HUMAN DECISION-MAKING") | `src/app/destination-homepage.tsx` |

## C. Sector copy (four sectors × three sections × four areas)

| # | Surface | File |
| --- | --- | --- |
| C-01 | Health — promise, mission, 12 areas, 3 notices | `src/lib/destination-homepages.ts` |
| C-02 | Finance — same shape, including the notice that this is not an offer of financial services | `src/lib/destination-homepages.ts` |
| C-03 | Agriculture — same shape, including "no acreage/volume/coverage claims" | `src/lib/destination-homepages.ts` |
| C-04 | Ujenzi — same shape, including "no project list/contract values/licence claims" | `src/lib/destination-homepages.ts` |
| C-05 | The four sector names, categories and one-line descriptions | `src/lib/public-site-content.ts` |

## D. Institutional pages

| # | Surface | What to review |
| --- | --- | --- |
| D-01 | `/about` | Purpose, "how we hold ourselves to account", the four sectors, the five values |
| D-02 | `/our-story` | The three narrative sections and the three "convictions" |
| D-03 | `/security` | The five public commitments, and the deliberate statement that implementation detail is not published |
| D-04 | `/privacy` | The privacy principle and the public-visitor paragraph |
| D-05 | `/terms` | Scope, authorised access, automated assistance |
| D-06 | `/contact` | The official contact details (+255 615 766 716 · info@beyu.co.tz · Dar es Salaam, Tanzania) |

## E. Already decided in this delivery (recorded for visibility)

| # | Decision | Rationale |
| --- | --- | --- |
| E-01 | Withhold six routes and three destination hosts pending approval | "PUBLIC BY APPROVAL. PRIVATE BY DEFAULT." |
| E-02 | 404 rather than redirect or a "restricted" notice | A notice confirms the material exists |
| E-03 | Remove the security-architecture trust strip from the sign-in | Publishing a defensive design adds no verifiable assurance and gives an attacker a map |
| E-04 | "Sign in to BEYU" replaces "Sign in to the control plane" | Internal architecture vocabulary on a public page |
| E-05 | Bootstrap identities become a local opt-in | A preview deployment was publishing a named internal role directory |
| E-06 | Keep "Step-up code (MFA)" as a form label | It labels a control the visitor must use; it discloses nothing architectural |
| E-07 | Do not delete the withheld pages | Institutional record and authorised internal functionality are preserved |
