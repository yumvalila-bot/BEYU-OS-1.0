# NOELIA HIVE Workforce — Twelve-Profile Source Audit

**Audit baseline:** `3a8972ce805309b1f49fdb9a134933595ecdf6bd` (`main`, also the starting commit of this review branch)
**Audit date:** 2026-12-06
**Primary source:** `src/lib/noelia/cognitive/workforce.ts` (`HIVE_WORKFORCE_PROFILES`)
**Status vocabulary:** the mission's status labels are used for capability profiles, not to imply that they are autonomous processes.

## Executive finding

The source contains exactly twelve stable workforce codes. They are governed **capability profiles**, not twelve independently executable agents, workers, processes, model bindings, or autonomous personas. This is an intentional architectural boundary documented in `NOELIA_HIVE_WORKFORCE.md`: specialist operations must dispatch through the single `NoeliaToolRegistry`. The profiles constrain a caller's potential reach; they do not themselves run tasks or have per-profile model/lifecycle records.

The roster-wide test `tests/noelia/cognitive-workforce.test.ts` (14 tests) verifies the count, uniqueness, declared capability integrity, read/advisory limits and delegation intersection. This PR adds a bounded HTTP path that dispatches **one explicitly requested profile-declared capability** through the existing registry (`POST /api/v1/ai/noelia/agents/[agentId]/execute`) and pure resolver tests. It does not create twelve autonomous workers or twelve per-agent end-to-end executions. `HIVE_WORKFORCE_PROFILES` still does not declare a model, input/output schema, timeout, retry/cancellation policy, version, memory class, health state or lifecycle state. Do not describe these profiles as autonomous operational agents.

`resolveWorkforceReach(profile, callerAuthorized, index)` intersects profile-declared capabilities, registry-registered capabilities and caller-authorized capabilities, then enforces the profile's risk ceiling. `resolveWorkforceExecution` enforces that same eligibility for the new bounded endpoint. `intersectDelegationReach` is intersection-only. Every profile has `riskCeiling: LOW` and `mayPost: false`.

## Profile inventory

For all rows, **execution** means: the bounded endpoint may dispatch one profile-declared capability through the governed tool registry with a caller context, but there is no autonomous agent loop or separate worker. **Model** means: no per-profile assignment; a shared governed model gateway exists, but this profile does not route to it by itself. **Lifecycle** means: registry/configuration declaration only, not the lifecycle state machine requested in the master brief. **Tests** references roster-wide tests unless stated otherwise.

