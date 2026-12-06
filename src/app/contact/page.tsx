import type { Metadata } from "next";
import Link from "next/link";
import { OFFICIAL_BEYU_CONTACT } from "@/components/public-contact";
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
    pathname: "/contact",
    title: "Contact BEYU",
    description:
      "Official institutional contact channels for BEYU in Dar es Salaam, Tanzania: general inquiries, partnerships, media communiqués, and responsible security disclosure.",
  });
}

export default function ContactPage() {
  return (
    <PublicInfoShell
      activeRoute="contact"
      eyebrow="Official Institutional Channels"
      title="Contact BEYU"
      subtitle="Connect with BEYU's institutional headquarters in Dar es Salaam, Tanzania for partnership inquiries, public communications, or responsible security disclosure."
      breadcrumbs={[{ label: "Contact" }]}
    >
      <div className="beyu-page-stack">
        <section aria-labelledby="contact-channels-heading">
          <SectionHeader
            id="contact-channels-heading"
            eyebrow="VERIFIED CONTACT DIRECTORY"
            title="Direct Institutional Channels"
            subtitle="BEYU publishes verified, direct communication channels rather than unmonitored web forms."
          />
          <div className="beyu-ds-grid-3">
            <InstitutionalCard
              eyebrow="Institutional Desk"
              badge="Primary"
              title="Electronic Mail"
              description={`General institutional, partnership, and ecosystem inquiries: ${OFFICIAL_BEYU_CONTACT.email}`}
              href={OFFICIAL_BEYU_CONTACT.emailHref}
              ctaLabel={`Email ${OFFICIAL_BEYU_CONTACT.email}`}
            />
            <InstitutionalCard
              eyebrow="Telephone & Messaging"
              accent="green"
              badge="Tanzania"
              title="Direct Line & WhatsApp"
              description={`Reach BEYU in ${OFFICIAL_BEYU_CONTACT.cityCountry} on ${OFFICIAL_BEYU_CONTACT.phoneSpaced}.`}
              href={OFFICIAL_BEYU_CONTACT.phoneHref}
              ctaLabel={`Call ${OFFICIAL_BEYU_CONTACT.phoneSpaced}`}
            >
              <p style={{ marginTop: 10, fontSize: 13 }}>
                <a
                  href={OFFICIAL_BEYU_CONTACT.whatsappHref}
                  rel="noopener noreferrer"
                  className="beyu-inline-link"
                >
                  Message BEYU on WhatsApp ›
                </a>
              </p>
            </InstitutionalCard>
            <InstitutionalCard
              eyebrow="Trust & Assurance"
              accent="navy"
              badge="24h Ack"
              title="Security & Privacy Inquiries"
              description="Responsible vulnerability reports and data-protection inquiries are handled through dedicated governed channels."
              href="/security"
              ctaLabel="Security Disclosure Policy"
            />
          </div>
        </section>

        <div className="beyu-doc-card">
          <section>
            <h2>Headquarters &amp; Jurisdiction</h2>
            <p>
              <strong>Location:</strong> {OFFICIAL_BEYU_CONTACT.cityCountry}
            </p>
          </section>

          <section>
            <h2>Authorized Workspace Access</h2>
            <p>
              Existing BEYU personnel, clinicians, engineers, financial officers, and governed stewards should sign in
              through the{" "}
              <a href="/sign-in" className="beyu-inline-link">
                Canonical Sign-In Gateway
              </a>{" "}
              or select their destination in the{" "}
              <Link href="/sectors" className="beyu-inline-link">
                Sectors &amp; Destinations Directory
              </Link>
              .
            </p>
          </section>
        </div>

        <GovernanceCallout
          eyebrow="COMMUNICATIONS NOTICE"
          title="Protecting Your Security"
          items={[
            "BEYU will never request passwords, multi-factor authentication codes, or session credentials by email, telephone, or WhatsApp.",
            "Always verify that you are on an official beyu.co.tz destination before entering credentials.",
          ]}
        />
      </div>
    </PublicInfoShell>
  );
}
