import type { Metadata } from "next";
import { PublicInfoShell } from "@/components/public-info-shell";
import {
  GovernanceCallout,
  InstitutionalCard,
  SectionHeader,
} from "@/components/public-design-system";
import { canonicalHostForRequest, entryHrefForRequest } from "@/lib/canonical-host";
import { canonicalHostOptionsFromEnvironment } from "@/lib/canonical-hosts";
import { CANONICAL_SURFACES } from "@/lib/operating-system-catalog";
import { publicMetadataForResolution } from "@/lib/seo/metadata";
import { enforcePublicSurface } from "@/lib/public-surface-gate";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  enforcePublicSurface("/family-office");
  return publicMetadataForResolution(await canonicalHostForRequest(), canonicalHostOptionsFromEnvironment(), {
    pathname: "/family-office",
    title: "BEYU Family Office Stewardship",
    description:
      "Family Office is BEYU's shared institutional capability for multigenerational family governance, trust stewardship, wealth planning, and protection across six canonical categories.",
  });
}

const SIX_CATEGORIES = [
  {
    num: "01",
    title: "Business Development",
    desc: "Long-term enterprise stewardship and family business oversight under recorded governance.",
  },
  {
    num: "02",
    title: "Wealth Management",
    desc: "Investment policy, committee discipline, liquidity monitoring, and portfolio stewardship.",
  },
  {
    num: "03",
    title: "Wealth Planning",
    desc: "Intergenerational structuring, succession readiness, and orderly continuity of stewardship.",
  },
  {
    num: "04",
    title: "Family Governance",
    desc: "The Family Constitution, Family Assembly, Family Council, and attributable decision journals.",
  },
  {
    num: "05",
    title: "Lifestyle Management",
    desc: "Confidential administration of family residences, logistics, and personal arrangements.",
  },
  {
    num: "06",
    title: "Philanthropy",
    desc: "Structured family giving aligned with explicit charters and accountable reporting.",
  },
] as const;

export default async function FamilyOfficePublicPage() {
  enforcePublicSurface("/family-office");
  const entryHref = await entryHrefForRequest();
  const familySurface = CANONICAL_SURFACES.find((surface) => surface.code === "FAMILY_OFFICE")!;

  return (
    <PublicInfoShell
      activeRoute="family-office"
      eyebrow="Shared Institutional Capability · BEYU OS"
      title="Family Office"
      subtitle="Multigenerational family governance, trust stewardship, protection, and continuity — operated as a shared capability inside BEYU OS, never as a separate operating system."
      breadcrumbs={[
        { label: "About BEYU", href: "/about" },
        { label: "Family Office" },
      ]}
    >
      <div className="beyu-page-stack">
        <div className="beyu-doc-card">
          <section>
            <h2>Stewardship Across Generations</h2>
            <p>
              The BEYU Family Office preserves institutional intent across generations through written instruments —
              the Family Constitution, convened Assemblies, delegated Councils, and trustee governance — backed by
              strict confidentiality and database-enforced access boundaries.
            </p>
          </section>
        </div>

        <section aria-labelledby="fo-categories-heading">
          <SectionHeader
            id="fo-categories-heading"
            eyebrow="CONSTITUTIONALLY CLOSED TAXONOMY"
            title="The Six Canonical Family Office Categories"
            subtitle="All Family Office stewardship in BEYU is organized across six explicit categories."
          />
          <div className="beyu-ds-grid-3">
            {SIX_CATEGORIES.map((cat) => (
              <InstitutionalCard
                key={cat.num}
                eyebrow={`Category ${cat.num}`}
                title={cat.title}
                description={cat.desc}
              />
            ))}
          </div>
        </section>

        <GovernanceCallout
          title="Capability & Confidentiality Boundaries"
          items={[
            "Family Office is a shared capability inside BEYU OS — there is no separate Family Office operating system.",
            "Confidential family, trust, beneficiary, and protection records are restricted to explicitly authorized principals and never appear on public surfaces.",
          ]}
        />

        <div className="beyu-doc-card">
          <section>
            <h2>Dedicated Family Office Destination</h2>
            <p>
              Authorized principals and visitors may view the dedicated Family Office public surface or proceed to
              governed sign-in.
            </p>
            <div className="beyu-hero-actions" style={{ marginTop: 16 }}>
              <a href={entryHref(familySurface)} className="beyu-primary-btn">
                Open Family Office Destination <span aria-hidden="true">›</span>
              </a>
              <a href="/sign-in" className="beyu-ds-btn-outline-navy">
                Governed Sign In <span aria-hidden="true">›</span>
              </a>
            </div>
          </section>
        </div>
      </div>
    </PublicInfoShell>
  );
}
