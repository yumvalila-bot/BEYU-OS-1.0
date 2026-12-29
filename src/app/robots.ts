import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import {
  canonicalDestinationOrigin,
  canonicalHostOptionsFromEnvironment,
  resolveCanonicalHost,
} from "@/lib/canonical-hosts";
import { ROBOTS_DISALLOW_PREFIXES, sitemapStaticPaths } from "@/lib/seo/public-route-policy";

export const dynamic = "force-dynamic";

/**
 * Host-aware crawler guidance. The route policy is still enforced by metadata,
 * proxy response headers, authentication and authorization; robots.txt is not a
 * security boundary and never grants access.
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const h = await headers();
  const options = canonicalHostOptionsFromEnvironment();
  const resolution = resolveCanonicalHost(h.get("host"), options);
  const origin = canonicalDestinationOrigin(resolution, options);

  if (resolution.kind === "NEUTRAL" || !origin) {
    return {
      rules: {
        userAgent: "*",
        disallow: "/",
      },
    };
  }

  return {
    rules: [
      {
        userAgent: "*",
        allow: [...sitemapStaticPaths({ includeCentralOnly: resolution.kind === "CONTROL_PLANE" })],
        // Keep both the namespace root and slash form where they differ: crawler
        // parsers then cover `/sign-in` and `/sign-in/...` consistently.
        // ROBOTS_DISALLOW_PREFIXES, not PRIVATE_ROUTE_PREFIXES: this file is
        // anonymous, so it names only prefixes whose disclosure is harmless.
        disallow: ROBOTS_DISALLOW_PREFIXES.flatMap((prefix) => [prefix, `${prefix}/`]),
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
    host: new URL(origin).host,
  };
}
