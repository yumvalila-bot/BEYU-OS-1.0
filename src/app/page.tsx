/**
 * THE CANONICAL ENTRY MODULE — `/`, `/sign-in` and every destination host.
 *
 * ONE resolver, ONE authentication implementation (`GovernedSignIn`, which
 * composes the one shared `SignInForm` and posts to `/api/v1/auth/login`), TWO
 * canonical URLs:
 *
 *   `/sign-in`   → the governed sign-in on EVERY hostname. The host selects the
 *                  CONTEXT COPY (control plane, a Sector OS or a surface), never
 *                  a second authentication implementation.
 *   `/`          → the central homepage on the control-plane host and the
 *                  destination homepage on each canonical destination host.
 *                  Neutral and tenant hosts retain the governed sign-in.
 * Public presentation never grants access; authorization remains server-side.
 *
 * SECURITY — unchanged by the presentation choice above
 *   • The `variant` is a compile-time route constant, never a query string or
 *     client input, and it changes no authorization decision.
 *   • Authorization is decided server--side here and re-evaluated by the
 *     destination route on arrival.
 *   • Every post-authentication landing is a server-computed same-origin path
 *     derived from the canonical contract, so no route here is an open redirector.
 *   • `identities` is empty in production, so no privileged username is
 *     serialised into any unauthenticated surface's HTML.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { resolvePrincipal } from "@/lib/session";
import { BeyuOsLogo } from "@/components/beyu-os-logo";
import { NOELIA_CANONICAL_APPEARANCE } from "@/components/brand-assets";
import { JsonLd } from "@/components/seo/json-ld";
import {
  AboutHeadquartersIllustration,
  CapabilityIcon,
  HeroEcosystemGlobe,
  JourneyHandshakeBadge,
  NewsMegaphoneIcon,
  QuickAccessIcon,
  SectorBannerArtwork,
  SignInLockIcon,
  VisionSavannaArtwork,
} from "@/components/homepage-artwork";
import {
  SectionHeader,
  ValuePillarCard,
} from "@/components/public-design-system";
import {
  ConstitutionalArchitectureExplorer,
  EcosystemTopologySchematic,
  HiveGovernanceSchematic,
  ValueEmblemIcon,
} from "@/components/public-interactive-diagrams";
import { ScrollReveal } from "@/components/public-motion";
import { PublicDesktopPrimaryNav } from "@/components/public-nav-menu";
import { PublicNewsEvents } from "@/components/public-news-events";
import {
  buildEcosystemDestinations,
  PublicEcosystemBar,
  PublicInstitutionalFooter,
  PublicUtilityBar,
} from "@/components/public-navigation";
import type { BootstrapIdentity } from "./sign-in-form";
import { DestinationDenied, GovernedSignIn } from "./governed-sign-in";
import { DestinationHomepage } from "./destination-homepage";
import { authorizedGovernedDestinations } from "@/lib/operating-systems";
import { apexHrefForRequest, canonicalHostForRequest, destinationHrefForRequest, entryHrefForRequest } from "@/lib/canonical-host";
import {
  canonicalHostOptionsFromEnvironment,
  CONTROL_PLANE_DESTINATION,
  destinationForResolution,
} from "@/lib/canonical-hosts";
import { publicMetadataForResolution } from "@/lib/seo/metadata";
import { destinationJsonLd } from "@/lib/seo/structured-data";
import {
  CANONICAL_SURFACES,
  DESTINATION_TYPE_LABEL,
  FOUNDATION_ORGANIZATION,
  SECTOR_OPERATING_SYSTEMS,
  type CanonicalHostedDestination,
} from "@/lib/operating-system-catalog";
import { sessionCookiePresent } from "@/lib/session-state";
import { can } from "@/lib/authz";

export const dynamic = "force-dynamic";

/** Host-selected public metadata is presentation only, never an access grant. */
export async function generateMetadata(): Promise<Metadata> {
  return publicMetadataForResolution(await canonicalHostForRequest(), canonicalHostOptionsFromEnvironment(), {
    pathname: "/",
  });
}

function isProductionDeployment(): boolean {
  return process.env["NODE_ENV"] === "production";
}

const BOOTSTRAP_IDENTITIES: BootstrapIdentity[] = [
  { email: "ceo@beyu.os", role: "Group Chief Executive" },
  { email: "cfo@beyu.os", role: "Group CFO — Finance OS authority" },
  { email: "governance@beyu.os", role: "Chief Governance Officer" },
  { email: "risk@beyu.os", role: "Chief Risk & Compliance" },
  { email: "family@beyu.os", role: "Family Office Principal" },
  { email: "auditor@beyu.os", role: "Internal Auditor (read-only)" },
];

