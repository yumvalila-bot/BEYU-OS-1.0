/**
 * BEYU OS — offline fallback shell (X10THINK P2).
 *
 * The ONLY page the service worker serves when the network is unreachable.
 * It is static and tenant-free: no API call, no cached data, no claim of
 * freshness. It renders the HONEST capability statement from
 * `describeOfflineCapability()` verbatim and requires sign-in on reconnect.
 */
import type { Metadata } from "next";
import { describeOfflineCapability } from "@/lib/offline/policy";

export const metadata: Metadata = {
  title: "Offline",
  robots: { index: false },
};

export const dynamic = "force-static";

export default function OfflinePage() {
  const capability = describeOfflineCapability();

  return (
    <main style={{ maxWidth: 640, margin: "0 auto", padding: "48px 24px", fontFamily: "system-ui, sans-serif" }}>
      <h1 style={{ fontSize: 24, marginBottom: 8 }}>You are offline</h1>
      <p style={{ color: "#555", marginBottom: 24 }}>
        BEYU OS cannot reach its authoritative services. Nothing shown while offline is an institutional record,
        and no governed data is cached on this device outside the encrypted provisional store.
      </p>

      <section
        style={{ border: "1px solid #e0b000", background: "#fff8e1", borderRadius: 8, padding: 16, marginBottom: 24 }}
        aria-label="Freshness notice"
      >
        <strong>Freshness notice:</strong> any draft or observation captured now is PROVISIONAL. When the
        connection returns you must sign in again; every queued item is re-authorized and revalidated by the
        server before it becomes a record. Expired approvals are never replayed.
      </section>

      <h2 style={{ fontSize: 18, marginBottom: 8 }}>Current offline capability — {capability.status}</h2>
      <ul style={{ color: "#333", lineHeight: 1.6, paddingLeft: 20 }}>
        {capability.notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>

      <p style={{ color: "#777", marginTop: 24, fontSize: 14 }}>
        {capability.prohibitedCount} action classes are prohibited offline in every circumstance, including
        financial posting, payment authorization, governance approvals and external communications.
      </p>
    </main>
  );
}
