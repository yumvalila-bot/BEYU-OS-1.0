import "dotenv/config";
import "../setup-env";
import { test, expect } from "@playwright/test";
import { login } from "../helpers/http";

let cookie = "";
/**
 * The Family Office principal, used only by the drawer test below.
 *
 * The Family Office capabilities are held by `family@beyu.os`; GROUP_CEO is
 * deliberately not a holder. The drawer test asserts on those destinations, so
 * it must run as a principal that is actually granted them — otherwise it
 * demands navigation the backend denies, which is the dishonesty the
 * navigation-honesty invariant exists to prevent.
 */
let familyCookie = "";
test.beforeAll(async () => {
  test.setTimeout(120_000);
  cookie = await login("ceo@beyu.os");
  familyCookie = await login("family@beyu.os");
});

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies(cookie.split("; ").map(part => {
    const index = part.indexOf("=");
    return { name: part.slice(0, index), value: part.slice(index + 1), url: baseURL! };
  }));
});

test("Back and Next traverse actual application history with keyboard activation", async ({ page }) => {
  await page.goto("/os");
  // Administration is intentionally collapsed until opened or active.
  const primary = page.locator('nav[aria-label="Primary"]');
  await primary.locator("summary").filter({ hasText: "Administration" }).click();
  // Hydrated Next navigation, not a synthetic page sequence in the component.
  await primary.getByRole("link", { name: "System Settings", exact: true }).click();
  await expect(page).toHaveURL(/\/os\/settings$/);
  const administration = primary.locator("details").filter({ hasText: "Administration" });
  expect(await administration.evaluate((element) => (element as HTMLDetailsElement).open)).toBe(true);
  const history = page.getByRole("navigation", { name: "Page history" });
  await expect(history).toHaveCount(1);
  const back = history.getByRole("button", { name: "Back", exact: true });
  const next = history.getByRole("button", { name: "Next", exact: true });
  await back.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/os$/);
  await next.focus();
  await page.keyboard.press("Space");
  await expect(page).toHaveURL(/\/os\/settings$/);
  await back.click();
  await expect(page).toHaveURL(/\/os$/);
  await next.click();
  await expect(page).toHaveURL(/\/os\/settings$/);
});

for (const [width, height] of [[360, 800], [390, 844], [768, 900], [1024, 900], [1280, 800], [1440, 900]]) {
  test(`shared shell fits ${width}×${height} with intact artwork and usable history controls`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/os/ujenzi");
    const desktopNavigation = page.getByRole("complementary", { name: "BEYU OS module navigation" });
    if (width >= 1280) {
      await expect(desktopNavigation).toBeVisible();
      const sidebarBox = await desktopNavigation.boundingBox();
      expect(sidebarBox?.width).toBe(284);
      const primaryNavigation = desktopNavigation.locator('nav[aria-label="Primary"]');
      expect(await primaryNavigation.evaluate((element) => getComputedStyle(element).overflowY)).toBe("auto");
    } else {
      await expect(desktopNavigation).toBeHidden();
    }
    const history = page.getByRole("navigation", { name: "Page history" });
    await expect(history).toBeVisible();
    await expect(history).toHaveCount(1);
    for (const name of ["Back", "Next"]) {
      const button = history.getByRole("button", { name, exact: true });
      const box = await button.boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
      await button.focus();
      expect(await button.evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe("none");
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const brand = page.getByRole("link", { name: "Ujenzi OS — BEYU OS home" }).filter({ visible: true });
    await expect(brand).toHaveCount(1);
    expect(await brand.evaluate(el => getComputedStyle(el).color)).toBe("rgb(255, 255, 255)");
    const image = brand.locator("img");
    await expect(image).toHaveAttribute("src", "/brand/beyu-os-logo.png");
    expect(await image.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth === 1254)).toBe(true);
    const box = await image.boundingBox();
    expect(box!.width).toBe(box!.height);
    await page.screenshot({ path: `tmp/browser-results/shell-${width}.png`, fullPage: false });
  });
}

