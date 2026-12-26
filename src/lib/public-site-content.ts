/**
 * BEYU — PUBLIC SITE CONTENT ALLOWLIST
 *
 * ONE registry of what the public website is allowed to say. Public pages
 * consume this module and nothing else: they never receive complete internal
 * institutional objects, and they never read a private registry directly.
 *
 * THE RULE: PUBLIC BY APPROVAL. PRIVATE BY DEFAULT.
 *
 * Everything below is deliberate and reviewable. Two classes of information are
 * excluded BY CONSTRUCTION, not by CSS or client-side filtering:
 *
 *   1. Ownership and governance structure — the trust, the holding company,
 *      country holdings, the family office and any internal hierarchy. Their
 *      absence here is the control; `tests/homepage/public-confidentiality.test.ts`
 *      fails the build if any of it is reintroduced into a public surface.
 *   2. Internal platform architecture — control planes, kernels, runtimes,
 *      orchestration layers, agent inventories, permission models, tenancy,
 *      data-store policies, infrastructure topology and operating-system
 *      nomenclature. BEYU's public identity is the institution, not its
 *      internal machinery.
 *
 * The Foundation is a separately governed nonprofit institution. Its public
 * presence requires separately approved content and therefore has NO entry
 * here; it is not a sector, a subsidiary or a marketing story.
 *
 * COPY STATUS: every string marked `PROPOSED_COPY` is engineering-drafted and
 * requires institutional sign-off (see
 * docs/public-experience/x10think-redesign/outstanding-approval-register.md).
 * No string here asserts market position, licensing, coverage, headcount,
 * project counts, financial results or regulatory approval.
 */

import { SECTOR_OPERATING_SYSTEMS } from "@/lib/operating-system-catalog";

/* -------------------------------------------------------------------------- */
/* A. Institutional identity                                                  */
/* -------------------------------------------------------------------------- */

export const PUBLIC_INSTITUTION = {
  /** The public corporate name. Never "BEYU OS" — that is an internal identity. */
  name: "BEYU",
  legalDescriptor: "BEYU",
  motto: "Bridging Care. Building Trust.",
  /** PROPOSED_COPY — requires institutional approval. */
  statement:
    "Connecting healthcare, finance, agriculture and infrastructure to advance sustainable development and create lasting value.",
  country: "Tanzania",
  city: "Dar es Salaam",
  /** PROPOSED_COPY — requires institutional approval. */
  introduction: {
    lead:
      "Headquartered in Dar es Salaam, Tanzania, BEYU is an African institution built for long-term stewardship across healthcare, finance, agriculture and infrastructure.",
    body:
      "BEYU brings a long-term institutional perspective to the sectors that shape everyday life. Each sector is run to its own professional standards, while shared commitments to care, integrity and accountability connect them into one institution that partners and communities can rely on.",
  },
} as const;

/* -------------------------------------------------------------------------- */
/* B. The four approved public sectors                                        */
/* -------------------------------------------------------------------------- */

export type PublicSectorCode = "HEALTH" | "FINANCE" | "AGRICULTURE" | "UJENZI";

export type PublicSector = {
  readonly code: PublicSectorCode;
  /** Approved public commercial name — no operating-system suffix. */
  readonly name: string;
  /** One-line public categorisation. */
  readonly category: string;
  /** PROPOSED_COPY — concise public description. */
  readonly description: string;
  /** Original reference imagery, extracted from the approved homepage artwork. */
  readonly image: {
    readonly src: string;
    readonly srcSet: string;
    readonly width: number;
    readonly height: number;
    readonly alt: string;
  };
  readonly accent: "gold" | "green" | "navy" | "amber";
};

/**
 * Sector imagery provenance: every file under `public/brand/sectors/` is a
 * derivative crop of the institutional reference composition
 * `Beyu home page .png` (the approved homepage appearance supplied by the
 * owner). The reference file itself is unmodified. See
 * docs/public-experience/x10think-redesign/sector-imagery-provenance.md.
 *
 * Native crop: 221 × 72 px at +43+619 / +284+619 / +525+619 / +766+619.
 * The 2× and 3× files are Lanczos upscales of that native crop — NOT new
 * artwork — because the reference composition is the only approved source and
 * it does not ship standalone sector plates. The resolution ceiling is recorded
 * as a known limitation rather than hidden.
 */
