# PR #165 — authorised access preservation verification

**Question this answers.** The redesign makes six public routes answer `404`. Did
it withdraw a *website page*, or did it destroy legitimate access to an
institutional capability?

**Answer.** It withdrew a page. The capability is untouched, still guarded and
still reachable by the people entitled to it — through `/os/*`, which is a
different surface with its own boundary. This document shows the reasoning, the
evidence for it, and exactly what has and has not been executed.

---

## 1. The two surfaces, and why the 404 is not an access control

| | Public website (`/`, `/about`, `/governance` …) | Internal operating surface (`/os/*`) |
| --- | --- | --- |
| Audience | anyone, anonymous | authenticated principals only |
| Boundary | `src/lib/public-site-content.ts` allowlist + `src/lib/public-surface-gate.ts` | `src/app/os/layout.tsx` → `requirePrincipal()`; per-page `requireAccess(permission)`; tenant scope + RLS |
| Data | approved public copy only | institutional records, scoped by tenant and classification |
| What the withheld six were | pages **describing** internal architecture to the public | — |

`src/lib/public-surface-gate.ts` states this in its own header, and the claim is
now asserted rather than asserted-in-prose:

* the gate **takes a pathname and nothing else**;
* the gate reads **no session, cookie, header, principal or database**;
* therefore its decision is identical for every viewer.

That is the design: the public page is not an access path, so identity cannot and
should not change whether it exists. Authorised users do not lose capability —
they lose a public description of it, which is the thing being withdrawn.

**Evidence:** `tests/security/public-surface-access-preservation.test.ts` (36
assertions, passes without a database).

---

## 2. Principal matrix

Each row states what the surface does and where that is evidenced.

| Principal | `/governance` (public) | `/os/governance` (internal) | Evidenced by |
| --- | --- | --- | --- |
| **Anonymous** | `404` | redirect to sign-in (`requirePrincipal` → `redirect("/")`) | 404: `capture-report.md` (6/6 withheld routes) in CI. Redirect: `src/lib/guard.ts`, asserted in `tests/security/public-surface-access-preservation.test.ts` (guard present at the `/os` layout) |
| **Authenticated, not authorised** | `404` (unchanged — not an access path) | governed denial panel with a stated reason (`requireAccess` → `{ allowed: false, reason }`) | Gate behaviour: as above. Denial path: `tests/authorization/os-authorization.test.ts`, `tests/authorization/rbac-audit.test.ts`, `tests/authorization/abac-*` — executed in the PostgreSQL-backed CI job |
| **Authenticated and authorised** | `404` (unchanged, by design) | page renders with the principal's scoped data | `tests/authorization/os-authorization.test.ts` + the page's own `requireAccess` calls (asserted present by the new test) |
| **Expired / invalid session** | `404` | redirect to sign-in: `resolvePrincipal()` returns `null` and the guard redirects | `src/lib/session.ts` + `tests/authentication/*` in the DB-backed job |
| **Invalid / foreign tenant context** | `404` | denied by tenant scope (`withTenantDatabaseContext`, `tenantScopeIds`) and by RLS independently | `tests/database/*` RLS suites and `tests/tenancy/*` in the DB-backed job |

**Read the last four rows honestly:** they are verified *inside CI, against
PostgreSQL, with the repository's own fixtures* — not in the delivery sandbox,
which has no database. The run that carries them is recorded in
`docs/quality/pr-165-regression-analysis.md`, and the job name is
`Root BEYU OS — PostgreSQL security gate`.

---

## 3. What the new test actually asserts

`tests/security/public-surface-access-preservation.test.ts`:

| # | Assertion | Why it matters |
| --- | --- | --- |
| 1 | The six superseded page files still exist | Nothing was deleted to make a route disappear |
| 2 | Each still calls `enforcePublicSurface` in **both** the body and `generateMetadata` | Body and `<head>` cannot disagree about whether the page exists |
| 3 | Each throws a 404 fallback through the gate | The behaviour, not just the call |
| 4 | Register and gate agree on exactly the six withheld routes; none is in the approved allowlist | The two halves of the control cannot drift |
| 5 | The gate reads no session, cookie, header, principal or database | Identity cannot change the decision — the design, pinned |
| 6 | `requirePrincipal()` guards `/os` at the **layout**, so every child is covered | One guard, all children |
| 7 | The internal surface for governance, noelia, foundation and family still calls a guard | The capability is preserved *and* still protected |
| 8 | A pinned inventory of 41 internal `/os` directories | A future deletion fails here rather than being discovered by a user |
| 9 | The eight approved public pages still require no principal | The redesign did not accidentally turn the public site into a members' area |
| 10 | The approved allowlist is still exactly nine routes | No route was added or removed sideways |

### Deliberate limitation

The test does not sign anyone in. It cannot: sessions, tenants and RLS require
PostgreSQL, which the delivery sandbox does not have. It therefore verifies the
*architecture* (guards present, guard cannot depend on identity, capability
surfaces intact) and relies on the repository's existing authorisation suites for
*behaviour*. That split is stated rather than glossed: a reader should not take
this document as evidence that an authenticated user was observed reaching
`/os/governance` in this environment.

---

## 4. Metadata and server-rendered leakage

The gate runs inside `generateMetadata()` as well as the body, so a withheld route
cannot publish a title, description, canonical or Open Graph card. This is
verified by:

* `tests/security/public-surface-confidentiality.test.ts` — asserts the metadata
  path throws for all six withheld routes;
* the rendered capture — every withheld route returns `404` with no title, no
  description and no hero markup (`capture-report.md`);
* `docs/security/pr-165-public-exposure-verification.md` — the wider boundary
  test, including sitemap and robots.

---

## 5. What would make this fail in future

| Failure | Caught by |
| --- | --- |
| A withheld page is deleted instead of gated | assertion 1 |
| Someone gates the body but forgets `generateMetadata` | assertion 2 |
| Someone makes the gate depend on the session ("show signed-in users the page") | assertion 5 |
| Someone removes the `/os` layout guard | assertion 6 |
| An internal capability directory is deleted | assertion 8 |
| A public page quietly becomes authenticated | assertion 9 |
| A withheld route reappears in the sitemap | `capture-public-surface.mjs` infrastructure scan |

---

## 6. Conclusion

* Withheld routes: **withdrawn from publication**, not from the institution.
* Capability: **preserved**, still guarded, still audited.
* Authorised access: **unchanged** — it never ran through these six pages.
* Anonymous access: **404**, consistently, from body and metadata.
* Behavioural proof of the four authenticated rows: **in CI, against PostgreSQL**,
  not in this sandbox — stated as such.
