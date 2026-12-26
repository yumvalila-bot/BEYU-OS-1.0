#!/usr/bin/env node
/**
 * Public-surface evidence capture — X10THINK.
 *
 * WHAT THIS DOES
 *   Fetches every anonymous public surface from a running BEYU instance and
 *   records, deterministically, what a visitor is served:
 *
 *     • HTTP status per approved route and per canonical hostname
 *     • the declared robots directive
 *     • the page <title> and meta description
 *     • a scan of the VISIBLE text for institutional and platform terms that
 *       must not be public ("PUBLIC BY APPROVAL. PRIVATE BY DEFAULT.")
 *     • the presence of the Africa-centred hero globe and the four sector images
 *
 * WHY A SCRIPT AND NOT SCREENSHOTS
 *   Screenshots need a browser. This sandbox has no runnable Chromium (see
 *   docs/public-experience/evidence/x10think-redesign/screenshot-manifest.md),
 *   so the honest artefact is the served HTML plus this machine-generated
 *   report. It is reproducible by anyone with the repository and a running
 *   instance, which a screenshot is not.
 *
 * USAGE
 *   node scripts/evidence/capture-public-surface.mjs --base http://127.0.0.1:3210
 *   node scripts/evidence/capture-public-surface.mjs --base http://127.0.0.1:3210 --host beyu.co.tz
 *
 * The output directory defaults to
 * docs/public-experience/evidence/x10think-redesign/.
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";

const args = new Map();
for (let index = 2; index < process.argv.length; index += 2) {
  args.set(process.argv[index].replace(/^--/, ""), process.argv[index + 1]);
}

const BASE = args.get("base") ?? "http://127.0.0.1:3210";
const CANONICAL_HOST = args.get("host") ?? "beyu.co.tz";
const OUT = args.get("out") ?? join("docs", "public-experience", "evidence", "x10think-redesign");

/** Approved public routes — the same list as the sitemap approval check. */
const APPROVED_ROUTES = ["/", "/about", "/our-story", "/sectors", "/contact", "/news", "/privacy", "/terms", "/security"];

/** Route-level surfaces that must be withheld from anonymous presentation. */
const WITHHELD_ROUTES = ["/governance", "/ecosystem", "/innovation", "/noelia", "/foundation", "/family-office"];

/** Canonical hostnames: four approved sector hosts, then the three withdrawn ones. */
const APPROVED_HOSTS = ["www", "health", "finance", "agriculture", "ujenzi"];
const WITHDRAWN_HOSTS = ["foundation", "familyoffice", "noelia"];

/**
 * Terms that must never appear in anonymously served text.
 *
 * Case-sensitive on purpose: the approved value statement "The foundation of
 * everything we do." uses the ordinary noun, and must not trip the scan.
 */
const FORBIDDEN = [
  "Family Trust",
  "Holding Company",
  "Country Holding",
  "Family Office",
  "Foundation",
  "NOELIA",
  "Noelia",
  "HIVE",
  "RBAC",
  "ABAC",
  "Row Level Security",
  "tenant-isolated",
  "GlobalUserID",
  "hash-chained",
  "control plane",
  "Control Plane",
  "constitutional kernel",
  /*
    The owner's naming rule: an "… OS" suffix is never public vocabulary. A
    rendered screenshot of the sign-in is what first surfaced it, and the fix
    there left the rest of the chrome behind — the browser-tab application name,
    the logo's alt text, the 404 copy, the sector nav's aria-labels and the
    sector directory cards all still named the platform. They are scanned here
    so the evidence capture, not just a reviewer's eye, holds the whole
    anonymous shell to the rule.
  */
  "BEYU OS",
  "Health OS",
  "Finance OS",
  "Agriculture OS",
  "Ujenzi OS",
  "Foundation OS",
  "Family Office OS",
  "Noelia OS",
];

/**
 * The naming rule, as a pattern rather than a term: the institution is "BEYU" and
 * its sectors are "BEYU Health / Finance / Agriculture / Ujenzi". An "… OS" suffix
 * is internal catalogue language and must never reach a public surface. The
 * sign-in is the surface this most easily escapes on, because it is anonymous and
 * server-rendered from a component shared with the authenticated application.
 */
