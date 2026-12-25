/**
 * BEYU Institutional Premium 2.0 — homepage presentation invariants.
 *
 * These assertions protect the REFINEMENT, not a screenshot. Each one encodes a
 * rule the brief makes non-negotiable, so a later visual edit cannot quietly:
 *
 *   • redraw the palette or the official identity
 *   • flatten the four-tier constitutional chain into a slogan
 *   • imply that BEYU OS is a holding company
 *   • open the Sector OS catalogue beyond four
 *   • reintroduce fabricated institutional performance or impact figures
 *   • present BEYU Foundation as a subsidiary or a commercial operator
 *   • split NOELIA into competing personas, or HIVE into a second authority
 *   • drop reduced-motion handling, touch sizing or the responsive ladder
 *
 * They are source-text and contract assertions only. Rendering, contrast and
 * layout are covered by `tests/browser/homepage-accessibility.spec.ts` (axe-core
 * + Playwright), which needs a browser and a running canonical-host server.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CANONICAL_SURFACES, FOUNDATION_ORGANIZATION, SECTOR_OPERATING_SYSTEMS } from "@/lib/operating-system-catalog";

const read = (path: string) => readFileSync(path, "utf8");
const page = read("src/app/page.tsx");
const css = read("src/app/globals.css");
const artwork = read("src/components/homepage-artwork.tsx");
const diagrams = read("src/components/public-interactive-diagrams.tsx");
const navigation = read("src/components/public-navigation.tsx");

/** Comment-free source: assertions must test code, not prose about code. */
const stripComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("Institutional Premium 2.0 — design tokens and identity", () => {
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
    // The refinement layer introduces layout tokens only — never a new palette.
    const premiumLayer = css.slice(css.indexOf("BEYU INSTITUTIONAL PREMIUM 2.0"));
    expect(premiumLayer).toContain("--home-space-section:");
    expect(premiumLayer).toContain("--home-radius:");
    expect(premiumLayer).toContain("--home-line:");
    expect(premiumLayer).not.toMatch(/--home-accent(?:-alt)?:\s*#(?!d4a017|0b1f4d|536d46|f7f5ef|ffffff|07152f)/i);
  });

  it("keeps the official mark and motto as the homepage identity", () => {
    expect(page).toContain("<BeyuOsLogo");
    expect(page).toContain("Bridging Care. Building Trust.");
    expect(page).not.toContain("family-trust-logo");
    expect(page).not.toContain('from "next/image"');
  });

  it("keeps every illustration self-contained — no external image or font dependency", () => {
    for (const source of [artwork, diagrams, page]) {
      expect(source).not.toMatch(/https?:\/\/(?!wa\.me)/i);
      expect(source).not.toMatch(/fonts\.googleapis|cdn\.|unpkg|jsdelivr/i);
      expect(source).not.toContain("<img src=\"http");
    }
    // The ONE raster asset on the homepage is the byte-exact NOELIA portrait.
    expect(page).toContain("NOELIA_CANONICAL_APPEARANCE.path");
  });
});

