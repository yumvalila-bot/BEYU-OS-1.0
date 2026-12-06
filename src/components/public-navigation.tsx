import type { ReactNode } from "react";
import Link from "next/link";
import { BeyuOsLogo } from "@/components/beyu-os-logo";
import { FooterWaveAccent } from "@/components/homepage-artwork";
import { OFFICIAL_BEYU_CONTACT } from "@/components/public-contact";
import {
  BEYU_CONTROL_PLANE,
  CANONICAL_SURFACES,
  DESTINATION_TYPE_LABEL,
  FOUNDATION_ORGANIZATION,
  SECTOR_OPERATING_SYSTEMS,
  type CanonicalHostedDestination,
} from "@/lib/operating-system-catalog";

export type PublicEcosystemCode =
  | "BEYU"
  | "FINANCE"
  | "HEALTH"
  | "AGRICULTURE"
  | "UJENZI"
  | "FOUNDATION"
  | "FAMILY_OFFICE"
  | "NOELIA_AI";

export type PublicEcosystemItem = {
  code: PublicEcosystemCode;
  label: string;
  shortLabel: string;
  categoryLabel: string;
  href: string;
};

/**
 * Single canonical 8-destination public navigation order shared across all
 * eight public homepages (`www.beyu.co.tz` + the 7 canonical destination hosts).
 * Every destination href is computed by the caller via the one canonical-host
 * contract (`entryHref` / `apexHref`), never hardcoded here.
 */
export function buildEcosystemDestinations(
  entryHref: (destination: CanonicalHostedDestination) => string,
  apexHref: string,
): PublicEcosystemItem[] {
  const ordered = [
    ...SECTOR_OPERATING_SYSTEMS,
    FOUNDATION_ORGANIZATION,
    ...CANONICAL_SURFACES,
  ] as const;

  return [
    {
      code: "BEYU",
      label: "BEYU",
      shortLabel: "BEYU Central",
      categoryLabel: DESTINATION_TYPE_LABEL[BEYU_CONTROL_PLANE.destinationType],
      href: apexHref,
    },
    ...ordered.map((entry) => ({
      code: entry.code as PublicEcosystemCode,
      label: entry.name,
      shortLabel: entry.name,
      categoryLabel: DESTINATION_TYPE_LABEL[entry.destinationType],
      href: entryHref(entry),
    })),
  ];
}

