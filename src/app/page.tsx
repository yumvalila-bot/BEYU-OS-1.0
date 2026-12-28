/**
 * THE CANONICAL ENTRY MODULE — `/`, `/sign-in` and every destination host.
 *
 * ONE resolver, ONE authentication implementation (`GovernedSignIn`, which
 * composes the one shared `SignInForm` and posts to `/api/v1/auth/login`), TWO
 * canonical URLs:
 *
 *   `/sign-in`   → the governed sign-in on EVERY hostname. The host selects the
 *                  CONTEXT COPY (control plane or a surface), never a second
 *                  authentication implementation.
 *   `/`          → the premium institutional homepage on the control-plane host
 *                  and the destination homepage on each APPROVED sector host.
 *                  Neutral hosts, and every destination that is not approved for
 *                  public presentation, retain the governed sign-in.
 *
 * PUBLIC BY APPROVAL. PRIVATE BY DEFAULT.
 *
 *   The public website is one institution presenting four sectors. It publishes
 *   no ownership structure, no governance bodies, no private stewardship, no
 *   independent-foundation presence and no internal platform architecture. That
 *   is enforced by construction, not by styling: the homepage renders only
 *   what `@/lib/public-site-content` approves, and the approved surface register
 *   in that module is the single place a page can be made public.
 *
 * SECURITY — unchanged by the presentation choice above
 *   • The `variant` is a compile-time route constant, never a query string or
 *     client input, and it changes no authorization decision.
 *   • Authorization is decided server-side here and re-evaluated by the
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
import { JsonLd } from "@/components/seo/json-ld";
import {
  AboutHeadquartersIllustration,
  JourneyHandshakeBadge,
  NewsMegaphoneIcon,
  SignInLockIcon,
} from "@/components/homepage-artwork";
import { HeroAfricaGlobe } from "@/components/hero-africa-globe";
import { SectionHeader, ValuePillarCard } from "@/components/public-design-system";
import { ValueEmblemIcon } from "@/components/public-interactive-diagrams";
import { ScrollReveal } from "@/components/public-motion";
import { PublicDesktopPrimaryNav, type PublicNavLink } from "@/components/public-nav-menu";
import { PublicNewsEvents } from "@/components/public-news-events";
import type { PublicFeedItem } from "@/lib/public-content";
import { loadPublishedAnnouncements } from "@/lib/public-announcements";
import {
  buildPublicSectorNavigation,
  PublicInstitutionalFooter,
  PublicEcosystemBar,
  PublicUtilityBar,
} from "@/components/public-navigation";
import {
  isPublicDestinationApproved,
  PUBLIC_INSTITUTION,
  PUBLIC_SECTORS,
  PUBLIC_VALUES,
} from "@/lib/public-site-content";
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
import type { CanonicalHostedDestination } from "@/lib/operating-system-catalog";
import { sessionCookiePresent } from "@/lib/session-state";
import { can } from "@/lib/authz";

export const dynamic = "force-dynamic";

/**
 * Host-selected public metadata is presentation only, never an access grant.
 *
 * A destination that is not approved for public presentation gets NEUTRAL
 * metadata: no title, no description, no social card and a hard noindex. It
 * would otherwise advertise an institution on a page that only offers sign-in.
 */
export async function generateMetadata(): Promise<Metadata> {
  const canonicalHost = await canonicalHostForRequest();
  const approved =
    canonicalHost.kind === "CONTROL_PLANE" ||
    (destinationForResolution(canonicalHost) !== null &&
      isPublicDestinationApproved(destinationForResolution(canonicalHost)!.context.code));
  return publicMetadataForResolution(
    approved ? canonicalHost : { kind: "NEUTRAL", hostname: canonicalHost.hostname ?? null },
    canonicalHostOptionsFromEnvironment(),
    { pathname: "/" },
  );
}

/**
 * Whether the sign-in surface may expose local bootstrap identities.
 *
 * PRIVATE BY DEFAULT. This used to depend only on `NODE_ENV !== "production"`,
 * which meant any staging or preview deployment published a named internal
 * role directory on a public sign-in page. It is now an explicit, local opt-in:
 * absent the flag, the list is empty everywhere, including previews.
 */
function showsBootstrapIdentities(): boolean {
  return process.env["NODE_ENV"] !== "production" && process.env["BEYU_SHOW_BOOTSTRAP_IDENTITIES"] === "1";
}

