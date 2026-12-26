import { test, expect, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const domain = process.env.BEYU_TEST_CANONICAL_DOMAIN;
const base = new URL(process.env.BEYU_TEST_BASE_URL ?? "http://127.0.0.1:3100");
const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(base.hostname);
/**
 * The approved public hosts and the sector labels the bar must render.
 *
 * X10 reduced the public site to one institution and four approved sectors.
 * The withdrawn hostnames (the separately governed nonprofit institution, the
 * private family stewardship capability and the internal intelligence layer)
 * still resolve, but only to an institutional sign-in with noindex metadata;
 * they are asserted by `tests/browser/homepage-confidentiality.spec.ts` instead.
 */
const destinations = ["", "health", "finance", "agriculture", "ujenzi"];
const ecosystemLabels = ["BEYU", "Health", "Finance", "Agriculture", "Ujenzi"];
const themes = ["light", "dark"] as const;
const axeWcagAaTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];
const viewports = [
  { label: "mobile", width: 390, height: 844 },
  { label: "desktop", width: 1440, height: 900 },
] as const;

type Rgba = { red: number; green: number; blue: number; alpha: number };
type EcosystemPresentation = {
  label: string;
  color: string;
  background: string;
  border: string;
  outlineColor: string;
  outlineStyle: string;
  outlineWidth: string;
  barBackground: string;
};

/** Parse the browser's computed RGB/RGBA serialization, never source literals. */
function rgba(value: string): Rgba {
  const match = value.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);
  if (!match) throw new Error(`Expected computed rgb()/rgba(), received ${value}`);
  return {
    red: Number(match[1]),
    green: Number(match[2]),
    blue: Number(match[3]),
    alpha: match[4] === undefined ? 1 : Number(match[4]),
  };
}

/** Alpha-composite a computed foreground/background colour in sRGB space. */
function over(foreground: Rgba, background: Rgba): Rgba {
  const alpha = foreground.alpha + background.alpha * (1 - foreground.alpha);
  if (alpha === 0) return { red: 0, green: 0, blue: 0, alpha: 0 };
  return {
    red: (foreground.red * foreground.alpha + background.red * background.alpha * (1 - foreground.alpha)) / alpha,
    green: (foreground.green * foreground.alpha + background.green * background.alpha * (1 - foreground.alpha)) / alpha,
    blue: (foreground.blue * foreground.alpha + background.blue * background.alpha * (1 - foreground.alpha)) / alpha,
    alpha,
  };
}

