"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Badge, Metric, Panel } from "@/components/brand";

function fmtTzs(val: bigint): string {
  const neg = val < BigInt(0);
  const abs = neg ? -val : val;
  return `TZS ${neg ? "-" : ""}${abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
}

function applyBps(amount: bigint, bps: number): bigint {
  const b = BigInt(Math.max(0, Math.min(10000, Math.trunc(bps))));
  const num = amount * b;
  const q = num / BigInt(10000);
  const r = num % BigInt(10000);
  return r * BigInt(2) >= BigInt(10000) ? q + BigInt(1) : q;
}

export default function CommerceSimulatorPage() {
  const [agentsCount, setAgentsCount] = useState(30);
  const [dailyOrders, setDailyOrders] = useState(10);
  const [days, setDays] = useState(30);
  const [unitPrice, setUnitPrice] = useState(1500);
  const [unitCost, setUnitCost] = useState(1300);
  const [commission, setCommission] = useState(50);
  const [paymentFeeBps, setPaymentFeeBps] = useState(0);
  const [failureBps, setFailureBps] = useState(0);
  const [refundBps, setRefundBps] = useState(0);
  const [fixedCost, setFixedCost] = useState(0);
  const [targetProfit, setTargetProfit] = useState(1_000_000);

  const output = useMemo(() => {
    const attempted = Math.max(0, agentsCount) * Math.max(0, dailyOrders) * Math.max(1, days);
    const failed = Number(applyBps(BigInt(attempted), failureBps));
    const afterFail = Math.max(0, attempted - failed);
    const refunded = Number(applyBps(BigInt(afterFail), refundBps));
    const successful = Math.max(0, afterFail - refunded);
    const succBig = BigInt(successful);
    const price = BigInt(Math.max(0, unitPrice));
    const cost = BigInt(Math.max(0, unitCost));
    const comm = BigInt(Math.max(0, commission));
    const fixed = BigInt(Math.max(0, fixedCost));
    const target = BigInt(Math.max(0, targetProfit));

    const grossRevenue = succBig * price;
    const wholesaleCost = succBig * cost;
    const grossProfit = grossRevenue - wholesaleCost;
    const totalComm = succBig * comm;
    const totalFees = applyBps(grossRevenue, paymentFeeBps);
    const refundLoss = applyBps(BigInt(refunded) * price, paymentFeeBps);
    const netProfit = grossProfit - totalComm - totalFees - refundLoss - fixed;
    return {
      attempted,
      successful,
      failed,
      refunded,
      grossRevenue,
      grossProfit,
      totalComm,
      totalFees,
      netProfit,
      targetAchieved: netProfit >= target,
      variance: netProfit - target,
    };
  }, [agentsCount, dailyOrders, days, unitPrice, unitCost, commission, paymentFeeBps, failureBps, refundBps, fixedCost, targetProfit]);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="beyu-kicker text-[#b08d1c]">Enterprise Commerce · Scenario Simulator</div>
          <h1 className="mt-1 text-[26px] font-semibold tracking-tight">
            Profitability &amp; Agent Network Simulator
          </h1>
          <p className="mt-1.5 max-w-3xl text-[13px] beyu-muted">
            Interactive exact integer model for DATA HARAKA TZ planning. Defaults to the illustrative{" "}
            <code>30 agents × 10 bundles/day × TZS 200 unit profit × 30 days = TZS 1,800,000</code> example
            benchmarked against a <code>TZS 1,000,000</code> target.
          </p>
        </div>
        <Badge tone="red">SIMULATED — NOT ACTUAL REVENUE</Badge>
      </header>

      <nav aria-label="Enterprise Commerce sections" className="flex flex-wrap gap-2 text-[13px]">
        <Link href="/os/commerce" className="rounded border px-3 py-1.5 beyu-muted">Command Centre</Link>
        <Link href="/os/commerce/agents" className="rounded border px-3 py-1.5 beyu-muted">Agents &amp; Portal</Link>
        <Link href="/os/commerce/telecom" className="rounded border px-3 py-1.5 beyu-muted">Telecom Adapter</Link>
        <Link href="/os/commerce/finance" className="rounded border px-3 py-1.5 beyu-muted">Finance Evidence</Link>
        <Link href="/os/commerce/simulator" className="rounded border px-3 py-1.5 font-medium">Profit Simulator</Link>
      </nav>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Metric label="Gross Profit (SIMULATED)" value={fmtTzs(output.grossProfit)} />
        <Metric label="Net Profit (SIMULATED)" value={fmtTzs(output.netProfit)} />
        <Metric label="Successful Orders" value={`${output.successful} / ${output.attempted}`} />
        <Metric label="Target Status" value={output.targetAchieved ? "ACHIEVED (SIM)" : "BELOW (SIM)"} />
      </section>

      <Panel title="Scenario Parameters">
        <div className="grid grid-cols-1 gap-4 text-[13px] sm:grid-cols-2 lg:grid-cols-3">
          <label className="space-y-1">
            <span className="block font-medium">Active Agents</span>
            <input type="number" min={0} value={agentsCount} onChange={(e) => setAgentsCount(Number(e.target.value) || 0)} className="w-full rounded border px-3 py-1.5 bg-transparent" />
          </label>
          <label className="space-y-1">
            <span className="block font-medium">Daily Orders / Agent</span>
            <input type="number" min={0} value={dailyOrders} onChange={(e) => setDailyOrders(Number(e.target.value) || 0)} className="w-full rounded border px-3 py-1.5 bg-transparent" />
          </label>
          <label className="space-y-1">
            <span className="block font-medium">Days in Period</span>
            <input type="number" min={1} value={days} onChange={(e) => setDays(Number(e.target.value) || 1)} className="w-full rounded border px-3 py-1.5 bg-transparent" />
          </label>
          <label className="space-y-1">
            <span className="block font-medium">Unit Retail Price (TZS)</span>
            <input type="number" min={0} value={unitPrice} onChange={(e) => setUnitPrice(Number(e.target.value) || 0)} className="w-full rounded border px-3 py-1.5 bg-transparent" />
          </label>
          <label className="space-y-1">
            <span className="block font-medium">Unit Wholesale Cost (TZS)</span>
            <input type="number" min={0} value={unitCost} onChange={(e) => setUnitCost(Number(e.target.value) || 0)} className="w-full rounded border px-3 py-1.5 bg-transparent" />
          </label>
          <label className="space-y-1">
            <span className="block font-medium">Commission / Order (TZS)</span>
            <input type="number" min={0} value={commission} onChange={(e) => setCommission(Number(e.target.value) || 0)} className="w-full rounded border px-3 py-1.5 bg-transparent" />
          </label>
          <label className="space-y-1">
            <span className="block font-medium">Payment Fee (bps, 100 = 1%)</span>
            <input type="number" min={0} max={10000} value={paymentFeeBps} onChange={(e) => setPaymentFeeBps(Number(e.target.value) || 0)} className="w-full rounded border px-3 py-1.5 bg-transparent" />
          </label>
          <label className="space-y-1">
            <span className="block font-medium">Failure Rate (bps)</span>
            <input type="number" min={0} max={10000} value={failureBps} onChange={(e) => setFailureBps(Number(e.target.value) || 0)} className="w-full rounded border px-3 py-1.5 bg-transparent" />
          </label>
          <label className="space-y-1">
            <span className="block font-medium">Refund Rate (bps)</span>
            <input type="number" min={0} max={10000} value={refundBps} onChange={(e) => setRefundBps(Number(e.target.value) || 0)} className="w-full rounded border px-3 py-1.5 bg-transparent" />
          </label>
          <label className="space-y-1">
            <span className="block font-medium">Fixed Operating Cost (TZS)</span>
            <input type="number" min={0} value={fixedCost} onChange={(e) => setFixedCost(Number(e.target.value) || 0)} className="w-full rounded border px-3 py-1.5 bg-transparent" />
          </label>
          <label className="space-y-1">
            <span className="block font-medium">Profit Target (TZS)</span>
            <input type="number" min={0} value={targetProfit} onChange={(e) => setTargetProfit(Number(e.target.value) || 0)} className="w-full rounded border px-3 py-1.5 bg-transparent" />
          </label>
        </div>
        <p className="mt-4 text-[12px] beyu-muted">
          SIMULATED ILLUSTRATIVE MODEL ONLY. Actual profitability requires verified supplier contracts,
          executed commission plans, payment rail fees, statutory taxes, and Finance OS reconciliation.
          Total revenue: {fmtTzs(output.grossRevenue)} · Commission: {fmtTzs(output.totalComm)} · Fees:{" "}
          {fmtTzs(output.totalFees)} · Variance vs target: {fmtTzs(output.variance)}.
        </p>
      </Panel>
    </div>
  );
}