/**
 * Local development convenience only. Role labels are deliberately generic so
 * that an accidental render cannot describe the institution's internal
 * structure.
 */
const BOOTSTRAP_IDENTITIES: BootstrapIdentity[] = [
  { email: "ceo@beyu.os", role: "Executive" },
  { email: "cfo@beyu.os", role: "Finance" },
  { email: "governance@beyu.os", role: "Secretary" },
  { email: "risk@beyu.os", role: "Risk" },
  { email: "family@beyu.os", role: "Principal" },
  { email: "auditor@beyu.os", role: "Auditor (read-only)" },
];

/* -------------------------------------------------------------------------- */
/* The public homepage                                                        */
/* -------------------------------------------------------------------------- */

/**
 * The premium institutional public homepage.
 *
 *   1. Hero — the Africa-centred golden globe with the official BEYU mark over
 *      Africa, and the approved institutional statement.
 *   2. Our Sectors — the four approved sectors, each with its original
 *      reference imagery and its own governed public destination.
 *   3. The Institution — purpose, values and the institutional figure, stated
 *      without any ownership or governance disclosure.
 *   4. Institutional values — Trust, Care, Integrity, Innovation, Impact.
 *   5. Published announcements and one contact invitation.
 *
 * PRESENTATION ONLY. Nothing here grants, widens or records authority.
 */
