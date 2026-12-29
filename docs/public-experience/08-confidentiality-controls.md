# 08 — Confidentiality controls

"PUBLIC BY APPROVAL. PRIVATE BY DEFAULT." is enforced by four mechanisms. Each
one is independently sufficient to stop a *publication*; together they stop
drift.

## 1. The allowlist

`src/lib/public-site-content.ts` is the only description of what is public.

```ts
PUBLIC_SURFACE_REGISTER = {
  "/":          "APPROVED",
  "/about":     "APPROVED",
  "/our-story": "APPROVED",
  "/sectors":   "APPROVED",
  "/contact":   "APPROVED",
  "/news":      "APPROVED",
  "/privacy":   "APPROVED",
  "/terms":     "APPROVED",
  "/security":  "APPROVED",
  "/governance":    "WITHHELD_PENDING_APPROVAL",
  "/ecosystem":     "WITHHELD_PENDING_APPROVAL",
  "/innovation":    "WITHHELD_PENDING_APPROVAL",
  "/noelia":        "WITHHELD_PENDING_APPROVAL",
  "/foundation":    "WITHHELD_PENDING_APPROVAL",
  "/family-office": "WITHHELD_PENDING_APPROVAL",
}
```

and

```ts
PUBLIC_DESTINATION_CODES = ["HEALTH", "FINANCE", "AGRICULTURE", "UJENZI"]
```

Everything else — a new route, a new destination — is **denied by absence**. This
is the important property: a developer who adds a page and forgets to register it
gets a page that is not public, not a page that is public.

The same module holds the public institution statement, the four sector entries
(with their imagery) and the five values, so public copy is not scattered across
page files.

## 2. The gate

`src/lib/public-surface-gate.ts`:

```ts
export function enforcePublicSurface(pathname) {
  if (!isPublicSurfaceApproved(pathname)) notFound();
}
```

Called at the top of the page component **and** inside `generateMetadata()` of
every withheld route. Both calls matter: a gated body with ungated metadata still
publishes the institution through `<title>`, `<meta name="description">`,
OpenGraph and the JSON-LD graph.

`notFound()` rather than a redirect, because a redirect or a "restricted" notice
confirms the material exists.

The gate is **not an access control**. Authenticated authorisation is unchanged
and remains server-side (`@/lib/authz`, tenant scoping, row-level security). The
gate decides only what the anonymous website presents.

## 3. The destination policy

`src/app/page.tsx` resolves the host, then asks the allowlist:

```ts
const publicDestination =
  selectedDestination && isPublicDestinationApproved(selectedDestination.context.code)
    ? selectedDestination
    : null;
const signInDestination = publicDestination ?? CONTROL_PLANE_DESTINATION;
```

Consequences, all verified in the capture report:

* `foundation.`, `familyoffice.`, `noelia.` serve the **institutional** sign-in,
  not their own contextual sign-in — so the page does not confirm, in its wording,
  that a separate institution exists there.
* Their metadata is `NEUTRAL`: no title override, no description, no social card
  and `noindex, nofollow, nocache`.
* The four approved sectors keep their own contextual presentation.

## 4. The regression tests

`tests/security/public-surface-confidentiality.test.ts` — **56 assertions**, three
layers:

**Registry and policy (always runs, no database, no server, no browser)**
* the approved list is exactly the routes the site publishes;
* the withheld list is exactly the six withheld routes, and each is `404`;
* unknown routes fail closed (`/admin`, `/launcher`, `/os`, `/hive`, `/dashboard`,
  `/internal`, `/does-not-exist`);
* the gate uses `notFound()` and never `redirect()`;
* every withheld route has **≥2** gate calls (body + metadata);
* only the four sectors are approved destinations;
* no `/api/*` route is a public surface;
* withheld routes are absent from the SEO policy;
* the withheld page files still exist on disk (withholding is not deletion).

