#!/usr/bin/env node
/**
 * BEYU X10THINK — PR #165 final evidence package.
 *
 * WHAT THIS PRODUCES
 *   The screenshot set the final review asks for: the homepage at five named
 *   viewports, the hero and globe composition, all four approved sector
 *   destinations, the desktop and mobile navigation, the sector cards, the
 *   About and Contact pages, the footer, the institutional sign-in surface, and
 *   the confidentiality behaviour (a withheld route answered with 404, a
 *   withdrawn hostname answered with a neutral sign-in).
 *
 *   Every image is written into `docs/public-experience/evidence/pr-165-final/`
 *   under the group named in the brief, with a manifest that records the route,
 *   host, viewport, colour scheme, capture mode, the commit captured and the UTC
 *   capture time — so a reviewer can tell what they are looking at and what it
 *   came from without trusting this script's prose.
 *
 * WHAT IT IS
 *   A capture harness, not a design tool. It screenshots a real Chromium visiting
 *   a real Next.js server. It never composites, retouches, redraws or substitutes
 *   an isolated SVG render for a page.
 *
 * WHY IT IS SEPARATE FROM capture-screenshots.mjs
 *   That script exists to *measure* (geometry assertions across 90 combinations,
 *   exit 1 on any defect). This one exists to *show*: a curated, human-readable
 *   package at the viewports the owner asked to review. Keeping them apart means
 *   a failed visual judgement never masquerades as a geometry failure, and the
 *   measurement matrix stays the single source of truth for "does it fit".
 *
 * USAGE
 *   node scripts/evidence/capture-pr165-final.mjs \
 *     --base http://127.0.0.1:3100 --domain beyu.co.tz \
 *     --out docs/public-experience/evidence/pr-165-final
 */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync, statSync } from "node:fs";
import { execSync } from "node:child_process";
import { join, dirname } from "node:path";

const args = new Map();
for (let index = 2; index < process.argv.length; index += 1) {
  if (!process.argv[index].startsWith("--")) continue;
  args.set(process.argv[index].replace(/^--/, ""), process.argv[index + 1]);
}

const BASE = new URL(args.get("base") ?? "http://127.0.0.1:3100");
const DOMAIN = args.get("domain") ?? "beyu.co.tz";
const OUT = args.get("out") ?? join("docs", "public-experience", "evidence", "pr-165-final");
/** The port must travel with the canonical host: without it Chromium dials :80. */
const PORT = BASE.port ? `:${BASE.port}` : "";

function resolveCommit() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try {
    return execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}
const COMMIT = resolveCommit();
const CAPTURED_AT = new Date().toISOString().replace(/\.\d+Z$/, "Z");

const DESKTOP = { width: 1440, height: 900 };
const WIDE = { width: 1920, height: 1080 };
const LAPTOP = { width: 1366, height: 900 };
const PHONE = { width: 390, height: 844 };
const SMALL_PHONE = { width: 360, height: 800 };

/**
 * group · file · where to look · how to capture.
 *
 * `mode`:
 *   viewport — the visible viewport at the named size (what a visitor sees first)
 *   full     — the whole document, for reading the page as a whole
 *   clip     — one element, at 2× for a reviewable detail
 * `expect` is the HTTP status the capture asserts. A 404 here is a *requirement*
 * (the withheld route), not a tolerance: if it ever answers 200 the job fails.
 */
