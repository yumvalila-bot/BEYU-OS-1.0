import type { Metadata } from "next";
import { desc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { duplicateTaxReviews } from "@/db/schema";
import { requireAccess } from "@/lib/guard";
import { tenantScopeIds, withTenantDatabaseContext } from "@/lib/tenant-scope";
import { Badge, Denied, EmptyState, Panel, stateTone } from "@/components/brand";
import { DuplicateDetectButton, DuplicateResolveForm } from "../../finance/finance-actions";

export const metadata: Metadata = { title: "Duplicate Exceptions — Finance OS" };
export const dynamic = "force-dynamic";

/**
 * The duplicate-exception queue. Detection is explainable and non-destructive:
 * identity overlap at the same tax point ranks HIGH; amount/period similarity
 * alone ranks MEDIUM and is a signal only — it never suppresses an obligation.
 * Every resolution records who and why; both candidate records survive the
 * decision. Nothing here can delete or merge a tax event.
 */
export default async function TaxDuplicatesPage() {
  const access = await requireAccess("finance:tax.read");
  if (!access.allowed) return <Denied reason={access.reason} capability="finance:tax.read" />;
  return withTenantDatabaseContext(access.principal, async () => {
    const scope = await tenantScopeIds(access.principal);
    const rows = await db
      .select()
      .from(duplicateTaxReviews)
      .where(inArray(duplicateTaxReviews.tenantId, scope))
      .orderBy(desc(duplicateTaxReviews.detectedAt))
      .limit(100);
    const open = rows.filter((r) => r.status === "OPEN");

    return (
      <div className="mx-auto max-w-6xl px-6 py-8">
        <div className="beyu-kicker text-[#b08d1c]">Finance OS · tax integrity</div>
        <h1 className="mt-1 text-2xl font-semibold">Duplicate-exception queue</h1>
        <p className="mt-2 max-w-3xl text-[13px] beyu-muted">
          A suspected duplicate is queued for authorized human resolution — never silently deleted, merged or
          suppressed. Resolving requires the specialist review capability and a recorded rationale.
        </p>

        <Panel
          title="Detection"
          kicker="explainable match basis + confidence — amount/date similarity is a signal, never proof"
          className="mt-6"
          action={access.allowed ? <DuplicateDetectButton /> : undefined}
        >
          {rows.length === 0 ? (
            <EmptyState message="No duplicate suspicions recorded. Run a scan to populate the queue." />
          ) : (
            <div className="grid gap-4">
              {rows.map((r) => (
                <div key={r.id} className="rounded-lg border border-[color:var(--beyu-line)] px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-mono text-[11.5px]">{r.id}</div>
                    <div className="flex items-center gap-2">
                      <Badge tone={r.confidence === "HIGH" ? "red" : "amber"}>{r.confidence}</Badge>
                      <Badge tone={stateTone(r.status)}>{r.status}</Badge>
                    </div>
                  </div>
                  <div className="mt-1 text-[11.5px]">
                    <div>
                      <strong>Match basis:</strong> {JSON.stringify(r.matchBasis)}
                    </div>
                    <div className="beyu-muted">
                      <strong>Rule basis:</strong> {r.ruleBasis} · detected by {r.detectedBy} · {r.detectedAt}
                    </div>
                    <div className="mt-1 font-mono text-[10.5px]">
                      candidates: {(Array.isArray(r.candidateRefs) ? (r.candidateRefs as string[]) : []).join(" ↔ ") || "(none)"}
                    </div>
                    {r.resolvedBy ? (
                      <div className="mt-1 text-emerald-700 dark:text-emerald-300">
                        resolved by {r.resolvedBy} · {r.resolvedAt} — {r.resolutionNote}
                      </div>
                    ) : null}
                  </div>
                  {r.status === "OPEN" ? (
                    <div className="mt-3">
                      <DuplicateResolveForm reviewId={r.id} />
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </Panel>

        <p className="mt-4 text-[11px] beyu-muted">
          {open.length} open exception(s) awaiting human resolution. Both sides of every pair remain in the
          tax-event register regardless of the decision — a resolution explains, it never erases.
        </p>
      </div>
    );
  });
}
