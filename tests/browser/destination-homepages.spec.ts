import { expect, test } from "@playwright/test";

/**
 * The anonymous public homepage, in a browser.
 *
 * THE SPLIT THIS FILE NOW RESPECTS
 *   It used to loop over all seven canonical hosts and assert, for every one of
 *   them, a marketing homepage carrying the CATALOGUE name ("Health OS"), a
 *   `<title>` that matched it, no password field, and a mobile drawer. Three of
 *   those hosts are withdrawn: their `/` is the neutral institutional sign-in.
 *   Asserting "no password field" and "#dest-title is visible" there could only
 *   pass while the withdrawal did not work.
 *
 *   The four published sectors keep the original checks, in public vocabulary —
 *   `#dest-title` reads "BEYU Health", never "Health OS". The three withdrawn
 *   hosts get the checks that describe what they actually serve: the shared
 *   sign-in, noindex, and no naming of the withdrawn destination.
 *
 * Run against a nonproduction server with the matching canonical domain configured.
 * Host is an HTTP routing input, not an authentication or authorization grant.
 */
const sectors = [
  { host: "health", publicName: "BEYU Health", catalogue: "Health OS" },
  { host: "finance", publicName: "BEYU Finance", catalogue: "Finance OS" },
  { host: "agriculture", publicName: "BEYU Agriculture", catalogue: "Agriculture OS" },
  { host: "ujenzi", publicName: "BEYU Ujenzi", catalogue: "Ujenzi OS" },
] as const;

/** Resolves, but publishes no site: the institutional sign-in only. */
const withdrawn = [
  { host: "foundation", forbidden: ["BEYU Foundation", "SHARED_FOUNDATION_OPERATIONS"] },
  { host: "familyoffice", forbidden: ["Family Office", "SHARED_FAMILY_OFFICE"] },
  { host: "noelia", forbidden: ["Noelia", "NOELIA_AI"] },
] as const;

const domain = process.env.BEYU_TEST_CANONICAL_DOMAIN;
const base = new URL(process.env.BEYU_TEST_BASE_URL ?? "http://127.0.0.1:3100");
const port = base.port;
const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(base.hostname);
const hostFor = (label: string) => `${label ? `${label}.` : ""}${domain}${port ? `:${port}` : ""}`;
const widths = [320, 360, 390, 430, 480, 768, 1024, 1280, 1440, 1920];

test.describe("anonymous destination homepages", () => {
  test.skip(!domain, "Set BEYU_TEST_CANONICAL_DOMAIN to match the nonproduction server");
  test.beforeAll(() => {
    if (!loopback) throw new Error("Destination browser tests require a loopback server");
  });

  for (const sector of sectors) {
    test(`${sector.host}: content, sign-in and responsive layouts`, async ({ page }, testInfo) => {
      const origin = `${base.protocol}//${hostFor(sector.host)}`;
      await page.goto(`${origin}/`);

      // The public name, in the heading and in the tab.
      await expect(page.locator("#dest-title")).toContainText(sector.publicName, { ignoreCase: true });
      await expect(page).toHaveTitle(new RegExp(sector.publicName, "i"));
      // …and never the catalogue name.
      const html = await page.content();
      expect(html).not.toContain(sector.catalogue);

      await expect(page.locator("main")).toHaveCount(1);
      await expect(page.getByRole("link", { name: /sign in/i }).first()).toHaveAttribute("href", "/sign-in");
      // A public page is not the credential form.
      await expect(page.locator('input[type="password"]')).toHaveCount(0);
      await expect(page.locator("footer")).toBeVisible();

      for (const width of widths) {
        for (const height of [Math.max(width * 2, 640), Math.max(Math.floor(width * 0.56), 320)]) {
          await page.setViewportSize({ width, height });
          const dimensions = await page.evaluate(() => ({
            viewport: document.documentElement.clientWidth,
            scroll: document.documentElement.scrollWidth,
          }));
          expect(dimensions.scroll, `${sector.host} ${width}x${height}`).toBeLessThanOrEqual(dimensions.viewport);
          await expect(page.locator("#dest-title")).toBeVisible();
        }
      }

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.screenshot({ path: testInfo.outputPath(`${sector.host}-homepage.png`), fullPage: true });

      await page.setViewportSize({ width: 390, height: 844 });
      const menu = page.locator(".beyu-mobile-nav summary");
      await expect(menu).toBeVisible();
      await menu.focus();
      await page.keyboard.press("Enter");
      await expect(page.locator(".beyu-mobile-nav nav")).toBeVisible();
      await page.emulateMedia({ reducedMotion: "reduce" });
      await expect(page.locator('a[href="#dest-main"]')).toHaveCount(1);

      await page.goto(`${origin}/sign-in`);
      await expect(page.locator('input[type="password"]')).toBeVisible();
      await expect(page.locator("#dest-title")).toHaveCount(0);
      // The sign-in names the sector in public words.
      expect(await page.content()).toContain(`aria-label="Sign in to ${sector.publicName}"`);
    });
  }

  for (const entry of withdrawn) {
    test(`${entry.host}: withdrawn host serves the institutional sign-in, not a site`, async ({ page }, testInfo) => {
      const origin = `${base.protocol}//${hostFor(entry.host)}`;
      await page.goto(`${origin}/`);

      // The institution is reachable; the destination is not published.
      await expect(page.locator('input[type="password"]')).toBeVisible();
      await expect(page.locator("#dest-title")).toHaveCount(0);
      await expect(page.locator(".beyu-mobile-nav")).toHaveCount(0);
      await expect(page).toHaveTitle(/BEYU/);

      const html = await page.content();
      for (const forbidden of entry.forbidden) {
        expect(html, `${entry.host} must not publish ${forbidden}`).not.toContain(forbidden);
      }

      // Still a usable page at the narrowest width — no horizontal overflow.
      for (const width of widths) {
        await page.setViewportSize({ width, height: Math.max(width * 2, 640) });
        const dimensions = await page.evaluate(() => ({
          viewport: document.documentElement.clientWidth,
          scroll: document.documentElement.scrollWidth,
        }));
        expect(dimensions.scroll, `${entry.host} ${width}`).toBeLessThanOrEqual(dimensions.viewport);
        await expect(page.locator('input[type="password"]')).toBeVisible();
      }

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.screenshot({ path: testInfo.outputPath(`${entry.host}-institutional-sign-in.png`), fullPage: true });
    });
  }

  test("central homepage remains distinct; lookalike host cannot select a destination", async ({ page }, testInfo) => {
    await page.goto(`${base.protocol}//${hostFor("")}/`);
    await expect(page.locator(".beyu-home-shell")).toBeVisible();
    await expect(page.locator("#dest-title")).toHaveCount(0);
    for (const width of widths) {
      for (const height of [Math.max(width * 2, 640), Math.max(Math.floor(width * 0.56), 320)]) {
        await page.setViewportSize({ width, height });
        const dimensions = await page.evaluate(() => ({
          viewport: document.documentElement.clientWidth,
          scroll: document.documentElement.scrollWidth,
        }));
        expect(dimensions.scroll, `central ${width}x${height}`).toBeLessThanOrEqual(dimensions.viewport);
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: testInfo.outputPath("central-homepage.png"), fullPage: true });
    await page.goto(`${base.protocol}//health.${domain}.attacker.example${port ? `:${port}` : ""}/`);
    await expect(page.locator("#dest-title")).toHaveCount(0);
    await expect(page.locator('input[type="password"]')).toBeVisible();
  });
});
