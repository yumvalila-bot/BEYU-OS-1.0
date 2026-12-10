"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/**
 * Family Office coordination actions — task request/lifecycle and task
 * delegations. Holds NO authority: every action POSTs to the capability-
 * guarded Family Office API which re-authorizes server-side. Expense tasks
 * must name their legal payer — the Trust is never auto-charged and no
 * default payer exists. Authority is verified by reference, never inferred.
 */

const input =
  "w-full rounded-lg border border-[color:var(--beyu-line)] bg-transparent px-3 py-2 text-[12.5px] outline-none focus:border-[#d4af37]";
const label = "block text-[11px] font-medium tracking-wide beyu-muted mb-1";
const button =
  "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-[#d4af37]/60 bg-[#d4af37]/15 px-3 text-[12px] font-semibold text-[#8a6d10] transition hover:bg-[#d4af37]/25 disabled:opacity-50 dark:text-[#efd98f]";
const ghostButton =
  "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-[color:var(--beyu-line)] px-3 text-[11.5px] font-medium transition hover:border-[#d4af37]/60 disabled:opacity-50";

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
    };
    if (!res.ok) {
      const code = json?.error?.code ? `[${json.error.code}] ` : "";
      return { ok: false, message: `${code}${json?.error?.message ?? `refused (${res.status})`}` };
    }
    return { ok: true, message: "Recorded." };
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

const TASK_KINDS = ["STANDARD", "EXPENSE", "ADVISORY", "FIDUCIARY", "COMPLIANCE"] as const;