const NAMING_PATTERNS = [
  /\bBEYU OS\b/g,
  /\b(?:Health|Finance|Agriculture|Ujenzi|Foundation|Family|Noelia|Sector) OS\b/g,
  /\bOperating System\b/g,
];

/**
 * `/sign-in` is reachable by any anonymous visitor on every canonical host, and it
 * is outside the public content register (it is a function, not a page). It is
 * therefore captured explicitly: a surface that is served anonymously is scanned,
 * whether or not it is "a page".
 */
const SIGN_IN_PATH = "/sign-in";

function namingViolations(text) {
  const hits = {};
  for (const pattern of NAMING_PATTERNS) {
    const matches = text.match(new RegExp(pattern.source, pattern.flags));
    if (matches && matches.length > 0) hits[pattern.source] = matches.length;
  }
  return hits;
}

function fetchPath(path, host) {
  const url = new URL(BASE);
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: url.hostname,
        port: url.port || 80,
        path,
        method: "GET",
        headers: host ? { host } : {},
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const body = Buffer.concat(chunks).toString("utf8");
          resolve({ status: res.statusCode ?? 0, body });
        });
      },
    );
    req.on("error", reject);
    req.end();
  });
}

/** Visible text: strip scripts (the flight payload duplicates copy), styles and tags. */
function visibleText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[^>]{0,12}-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function meta(body, pattern) {
  const match = body.match(pattern);
  return match ? match[1] : null;
}

function scan(text) {
  const hits = {};
  for (const term of FORBIDDEN) {
    const count = text.split(term).length - 1;
    if (count > 0) hits[term] = count;
  }
  return hits;
}

const results = { capturedAt: new Date().toISOString(), base: BASE, canonicalHost: CANONICAL_HOST, routes: [], hosts: [] };

/**
 * Every route is captured on the CANONICAL host, not on the bare loopback
 * address: host resolution is part of what is being evidenced, and a neutral
 * host would correctly serve a noindex sign-in instead of the public page.
 */
const ROUTE_HOST = `www.${CANONICAL_HOST}`;

for (const path of [...APPROVED_ROUTES, ...WITHHELD_ROUTES]) {
  const { status, body } = await fetchPath(path, ROUTE_HOST);
  const text = visibleText(body);
  results.routes.push({
    path,
    host: ROUTE_HOST,
    verdict: APPROVED_ROUTES.includes(path) ? "APPROVED" : "WITHHELD",
    status,
    bytes: Buffer.byteLength(body),
    sha256: createHash("sha256").update(body).digest("hex").slice(0, 16),
    title: meta(body, /<title>([^<]*)<\/title>/),
    description: meta(body, /<meta name="description" content="([^"]*)"/),
    robots: meta(body, /<meta name="robots" content="([^"]*)"/),
    heroGlobe: (body.match(/beyu-x10-globe/g) ?? []).length,
    sectorImages: (body.match(/\/brand\/sectors\//g) ?? []).length,
    forbidden: scan(text),
  });
}

for (const label of [...APPROVED_HOSTS, ...WITHDRAWN_HOSTS]) {
  const host = `${label}.${CANONICAL_HOST}`;
  const { status, body } = await fetchPath("/", host);
  const text = visibleText(body);
  results.hosts.push({
    host,
    verdict: APPROVED_HOSTS.includes(label) ? "APPROVED" : "WITHDRAWN",
    status,
    bytes: Buffer.byteLength(body),
    title: meta(body, /<title>([^<]*)<\/title>/),
    robots: meta(body, /<meta name="robots" content="([^"]*)"/),
    sectorNavCount: (body.match(/class="[^"]*beyu-ecosystem-link/g) ?? []).length,
    signInPresent: /Sign in/i.test(text),
    forbidden: scan(text),
  });
}

/**
 * INFRASTRUCTURE SURFACES.
 *
 * A page that answers 404 can still be advertised: a sitemap entry, a robots
 * exception, a public API row or a JSON-LD payload would publish the same
 * material by another door. These are fetched and scanned with the same
 * forbidden-term register as the HTML.
 */
results.infrastructure = {};

