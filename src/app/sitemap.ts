import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { and, desc, eq, isNotNull, lte } from "drizzle-orm";
import { db } from "@/db";
import { publicContent } from "@/db/schema";
import {
  canonicalHostOptionsFromEnvironment,
  resolveCanonicalHost,
} from "@/lib/canonical-hosts";
import { canonicalSeoUrl } from "@/lib/seo/seo-registry";
import { sitemapStaticPaths } from "@/lib/seo/public-route-policy";

export const dynamic = "force-dynamic";

/** Build static sitemap entries without artificial freshness timestamps. */
export function staticSitemapEntries(
  resolution: Parameters<typeof canonicalSeoUrl>[0],
  options: Parameters<typeof canonicalSeoUrl>[1],
): MetadataRoute.Sitemap {
  return sitemapStaticPaths({ includeCentralOnly: resolution.kind === "CONTROL_PLANE" })
    .map((pathname) => canonicalSeoUrl(resolution, options, pathname))
    .filter((url): url is string => Boolean(url))
    .map((url) => ({ url }));
}

/**
 * Independent host-scoped sitemap. Dynamic articles are included only when their
 * database record is PUBLIC, independently approved, PUBLISHED, and actually
 * released. `updatedAt`/`publishedAt` are real content records; no generated
 * timestamp is emitted for static routes or database fallbacks.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const h = await headers();
  const options = canonicalHostOptionsFromEnvironment();
  const resolution = resolveCanonicalHost(h.get("host"), options);
  const homepage = canonicalSeoUrl(resolution, options, "/");

  if (!homepage || resolution.kind === "NEUTRAL") return [];

  const entries = staticSitemapEntries(resolution, options);

  // Published institutional articles belong to the central communications
  // archive. Other hosts can link to the archive, but do not duplicate articles
  // into their own sitemap or create cross-host article canonicals.
  if (resolution.kind !== "CONTROL_PLANE") return entries;

  try {
    const releaseCutoff = new Date();
    const rows = await db
      .select({
        slug: publicContent.slug,
        updatedAt: publicContent.updatedAt,
        publishedAt: publicContent.publishedAt,
      })
      .from(publicContent)
      .where(
        and(
          eq(publicContent.classification, "PUBLIC"),
          eq(publicContent.status, "PUBLISHED"),
          isNotNull(publicContent.publishedAt),
          lte(publicContent.publishedAt, releaseCutoff),
        ),
      )
      .orderBy(desc(publicContent.publishedAt))
      .limit(50_000);

    for (const row of rows) {
      const url = canonicalSeoUrl(resolution, options, `/news/${row.slug}`);
      if (!url) continue;
      entries.push({
        url,
        // `updatedAt` is stored on the governed record and therefore represents
        // a content event, not a sitemap-generation time.
        ...(row.updatedAt || row.publishedAt ? { lastModified: row.updatedAt ?? row.publishedAt! } : {}),
      });
    }
  } catch {
    // Fail closed to the route-reviewed static corpus. A database outage never
    // makes draft/unknown content discoverable, and no fake `lastmod` is emitted.
  }

  return entries;
}
