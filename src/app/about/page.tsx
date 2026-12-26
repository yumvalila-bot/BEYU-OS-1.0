import type { Metadata } from "next";
import Link from "next/link";
import { PublicInfoShell } from "@/components/public-info-shell";
import { InstitutionalCard, SectionHeader, ValuePillarCard } from "@/components/public-design-system";
import { ValueEmblemIcon } from "@/components/public-interactive-diagrams";
import { canonicalHostForRequest, entryHrefForRequest } from "@/lib/canonical-host";
import { canonicalHostOptionsFromEnvironment } from "@/lib/canonical-hosts";
import { publicMetadataForResolution } from "@/lib/seo/metadata";
import { PUBLIC_INSTITUTION, PUBLIC_SECTORS, PUBLIC_VALUES } from "@/lib/public-site-content";

export async function generateMetadata(): Promise<Metadata> {
  return publicMetadataForResolution(await canonicalHostForRequest(), canonicalHostOptionsFromEnvironment(), {
    pathname: "/about",
    title: "About BEYU",
    description:
      "BEYU is an African institution headquartered in Dar es Salaam, Tanzania, serving healthcare, finance, agriculture and infrastructure.",
  });
}

/**
 * ABOUT BEYU — public institutional profile.
 *
 * CONFIDENTIALITY NOTE: the public profile states mission, purpose, values and
 * the four sectors. It states nothing about ownership, holding structures,
 * governance bodies, private stewardship, the separately governed nonprofit
 * institution or the platform's internal architecture. Those facts remain
 * accurate, internal and unchanged — they are simply not public.
 */
export default async function AboutBeyuPage() {
  const entryHref = await entryHrefForRequest();

  return (
    <PublicInfoShell
      activeRoute="about"
      eyebrow="BEYU INSTITUTIONAL PROFILE"
      title="About BEYU"
      subtitle={PUBLIC_INSTITUTION.motto + " A Tanzanian institution serving healthcare, finance, agriculture and infrastructure with care, integrity and a long-term horizon."}
      breadcrumbs={[{ label: "About BEYU" }]}
    >
      <div className="beyu-page-stack">
        <div className="beyu-doc-card">
          <section>
            <h2>Institutional purpose</h2>
            <p>{PUBLIC_INSTITUTION.introduction.lead}</p>
            <p>{PUBLIC_INSTITUTION.introduction.body}</p>
          </section>

          <section>
            <h2>How we hold ourselves to account</h2>
            <p>
              BEYU&apos;s reputation depends on being believable. We separate the preparation of a decision from
              its approval, we keep records that cannot be quietly altered, and we publish only what we can
              substantiate. Where a figure is not supported by an approved record, we do not present it.
            </p>
            <p>
              That discipline is not a slogan: it is the reason partners in healthcare, finance, agriculture and
              infrastructure can rely on what BEYU says when it says it.
            </p>
          </section>
        </div>

        <section aria-labelledby="about-sectors-heading">
          <SectionHeader
            id="about-sectors-heading"
            eyebrow="WHERE WE WORK"
            title="Four Sectors, One Institution"
            subtitle="Each sector is led to its own professional standards. Shared commitments to care, integrity and accountability hold them together."
          />
          <div className="beyu-ds-grid-2">
            {PUBLIC_SECTORS.map((sector) => (
              <InstitutionalCard
                key={sector.code}
                eyebrow={sector.category}
                accent={sector.accent === "green" ? "green" : sector.accent === "navy" ? "navy" : "gold"}
                title={sector.name}
                description={sector.description}
                href={entryHref(sector.destination)}
                ctaLabel={`Explore ${sector.name}`}
              />
            ))}
          </div>
        </section>

        <section aria-labelledby="about-values-heading">
          <SectionHeader
            id="about-values-heading"
            eyebrow="INSTITUTIONAL VALUES"
            title="Our Five Guiding Commitments"
          />
          <div className="beyu-ds-grid-5">
            {PUBLIC_VALUES.map((value) => (
              <ValuePillarCard
                key={value.key}
                title={value.title}
                statement={value.statement}
                detail={value.detail}
                icon={<ValueEmblemIcon value={value.key} />}
              />
            ))}
          </div>
        </section>

        <div className="beyu-doc-card">
          <section>
            <h2>Continue exploring BEYU</h2>
            <p>
              Read <Link href="/our-story" className="beyu-inline-link">Our Story</Link>, browse our{" "}
              <Link href="/sectors" className="beyu-inline-link">sectors</Link>, read{" "}
              <Link href="/news" className="beyu-inline-link">published announcements</Link>, or reach the
              institutional desk through the <Link href="/contact" className="beyu-inline-link">contact page</Link>.
            </p>
          </section>
        </div>
      </div>
    </PublicInfoShell>
  );
}
