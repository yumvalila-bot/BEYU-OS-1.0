import { existsSync, readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { describe, expect, it } from "vitest";
import {
  canonicalApexHref,
  canonicalDestinationOrigin,
  canonicalPublicMetadataBase,
  resolveCanonicalHost,
} from "@/lib/canonical-hosts";
import { buildEcosystemDestinations } from "@/components/public-navigation";
import { baseUrl } from "../helpers/http";

const PUBLIC_UNDERSCORE_PRODUCT_NAMES = [
  "BEYU_OS",
  "FINANCE_OS",
  "HEALTH_OS",
  "AGRICULTURE_OS",
  "UJENZI_OS",
  "SHARED_FOUNDATION_OPERATIONS",
  "SHARED_FAMILY_OFFICE",
  "NOELIA_AI",
] as const;

const ALL_EIGHT_HOSTS = [
  { host: "www.beyu.co.tz", title: "BEYU — Bridging Care. Building Trust.", activeLabel: "BEYU Central" },
  { host: "finance.beyu.co.tz", title: "Finance OS", activeLabel: "Finance OS" },
  { host: "health.beyu.co.tz", title: "Health OS", activeLabel: "Health OS" },
  { host: "agriculture.beyu.co.tz", title: "Agriculture OS", activeLabel: "Agriculture OS" },
  { host: "ujenzi.beyu.co.tz", title: "Ujenzi OS", activeLabel: "Ujenzi OS" },
  { host: "foundation.beyu.co.tz", title: "BEYU Foundation", activeLabel: "BEYU Foundation" },
  { host: "familyoffice.beyu.co.tz", title: "Family Office", activeLabel: "Family Office" },
  { host: "noelia.beyu.co.tz", title: "Noelia AI", activeLabel: "Noelia AI" },
] as const;

function getWithHost(path: string, host: string): Promise<{ status: number; body: string }> {
  const url = new URL(baseUrl());
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { hostname: url.hostname, port: url.port, path, method: "GET", headers: { host } },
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

describe("universal 8-destination navigation and host-aware SEO contract", () => {
  it("resolves canonical www apex, metadataBase, and destination origins without preview URLs", () => {
    const prodOptions = { canonicalDomain: "beyu.co.tz", allowLocalhost: false };
    expect(canonicalApexHref(prodOptions)).toBe("https://www.beyu.co.tz/");
    expect(canonicalPublicMetadataBase(prodOptions, {})?.toString()).toBe("https://www.beyu.co.tz/");
    expect(canonicalPublicMetadataBase({ canonicalDomain: null, allowLocalhost: false }, {})).toBeUndefined();

    const central = resolveCanonicalHost("www.beyu.co.tz", prodOptions);
    expect(canonicalDestinationOrigin(central, prodOptions)).toBe("https://www.beyu.co.tz");

    const health = resolveCanonicalHost("health.beyu.co.tz", prodOptions);
    expect(canonicalDestinationOrigin(health, prodOptions)).toBe("https://health.beyu.co.tz");

    const neutral = resolveCanonicalHost("unknown.example.com", prodOptions);
    expect(canonicalDestinationOrigin(neutral, prodOptions)).toBeNull();

    const rootLayout = readFileSync(new URL("../../src/app/layout.tsx", import.meta.url), "utf8");
    expect(rootLayout).not.toContain("beyu-os-1-0.vercel.app");
    expect(existsSync(new URL("../../src/app/robots.ts", import.meta.url))).toBe(true);
    expect(existsSync(new URL("../../src/app/sitemap.ts", import.meta.url))).toBe(true);
  });

  it("defines all eight canonical destinations in consistent canonical order", () => {
    const items = buildEcosystemDestinations(
      (d) => (d.subdomain ? `https://${d.subdomain}.beyu.co.tz/` : d.href),
      "https://www.beyu.co.tz/",
    );
    expect(items.map((item) => item.shortLabel)).toEqual([
      "BEYU Central",
      "Finance OS",
      "Health OS",
      "Agriculture OS",
      "Ujenzi OS",
      "BEYU Foundation",
      "Family Office",
      "Noelia AI",
    ]);
    expect(items.map((item) => item.href)).toEqual([
      "https://www.beyu.co.tz/",
      "https://finance.beyu.co.tz/",
      "https://health.beyu.co.tz/",
      "https://agriculture.beyu.co.tz/",
      "https://ujenzi.beyu.co.tz/",
      "https://foundation.beyu.co.tz/",
      "https://familyoffice.beyu.co.tz/",
      "https://noelia.beyu.co.tz/",
    ]);
  });

  const serverReady = Boolean(process.env.BEYU_TEST_BASE_URL) && process.env.BEYU_TEST_CANONICAL_DOMAIN === "beyu.co.tz";

  it.skipIf(!serverReady)(
    "serves clean SEO metadata, canonical links, active 8-destination navigation, and zero underscore product names across all 8 public homepages",
    async () => {
      for (const entry of ALL_EIGHT_HOSTS) {
        const res = await getWithHost("/", entry.host);
        expect(res.status, entry.host).toBe(200);
        const text = res.body.replace(/<!--[^>]{0,8}-->/g, "");

        const visibleHtml = text.replace(/<script[\s\S]*?<\/script>/gi, "");

        expect(text, entry.host).toContain(`<title>${entry.title}</title>`);
        expect(text, entry.host).toMatch(new RegExp(`rel="canonical" href="https://${entry.host.replace(/\./g, "\\.")}/?"`));
        expect(text, entry.host).not.toContain("beyu-os-1-0.vercel.app");
        expect(visibleHtml, entry.host).toContain('aria-label="BEYU ecosystem destinations"');
        expect(visibleHtml, entry.host).toContain(`aria-current="page"`);

        for (const item of ALL_EIGHT_HOSTS) {
          expect(visibleHtml, `${entry.host} links ${item.activeLabel}`).toContain(item.activeLabel);
        }
        for (const bad of PUBLIC_UNDERSCORE_PRODUCT_NAMES) {
          expect(visibleHtml, `${entry.host} must not render ${bad}`).not.toContain(bad);
        }
      }
    },
    180_000,
  );

  it.skipIf(!serverReady)(
    "serves host-aware robots.txt and sitemap.xml that protect private routes",
    async () => {
      for (const entry of ALL_EIGHT_HOSTS) {
        const robots = await getWithHost("/robots.txt", entry.host);
        expect(robots.status, `${entry.host}/robots.txt`).toBe(200);
        expect(robots.body).toContain("Disallow: /os/");
        expect(robots.body).toContain("Disallow: /launcher");
        expect(robots.body).toContain("Disallow: /sign-in");
        expect(robots.body).toContain("Disallow: /api/");
        expect(robots.body).toContain(`Sitemap: https://${entry.host}/sitemap.xml`);

        const sitemap = await getWithHost("/sitemap.xml", entry.host);
        expect(sitemap.status, `${entry.host}/sitemap.xml`).toBe(200);
        expect(sitemap.body).toContain(`<loc>https://${entry.host}/</loc>`);
        expect(sitemap.body).toContain(`<loc>https://${entry.host}/news</loc>`);
        expect(sitemap.body).not.toContain("/os");
        expect(sitemap.body).not.toContain("/launcher");
        expect(sitemap.body).not.toContain("/sign-in");
      }

      const hostileRobots = await getWithHost("/robots.txt", "evil-health.beyu.co.tz");
      expect(hostileRobots.status).toBe(200);
      expect(hostileRobots.body).toContain("Disallow: /");
    },
    180_000,
  );
});
