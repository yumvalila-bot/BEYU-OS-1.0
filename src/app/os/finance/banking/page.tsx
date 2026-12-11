import { desc, inArray } from "drizzle-orm";
import { requireAccess } from "@/lib/guard";
import { tenantScopeIds, withTenantDatabaseContext } from "@/lib/tenant-scope";
import { db } from "@/db";
import {
  bankAccountApplications,
  bankAccounts,
  bankConnectors,
  bankTransactions,
} from "@/db/schema";
import { Denied, EmptyState, Metric, Panel } from "@/components/brand";

export const dynamic = "force-dynamic";

function minor(value: string | null): string {
  if (value === null) return "—";
  return new Intl.NumberFormat("en").format(Number(value));
}

/**
 * Banking — bank account registry, account-opening pipeline and bank
 * transaction register, read-only.
 *
 * "BEYU facilitates banking access; the individual or legal entity remains
 * the account holder and the bank remains the account-opening authority."
 * An application is never an open account; a sandbox is never production
 * access; uncertain payment statuses are queried at the bank and never
 * resubmitted. Employee personal banking data stays out of general treasury
 * views beyond the employee's own scope — this page shows the governed
 * register under the caller's tenant scope only.
 */
export default async function BankingPage() {
  const access = await requireAccess("finance:treasury.read", {
    classification: "HIGHLY_RESTRICTED",
  });
  if (!access.allowed) {
    return <Denied reason={access.reason} capability="finance:treasury.read" />;
  }

  return withTenantDatabaseContext(access.principal, async () => {
    const tenantIds = await tenantScopeIds(access.principal);
    const connectors = await db
      .select()
      .from(bankConnectors)
      .where(inArray(bankConnectors.tenantId, tenantIds))
      .orderBy(desc(bankConnectors.updatedAt))
      .limit(15);
    const accounts = await db
      .select()
      .from(bankAccounts)
      .where(inArray(bankAccounts.tenantId, tenantIds))
      .orderBy(desc(bankAccounts.createdAt))
      .limit(25);
    const applications = await db
      .select()
      .from(bankAccountApplications)
      .where(inArray(bankAccountApplications.tenantId, tenantIds))
      .orderBy(desc(bankAccountApplications.createdAt))
      .limit(25);
    const transactions = await db
      .select()
      .from(bankTransactions)
      .where(inArray(bankTransactions.tenantId, tenantIds))
      .orderBy(desc(bankTransactions.transactionDate))
      .limit(25);

    return (
      <div className="space-y-6">
        <header>
          <div className="beyu-kicker text-[#b08d1c]">Finance OS · Banking</div>
          <h1 className="mt-1 text-[26px] font-semibold tracking-tight">
            Bank Accounts, Applications &amp; Transactions
          </h1>
          <p className="mt-1.5 max-w-3xl text-[13px] beyu-muted">
            BEYU facilitates banking access; the account holder remains the individual or
            legal entity and the bank remains the account-opening authority. Submission is
            never an open account; sandbox is never production; uncertain payment status is
            resolved by bank inquiry — never by resubmission.
          </p>
        </header>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric label="Registered accounts" value={String(accounts.length)} sub="bank-confirmed to activate" tone="gold" />
          <Metric label="Applications" value={String(applications.length)} sub="submission ≠ opening" />
          <Metric label="Bank transactions" value={String(transactions.length)} sub="per-account idempotent import" />
          <Metric label="Connectors" value={String(connectors.length)} sub="MANUAL today · bank approval for production" />
        </div>

        <Panel title="Bank connector status (CRDB / NMB and future banks)">
          {connectors.length === 0 ? (
            <EmptyState message="No bank connectors configured for this tenant yet." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="beyu-muted text-left">
                    <th className="py-1.5 pr-4">Bank</th>
                    <th className="py-1.5 pr-4">Adapter mode</th>
                    <th className="py-1.5 pr-4">Certification</th>
                    <th className="py-1.5 pr-4">Production enabled</th>
                    <th className="py-1.5">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {connectors.map((c) => (
                    <tr key={c.id} className="border-t border-white/10">
                      <td className="py-1.5 pr-4">{c.bankName} ({c.bankCode})</td>
                      <td className="py-1.5 pr-4">{c.adapterMode}</td>
                      <td className="py-1.5 pr-4">{c.certificationStatus}</td>
                      <td className="py-1.5 pr-4">{c.productionEnabled ? "YES" : "no"}</td>
                      <td className="py-1.5">{c.notes ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3 text-[11px] beyu-muted">
            CRDB and NMB adapters are explicit boundaries: no bank onboarding, certification
            or credentials exist in this environment; the supported path is MANUAL statement
            import. A sandbox would be recorded as SANDBOX_TESTED — never as production.
          </p>
        </Panel>

        <Panel title="Account registry">
          {accounts.length === 0 ? (
            <EmptyState message="No bank accounts registered yet." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="beyu-muted text-left">
                    <th className="py-1.5 pr-4">Account ref</th>
                    <th className="py-1.5 pr-4">Holder</th>
                    <th className="py-1.5 pr-4">Bank</th>
                    <th className="py-1.5 pr-4">Type</th>
                    <th className="py-1.5 pr-4">Currency</th>
                    <th className="py-1.5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((a) => (
                    <tr key={a.id} className="border-t border-white/10">
                      <td className="py-1.5 pr-4">{a.accountRef}</td>
                      <td className="py-1.5 pr-4">{a.holderKind}</td>
                      <td className="py-1.5 pr-4">{a.bankCode}</td>
                      <td className="py-1.5 pr-4">{a.accountType}</td>
                      <td className="py-1.5 pr-4">{a.currency}</td>
                      <td className="py-1.5">{a.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Account-opening pipeline">
          {applications.length === 0 ? (
            <EmptyState message="No account applications in flight." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="beyu-muted text-left">
                    <th className="py-1.5 pr-4">Application</th>
                    <th className="py-1.5 pr-4">Holder</th>
                    <th className="py-1.5 pr-4">Bank</th>
                    <th className="py-1.5 pr-4">Corporate authority</th>
                    <th className="py-1.5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {applications.map((a) => (
                    <tr key={a.id} className="border-t border-white/10">
                      <td className="py-1.5 pr-4">{a.applicationRef}</td>
                      <td className="py-1.5 pr-4">{a.holderKind}</td>
                      <td className="py-1.5 pr-4">{a.bankCode}</td>
                      <td className="py-1.5 pr-4">{a.corporateAuthorityRef ?? "—"}</td>
                      <td className="py-1.5">{a.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Bank transactions (recent)">
          {transactions.length === 0 ? (
            <EmptyState message="No bank transactions imported yet." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="beyu-muted text-left">
                    <th className="py-1.5 pr-4">Date</th>
                    <th className="py-1.5 pr-4">Bank txn</th>
                    <th className="py-1.5 pr-4">Direction</th>
                    <th className="py-1.5 pr-4">Amount (minor)</th>
                    <th className="py-1.5 pr-4">Bank status</th>
                    <th className="py-1.5">Reconciliation</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((t) => (
                    <tr key={t.id} className="border-t border-white/10">
                      <td className="py-1.5 pr-4">{t.transactionDate}</td>
                      <td className="py-1.5 pr-4">{t.bankTransactionId}</td>
                      <td className="py-1.5 pr-4">{t.direction}</td>
                      <td className="py-1.5 pr-4">{minor(t.amountMinor)}</td>
                      <td className="py-1.5 pr-4">{t.bankStatus}</td>
                      <td className="py-1.5">{t.reconciliationStatus}</td>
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
