import type { Metadata } from "next";
import Link from "next/link";
import { PublicInfoShell } from "@/components/public-info-shell";
import {
  GovernanceCallout,
  InstitutionalCard,
  SectionHeader,
} from "@/components/public-design-system";
import { HiveGovernanceSchematic } from "@/components/public-interactive-diagrams";
import { canonicalHostForRequest } from "@/lib/canonical-host";
import { canonicalHostOptionsFromEnvironment } from "@/lib/canonical-hosts";
import { publicMetadataForResolution } from "@/lib/seo/metadata";
import { enforcePublicSurface } from "@/lib/public-surface-gate";

export async function generateMetadata(): Promise<Metadata> {
  enforcePublicSurface("/innovation");
  return publicMetadataForResolution(await canonicalHostForRequest(), canonicalHostOptionsFromEnvironment(), {
    pathname: "/innovation",
    title: "Innovation & Constitutional Engineering",
    description:
      "How BEYU engineers resilient, zero-trust enterprise platforms, database-enforced isolation, verifiable audit provenance, and governed intelligence.",
  });
}

export default function InnovationPage() {
  enforcePublicSurface("/innovation");
  return (
    <PublicInfoShell
      activeRoute="innovation"
      eyebrow="Constitutional Systems Engineering"
      title="Innovation at BEYU"
      subtitle="Engineering institutional software where safety, tenant isolation, cryptographic audit provenance, and responsible intelligence are built into the kernel."
      breadcrumbs={[{ label: "Innovation" }]}
    >
      <div className="beyu-page-stack">
        <div className="beyu-doc-card">
          <section>
            <h2>Discipline Before Velocity</h2>
            <p>
              At BEYU, innovation is measured by whether critical institutions can rely on a system decades from now.
              Every architectural choice — from strict Content Security Policies and non-owner database runtime roles
              to deterministic ledger invariants and permission-gated AI — prioritizes verifiable integrity over
              fragile shortcuts.
            </p>
          </section>
        </div>

        <section aria-labelledby="innov-pillars-heading">
          <SectionHeader
            id="innov-pillars-heading"
            eyebrow="TECHNICAL ARCHITECTURE"
            title="Core Engineering Capabilities"
          />
          <div className="beyu-ds-grid-2">
            <InstitutionalCard
              eyebrow="Kernel Engineering"
              title="Database-Enforced Multi-Tenant Isolation"
              description="Every tenant-scoped table enforces PostgreSQL ENABLE + FORCE ROW LEVEL SECURITY under non-superuser runtime roles so isolation holds below application code."
              href="/security"
              ctaLabel="Security Architecture"
            />
            <InstitutionalCard
              eyebrow="Financial Truth"
              accent="green"
              title="Immutable Ledger & Maker-Checker Controls"
              description="Balances are never silently overwritten; corrections occur through governed journal entries, period locks, and segregated human approvals."
              href="/governance"
              ctaLabel="Governance Controls"
            />
            <InstitutionalCard
              eyebrow="Governed Intelligence"
              accent="navy"
              title="NOELIA & the HIVE Orchestration Runtime"
              description="One governed advisory intelligence identity operating across BEYU with strict permission inheritance, decision memory, and human-in-the-loop authority."
              href="/noelia"
              ctaLabel="Explore NOELIA & HIVE"
            />
            <InstitutionalCard
              eyebrow="Host & Federation Contract"
              title="Deterministic Eight-Host Public & Workspace Routing"
              description="Strict hostname normalization and fail-closed proxy boundaries prevent host-header spoofing, open redirects, and cross-sector authority leakage."
              href="/sectors"
              ctaLabel="Connected Destinations"
            />
          </div>
        </section>

        <section aria-labelledby="innov-hive-heading">
          <SectionHeader
            id="innov-hive-heading"
            eyebrow="GOVERNED INTELLIGENCE SUBSTRATE"
            title="Inside the HIVE Runtime"
            subtitle="How NOELIA connects institutional knowledge to human decision-makers without bypassing governance."
          />
          <HiveGovernanceSchematic />
        </section>

        <GovernanceCallout
          title="Responsible Innovation Commitments"
          items={[
            "Self-contained, same-origin web delivery with strict CSP headers and zero third-party ad or tracking scripts.",
            "Full support for reduced-motion preferences, keyboard navigation, and accessible contrast across public and workspace surfaces.",
            "Read more about our single intelligence identity on the dedicated NOELIA page.",
          ]}
        />

        <div className="beyu-doc-card">
          <section>
            <h2>Next Steps</h2>
            <p>
              Examine <Link href="/noelia" className="beyu-inline-link">NOELIA &amp; HIVE Governance</Link> or review our{" "}
              <Link href="/security" className="beyu-inline-link">Security &amp; Responsible Disclosure</Link> standards.
            </p>
          </section>
        </div>
      </div>
    </PublicInfoShell>
  );
}
