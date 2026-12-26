/**
 * BEYU X10 — public homepage presentation invariants.
 *
 * SUPERSEDES "Institutional Premium 2.0".
 *
 * The previous version of this file protected the *internal* story: the four
 * tiers of ownership (family trust → holding company → country holdings →
 * sector operating companies), the control-plane/kernel/intelligence-layer
 * diagram, the nonprofit sister institution, NOELIA and HIVE. Several of its
 * assertions required those facts to be PRESENT on the public homepage.
 *
 * That contract is now the confidentiality defect: the mandate requires
 * "PUBLIC BY APPROVAL. PRIVATE BY DEFAULT.", and none of those structures is
 * approved for publication. Those assertions are removed — deliberately, and
 * replaced by the inverse assertions below — rather than weakened. The facts
 * themselves are unchanged and still true; they are simply no longer public.
 *
 * What still holds, and is still tested here:
 *   • the official palette and tokens
 *   • the official mark, and the absence of any substitute brand
 *   • no external image, font or CDN dependency
 *   • no fabricated performance, asset, project or impact figures
 *   • a real responsive ladder across the brief's viewports
 *   • reduced-motion, focus visibility, touch sizing and labelled footer landmarks
 *
 * Rendering, contrast and layout are covered by
 * `tests/browser/homepage-accessibility.spec.ts` (axe-core + Playwright), which
 * needs a browser and a running canonical-host server.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CANONICAL_SURFACES, FOUNDATION_ORGANIZATION, SECTOR_OPERATING_SYSTEMS } from "@/lib/operating-system-catalog";
import { PUBLIC_SECTORS, PUBLIC_SITE_ALLOWED_ROUTES, PUBLIC_VALUES } from "@/lib/public-site-content";

const read = (path: string) => readFileSync(path, "utf8");
const page = read("src/app/page.tsx");
const css = read("src/app/globals.css");
const navigation = read("src/components/public-navigation.tsx");
const globe = read("src/components/hero-africa-globe.tsx");
const content = read("src/lib/public-site-content.ts");

/** Comment-free source: assertions must test code, not prose about code. */
const stripComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const pageCode = stripComments(page);

