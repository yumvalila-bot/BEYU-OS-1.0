import type { Metadata } from "next";
import type { CanonicalHostOptions, CanonicalHostResolution } from "@/lib/canonical-hosts";
import { classifySeoVisibility, publicRoutePolicy } from "./public-route-policy";
import { canonicalSeoUrl, seoProfileForResolution } from "./seo-registry";

export type PublicMetadataOverride = {
  readonly title?: string;
  readonly description?: string;
  readonly pathname?: string;
  readonly type?: "website" | "article";
  /** Explicit false is used for public routes that are available but not approved for indexing. */
  readonly indexable?: boolean;
  readonly publishedTime?: string;
  readonly modifiedTime?: string;
};

function pathWithoutQuery(pathname: string): string {
  return pathname.split("?", 1)[0]?.split("#", 1)[0] ?? "/";
}

/**
 * Build host-scoped, server metadata for an approved public document. Unknown
 * hosts receive no canonical URL and a noindex policy; they cannot borrow a
 * BEYU destination identity through a Host header.
 */
export function publicMetadataForResolution(
  resolution: CanonicalHostResolution,
  options: CanonicalHostOptions,
  override: PublicMetadataOverride = {},
): Metadata {
  const path = pathWithoutQuery(override.pathname ?? "/");
  const profile = seoProfileForResolution(resolution);
  const policy = publicRoutePolicy(path);
  const centralScoped = Boolean(policy?.centralOnly && resolution.kind !== "CONTROL_PLANE");
  const canonical = centralScoped && options.canonicalDomain
    ? `https://www.${options.canonicalDomain}${path === "/" ? "/" : `/${path.replace(/^\/+|\/+$/g, "")}`}`
    : canonicalSeoUrl(resolution, options, path);
  const approvedForIndexing = classifySeoVisibility(path) === "PUBLIC_INDEXABLE" && !centralScoped;
  const indexable = Boolean(profile && canonical && approvedForIndexing && override.indexable !== false);

  if (!profile || !canonical) {
    return {
      robots: { index: false, follow: false, nocache: true },
    };
  }

  // Shared legal/news routes still need a destination-specific public identity.
  // This prevents eight hosts from emitting indistinguishable titles/descriptions
  // while retaining one governed document body.
  const title = override.title
    ? profile.code === "BEYU"
      ? `${override.title} | BEYU`
      : `${override.title} | ${profile.displayName} | BEYU`
    : profile.homepageTitle;
  const description = override.description
    ? profile.code === "BEYU"
      ? override.description
      : `${profile.displayName}: ${override.description}`
    : profile.description;
  const socialType = override.type ?? "website";
  const imageUrl = new URL(profile.socialImage, canonical).toString();

  return {
    title: { absolute: title },
    description,
    keywords: [...profile.keywords],
    metadataBase: new URL(new URL(canonical).origin),
    alternates: { canonical },
    robots: indexable
      ? { index: true, follow: true }
      : { index: false, follow: false, noarchive: true, nocache: true },
    openGraph: {
      type: socialType,
      siteName: "BEYU",
      title,
      description,
      url: canonical,
      ...(override.publishedTime ? { publishedTime: override.publishedTime } : {}),
      ...(override.modifiedTime ? { modifiedTime: override.modifiedTime } : {}),
      images: [
        {
          url: imageUrl,
          width: 1254,
          height: 1254,
          alt: profile.socialImageAlt,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [imageUrl],
    },
  };
}
