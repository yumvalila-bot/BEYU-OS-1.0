import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { BEYU_BRAND_ASSETS, BEYU_OS_ASSETS } from "@/components/brand-assets";
import { DevicePreferenceInitializer } from "@/components/device-preferences";
import { OfflineShellRegistration } from "@/components/offline-shell-registration";
import { canonicalHostOptionsFromEnvironment, canonicalPublicMetadataBase } from "@/lib/canonical-hosts";

export function generateMetadata(): Metadata {
  const metadataBase = canonicalPublicMetadataBase(canonicalHostOptionsFromEnvironment());
  return {
    ...(metadataBase ? { metadataBase } : {}),
    applicationName: "BEYU",
    title: { default: "BEYU — Bridging Care. Building Trust.", template: "%s | BEYU" },
    openGraph: {
      siteName: "BEYU",
      title: "BEYU — Bridging Care. Building Trust.",
      description:
        "BEYU is an African institution serving healthcare, finance, agriculture and infrastructure — bridging care and building trust from Dar es Salaam, Tanzania.",
      images: [{ url: BEYU_OS_ASSETS.official, width: 1254, height: 1254, alt: "BEYU" }],
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: "BEYU — Bridging Care. Building Trust.",
      description:
        "BEYU serves healthcare, finance, agriculture and infrastructure with care, integrity and long-term stewardship.",
      images: [BEYU_OS_ASSETS.official],
    },
    description:
      "BEYU is an African institution serving healthcare, finance, agriculture and infrastructure — bridging care and building trust.",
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
        <OfflineShellRegistration />
        {children}
      </body>
    </html>
  );
}
