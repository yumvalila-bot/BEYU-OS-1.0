import type { Metadata } from "next";
import Link from "next/link";
import { PublicInfoShell } from "@/components/public-info-shell";
import {
  AccordionItem,
  GovernanceCallout,
  InstitutionalCard,
  SectionHeader,
} from "@/components/public-design-system";
import { ConstitutionalArchitectureExplorer } from "@/components/public-interactive-diagrams";
import { canonicalHostForRequest } from "@/lib/canonical-host";
import { canonicalHostOptionsFromEnvironment } from "@/lib/canonical-hosts";
import { publicMetadataForResolution } from "@/lib/seo/metadata";
import { enforcePublicSurface } from "@/lib/public-surface-gate";

export async function generateMetadata(): Promise<Metadata> {
  enforcePublicSurface("/governance");
  return publicMetadataForResolution(await canonicalHostForRequest(), canonicalHostOptionsFromEnvironment(), {
    pathname: "/governance",
    title: "Institutional Structure & Governance",
    description:
      "Constitutional governance, Segregation of Duties, Multi-Company Management, RBAC/ABAC, Row Level Security, and accountability across BEYU.",
  });
}

export default function GovernancePage() {
  enforcePublicSurface("/governance");
  return (
    <PublicInfoShell
      activeRoute="governance"
      eyebrow="Constitutional Control Plane"
      title="Institutional Structure & Governance"
      subtitle="How BEYU separates governance authority, operational execution, fiduciary stewardship, nonprofit independence, and advisory intelligence."
      breadcrumbs={[
        { label: "About BEYU", href: "/about" },
        { label: "Governance & Structure" },
      ]}
    >
      <div className="beyu-page-stack">
        <section aria-labelledby="gov-arch-heading">
          <SectionHeader
            id="gov-arch-heading"
            eyebrow="INTERACTIVE ARCHITECTURE"
            title="Constitutional Layers & Governance Boundaries"
            subtitle="Select each architectural layer to inspect its governed scope and constitutional invariants."
          />
          <ConstitutionalArchitectureExplorer />
        </section>

        <section aria-labelledby="gov-controls-heading">
          <SectionHeader
            id="gov-controls-heading"
            eyebrow="STRUCTURAL CONTROLS"
            title="Six Enforced Governance Mechanisms"
          />
          <div className="beyu-ds-grid-3">
            <InstitutionalCard
              eyebrow="01 · Charters & Bodies"
              title="Recorded Governance Authority"
              description="Governance bodies, charters, appointments, quorums, recusals, and resolutions are modeled as immutable institutional records."
            />
            <InstitutionalCard
              eyebrow="02 · Identity & Access"
              title="Canonical GlobalUserID & MFA"
              description="One identity authenticates across the ecosystem while RBAC, ABAC, entity scope, and step-up MFA evaluate every request server-side."
            />
            <InstitutionalCard
              eyebrow="03 · Database Isolation"
              accent="green"
              title="Forced Row Level Security"
              description="PostgreSQL Row Level Security (ENABLE + FORCE) isolates tenant and entity records at the database layer under non-owner runtime roles."
            />
            <InstitutionalCard
              eyebrow="04 · Maker-Checker"
              title="Segregation of Duties"
              description="Preparation and approval of material financial, governance, and public-communications actions require distinct authorized principals."
            />
            <InstitutionalCard
              eyebrow="05 · Multi-Company"
              accent="navy"
              title="Multi-Company Management (MCM)"
              description="Maintains clean legal-entity hierarchy, intercompany discipline, and consolidated reporting without blurring tenant boundaries."
            />
            <InstitutionalCard
              eyebrow="06 · Provenance"
              accent="green"
              title="Hash-Chained Audit Ledger"
              description="Consequential operations emit append-only, hash-chained audit records linking principal, policy version, and timestamp."
            />
          </div>
        </section>

        <section aria-labelledby="gov-faq-heading">
          <SectionHeader
            id="gov-faq-heading"
            eyebrow="CONSTITUTIONAL CLARITY"
            title="Key Structural Distinctions"
          />
          <div className="beyu-ds-accordion-stack">
            <AccordionItem
              defaultOpen
              question="Why are there exactly four Sector Operating Systems?"
              answer={
                <p>
                  BEYU&apos;s Sector OS catalogue is constitutionally closed at four operating systems —{" "}
                  <strong>Health OS</strong>, <strong>Finance OS</strong>, <strong>Agriculture OS</strong>, and{" "}
                  <strong>Ujenzi OS</strong>. Shared capabilities (such as HCM and Family Office) and independent
                  sister organizations (BEYU Foundation) are governed in their proper constitutional categories rather
                  than mislabelled as additional Sector OSs.
                </p>
              }
            />
            <AccordionItem
              question="Does visiting a canonical subdomain grant workspace access?"
              answer={
                <p>
                  Never. Canonical hostnames (<code>www.beyu.co.tz</code> and the seven destination subdomains) select
                  public presentation and sign-in context only. Every protected route re-verifies session validity,
                  tenant membership, entity scope, data classification, RBAC/ABAC grants, and database RLS on the
                  server.
                </p>
              }
            />
            <AccordionItem
              question="How is BEYU Foundation separated from commercial entities?"
              answer={
                <p>
                  BEYU Foundation operates as a separate nonprofit sister organization with its own governance bodies,
                  donor/grant stewardship, beneficiary safeguarding rules, and target-tenant isolation — never as a
                  subsidiary of a commercial sector company. Read more on the{" "}
                  <Link href="/foundation" className="beyu-inline-link">
                    Foundation page
                  </Link>
                  .
                </p>
              }
            />
          </div>
        </section>

        <GovernanceCallout
          title="Financial & AI Governance Locks"
          items={[
            "Finance OS owns operational financial truth, while strategic capital governance remains in BEYU OS; CAP_POSTING is separately governed and fail-closed.",
            "NOELIA has zero autonomous execution authority over material governance, clinical, engineering, or financial decisions.",
          ]}
        />
      </div>
    </PublicInfoShell>
  );
}
