/**
 * Public discoverability policy.
 *
 * This is intentionally separate from authorization: an SEO classification can
 * never make a route public. It records the small set of routes that have been
 * reviewed for anonymous discovery after their own route-level controls have
 * already been applied. Everything not explicitly listed is denied indexing.
 */
export type SeoVisibility =
  | "PUBLIC_INDEXABLE"
  | "PUBLIC_NOINDEX"
  | "AUTHENTICATED"
  | "INTERNAL"
  | "RESTRICTED";

export type PublicRoutePolicy = {
  /** Route pathname only; query strings never define a new canonical document. */
  readonly pathname: string;
  readonly visibility: SeoVisibility;
  readonly sitemap: boolean;
  /** True when the static route is limited to the BEYU Central sitemap (`www.beyu.co.tz`) rather than all 8 destination sitemaps. */
  readonly centralOnly?: boolean;
  readonly documentation: boolean;
  readonly owner: "Institutional Communications" | "Legal & Trust" | "Public Platform";
  readonly approval: "ROUTE_APPROVED" | "PUBLISHED_CONTENT_REQUIRED";
};

/**
 * Explicitly approved, static public documents. Additions require a public
 * content/route review; absence from this list is an intentional noindex state.
 */
export const PUBLIC_ROUTE_POLICIES: readonly PublicRoutePolicy[] = [
  {
    pathname: "/",
    visibility: "PUBLIC_INDEXABLE",
    sitemap: true,
    documentation: false,
    owner: "Public Platform",
    approval: "ROUTE_APPROVED",
  },
  {
    pathname: "/about",
    visibility: "PUBLIC_INDEXABLE",
    sitemap: true,
    centralOnly: true,
    documentation: true,
    owner: "Institutional Communications",
    approval: "ROUTE_APPROVED",
  },
  {
    pathname: "/our-story",
    visibility: "PUBLIC_INDEXABLE",
    sitemap: true,
    centralOnly: true,
    documentation: true,
    owner: "Institutional Communications",
    approval: "ROUTE_APPROVED",
  },
  {
    pathname: "/governance",
    visibility: "PUBLIC_INDEXABLE",
    sitemap: true,
    centralOnly: true,
    documentation: true,
    owner: "Institutional Communications",
    approval: "ROUTE_APPROVED",
  },
  {
    pathname: "/ecosystem",
    visibility: "PUBLIC_INDEXABLE",
    sitemap: true,
    centralOnly: true,
    documentation: true,
    owner: "Institutional Communications",
    approval: "ROUTE_APPROVED",
  },
  {
    pathname: "/sectors",
    visibility: "PUBLIC_INDEXABLE",
    sitemap: true,
    centralOnly: true,
    documentation: true,
    owner: "Public Platform",
    approval: "ROUTE_APPROVED",
  },
  {
    pathname: "/innovation",
    visibility: "PUBLIC_INDEXABLE",
    sitemap: true,
    centralOnly: true,
    documentation: true,
    owner: "Public Platform",
    approval: "ROUTE_APPROVED",
  },
  {
    pathname: "/noelia",
    visibility: "PUBLIC_INDEXABLE",
    sitemap: true,
    centralOnly: true,
    documentation: true,
    owner: "Public Platform",
    approval: "ROUTE_APPROVED",
  },
  {
    pathname: "/foundation",
    visibility: "PUBLIC_INDEXABLE",
    sitemap: true,
    centralOnly: true,
    documentation: true,
    owner: "Institutional Communications",
    approval: "ROUTE_APPROVED",
  },
  {
    pathname: "/family-office",
    visibility: "PUBLIC_INDEXABLE",
    sitemap: true,
    centralOnly: true,
    documentation: true,
    owner: "Institutional Communications",
    approval: "ROUTE_APPROVED",
  },
  {
    pathname: "/contact",
    visibility: "PUBLIC_INDEXABLE",
    sitemap: true,
    documentation: true,
    owner: "Institutional Communications",
    approval: "ROUTE_APPROVED",
  },
  {
    pathname: "/news",
    visibility: "PUBLIC_INDEXABLE",
    sitemap: true,
    documentation: true,
    owner: "Institutional Communications",
    approval: "ROUTE_APPROVED",
  },
  {
    pathname: "/privacy",
    visibility: "PUBLIC_INDEXABLE",
    sitemap: true,
    documentation: true,
    owner: "Legal & Trust",
    approval: "ROUTE_APPROVED",
  },
  {
    pathname: "/terms",
    visibility: "PUBLIC_INDEXABLE",
    sitemap: true,
    documentation: true,
    owner: "Legal & Trust",
    approval: "ROUTE_APPROVED",
  },
  {
    pathname: "/security",
    visibility: "PUBLIC_INDEXABLE",
    sitemap: true,
    documentation: true,
    owner: "Legal & Trust",
    approval: "ROUTE_APPROVED",
  },
] as const;

