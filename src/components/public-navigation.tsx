/**
 * PUBLIC SITE CHROME — utility bar, sector switcher and institutional footer.
 *
 * ONE chrome for every approved public surface (the central homepage, each
 * approved sector destination and every public information page), so the public
 * website cannot drift into three different navigations.
 *
 * CONFIDENTIALITY BY CONSTRUCTION
 *   This module is a server component module. It renders ONLY what
 *   `@/lib/public-site-content` approves: the institution, the four approved
 *   sectors, public information links and the governed sign-in entry point.
 *   There is no destination registry walk, no capability grid and no internal
 *   platform vocabulary here — so "hidden" destinations cannot leak into the
 *   markup, the React payload, the sitemap or a screen-reader user's outline.
 */
import Link from "next/link";
import { BeyuOsLogo } from "@/components/beyu-os-logo";
import { FooterWaveAccent } from "@/components/homepage-artwork";
import { OFFICIAL_BEYU_CONTACT } from "@/components/public-contact";
import { PUBLIC_INSTITUTION, PUBLIC_SECTORS } from "@/lib/public-site-content";
import type { CanonicalHostedDestination } from "@/lib/operating-system-catalog";

/**
 * Canonical destination codes this chrome can attribute a page to. The type is
 * wide because destination hosts resolve their own context; rendering is
 * limited to approved sectors (see `buildPublicSectorNavigation`).
 */
export type PublicEcosystemCode =
  | "BEYU"
  | "FINANCE"
  | "HEALTH"
  | "AGRICULTURE"
  | "UJENZI"
  | "FOUNDATION"
  | "FAMILY_OFFICE"
  | "NOELIA_AI";

/** One approved entry in the public sector navigation. */
export type PublicNavigationItem = {
  code: PublicEcosystemCode;
  label: string;
  /** Public category line — never an internal operating-system label. */
  categoryLabel: string;
  href: string;
};

/**
 * The approved public sector navigation: the institution first, then exactly the
 * four approved sectors, in the owner's approved order. Every href is composed
 * by the caller's canonical-host contract (`entryHref` / `apexHref`), so no
 * hostname is hard-coded here.
 */
export function buildPublicSectorNavigation(
  entryHref: (destination: CanonicalHostedDestination) => string,
  apexHref: string,
): PublicNavigationItem[] {
  return [
    {
      code: "BEYU",
      label: "BEYU",
      categoryLabel: "The institution",
      href: apexHref,
    },
    ...PUBLIC_SECTORS.map((sector) => ({
      code: sector.code as PublicEcosystemCode,
      label: sector.name,
      categoryLabel: sector.category,
      href: entryHref(sector.destination),
    })),
  ];
}

/**
 * Utility bar: the official contact channel and the announced language status.
 * Nothing here is an institutional disclosure.
 */
