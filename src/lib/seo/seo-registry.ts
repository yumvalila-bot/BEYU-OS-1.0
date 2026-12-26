import {
  canonicalDestinationOrigin,
  type CanonicalHostOptions,
  type CanonicalHostResolution,
} from "@/lib/canonical-hosts";
import { BEYU_OS_ASSETS } from "@/components/brand-assets";

export type SeoDestinationCode =
  | "BEYU"
  | "HEALTH"
  | "FINANCE"
  | "AGRICULTURE"
  | "UJENZI"
  | "NOELIA_AI"
  | "FAMILY_OFFICE"
  | "FOUNDATION";

export type DestinationSeoProfile = {
  readonly code: SeoDestinationCode;
  readonly displayName: string;
  readonly homepageTitle: string;
  readonly description: string;
  /** Deliberately narrow, public-facing vocabulary; never internal registry labels. */
  readonly keywords: readonly string[];
  /** Schema type used only for facts established by the public destination. */
  readonly schemaType: "Organization" | "SoftwareApplication";
  /** Stable fragment appended to the host-specific canonical origin. */
  readonly schemaIdentityFragment: "organization" | "software";
  /** Existing approved asset only; no generated or private-interface imagery. */
  readonly socialImage: string;
  readonly socialImageAlt: string;
  readonly indexHomepage: boolean;
  readonly includeHomepageInSitemap: boolean;
};

/**
 * The SEO identity registry is deliberately keyed by the canonical catalogue
 * code, not by host strings. `canonical-hosts.ts` remains the only place that
 * resolves a Host header; this module adds public discoverability facts once a
 * trusted canonical resolution already exists.
 */
