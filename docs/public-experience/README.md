# BEYU X10THINK — public experience delivery

**Status: READY FOR HUMAN REVIEW.**
See `14-verdict-and-next-steps.md` for the verdict and the conditions.

This directory is the complete record of the X10THINK public-website engagement:
the repository investigation, the anonymity audit, the confidentiality policy that
came out of it, the rebuilt public experience, the tests that now hold the policy
in place, and the decisions that only the owner can make.

Nothing here was deployed. Nothing was merged. There is no change to DNS,
environment variables, secrets, authentication providers or production
infrastructure. The delivery is one pull request.

## The one rule

> **PUBLIC BY APPROVAL. PRIVATE BY DEFAULT.**

Every anonymous surface is now built from an explicit allowlist
(`src/lib/public-site-content.ts`). A page that is not on the list is not
published, is not indexed, and is not linked — and the gate that enforces this is
server-side (`src/lib/public-surface-gate.ts`), not stylistic.

## Documents

| # | Document | What it answers |
| --- | --- | --- |
| 01 | [Executive summary](01-executive-summary.md) | What was found, what was changed, what it cost |
| 02 | [Repository intelligence](02-repository-intelligence.md) | How the system actually works, from the code |
| 03 | [Brand and asset inventory](03-brand-and-asset-inventory.md) | Every protected asset, its provenance and its rules |
| 04 | [Public exposure register](04-public-exposure-register.md) | Every exposure, severity-classified, with its fix |
| 05 | [Information architecture](05-information-architecture.md) | The approved site structure and why it is that shape |
| 06 | [Design system](06-design-system.md) | Tokens, composition rules, the Africa-centred hero |
| 07 | [Sector imagery provenance](07-sector-imagery-provenance.md) | Where each sector image came from and how it was derived |
| 08 | [Confidentiality controls](08-confidentiality-controls.md) | The allowlist, the gate, the tests that enforce them |
| 09 | [Accessibility and responsive validation](09-accessibility-responsive-validation.md) | What was validated, how, and what could not be |
| 10 | [SEO and metadata](10-seo-metadata.md) | Indexing policy, canonicals, structured data |
| 11 | [Test strategy and results](11-test-strategy-and-results.md) | Baselines, changes, and the exact numbers |
| 12 | [Risk register and remediation](12-risk-register-and-remediation.md) | What remains risky and what to do next |
| 13 | [Human approval register](13-human-approval-register.md) | Prose and decisions that need a human signature |
| 14 | [Verdict and next steps](14-verdict-and-next-steps.md) | The verdict, and the shortest path to READY |

## Review documents (the five a reviewer should read first)

These are the PR's answer to "show me", separated from the numbered delivery record
because each one is a single question answered with a single kind of evidence.

| Document | Question it answers |
| --- | --- |
| [pr-165-visual-review-report.md](pr-165-visual-review-report.md) | What does the rendered site look like, what changed, and what is still wrong with it? Includes the sign-in, which this PR did **not** redesign |
| [pr-165-accessibility-report.md](pr-165-accessibility-report.md) | Is it accessible, against which standard, measured how — and which criteria remain open for a human |
| [pr-165-authorized-access-verification.md](pr-165-authorized-access-verification.md) | The six routes now answer 404: was a page withdrawn, or a capability? |
| [../security/pr-165-public-exposure-verification.md](../security/pr-165-public-exposure-verification.md) | Can an anonymous client obtain anything the owner has not approved — through any door, not just a page? |
| [../quality/pr-165-regression-analysis.md](../quality/pr-165-regression-analysis.md) | Did the redesign break anything? Per-test comparison against the base commit |

Evidence: [`evidence/x10think-redesign/`](evidence/x10think-redesign/) — the
ninety-capture screenshot matrix with per-capture geometry, the axe-core WCAG 2.2
A/AA log (7/7), the rendered confidentiality suite (56/56), the client-hydration
diagnostic, the curated `after/` and `before/` JPEGs, the capture report, the
machine-readable capture and the hero-globe render. All of it is produced by
`.github/workflows/public-experience-evidence.yml` and committed into the branch,
so the review does not depend on downloading an artifact.