| Canonical profile ID | Official name / declared role | Brain | Declared capabilities (registered tool names) | Effective tools / permissions | Model | Execution, memory, lifecycle and tests | Status / recommendation |
|---|---|---|---|---|---|---|---|
| `FINANCIAL_ANALYST` | Financial Analyst — read recorded financial position, variance and budget posture; no ledger posting | `ANALYTICAL` | `finance.cash.position`; `finance.treasury.aggregate`; `finance.reconciliation.status`; `analytics.run` | Caller-authorized intersection; low-risk ceiling; no posting | No profile binding; shared gateway only | Bounded one-capability endpoint + registry; no dedicated memory declaration; no profile lifecycle; roster-wide tests only | **REGISTERED BUT NOT EXECUTABLE** as an autonomous agent. Preserve; do not imply financial action authority. |
| `RISK_ANALYST` | Risk Analyst — summarize registered risk exposure and control state; cannot accept or close risks | `ANALYTICAL` | `risk.register.query`; `risk.analysis` | Caller-authorized intersection; low-risk ceiling; no posting | No profile binding | Bounded registry dispatch; no dedicated memory declaration/lifecycle or per-agent execution test | **REGISTERED BUT NOT EXECUTABLE** as an autonomous agent. Preserve. |
| `COMPLIANCE_OFFICER` | Compliance Officer — report obligations, control state and open findings; cannot file or close | `INSTITUTIONAL` | `compliance.obligation.query`; `compliance.analysis` | Caller-authorized intersection; low-risk ceiling; no posting | No profile binding | Bounded registry dispatch; no dedicated memory declaration/lifecycle or per-agent execution test | **REGISTERED BUT NOT EXECUTABLE** as an autonomous agent. Preserve; human review remains required per profile. |
| `GOVERNANCE_ANALYST` | Governance Analyst — explain recorded resolutions, delegations and objectives; cannot alter governance instruments | `INSTITUTIONAL` | `governance.resolution.query`; `governance.strategic.objectives`; `legal.knowledge.query` | Caller-authorized intersection; low-risk ceiling; no posting | No profile binding | Bounded registry dispatch; no dedicated memory declaration/lifecycle or per-agent execution test | **REGISTERED BUT NOT EXECUTABLE** as an autonomous agent. Preserve. |
| `KNOWLEDGE_LIBRARIAN` | Knowledge Librarian — retrieve governed knowledge with provenance and report source health | `KNOWLEDGE` | `knowledge.rag.search`; `legal.knowledge.query`; `tax.knowledge.query` | Caller-authorized intersection; low-risk ceiling; `READ_ONLY` supervision | No profile binding | Retrieval tools use governed data boundaries; no per-profile memory store; no lifecycle/execution test | **REGISTERED BUT NOT EXECUTABLE** as an autonomous agent. Preserve. |
| `OPERATIONS_COORDINATOR` | Operations Coordinator — report workflow state, step and blockers; cannot advance/approve/retry/cancel | `OPERATIONAL` | `noelia.operations.status`; `noelia.personal_context.read` | Caller-authorized intersection; low-risk ceiling; `READ_ONLY` supervision | No profile binding | Registry-dispatched reads; no profile lifecycle/execution test | **REGISTERED BUT NOT EXECUTABLE** as an autonomous agent. Preserve. |
| `STRATEGIC_PLANNER` | Strategic Planner — frame objectives/options/trade-offs as advisory recommendations | `EXECUTIVE` | `governance.strategic.objectives`; `noelia.scenario.simulate`; `risk.register.query`; `finance.capital.pipeline` | Caller-authorized intersection; low-risk ceiling; no posting; human-review supervision | No profile binding | Scenario / query tools remain separately governed; no profile lifecycle/execution test | **REGISTERED BUT NOT EXECUTABLE** as an autonomous agent. Preserve; simulation is not an institutional decision. |
| `INSTITUTIONAL_HISTORIAN` | Institutional Historian — recall predecessor decisions, supersession chains and precedent | `INSTITUTIONAL` | `noelia.decision_memory.query`; `noelia.knowledge_graph.query`; `governance.resolution.query`; `noelia.world_model.query` | Caller-authorized intersection; low-risk ceiling; `READ_ONLY` supervision | No profile binding | Governed memory/world-model tools exist; no separate profile memory; no lifecycle/execution test | **REGISTERED BUT NOT EXECUTABLE** as an autonomous agent. Preserve. |
| `TREASURY_OBSERVER` | Treasury Observer — observe recorded liquidity and obligations; no transfers, payments or ledger posting | `ANALYTICAL` | `finance.cash.position`; `finance.maturity.profile`; `finance.treasury.aggregate`; `finance.fx.view` | Caller-authorized intersection; low-risk ceiling; `READ_ONLY` supervision | No profile binding | Registry-dispatched reads; no profile lifecycle/execution test | **REGISTERED BUT NOT EXECUTABLE** as an autonomous agent. Preserve; Finance OS remains source of truth. |
| `WORKFORCE_ANALYST` | Workforce Analyst — report headcount/capability coverage from the unified employee master | `PERSONAL_CONTEXT` | `hcm.workforce.observe`; `hcm.employee.aggregate`; `hcm.turnover.analyze` | Caller-authorized intersection; low-risk ceiling; `READ_ONLY` supervision | No profile binding | HCM capabilities remain governed; no profile lifecycle/execution test | **REGISTERED BUT NOT EXECUTABLE** as an autonomous agent. Preserve; HCM remains the employee master. |
| `SECTOR_SPECIALIST` | Sector Specialist — compare authorized sector posture without a cross-OS shortcut | `ANALYTICAL` | `cross.os.intelligence`; `analytics.run`; `agriculture.export.analytics` | Caller-authorized intersection; low-risk ceiling; `READ_ONLY` supervision | No profile binding | Registry rechecks OS/tenant scope; no profile lifecycle/execution test | **REGISTERED BUT NOT EXECUTABLE** as an autonomous agent. Preserve. |
| `EVIDENCE_AUDITOR` | Evidence Auditor — inspect provenance and surface contradictions; cannot suppress another finding | `LEARNING` | `noelia.evaluation.status`; `noelia.decision_memory.query`; `noelia.knowledge_graph.query`; `memory.read`; `noelia.world_model.query` | Caller-authorized intersection; low-risk ceiling; `READ_ONLY` supervision | No profile binding | Governed evidence and memory capabilities exist; no profile lifecycle/execution test | **REGISTERED BUT NOT EXECUTABLE** as an autonomous agent. Preserve; findings cannot overwrite/suppress. |

