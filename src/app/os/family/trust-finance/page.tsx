import { desc, eq, inArray } from "drizzle-orm";
import { requireAccess } from "@/lib/guard";
import { tenantScopeIds, withTenantDatabaseContext } from "@/lib/tenant-scope";
import { db } from "@/db";
import {
  trustDistributionRequests,
  trustIncomeEvents,
  trustInvestmentHoldings,
  trustSavingsAccounts,
} from "@/db/schema";
import { Denied, EmptyState, Metric, Panel } from "@/components/brand";

export const dynamic = "force-dynamic";

function minor(value: string | null): string {
  if (value === null) return "—";
  return new Intl.NumberFormat("en").format(Number(value));
}

/**
 * Trust Finance — the BeYu Family Trust's own books, read-only: savings and
 * wealth preservation, the Trust Investment Portfolio, income/capital
 * classification and beneficiary distribution administration.
 *
 * The Trust is not an operating company and this surface never merges its
 * records with company or Foundation money. A savings plan, a maturity
 * listing or a calculated entitlement is never a payment authorization; no
 * view posts a journal (CAP_POSTING stays locked). Beneficiary rows remain
 * HIGHLY_RESTRICTED — access is permission- and tenant-scoped.
 */
export default async function TrustFinancePage() {
  const access = await requireAccess("familyoffice:trust.read", {
    classification: "HIGHLY_RESTRICTED",
  });
  if (!access.allowed) {
    return <Denied reason={access.reason} capability="familyoffice:trust.read" />;
  }

  return withTenantDatabaseContext(access.principal, async () => {
    const tenantIds = await tenantScopeIds(access.principal);
    const savings = await db
      .select()
      .from(trustSavingsAccounts)
      .where(inArray(trustSavingsAccounts.tenantId, tenantIds))
      .orderBy(desc(trustSavingsAccounts.createdAt))
      .limit(25);
    const holdings = await db
      .select()
      .from(trustInvestmentHoldings)
      .where(inArray(trustInvestmentHoldings.tenantId, tenantIds))
      .orderBy(desc(trustInvestmentHoldings.createdAt))
      .limit(25);
    const income = await db
      .select()
      .from(trustIncomeEvents)
      .where(inArray(trustIncomeEvents.tenantId, tenantIds))
      .orderBy(desc(trustIncomeEvents.effectiveOn))
      .limit(25);
    const distributions = await db
      .select()
      .from(trustDistributionRequests)
      .where(inArray(trustDistributionRequests.tenantId, tenantIds))
      .orderBy(desc(trustDistributionRequests.createdAt))
      .limit(25);

    return (
      <div className="space-y-6">
        <header>
          <div className="beyu-kicker text-[#b08d1c]">BeYu Family Trust · Finance</div>
          <h1 className="mt-1 text-[26px] font-semibold tracking-tight">
            Trust Savings, Investments &amp; Beneficiary Distributions
          </h1>
          <p className="mt-1.5 max-w-3xl text-[13px] beyu-muted">
            The Trust&apos;s own governed books — separate from operating companies, the Family
            Office and the Foundation. Unrealized valuations are never distributable cash;
            receipts are classified CAPITAL vs INCOME only with explicit basis evidence;
            a calculated entitlement is never a payment authorization.
          </p>
        </header>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric label="Savings accounts" value={String(savings.length)} sub="bank-quoted rates only" tone="gold" />
          <Metric label="Portfolio holdings" value={String(holdings.length)} sub="realized ≠ unrealized" />
          <Metric label="Income events" value={String(income.length)} sub="explicit CAPITAL/INCOME class" />
          <Metric label="Distribution requests" value={String(distributions.length)} sub="calculation ≠ authorization" />
        </div>

        <Panel title="Trust savings & wealth preservation">
          {savings.length === 0 ? (
            <EmptyState message="No trust savings accounts registered yet." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="beyu-muted text-left">
                    <th className="py-1.5 pr-4">Account</th>
                    <th className="py-1.5 pr-4">Kind</th>
                    <th className="py-1.5 pr-4">Bank</th>
                    <th className="py-1.5 pr-4">Currency</th>
                    <th className="py-1.5 pr-4">Principal (minor)</th>
                    <th className="py-1.5 pr-4">Accrued interest</th>
                    <th className="py-1.5 pr-4">Restriction</th>
                    <th className="py-1.5 pr-4">Maturity</th>
                    <th className="py-1.5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {savings.map((s) => (
                    <tr key={s.id} className="border-t border-white/10">
                      <td className="py-1.5 pr-4">{s.accountLabel}</td>
                      <td className="py-1.5 pr-4">{s.accountKind}</td>
                      <td className="py-1.5 pr-4">{s.bankName}</td>
                      <td className="py-1.5 pr-4">{s.currency}</td>
                      <td className="py-1.5 pr-4">{minor(s.principalMinor)}</td>
                      <td className="py-1.5 pr-4">{minor(s.accruedInterestMinor)}</td>
                      <td className="py-1.5 pr-4">{s.restrictionKind}</td>
                      <td className="py-1.5 pr-4">{s.maturityOn ?? "—"}</td>
                      <td className="py-1.5">{s.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Trust investment portfolio">
          {holdings.length === 0 ? (
            <EmptyState message="No trust investment holdings registered yet." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="beyu-muted text-left">
                    <th className="py-1.5 pr-4">Holding</th>
                    <th className="py-1.5 pr-4">Instrument</th>
                    <th className="py-1.5 pr-4">Jurisdiction</th>
                    <th className="py-1.5 pr-4">Cost basis</th>
                    <th className="py-1.5 pr-4">Unrealized value</th>
                    <th className="py-1.5 pr-4">Realized proceeds</th>
                    <th className="py-1.5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {holdings.map((h) => (
                    <tr key={h.id} className="border-t border-white/10">
                      <td className="py-1.5 pr-4">{h.holdingRef}</td>
                      <td className="py-1.5 pr-4">{h.instrumentKind}</td>
                      <td className="py-1.5 pr-4">{h.jurisdictionCode ?? "—"}</td>
                      <td className="py-1.5 pr-4">{minor(h.costBasisMinor)}</td>
                      <td className="py-1.5 pr-4">{minor(h.latestValuationMinor)}</td>
                      <td className="py-1.5 pr-4">{minor(h.realizedProceedsMinor)}</td>
                      <td className="py-1.5">{h.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Beneficiary distribution administration">
          {distributions.length === 0 ? (
            <EmptyState message="No distribution requests recorded yet." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="beyu-muted text-left">
                    <th className="py-1.5 pr-4">Request</th>
                    <th className="py-1.5 pr-4">Kind</th>
                    <th className="py-1.5 pr-4">Class</th>
                    <th className="py-1.5 pr-4">Calculated</th>
                    <th className="py-1.5 pr-4">Eligibility</th>
                    <th className="py-1.5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {distributions.map((d) => (
                    <tr key={d.id} className="border-t border-white/10">
                      <td className="py-1.5 pr-4">{d.requestRef}</td>
                      <td className="py-1.5 pr-4">{d.requestKind}</td>
                      <td className="py-1.5 pr-4">{d.incomeCapitalClass}</td>
                      <td className="py-1.5 pr-4">{minor(d.calculatedAmountMinor)}</td>
                      <td className="py-1.5 pr-4">{d.eligibilityStatus}</td>
                      <td className="py-1.5">{d.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Trust income & capital classification">
          {income.length === 0 ? (
            <EmptyState message="No trust income events recorded yet." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="beyu-muted text-left">
                    <th className="py-1.5 pr-4">Effective</th>
                    <th className="py-1.5 pr-4">Kind</th>
                    <th className="py-1.5 pr-4">Classification</th>
                    <th className="py-1.5 pr-4">Amount (minor)</th>
                    <th className="py-1.5 pr-4">Basis</th>
                    <th className="py-1.5">Basis ref</th>
                  </tr>
                </thead>
                <tbody>
                  {income.map((e) => (
                    <tr key={e.id} className="border-t border-white/10">
                      <td className="py-1.5 pr-4">{e.effectiveOn}</td>
                      <td className="py-1.5 pr-4">{e.eventKind}</td>
                      <td className="py-1.5 pr-4">{e.classification}</td>
                      <td className="py-1.5 pr-4">{minor(e.amountMinor)}</td>
                      <td className="py-1.5 pr-4">{e.classificationBasis}</td>
                      <td className="py-1.5">{e.basisRef}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Governance boundaries">
          <ul className="space-y-1.5 text-[12px] beyu-muted">
            <li>· A savings plan, maturity listing or reserve target never authorises a bank deposit, renewal or withdrawal.</li>
            <li>· Unrealized valuations are never distributable cash; only realized events accumulate realized proceeds.</li>
            <li>· Every distribution carries legal basis, deed clause/policy, conflict declaration where discretionary, and separate payment authorization + bank settlement evidence.</li>
            <li>· Trust, company, Family Office and Foundation funds remain separate; no view here posts a journal (CAP_POSTING stays locked).</li>
          </ul>
        </Panel>
      </div>
    );
  });
}

// Keep the drizzle eq import referenced for tree-shaking determinism.
void eq;
