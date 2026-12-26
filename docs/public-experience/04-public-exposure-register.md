# 04 — Public exposure register

Every disclosure found on an anonymously reachable surface, severity-classified,
with the remediation actually applied in this branch.

**Classification.** Severity is about *what an anonymous visitor can conclude*, not
about whether a record was breached.

* **S1 Critical** — publishes the ownership/stewardship architecture, or an
  internal security control designed to be private.
* **S2 High** — publishes internal platform vocabulary or topology; confirms the
  existence of a withheld institution.
* **S3 Medium** — metadata/keyword/indexing disclosure, or internal vocabulary in
  a description a crawler stores.
* **S4 Low** — inconsistency or ambiguity with no meaningful disclosure alone.

Measurements below were taken from the running site with HTML fetched and
`<script>` payloads stripped, so they reflect what a human reads.

## S1 — Critical

| # | Surface | Finding (measured) | Remediation |
| --- | --- | --- | --- |
| C-01 | `/family-office` | Public page naming the private stewardship capability **11×** | Route withheld; `404` from body **and** `generateMetadata()` |
| C-02 | `/sectors` | An eight-destination directory: **Family Office 6×, Foundation 6×, Noelia 7×, HIVE 2×, RBAC, ABAC, Row Level Security** | Rebuilt as a four-sector directory with the reference imagery |
| C-03 | `/foundation` | Public page for the separately governed nonprofit institution (**3×** naming it) | Route withheld; `404` |
| C-04 | `/noelia` | Public page describing the governed-intelligence design (**NOELIA 3×, HIVE 2×**) | Route withheld; `404` |
| C-05 | `/governance` | The ownership chain (trust → holding → country holdings → sector OpCos) plus RBAC/ABAC/MFA/Row Level Security/Segregation of Duties | Route withheld; `404` |
| C-06 | `/ecosystem` | Internal platform topology | Route withheld; `404` |
| C-07 | `/innovation` | HIVE orchestration (**4×**) | Route withheld; `404` |

## S2 — High

| # | Surface | Finding | Remediation |
| --- | --- | --- | --- |
| H-01 | `foundation.`, `familyoffice.`, `noelia.` hosts | Full public homepages (167 KB each): "BEYU Foundation" **23×**, "Family Office" **27×**, "Noelia"/"HIVE" **9×/7×** | Withdrawn from public presentation; hosts serve the institutional sign-in with `noindex, nofollow, nocache` and neutral metadata |
| H-02 | `/about` | "BEYU Foundation **3×**, NOELIA **3×, HIVE 2×**, Row Level Security, permission, Segregation of Duties" | Page rewritten to purpose, four sectors and five values |
| H-03 | `/security` | Row Level Security (with `ENABLE`/`FORCE` SQL), tenant isolation, MFA, Segregation of Duties | Rewritten as *commitments* with no implementation detail |
| H-04 | `/sign-in` (all hosts) | Trust strip: `GOVERNED BY BEYU OS / ZERO TRUST / RBAC + ABAC / TENANT ISOLATION / HASH-CHAINED AUDIT` | Replaced with `AUTHORISED ACCESS ONLY / INDIVIDUAL ACCOUNTS / RECORDED DECISIONS / HUMAN ACCOUNTABILITY` |
| H-05 | `/sign-in`, sector hosts | The internal catalogue's `description` and `highlights` rendered verbatim ("Global constitutional control plane, enterprise kernel and governed intelligence layer…") | Public surfaces no longer render catalogue copy |
| H-06 | `/our-story` | "constitutional kernel", separation of commercial execution / family stewardship / nonprofit benefit | Rewritten to institutional philosophy without the structures |
| H-07 | `/terms` | "sister organization BEYU Foundation workspaces", a "Governed Intelligence (NOELIA)" clause, Segregation of Duties | Rewritten: scope, authorised access, automated assistance |
| H-08 | Sector destination pages | Internal platform vocabulary (tenant isolation, RBAC/ABAC, kernel, classification tiers, session federation) | All four sector homepages rewritten in sector language |
| H-09 | `/sign-in` (non-production) | A named internal role directory on a public form (`family@beyu.os` — "Family Office Principal", etc.), gated only by `NODE_ENV !== "production"` | Now an explicit local opt-in (`BEYU_SHOW_BOOTSTRAP_IDENTITIES=1`); role labels genericised; empty everywhere else including previews |

## S3 — Medium

| # | Surface | Finding | Remediation |
| --- | --- | --- | --- |
| M-01 | `/sectors` metadata | Description enumerated the eight destinations by name | Description now names the four sectors |
| M-02 | `layout.tsx`, `seo-registry.ts`, `/about`, `/terms` | "constitutional enterprise operating ecosystem" in titles, descriptions, keywords | Removed from every metadata string |
| M-03 | `public-route-policy.ts`, `sitemap.ts` | Six withheld routes were in the approved SEO policy and therefore in the sitemap | Removed from the policy; the sitemap is built from the policy only |
| M-04 | `/privacy` | "tenant-isolated" | Rewritten as a privacy principle |
| M-05 | Withheld hosts' metadata | `<title>BEYU Foundation</title>` etc. on a page that only offers sign-in | Non-approved destinations receive `NEUTRAL` metadata: no title override, no description, no social card, hard noindex |

## S4 — Low / informational (accepted, with reasons)

| # | Surface | Finding | Decision |
| --- | --- | --- | --- |
| L-01 | `/sign-in` | Thematic phrase "Sign in to the control plane" | Changed to "Sign in to BEYU"; the phrase is internal vocabulary and the change is cheap |
| L-02 | Destination pages | `DESTINATION_TYPE_LABEL` values ("Constitutional control plane", "Nonprofit sister organization") | Replaced on public surfaces by `publicDestinationClassLabel()` → "The institution" / "Sector" |
| L-03 | `/sign-in` | The label "Step-up code (MFA)" | **Retained.** It labels a control the visitor must use; it discloses no architecture. Removing it would make the form harder to understand for the person it serves |
| L-04 | Product naming | "Health OS", "Finance OS", "Agriculture OS", "Ujenzi OS" remain in host titles and destination names | **Retained, flagged.** These are established product names, not architecture. Owner may wish to review — see `13-human-approval-register.md` |
| L-05 | `sitemap.xml`, `robots.txt` | Withheld routes were listed | Now structurally impossible: both are generated from the approved policy |

## Post-remediation measurement

Re-run of the same instrument against this branch (see
`evidence/x10think-redesign/capture-report.md`):

* Approved routes served: **9/9**
* Withheld routes returning `404`: **6/6**
* Withdrawn hostnames serving the sign-in with noindex: **3/3**
* Forbidden-term occurrences on every captured surface: **0**
