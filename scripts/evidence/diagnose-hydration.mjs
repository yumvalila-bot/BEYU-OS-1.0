#!/usr/bin/env node
/**
 * BEYU X10THINK — client-hydration diagnostic.
 *
 * WHY THIS EXISTS
 *   The axe gate waits for the device-preference initializer's own marker
 *   (`documentElement.dataset.beyuTheme`) before it asserts anything about
 *   colour schemes. In CI that marker never appeared, on every host, with a
 *   30-second budget — so the client bundle either never executed or threw
 *   before the effect ran. A failing assertion says "no marker"; it does not
 *   say why. This script prints why.
 *
 * WHAT IT DOES
 *   It loads the canonical host through the same Chromium host-resolver mapping
 *   the capture harness and the Playwright config use, and records the facts a
 *   reviewer needs: console messages, uncaught page errors, failed requests,
 *   4xx/5xx responses for `/_next/*`, whether React hydrated, whether the
 *   preference initializer ran, and the security headers actually served.
 *
 *   It then repeats the load with `bypassCSP` so a Content-Security-Policy
 *   problem can be distinguished from a bundling problem in one run instead of
 *   two.
 *
 * WHAT IT IS NOT
 *   It asserts nothing and exits 0 either way. It is a lens, not a gate, and it
 *   touches nothing but loopback: the canonical domain is mapped to 127.0.0.1
 *   and the browser runs with `--no-proxy-server`.
 *
 * USAGE
 *   node scripts/evidence/diagnose-hydration.mjs --base http://127.0.0.1:3100
 */
import { chromium } from "playwright";

const args = new Map();
for (let index = 2; index < process.argv.length; index += 1) {
  if (!process.argv[index].startsWith("--")) continue;
  args.set(process.argv[index].replace(/^--/, ""), process.argv[index + 1]);
}

const BASE = new URL(args.get("base") ?? "http://127.0.0.1:3100");
const DOMAIN = args.get("domain") ?? "beyu.co.tz";
// The port has to travel with the canonical host; without it Chromium dials :80
// and reports ERR_CONNECTION_REFUSED, which looks like a server problem and is
// not one.
const PORT = BASE.port ? `:${BASE.port}` : "";
const PATHS = ["/", "/sectors"];

const browser = await chromium.launch({
  args: [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--no-proxy-server",
    `--host-resolver-rules=MAP ${DOMAIN} 127.0.0.1${PORT}, MAP *.${DOMAIN} 127.0.0.1${PORT}`,
  ],
});

const lines = [];
const say = (line = "") => lines.push(line);

async function probe(pathname, bypassCSP) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: "dark",
    reducedMotion: "reduce",
    bypassCSP,
  });
  const page = await context.newPage();

  const consoleMessages = [];
  const pageErrors = [];
  const failedRequests = [];
  const badResponses = [];
  const scriptResponses = [];

  page.on("console", (message) => consoleMessages.push(`${message.type()}: ${message.text()}`));
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  page.on("requestfailed", (request) =>
    failedRequests.push(`${request.url()} — ${request.failure()?.errorText ?? "unknown"}`),
  );
  page.on("response", (response) => {
    const status = response.status();
    if (status >= 400) badResponses.push(`${status} ${response.url()}`);
    if (response.request().resourceType() === "script") {
      scriptResponses.push(`${status} ${response.url()}`);
    }
  });

  const url = `${BASE.protocol}//www.${DOMAIN}${PORT}${pathname}`;
  let navigation = "no navigation result";
  try {
    const response = await page.goto(url, { waitUntil: "networkidle", timeout: 60_000 });
    navigation = `HTTP ${response?.status() ?? "?"}`;
  } catch (error) {
    navigation = `navigation failed: ${error}`;
  }

  // Give hydration every chance, then read the markers.
  await page.waitForTimeout(15_000);
  const state = await page.evaluate(() => ({
    theme: document.documentElement.dataset.beyuTheme ?? "(unset)",
    htmlClass: document.documentElement.className || "(empty)",
    colorScheme: document.documentElement.style.colorScheme || "(unset)",
    scriptTags: document.scripts.length,
    moduleScripts: [...document.scripts].filter((script) => script.type === "module").length,
    nextRuntime: typeof window.next !== "undefined",
    reactRoot: Boolean(document.querySelector("[data-reactroot]")) || document.documentElement.innerHTML.includes("<!--$-->"),
    bodyBackground: getComputedStyle(document.body).backgroundColor,
    sectorCards: document.querySelectorAll(".beyu-x10-sector-card").length,
    ecosystemLinks: document.querySelectorAll(".beyu-ecosystem-link").length,
  }));

  const headers = await page
    .evaluate(async () => {
      const response = await fetch(window.location.href, { method: "GET" });
      return {
        csp: response.headers.get("content-security-policy") ?? "(none)",
        coop: response.headers.get("cross-origin-opener-policy") ?? "(none)",
        corp: response.headers.get("cross-origin-resource-policy") ?? "(none)",
      };
    })
    .catch((error) => ({ csp: `header probe failed: ${error}`, coop: "", corp: "" }));

  await context.close();

  say(`## ${pathname}${bypassCSP ? " (CSP bypassed)" : ""}`);
  say();
  say(`- URL: ${url}`);
  say(`- Navigation: ${navigation}`);
  say(`- Hydration marker \`data-beyu-theme\`: ${state.theme}`);
  say(`- \`<html class>\`: ${state.htmlClass}`);
  say(`- \`<html> color-scheme\`: ${state.colorScheme}`);
  say(`- \`<script>\` tags: ${state.scriptTags} (module: ${state.moduleScripts})`);
  say(`- Next client runtime present: ${state.nextRuntime ? "yes" : "no"}`);
  say(`- Rendered surfaces: ${state.sectorCards} sector cards, ${state.ecosystemLinks} ecosystem links`);
  say(`- \`body\` background: ${state.bodyBackground}`);
  say(`- CSP: ${headers.csp}`);
  say(`- COOP/CORP: ${headers.coop} / ${headers.corp}`);
  say();
  say(`Script responses (${scriptResponses.length}):`);
  for (const entry of scriptResponses.slice(0, 25)) say(`- ${entry}`);
  say();
  say(`Bad responses (${badResponses.length}):`);
  for (const entry of badResponses.slice(0, 25)) say(`- ${entry}`);
  say();
  say(`Failed requests (${failedRequests.length}):`);
  for (const entry of failedRequests.slice(0, 25)) say(`- ${entry}`);
  say();
  say(`Page errors (${pageErrors.length}):`);
  for (const entry of pageErrors.slice(0, 25)) say(`- ${entry}`);
  say();
  say(`Console (${consoleMessages.length}):`);
  for (const entry of consoleMessages.slice(0, 40)) say(`- ${entry}`);
  say();
}

say("# Client-hydration diagnostic — generated");
say();
say(`Canonical domain \`${DOMAIN}\` mapped to \`127.0.0.1${PORT}\`, colour scheme \`dark\`.`);
say("This file records why a hydration marker was or was not present. It asserts nothing.");
say();

for (const pathname of PATHS) {
  await probe(pathname, false);
}
// One load with the policy bypassed separates "the CSP blocks the bundle" from
// "the bundle never reaches the browser".
await probe("/", true);

await browser.close();
console.log(lines.join("\n"));
