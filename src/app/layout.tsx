import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { BEYU_BRAND_ASSETS, BEYU_OS_ASSETS } from "@/components/brand-assets";
import { DevicePreferenceInitializer } from "@/components/device-preferences";
import { canonicalHostOptionsFromEnvironment, canonicalPublicMetadataBase } from "@/lib/canonical-hosts";

export function generateMetadata(): Metadata {
  const metadataBase = canonicalPublicMetadataBase(canonicalHostOptionsFromEnvironment());
  return {
    ...(metadataBase ? { metadataBase } : {}),
    applicationName: "BEYU OS",
    title: { default: "BEYU — Bridging Care. Building Trust.", template: "%s | BEYU" },
    openGraph: {
      siteName: "BEYU",
      title: "BEYU — Bridging Care. Building Trust.",
      description:
        "BEYU is a constitutional enterprise operating ecosystem uniting healthcare, finance, agriculture, construction, BEYU Foundation, Family Office, and governed intelligence.",
      images: [{ url: BEYU_OS_ASSETS.official, width: 1254, height: 1254, alt: "BEYU" }],
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: "BEYU — Bridging Care. Building Trust.",
      description:
        "BEYU is a constitutional enterprise operating ecosystem uniting healthcare, finance, agriculture, construction, institutional stewardship, and governed intelligence.",
      images: [BEYU_OS_ASSETS.official],
    },
    description:
      "BEYU is a constitutional enterprise operating ecosystem uniting governance, identity, capital, risk, compliance, operations, and governed intelligence.",
    icons: {
      icon: BEYU_BRAND_ASSETS.favicon,
      apple: BEYU_BRAND_ASSETS.appIcon192,
    },
    manifest: "/manifest.webmanifest",
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: "BEYU",
    },
  };
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        <DevicePreferenceInitializer />
        {children}
      </body>
    </html>
  );
}
