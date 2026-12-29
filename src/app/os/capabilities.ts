import type { Classification, PermissionCode } from "@/lib/constants";
import type { IconName } from "@/components/icons";
import { can, type Principal } from "@/lib/authz";
import {
  FINANCE_OS_READ_PERMISSIONS,
  FOUNDATION_READ_PERMISSIONS,
} from "@/lib/operating-systems";

/**
 * Canonical BEYU OS frontend information architecture — ONE catalogue.
 *
 * The responsive navigation and the Executive Control Centre capability map
 * both derive from this module. It is intentionally a discovery catalogue, not
 * an authorization layer: each destination still resolves the principal and
 * re-runs RBAC, ABAC, tenant/entity scope and RLS on the server.
 *
 * The first four groups express the constitutional hierarchy directly:
 *   EXECUTIVE            — control surfaces of the one BEYU control plane;
 *   SHARED CAPABILITIES  — implemented once in BEYU OS, never separate OSs;
 *   SISTER ORGANIZATION  — the separate nonprofit BEYU Foundation context;
 *   SECTOR OS            — exactly Finance, Health, Agriculture and Ujenzi.
 *
 * The remaining workspace groups preserve useful, already-implemented focused
 * views without promoting those views into duplicate operating systems.
 */

/** How a destination's VISIBILITY (never its authority) is decided. */
export type CapabilityVisibility =
  /** Any authenticated BEYU principal (for example the control centre). */
  | { kind: "open" }
  /** Exact permission the destination page passes to requireAccess(). */
  | { kind: "permission"; permission: PermissionCode }
  /** Any listed permission; the destination applies the identical union. */
  | { kind: "any"; permissions: PermissionCode[] }
  /** Health OS federation, resolved from its canonical identity link. */
  | { kind: "health-federation" };

export type CapabilityItem = {
  href: string;
  label: string;
  description: string;
  icon: IconName;
  visibility: CapabilityVisibility;
  /**
   * The data classification the destination page enforces through `can()` in
   * addition to its permission.
   *
   * NAVIGATION HONESTY. A page may deny for an ABAC reason after its
   * permission is granted — `/os/family/capital` is the canonical example: it
   * requires `familyoffice:capital.read` *and* HIGHLY_RESTRICTED clearance,
   * because its aggregates include rows with no legal-entity key. Testing only
   * the permission made the sidebar advertise a destination the page then
   * refused, which is exactly the dishonesty this catalogue exists to prevent.
   *
   * Declaring the ceiling here lets `visible()` reproduce the page's decision.
   * This is still PRESENTATION ONLY: it grants nothing, and the page repeats
   * its own `requireAccess`/`can` check regardless.
   */
  classification?: Classification;
};

export type CapabilityGroup = {
  id: string;
  title: string;
  items: CapabilityItem[];
};

const OWNERSHIP_READ: PermissionCode[] = [
  "organization:ownership.read",
  "equity:cap-table.read",
];

const ORGANISATION_OWNERSHIP_READ: PermissionCode[] = [
  "organization:entity.read",
  ...OWNERSHIP_READ,
];

const RISK_COMPLIANCE_READ: PermissionCode[] = [
  "risk:register.read",
  "compliance:obligation.read",
];

const AUDIT_EVENTS_READ: PermissionCode[] = ["audit:log.read", "audit:event.read"];

const REGISTRY_READ: PermissionCode[] = [
  "platform:registry.read",
  "identity:user.read",
  "organization:entity.read",
  "organization:ownership.read",
  "equity:cap-table.read",
  "governance:resolution.read",
  "governance:policy.read",
  "documents:registry.read",
  "audit:log.read",
  "audit:event.read",
  "foundation:registry.read",
  "contracts:read",
  "government:integration.read",
  "blockchain:read",
  "finance:payments.read",
];

