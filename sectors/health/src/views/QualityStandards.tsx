import { PageHeader } from "../components/Chrome";
import { Classification } from "../components/Security";

/* ═══════════════════════════════════════════════════════════════════════════
   QUALITY, STANDARDS & ACCREDITATION — HEALTH_OS
   One screen; seven separate assurance metrics; no combined score anywhere.
   Mirrors the BEYU OS standards framework (root src/lib/standards) with the
   same honesty invariants. Nothing is certified, accredited, compliant or
   adopted here until recorded evidence and named-authority verification
   exist in the ledgers (health.healthcare_standards_profile,
   health.nabh_assessment_events, health.who_framework_adoptions,
   standards_catalogue / compliance_standards_records at root BEYU level).
   ═══════════════════════════════════════════════════════════════════════════ */

/* PART 57 — exactly seven metrics, individually defined, never blended. */
const QS_METRICS = [
  { code: "QS-LEGAL-COMPLIANCE", label: "Legal compliance", unit: "PERCENT", owner: "CHIEF_RISK_COMPLIANCE", note: "Statutory law, regulations and treaty obligations actually applicable in TZ Mainland/Zanzibar. Needs applicability determination + Legal sign-off per instrument." },
  { code: "QS-ISO-IMPLEMENTATION", label: "ISO implementation", unit: "PERCENT", owner: "QUALITY_MANAGER", note: "Adopted ISO requirements implemented with evidence. Internal alignment is not certification." },
  { code: "QS-ISO-CERTIFICATION", label: "ISO certification", unit: "COUNT", owner: "QUALITY_MANAGER", note: "Certificates from accredited certification bodies, independently verified. Count of verified certificates, never of scopes BEYU intends to claim." },
  { code: "QS-NABH-READINESS", label: "NABH accreditation readiness", unit: "PERCENT", owner: "HEALTH_OS_QUALITY_LEAD", note: "Facility-scoped readiness against the applicable NABH programme/edition (Hospital 6th Ed where >50 sanctioned beds)." },
  { code: "QS-NABH-STATUS", label: "NABH accreditation status", unit: "COUNT", owner: "HEALTH_OS_QUALITY_LEAD", note: "Verified NABH accreditation decisions only (independently verified decision + current certificate)." },
  { code: "QS-WHO-ADOPTION", label: "WHO guidance adoption", unit: "PERCENT", owner: "CLINICAL_GOVERNANCE_COMMITTEE", note: "WHO guidance adopted through approved clinical/governance process with evidence and review date." },
  { code: "QS-INTERNAL-POLICY", label: "Internal BEYU policy compliance", unit: "PERCENT", owner: "CHIEF_RISK_COMPLIANCE", note: "Compliance with adopted internal BEYU policy/mandatory governance; internal audit evidence only." },
] as const;

const WHO_FRAMEWORKS = [
  { ref: "WHO-GPSAP-2021", title: "Global Patient Safety Action Plan 2021–2030", relevance: "Enterprise patient-safety strategy baseline", status: "NOT_ASSESSED" },
  { ref: "WHO-IPC-GAPMF-2024", title: "Global Action Plan & Monitoring Framework on IPC 2024–2030 (WHA77(9))", relevance: "IPC programme and monitoring", status: "NOT_ASSESSED" },
  { ref: "WHO-WASH-GFA-2024", title: "WHO/UNICEF Global Framework for Action on WASH in Health Care Facilities 2024–2030", relevance: "Water, sanitation and hygiene baseline for facilities", status: "NOT_ASSESSED" },
  { ref: "WHO-MWH-2017", title: "Medication Without Harm (Bonn 2017)", relevance: "Medication safety programme alignment (PSQ indicators)", status: "NOT_ASSESSED" },
] as const;

