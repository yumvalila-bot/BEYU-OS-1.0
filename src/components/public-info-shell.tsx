import type { ReactNode } from "react";
import Link from "next/link";
import { BeyuOsLogo } from "@/components/beyu-os-logo";
import { SignInLockIcon } from "@/components/homepage-artwork";
import { BreadcrumbTrail } from "@/components/public-design-system";
import {
  PublicDesktopPrimaryNav,
  type ActivePublicRoute,
  type PublicNavLink,
} from "@/components/public-nav-menu";
import {
  buildPublicSectorNavigation,
  PublicInstitutionalFooter,
  PublicEcosystemBar,
  PublicUtilityBar,
  type PublicEcosystemCode,
} from "@/components/public-navigation";
import { apexHrefForRequest, canonicalHostForRequest, entryHrefForRequest } from "@/lib/canonical-host";
import { destinationForResolution } from "@/lib/canonical-hosts";
import { PUBLIC_SECTORS } from "@/lib/public-site-content";

type Props = {
  eyebrow: string;
  title: string;
  subtitle: string;
  activeRoute?: ActivePublicRoute;
  breadcrumbs?: ReadonlyArray<{ label: string; href?: string }>;
  children: ReactNode;
};

/**
 * Shared public institutional page shell for approved documentation and
 * public institutional pages. It uses the same host-aware eight-destination
 * navigation as every public homepage; navigation targets come from the
 * canonical host contract and never from an independently maintained hostname
 * list.
 */
export async function PublicInfoShell({
  eyebrow,
  title,
  subtitle,
  activeRoute = "legal",
  breadcrumbs,
  children,
}: Props) {
  const host = await canonicalHostForRequest();
  const selected = destinationForResolution(host);
  const currentCode = (selected?.context.code ?? "BEYU") as PublicEcosystemCode;
  const entryHref = await entryHrefForRequest();
  const apexHref = await apexHrefForRequest();
  const navigation = buildPublicSectorNavigation(entryHref, apexHref);
  const sectorLinks: PublicNavLink[] = PUBLIC_SECTORS.map((sector) => ({
    label: sector.name,
    description: sector.category,
    href: entryHref(sector.destination),
    routeKey: "sectors" as const,
  }));
  const normalizedApex = apexHref.endsWith("/") ? apexHref : `${apexHref}/`;
  const toCentral = (path: string) =>
    normalizedApex === "/" ? path : `${normalizedApex}${path.replace(/^\//, "")}`;

  const resolvedBreadcrumbs = breadcrumbs ?? [{ label: title }];

  return (
    <div className="beyu-home-shell beyu-public-page">
      <a className="beyu-skip-link" href="#public-document-main">
        Skip to main content
      </a>

      <PublicUtilityBar showSearch />

      <header className="beyu-topbar">
        <div className="beyu-home-inner beyu-topbar-inner">
          <a href={apexHref} className="beyu-brand" aria-label="BEYU — central institutional homepage">
            <div className="beyu-brand-mark">
              <BeyuOsLogo size={38} ariaLabel="BEYU" />
            </div>
            <span className="beyu-brand-text">
              <strong className="beyu-brand-name">BEYU</strong>
              <span className="beyu-brand-tag">Bridging Care. Building Trust.</span>
            </span>
          </a>

          <PublicDesktopPrimaryNav apexHref={apexHref} activeRoute={activeRoute} sectorLinks={sectorLinks} />

          <details className="beyu-mobile-nav">
            <summary aria-label="Open public navigation">
              Menu <span aria-hidden="true">☰</span>
            </summary>
            <nav aria-label="Public mobile navigation">
              <a href={apexHref}>Home</a>
              <a href={toCentral("/sectors")}>Our Sectors</a>
              {PUBLIC_SECTORS.map((sector) => (
                <a
                  key={sector.code}
                  href={entryHref(sector.destination)}
                  className="beyu-mobile-sub-link"
                  aria-current={sector.code === currentCode ? "page" : undefined}
                >
                  {sector.name}
                </a>
              ))}
              <a href={toCentral("/about")}>About BEYU</a>
              <a href={toCentral("/our-story")}>Our Story</a>
              <Link href="/news">News &amp; Announcements</Link>
              <a href={toCentral("/contact")}>Contact</a>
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

      <section className="beyu-subpage-hero">
        <div className="beyu-public-inner">
          <BreadcrumbTrail apexHref={apexHref} items={resolvedBreadcrumbs} />
          <p className="beyu-subpage-eyebrow">{eyebrow}</p>
          <h1 className="beyu-subpage-title">{title}</h1>
          <p className="beyu-subpage-subtitle">{subtitle}</p>
        </div>
      </section>

      <main id="public-document-main" className="beyu-subpage-main">
        <div className="beyu-public-inner">{children}</div>
      </main>

      <PublicInstitutionalFooter currentCode={currentCode} navigation={navigation} />
    </div>
  );
}
