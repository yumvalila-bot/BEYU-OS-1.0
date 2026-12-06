import type { CanonicalHostOptions, CanonicalHostResolution } from "@/lib/canonical-hosts";
import { canonicalSeoUrl, seoProfileForResolution } from "./seo-registry";

export type JsonLdNode = Record<string, unknown>;

function absolutePublicAsset(assetPath: string, origin: string): string {
  return new URL(assetPath, origin).toString();
}

/**
 * Minimal, fact-grounded destination graph. It intentionally excludes legal
 * names, registrations, ratings, pricing, contacts, social profiles, ownership,
 * app-store availability, and claims about certifications because those facts
 * are not approved in the public source of truth.
 */
export function destinationJsonLd(
  resolution: CanonicalHostResolution,
  options: CanonicalHostOptions,
): JsonLdNode | null {
  const profile = seoProfileForResolution(resolution);
  const canonical = canonicalSeoUrl(resolution, options, "/");
  if (!profile || !canonical) return null;

  const origin = canonical.slice(0, -1);
  const identityId = `${origin}/#${profile.schemaIdentityFragment}`;
  const identity: JsonLdNode =
    profile.schemaType === "SoftwareApplication"
      ? {
          "@type": "SoftwareApplication",
          "@id": identityId,
          name: profile.displayName,
          url: canonical,
          applicationCategory: "BusinessApplication",
          description: profile.description,
        }
      : {
          "@type": "Organization",
          "@id": identityId,
          name: profile.displayName,
          url: canonical,
          logo: absolutePublicAsset(profile.socialImage, origin),
          description: profile.description,
        };

  const website: JsonLdNode = {
    "@type": "WebSite",
    "@id": `${origin}/#website`,
    name: profile.displayName,
    url: canonical,
    description: profile.description,
    inLanguage: "en",
    about: { "@id": identityId },
  };

  return {
    "@context": "https://schema.org",
    "@graph": [identity, website],
  };
}

export type PublicArticleSchemaInput = {
  readonly canonicalUrl: string;
  readonly title: string;
  readonly summary: string;
  readonly publishedAt: Date;
  readonly updatedAt?: Date | null;
  readonly imageUrl?: string | null;
};

/** Article schema is emitted only after the route's publication query confirms approval. */
export function publicArticleJsonLd(input: PublicArticleSchemaInput): JsonLdNode {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    "@id": `${input.canonicalUrl}#article`,
    mainEntityOfPage: { "@id": input.canonicalUrl },
    headline: input.title,
    description: input.summary,
    datePublished: input.publishedAt.toISOString(),
    dateModified: (input.updatedAt ?? input.publishedAt).toISOString(),
    ...(input.imageUrl ? { image: input.imageUrl } : {}),
  };
}
