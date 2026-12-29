# BEYU CAPABILITY OWNERSHIP REGISTER

**Base commit:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66` · **Branch:** `arena/27eca6bc-beyu-os-1-0`

Decision vocabulary: **KEEP · EXTEND · ADAPT · ADOPT · MERGE · REFERENCE · DEFER · REJECT**.
Each row is a decision taken in this cycle, with the capability owner that must not
be displaced.

| # | Capability | Authoritative owner | Implementation | DB owner | API owner | UI | Permission authority | Audit | Decision | Evidence for the decision |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Identity / sessions | BEYU OS | `src/lib/admin`, `bootstrap` | `users`, `sessions` | `/api/v1/auth*` | sign-in, launcher | `authz` + MFA | audit | **KEEP** | Working, tested; no federation requirement demonstrated |
| 2 | Authorization (RBAC/ABAC) + RLS | BEYU OS | `src/lib/authz*` + policies | PG RLS | all guarded routes | n/a | canonical | audit | **KEEP** | A second policy engine (OPA) would be a competing authority → REJECT |
| 3 | Financial ledger + CAP_POSTING | Finance OS | `src/lib/finance/*` | journals | finance routes | finance pages | capital/finance permissions | audit | **KEEP** | Fail-closed; offline posting prohibited by policy |
| 4 | Capital authorization | BEYU OS (strategic capital) | `src/lib/authority`, `equity` | capital tables | capital routes | governance UI | reserved matters | audit | **KEEP** | Not delegated to any adapter |
| 5 | Clinical records | Health OS | `src/lib/health/*`, `noelia/healthcare` | health schema | health routes | health pages | clinical permissions | audit | **KEEP** | Offline final clinical decision PROHIBITED in policy |
| 6 | Employees | HCM | `src/lib/hcm/*` | HCM tables | HCM routes | HCM pages | HCM permissions | audit | **KEEP** | No competing HCM OS introduced |
| 7 | Patients | Health OS | `src/lib/health/*` | health schema | health routes | health pages | clinical permissions | audit | **KEEP** | — |
| 8 | Family assets | Family Office | `src/lib/family/*` | family tables | family routes | family pages | family permissions | audit | **KEEP** | Shared capability, not an OS |
| 9 | Foundation records & grants | Foundation OS (independent) | `src/lib/foundation/*` | foundation tables | foundation routes | foundation pages | Foundation governing body | independent records | **KEEP** | Offline grant decision PROHIBITED; Family Office oversight cannot override |
| 10 | Document registry | BEYU OS | `src/db/schema`, memory services | `knowledge_sources` etc. | knowledge routes | workspace UI | classification + scope | audit | **EXTEND** (only if extraction is needed) | MarkItDown/AppFlowy **DEFERRED** — no second document master |
| 11 | Knowledge + retrieval | BEYU OS | `knowledge-retrieval.ts`, `embedding-spaces.ts` | `noelia_knowledge_embeddings` | `/api/v1/ai/noelia/*` | NOELIA console | `ai:noelia.query` | audit | **EXTEND (done)** | Cross-space defect repaired; benchmark added |
| 12 | AI identity | NOELIA | `brain-contracts.ts` | — | — | console | — | — | **KEEP** | Any "second assistant" candidate → REJECT |
| 13 | AI orchestration | HIVE | `hive-runtime.ts`, `tool-registry.ts` | — | — | — | tool registry | audit | **KEEP** | Temporal/LangGraph/agent frameworks → REJECT as orchestrators |
| 14 | Model gateway / local inference | BEYU OS | `model-gateway.ts`, `ollama-provider.ts` | model registry | platform routes | Model Centre | `ai:*` | audit | **KEEP** | Ollama already integrated; no new runtime |
| 15 | Memory (personal/enterprise) | BEYU OS | memory modules | memory tables | noelia routes | NOELIA console | scopes | audit | **KEEP** | Hindsight → REJECT (competing memory) |
| 16 | Forecasting / analytics | BEYU OS (analytical) | `analytics/forecasting.ts` | none (pure) | none yet | none yet | n/a | n/a | **ADAPT (in-repo)** | StatsForecast/PyMC/scikit-learn → REJECT for this cycle (Python runtime) |
| 17 | Retrieval evaluation | BEYU OS | `retrieval-bench.ts` | none | `npm run eval:retrieval` | none | n/a | n/a | **ADAPT (in-repo)** | promptfoo/Ragas → REJECT (duplicates in-repo evaluator) |
| 18 | Offline mutation policy | BEYU OS | `offline/policy.ts` | none | enforced in agriculture sync | offline status (future) | existing permissions | audit at acceptance | **EXTEND (done)** | PowerSync → **DEFER** (service component; conditions in offline doc) |
| 19 | Agriculture offline transport | Agriculture OS | `acceptSyncEnvelope` | `sync_envelopes` | `/api/v1/agriculture/sync` | agriculture UI | `agriculture:data.manage` | audit | **KEEP + wire policy** | Behaviour preserved; 74 agriculture tests pass |
| 20 | Project execution | Ujenzi OS | `src/lib/ujenzi/*` | ujenzi tables | ujenzi routes | ujenzi pages | ujenzi permissions | audit | **DEFER** OpenProject | Adapter only; BEYU keeps approval authority |
| 21 | Communications | BEYU OS (not yet built) | — | — | — | — | — | — | **DEFER** Chatwoot | No competing identity/records allowed |
| 22 | Scheduling | Health OS owns patient appointments | — | — | — | — | — | — | **DEFER** Cal | Duplicate appointment master risk |
| 23 | Voice | BEYU OS | `noelia/voice/*` | none | multimodal routes | console | `ai:voice` | audit | **DEFER** new engines | Prior cycle shipped; engines/hardware not verified here |
| 24 | Creative media | — | — | — | — | — | — | — | **DEFER/REJECT** | ComfyUI GPL-3.0 + GPU; violates zero-cost/mobile constraints |
| 25 | SEO intelligence | BEYU OS | `scripts/seo/*` | none | build gate | n/a | n/a | n/a | **KEEP** | Existing in-repo validation; paid data providers disabled |
| 26 | Release governance | BEYU OS | `src/lib/release/*` | release tables | ops routes | ops pages | release permissions | audit | **KEEP** | Not exercised this cycle |
| 27 | Integration contract | BEYU OS | `src/lib/interoperability/*` | — | internal | — | — | — | **KEEP (no new contract)** | Adapter requirements mapped onto it — see `BEYU_INTEGRATION_CONTRACT.md` |

## Non-duplication algorithm — applied and recorded

For each candidate in §26 rows 10–25 the following was executed:

1. **Searched** the repository for an existing implementation (grep over `src/`,
   `sectors/`, `mobile/`, `docs/`).
2. **Inspected** the implementation and its tests.
3. **Identified** the authoritative data owner (column 3).
4. **Examined** APIs and UI before proposing anything new.
5. **Checked** whether another system already performs the responsibility.
6. **Named** the exact missing capability, or stopped.
7. **Chose** extension over integration wherever the delta was small.
8. **Recorded** the decision here with evidence.
9. **Implemented only the justified delta**: the offline action policy (row 18) and
   the previous cycle's retrieval/forecasting work.

Nothing in this register displaces an authoritative master, and no duplicated
identity, authorization, ledger, governance, document, patient, employee, AI
identity, AI orchestrator, audit or notification registry was created.