const SECTOR_IMAGES: Record<PublicSectorCode, PublicSector["image"]> = {
  HEALTH: {
    src: "/brand/sectors/health-442.jpg",
    srcSet: "/brand/sectors/health-221.jpg 221w, /brand/sectors/health-442.jpg 442w, /brand/sectors/health-663.jpg 663w",
    width: 442,
    height: 144,
    alt: "BEYU Health — a modern healthcare building with a glass façade in daylight",
  },
  FINANCE: {
    src: "/brand/sectors/finance-442.jpg",
    srcSet: "/brand/sectors/finance-221.jpg 221w, /brand/sectors/finance-442.jpg 442w, /brand/sectors/finance-663.jpg 663w",
    width: 442,
    height: 144,
    alt: "BEYU Finance — a city financial district skyline with a rising gold market chart",
  },
  AGRICULTURE: {
    src: "/brand/sectors/agriculture-442.jpg",
    srcSet: "/brand/sectors/agriculture-221.jpg 221w, /brand/sectors/agriculture-442.jpg 442w, /brand/sectors/agriculture-663.jpg 663w",
    width: 442,
    height: 144,
    alt: "BEYU Agriculture — a tractor working a green cultivated field under a wide sky",
  },
  UJENZI: {
    src: "/brand/sectors/ujenzi-442.jpg",
    srcSet: "/brand/sectors/ujenzi-221.jpg 221w, /brand/sectors/ujenzi-442.jpg 442w, /brand/sectors/ujenzi-663.jpg 663w",
    width: 442,
    height: 144,
    alt: "BEYU Ujenzi — tower cranes above a reinforced concrete structure under construction",
  },
};

/** Editorial order — the commercial order the owner approved for the website. */
const PUBLIC_SECTOR_ORDER: readonly PublicSectorCode[] = ["HEALTH", "FINANCE", "AGRICULTURE", "UJENZI"];

const SECTOR_PRESENTATION: Record<
  PublicSectorCode,
  { name: string; category: string; description: string; accent: PublicSector["accent"] }
> = {
  HEALTH: {
    name: "Health",
    category: "Healthcare and care services",
    description:
      "Care services and healthcare operations built around dignity, safety and continuity of care for the people and communities we serve.",
    accent: "green",
  },
  FINANCE: {
    name: "Finance",
    category: "Financial services and financial solutions",
    description:
      "Financial solutions grounded in disciplined stewardship, transparent reporting and the long view that responsible finance requires.",
    accent: "gold",
  },
  AGRICULTURE: {
    name: "Agriculture",
    category: "Agriculture and agribusiness",
    description:
      "Agriculture and agribusiness developed for food security, dependable value chains and lasting livelihoods across the region.",
    accent: "amber",
  },
  UJENZI: {
    name: "Ujenzi",
    category: "Construction and infrastructure",
    description:
      "Construction and infrastructure delivered to endure — engineered for the communities, economies and generations that depend on them.",
    accent: "navy",
  },
};

/**
 * Every approved public sector, resolved against the ONE canonical destination
 * catalogue so no second hostname table exists in the codebase. `destination`
 * is the catalogue record; the public name is ours, never the internal
 * operating-system label.
 */
export const PUBLIC_SECTORS: readonly (PublicSector & {
  readonly destination: (typeof SECTOR_OPERATING_SYSTEMS)[number];
})[] = PUBLIC_SECTOR_ORDER.map((code) => {
  const destination = SECTOR_OPERATING_SYSTEMS.find((entry) => entry.code === code);
  if (!destination) {
    throw new Error(`Public sector ${code} has no canonical destination in the catalogue.`);
  }
  return {
    code,
    ...SECTOR_PRESENTATION[code],
    image: SECTOR_IMAGES[code],
    destination,
  };
});

/** The public commercial names only — no operating-system suffix, ever. */
export const PUBLIC_SECTOR_NAMES: readonly string[] = PUBLIC_SECTORS.map((sector) => sector.name);

/* -------------------------------------------------------------------------- */
/* C. Institutional values                                                    */
/* -------------------------------------------------------------------------- */

export const PUBLIC_VALUES = [
  {
    key: "trust",
    title: "Trust",
    statement: "The foundation of everything we do.",
    detail:
      "Commitments are recorded, responsibilities are explicit and promises are honoured — so partners, patients and communities can rely on what BEYU says.",
  },
  {
    key: "care",
    title: "Care",
    statement: "Compassion across communities.",
    detail:
      "Care is the reason BEYU exists. Human dignity governs how our people work and how the services we support are designed.",
  },
  {
    key: "integrity",
    title: "Integrity",
    statement: "Honesty and transparency in all our actions.",
    detail:
      "We separate preparation from approval, we keep records that cannot be quietly altered, and we say what we can prove.",
  },
  {
    key: "innovation",
    title: "Innovation",
    statement: "Technology for a healthier tomorrow.",
    detail:
      "We adopt technology where it makes care safer, work more reliable and institutions more accountable — and we leave it out where it does not.",
  },
  {
    key: "impact",
    title: "Impact",
    statement: "Shaping a healthier environment.",
    detail:
      "Progress is measured in healthier communities, more dependable food systems, sounder infrastructure and lasting employment.",
  },
] as const;

/* -------------------------------------------------------------------------- */
/* D. Public information architecture                                         */
/* -------------------------------------------------------------------------- */

/** The approved public navigation. Nothing else appears in the header. */
export const PUBLIC_PRIMARY_NAVIGATION = [
  { key: "home", label: "Home", path: "/" },
  { key: "sectors", label: "Our Sectors", path: "/sectors" },
  { key: "about", label: "About BEYU", path: "/about" },
  { key: "contact", label: "Contact", path: "/contact" },
] as const;