/* -------------------------------------------------------------------------- */
/* The public destination gateway — catalogue-driven, never a host literal     */
/* -------------------------------------------------------------------------- */

const GATEWAY_DESTINATIONS = [
  ...SECTOR_OPERATING_SYSTEMS,
  FOUNDATION_ORGANIZATION,
  ...CANONICAL_SURFACES,
] as const;

const FAMILY_OFFICE_SURFACE = CANONICAL_SURFACES.find((surface) => surface.code === "FAMILY_OFFICE")!;
const NOELIA_SURFACE = CANONICAL_SURFACES.find((surface) => surface.code === "NOELIA_AI")!;
const CAPABILITY_LABEL_FAMILY_OFFICE = "Family Office";

/** Presentation accents, one per Sector OS card position (catalogue order). */
const SYSTEM_TONES = ["gold", "blue", "green", "light"] as const;

const SHARED_CAPABILITIES = [
  { label: "Constitutional Governance", icon: "governance" as const, href: "/governance" },
  { label: "Human Capital Management", icon: "hcm" as const, href: "/ecosystem" },
  { label: CAPABILITY_LABEL_FAMILY_OFFICE, icon: "family-office" as const, href: null },
  { label: "Risk & Assurance", icon: "risk" as const, href: "/governance" },
  { label: "Knowledge Management", icon: "knowledge" as const, href: "/innovation" },
  { label: "Audit & Accountability", icon: "audit" as const, href: "/security" },
] as const;

const INSTITUTIONAL_VALUES = [
  {
    key: "trust" as const,
    title: "Trust",
    statement: "The foundation of everything we do.",
    detail:
      "Every decision, workspace, and approval path is structured so obligations are verifiable, roles are explicit, and records remain tamper-evident.",
  },
  {
    key: "care" as const,
    title: "Care",
    statement: "Compassion across communities.",
    detail:
      "From clinical safeguarding in Health OS to beneficiary duty-of-care in BEYU Foundation, human dignity governs how technology serves people.",
  },
  {
    key: "integrity" as const,
    title: "Integrity",
    statement: "Honesty and transparency in all actions.",
    detail:
      "Segregation of Duties, database-enforced Row Level Security, and immutable audit provenance prevent silent alteration of institutional truth.",
  },
  {
    key: "innovation" as const,
    title: "Innovation",
    statement: "Technology for a healthier tomorrow.",
    detail:
      "Constitutional operating architecture and NOELIA on the HIVE runtime bring disciplined intelligence to complex multi-sector operations.",
  },
  {
    key: "impact" as const,
    title: "Impact",
    statement: "Shaping a healthier environment.",
    detail:
      "Rooted in Tanzania and built for generational longevity across healthcare, finance, agriculture, infrastructure, and philanthropic stewardship.",
  },
] as const;

const SECTOR_BANNER_MAP = {
  HEALTH: "HEALTH",
  FINANCE: "FINANCE",
  AGRICULTURE: "AGRICULTURE",
  UJENZI: "UJENZI",
} as const;

/**
 * The CANONICAL PUBLIC HOMEPAGE (`www.beyu.co.tz` / central control plane).
 *
 * Implements the complete 10-stage institutional sequence (A–J):
 *   A. Hero Section (Official BEYU emblem + "Bridging Care. Building Trust.")
 *   B. Institutional Introduction (Purpose, identity, African roots, global reach)
 *   C. BEYU Institutional Architecture (3-layer interactive explorer + schematic)
 *   D. The BEYU Ecosystem (Shared capabilities + 8-destination topology)
 *   E. Sector & Destination Directory (4 Sector OSs + Foundation + Surfaces)
 *   F. Innovation & NOELIA + HIVE Governance Schematic (byte-exact portrait)
 *   G. Institutional Values & Philosophy (Trust, Care, Integrity, Innovation, Impact)
 *   H. Impact & Community Commitment (BEYU Foundation + Quick Access)
 *   I. News, Insights & Announcements (Live `/api/public/content` feed only)
 *   J. Institutional Footer & Contact
 */
