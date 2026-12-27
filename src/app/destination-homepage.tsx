/**
 * THE CANONICAL DESTINATION PUBLIC HOMEPAGE — one component, eight hosts.
 *
 * WHAT THIS IS
 *   The public, anonymous-facing institutional homepage for a canonical
 *   DESTINATION hostname (`health.`, `finance.`, `agriculture.`, `ujenzi.`,
 *   `foundation.`, `familyoffice.`, `noelia.`). It is a MARKETING SURFACE: it
 *   explains the destination, its governed remit and how to reach it.
 *
 * WHAT THIS IS NOT — the distinction this file exists to make
 *   A destination-aware SIGN-IN page is not a public homepage. Before this
 *   component, an anonymous visitor on `health.beyu.co.tz/` received the Health
 *   sign-in composition: a login card where a front door should be. The two
 *   states are now distinct and stay distinct:
 *
 *     PUBLIC HOMEPAGE   `/`              anonymous, marketing, no credential form
 *     SIGN-IN           `/sign-in`       the ONE shared form, destination-aware
 *     AUTHORIZED APP    `/os/<route>`    the destination's own server-side gate
 *     DENIED            `/` `/sign-in`   `DestinationDenied` for a signed-in
 *                                        identity without the grant
 *
 *   `src/app/page.tsx` owns that routing decision; this component only renders
 *   the homepage state it is handed.
 *
 * SECURITY PROPERTIES
 *   • It renders NO credential input, NO session fact, NO privileged identity
 *     and NO destination data. An anonymous visitor can read it and nothing else.
 *   • Every destination fact (name, class, global status, accent, headline) comes
 *     from the ONE catalogue entry the host resolved — this file declares no
 *     destination and no hostname.
 *   • Every cross-destination link arrives as a prop from the ONE canonical
 *     contract (`entryHref` / `apexHref` composed in `src/app/page.tsx`). No
 *     hostname is written here, so a preview deployment links to relative routes
 *     and a configured deployment links to canonical hosts, with no branch here.
 *   • It is presentation only. It cannot grant, imply or widen access, and the
 *     destination route re-runs its own authorization on arrival regardless.
 *
 * BRAND
 *   The authoritative `BeyuOsLogo` is the only mark rendered. No destination- or
 *   tenant-specific BEYU logo exists, none is created here, and NOELIA's
 *   canonical portrait is deliberately NOT used as a generic illustration (it
 *   belongs to the NOELIA section of the central homepage).
 */
import type { CSSProperties } from "react";
import Link from "next/link";
import { BeyuOsLogo } from "@/components/beyu-os-logo";
import { SignInLockIcon } from "@/components/homepage-artwork";
import { Icon } from "@/components/icons";
import {
  buildPublicSectorNavigation,
  PublicInstitutionalFooter,
  PublicEcosystemBar,
  PublicUtilityBar,
  type PublicEcosystemCode,
} from "@/components/public-navigation";
import { BEYU_CONTROL_PLANE } from "@/lib/operating-system-catalog";
import type { CanonicalHostedDestination } from "@/lib/operating-system-catalog";
import type { CanonicalDestination } from "@/lib/canonical-hosts";
import { SECTOR_OPERATING_SYSTEMS } from "@/lib/operating-system-catalog";
import { publicHomepageFor } from "@/lib/destination-homepages";
import { PUBLIC_SECTORS, publicDestinationClassLabel } from "@/lib/public-site-content";
import { publicDestinationName } from "@/lib/public-destination-names";

/**
 * Public commitments a visitor may reasonably expect of a BEYU destination.
 *
 * Deliberately free of security-architecture vocabulary: the mechanism by which
 * access is decided is confidential, and publishing it adds no assurance a
 * visitor can verify while telling an attacker where to look.
 */
const PUBLIC_DESTINATION_FACTS = [
  "CARE-LED SERVICE",
  "PROFESSIONAL STANDARDS",
  "ACCOUNTABLE OPERATION",
  "HUMAN DECISION-MAKING",
] as const;

/**
 * Every destination published on a public sector homepage: the four approved
 * sectors and nothing else. Foundation, Family Office and the AI surface are
 * withheld from anonymous presentation by `@/lib/public-site-content`.
 */
const PUBLIC_DESTINATIONS = SECTOR_OPERATING_SYSTEMS.filter((entry) =>
  PUBLIC_SECTORS.some((sector) => sector.code === entry.code),
);

export type DestinationHomepageProps = {
  /** The destination the request's hostname selected (presentation only). */
  destination: CanonicalDestination;
  /** Public entry URL of any canonical destination, composed server-side. */
  entryHref: (destination: CanonicalHostedDestination) => string;
  /** Public URL of the BEYU central homepage (the configured apex). */
  apexHref: string;
};

