import { existsSync, readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { describe, expect, it } from "vitest";
import {
  canonicalApexHref,
  canonicalDestinationOrigin,
  canonicalPublicMetadataBase,
  resolveCanonicalHost,
} from "@/lib/canonical-hosts";
import { buildPublicSectorNavigation } from "@/components/public-navigation";
import { PUBLIC_SECTORS } from "@/lib/public-site-content";
import { SEO_DESTINATION_REGISTRY } from "@/lib/seo/seo-registry";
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

/**
 * The approved public hosts, after the X10 public-site reduction.
 *
 * The previous contract asserted eight destinations, including three surfaces
 * (the nonprofit sister institution, the private family stewardship capability
 * and the internal intelligence layer) that are no longer approved for public
 * presentation under "PUBLIC BY APPROVAL. PRIVATE BY DEFAULT.". Those three
 * hostnames still resolve, but they serve the institutional sign-in with
 * NEUTRAL, noindex metadata — see `WITHDRAWN_HOSTS` below.
 */
/**
 * The approved public hosts and the `<title>` each must serve.
 *
 * The titles used to be the catalogue names ("Health OS"); they are now the
 * sector's public name and its own promise, which is what a search result or a
 * browser tab shows a stranger. The literals are kept here so the assertion pins
 * the RENDERED value, and they are checked against the SEO registry in the test
 * below so the two cannot drift apart silently.
 */
const APPROVED_PUBLIC_HOSTS = [
  { host: "www.beyu.co.tz", title: "BEYU — Bridging Care. Building Trust." },
  { host: "health.beyu.co.tz", title: "BEYU Health — care built around dignity", code: "HEALTH" },
  {
    host: "finance.beyu.co.tz",
    title: "BEYU Finance — financial services built on stewardship",
    code: "FINANCE",
  },
  {
    host: "agriculture.beyu.co.tz",
    title: "BEYU Agriculture — food security and lasting livelihoods",
    code: "AGRICULTURE",
  },
  {
    host: "ujenzi.beyu.co.tz",
    title: "BEYU Ujenzi — construction and infrastructure built to endure",
    code: "UJENZI",
  },
] as const;

/** Hostnames that resolve but are not approved for public presentation. */
const WITHDRAWN_HOSTS = ["foundation.beyu.co.tz", "familyoffice.beyu.co.tz", "noelia.beyu.co.tz"] as const;

/** The sector labels the public bar must render, in canonical order. */
const APPROVED_SECTOR_LABELS = ["BEYU", "Health", "Finance", "Agriculture", "Ujenzi"] as const;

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

  it("defines the four approved public sectors in canonical order", () => {
    const items = buildPublicSectorNavigation(
      (d) => (d.subdomain ? `https://${d.subdomain}.beyu.co.tz/` : d.href),
      "https://www.beyu.co.tz/",
    );
    expect(items.map((item) => item.label)).toEqual([...APPROVED_SECTOR_LABELS]);
    expect(items.map((item) => item.href)).toEqual([
      "https://www.beyu.co.tz/",
      "https://health.beyu.co.tz/",
      "https://finance.beyu.co.tz/",
      "https://agriculture.beyu.co.tz/",
      "https://ujenzi.beyu.co.tz/",
    ]);
    // The approved order is the register's order, not an ad-hoc list.
    expect(items.slice(1).map((item) => item.code)).toEqual(PUBLIC_SECTORS.map((sector) => sector.code));
    // Nothing that is withheld may appear in the public navigation.
    for (const withheld of ["FOUNDATION", "FAMILY_OFFICE", "NOELIA_AI"] as const) {
      expect(items.some((item) => item.code === withheld), withheld).toBe(false);
    }
  });

  it("serves the title the SEO registry publishes for each sector", () => {
    /*
      The registry is the single source of the public title, and the rendered
      `<title>` is asserted against these literals above. This ties the two
      together: a registry edit that is not carried into the host list (or the
      reverse) fails here rather than in production.
    */
    for (const entry of APPROVED_PUBLIC_HOSTS) {
      if (!("code" in entry)) continue;
      expect(SEO_DESTINATION_REGISTRY[entry.code].homepageTitle, entry.host).toBe(entry.title);
      expect(entry.title, entry.host).toContain(SEO_DESTINATION_REGISTRY[entry.code].displayName);
      expect(entry.title, entry.host).not.toMatch(/\bOS\b/);
    }
  });

  const serverReady = Boolean(process.env.BEYU_TEST_BASE_URL) && process.env.BEYU_TEST_CANONICAL_DOMAIN === "beyu.co.tz";

  it.skipIf(!serverReady)(
    "serves clean SEO metadata, canonical links, active sector navigation, and zero underscore product names on the five approved public homepages",
    async () => {
      for (const entry of APPROVED_PUBLIC_HOSTS) {
        const res = await getWithHost("/", entry.host);
        expect(res.status, entry.host).toBe(200);
        const text = res.body.replace(/<!--[^>]{0,8}-->/g, "");

        const visibleHtml = text.replace(/<script[\s\S]*?<\/script>/gi, "");

        expect(text, entry.host).toContain(`<title>${entry.title}</title>`);
        expect(text, entry.host).toMatch(new RegExp(`rel="canonical" href="https://${entry.host.replace(/\./g, "\\.")}/?"`));
        expect(text, entry.host).not.toContain("beyu-os-1-0.vercel.app");
        expect(visibleHtml, entry.host).toContain('aria-label="BEYU sectors"');
        expect(visibleHtml, entry.host).toContain(`aria-current="page"`);

        for (const label of APPROVED_SECTOR_LABELS) {
          expect(visibleHtml, `${entry.host} links ${label}`).toContain(label);
        }
        for (const bad of PUBLIC_UNDERSCORE_PRODUCT_NAMES) {
          expect(visibleHtml, `${entry.host} must not render ${bad}`).not.toContain(bad);
        }
        for (const withheld of ["Foundation", "Family Office", "Noelia", "HIVE", "RBAC"] as const) {
          expect(visibleHtml, `${entry.host} must not publish ${withheld}`).not.toContain(withheld);
        }
      }

      for (const host of WITHDRAWN_HOSTS) {
        const res = await getWithHost("/", host);
        expect(res.status, host).toBe(200);
        // A withdrawn host resolves to the institutional sign-in, declares a
        // hard noindex and does not name the withdrawn institution.
        expect(res.body, host).toContain('content="noindex, nofollow, nocache"');
        expect(res.body, host).not.toContain("BEYU Foundation");
        expect(res.body, host).not.toContain("Family Office");
        expect(res.body, host).not.toContain("Noelia");
      }
    },
    180_000,
  );

  it.skipIf(!serverReady)(
    "serves host-aware robots.txt and sitemap.xml that protect private routes",
    async () => {
      for (const entry of APPROVED_PUBLIC_HOSTS) {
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
