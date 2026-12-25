# BEYU OS — Architecture

BEYU OS is the **global enterprise control plane** of the BEYU ecosystem. It is not an ERP, CRM,
dashboard or chatbot: it is the constitutional, governance, identity, organisational, ownership,
capital, risk, compliance, intelligence, data, workflow, integration, audit and orchestration layer
that governs every Sector OS.

## Canonical institutional topology

```
BEYU FAMILY TRUST
(apex family ownership and stewardship; legal powers arise only from valid instruments)
  ├── BEYU HOLDING COMPANY
  │     └── COUNTRY HOLDING COMPANIES
  │           └── SECTOR OPERATING COMPANIES
  │                 (Health · Finance · Agriculture · Ujenzi)
  │
  └── BEYU FAMILY OFFICE
        (parallel, cross-cutting family stewardship / oversight capability;
         shared capability inside BEYU OS, not a separate OS or presumed subsidiary)
          ├── oversight / information / investigation / escalation interfaces
          │     across the business structure, under written mandates
          └── family-interest oversight of BEYU FOUNDATION, within lawful limits
                and agreed reporting arrangements

BEYU FOUNDATION
(independent nonprofit sister organization; outside the Holding Company chain;
own governing body, charitable decisions, assets, accounts and fiduciary duties)
```

**Interpretation rule:** The Trust is the apex family stewardship institution. The Holding Company
runs all commercial business matters. The Family Office is parallel to the business-management
hierarchy and oversees all family and business matters across the enterprise. It may initiate
oversight and escalation at any organizational level, but it is not a shadow executive, board or
trustee. The Foundation is also within the Family Office's oversight perimeter, subject to its
independent governing body, applicable law, governing instruments and documented agreements; it
is never a Holding Company subsidiary or subject to unrestricted family direction.
The diagram does not itself create legal ownership, a legal entity, a mandate or an enforceable power.

See [ADR 006](../adr/006-family-office-parallel-oversight.md) and the
[Family Office Parallel Oversight Architecture](./BEYU_FAMILY_OFFICE_PARALLEL_OVERSIGHT.md).

## BEYU OS control-plane architecture

```
BEYU ECOSYSTEM
      │
      ▼
  BEYU OS  ── CONTROL PLANE ──────────────────────────────────────┐
      │                                                            │
 ┌────┴──────────────────┐                ┌────────────────────┐  │
 ▼                       ▼                ▼                    │  │
SHARED ENTERPRISE   DOMAIN / SECTOR OSs   AI INTELLIGENCE ──────┘  │
CAPABILITIES        Health · Finance ·    HIVE runtime → Noelia    │
Identity            Agriculture ·                                  │
Organization        Ujenzi                                           │
Corporate structure                                                │
Ownership · HCM · Governance · Risk · Compliance · Capital ·       │
Legal · Audit · Security · Documents · Data ──────────────────────┘
```

## Canonical laws implemented in code

| Law | Where it is enforced |
| --- | --- |
| ONE identity model | `src/db/schema/identity.ts`, `src/lib/session.ts`, `src/lib/authz.ts` |
| ONE organisation / ownership model | `src/db/schema/core.ts` |
| ONE governance model | `src/db/schema/governance.ts` |
| ONE security model | `src/lib/authz.ts` (RBAC + ABAC + tenancy + step-up) |
| ONE audit model | `src/lib/audit.ts` (hash-chained, append-only) |
| ONE policy model | `src/lib/policy.ts` (8-level hierarchy, DENY is final) |
| ONE enterprise event model | `platform.enterprise_events` (CloudEvents-aligned) |
| ONE data governance model | `platform.data_assets`, `platform.retention_policies` |
| ONE AI identity | Noelia (`src/lib/noelia.ts`) on the HIVE runtime |
| Non-duplication | `core.source_of_truth`, `core.os_registry` |

## Layers

1. **Constitution** (`governance.constitution_articles`) — supreme authority, amendment procedure.
2. **Policy engine** (`governance.policies`) — machine-readable rules, effective-dated, versioned.
3. **Identity & access** — parties (MDM) → users → sessions → roles → permissions → grants.
4. **Enterprise domains** — organisation, ownership, HCM, governance, risk, compliance, legal,
   capital, treasury, waterfall, tax intelligence, family office, documents, knowledge.
