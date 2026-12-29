import Link from "next/link";
import { requireAccess } from "@/lib/guard";
import { withTenantDatabaseContext } from "@/lib/tenant-scope";
import { getCommerceExecutiveOverview } from "@/lib/commerce/service";
import { formatMoneyDisplay } from "@/lib/commerce/money";
import { Badge, Denied, EmptyState, Metric, Panel } from "@/components/brand";

export const dynamic = "force-dynamic";

export default async function CommerceCommandCentrePage() {
  const access = await requireAccess("commerce:read", {
    classification: "CONFIDENTIAL",
  });
  if (!access.allowed) {
    return <Denied reason={access.reason} capability="commerce:read" />;
  }

  return withTenantDatabaseContext(access.principal, async () => {
    const overview = await getCommerceExecutiveOverview(access.principal.tenantId);
    const t = overview.totals;
    const rev = formatMoneyDisplay(BigInt(t.recordedRevenueMinor), "TZS");
    const gp = formatMoneyDisplay(BigInt(t.recordedGrossProfitMinor), "TZS");
    const comm = formatMoneyDisplay(BigInt(t.recordedCommissionMinor), "TZS");

    return (
      <div className="space-y-6">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="beyu-kicker text-[#b08d1c]">Shared Capability · Enterprise Commerce</div>
            <h1 className="mt-1 text-[26px] font-semibold tracking-tight">
              Commercial Command Centre
            </h1>
            <p className="mt-1.5 max-w-3xl text-[13px] beyu-muted">
              Reusable commerce engine powering brands, catalogue, deterministic pricing, orders,
              distribution agents, and telecom fulfilment adapters. First commercial vertical:{" "}
              <span className="font-medium text-inherit">DATA HARAKA TZ</span> (
              <em>DATA POPOTE, MUDA WOWOTE</em>). Not a Sector OS; <strong>CAP_POSTING</strong> remains{" "}
              <strong>LOCKED</strong> inside Finance OS.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge tone={overview.epistemicPosture === "RECORDED" ? "gold" : "slate"}>
              {overview.epistemicPosture}
            </Badge>
            <Badge tone="slate">CAP_POSTING: LOCKED</Badge>
            <Badge tone="slate">SIMULATED DEFAULT</Badge>
          </div>
        </header>

        <nav
          aria-label="Enterprise Commerce sections"
          className="flex flex-wrap gap-2 text-[13px]"
        >
          <Link href="/os/commerce" className="rounded border px-3 py-1.5 font-medium">
            Command Centre
          </Link>
          <Link href="/os/commerce/agents" className="rounded border px-3 py-1.5 beyu-muted hover:opacity-80">
            Agents &amp; Portal
          </Link>
          <Link href="/os/commerce/telecom" className="rounded border px-3 py-1.5 beyu-muted hover:opacity-80">
            Telecom Adapter
          </Link>
          <Link href="/os/commerce/finance" className="rounded border px-3 py-1.5 beyu-muted hover:opacity-80">
            Finance Evidence
          </Link>
          <Link href="/os/commerce/simulator" className="rounded border px-3 py-1.5 beyu-muted hover:opacity-80">
            Profit Simulator
          </Link>
        </nav>

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="Operational Revenue" value={rev} />
          <Metric label="Operational Gross Profit" value={gp} />
          <Metric label="Commission Snapshot" value={comm} />
          <Metric label="Open Alerts" value={String(t.openAlerts)} />
        </section>

        <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <Metric label="Brands" value={String(t.brands)} />
          <Metric label="Active SKUs" value={`${t.activeProducts} / ${t.products}`} />
          <Metric label="Verified Suppliers" value={`${t.verifiedSuppliers} / ${t.suppliers}`} />
          <Metric label="Completed Orders" value={String(t.completedOrders)} />
          <Metric label="Manual Review" value={String(t.manualReviewOrders)} />
          <Metric label="Recon Pending" value={String(t.reconciliationPendingEvidence)} />
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Panel title="Configured Commercial Brands">
            {overview.brands.length === 0 ? (
              <EmptyState message="No commercial brands registered. Register DATA HARAKA TZ or another commercial brand via POST /api/v1/commerce/brands." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead className="border-b beyu-muted">
                    <tr>
                      <th className="py-2 pr-3">Code</th>
                      <th className="py-2 pr-3">Brand</th>
                      <th className="py-2 pr-3">Reg.</th>
                      <th className="py-2 pr-3">Licensing</th>
                      <th className="py-2">Mode</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.brands.map((b) => (
                      <tr key={b.id} className="border-b last:border-b-0">
                        <td className="py-2 pr-3 font-mono text-[12px]">{b.code}</td>
                        <td className="py-2 pr-3 font-medium">{b.brandName}</td>
                        <td className="py-2 pr-3">{b.registrationStatus}</td>
                        <td className="py-2 pr-3">{b.licensingStatus}</td>
                        <td className="py-2">
                          <Badge tone={b.isSimulated ? "slate" : "gold"}>
                            {b.isSimulated ? "SIMULATED" : b.operatingStatus}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel title="Open Deduplicated Commercial Alerts">
            {overview.openAlerts.length === 0 ? (
              <EmptyState message="No open alerts. Deduplicated alerts surface low float, ambiguous timeouts, negative margin, and expiring contracts." />
            ) : (
              <ul className="space-y-2 text-[13px]">
                {overview.openAlerts.slice(0, 8).map((a) => (
                  <li key={a.id} className="rounded border p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{a.alertType}</span>
                      <Badge tone={a.severity === "CRITICAL" || a.severity === "HIGH" ? "red" : "slate"}>
                        {a.severity}
                      </Badge>
                    </div>
                    <p className="mt-1 beyu-muted">{a.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <Panel title="Recent Orders (3-Axis Lifecycle)">
          {overview.recentOrders.length === 0 ? (
            <EmptyState message="No commerce orders recorded yet. Create orders through POST /api/v1/commerce/orders with idempotency keys and approved SKUs." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b beyu-muted">
                  <tr>
                    <th className="py-2 pr-3">Order #</th>
                    <th className="py-2 pr-3">Recipient</th>
                    <th className="py-2 pr-3">Order</th>
                    <th className="py-2 pr-3">Payment</th>
                    <th className="py-2 pr-3">Fulfilment</th>
                    <th className="py-2 pr-3">Net Rev</th>
                    <th className="py-2">Gross Profit</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.recentOrders.map((o) => (
                    <tr key={o.id} className="border-b last:border-b-0">
                      <td className="py-2 pr-3 font-mono text-[12px]">{o.orderNumber}</td>
                      <td className="py-2 pr-3 font-mono text-[12px]">{o.recipientMsisdnMasked}</td>
                      <td className="py-2 pr-3">{o.orderStatus}</td>
                      <td className="py-2 pr-3">{o.paymentStatus}</td>
                      <td className="py-2 pr-3">{o.fulfilmentStatus}</td>
                      <td className="py-2 pr-3 tabular-nums">
                        {formatMoneyDisplay(BigInt(o.netRevenueMinor), o.currency)}
                      </td>
                      <td className="py-2 tabular-nums">
                        {formatMoneyDisplay(BigInt(o.grossProfitMinor), o.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Illustrative DATA HARAKA TZ Scenario (SIMULATED)">
          <p className="text-[12px] beyu-muted">{overview.illustrativeScenario.disclaimer}</p>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Metric
              label="Gross Profit (30×10×200×30)"
              value={overview.illustrativeScenario.grossProfitBeforeCostsDisplay}
            />
            <Metric
              label="Net Profit (after illustrative comm.)"
              value={overview.illustrativeScenario.netProfitDisplay}
            />
            <Metric
              label="Vs TZS 1,000,000 Target"
              value={overview.illustrativeScenario.targetAchieved ? "ACHIEVED (SIM)" : "BELOW (SIM)"}
            />
          </div>
          <div className="mt-3">
            <Link href="/os/commerce/simulator" className="text-[13px] font-medium underline">
              Open interactive profitability simulator →
            </Link>
          </div>
        </Panel>
      </div>
    );
  });
}
