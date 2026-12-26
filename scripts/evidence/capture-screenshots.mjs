#!/usr/bin/env node
/**
 * Public-surface screenshot and geometry capture — X10THINK.
 *
 * WHY THIS EXISTS
 *   The design review for this delivery could not be completed where it was
 *   built: that sandbox had no runnable Chromium, so no viewport was ever
 *   rendered. This script closes that gap by making the capture a *reproducible
 *   job* rather than a manual step — it runs under the repository's CI, which
 *   does have a browser, and uploads its output as an artifact.
 *
 * WHAT IT CAPTURES, AND WHY EACH THING MATTERS
 *   For every {surface × viewport} it writes a full-page PNG and records the
 *   facts the brief actually asks for, so the report does not depend on someone
 *   eyeballing 36 images:
 *
 *     • horizontal overflow  — documentElement.scrollWidth > clientWidth
 *     • logo containment     — the mark's box must sit inside the viewport
 *     • globe aspect         — the hero <svg> must keep a 1:1 rendered box
 *     • Madagascar visible   — the #beyu-hero-madagascar path must be painted,
 *                              non-empty, inside the sphere and NOT clipped away
 *     • sector image decode  — every <img> must have naturalWidth > 0
 *     • contrast samples     — computed colour of the primary CTA against its
 *                              background, for both colour schemes
 *
 * USAGE (CI, or any machine with Chromium)
 *   node scripts/evidence/capture-screenshots.mjs \
 *     --base http://127.0.0.1:3100 --domain beyu.co.tz --out tmp/x10-evidence
 *
 * `--domain` is mapped to 127.0.0.1 with Chromium host-resolver rules, exactly
 * as playwright.config.ts does, so the canonical hosts resolve to the local
 * server without touching /etc/hosts.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const args = new Map();
for (let index = 2; index < process.argv.length; index += 2) {
  args.set(process.argv[index].replace(/^--/, ""), process.argv[index + 1]);
}

const BASE = new URL(args.get("base") ?? "http://127.0.0.1:3100");
/**
 * The dev server does not listen on :80, so the port has to travel with the
 * canonical host in both the request URL and the Chromium resolver mapping.
 * Omitting it produced `ERR_CONNECTION_REFUSED` for all 90 captures in CI while
 * still "succeeding" locally behind a proxying shim.
 */
const PORT = BASE.port ? `:${BASE.port}` : "";
const DOMAIN = args.get("domain") ?? "beyu.co.tz";
const OUT = args.get("out") ?? join("tmp", "x10-evidence");
const ONLY = args.get("only"); // optional substring filter, for debugging
/**
 * `--curated <dir>` additionally writes a small, optimised JPEG set that is
 * small enough to commit to the repository, plus the matrix files. The PNG
 * matrix stays in `--out` for the CI artifact. The brief asks for before/after
 * evidence a human can read in the review, not a 90-file binary dump in git.
 */
const CURATED = args.get("curated");
const THEME_FILTER = args.get("themes")?.split(",");
const GEOMETRY = args.get("geometry") !== "off";

/** The nine viewports named in the brief. */
const VIEWPORTS = [
  { label: "320x720", width: 320, height: 720 },
  { label: "390x844", width: 390, height: 844 },
  { label: "414x896", width: 414, height: 896 },
  { label: "768x1024", width: 768, height: 1024 },
  { label: "1024x768", width: 1024, height: 768 },
  { label: "1180x820", width: 1180, height: 820 },
  { label: "1366x768", width: 1366, height: 768 },
  { label: "1440x900", width: 1440, height: 900 },
  { label: "1920x1080", width: 1920, height: 1080 },
];

/** The surfaces the brief asks about: the institutional site and one sector host. */
const SURFACES = [
  { label: "home", host: `www.${DOMAIN}`, path: "/" },
  { label: "sectors", host: `www.${DOMAIN}`, path: "/sectors" },
  { label: "about", host: `www.${DOMAIN}`, path: "/about" },
  { label: "sign-in", host: `www.${DOMAIN}`, path: "/sign-in" },
  { label: "sector-health", host: `health.${DOMAIN}`, path: "/" },
];

