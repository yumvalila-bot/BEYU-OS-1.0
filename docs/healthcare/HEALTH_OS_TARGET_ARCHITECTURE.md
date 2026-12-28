# HEALTH OS — Target Architecture

**Status of this document:** target state, contrasted against measured current state. Nothing here is claimed as implemented unless it is marked ✅ with a path. Mermaid diagrams render on GitHub.

---

## 1. System context (as it actually is)

```mermaid
graph TB
  subgraph Institution["BEYU Institution"]
    Trust["BEYU Family Trust<br/>ownership"]
    Hold["BEYU Holding Co.<br/>+ country holdings"]
    FO["Family Office<br/>independent stewardship"]
    FDN["Foundation<br/>independent nonprofit"]
  end

  BEYU["BEYU OS<br/>constitutional control plane · root Next.js"]
  HEALTH["BEYU HEALTH OS<br/>sector operating platform<br/>sectors/health/backend"]
  SPA["Health SPA<br/>sectors/health (Vite/React)"]
  FIN["Finance OS<br/>CAP_POSTING fail-closed"]
  HCM["HCM OS<br/>workforce master"]
  GOV["Governance OS"]
  NOELIA["NOELIA<br/>canonical AI identity"]
  HIVE["HIVE<br/>sole AI orchestrator"]

  Trust --> Hold --> BEYU
  Trust --> FO
  Trust --> FDN
  BEYU -- "governed federation (read-only reader role)" --> HEALTH
  SPA -- "JWT + CSRF + tenant" --> HEALTH
  HEALTH -- "adapters, fail-closed" --> FIN
  HEALTH -- "adapters, fail-closed" --> HCM
  HEALTH -- "adapters, fail-closed" --> GOV
  HIVE --> NOELIA
  HEALTH -- "tool registry + human review" --> NOELIA
  FDN -. "foundation_approval_ref only<br/>no data transfer" .-> HEALTH
```

Institutional separations that the **code** enforces: the Foundation cannot approve or fund a commercial programme implicitly (migration 055 `CHECK`), and NOELIA has no write path into any clinical or research table.

## 2. Container architecture (current, verified)

```mermaid
graph LR
  subgraph Root["Root package (Next.js 16)"]
    R1["src/app/health · federation mount"]
    R2["src/lib/health* · federation boundary"]
    R3["src/db · Drizzle (root schema)"]
  end
  subgraph Sector["sectors/health (Vite 7 + React 19)"]
    S1["views (24) · static demo data"]
  end
  subgraph Backend["sectors/health/backend (NestJS 10)"]
    B1["modules (42)"]
    B2["common/security · RLS, perms, CSRF, audit"]
    B3["common/db · ResourceSpec kit, transactions"]
    B4["database/migrations (56)"]
    B5["integrations/beyu · Finance/HCM/Gov/Tax/NOELIA adapters"]
  end
  PG[("PostgreSQL 16<br/>RLS + hash-chained audit")]
  S1 --> B1
  R1 --> R2 --> PG
  B1 --> B3 --> PG
  B2 --> B1
  B4 --> PG
  B5 -.-> EXT["External BEYU services (disabled by default)"]
```

**No microservices were introduced.** The directive's own instruction ("avoid unnecessary microservices; prefer modular architecture") matches what the repository already does: one deployable backend, 42 domain modules, one database with RLS as the tenancy boundary.

## 3. Domain module map (target = current + the two new domains)

```mermaid
graph TB
  subgraph Governance["Healthcare Governance"]
    compliance; consent; audit; incidents
  end
  subgraph Identity["Patient Identity & Registry"]
    patients; identity; tenants
  end
  subgraph Clinical["Clinical Records & Encounters"]
    encounters; clinical; ophthalmology; dialysis; cornea-bank
  end
  subgraph Ops["Hospital Operations"]
    appointments; capacity; continuity; referrals; emergency; ambulance; theatre
  end
  subgraph Diagnostics["Diagnostic Services"]
    laboratory; radiology; imaging; interop
  end
  subgraph Pharmacy["Pharmacy & Medication"]
    pharmacy
  end
  subgraph Money["Hospital Finance"]
    billing; insurance
  end
  subgraph Research["Clinical Research (NEW · 054)"]
    research
  end
  subgraph Outreach["Community Outreach (NEW · 055)"]
    outreach
  end
  subgraph Reporting["Reporting & Intelligence"]
    reporting; mtuha; fhir; ai; events
  end
  identity --> patients
  patients --> encounters --> clinical
  encounters --> Ops
  Ops --> Diagnostics
  Ops --> Pharmacy
  Ops --> Money
  patients --> Research --> Diagnostics
  patients --> Outreach --> Ops
  Outreach --> Research
  Reporting --> Ops
  Reporting --> Research
  Reporting --> Outreach
```

