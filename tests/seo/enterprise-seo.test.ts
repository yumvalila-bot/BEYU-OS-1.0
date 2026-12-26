import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  canonicalPublicMetadataBase,
  resolveCanonicalHost,
} from "@/lib/canonical-hosts";
import {
  PRIVATE_ROUTE_PREFIXES,
  classifySeoVisibility,
  isPrivateSeoPath,
  sitemapStaticPaths,
} from "@/lib/seo/public-route-policy";
import { publicMetadataForResolution } from "@/lib/seo/metadata";
import { SEO_DESTINATION_REGISTRY, canonicalSeoUrl, seoProfileForResolution } from "@/lib/seo/seo-registry";
import { destinationJsonLd, publicArticleJsonLd } from "@/lib/seo/structured-data";

const options = { canonicalDomain: "beyu.co.tz", allowLocalhost: false };

const EXPECTED_HOSTS = [
  "www.beyu.co.tz",
  "health.beyu.co.tz",
  "finance.beyu.co.tz",
  "agriculture.beyu.co.tz",
  "ujenzi.beyu.co.tz",
  "noelia.beyu.co.tz",
  "familyoffice.beyu.co.tz",
  "foundation.beyu.co.tz",
] as const;

describe("BEYU enterprise SEO registry and visibility policy", () => {
  it("has one complete, fact-grounded profile for each canonical public destination", () => {
    const profiles = Object.values(SEO_DESTINATION_REGISTRY);
    expect(profiles).toHaveLength(8);
    expect(new Set(profiles.map((profile) => profile.homepageTitle)).size).toBe(8);
    expect(new Set(profiles.map((profile) => profile.description)).size).toBe(8);
    expect(SEO_DESTINATION_REGISTRY.FOUNDATION.schemaType).toBe("Organization");
    expect(JSON.stringify(SEO_DESTINATION_REGISTRY.FOUNDATION)).not.toContain("NonprofitOrganization");
  });

  it("creates isolated HTTPS canonicals, social metadata, and JSON-LD for each trusted host only", () => {
    for (const host of EXPECTED_HOSTS) {
      const resolution = resolveCanonicalHost(host, options);
      const profile = seoProfileForResolution(resolution);
      const canonical = canonicalSeoUrl(resolution, options, "/");
      const metadata = publicMetadataForResolution(resolution, options, { pathname: "/" });
      const schema = destinationJsonLd(resolution, options);

      expect(profile, host).not.toBeNull();
      expect(canonical, host).toBe(`https://${host}/`);
      expect(metadata.alternates?.canonical, host).toBe(`https://${host}/`);
      expect(metadata.openGraph?.url, host).toBe(`https://${host}/`);
      expect(metadata.twitter, host).toMatchObject({ card: "summary_large_image" });
      expect(JSON.stringify(schema), host).toContain(`https://${host}/#`);
      expect(JSON.stringify(schema), host).not.toContain("sameAs");
    }
  });

  it("makes shared public-document metadata destination-specific to avoid cross-host duplicates", () => {
    const titles = new Set<string>();
    const descriptions = new Set<string>();
    for (const host of EXPECTED_HOSTS) {
      const metadata = publicMetadataForResolution(resolveCanonicalHost(host, options), options, {
        pathname: "/privacy",
        title: "Privacy Policy",
        description: "BEYU institutional privacy, personal data protection, consent, and confidentiality standards.",
      });
      const title =
        typeof metadata.title === "string"
          ? metadata.title
          : (metadata.title as { absolute?: string; default?: string } | null | undefined)?.absolute ??
            (metadata.title as { absolute?: string; default?: string } | null | undefined)?.default ??
            "";
      titles.add(title);
      descriptions.add(String(metadata.description));
    }
    expect(titles.size).toBe(8);
    expect(descriptions.size).toBe(8);
  });

  it("fails closed for hostile, tenant, malformed and preview-style hosts", () => {
    for (const host of [
      "evil.example",
      "family.beyu.co.tz",
      "unknown.beyu.co.tz",
      "a.health.beyu.co.tz",
      "health.beyu.co.tz.attacker.example",
      "https://health.beyu.co.tz",
      "health_beyu.co.tz",
    ]) {
      const resolution = resolveCanonicalHost(host, options);
      expect(seoProfileForResolution(resolution), host).toBeNull();
      expect(canonicalSeoUrl(resolution, options, "/"), host).toBeNull();
      expect(publicMetadataForResolution(resolution, options).robots, host).toMatchObject({ index: false, follow: false });
    }
  });

  it("never uses a preview URL as a metadata base when the canonical domain is absent", () => {
    expect(
      canonicalPublicMetadataBase({ canonicalDomain: null, allowLocalhost: false }, {
        VERCEL_URL: "preview-should-not-appear.vercel.app",
        VERCEL_PROJECT_PRODUCTION_URL: "also-not-a-canonical-domain.vercel.app",
      }),
    ).toBeUndefined();
  });

  it("is default-deny for routes and keeps all protected namespaces out of indexability", () => {
    // X10 SUPERSEDES THIS LIST. The sitemap used to submit six routes that
    // publish the ownership architecture, the internal platform topology and
    // three institutions whose public presence is not approved. A sitemap entry
    // is a publication decision, so those routes left the approved policy. They
    // are still classified default-deny below, and still return 404.
    expect(sitemapStaticPaths()).toEqual([
      "/",
      "/about",
      "/our-story",
      "/sectors",
      "/contact",
      "/news",
      "/privacy",
      "/terms",
      "/security",
    ]);
    for (const withheld of ["/governance", "/ecosystem", "/innovation", "/noelia", "/foundation", "/family-office"]) {
      expect(sitemapStaticPaths(), `${withheld} must not be submitted`).not.toContain(withheld);
    }
    expect(sitemapStaticPaths({ includeCentralOnly: false })).toEqual([
      "/",
      "/contact",
      "/news",
      "/privacy",
      "/terms",
      "/security",
    ]);
    expect(classifySeoVisibility("/unreviewed-public-page")).toBe("INTERNAL");
    expect(classifySeoVisibility("/news?kind=EVENT&q=test")).toBe("PUBLIC_INDEXABLE");
    expect(classifySeoVisibility("/news/approved-news-item")).toBe("PUBLIC_INDEXABLE");

    const healthHost = resolveCanonicalHost("health.beyu.co.tz", options);
    const centralHost = resolveCanonicalHost("www.beyu.co.tz", options);
    expect(publicMetadataForResolution(centralHost, options, { pathname: "/about" }).robots).toMatchObject({
      index: true,
      follow: true,
    });
    expect(publicMetadataForResolution(centralHost, options, { pathname: "/about" }).alternates?.canonical).toBe(
      "https://www.beyu.co.tz/about",
    );
    expect(publicMetadataForResolution(healthHost, options, { pathname: "/about" }).robots).toMatchObject({
      index: false,
      follow: false,
    });
    expect(publicMetadataForResolution(healthHost, options, { pathname: "/about" }).alternates?.canonical).toBe(
      "https://www.beyu.co.tz/about",
    );

    for (const prefix of PRIVATE_ROUTE_PREFIXES) {
      expect(isPrivateSeoPath(prefix), prefix).toBe(true);
      expect(isPrivateSeoPath(`${prefix}/nested`), prefix).toBe(true);
      expect(classifySeoVisibility(prefix), prefix).not.toBe("PUBLIC_INDEXABLE");
    }
  });

  it("emits safe minimal schemas and does not fabricate article facts", () => {
    const article = publicArticleJsonLd({
      canonicalUrl: "https://www.beyu.co.tz/news/approved-public-update",
      title: "Approved public update",
      summary: "A governed public update.",
      publishedAt: new Date("2026-12-01T00:00:00.000Z"),
    });
    expect(article).toMatchObject({
      "@type": "Article",
      datePublished: "2026-12-01T00:00:00.000Z",
    });
    expect(JSON.stringify(article)).not.toContain("rating");
    expect(JSON.stringify(article)).not.toContain("offers");

    const serializer = readFileSync(new URL("../../src/components/seo/json-ld.tsx", import.meta.url), "utf8");
    expect(serializer).toContain('replace(/</g, "\\\\u003c")');
  });

  it("does not generate artificial static sitemap freshness values", () => {
    const sitemap = readFileSync(new URL("../../src/app/sitemap.ts", import.meta.url), "utf8");
    expect(sitemap).toContain("Build static sitemap entries without artificial freshness timestamps");
    expect(sitemap).not.toContain("lastModified: now");
  });
});
