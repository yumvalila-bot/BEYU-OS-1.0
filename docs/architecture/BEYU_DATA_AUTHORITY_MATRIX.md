# BEYU DATA AUTHORITY MATRIX

**Base commit:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66` · **Branch:** `arena/27eca6bc-beyu-os-1-0`

Rule: a record has exactly one authoritative writer. Everything else may hold a
cache, an index or a derived projection — never a competing master.

| Data domain | Authoritative owner | Canonical store (verified path) | Permitted secondary holders | Prohibited |
|---|---|---|---|---|
| Identity, sessions, devices | BEYU OS | `src/db/schema` user/session tables | client session cache (not yet built) | any external identity master; a sync engine registering devices |
| Permissions / policy | BEYU OS constitutional control plane | `src/lib/authz*`, policy tables | none | external policy engine as authority (OPA rejected) |
| Governance decisions | BEYU OS governance | governance/resolution tables | derived agenda views | offline-originated approvals (policy PROHIBITED) |
| Ownership registry | BEYU OS | legal entities / equity tables | derived ownership views | inferred ownership from coordination |
| Financial ledger | Finance OS | journal tables | reporting projections | any second ledger; offline posting (CAP_POSTING fail-closed) |
| Capital authorization | BEYU OS (strategic capital) | capital tables | briefing documents | adapter-held approvals |
| Employees | HCM | HCM tables | manager dashboards | a "people" store inside a chat or project tool |
| Patients | Health OS | health schema | none | patient master in communications or project tools |
| Clinical records | Health OS | clinical tables | clinician-facing cache with expiry | offline final clinical decisions |
| Family assets | Family Office | family/asset tables | valuation projections | asset transfer from a disconnected client |
| Foundation records & grants | Foundation (independent) | foundation tables | read-only Family Office oversight views | Family Office or Holding Company as decision authority |
| Documents (originals) | BEYU OS document registry | `knowledge_sources` + object storage | extraction outputs (labelled derived) | an external tool becoming the document master |
| Knowledge / retrieval index | BEYU OS | `noelia_knowledge_embeddings` + `search_tsv` | benchmark fixture corpus (synthetic) | indexing one vector space into another |
| AI identity | NOELIA | `brain-contracts.ts` | none | a second persona |
| AI orchestration | HIVE | `hive-runtime.ts` | none | a competing orchestrator |
| AI decision evidence | BEYU OS | `ai_decisions` (audit-linked) | NOELIA console views | model output presented as an institutional record |
| Institutional decisions | BEYU OS | `noelia_decision_records` | derived continuity views | AI creating or approving a decision record |
| Audit | BEYU OS (+ entity-specific legal records) | `src/lib/audit.ts` chain | read-only exporters | a second audit authority |
| Synchronization | A sync engine **if adopted** | — (none today) | client SQLite replicas | sync engine authorizing a transaction |
| Communications | BEYU OS authority + channel adapters | — (none today) | adapter transcript caches | chat tool becoming the customer/patient master |
| Project execution | Ujenzi OS (or approved executor) | ujenzi tables | external work-package mirror | losing BEYU approval authority to a project tool |

## Fields every replicated record must carry

Canonical ID · tenant ID · legal-entity scope · record owner · source · version ·
provenance · timestamp · authorization context · classification.

Anything that cannot carry these fields must not be replicated. That rule is the
reason no replication path was built in this cycle: the offline action policy
(`src/lib/offline/policy.ts`) returns `AUTHORITATIVE_REVALIDATION_CHECKS` on every
verdict, and `evaluateSyncConflict()` refuses an unversioned write outright.

## Foundation independence — explicit

* Foundation records are written only under Foundation authority. BEYU OS may host
  the infrastructure; hosting is not ownership.
* Family Office oversight is a *stewardship* relationship. It confers no ownership of
  Foundation assets and no power to override the Foundation's governing body.
* The offline policy refuses `FOUNDATION_GRANT_DECISION` on any disconnected device,
  in addition to the online governing-body path.
* No integration in this programme is permitted to query Foundation records across
  the boundary; none was added.
