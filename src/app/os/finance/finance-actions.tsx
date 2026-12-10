"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/**
 * Governed Finance OS capture/review actions — business events, tax events,
 * credit claims and duplicate-exception resolution.
 *
 * Holds NO authority: every action POSTs to a capability-guarded API route
 * which re-authorizes server-side (tax submission/receipt capabilities are
 * enforced per act at the route). Amount fields are EXACT decimal text — the
 * UI never parses money through floats. REQUIRES_AUTHORITY refusals are shown
 * honestly; nothing is auto-filled with a guessed rate or treatment.
 */

const input =
  "w-full rounded-lg border border-[color:var(--beyu-line)] bg-transparent px-3 py-2 text-[12.5px] outline-none focus:border-[#d4af37]";
const label = "block text-[11px] font-medium tracking-wide beyu-muted mb-1";
const button =
  "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-[#d4af37]/60 bg-[#d4af37]/15 px-3 text-[12px] font-semibold text-[#8a6d10] transition hover:bg-[#d4af37]/25 disabled:opacity-50 dark:text-[#efd98f]";

type CallResult = { ok: boolean; message: string };

async function call(url: string, method: string, body: unknown): Promise<CallResult> {
  try {
    const res = await fetch(url, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as {
      error?: { code?: string; message?: string };
      data?: Record<string, unknown>;
    };
    if (!res.ok) {
      const code = json?.error?.code ? `[${json.error.code}] ` : "";
      return { ok: false, message: `${code}${json?.error?.message ?? `refused (${res.status})`}` };
    }
    const replay = json?.data && (json.data as { replay?: boolean }).replay === true;
    return { ok: true, message: replay ? "Recorded — idempotent replay of the existing record." : "Recorded." };
  } catch {
    return { ok: false, message: "The governed service is unreachable — nothing was recorded." };
  }
}

function Feedback({ result }: { result: CallResult | null }) {
  if (!result) return null;
  return (
    <div
      role="status"
      className={`mt-2 rounded-lg border px-3 py-2 text-[11.5px] ${
        result.ok
          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          : "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
      }`}
    >
      {result.message}
    </div>
  );
}

function Field({ name, title, required, placeholder, value, onChange }: {
  name: string; title: string; required?: boolean; placeholder?: string;
  value: string; onChange: (v: string) => void;
}) {
  return (
    <div>
      <label className={label} htmlFor={name}>
        {title}
        {required ? " *" : ""}
      </label>
      <input id={name} name={name} className={input} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/* ----------------------- business-event capture ----------------------- */

export function EventCaptureForm({ entities }: { entities: { id: string; code: string }[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<CallResult | null>(null);
  const [form, setForm] = useState({
    legalEntityId: entities[0]?.id ?? "",
    jurisdictionCode: "TZ",
    subnationalJurisdiction: "",
    sourceSystem: "",
    sourceRecordId: "",
    eventType: "",
    eventDate: "",
    accountingDate: "",
    taxPointDate: "",
    currency: "TZS",
    amountExact: "",
  });
  const set = (k: string) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  async function submit() {
    if (!form.legalEntityId || !form.sourceSystem || !form.sourceRecordId || !form.eventType || !form.eventDate || !form.accountingDate || !form.amountExact) {
      setResult({ ok: false, message: "Entity, source identity, type, dates and exact amount are required." });
      return;
    }
    const res = await call("/api/v1/finance/events", "POST", {
      ...form,
      subnationalJurisdiction: form.subnationalJurisdiction || null,
      taxPointDate: form.taxPointDate || null,
    });
    setResult(res);
    if (res.ok) {
      setForm((f) => ({ ...f, sourceRecordId: "", amountExact: "" }));
      startTransition(() => router.refresh());
    }
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <label className={label} htmlFor="legalEntityId">Legal entity *</label>
        <select id="legalEntityId" className={input} value={form.legalEntityId} onChange={(e) => set("legalEntityId")(e.target.value)}>
          {entities.map((e) => (
            <option key={e.id} value={e.id}>{e.code}</option>
          ))}
        </select>
      </div>
      <Field name="sourceSystem" title="Source system *" required placeholder="e.g. SALES_LEDGER" value={form.sourceSystem} onChange={set("sourceSystem")} />
      <Field name="sourceRecordId" title="Source record ID *" required placeholder="stable id in that system" value={form.sourceRecordId} onChange={set("sourceRecordId")} />
      <Field name="eventType" title="Event type *" required placeholder="e.g. INVOICE_ISSUED" value={form.eventType} onChange={set("eventType")} />
      <Field name="jurisdictionCode" title="Jurisdiction *" required value={form.jurisdictionCode} onChange={set("jurisdictionCode")} />
      <Field name="subnationalJurisdiction" title="Subnational jurisdiction (e.g. ZANZIBAR — not interchangeable with Mainland)" value={form.subnationalJurisdiction} onChange={set("subnationalJurisdiction")} />
      <Field name="eventDate" title="Event date *" required placeholder="YYYY-MM-DD" value={form.eventDate} onChange={set("eventDate")} />
      <Field name="accountingDate" title="Accounting date *" required placeholder="YYYY-MM-DD" value={form.accountingDate} onChange={set("accountingDate")} />
      <Field name="taxPointDate" title="Tax point date (if distinct)" placeholder="YYYY-MM-DD" value={form.taxPointDate} onChange={set("taxPointDate")} />
      <Field name="currency" title="Currency (ISO 4217) *" required value={form.currency} onChange={set("currency")} />
      <Field name="amountExact" title="Exact amount (decimal text at currency scale) *" required placeholder="e.g. 125000.00" value={form.amountExact} onChange={set("amountExact")} />
      <div className="flex items-end">
        <button className={button} disabled={pending} onClick={() => void submit()}>
          {pending ? "Capturing…" : "Capture event (once)"}
        </button>
      </div>
      <div className="sm:col-span-2">
        <Feedback result={result} />
      </div>
    </div>
  );
}

/* -------------------------- tax-event draft -------------------------- */

export function TaxEventDraftForm({ businessEvents: events }: { businessEvents: { id: string; eventType: string }[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<CallResult | null>(null);
  const [form, setForm] = useState({
    businessEventId: events[0]?.id ?? "",
    legalEntityId: "",
    jurisdictionCode: "TZ",
    subnationalJurisdiction: "",
    taxType: "",
    taxableEventClassification: "",
    taxPointDate: "",
    reportingPeriodRef: "",
    taxBaseExact: "",
    taxAmountExact: "",
    currency: "TZS",
    rateRuleId: "",
    rateRuleVersion: "",
    authorityRef: "",
  });
  const set = (k: string) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  async function submit() {
    const required = ["businessEventId", "legalEntityId", "jurisdictionCode", "taxType", "taxableEventClassification", "taxPointDate", "reportingPeriodRef", "taxBaseExact", "taxAmountExact", "currency"];
    if (required.some((k) => !(form as Record<string, string>)[k])) {
      setResult({ ok: false, message: "All obligation identity fields and exact amounts are required." });
      return;
    }
    if (!form.rateRuleId && !form.authorityRef) {
      setResult({ ok: false, message: "[REQUIRES_AUTHORITY] Cite a versioned rate rule or an explicit authority reference — rates and treatments are never invented." });
      return;
    }
    const res = await call("/api/v1/finance/tax/events", "POST", {
      ...form,
      subnationalJurisdiction: form.subnationalJurisdiction || null,
      rateRuleId: form.rateRuleId || null,
      rateRuleVersion: form.rateRuleVersion ? Number(form.rateRuleVersion) : null,
      authorityRef: form.authorityRef || null,
    });
    setResult(res);
    if (res.ok) startTransition(() => router.refresh());
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <label className={label} htmlFor="businessEventId">Originating business event *</label>
        <select id="businessEventId" className={input} value={form.businessEventId} onChange={(e) => set("businessEventId")(e.target.value)}>
          {events.map((e) => (
            <option key={e.id} value={e.id}>{e.id} — {e.eventType}</option>
          ))}
        </select>
      </div>
      <Field name="legalEntityId" title="Legal entity (taxpayer) *" required placeholder="entity id" value={form.legalEntityId} onChange={set("legalEntityId")} />
      <Field name="taxType" title="Tax type *" required placeholder="e.g. VAT, PAYE, CIT" value={form.taxType} onChange={set("taxType")} />
      <Field name="taxableEventClassification" title="Taxable event classification *" required value={form.taxableEventClassification} onChange={set("taxableEventClassification")} />
      <Field name="jurisdictionCode" title="Jurisdiction *" required value={form.jurisdictionCode} onChange={set("jurisdictionCode")} />
      <Field name="subnationalJurisdiction" title="Subnational jurisdiction (TZ: Mainland vs Zanzibar are distinct)" value={form.subnationalJurisdiction} onChange={set("subnationalJurisdiction")} />
      <Field name="taxPointDate" title="Tax point date *" required placeholder="YYYY-MM-DD" value={form.taxPointDate} onChange={set("taxPointDate")} />
      <Field name="reportingPeriodRef" title="Reporting period *" required placeholder="e.g. 2026-12" value={form.reportingPeriodRef} onChange={set("reportingPeriodRef")} />
      <Field name="taxBaseExact" title="Tax base (exact decimal text) *" required value={form.taxBaseExact} onChange={set("taxBaseExact")} />
      <Field name="taxAmountExact" title="Tax amount (exact decimal text) *" required value={form.taxAmountExact} onChange={set("taxAmountExact")} />
      <Field name="currency" title="Currency *" required value={form.currency} onChange={set("currency")} />
      <Field name="rateRuleId" title="Rate rule ID (versioned Tax Knowledge Engine rule)" placeholder="leave empty only with authority reference" value={form.rateRuleId} onChange={set("rateRuleId")} />
      <Field name="rateRuleVersion" title="Rule version" value={form.rateRuleVersion} onChange={set("rateRuleVersion")} />
      <Field name="authorityRef" title="Authority reference (required if no rule)" placeholder="explicit human authority" value={form.authorityRef} onChange={set("authorityRef")} />
      <div className="flex items-end">
        <button className={button} disabled={pending} onClick={() => void submit()}>
          {pending ? "Recording…" : "Record draft tax event"}
        </button>
      </div>
      <div className="sm:col-span-2">
        <Feedback result={result} />
      </div>
    </div>
  );
}

/* --------------------- tax-event status + evidence -------------------- */

const FILING = ["NOT_REQUIRED", "NOT_FILED", "PREPARED", "SUBMITTED", "ACCEPTED", "REJECTED", "AMENDED"] as const;
const PAYMENT = ["NOT_DUE", "DUE", "SUBMITTED_STATUS_UNKNOWN", "CONFIRMED_SETTLED", "FAILED", "REFUNDED"] as const;

export function TaxEventStatusForm({ taxEventId }: { taxEventId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<CallResult | null>(null);
  const [form, setForm] = useState({ filingStatus: "", paymentStatus: "", reconciliationStatus: "", reason: "", evidenceRef: "", statusInquiryRef: "" });
  const set = (k: string) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  async function submit() {
    if (!form.filingStatus && !form.paymentStatus && !form.reconciliationStatus) {
      setResult({ ok: false, message: "Choose at least one status to record." });
      return;
    }
    const needsEvidence =
      form.filingStatus === "ACCEPTED" || form.filingStatus === "REJECTED" || form.paymentStatus === "CONFIRMED_SETTLED";
    if (needsEvidence && !form.evidenceRef) {
      setResult({ ok: false, message: "[EVIDENCE_REQUIRED] Filing acceptance/rejection and confirmed settlement require the evidence reference they name." });
      return;
    }
    if (form.paymentStatus === "SUBMITTED_STATUS_UNKNOWN" && !form.statusInquiryRef) {
      setResult({ ok: false, message: "An uncertain payment resolves only through a recorded bank status inquiry — never a blind retry." });
      return;
    }
    const res = await call(`/api/v1/finance/tax/events/${taxEventId}/status`, "POST", {
      ...form,
      filingStatus: form.filingStatus || undefined,
      paymentStatus: form.paymentStatus || undefined,
      reconciliationStatus: form.reconciliationStatus || undefined,
      reason: form.reason || undefined,
      evidenceRef: form.evidenceRef || undefined,
      statusInquiryRef: form.statusInquiryRef || undefined,
    });
    setResult(res);
    if (res.ok) startTransition(() => router.refresh());
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <label className={label} htmlFor="filingStatus">Filing status</label>
        <select id="filingStatus" className={input} value={form.filingStatus} onChange={(e) => set("filingStatus")(e.target.value)}>
          <option value="">(unchanged)</option>
          {FILING.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <div>
        <label className={label} htmlFor="paymentStatus">Payment status</label>
        <select id="paymentStatus" className={input} value={form.paymentStatus} onChange={(e) => set("paymentStatus")(e.target.value)}>
          <option value="">(unchanged)</option>
          {PAYMENT.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <div>
        <label className={label} htmlFor="reconciliationStatus">Reconciliation</label>
        <select id="reconciliationStatus" className={input} value={form.reconciliationStatus} onChange={(e) => set("reconciliationStatus")(e.target.value)}>
          <option value="">(unchanged)</option>
          {["UNRECONCILED", "RECONCILED", "DISPUTED"].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <Field name="evidenceRef" title="Evidence reference (filing receipt / bank confirmation)" value={form.evidenceRef} onChange={set("evidenceRef")} />
      <Field name="statusInquiryRef" title="Bank status inquiry reference (uncertain payments)" value={form.statusInquiryRef} onChange={set("statusInquiryRef")} />
      <Field name="reason" title="Reason" value={form.reason} onChange={set("reason")} />
      <div className="flex items-end">
        <button className={button} disabled={pending} onClick={() => void submit()}>
          {pending ? "Recording…" : "Record status change"}
        </button>
      </div>
      <div className="sm:col-span-2">
        <Feedback result={result} />
      </div>
    </div>
  );
}

/* --------------------------- credit claim ---------------------------- */

export function CreditClaimForm({ taxEvents }: { taxEvents: { id: string; taxType: string }[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<CallResult | null>(null);
  const [form, setForm] = useState({
    legalEntityId: "",
    creditKind: "INPUT_VAT",
    originTaxEventId: taxEvents[0]?.id ?? "",
    reportingPeriodRef: "",
    claimedAmountExact: "",
    currency: "TZS",
    basisText: "",
    eligibilityRuleRef: "",
    authorityRef: "",
    certificateRef: "",
  });
  const set = (k: string) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  async function submit() {
    if (!form.legalEntityId || !form.originTaxEventId || !form.reportingPeriodRef || !form.claimedAmountExact || !form.basisText) {
      setResult({ ok: false, message: "Entity, originating obligation, period, exact amount and the legal basis text are required." });
      return;
    }
    const res = await call("/api/v1/finance/tax/credits", "POST", {
      ...form,
      eligibilityRuleRef: form.eligibilityRuleRef || null,
      authorityRef: form.authorityRef || null,
      certificateRef: form.certificateRef || null,
    });
    setResult(res);
    if (res.ok) startTransition(() => router.refresh());
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field name="legalEntityId" title="Claiming taxpayer (entity id) *" required value={form.legalEntityId} onChange={set("legalEntityId")} />
      <div>
        <label className={label} htmlFor="creditKind">Kind *</label>
        <select id="creditKind" className={input} value={form.creditKind} onChange={(e) => set("creditKind")(e.target.value)}>
          {["INPUT_VAT", "WITHHOLDING", "ADVANCE_TAX", "REFUND", "EXEMPTION_RELIEF", "OTHER"].map((k) => (
            <option key={k} value={k}>{k}</option>
          ))}
        </select>
      </div>
      <div>
        <label className={label} htmlFor="originTaxEventId">Originating tax event *</label>
        <select id="originTaxEventId" className={input} value={form.originTaxEventId} onChange={(e) => set("originTaxEventId")(e.target.value)}>
          {taxEvents.map((t) => (
            <option key={t.id} value={t.id}>{t.id} — {t.taxType}</option>
          ))}
        </select>
      </div>
      <Field name="reportingPeriodRef" title="Reporting period *" required placeholder="e.g. 2026-12" value={form.reportingPeriodRef} onChange={set("reportingPeriodRef")} />
      <Field name="claimedAmountExact" title="Claimed amount (exact decimal text) *" required value={form.claimedAmountExact} onChange={set("claimedAmountExact")} />
      <Field name="currency" title="Currency *" required value={form.currency} onChange={set("currency")} />
      <Field name="certificateRef" title="Certificate / deduction receipt reference" value={form.certificateRef} onChange={set("certificateRef")} />
      <Field name="eligibilityRuleRef" title="Eligibility rule reference (versioned)" value={form.eligibilityRuleRef} onChange={set("eligibilityRuleRef")} />
      <Field name="authorityRef" title="Authority reference (required if no eligibility rule)" value={form.authorityRef} onChange={set("authorityRef")} />
      <div className="sm:col-span-2">
        <label className={label} htmlFor="basisText">Legal basis text *</label>
        <textarea id="basisText" className={input} rows={2} value={form.basisText} onChange={(e) => set("basisText")(e.target.value)} />
      </div>
      <div className="flex items-end">
        <button className={button} disabled={pending} onClick={() => void submit()}>
          {pending ? "Claiming…" : "Claim credit (once per origin + period)"}
        </button>
      </div>
      <div className="sm:col-span-2">
        <Feedback result={result} />
      </div>
    </div>
  );
}

/* ------------------------ duplicate exceptions ----------------------- */

export function DuplicateDetectButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<CallResult | null>(null);
  async function run() {
    const res = await call("/api/v1/finance/tax/duplicates", "POST", { action: "DETECT" });
    setResult(res);
    startTransition(() => router.refresh());
  }
  return (
    <div>
      <button className={button} disabled={pending} onClick={() => void run()}>
        {pending ? "Scanning…" : "Run duplicate scan"}
      </button>
      <Feedback result={result} />
    </div>
  );
}

export function DuplicateResolveForm({ reviewId }: { reviewId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<CallResult | null>(null);
  const [resolution, setResolution] = useState("RESOLVED_DISTINCT");
  const [note, setNote] = useState("");
  async function submit() {
    if (!note.trim()) {
      setResult({ ok: false, message: "Resolution requires who and why — both records survive either way." });
      return;
    }
    const res = await call("/api/v1/finance/tax/duplicates", "POST", {
      action: "RESOLVE",
      reviewId,
      resolution,
      resolutionNote: note,
    });
    setResult(res);
    if (res.ok) {
      setNote("");
      startTransition(() => router.refresh());
    }
  }
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <select className={input + " w-auto"} value={resolution} onChange={(e) => setResolution(e.target.value)} aria-label="resolution">
          <option value="RESOLVED_DISTINCT">RESOLVED_DISTINCT (legally separate)</option>
          <option value="RESOLVED_DUPLICATE">RESOLVED_DUPLICATE (same obligation)</option>
          <option value="ESCALATED">ESCALATED</option>
        </select>
        <input className={input + " flex-1"} placeholder="why — both records survive this decision" value={note} onChange={(e) => setNote(e.target.value)} />
        <button className={button} disabled={pending} onClick={() => void submit()}>
          {pending ? "Resolving…" : "Resolve"}
        </button>
      </div>
      <Feedback result={result} />
    </div>
  );
}