test("implemented shell domain labels and distinct Trust governance artwork", async ({ page }) => {
  for (const [path, name] of [["/os", "BEYU OS"], ["/os/finance", "Finance OS"], ["/os/agriculture", "Agriculture OS"], ["/os/foundation", "BEYU Foundation"], ["/os/ujenzi", "Ujenzi OS"], ["/os/family", "Family Office"]]) {
    await page.goto(path);
    await expect(page.getByRole("link", { name: `${name} — BEYU OS home` }).filter({ visible: true })).toHaveCount(1);
    await expect(page.getByRole("navigation", { name: "Page history" })).toHaveCount(1);
  }
  await expect(page.locator('img[src="/brand/beyu-family-trust-logo.png"]')).toHaveCount(1);
});

test("public surfaces and metadata resolve without an authenticated session", async ({ page, context }) => {
  await context.clearCookies();
  for (const path of ["/", "/enroll", "/not-a-real-beyu-route"]) {
    await page.goto(path);
    await expect(page.locator('img[src="/brand/beyu-os-logo.png"]').first()).toBeVisible();
  }
  await page.goto("/");
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/brand\/beyu-os-logo\.png$/);
  for (const path of ["/brand/favicon.png", "/manifest.webmanifest", "/brand/beyu-app-icon-192.png"]) {
    const response = await page.request.get(path);
    expect(response.status()).toBe(200);
  }
});

test("unauthenticated deep links still redirect, including Ujenzi and Health", async ({ page, context }) => {
  await context.clearCookies();
  // The canonical Sector OS routes (including `/os/health`, which serves the
  // same governed Health OS mount as `/health/os`) must fail closed to the
  // sign-in surface on a direct unauthenticated request.
  const protectedRoutes = [
    "/os",
    "/os/registry",
    "/os/organization-ownership",
    "/os/mcm",
    "/os/identity",
    "/os/organization",
    "/os/ownership",
    "/os/governance",
    "/os/assurance",
    "/os/hcm",
    "/os/documents",
    "/os/audit-events",
    "/os/registries",
    "/os/viz",
    "/os/family",
    "/os/communications",
    "/os/noelia",
    "/os/foundation",
    "/os/finance",
    "/os/health",
    "/os/agriculture",
    "/os/ujenzi",
    "/os/administration",
    "/os/administration/tenants",
    "/os/administration/memberships",
    "/os/administration/roles",
    "/os/administration/delegations",
    "/os/administration/audit",
    "/os/registration",
    "/os/settings",
    "/os/constitution",
    "/os/risk",
    "/os/compliance",
    "/os/audit",
    "/os/events",
    "/os/workflow",
    "/os/notifications",
    "/os/security",
    "/os/noelia/governance",
    "/os/legal",
    "/os/contracts",
    "/os/government-integrations",
    "/os/federation",
    "/os/blockchain",
    "/os/agriculture/capabilities",
    "/os/capital",
    "/os/waterfall",
    "/os/tax",
    "/os/finance/payments",
    "/os/family/trustee-command",
    "/os/family/capital",
    "/os/family/protection",
    "/health/os",
  ];
  expect(protectedRoutes).toHaveLength(53);
  for (const path of protectedRoutes) {
    const response = await page.request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(response.headers().location).toBe("/");
    await page.goto(path);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("navigation", { name: "Page history" })).toHaveCount(0);
  }
});

test("dark mode preserves the canonical artwork and contrast", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/os/finance");
  await expect(page.locator("html")).toHaveClass(/dark/);
  const brand = page.getByRole("link", { name: "Finance OS — BEYU OS home" }).filter({ visible: true });
  expect(await brand.evaluate(el => getComputedStyle(el).color)).toBe("rgb(255, 255, 255)");
  await expect(brand.locator("img")).toHaveAttribute("src", "/brand/beyu-os-logo.png");
  expect(await brand.locator("img").evaluate(el => getComputedStyle(el).filter)).toBe("none");
  await page.screenshot({ path: "tmp/browser-results/shell-dark.png" });
});


