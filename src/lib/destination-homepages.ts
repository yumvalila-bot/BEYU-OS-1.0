/**
 * PUBLIC HOMEPAGE CONTENT — the ONE registry of destination *public* copy.
 *
 * WHAT THIS IS
 *   The public, anonymous-facing marketing content of the seven canonical
 *   destination hosts (`health.`, `finance.`, `agriculture.`, `ujenzi.`,
 *   `foundation.`, `familyoffice.`, `noelia.`). It is keyed by the EXISTING
 *   catalogue code (`src/lib/operating-system-catalog.ts`) and carries no
 *   identity facts at all: the destination's name, registry code, class,
 *   global status, accent and headline are read from the ONE catalogue entry
 *   the host resolved. This module adds only the copy the catalogue does not
 *   already own.
 *
 * WHAT THIS IS NOT
 *   • Not a destination registry, hostname table or second catalogue. There is
 *     no `subdomain`, no `href`, no host and no status in this file.
 *   • Not an authorization input. Nothing here is read by any gate, and no
 *     entry can grant, imply or widen access. The public homepage is served to
 *     an ANONYMOUS visitor only; the destination route re-runs its own
 *     server-side authorization on every request regardless of what a visitor
 *     read here.
 *   • Not a claim of capability readiness. A destination can be `ACTIVE` while
 *     an individual capability remains independently governed; the copy below
 *     describes the governed remit, and each page states its honest limits.
 *
 * CONSTITUTIONAL ACCURACY (enforced by tests/architecture and reviewed copy)
 *   • Finance OS is operational financial truth; BEYU FINANCE is never described
 *     as a licensed commercial bank, and CAP_POSTING stays separately governed.
 *   • Foundation is a nonprofit SISTER ORGANIZATION — never a subsidiary or OS.
 *   • Family Office is a shared capability with exactly SIX canonical
 *     categories, and never modelled as an operating system.
 *   • NOELIA is ONE governed intelligence layer on HIVE — never a per-OS AI
 *     identity, and never able to approve or execute material actions alone.
 */

/** Destination codes that have a public homepage (every canonical destination except BEYU). */
export type PublicHomepageCode =
  | "HEALTH"
  | "FINANCE"
  | "AGRICULTURE"
  | "UJENZI"
  | "FOUNDATION"
  | "FAMILY_OFFICE"
  | "NOELIA_AI";

/** One institutionally named area of a destination's remit. */
export type PublicHomepageArea = {
  /** Short institutional name, e.g. "Clinical care". */
  readonly title: string;
  /** One honest sentence describing the governed remit. */
  readonly detail: string;
};

/** A public content section, rendered with a real in-page anchor. */
export type PublicHomepageSection = {
  /** Anchor id. Unique within the page; used by the page's own navigation. */
  readonly id: string;
  /** Section heading. */
  readonly title: string;
  /** Section introduction. */
  readonly intro: string;
  /** The areas this section presents. */
  readonly areas: readonly PublicHomepageArea[];
};

export type DestinationPublicHomepage = {
  /** The hero's second line: the destination's public purpose. */
  readonly promise: string;
  /** The institutional mission statement (the `about` block). */
  readonly mission: string;
  /** Ordered public content sections (each with its own anchor id). */
  readonly sections: readonly PublicHomepageSection[];
  /**
   * Honest public limits. Rendered verbatim in the governance block: these are
   * the statements that keep the public page from over-claiming.
   */
  readonly notices: readonly string[];
};

/**
 * The seven destination public homepages.
 *
 * Ordering matches the catalogue (`SECTOR_OPERATING_SYSTEMS`, then Foundation,
 * then the shared surfaces) so every surface that lists destinations keeps one
 * order.
 */