export function MarketingPage({
  entryHref,
  apexHref = "/",
}: {
  entryHref: (destination: CanonicalHostedDestination) => string;
  apexHref?: string;
}) {
  const ecosystemDestinations = buildEcosystemDestinations(entryHref, apexHref);

  return (
    <div className="beyu-home-shell" id="top">
      <a href="#main-content" className="beyu-skip-link">
        Skip to main content
      </a>

      {/* Top institutional utility bar */}
      <PublicUtilityBar showSearch />

      {/* Sticky white navigation header + universal 8-destination switcher */}
      <header className="beyu-topbar">
        <div className="beyu-home-inner beyu-topbar-inner">
          <a href="#top" className="beyu-brand" aria-label="BEYU home">
            <div className="beyu-brand-mark">
              <BeyuOsLogo size={38} ariaLabel="BEYU" />
            </div>
            <div className="beyu-brand-text">
              <div className="beyu-brand-name">BEYU</div>
              <div className="beyu-brand-tag">Bridging Care. Building Trust.</div>
            </div>
          </a>

          <PublicDesktopPrimaryNav
            apexHref="/"
            activeRoute="home"
            ecosystemDestinations={ecosystemDestinations}
          />

          <details className="beyu-mobile-nav">
            <summary aria-label="Open site navigation">Menu <span aria-hidden="true">☰</span></summary>
            <nav aria-label="Mobile navigation">
              <a href="#top" aria-current="page">Home</a>
              <Link href="/about">About BEYU</Link>
              <Link href="/our-story">Our Story</Link>
              <Link href="/governance">Governance &amp; Structure</Link>
              <Link href="/ecosystem">Our Ecosystem</Link>
              <Link href="/sectors">Sectors &amp; Destinations</Link>
              <Link href="/innovation">Innovation</Link>
              <Link href="/noelia">NOELIA &amp; HIVE</Link>
              <Link href="/foundation">Foundation &amp; Impact</Link>
              <Link href="/family-office">Family Office</Link>
              <Link href="/news">News &amp; Events</Link>
              <Link href="/contact">Contact</Link>
              <span className="beyu-mobile-group-label">On This Page</span>
              <a href="#about">Institutional Overview</a>
              <a href="#architecture">Constitutional Architecture</a>
              <a href="#sector-os">Sector Operating Systems</a>
              <a href="#capabilities">Shared Capabilities</a>
              <a href="#noelia">NOELIA Intelligence</a>
              <a href="#values">Values &amp; Philosophy</a>
              <a href="#gateway">Digital Gateway</a>
              <span className="beyu-mobile-group-label">Ecosystem Destinations</span>
              {ecosystemDestinations.map((item) => (
                <a
                  key={item.code}
                  href={item.href}
                  aria-current={item.code === "BEYU" ? "page" : undefined}
                >
                  {item.shortLabel}
                </a>
              ))}
              <a href="/sign-in">Sign In</a>
            </nav>
          </details>

          <div className="beyu-top-actions">
            <a href="/sign-in" className="beyu-signin-btn">
              <SignInLockIcon />
              <span>Sign In</span>
              <span aria-hidden="true">›</span>
            </a>
            <span className="beyu-theme-mark" aria-hidden="true">☾</span>
          </div>
        </div>

        <PublicEcosystemBar currentCode="BEYU" entryHref={entryHref} apexHref={apexHref} />
      </header>

      <main id="main-content">
        {/* A. Hero Section */}
        <section className="beyu-hero" aria-labelledby="beyu-home-title">
          <div className="beyu-home-inner beyu-hero-inner">
            <div className="beyu-hero-copy">
              <div className="beyu-hero-emblem-pill">
                <span className="beyu-hero-emblem-mark">
                  <BeyuOsLogo size={22} decorative />
                </span>
                <span>CONSTITUTIONAL ENTERPRISE INSTITUTION · TANZANIA</span>
              </div>
              <h1 id="beyu-home-title">
                Bridging Care.
                <span>Building Trust.</span>
              </h1>
              <p className="beyu-hero-kicker">A Constitutional Enterprise Operating Ecosystem.</p>
              <p className="beyu-hero-text">
                BEYU unites institutional governance, multi-company stewardship, shared enterprise capabilities,
                four governed Sector Operating Systems, an independent nonprofit sister organization, and
                human-accountable intelligence under one constitutional architecture.
              </p>
              <div className="beyu-hero-actions">
                <Link href="/about" className="beyu-primary-btn">
                  Explore BEYU <span aria-hidden="true">›</span>
                </Link>
                <a href="#gateway" className="beyu-secondary-btn">
                  Explore Destinations <span aria-hidden="true">›</span>
                </a>
              </div>
            </div>

            <HeroEcosystemGlobe />
          </div>
        </section>

        {/* B. Institutional Introduction */}
        <section className="beyu-about-section" id="about">
          <div className="beyu-home-inner beyu-about-grid">
            <ScrollReveal className="beyu-about-copy">
              <p className="beyu-ds-eyebrow">INSTITUTIONAL IDENTITY &amp; PURPOSE</p>
              <h2 className="beyu-section-title">Built in Africa for Generational Institutional Stewardship</h2>
              <div className="beyu-bar" />
              <p>
                Headquartered in Dar es Salaam, Tanzania, BEYU is designed as a durable African enterprise
                institution that pairs human care with verifiable digital governance. Rather than operating
                disconnected silos, BEYU governs identity, authority, financial integrity, workforce records,
                and audit provenance once — while keeping each operating sector disciplined within its own domain.
              </p>
              <p>
                Across healthcare, finance, agriculture, engineering construction, family stewardship, and sister
                nonprofit programmes, BEYU ensures that institutional growth strengthens accountability rather than
                diluting it.
              </p>
              <div className="beyu-hero-actions">
                <Link href="/about" className="beyu-learn-btn">
                  About BEYU <span aria-hidden="true">›</span>
                </Link>
                <Link href="/our-story" className="beyu-ds-btn-outline-navy" style={{ marginTop: 20 }}>
                  Our Story <span aria-hidden="true">›</span>
                </Link>
              </div>
            </ScrollReveal>

            <ScrollReveal delayMs={80}>
              <AboutHeadquartersIllustration />
            </ScrollReveal>
          </div>
        </section>

        {/* C. BEYU Institutional Architecture (3 Foundational Layers) */}
        <section className="beyu-ds-section beyu-ds-tone-ivory" id="architecture" aria-labelledby="architecture-heading">
          <div className="beyu-home-inner">
            <ScrollReveal>
              <SectionHeader
                id="architecture-heading"
                eyebrow="CONSTITUTIONAL ARCHITECTURE"
                title="Three Foundational Layers. One Verifiable Chain of Authority."
                subtitle="BEYU is built on three distinct architectural layers — the Constitutional Control Plane, the Enterprise Operating Kernel, and the Governed Intelligence Layer — ensuring every action traces back to human governance."
              />
              <ConstitutionalArchitectureExplorer />
            </ScrollReveal>
          </div>
        </section>

        {/* D. The BEYU Ecosystem & Shared Capabilities */}
        <section className="beyu-capability-section" id="capabilities">
          <div className="beyu-home-inner">
            <ScrollReveal>
              <SectionHeader
                eyebrow="UNIFIED OPERATING ECOSYSTEM"
                title="Shared Enterprise Capabilities & Institutional Topology"
                subtitle="Powering the BEYU ecosystem with integrated capabilities."
              />
              <EcosystemTopologySchematic />
            </ScrollReveal>

            <div className="beyu-capability-shell" id="technology" style={{ marginTop: 28 }}>
              <div className="beyu-capabilities-panel">
                <h3 className="beyu-section-title beyu-section-title-sm">Shared Enterprise Capabilities</h3>
                <p className="beyu-cap-subtitle">
                  Governed once in BEYU OS so no sector duplicates identity, employee master records, fiduciary
                  governance, or audit infrastructure.
                </p>
                <div className="beyu-bar" />
                <div className="beyu-capability-grid">
                  {SHARED_CAPABILITIES.map(({ label, icon, href }) =>
                    label === CAPABILITY_LABEL_FAMILY_OFFICE ? (
                      <a
                        key={label}
                        href={entryHref(FAMILY_OFFICE_SURFACE)}
                        className="beyu-capability-item beyu-capability-link"
                      >
                        <span className="beyu-capability-icon" aria-hidden="true">
                          <CapabilityIcon kind={icon} />
                        </span>
                        <span className="beyu-capability-label">{label}</span>
                      </a>
                    ) : href ? (
                      <Link key={label} href={href} className="beyu-capability-item beyu-capability-link">
                        <span className="beyu-capability-icon" aria-hidden="true">
                          <CapabilityIcon kind={icon} />
                        </span>
                        <span className="beyu-capability-label">{label}</span>
                      </Link>
                    ) : (
                      <div key={label} className="beyu-capability-item">
                        <span className="beyu-capability-icon" aria-hidden="true">
                          <CapabilityIcon kind={icon} />
                        </span>
                        <span className="beyu-capability-label">{label}</span>
                      </div>
                    ),
                  )}
                </div>
                <p className="beyu-capability-footnote">
                  Supported by Multi-Company Management (MCM), canonical HCM employee master records, sovereign
                  RBAC/ABAC, and PostgreSQL forced Row Level Security across every entity.
                </p>
              </div>

              {/* F (Part 1). Canonical NOELIA Portrait Card */}
              <aside className="beyu-noelia-panel" id="noelia" aria-labelledby="noelia-card-heading">
                <div className="beyu-noelia-portrait">
                  {/*
                   * NOELIA'S APPEARANCE — the ONE canonical asset, byte-exact.
                   * Rendered via a plain <img> referencing NOELIA_CANONICAL_APPEARANCE.path
                   * so Next.js image optimization never recompresses or alters the SHA-256
                   * pinned portrait asset.
                   */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={NOELIA_CANONICAL_APPEARANCE.path}
                    alt={NOELIA_CANONICAL_APPEARANCE.altText}
                    width={NOELIA_CANONICAL_APPEARANCE.dimensions.width}
                    height={NOELIA_CANONICAL_APPEARANCE.dimensions.height}
                    draggable={false}
                    className="beyu-noelia-image"
                  />
                </div>
                <div className="beyu-noelia-copy">
                  <h2 id="noelia-card-heading">NOELIA</h2>
                  <p className="beyu-noelia-pillars">Intelligence • Governance • Care</p>
                  <div className="beyu-noelia-tag">
                    Your governed AI assistant, supporting the BEYU ecosystem on the HIVE runtime — permission-aware,
                    advisory by design, and subject to human accountability.
                  </div>
                  <div className="beyu-hero-actions" style={{ marginTop: 18 }}>
                    <a href={entryHref(NOELIA_SURFACE)} className="beyu-noelia-cta" style={{ marginTop: 0 }}>
                      Open Noelia AI <span aria-hidden="true">›</span>
                    </a>
                    <Link href="/noelia" className="beyu-secondary-btn" style={{ minHeight: 40, fontSize: 13 }}>
                      Architecture &amp; HIVE <span aria-hidden="true">›</span>
                    </Link>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </section>

        {/* E. Four Sector Operating Systems + Connected Destination Directory */}
        <section className="beyu-systems-section" id="sector-os">
          <div className="beyu-home-inner">
            <ScrollReveal>
              <div className="beyu-section-header-center">
                <p className="beyu-ds-eyebrow">SECTOR OPERATING SYSTEMS</p>
                <h2 className="beyu-section-title">One Ecosystem. Four Sector Operating Systems.</h2>
                <div className="beyu-bar beyu-bar-center" />
                <p className="beyu-ds-subtitle" style={{ maxWidth: 680, marginInline: "auto" }}>
                  The Sector OS catalogue is constitutionally closed at four operating systems, each served on its
                  own canonical destination host while enforcing server-side identity, tenant, and policy checks.
                </p>
              </div>
              <div className="beyu-systems-grid">
                {SECTOR_OPERATING_SYSTEMS.map((os, index) => (
                  <article
                    key={os.code}
                    className={`beyu-system-card beyu-${SYSTEM_TONES[index % SYSTEM_TONES.length]}`}
                  >
                    <div className="beyu-system-banner">
                      <SectorBannerArtwork
                        sector={SECTOR_BANNER_MAP[os.code as keyof typeof SECTOR_BANNER_MAP] ?? "HEALTH"}
                      />
                    </div>
                    <div className="beyu-system-card-body">
                      <h3 className="beyu-system-label">{os.name}</h3>
                      <p>{os.highlights[0]}</p>
                      <a href={entryHref(os)} className="beyu-system-cta">
                        Explore {os.name} <span aria-hidden="true">›</span>
                      </a>
                    </div>
                  </article>
                ))}
              </div>
            </ScrollReveal>
          </div>
        </section>

        {/* F (Part 2). Innovation, NOELIA & HIVE Runtime Governance */}
        <section className="beyu-ds-section beyu-ds-tone-ivory" id="innovation" aria-labelledby="innovation-heading">
          <div className="beyu-home-inner">
            <ScrollReveal>
              <div className="beyu-about-grid">
                <div>
                  <p className="beyu-ds-eyebrow">INNOVATION &amp; GOVERNED INTELLIGENCE</p>
                  <h2 id="innovation-heading" className="beyu-section-title">
                    NOELIA on the HIVE Runtime: Responsible AI Under Human Authority
                  </h2>
                  <div className="beyu-bar" />
                  <p style={{ marginTop: 16, color: "#243656", fontSize: "15px", lineHeight: 1.7 }}>
                    BEYU treats enterprise intelligence as a governed institutional discipline rather than an
                    unbounded chatbot. <strong>NOELIA</strong> is the single intelligence identity across the entire
                    BEYU ecosystem — orchestrated by the <strong>HIVE</strong> runtime, restricted to the caller&apos;s
                    verified permissions, and audited end-to-end.
                  </p>
                  <ul className="beyu-arch-detail-list" style={{ marginTop: 14 }}>
                    <li>One canonical NOELIA identity across all destinations — zero fragmented AI personas.</li>
                    <li>Permission-scoped retrieval and data-classification enforcement before any tool runs.</li>
                    <li>Advisory by design: material institutional or financial actions always require human approval.</li>
                  </ul>
                  <div className="beyu-hero-actions" style={{ marginTop: 22 }}>
                    <Link href="/innovation" className="beyu-learn-btn" style={{ marginTop: 0 }}>
                      Explore Innovation <span aria-hidden="true">›</span>
                    </Link>
                    <Link href="/noelia" className="beyu-ds-btn-outline-navy">
                      NOELIA Governance <span aria-hidden="true">›</span>
                    </Link>
                  </div>
                </div>

                <HiveGovernanceSchematic />
              </div>
            </ScrollReveal>
          </div>
        </section>

        {/* G. Institutional Values & Philosophy */}
        <section className="beyu-ds-section beyu-ds-tone-light" id="values" aria-labelledby="values-heading">
          <div className="beyu-home-inner">
            <ScrollReveal>
              <SectionHeader
                id="values-heading"
                align="center"
                eyebrow="VALUES & PHILOSOPHY"
                title="Five Enduring Institutional Pillars"
                subtitle="Guided by our motto — Bridging Care. Building Trust. — every BEYU system, charter, and workflow reflects five non-negotiable institutional commitments."
              />
              <div className="beyu-ds-grid-5">
                {INSTITUTIONAL_VALUES.map((pillar) => (
                  <ValuePillarCard
                    key={pillar.key}
                    title={pillar.title}
                    statement={pillar.statement}
                    detail={pillar.detail}
                    icon={<ValueEmblemIcon value={pillar.key} />}
                  />
                ))}
              </div>
            </ScrollReveal>
          </div>
        </section>

        {/* H. Impact, BEYU Foundation & Quick Access */}
        <section className="beyu-vision-section" id="vision">
          <div className="beyu-home-inner beyu-vision-grid">
            <div className="beyu-vision-card">
              <VisionSavannaArtwork />
              <div className="beyu-vision-content">
                <p className="beyu-vision-eyebrow">FOUNDATION &amp; COMMUNITY COMMITMENT</p>
                <h2>Rooted in Africa. Stewarded for Public Benefit.</h2>
                <p className="beyu-vision-text">
                  Alongside BEYU&apos;s commercial operating systems, <strong>BEYU Foundation</strong> operates as an
                  independent nonprofit sister organization advancing healthcare access, food security, and community
                  stewardship under strict safeguarding and fiduciary transparency.
                </p>
                <div className="beyu-hero-actions" style={{ marginTop: 0 }}>
                  <Link href="/foundation" className="beyu-primary-btn">
                    Foundation &amp; Impact <span aria-hidden="true">›</span>
                  </Link>
                  <a href={entryHref(FOUNDATION_ORGANIZATION)} className="beyu-learn-btn">
                    Visit BEYU Foundation <span aria-hidden="true">›</span>
                  </a>
                </div>
              </div>
            </div>

            <aside className="beyu-quick-access" aria-labelledby="quick-access-heading">
              <h2 id="quick-access-heading">Quick Access</h2>
              <ul>
                <li>
                  <a href="#gateway">
                    <span className="beyu-quick-item-left">
                      <QuickAccessIcon kind="services" />
                      <span>BEYU Digital Gateway</span>
                    </span>
                    <span aria-hidden="true">›</span>
                  </a>
                </li>
                <li>
                  <Link href="/news?kind=NEWS">
                    <span className="beyu-quick-item-left">
                      <QuickAccessIcon kind="announcements" />
                      <span>News &amp; Announcements</span>
                    </span>
                    <span aria-hidden="true">›</span>
                  </Link>
                </li>
                <li>
                  <Link href="/news?kind=EVENT">
                    <span className="beyu-quick-item-left">
                      <QuickAccessIcon kind="calendar" />
                      <span>Events Calendar</span>
                    </span>
                    <span aria-hidden="true">›</span>
                  </Link>
                </li>
                <li>
                  <Link href="/sectors">
                    <span className="beyu-quick-item-left">
                      <QuickAccessIcon kind="directory" />
                      <span>Institutional Directory</span>
                    </span>
                    <span aria-hidden="true">›</span>
                  </Link>
                </li>
                <li>
                  <Link href="/contact">
                    <span className="beyu-quick-item-left">
                      <QuickAccessIcon kind="partner" />
                      <span>Contact &amp; Partner with BEYU</span>
                    </span>
                    <span aria-hidden="true">›</span>
                  </Link>
                </li>
              </ul>
            </aside>
          </div>
        </section>

        {/* I. Live Governed News & Announcements + Institutional Engagement */}
        <section className="beyu-news-section" id="news-section">
          <div className="beyu-home-inner beyu-news-layout">
            <div className="beyu-news-column">
              <div className="beyu-news-header">
                <div>
                  <div className="beyu-news-heading-row">
                    <NewsMegaphoneIcon />
                    <h2 className="beyu-section-title beyu-section-title-sm">Latest News &amp; Announcements</h2>
                  </div>
                  <div className="beyu-bar" />
                </div>
                <Link href="/news" className="beyu-link-arrow">
                  View All News <span aria-hidden="true">›</span>
                </Link>
              </div>
              <PublicNewsEvents limit={3} />
            </div>

            <aside className="beyu-journey-card" aria-labelledby="join-journey-heading">
              <div className="beyu-journey-head">
                <JourneyHandshakeBadge />
                <div>
                  <p className="beyu-journey-eyebrow">INSTITUTIONAL ENGAGEMENT</p>
                  <h2 id="join-journey-heading">Join Our Journey</h2>
                </div>
              </div>
              <p>
                Partner with BEYU for a healthier, more prosperous and trusted future through institutional
                collaboration and governed digital services across our growing ecosystem.
              </p>
              <div className="beyu-journey-actions">
                <Link href="/contact" className="beyu-primary-btn">
                  Contact BEYU <span aria-hidden="true">›</span>
                </Link>
                <a href="/sign-in" className="beyu-journey-signin">
                  Sign In to BEYU <span aria-hidden="true">›</span>
                </a>
              </div>
            </aside>
          </div>
        </section>

        {/* E (Part 2). Governed Digital Gateway Directory — All Connected Destinations */}
        <section className="beyu-gateway-section" id="gateway">
          <div className="beyu-home-inner">
            <div className="beyu-gateway-heading">
              <p className="beyu-gateway-eyebrow">BEYU DIGITAL GATEWAY</p>
              <h2 className="beyu-section-title beyu-section-title-sm">One Institution. Connected Destinations.</h2>
              <p>
                Select an institutional destination. Each destination opens its governed public homepage or entry
                point and enforces server-side identity, MFA, and tenant access controls before any workspace opens.
              </p>
            </div>
            <div className="beyu-gateway-grid">
              {GATEWAY_DESTINATIONS.map((destination, index) => (
                <a key={destination.code} className="beyu-gateway-card" href={entryHref(destination)}>
                  <span className="beyu-gateway-index">
                    {String(index + 1).padStart(2, "0")} · {DESTINATION_TYPE_LABEL[destination.destinationType]}
                  </span>
                  <strong>{destination.name}</strong>
                  <small>{destination.headline}</small>
                  <b>Enter destination ›</b>
                </a>
              ))}
              <Link className="beyu-gateway-card" href="/sectors">
                <span className="beyu-gateway-index">08 · DIRECTORY</span>
                <strong>Full Ecosystem Directory</strong>
                <small>Compare mandates, constitutional boundaries, and entry points across all eight hosts.</small>
                <b>View full directory ›</b>
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* J. Deep-navy institutional footer with signature gold & blue horizon wave */}
      <div id="contact">
        <PublicInstitutionalFooter
          currentCode="BEYU"
          entryHref={entryHref}
          apexHref={apexHref}
          overviewTitle="About BEYU"
          overviewLinks={[
            { href: "/about", label: "About BEYU" },
            { href: "/our-story", label: "Our Story" },
            { href: "/governance", label: "Governance & Structure" },
            { href: "/ecosystem", label: "BEYU Ecosystem" },
            { href: "/innovation", label: "Innovation & NOELIA" },
            { href: "/contact", label: "Contact BEYU" },
          ]}
          legalContent={
            <>
              <li><Link href="/privacy">Privacy Policy</Link></li>
              <li><Link href="/terms">Terms of Use</Link></li>
              <li><Link href="/security">Security &amp; Disclosure</Link></li>
              <li><Link href="/foundation">Foundation &amp; Impact</Link></li>
              <li><Link href="/family-office">Family Office</Link></li>
              <li><a href="#gateway">Digital Gateway</a></li>
            </>
          }
        />
      </div>
    </div>
  );
}

