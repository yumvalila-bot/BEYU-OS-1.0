import Link from "next/link";
import { requireAccess } from "@/lib/guard";
import { withTenantDatabaseContext } from "@/lib/tenant-scope";
import { getTelecomOverview } from "@/lib/telecom/service";
import { Badge, Denied, EmptyState, Metric, Panel } from "@/components/brand";

export const dynamic = "force-dynamic";

export default async function CommerceTelecomPage() {
  const access = await requireAccess("telecom:read", {
    classification: "CONFIDENTIAL",
  });
  if (!access.allowed) {
    return <Denied reason={access.reason} capability="telecom:read" />;
  }

  return withTenantDatabaseContext(access.principal, async () => {
    const tel = await getTelecomOverview(access.principal.tenantId);

    return (
      <div className="space-y-6">
        <header>
          <div className="beyu-kicker text-[#b08d1c]">Enterprise Commerce · Telecom Fulfilment Adapter</div>
          <h1 className="mt-1 text-[26px] font-semibold tracking-tight">
            Telecom Providers, Policies &amp; Fulfilment Guard
          </h1>
          <p className="mt-1.5 max-w-3xl text-[13px] beyu-muted">
            Provider-neutral vertical adapter (NOT a <code>TELECOM_OS</code>). Real operator fulfilment is{" "}
            <strong>DISABLED BY DEFAULT</strong> until executed contracts, licensing assessments, credential
            env-var references, and independent approvals satisfy the Postgres gate CHECK constraint. No SIM
            rotation or limit circumvention is implemented.
          </p>
        </header>

        <nav aria-label="Enterprise Commerce sections" className="flex flex-wrap gap-2 text-[13px]">
          <Link href="/os/commerce" className="rounded border px-3 py-1.5 beyu-muted">Command Centre</Link>
          <Link href="/os/commerce/agents" className="rounded border px-3 py-1.5 beyu-muted">Agents &amp; Portal</Link>
          <Link href="/os/commerce/telecom" className="rounded border px-3 py-1.5 font-medium">Telecom Adapter</Link>
          <Link href="/os/commerce/finance" className="rounded border px-3 py-1.5 beyu-muted">Finance Evidence</Link>
          <Link href="/os/commerce/simulator" className="rounded border px-3 py-1.5 beyu-muted">Profit Simulator</Link>
        </nav>

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Metric
            label="Real Fulfilment Enabled"
            value={tel.realFulfilmentAnyEnabled ? "CHECK APPROVALS" : "FALSE (SAFE DEFAULT)"}
          />
          <Metric label="Registered Providers" value={String(tel.providers.length)} />
          <Metric label="Ambiguous / Manual Review" value={String(tel.ambiguousPendingReview)} />
        </section>

        <Panel title="Telecom Provider Integration States">
          {tel.providers.length === 0 ? (
            <EmptyState message="Provider catalogue not initialized. Call POST /api/v1/telecom/providers with action INIT_CATALOGUE to register MOCK_TELECOM_SANDBOX and unconfigured TZ operator placeholders." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b beyu-muted">
                  <tr>
                    <th className="py-2 pr-3">Provider</th>
                    <th className="py-2 pr-3">State</th>
                    <th className="py-2 pr-3">Mock</th>
                    <th className="py-2 pr-3">Contract</th>
                    <th className="py-2 pr-3">Licensing</th>
                    <th className="py-2">Real Enabled</th>
                  </tr>
                </thead>
                <tbody>
                  {tel.providers.map((p) => (
                    <tr key={p.id} className="border-b last:border-b-0">
                      <td className="py-2 pr-3 font-mono text-[12px]">{p.providerCode}</td>
                      <td className="py-2 pr-3"><Badge tone={p.integrationState === "VERIFIED" ? "gold" : "slate"}>{p.integrationState}</Badge></td>
                      <td className="py-2 pr-3">{p.isMock ? "YES" : "NO"}</td>
                      <td className="py-2 pr-3">{p.contractStatus}</td>
                      <td className="py-2 pr-3">{p.licensingAssessmentStatus}</td>
                      <td className="py-2">{p.realFulfilmentEnabled ? "YES" : "NO"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Operator Policy Rules (Source-Attributed)">
          {tel.policies.length === 0 ? (
            <EmptyState message="No operator policies recorded. Record consumer examples (UNVERIFIED_EXAMPLE) separately from verified commercial contract or regulatory rules." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b beyu-muted">
                  <tr>
                    <th className="py-2 pr-3">Operator</th>
                    <th className="py-2 pr-3">Rule</th>
                    <th className="py-2 pr-3">Scope</th>
                    <th className="py-2 pr-3">Approval</th>
                    <th className="py-2">Effective</th>
                  </tr>
                </thead>
                <tbody>
                  {tel.policies.map((r) => (
                    <tr key={r.id} className="border-b last:border-b-0">
                      <td className="py-2 pr-3 font-mono text-[12px]">{r.operatorCode}</td>
                      <td className="py-2 pr-3">{r.ruleName}</td>
                      <td className="py-2 pr-3">{r.policyScope}</td>
                      <td className="py-2 pr-3"><Badge tone={r.approvalStatus === "APPROVED" ? "gold" : "slate"}>{r.approvalStatus}</Badge></td>
                      <td className="py-2 font-mono text-[12px]">{r.effectiveFrom}</td>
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
