import { desc, eq, inArray } from "drizzle-orm";
import { requireAccess } from "@/lib/guard";
import { tenantScopeIds, withTenantDatabaseContext } from "@/lib/tenant-scope";
import { db } from "@/db";
import {
  cashWaterfallRuns,
  investmentDistributionRuns,
  privateFunds,
} from "@/db/schema";
import { Denied, EmptyState, Metric, Panel } from "@/components/brand";

export const dynamic = "force-dynamic";

function minor(value: string | null): string {
  if (value === null) return "—";
  return new Intl.NumberFormat("en").format(Number(value));
}

/**
 * Waterfalls — the two mandated engines surfaced read-only:
 * Enterprise Cash Waterfall and Investment & Distribution Waterfall.
 *
 * This surface CALCULATES and RECORDS nothing by itself: it shows governed
 * runs and their approvals. A calculation is not a payment authorization; a
 * forecast can never authorize a payment; no view here posts a journal
 * (CAP_POSTING stays locked).
 */
export default async function WaterfallsPage() {
  const access = await requireAccess("finance:cash.read", {
    classification: "HIGHLY_RESTRICTED",
  });
  if (!access.allowed) {
    return <Denied reason={access.reason} capability="finance:cash.read" />;
  }

  return withTenantDatabaseContext(access.principal, async () => {
    const tenantIds = await tenantScopeIds(access.principal);
    const cashRuns = await db
      .select()
      .from(cashWaterfallRuns)
      .where(inArray(cashWaterfallRuns.tenantId, tenantIds))
      .orderBy(desc(cashWaterfallRuns.asOf))
      .limit(25);
    const distRuns = await db
      .select()
      .from(investmentDistributionRuns)
      .where(inArray(investmentDistributionRuns.tenantId, tenantIds))
      .orderBy(desc(investmentDistributionRuns.calculatedAt))
      .limit(25);
    const funds = await db.select().from(privateFunds).where(inArray(privateFunds.tenantId, tenantIds));
    const fundName = (id: string) => funds.find((f) => f.id === id)?.name ?? id;

    return (
      <div className="space-y-6">
        <header>
          <div className="beyu-kicker text-[#b08d1c]">Finance OS · Waterfalls</div>
          <h1 className="mt-1 text-[26px] font-semibold tracking-tight">
            Cash and Distribution Waterfalls
          </h1>
          <p className="mt-1.5 max-w-3xl text-[13px] beyu-muted">
            Governed, reproducible calculations over classified cash registers and realized
            investment proceeds. Every rate comes from approved agreements and referenced tax
            rules; nothing is hardcoded. A calculation is never a payment authorization —
            releases require the six-role governance quorum and post no journal.
          </p>
        </header>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric label="Cash waterfall runs" value={String(cashRuns.length)} sub="reproducible, input-hashed" tone="gold" />
          <Metric label="Distribution runs" value={String(distRuns.length)} sub="calculation ≠ authorization" />
          <Metric label="Released for execution" value={String(distRuns.filter((r) => r.calculationStatus === "RELEASED_FOR_EXECUTION").length)} sub="six-role quorum satisfied" />
          <Metric label="Funds in scope" value={String(funds.length)} sub="private-capital registers" />
        </div>

        <Panel kicker="Engine A" title="Enterprise Cash Waterfall runs">
          {cashRuns.length === 0 ? (
            <EmptyState message="No cash waterfall runs yet — runs appear here once classified cash positions, obligations and an approved allocation policy exist." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="beyu-muted text-left">
                    <th className="py-1.5 pr-4 font-medium">As of</th>
                    <th className="py-1.5 pr-4 font-medium">Entity</th>
                    <th className="py-1.5 pr-4 font-medium">Available</th>
                    <th className="py-1.5 pr-4 font-medium">Allocated</th>
                    <th className="py-1.5 pr-4 font-medium">Distributable</th>
                    <th className="py-1.5 pr-4 font-medium">Status</th>
                    <th className="py-1.5 pr-4 font-medium">Engine / hash</th>
                  </tr>
                </thead>
                <tbody>
                  {cashRuns.map((r) => (
                    <tr key={r.id} className="border-t border-[color:var(--beyu-line)]">
                      <td className="py-1.5 pr-4">{r.asOf}</td>
                      <td className="py-1.5 pr-4">{r.legalEntityId}</td>
                      <td className="py-1.5 pr-4">{minor(r.availableLiquidityMinor)} {r.currency}</td>
                      <td className="py-1.5 pr-4">{minor(r.allocatedMinor)}</td>
                      <td className="py-1.5 pr-4">{minor(r.eligibleDistributableMinor)}</td>
                      <td className="py-1.5 pr-4">{r.status}</td>
                      <td className="py-1.5 pr-4 font-mono text-[11px]">
                        {r.engineVersion} · {(r.reproducibilityHash ?? "").slice(0, 12)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel kicker="Engine B" title="Investment & Distribution Waterfall runs">
          {distRuns.length === 0 ? (
            <EmptyState message="No distribution runs yet — runs appear here once ACTIVE agreement terms and realized proceeds exist. Calculations alone never release cash." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="beyu-muted text-left">
                    <th className="py-1.5 pr-4 font-medium">Fund</th>
                    <th className="py-1.5 pr-4 font-medium">Eligible proceeds</th>
                    <th className="py-1.5 pr-4 font-medium">Allocated</th>
                    <th className="py-1.5 pr-4 font-medium">Carry</th>
                    <th className="py-1.5 pr-4 font-medium">Status</th>
                    <th className="py-1.5 pr-4 font-medium">Engine / hash</th>
                  </tr>
                </thead>
                <tbody>
                  {distRuns.map((r) => (
                    <tr key={r.id} className="border-t border-[color:var(--beyu-line)]">
                      <td className="py-1.5 pr-4">{fundName(r.fundId)}</td>
                      <td className="py-1.5 pr-4">{minor(r.eligibleProceedsMinor)} {r.currency}</td>
                      <td className="py-1.5 pr-4">{minor(r.totalAllocatedMinor)}</td>
                      <td className="py-1.5 pr-4">{minor(r.totalCarryMinor)}</td>
                      <td className="py-1.5 pr-4">{r.calculationStatus}</td>
                      <td className="py-1.5 pr-4 font-mono text-[11px]">
                        {r.engineVersion} · {(r.reproducibilityHash ?? "").slice(0, 12)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel kicker="Boundaries" title="What this surface does not do">
          <ul className="list-disc pl-5 text-[12.5px] beyu-muted space-y-1">
            <li>A calculation is not a payment authorization — release requires Finance, Tax, Legal, Investment, Entity Management and Treasury reviews by distinct principals.</li>
            <li>Forecasts never authorize payments and never create actual entries.</li>
            <li>No journal is posted here: CAP_POSTING remains locked and fail-closed.</li>
            <li>NOELIA / HIVE is advisory only and holds none of these approvals.</li>
          </ul>
        </Panel>
      </div>
    );
  });
}
