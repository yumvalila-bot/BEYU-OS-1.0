import type { Metadata } from "next";
import { PublicInfoShell } from "@/components/public-info-shell";
import { canonicalHostForRequest } from "@/lib/canonical-host";
import { canonicalHostOptionsFromEnvironment } from "@/lib/canonical-hosts";
import { publicMetadataForResolution } from "@/lib/seo/metadata";

export async function generateMetadata(): Promise<Metadata> {
  return publicMetadataForResolution(await canonicalHostForRequest(), canonicalHostOptionsFromEnvironment(), {
    pathname: "/security",
    title: "Security & Responsible Disclosure",
    description: "BEYU security architecture, fail-closed protections, and responsible vulnerability disclosure information.",
  });
}

export default function SecurityPolicyPage() {
  return (
    <PublicInfoShell
      eyebrow="BEYU Trust & Assurance · SECURITY.md"
      title="Security & Responsible Disclosure"
      subtitle="The commitments BEYU makes about the confidentiality, integrity and availability of the information entrusted to it."
    >
      <div className="beyu-doc-card">
        <section>
          <h2>1. How BEYU Protects Information</h2>
          <p>
            This page describes BEYU&apos;s public commitments. It deliberately does not describe how those
            commitments are implemented: publishing the details of an institution&apos;s defensive design gives
            attackers a map and gives the public nothing it can verify.
          </p>
          <ul>
            <li>
              <strong>Access by authorised people only:</strong> every workspace requires an individual BEYU
              identity. Shared accounts are not issued, and sessions are verified on each request rather than
              trusted from a cookie.
            </li>
            <li>
              <strong>Least privilege:</strong> a person can reach only what their role requires. A role is granted
              by a named, recorded decision — never inherited from seniority or guessed from a job title.
            </li>
            <li>
              <strong>Independent approval:</strong> changes that move money, alter records or publish to the
              public website require a second authorised person. No one approves their own work.
            </li>
            <li>
              <strong>Records that cannot be quietly rewritten:</strong> material actions produce an audit trail
              that is append-only, so a later correction is visible as a correction.
            </li>
            <li>
              <strong>Separation of public and private:</strong> the public website is built from an approved
              content allowlist. Public pages cannot read private records, and private records are never passed
              into a public component to be hidden with styling.
            </li>
          </ul>
        </section>

        <section>
          <h2>2. Reporting a Vulnerability</h2>
          <p>
            If you discover a potential security vulnerability in a BEYU web property or service, please report it
            privately rather than posting it publicly. Send details — including affected route, reproduction steps, and
            observed impact — to{" "}
            <a href="mailto:security@beyu.os" className="beyu-inline-link">
              security@beyu.os
            </a>{" "}
            (or institutional contact{" "}
            <a href="mailto:info@beyu.co.tz" className="beyu-inline-link">
              info@beyu.co.tz
            </a>
            ).
          </p>
          <p>
            BEYU acknowledges responsible security reports within 24 hours and coordinates verified fixes promptly.
          </p>
        </section>
      </div>
    </PublicInfoShell>
  );
}