export const CAPABILITY_IA: CapabilityGroup[] = [
  {
    id: "executive",
    title: "Executive",
    items: [
      {
        href: "/os",
        label: "Executive Control Centre",
        description: "The main command surface: governed enterprise status filtered to the principal's granted capabilities.",
        icon: "command",
        visibility: { kind: "open" },
      },
      {
        href: "/os/registry",
        label: "OS & Source-of-Truth Registry",
        description: "Registered operating systems, authoritative data owners, architecture decisions, integrations, data assets and feature flags.",
        icon: "registry",
        visibility: {
          kind: "permission",
          permission: "platform:registry.read",
        },
      },
      {
        href: "/os/organization-ownership",
        label: "Organisation & Ownership",
        description: "The governed route into the trust, holding, country, operating-company and ownership structure.",
        icon: "hierarchy",
        visibility: { kind: "any", permissions: ORGANISATION_OWNERSHIP_READ },
      },
      {
        href: "/os/mcm",
        label: "Multi-Company Management",
        description:
          "The group command centre: legal-entity hierarchy, ownership and control evidence, board presence, financial oversight, intercompany position and consolidation review, scoped to the companies your grants reach.",
        icon: "org",
        visibility: { kind: "permission", permission: "mcm:company.read" },
      },
    ],
  },
  {
    id: "shared",
    title: "Shared capabilities",
    items: [
      {
        href: "/os/identity",
        label: "Identity & Access",
        description: "Canonical GlobalUserID, users, roles, assignments, sessions, MFA posture and governed break-glass access.",
        icon: "identity",
        visibility: { kind: "permission", permission: "identity:user.read" },
      },
      {
        href: "/os/organization",
        label: "Organisation",
        description: "Legal entities, organisation topology, countries and jurisdictions consumed by every operating system.",
        icon: "org",
        visibility: {
          kind: "permission",
          permission: "organization:entity.read",
        },
      },
      {
        href: "/os/ownership",
        label: "Ownership",
        description: "Authoritative ownership records and the governed, instrument-level capitalization view — never a second cap table.",
        icon: "ownership",
        visibility: { kind: "any", permissions: OWNERSHIP_READ },
      },
      {
        href: "/os/governance",
        label: "Governance",
        description: "Governance bodies, authority, resolutions, votes and decision records with human accountability.",
        icon: "governance",
        visibility: {
          kind: "permission",
          permission: "governance:resolution.read",
        },
      },
      {
        href: "/os/assurance",
        label: "Risk & Compliance",
        description: "Permission-partitioned risk, controls, obligations, evidence, exceptions and remediation assurance.",
        icon: "assurance",
        visibility: { kind: "any", permissions: RISK_COMPLIANCE_READ },
      },
      {
        href: "/os/hcm",
        label: "HCM",
        description: "One employee master and one workforce lifecycle, consumed by Sector OSs through governed contracts.",
        icon: "hcm",
        visibility: { kind: "permission", permission: "hcm:employee.read" },
      },
      {
        href: "/os/documents",
        label: "Documents & Knowledge",
        description: "Controlled documents, metadata, evidence, authoritative knowledge, retention and legal holds.",
        icon: "documents",
        visibility: {
          kind: "permission",
          permission: "documents:registry.read",
        },
      },
      {
        href: "/os/audit-events",
        label: "Audit & Events",
        description: "Governed access to the append-only audit ledger and immutable enterprise event stream.",
        icon: "audit",
        visibility: { kind: "any", permissions: AUDIT_EVENTS_READ },
      },
      {
        href: "/os/registries",
        label: "Registries",
        description: "A permission-aware directory of the existing OS, identity, organisation, ownership, governance and document registries.",
        icon: "registry",
        visibility: { kind: "any", permissions: REGISTRY_READ },
      },
      {
        href: "/os/viz",
        label: "Holograph — Spatial Visualization & Twins",
        description:
          "Holograph — the shared spatial visualization and digital-twin capability: governed 1D–8D+ scenes, a 3D/asset registry with provenance and integrity, hardware-independent device and renderer abstractions with a 2D fallback, governed interactions (denials included) and the governed Family Office spatial view — over each Sector OS's own authorized data. Never an OS; never a second copy of sector truth; CAP_POSTING remains LOCKED.",
        icon: "dimensional",
        visibility: { kind: "any", permissions: ["viz:scene.read", "viz:registry.read"] },
      },
      {
        href: "/os/family",
        label: "Family Office",
        description: "Family governance, lineage, beneficiaries, wealth and protection inside BEYU OS under highly restricted grants.",
        icon: "family",
        visibility: { kind: "permission", permission: "family:member.read" },
      },
      {
        href: "/os/communications",
        label: "Communications",
        description: "World-class governed communications: WhatsApp, SMS, Email, In-App, Internal, unified conversations, routing, templates, consent, analytics, cost intelligence — shared capability, never an OS; CAP_POSTING remains LOCKED.",
        icon: "bell",
        visibility: { kind: "permission", permission: "communications:read" },
      },
      {
        href: "/os/commerce",
        label: "Enterprise Commerce",
        description: "Reusable commerce, distribution agent network, pricing, orders, WhatsApp conversational interface and telecom fulfilment adapter (DATA HARAKA TZ first vertical; NOT a Sector OS; CAP_POSTING remains LOCKED).",
        icon: "workflow",
        visibility: { kind: "permission", permission: "commerce:read" },
      },
      {
        href: "/os/noelia",
        label: "Noelia / HIVE",
        description: "The single governed BEYU AI identity and its policy-bound tool and workflow runtime; advisory, never self-authorizing.",
        icon: "hive",
        visibility: { kind: "permission", permission: "ai:noelia.query" },
      },
    ],
  },
  {
    id: "sister-organization",
    title: "Sister organization",
    items: [
      {
        href: "/os/foundation",
        label: "BEYU Foundation",
        description: "Separate nonprofit sister organization: formation, grants, programs, safeguarding and impact under its own governed tenant and legal-entity scope.",
        icon: "foundation",
        visibility: {
          kind: "any",
          permissions: FOUNDATION_READ_PERMISSIONS,
        },
      },
    ],
  },
  {
    id: "sector",
    title: "Sector operating systems",
    items: [
      {
        href: "/os/finance",
        label: "Finance OS",
        description: "The authoritative domain for financial consequences: ledger, periods, treasury, tax and reconciliation.",
        icon: "finance",
        visibility: { kind: "any", permissions: FINANCE_OS_READ_PERMISSIONS },
      },
      {
        // Canonical route: `/os/health`. The link is presentational only — it
        // carries no OS authorization, and the route re-runs the canonical
        // session + Health federation gate server-side on every request.
        href: "/os/health",
        label: "Health OS",
        description: "Federated healthcare operations under canonical BEYU identity and a separately re-verified Health authorization boundary.",
        icon: "health",
        visibility: { kind: "health-federation" },
      },
      {
        href: "/os/agriculture",
        label: "Agriculture OS",
        description: "Farms, crops, livestock, traceability and export operations under BEYU governance and Finance boundaries.",
        icon: "agriculture",
        visibility: { kind: "permission", permission: "agriculture:data.read" },
      },
      {
        href: "/os/ujenzi",
        label: "Ujenzi OS",
        description: "Construction operations: projects, sites, BOQ and cost control, procurement, materials, equipment, quality, HSE, variations, claims, payment certificates and handover under BEYU governance and Finance boundaries.",
        icon: "ujenzi",
        visibility: { kind: "permission", permission: "ujenzi:data.read" },
      },
    ],
  },
  {
    id: "administration",
    title: "Administration",
    items: [
      {
        href: "/os/administration",
        label: "Users & Identities",
        description:
          "Governed registration and lifecycle of user identities: register, activate, suspend, deactivate and remove, with audit attribution.",
        icon: "identity",
        visibility: { kind: "permission", permission: "identity:user.read" },
      },
      {
        href: "/os/administration/tenants",
        label: "Tenants",
        description:
          "The canonical tenant registry under governance: register tenants, transition lifecycle status, archive; removal is dependency-checked.",
        icon: "org",
        visibility: { kind: "permission", permission: "organization:entity.read" },
      },
      {
        href: "/os/administration/memberships",
        label: "Memberships",
        description:
          "User ↔ tenant membership through the canonical assignment model: assign presence, revoke it, and see every scoped grant.",
        icon: "hierarchy",
        visibility: { kind: "permission", permission: "identity:user.read" },
      },
      {
        href: "/os/administration/roles",
        label: "Roles & Capabilities",
        description:
          "The constitutional role catalogue and governed grant/revoke of scoped role assignments (MFA step-up, audited).",
        icon: "governance",
        visibility: { kind: "permission", permission: "identity:user.read" },
      },
      {
        href: "/os/administration/delegations",
        label: "Authority Delegations",
        description:
          "Bounded, time-limited, revocable delegations of administrative capability — never more authority than the delegator holds.",
        icon: "command",
        visibility: { kind: "permission", permission: "identity:delegation.manage" },
      },
      {
        href: "/os/administration/audit",
        label: "Administrative Audit",
        description:
          "The immutable, hash-chained audit trail of every administrative action — grants, transitions, delegations and refusals.",
        icon: "audit",
        visibility: { kind: "permission", permission: "audit:log.read" },
      },
      {
        // BEYU REGISTRY — the ONE unified governed registration console over
        // the EXISTING canonical models (person/family/entity/business/
        // ownership/employment). A capability of the control plane, never a
        // separate registry OS; every act still passes its own permission,
        // scope, audit and RLS checks server-side.
        href: "/os/registration",
        label: "BEYU Registry",
        description:
          "Unified governed registration over the canonical models — person parties, families, legal entities, business units, ownership and employment — with controlled duplicate-conflict refusal, never silent merges.",
        icon: "registry",
        visibility: { kind: "permission", permission: "identity:user.read" },
      },
    ],
  },
  {
    id: "system",
    title: "System",
    items: [
      {
        href: "/os/settings",
        label: "Settings",
        description: "Account context, security and notification destinations, device appearance, accessibility and permission-gated administration.",
        icon: "settings",
        visibility: { kind: "open" },
      },
    ],
  },
  {
    id: "shared-workspaces",
    title: "Shared capability workspaces",
    items: [
      {
        href: "/os/constitution",
        label: "Constitution & Policy",
        description: "Constitutional articles, policies and amendments that bind every capability and OS.",
        icon: "constitution",
        visibility: {
          kind: "permission",
          permission: "governance:policy.read",
        },
      },
      {
        href: "/os/risk",
        label: "Risk Register",
        description: "Focused enterprise risk and control-library workspace.",
        icon: "risk",
        visibility: { kind: "permission", permission: "risk:register.read" },
      },
      {
        href: "/os/compliance",
        label: "Compliance Obligations",
        description: "Focused obligations, assessment evidence and remediation workspace.",
        icon: "compliance",
        visibility: {
          kind: "permission",
          permission: "compliance:obligation.read",
        },
      },
      {
        href: "/os/audit",
        label: "Audit Ledger",
        description: "Hash-chained audit records, integrity verification and accountable AI decisions.",
        icon: "audit",
        visibility: { kind: "permission", permission: "audit:log.read" },
      },
      {
        href: "/os/events",
        label: "Event Stream",
        description: "CloudEvents-aligned, versioned and hash-chained operational and governance events.",
        icon: "events",
        visibility: { kind: "permission", permission: "audit:event.read" },
      },
      {
        href: "/os/workflow",
        label: "Workflows & Approvals",
        description: "Governed definitions, instances, approvals, tasks and human-gated HIVE workflows.",
        icon: "workflow",
        visibility: {
          kind: "any",
          permissions: ["platform:dashboard.read", "ai:workflow.run", "ai:workflow.approve"],
        },
      },
      {
        href: "/os/notifications",
        label: "Notifications",
        description: "The current tenant's governed in-application alert and delivery stream.",
        icon: "bell",
        visibility: { kind: "open" },
      },
      {
        href: "/os/security",
        label: "Security Posture",
        description: "Session risk, MFA coverage, lockouts, service principals and high-risk permissions.",
        icon: "security",
        visibility: { kind: "permission", permission: "identity:user.read" },
      },
      {
        href: "/os/noelia/governance",
        label: "AI Governance & Assurance",
        description: "Noelia identity, model, provider, evaluation, risk, incident, kill-switch and compliance evidence.",
        icon: "hive",
        visibility: {
          kind: "any",
          permissions: [
            "ai:model.registry.read",
            "ai:provider.registry.read",
            "ai:identity.read",
            "ai:evaluation.read",
            "ai:risk.register.read",
            "ai:compliance.read",
            "ai:compliance.metrics",
            "ai:incident.manage",
            "ai:killswitch.manage",
          ],
        },
      },
      {
        href: "/os/legal",
        label: "Legal & Contracts",
        description:
          "Master legal-document registry across the institutional structure, legal matters, obligations and exposure — human legal authority preserved.",
        icon: "legal",
        visibility: { kind: "permission", permission: "legal:matter.read" },
      },
      {
        href: "/os/contracts",
        label: "Contract Lifecycle",
        description: "Governed contract register, review gates, obligations, disputes, execution evidence and amendments.",
        icon: "contracts",
        visibility: { kind: "permission", permission: "contracts:read" },
      },
      {
        href: "/os/government-integrations",
        label: "Government Integrations",
        description: "Canonical government-agency registry and governed submission gateway shared by Sector OSs.",
        icon: "government",
        visibility: { kind: "permission", permission: "government:integration.read" },
      },
      {
        href: "/os/federation",
        label: "Federation & Trust",
        description: "Shared cross-jurisdiction capability registry: authorities, services, capabilities, GovESB requirements, cost and access posture — registration/verification only, never a connection claim.",
        icon: "governance",
        visibility: { kind: "permission", permission: "federation:read" },
      },
      {
        href: "/os/blockchain",
        label: "Blockchain Registry & Evidence",
        description: "Governed smart-contract provenance, evidence anchors and non-authoritative reconciliation.",
        icon: "blockchain",
        visibility: { kind: "permission", permission: "blockchain:read" },
      },
    ],
  },
  {
    id: "agriculture-domains",
    title: "Agriculture OS domains",
    items: [
      {
        href: "/os/agriculture/capabilities",
        label: "Agriculture Capability Surface",
        description: "Implemented land, crop, livestock, aquaculture, environment, work, inventory, quality, project, commercial, traceability and export domains.",
        icon: "agriculture",
        visibility: { kind: "permission", permission: "agriculture:data.read" },
      },
    ],
  },
  {
    id: "finance-domains",
    title: "Finance OS domains",
    items: [
      {
        href: "/os/capital",
        label: "Capital & Treasury",
        description: "Finance OS capital pipeline and consolidated treasury positions.",
        icon: "capital",
        visibility: { kind: "permission", permission: "finance:capital.read" },
      },
      {
        href: "/os/waterfall",
        label: "Waterfall Engine",
        description: "Governed, deterministic distribution waterfall with board authority checks.",
        icon: "waterfall",
        visibility: {
          kind: "permission",
          permission: "finance:waterfall.read",
        },
      },
      {
        href: "/os/tax",
        label: "Tax Governance",
        description: "Jurisdiction-gated tax strategy intelligence inside Finance OS.",
        icon: "tax",
        visibility: { kind: "permission", permission: "finance:tax.read" },
      },
      {
        href: "/os/finance/payments",
        label: "Payments & Settlements",
        description: "Payment-provider evidence, transaction verification, matching, exceptions, settlement and accounting handoff.",
        icon: "payments",
        visibility: { kind: "permission", permission: "finance:payments.read" },
      },
      {
        href: "/os/finance/waterfalls",
        label: "Cash & Distribution Waterfalls",
        description: "Enterprise cash waterfall and investment/distribution waterfall runs over governed registers — calculation is never payment authorization.",
        icon: "waterfall",
        visibility: {
          kind: "permission",
          permission: "finance:cash.read",
        },
      },
      {
        href: "/os/finance/banking",
        label: "Banking & Account Registry",
        description: "Bank account registry, account-opening pipeline and bank transactions — submission is never an open account, sandbox is never production.",
        icon: "payments",
        visibility: {
          kind: "permission",
          permission: "finance:treasury.read",
        },
      },
    ],
  },
  {
    id: "family-office-domains",
    title: "Family Office domains",
    items: [
      {
        // Constitutional authority surface of the BEYU Family Trust. It replaces
        // the demonstration "Trustee Command" dashboard that shipped inside the
        // Health OS sector SPA with a real read-only composition of the trust,
        // appointment, governance and activation registers. A capability entry,
        // never an OS, and never a grant: the page re-runs the same
        // `familyoffice:trust.read` guard this visibility tests.
        href: "/os/family/trustee-command",
        label: "Trustee Command",
        description: "Constitutional authority of the Family Trust: trustee office and quorum, the reserved-matter review map, instruments, provisions, distribution decision records, the ownership map and the authority rails — advisory and read-only.",
        icon: "constitution",
        visibility: {
          kind: "permission",
          permission: "familyoffice:trust.read",
        },
      },
      {
        href: "/os/family/capital",
        label: "Family Capital & Wealth",
        description: "Family capital position, investment theses, obligations and generational planning.",
        icon: "capital",
        visibility: {
          kind: "permission",
          permission: "familyoffice:capital.read",
        },
        // The page additionally refuses unless `can()` passes at
        // HIGHLY_RESTRICTED: its aggregates include rows with no legal-entity
        // key, so it is withheld from a merely RESTRICTED clearance.
        classification: "HIGHLY_RESTRICTED",
      },
      {
        href: "/os/family/protection",
        label: "Family Protection & Insurance",
        description: "Policies, premium obligations, beneficiary designations and the claims ledger.",
        icon: "protection",
        visibility: {
          kind: "permission",
          permission: "familyoffice:protection.read",
        },
        classification: "HIGHLY_RESTRICTED",
      },
      {
        href: "/os/family/trust-finance",
        label: "Trust Finance",
        description: "The Family Trust's own books: savings and wealth preservation, investment portfolio, income/capital classification and beneficiary distributions — separate from company and Foundation money.",
        icon: "capital",
        visibility: {
          kind: "permission",
          permission: "familyoffice:trust.read",
        },
        classification: "HIGHLY_RESTRICTED",
      },
    ],
  },
];

