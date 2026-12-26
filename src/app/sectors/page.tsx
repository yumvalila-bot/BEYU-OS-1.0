import type { Metadata } from "next";
import { PublicInfoShell } from "@/components/public-info-shell";
import { SectionHeader } from "@/components/public-design-system";
import { ScrollReveal } from "@/components/public-motion";
import { canonicalHostForRequest, entryHrefForRequest } from "@/lib/canonical-host";
import { canonicalHostOptionsFromEnvironment } from "@/lib/canonical-hosts";
import { publicMetadataForResolution } from "@/lib/seo/metadata";
import { PUBLIC_SECTORS } from "@/lib/public-site-content";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return publicMetadataForResolution(await canonicalHostForRequest(), canonicalHostOptionsFromEnvironment(), {
    pathname: "/sectors",
    title: "Our Sectors",
    description:
      "BEYU serves four sectors: healthcare and care services, financial services, agriculture and agribusiness, and construction and infrastructure.",
  });
}

/**
 * The public sector directory.
 *
 * It presents exactly the four approved sectors and nothing else. The previous
 * version published an eight-destination directory that named a nonprofit
 * sister institution, a private family stewardship capability and an internal
 * AI surface — none of which is approved for public presentation. Those pages
 * are retained in the repository and gated by `@/lib/public-surface-gate`.
 *
 * The cards reuse the homepage's own `beyu-x10-*` composition, so there is one
 * sector card in the design system and the original reference imagery is used
 * in both places.
 */
export default async function SectorsDirectoryPage() {
  const entryHref = await entryHrefForRequest();

  return (
    <PublicInfoShell
      activeRoute="sectors"
      eyebrow="OUR SECTORS"
      title="Four Sectors. One Institution."
      subtitle="BEYU serves healthcare, finance, agriculture and infrastructure — each held to its own professional standards, and all held to one institutional standard of care."
      breadcrumbs={[{ label: "Our Sectors" }]}
    >
      <div className="beyu-page-stack">
        <section aria-labelledby="dir-all-heading">
          <SectionHeader
            id="dir-all-heading"
            eyebrow="THE FOUR SECTORS"
            title="Where BEYU Works"
            subtitle="Each sector has its own public introduction. Reaching a sector never grants access to anything; authorised colleagues and partners sign in separately."
          />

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
        </section>

        <section aria-labelledby="dir-contact-heading">
          <SectionHeader
            id="dir-contact-heading"
            eyebrow="WORKING WITH BEYU"
            title="Partnership &amp; Enquiries"
            subtitle="Institutional partnerships, supplier enquiries and career questions all begin with the official contact channel."
          />
          <p>
            <a className="beyu-learn-btn" href="/contact">
              Contact BEYU <span aria-hidden="true">›</span>
            </a>
          </p>
        </section>
      </div>
    </PublicInfoShell>
  );
}
