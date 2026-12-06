import type { Metadata } from "next";
import Link from "next/link";
import { PublicInfoShell } from "@/components/public-info-shell";
import {
  GovernanceCallout,
  InstitutionalCard,
  SectionHeader,
  ValuePillarCard,
} from "@/components/public-design-system";
import { ValueEmblemIcon } from "@/components/public-interactive-diagrams";
import { canonicalHostForRequest } from "@/lib/canonical-host";
import { canonicalHostOptionsFromEnvironment } from "@/lib/canonical-hosts";
import { publicMetadataForResolution } from "@/lib/seo/metadata";

export async function generateMetadata(): Promise<Metadata> {
  return publicMetadataForResolution(await canonicalHostForRequest(), canonicalHostOptionsFromEnvironment(), {
    pathname: "/about",
    title: "About BEYU",
    description:
      "Institutional overview of BEYU: constitutional enterprise architecture, purpose, values, and multi-sector stewardship rooted in Tanzania.",
  });
}

export default function AboutBeyuPage() {
  return (
    <PublicInfoShell
      activeRoute="about"
      eyebrow="BEYU Institutional Profile"
      title="About BEYU"
      subtitle="Bridging Care. Building Trust. — A constitutional enterprise operating ecosystem built in Tanzania to unite disciplined governance, multi-sector execution, and human-accountable intelligence."
      breadcrumbs={[{ label: "About BEYU" }]}
    >
      <div className="beyu-page-stack">
        <div className="beyu-doc-card">
          <section>
            <h2>Institutional Purpose</h2>
            <p>
              BEYU is a constitutional enterprise institution headquartered in Dar es Salaam, Tanzania. Our purpose
              is to build enduring African operating capacity across essential sectors — healthcare, finance,
              agriculture, and engineering construction — alongside generational family stewardship and an
              independent nonprofit sister organization, <strong>BEYU Foundation</strong>.
            </p>
          </section>

          <section>
            <h2>Why a Constitutional Operating Ecosystem?</h2>
            <p>
              Conventional multi-entity groups often fracture into isolated spreadsheets, duplicated user directories,
              and opaque decision paths. BEYU solves this structurally: every operating unit runs on one shared
              constitutional kernel where identity, role and attribute authorization, entity scope, Row Level
              Security, and hash-chained audit provenance are enforced by default.
            </p>
          </section>
        </div>

        <section aria-labelledby="about-layers-heading">
          <SectionHeader
            id="about-layers-heading"
            eyebrow="ARCHITECTURAL SUMMARY"
            title="Three Foundational Pillars"
            subtitle="Every capability across BEYU maps cleanly to one of three governed layers."
          />
          <div className="beyu-ds-grid-3">
            <InstitutionalCard
              eyebrow="Layer 01"
              badge="Control Plane"
              title="Constitutional Control Plane"
              description="Governs institutional charters, board resolutions, Multi-Company Management (MCM), Segregation of Duties, and policy boundaries."
              href="/governance"
              ctaLabel="Governance & Structure"
            />
            <InstitutionalCard
              eyebrow="Layer 02"
              badge="Closed at Four"
              accent="green"
              title="Enterprise Operating Kernel"
              description="Powers Health OS, Finance OS, Agriculture OS, and Ujenzi OS on one GlobalUserID, canonical HCM workforce master, and forced PostgreSQL RLS."
              href="/ecosystem"
              ctaLabel="Explore Ecosystem"
            />
            <InstitutionalCard
              eyebrow="Layer 03"
              badge="NOELIA • HIVE"
              accent="navy"
              title="Governed Intelligence Layer"
              description="Provides permission-aware decision support and institutional memory through one canonical AI identity — NOELIA — under human accountability."
              href="/noelia"
              ctaLabel="Explore NOELIA"
            />
          </div>
        </section>

        <section aria-labelledby="about-values-heading">
          <SectionHeader
            id="about-values-heading"
            eyebrow="INSTITUTIONAL VALUES"
            title="Our Five Guiding Commitments"
          />
          <div className="beyu-ds-grid-5">
            <ValuePillarCard
              title="Trust"
              statement="The foundation of everything we do."
              detail="Verifiable authority, clear charters, and attributable records."
              icon={<ValueEmblemIcon value="trust" />}
            />
            <ValuePillarCard
              title="Care"
              statement="Compassion across communities."
              detail="Safeguarding patients, families, workers, and beneficiaries."
              icon={<ValueEmblemIcon value="care" />}
            />
            <ValuePillarCard
              title="Integrity"
              statement="Honesty and transparency in all actions."
              detail="Immutable ledger truth and independent maker-checker review."
              icon={<ValueEmblemIcon value="integrity" />}
            />
            <ValuePillarCard
              title="Innovation"
              statement="Technology for a healthier tomorrow."
              detail="Disciplined engineering and governed intelligence on HIVE."
              icon={<ValueEmblemIcon value="innovation" />}
            />
            <ValuePillarCard
              title="Impact"
              statement="Shaping a healthier environment."
              detail="Long-horizon stewardship rooted in Tanzania and East Africa."
              icon={<ValueEmblemIcon value="impact" />}
            />
          </div>
        </section>

        <GovernanceCallout
          title="Institutional Boundaries & Public Transparency"
          items={[
            "BEYU operates exactly four Sector Operating Systems: Health OS, Finance OS, Agriculture OS, and Ujenzi OS.",
            "BEYU Foundation is a separately governed nonprofit sister organization — not a commercial subsidiary or Sector OS.",
            "Family Office is a shared institutional capability within BEYU OS, organized across six canonical categories.",
            "Public pages present institutional architecture and verified announcements only; workspace access is always decided server-side after sign-in.",
          ]}
        />

        <div className="beyu-doc-card">
          <section>
            <h2>Continue Exploring BEYU</h2>
            <p>
              Read <Link href="/our-story" className="beyu-inline-link">Our Story</Link>, examine{" "}
              <Link href="/governance" className="beyu-inline-link">Governance &amp; Structure</Link>, browse the{" "}
              <Link href="/sectors" className="beyu-inline-link">Sector &amp; Destination Directory</Link>, or reach our
              institutional desk via the <Link href="/contact" className="beyu-inline-link">Contact page</Link>.
            </p>
          </section>
        </div>
      </div>
    </PublicInfoShell>
  );
}
