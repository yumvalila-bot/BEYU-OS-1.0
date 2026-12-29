/**
 * First-paint announcements for the public homepage.
 *
 * WHY THIS EXISTS
 *   The announcement strip used to be client-only: the server rendered three
 *   grey skeleton cards and the browser fetched `/api/public/content` after
 *   hydration. On a cold or unhydrated render — which is exactly what the CI
 *   evidence capture and any crawler sees — the "Latest News & Announcements"
 *   section of a premium institutional site was three shimmering placeholders.
 *
 *   This module gives the homepage the same governed answer the API gives, but
 *   at render time, so the section has real content (or an honest, fully styled
 *   empty state) on the first paint.
 *
 * GOVERNANCE IS NOT DUPLICATED
 *   The predicates are the ones `public_content_anonymous_published_read` (RLS)
 *   and `/api/public/content` already enforce: PUBLIC classification, PUBLISHED
 *   status, a publication timestamp that has arrived. No internal identifier
 *   (`id`, `tenantId`, `createdBy`, `approvedBy`) is selected.
 *
 * FAILURE IS NOT AN EMPTY FEED
 *   `undefined` means "could not read the feed" and leaves the strip in its
 *   client-fetching state. `[]` means "read the feed, nothing is published" and
 *   renders the honest empty state. The two must never be conflated: an
 *   infrastructure error must not be published as a statement about the
 *   institution.
 */
import { and, desc, eq, isNotNull, lte } from "drizzle-orm";
import { toPublicFeedItem, type PublicFeedItem } from "@/lib/public-content";

/**
 * Reads the approved public announcement feed.
 *
 * The database client is imported dynamically and on purpose: this module is
 * reachable from a page module, and importing `@/db` eagerly would make the
 * whole public homepage fail to evaluate when `DATABASE_URL` is absent (CI,
 * previews, the evidence capture). Inside the `try` a missing database is just
 * an unreadable feed.
 */
export async function loadPublishedAnnouncements(limit: number): Promise<PublicFeedItem[] | undefined> {
  /**
   * No database configured at all (CI evidence runs, preview builds, a static
   * export) is not an unreadable feed: nothing can have been published through
   * the governed pipeline, so the honest answer is an empty feed, rendered as
   * the styled empty state rather than three placeholders that never resolve.
   * A *configured* database that fails to answer stays `undefined`.
   */
  if (!process.env.DATABASE_URL) return [];

  try {
    const [{ db }, { publicContent }] = await Promise.all([import("@/db"), import("@/db/schema")]);
    const now = new Date();

    const rows = await db
      .select({
        kind: publicContent.kind,
        title: publicContent.title,
        slug: publicContent.slug,
        summary: publicContent.summary,
        imageUrl: publicContent.imageUrl,
        location: publicContent.location,
        startsAt: publicContent.startsAt,
        endsAt: publicContent.endsAt,
        publishedAt: publicContent.publishedAt,
        isFeatured: publicContent.isFeatured,
      })
      .from(publicContent)
      .where(
        and(
          eq(publicContent.classification, "PUBLIC"),
          eq(publicContent.status, "PUBLISHED"),
          isNotNull(publicContent.publishedAt),
          lte(publicContent.publishedAt, now),
        ),
      )
      .orderBy(desc(publicContent.isFeatured), desc(publicContent.publishedAt))
      .limit(Math.max(1, Math.min(limit, 12)));

    return rows.map(toPublicFeedItem);
  } catch {
    return undefined;
  }
}
