import type { Metadata } from "next";
import { PublicInfoShell } from "@/components/public-info-shell";
import {
  GovernanceCallout,
  InstitutionalCard,
  SectionHeader,
} from "@/components/public-design-system";
import { apexHrefForRequest, canonicalHostForRequest, entryHrefForRequest } from "@/lib/canonical-host";
import { canonicalHostOptionsFromEnvironment } from "@/lib/canonical-hosts";
import {
  BEYU_CONTROL_PLANE,
  CANONICAL_SURFACES,
  DESTINATION_TYPE_LABEL,
  FOUNDATION_ORGANIZATION,
  SECTOR_OPERATING_SYSTEMS,
} from "@/lib/operating-system-catalog";
import { publicMetadataForResolution } from "@/lib/seo/metadata";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return publicMetadataForResolution(await canonicalHostForRequest(), canonicalHostOptionsFromEnvironment(), {
    pathname: "/sectors",
    title: "Sectors & Connected Destinations",
    description:
      "Directory of BEYU's eight canonical institutional destinations: BEYU Central, four Sector Operating Systems, BEYU Foundation, Family Office, and Noelia AI.",
  });
}

export default async function SectorsDirectoryPage() {
  const entryHref = await entryHrefForRequest();
  const apexHref = await apexHrefForRequest();
  const allHosted = [
    ...SECTOR_OPERATING_SYSTEMS,
    FOUNDATION_ORGANIZATION,
    ...CANONICAL_SURFACES,
  ] as const;

  return (
    <PublicInfoShell
      activeRoute="sectors"
      eyebrow="Eight Canonical Public Destinations"
      title="Sectors & Connected Destinations"
      subtitle="Every destination in the BEYU ecosystem serves its own governed public homepage and enforces independent server-side authorization before opening any workspace."
      breadcrumbs={[
        { label: "Our Ecosystem", href: "/ecosystem" },
        { label: "Sectors & Destinations" },
      ]}
    >
      <div className="beyu-page-stack">
        <section aria-labelledby="dir-central-heading">
          <SectionHeader
            id="dir-central-heading"
            eyebrow="01 · CENTRAL INSTITUTIONAL FRONT DOOR"
            title="Control Plane & Institutional Hub"
          />
          <InstitutionalCard
            eyebrow={DESTINATION_TYPE_LABEL[BEYU_CONTROL_PLANE.destinationType]}
            badge={BEYU_CONTROL_PLANE.status}
            title="BEYU Central"
            description={BEYU_CONTROL_PLANE.description}
            href={apexHref}
            ctaLabel="Open BEYU Central"
          >
            <ul className="beyu-arch-detail-list" style={{ marginTop: 12 }}>
              {BEYU_CONTROL_PLANE.highlights.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </InstitutionalCard>
        </section>

        <section aria-labelledby="dir-all-heading">
          <SectionHeader
            id="dir-all-heading"
            eyebrow="02–08 · CONNECTED ECOSYSTEM DESTINATIONS"
            title="Sector Operating Systems, Sister Organization & Shared Surfaces"
            subtitle="Ordered canonically: the four Sector Operating Systems, the independent nonprofit sister organization BEYU Foundation, Family Office shared capability, and Noelia AI."
          />
          <div className="beyu-ds-grid-2">
            {allHosted.map((dest, idx) => (
              <InstitutionalCard
                key={dest.code}
                eyebrow={`0${idx + 2} · ${DESTINATION_TYPE_LABEL[dest.destinationType]}`}
                badge={dest.status}
                accent={
                  dest.code === "AGRICULTURE" || dest.code === "FOUNDATION"
                    ? "green"
                    : dest.code === "NOELIA_AI"
                      ? "navy"
                      : "gold"
                }
                title={dest.name}
                description={dest.description}
                href={entryHref(dest)}
                ctaLabel={`Visit ${dest.name}`}
              >
                <ul className="beyu-arch-detail-list" style={{ marginTop: 12 }}>
                  {dest.highlights.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </InstitutionalCard>
            ))}
          </div>
        </section>

        <GovernanceCallout
          title="Host Isolation & Zero-Trust Access Rule"
          items={[
            "Hostname resolution selects public presentation context only — reaching any destination URL never grants or implies authorization.",
            "Authenticated sessions are re-evaluated per destination against live tenant scope, entity scope, classification tier, RBAC/ABAC permissions, and database Row Level Security.",
          ]}
        />
      </div>
    </PublicInfoShell>
  );
}
