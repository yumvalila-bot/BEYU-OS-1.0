import { useState } from "react";
import { PageHeader } from "../components/Chrome";
import { I } from "../components/Icons";
import { Classification } from "../components/Security";
import {
  NABH_HOSPITAL, NABH_SPECIALTY, NABH_KPIS, NABH_VERIFIED_FACTS, NABH_LIFECYCLE,
} from "../services/nabh";

/* ═══════════════════════════════════════════════════════════════════════════
   NABH ACCREDITATION — HONEST BASELINE
   No objective element is claimed as met. Nothing is certified, accredited,
   or assessed until evidence exists and a named authority verifies it.
   ═══════════════════════════════════════════════════════════════════════════ */

export function NABHScreen() {
  const [tab, setTab] = useState<"overview" | "hospital" | "indicators" | "specialty" | "assessment">("overview");

  return (
    <div className="p-6 lg:p-8">
      <PageHeader
        title="NABH Accreditation"
        subtitle="National Accreditation Board for Hospitals & Healthcare Providers (QCI, India) · Hospital 6th Edition (January 2025) · nothing claimed until assessed"
        actions={<><Classification level="CONFIDENTIAL" /></>}
      />

      {/* LAYER BOUNDARY — never restate these as the same thing */}
      <div className="card p-4 mb-6 border-l-4 border-amber-400 bg-amber-50/50">
        <div className="text-[10px] tracking-widest text-amber-800 font-bold mb-1">READ THIS FIRST — FOUR LAYERS, NEVER THE SAME LAYER</div>
        <ul className="text-[11px] text-amber-900 space-y-1 list-disc ml-4">
          <li><strong>Tanzania law and regulation</strong> governs facilities in Tanzania Mainland and Zanzibar. NABH is not a Tanzanian law, licence, registration or regulator, and never substitutes for it.</li>
          <li><strong>ISO standards</strong> are voluntary unless a statute, regulator, contract or certification pursuit gives a clause binding force. Internal alignment is never certification.</li>
          <li><strong>NABH</strong> is a voluntary Indian accreditation scheme (QCI). The Hospital programme applies only to operating organisations with more than 50 sanctioned inpatient beds, whole-organisation. Eligibility must be confirmed with NABH per facility.</li>
          <li><strong>WHO</strong> normative guidance is evidence-informed guidance. It is not Tanzanian legislation unless a domestic instrument gives it legal force.</li>
        </ul>
      </div>

      {/* HERO */}
      <div className="card p-6 mb-6 text-white relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-navy-900 via-slate-800 to-slate-900" />
        <div className="absolute inset-0 bg-dot opacity-15" />
        <div className="relative grid lg:grid-cols-[1fr_auto] gap-6 items-center">
          <div>
            <div className="text-[11px] tracking-[0.3em] text-gold-400 font-semibold flex items-center gap-2">
              <I.star size={14} stroke="#D4AF37" /> NABH HOSPITAL ACCREDITATION STANDARDS · {NABH_VERIFIED_FACTS.edition.toUpperCase()}
            </div>
            <h2 className="font-display text-3xl mt-2 text-white">
              Status: <span className="text-amber-300">NOT ASSESSED</span>
            </h2>
            <p className="text-white/80 mt-2 text-sm max-w-2xl">
              {NABH_VERIFIED_FACTS.chapters} chapters · {NABH_VERIFIED_FACTS.standards} standards · {NABH_VERIFIED_FACTS.objectiveElements} objective elements
              ({NABH_VERIFIED_FACTS.core} Core · {NABH_VERIFIED_FACTS.commitment} Commitment · {NABH_VERIFIED_FACTS.achievement} Achievement · {NABH_VERIFIED_FACTS.excellence} Excellence).
              Objective elements are not reproduced here; they must be imported from the official NABH document through the governed import path before any element can be assessed.
            </p>
            <div className="flex flex-wrap gap-2 mt-4">
              <span className="text-[10px] px-2 py-1 rounded-full bg-white/10 border border-white/15">Hospital 6th Ed (Jan 2025)</span>
              <span className="text-[10px] px-2 py-1 rounded-full bg-white/10 border border-white/15">&gt; 50 sanctioned inpatient beds</span>
              <span className="text-[10px] px-2 py-1 rounded-full bg-white/10 border border-white/15">Whole-organisation scope</span>
              <span className="text-[10px] px-2 py-1 rounded-full bg-white/10 border border-white/15">QCI · India</span>
              <span className="text-[10px] px-2 py-1 rounded-full bg-white/10 border border-white/15">Not Tanzanian law</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 text-center min-w-[280px]">
            <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-3">
              <div className="font-display text-2xl text-amber-300">0</div>
              <div className="text-[9px] tracking-widest text-white/70 mt-0.5">ELEMENTS ASSESSED</div>
            </div>
            <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-3">
              <div className="font-display text-2xl text-amber-300">—</div>
              <div className="text-[9px] tracking-widest text-white/70 mt-0.5">% MET (NO DATA)</div>
            </div>
            <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-3">
              <div className="font-display text-2xl text-amber-300">0</div>
              <div className="text-[9px] tracking-widest text-white/70 mt-0.5">CERTIFICATES VERIFIED</div>
            </div>
            <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-3">
              <div className="font-display text-2xl text-amber-300">{NABH_KPIS.coreElements}</div>
              <div className="text-[9px] tracking-widest text-white/70 mt-0.5">CORE ELEMENTS (ED.6)</div>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg w-fit mb-5">
        {[
          { id: "overview", l: "Framework & Evidence" },
          { id: "hospital", l: "10 Hospital Chapters" },
          { id: "indicators", l: "Quality Indicators (PSQ.3)" },
          { id: "specialty", l: "NABH Programmes" },
          { id: "assessment", l: "Accreditation Lifecycle" },
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3 py-2 rounded-md text-xs font-semibold transition ${tab === t.id ? "bg-white text-navy-800 shadow" : "text-slate-500"}`}
          >
            {t.l}
          </button>
        ))}
      </div>

      {tab === "overview" && <OverviewTab />}
      {tab === "hospital" && <HospitalTab />}
      {tab === "indicators" && <IndicatorsTab />}
      {tab === "specialty" && <SpecialtyTab />}
      {tab === "assessment" && <LifecycleTab />}
    </div>
  );
}

/* ─────────────────── Overview ─────────────────── */

function OverviewTab() {
  return (
    <>
      <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {[
          { l: "Edition", v: "6th Ed", s: NABH_VERIFIED_FACTS.effectiveDate + " effective", c: "#0B1D3A" },
          { l: "Standards", v: String(NABH_VERIFIED_FACTS.standards), s: "across 10 chapters", c: "#1E3A8A" },
          { l: "Objective Elements", v: String(NABH_VERIFIED_FACTS.objectiveElements), s: "not yet assessed", c: "#7c3aed" },
          { l: "Core Elements", v: String(NABH_VERIFIED_FACTS.core), s: "all required", c: "#059669" },
        ].map(k => (
          <div key={k.l} className="card p-5">
            <div className="text-[11px] text-slate-500">{k.l}</div>
            <div className="font-display text-3xl mt-1" style={{ color: k.c }}>{k.v}</div>
            <div className="text-[11px] text-slate-500 mt-1">{k.s}</div>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-4 mb-6">
        <div className="card p-5">
          <div className="font-display text-lg text-navy-800 mb-2">Verified Facts (as of 2026-12-02)</div>
          <div className="text-xs text-slate-600 space-y-1.5">
            <div><span className="font-semibold text-navy-800">Edition:</span> {NABH_VERIFIED_FACTS.edition}</div>
            <div><span className="font-semibold text-navy-800">Issuing body:</span> {NABH_VERIFIED_FACTS.issuingBody}</div>
            <div><span className="font-semibold text-navy-800">Scope:</span> operating healthcare organisations with <strong>more than {NABH_VERIFIED_FACTS.hospitalScopeBedThreshold} sanctioned inpatient beds</strong>; whole-organisation</div>
            <div><span className="font-semibold text-navy-800">5th edition:</span> closed to new applicants — {NABH_VERIFIED_FACTS.previousEdition}</div>
            <div><span className="font-semibold text-navy-800">Source:</span> <a className="text-violet-700 underline break-all" href={NABH_VERIFIED_FACTS.sourceUrl} target="_blank" rel="noreferrer">NABH Accreditation Standards for Hospitals — 6th Edition (official PDF, VERIFIED 2026-12-02)</a> — OEs are copyrighted and not reproduced; element-level content imports only through the governed path</div>
            <div><span className="font-semibold text-navy-800">Aggregate check:</span> 10 chapters · 100 standards · 639 OEs (105/457/60/17) cross-checked against the published edition; re-confirm before any claim</div>
          </div>
        </div>

        <div className="card p-5">
          <div className="font-display text-lg text-navy-800 mb-2">What BEYU genuinely provides</div>
          <ul className="text-xs text-slate-700 space-y-1.5 list-disc ml-4">
            <li>A standards catalogue + evidence ledger (root BEYU: <code>standards_catalogue</code>, <code>compliance_standards_records</code>) where assessments are recorded per facility and verified by named, authorised staff.</li>
            <li>Healthcare-profiles for facility-scoped implementation state (<code>health.healthcare_standards_profile</code>) with RLS and fail-closed checks (CERTIFIED requires verification).</li>
            <li>NABH assessment event ledger (<code>health.nabh_assessment_events</code>) for the accreditation lifecycle, with certificate-verified decision enforcement.</li>
            <li>WHO framework adoption ledger (<code>health.who_framework_adoptions</code>) recording evidence-based adoption decisions.</li>
            <li>A gap framework to score objective elements once the official document is imported — no element text is invented or reproduced.</li>
          </ul>
          <div className="mt-3 p-3 rounded bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
            Nothing here is a certificate, a score or an accreditation. Claims of NABH accreditation may only be made against an independent NABH decision and a current verified certificate.
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-5 gap-3">
        {NABH_HOSPITAL.map(c => (
          <div key={c.code} className="card p-4" style={{ borderTopColor: c.color, borderTopWidth: 4 }}>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] tracking-widest font-bold text-slate-500">{c.code}</span>
              <I.shield size={16} stroke={c.color} />
            </div>
            <div className="font-display text-sm text-navy-800 leading-tight">{c.fullTitle}</div>
            <div className="text-[10px] text-amber-700 font-semibold mt-2">NOT ASSESSED — awaiting import of official OEs</div>
          </div>
        ))}
      </div>
    </>
  );
}

/* ─────────────────── Hospital Chapters Tab ─────────────────── */

function HospitalTab() {
  return (
    <div className="card p-6">
      <div className="font-display text-lg text-navy-800 mb-1">NABH Hospital 6th Edition — Chapter Structure</div>
      <div className="text-xs text-slate-500 mb-4">10 chapters · 100 standards · 639 objective elements. Objective-element text is copyrighted to NABH/QCI and is not reproduced; it is imported from the official document only.</div>
      <div className="grid md:grid-cols-2 gap-3">
        {NABH_HOSPITAL.map(c => (
          <div key={c.code} className="rounded-lg border border-slate-200 p-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-lg flex items-center justify-center font-display font-bold text-white" style={{ background: c.color }}>{c.code}</div>
              <div>
                <div className="font-semibold text-navy-800">{c.fullTitle}</div>
                <div className="text-[11px] text-slate-500">{c.description}</div>
              </div>
            </div>
            <div className="mt-3 text-[10px] text-amber-700 font-semibold">0 / — elements assessed · NOT ASSESSED</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─────────────────── Quality Indicators Tab ─────────────────── */

function IndicatorsTab() {
  return (
    <>
      <div className="card p-5 mb-4 border-l-4 border-amber-400 bg-amber-50/50">
        <div className="text-[10px] tracking-widest text-amber-800 font-bold mb-1">PSQ.3 — 32 KEY QUALITY INDICATORS</div>
        <p className="text-xs text-amber-900">
          The 6th Edition organises key indicators into four groups. BEYU does not publish fabricated rates here.
          A facility may only show indicators after <strong>real collection begins</strong> (denominator, numerators, frequency, target, owner and evidence reference defined).
          No indicator may be combined into a single composite "quality score".
        </p>
        <div className="grid md:grid-cols-4 gap-2 mt-3">
          {NABH_KPIS.indicatorGroups.map(g => (
            <div key={g} className="rounded border border-amber-200 bg-white px-3 py-2 text-[11px] text-amber-900">{g}</div>
          ))}
        </div>
      </div>

      <div className="card p-6 text-center">
        <I.analytics size={32} stroke="#b45309" className="mx-auto mb-2" />
        <div className="font-display text-lg text-navy-800">No indicator data collected yet</div>
        <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
          Indicators appear here only when a facility adopts the framework, defines its PSQ.3 measurement plan and records real values with sources. Until then this view intentionally shows nothing.
        </p>
      </div>
    </>
  );
}

/* ─────────────────── Programmes Tab ─────────────────── */

function SpecialtyTab() {
  return (
    <>
      <div className="card p-5 mb-4 bg-gradient-to-br from-navy-800 to-slate-800 text-white">
        <div className="text-[11px] tracking-widest text-gold-400">NABH PROGRAMMES — CANDIDATES, NOT ELIGIBILITY</div>
        <div className="font-display text-2xl mt-1">Investigate per facility · verify with NABH before any claim</div>
        <p className="text-white/80 text-sm mt-2 max-w-2xl">
          Each programme below lists its applicability rule as a starting point only. Being listed here is not a finding that the programme applies, is available, or is current, and authorisation to pursue any programme requires a documented management decision plus NABH confirmation.
        </p>
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3">
        {NABH_SPECIALTY.map(s => {
          const Ico = I[s.icon as keyof typeof I] ?? I.building;
          return (
            <div key={s.code} className="card overflow-hidden" style={{ borderTopColor: s.color, borderTopWidth: 4 }}>
              <div className="p-5">
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ background: `${s.color}15` }}>
                      <Ico size={16} stroke={s.color} />
                    </div>
                    <div>
                      <div className="text-[10px] tracking-widest text-slate-500 font-bold">{s.code}</div>
                      <div className="font-display text-base text-navy-800 leading-tight">{s.title}</div>
                    </div>
                  </div>
                  <span className="text-[9px] px-2 py-0.5 rounded font-bold tracking-widest bg-amber-100 text-amber-800">NOT ASSESSED</span>
                </div>
                <div className="text-xs text-slate-600 mb-2">{s.fullTitle}</div>
                <div className="text-[11px] text-slate-500 italic mb-2">{s.applicableTo}</div>
                <div className="text-[11px] text-slate-600 border-t border-slate-100 pt-2">{s.note}</div>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ─────────────────── Accreditation Lifecycle Tab ─────────────────── */

function LifecycleTab() {
  const stageLabel = (s: string) => s.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  return (
    <>
      <div className="grid lg:grid-cols-3 gap-4 mb-4">
        <div className="card p-5 lg:col-span-2 bg-gradient-to-br from-violet-50 to-slate-50">
          <div className="font-display text-xl text-navy-800">The Accreditation Lifecycle (PART 52.5)</div>
          <p className="text-sm text-slate-700 mt-1">
            Every stage requires evidence recorded by a named authority. No stage is auto-advanced by software.
            ACCREDITED may only be set when NABH issues a decision and a current certificate is independently verified (verified_by + verified_at).
          </p>
        </div>
        <div className="card p-5 bg-slate-100">
          <div className="text-[11px] tracking-widest text-slate-500">CURRENT STAGE</div>
          <div className="font-display text-xl text-navy-800 mt-1">Eligibility Assessment</div>
          <div className="text-xs text-slate-500 mt-1">Not started — pending facility sanctioned-bed count and a management decision to pursue NABH at all.</div>
        </div>
      </div>

      <div className="card p-6">
        <div className="space-y-2">
          {NABH_LIFECYCLE.map((s, i) => (
            <div key={s} className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold bg-slate-200 text-slate-500">{i + 1}</div>
              <div className="flex-1 text-sm text-slate-700">{stageLabel(s)}</div>
              <span className="text-[9px] px-2 py-0.5 rounded bg-slate-100 text-slate-500 font-semibold tracking-widest">PENDING</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
