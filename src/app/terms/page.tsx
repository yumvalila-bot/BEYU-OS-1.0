import type { Metadata } from "next";
import Link from "next/link";
import { PublicInfoShell } from "@/components/public-info-shell";
import { canonicalHostForRequest } from "@/lib/canonical-host";
import { canonicalHostOptionsFromEnvironment } from "@/lib/canonical-hosts";
import { publicMetadataForResolution } from "@/lib/seo/metadata";

export async function generateMetadata(): Promise<Metadata> {
  return publicMetadataForResolution(await canonicalHostForRequest(), canonicalHostOptionsFromEnvironment(), {
    pathname: "/terms",
    title: "Terms of Use",
    description: "Terms governing public access and authorised use of the BEYU public website.",
  });
}

export default function TermsOfUsePage() {
  return (
    <PublicInfoShell
      eyebrow="BEYU Legal Framework · BEYU-LF-TOS-01"
      title="Terms of Use"
      subtitle="Conditions governing public access to BEYU digital properties and authorized entry into BEYU governed workspaces."
    >
      <div className="beyu-doc-card">
        <section>
          <h2>1. Scope</h2>
          <p>
            These Terms of Use govern access to the public BEYU website and to the sign-in entry points that connect
            authorised colleagues and partners to BEYU&apos;s internal workspaces.
          </p>
        </section>

        <section>
          <h2>2. Authorized Access Only</h2>
          <p>
            BEYU workspaces are restricted to authorised personnel and partners. Unauthorised access attempts,
            credential sharing, automated scraping of protected endpoints, and any attempt to circumvent an access
            control are strictly prohibited.
          </p>
        </section>

        <section>
          <h2>3. Automated Assistance</h2>
          <p>
            Where BEYU systems provide automated assistance to authorised users, that assistance is advisory only and
            remains subject to human review and approval. It does not constitute medical, legal or financial advice,
            and it does not create a binding decision on its own.
          </p>
        </section>

        <section>
          <h2>4. Contact &amp; Related Policies</h2>
          <p>
            Questions regarding these terms may be directed to{" "}
            <a href="mailto:info@beyu.co.tz" className="beyu-inline-link">
              info@beyu.co.tz
            </a>
            . Please also review our{" "}
            <Link href="/privacy" className="beyu-inline-link">
              Privacy Policy
            </Link>{" "}
            and{" "}
            <Link href="/security" className="beyu-inline-link">
              Security &amp; Disclosure Policy
            </Link>
            .
          </p>
        </section>
      </div>
    </PublicInfoShell>
  );
}
