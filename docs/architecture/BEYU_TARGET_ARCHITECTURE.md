# BEYU TARGET ARCHITECTURE (logical — not a repository reorganisation)

**Base commit:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66` · **Branch:** `arena/27eca6bc-beyu-os-1-0`

This document describes the **logical** target. It is deliberately *not* a plan to
move directories: the working application boundaries stay exactly where they are.
Every box below names the code that already implements it, or is marked
`DEFERRED` / `MISSING`.

```
USER EXPERIENCE
  Next.js web app ................. src/app/**                      VERIFIED
  PWA ............................. public/manifest.webmanifest    PARTIAL (manifest only)
  Flutter mobile client ........... mobile/                        PARTIAL (not built here)
  Desktop ......................... NOT IMPLEMENTED                DEFERRED (Tauri vs Flutter — evaluate first)

BEYU CONSTITUTIONAL CONTROL PLANE
  Identity ........................ src/lib/admin, bootstrap        IMPLEMENTED
  Authority / RBAC / ABAC ......... src/lib/authz*                  IMPLEMENTED
  Policy + zero-cost .............. src/lib/noelia/zero-cost-policy IMPLEMENTED
  Tenant & legal-entity scope ..... src/lib/tenant-scope*, RLS      IMPLEMENTED
  Audit ........................... src/lib/audit.ts                IMPLEMENTED

ENTERPRISE OPERATING KERNEL
  Interoperability envelope ....... src/lib/interoperability/*      IMPLEMENTED (the integration contract)
  Documents / knowledge registry .. src/db/schema + noelia/memory   IMPLEMENTED
  Workflow ........................ src/lib/noelia/workflows.ts     IMPLEMENTED
  Events / notifications .......... src/lib/audit.ts publishEventTx IMPLEMENTED

SECTOR SYSTEMS
  Finance OS ...................... src/lib/finance/*               IMPLEMENTED (CAP_POSTING fail-closed)
  Health OS ....................... src/lib/health/*                IMPLEMENTED
  Agriculture OS .................. src/lib/agriculture/*           IMPLEMENTED (incl. offline envelope)
  Ujenzi OS ....................... src/lib/ujenzi/*                PARTIAL
  Foundation OS ................... src/lib/foundation/*            IMPLEMENTED
  Family Office ................... src/lib/family/*                IMPLEMENTED (shared capability, not an OS)
  Mining OS ....................... NONE                            DEFERRED (not represented as operational)

GOVERNED INTELLIGENCE
  NOELIA identity + 8 brains ...... src/lib/noelia/cognitive/*      IMPLEMENTED
  HIVE orchestrator ............... src/lib/noelia/hive-runtime.ts  IMPLEMENTED
  Tool registry ................... src/lib/noelia/default-tools.ts IMPLEMENTED
  Model gateway + Ollama adapter .. src/lib/noelia/model-gateway.ts IMPLEMENTED (live inference NOT TESTED)
  Retrieval ....................... knowledge-retrieval.ts (+ boundary) IMPLEMENTED
  Forecasting (advisory) .......... analytics/forecasting.ts        IMPLEMENTED (unwired by design)

SPECIALIST CAPABILITY ADAPTERS (all optional, feature-flagged, removable)
  Offline action policy ........... src/lib/offline/policy.ts       IMPLEMENTED this cycle
  Sync engine (PowerSync) ......... NONE                            DEFERRED (conditions in offline doc)
  Voice ........................... src/lib/noelia/voice/*          IMPLEMENTED (prior cycle; engines not installed)
  Document conversion (MarkItDown) NONE                            DEFERRED
  Project management (OpenProject) NONE                            DEFERRED
  Communications (Chatwoot) ....... NONE                            DEFERRED
  Scheduling ...................... NONE                            DEFERRED
  Creative media .................. NONE                            DEFERRED (GPU; licence constraints)
  SEO intelligence ................ scripts/seo/*                   PARTIAL (in-repo checks only)

DATA INFRASTRUCTURE
  Authoritative PostgreSQL ........ drizzle/** (0107 applied here)  IMPLEMENTED
  Local SQLite (device) ........... NONE                            DEFERRED
  Backup / recovery ............... docs/operations/BEYU_ROLLBACK_AND_RECOVERY.md  DOCUMENTED
```

## Governing rules encoded in this architecture

1. **One authority per concern.** No box above introduces a second identity
   provider, authorization engine, ledger, orchestrator or document master.
2. **Adapters are subordinate.** Any external engine sits behind a BEYU interface,
   is feature-flagged off by default, and must fail without taking the core down.
3. **Provisional ≠ authoritative.** Anything captured offline or produced by an AI
   model is provisional until the authoritative backend accepts it.
4. **Reversibility.** Every addition is removable without a data migration; the only
   new module with production reach (`offline/policy.ts`) is a pure function called
   from one existing path.

## What is explicitly *not* proposed

* No repository-wide restructure, no framework swap, no second design system.
* No new database, no new message bus, no second orchestrator, no new AI identity.
* No GPU-dependent or paid service in any mandatory path.
* No Capacitor or additional mobile framework (no proven missing requirement).
