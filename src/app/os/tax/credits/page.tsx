import type { Metadata } from "next";
import { desc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { taxCreditClaims, taxEvents } from "@/db/schema";
import { requireAccess } from "@/lib/guard";
import { tenantScopeIds, withTenantDatabaseContext } from "@/lib/tenant-scope";
import { Badge, Denied, EmptyState, Panel, stateTone } from "@/components/brand";
import { CreditClaimForm } from "../../finance/finance-actions";

export const metadata: Metadata = { title: "Tax Credits — Finance OS" };
export const dynamic = "force-dynamic";

/**
 * Credits, withholding and reliefs register. Gross vs withholding vs net vs
 * expense vs recoverable stay distinct; a withheld or input amount is never
 * assumed recoverable. Each claim can exist once per (taxpayer, kind,
 * originating obligation, period) — enforced by the database itself.
 */
export default async function TaxCreditsPage() {
  const access = await requireAccess("finance:tax.read");
  if (!access.allowed) return <Denied reason={access.reason} capability="finance:tax.read" />;
  return withTenantDatabaseContext(access.principal, async () => {
    const scope = await tenantScopeIds(access.principal);
    const rows = await db
      .select()
      .from(taxCreditClaims)
      .where(inArray(taxCreditClaims.tenantId, scope))
      .orderBy(desc(taxCreditClaims.createdAt))
      .limit(100);
    const events = await db
      .select({ id: taxEvents.id, taxType: taxEvents.taxType })
      .from(taxEvents)
      .where(inArray(taxEvents.tenantId, scope))
      .orderBy(desc(taxEvents.createdAt))
      .limit(100);

    return (
      <div className="mx-auto max-w-6xl px-6 py-8">
        <div className="beyu-kicker text-[#b08d1c]">Finance OS · tax integrity</div>
        <h1 className="mt-1 text-2xl font-semibold">Credits, withholding & reliefs</h1>
        <p className="mt-2 max-w-3xl text-[13px] beyu-muted">
          One claim per (taxpayer, kind, originating obligation, period) — a double claim is refused with the
          first claim&rsquo;s identity, never merged. Without eligibility evidence the claim is preserved as a
          DRAFT review object under REQUIRES_AUTHORITY.
        </p>

        <Panel title="Claim a credit" kicker="never assumes recoverability" className="mt-6">
          <CreditClaimForm taxEvents={events} />
        </Panel>

        <Panel title="Register" kicker={`${rows.length} claim(s)`} className="mt-4">
          {rows.length === 0 ? (
            <EmptyState message="No credit claims recorded yet." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11.5px]">
                <thead>
                  <tr className="beyu-muted">
                    <th className="py-2 pr-4">Claim</th>
                    <th className="py-2 pr-4">Kind / origin</th>
                    <th className="py-2 pr-4">Period</th>
                    <th className="py-2 pr-4 text-right">Claimed</th>
                    <th className="py-2 pr-4">Basis</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-t border-[color:var(--beyu-line)]">
                      <td className="py-2 pr-4 font-mono">{r.id}</td>
                      <td className="py-2 pr-4">
                        {r.creditKind}
                        <div className="beyu-muted font-mono">{r.originTaxEventId}</div>
                      </td>
                      <td className="py-2 pr-4">{r.reportingPeriodRef}</td>
                      <td className="py-2 pr-4 text-right font-mono">
                        {r.currency} {r.claimedAmountExact}
                      </td>
                      <td className="py-2 pr-4">
                        <div className="max-w-[220px] truncate" title={r.basisText}>{r.basisText}</div>
                        {r.eligibilityRuleRef ? <div className="beyu-muted">rule {r.eligibilityRuleRef}</div> : null}
                        {r.certificateRef ? <div className="beyu-muted">cert {r.certificateRef}</div> : null}
                      </td>
                      <td className="py-2">
                        <Badge tone={stateTone(r.status)}>{r.status}</Badge>
                      </td>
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