{
  const sitemap = await fetchPath("/sitemap.xml", ROUTE_HOST);
  const robots = await fetchPath("/robots.txt", ROUTE_HOST);
  const feed = await fetchPath("/api/public/content?limit=5", ROUTE_HOST);
  const home = await fetchPath("/", ROUTE_HOST);

  const sitemapBody = sitemap.body;
  const robotsBody = robots.body;
  const locs = [...sitemapBody.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);

  results.infrastructure.sitemap = {
    status: sitemap.status,
    locations: locs.length,
    // An entry for a withheld route would republish it. This is a failure, not a note.
    withheldListed: WITHHELD_ROUTES.filter((path) => locs.some((loc) => new URL(loc).pathname === path)),
    approvedMissing: APPROVED_ROUTES.filter((path) => !locs.some((loc) => new URL(loc).pathname === path)),
    forbidden: scan(sitemapBody),
  };
  // Parse the directive lines. A substring test is wrong here: `/noelia` is a
  // substring of `/noelia/internal`, which is a different claim, and it produced a
  // false failure the first time this check ran.
  const disallowed = [...robotsBody.matchAll(/^\s*(?:Disallow|Allow)\s*:\s*(\S+)\s*$/gm)]
    .map((match) => match[1].replace(/\/+$/, ""))
    .filter((token) => token.length > 1);

  results.infrastructure.robots = {
    status: robots.status,
    body: robotsBody.trim(),
    disallowedPrefixes: disallowed,
    withheldDisallowed: WITHHELD_ROUTES.filter((path) => disallowed.includes(path)),
    // Namespaces the site does not publish. Listing them confirms they exist, in a
    // file an anonymous client reads in order to be told what to ignore.
    internalNamespaceDisclosures: disallowed.filter((token) => /^\/(noelia|hive)(\/|$)/i.test(token)),
    sitemapReferenced: /sitemap/i.test(robotsBody),
  };
  results.infrastructure.feed = {
    status: feed.status,
    // Without a database the governed feed fails closed; the point of recording it
    // is that it never returns an unfiltered or partially shaped row.
    sample: feed.body.slice(0, 400),
    forbidden: scan(visibleText(feed.body)),
  };
  results.infrastructure.jsonLd = {
    blocks: (home.body.match(/application\/ld\+json/g) ?? []).length,
    forbidden: scan((home.body.match(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g) ?? []).join(" ")),
  };

  /*
    The sign-in: anonymous on every host, outside the page register, and the one
    surface where internal catalogue language reached the public by interpolation.
    Scanned for the forbidden terms AND for the naming rule.
  */
  const signIn = await fetchPath(SIGN_IN_PATH, `www.${CANONICAL_HOST}`);
  const signInText = visibleText(signIn.body);
  // The sector hosts render the SAME sign-in with their own subtitle, and the
  // subtitle used to read "Sign in to Health OS — governed by BEYU OS". One host is
  // not a sample: the string is built per destination, so the first sector host is
  // captured alongside the apex.
  const sectorSignIn = await fetchPath(SIGN_IN_PATH, `health.${CANONICAL_HOST}`);
  const sectorSignInText = visibleText(sectorSignIn.body);
  results.infrastructure.sectorSignIn = {
    path: SIGN_IN_PATH,
    host: `health.${CANONICAL_HOST}`,
    status: sectorSignIn.status,
    // Read from the markup, not from flattened text: visible text merges the
    // subtitle with the field label that follows it ("… BEYU Health Username :").
    subtitle: (sectorSignIn.body.match(/Sign in to [^<]{1,40}/) ?? [null])?.[0].trim() ?? null,
    forbidden: scan(sectorSignInText),
    naming: namingViolations(sectorSignInText),
  };
  results.infrastructure.signIn = {
    path: SIGN_IN_PATH,
    host: `www.${CANONICAL_HOST}`,
    status: signIn.status,
    title: meta(signIn.body, /<title>([^<]*)<\/title>/),
    forbidden: scan(signInText),
    naming: namingViolations(signInText),
    // The h1 is read from the element, not from a sentence pattern: visible text
    // has no punctuation between the heading and the paragraph under it.
    heading: (signIn.body.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) ?? [null, null])[1]
      ? visibleText((signIn.body.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) ?? [null, ""])[1]).slice(0, 120)
      : null,
    // Legacy product framing this surface still carries. Recorded, not failed:
    // it is a copy decision for the owner (register section B), not a disclosure.
    legacyFraming: ["Healthcare", "Cloud Native", "AI Powered", "Connected Ecosystem"].filter((term) =>
      signInText.includes(term),
    ),
  };
}