const ISO_CANDIDATES = [
  { ref: "ISO 7101:2023", title: "Healthcare organization management — Requirements for quality of care & excellence of health services", note: "Directly relevant to hospitals. Not certified; adoption decision pending." },
  { ref: "ISO 9001:2026", title: "Quality management systems — Requirements (2026 revision; transition to 2029-09-30)", note: "General QMS. Not certified; prior editions non-current after transition." },
  { ref: "ISO 14001:2026", title: "Environmental management systems (published 2026-04-15)", note: "Environmental management. Not certified." },
  { ref: "ISO 45001:2018 + Amd 1:2024", title: "Occupational health and safety management systems", note: "OH&S. Not certified." },
  { ref: "ISO/IEC 27001:2022 + Amd 1:2024", title: "Information security management systems", note: "Security. Not certified." },
  { ref: "ISO 37301:2021 + Amd 1:2024", title: "Compliance management systems", note: "Compliance programme. Not certified." },
  { ref: "ISO 13485:2016", title: "QMS for medical devices (manufacturer scope)", note: "Only if BEYU manufactures medical devices; otherwise not applicable. Re-verify edition before use." },
  { ref: "ISO 15189:2022", title: "Medical laboratories — Requirements for quality and competence", note: "Only if BEYU operates laboratories; verify NABH laboratory programme alongside." },
  { ref: "ISO/IEC 42001:2023", title: "AI management systems", note: "Only if the AI management scope is formally adopted; not certified." },
] as const;

