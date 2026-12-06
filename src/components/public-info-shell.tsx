import type { ReactNode } from "react";
import Link from "next/link";
import { BeyuOsLogo } from "@/components/beyu-os-logo";
import { SignInLockIcon } from "@/components/homepage-artwork";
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
  children: ReactNode;
};

/**
 * Shared public institutional page shell for approved documentation. It uses
 * the same host-aware eight-destination navigation as every public homepage;
 * navigation targets come from the canonical host contract and never from an
 * independently maintained hostname list.
 */
export async function PublicInfoShell({ eyebrow, title, subtitle, children }: Props) {
  const host = await canonicalHostForRequest();
  const selected = destinationForResolution(host);
  const currentCode = (selected?.context.code ?? "BEYU") as PublicEcosystemCode;
  const entryHref = await entryHrefForRequest();
  const apexHref = await apexHrefForRequest();
  const ecosystemDestinations = buildEcosystemDestinations(entryHref, apexHref);

  return (
    <div className="beyu-home-shell beyu-public-page">
      <a className="beyu-skip-link" href="#public-document-main">
        Skip to main content
      </a>

      <PublicUtilityBar />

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

          <nav className="beyu-main-nav" aria-label="Public navigation">
            <a href={apexHref}>Home</a>
            <a href={`${apexHref}#about`}>About BEYU</a>
            <a href={`${apexHref}#sector-os`}>Our Ecosystem</a>
            <Link href="/news">News &amp; Events</Link>
            <Link href="/security">Security</Link>
          </nav>

          <details className="beyu-mobile-nav">
            <summary aria-label="Open public navigation">
              Menu <span aria-hidden="true">☰</span>
            </summary>
            <nav aria-label="Public mobile navigation">
              <a href={apexHref}>Home</a>
              <a href={`${apexHref}#about`}>About BEYU</a>
              <a href={`${apexHref}#sector-os`}>Our Ecosystem</a>
              <Link href="/news">News &amp; Events</Link>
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
        overviewTitle="Public Information"
        overviewLinks={[
          { href: apexHref, label: "BEYU Central Homepage" },
          { href: "/news", label: "News & Events" },
          { href: "/privacy", label: "Privacy Policy" },
          { href: "/security", label: "Security & Disclosure" },
        ]}
      />
    </div>
  );
}
