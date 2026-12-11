import type { Metadata } from "next";
import { desc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { businessEvents, taxEvents } from "@/db/schema";
import { requireAccess } from "@/lib/guard";
import { tenantScopeIds, withTenantDatabaseContext } from "@/lib/tenant-scope";
import { Badge, Denied, EmptyState, Panel, stateTone } from "@/components/brand";
import { TaxEventDraftForm, TaxEventStatusForm } from "../../finance/finance-actions";

export const metadata: Metadata = { title: "Tax Events — Finance OS" };
export const dynamic = "force-dynamic";

/**
 * The tax-event register: every row is a legally distinct obligation identity
 * (taxpayer, jurisdiction incl. TZ Mainland vs Zanzibar, tax type, business
 * event, tax point). Statuses that claim filing or settlement appear only with
 * the evidence they name — nothing here is ever marked filed or settled
 * without it.
 */
export default async function TaxEventsPage() {
  const access = await requireAccess("finance:tax.read");
  if (!access.allowed) return <Denied reason={access.reason} capability="finance:tax.read" />;
  return withTenantDatabaseContext(access.principal, async () => {
    const scope = await tenantScopeIds(access.principal);
    const rows = await db
      .select()
      .from(taxEvents)
      .where(inArray(taxEvents.tenantId, scope))
      .orderBy(desc(taxEvents.createdAt))
      .limit(100);
    const events = await db
      .select({ id: businessEvents.id, eventType: businessEvents.eventType })
      .from(businessEvents)
      .where(inArray(businessEvents.tenantId, scope))
      .orderBy(desc(businessEvents.createdAt))
      .limit(100);

    return (
      <div className="mx-auto max-w-6xl px-6 py-8">
        <div className="beyu-kicker text-[#b08d1c]">Finance OS · tax integrity</div>
        <h1 className="mt-1 text-2xl font-semibold">Tax-event register</h1>
        <p className="mt-2 max-w-3xl text-[13px] beyu-muted">
          Jurisdiction-aware obligations with separate identities from business events and journals. Mainland
          Tanzania and Zanzibar are distinct jurisdictions. No rate or treatment is ever invented: without a
          versioned rule or explicit authority the engine answers REQUIRES_AUTHORITY.
        </p>

        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <Panel title="Record a draft tax event" kicker="against an approved business event">
            <TaxEventDraftForm businessEvents={events} />
          </Panel>
          <Panel title="Record filing / payment status" kicker="evidence-backed — submit/receipt capabilities enforced per act">
            {rows.length === 0 ? (
              <EmptyState message="No tax events yet." />
            ) : (
              <div className="grid gap-4">
                <details open>
                  <summary className="cursor-pointer text-[12px] font-semibold">
                    {rows[0].id} — {rows[0].taxType}
                  </summary>
                  <div className="mt-3">
                    <TaxEventStatusForm taxEventId={rows[0].id} />
                  </div>
                </details>
                <p className="text-[11px] beyu-muted">
                  Status forms for other obligations: open the register row below and use its ID in the same
                  governed flow (every act re-authorizes server-side).
                </p>
              </div>
            )}
          </Panel>
        </div>

        <Panel title="Register" kicker={`${rows.length} obligation(s)`} className="mt-4">
          {rows.length === 0 ? (
            <EmptyState message="No tax events recorded yet." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11.5px]">
                <thead>
                  <tr className="beyu-muted">
                    <th className="py-2 pr-4">Obligation</th>
                    <th className="py-2 pr-4">Jurisdiction</th>
                    <th className="py-2 pr-4">Period</th>
                    <th className="py-2 pr-4 text-right">Base / Amount</th>
                    <th className="py-2 pr-4">Rule / authority</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2">Evidence</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-t border-[color:var(--beyu-line)]">
                      <td className="py-2 pr-4">
                        <div className="font-mono">{r.id}</div>
                        <div>
                          {r.taxType} · {r.taxableEventClassification}
                        </div>
                        <div className="beyu-muted">event {r.businessEventId}</div>
                      </td>
                      <td className="py-2 pr-4">
                        {r.jurisdictionCode}
                        {r.subnationalJurisdiction ? ` · ${r.subnationalJurisdiction}` : ""}
                      </td>
                      <td className="py-2 pr-4">
                        {r.reportingPeriodRef}
                        <div className="beyu-muted">tax point {r.taxPointDate}</div>
                      </td>
                      <td className="py-2 pr-4 text-right font-mono">
                        {r.currency} {r.taxBaseExact}
                        <div>
                          {r.currency} {r.taxAmountExact}
                        </div>
                      </td>
                      <td className="py-2 pr-4">
                        {r.rateRuleId ? (
                          <div>
                            {r.rateRuleId} v{r.rateRuleVersion}
                          </div>
                        ) : null}
                        {r.authorityRef ? <div className="text-amber-600">authority {r.authorityRef}</div> : null}
                        {!r.rateRuleId && !r.authorityRef ? <Badge tone="amber">REQUIRES_AUTHORITY</Badge> : null}
                      </td>
                      <td className="py-2 pr-4">
                        <div className="flex flex-wrap gap-1">
                          <Badge tone={stateTone(r.filingStatus)}>{r.filingStatus}</Badge>
                          <Badge tone={stateTone(r.paymentStatus)}>{r.paymentStatus}</Badge>
                          <Badge tone={stateTone(r.reconciliationStatus)}>{r.reconciliationStatus}</Badge>
                        </div>
                      </td>
                      <td className="py-2">
                        {r.certificateRef || r.paymentRef || r.assessmentRef || r.returnRef ? (
                          <div className="font-mono text-[10.5px]">
                            {r.certificateRef ? `cert ${r.certificateRef}` : ""}
                            {r.paymentRef ? ` pay ${r.paymentRef}` : ""}
                            {r.assessmentRef ? ` assess ${r.assessmentRef}` : ""}
                            {r.returnRef ? ` return ${r.returnRef}` : ""}
                          </div>
                        ) : (
                          <span className="beyu-muted">none claimed</span>
                        )}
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