5. **Sector OSs** — exactly Health, Finance, Agriculture and Ujenzi; registered charters with
   declared authority, dependencies, APIs, events and compliance frameworks.
6. **Sister organization** — BEYU Foundation is a separate root nonprofit legal-entity tenant;
   its operations consume governed shared capabilities and never create a Sector OS.
7. **AI layer** — HIVE runtime executing the single Noelia identity (`NOELIA_AI`), fully audited.

## Family Office and Foundation boundary

The Family Office's oversight perimeter is cross-cutting; its permissions are not. Every read is
still independently authorized by a named capability, principal, purpose, classification and
resolved tenant/entity/country scope. A global oversight mandate does not mean blanket access to
all records. Foundation information is available to the Family Office only under the applicable
law, Foundation governing instruments, documented mandate or agreement, and least-privilege policy.

The Family Office may raise a concern, request an authorized report, initiate a review, refer a
matter for independent investigation and escalate a material risk. It cannot direct Foundation
grants or programmes, appoint/remove Foundation governors, use Foundation assets, or override
the Foundation's independent governing body. It cannot substitute for company directors, trustees,
shareholders or statutory officers. Any binding action must be exercised by the competent legal
body or a person with a valid, recorded delegation.

## Request lifecycle

```
HTTP request
  → resolvePrincipal()           identity, tenant, roles, clearance, scope, MFA, session risk
  → rateLimit()                  per principal + capability
  → can(permission, context)     RBAC ∧ ABAC ∧ tenancy ∧ classification ∧ step-up
  → evaluatePolicy()             constitution → … → transaction control; DENY is final
  → domain engine                deterministic, explainable (waterfall / tax / risk)
  → recordAudit() + publishEventTx()  hash-chained, tamper evident, contract-correlated
  → structured response envelope (no secrets, no internals, trace/correlation metadata attached)
```

## Technology

Next.js (App Router) + React + TypeScript + Tailwind on the frontend and route handlers;
PostgreSQL via Drizzle ORM as the authoritative transactional store. The domain engines
(`src/lib/*.ts`) are pure and portable: they carry no framework dependency and can be lifted into
NestJS services, workers or Lambda handlers without change, preserving cloud portability.

Sector OS architecture: [`agriculture-os.md`](./agriculture-os.md) (Agriculture OS — operational
truth under the BEYU kernel; Finance OS remains the only journal writer),
[`foundation-os.md`](./foundation-os.md) (the nonprofit sister organisation's governed operations
capability; not a Sector OS or a Holding Company subsidiary).

Canonical entry hosts — the two documents that together define how a visitor reaches a governed
destination, and what they are served when they do:

* [`SECTOR_OS_SUBDOMAINS.md`](./SECTOR_OS_SUBDOMAINS.md) — hostname → destination resolution, the
  proxy contract, session scope across the apex, hostile-host handling, DNS/Vercel plan.
* [`CANONICAL_DESTINATION_FRONTENDS.md`](./CANONICAL_DESTINATION_FRONTENDS.md) — the first-class
  frontend and destination-aware sign-in each canonical host renders, `/sign-in`, the governed
  access-denied state, destination types, **global OS status vs. the current identity's grant**, and
  the Sector OS activation boundary (an ACTIVE OS does not activate its capabilities).

Both are governed by one sentence: **HOSTNAME IDENTIFIES CONTEXT. AUTHORIZATION GRANTS ACCESS.**

See `docs/adr/` for the recorded architectural decisions and `docs/domain-model/README.md` for the
entity model. Phase completion records: `PHASE_9_CANONICAL_ARCHITECTURE.md`,
`PHASE_10_CANONICAL_RECONCILIATION.md`, `PHASE_11_PRODUCTION_READINESS.md`,
`PHASE_12_HCM_COMPLETENESS.md`, `PHASE_HCM_1_PRODUCTION.md`,
`PHASE_14_INTEROPERABILITY_CONNECTIVITY_CONTINUITY_ONENESS.md`.
The machine-readable Phase 14 matrix is `phase14-interoperability-matrix.json`.
