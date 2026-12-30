/**
 * BEYU OS canonical schema entrypoint.
 * Drizzle Kit reads this barrel; domain tables live in ./schema/*.
 */
export * from "./schema/enums";
export * from "./schema/core";
export * from "./schema/identity";
export * from "./schema/bootstrap";
export * from "./schema/governance";
export * from "./schema/assurance";
export * from "./schema/finance";
export * from "./schema/payments";
export * from "./schema/people";
export * from "./schema/platform";
export * from "./schema/ai";
export * from "./schema/ai-compliance";
export * from "./schema/ai-phase5";
export * from "./schema/agriculture";
export * from "./schema/foundation";
export * from "./schema/government";
export * from "./schema/search";

/*
 * FEDERATION & TRUST — shared BEYU OS capability (additive, migration 0071).
 */
export * from "./schema/federation";

/*
 * UJENZI OS — construction Sector OS (additive).
 */
export * from "./schema/ujenzi";

/*
 * GOVERNED TENANT-DOMAIN REGISTRY (additive)
 */
export * from "./schema/tenant-domains";

/*
 * UNIVERSAL DIMENSIONAL GRAPHICS FOUNDATION — shared capability (additive).
 */
export * from "./schema/visualization";

/*
 * Governed CONTRACTING domain — materialized (additive).
 */
export * from "./schema/contracts";

/*
 * Governed BLOCKCHAIN capability — materialized (additive).
 */
export * from "./schema/blockchain";

/*
 * Enterprise LEGAL registry, transition evidence, legal-to-code consistency
 * and network governance (X10THINK legal infrastructure) — additive.
 */
export * from "./schema/legal";

/*
 * Family Office CAPITAL & WEALTH domain — materialized.
 */
export * from "./schema/family-office";
export * from "./schema/family-office-capital";

/*
 * Family Office PROTECTION & INSURANCE domain — materialized (additive).
 */
export * from "./schema/family-office-protection";

/*
 * FOUNDER EQUITY, CAPITALIZATION & ESOP domain (X10THINK Phase 2) — additive.
 */
export * from "./schema/equity";

/*
 * FAMILY TRUST GOVERNANCE domain (X10THINK Phase 3) — additive.
 */
export * from "./schema/family-trust";

/*
 * ADMINISTRATIVE USER & TENANT GOVERNANCE (X10THINK administrative program) — additive.
 */
export * from "./schema/admin-governance";

/*
 * P3 RELEASE GOVERNANCE — canonical control-plane capability (additive).
 */
export * from "./schema/release";

export * from "./schema/governance-execution";
export * from "./schema/governance-charters";

export * from "./schema/governance-appointments";

export * from "./schema/governance-establishments";

export * from "./schema/governance-activations";
export * from "./schema/governance-membership";

export * from "./schema/governance-body-changes";

export * from "./schema/governance-meetings";

export * from "./schema/governance-calendar";

/*
 * SHARED COMMUNICATIONS CAPABILITY — world-class governed communications
 * platform (additive, migration 0072).
 *
 * ONE shared BEYU OS capability, NOT an OS: the governed communication layer
 * for WhatsApp, SMS, Email, In-App, Internal BEYU messaging, unified
 * conversations, contact 360°, omnichannel continuity, orchestration,
 * routing, templates, localization, consent, preferences, human handoff,
 * cases/tickets, SLA/escalation, invoices, receipts, reports, documents,
 * feedback, surveys, alerts, reminders, journeys, workflow-triggered
 * communications, AI-assisted communication through Noelia/HIVE, human
 * approval, delivery tracking, provider failover, reliability, analytics,
 * cost intelligence, security monitoring, international/country-specific
 * providers, accessibility, auditability, governance.
 *
 * Preserves GlobalUserID, RBAC/ABAC/RLS, audit/events, idempotency,
 * documents, workflow, Noelia. CAP_POSTING remains LOCKED.
 */
export * from "./schema/communications";

/*
 * FINANCE INTELLIGENCE EXPANSION — valuation, private equity, LBO, fiduciary capital (additive).
 *
 * EXTENSION of FINANCE_OS, never a new OS. Analysis, models and marks only: the ONE ledger
 * (journal_entries + journal_lines) remains untouched and CAP_POSTING remains LOCKED.
 * Every monetary column is exact numeric minor units with a currency; every metric carries its
 * provenance; every assumption set is versioned and fingerprinted.
 */
export * from "./schema/finance-intelligence";

/*
 * HCM COMPENSATION, BENEFITS & EMPLOYEE WELFARE — entitlement, approval, credit and welfare records
 * (additive). HCM is a SHARED CAPABILITY, never an HR OS: these tables extend the existing people
 * domain and record ENTITLEMENTS, not payments and not postings.
 */
export * from "./schema/compensation";

/*
 * SHARED PRICING, MARGIN & PROFITABILITY — price lists, pricing decisions, exact cost allocation and
 * the §12 profitability ladder (additive). A shared enterprise capability, never a PRICING_OS.
 */
export * from "./schema/pricing";