## Cloud provider disposition for the complete roster (2026-12-06)

The Gemini, Groq and OpenRouter adapters are shared transport candidates behind the existing model gateway; none is assigned as a specialist's model or provider. Every profile continues to resolve only its declared capability through the caller-authorized registry intersection. **All cloud generative execution is currently blocked before HTTP transmission** by `CLOUD_QUOTA_LEDGER_UNAVAILABLE`, even if provider flags/evidence are supplied. This is a roster-level decision, not a new profile or authority.

| Existing profile ID | Cloud-provider decision |
|---|---|
| `FINANCIAL_ANALYST` | No dedicated provider route; shared cloud gateway blocked pending durable quota reservation |
| `RISK_ANALYST` | No dedicated provider route; shared cloud gateway blocked pending durable quota reservation |
| `COMPLIANCE_OFFICER` | No dedicated provider route; shared cloud gateway blocked pending durable quota reservation |
| `GOVERNANCE_ANALYST` | No dedicated provider route; shared cloud gateway blocked pending durable quota reservation |
| `KNOWLEDGE_LIBRARIAN` | No dedicated provider route; shared cloud gateway blocked pending durable quota reservation |
| `OPERATIONS_COORDINATOR` | No dedicated provider route; shared cloud gateway blocked pending durable quota reservation |
| `STRATEGIC_PLANNER` | No dedicated provider route; shared cloud gateway blocked pending durable quota reservation |
| `INSTITUTIONAL_HISTORIAN` | No dedicated provider route; shared cloud gateway blocked pending durable quota reservation |
| `TREASURY_OBSERVER` | No dedicated provider route; shared cloud gateway blocked pending durable quota reservation |
| `WORKFORCE_ANALYST` | No dedicated provider route; shared cloud gateway blocked pending durable quota reservation |
| `SECTOR_SPECIALIST` | No dedicated provider route; shared cloud gateway blocked pending durable quota reservation |
| `EVIDENCE_AUDITOR` | No dedicated provider route; shared cloud gateway blocked pending durable quota reservation |

No live model or profile execution is claimed. This extends the roster decision without changing the identities, their declared risk ceilings, or their capabilities.

## Twelve-profile verification record

| Requirement | Evidence at baseline | Finding |
|---|---|---|
| Canonical roster identities | `HIVE_WORKFORCE_PROFILES` in `workforce.ts`; 12 codes above | Twelve preserved; no new profiles proposed |
| Capability contracts | Ordered capability names in each profile; `auditWorkforceProfiles` and integrity checks | Declared reach exists; no individual input/output Zod contract on profiles |
| Brain association | `brain` field on each profile | All twelve associate with one of the eight canonical brain IDs |
| Tool authorization | `resolveWorkforceReach`, `NoeliaToolRegistry` | Caller/registry/profile intersection is implemented |
| Model assignment | No model field on `WorkforceProfile` | Not implemented per specialist; do not claim specialist-specific model routing |
| Task execution | No profile execution function or agent API route | Not implemented as an autonomous-agent lifecycle; registry capabilities can execute under caller authorization |
| Memory | Tool names only; no profile memory scope declaration | No independent memory; memory calls still require the registered tool and caller scope |
| Lifecycle/version/health | No profile lifecycle schema/state | Not implemented for profiles; shared model lifecycle is a separate domain |
| Permissions/delegation | `riskCeiling`, `mayPost`, `mayProposeWorkflow`, reach resolver and intersection helper | Read/advisory boundary represented and roster-wide tested; per-agent delegation runtime not established by the profile list alone |
| Tests | `tests/noelia/cognitive-workforce.test.ts` (14); `tests/noelia/agent-surface-guard.test.ts` (5) | Roster and surface guards; not twelve end-to-end executions |
| Live inference | Ollama provider tests use controlled HTTP doubles; this environment has no Ollama/model | **BLOCKED** for live model inference; profile execution is separately absent |

## Engineering recommendation

Preserve these identities and their intentional capability-profile semantics. A future HIVE agent execution protocol must be a reviewed architectural addition that binds these profiles to explicit task schemas, bounded registry calls, cancellation/timeouts, policy and provenance. It must not treat free-form model text as tool authority, grant permissions to a specialist, create parallel registries, or call a profile “live” merely because its capabilities are listed. No such protocol or dependency is added in this audit-only increment.