const JOBS = [
  // ---------------------------------------------------------------- homepage
  { group: "homepage", file: "homepage-1920x1080", host: `www.${DOMAIN}`, path: "/", viewport: WIDE, mode: "viewport", expect: 200 },
  { group: "homepage", file: "homepage-1440x900", host: `www.${DOMAIN}`, path: "/", viewport: DESKTOP, mode: "viewport", expect: 200 },
  { group: "homepage", file: "homepage-1366x900", host: `www.${DOMAIN}`, path: "/", viewport: LAPTOP, mode: "viewport", expect: 200 },
  { group: "homepage", file: "homepage-390x844", host: `www.${DOMAIN}`, path: "/", viewport: PHONE, mode: "viewport", expect: 200 },
  { group: "homepage", file: "homepage-360x800", host: `www.${DOMAIN}`, path: "/", viewport: SMALL_PHONE, mode: "viewport", expect: 200 },
  { group: "homepage", file: "homepage-full-1440", host: `www.${DOMAIN}`, path: "/", viewport: DESKTOP, mode: "full", expect: 200 },

  // ------------------------------------------------------- hero and globe
  { group: "globe", file: "hero-composition-1440x900", host: `www.${DOMAIN}`, path: "/", viewport: DESKTOP, mode: "clip", selector: ".beyu-x10-hero", expect: 200 },
  { group: "globe", file: "globe-africa-madagascar-1440", host: `www.${DOMAIN}`, path: "/", viewport: DESKTOP, mode: "clip", selector: ".beyu-x10-hero-visual", scale: 2, expect: 200 },
  { group: "globe", file: "globe-africa-madagascar-390", host: `www.${DOMAIN}`, path: "/", viewport: PHONE, mode: "clip", selector: ".beyu-x10-hero-visual", scale: 2, expect: 200 },
  { group: "globe", file: "hero-typography-and-cta-1440", host: `www.${DOMAIN}`, path: "/", viewport: DESKTOP, mode: "clip", selector: ".beyu-x10-hero-copy", scale: 2, expect: 200 },

  // ------------------------------------------------------ sector pages (4)
  ...["health", "finance", "agriculture", "ujenzi"].flatMap((sector) => [
    { group: sector, file: `${sector}-homepage-1440x900`, host: `${sector}.${DOMAIN}`, path: "/", viewport: DESKTOP, mode: "viewport", expect: 200 },
    { group: sector, file: `${sector}-homepage-390x844`, host: `${sector}.${DOMAIN}`, path: "/", viewport: PHONE, mode: "viewport", expect: 200 },
  ]),

  // -------------------------------------------------- public experience
  { group: "navigation", file: "desktop-navigation-sectors-open", host: `www.${DOMAIN}`, path: "/", viewport: DESKTOP, mode: "viewport", action: "open-sectors-menu", expect: 200 },
  { group: "navigation", file: "desktop-navigation-about-open", host: `www.${DOMAIN}`, path: "/", viewport: DESKTOP, mode: "viewport", action: "open-about-menu", expect: 200 },
  { group: "navigation", file: "sector-cards-1440", host: `www.${DOMAIN}`, path: "/", viewport: DESKTOP, mode: "clip", selector: "#sectors", expect: 200 },
  { group: "navigation", file: "footer-1440", host: `www.${DOMAIN}`, path: "/", viewport: DESKTOP, mode: "clip", selector: ".beyu-site-footer, footer", expect: 200 },
  { group: "navigation", file: "sectors-directory-1440x900", host: `www.${DOMAIN}`, path: "/sectors", viewport: DESKTOP, mode: "viewport", expect: 200 },
  { group: "navigation", file: "about-1440x900", host: `www.${DOMAIN}`, path: "/about", viewport: DESKTOP, mode: "viewport", expect: 200 },
  { group: "navigation", file: "contact-1440x900", host: `www.${DOMAIN}`, path: "/contact", viewport: DESKTOP, mode: "viewport", expect: 200 },
  { group: "navigation", file: "news-1440x900", host: `www.${DOMAIN}`, path: "/news", viewport: DESKTOP, mode: "viewport", expect: 200 },

  // -------------------------------------------------------------- mobile
  { group: "mobile", file: "mobile-drawer-open-390x844", host: `www.${DOMAIN}`, path: "/", viewport: PHONE, mode: "viewport", action: "open-mobile-drawer", expect: 200 },
  { group: "mobile", file: "mobile-topbar-and-sectors-360x800", host: `www.${DOMAIN}`, path: "/", viewport: SMALL_PHONE, mode: "viewport", action: "scroll-sectors", expect: 200 },
  { group: "mobile", file: "mobile-sector-cards-390", host: `www.${DOMAIN}`, path: "/", viewport: PHONE, mode: "clip", selector: "#sectors", expect: 200 },

  // ------------------------------------------------------ confidentiality
  { group: "confidentiality", file: "withheld-route-governance-404", host: `www.${DOMAIN}`, path: "/governance", viewport: DESKTOP, mode: "viewport", expect: 404 },
  { group: "confidentiality", file: "withheld-route-foundation-404", host: `www.${DOMAIN}`, path: "/foundation", viewport: DESKTOP, mode: "viewport", expect: 404 },
  { group: "confidentiality", file: "withdrawn-host-foundation-signin-1440", host: `foundation.${DOMAIN}`, path: "/", viewport: DESKTOP, mode: "viewport", expect: 200 },
  { group: "confidentiality", file: "institutional-sign-in-1440x900", host: `www.${DOMAIN}`, path: "/sign-in", viewport: DESKTOP, mode: "viewport", expect: 200 },
  { group: "confidentiality", file: "institutional-sign-in-390x844", host: `www.${DOMAIN}`, path: "/sign-in", viewport: PHONE, mode: "viewport", expect: 200 },
];

mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  args: [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--no-proxy-server",
    `--host-resolver-rules=MAP ${DOMAIN} 127.0.0.1${PORT}, MAP *.${DOMAIN} 127.0.0.1${PORT}`,
  ],
});

const results = [];
let failures = 0;

for (const job of JOBS) {
  const url = `${BASE.protocol}//${job.host}${PORT}${job.path}`;
  const dir = join(OUT, job.group);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${job.file}.jpg`);
  const record = {
    group: job.group,
    file: `pr-165-final/${job.group}/${job.file}.jpg`,
    route: job.path,
    host: job.host,
    url,
    viewport: `${job.viewport.width}x${job.viewport.height}`,
    mode: job.mode,
    commit: COMMIT,
    capturedAt: CAPTURED_AT,
    status: null,
    bytes: null,
    ok: true,
    problems: [],
  };

  const context = await browser.newContext({
    viewport: job.viewport,
    colorScheme: "light",
    deviceScaleFactor: job.scale ?? 1,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();

  try {
    const response = await page.goto(url, { waitUntil: "networkidle", timeout: 60_000 });
    record.status = response?.status() ?? null;
    if (record.status !== job.expect) {
      record.problems.push(`expected HTTP ${job.expect}, received ${record.status}`);
    }

    // Fonts and images must be settled: a screenshot taken mid-load misrepresents
    // the implementation as much as an edited one.
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(
        [...document.images].map((image) =>
          image.complete ? Promise.resolve() : new Promise((resolve) => {
            image.addEventListener("load", resolve, { once: true });
            image.addEventListener("error", resolve, { once: true });
          }),
        ),
      );
    });
    await page.waitForTimeout(350);

    if (job.action === "open-sectors-menu") {
      const trigger = page.locator(".beyu-nav-trigger").first();
      await trigger.click();
      await page.waitForTimeout(250);
    }
    if (job.action === "open-about-menu") {
      const trigger = page.locator(".beyu-nav-trigger").nth(1);
      await trigger.click();
      await page.waitForTimeout(250);
    }
    if (job.action === "open-mobile-drawer") {
      await page.locator(".beyu-mobile-nav summary").first().click();
      await page.waitForTimeout(250);
    }
    if (job.action === "scroll-sectors") {
      await page.locator("#sectors").scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
    }

    if (job.mode === "clip") {
      const element = page.locator(job.selector).first();
      await element.scrollIntoViewIfNeeded();
      await page.waitForTimeout(200);
      await element.screenshot({ path: file, type: "jpeg", quality: 88 });
    } else {
      await page.screenshot({
        path: file,
        type: "jpeg",
        quality: 84,
        fullPage: job.mode === "full",
      });
    }

    record.bytes = statSync(file).size;
  } catch (error) {
    record.ok = false;
    record.problems.push(`capture error: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await context.close();
  }

  if (record.problems.length) record.ok = false;
  if (!record.ok) failures += 1;
  results.push(record);
  console.log(
    `${record.ok ? "ok  " : "FAIL"} ${record.group.padEnd(16)} ${job.file.padEnd(42)} ${record.viewport.padEnd(10)} ${
      record.problems.join("; ")
    }`,
  );
}