export function QualityStandardsScreen() {
  return (
    <div className="p-6 lg:p-8">
      <PageHeader
        title="Quality, Standards & Accreditation"
        subtitle="Tanzania law · ISO · NABH · WHO — separate layers, separate evidence, no composite score"
        actions={<><Classification level="CONFIDENTIAL" /></>}
      />

      {/* LAYER BOUNDARY */}
      <div className="card p-4 mb-6 border-l-4 border-amber-400 bg-amber-50/50">
        <div className="text-[10px] tracking-widest text-amber-800 font-bold mb-1">THE FOUR LAYERS ARE NEVER COLLAPSED</div>
        <ol className="text-[11px] text-amber-900 space-y-1 list-decimal ml-4">
          <li><strong>LAW</strong> — Tanzania Mainland &amp; Zanzibar statutes and regulators. Binding where applicable. Legal determines applicability; nothing here waives that.</li>
          <li><strong>ISO</strong> — voluntary unless a law, regulator, contract or certification pursuit binds the clause. "Aligned to ISO" is never certification.</li>
          <li><strong>NABH</strong> — voluntary accreditation (QCI, India). Never Tanzanian law, licensing or registration. Hospital 6th Edition (Jan 2025): &gt;50 sanctioned inpatient beds, whole-organisation.</li>
          <li><strong>WHO</strong> — evidence-informed guidance. Never Tanzanian law by publication. Adoption requires an approved governance decision, evidence and a review date.</li>
        </ol>
      </div>

      {/* SEVEN ASSURANCE METRICS */}
      <div className="card p-5 mb-6">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <div>
            <div className="font-display text-lg text-navy-800">Health OS — Seven Assurance Metrics</div>
            <div className="text-[11px] text-slate-500">Each moves only on real, recorded evidence. Absence of evidence is not evidence of compliance.</div>
          </div>
          <span className="text-[10px] px-2 py-1 rounded bg-amber-100 text-amber-800 font-bold tracking-widest">NOT ASSESSED — NO DATA</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-200">
                <th className="py-2 pr-3">Metric</th>
                <th className="py-2 pr-3">Unit</th>
                <th className="py-2 pr-3">Owner role</th>
                <th className="py-2">State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {QS_METRICS.map(m => (
                <tr key={m.code}>
                  <td className="py-2 pr-3">
                    <div className="font-semibold text-navy-800">{m.label}</div>
                    <div className="text-[10px] text-slate-500">{m.code}</div>
                    <div className="text-[10px] text-slate-500">{m.note}</div>
                  </td>
                  <td className="py-2 pr-3 font-mono text-slate-600">{m.unit}</td>
                  <td className="py-2 pr-3 font-mono text-[10px] text-slate-600">{m.owner}</td>
                  <td className="py-2"><span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold tracking-widest">NOT_ASSESSED</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 p-3 rounded bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
          <strong>There is intentionally no combined quality score.</strong> These seven figures must not be summed, averaged, weighted or blended, and no "overall quality %" may be published. Any request to aggregate them is refused by design (see <code>src/lib/standards/guards.ts → refuseCombinedScore</code> and <code>dashboard.ts</code>).
        </div>
      </div>

      {/* WHO + ISO */}
      <div className="grid lg:grid-cols-2 gap-4 mb-6">
        <div className="card p-5">
          <div className="font-display text-lg text-navy-800 mb-1">WHO Normative Guidance — Adoption Register (Baseline)</div>
          <div className="text-[11px] text-slate-500 mb-3">Guidance ≠ law. Adoption requires a named clinical governance decision, evidence and a review date (<code>health.who_framework_adoptions</code>).</div>
          <div className="space-y-2">
            {WHO_FRAMEWORKS.map(w => (
              <div key={w.ref} className="rounded border border-slate-200 p-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <code className="text-[10px] text-violet-700">{w.ref}</code>
                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold tracking-widest">NOT_ASSESSED</span>
                </div>
                <div className="text-xs font-semibold text-navy-800 mt-1">{w.title}</div>
                <div className="text-[10px] text-slate-500 mt-0.5">Relevance: {w.relevance}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <div className="font-display text-lg text-navy-800 mb-1">ISO Landscape — Candidates Only</div>
          <div className="text-[11px] text-slate-500 mb-3">None of these is certified or binding for BEYU. Bindingness requires a law, regulator, contract or certification pursuit; evidence lives in <code>standards_catalogue</code> / <code>compliance_standards_records</code>.</div>
          <div className="space-y-2">
            {ISO_CANDIDATES.map(s => (
              <div key={s.ref} className="rounded border border-slate-200 p-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <code className="text-[10px] text-violet-700">{s.ref}</code>
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[9px] font-bold tracking-widest">NOT_CERTIFIED</span>
                </div>
                <div className="text-xs font-semibold text-navy-800 mt-1">{s.title}</div>
                <div className="text-[10px] text-slate-500 mt-0.5">{s.note}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* HOW TO COMPLETE — honest pathway */}
      <div className="card p-5 bg-gradient-to-br from-emerald-50 via-white to-violet-50">
        <div className="font-display text-lg text-navy-800 mb-2">How this layer becomes real (no shortcuts)</div>
        <ol className="text-xs text-slate-700 space-y-1.5 list-decimal ml-4">
          <li>Determine legal applicability per instrument with Tanzania Mainland/Zanzibar counsel (Legal register at root: <code>compliance_standards_records</code> with source class STATUTORY_LAW / REGULATORY_REQUIREMENT).</li>
          <li>Adopt only the standards BEYU actually commits to, with owner, adoption basis and review date recorded — nothing is adopted by default.</li>
          <li>Implement with real evidence (documents, training records, internal audits); attach evidence references per standard.</li>
          <li>For ISO: engage an IAF MLA-accredited certification body; obtain certificate; independent verification (reference + date) is recorded in <code>compliance_standards_records</code>.</li>
          <li>For NABH: confirm programme eligibility with NABH (bed-count, whole-organisation scope), complete the lifecycle (see NABH screen) and only an independently verified NABH decision sets ACCREDITED.</li>
          <li>For WHO: pass through Clinical Governance adoption with IPC/medical staff sign-off; ADOPTED requires evidence + deciding authority + review date.</li>
          <li>Dashboard metrics stay NOT_ASSESSED and null until steps 1–6 produce data; each metric then moves independently on its own evidence.</li>
        </ol>
      </div>
    </div>
  );
}
