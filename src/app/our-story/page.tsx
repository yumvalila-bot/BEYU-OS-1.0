import type { Metadata } from "next";
import Link from "next/link";
import { PublicInfoShell } from "@/components/public-info-shell";
import {
  GovernanceCallout,
  InstitutionalCard,
  SectionHeader,
} from "@/components/public-design-system";
import { canonicalHostForRequest } from "@/lib/canonical-host";
import { canonicalHostOptionsFromEnvironment } from "@/lib/canonical-hosts";
import { publicMetadataForResolution } from "@/lib/seo/metadata";

export async function generateMetadata(): Promise<Metadata> {
  return publicMetadataForResolution(await canonicalHostForRequest(), canonicalHostOptionsFromEnvironment(), {
    pathname: "/our-story",
    title: "Our Story",
    description:
      "The institutional philosophy behind BEYU: why care and trust belong together, and how a Tanzanian institution sets out to earn both.",
  });
}

export default function OurStoryPage() {
  return (
    <PublicInfoShell
      activeRoute="our-story"
      eyebrow="Institutional Heritage & Philosophy"
      title="Our Story"
      subtitle="Rooted in Tanzania and guided by one enduring conviction: enduring care for communities requires institutions engineered for generational trust."
      breadcrumbs={[
        { label: "About BEYU", href: "/about" },
        { label: "Our Story" },
      ]}
    >
      <div className="beyu-page-stack">
        <div className="beyu-doc-card">
          <section>
            <h2>1. Why &ldquo;Bridging Care. Building Trust.&rdquo;</h2>
            <p>
              Across healthcare, financial services, food systems and physical infrastructure, outcomes succeed or
              fail on institutional trust. Care without operational discipline struggles to scale; technology
              without accountability erodes it. BEYU was founded to hold both commitments at once.
            </p>
          </section>

          <section>
            <h2>2. Rooted in Africa, Engineered to Global Standards</h2>
            <p>
              BEYU is headquartered in Dar es Salaam, Tanzania. We work from first principles: local accountability,
              resilience under real operating conditions, and a clear separation between commercial work and
              public benefit. Being African is not a market segment for us — it is where the obligations are.
            </p>
          </section>

          <section>
            <h2>3. Architecture Over Ad-Hoc Fragmentation</h2>
            <p>
              BEYU was designed as one institution before it was built as four businesses. That decision means the
              same standard of care, the same discipline over records and the same respect for human judgement apply
              whether the work is clinical, financial, agricultural or on a construction site.
            </p>
          </section>
        </div>

        <section aria-labelledby="story-principles-heading">
          <SectionHeader
            id="story-principles-heading"
            eyebrow="DESIGN CONVICTIONS"
            title="How Philosophy Becomes Operating Reality"
          />
          <div className="beyu-ds-grid-3">
            <InstitutionalCard
              eyebrow="Conviction 01"
              title="Institutions Outlive Individuals"
              description="Written commitments, recorded decisions and planned succession keep an institution steady when the people in it change."
              href="/security"
              ctaLabel="Security & Assurance"
            />
            <InstitutionalCard
              eyebrow="Conviction 02"
              accent="green"
              title="Every Consequential Act Leaves Evidence"
              description="Preparation is separated from approval, and material actions leave an append-only record — so financial, clinical and operational decisions remain attributable."
              href="/security"
              ctaLabel="Security & Assurance"
            />
            <InstitutionalCard
              eyebrow="Conviction 03"
              accent="navy"
              title="Technology Serves Human Duty"
              description="Where BEYU adopts technology, it assists people inside the limits of their role — it never replaces human judgement on a consequential decision."
              href="/security"
              ctaLabel="Security & Assurance"
            />
          </div>
        </section>

        <GovernanceCallout
          eyebrow="VERIFIED PUBLIC RECORD"
          title="Commitment to Factual Public Communication"
          items={[
            "BEYU publishes only verified institutional milestones and communiqués that have passed an independent approval step.",
            "BEYU never fabricates historical dates, external accreditations, or unverified impact claims on public surfaces.",
          ]}
        />
      </div>
    </PublicInfoShell>
  );
}