const exposureFailures = [
  ...results.infrastructure.sitemap.withheldListed.map((path) => `sitemap lists withheld route ${path}`),
  ...results.infrastructure.robots.withheldDisallowed.map((path) => `robots.txt names withheld route ${path}`),
  ...results.infrastructure.robots.internalNamespaceDisclosures.map(
    (token) => `robots.txt discloses internal namespace ${token}`,
  ),
  ...(results.infrastructure.signIn.status !== 200 ? [`sign-in answered ${results.infrastructure.signIn.status}`] : []),
  ...(results.infrastructure.sectorSignIn.status !== 200
    ? [`sector sign-in answered ${results.infrastructure.sectorSignIn.status}`]
    : []),
  ...Object.keys(results.infrastructure.sectorSignIn.naming).map(
    (pattern) => `sector sign-in publishes internal product naming matching ${pattern}`,
  ),
  ...Object.keys(results.infrastructure.signIn.naming).map(
    (pattern) => `sign-in publishes internal product naming matching ${pattern}`,
  ),
];

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "capture.json"), `${JSON.stringify(results, null, 2)}\n`);

const forbiddenTotal = [...results.routes, ...results.hosts].reduce(
  (sum, row) => sum + Object.values(row.forbidden).reduce((a, b) => a + b, 0),
  0,
);

/**
 * The "… OS" naming rule, counted on its own.
 *
 * The tokens are in the forbidden register, so a violation already shows up in
 * `forbiddenTotal`; isolating them here matters because this is the rule the
 * owner cares about most and because the capture must say plainly that the tab
 * title, alt text, 404 copy, aria-labels and directory cards are covered too.
 */
const osNamingTotal = [...results.routes, ...results.hosts, results.infrastructure.signIn].reduce(
  (sum, row) =>
    sum +
    Object.entries(row.forbidden ?? {})
      .filter(([term]) => /\sOS$/.test(term))
      .reduce((a, [, count]) => a + count, 0),
  0,
);

const rows = results.routes
  .map(
    (row) =>
      `| \`${row.path}\` | ${row.verdict} | ${row.status} | ${row.robots ?? "—"} | ${row.heroGlobe} | ${row.sectorImages} | ${
        Object.keys(row.forbidden).length === 0 ? "clean" : Object.entries(row.forbidden).map(([k, v]) => `${k}×${v}`).join(", ")
      } |`,
  )
  .join("\n");

const hostRows = results.hosts
  .map(
    (row) =>
      `| \`${row.host}\` | ${row.verdict} | ${row.status} | ${row.robots ?? "—"} | ${row.sectorNavCount} | ${
        row.signInPresent ? "yes" : "no"
      } | ${Object.keys(row.forbidden).length === 0 ? "clean" : Object.entries(row.forbidden).map(([k, v]) => `${k}×${v}`).join(", ")} |`,
  )
  .join("\n");

