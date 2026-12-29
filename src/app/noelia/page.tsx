import type { Metadata } from "next";
import { NOELIA_CANONICAL_APPEARANCE } from "@/components/brand-assets";
import { PublicInfoShell } from "@/components/public-info-shell";
import {
  GovernanceCallout,
  InstitutionalCard,
  SectionHeader,
} from "@/components/public-design-system";
import { HiveGovernanceSchematic } from "@/components/public-interactive-diagrams";
import { canonicalHostForRequest, entryHrefForRequest } from "@/lib/canonical-host";
import { canonicalHostOptionsFromEnvironment } from "@/lib/canonical-hosts";
import { CANONICAL_SURFACES } from "@/lib/operating-system-catalog";
import { publicMetadataForResolution } from "@/lib/seo/metadata";
import { enforcePublicSurface } from "@/lib/public-surface-gate";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  enforcePublicSurface("/noelia");
  return publicMetadataForResolution(await canonicalHostForRequest(), canonicalHostOptionsFromEnvironment(), {
    pathname: "/noelia",
    title: "NOELIA — Governed Enterprise Intelligence",
    description:
      "NOELIA is the single governed intelligence identity of the BEYU ecosystem on the HIVE runtime: Intelligence, Governance, and Care under human authority.",
  });
}

export default async function NoeliaPublicPage() {
  enforcePublicSurface("/noelia");
  const entryHref = await entryHrefForRequest();
  const noeliaSurface = CANONICAL_SURFACES.find((surface) => surface.code === "NOELIA_AI")!;

  return (
    <PublicInfoShell
      activeRoute="noelia"
      eyebrow="Governed Intelligence Layer · HIVE Runtime"
      title="NOELIA"
      subtitle="Intelligence • Governance • Care — One canonical advisory intelligence identity across the entire BEYU ecosystem."
      breadcrumbs={[
        { label: "Innovation", href: "/innovation" },
        { label: "NOELIA" },
      ]}
    >
      <div className="beyu-page-stack">
        <section className="beyu-noelia-panel" aria-labelledby="noelia-overview-heading">
          <div className="beyu-noelia-portrait">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={NOELIA_CANONICAL_APPEARANCE.path}
              alt={NOELIA_CANONICAL_APPEARANCE.altText}
              width={NOELIA_CANONICAL_APPEARANCE.dimensions.width}
              height={NOELIA_CANONICAL_APPEARANCE.dimensions.height}
              draggable={false}
              className="beyu-noelia-image"
            />
          </div>
          <div className="beyu-noelia-copy">
            <p className="beyu-ds-eyebrow" style={{ color: "#f4c84a" }}>
              ONE CANONICAL IDENTITY · QUEEN BEE ON HIVE
            </p>
            <h2 id="noelia-overview-heading">Meet NOELIA</h2>
            <p className="beyu-noelia-pillars">Intelligence • Governance • Care</p>
            <div className="beyu-noelia-tag">
              NOELIA is the single governed intelligence identity of BEYU. Rather than fragmenting into separate
              sector bots, one NOELIA assists authorized personnel across Health OS, Finance OS, Agriculture OS,
              Ujenzi OS, BEYU Foundation, and Family Office — strictly within each caller&apos;s verified permissions.
            </div>
            <div className="beyu-hero-actions" style={{ marginTop: 18 }}>
              <a href={entryHref(noeliaSurface)} className="beyu-noelia-cta" style={{ marginTop: 0 }}>
                Visit Noelia AI Destination <span aria-hidden="true">›</span>
              </a>
              <a href="/sign-in" className="beyu-secondary-btn" style={{ minHeight: 40, fontSize: 13 }}>
                Governed Sign In <span aria-hidden="true">›</span>
              </a>
            </div>
          </div>
        </section>

        <section aria-labelledby="noelia-hive-heading">
          <SectionHeader
            id="noelia-hive-heading"
            eyebrow="ARCHITECTURAL BOUNDARIES"
            title="How HIVE Governs Every NOELIA Interaction"
            subtitle="Every prompt, tool invocation, brief, and recommendation passes through four mandatory governance gates."
          />
          <HiveGovernanceSchematic />
        </section>

        <section aria-labelledby="noelia-capabilities-heading">
          <SectionHeader
            id="noelia-capabilities-heading"
            eyebrow="DECISION SUPPORT"
            title="What NOELIA Does — and Never Does"
          />
          <div className="beyu-ds-grid-3">
            <InstitutionalCard
              eyebrow="01 · Permission-Aware"
              title="Zero Privilege Escalation"
              description="NOELIA inherits no superuser bypass. Retrieval, summaries, and workflow drafts see only records the signed-in human principal is already authorized to read."
            />
            <InstitutionalCard
              eyebrow="02 · Institutional Briefs"
              accent="green"
              title="Structured Synthesis & Memory"
              description="Prepares cross-functional executive briefs, risk analyses, and scenario comparisons with explicit provenance and revocable, consent-bound memory."
            />
            <InstitutionalCard
              eyebrow="03 · Human Authority"
              accent="navy"
              title="No Autonomous Material Execution"
              description="NOELIA is advisory by design. Material financial postings, clinical decisions, contract approvals, and governance resolutions require human authorization."
            />
          </div>
        </section>

        <GovernanceCallout
          title="Constitutional AI Invariants"
          items={[
            "Single canonical identity: there is one NOELIA across BEYU, never sector-specific AI identities.",
            "Full auditability: prompts, model metadata, tool calls, and human approvals are recorded in the hash-chained audit trail.",
            "Public information boundary: this page explains NOELIA's architecture and grants no unauthenticated access to internal intelligence tools.",
          ]}
        />
      </div>
    </PublicInfoShell>
  );
}