**Copy (always runs)**
* no ownership or stewardship structure in any public copy module;
* no internal platform vocabulary in any public copy module;
* no invented figure, licence, accreditation or ranking on any public page;
* the check is scoped to *rendered copy* — string literals containing whitespace
  and JSX text nodes, with comments stripped — so it fails on disclosure and not
  on an explanatory comment, a registry key such as `"/family-office"` or a
  programmatic identifier such as `NOELIA_AI`.

**Rendered output (runs when `BEYU_TEST_BASE_URL` is set)**
* all nine approved routes return `200` and contain no forbidden term;
* all six withheld routes return `404` and do not name what was withheld;
* the four sector hosts are clean;
* the three withdrawn hosts serve `Sign in`, declare noindex and name no
  institution.

That last layer is the one that found the final two real leaks during this
engagement (the internal catalogue's `description`/`highlights` being rendered on
the public sign-in, and the stale `"Sign in to the control plane"` line). A
source-only test would have missed both.

## 5. The naming rule, and the surface it escaped through

Two controls cover *what a public surface may say*: the allowlist decides which
pages exist, and the gate enforces it. Neither covers a page that is not in the
allowlist at all — a function rather than a page. `/sign-in` is exactly that: served
anonymously on every canonical host, outside the nine-route register, and rendered
from a component shared with the authenticated application.

It published the internal product name. The `<h1>` interpolated the catalogue name
(`Authorised access to {d.name}` → "Authorised access to BEYU OS"), and the shared
form's accessible name did the same. The confidentiality suite could not see it
because it scans the register; the review could not see it because the string looks
innocuous in source. A screenshot found it.

Three controls now cover the class of defect rather than the one instance:

| Control | What it prevents |
| --- | --- |
| `publicDestinationName(code)` in `public-site-content.ts` | Any public surface deriving a name from the internal catalogue. It returns "BEYU", "BEYU Health", … and never an "… OS" suffix; withheld destinations return the institution's own name |
| `tests/security/public-sign-in-naming.test.ts` | The mapping, the sign-in heading, and the shared form's default. A regression fails in milliseconds rather than waiting for a screenshot |
| `capture-public-surface.mjs` → `/sign-in` | The surface itself, fetched anonymously, scanned with the forbidden-term register **and** the naming rule (`BEYU OS`, `Health OS`, `Finance OS`, `Agriculture OS`, `Ujenzi OS`, `Foundation OS`, `Operating System`). A hit is an exposure failure |

The same capture found a second instance of the class in `robots.txt`, which named
`/noelia/cognitive-core`, `/noelia/council`, `/noelia/world-model`, `/noelia/runtime`
and `/hive`. Every one of those paths already answered `404`, so the rules protected
nothing and disclosed a namespace. `ROBOTS_DISALLOW_PREFIXES` is now a deliberate
subset of `PRIVATE_ROUTE_PREFIXES`: a prefix useful for internal classification is
not automatically safe to publish in a file anonymous clients read.

**The general lesson, kept because it will recur:** the register answers "may this
page be public?", not "is this public page allowed to say this?". Any route served
before authentication belongs in the second question, and the second question needs
its own capture. Three instances of the same mistake (the sign-in heading, the form's
accessible name, `robots.txt`) is not three bugs; it is one missing question.

## What was deliberately *not* done

| Tempting shortcut | Why not |
| --- | --- |
| `robots.txt` + `noindex` only | Directives are advisory. A crawler is not the threat model; a person with the URL is. |
| CSS `display:none` on the withheld sections | The content is still served. Wrong. |
| Deleting the withheld pages | Destroys authorised internal functionality and the institutional record. The mandate forbids it. |
| A `PUBLIC` flag checked client-side | The server decides. Always. |
| Weakening a failing test | 22 assertions were superseded — each with a written justification in place, describing what the old assertion required and why that requirement is now the defect. None was deleted silently, and none was skipped. |

## Residual risk

* A future edit could add copy to `public-site-content.ts` that discloses
  something. Mitigated by the copy scan, but prose is only as good as review —
  hence `13-human-approval-register.md`.
* The withheld destination hostnames still resolve (they must, for staff). Their
  existence is therefore observable by anyone who resolves them. See
  `12-risk-register-and-remediation.md`, R-02.
