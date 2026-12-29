"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";

export type DiagramLayerId = "control-plane" | "operating-kernel" | "intelligence-layer";

type DiagramLayer = {
  readonly id: DiagramLayerId;
  readonly index: string;
  readonly name: string;
  readonly badge: string;
  readonly summary: string;
  readonly components: readonly string[];
  readonly boundaryNote: string;
  readonly href: string;
  readonly hrefLabel: string;
};

const ARCHITECTURE_LAYERS: readonly DiagramLayer[] = [
  {
    id: "control-plane",
    index: "Layer 01",
    name: "Constitutional Control Plane",
    badge: "Institutional Sovereignty",
    summary:
      "Establishes constitutional governance, charters, board resolutions, delegated authority, policy gates, and Segregation of Duties across the entire BEYU institution.",
    components: [
      "Constitutional Governance & Charters",
      "Multi-Company Management (MCM)",
      "Family Office Shared Capability (6 Categories)",
      "BEYU Foundation Sister Organization Boundary",
      "Capital Governance & Fiduciary Oversight",
    ],
    boundaryNote:
      "Authority originates in recorded human governance decisions. Neither a hostname nor an advisory AI layer can mint or widen institutional authority.",
    href: "/governance",
    hrefLabel: "Explore Governance & Structure",
  },
  {
    id: "operating-kernel",
    index: "Layer 02",
    name: "Enterprise Operating Kernel",
    badge: "Four Sector OSs + Shared Capabilities",
    summary:
      "Enforces one canonical GlobalUserID, tenant and entity isolation, PostgreSQL Row Level Security, hash-chained audit trails, and canonical employee records across all four Sector Operating Systems.",
    components: [
      "Health OS — Federated Care & Clinical Operations",
      "Finance OS — Canonical Ledger, Treasury & Controls",
      "Agriculture OS — Farms, Livestock & Traceability",
      "Ujenzi OS — Engineering, Sites, BOQ & Handover",
      "HCM Canonical Employee Master + Risk & Assurance",
    ],
    boundaryNote:
      "The Sector OS catalogue is constitutionally closed at four. Every request re-evaluates session, tenant, entity, classification, RBAC/ABAC, and RLS server-side.",
    href: "/ecosystem",
    hrefLabel: "Explore the BEYU Ecosystem",
  },
  {
    id: "intelligence-layer",
    index: "Layer 03",
    name: "Governed Intelligence Layer",
    badge: "NOELIA on HIVE Runtime",
    summary:
      "Delivers permission-aware analysis, institutional memory, structured briefs, and decision support through one canonical intelligence identity — NOELIA — orchestrated by the HIVE runtime.",
    components: [
      "Single Canonical Identity — NOELIA (Queen Bee)",
      "HIVE Governed Orchestration & Tool Substrate",
      "Permission-Scoped Retrieval & Classification Guard",
      "End-to-End Attributable Prompt & Action Audit",
      "Mandatory Human Authorization for Material Actions",
    ],
    boundaryNote:
      "NOELIA is advisory by design: there are no sector-specific NOELIA personas, and NOELIA never autonomously approves or executes material actions.",
    href: "/noelia",
    hrefLabel: "Explore NOELIA & HIVE",
  },
];

/**
 * Interactive, keyboard-accessible 3-layer constitutional architecture explorer
 * paired with a custom vector schematic. Works seamlessly with Tab/Arrow/Click
 * and respects `prefers-reduced-motion`.
 */
