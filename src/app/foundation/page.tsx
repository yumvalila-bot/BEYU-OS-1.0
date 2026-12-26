import type { Metadata } from "next";
import { PublicInfoShell } from "@/components/public-info-shell";
import {
  GovernanceCallout,
  InstitutionalCard,
  SectionHeader,
} from "@/components/public-design-system";
import { canonicalHostForRequest, entryHrefForRequest } from "@/lib/canonical-host";
import { canonicalHostOptionsFromEnvironment } from "@/lib/canonical-hosts";
import { FOUNDATION_ORGANIZATION } from "@/lib/operating-system-catalog";
import { publicMetadataForResolution } from "@/lib/seo/metadata";
import { enforcePublicSurface } from "@/lib/public-surface-gate";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  enforcePublicSurface("/foundation");
  return publicMetadataForResolution(await canonicalHostForRequest(), canonicalHostOptionsFromEnvironment(), {
    pathname: "/foundation",
    title: "BEYU Foundation & Community Impact",
    description:
      "BEYU Foundation is a separately governed nonprofit sister organization advancing community programmes, safeguarding, and accountable philanthropic stewardship.",
  });
}

export default async function FoundationPublicPage() {
  enforcePublicSurface("/foundation");
  const entryHref = await entryHrefForRequest();

  return (
    <PublicInfoShell
      activeRoute="foundation"
      eyebrow="Nonprofit Sister Organization"
      title="BEYU Foundation & Impact"
      subtitle="An independent nonprofit sister organization governed alongside the BEYU ecosystem — converting institutional discipline into durable public benefit."
      breadcrumbs={[{ label: "Foundation & Impact" }]}
    >
      <div className="beyu-page-stack">
        <div className="beyu-doc-card">
          <section>
            <h2>Constitutional Independence &amp; Mission</h2>
            <p>
              <strong>BEYU Foundation</strong> is a separate nonprofit sister organization — not a subsidiary of a
              commercial sector company and never modelled as a Sector Operating System. It carries its own charter,
              governing bodies, fund accounting controls, grant milestones, and beneficiary safeguarding standards,
              while benefiting from BEYU&apos;s constitutional audit and security infrastructure.
            </p>
          </section>
        </div>

        <section aria-labelledby="found-pillars-heading">
          <SectionHeader
            id="found-pillars-heading"
            eyebrow="STEWARDSHIP MANDATE"
            title="How BEYU Foundation Operates"
          />
          <div className="beyu-ds-grid-3">
            <InstitutionalCard
              eyebrow="01 · Programmes"
              accent="green"
              title="Community & Public-Benefit Programmes"
              description="Structured initiatives with defined objectives, budgets, milestones, and outcome evidence across health, resilience, and community development."
            />
            <InstitutionalCard
              eyebrow="02 · Fiduciary Rigor"
              title="Restricted Funds & Grant Governance"
              description="Donor commitments, restricted and unrestricted funds, grant disbursements, and procurement operate under segregated approval thresholds."
            />
            <InstitutionalCard
              eyebrow="03 · Duty of Care"
              accent="navy"
              title="First-Class Beneficiary Safeguarding"
              description="Beneficiary and safeguarding records are protected under strict data-classification, consent, escalation, and Row Level Security controls."
            />
          </div>
        </section>

        <GovernanceCallout
          eyebrow="HONEST PUBLIC DISCLOSURE"
          title="Safeguarding & Verification Standards"
          items={[
            "BEYU Foundation is a nonprofit sister organization — never a commercial subsidiary or Sector OS.",
            "Confidential beneficiary identities and safeguarding case records are never published on public surfaces.",
            "Impact reporting is derived strictly from governed programme records; no unverified statistics or fabricated beneficiary stories are published.",
          ]}
        />

        <div className="beyu-doc-card">
          <section>
            <h2>Visit the Dedicated BEYU Foundation Destination</h2>
            <p>
              Explore the dedicated public destination for BEYU Foundation or contact our institutional desk for
              philanthropic and programme inquiries.
            </p>
            <div className="beyu-hero-actions" style={{ marginTop: 16 }}>
              <a href={entryHref(FOUNDATION_ORGANIZATION)} className="beyu-primary-btn">
                Open BEYU Foundation <span aria-hidden="true">›</span>
              </a>
              <a href="/contact" className="beyu-ds-btn-outline-navy">
                Contact BEYU <span aria-hidden="true">›</span>
              </a>
            </div>
          </section>
        </div>
      </div>
    </PublicInfoShell>
  );
}