export function TaskRequestForm({ entities }: { entities: { id: string; code: string }[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<CallResult | null>(null);
  const [form, setForm] = useState({
    taskKind: "STANDARD",
    title: "",
    description: "",
    priority: "NORMAL",
    classification: "INTERNAL",
    isExpense: false,
    legalPayerEntityId: "",
  });
  const set = (k: string) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  async function submit() {
    if (!form.title.trim() || !form.description.trim()) {
      setResult({ ok: false, message: "Title and description are required." });
      return;
    }
    if (form.isExpense && !form.legalPayerEntityId) {
      setResult({ ok: false, message: "[PAYER_REQUIRED] An expense task must name the correct legal payer entity — the Trust is never auto-charged." });
      return;
    }
    const res = await call("/api/v1/family-office/tasks", "POST", {
      ...form,
      legalPayerEntityId: form.isExpense ? form.legalPayerEntityId : null,
    });
    setResult(res);
    if (res.ok) {
      setForm((f) => ({ ...f, title: "", description: "" }));
      startTransition(() => router.refresh());
    }
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <label className={label} htmlFor="taskKind">Kind</label>
        <select id="taskKind" className={input} value={form.taskKind} onChange={(e) => set("taskKind")(e.target.value)}>
          {TASK_KINDS.map((k) => (
            <option key={k} value={k}>{k}</option>
          ))}
        </select>
      </div>
      <div>
        <label className={label} htmlFor="priority">Priority</label>
        <select id="priority" className={input} value={form.priority} onChange={(e) => set("priority")(e.target.value)}>
          {["LOW", "NORMAL", "HIGH", "URGENT"].map((k) => (
            <option key={k} value={k}>{k}</option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label className={label} htmlFor="title">Title *</label>
        <input id="title" className={input} value={form.title} onChange={(e) => set("title")(e.target.value)} />
      </div>
      <div className="sm:col-span-2">
        <label className={label} htmlFor="description">Description *</label>
        <textarea id="description" className={input} rows={2} value={form.description} onChange={(e) => set("description")(e.target.value)} />
      </div>
      <div className="flex items-center gap-2 sm:col-span-2">
        <input
          id="isExpense"
          type="checkbox"
          checked={form.isExpense}
          onChange={(e) => setForm((f) => ({ ...f, isExpense: e.target.checked }))}
        />
        <label htmlFor="isExpense" className="text-[11.5px]">
          Expense task (must name the legal payer — coordination never owns assets)
        </label>
      </div>
      {form.isExpense ? (
        <div>
          <label className={label} htmlFor="legalPayerEntityId">Legal payer entity *</label>
          <select id="legalPayerEntityId" className={input} value={form.legalPayerEntityId} onChange={(e) => set("legalPayerEntityId")(e.target.value)}>
            <option value="">(select the correct legal payer)</option>
            {entities.map((e) => (
              <option key={e.id} value={e.id}>{e.code}</option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="flex items-end">
        <button className={button} disabled={pending} onClick={() => void submit()}>
          {pending ? "Requesting…" : "Request task"}
        </button>
      </div>
      <div className="sm:col-span-2">
        <Feedback result={result} />
      </div>
    </div>
  );
}

const NEXT_STATUSES = [
  "CLASSIFY", "ASSIGN", "VERIFY_AUTHORITY", "COLLECT_EVIDENCE", "REVIEW",
  "REQUIRED_APPROVAL", "AUTHORIZE_EXECUTION", "VERIFY_EVIDENCE", "CLOSE", "CLOSED", "REJECTED", "RETURNED",
] as const;

export function TaskTransitionForm({ taskId, current }: { taskId: string; current: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<CallResult | null>(null);
  const [toStatus, setToStatus] = useState("CLASSIFY");
  const [note, setNote] = useState("");
  const [evidenceRef, setEvidenceRef] = useState("");
  const [authorityRef, setAuthorityRef] = useState("");
  async function submit() {
    const res = await call(`/api/v1/family-office/tasks/${taskId}/transition`, "POST", {
      toStatus,
      note: note || undefined,
      evidenceRef: evidenceRef || undefined,
      authorityRef: authorityRef || undefined,
    });
    setResult(res);
    if (res.ok) startTransition(() => router.refresh());
  }
  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label className={label} htmlFor={`ts-${taskId}`}>From {current} →</label>
          <select id={`ts-${taskId}`} className={input + " w-auto"} value={toStatus} onChange={(e) => setToStatus(e.target.value)}>
            {NEXT_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <input className={input + " flex-1"} placeholder="note (who/why)" value={note} onChange={(e) => setNote(e.target.value)} />
        <input className={input + " w-40"} placeholder="evidence ref" value={evidenceRef} onChange={(e) => setEvidenceRef(e.target.value)} />
        <input className={input + " w-40"} placeholder="authority ref" value={authorityRef} onChange={(e) => setAuthorityRef(e.target.value)} />
        <button className={ghostButton} disabled={pending} onClick={() => void submit()}>
          {pending ? "Recording…" : "Record transition"}
        </button>
      </div>
      <Feedback result={result} />
    </div>
  );
}

export function DelegationForms({ parties }: { parties: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<CallResult | null>(null);
  const [form, setForm] = useState({ sourceAuthorityRef: "", scopeText: "", responsiblePartyId: parties[0]?.id ?? "", startsAt: "", endsAt: "" });
  const set = (k: string) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  async function submit() {
    if (!form.sourceAuthorityRef.trim() || !form.scopeText.trim() || !form.responsiblePartyId) {
      setResult({ ok: false, message: "Every delegation needs its source, scope and responsible person — authority is never inferred." });
      return;
    }
    const res = await call("/api/v1/family-office/delegations", "POST", {
      ...form,
      startsAt: form.startsAt || null,
      endsAt: form.endsAt || null,
    });
    setResult(res);
    if (res.ok) {
      setForm((f) => ({ ...f, sourceAuthorityRef: "", scopeText: "" }));
      startTransition(() => router.refresh());
    }
  }
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="responsiblePartyId">Responsible person *</label>
          <select id="responsiblePartyId" className={input} value={form.responsiblePartyId} onChange={(e) => set("responsiblePartyId")(e.target.value)}>
            {parties.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={label} htmlFor="sourceAuthorityRef">Source authority reference *</label>
          <input id="sourceAuthorityRef" className={input} value={form.sourceAuthorityRef} onChange={(e) => set("sourceAuthorityRef")(e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <label className={label} htmlFor="scopeText">Scope *</label>
          <input id="scopeText" className={input} value={form.scopeText} onChange={(e) => set("scopeText")(e.target.value)} />
        </div>
        <div>
          <label className={label} htmlFor="startsAt">Starts</label>
          <input id="startsAt" className={input} placeholder="YYYY-MM-DD" value={form.startsAt} onChange={(e) => set("startsAt")(e.target.value)} />
        </div>
        <div>
          <label className={label} htmlFor="endsAt">Ends (revocation path is required)</label>
          <input id="endsAt" className={input} placeholder="YYYY-MM-DD" value={form.endsAt} onChange={(e) => set("endsAt")(e.target.value)} />
        </div>
      </div>
      <div className="mt-3">
        <button className={button} disabled={pending} onClick={() => void submit()}>
          {pending ? "Recording…" : "Record delegation"}
        </button>
        <Feedback result={result} />
      </div>
    </div>
  );
}

export function RevokeDelegationButton({ delegationId }: { delegationId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<CallResult | null>(null);
  const [reason, setReason] = useState("");
  async function submit() {
    if (!reason.trim()) {
      setResult({ ok: false, message: "Revocation records when, who and why — a reason is required." });
      return;
    }
    const res = await call(`/api/v1/family-office/delegations/${delegationId}/revoke`, "POST", { reason });
    setResult(res);
    if (res.ok) startTransition(() => router.refresh());
  }
  return (
    <div className="mt-2">
      <div className="flex gap-2">
        <input className={input + " flex-1"} placeholder="revocation reason (when/who/why is recorded)" value={reason} onChange={(e) => setReason(e.target.value)} />
        <button className={ghostButton} disabled={pending} onClick={() => void submit()}>
          {pending ? "Revoking…" : "Revoke"}
        </button>
      </div>
      <Feedback result={result} />
    </div>
  );
}
