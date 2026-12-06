import type { ReactNode } from "react";
import Link from "next/link";
import { BeyuOsLogo } from "@/components/beyu-os-logo";
import { SignInLockIcon } from "@/components/homepage-artwork";
import { BreadcrumbTrail } from "@/components/public-design-system";
import {
  PublicDesktopPrimaryNav,
  type ActivePublicRoute,
} from "@/components/public-nav-menu";
import {
  buildEcosystemDestinations,
  PublicEcosystemBar,
  PublicInstitutionalFooter,
  PublicUtilityBar,
  type PublicEcosystemCode,
} from "@/components/public-navigation";
import { apexHrefForRequest, canonicalHostForRequest, entryHrefForRequest } from "@/lib/canonical-host";
import { destinationForResolution } from "@/lib/canonical-hosts";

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
  const ecosystemDestinations = buildEcosystemDestinations(entryHref, apexHref);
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

          <PublicDesktopPrimaryNav
            apexHref={apexHref}
            activeRoute={activeRoute}
            ecosystemDestinations={ecosystemDestinations}
          />

          <details className="beyu-mobile-nav">
            <summary aria-label="Open public navigation">
              Menu <span aria-hidden="true">☰</span>
            </summary>
            <nav aria-label="Public mobile navigation">
              <a href={apexHref}>Home</a>
              <a href={toCentral("/about")}>About BEYU</a>
              <a href={toCentral("/our-story")}>Our Story</a>
              <a href={toCentral("/governance")}>Governance &amp; Structure</a>
              <a href={toCentral("/ecosystem")}>Our Ecosystem</a>
              <a href={toCentral("/sectors")}>Sectors &amp; Destinations</a>
              <a href={toCentral("/innovation")}>Innovation</a>
              <a href={toCentral("/noelia")}>NOELIA &amp; HIVE</a>
              <a href={toCentral("/foundation")}>Foundation &amp; Impact</a>
              <a href={toCentral("/family-office")}>Family Office</a>
              <Link href="/news">News &amp; Events</Link>
              <a href={toCentral("/contact")}>Contact</a>
              <Link href="/privacy">Privacy Policy</Link>
              <Link href="/terms">Terms of Use</Link>
              <Link href="/security">Security</Link>
              <span className="beyu-mobile-group-label">Ecosystem Destinations</span>
              {ecosystemDestinations.map((item) => (
                <a key={item.code} href={item.href} aria-current={item.code === currentCode ? "page" : undefined}>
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
          </div>
        </div>

        <PublicEcosystemBar currentCode={currentCode} entryHref={entryHref} apexHref={apexHref} />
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

      <PublicInstitutionalFooter
        currentCode={currentCode}
        entryHref={entryHref}
        apexHref={apexHref}
        overviewTitle="Institutional Guide"
        overviewLinks={[
          { href: toCentral("/about"), label: "About BEYU" },
          { href: toCentral("/governance"), label: "Governance & Structure" },
          { href: toCentral("/ecosystem"), label: "BEYU Ecosystem" },
          { href: toCentral("/sectors"), label: "Sector Directory" },
          { href: toCentral("/innovation"), label: "Innovation & NOELIA" },
          { href: toCentral("/contact"), label: "Contact BEYU" },
        ]}
      />
    </div>
  );
}
