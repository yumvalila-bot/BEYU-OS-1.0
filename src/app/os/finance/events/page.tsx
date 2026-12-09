import type { Metadata } from "next";
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { businessEvents, eventStatusHistory, legalEntities } from "@/db/schema";
import { requireAccess } from "@/lib/guard";
import { tenantScopeIds, withTenantDatabaseContext } from "@/lib/tenant-scope";
import { Badge, Denied, EmptyState, Panel, stateTone } from "@/components/brand";
import { EventCaptureForm } from "../finance-actions";

export const metadata: Metadata = { title: "Business Events — Finance OS" };
export const dynamic = "force-dynamic";

/**
 * The business-event register — the single authoritative capture point.
 * Capture is once; every downstream register synchronizes from here and a
 * register update never creates another taxable event. Nothing on this page
 * posts to the GL: CAP_POSTING stays locked behind the locked posting gate.
 */
export default async function BusinessEventsPage() {
  const access = await requireAccess("finance:ledger.read");
  if (!access.allowed) return <Denied reason={access.reason} capability="finance:ledger.read" />;
  return withTenantDatabaseContext(access.principal, async () => {
    const scope = await tenantScopeIds(access.principal);
    const rows = await db
      .select()
      .from(businessEvents)
      .where(inArray(businessEvents.tenantId, scope))
      .orderBy(desc(businessEvents.createdAt))
      .limit(100);
    const entities = await db
      .select({ id: legalEntities.id, code: legalEntities.code })
      .from(legalEntities)
      .where(inArray(legalEntities.tenantId, scope))
      .orderBy(legalEntities.code);
    const history = rows.length
      ? await db
          .select()
          .from(eventStatusHistory)
          .where(eq(eventStatusHistory.domain, "BUSINESS_EVENT"))
          .orderBy(desc(eventStatusHistory.createdAt))
          .limit(20)
      : [];

    return (
      <div className="mx-auto max-w-6xl px-6 py-8">
        <div className="beyu-kicker text-[#b08d1c]">Finance OS · capture once</div>
        <h1 className="mt-1 text-2xl font-semibold">Business event register</h1>
        <p className="mt-2 max-w-3xl text-[13px] beyu-muted">
          Every business event is captured exactly once from its source system and synchronized to every
          authorized register from here. Capture is <strong>not</strong> journal posting and never creates a
          second taxable event by itself.
        </p>

        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <Panel title="Capture a business event" kicker="idempotent — a replay returns the original record">
            <EventCaptureForm entities={entities} />
          </Panel>
          <Panel title="Recent status history" kicker="append-only transition ledger">
            {history.length === 0 ? (
              <EmptyState message="No transitions recorded yet." />
            ) : (
              <ul className="space-y-2">
                {history.map((h) => (
                  <li key={h.id} className="rounded-lg border border-[color:var(--beyu-line)] px-3 py-2 text-[11.5px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono">{h.eventId}</span>
                      <Badge tone={stateTone(h.toStatus)}>{h.toStatus}</Badge>
                    </div>
                    <div className="beyu-muted">
                      {h.fromStatus ?? "(new)"} → {h.toStatus} · {h.actorPartyId} · {h.createdAt}
                      {h.reason ? ` · ${h.reason}` : ""}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <Panel title="Register" kicker={`${rows.length} event(s)`} className="mt-4">
          {rows.length === 0 ? (
            <EmptyState message="No business events captured yet — the register fills from the capture form above." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11.5px]">
                <thead>
                  <tr className="beyu-muted">
                    <th className="py-2 pr-4">Event</th>
                    <th className="py-2 pr-4">Source identity</th>
                    <th className="py-2 pr-4">Entity</th>
                    <th className="py-2 pr-4">Dates</th>
                    <th className="py-2 pr-4 text-right">Amount</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2">Lineage</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-t border-[color:var(--beyu-line)]">
                      <td className="py-2 pr-4">
                        <div className="font-mono">{r.id}</div>
                        <div>{r.eventType}</div>
                      </td>
                      <td className="py-2 pr-4">
                        {r.sourceSystem} / {r.sourceRecordId}
                      </td>
                      <td className="py-2 pr-4 font-mono">{r.legalEntityId}</td>
                      <td className="py-2 pr-4">
                        <div>event {r.eventDate}</div>
                        <div>acct {r.accountingDate}</div>
                        {r.taxPointDate ? <div>tax point {r.taxPointDate}</div> : null}
                      </td>
                      <td className="py-2 pr-4 text-right font-mono">
                        {r.currency} {r.amountExact}
                      </td>
                      <td className="py-2 pr-4">
                        <Badge tone={stateTone(r.status)}>{r.status}</Badge>
                        <div className="beyu-muted">v{r.version}</div>
                      </td>
                      <td className="py-2">
                        {r.supersedesEventId ? (
                          <div className="text-amber-600">supersedes {r.supersedesEventId}</div>
                        ) : (
                          <span className="beyu-muted">original</span>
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