export function PublicUtilityBar({ showSearch = false }: { showSearch?: boolean }) {
  return (
    <div className="beyu-utility-bar">
      <div className="beyu-home-inner beyu-utility-inner">
        <div className="beyu-utility-contact">
          {/*
            `phoneDisplay` is the unspaced dialling string; the utility bar shows
            the readable form. "+255615766716" in 12px chrome reads as machine
            output, and the footer and the contact page already use this one.
          */}
          <a href={OFFICIAL_BEYU_CONTACT.phoneHref}>{OFFICIAL_BEYU_CONTACT.phoneSpaced}</a>
          <span className="beyu-utility-sep" aria-hidden="true">|</span>
          <a href={OFFICIAL_BEYU_CONTACT.emailHref}>{OFFICIAL_BEYU_CONTACT.email}</a>
          {/*
            The country and the second announced language are dropped on narrow
            phones (see the utility-bar media queries in globals.css). They are
            context, not the contact channel, and leaving them in forced the row
            past the viewport where the shell's `overflow-x: clip` silently cut
            "Tanzania" in half instead of wrapping it.
          */}
          <span className="beyu-utility-sep beyu-utility-sep-country" aria-hidden="true">|</span>
          <span className="beyu-utility-country">{OFFICIAL_BEYU_CONTACT.country}</span>
        </div>

        <div className="beyu-utility-right">
          <span className="beyu-utility-lang" aria-label="Language availability">
            <strong>English</strong>
            <span className="beyu-utility-sep beyu-utility-sep-lang" aria-hidden="true">|</span>
            <span className="beyu-utility-lang-alt" title="Kiswahili localisation is planned for a future release">
              Kiswahili
            </span>
          </span>
          {showSearch && (
            <form
              action="/news"
              method="get"
              className="beyu-utility-search"
              role="search"
              aria-label="Search published BEYU announcements"
            >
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
 * The approved sector switcher.
 *
 * Keeps its original name (`PublicEcosystemBar`) because it is still the one
 * shared public bar and the public shell must compose it rather than hand-roll
 * one. What changed in X10 is its contents: the previous eight-destination bar
 * is now the institution plus the four approved sectors, and the active page is
 * marked with `aria-current="page"` for assistive technology as well as visually.
 */
export function PublicEcosystemBar({
  currentCode,
  navigation,
}: {
  currentCode: PublicEcosystemCode;
  navigation: readonly PublicNavigationItem[];
}) {
  return (
    <nav className="beyu-ecosystem-bar beyu-x10-sectorbar" aria-label="BEYU sectors">
      <div className="beyu-home-inner beyu-ecosystem-inner">
        <ul className="beyu-ecosystem-list">
          {navigation.map((item) => {
            const isCurrent = item.code === currentCode;
            return (
              <li key={item.code}>
                <a
                  href={item.href}
                  aria-current={isCurrent ? "page" : undefined}
                  className={isCurrent ? "beyu-ecosystem-link beyu-eco-active" : "beyu-ecosystem-link"}
                >
                  {item.label}
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}

/**
 * The institutional public footer.
 *
 * Four approved columns and one legal column. It states the institution, the
 * four sectors, the approved public information pages and the contact channel —
 * and nothing about ownership, governance bodies, the independent Foundation,
 * private stewardship or the platform's internal architecture.
 */
export function PublicInstitutionalFooter({
  currentCode,
  navigation,
  footerId,
}: {
  currentCode: PublicEcosystemCode;
  navigation: readonly PublicNavigationItem[];
  footerId?: string;
}) {
  const year = new Date().getFullYear();
  const sectorLinks = navigation.filter((item) => item.code !== "BEYU");

  return (
    <footer className="beyu-footer beyu-x10-footer" id={footerId}>
      <div className="beyu-home-inner beyu-footer-grid">
        <div className="beyu-footer-brand-col">
          <div className="beyu-footer-brand">
            <div className="beyu-brand-mark small">
              <BeyuOsLogo size={32} ariaLabel="BEYU" />
            </div>
            <div className="beyu-brand-text">
              <div className="beyu-brand-name">BEYU</div>
              <div className="beyu-brand-tag">{PUBLIC_INSTITUTION.motto}</div>
            </div>
          </div>
          <p className="beyu-footer-mission">
            An African institution serving healthcare, finance, agriculture and infrastructure — with care,
            integrity and accountability.
          </p>
          <div className="beyu-footer-contact">
            <p className="beyu-footer-contact-label">INSTITUTIONAL CONTACT</p>
            <div className="beyu-footer-contact-list">
              <a href={OFFICIAL_BEYU_CONTACT.phoneHref}>{OFFICIAL_BEYU_CONTACT.phoneSpaced}</a>
              <a href={OFFICIAL_BEYU_CONTACT.emailHref}>{OFFICIAL_BEYU_CONTACT.email}</a>
              <span>{OFFICIAL_BEYU_CONTACT.cityCountry}</span>
            </div>
          </div>
        </div>

        <div className="beyu-footer-col">
          <h2 id="beyu-footer-sectors">Our Sectors</h2>
          <nav aria-labelledby="beyu-footer-sectors">
            <ul>
              {sectorLinks.map((item) => (
                <li key={item.code}>
                  <a href={item.href} aria-current={item.code === currentCode ? "page" : undefined}>
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <div className="beyu-footer-col">
          <h2 id="beyu-footer-institution">The Institution</h2>
          <nav aria-labelledby="beyu-footer-institution">
            <ul>
              <li><Link href="/about">About BEYU</Link></li>
              <li><Link href="/our-story">Our Story</Link></li>
              <li><Link href="/news">News &amp; Announcements</Link></li>
              <li><Link href="/contact">Contact BEYU</Link></li>
            </ul>
          </nav>
        </div>

        <div className="beyu-footer-col">
          <h2 id="beyu-footer-legal">Legal &amp; Trust</h2>
          <nav aria-labelledby="beyu-footer-legal">
            <ul>
              <li><Link href="/privacy">Privacy Policy</Link></li>
              <li><Link href="/terms">Terms of Use</Link></li>
              <li><Link href="/security">Security &amp; Disclosure</Link></li>
            </ul>
          </nav>
        </div>
      </div>

      <div className="beyu-home-inner beyu-footer-bottom">
        <p>© {year} BEYU. All rights reserved.</p>
        <p className="beyu-footer-motto">{PUBLIC_INSTITUTION.motto}</p>
        <p className="beyu-footer-signin">
          <a href="/sign-in">Sign in to BEYU</a>
        </p>
      </div>

      <FooterWaveAccent />
    </footer>
  );
}