Missing boxes that the target architecture requires and the repository does **not** contain: `procurement`, `assets` (biomedical), `bloodbank`, `mortuary`, `waste`, `workforce` (as a first-class module beside `041`'s tables), `publichealth` (surveillance beyond MTUHA), `portal` (as a controller surface), `sync` (offline). They are listed in the roadmap, not invented here.

## 4. Trust boundaries

```mermaid
graph TB
  U["Authenticated human<br/>(JWT + tenant membership)"] -->|CSRF double-submit| API
  API["NestJS API<br/>JwtAuthGuard → PermissionsGuard →<br/>ClinicalSafety / MFA / HCM / Governance"] --> TX
  TX["Tenant-scoped transaction<br/>set_config app.tenant_id"] --> RLS
  RLS["PostgreSQL RLS<br/>+ tenant_matches_boundary"] --> TBL[("health.* tables")]
  RLS --> AUD[("health.audit_log<br/>hash-chained")]
  TBL --> OUT["Outbox (same transaction)"]
  OUT -.->|governed transport, fail-closed| BEYUOS["BEYU OS"]
  subgraph Forbidden["Never crossed"]
    X1["Cross-tenant read"]
    X2["Cross-tenant FK write"]
    X3["AI write to clinical/research rows"]
    X4["Software-issued ethics approval"]
    X5["Offline device authority"]
  end
```

## 5. Design decisions and their justification

| Decision | Justification | Evidence |
|---|---|---|
| Keep one backend, many modules | Directive + existing architecture; a research module needs the same tenant/audit/permission primitives as every other domain | `src/modules/*` conventions |
| Build research/outreach on `ResourceSpec` kit rather than bespoke SQL | One security behaviour, not 42 | `src/common/db/resource-kit.ts` header rationale |
| Enforce domain invariants in SQL `CHECK`s as well as services | A future service, script or migration cannot bypass a `CHECK`; it can bypass a service | 054/055 `CHECK` list |
| Ethics approval modelled as an **external** fact | BEYU is not an ethics committee; software must not become one | `research_ethics_submissions.approval_authority`, `committee_reference` |
| Consent re-verified at the point of use, not trusted | Consent can be withdrawn/expired after capture | `linkConsent` re-reads `health.consents` |
| Datasets release-gated by a permission the researcher lacks | Separation of collection from publication | role matrix in 056 |
| Foundation independence in a `CHECK` | Policy documents do not fail closed; constraints do | `CHECK (NOT foundation_programme OR foundation_approval_ref IS NOT NULL)` |
| Offline = idempotent server contract, not local authority | Directive forbids offline high-risk actions | `uq_outreach_screening_capture`, `synced_at` |
| Productive ambiguity left visible | e.g. `MISSING` specialties are not faked with placeholder modules | capability registry |

## 6. Deployment topology (target, **not** changed by this PR)

No deployment was performed. The documented topology remains as found: Vercel for the root Next.js control plane; the Health backend as a container (`sectors/health/backend/Dockerfile`, `docker-compose.yml`) against PostgreSQL 16 with RLS; the Health SPA built to a single file (`scripts/build-health-spa.mjs`) and mounted through the root app. Production switches, secrets, DNS and Vercel project settings were **not touched** — see `DEPLOYMENT_CONTRACT.md` in the backend for the existing contract.

## 7. What "done" would look like per domain boundary

Every domain must define: system of record · data ownership · API contract · events · permissions · clinical authority · operational authority · audit requirements · failure behaviour · recovery. For the two new domains this is specified in [HEALTH_OS_DOMAIN_MODEL.md](./HEALTH_OS_DOMAIN_MODEL.md) §5–6. For domains the audit found `PARTIAL`, this remains to be written down — that is a documentation gap, not a code gap.