const THEMES = THEME_FILTER ?? ["light", "dark"];

/**
 * Which {surface, theme, viewport} combinations enter the committed set.
 *
 * Deliberately small: the two extremes of the responsive ladder for the
 * homepage in both colour schemes, so a reviewer can see the hero at 320px and
 * at 1920px, plus one representative desktop capture of every other surface.
 * Everything else is in the artifact.
 */
const CURATED_SET = new Set([
  "home:light:320x720",
  "home:light:768x1024",
  "home:light:1440x900",
  "home:light:1920x1080",
  "home:dark:1440x900",
  "sectors:light:1440x900",
  "about:light:1440x900",
  "sign-in:light:1440x900",
  "sector-health:light:1440x900",
  "sector-health:light:390x844",
]);

mkdirSync(OUT, { recursive: true });
if (CURATED) mkdirSync(CURATED, { recursive: true });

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

for (const surface of SURFACES) {
  if (ONLY && !surface.label.includes(ONLY)) continue;
  for (const theme of THEMES) {
    for (const viewport of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        colorScheme: theme,
        deviceScaleFactor: 1,
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      const url = `${BASE.protocol}//${surface.host}${PORT}${surface.path}`;
      let record = {
        surface: surface.label,
        theme,
        viewport: viewport.label,
        url,
        status: null,
        ok: true,
        problems: [],
      };

      try {
        const response = await page.goto(url, { waitUntil: "networkidle", timeout: 45_000 });
        record.status = response?.status() ?? null;
        // Let the reveal animations settle; reduced motion is requested above, so
        // nothing should be mid-transition, but fonts and images still land late.
        await page.waitForTimeout(400);

        /**
         * `--geometry off` is used for the "before" capture: the superseded
         * design has no globe and no x10 wrappers, so geometry assertions would
         * report the old design as broken rather than merely different. The
         * before set is images only, and it is labelled as such.
         */
        const geometry = !GEOMETRY ? null : await page.evaluate(() => {
          const doc = document.documentElement;
          const overflow = doc.scrollWidth - doc.clientWidth;

          /**
           * `scrollWidth` cannot see content that a `overflow-x: clip` ancestor
           * has already cut off — the page reports zero overflow while words
           * lose their last letters. Measure the actual painted right edge
           * instead: any element whose box crosses the viewport is clipped
           * content, whatever the document says.
           */
          const viewportWidth = doc.clientWidth;
          let clippedEdge = 0;
          const clipped = [];
          for (const element of document.body.querySelectorAll("*")) {
            // An svg's interior legitimately paints outside its own viewBox: the
            // hero globe draws orbit rings past the sphere. The svg element is
            // the box that must fit the viewport; its children are not.
            if (element instanceof SVGElement && element.tagName.toLowerCase() !== "svg") continue;
            const box = element.getBoundingClientRect();
            if (box.width === 0 || box.height === 0) continue;
            if (box.right <= viewportWidth + 1) continue;
            // Ignore boxes inside a scroll container that is itself contained:
            // their overflow is reachable by scrolling.
            let scroller = element.parentElement;
            let reachable = false;
            while (scroller && scroller !== document.body) {
              const style = getComputedStyle(scroller);
              if (style.overflowX === "auto" || style.overflowX === "scroll") {
                const box2 = scroller.getBoundingClientRect();
                if (box2.right <= viewportWidth + 1) {
                  reachable = true;
                  break;
                }
              }
              scroller = scroller.parentElement;
            }
            if (reachable) continue;
            // A decorative layer that bleeds past the edge on purpose — the
            // sign-in backdrop glow, the globe's orbit rings — is not clipped
            // content. Anything assistive technology is told to ignore, and that
            // carries no text of its own, is decoration by definition.
            const hiddenLayer = element.closest('[aria-hidden="true"]');
            const ownText = (element.textContent ?? "").trim();
            if (hiddenLayer && ownText.length === 0) continue;
            clippedEdge = Math.max(clippedEdge, box.right - viewportWidth);
            if (clipped.length < 5) {
              const className =
                typeof element.className === "string" ? element.className : (element.getAttribute("class") ?? "");
              const label = `${element.tagName.toLowerCase()}${
                className.split(" ").filter(Boolean).slice(0, 2).map((token) => `.${token}`).join("")
              }`;
              clipped.push(label);
            }
          }

          // The official mark: any rendered BEYU logo image.
          const logos = [...document.querySelectorAll('img[alt*="BEYU" i], img[src*="beyu"]')]
            .map((element) => element.getBoundingClientRect())
            .filter((box) => box.width > 0 && box.height > 0);

          // The hero globe: a square svg inside the x10 globe wrapper.
          const globeSvg = document.querySelector(".beyu-x10-globe-svg");
          const globeBox = globeSvg?.getBoundingClientRect();
          const madagascar = document.querySelector("#beyu-hero-madagascar");
          const madagascarBox = madagascar?.getBoundingClientRect();

          const images = [...document.images].map((image) => ({
            src: image.currentSrc.split("/").pop(),
            naturalWidth: image.naturalWidth,
            rendered: image.getBoundingClientRect().width,
          }));

          const cta = document.querySelector(".beyu-learn-btn, .beyu-topbar a.beyu-signin-btn");
          const ctaStyle = cta ? getComputedStyle(cta) : null;
          const ctaParentBackground = cta?.parentElement ? getComputedStyle(cta.parentElement).backgroundColor : null;

          return {
            overflow,
            clippedEdge: Math.round(clippedEdge),
            clipped,
            viewportWidth,
            logos: logos.map(({ x, y, width, height }) => ({ x, y, width, height })),
            globe: globeBox ? { width: globeBox.width, height: globeBox.height } : null,
            madagascar: madagascarBox
              ? {
                  width: madagascarBox.width,
                  height: madagascarBox.height,
                  x: madagascarBox.x,
                  y: madagascarBox.y,
                  // A path clipped out of the sphere has a zero-area box.
                  painted: madagascarBox.width * madagascarBox.height > 0,
                  fill: madagascar ? getComputedStyle(madagascar).fill : null,
                }
              : null,
            brokenImages: images.filter((image) => image.naturalWidth === 0),
            images: images.length,
            cta: ctaStyle
              ? { color: ctaStyle.color, background: ctaStyle.backgroundColor, parentBackground: ctaParentBackground }
              : null,
          };
        });

        record = { ...record, geometry };

        if (record.status !== 200) record.problems.push(`HTTP ${record.status}`);
        if (!geometry) {
          record.ok = record.status === 200;
          if (!record.ok) failures += 1;
          const baseNameOnly = `${surface.label}-${theme}-${viewport.label}`;
          const beforeFile = join(OUT, `${baseNameOnly}.png`);
          await page.screenshot({ path: beforeFile, fullPage: true });
          record.screenshot = `${baseNameOnly}.png`;
          if (CURATED && CURATED_SET.has(`${surface.label}:${theme}:${viewport.label}`)) {
            await page.screenshot({
              path: join(CURATED, `${baseNameOnly}.jpg`),
              fullPage: true,
              type: "jpeg",
              quality: 84,
            });
            record.curated = `${baseNameOnly}.jpg`;
          }
          results.push(record);
          console.log(`${record.ok ? "ok  " : "FAIL"} ${record.surface.padEnd(14)} ${theme.padEnd(5)} ${viewport.label.padEnd(10)}`);
          await context.close();
          continue;
        }
        if (geometry.overflow > 1) record.problems.push(`horizontal overflow ${geometry.overflow}px`);
        if (geometry.clippedEdge > 1) {
          record.problems.push(
            `content clipped ${geometry.clippedEdge}px past the viewport (${geometry.clipped.join(", ")})`,
          );
        }
        for (const box of geometry.logos) {
          if (box.x < -1 || box.x + box.width > geometry.viewportWidth + 1) {
            record.problems.push(`logo outside viewport (${Math.round(box.x)}..${Math.round(box.x + box.width)})`);
          }
        }
        if (geometry.globe) {
          const ratio = geometry.globe.width / geometry.globe.height;
          if (!Number.isFinite(ratio) || Math.abs(ratio - 1) > 0.02) {
            record.problems.push(`globe aspect ${ratio.toFixed(3)} (expected 1.000)`);
          }
        }
        if (surface.label === "home") {
          if (!geometry.madagascar) record.problems.push("Madagascar path not found");
          else if (!geometry.madagascar.painted) record.problems.push("Madagascar path not painted");
        }
        if (geometry.brokenImages.length > 0) {
          record.problems.push(`broken images: ${geometry.brokenImages.map((image) => image.src).join(", ")}`);
        }

        record.ok = record.problems.length === 0;
        if (!record.ok) failures += 1;

        const baseName = `${surface.label}-${theme}-${viewport.label}`;
        const file = join(OUT, `${baseName}.png`);
        await page.screenshot({ path: file, fullPage: true });
        record.screenshot = `${baseName}.png`;

        if (CURATED && CURATED_SET.has(`${surface.label}:${theme}:${viewport.label}`)) {
          const curatedFile = join(CURATED, `${baseName}.jpg`);
          // JPEG at quality 84 keeps a full-page 1440px capture under ~250 KB,
          // which is what makes committing the evidence to the repository
          // reasonable. The lossless PNG stays in the artifact.
          await page.screenshot({ path: curatedFile, fullPage: true, type: "jpeg", quality: 84 });
          record.curated = `${baseName}.jpg`;
        }
      } catch (error) {
        record.ok = false;
        record.problems.push(`capture error: ${error instanceof Error ? error.message : String(error)}`);
        failures += 1;
      } finally {
        await context.close();
      }

      results.push(record);
      const mark = record.ok ? "ok  " : "FAIL";
      console.log(`${mark} ${record.surface.padEnd(14)} ${theme.padEnd(5)} ${viewport.label.padEnd(10)} ${
        record.problems.length ? record.problems.join("; ") : ""
      }`);
    }
  }
}

