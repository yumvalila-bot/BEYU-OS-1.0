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
      "The institutional philosophy behind BEYU: bridging care and building trust through constitutional digital infrastructure rooted in Tanzania.",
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
              Across healthcare delivery, financial stewardship, food systems, and physical infrastructure, outcomes
              succeed or fail on institutional trust. Care without operational discipline struggles to scale;
              technology without constitutional governance erodes accountability. BEYU was conceived to unite both
              commitments inside a single institutional design.
            </p>
          </section>

          <section>
            <h2>2. Rooted in Africa, Engineered to Global Standards</h2>
            <p>
              Anchored in Dar es Salaam, Tanzania, BEYU approaches enterprise software and institutional design from
              first principles: sovereign data boundaries, multi-company clarity, resilience under real-world
              operating conditions, and strict separation between commercial execution, family stewardship, and
              nonprofit public benefit.
            </p>
          </section>

          <section>
            <h2>3. Architecture Over Ad-Hoc Fragmentation</h2>
            <p>
              Instead of assembling disconnected point tools as each sector evolves, BEYU established a unified
              constitutional kernel first — defining how identities authenticate, how governance bodies charter and
              record resolutions, how ledgers preserve immutable financial history, and how advisory intelligence
              operates under human authority.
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
              description="Written charters, recorded resolutions, and structured succession ensure institutional continuity across generations."
              href="/governance"
              ctaLabel="View Governance Model"
            />
            <InstitutionalCard
              eyebrow="Conviction 02"
              accent="green"
              title="Every Consequential Act Leaves Evidence"
              description="Hash-chained audit trails and maker-checker approvals mean financial, clinical, and operational records remain attributable."
              href="/security"
              ctaLabel="Security & Assurance"
            />
            <InstitutionalCard
              eyebrow="Conviction 03"
              accent="navy"
              title="Intelligence Serves Human Duty"
              description="NOELIA assists, synthesizes, and drafts within the user's permission boundary — never replacing human judgment."
              href="/noelia"
              ctaLabel="Explore NOELIA"
            />
          </div>
        </section>

        <GovernanceCallout
          eyebrow="VERIFIED PUBLIC RECORD"
          title="Commitment to Factual Public Communication"
          items={[
            "BEYU publishes only verified institutional milestones and communiqués approved through Segregation of Duties in the News & Events archive.",
            "BEYU never fabricates historical dates, external accreditations, or unverified impact claims on public surfaces.",
          ]}
        />
      </div>
    </PublicInfoShell>
  );
}