export function ConstitutionalArchitectureExplorer() {
  const [activeId, setActiveId] = useState<DiagramLayerId>("control-plane");
  const activeLayer = ARCHITECTURE_LAYERS.find((layer) => layer.id === activeId) ?? ARCHITECTURE_LAYERS[0];

  return (
    <div className="beyu-arch-explorer">
      <div className="beyu-arch-diagram-col">
        <div
          className="beyu-arch-tablist"
          role="tablist"
          aria-label="BEYU Constitutional Architecture Layers"
        >
          {ARCHITECTURE_LAYERS.map((layer) => {
            const selected = layer.id === activeLayer.id;
            return (
              <button
                key={layer.id}
                id={`arch-tab-${layer.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`arch-panel-${layer.id}`}
                onClick={() => setActiveId(layer.id)}
                className={selected ? "beyu-arch-tab is-active" : "beyu-arch-tab"}
              >
                <span className="beyu-arch-tab-index">{layer.index}</span>
                <span className="beyu-arch-tab-title">{layer.name}</span>
                <span className="beyu-arch-tab-badge">{layer.badge}</span>
              </button>
            );
          })}
        </div>

        <svg
          viewBox="0 0 560 250"
          className="beyu-arch-vector-svg"
          role="img"
          aria-label="Three-layer BEYU constitutional architecture schematic connecting Control Plane, Operating Kernel, and Governed Intelligence"
        >
          <defs>
            <linearGradient id="beyuArchNavy" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0B1F4D" />
              <stop offset="100%" stopColor="#07152F" />
            </linearGradient>
            <linearGradient id="beyuArchGold" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#D4A017" />
              <stop offset="50%" stopColor="#F4C84A" />
              <stop offset="100%" stopColor="#D4A017" />
            </linearGradient>
          </defs>

          <rect x="4" y="4" width="552" height="242" rx="6" fill="url(#beyuArchNavy)" stroke="#D4A017" strokeOpacity="0.45" strokeWidth="1.1" />

          {/* Layer 1 Band */}
          <g opacity={activeLayer.id === "control-plane" ? 1 : 0.62}>
            <rect
              x="28"
              y="22"
              width="504"
              height="54"
              rx="10"
              fill={activeLayer.id === "control-plane" ? "#133172" : "#0B1E49"}
              stroke={activeLayer.id === "control-plane" ? "#F4C84A" : "#4E6A9E"}
              strokeWidth={activeLayer.id === "control-plane" ? "2" : "1.2"}
            />
            <circle cx="56" cy="49" r="12" fill="#D4A017" fillOpacity="0.22" stroke="#F4C84A" strokeWidth="1.4" />
            <text x="56" y="53" textAnchor="middle" fill="#F4C84A" fontSize="10" fontWeight="800">01</text>
            <text x="80" y="45" fill="#FFFFFF" fontSize="13" fontWeight="800">Constitutional Control Plane</text>
            <text x="80" y="62" fill="#CBD8F0" fontSize="9.5">Charters • Policy Gates • Segregation of Duties • MCM • Family Office • Foundation</text>
          </g>

          {/* Vertical Governance Spine */}
          <line x1="180" y1="76" x2="180" y2="98" stroke="url(#beyuArchGold)" strokeWidth="2" strokeDasharray="3 3" />
          <line x1="280" y1="76" x2="280" y2="98" stroke="url(#beyuArchGold)" strokeWidth="2" />
          <line x1="380" y1="76" x2="380" y2="98" stroke="url(#beyuArchGold)" strokeWidth="2" strokeDasharray="3 3" />

          {/* Layer 2 Band */}
          <g opacity={activeLayer.id === "operating-kernel" ? 1 : 0.62}>
            <rect
              x="28"
              y="98"
              width="504"
              height="56"
              rx="10"
              fill={activeLayer.id === "operating-kernel" ? "#133172" : "#0B1E49"}
              stroke={activeLayer.id === "operating-kernel" ? "#F4C84A" : "#4E6A9E"}
              strokeWidth={activeLayer.id === "operating-kernel" ? "2" : "1.2"}
            />
            <circle cx="56" cy="126" r="12" fill="#536D46" fillOpacity="0.38" stroke="#9ED384" strokeWidth="1.4" />
            <text x="56" y="130" textAnchor="middle" fill="#E6F5DE" fontSize="10" fontWeight="800">02</text>
            <text x="80" y="121" fill="#FFFFFF" fontSize="13" fontWeight="800">Enterprise Operating Kernel</text>
            <text x="80" y="138" fill="#CBD8F0" fontSize="9.3">GlobalUserID • RBAC/ABAC • Forced RLS • Health OS • Finance OS • Agriculture OS • Ujenzi OS</text>
          </g>

          {/* Vertical Governance Spine */}
          <line x1="180" y1="154" x2="180" y2="176" stroke="url(#beyuArchGold)" strokeWidth="2" strokeDasharray="3 3" />
          <line x1="280" y1="154" x2="280" y2="176" stroke="url(#beyuArchGold)" strokeWidth="2" />
          <line x1="380" y1="154" x2="380" y2="176" stroke="url(#beyuArchGold)" strokeWidth="2" strokeDasharray="3 3" />

          {/* Layer 3 Band */}
          <g opacity={activeLayer.id === "intelligence-layer" ? 1 : 0.62}>
            <rect
              x="28"
              y="176"
              width="504"
              height="52"
              rx="10"
              fill={activeLayer.id === "intelligence-layer" ? "#133172" : "#0B1E49"}
              stroke={activeLayer.id === "intelligence-layer" ? "#F4C84A" : "#4E6A9E"}
              strokeWidth={activeLayer.id === "intelligence-layer" ? "2" : "1.2"}
            />
            <circle cx="56" cy="202" r="12" fill="#D4A017" fillOpacity="0.22" stroke="#F4C84A" strokeWidth="1.4" />
            <text x="56" y="206" textAnchor="middle" fill="#F4C84A" fontSize="10" fontWeight="800">03</text>
            <text x="80" y="198" fill="#FFFFFF" fontSize="13" fontWeight="800">Governed Intelligence Layer (NOELIA • HIVE)</text>
            <text x="80" y="214" fill="#CBD8F0" fontSize="9.5">Permission-Scoped Advisory Intelligence • Audit Provenance • Human Accountability</text>
          </g>
        </svg>
      </div>

      <div
        id={`arch-panel-${activeLayer.id}`}
        role="tabpanel"
        aria-labelledby={`arch-tab-${activeLayer.id}`}
        className="beyu-arch-detail-card"
      >
        <div className="beyu-arch-detail-head">
          <span className="beyu-ds-pill beyu-ds-pill-gold">{activeLayer.index}</span>
          <span className="beyu-arch-detail-badge">{activeLayer.badge}</span>
        </div>
        <h3 className="beyu-arch-detail-title">{activeLayer.name}</h3>
        <p className="beyu-arch-detail-summary">{activeLayer.summary}</p>

        <h4 className="beyu-arch-detail-subhead">Governed Architectural Scope</h4>
        <ul className="beyu-arch-detail-list">
          {activeLayer.components.map((component) => (
            <li key={component}>{component}</li>
          ))}
        </ul>

        <div className="beyu-arch-boundary-box">
          <strong>Constitutional Invariant:</strong> {activeLayer.boundaryNote}
        </div>

        <div className="beyu-arch-detail-footer">
          <Link href={activeLayer.href} className="beyu-ds-btn-outline-navy">
            <span>{activeLayer.hrefLabel}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

/**
 * The constitutional chain of authority — BEYU Family Trust → BEYU Holding
 * Company → Country Holding Companies → Sector Operating Companies.
 *
 * WHY HTML, NOT SVG. This diagram is the institutional org chart, so it has to
 * stay readable at 360px and it has to be legible to a screen reader. Building it
 * from an ordered list plus CSS gives four real semantic tiers (a numbered
 * `<ol>`), text that reflows instead of scaling down, and no duplicated artwork
 * narration. Every claim below is a governance-boundary statement, never a
 * financial, legal-completion or performance claim.
 *
 * The BEYU OS band is rendered as a CONTROL PLANE across the chain — it sits
 * under all four tiers and is explicitly labelled as not being a holding
 * company, because "BEYU OS is a company" is the one misreading this diagram
 * exists to prevent.
 */
export function ConstitutionalChainSchematic() {
  const tiers = [
    {
      index: "Tier 01",
      name: "BEYU Family Trust",
      role: "Founding fiduciary authority",
      detail:
        "The trust deed, beneficiaries and trustee obligations from which all institutional authority is derived. Authority originates here as a recorded human governance decision.",
    },
    {
      index: "Tier 02",
      name: "BEYU Holding Company",
      role: "Group holding institution",
      detail:
        "The group holding company through which the trust exercises stewardship: charters, board resolutions, reserved matters, capital allocation and group-wide policy.",
    },
    {
      index: "Tier 03",
      name: "Country Holding Companies",
      role: "Jurisdictional holding layer",
      detail:
        "The per-country holding company intended to hold local interests and defer to local statutory, tax and regulatory obligation within the group framework.",
    },
    {
      index: "Tier 04",
      name: "Sector Operating Companies",
      role: "Operating institutions",
      detail:
        "The operating companies through which healthcare, finance, agriculture and engineering construction are actually delivered. Each Sector Operating System runs inside this tier.",
    },
  ] as const;

  const controlLayers = [
    {
      title: "Constitutional control plane",
      detail: "Charters, delegated authority, policy gates and Segregation of Duties recorded as institutional truth.",
    },
    {
      title: "Enterprise operating kernel",
      detail: "One GlobalUserID, tenant and entity isolation, forced Row Level Security and hash-chained audit provenance.",
    },
    {
      title: "Governed intelligence layer",
      detail: "NOELIA on the HIVE runtime: permission-aware, advisory by design, human-authorised for material actions.",
    },
  ] as const;

  return (
    <div className="beyu-chain">
      <ol className="beyu-chain-list">
        {tiers.map((tier) => (
          <li key={tier.index} className="beyu-chain-tier">
            <span className="beyu-chain-index">{tier.index}</span>
            <h3 className="beyu-chain-name">{tier.name}</h3>
            <p className="beyu-chain-role">{tier.role}</p>
            <p className="beyu-chain-detail">{tier.detail}</p>
          </li>
        ))}
      </ol>

      <div className="beyu-chain-control">
        <div className="beyu-chain-control-head">
          <span className="beyu-chain-control-eyebrow">CONSTITUTIONAL CONTROL PLANE · NOT A HOLDING COMPANY</span>
          <h3 className="beyu-chain-control-title">BEYU OS</h3>
          <p className="beyu-chain-control-note">
            BEYU OS runs beneath all four tiers as the constitutional control plane, the enterprise operating kernel and
            the governed intelligence layer. It is not a holding company, it holds no institutional authority of its
            own, and it can neither mint nor widen the authority conferred by the tiers above it.
          </p>
        </div>
        <ul className="beyu-chain-control-layers">
          {controlLayers.map((layer) => (
            <li key={layer.title}>
              <strong>{layer.title}</strong>
              <span>{layer.detail}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * Custom vector diagram of the HIVE Orchestration & NOELIA Single-Identity
 * Governance Boundary. Pure inline SVG — zero external dependencies.
 */
export function HiveGovernanceSchematic() {
  return (
    <div
      className="beyu-hive-diagram-wrap"
      /*
       * Below 767px this wrapper is the diagram's own horizontal scroll
       * container (the alternative was shrinking 10px labels to ~5px). A
       * scrollable region must be reachable by keyboard, so it carries an
       * explicit tab stop and a group name — axe `scrollable-region-focusable`.
       */
      tabIndex={0}
      role="group"
      aria-label="Governance schematic, scroll horizontally to reach every gate"
    >
      <svg
        viewBox="0 0 600 320"
        className="beyu-hive-svg"
        role="img"
        aria-label="HIVE runtime diagram showing NOELIA as one governed advisory identity bounded by permissions, policy checks, audit trails, and human authorization"
      >
        <defs>
          <linearGradient id="hiveBg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#07152F" />
            <stop offset="55%" stopColor="#0B1F4D" />
            <stop offset="100%" stopColor="#091A3E" />
          </linearGradient>
          <radialGradient id="hiveCoreGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#D4A017" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#D4A017" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width="600" height="320" rx="6" fill="url(#hiveBg)" stroke="#D4A017" strokeOpacity="0.4" strokeWidth="1.1" />
        <circle cx="300" cy="160" r="128" fill="url(#hiveCoreGlow)" />

        {/* Hexagonal HIVE cell lattice */}
        <polygon
          points="300,66 376,110 376,198 300,242 224,198 224,110"
          fill="#0E275E"
          fillOpacity="0.72"
          stroke="#F4C84A"
          strokeWidth="1.8"
        />
        <polygon
          points="300,90 356,122 356,186 300,218 244,186 244,122"
          fill="#081738"
          stroke="#60A5FA"
          strokeOpacity="0.55"
          strokeWidth="1.2"
          strokeDasharray="4 4"
        />

        {/* Connector lines to 4 governance gates */}
        <line x1="168" y1="88" x2="234" y2="120" stroke="#F4C84A" strokeWidth="1.6" />
        <line x1="432" y1="88" x2="366" y2="120" stroke="#F4C84A" strokeWidth="1.6" />
        <line x1="168" y1="232" x2="234" y2="192" stroke="#9ED384" strokeWidth="1.6" />
        <line x1="432" y1="232" x2="366" y2="192" stroke="#9ED384" strokeWidth="1.6" />

        {/* Central Queen Bee Core */}
        <text x="300" y="144" textAnchor="middle" fill="#F4C84A" fontSize="15" fontWeight="800" letterSpacing="1.6">
          NOELIA
        </text>
        <text x="300" y="162" textAnchor="middle" fill="#FFFFFF" fontSize="10.5" fontWeight="700">
          Single Governed Identity
        </text>
        <rect x="252" y="172" width="96" height="22" rx="11" fill="#D4A017" fillOpacity="0.2" stroke="#F4C84A" strokeWidth="1" />
        <text x="300" y="187" textAnchor="middle" fill="#F4C84A" fontSize="9.5" fontWeight="800" letterSpacing="1">
          HIVE RUNTIME
        </text>

        {/* Gate 1: Top-left */}
        <rect x="20" y="54" width="158" height="62" rx="4" fill="#0D2354" stroke="#60A5FA" strokeOpacity="0.55" strokeWidth="1" />
        <text x="34" y="77" fill="#F4C84A" fontSize="9.5" fontWeight="800" letterSpacing="0.7">01 · IDENTITY</text>
        <text x="34" y="94" fill="#FFFFFF" fontSize="11" fontWeight="700">RBAC + ABAC Scope</text>
        <text x="34" y="108" fill="#BFD3F7" fontSize="9">Caller permissions only</text>

        {/* Gate 2: Top-right */}
        <rect x="422" y="54" width="158" height="62" rx="4" fill="#0D2354" stroke="#60A5FA" strokeOpacity="0.55" strokeWidth="1" />
        <text x="436" y="77" fill="#F4C84A" fontSize="9.5" fontWeight="800" letterSpacing="0.7">02 · DATA TIER</text>
        <text x="436" y="94" fill="#FFFFFF" fontSize="11" fontWeight="700">Tenant &amp; RLS Guard</text>
        <text x="436" y="108" fill="#BFD3F7" fontSize="9">Classification enforced</text>

        {/* Gate 3: Bottom-left */}
        <rect x="20" y="204" width="158" height="62" rx="4" fill="#0D2354" stroke="#9ED384" strokeOpacity="0.6" strokeWidth="1" />
        <text x="34" y="227" fill="#9ED384" fontSize="9.5" fontWeight="800" letterSpacing="0.7">03 · PROVENANCE</text>
        <text x="34" y="244" fill="#FFFFFF" fontSize="11" fontWeight="700">Hash-Chained Audit</text>
        <text x="34" y="258" fill="#BFD3F7" fontSize="9">Every prompt &amp; tool logged</text>

        {/* Gate 4: Bottom-right */}
        <rect x="422" y="204" width="158" height="62" rx="4" fill="#0D2354" stroke="#F4C84A" strokeOpacity="0.7" strokeWidth="1" />
        <text x="436" y="227" fill="#F4C84A" fontSize="9.5" fontWeight="800" letterSpacing="0.7">04 · AUTHORITY</text>
        <text x="436" y="244" fill="#FFFFFF" fontSize="11" fontWeight="700">Human Approval</text>
        <text x="436" y="258" fill="#BFD3F7" fontSize="9">Advisory; never autonomous</text>

        {/* Bottom constitutional caption bar */}
        <text x="300" y="296" textAnchor="middle" fill="#CBD8F0" fontSize="8.3" fontWeight="600">
          Intelligence • Governance • Care — One NOELIA across Health, Finance, Agriculture, Ujenzi, Foundation &amp; Family Office
        </text>
      </svg>
    </div>
  );
}

/**
 * Custom vector diagram of the 8-Destination BEYU Institutional Topology,
 * distinguishing the Central Control Plane, the 4 Sector OSs, the independent
 * BEYU Foundation sister organization, Family Office shared capability, and NOELIA.
 */
export function EcosystemTopologySchematic() {
  return (
    <div
      className="beyu-topology-wrap"
      tabIndex={0}
      role="group"
      aria-label="Ecosystem topology, scroll horizontally to reach every destination"
    >
      <svg
        viewBox="0 0 760 330"
        className="beyu-topology-svg"
        role="img"
        aria-label="BEYU ecosystem topology showing BEYU Central, the four Sector Operating Systems, independent nonprofit sister organization BEYU Foundation, shared capability Family Office, and governed intelligence Noelia AI"
      >
        <defs>
          <linearGradient id="topoBg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F7F5EF" />
            <stop offset="100%" stopColor="#EDF3FA" />
          </linearGradient>
        </defs>

        <rect width="760" height="330" rx="6" fill="url(#topoBg)" stroke="#D7E2F0" strokeWidth="1" />

        {/* Central BEYU Control Plane Hub */}
        <rect x="255" y="22" width="250" height="62" rx="5" fill="#0B1F4D" stroke="#D4A017" strokeWidth="1.4" />
        <text x="380" y="47" textAnchor="middle" fill="#F4C84A" fontSize="10" fontWeight="800" letterSpacing="1.4">
          CONSTITUTIONAL CONTROL PLANE
        </text>
        <text x="380" y="67" textAnchor="middle" fill="#FFFFFF" fontSize="14.5" fontWeight="800">
          BEYU Central
        </text>

        {/* Spine lines from BEYU Central to 4 Sector OSs */}
        <path d="M380 84 V114 M106 114 H654 M106 114 V134 M288 114 V134 M472 114 V134 M654 114 V134" fill="none" stroke="#0B1F4D" strokeOpacity="0.35" strokeWidth="1.8" />

        {/* Four Sector Operating Systems (Constitutionally Closed at Four) */}
        {[
          { x: 24, title: "Health OS", sub: "Federated Care", tag: "SECTOR OS · 01", color: "#0E3A6E" },
          { x: 206, title: "Finance OS", sub: "Ledger & Treasury", tag: "SECTOR OS · 02", color: "#0B1F4D" },
          { x: 390, title: "Agriculture OS", sub: "Farms & Traceability", tag: "SECTOR OS · 03", color: "#2D5233" },
          { x: 572, title: "Ujenzi OS", sub: "Engineering & Sites", tag: "SECTOR OS · 04", color: "#1B3358" },
        ].map((item) => (
          <g key={item.title} transform={`translate(${item.x}, 134)`}>
            <rect width="164" height="72" rx="4" fill={item.color} stroke="#D4A017" strokeOpacity="0.6" strokeWidth="1.1" />
            <text x="16" y="23" fill="#F4C84A" fontSize="9" fontWeight="800" letterSpacing="1">
              {item.tag}
            </text>
            <text x="16" y="43" fill="#FFFFFF" fontSize="13.5" fontWeight="800">
              {item.title}
            </text>
            <text x="16" y="59" fill="#DBE7FA" fontSize="10.5">
              {item.sub}
            </text>
          </g>
        ))}

        {/* Horizontal Governance Bus to Non-OS Institutional Surfaces */}
        <path d="M135 234 H625 M135 234 V246 M380 206 V246 M625 234 V246" fill="none" stroke="#D4A017" strokeWidth="1.8" strokeDasharray="4 4" />

        {/* Non-OS Destinations — Explicitly Typed */}
        <g transform="translate(24, 246)">
          <rect width="222" height="64" rx="4" fill="#FFFFFF" stroke="#536D46" strokeWidth="1.3" />
          <text x="14" y="22" fill="#3D5632" fontSize="8.4" fontWeight="800" letterSpacing="0.6">
            SISTER NONPROFIT ORGANIZATION
          </text>
          <text x="14" y="41" fill="#0B1F4D" fontSize="13" fontWeight="800">
            BEYU Foundation
          </text>
          <text x="14" y="55" fill="#4B5D7A" fontSize="9.3">
            Independent governance • Not a Sector OS
          </text>
        </g>

        <g transform="translate(269, 246)">
          <rect width="222" height="64" rx="4" fill="#FFFFFF" stroke="#D4A017" strokeWidth="1.3" />
          <text x="14" y="22" fill="#8A6A12" fontSize="8.4" fontWeight="800" letterSpacing="0.6">
            SHARED CAPABILITY (6 CATEGORIES)
          </text>
          <text x="14" y="41" fill="#0B1F4D" fontSize="13" fontWeight="800">
            Family Office
          </text>
          <text x="14" y="55" fill="#4B5D7A" fontSize="9.3">
            Stewardship &amp; trust • Inside BEYU OS
          </text>
        </g>

        <g transform="translate(514, 246)">
          <rect width="222" height="64" rx="4" fill="#FFFFFF" stroke="#0B1F4D" strokeWidth="1.3" />
          <text x="14" y="22" fill="#0B1F4D" fontSize="8.4" fontWeight="800" letterSpacing="0.6">
            GOVERNED AI INTERFACE (HIVE)
          </text>
          <text x="14" y="41" fill="#0B1F4D" fontSize="13" fontWeight="800">
            Noelia AI
          </text>
          <text x="14" y="55" fill="#4B5D7A" fontSize="9.3">
            One identity • Advisory • Human-governed
          </text>
        </g>
      </svg>
    </div>
  );
}

export function ValueEmblemIcon({
  value,
}: {
  value: "trust" | "care" | "integrity" | "innovation" | "impact";
}): ReactNode {
  const common = {
    viewBox: "0 0 28 28",
    width: 24,
    height: 24,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.9,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };

  switch (value) {
    case "trust":
      return (
        <svg {...common}>
          <path d="M14 3.5 L22.5 7 V13.8 C22.5 19 18.8 22.8 14 24.5 C9.2 22.8 5.5 19 5.5 13.8 V7 Z" />
          <path d="M10.2 14.2 L12.8 16.8 L18.2 11.2" />
        </svg>
      );
    case "care":
      return (
        <svg {...common}>
          <path d="M14 22.8 C14 22.8 5.5 17.4 5.5 11.2 C5.5 8.4 7.7 6.2 10.4 6.2 C12.1 6.2 13.4 7.1 14 8.3 C14.6 7.1 15.9 6.2 17.6 6.2 C20.3 6.2 22.5 8.4 22.5 11.2 C22.5 17.4 14 22.8 14 22.8 Z" />
        </svg>
      );
    case "integrity":
      return (
        <svg {...common}>
          <path d="M14 4.5 V23.5 M7 8.5 H21 M5 23.5 H23" />
          <path d="M7 8.5 L4.5 14.5 C4.5 16.2 5.8 17.2 7 17.2 C8.2 17.2 9.5 16.2 9.5 14.5 Z" />
          <path d="M21 8.5 L18.5 14.5 C18.5 16.2 19.8 17.2 21 17.2 C22.2 17.2 23.5 16.2 23.5 14.5 Z" />
        </svg>
      );
    case "innovation":
      return (
        <svg {...common}>
          <polygon points="14,3.5 22.5,8.5 22.5,19.5 14,24.5 5.5,19.5 5.5,8.5" />
          <circle cx="14" cy="14" r="3.2" />
          <path d="M14 7.5 V10.8 M14 17.2 V20.5 M8.5 11 L11.2 12.5 M16.8 15.5 L19.5 17" />
        </svg>
      );
    case "impact":
      return (
        <svg {...common}>
          <path d="M14 23.5 V12.5" />
          <path d="M14 16.5 C9.5 16 7.5 12 10.5 8.5 C13.5 9.5 14.5 13 14 16.5 Z" />
          <path d="M14 14 C18.5 13.5 20.5 9.5 17.5 6 C14.5 7 13.5 10.5 14 14 Z" />
          <path d="M7.5 23.5 H20.5" />
        </svg>
      );
  }
}