const report = `# Capture report — public surface

Generated by \`scripts/evidence/capture-public-surface.mjs\` against \`${BASE}\`
(Host: \`${CANONICAL_HOST}\`) at ${results.capturedAt}.

This is a machine-generated record of what an anonymous client is served. It is
reproducible: run the command above against any instance of this commit.

## Routes

| Route | Verdict | HTTP | Robots | Hero globe nodes | Sector images | Forbidden terms |
| --- | --- | --- | --- | --- | --- | --- |
${rows}

## Canonical hostnames

| Host | Verdict | HTTP | Robots | Sector nav links | Sign-in | Forbidden terms |
| --- | --- | --- | --- | --- | --- | --- |
${hostRows}

## Infrastructure surfaces

| Surface | HTTP | Finding |
| --- | --- | --- |
| \`/sitemap.xml\` | ${results.infrastructure.sitemap.status} | ${results.infrastructure.sitemap.locations} locations; withheld routes listed: ${
  results.infrastructure.sitemap.withheldListed.length === 0 ? "**none**" : results.infrastructure.sitemap.withheldListed.join(", ")
}; approved routes missing: ${
  results.infrastructure.sitemap.approvedMissing.length === 0 ? "none" : results.infrastructure.sitemap.approvedMissing.join(", ")
} |
| \`/robots.txt\` | ${results.infrastructure.robots.status} | sitemap referenced: ${results.infrastructure.robots.sitemapReferenced ? "yes" : "no"}; withheld routes named: ${
  results.infrastructure.robots.withheldDisallowed.length === 0 ? "**none**" : results.infrastructure.robots.withheldDisallowed.join(", ")
}; internal namespaces disclosed: ${
  results.infrastructure.robots.internalNamespaceDisclosures.length === 0
    ? "**none**"
    : results.infrastructure.robots.internalNamespaceDisclosures.join(", ")
}; ${results.infrastructure.robots.disallowedPrefixes.length} disallow rules |
| \`/api/public/content\` | ${results.infrastructure.feed.status} | anonymous read; forbidden terms: ${
  Object.keys(results.infrastructure.feed.forbidden).length === 0 ? "clean" : JSON.stringify(results.infrastructure.feed.forbidden)
} |
| JSON-LD on \`/\` | — | ${results.infrastructure.jsonLd.blocks} block(s); forbidden terms: ${
  Object.keys(results.infrastructure.jsonLd.forbidden).length === 0 ? "clean" : JSON.stringify(results.infrastructure.jsonLd.forbidden)
} |
| \`/sign-in\` on a sector host | ${results.infrastructure.sectorSignIn.status} | subtitle: ${
  results.infrastructure.sectorSignIn.subtitle ? `\`${results.infrastructure.sectorSignIn.subtitle.trim()}\`` : "—"
}; naming-rule hits: ${
  Object.keys(results.infrastructure.sectorSignIn.naming).length === 0
    ? "**none**"
    : JSON.stringify(results.infrastructure.sectorSignIn.naming)
} |
| \`/sign-in\` (anonymous) | ${results.infrastructure.signIn.status} | heading: ${
  results.infrastructure.signIn.heading ? `\`${results.infrastructure.signIn.heading.trim()}\`` : "—"
}; naming-rule hits: ${
  Object.keys(results.infrastructure.signIn.naming).length === 0 ? "**none**" : JSON.stringify(results.infrastructure.signIn.naming)
}; forbidden terms: ${
  Object.keys(results.infrastructure.signIn.forbidden).length === 0 ? "clean" : JSON.stringify(results.infrastructure.signIn.forbidden)
}; legacy product framing still present: ${
  results.infrastructure.signIn.legacyFraming.length === 0 ? "none" : results.infrastructure.signIn.legacyFraming.join(", ")
} |

\`robots.txt\` naming a withheld route would confirm it exists to anyone who reads
the file, which is exactly what the 404 is there to avoid; a sitemap entry would
republish it. Both are counted as exposure failures, not observations.

### robots.txt as served

\`\`\`
${results.infrastructure.robots.body}
\`\`\`

## Result

- Approved routes served: ${results.routes.filter((r) => r.verdict === "APPROVED" && r.status === 200).length}/${APPROVED_ROUTES.length}
- Withheld routes returning 404: ${results.routes.filter((r) => r.verdict === "WITHHELD" && r.status === 404).length}/${WITHHELD_ROUTES.length}
- Withdrawn hostnames serving the institutional sign-in with noindex: ${
  results.hosts.filter((r) => r.verdict === "WITHDRAWN" && r.status === 200 && (r.robots ?? "").includes("noindex")).length
}/${WITHDRAWN_HOSTS.length}
- Withheld routes advertised in the sitemap or named in robots.txt: **${
  results.infrastructure.sitemap.withheldListed.length +
  results.infrastructure.robots.withheldDisallowed.length +
  results.infrastructure.robots.internalNamespaceDisclosures.length
}**
- Exposure failures of any kind (sitemap, robots, naming, reachability): **${exposureFailures.length}**
- Forbidden-term occurrences across every captured surface: **${forbiddenTotal}**
- "… OS" product language on any captured surface (tab title, alt text, 404 copy,
  aria-labels, directory cards, sign-in): **${osNamingTotal}**
- Internal-naming patterns matched on the anonymous sign-in: **${
  Object.keys(results.infrastructure.signIn.naming).length
}**

A non-zero figure on any of the last three lines is a confidentiality failure, not
a cosmetic one.
`;

writeFileSync(join(OUT, "capture-report.md"), report);
console.log(report);
process.exitCode = forbiddenTotal === 0 && exposureFailures.length === 0 ? 0 : 1;