export function PublicUtilityBar({ showSearch = false }: { showSearch?: boolean }) {
  return (
    <div className="beyu-utility-bar">
      <div className="beyu-home-inner beyu-utility-inner">
        <div className="beyu-utility-contact">
          <a href={OFFICIAL_BEYU_CONTACT.phoneHref}>{OFFICIAL_BEYU_CONTACT.phoneDisplay}</a>
          <span className="beyu-utility-sep" aria-hidden="true">|</span>
          <a href={OFFICIAL_BEYU_CONTACT.emailHref}>{OFFICIAL_BEYU_CONTACT.email}</a>
          <span className="beyu-utility-sep" aria-hidden="true">|</span>
          <span>{OFFICIAL_BEYU_CONTACT.country}</span>
        </div>

        <div className="beyu-utility-right">
          <Link href="/news" className="beyu-utility-news-link">
            News &amp; Events
          </Link>
          <span className="beyu-utility-sep" aria-hidden="true">|</span>
          <span className="beyu-utility-lang" aria-label="Language availability">
            <strong>English</strong>
            <span className="beyu-utility-sep" aria-hidden="true">|</span>
            <span title="Swahili localization is planned for a future release">Kiswahili</span>
          </span>
          {showSearch && (
            <form action="/news" method="get" className="beyu-utility-search" role="search" aria-label="Search published BEYU announcements">
              <label htmlFor="beyu-header-search" className="sr-only">
                Search published BEYU announcements
              </label>
              <input
                id="beyu-header-search"
                type="search"
                name="q"
                maxLength={100}
                placeholder="Search BEYU..."
                className="beyu-utility-search-input"
              />
              <button type="submit" className="beyu-utility-search-btn" aria-label="Submit search">
                <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <circle cx="9" cy="9" r="6" />
                  <path d="M13.5 13.5 L18 18" strokeLinecap="round" />
                </svg>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Universal 8-destination switcher bar displayed on every public homepage so
 * visitors can move seamlessly across BEYU Central and all 7 destinations with
 * a clear active-page indicator (`aria-current="page"`).
 */
export function PublicEcosystemBar({
  currentCode,
  entryHref,
  apexHref,
}: {
  currentCode: PublicEcosystemCode;
  entryHref: (destination: CanonicalHostedDestination) => string;
  apexHref: string;
}) {
  const destinations = buildEcosystemDestinations(entryHref, apexHref);

  return (
    <nav className="beyu-ecosystem-bar" aria-label="BEYU ecosystem destinations">
      <div className="beyu-home-inner beyu-ecosystem-inner">
        <span className="beyu-ecosystem-kicker">BEYU Ecosystem</span>
        <ul className="beyu-ecosystem-list">
          {destinations.map((item) => {
            const isCurrent = item.code === currentCode;
            return (
              <li key={item.code}>
                <a
                  href={item.href}
                  aria-current={isCurrent ? "page" : undefined}
                  className={isCurrent ? "beyu-ecosystem-link beyu-eco-active" : "beyu-ecosystem-link"}
                >
                  {item.shortLabel}
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}

export function PublicInstitutionalFooter({
  currentCode,
  entryHref,
  apexHref,
  overviewTitle,
  overviewLinks,
  legalLinks,
  legalContent,
  footerId,
}: {
  currentCode: PublicEcosystemCode;
  entryHref: (destination: CanonicalHostedDestination) => string;
  apexHref: string;
  overviewTitle: string;
  overviewLinks: ReadonlyArray<{ href: string; label: string }>;
  legalLinks?: ReadonlyArray<{ href: string; label: string }>;
  legalContent?: ReactNode;
  footerId?: string;
}) {
  const destinations = buildEcosystemDestinations(entryHref, apexHref);
  const sectorAndFoundation = destinations.filter(
    (item) =>
      item.code === "FINANCE" ||
      item.code === "HEALTH" ||
      item.code === "AGRICULTURE" ||
      item.code === "UJENZI" ||
      item.code === "FOUNDATION",
  );
  const centralAndSurfaces = destinations.filter(
    (item) =>
      item.code === "BEYU" ||
      item.code === "FAMILY_OFFICE" ||
      item.code === "NOELIA_AI",
  );

  const resolvedLegalLinks = legalLinks ?? [
    { href: "/privacy", label: "Privacy Policy" },
    { href: "/terms", label: "Terms of Use" },
    { href: "/security", label: "Security & Disclosure" },
    { href: "/contact", label: "Institutional Contact" },
    { href: "/news", label: "News & Events" },
  ];

  return (
    <footer className="beyu-footer" id={footerId}>
      <div className="beyu-home-inner beyu-footer-grid">
        <div className="beyu-footer-brand-col">
          <div className="beyu-footer-brand">
            <div className="beyu-brand-mark small">
              <BeyuOsLogo size={32} ariaLabel="BEYU" />
            </div>
            <div className="beyu-brand-text">
              <div className="beyu-brand-name">BEYU</div>
              <div className="beyu-brand-tag">Bridging Care. Building Trust.</div>
            </div>
          </div>
          <p className="beyu-footer-mission">
            Constitutional Enterprise Operating Ecosystem uniting healthcare, finance, agriculture, infrastructure,
            and institutional stewardship.
          </p>
          <div className="beyu-footer-contact-list">
            <a href={OFFICIAL_BEYU_CONTACT.phoneHref}>{OFFICIAL_BEYU_CONTACT.phoneSpaced}</a>
            <a href={OFFICIAL_BEYU_CONTACT.emailHref}>{OFFICIAL_BEYU_CONTACT.email}</a>
            <span>{OFFICIAL_BEYU_CONTACT.cityCountry}</span>
            <a href={OFFICIAL_BEYU_CONTACT.whatsappHref} rel="noopener noreferrer">WhatsApp BEYU ›</a>
          </div>
        </div>

        <div className="beyu-footer-col">
          <h3>{overviewTitle}</h3>
          <ul>
            {overviewLinks.map((link) => (
              <li key={`${link.href}:${link.label}`}>
                <a href={link.href}>{link.label}</a>
              </li>
            ))}
          </ul>
        </div>

        <div className="beyu-footer-col">
          <h3>Our Ecosystem</h3>
          <ul>
            {sectorAndFoundation.map((item) => (
              <li key={item.code}>
                <a href={item.href} aria-current={item.code === currentCode ? "page" : undefined}>
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div className="beyu-footer-col">
          <h3>Institution &amp; Access</h3>
          <ul>
            {centralAndSurfaces.map((item) => (
              <li key={item.code}>
                <a href={item.href} aria-current={item.code === currentCode ? "page" : undefined}>
                  {item.shortLabel}
                </a>
              </li>
            ))}
            <li><Link href="/news">News &amp; Events</Link></li>
            <li><a href="/sign-in">Governed Sign In</a></li>
          </ul>
        </div>

        <div className="beyu-footer-col">
          <h3>Legal &amp; Trust</h3>
          <ul>
            {legalContent ?? resolvedLegalLinks.map((link) => (
              <li key={link.href}>
                {link.href.startsWith("/") ? (
                  <Link href={link.href}>{link.label}</Link>
                ) : (
                  <a href={link.href}>{link.label}</a>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="beyu-home-inner beyu-footer-bottom">
        <p>© {new Date().getFullYear()} BEYU. All Rights Reserved.</p>
        <p>Bridging Care. Building Trust.</p>
      </div>

      <FooterWaveAccent />
    </footer>
  );
}
