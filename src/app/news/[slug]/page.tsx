import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, isNotNull, lte } from "drizzle-orm";
import { db } from "@/db";
import { publicContent } from "@/db/schema";
import { PublicInfoShell } from "@/components/public-info-shell";
import { JsonLd } from "@/components/seo/json-ld";
import { canonicalHostForRequest } from "@/lib/canonical-host";
import { canonicalHostOptionsFromEnvironment } from "@/lib/canonical-hosts";
import { isSafePublicImageUrl } from "@/lib/public-content";
import { publicMetadataForResolution } from "@/lib/seo/metadata";
import { canonicalSeoUrl } from "@/lib/seo/seo-registry";
import { publicArticleJsonLd } from "@/lib/seo/structured-data";

export const dynamic = "force-dynamic";

type PublishedArticle = {
  kind: string;
  title: string;
  slug: string;
  summary: string;
  body: string;
  imageUrl: string | null;
  location: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  publishedAt: Date | null;
  updatedAt: Date | null;
};

function validSlug(value: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

/** The same approval predicate backs page rendering, metadata, and sitemap inclusion. */
async function publishedArticle(slug: string): Promise<PublishedArticle | undefined> {
  if (!validSlug(slug)) return undefined;
  const releaseCutoff = new Date();
  const [row] = await db
    .select({
      kind: publicContent.kind,
      title: publicContent.title,
      slug: publicContent.slug,
      summary: publicContent.summary,
      body: publicContent.body,
      imageUrl: publicContent.imageUrl,
      location: publicContent.location,
      startsAt: publicContent.startsAt,
      endsAt: publicContent.endsAt,
      publishedAt: publicContent.publishedAt,
      updatedAt: publicContent.updatedAt,
    })
    .from(publicContent)
    .where(
      and(
        eq(publicContent.slug, slug),
        eq(publicContent.classification, "PUBLIC"),
        eq(publicContent.status, "PUBLISHED"),
        isNotNull(publicContent.publishedAt),
        lte(publicContent.publishedAt, releaseCutoff),
      ),
    )
    .limit(1);
  return row;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const resolution = await canonicalHostForRequest();
  const options = canonicalHostOptionsFromEnvironment();

  // Central is the one approved article publisher. Destination hosts may show
  // the governed public archive as a navigation convenience but never emit a
  // duplicate article canonical or indexable Article schema.
  if (resolution.kind !== "CONTROL_PLANE" || !validSlug(slug)) {
    return publicMetadataForResolution(resolution, options, {
      pathname: `/news/${slug}`,
      indexable: false,
    });
  }

  try {
    const article = await publishedArticle(slug);
    if (!article || !article.publishedAt) {
      return publicMetadataForResolution(resolution, options, {
        pathname: `/news/${slug}`,
        indexable: false,
      });
    }
    return publicMetadataForResolution(resolution, options, {
      pathname: `/news/${article.slug}`,
      title: article.title,
      description: article.summary,
      type: "article",
      publishedTime: article.publishedAt.toISOString(),
      modifiedTime: (article.updatedAt ?? article.publishedAt).toISOString(),
    });
  } catch {
    // Metadata fails closed; no database error becomes an indexable document.
    return publicMetadataForResolution(resolution, options, {
      pathname: `/news/${slug}`,
      indexable: false,
    });
  }
}

function formatDisplayDate(value: Date | null): string | null {
  if (!value) return null;
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(value);
}

export default async function PublicNewsArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!validSlug(slug)) notFound();

  let row: PublishedArticle | undefined;
  try {
    row = await publishedArticle(slug);
  } catch {
    notFound();
  }
  if (!row || !row.publishedAt) notFound();

  const resolution = await canonicalHostForRequest();
  const options = canonicalHostOptionsFromEnvironment();
  const canonicalUrl =
    resolution.kind === "CONTROL_PLANE" ? canonicalSeoUrl(resolution, options, `/news/${row.slug}`) : null;
  const publishedDate = formatDisplayDate(row.publishedAt);
  const eventDate = formatDisplayDate(row.startsAt);
  const safeImage = row.imageUrl && isSafePublicImageUrl(row.imageUrl) ? row.imageUrl : null;
  const schemaImage = safeImage && canonicalUrl ? new URL(safeImage, canonicalUrl).toString() : null;
  const articleSchema =
    canonicalUrl && row.publishedAt
      ? publicArticleJsonLd({
          canonicalUrl,
          title: row.title,
          summary: row.summary,
          publishedAt: row.publishedAt,
          updatedAt: row.updatedAt,
          imageUrl: schemaImage,
        })
      : null;
  const paragraphs = row.body
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <>
      {articleSchema ? <JsonLd data={articleSchema} /> : null}
      <PublicInfoShell
        eyebrow={row.kind === "EVENT" ? "BEYU Public Event" : "BEYU Institutional Announcement"}
        title={row.title}
        subtitle={row.summary}
      >
        <article className="beyu-article-card">
          <div className="beyu-article-meta">
            <span className="beyu-news-pill">{row.kind === "EVENT" ? "Event" : "News"}</span>
            {publishedDate ? <span>Published {publishedDate}</span> : null}
            {eventDate ? <span>Event Date: {eventDate}</span> : null}
            {row.location ? <span>Location: {row.location}</span> : null}
          </div>

          {safeImage ? (
            <div className="beyu-article-media">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={safeImage} alt={row.title} className="beyu-article-img" />
            </div>
          ) : null}

          <div className="beyu-article-body">
            {paragraphs.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </div>

          <div className="beyu-article-footer">
            <Link href="/news" className="beyu-link-arrow">
              ← Back to News &amp; Events
            </Link>
          </div>
        </article>
      </PublicInfoShell>
    </>
  );
}
