import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync(new URL("../../src/app/page.tsx", import.meta.url), "utf8");
const destinationHomepage = readFileSync(new URL("../../src/app/destination-homepage.tsx", import.meta.url), "utf8");
const artwork = readFileSync(new URL("../../src/components/homepage-artwork.tsx", import.meta.url), "utf8");
const newsFeed = readFileSync(new URL("../../src/components/public-news-events.tsx", import.meta.url), "utf8");
const governedSignIn = readFileSync(new URL("../../src/app/governed-sign-in.tsx", import.meta.url), "utf8");
const loginSurface = readFileSync(new URL("../../src/app/login-surface.tsx", import.meta.url), "utf8");

describe("BEYU public homepage reference upgrade and constitutional fidelity", () => {
  it("corrects mockup typos, removes underscore product names from public surfaces, and preserves constitutional Sector OS naming", () => {
    expect(page).not.toContain("LUENZI_OS");
    expect(artwork).not.toContain("LUENZI_OS");
    expect(artwork).toContain("Health OS");
    expect(artwork).toContain("Finance OS");
    expect(artwork).toContain("Agriculture OS");
    expect(artwork).toContain("Ujenzi OS");
    expect(artwork).not.toContain("HEALTH_OS");
    expect(artwork).not.toContain("FINANCE_OS");
    expect(artwork).not.toContain("AGRICULTURE_OS");
    expect(artwork).not.toContain("UJENZI_OS");
    expect(destinationHomepage).not.toContain("registryCode");
    expect(destinationHomepage).not.toContain("BEYU_OS");

    expect(page).not.toContain("governnd");
    expect(page).not.toContain("FOUNDATION_OS");
    expect(page).not.toContain("FAMILY_OFFICE_OS");
    expect(page).not.toContain("BEYUHEALTH.OS");
  });

  it("renders NOELIA via the canonical byte-exact asset registry with plain <img> and never uses screenshot substitutes", () => {
    expect(page).toContain("NOELIA_CANONICAL_APPEARANCE.path");
    expect(page).not.toContain('from "next/image"');
    expect(page).not.toContain("Beyu home page .png");
    expect(page).not.toContain("BEYU LOGIN PAGE .png");
  });

  it("wires live homepage news to /api/public/content with genuine empty/error states and no fabricated stories", () => {
    expect(page).toContain("<PublicNewsEvents");
    expect(newsFeed).toContain("/api/public/content");
    expect(newsFeed).toContain("No public announcements published yet");
    expect(newsFeed).not.toContain("2024");
  });

  it("provides real public institutional routes for News, Privacy, Terms, and Security", () => {
    expect(existsSync(new URL("../../src/app/news/page.tsx", import.meta.url))).toBe(true);
    expect(existsSync(new URL("../../src/app/news/[slug]/page.tsx", import.meta.url))).toBe(true);
    expect(existsSync(new URL("../../src/app/privacy/page.tsx", import.meta.url))).toBe(true);
    expect(existsSync(new URL("../../src/app/terms/page.tsx", import.meta.url))).toBe(true);
    expect(existsSync(new URL("../../src/app/security/page.tsx", import.meta.url))).toBe(true);

    expect(page).toContain('href="/news"');
    expect(page).toContain('href="/privacy"');
    expect(page).toContain('href="/terms"');
    expect(page).toContain('href="/security"');
  });

  it("includes reference homepage icons and connects canonical sign-in cleanly to public institutional pages", () => {
    expect(page).toContain("<SignInLockIcon");
    expect(page).toContain("<QuickAccessIcon");
    expect(page).toContain("<NewsMegaphoneIcon");
    expect(page).toContain("<JourneyHandshakeBadge");
    expect(page).toContain("Powering the BEYU ecosystem with integrated capabilities.");

    expect(governedSignIn).toContain("lg:sticky lg:top-8");
    expect(governedSignIn).toContain("Return to BEYU Homepage");
    expect(loginSurface).toContain('href="/privacy"');
    expect(loginSurface).toContain('href="/terms"');
    expect(loginSurface).toContain('href="/security"');
  });


  it("renders the transparent Africa globe with the official mark and four keyboard-reachable canonical sector links", async () => {
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { HeroEcosystemGlobe } = await import("@/components/homepage-artwork");
    const html = renderToStaticMarkup(
      createElement(HeroEcosystemGlobe, {
        sectorHrefs: {
          HEALTH: "/canonical-health",
          FINANCE: "/canonical-finance",
          AGRICULTURE: "/canonical-agriculture",
          UJENZI: "/canonical-ujenzi",
        },
      }),
    );

    expect(html).toContain('href="/brand/beyu-logo-mark.svg"');
    expect(html).toContain('aria-label="Explore Health OS: Care &amp; clinical"');
    expect((html.match(/tabindex="0"/g) ?? [])).toHaveLength(4);
    for (const href of ["/canonical-health", "/canonical-finance", "/canonical-agriculture", "/canonical-ujenzi"]) {
      expect(html).toContain(`href="${href}"`);
    }
    expect(html).not.toContain('<rect width="560" height="440"');
    expect(page).toContain("SECTOR_OPERATING_SYSTEMS.map((destination) => [destination.code, entryHref(destination)])");
    expect(artwork).toContain("not a depiction of BEYU premises");
  });

  it("keeps mobile navigation and core homepage controls touch-friendly", () => {
    const styles = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");
    expect(styles).toContain(".beyu-home-shell .beyu-mobile-nav summary { min-height: 44px; }");
    expect(styles).toContain(".beyu-home-shell .beyu-mobile-nav > nav a { min-height: 44px; }");
    expect(styles).toContain(".beyu-home-shell .beyu-system-cta { min-height: 44px; }");
    expect(styles).toContain("@media (prefers-reduced-motion: reduce)");
    expect(styles).toContain("@media (max-width: 480px)");
  });

});