/**
 * Namespace-level SEO exclusions. These are defense-in-depth discovery
 * controls; authentication, authorization, RLS and route handlers remain the
 * actual access boundaries.
 *
 * Note: `/governance` is a reviewed public institutional overview page; actual
 * governance workspace & API routes live under `/os/governance` and `/api/v1/governance`,
 * which remain strictly excluded via `/os` and `/api`.
 */
export const PRIVATE_ROUTE_PREFIXES = [
  "/os",
  "/launcher",
  "/sign-in",
  "/enroll",
  "/forgot-password",
  "/api",
  "/admin",
  "/internal",
  "/hive",
  "/dashboard",
  "/settings",
  "/health/os",
  "/noelia/internal",
  "/noelia/runtime",
  "/noelia/cognitive-core",
  "/noelia/world-model",
  "/noelia/council",
] as const;

function pathnameOnly(value: string): string {
  const pathname = value.split("?", 1)[0]?.split("#", 1)[0] ?? "/";
  if (!pathname.startsWith("/")) return "/";
  if (pathname === "/") return pathname;
  return pathname.replace(/\/+$/, "") || "/";
}

function isWithin(pathname: string, prefix: string): boolean {
  const normalPrefix = pathnameOnly(prefix);
  return pathname === normalPrefix || pathname.startsWith(`${normalPrefix}/`);
}

/** True when a pathname is part of an explicitly protected namespace. */
export function isPrivateSeoPath(pathname: string): boolean {
  const path = pathnameOnly(pathname);
  return PRIVATE_ROUTE_PREFIXES.some((prefix) => isWithin(path, prefix));
}

/**
 * Published news articles are dynamically approved documents. Their publication
 * state is enforced by the database query and their sitemap inclusion is limited
 * to BEYU Central by the sitemap builder.
 */
export function isPublicArticlePath(pathname: string): boolean {
  return /^\/news\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pathnameOnly(pathname));
}

/** Default-deny classifier used by metadata, sitemap validation and monitors. */
export function classifySeoVisibility(pathname: string): SeoVisibility {
  const path = pathnameOnly(pathname);
  if (isPrivateSeoPath(path)) return "RESTRICTED";
  if (isPublicArticlePath(path)) return "PUBLIC_INDEXABLE";
  return PUBLIC_ROUTE_POLICIES.find((policy) => policy.pathname === path)?.visibility ?? "INTERNAL";
}

export function publicRoutePolicy(pathname: string): PublicRoutePolicy | undefined {
  const path = pathnameOnly(pathname);
  return PUBLIC_ROUTE_POLICIES.find((policy) => policy.pathname === path);
}

/** Static pages allowed in a canonical host's sitemap (`centralOnly` routes appear only on BEYU Central). */
export function sitemapStaticPaths(options?: { includeCentralOnly?: boolean }): readonly string[] {
  const includeCentral = options?.includeCentralOnly ?? true;
  return PUBLIC_ROUTE_POLICIES.filter(
    (policy) =>
      policy.sitemap &&
      policy.visibility === "PUBLIC_INDEXABLE" &&
      (includeCentral || !policy.centralOnly),
  ).map((policy) => policy.pathname);
}

/** Public documents that appear in the public documentation registry. */
export function publicDocumentationRoutes(): readonly PublicRoutePolicy[] {
  return PUBLIC_ROUTE_POLICIES.filter((policy) => policy.documentation);
}