describe("BEYU X10 — design tokens and identity", () => {
  it("preserves the official palette exactly and adds no competing brand colour", () => {
    for (const token of [
      "--beyu-institutional-navy: #0B1F4D",
      "--beyu-institutional-gold: #D4A017",
      "--beyu-institutional-green: #536D46",
      "--beyu-warm-ivory: #F7F5EF",
      "--beyu-deep-navy: #07152F",
    ]) {
      expect(css).toContain(token);
    }
    // The X10 layer introduces layout tokens only — never a new palette.
    const x10Layer = css.slice(css.indexOf("BEYU X10"));
    expect(x10Layer).toContain("--x10-navy:");
    expect(x10Layer).toContain("--x10-gold:");
    expect(x10Layer).toContain("--x10-ivory:");
  });

  it("keeps the official mark and motto as the homepage identity", () => {
    expect(page).toContain("<BeyuOsLogo");
    // The motto is set as two lines in the reference composition.
    expect(pageCode).toMatch(/Bridging Care\./);
    expect(pageCode).toMatch(/Building Trust\./);
    // The family trust mark must never be the public institutional identity.
    expect(pageCode).not.toContain("family-trust-logo");
    expect(pageCode).not.toContain('from "next/image"');
  });

  it("places the official BEYU mark over Africa, unmodified, on a light plate", () => {
    // docs/branding/README.md forbids cropping, recolouring or merging the
    // official mark, so it is rendered as an untouched PNG on a light plate.
    expect(globe).toContain("BEYU_OS_ASSETS.official");
    // The plate is sized in CSS (`object-fit: contain`), not by cropping the PNG.
    expect(css).toContain(".beyu-x10-globe-medallion img {");
    expect(css).toMatch(/\.beyu-x10-globe-medallion img \{[\s\S]{0,200}object-fit: contain;/);
    expect(globe).not.toMatch(/filter:|hue-rotate|mix-blend-mode|drop-shadow/i);
    // The globe is a real generated vector, not an imported picture.
    expect(globe).toContain("HERO_GLOBE_GEOMETRY");
    expect(globe).toContain("paths.africa");
    // Madagascar is the acceptance marker for the Africa-centred framing.
    expect(globe).toContain("madagascar");
  });

  it("keeps every illustration self-contained — no external image or font dependency", () => {
    for (const source of [page, globe, navigation]) {
      expect(source).not.toMatch(/https?:\/\/(?!wa\.me)/i);
      expect(source).not.toMatch(/fonts\.googleapis|cdn\.|unpkg|jsdelivr/i);
      expect(source).not.toContain('<img src="http');
    }
    // The ONE identity raster asset on the homepage is the official mark, which
    // arrives through the shared `BeyuOsLogo` component; the four sector
    // photographs are served from this repository's /public via the allowlist.
    expect(page).toContain("<BeyuOsLogo");
    expect(globe).toContain("BEYU_OS_ASSETS.official");
    expect(content).toContain("/brand/sectors/");
    expect(pageCode).not.toMatch(/https?:\/\/[^"']*\.(?:jpg|png|webp)/i);
  });
});

describe("BEYU X10 — public scope", () => {
  it("keeps the public sector set to the four approved sectors", () => {
    expect(PUBLIC_SECTORS.map((sector) => sector.name)).toEqual(["Health", "Finance", "Agriculture", "Ujenzi"]);
    // The internal catalogue is still closed at four Sector OSs; it is simply
    // not what the public page reads.
    expect(SECTOR_OPERATING_SYSTEMS).toHaveLength(4);
    expect(SECTOR_OPERATING_SYSTEMS.map((sector) => sector.code)).toEqual(["FINANCE", "HEALTH", "AGRICULTURE", "UJENZI"]);
    expect(FOUNDATION_ORGANIZATION.destinationType).not.toBe("SECTOR_OS");
    expect(CANONICAL_SURFACES.map((surface) => surface.code).sort()).toEqual(["FAMILY_OFFICE", "NOELIA_AI"]);
  });

  it("does not publish the ownership architecture, the private stewardship capability or the platform internals", () => {
    // The inverse of the superseded assertions. Each term below was previously
    // REQUIRED to appear on the homepage.
    for (const term of [
      "Family Trust",
      "Holding Company",
      "Country Holding",
      "Family Office",
      "Foundation",
      "NOELIA",
      "HIVE",
      "RBAC",
      "Row Level Security",
      "control plane",
      "kernel",
    ]) {
      expect(pageCode, `public homepage must not publish ${JSON.stringify(term)}`).not.toContain(term);
    }
  });

  it("states the institution in approved public vocabulary only", () => {
    expect(content).toContain("PUBLIC_INSTITUTION");
    expect(PUBLIC_VALUES.map((value) => value.title)).toEqual(["Trust", "Care", "Integrity", "Innovation", "Impact"]);
    // The four sector facts are capability-neutral: no maturity or ranking claim.
    expect(pageCode).not.toMatch(/\bmarket[- ]leading\b/i);
    expect(pageCode).not.toMatch(/\bworld[- ]class\b/i);
  });
});

describe("BEYU X10 — honest institutional content", () => {
  it("publishes no fabricated financial, asset, project or impact figures", () => {
    // Currency amounts, rates, fund metrics and counted achievements.
    expect(pageCode).not.toMatch(/\b(?:USD|TZS|EUR|GBP)\s?\d/i);
    expect(pageCode).not.toMatch(/\b\d+(?:\.\d+)?\s?%/);
    expect(pageCode).not.toMatch(/\b(?:AUM|ROI|IRR|NAV)\b/);
    expect(pageCode).not.toMatch(
      /\b\d[\d,]*\+?\s+(?:projects|partners|beneficiaries|patients|farms|employees|customers|investors)\b/i,
    );
    // And the sector pages state the omission rather than hiding it.
    const destinations = read("src/lib/destination-homepages.ts");
    expect(destinations).toContain("publishes no");
  });

  it("preserves the live governed news feed and introduces no static replacement content", () => {
    // The strip is still the governed feed, but the server now answers first:
    // the homepage passes the announcements it read so the first paint is real
    // content (or the honest empty state) instead of skeleton placeholders.
    expect(page).toContain("<PublicNewsEvents limit={3} initial={announcements} />");
    expect(page).toContain("loadPublishedAnnouncements(3)");
    expect(page).not.toContain("2024");
  });

  it("links only approved public routes from the homepage", () => {
    // `/sign-in` is deliberately not in the content allowlist: it is the
    // authenticated entry point that every public page may link to, and it
    // grants nothing by itself.
    const entryRoutes = ["/sign-in"];
    const hrefs = [...page.matchAll(/href="(\/[^"#]*)"/g)].map((match) => match[1]);
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      expect([...PUBLIC_SITE_ALLOWED_ROUTES, ...entryRoutes], `homepage links ${href}`).toContain(href);
    }
  });
});

describe("BEYU X10 — accessibility and responsive engineering", () => {
  it("keeps reduced-motion, focus visibility and touch-target guarantees", () => {
    const x10Layer = css.slice(css.indexOf("BEYU X10"));
    expect(x10Layer).toContain("@media (prefers-reduced-motion: reduce)");
    // Focus visibility is a global guarantee of the public shell (declared once).
    expect(css).toMatch(/\.beyu-home-shell :is\(a, button, input, summary\):focus-visible/);
    expect(x10Layer).toMatch(/min-height: 4[04]px/);
  });

  it("declares the responsive ladder for the nine brief viewports, media-query-free above 1180px", () => {
    const x10Layer = css.slice(css.indexOf("BEYU X10"));
    for (const breakpoint of ["max-width: 1180px", "max-width: 980px", "max-width: 720px", "max-width: 420px", "max-width: 360px"]) {
      expect(x10Layer).toContain(`@media (${breakpoint})`);
    }
    // Horizontal overflow is clipped at the shell, so a stray wide child cannot
    // create a sideways scrollbar on a 320px phone.
    expect(x10Layer).toMatch(/overflow-x:\s*clip|overflow-x:\s*hidden/);
  });

  it("gives the Africa-centred globe one accessible name and hides its decoration", () => {
    expect(globe.match(/role="img"/g) ?? []).toHaveLength(1);
    expect(globe).toContain("aria-label=");
    expect(globe).toContain('aria-hidden="true"');
  });

  it("groups footer navigation into labelled landmarks", () => {
    for (const id of ["beyu-footer-sectors", "beyu-footer-institution", "beyu-footer-legal"]) {
      expect(navigation).toContain(`id="${id}"`);
      expect(navigation).toContain(`aria-labelledby="${id}"`);
    }
    expect(navigation).toContain("OFFICIAL_BEYU_CONTACT.cityCountry");
  });
});

describe("BEYU X10 — browser-gate regressions", () => {
  it("keeps the inactive sector pill boundary above 3:1 on the navy bar", () => {
    expect(css).toContain(".beyu-home-shell a.beyu-ecosystem-link {");
    expect(css).toContain("border-color: rgba(238, 244, 252, 0.4);");
    expect(css).not.toContain("rgba(238, 244, 252, 0.28)");
  });

  it("restates the compact chrome so Sign In stays inside a 320px viewport", () => {
    expect(css).toMatch(
      /@media \(max-width: 600px\) \{\s*\.beyu-home-shell \.beyu-topbar-inner \{\s*min-height: 68px;\s*gap: 10px;/,
    );
    expect(css).toMatch(/@media \(max-width: 400px\) \{[\s\S]*?\.beyu-home-shell \.beyu-brand-name \{\s*font-size: 16\.5px;/);
    expect(css).toMatch(/\.beyu-home-shell a\.beyu-signin-btn \{\s*padding-inline: 9px;/);
  });
});