await browser.close();

const groups = [...new Set(results.map((record) => record.group))];
const manifest = `# PR #165 — screenshot manifest

**Generated, not hand-written.** Every file below was captured by
\`scripts/evidence/capture-pr165-final.mjs\` from a real Chromium visiting the
running application. Nothing here is a mockup, a composed image, or an isolated
SVG render.

| Field | Value |
| --- | --- |
| Commit captured | \`${COMMIT}\` |
| Captured at (UTC) | ${CAPTURED_AT} |
| Application | \`next build\` + \`next start\` on loopback, canonical hosts mapped to \`127.0.0.1${PORT}\` |
| Browser | Chromium (Playwright), headless, \`reducedMotion: reduce\` |
| Colour scheme | light (the public surfaces are single-palette by design) |
| Images | ${results.length} |
| Failed captures | ${failures} |

## What each group answers

| Group | Question it answers |
| --- | --- |
| \`homepage/\` | Does the homepage hold together at 1920, 1440, 1366, 390 and 360? |
| \`globe/\` | Is the hero globe Africa-centred, is Madagascar present, is the official mark correct? |
| \`health/\` \`finance/\` \`agriculture/\` \`ujenzi/\` | Does each approved sector destination present its own sector, not the internal platform? |
| \`navigation/\` | Desktop navigation, the sector cards, the footer, and the public information pages |
| \`mobile/\` | The mobile drawer, the compact chrome, and the cards at phone widths |
| \`confidentiality/\` | A withheld route answered 404, a withdrawn hostname answered neutral, the sign-in surface without institutional disclosure |

## Captures

| File | Route | Host | Viewport | Mode | HTTP | Size |
| --- | --- | --- | --- | --- | --- | --- |
${results
  .map(
    (record) =>
      `| [\`${record.file.split("/").pop()}\`](${record.group}/${record.file.split("/").pop()}) | \`${record.route}\` | \`${record.host}\` | ${record.viewport} | ${record.mode} | ${record.status ?? "—"} | ${record.bytes ? `${Math.round(record.bytes / 1024)} KB` : "—"} |`,
  )
  .join("\n")}

## Integrity

* The HTTP status of every capture is asserted. A withheld route that answers
  anything other than **404**, or an approved route that answers anything other
  than **200**, fails the job that produced this package.
* Fonts are awaited (\`document.fonts.ready\`) and every image is awaited before
  the shutter, so a capture cannot show a half-loaded page.
* \`reducedMotion: reduce\` is set, so nothing is captured mid-animation.
* The capture date and commit above are stamped into every row of the machine
  record; the images themselves are the runner's output, unedited.
${groups.map((group) => `* \`${group}/\` — ${results.filter((record) => record.group === group).length} capture(s)`).join("\n")}
`;

writeFileSync(join(OUT, "screenshot-manifest.md"), manifest);
writeFileSync(join(OUT, "screenshot-manifest.json"), `${JSON.stringify({ commit: COMMIT, capturedAt: CAPTURED_AT, results }, null, 2)}\n`);
console.log(`\n${results.length - failures}/${results.length} captures clean → ${OUT}`);
process.exitCode = failures === 0 ? 0 : 1;