/** Switch the browser context to a second principal's session. */
async function useSession(
  context: import("@playwright/test").BrowserContext,
  baseURL: string | undefined,
  session: string,
) {
  await context.clearCookies();
  await context.addCookies(session.split("; ").map(part => {
    const index = part.indexOf("=");
    return { name: part.slice(0, index), value: part.slice(index + 1), url: baseURL! };
  }));
}

test("responsive module navigation supports mobile drawer, category expansion, search and keyboard close", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/os");

  const desktopSidebar = page.getByRole("complementary", { name: "BEYU OS module navigation" });
  await expect(desktopSidebar).toBeHidden();

  const trigger = page.getByRole("button", { name: "Open BEYU OS navigation" });
  await expect(trigger).toBeVisible();
  const triggerBox = await trigger.boundingBox();
  expect(triggerBox!.width).toBeGreaterThanOrEqual(44);
  expect(triggerBox!.height).toBeGreaterThanOrEqual(44);
  await trigger.click();

  const drawer = page.getByRole("dialog", { name: "Responsive BEYU OS navigation" });
  await expect(drawer).toBeVisible();
  const close = drawer.getByRole("button", { name: "Close BEYU OS navigation" });
  const closeBox = await close.boundingBox();
  expect(closeBox!.width).toBeGreaterThanOrEqual(44);
  expect(closeBox!.height).toBeGreaterThanOrEqual(44);
  await expect(drawer.getByText("Home", { exact: true })).toBeVisible();
  await expect(drawer.getByText("Enterprise", { exact: true })).toBeVisible();
  await expect(drawer.getByText("Governance & Trust", { exact: true })).toBeVisible();
  await expect(drawer.getByText("Sector Operating Systems", { exact: true })).toBeVisible();

  // Category expansion and module search, exercised against a destination this
  // principal genuinely holds. The shell lists only categories that survived
  // visibility filtering, so the CEO's drawer has all eight.
  const enterprise = drawer.locator("summary").filter({ hasText: "Enterprise" });
  await enterprise.click();
  await expect(drawer.getByRole("link", { name: "Family Office", exact: true })).toBeVisible();

  const search = drawer.getByRole("searchbox", { name: "Search modules" });
  const searchBox = await search.boundingBox();
  expect(searchBox!.height).toBeGreaterThanOrEqual(44);
  await search.fill("Family Office");
  await expect(drawer.getByRole("link", { name: "Family Office", exact: true })).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Finance OS", exact: true })).toHaveCount(0);

  await drawer.getByRole("button", { name: "Clear module search" }).click();
  await expect(search).toHaveValue("");

  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(trigger).toBeFocused();
});


test("the Family Office holder's drawer offers the Family Office destinations", async ({ page, context, baseURL }) => {
  // These destinations belong to `family@beyu.os`, not to GROUP_CEO: the
  // Family Office capabilities are a least-privilege grant. Asserting them as
  // the CEO would demand navigation the backend denies, so this case runs as
  // the principal that actually holds them.
  await useSession(context, baseURL, familyCookie);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/os");

  await page.getByRole("button", { name: "Open BEYU OS navigation" }).click();
  const drawer = page.getByRole("dialog", { name: "Responsive BEYU OS navigation" });
  await expect(drawer).toBeVisible();

  const enterprise = drawer.locator("summary").filter({ hasText: "Enterprise" });
  await enterprise.click();
  await expect(drawer.getByRole("link", { name: "Family Office", exact: true })).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Family Capital & Wealth", exact: true })).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Family Protection & Insurance", exact: true })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
});

test("mobile drawer fits the narrow 360×800 viewport", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/os");
  const trigger = page.getByRole("button", { name: "Open BEYU OS navigation" });
  await trigger.click();
  const drawer = page.getByRole("dialog", { name: "Responsive BEYU OS navigation" });
  await expect(drawer).toBeVisible();
  const drawerBox = await drawer.boundingBox();
  expect(drawerBox!.width).toBeLessThanOrEqual(324);
  expect(drawerBox!.height).toBe(800);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
});
