import type { Metadata } from "next";
import Link from "next/link";
import { PublicInfoShell } from "@/components/public-info-shell";
import {
  InstitutionalCard,
  SectionHeader,
} from "@/components/public-design-system";
import { EcosystemTopologySchematic } from "@/components/public-interactive-diagrams";
import { canonicalHostForRequest, entryHrefForRequest } from "@/lib/canonical-host";
import { canonicalHostOptionsFromEnvironment } from "@/lib/canonical-hosts";
import {
  CANONICAL_SURFACES,
  FOUNDATION_ORGANIZATION,
  SECTOR_OPERATING_SYSTEMS,
} from "@/lib/operating-system-catalog";
import { publicMetadataForResolution } from "@/lib/seo/metadata";
import { enforcePublicSurface } from "@/lib/public-surface-gate";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  enforcePublicSurface("/ecosystem");
  return publicMetadataForResolution(await canonicalHostForRequest(), canonicalHostOptionsFromEnvironment(), {
    pathname: "/ecosystem",
    title: "The BEYU Ecosystem",
    description:
      "How BEYU connects four Sector Operating Systems, shared enterprise capabilities, BEYU Foundation, Family Office, and NOELIA under one constitutional architecture.",
  });
}

export default async function EcosystemPage() {
  enforcePublicSurface("/ecosystem");
  const entryHref = await entryHrefForRequest();
  const familyOffice = CANONICAL_SURFACES.find((s) => s.code === "FAMILY_OFFICE")!;
  const noelia = CANONICAL_SURFACES.find((s) => s.code === "NOELIA_AI")!;

  return (
    <PublicInfoShell
      activeRoute="ecosystem"
      eyebrow="Unified Operating Architecture"
      title="The BEYU Ecosystem"
      subtitle="One constitutional control plane, four Sector Operating Systems, shared enterprise capabilities, an independent nonprofit sister organization, and one governed intelligence layer."
      breadcrumbs={[{ label: "Our Ecosystem" }]}
    >
      <div className="beyu-page-stack">
        <section aria-labelledby="eco-topo-heading">
          <SectionHeader
            id="eco-topo-heading"
            eyebrow="INSTITUTIONAL TOPOLOGY"
            title="Connected by Constitution, Scoped by Mandate"
            subtitle="Every part of the BEYU ecosystem shares identity, governance provenance, and security standards while preserving strict domain and tenant isolation."
          />
          <EcosystemTopologySchematic />
        </section>

        <section aria-labelledby="eco-os-heading">
          <SectionHeader
            id="eco-os-heading"
            eyebrow="FOUR SECTOR OPERATING SYSTEMS"
            title="Sector Execution Engines"
            subtitle="Each Sector OS owns deep operational workflows for its industry while relying on BEYU OS for constitutional identity, workforce, and audit truth."
          />
          <div className="beyu-ds-grid-2">
            {SECTOR_OPERATING_SYSTEMS.map((os) => (
              <InstitutionalCard
                key={os.code}
                eyebrow="Sector Operating System"
                badge={os.status}
                accent={os.code === "AGRICULTURE" ? "green" : "gold"}
                title={os.name}
                description={os.description}
                href={entryHref(os)}
                ctaLabel={`Open ${os.name}`}
              />
            ))}
          </div>
        </section>

        <section aria-labelledby="eco-shared-heading">
          <SectionHeader
            id="eco-shared-heading"
            eyebrow="SHARED CAPABILITIES & SISTER ORGANIZATION"
            title="Cross-Ecosystem Stewardship & Intelligence"
          />
          <div className="beyu-ds-grid-3">
            <InstitutionalCard
              eyebrow="Nonprofit Sister Organization"
              badge="Independent"
              accent="green"
              title={FOUNDATION_ORGANIZATION.name}
              description={FOUNDATION_ORGANIZATION.description}
              href={entryHref(FOUNDATION_ORGANIZATION)}
              ctaLabel="Visit BEYU Foundation"
            />
            <InstitutionalCard
              eyebrow="Shared Capability"
              badge="6 Categories"
              title={familyOffice.name}
              description={familyOffice.description}
              href={entryHref(familyOffice)}
              ctaLabel="Visit Family Office"
            />
            <InstitutionalCard
              eyebrow="Governed AI Interface"
              badge="HIVE Runtime"
              accent="navy"
              title={noelia.name}
              description={noelia.description}
              href={entryHref(noelia)}
              ctaLabel="Visit Noelia AI"
            />
          </div>
        </section>

        <div className="beyu-doc-card">
          <section>
            <h2>Shared Kernel Capabilities Inside BEYU OS</h2>
            <ul>
              <li>
                <strong>Human Capital Management (HCM):</strong> The single canonical employee master across the
                ecosystem — sector rosters and assignments reference HCM rather than duplicating workforce identities.
              </li>
              <li>
                <strong>Multi-Company Management (MCM):</strong> Entity registry, ownership graphs, intercompany
                governance, and jurisdiction-aware compliance.
              </li>
              <li>
                <strong>Risk, Compliance &amp; Standards Assurance:</strong> Continuous posture verification, policy
                provenance, and immutable audit trails.
              </li>
            </ul>
            <p style={{ marginTop: 14 }}>
              Compare all eight public entry points side-by-side in the{" "}
              <Link href="/sectors" className="beyu-inline-link">
                Sectors &amp; Destinations Directory
              </Link>
              .
            </p>
          </section>
        </div>
      </div>
    </PublicInfoShell>
  );
}