export const SEO_DESTINATION_REGISTRY: Readonly<Record<SeoDestinationCode, DestinationSeoProfile>> = {
  BEYU: {
    code: "BEYU",
    displayName: "BEYU",
    homepageTitle: "BEYU — Bridging Care. Building Trust.",
    description:
      "BEYU is an African institution serving healthcare, finance, agriculture and infrastructure — bridging care and building trust from Dar es Salaam, Tanzania.",
    keywords: ["BEYU", "Tanzania", "healthcare", "finance", "agriculture", "infrastructure", "Dar es Salaam"],
    schemaType: "Organization",
    schemaIdentityFragment: "organization",
    socialImage: BEYU_OS_ASSETS.official,
    socialImageAlt: "BEYU institutional identity",
    indexHomepage: true,
    includeHomepageInSitemap: true,
  },
  /*
    PUBLIC VOCABULARY ONLY. These profiles drive <title>, the description, the Open
    Graph card and the JSON-LD — the text a search engine shows instead of the page.
    They used to read "Health OS is BEYU's governed public healthcare operations
    identity …", which is the internal catalogue talking to the public. The copy
    below mirrors the sector's own promise so the page and its search result agree.
  */
  HEALTH: {
    code: "HEALTH",
    displayName: "BEYU Health",
    homepageTitle: "BEYU Health — care built around dignity",
    description:
      "BEYU Health is the healthcare practice of BEYU, an African institution in Dar es Salaam: care services organised around the dignity of the people they serve.",
    keywords: ["BEYU Health", "healthcare Tanzania", "care services", "Dar es Salaam", "BEYU"],
    schemaType: "Organization",
    schemaIdentityFragment: "organization",
    socialImage: BEYU_OS_ASSETS.official,
    socialImageAlt: "BEYU Health",
    indexHomepage: true,
    includeHomepageInSitemap: true,
  },
  FINANCE: {
    code: "FINANCE",
    displayName: "BEYU Finance",
    homepageTitle: "BEYU Finance — financial services built on stewardship",
    description:
      "BEYU Finance is the financial practice of BEYU, an African institution in Dar es Salaam: financial services delivered with disciplined, accountable stewardship.",
    keywords: ["BEYU Finance", "financial services Tanzania", "stewardship", "Dar es Salaam", "BEYU"],
    schemaType: "Organization",
    schemaIdentityFragment: "organization",
    socialImage: BEYU_OS_ASSETS.official,
    socialImageAlt: "BEYU Finance",
    indexHomepage: true,
    includeHomepageInSitemap: true,
  },
  AGRICULTURE: {
    code: "AGRICULTURE",
    displayName: "BEYU Agriculture",
    homepageTitle: "BEYU Agriculture — food security and lasting livelihoods",
    description:
      "BEYU Agriculture is the agriculture practice of BEYU, an African institution in Dar es Salaam: agriculture and agribusiness for food security and lasting livelihoods.",
    keywords: ["BEYU Agriculture", "agriculture Tanzania", "agribusiness", "Dar es Salaam", "BEYU"],
    schemaType: "Organization",
    schemaIdentityFragment: "organization",
    socialImage: BEYU_OS_ASSETS.official,
    socialImageAlt: "BEYU Agriculture",
    indexHomepage: true,
    includeHomepageInSitemap: true,
  },
  UJENZI: {
    code: "UJENZI",
    displayName: "BEYU Ujenzi",
    homepageTitle: "BEYU Ujenzi — construction and infrastructure built to endure",
    description:
      "BEYU Ujenzi is the construction and infrastructure practice of BEYU, an African institution in Dar es Salaam: building work engineered to endure.",
    keywords: ["BEYU Ujenzi", "construction Tanzania", "infrastructure", "Dar es Salaam", "BEYU"],
    schemaType: "Organization",
    schemaIdentityFragment: "organization",
    socialImage: BEYU_OS_ASSETS.official,
    socialImageAlt: "BEYU Ujenzi",
    indexHomepage: true,
    includeHomepageInSitemap: true,
  },
  NOELIA_AI: {
    code: "NOELIA_AI",
    displayName: "Noelia AI",
    homepageTitle: "Noelia AI",
    description:
      "Noelia AI is the single governed BEYU intelligence identity: advisory, permission-aware, and subject to human accountability.",
    keywords: ["Noelia AI", "governed AI", "responsible AI", "enterprise intelligence", "BEYU"],
    schemaType: "SoftwareApplication",
    schemaIdentityFragment: "software",
    socialImage: BEYU_OS_ASSETS.official,
    socialImageAlt: "Noelia AI by BEYU",
    indexHomepage: true,
    includeHomepageInSitemap: true,
  },
  FAMILY_OFFICE: {
    code: "FAMILY_OFFICE",
    displayName: "Family Office",
    homepageTitle: "Family Office",
    description:
      "Family Office is BEYU's shared capability for governed family stewardship, wealth, protection, beneficiaries, and succession.",
    keywords: ["Family Office", "family governance", "wealth stewardship", "succession", "BEYU"],
    schemaType: "Organization",
    schemaIdentityFragment: "organization",
    socialImage: BEYU_OS_ASSETS.official,
    socialImageAlt: "BEYU Family Office",
    indexHomepage: true,
    includeHomepageInSitemap: true,
  },
  FOUNDATION: {
    code: "FOUNDATION",
    displayName: "BEYU Foundation",
    homepageTitle: "BEYU Foundation",
    description:
      "BEYU Foundation is a separately governed nonprofit sister organization presenting its public mission, programmes, and institutional stewardship.",
    keywords: ["BEYU Foundation", "public mission", "programmes", "institutional stewardship", "BEYU"],
    // Organization, not NonprofitOrganization: no charitable registration or tax
    // status is represented until verified evidence is approved for publication.
    schemaType: "Organization",
    schemaIdentityFragment: "organization",
    socialImage: BEYU_OS_ASSETS.official,
    socialImageAlt: "BEYU Foundation",
    indexHomepage: true,
    includeHomepageInSitemap: true,
  },
} as const;

function seoCodeForResolution(resolution: CanonicalHostResolution): SeoDestinationCode | null {
  switch (resolution.kind) {
    case "CONTROL_PLANE":
      return "BEYU";
    case "SECTOR_OS":
      return resolution.os.code;
    case "SURFACE":
      return resolution.surface.code;
    default:
      return null;
  }
}

/** Returns no profile for unknown, preview, tenant, malformed, or hostile hosts. */
export function seoProfileForResolution(resolution: CanonicalHostResolution): DestinationSeoProfile | null {
  const code = seoCodeForResolution(resolution);
  return code ? SEO_DESTINATION_REGISTRY[code] : null;
}

/**
 * Builds one host-scoped canonical public URL. Input is a route pathname only;
 * query strings and fragments are intentionally discarded by callers.
 */
export function canonicalSeoUrl(
  resolution: CanonicalHostResolution,
  options: CanonicalHostOptions,
  pathname = "/",
): string | null {
  const origin = canonicalDestinationOrigin(resolution, options);
  if (!origin || !seoProfileForResolution(resolution)) return null;
  const normalizedPath = pathname === "/" ? "/" : `/${pathname.replace(/^\/+|\/+$/g, "")}`;
  return `${origin}${normalizedPath}`;
}
