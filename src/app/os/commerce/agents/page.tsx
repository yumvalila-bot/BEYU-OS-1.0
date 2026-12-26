import Link from "next/link";
import { requireAccess } from "@/lib/guard";
import { withTenantDatabaseContext } from "@/lib/tenant-scope";
import { getDistributionOverview } from "@/lib/distribution/service";
import { formatMoneyDisplay } from "@/lib/commerce/money";
import { Badge, Denied, EmptyState, Metric, Panel } from "@/components/brand";

export const dynamic = "force-dynamic";

export default async function CommerceAgentsPage() {
  const access = await requireAccess("distribution:read", {
    classification: "CONFIDENTIAL",
  });
  if (!access.allowed) {
    return <Denied reason={access.reason} capability="distribution:read" />;
  }

  return withTenantDatabaseContext(access.principal, async () => {
    const overview = await getDistributionOverview(access.principal.tenantId);

    return (
      <div className="space-y-6">
        <header>
          <div className="beyu-kicker text-[#b08d1c]">Enterprise Commerce · Distribution &amp; Agents</div>
          <h1 className="mt-1 text-[26px] font-semibold tracking-tight">
            Agent Network, Commissions &amp; Float Visibility
          </h1>
          <p className="mt-1.5 max-w-3xl text-[13px] beyu-muted">
            Configurable distribution hierarchy (<code>Company → Master Agent → Super Agent → Agent → Customer</code>),
            versioned commission engine, and operational float visibility. Operational float accounts are{" "}
            <strong>never</strong> customer deposit wallets or competing ledgers (
            <code>is_legally_held_customer_funds = false</code>).
          </p>
        </header>

        <nav aria-label="Enterprise Commerce sections" className="flex flex-wrap gap-2 text-[13px]">
          <Link href="/os/commerce" className="rounded border px-3 py-1.5 beyu-muted">Command Centre</Link>
          <Link href="/os/commerce/agents" className="rounded border px-3 py-1.5 font-medium">Agents &amp; Portal</Link>
          <Link href="/os/commerce/telecom" className="rounded border px-3 py-1.5 beyu-muted">Telecom Adapter</Link>
          <Link href="/os/commerce/finance" className="rounded border px-3 py-1.5 beyu-muted">Finance Evidence</Link>
          <Link href="/os/commerce/simulator" className="rounded border px-3 py-1.5 beyu-muted">Profit Simulator</Link>
        </nav>

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="Active Agents" value={`${overview.totals.activeAgents} / ${overview.totals.totalAgents}`} />
          <Metric label="Active Commission Plans" value={String(overview.totals.activePlans)} />
          <Metric
            label="Net Accrued Commissions"
            value={formatMoneyDisplay(BigInt(overview.totals.netAccruedCommissionMinor), "TZS")}
          />
          <Metric label="Pending Settlements" value={String(overview.totals.pendingSettlements)} />
        </section>

        <Panel title="Registered Distribution Agents">
          {overview.agents.length === 0 ? (
            <EmptyState message="No agents registered. Onboard agents via POST /api/v1/distribution/agents with hierarchy cycle checks and SoD verification." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b beyu-muted">
                  <tr>
                    <th className="py-2 pr-3">Code</th>
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Tier</th>
                    <th className="py-2 pr-3">Contact</th>
                    <th className="py-2 pr-3">Verification</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.agents.map((a) => (
                    <tr key={a.id} className="border-b last:border-b-0">
                      <td className="py-2 pr-3 font-mono text-[12px]">{a.agentCode}</td>
                      <td className="py-2 pr-3 font-medium">{a.displayName}</td>
                      <td className="py-2 pr-3">{a.agentTier}</td>
                      <td className="py-2 pr-3 font-mono text-[12px]">{a.contactMsisdnMasked}</td>
                      <td className="py-2 pr-3">{a.verificationStatus}</td>
                      <td className="py-2">
                        <Badge tone={a.status === "ACTIVE" ? "gold" : "slate"}>{a.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Panel title="Operational Float Accounts (Visibility Only)">
            {overview.floatAccounts.length === 0 ? (
              <EmptyState message="No operational float accounts. Tracks supplier prepaid credits and agent operational limits — never legally held customer funds." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead className="border-b beyu-muted">
                    <tr>
                      <th className="py-2 pr-3">Kind</th>
                      <th className="py-2 pr-3">Available</th>
                      <th className="py-2 pr-3">Reserved</th>
                      <th className="py-2">Customer Funds</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.floatAccounts.map((f) => (
                      <tr key={f.id} className="border-b last:border-b-0">
                        <td className="py-2 pr-3">{f.accountKind}</td>
                        <td className="py-2 pr-3 tabular-nums">{formatMoneyDisplay(BigInt(f.availableMinor), f.currency)}</td>
                        <td className="py-2 pr-3 tabular-nums">{formatMoneyDisplay(BigInt(f.reservedMinor), f.currency)}</td>
                        <td className="py-2"><Badge tone="slate">FALSE</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel title="Maker-Checker Settlements">
            {overview.settlements.length === 0 ? (
              <EmptyState message="No settlement packs yet. Every settlement enforces maker-checker separation of duties (approved_by <> requested_by)." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead className="border-b beyu-muted">
                    <tr>
                      <th className="py-2 pr-3">Type</th>
                      <th className="py-2 pr-3">Period</th>
                      <th className="py-2 pr-3">Net</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.settlements.map((s) => (
                      <tr key={s.id} className="border-b last:border-b-0">
                        <td className="py-2 pr-3">{s.settlementType}</td>
                        <td className="py-2 pr-3 font-mono text-[12px]">{s.periodStart} → {s.periodEnd}</td>
                        <td className="py-2 pr-3 tabular-nums">{formatMoneyDisplay(BigInt(s.netAmountMinor), s.currency)}</td>
                        <td className="py-2"><Badge tone={s.status === "APPROVED" ? "gold" : "slate"}>{s.status}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      </div>
    );
  });
}
