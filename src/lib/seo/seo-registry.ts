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
      "BEYU is a constitutional enterprise operating ecosystem uniting healthcare, finance, agriculture, construction, institutional stewardship, and governed intelligence.",
    keywords: ["BEYU", "enterprise governance", "Tanzania", "healthcare", "finance", "agriculture", "construction"],
    schemaType: "Organization",
    schemaIdentityFragment: "organization",
    socialImage: BEYU_OS_ASSETS.official,
    socialImageAlt: "BEYU institutional identity",
    indexHomepage: true,
    includeHomepageInSitemap: true,
  },
  HEALTH: {
    code: "HEALTH",
    displayName: "Health OS",
    homepageTitle: "Health OS",
    description:
      "Health OS is BEYU's governed public healthcare operations identity for clinical operations, hospital administration, and protected care delivery.",
    keywords: ["Health OS", "healthcare operations", "clinical governance", "care delivery", "BEYU"],
    schemaType: "SoftwareApplication",
    schemaIdentityFragment: "software",
    socialImage: BEYU_OS_ASSETS.official,
    socialImageAlt: "Health OS by BEYU",
    indexHomepage: true,
    includeHomepageInSitemap: true,
  },
  FINANCE: {
    code: "FINANCE",
    displayName: "Finance OS",
    homepageTitle: "Finance OS",
    description:
      "Finance OS is BEYU's governed financial operations identity for ledger, treasury, reporting, reconciliation, and institutional financial control.",
    keywords: ["Finance OS", "financial operations", "ledger governance", "treasury", "BEYU"],
    schemaType: "SoftwareApplication",
    schemaIdentityFragment: "software",
    socialImage: BEYU_OS_ASSETS.official,
    socialImageAlt: "Finance OS by BEYU",
    indexHomepage: true,
    includeHomepageInSitemap: true,
  },
  AGRICULTURE: {
    code: "AGRICULTURE",
    displayName: "Agriculture OS",
    homepageTitle: "Agriculture OS",
    description:
      "Agriculture OS is BEYU's governed agriculture operations identity for farms, crops, livestock, traceability, and export operations.",
    keywords: ["Agriculture OS", "agriculture operations", "farm traceability", "livestock", "BEYU"],
    schemaType: "SoftwareApplication",
    schemaIdentityFragment: "software",
    socialImage: BEYU_OS_ASSETS.official,
    socialImageAlt: "Agriculture OS by BEYU",
    indexHomepage: true,
    includeHomepageInSitemap: true,
  },
  UJENZI: {
    code: "UJENZI",
    displayName: "Ujenzi OS",
    homepageTitle: "Ujenzi OS",
    description:
      "Ujenzi OS is BEYU's governed construction operations identity for projects, sites, cost control, procurement, quality, and handover.",
    keywords: ["Ujenzi OS", "construction operations", "project governance", "cost control", "BEYU"],
    schemaType: "SoftwareApplication",
    schemaIdentityFragment: "software",
    socialImage: BEYU_OS_ASSETS.official,
    socialImageAlt: "Ujenzi OS by BEYU",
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
