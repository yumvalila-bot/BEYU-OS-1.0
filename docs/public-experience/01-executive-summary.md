# 01 — Executive summary

## The situation we found

The public website of BEYU-OS-1.0 was not, in any meaningful sense, public. It
was an internal institutional dashboard with a marketing surface on top.

An anonymous visitor could read, on ordinary public pages with no account:

* the ownership architecture — family trust, holding company, country holdings,
  sector operating companies — laid out in order;
* the existence and role of the privately held family stewardship capability, and
  of the separately governed nonprofit institution, including its relationship to
  the commercial group;
* the platform's internal security architecture — role-based and
  attribute-based access control, database-enforced row-level security, tenant
  isolation, hash-chained audit, step-up multi-factor authentication and
  segregation of duties;
* the platform's internal topology — control plane, operating kernel, governed
  intelligence layer, and an orchestration component named HIVE;
* the identity and cognitive design of the governed-intelligence surface;
* an eight-destination directory that mapped all of the above into a navigable
  structure.

None of that is a data breach in the classical sense. Nothing was hacked; no
private record was disclosed. It is a **disclosure by composition**: facts that
are true, internally documented and legitimately known to staff were published
because the public pages were written for an internal audience and nobody had
drawn the line.

## The decision

The owner's instruction is the rule we implemented:

> **PUBLIC BY APPROVAL. PRIVATE BY DEFAULT.**

That rule cannot be delivered by editing copy. Copy drifts back. It has to be a
*mechanism*:

1. An explicit allowlist of what may be public (`src/lib/public-site-content.ts`).
2. A server-side gate that refuses anything else (`src/lib/public-surface-gate.ts`).
3. Regression tests that fail the build if a disclosure returns
   (`tests/security/public-surface-confidentiality.test.ts`).
4. The withheld pages kept in the repository, un-deleted, still working for the
   people authorised to use them — a publication decision, not a deletion.

## What changed

* **Six public routes withheld pending approval** — `/governance`, `/ecosystem`,
  `/innovation`, `/noelia`, `/foundation`, `/family-office`. Each now returns
  `404` from both the page body and `generateMetadata()`, so the institution is
  not named even in a `<title>`.
* **Three destination hostnames withdrawn** from public presentation —
  `foundation.`, `familyoffice.`, `noelia.` resolve to the institutional sign-in
  with `noindex, nofollow, nocache` and neutral metadata.
* **The public site reduced to four approved sectors** — Health, Finance,
  Agriculture, Ujenzi — with an honest, non-claiming description of each.
* **The sector copy rewritten** so it describes the sector a client would
  recognise, not the platform that supports it.
* **A new public homepage** with an Africa-centred golden globe, Madagascar
  visible, Dar es Salaam marked, and the official BEYU mark displayed unmodified
  over Africa.
* **Original sector imagery** derived from the owner's reference mockup, with
  provenance recorded and the source crops untouched.
* **The sign-in surface cleaned** — the "Zero Trust / RBAC + ABAC / Tenant
  isolation / Hash-chained audit" strip, the internal catalogue description and
  the internal highlights block are gone.
* **The bootstrap identity directory** is now an explicit local opt-in instead of
  a side effect of not being in production.
* **56 confidentiality tests** added; **22 superseded assertions** revised with
  written justification rather than deleted or bypassed.

## What it cost, honestly

* **Screenshots, later, in CI.** No runnable browser exists in the delivery
  sandbox, and the first version of this delivery said so instead of faking one.
  The browser run now happens in `.github/workflows/public-experience-evidence.yml`
  and its output is committed: 90/90 captures clean, axe-core WCAG 2.2 A/AA 7/7,
  the rendered confidentiality suite 56/56, and curated `before/`/`after/` JPEGs.
  It found six real defects — two contrast failures among them — that no static
  assertion could see; all six are fixed. See `09` and
  `evidence/x10think-redesign/`.
* **Baseline test debt is unchanged.** 749 pre-existing failures in this
  environment, overwhelmingly `DATABASE_URL is required`. They are not
  regressions and they are not fixed.
* **Prose needs a signature.** The homepage hero copy, the four sector
  descriptions and the rewritten institutional pages are proposed copy. They are
  drafted to be true and defensible, but they are the owner's words to approve
  (`13-human-approval-register.md`).