/**
 * The ONE resolver shared by both canonical URLs.
 *
 * `variant` selects public presentation only for anonymous canonical hosts.
 * Everything else — principal, host, destination and denial resolution, and the
 * governed sign-in itself — is identical for `/` and `/sign-in`.
 */
export async function CanonicalEntryPage({
  variant,
}: {
  variant: "homepage" | "sign-in";
}) {
  const principal = await resolvePrincipal();

  const canonicalHost = await canonicalHostForRequest();
  const canonicalHostOptions = canonicalHostOptionsFromEnvironment();
  const selectedDestination = destinationForResolution(canonicalHost);
  const signInDestination = selectedDestination ?? CONTROL_PLANE_DESTINATION;
  const requestedContext = selectedDestination?.context ?? null;
  const sessionExpired = !principal && (await sessionCookiePresent());
  const identities = isProductionDeployment() ? [] : BOOTSTRAP_IDENTITIES;

  if (principal) {
    const destinations = await authorizedGovernedDestinations(principal);
    if (canonicalHost.kind === "SECTOR_OS" && destinations.some((destination) => destination.code === canonicalHost.os.code)) {
      redirect(canonicalHost.os.href);
    }
    if (canonicalHost.kind === "SURFACE") {
      const allowed =
        canonicalHost.surface.code === "FOUNDATION"
          ? destinations.some((destination) => destination.code === "FOUNDATION")
          : can(principal, canonicalHost.surface.entryPermission).allowed;
      if (allowed) redirect(canonicalHost.surface.href);
    }
    if ((canonicalHost.kind === "SECTOR_OS" || canonicalHost.kind === "SURFACE") && selectedDestination) {
      return (
        <DestinationDenied
          destination={selectedDestination}
          displayName={principal.displayName}
          email={principal.email}
        />
      );
    }
    if (destinations.length > 1) redirect("/launcher");
    if (destinations.length === 1) {
      const hrefFor = await destinationHrefForRequest();
      redirect(hrefFor(destinations[0]));
    }
  }

  // Public presentation is limited to anonymous users on canonical hosts.
  if (!principal && variant === "homepage") {
    const jsonLd = destinationJsonLd(canonicalHost, canonicalHostOptions);
    if (canonicalHost.kind === "CONTROL_PLANE") {
      return (
        <>
          {jsonLd ? <JsonLd data={jsonLd} /> : null}
          <MarketingPage entryHref={await entryHrefForRequest()} apexHref={await apexHrefForRequest()} />
        </>
      );
    }
    if (selectedDestination) {
      return (
        <>
          {jsonLd ? <JsonLd data={jsonLd} /> : null}
          <DestinationHomepage destination={selectedDestination} entryHref={await entryHrefForRequest()} apexHref={await apexHrefForRequest()} />
        </>
      );
    }
  }

  return (
    <GovernedSignIn
      destination={signInDestination}
      identities={identities}
      sessionExpired={sessionExpired}
      landing={requestedContext ? requestedContext.href : "/os"}
    />
  );
}

/**
 * `/` — the public homepage on canonical hosts; governed sign-in elsewhere.
 */
export default async function HomeEntry() {
  // The public control-plane root is a permanent public front door. Do not
  // redirect authenticated visitors away from the homepage: authentication
  // and server-side authorization remain in the explicit /sign-in flow and
  // the destination routes. Sector/surface/neutral hosts retain the governed
  // entry behavior implemented by CanonicalEntryPage.
  const canonicalHost = await canonicalHostForRequest();
  if (canonicalHost.kind === "CONTROL_PLANE") {
    return <MarketingPage />;
  }
  return CanonicalEntryPage({ variant: "homepage" });
}

/**
 * `/sign-in` — the governed sign-in on every host, re-exported by
 * `src/app/sign-in/page.tsx`. A thin re-export, not a second implementation.
 */
export function CanonicalSignInPage() {
  return CanonicalEntryPage({ variant: "sign-in" });
}