/**
 * Approved public surfaces. A route absent from this register is NOT approved
 * for anonymous publication and must not be rendered or indexed, regardless of
 * whether the implementation file still exists in the repository.
 *
 * `WITHHELD_PENDING_APPROVAL` routes remain in the codebase (preserved, not
 * deleted) and are reachable again only by an explicit, reviewed change here.
 */
export type PublicSurfaceStatus = "APPROVED" | "WITHHELD_PENDING_APPROVAL";

export const PUBLIC_SURFACE_REGISTER: Readonly<Record<string, PublicSurfaceStatus>> = {
  "/": "APPROVED",
  "/about": "APPROVED",
  "/sectors": "APPROVED",
  "/contact": "APPROVED",
  "/news": "APPROVED",
  "/privacy": "APPROVED",
  "/terms": "APPROVED",
  "/security": "APPROVED",
  "/our-story": "APPROVED",
  // Withheld: ownership and governance structure.
  "/governance": "WITHHELD_PENDING_APPROVAL",
  // Withheld: internal platform architecture and ecosystem topology.
  "/ecosystem": "WITHHELD_PENDING_APPROVAL",
  "/innovation": "WITHHELD_PENDING_APPROVAL",
  // Withheld: governed-AI internals.
  "/noelia": "WITHHELD_PENDING_APPROVAL",
  // Withheld: independently governed institution; publishing requires its own
  // approved public content.
  "/foundation": "WITHHELD_PENDING_APPROVAL",
  // Withheld: private family stewardship.
  "/family-office": "WITHHELD_PENDING_APPROVAL",
};

/**
 * The approved public routes, derived from the register so the two can never
 * disagree. Anything absent from this list is NOT a public surface.
 */
export const PUBLIC_SITE_ALLOWED_ROUTES: readonly string[] = Object.entries(PUBLIC_SURFACE_REGISTER)
  .filter(([, status]) => status === "APPROVED")
  .map(([path]) => path);

/** Routes whose public presentation is explicitly withheld from anonymous access. */
export const WITHHELD_PUBLIC_ROUTES: readonly string[] = Object.entries(PUBLIC_SURFACE_REGISTER)
  .filter(([, status]) => status !== "APPROVED")
  .map(([path]) => path);

export function isPublicSurfaceApproved(pathname: string): boolean {
  const normalised = pathname.length > 1 ? pathname.replace(/\/+$/, "") || "/" : pathname;
  return PUBLIC_SURFACE_REGISTER[normalised] === "APPROVED";
}

/**
 * Destination codes whose pre-authentication public homepage is approved.
 * Foundation, Family Office and the AI surface are deliberately absent: they
 * resolve to the governed sign-in instead. Authenticated access is unaffected —
 * this registry is consulted only on the anonymous presentation path.
 */
export const PUBLIC_DESTINATION_CODES = ["HEALTH", "FINANCE", "AGRICULTURE", "UJENZI"] as const;
export type PublicDestinationCode = (typeof PUBLIC_DESTINATION_CODES)[number];

/**
 * The class a visitor may be told about. The internal catalogue's
 * `DESTINATION_TYPE_LABEL` describes the platform ("Constitutional control
 * plane", "Sector operating system", "Nonprofit sister organization") and is
 * correct as an internal record; it is not public vocabulary.
 */
export function publicDestinationClassLabel(code: string): string {
  return code === "BEYU" ? "The institution" : "Sector";
}

/**
 * The name a destination may carry on a PUBLIC surface.
 *
 * The internal catalogue names the platform ("BEYU OS", "Health OS", "Finance
 * OS" …) and those names are correct as internal records. They are not public
 * vocabulary: the owner's naming decision is that the institution is "BEYU" and
 * its four sectors are "BEYU Health", "BEYU Finance", "BEYU Agriculture" and
 * "BEYU Ujenzi" — **never an "… OS" suffix in public**.
 *
 * This matters most on the sign-in, which is the one authenticated surface an
 * anonymous visitor can reach on every host: the page heading and the form's
 * accessible name are read by anyone who arrives at `/sign-in`, so they carry the
 * public name. Foundation, Family Office and NOELIA are withheld public
 * destinations and resolve to the institution's own name rather than publishing
 * a name the site does not yet disclose.
 */
export function publicDestinationName(code: string): string {
  switch (code) {
    case "HEALTH":
      return "BEYU Health";
    case "FINANCE":
      return "BEYU Finance";
    case "AGRICULTURE":
      return "BEYU Agriculture";
    case "UJENZI":
      return "BEYU Ujenzi";
    default:
      return PUBLIC_INSTITUTION.name;
  }
}

export function isPublicDestinationApproved(code: string): code is PublicDestinationCode {
  return (PUBLIC_DESTINATION_CODES as readonly string[]).includes(code);
}