function luminance(color: Rgba): number {
  const linear = [color.red, color.green, color.blue].map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(first: Rgba, second: Rgba): number {
  const [high, low] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
}

async function presentation(link: Locator): Promise<EcosystemPresentation> {
  return link.evaluate((element) => {
    const style = getComputedStyle(element);
    const bar = element.closest<HTMLElement>(".beyu-ecosystem-bar");
    if (!bar) throw new Error("Ecosystem link has no ecosystem bar background");
    return {
      label: element.textContent?.trim() ?? "",
      color: style.color,
      background: style.backgroundColor,
      border: style.borderTopColor,
      outlineColor: style.outlineColor,
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth,
      barBackground: getComputedStyle(bar).backgroundColor,
    };
  });
}

function assertTextAndBoundaryContrast(state: string, value: EcosystemPresentation): void {
  const bar = rgba(value.barBackground);
  const controlBackground = over(rgba(value.background), bar);
  const textRatio = contrast(rgba(value.color), controlBackground);
  const boundaryRatio = contrast(over(rgba(value.border), controlBackground), bar);

  // Normal-size labels must clear WCAG 2.2 AA. The button boundary must also
  // remain distinguishable from the fixed navy bar (WCAG non-text contrast).
  expect(textRatio, `${state}: ${value.label} text contrast`).toBeGreaterThanOrEqual(4.5);
  expect(boundaryRatio, `${state}: ${value.label} control boundary contrast`).toBeGreaterThanOrEqual(3);
}

async function assertEcosystemControlStates(page: Page): Promise<void> {
  const links = page.locator(".beyu-ecosystem-link");
  await expect(links).toHaveCount(5);
  expect(await links.allTextContents()).toEqual(ecosystemLabels);
  await expect(page.locator('.beyu-ecosystem-link[aria-current="page"]')).toHaveCount(1);

  // Default state: assert every one of the five visible entries.
  for (let index = 0; index < await links.count(); index += 1) {
    assertTextAndBoundaryContrast("default", await presentation(links.nth(index)));
  }

  // Hover and keyboard focus are independently rendered states. Exercise every
  // link rather than treating the current destination as representative.
  for (let index = 0; index < await links.count(); index += 1) {
    const link = links.nth(index);
    await page.mouse.move(0, 0);
    await link.hover();
    expect(await link.evaluate((element) => element.matches(":hover")), `hover: ${index}`).toBe(true);
    // The control intentionally transitions its surface, border and ink. Wait
    // for the settled state so this checks the rendered hover palette rather
    // than an arbitrary animation frame between normal and hover.
    await page.waitForTimeout(200);
    assertTextAndBoundaryContrast("hover", await presentation(link));

    await page.mouse.move(0, 0);
    await page.waitForTimeout(200);
    await link.focus();
    await expect(link).toBeFocused();
    await page.waitForTimeout(200);
    const focused = await presentation(link);
    assertTextAndBoundaryContrast("focus", focused);
    expect(focused.outlineStyle, `focus: ${focused.label} outline style`).not.toBe("none");
    expect(parseFloat(focused.outlineWidth), `focus: ${focused.label} outline width`).toBeGreaterThan(0);
    expect(
      contrast(over(rgba(focused.outlineColor), rgba(focused.barBackground)), rgba(focused.barBackground)),
      `focus: ${focused.label} visible focus indicator contrast`,
    ).toBeGreaterThanOrEqual(3);
  }
}

function hostFor(label: string): string {
  return `${label ? `${label}.` : ""}${domain}${base.port ? `:${base.port}` : ""}`;
}

test.describe("public homepage automated accessibility", () => {
  test.skip(!domain, "Set BEYU_TEST_CANONICAL_DOMAIN for the local canonical-host server");
  test.beforeAll(() => { if (!loopback) throw new Error("Accessibility tests require a loopback server"); });

  for (const label of destinations) {
    test(`${label || "central"}: WCAG 2.2 AA ecosystem navigation across themes and layouts`, async ({ page }) => {
      test.setTimeout(180_000);
      const host = hostFor(label);

      for (const theme of themes) {
        await page.emulateMedia({ colorScheme: theme });
        for (const viewport of viewports) {
          await page.setViewportSize(viewport);
          await page.goto(`${base.protocol}//${host}/`, { waitUntil: "networkidle" });
          // The colour-scheme preference is applied by a client effect, so on a
          // cold development server `networkidle` can resolve before the client
          // chunks have compiled and hydrated. Wait for the initializer's own
          // marker instead of racing it, otherwise this fails with an empty
          // class attribute that says nothing about the design.
          await page
            .waitForFunction(
              () => document.documentElement.dataset.beyuTheme !== undefined,
              null,
              { timeout: 30_000 },
            )
            .catch(() => {
              throw new Error(
                `device preference initializer never ran for ${label || "central"} ${theme} ${viewport.label}`,
              );
            });
          if (theme === "dark") {
            await expect(page.locator("html")).toHaveClass(/dark/);
          } else {
            await expect(page.locator("html")).not.toHaveClass(/dark/);
          }

          const results = await new AxeBuilder({ page }).withTags(axeWcagAaTags).analyze();
          expect(
            results.violations.map(({ id, impact, nodes }) => ({ id, impact, targets: nodes.map((node) => node.target) })),
            `${label || "central"} ${theme} ${viewport.label}`,
          ).toEqual([]);
          await assertEcosystemControlStates(page);
        }
      }
    });
  }

  test("central institutional subpages: WCAG 2.2 AA and responsive zero-overflow", async ({ page }) => {
    test.setTimeout(180_000);
    const host = hostFor("");
    const subpages = ["/about", "/our-story", "/sectors", "/news", "/contact", "/privacy", "/terms", "/security"];

    for (const pathname of subpages) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${base.protocol}//${host}${pathname}`, { waitUntil: "networkidle" });
      const results = await new AxeBuilder({ page }).withTags(axeWcagAaTags).analyze();
      expect(
        results.violations.map(({ id, impact, nodes }) => ({ id, impact, targets: nodes.map((node) => node.target) })),
        `subpage ${pathname}`,
      ).toEqual([]);

      for (const width of [320, 390, 768, 1024, 1366, 1440, 1920]) {
        await page.setViewportSize({ width, height: 844 });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
        expect(overflow, `${pathname} overflow at ${width}px`).toBe(false);
      }
    }
  });

  test("regression: primary CTA contrast, header/drawer containment (320–1440px), and SVG text bounds", async ({ page }) => {
    test.setTimeout(120_000);
    const host = hostFor("");

    // 1. Button contrast regression (Sign In, the hero/sector CTAs) across light & dark color-scheme
    for (const theme of themes) {
      await page.emulateMedia({ colorScheme: theme });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${base.protocol}//${host}/`, { waitUntil: "networkidle" });

      for (const selector of [
        ".beyu-topbar a.beyu-signin-btn",
        ".beyu-learn-btn",
        // X10 renders the sector entry point as a card CTA, not a learn button.
        "#sectors a.beyu-x10-sector-cta",
      ]) {
        const el = page.locator(selector).first();
        await expect(el).toBeVisible();
        const colors = await el.evaluate((node) => {
          const style = getComputedStyle(node);
          // Link-style CTAs are transparent, so a naive read of their own
          // `backgroundColor` reports `rgba(0, 0, 0, 0)` and computes the ratio
          // against black. Resolve the first opaque ancestor surface instead.
          let probe: Element | null = node;
          let bg = "rgba(0, 0, 0, 0)";
          while (probe) {
            const candidate = getComputedStyle(probe).backgroundColor;
            if (candidate !== "rgba(0, 0, 0, 0)" && candidate !== "transparent") {
              bg = candidate;
              break;
            }
            probe = probe.parentElement;
          }
          return { color: style.color, bg };
        });
        expect(contrast(rgba(colors.color), rgba(colors.bg)), `${theme} ${selector} contrast`).toBeGreaterThanOrEqual(4.5);
      }

      // SVG text elements with sibling background rects must fit cleanly inside their bounding boxes
      const svgOverflows = await page.evaluate(() => {
        const issues: string[] = [];
        for (const svg of document.querySelectorAll("svg")) {
          if (svg.getBoundingClientRect().width === 0) continue;
          for (const t of svg.querySelectorAll("text")) {
            const tr = t.getBoundingClientRect();
            if (tr.width === 0) continue;
            const rect = t.parentElement?.querySelector("rect");
            if (rect) {
              const rr = rect.getBoundingClientRect();
              if (rr.width > 20 && (tr.right > rr.right + 4 || tr.left < rr.left - 4)) {
                issues.push(t.textContent?.trim() ?? "svg-text");
              }
            }
          }
        }
        return issues;
      });
      expect(svgOverflows, `${theme} SVG text overflows`).toEqual([]);
    }

    // 2. Header Sign In CTA containment at 1366, 1440, 1024, and 320px + mobile drawer containment at 320px
    for (const [width, height] of [[1440, 900], [1366, 900], [1024, 768], [320, 720]] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(`${base.protocol}//${host}/`, { waitUntil: "networkidle" });
      const signInBox = await page.locator(".beyu-topbar a.beyu-signin-btn").boundingBox();
      expect(signInBox, `Sign In visible at ${width}px`).not.toBeNull();
      expect(signInBox!.x).toBeGreaterThanOrEqual(0);
      expect(signInBox!.x + signInBox!.width, `Sign In right edge at ${width}px`).toBeLessThanOrEqual(width);

      if (width <= 1180) {
        const menuSummary = page.locator(".beyu-mobile-nav summary");
        await expect(menuSummary).toBeVisible();
        await menuSummary.click();
        const drawerBox = await page.locator(".beyu-mobile-nav nav").boundingBox();
        expect(drawerBox, `Mobile drawer open at ${width}px`).not.toBeNull();
        expect(drawerBox!.x, `Mobile drawer left edge at ${width}px`).toBeGreaterThanOrEqual(0);
        expect(drawerBox!.x + drawerBox!.width, `Mobile drawer right edge at ${width}px`).toBeLessThanOrEqual(width);
      }
    }
  });
});