/**
 * The public homepage of one canonical destination.
 *
 * Mobile-first and keyboard-navigable: a native `details` disclosure carries the
 * navigation below 900px, every control is at least 44px tall, headings are
 * hierarchical (`h1` → `h2` → `h3`), and the accent is used for emphasis only —
 * never as the sole carrier of meaning.
 */
export function DestinationHomepage({ destination, entryHref, apexHref }: DestinationHomepageProps) {
  const d = destination.context;
  /*
    PUBLIC COPY. `d.name` is the catalogue name ("Health OS"); every string below is
    an anonymous visitor's — including two aria-labels, which a screen reader speaks
    out loud. The public name is used throughout, and the page's own visible copy is
    drawn from the approved sector catalogue.
  */
  const publicName = publicDestinationName(d.code);
  const content = publicHomepageFor(d.code);
  const classLabel = publicDestinationClassLabel(d.code);
  const currentCode = d.code as PublicEcosystemCode;
  const navigation = buildPublicSectorNavigation(entryHref, apexHref);

  // A destination with no public content falls back to its catalogue facts only.
  // This cannot happen for the seven canonical destinations (the registry is
  // total over them and a test asserts it), and the fallback states no more than
  // the catalogue already says.
  const sections = content?.sections ?? [];
  const navSections = sections.slice(0, 3);

  return (
    <div className="beyu-home-shell beyu-dest-shell" style={{ "--dest-accent": d.accent } as CSSProperties}>
      <a className="beyu-skip-link" href="#dest-main">
        Skip to main content
      </a>

      <PublicUtilityBar />

      <header className="beyu-topbar">
        <div className="beyu-home-inner beyu-topbar-inner">
          <a className="beyu-brand" href={apexHref} aria-label="BEYU — central institutional homepage">
            <div className="beyu-brand-mark">
              <BeyuOsLogo size={36} ariaLabel="BEYU" />
            </div>
            <div className="beyu-brand-text">
              <div className="beyu-brand-name">BEYU</div>
              <div className="beyu-brand-tag">Bridging Care. Building Trust.</div>
            </div>
          </a>

          <nav className="beyu-main-nav" aria-label={`${publicName} public navigation`}>
            <a href="#about">About</a>
            {navSections.map((section) => (
              <a key={section.id} href={`#${section.id}`}>
                {section.title}
              </a>
            ))}
            <a href="#access">Access</a>
            <a href="#directory">Directory</a>
            <Link href="/news">News &amp; Events</Link>
          </nav>

          <details className="beyu-mobile-nav">
            <summary aria-label={`Open ${publicName} navigation`}>
              Menu <span aria-hidden="true">☰</span>
            </summary>
            <nav aria-label={`${publicName} mobile navigation`}>
              <a href="#about">About {publicName}</a>
              {sections.map((section) => (
                <a key={section.id} href={`#${section.id}`}>
                  {section.title}
                </a>
              ))}
              <a href="#access">Access</a>
              <a href="#directory">Directory</a>
              <Link href="/news">News &amp; Events</Link>
              <span className="beyu-mobile-group-label">Our Sectors</span>
              {navigation.map((item) => (
                <a
                  key={item.code}
                  href={item.href}
                  aria-current={item.code === currentCode ? "page" : undefined}
                >
                  {item.label}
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
          </div>
        </div>

        <PublicEcosystemBar currentCode={currentCode} navigation={navigation} />
      </header>

      <main id="dest-main">
        <section className="beyu-dest-hero" aria-labelledby="dest-title">
          <div className="beyu-home-inner beyu-dest-hero-inner">
            <div className="beyu-dest-hero-copy">
              <p className="beyu-dest-eyebrow">
                {classLabel} · {publicName}
              </p>
              <h1 id="dest-title">
                {publicName}
                <span>{content?.promise ?? ""}</span>
              </h1>
              <p className="beyu-dest-lede">{content?.mission ?? ""}</p>
              <div className="beyu-dest-hero-actions">
                <a href="#about" className="beyu-primary-btn">
                  Explore {publicName} <span aria-hidden="true">→</span>
                </a>
                <a href="/sign-in" className="beyu-secondary-btn">
                  Sign In <span aria-hidden="true">→</span>
                </a>
                <a href={apexHref} className="beyu-secondary-btn">
                  Return to BEYU <span aria-hidden="true">→</span>
                </a>
              </div>
            </div>

            <div className="beyu-dest-emblem" aria-hidden="true">
              <div className="beyu-dest-emblem-ring">
                <span className="beyu-dest-emblem-icon">
                  <Icon name={d.icon} className="h-10 w-10" />
                </span>
                <span className="beyu-dest-emblem-code">{publicName}</span>
                <span className="beyu-dest-emblem-status">{d.status}</span>
              </div>
            </div>
          </div>
        </section>

        <section className="beyu-dest-about" id="about" aria-labelledby="about-title">
          <div className="beyu-home-inner beyu-dest-about-grid">
            <div className="beyu-dest-about-copy">
              <h2 id="about-title">About {publicName}</h2>
              <span className="beyu-bar" />
              <p className="beyu-dest-headline">{publicName}</p>
              <p>{content?.promise ?? ""}</p>
            </div>
            {/*
              PUBLIC BY APPROVAL: the internal catalogue's `highlights` describe
              the platform architecture, not the sector. The public page states
              the sector's own sections instead.
            */}
            <ul className="beyu-dest-about-highlights">
              {(content?.sections ?? []).map((section) => (
                <li key={section.id}>{section.title}</li>
              ))}
            </ul>
          </div>
        </section>

        <div className="beyu-dest-sections">
          {sections.map((section, index) => (
            <section key={section.id} id={section.id} className="beyu-dest-section" aria-labelledby={`${section.id}-title`}>
              <div className="beyu-home-inner">
                <div className="beyu-dest-section-head">
                  <span className="beyu-dest-section-index">{String(index + 1).padStart(2, "0")}</span>
                  <div>
                    <h2 id={`${section.id}-title`}>{section.title}</h2>
                    <p>{section.intro}</p>
                  </div>
                </div>
                <ul className="beyu-dest-area-grid">
                  {section.areas.map((area) => (
                    <li key={area.title} className="beyu-dest-area">
                      <h3>{area.title}</h3>
                      <p>{area.detail}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          ))}
        </div>

        <section className="beyu-dest-access" id="access" aria-labelledby="access-title">
          <div className="beyu-home-inner beyu-dest-access-grid">
            <div className="beyu-dest-access-copy">
              <p className="beyu-dest-eyebrow">INSTITUTIONAL ACCESS</p>
              <h2 id="access-title">Access to {publicName} is by authorised sign-in only.</h2>
              <p>
                This page is public information. It does not grant access, and reaching this address never does.
                Colleagues and partners sign in with their BEYU identity; every request is authorised before
                anything opens.
              </p>
              <div className="beyu-dest-hero-actions">
                <a href="/sign-in" className="beyu-primary-btn">
                  Sign In <span aria-hidden="true">→</span>
                </a>
                <a href={apexHref} className="beyu-secondary-btn">
                  BEYU central homepage <span aria-hidden="true">→</span>
                </a>
              </div>
              <ul className="beyu-dest-facts" aria-label="Institutional commitments">
                {PUBLIC_DESTINATION_FACTS.map((fact) => (
                  <li key={fact}>{fact}</li>
                ))}
              </ul>
            </div>

            <aside className="beyu-dest-notices" aria-labelledby="notices-title">
              <h3 id="notices-title">Honest limits</h3>
              <ul>
                {(content?.notices ?? []).map((notice) => (
                  <li key={notice}>{notice}</li>
                ))}
              </ul>
              <dl className="beyu-dest-status">
                <div>
                  <dt>Destination status</dt>
                  <dd>
                    {publicName} · {d.status}
                  </dd>
                </div>
                <div>
                  <dt>Your access</dt>
                  <dd>Decided after sign-in</dd>
                </div>
              </dl>
            </aside>
          </div>
        </section>

        <section className="beyu-dest-directory" id="directory" aria-labelledby="directory-title">
          <div className="beyu-home-inner">
            <h2 id="directory-title">Institutional directory</h2>
            <p className="beyu-dest-directory-intro">
              One institution, four sector homepages. Each opens its own public introduction and its own
              authorised sign-in entry point.
            </p>
            <ul className="beyu-dest-directory-grid">
              <li>
                <a href={apexHref} className="beyu-dest-directory-card">
                  <span className="beyu-dest-directory-code">
                    {publicDestinationClassLabel(BEYU_CONTROL_PLANE.code)}
                  </span>
                  <strong>BEYU</strong>
                  <small>Central institutional homepage</small>
                </a>
              </li>
              {PUBLIC_DESTINATIONS.map((entry) => {
                const current = entry.code === d.code;
                return (
                  <li key={entry.code}>
                    <a
                      href={entryHref(entry)}
                      className="beyu-dest-directory-card"
                      aria-current={current ? "page" : undefined}
                    >
                      <span className="beyu-dest-directory-code">
                        {publicDestinationClassLabel(entry.code)}
                      </span>
                      <strong>{publicDestinationName(entry.code)}</strong>
                      <small>{publicHomepageFor(entry.code)?.promise ?? publicDestinationClassLabel(entry.code)}</small>
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      </main>

      <PublicInstitutionalFooter currentCode={currentCode} navigation={navigation} footerId="contact" />
    </div>
  );
}
