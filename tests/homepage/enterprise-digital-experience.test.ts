import { existsSync, readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { baseUrl } from "../helpers/http";

const ROOT = process.cwd();
const read = (...segments: string[]) => readFileSync(path.join(ROOT, ...segments), "utf8");

const INSTITUTIONAL_ROUTES = [
  { route: "/about", file: "src/app/about/page.tsx", heading: "About BEYU" },
  { route: "/our-story", file: "src/app/our-story/page.tsx", heading: "Our Story" },
  { withheld: true, route: "/governance", file: "src/app/governance/page.tsx", heading: "Institutional Structure" },
  { withheld: true, route: "/ecosystem", file: "src/app/ecosystem/page.tsx", heading: "The BEYU Ecosystem" },
  { route: "/sectors", file: "src/app/sectors/page.tsx", heading: "Sectors" },
  { withheld: true, route: "/innovation", file: "src/app/innovation/page.tsx", heading: "Innovation at BEYU" },
  { withheld: true, route: "/noelia", file: "src/app/noelia/page.tsx", heading: "NOELIA" },
  { withheld: true, route: "/foundation", file: "src/app/foundation/page.tsx", heading: "BEYU Foundation" },
  { withheld: true, route: "/family-office", file: "src/app/family-office/page.tsx", heading: "Family Office" },
  { route: "/contact", file: "src/app/contact/page.tsx", heading: "Contact BEYU" },
  { route: "/news", file: "src/app/news/page.tsx", heading: "News" },
  { route: "/privacy", file: "src/app/privacy/page.tsx", heading: "Privacy Policy" },
  { route: "/terms", file: "src/app/terms/page.tsx", heading: "Terms of Use" },
  { route: "/security", file: "src/app/security/page.tsx", heading: "Security" },
] as const;

/**
 * WITHHELD ROUTES.
 *
 * Six of these files still exist and still carry their own metadata, but they are
 * no longer published: the body gate answers 404 on every host, and nothing about
 * them is advertised (see `public-route-policy.ts`). The live block below asserts
 * the 404 rather than the heading — the heading assertion is what a withdrawn
 * route must NOT satisfy.
 */
const PUBLISHED_ROUTES = INSTITUTIONAL_ROUTES.filter((item) => !("withheld" in item));

const FORBIDDEN_PUBLIC_UNDERSCORES = [
  "BEYU_OS",
  "HEALTH_OS",
  "FINANCE_OS",
  "AGRICULTURE_OS",
  "UJENZI_OS",
  "FOUNDATION_OS",
  "FAMILY_OFFICE_OS",
  "NOELIA_OS",
  "HEALTH_NOELIA",
  "FINANCE_NOELIA",
  "AGRICULTURE_NOELIA",
  "UJENZI_NOELIA",
] as const;

function getWithHost(pathname: string, host: string): Promise<{ status: number; body: string }> {
  const url = new URL(baseUrl());
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { hostname: url.hostname, port: url.port, path: pathname, method: "GET", headers: { host } },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
      },
    );
    req.on("error", reject);
    req.end();
  });
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const clean = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16));
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("BEYU Enterprise Digital Experience Transformation (BEYU-EDET)", () => {
  it("defines the canonical BEYU Signature Design System tokens and WCAG AA text contrast", () => {
    const css = read("src", "app", "globals.css");
    expect(css).toContain("--beyu-institutional-navy: #0B1F4D");
    expect(css).toContain("--beyu-institutional-gold: #D4A017");
    expect(css).toContain("--beyu-institutional-green: #536D46");
    expect(css).toContain("--beyu-institutional-green-ink: #354A2B");
    expect(css).toContain("--beyu-warm-ivory: #F7F5EF");
    expect(css).toContain("--beyu-deep-navy: #07152F");
    expect(css).toContain("--beyu-font-display:");

    // WCAG 2.2 AA contrast verification (>= 4.5:1 for normal text on light & ivory surfaces)
    expect(contrastRatio("#0B1F4D", "#FFFFFF")).toBeGreaterThanOrEqual(12);
    expect(contrastRatio("#0B1F4D", "#F7F5EF")).toBeGreaterThanOrEqual(11);
    expect(contrastRatio("#8A6A12", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#8A6A12", "#F7F5EF")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#354A2B", "#FFFFFF")).toBeGreaterThanOrEqual(7);
    expect(contrastRatio("#354A2B", "#EEF4EB")).toBeGreaterThanOrEqual(6.5);
    expect(contrastRatio("#FFFFFF", "#0B1F4D")).toBeGreaterThanOrEqual(12);
    expect(contrastRatio("#EEF4FC", "#07152F")).toBeGreaterThanOrEqual(14);
  });

  it("provides all institutional public routes with presentation-only metadata and zero external CDN dependencies", () => {
    for (const item of INSTITUTIONAL_ROUTES) {
      const fullPath = path.join(ROOT, item.file);
      expect(existsSync(fullPath), item.file).toBe(true);
      const source = read(item.file);
      expect(source, item.file).toContain("publicMetadataForResolution(");
      expect(source, item.file).not.toMatch(/https?:\/\/(?:fonts\.googleapis|cdn\.|unpkg|jsdelivr)/i);
      expect(source, item.file).not.toMatch(/family-trust-logo|FamilyTrustLogo/);
    }
  });

  it("includes custom vector architecture diagrams, interactive tablist semantics, and reduced-motion support", () => {
    const diagrams = read("src", "components", "public-interactive-diagrams.tsx");
    const motion = read("src", "components", "public-motion.tsx");
    const navMenu = read("src", "components", "public-nav-menu.tsx");
    const homepage = read("src", "app", "page.tsx");

    expect(diagrams).toContain('role="tablist"');
    expect(diagrams).toContain('role="tab"');
    expect(diagrams).toContain('role="tabpanel"');
    // SUPERSEDED BY X10: the architecture, orchestration and topology schematics
    // still exist for the authorised internal surfaces, but they are no longer
    // composed into the public homepage — an anonymous visitor is not taught the
    // platform's internal architecture. The component itself keeps its
    // interactive semantics.
    expect(diagrams).toContain("ConstitutionalArchitectureExplorer");
    expect(diagrams).toContain("HiveGovernanceSchematic");
    expect(diagrams).toContain("EcosystemTopologySchematic");
    expect(motion).toContain("prefers-reduced-motion: reduce");
    expect(navMenu).toContain("aria-expanded={isOpen}");
    expect(navMenu).toContain('event.key === "Escape"');

    // Homepage sequence after X10: hero identity → four approved sectors →
    // about → five values → news → invitation. The internal schematics are
    // deliberately absent from the public composition.
    expect(homepage).toContain("Bridging Care.");
    expect(homepage).toContain("Building Trust.");
    expect(homepage).not.toContain("ConstitutionalArchitectureExplorer");
    expect(homepage).not.toContain("EcosystemTopologySchematic");
    expect(homepage).not.toContain("HiveGovernanceSchematic");
    // The five values now come from the approved allowlist, not from inline copy.
    const content = read("src", "lib", "public-site-content.ts");
    for (const value of ["Trust", "Care", "Integrity", "Innovation", "Impact"]) {
      expect(content).toContain(`title: "${value}"`);
    }
    expect(homepage).toContain("PUBLIC_VALUES");
  });

  const serverReady =
    Boolean(process.env.BEYU_TEST_BASE_URL) && process.env.BEYU_TEST_CANONICAL_DOMAIN === "beyu.co.tz";

  it.skipIf(!serverReady)(
    "serves HTTP 200, host-scoped canonicals, clean institutional copy, and central-only indexing policy across live routes",
    async () => {
      for (const item of PUBLISHED_ROUTES) {
        const res = await getWithHost(item.route, "www.beyu.co.tz");
        expect(res.status, `www.beyu.co.tz${item.route}`).toBe(200);
        const clean = res.body.replace(/<!--[^>]{0,8}-->/g, "");
        const visible = clean.replace(/<script[\s\S]*?<\/script>/gi, "");

        expect(clean, item.route).toContain(item.heading);
        expect(clean, item.route).toContain(`rel="canonical" href="https://www.beyu.co.tz${item.route}"`);
        expect(visible, item.route).not.toContain('type="password"');

        for (const forbidden of FORBIDDEN_PUBLIC_UNDERSCORES) {
          expect(visible, `${item.route} must not expose ${forbidden}`).not.toContain(forbidden);
        }
      }

      // The withheld routes answer 404 on the canonical host and say nothing
      // about themselves on the page that answers instead.
      for (const item of INSTITUTIONAL_ROUTES) {
        if (!("withheld" in item)) continue;
        const res = await getWithHost(item.route, "www.beyu.co.tz");
        expect(res.status, `www.beyu.co.tz${item.route}`).toBe(404);
        expect(res.body, item.route).not.toContain(item.heading);
      }

      // Verify central-only routes emit noindex on non-central hosts while remaining reachable
      const healthAbout = await getWithHost("/about", "health.beyu.co.tz");
      expect(healthAbout.status).toBe(200);
      expect(healthAbout.body).toContain("noindex");
    },
    180_000,
  );
});