/**
 * Presentation-only visibility for synchronous permission kinds.
 * Health federation is asynchronous and therefore resolved by each caller.
 */
export function visible(principal: Principal, item: CapabilityItem): boolean {
  switch (item.visibility.kind) {
    case "open":
      return true;
    case "permission":
      return can(principal, item.visibility.permission, {
        classification: item.classification,
      }).allowed;
    case "any":
      return item.visibility.permissions.some(
        (permission) =>
          can(principal, permission, { classification: item.classification }).allowed,
      );
    case "health-federation":
      return false;
  }
}


/**
 * The eight approved workspace navigation categories.
 *
 * This is presentation taxonomy only. CAPABILITY_IA remains the canonical
 * destination/visibility catalogue; this map never grants access and never
 * changes operating-system registry identity.
 */
export const NAVIGATION_CATEGORIES = [
  { id: "home", title: "Home" },
  { id: "enterprise", title: "Enterprise" },
  { id: "governance-trust", title: "Governance & Trust" },
  { id: "people", title: "People" },
  { id: "information", title: "Information" },
  { id: "operations", title: "Operations" },
  { id: "sector-operating-systems", title: "Sector Operating Systems" },
  { id: "administration", title: "Administration" },
] as const;

export type NavigationCategoryId = (typeof NAVIGATION_CATEGORIES)[number]["id"];