export const DESTINATION_PUBLIC_HOMEPAGES: Readonly<Record<PublicHomepageCode, DestinationPublicHomepage>> = {
  /*
   * PUBLIC BY APPROVAL. The four approved sector homepages describe the SECTOR
   * BEYU IS BUILT TO SERVE in the language a client or a community would use.
   * They deliberately contain no internal platform vocabulary — no permission
   * models, tenancy, data-classification tiers, kernels or orchestration — and
   * no maturity claim the owner has not verified.
   */
  HEALTH: {
    promise: "Healthcare and care services built around the dignity of the people we serve.",
    mission:
      "BEYU Health supports healthcare and care services: the everyday work of looking after people — appointments, clinical care, the facilities that host it and the supplies that make it possible — organised so that nothing about a person's care depends on memory or chance.",
    sections: [
      {
        id: "care",
        title: "Care and clinical services",
        intro:
          "Care is delivered by a named clinician to a named person, and the record of it belongs to that encounter — not to a shared login or a passing memory.",
        areas: [
          { title: "Patient services", detail: "Registration, appointments and the patient journey, handled with consent and confidentiality." },
          { title: "Clinical care", detail: "Care documented by the clinician responsible, with any later amendment visible as an amendment." },
          { title: "Care coordination", detail: "Referrals and handovers between teams, so continuity of care does not rely on someone remembering." },
          { title: "Safeguarding", detail: "Additional protection around the most sensitive information, including consent and the justification for access." },
        ],
      },
      {
        id: "facilities",
        title: "Facilities and operations",
        intro:
          "A health service is only as dependable as the buildings, staff and stock behind it. These are the operational foundations BEYU Health is built to support.",
        areas: [
          { title: "Facilities and wards", detail: "Sites, departments and service capacity treated as operational records rather than local knowledge." },
          { title: "Workforce and rosters", detail: "Clinical staffing and duty rosters managed so the right person is in the right place." },
          { title: "Diagnostics and pharmacy support", detail: "Laboratory orders, results and prescriptions handled under controlled access." },
          { title: "Supply and equipment", detail: "Medical stock, consumables and equipment tracked from order to use." },
        ],
      },
      {
        id: "accountability",
        title: "Accountability and assurance",
        intro:
          "Trust in a health service is earned by what happens when something goes wrong, which is why accountability is designed in rather than added later.",
        areas: [
          { title: "Independent approval", detail: "Consequential clinical, administrative and financial decisions require a second authorised person." },
          { title: "Recorded decisions", detail: "Material actions leave an append-only trail, so a correction is visible as a correction." },
          { title: "Privacy by design", detail: "Personal and clinical information is never published, and public pages cannot reach it." },
          { title: "Honest availability", detail: "Where a service is not available, BEYU says so rather than presenting a degraded service as complete." },
        ],
      },
    ],
    notices: [
      "This page describes the sector BEYU Health is built to serve. It does not grant access to any clinical record.",
      "No patient, clinical or staff information is published on any public BEYU page.",
      "BEYU publishes no clinical outcomes, patient volumes, facility counts or licensing claims until they are supported by an approved public record.",
    ],
  },

  FINANCE: {
    promise: "Financial services and financial solutions, built on disciplined stewardship.",
    mission:
      "BEYU Finance supports financial services and financial solutions: the disciplined work of holding, moving and reporting money so that every figure can be traced to a decision that someone is accountable for.",
    sections: [
      {
        id: "financial-operations",
        title: "Financial operations",
        intro:
          "Money is only as trustworthy as the record behind it. Financial operations are built so that the record is complete, reconciled and attributable.",
        areas: [
          { title: "Payments and settlement", detail: "Money in and money out, recorded against the obligation it settles." },
          { title: "Records and reporting", detail: "One authoritative record per entity, produced from the transactions themselves rather than restated afterwards." },
          { title: "Reconciliation", detail: "Accounts reconciled as a matter of routine, with unexplained differences treated as an exception to resolve." },
          { title: "Controls and preparation", detail: "The person who prepares a payment is never the person who approves it." },
        ],
      },
      {
        id: "financial-solutions",
        title: "Financial solutions",
        intro:
          "BEYU Finance is built to support the financing needs of real enterprises and households across the sectors BEYU serves.",
        areas: [
          { title: "Planning and advisory", detail: "Financial planning grounded in the client's actual obligations, not a product to be sold." },
          { title: "Financing partnerships", detail: "Structured relationships with financing partners where the terms can be explained plainly." },
          { title: "Risk protection", detail: "Protection arrangements that are described honestly, including what they do not cover." },
          { title: "Long-term capital", detail: "Capital considered over the horizon the obligation actually requires." },
        ],
      },
      {
        id: "accountability",
        title: "Accountability and confidentiality",
        intro:
          "Financial trust is destroyed faster than it is built. These are the commitments that protect it.",
        areas: [
          { title: "Independent approval", detail: "Every material movement of money requires a second authorised decision." },
          { title: "Clear reporting", detail: "Figures are presented with their basis, so a reader can see what is measured and what is estimated." },
          { title: "Client confidentiality", detail: "Client and counterparty information is never published, aggregated or described on a public page." },
          { title: "Regulatory honesty", detail: "Regulated activity is conducted only by an appropriately authorised entity, and only described as such." },
        ],
      },
    ],
    notices: [
      "BEYU Finance is not described on this page as a licensed bank, and nothing here is an offer of financial services or a solicitation to invest.",
      "BEYU publishes no financial results, portfolio values, client information or return figures on any public page.",
      "Where a regulated financial activity requires authorisation, it is conducted and described only by the entity that holds it.",
    ],
  },

  AGRICULTURE: {
    promise: "Agriculture and agribusiness for food security and lasting livelihoods.",
    mission:
      "BEYU Agriculture supports agriculture and agribusiness: the work of producing food reliably, moving it to the people who need it, and making sure the farmer who grew it is paid fairly for it.",
    sections: [
      {
        id: "production",
        title: "Production",
        intro:
          "Good production decisions come from what is actually happening in the field, recorded as it happens rather than reconstructed at the end of the season.",
        areas: [
          { title: "Crop planning", detail: "Season planning against soil, water and market reality rather than habit." },
          { title: "Field operations", detail: "Field activity recorded where it happens, by the person who did the work." },
          { title: "Livestock", detail: "Animal records covering health, movement and treatment." },
          { title: "Inputs and equipment", detail: "Seed, fertiliser, feed and machinery tracked from purchase to use." },
        ],
      },
      {
        id: "value-chain",
        title: "Value chain and market access",
        intro:
          "A harvest is only worth what can be sold and delivered. BEYU Agriculture is built around the whole chain, not just the field.",
        areas: [
          { title: "Buyers and offtake", detail: "Buyer relationships and agreements that are clear before the season, not after it." },
          { title: "Storage and logistics", detail: "Post-harvest handling that protects both quality and value." },
          { title: "Traceability", detail: "Provenance from field to buyer, documented well enough to satisfy a buyer's own audit." },
          { title: "Export readiness", detail: "Compliance and documentation prepared for markets that require it." },
        ],
      },
      {
        id: "working-with-farmers",
        title: "Working with farmers",
        intro:
          "Agricultural institutions succeed or fail on whether farmers trust them the following season.",
        areas: [
          { title: "Farmer relationships", detail: "Terms explained plainly, and honoured when the season turns difficult." },
          { title: "Extension and advice", detail: "Practical guidance from people who know the local conditions." },
          { title: "Fair settlement", detail: "Payments recorded and traceable, so a farmer can see what they were paid for." },
          { title: "Records and consent", detail: "Farmer information held with consent and never published." },
        ],
      },
    ],
    notices: [
      "BEYU publishes no farm ownership, acreage, production volumes, export capacity, network size or geographic coverage claims on this page.",
      "Farmer and supplier information is confidential and never appears on a public page.",
      "Any figure about agricultural performance is published only when it is supported by an approved record.",
    ],
  },

  UJENZI: {
    promise: "Construction and infrastructure built to endure.",
    mission:
      "BEYU Ujenzi supports construction and infrastructure: the work of building things that are still standing, and still safe, long after the contract is complete.",
    sections: [
      {
        id: "delivery",
        title: "Delivery",
        intro:
          "A project is judged by what is handed over, and by whether it still performs years later. Delivery is organised around that test.",
        areas: [
          { title: "Project planning", detail: "Programme, method and sequence agreed before mobilisation, not improvised on site." },
          { title: "Site delivery", detail: "Work executed to the approved design, with deviations recorded and approved." },
          { title: "Quality and safety", detail: "Inspection and safety obligations treated as non-negotiable conditions of progress." },
          { title: "Handover", detail: "Complete documentation at completion, so the client can operate and maintain what was built." },
        ],
      },
      {
        id: "commercial-discipline",
        title: "Commercial discipline",
        intro:
          "Infrastructure fails commercially far more often than it fails technically. Cost, procurement and programme are managed together.",
        areas: [
          { title: "Cost control", detail: "Committed cost against approved budget, visible while there is still time to act." },
          { title: "Procurement", detail: "Suppliers and subcontractors selected on documented criteria, with conflicts declared." },
          { title: "Programme reporting", detail: "Progress reported honestly, including delay and its cause." },
          { title: "Risk management", detail: "Design, ground, weather and supply risks identified and owned by a named person." },
        ],
      },
      {
        id: "working-with-clients",
        title: "Working with clients",
        intro:
          "Clients include public bodies, private developers and communities who will live with the outcome.",
        areas: [
          { title: "Client accountability", detail: "One accountable point of contact, and decisions recorded in writing." },
          { title: "Partnership models", detail: "Structures that share risk openly rather than transferring it silently." },
          { title: "Community impact", detail: "Local employment and disruption managed as a project responsibility, not an afterthought." },
          { title: "Confidentiality", detail: "Client and commercial information is never published without written agreement." },
        ],
      },
    ],
    notices: [
      "BEYU publishes no completed project list, contract values, portfolio, engineering licences or government partnership claims on this page.",
      "Client and commercial information is confidential and published only with written agreement.",
      "Where BEYU Ujenzi works with public bodies, that relationship is described only after it has been formally confirmed.",
    ],
  },

  /*
   * WITHHELD PENDING APPROVAL.
   *
   * The three surfaces below are not approved for anonymous public
   * presentation, so their content is intentionally empty of institutional
   * detail. They resolve to the institutional sign-in and are never listed,
   * linked or indexed. Keeping a neutral placeholder — instead of the previous
   * descriptive copy — means that if the presentation gate ever regresses, a
   * visitor sees nothing rather than an unpublished disclosure.
   *
   * Publication requires an explicit, reviewed change to
   * `PUBLIC_DESTINATION_CODES` in `@/lib/public-site-content` *and* approved
   * content written for that audience.
   */
  FOUNDATION: {
    promise: "This surface is not published.",
    mission: "This surface is not published.",
    sections: [],
    notices: [],
  },

  FAMILY_OFFICE: {
    promise: "This surface is not published.",
    mission: "This surface is not published.",
    sections: [],
    notices: [],
  },

  NOELIA_AI: {
    promise: "This surface is not published.",
    mission: "This surface is not published.",
    sections: [],
    notices: [],
  },
};

/** The public homepage content for a destination code, or null for the control plane. */
export function publicHomepageFor(code: string): DestinationPublicHomepage | null {
  return (DESTINATION_PUBLIC_HOMEPAGES as Record<string, DestinationPublicHomepage | undefined>)[code] ?? null;
}

/** Every public homepage code, in catalogue order. */
export const PUBLIC_HOMEPAGE_CODES: readonly PublicHomepageCode[] = [
  "HEALTH",
  "FINANCE",
  "AGRICULTURE",
  "UJENZI",
  "FOUNDATION",
  "FAMILY_OFFICE",
  "NOELIA_AI",
] as const;