/*
 * MULTI_COMPANY_MANAGEMENT (MCM) — ONE capability inside BEYU OS (additive,
 * migration 0076).
 *
 * MCM is NOT an OS. It reuses the canonical corporate registry
 * (legal_entities / ownership_records / entity_appointments / org_units), the
 * ONE Finance OS ledger, the ONE HCM employee master, the ONE governance
 * authority model and the ONE NOELIA runtime. It adds only what was verified
 * absent: entity profile/lifecycle, non-ownership relationships, ownership
 * validation evidence, per-country statutory configuration, intercompany
 * agreements + dual-authorised transactions + reconciliation, a governed FX
 * rate source, consolidation analysis (never a posting), group capital
 * allocation, entity-scoped procurement / asset / project registers, module
 * pointers, and declared cross-OS data contracts. CAP_POSTING remains LOCKED.
 */
export * from "./schema/mcm";

/* Governed public news and events publishing (additive, migration 0083). */
export * from "./schema/public-content";


/*
 * NOELIA COGNITIVE CORE (additive, migration 0084).
 *
 * The unified intelligence ecosystem: institutional knowledge-graph edges,
 * institutional decision memory, Intelligence Council deliberations, strategic
 * simulations and controlled-learning records. These EXTEND the existing NOELIA
 * persistence (knowledge_sources, enterprise_memory, ai_decisions,
 * noelia_workflows) — they do not replace or duplicate it.
 */
export * from "./schema/noelia-cognitive";

/*
 * STANDARDS & ACCREDITATION FRAMEWORK (ISO / NABH / WHO) — additive, migration 0087.
 *
 * FOUR DISTINCT layers in ONE integrated auditable register: domestic &
 * international legal obligations, ISO management-system standards, NABH
 * healthcare accreditation (India's NABH under the Quality Council of India —
 * NOT Tanzanian law), and WHO guidance (not Tanzanian legislation). The legal
 * layer remains in compliance_obligations / compliance_assessments; this module
 * adds the version-aware global catalogue, the standards-specific record model,
 * the crosswalk and the change-monitoring ledger. Individual layers are never
 * blended into one score; certification/accreditation requires independently
 * verified evidence enforced at the database boundary.
 */
export * from "./schema/standards";

/*
 * BIEG-FMT INTERNATIONAL FOUNDATIONS (additive, migrations 0089-0093).
 *
 * The international governance and financial-control foundation every future
 * module inherits: standards applicability and control mapping, IFRS 10
 * control assessments and consolidation scope, source-backed tax knowledge and
 * determinations, workforce assignments and payroll controls, and the
 * Single-Entry Multi-Register automation plane. Each module is additive to the
 * existing kernel (governance, MCM, Finance OS, HCM); none replaces or forks
 * an existing identity, ledger or authority model.
 */
export * from "./schema/international-standards";
export * from "./schema/ifrs10";
export * from "./schema/tax-knowledge";
export * from "./schema/workforce";
export * from "./schema/automation";
export * from "./schema/business-events";

/*
 * HCM PROFESSIONAL CREDENTIALS (additive, migration 0105 — X10THINK healthcare).
 *
 * The ONE register for regulated-professional registrations, licences,
 * certificates and qualifications of BEYU professionals, sized for the
 * healthcare workforce case first; assessed clinical competencies; verified
 * continuing professional development. Extends the existing HCM bounded
 * context (people.ts + workforce.ts) — never a parallel employee store.
 * Verification honesty is database-enforced: an unverified credential can
 * never present as verified.
 */
export * from "./schema/workforce-credentials";

/**
 * PR #145 continuation — the two outstanding financial engines of the
 * X10THINK mandate: the Enterprise Cash Waterfall (liquidity, obligations,
 * reserves, authorized allocations, strict actual/forecast separation) and
 * the Investment & Distribution Waterfall (contract-governed allocation of
 * realized proceeds over investor capital accounts). Both extend Finance OS
 * and the private-capital substrate; neither creates a parallel ledger,
 * investor master or approval system.
 */
export * from "./schema/cash-waterfall";
export * from "./schema/investment-waterfall";
export * from "./schema/trust-finance";
export * from "./schema/trust-beneficiary";
export * from "./schema/banking";

/*
 * ENTERPRISE COMMERCE, DISTRIBUTION AGENT NETWORK & TELECOM FULFILMENT ADAPTER
 * (additive, migration 0108).
 *
 * Shared kernel capability — NOT a COMMERCE_OS and NOT a TELECOM_OS.
 * Reuses canonical tenants, legal_entities, users, employees, parties,
 * payment_transactions and business_events. CAP_POSTING remains LOCKED.
 */
export * from "./schema/commerce";
export * from "./schema/distribution";
export * from "./schema/telecom";

/*
 * DEVICE TRUST REGISTRY (additive, migration 0109 — X10THINK executable
 * upgrade P0). The authoritative store behind the offline mutation policy's
 * `deviceRevoked` check and the ≤24h offline authorization window. A device
 * is always bound to the ONE canonical GlobalUserID; trust confers no
 * permission and offline registration changes remain PROHIBITED.
 */
export * from "./schema/devices";
