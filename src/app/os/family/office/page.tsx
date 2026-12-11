import type { Metadata } from "next";
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { familyOfficeDelegations, familyOfficeTasks, legalEntities, parties, users } from "@/db/schema";
import { requireAccess } from "@/lib/guard";
import { tenantScopeIds, withTenantDatabaseContext } from "@/lib/tenant-scope";
import { Badge, Denied, EmptyState, Panel, stateTone } from "@/components/brand";
import { DelegationForms, RevokeDelegationButton, TaskRequestForm, TaskTransitionForm } from "./office-actions";

export const metadata: Metadata = { title: "Family Office — BEYU OS" };
export const dynamic = "force-dynamic";

/**
 * Family Office coordination dashboard. The Family Office is a shared
 * coordination capability — it never owns Trust or company assets, never
 * auto-charges the Trust, and every delegation carries its source, scope,
 * period, responsible person and revocation path. All states below are the
 * governed register's own states; nothing here claims an approval the
 * lifecycle has not recorded.
 */
export default async function FamilyOfficeDashboardPage() {
  const access = await requireAccess("familyoffice:task.read");
  if (!access.allowed) return <Denied reason={access.reason} capability="familyoffice:task.read" />;
  return withTenantDatabaseContext(access.principal, async () => {
    const scope = await tenantScopeIds(access.principal);
    const tasks = await db
      .select()
      .from(familyOfficeTasks)
      .where(inArray(familyOfficeTasks.tenantId, scope))
      .orderBy(desc(familyOfficeTasks.createdAt))
      .limit(100);
    const delegations = await db
      .select()
      .from(familyOfficeDelegations)
      .where(inArray(familyOfficeDelegations.tenantId, scope))
      .orderBy(desc(familyOfficeDelegations.createdAt))
      .limit(100);
    const entities = await db
      .select({ id: legalEntities.id, code: legalEntities.code })
      .from(legalEntities)
      .where(inArray(legalEntities.tenantId, scope))
      .orderBy(legalEntities.code);
    const tenantUsers = await db
      .select({ id: users.id, partyId: users.partyId })
      .from(users)
      .where(inArray(users.primaryTenantId, scope))
      .limit(200);
    const partyRows = tenantUsers.length
      ? await db
          .select({ id: parties.id, name: parties.displayName })
          .from(parties)
          .where(inArray(parties.id, tenantUsers.map((u) => u.partyId)))
          .orderBy(parties.displayName)
      : [];

    const openTasks = tasks.filter((t) => t.status !== "CLOSED" && t.status !== "REJECTED");
    const pendingAuthority = tasks.filter((t) => t.status === "VERIFY_AUTHORITY");
    const expensesNoPayer = tasks.filter((t) => t.taskKind === "EXPENSE" && !t.legalPayerEntityId);
    const activeDelegations = delegations.filter((d) => d.status === "ACTIVE");

    return (
      <div className="mx-auto max-w-6xl px-6 py-8">
        <div className="beyu-kicker text-[#b08d1c]">Shared coordination capability</div>
        <h1 className="mt-1 text-2xl font-semibold">Family Office dashboard</h1>
        <p className="mt-2 max-w-3xl text-[13px] beyu-muted">
          Coordination only — the Family Office never owns Trust or company assets and never replaces
          trustees, boards or advisers. Expense tasks name their legal payer; authority is verified by
          recorded reference and never inferred from a title or relationship.
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <Panel title="Open tasks" kicker="governed lifecycle">
            <div className="text-2xl font-semibold">{openTasks.length}</div>
            <div className="text-[11px] beyu-muted">{pendingAuthority.length} awaiting authority verification</div>
          </Panel>
          <Panel title="Active delegations" kicker="source · scope · period · revocation path">
            <div className="text-2xl font-semibold">{activeDelegations.length}</div>
            <div className="text-[11px] beyu-muted">
              {delegations.filter((d) => d.status === "REVOKED").length} revoked (records retained)
            </div>
          </Panel>
          <Panel title="Validation exceptions" kicker="never silently auto-resolved">
            <div className="text-2xl font-semibold">{expensesNoPayer.length}</div>
            <div className="text-[11px] beyu-muted">expense task(s) missing a named legal payer</div>
          </Panel>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Panel title="Request a task" kicker="creation alone grants nothing">
            <TaskRequestForm entities={entities} />
          </Panel>
          <Panel title="Record a delegation" kicker="authority is referenced, never inferred">
            <DelegationForms parties={partyRows} />
          </Panel>
        </div>

        <Panel title="Task register" kicker={`${tasks.length} task(s) — transitions are append-only`} className="mt-4">
          {tasks.length === 0 ? (
            <EmptyState message="No Family Office tasks recorded yet." />
          ) : (
            <div className="grid gap-4">
              {tasks.map((t) => (
                <div key={t.id} className="rounded-lg border border-[color:var(--beyu-line)] px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[13px] font-semibold">{t.title}</div>
                      <div className="text-[11px] beyu-muted">
                        {t.taskKind} · priority {t.priority} · requested by {t.requesterPartyId}
                        {t.assigneePartyId ? ` · assigned ${t.assigneePartyId}` : ""}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={stateTone(t.status)}>{t.status}</Badge>
                      {t.approvalRequired ? <Badge tone="amber">approval required</Badge> : null}
                      {t.taskKind === "EXPENSE" ? (
                        t.legalPayerEntityId ? (
                          <Badge tone="green">payer named</Badge>
                        ) : (
                          <Badge tone="red">PAYER_REQUIRED</Badge>
                        )
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-1 max-w-3xl text-[11.5px] beyu-muted">{t.description}</div>
                  <div className="mt-1 text-[10.5px] beyu-muted">
                    {t.authorityRef ? `authority ${t.authorityRef}` : "no authority recorded yet"}
                    {t.evidenceDocumentIds && (t.evidenceDocumentIds as string[]).length
                      ? ` · evidence ${(t.evidenceDocumentIds as string[]).join(", ")}`
                      : ""}
                    {t.approvedByPartyId ? ` · approved by ${t.approvedByPartyId}` : ""}
                    {t.closeNote ? ` · close note: ${t.closeNote}` : ""}
                  </div>
                  {t.status !== "CLOSED" && t.status !== "REJECTED" ? (
                    <TaskTransitionForm taskId={t.id} current={t.status} />
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Delegations" kicker="every delegation has a revocation path" className="mt-4">
          {delegations.length === 0 ? (
            <EmptyState message="No task delegations recorded." />
          ) : (
            <div className="grid gap-4">
              {delegations.map((d) => (
                <div key={d.id} className="rounded-lg border border-[color:var(--beyu-line)] px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[12.5px] font-semibold">{d.scopeText}</div>
                      <div className="text-[11px] beyu-muted">
                        source {d.sourceAuthorityRef} · responsible {d.responsiblePartyId}
                        {d.startsAt ? ` · from ${d.startsAt}` : ""}
                        {d.endsAt ? ` · to ${d.endsAt}` : ""}
                      </div>
                    </div>
                    <Badge tone={stateTone(d.status)}>{d.status}</Badge>
                  </div>
                  {d.status === "ACTIVE" ? <RevokeDelegationButton delegationId={d.id} /> : null}
                  {d.status === "REVOKED" ? (
                    <div className="mt-1 text-[10.5px] beyu-muted">
                      revoked by {d.revokedByPartyId} at {d.revokedAt}
                      {d.revocationReason ? ` — ${d.revocationReason}` : ""}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    );
  });
}