describe("Institutional Premium 2.0 — constitutional accuracy", () => {
  it("renders the four tiers of authority in order", () => {
    const names = ["BEYU Family Trust", "BEYU Holding Company", "Country Holding Companies", "Sector Operating Companies"];
    for (const name of names) expect(page + diagrams).toContain(name);
    const source = stripComments(diagrams);
    const positions = names.map((name) => source.indexOf(name));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it("declares BEYU OS as the control plane, kernel and intelligence layer — never a holding company", () => {
    const source = stripComments(diagrams);
    expect(source).toContain("Constitutional control plane");
    expect(source).toContain("Enterprise operating kernel");
    expect(source).toContain("Governed intelligence layer");
    expect(source).toContain("It is not a holding company");
    // The control-plane band must not be drawn as a fifth tier.
    expect(source).not.toContain("{ index: \"Tier 05\"");
    expect(page).not.toMatch(/BEYU OS (?:is|as) (?:a|the) holding company/i);
  });

  it("keeps the Sector OS catalogue constitutionally closed at four and never invents a fifth", () => {
    expect(SECTOR_OPERATING_SYSTEMS).toHaveLength(4);
    expect(SECTOR_OPERATING_SYSTEMS.map((sector) => sector.code)).toEqual(["FINANCE", "HEALTH", "AGRICULTURE", "UJENZI"]);
    // Foundation and the two shared surfaces are not Sector OSs.
    expect(FOUNDATION_ORGANIZATION.destinationType).not.toBe("SECTOR_OS");
    expect(CANONICAL_SURFACES.map((surface) => surface.code).sort()).toEqual(["FAMILY_OFFICE", "NOELIA_AI"]);
  });
});

describe("Institutional Premium 2.0 — honest institutional content", () => {
  it("publishes no fabricated financial, asset, project or impact figures", () => {
    // Visible homepage copy only: SVG geometry attributes legitimately contain
    // percentages (gradient stops), so artwork source is excluded from a
    // numeric-claim scan that is about the words a visitor reads.
    const homepageCopy = stripComments(page);
    // Currency amounts, rates, fund metrics and counted achievements.
    expect(homepageCopy).not.toMatch(/\b(?:USD|TZS|EUR|GBP)\s?\d/i);
    expect(homepageCopy).not.toMatch(/\b\d+(?:\.\d+)?\s?%/);
    expect(homepageCopy).not.toMatch(/\b(?:AUM|ROI|IRR|NAV)\b/);
    expect(homepageCopy).not.toMatch(/\b\d[\d,]*\+?\s+(?:projects|partners|beneficiaries|patients|farms|employees|customers|investors)\b/i);
    // And the page states the omission rather than hiding it.
    expect(page).toContain("no unverified financial performance");
  });

  it("presents BEYU Foundation as an independent nonprofit sister organisation", () => {
    expect(page).toContain("independent nonprofit sister organisation");
    expect(page).toContain("not a subsidiary and not a commercial operating company");
    expect(navigation).toContain("Independent nonprofit sister organisation");
  });

  it("keeps NOELIA as one identity and HIVE as the sole orchestrator", () => {
    expect(page).toContain("Single canonical identity");
    expect(page).toContain("HIVE sole orchestrator");
    expect(page).toContain("No competing autonomous personas exist.");
    expect(page).toMatch(/HIVE<\/strong> runtime as its sole orchestrator/);
  });

  it("preserves the live governed news feed and introduces no static replacement content", () => {
    expect(page).toContain("<PublicNewsEvents limit={3} />");
    expect(page).not.toMatch(/https?:\/\/[^"']*\.(?:jpg|png|webp)/i);
    expect(page).not.toContain("2024");
  });
});

describe("Institutional Premium 2.0 — accessibility and responsive engineering", () => {
  it("keeps reduced-motion, focus visibility and touch-target guarantees", () => {
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain(".beyu-home-shell :is(a, button, input, summary):focus-visible");
    expect(css).toContain(".beyu-home-shell .beyu-mobile-nav summary { min-height: 44px; }");
    expect(css).toContain(".beyu-home-shell .beyu-mobile-nav > nav a { min-height: 44px; }");
    expect(css).toContain(".beyu-home-shell .beyu-system-cta { min-height: 44px; }");
  });

  it("declares the responsive ladder the brief tests, including the compact mobile hero", () => {
    const premiumLayer = css.slice(css.indexOf("BEYU INSTITUTIONAL PREMIUM 2.0"));
    for (const breakpoint of ["max-width: 1180px", "max-width: 960px", "max-width: 767px", "max-width: 600px", "max-width: 480px", "max-width: 359px"]) {
      expect(premiumLayer).toContain(`@media (${breakpoint})`);
    }
    // The mobile hero keeps the identity rather than shrinking unreadable cards.
    expect(premiumLayer).toContain(".beyu-hero-globe-full");
    expect(premiumLayer).toContain(".beyu-hero-globe-compact");
    expect(page).toContain("<HeroEcosystemGlobeCompact />");
  });

  it("keeps the architecture explorer keyboard-operable and the chain a real ordered list", () => {
    expect(diagrams).toContain('role="tablist"');
    expect(diagrams).toContain('role="tab"');
    expect(diagrams).toContain('aria-selected={selected}');
    expect(diagrams).toContain('role="tabpanel"');
    expect(diagrams).toContain('<ol className="beyu-chain-list">');
    expect(diagrams).toContain("<li key={tier.index} className=\"beyu-chain-tier\">");
  });

  it("groups footer navigation into labelled landmarks", () => {
    expect(navigation).toContain('aria-labelledby="beyu-footer-governance"');
    expect(navigation).toContain('aria-labelledby="beyu-footer-legal"');
    expect(navigation).toContain("Headquartered in Dar es Salaam, Tanzania");
  });
});

/**
 * Regressions the Playwright gate caught in CI. Each assertion pins the exact
 * value that failed, so the fix cannot be silently undone:
 *
 *   • `rgba(238, 244, 252, 0.28)` measured 2.35:1 against the #071535 ecosystem
 *     bar (the suite requires >= 3:1 for a control boundary). 0.4 composites to
 *     #636e85 = 3.51:1.
 *   • Raising the top bar height/gap/brand type in the premium layer outranked
 *     the legacy <= 400px rules, pushing the Sign In control 22px past a 320px
 *     viewport. The compact values must therefore be restated inside the layer.
 */
describe("Institutional Premium 2.0 — browser-gate regressions", () => {
  it("keeps the inactive ecosystem pill boundary above 3:1 on the navy bar", () => {
    expect(css).toContain(".beyu-home-shell a.beyu-ecosystem-link {");
    expect(css).toContain("border-color: rgba(238, 244, 252, 0.4);");
    expect(css).not.toContain("rgba(238, 244, 252, 0.28)");
  });

  it("keeps the mobile scrollable diagram regions keyboard reachable", () => {
    // Axe `scrollable-region-focusable`: the wrappers become horizontal scroll
    // containers below 767px, so each one needs a tab stop and a group name.
    expect(diagrams).toMatch(/className="beyu-topology-wrap"[\s\S]{0,400}?tabIndex=\{0\}/);
    expect(diagrams).toMatch(/className="beyu-hive-diagram-wrap"[\s\S]{0,700}?tabIndex=\{0\}/);
    expect(diagrams).toContain('role="group"');
    expect(css).toContain(".beyu-home-shell .beyu-topology-wrap:focus-visible");
  });

  it("restates the compact chrome so Sign In stays inside a 320px viewport", () => {
    expect(css).toMatch(
      /@media \(max-width: 600px\) \{\s*\.beyu-home-shell \.beyu-topbar-inner \{\s*min-height: 68px;\s*gap: 10px;/,
    );
    expect(css).toMatch(/@media \(max-width: 400px\) \{[\s\S]*?\.beyu-home-shell \.beyu-brand-name \{\s*font-size: 16\.5px;/);
    expect(css).toMatch(/\.beyu-home-shell a\.beyu-signin-btn \{\s*padding-inline: 9px;/);
  });
});
