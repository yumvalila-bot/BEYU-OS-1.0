import Link from "next/link";
import { requireAccess } from "@/lib/guard";
import { withTenantDatabaseContext } from "@/lib/tenant-scope";
import { listCommerceEvidence } from "@/lib/commerce/service";
import { formatMoneyDisplay } from "@/lib/commerce/money";
import { Badge, Denied, EmptyState, Metric, Panel } from "@/components/brand";

export const dynamic = "force-dynamic";

export default async function CommerceFinanceEvidencePage() {
  const access = await requireAccess("commerce:evidence.read", {
    classification: "CONFIDENTIAL",
  });
  if (!access.allowed) {
    return <Denied reason={access.reason} capability="commerce:evidence.read" />;
  }

  return withTenantDatabaseContext(access.principal, async () => {
    const evidence = await listCommerceEvidence(access.principal.tenantId);
    const pendingCount = evidence.filter((e) => e.reconciliationStatus === "RECONCILIATION_REQUIRED").length;
    const allNonPosting = evidence.every((e) => !e.journalsPosted);

    return (
      <div className="space-y-6">
        <header>
          <div className="beyu-kicker text-[#b08d1c]">Enterprise Commerce · Finance OS Handoff</div>
          <h1 className="mt-1 text-[26px] font-semibold tracking-tight">
            Commercial Financial Evidence &amp; Reconciliation
          </h1>
          <p className="mt-1.5 max-w-3xl text-[13px] beyu-muted">
            Operational evidence emitted for Finance OS review. <strong>Zero journals are posted here</strong>:
            <code>journals_posted = false</code> is enforced structurally by PostgreSQL CHECK constraint and{" "}
            <strong>CAP_POSTING</strong> remains LOCKED.
          </p>
        </header>

        <nav aria-label="Enterprise Commerce sections" className="flex flex-wrap gap-2 text-[13px]">
          <Link href="/os/commerce" className="rounded border px-3 py-1.5 beyu-muted">Command Centre</Link>
          <Link href="/os/commerce/agents" className="rounded border px-3 py-1.5 beyu-muted">Agents &amp; Portal</Link>
          <Link href="/os/commerce/telecom" className="rounded border px-3 py-1.5 beyu-muted">Telecom Adapter</Link>
          <Link href="/os/commerce/finance" className="rounded border px-3 py-1.5 font-medium">Finance Evidence</Link>
          <Link href="/os/commerce/simulator" className="rounded border px-3 py-1.5 beyu-muted">Profit Simulator</Link>
        </nav>

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Metric label="Evidence Rows" value={String(evidence.length)} />
          <Metric label="Reconciliation Required" value={String(pendingCount)} />
          <Metric label="CAP_POSTING / Non-Posting" value={allNonPosting ? "LOCKED · 0 POSTED" : "VIOLATION"} />
        </section>

        <Panel title="Non-Posting Evidence Queue">
          {evidence.length === 0 ? (
            <EmptyState message="No financial evidence recorded yet. Fulfilled orders, refunds, and commission accruals automatically emit RECONCILIATION_REQUIRED evidence rows." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b beyu-muted">
                  <tr>
                    <th className="py-2 pr-3">Kind</th>
                    <th className="py-2 pr-3">Direction</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2 pr-3">Epistemic</th>
                    <th className="py-2 pr-3">Reconciliation</th>
                    <th className="py-2">Posted</th>
                  </tr>
                </thead>
                <tbody>
                  {evidence.map((e) => (
                    <tr key={e.id} className="border-b last:border-b-0">
                      <td className="py-2 pr-3 font-medium">{e.evidenceKind}</td>
                      <td className="py-2 pr-3">{e.direction}</td>
                      <td className="py-2 pr-3 tabular-nums">{formatMoneyDisplay(BigInt(e.amountMinor), e.currency)}</td>
                      <td className="py-2 pr-3"><Badge tone="slate">{e.epistemicClass}</Badge></td>
                      <td className="py-2 pr-3">{e.reconciliationStatus}</td>
                      <td className="py-2"><Badge tone="slate">{e.journalsPosted ? "TRUE" : "FALSE"}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    );
  });
}
