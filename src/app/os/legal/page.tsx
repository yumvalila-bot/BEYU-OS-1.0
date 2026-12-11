import { and, asc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { legalDocumentRegistry, legalEntities, legalMatters } from "@/db/schema";
import { requireAccess } from "@/lib/guard";
import { can } from "@/lib/authz";
import { classificationsAtOrBelow } from "@/lib/constants";
import { withTenantDatabaseContext, tenantScopeIds } from "@/lib/tenant-scope";
import { loadFrameworkInventory } from "@/lib/legal/registry";
import Link from "next/link";
import { Badge, Denied, EmptyState, Metric, Panel, money, stateTone } from "@/components/brand";

export const dynamic = "force-dynamic";

/**
 * Legal & Contracts — the legal domain as a first-class shared capability.
 *
 * Extended (X10THINK): the page now carries TWO surfaces under one workspace —
 *   1. the pre-existing legal-matters register (legal:matter.read);
 *   2. the enterprise MASTER LEGAL-DOCUMENT REGISTRY (documents:registry.read):
 *      every governed instrument across Trust → Holding → Country Holdings →
 *      Sector OSs → Family Office → Foundation → HCM → NOELIA/HIVE, with the
 *      241-row institutional framework reconciled against the register.
 *
 * The constitutional rule is carried onto the surface: no AI-generated legal
 * conclusion is binding without authorised human legal governance, and states
 * shown here are workflow positions — never claims of approval, execution,
 * filing or registration.
 */
export default async function LegalPage() {
  const access = await requireAccess("legal:matter.read");
  if (!access.allowed) return <Denied reason={access.reason} capability="legal:matter.read" />;
  return withTenantDatabaseContext(access.principal, async () => {
    const scope = await tenantScopeIds(access.principal);
    const allowedClassifications = classificationsAtOrBelow(access.principal.clearance);
    const matterPredicate =
      access.principal.entityScope.length > 0
        ? and(
            inArray(legalMatters.tenantId, scope),
            inArray(legalMatters.legalEntityId, access.principal.entityScope),
            inArray(legalMatters.classification, allowedClassifications),
          )
        : and(
            inArray(legalMatters.tenantId, scope),
            inArray(legalMatters.classification, allowedClassifications),
          );
    const legalRows = await db.select().from(legalMatters).where(matterPredicate);

    const open = legalRows.filter((l) => l.status === "OPEN" || l.status === "IN_REVIEW");
    const withDeadline = legalRows.filter((l) => l.keyDeadline && l.keyDeadline < new Date().toISOString().slice(0, 10));
    const exposureByCurrency = new Map<string, number>();
    for (const l of legalRows) {
      if (l.exposureAmount) {
        exposureByCurrency.set(l.currency, (exposureByCurrency.get(l.currency) ?? 0) + Number(l.exposureAmount));
      }
    }
    const byType = new Map<string, number>();
    for (const l of legalRows) byType.set(l.matterType, (byType.get(l.matterType) ?? 0) + 1);

    /* ---------------------------------------------------------------- */
    /* Master legal-document registry (documents:registry.read)          */
    /* ---------------------------------------------------------------- */
    const registryAccess = can(access.principal, "documents:registry.read", { tenantId: access.principal.tenantId });
    let registrySection: React.ReactNode = null;
    if (registryAccess.allowed) {
      // Entity-scoped principals resolve their entity ids to canonical entity
      // codes first (the registry keys on codes); an unresolvable scope yields
      // an empty view rather than a widened one.
      const entityCodes =
        access.principal.entityScope.length > 0
          ? (
              await db
                .select({ code: legalEntities.code })
                .from(legalEntities)
                .where(and(inArray(legalEntities.id, access.principal.entityScope), inArray(legalEntities.tenantId, scope)))
            ).map((r) => r.code)
          : null;
      const registryRows =
        entityCodes !== null && entityCodes.length === 0
          ? []
          : await db
              .select({
                id: legalDocumentRegistry.id,
                registryCode: legalDocumentRegistry.registryCode,
                inventoryId: legalDocumentRegistry.inventoryId,
                title: legalDocumentRegistry.title,
                entityCode: legalDocumentRegistry.entityCode,
                jurisdictionCode: legalDocumentRegistry.jurisdictionCode,
                subJurisdiction: legalDocumentRegistry.subJurisdiction,
                category: legalDocumentRegistry.category,
                lifecycleState: legalDocumentRegistry.lifecycleState,
                legalHold: legalDocumentRegistry.legalHold,
                documentType: legalDocumentRegistry.documentType,
              })
              .from(legalDocumentRegistry)
              .where(
                and(
                  inArray(legalDocumentRegistry.tenantId, scope),
                  inArray(legalDocumentRegistry.classification, allowedClassifications),
                  ...(entityCodes !== null ? [inArray(legalDocumentRegistry.entityCode, entityCodes)] : []),
                ),
              )
              .orderBy(asc(legalDocumentRegistry.registryCode))
              .limit(500);

      const inventory = await loadFrameworkInventory();
      const presentIds = new Set(registryRows.map((r) => r.inventoryId).filter(Boolean));
      const missingIds = inventory.rows.map((r) => r.inventoryId).filter((id) => !presentIds.has(id));
      const byState = new Map<string, number>();
      for (const r of registryRows) byState.set(r.lifecycleState, (byState.get(r.lifecycleState) ?? 0) + 1);
      const inMotion = registryRows.filter(
        (r) => r.lifecycleState !== "IDENTIFIED" && r.lifecycleState !== "NOT_APPLICABLE",
      ).length;
      const holds = registryRows.filter((r) => r.legalHold).length;
      const topStates = [...byState.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);

      registrySection = (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Metric
              label="Registry instruments"
              value={String(registryRows.length)}
              sub={`${inMotion} beyond identification`}
            />
            <Metric
              label="Framework reconciled"
              value={`${inventory.rowCount - missingIds.length}/${inventory.rowCount}`}
              sub={missingIds.length === 0 ? "234 numbered + 7 supporting, all present" : `${missingIds.length} missing — named below`}
              tone={missingIds.length === 0 ? "navy" : "gold"}
            />
            <Metric
              label="Lifecycle spread"
              value={topStates.map(([s, n]) => `${s}:${n}`).join(" · ") || "—"}
              sub="top states by count"
            />
            <Metric label="Legal holds" value={String(holds)} sub="active holds suspend disposal" tone={holds > 0 ? "gold" : "navy"} />
          </div>

          <Panel
            kicker="Master legal-document registry"
            title="Every governed instrument, its entity, jurisdiction and audited state"
          >
            <div className="overflow-x-auto">
              <table className="beyu-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Title</th>
                    <th>Entity</th>
                    <th>Jurisdiction</th>
                    <th>Cat</th>
                    <th>Type</th>
                    <th>State</th>
                  </tr>
                </thead>
                <tbody>
                  {registryRows.slice(0, 25).map((r) => (
                    <tr key={r.id}>
                      <td className="whitespace-nowrap font-mono text-[11.5px]">{r.registryCode}</td>
                      <td>
                        <div className="font-medium">{r.title}</div>
                        {r.inventoryId && <div className="text-[11px] beyu-muted">inventory {r.inventoryId}</div>}
                      </td>
                      <td className="text-[11.5px]">{r.entityCode}</td>
                      <td className="text-[11.5px] beyu-muted">
                        {r.jurisdictionCode}
                        {r.subJurisdiction ? ` · ${r.subJurisdiction}` : ""}
                      </td>
                      <td>
                        <Badge tone="navy">{r.category}</Badge>
                      </td>
                      <td className="text-[11.5px]">{r.documentType}</td>
                      <td>
                        <Badge tone={stateTone(r.lifecycleState)}>{r.lifecycleState}</Badge>
                        {r.legalHold && <Badge tone="gold">HOLD</Badge>}
                      </td>
                    </tr>
                  ))}
                  {registryRows.length === 0 && (
                    <tr>
                      <td colSpan={7}>
                        <EmptyState message="No registry rows in your scope yet — seed the institutional framework or register a document." />
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {registryRows.length > 25 && (
              <p className="mt-3 text-[11.5px] beyu-muted">
                Showing the first 25 of {registryRows.length} rows — filter through the registry API
                (/api/v1/legal/registry) or Noelia&apos;s read-only <code>legal.registry.search</code> tool.
              </p>
            )}
            {missingIds.length > 0 && (
              <p className="mt-3 text-[11.5px] text-[#b08d1c]">
                Missing framework inventory rows (reported, never concealed): {missingIds.slice(0, 20).join(", ")}
                {missingIds.length > 20 ? ` … (${missingIds.length} total)` : ""}
              </p>
            )}
            <p className="mt-3 text-[11.5px] beyu-muted">
              States are governed workflow positions recorded with actor, reason and evidence — never claims
              of approval, execution, filing or registration. Consequential transitions require{" "}
              <code>contracts:authority</code> and a human actor. Smart-contract consistency links live in the{" "}
              <Link href="/os/blockchain" className="font-semibold text-[#b08d1c]">Blockchain workspace</Link>;
              contract records remain in{" "}
              <Link href="/os/contracts" className="font-semibold text-[#b08d1c]">Contract Lifecycle</Link>.
            </p>
          </Panel>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <header>
          <div className="beyu-kicker text-[#b08d1c]">Legal &amp; contracts · shared capability</div>
          <h1 className="mt-1 text-[26px] font-semibold tracking-tight">Matters, registry, obligations and exposure</h1>
          <p className="mt-1.5 max-w-3xl text-[13px] beyu-muted">
            One legal workspace: the master legal-document registry across the whole institutional
            structure, plus matters, obligations and quantified exposure — every one owned by a human
            with legal authority. No AI-generated legal conclusion is binding without authorised human
            legal governance.
          </p>
        </header>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric label="Legal matters" value={String(legalRows.length)} sub={`${open.length} open or in review`} />
          <Metric label="Matter types" value={String(byType.size)} sub={[...byType.entries()].slice(0, 3).map(([t, n]) => `${t}:${n}`).join(" · ") || "—"} />
          <Metric label="Deadlines passed" value={String(withDeadline.length)} sub="key deadline before today" tone={withDeadline.length > 0 ? "gold" : "navy"} />
          <Metric
            label="Quantified exposure"
            value={exposureByCurrency.size ? [...exposureByCurrency.entries()].map(([c, v]) => money(v, c)).join(" · ") : "—"}
            sub="recorded, never summed across currencies"
          />
        </div>

        {registrySection}

        <Panel kicker="Legal register" title="Every matter carries an accountable owner">
          <div className="overflow-x-auto">
            <table className="beyu-table">
              <thead><tr><th>Matter</th><th>Type</th><th>Counterparty</th><th>Exposure</th><th>Deadline</th><th>Status</th></tr></thead>
              <tbody>
                {legalRows.map((l) => (
                  <tr key={l.id}>
                    <td><div className="font-medium">{l.title}</div><div className="max-w-md text-[11px] beyu-muted">{l.obligationSummary}</div></td>
                    <td><Badge tone="navy">{l.matterType}</Badge></td>
                    <td className="text-[11.5px]">{l.counterparty ?? "—"}</td>
                    <td className="tabular-nums text-[11.5px]">{l.exposureAmount ? money(l.exposureAmount, l.currency) : "—"}</td>
                    <td className="text-[11.5px] beyu-muted">{l.keyDeadline ?? "—"}</td>
                    <td><Badge tone={stateTone(l.status)}>{l.status}</Badge></td>
                  </tr>
                ))}
                {legalRows.length === 0 && <tr><td colSpan={6}><EmptyState message="No legal matters recorded in your scope." /></td></tr>}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[11.5px] beyu-muted">
            Governed contracting obligations and disputes are administered through the contracts domain;
            compliance obligations sit under{" "}
            <Link href="/os/compliance" className="font-semibold text-[#b08d1c]">Compliance</Link>, and anomaly
            evidence under the <Link href="/os/assurance" className="font-semibold text-[#b08d1c]">Assurance overview</Link>.
          </p>
        </Panel>
      </div>
    );
  });
}