const NAVIGATION_CATEGORY_BY_HREF: Record<string, NavigationCategoryId> = {
  "/os": "home",

  "/os/organization-ownership": "enterprise",
  "/os/mcm": "enterprise",
  "/os/organization": "enterprise",
  "/os/ownership": "enterprise",
  "/os/family": "enterprise",
  "/os/family/trustee-command": "enterprise",
  "/os/family/capital": "enterprise",
  "/os/family/protection": "enterprise",
  "/os/family/trust-finance": "enterprise",
  "/os/administration/tenants": "enterprise",
  "/os/administration/memberships": "enterprise",

  "/os/identity": "governance-trust",
  "/os/governance": "governance-trust",
  "/os/assurance": "governance-trust",
  "/os/risk": "governance-trust",
  "/os/compliance": "governance-trust",
  "/os/audit-events": "governance-trust",
  "/os/security": "governance-trust",
  "/os/constitution": "governance-trust",
  "/os/noelia/governance": "governance-trust",
  "/os/legal": "governance-trust",
  "/os/contracts": "governance-trust",
  "/os/government-integrations": "governance-trust",
  "/os/federation": "governance-trust",
  "/os/blockchain": "governance-trust",
  "/os/administration/roles": "governance-trust",
  "/os/administration/delegations": "governance-trust",

  "/os/hcm": "people",
  "/os/administration": "people",

  "/os/registry": "information",
  "/os/documents": "information",
  "/os/registries": "information",
  "/os/audit": "information",
  "/os/events": "information",
  "/os/registration": "information",

  "/os/viz": "operations",
  "/os/communications": "operations",
  "/os/commerce": "operations",
  "/os/noelia": "operations",
  "/os/workflow": "operations",
  "/os/notifications": "operations",

  // Foundation is a first-class platform in the approved navigation, while
  // its nonprofit legal/organizational identity remains distinct in the
  // canonical operating-system registry. It is not reclassified as a
  // Sector OS by this presentation-only category map.
  "/os/foundation": "sector-operating-systems",
  "/os/finance": "sector-operating-systems",
  "/os/health": "sector-operating-systems",
  "/os/agriculture": "sector-operating-systems",
  "/os/ujenzi": "sector-operating-systems",
  "/os/agriculture/capabilities": "sector-operating-systems",
  "/os/capital": "sector-operating-systems",
  "/os/waterfall": "sector-operating-systems",
  "/os/tax": "sector-operating-systems",
  "/os/finance/payments": "sector-operating-systems",
  "/os/finance/waterfalls": "sector-operating-systems",
  "/os/finance/banking": "sector-operating-systems",

  "/os/administration/audit": "administration",
  "/os/settings": "administration",
};

/** Return the presentation category for a canonical catalogue item. */
export function navigationCategoryFor(
  item: Pick<CapabilityItem, "href">,
): NavigationCategoryId {
  const category = NAVIGATION_CATEGORY_BY_HREF[item.href];
  if (!category) {
    throw new Error(`Capability has no navigation category: ${item.href}`);
  }
  return category;
}
