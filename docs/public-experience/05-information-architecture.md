# 05 — Information architecture

## The approved public site

Nine routes, five host presentations.

```
www.beyu.co.tz
├── /                  The institution: hero, four sectors, about, values, news, invitation
├── /sectors           The four sectors, with the reference imagery
├── /about             Purpose, four sectors, five values
├── /our-story         Why BEYU exists, in public language
├── /news              Published announcements (live feed, database-backed)
├── /contact           The one official channel
├── /privacy           Privacy principle
├── /terms             Terms of use
├── /security → /security   Security commitments and responsible disclosure
└── /sign-in           The single authenticated entry point (grants nothing by itself)

health.beyu.co.tz · finance.beyu.co.tz · agriculture.beyu.co.tz · ujenzi.beyu.co.tz
└── /                  The sector's own homepage (sector language, no platform internals)
```

## Primary navigation

`BEYU` · `Our Sectors ▾` (Health, Finance, Agriculture, Ujenzi) · `About BEYU ▾`
(About BEYU, Our Story, News) · `Contact` · `Sign In`

Four top-level items plus the institution. The sector bar beneath it lists the
institution and the four sectors with `aria-current="page"` on the current one.

## Withheld, and why

| Route | Held back because |
| --- | --- |
| `/governance` | Publishes the ownership architecture |
| `/ecosystem` | Publishes internal platform topology |
| `/innovation` | Publishes orchestration internals |
| `/noelia` | Publishes the governed-intelligence design |
| `/foundation` | A separately governed institution whose own public presence requires its own approval |
| `/family-office` | Private stewardship of a family |

They are **not deleted**. Each page file still exists, still compiles, and still
works for anyone authorised to use it — it simply refuses to render for an
anonymous visitor (`enforcePublicSurface` → `notFound()`), in both the page body
and `generateMetadata()`.

## Why 404 and not a redirect or a "members only" notice

A redirect to sign-in, or a polite "this content is restricted", **confirms that
the content exists**. On six pages the existence *is* the disclosure: a page that
says "Family Office — restricted" has told you there is a family office.

`404` says nothing. It is also what a crawler records, which keeps the withheld
material out of search entirely.

## Why four sectors and not eight destinations

The previous site answered "what does BEYU do?" with the platform's architecture.
A client, a regulator, a supplier or a journalist does not need to know how the
group is legally assembled to decide whether to work with it. They need to know
what sector they are in and who answers.

The four approved sectors are Health, Finance, Agriculture and Ujenzi. The
institution is presented once, on `www`, and each sector is presented once, on
its own hostname. Nothing else is a public destination.

## Sector page shape

Each exposed sector homepage has the same four-part shape, so a reader learns it
once:

1. **Promise** — one sentence about the sector.
2. **Mission** — what the sector's work actually consists of, in a client's words.
3. **Three sections of four areas** — care/operations/accountability for Health,
   operations/solutions/accountability for Finance, production/value chain/farmers
   for Agriculture, delivery/commercial discipline/clients for Ujenzi.
4. **Notices** — what the page does *not* claim. Every sector page states its own
   limits explicitly.

## Copy rules applied

* No legal entity names, licence numbers, registration numbers or addresses
  beyond "Dar es Salaam, Tanzania".
* No acreage, volumes, patient or project counts, contract values, headcount.
* No certifications, accreditations, rankings or market-leadership claims.
* No claims about government partnerships or completed works.
* "Foundation" as an ordinary noun is permitted ("The foundation of everything we
  do."); the institution is never named.
* Every claim that could be read as regulated activity is qualified in place
  (see the Finance notices).