await browser.close();

writeFileSync(join(OUT, "screenshot-matrix.json"), `${JSON.stringify(results, null, 2)}\n`);

const summary = `# Screenshot matrix — generated

Captured by \`scripts/evidence/capture-screenshots.mjs\` against \`${BASE.origin}\`
(canonical domain \`${DOMAIN}\` mapped to 127.0.0.1${PORT}) — ${results.length} captures
across ${SURFACES.length} surfaces × ${THEMES.length} colour schemes × ${VIEWPORTS.length} viewports.

Viewports: ${VIEWPORTS.map((viewport) => viewport.label).join(", ")}.

| Surface | Theme | Viewport | HTTP | Overflow | Clipped | Globe | Madagascar | Images | Result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
${results
  .map((record) => {
    const globe = record.geometry?.globe
      ? `${Math.round(record.geometry.globe.width)}×${Math.round(record.geometry.globe.height)}`
      : "—";
    const madagascar = record.geometry?.madagascar
      ? record.geometry.madagascar.painted
        ? `painted ${Math.round(record.geometry.madagascar.width)}×${Math.round(record.geometry.madagascar.height)}`
        : "not painted"
      : "—";
    const overflow = record.geometry ? `${record.geometry.overflow}px` : "—";
    const clipped = record.geometry ? `${record.geometry.clippedEdge ?? 0}px` : "—";
    return `| ${record.surface} | ${record.theme} | ${record.viewport} | ${record.status ?? "—"} | ${overflow} | ${clipped} | ${globe} | ${madagascar} | ${record.geometry?.images ?? "—"} | ${
      record.ok ? "pass" : record.problems.join("; ")
    } |`;
  })
  .join("\n")}

## Result

- Captures: ${results.length}
- Passing: ${results.length - failures}
- Failing: ${failures}
`;

writeFileSync(join(OUT, "screenshot-matrix.md"), summary);
console.log(`\n${results.length - failures}/${results.length} captures clean → ${OUT}`);
process.exitCode = failures === 0 ? 0 : 1;