export function MarketingPage({
  entryHref,
  apexHref = "/",
  announcements,
}: {
  entryHref: (destination: CanonicalHostedDestination) => string;
  apexHref?: string;
  /**
   * Server-read public announcements, or `undefined` when the governed feed
   * could not be read. `undefined` leaves the strip to fetch on the client;
   * `[]` renders the honest "nothing published yet" state. See
   * `@/lib/public-announcements`.
   */
  announcements?: PublicFeedItem[];
}) {
  const navigation = buildPublicSectorNavigation(entryHref, apexHref);
  const sectorLinks: PublicNavLink[] = PUBLIC_SECTORS.map((sector) => ({
    label: sector.name,
    description: sector.category,
    href: entryHref(sector.destination),
    routeKey: "sectors" as const,
  }));

  return (
    <div className="beyu-home-shell beyu-x10-shell" id="top">
      <a href="#main-content" className="beyu-skip-link">
        Skip to main content
      </a>

      <PublicUtilityBar showSearch />

      <header className="beyu-topbar beyu-x10-topbar">
        <div className="beyu-home-inner beyu-topbar-inner">
          <a href={apexHref} className="beyu-brand" aria-label="BEYU home">
            <span className="beyu-brand-mark">
              <BeyuOsLogo size={38} ariaLabel="BEYU" />
            </span>
            <span className="beyu-brand-text">
              <span className="beyu-brand-name">BEYU</span>
              <span className="beyu-brand-tag">{PUBLIC_INSTITUTION.motto}</span>
            </span>
          </a>

          <PublicDesktopPrimaryNav apexHref={apexHref} activeRoute="home" sectorLinks={sectorLinks} />

          <details className="beyu-mobile-nav">
            <summary aria-label="Open site navigation">
              Menu <span aria-hidden="true">☰</span>
            </summary>
            <nav aria-label="Mobile navigation">
              <a href="#top" aria-current="page">Home</a>
              <Link href="/sectors">Our Sectors</Link>
              {PUBLIC_SECTORS.map((sector) => (
                <a key={sector.code} href={entryHref(sector.destination)} className="beyu-mobile-sub-link">
                  {sector.name}
                </a>
              ))}
              <Link href="/about">About BEYU</Link>
              <Link href="/our-story">Our Story</Link>
              <Link href="/news">News &amp; Announcements</Link>
              <Link href="/contact">Contact</Link>
              <a href="/sign-in">Sign In</a>
            </nav>
          </details>

          <div className="beyu-top-actions">
            <a href="/sign-in" className="beyu-signin-btn">
              <SignInLockIcon />
              <span>Sign In</span>
              <span aria-hidden="true">›</span>
            </a>
          </div>
        </div>

        <PublicEcosystemBar currentCode="BEYU" navigation={navigation} />
      </header>

      <main id="main-content">
        {/* 1. Executive hero — Africa at the centre of a global institution. */}
        <section className="beyu-x10-hero" aria-labelledby="beyu-home-title">
          <div className="beyu-home-inner beyu-x10-hero-inner">
            <div className="beyu-x10-hero-copy">
              <p className="beyu-x10-hero-eyebrow">
                <span className="beyu-x10-hero-rule" aria-hidden="true" />
                {PUBLIC_INSTITUTION.country.toUpperCase()} · INSTITUTIONAL GROUP
              </p>
              <h1 id="beyu-home-title" className="beyu-x10-hero-title">
                <span className="beyu-x10-hero-brand">BEYU</span>
                <span className="beyu-x10-hero-motto">
                  Bridging Care.
                  <em>Building Trust.</em>
                </span>
              </h1>
              <p className="beyu-x10-hero-statement">{PUBLIC_INSTITUTION.statement}</p>
              <div className="beyu-x10-hero-actions">
                <Link href="/sectors" className="beyu-primary-btn">
                  Explore Our Sectors <span aria-hidden="true">›</span>
                </Link>
                <Link href="/about" className="beyu-secondary-btn">
                  Discover BEYU <span aria-hidden="true">›</span>
                </Link>
              </div>
              <ul className="beyu-x10-hero-assurance" aria-label="What BEYU stands for">
                <li>Four sectors, one institution</li>
                <li>Care-led and community-rooted</li>
                <li>Accountable by design</li>
              </ul>
            </div>

            <div className="beyu-x10-hero-visual">
              <HeroAfricaGlobe />
            </div>
          </div>
        </section>

        {/* 2. The four approved sectors, with their original reference imagery. */}
        <section className="beyu-x10-sectors" id="sectors" aria-labelledby="sectors-heading">
          <div className="beyu-home-inner">
            <ScrollReveal>
              <div className="beyu-x10-section-head">
                <p className="beyu-x10-eyebrow">OUR SECTORS</p>
                <h2 id="sectors-heading" className="beyu-x10-section-title">
                  One Institution. Four Sectors. One Standard of Care.
                </h2>
                <p className="beyu-x10-lede">
                  Healthcare, finance, agriculture and infrastructure are the sectors through which BEYU serves
                  people and communities — each held to its own professional standards, all held to one
                  institutional standard of integrity.
                </p>
              </div>
            </ScrollReveal>

            <div className="beyu-x10-sector-grid">
              {PUBLIC_SECTORS.map((sector, index) => (
                <ScrollReveal key={sector.code} delayMs={index * 60}>
                  <article className={`beyu-x10-sector-card beyu-x10-accent-${sector.accent}`}>
                    <div className="beyu-x10-sector-media">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={sector.image.src}
                        srcSet={sector.image.srcSet}
                        sizes="(max-width: 640px) 92vw, (max-width: 1080px) 46vw, 300px"
                        width={sector.image.width}
                        height={sector.image.height}
                        alt={sector.image.alt}
                        loading="lazy"
                        decoding="async"
                      />
                    </div>
                    <div className="beyu-x10-sector-body">
                      <p className="beyu-x10-sector-index" aria-hidden="true">
                        0{index + 1}
                      </p>
                      <h3 className="beyu-x10-sector-name">{sector.name}</h3>
                      <p className="beyu-x10-sector-category">{sector.category}</p>
                      <p className="beyu-x10-sector-description">{sector.description}</p>
                      <a className="beyu-x10-sector-cta" href={entryHref(sector.destination)}>
                        Explore {sector.name} <span aria-hidden="true">›</span>
                      </a>
                    </div>
                  </article>
                </ScrollReveal>
              ))}
            </div>
          </div>
        </section>

        {/* 3. The institution — purpose without private structure. */}
        <section className="beyu-x10-about" id="about" aria-labelledby="about-heading">
          <div className="beyu-home-inner beyu-x10-about-grid">
            <ScrollReveal className="beyu-x10-about-copy">
              <p className="beyu-x10-eyebrow">ABOUT BEYU</p>
              <h2 id="about-heading" className="beyu-x10-section-title">
                An African Institution Built for the Long Term
              </h2>
              <p className="beyu-x10-about-lead">{PUBLIC_INSTITUTION.introduction.lead}</p>
              <p className="beyu-x10-about-body">{PUBLIC_INSTITUTION.introduction.body}</p>
              <ul className="beyu-x10-about-pillars">
                <li>
                  <strong>Care first</strong>
                  <span>Services are designed around the dignity of the people who depend on them.</span>
                </li>
                <li>
                  <strong>Generational horizon</strong>
                  <span>Decisions are taken for durability, not for a single reporting cycle.</span>
                </li>
                <li>
                  <strong>Verifiable practice</strong>
                  <span>We state what we can prove, and we keep records that support it.</span>
                </li>
              </ul>
              <div className="beyu-x10-hero-actions">
                <Link href="/about" className="beyu-learn-btn">
                  More about BEYU <span aria-hidden="true">›</span>
                </Link>
                <Link href="/contact" className="beyu-ds-btn-outline-navy">
                  Contact Us <span aria-hidden="true">›</span>
                </Link>
              </div>
            </ScrollReveal>

            <ScrollReveal delayMs={80} className="beyu-x10-about-figure">
              <AboutHeadquartersIllustration />
              <p className="beyu-x10-about-caption">Institutional headquarters · {PUBLIC_INSTITUTION.city}, {PUBLIC_INSTITUTION.country}</p>
            </ScrollReveal>
          </div>
        </section>

        {/* 4. Institutional values. */}
        <section className="beyu-x10-values" id="values" aria-labelledby="values-heading">
          <div className="beyu-home-inner">
            <ScrollReveal>
              <SectionHeader
                id="values-heading"
                eyebrow="INSTITUTIONAL VALUES"
                title="The Values That Govern How We Work"
                subtitle="Five commitments that decide how BEYU behaves when nobody is watching — and how it is judged when everyone is."
                align="center"
              />
            </ScrollReveal>
            <div className="beyu-x10-values-grid">
              {PUBLIC_VALUES.map((value, index) => (
                <ScrollReveal key={value.key} delayMs={index * 50}>
                  <ValuePillarCard
                    title={value.title}
                    statement={value.statement}
                    detail={value.detail}
                    icon={<ValueEmblemIcon value={value.key} />}
                    ordinal={`0${index + 1}`}
                  />
                </ScrollReveal>
              ))}
            </div>
          </div>
        </section>

        {/* 5. Published announcements and one contact invitation. */}
        <section className="beyu-news-section beyu-x10-news" id="news" aria-labelledby="news-heading">
          <div className="beyu-home-inner beyu-news-layout">
            <div className="beyu-news-column">
              <div className="beyu-news-header">
                <div>
                  <div className="beyu-news-heading-row">
                    <NewsMegaphoneIcon />
                    <h2 id="news-heading" className="beyu-section-title beyu-section-title-sm">
                      Latest News &amp; Announcements
                    </h2>
                  </div>
                  <div className="beyu-bar" />
                </div>
                <Link href="/news" className="beyu-link-arrow">
                  View all news <span aria-hidden="true">›</span>
                </Link>
              </div>
              <PublicNewsEvents limit={3} initial={announcements} />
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
                Partner with BEYU for healthier communities, dependable food systems, sound infrastructure and
                financial solutions that hold their value over time.
              </p>
              <div className="beyu-journey-actions">
                <Link href="/contact" className="beyu-primary-btn">
                  Contact BEYU <span aria-hidden="true">›</span>
                </Link>
              </div>
            </aside>
          </div>
        </section>
      </main>

      <PublicInstitutionalFooter currentCode="BEYU" navigation={navigation} />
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
  const publicDestination =
    selectedDestination && isPublicDestinationApproved(selectedDestination.context.code)
      ? selectedDestination
      : null;
  /*
   * The sign-in surface only carries a destination's contextual copy when that
   * destination is approved for public presentation. Otherwise it presents the
   * institution's own sign-in, so a withheld host does not confirm — through
   * its wording — that a separate institution exists there.
   */
  const signInDestination = publicDestination ?? CONTROL_PLANE_DESTINATION;
  const requestedContext = selectedDestination?.context ?? null;
  const sessionExpired = !principal && (await sessionCookiePresent());
  const identities = showsBootstrapIdentities() ? BOOTSTRAP_IDENTITIES : [];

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
          <MarketingPage
            entryHref={await entryHrefForRequest()}
            apexHref={await apexHrefForRequest()}
            announcements={await loadPublishedAnnouncements(3)}
          />
        </>
      );
    }
    // A destination homepage is published pre-authentication ONLY for an
    // approved public sector. Foundation, Family Office and the AI surface
    // resolve to the governed sign-in instead; authenticated access above is
    // unaffected.
    if (selectedDestination && publicDestination) {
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
