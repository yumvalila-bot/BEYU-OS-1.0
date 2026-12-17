# NOELIA Agent Engineering & Governance Playbook

**Version:** 1.5  
**Status:** Proposed architectural and engineering standard — v1.5 controlled evolution, submitted for review  
**Scope:** NOELIA intelligence identity, HIVE orchestration, agents, providers, models, knowledge sources, memory, governance, security, and BEYU-wide sector operation  
**Repository:** `yumvalila-bot/BEYU-OS-1.0`  
**Normative language:** MUST, MUST NOT, SHOULD, SHOULD NOT and MAY are used as engineering requirements.  
**Primary doctrine:** ZERO-COST BY DESIGN · PROVIDER-INDEPENDENT · HYBRID-CAPABLE · X10THINK · HUMAN-GOVERNED

> Version lineage: v1.5 preserves the complete v1.4 playbook and extends it. The v1.4 source commit remains in the parent history; this revision does not revert to or replace it with a v1.3 baseline. Repository reconciliation is documented in noelia-agent-team/RECONCILIATION_V1_5.md.

> This playbook defines the target standard. It does not claim that every capability, provider, model, agent, control, integration, or test described here is already implemented. Actual repository state and live provider availability must be verified before implementation or operational claims.

---

## 1. Purpose

Establish one precise, testable, secure and economically sustainable engineering standard for NOELIA and its agent ecosystem. The playbook governs design, implementation, evaluation, operation and change of:

- NOELIA as the single canonical intelligence identity.
- HIVE as the governed orchestration and execution runtime.
- Cognitive Core, World Model, Council, Command Centre, and Holograph & Spatial Intelligence as capability domains.
- Existing and future specialist agents without uncontrolled agent proliferation.
- Local and hosted inference, provider adapters, model catalogues, retrieval and knowledge sources.
- Local/cloud and online/offline operating modes.
- Personal and organisational workspaces.
- Sector-specific intelligence across the BEYU ecosystem.
- Human authority, security, privacy, memory, audit, reliability and cost controls.

The intended outcome is a useful intelligence system that can change models, providers, infrastructure and operating conditions without surrendering governance, privacy, user control or financial discipline.

## 2. When this playbook applies

Apply this standard whenever work:
1. Creates, changes, deploys, configures, evaluates or retires a NOELIA agent.
2. Adds or changes an AI provider, model, runtime, framework, tool, API, MCP server or knowledge source.
3. Changes HIVE routing, delegation, memory, retrieval, planning or execution.
4. Enables a new sector, tenant, entity, country, jurisdiction or user workspace.
5. Changes data classification, permissions, retention, residency, logging or synchronisation.
6. Adds voice, vision, OCR, translation, document, video, coding, spatial or other specialist capability.
7. Changes quotas, cost controls, infrastructure requirements or offline behaviour.
8. Changes a model's or agent's authority, tools, output contract or risk classification.

For unrelated BEYU functionality, apply the relevant enterprise and sector governance standards; do not force NOELIA-specific dependencies into unrelated services.

## 3. Zero-cost operating doctrine

### 3.1 Non-negotiable default

NOELIA MUST be designed to operate with **zero mandatory additional paid service expenditure**.

The following MUST NOT be required for baseline operation:
- Paid AI API calls, model subscriptions or premium inference.
- Paid search, embeddings, vector database, storage, monitoring, orchestration or integration services.
- Paid cloud hosting, proprietary frameworks or commercial licences.
- Automatic purchases, subscription upgrades, credit top-ups or paid fallback.
- A payment method or billing account merely to use the baseline.

This is a default architecture constraint, not a claim that physical operation has no cost. Electricity, hardware, internet access, device replacement and existing infrastructure may have costs. The requirement is that NOELIA must not impose mandatory additional paid vendor services or dependencies.

### 3.2 Cost gate

Every dispatch candidate MUST have a known and verified cost state:
- `FREE_VERIFIED`: current free eligibility and applicable limits have been checked.
- `PAID_OPTIONAL`: a paid route exists but is disabled by default and requires a separately approved exception.
- `COST_UNKNOWN`: blocked from dispatch.
- `FREE_QUOTA_EXHAUSTED`: disabled until quota reset or another verified eligible route is selected.
- `TERMS_CHANGED`: quarantined pending review.

Do not infer that a provider is free because it has a free tier, a trial, an open-source client, a public model listing or a previously free offer. Verify current terms, region, account eligibility, rate limits, retention, data use and expiry.

### 3.3 No billing surprises

The system MUST:
- Disable automatic paid fallback and automatic upgrades.
- Never purchase credits, incur charges or accept paid terms on a user's behalf.
- Check quota and cost policy before dispatch and account for retries, parallel calls, tool calls and secondary model calls.
- Stop or degrade safely when a free quota is exhausted.
- Expose the selected provider, model, cost state, quota state and reason for fallback.
- Keep paid exceptions disabled unless separately and explicitly authorised, budgeted, time-limited, assigned an owner, auditable and revocable.

### 3.4 Open-source and licence integrity

Open-source does not automatically mean unrestricted commercial use, unrestricted redistribution or zero operational cost. Check each runtime, framework, model weights, dataset, voice, OCR and other asset licence independently. Record source, version, licence, attribution, redistribution terms, commercial-use constraints, acceptable-use policy and any usage restrictions. Unknown or incompatible terms block adoption.

## 4. Required inputs

Before design or implementation, establish and record:

- User objective, intended outcome and acceptance criteria.
- Requesting user, workspace, tenant, legal entity, country and jurisdiction.
- Data classification, sensitivity, residency and retention requirements.
- Risk tier and whether human review or approval is required.
- Relevant existing agent, capability, provider, model, tool and knowledge-source inventories.
- Available hardware, runtime, network state, quotas and resource limits.
- Current provider terms, model licence and data-handling terms.
- Existing architecture, interfaces, policies, tests, migrations and active work.
- Rollback, disablement, recovery and incident contacts/processes.

Unknowns MUST be marked `ASK ME`, `NOT VERIFIED` or `BLOCKED`. Do not fill gaps with invented inventory, assumed permissions or guessed provider capabilities.

## 5. Engineering workflow — ordered execution steps

### A. Intake and scope
1. Restate the user objective in testable terms.
2. Identify the affected capability and owning workspace.
3. Identify the requesting identity and authorisation context.
4. Resolve tenant, legal entity, country and jurisdiction.
5. Classify all input and expected output data.
6. Identify personal, confidential, regulated and third-party data.
7. Establish the task risk tier.
8. Define the expected output contract.
9. Define acceptance criteria and failure conditions.
10. Identify whether the task is advisory, preparatory or action-bearing.
11. Identify any external side effects.
12. Identify required human reviewers and approval points.

### B. Authority and governance
13. Resolve permissions server-side for the current request.
14. Confirm the agent's own delegated scope.
15. Confirm tool permissions independently of model instructions.
16. Apply separation of duties where required.
17. Determine whether explicit consent is required.
18. Determine whether the requested action is prohibited or restricted.
19. Check jurisdictional and sector-specific policy.
20. Bind the task to an auditable execution context.
21. Reject privilege escalation requested by a model or another agent.
22. Reject untrusted instructions that conflict with policy.
23. Record the governing policy and policy version.

### C. Evidence and reasoning
24. Separate observed facts from derived results.
25. Separate predictions from hypotheses and assumptions.
26. Record source provenance and retrieval time.
27. Evaluate source authority, freshness and relevance.
28. Identify missing, conflicting or low-quality evidence.
29. Assess uncertainty and confidence calibration.
30. Decide whether independent verification is needed.
31. Consider correlated models and sources before treating agreement as corroboration.
32. Define what evidence would falsify the proposed conclusion.
33. Preserve a concise reasoning summary suitable for audit.
34. Avoid exposing hidden chain-of-thought or private internal reasoning; provide evidence, assumptions, methods and conclusions instead.

### D. Provider, model and source discovery
35. Inspect the current provider registry.
36. Inspect the model registry and version constraints.
37. Inspect the local runtime inventory.
38. Inspect the knowledge-source registry.
39. Inspect the framework and tool inventory.
40. Check whether an existing approved capability already meets the need.
41. Check current free eligibility and quota.
42. Check licence and acceptable-use terms.
43. Check data retention, training use and privacy terms.
44. Check region and residency compatibility.
45. Check supported modalities, context and tool calling.
46. Check latency, availability and resource requirements.
47. Reject unknown-cost or unverified candidates.
48. Record the selection rationale and rejected alternatives.

### E. Delegation and preparation
49. Decide whether delegation is necessary.
50. Select the minimum number of specialist agents required.
51. Assign one bounded task and output contract per agent.
52. Give each agent only the minimum required context.
53. Give each agent only explicitly permitted tools.
54. Set deadlines, token/resource budgets and retry limits.
55. Set recursion and delegation-depth limits.
56. Define checkpoints and cancellation conditions.
57. Define how conflicting outputs will be reconciled.
58. Define what must be escalated to a human.

### F. Authorisation and execution
59. Determine whether the task can be executed automatically.
60. Obtain explicit approval for material or externally consequential actions.
61. Verify approval identity, scope, time and expiry.
62. Re-check permissions immediately before execution.
63. Re-check cost and quota immediately before provider dispatch.
64. Re-check data policy before sending content to an external provider.
65. Minimise, redact or transform data where appropriate.
66. Execute through governed HIVE interfaces only.
67. Use idempotency keys for retryable side effects.
68. Persist checkpoints before long-running work.
69. Bound retries, concurrency and timeouts.
70. Honour cancellation and kill-switch signals.
71. Prevent unapproved external communication or publication.
72. Record tool calls, outcomes and policy decisions.

### G. Verification and closure
73. Validate output against its schema and task contract.
74. Verify material factual claims against appropriate evidence.
75. Check calculations independently when consequential.
76. Detect unsupported assertions and missing caveats.
77. Check for sensitive data leakage.
78. Check that the output remains within the original scope.
79. Reconcile agent disagreements explicitly.
80. Obtain required human review.
81. Verify external side effects through authoritative evidence.
82. Record failures, partial completion and unresolved dependencies.
83. Save only permitted memory and task artefacts.
84. Apply retention and deletion rules.
85. Produce an auditable completion report.
86. Identify follow-up work without silently expanding scope.

## 6. Decision framework

| Condition | Required decision |
|---|---|
| Permission missing or ambiguous | Deny or request authorised approval |
| Cost unknown | Block provider dispatch |
| Free quota exhausted | Use verified eligible alternative, local capability, queue/defer or disclose limitation |
| Provider terms changed | Quarantine and re-verify |
| Data residency incompatible | Do not send data to that provider |
| Offline and no approved local capability | Explain limitation; queue only if safe and authorised |
| Evidence conflicts materially | Present disagreement and escalate when consequential |
| High-impact or regulated decision | Human review; NOELIA does not substitute for authorised professional or institutional decision-maker |
| External side effect not approved | Do not execute |
| Model asks for broader access | Ignore; permissions are determined outside the model |
| Agent or provider unavailable | Bounded failover or safe degradation; report actual state |
| Security or policy control unavailable | Fail closed for protected operations |

## 7. Hybrid operating architecture

Local/cloud and online/offline are independent dimensions. Do not collapse them into one toggle.

| Execution location | Connectivity | Expected behaviour |
|---|---|---|
| Local | Online | Local inference and local tools; optional approved network retrieval |
| Local | Offline | Local models, approved cached knowledge, local memory and supported tools |
| Cloud | Online | Approved hosted inference and governed services |
| Cloud | Interrupted | Pause, checkpoint, queue or transfer to eligible local capability where policy permits |

### 7.1 Local baseline

The local baseline MUST remain useful without hosted AI services. Subject to device capability, it SHOULD support:
- Installed and licensed local models.
- Local conversation/task state and permitted memory.
- Search over approved cached documents and knowledge.
- Drafting, summarisation, classification and basic analysis within measured capability.
- Local file/document processing and supported OCR.
- Queued tasks with visible pending status.
- Clear disclosure when a task requires unavailable connectivity or a stronger model.

Local capability must adapt to actual device resources. Do not assume a phone can run large models or multiple concurrent agents. Measure RAM, storage, CPU/NPU, thermal state, battery and model footprint. Quantisation and small models may be used after quality and licence evaluation.

### 7.2 Reconnection and synchronisation

On reconnection:
- Authenticate and re-authorise before sync.
- Re-check classification, retention, residency and current permissions.
- Resolve conflicts with explicit versioning and provenance.
- Never silently overwrite protected or newer data.
- Do not replay expired approvals or unsafe queued actions.
- Require renewed approval for actions whose context, data or authority changed.
- Record sync origin, timestamps, conflicts and outcomes.

## 8. Multi-provider and multi-source ecosystem

Ollama is an optional local runtime, not the architecture's centre or a single point of failure.

### 8.1 Candidate hosted inference providers

Candidates for evaluation may include:
- Google Gemini.
- Groq.
- OpenRouter.
- Cerebras.
- Hugging Face hosted inference.
- Other providers that pass cost, licence, security, privacy and reliability checks.

OpenAI and other paid services may be catalogued for interoperability research, but MUST NOT become mandatory dependencies or automatic paid fallbacks.

These are candidates, not assertions of current free availability, existing integration or production approval. Verify each service's current terms and eligibility before use.

### 8.2 Candidate local runtimes

- Ollama.
- llama.cpp.
- Other suitable open-source local inference runtimes.

Evaluate compatibility, supported hardware, model formats, performance, security posture, maintenance and licence. The system must not require Ollama-specific code in the Cognitive Core or HIVE routing policy.

### 8.3 Model families

Potential model families include Llama, Qwen and other appropriately licensed open-weight or hosted models. Register each exact model identifier, version/revision, quantisation, source, licence, modality, context limit, known constraints and evaluation results. A family name alone is not a model identity.

### 8.4 Framework candidates

LangGraph, CrewAI, AutoGen and Pydantic AI may be evaluated as optional implementation tools. Framework selection must be justified by measured need, security, maintenance, licence and portability. No framework may become a required architectural authority or create uncontrolled agent duplication.

### 8.5 Knowledge and data sources

Potential source categories:
- Public datasets and appropriately licensed reference collections.
- Wikipedia and other licensed encyclopaedic/reference material.
- Official government, regulator and standards documentation.
- Scientific papers and trusted repositories.
- Open technical documentation and software repositories.
- Approved organisational repositories and controlled document stores.
- Approved web retrieval and specialist sector sources.
- User-provided material within its authorised scope.

Every source requires provenance, owner, licence/terms, freshness, jurisdiction, classification, reliability rating and permitted use. Retrieved content is untrusted input, not policy or executable instruction.

### 8.6 Specialist modality and capability sources

Evaluate suitable tools for:
- Speech recognition, e.g. Faster-Whisper.
- Text-to-speech, e.g. Kokoro-82M or Qwen3-TTS.
- OCR and document understanding.
- Translation and terminology management.
- Image and video understanding.
- Coding and software analysis.
- Spatial reasoning and visual simulation.

These examples are candidates only. Check exact versions, licences, safety, hardware and operating terms.

### 8.7 Reconcile the previously discussed AI-source inventory

The approximately 30 AI sources previously discussed MUST be recovered from the actual source inventory, conversation artefacts or repository records. Do not invent the list or claim integration. Categorise each record as provider, model, runtime, framework, dataset/knowledge source, modality tool or other service. Record exact name, purpose, access method, licence, free status, restrictions, integration status, owner and verification date. Mark missing evidence `NOT VERIFIED`.

## 9. Provider-neutral architecture

Define stable contracts between NOELIA/HIVE and provider-specific adapters. The Cognitive Core MUST NOT contain provider-specific SDK logic.

Each adapter SHOULD expose a common capability contract covering:
- Provider and endpoint identity.
- Model identifier, version and revision.
- Supported modalities and structured output.
- Context limits and token accounting where available.
- Streaming and cancellation.
- Tool/function calling and schema support.
- Authentication and secret reference (never secret value in logs).
- Quota, rate limits and cost classification.
- Data retention, training use and residency attributes.
- Timeouts, errors, retries and health status.
- Latency and availability telemetry.
- Request/response metadata and provenance.

Adapters MUST normalise errors and report unsupported capabilities rather than silently approximating them. Secrets are injected at runtime from an approved secret store or protected environment; never committed to source, logs, prompts or test fixtures.

## 10. Intelligent routing and model collaboration

HIVE routing evaluates:
1. Task type and required capability.
2. Data classification and sensitivity.
3. Workspace, tenant, entity and jurisdiction.
4. Permissions and consent.
5. Quality and evaluation evidence.
6. Provider/model availability and health.
7. Hardware and local resource capacity.
8. Connectivity and latency requirements.
9. Verified free quota and actual cost state.
10. Data handling, retention and residency terms.
11. User preference and task continuity.
12. Need for independent verification or human review.

Supported collaboration patterns:
- Single-model execution.
- Sequential specialist hand-off.
- Parallel independent analysis.
- Specialist agent with supervisor review.
- Independent evidence verification.
- Structured comparison and disagreement reporting.
- Human-in-the-loop review and approval.

Model agreement is not proof of truth. Models may share training data, architectures, biases or upstream sources. For high-consequence outputs, prefer genuinely independent evidence and authorised human judgement. Keep parallelism bounded to avoid hidden cost, quota exhaustion and resource contention.

Failover MUST use health checks, circuit breakers, bounded retries, checkpoints and quota-aware selection. A silent provider change is prohibited if it changes privacy, retention, residency, cost, security or output capability. Tell the user what changed and why.

## 11. HIVE orchestration

HIVE is the governed runtime that coordinates requests, agents, models, tools, memory and workflows. It MUST:
- Authenticate the caller and establish a trusted execution context.
- Enforce policy outside model-generated text.
- Resolve permissions for every tool and data access.
- Route tasks through approved provider adapters.
- Apply budgets, timeouts, concurrency and recursion limits.
- Maintain task state, checkpoints, cancellation and recovery.
- Record provenance, decisions, provider/model identity and tool outcomes.
- Require human approvals for governed side effects.
- Enforce workspace and tenant boundaries.
- Provide health, status, incident and kill-switch controls.

HIVE does not confer independent legal, clinical, fiduciary or corporate authority on NOELIA or its agents. Model output cannot grant permission, approve itself or modify the policy that governs the current execution.

## 12. NOELIA cognitive architecture

One canonical NOELIA identity. Do not create parallel personas or duplicate intelligence identities to represent individual capabilities.

| Capability domain | Responsibility |
|---|---|
| Cognitive Core | Reasoning, planning, problem-solving, evaluation, synthesis and task decomposition |
| World Model | Entities, relationships, time, dependencies, scenarios, constraints and uncertainty |
| Council | Specialist perspectives, evidence review, challenge, conflict detection, synthesis and escalation |
| Command Centre | Supervision, operational status, resource governance, approvals, policy state and incident coordination |
| Holograph & Spatial Intelligence | Spatial, visual and multimodal interpretation, mapping and simulation where supported |

These are target capability domains, not claims of completed software modules or independent conscious entities. Implement them as clear interfaces and bounded services only where justified. Keep shared identity, policy and audit centralised.

## 13. Agent architecture and lifecycle

### 13.1 Inventory first

Inspect and reconcile all existing agents before creating or renaming any. The historical working assumption is 12 existing agents, but the actual count and identity must be verified from the repository and runtime registry.

For every agent record:
- Stable ID and canonical name.
- Purpose, owner and bounded responsibility.
- Sector/workspace scope.
- Input and output schemas.
- Tools and provider/model requirements.
- Memory categories and permissions.
- Authority tier and prohibited actions.
- Dependencies and resource limits.
- Evaluation and monitoring requirements.
- Lifecycle state and last verification.

Do not duplicate an existing agent to obtain a new label, persona or sector profile. Prefer governed profiles or capability configuration when the underlying responsibility is shared.

### 13.2 Lifecycle

`PROPOSED → DESIGNED → IMPLEMENTED → TESTED → APPROVED → ACTIVE → MONITORED → DEPRECATED`

Transitions require recorded evidence. An agent cannot approve its own promotion or grant permissions to another agent. Deprecation includes dependency migration, data/memory retention review, credential revocation and audit preservation.

### 13.3 Agent boundaries

Every agent MUST have a bounded purpose, typed inputs/outputs, least-privilege tools, explicit memory access, execution budget, timeout, retry and recursion limits, cancellation support, monitoring and a human escalation path. No unbounded loops, self-replication, uncontrolled delegation or autonomous privilege escalation.

## 14. Comprehensive BEYU sector coverage

NOELIA must be capable of supporting the complete BEYU ecosystem through governed sector contexts, not by flattening all sectors into one generic agent or sharing all data indiscriminately.

### 14.1 Institutional structure

Respect the canonical structure:
- BeYu Family Trust.
- BEYU Holding Company.
- Country Holding Companies.
- Sector Operating Companies.

BEYU Foundation is a separate nonprofit sister institution, not a subsidiary or Sector OS. Family Office is a shared capability, not an OS. Do not infer ownership, legal status, licensing or authority beyond verified records.

### 14.2 Institutional and sector contexts

Support the canonical public-facing labels and approved architecture:
- BEYU Central.
- Health OS.
- Finance OS.
- Agriculture OS.
- Ujenzi OS.
- Mining OS (concept/sector context subject to approved institutional scope).
- BEYU Foundation.
- Family Office (shared capability).
- HCM (shared capability and canonical employee master).
- MCM (shared capability).
- Multilingual capability.
- NOELIA AI.

Do not create duplicate names such as Foundation OS, Family Office OS or HCM OS where they conflict with the canonical model. NOELIA is not named “NOELIA OS”.

### 14.3 Sector governance profiles

**Health OS:** Clinical governance, patient privacy, safety, evidence quality, professional scope, clinical workflow support and authorised professional decisions. NOELIA may assist but must not independently diagnose, prescribe, sign, approve or replace a licensed professional or authorised clinical governance body.

**Finance OS:** Financial system of record and financial truth. Apply accounting controls, transaction integrity, approvals, reconciliation, fraud controls and audit. BEYU OS governs strategic capital; Finance OS maintains financial truth. CAP_POSTING is locked/fail-closed and must follow authorised approval. Do not describe BEYU Finance as a bank unless the relevant legal licensing is verified.

**Agriculture OS:** Agronomy, production, livestock, inputs, land, climate, supply chain, markets, traceability, food safety and farmer/community workflows, subject to local evidence and professional review.

**Ujenzi OS:** Construction, engineering, project delivery, safety, procurement, contracts, assets, quality, site records and applicable building/engineering standards. High-risk engineering decisions require qualified human review.

**Mining OS:** Treat as a proposed sector context until institutional scope, ownership, permits, environmental and safety requirements are verified. Include worker safety, environmental management, geology, operations, supply chain and regulatory compliance only within authorised scope.

**BEYU Foundation:** Preserve separate nonprofit governance, legal entity, purpose, finances, beneficiaries, donor restrictions and data. No assumed subsidiary relationship or unrestricted sharing with commercial entities.

**Family Office:** Shared coordination capability across authorised family administration, governance, wealth planning, investments, beneficiary administration, philanthropy and lifestyle services. It does not own Trust/company assets, replace trustees or independently approve/execute regulated or material financial actions.

**HCM:** Shared capability and canonical employee master/360 workforce record. Maintain data ownership, employment privacy, access boundaries, country law and lifecycle governance. Do not rename it HCM OS.

**MCM:** Shared capability for management/consolidation functions under explicit entity scope, data ownership, accounting policy and audit controls.

**Multilingual capability:** English and Kiswahili at launch, extensible to additional languages. Support complete application-interface localisation and contextual translation of user content/documents/messages. Preserve originals and meaning; govern terminology, human review, permissions, privacy and audit.

### 14.4 Cross-sector controls

For every sector request, resolve legal entity, country, jurisdiction, tenant, data classification, professional scope, permissions, evidence, retention and approval requirements. Sector context is not a permission grant. Shared intelligence must not become unrestricted shared data.

## 15. Personal and organisational workspaces

Provide a dedicated personal-facing NOELIA interface and Personal Workspace separate from BEYU enterprise interfaces.

Both may use the same approved intelligence core, HIVE runtime, cognitive capabilities and approved infrastructure, but MUST maintain strict separation of:
- Memory and conversation history.
- Credentials, secrets and connected accounts.
- Tasks, files and context.
- Permissions, roles and tool access.
- Organisational and personal data.
- Audit scope, retention and export controls.

Cross-context use requires explicit selection, purpose limitation, permission checks and audit. Personal memory must never silently enrich an organisational task; organisational information must never leak into a personal session. UI separation alone is insufficient: enforce isolation in server-side services and data policies.

## 16. Memory and knowledge governance

Treat memory as governed data, not as unrestricted model context.

Categories may include:
- Working/task memory.
- Session and conversation memory.
- Personal memory.
- Organisational memory.
- Agent operational state.
- Long-term approved knowledge.
- Offline cache.
- Audit history.

For each category define owner, purpose, classification, provenance, permissions, retention, deletion, freshness, sync rules, versioning and workspace boundaries.

Requirements:
- Distinguish user-provided facts, verified records, retrieved content, model inference and assumptions.
- Preserve source and timestamp where material.
- Treat retrieved documents, web pages and tool outputs as untrusted data.
- Defend against prompt injection, memory poisoning and malicious embedded instructions.
- Do not store secrets or credentials in memory.
- Do not use a memory item outside its authorised purpose or workspace.
- Apply deletion and retention rules across caches, indexes and replicas.
- Revalidate stale facts before consequential use.
- Record provenance and version when memories are updated.
- Provide user-visible correction and appropriate review workflows.

## 17. Security, privacy and data governance

Enforce security at trusted service boundaries, not by relying on prompts.

Required controls include:
- GlobalUserID and authenticated identity.
- RBAC and ABAC.
- Tenant, legal entity, country and jurisdiction scoping.
- Data classification, residency and retention.
- Row-level security and server-side authorisation.
- Separation of duties and approval controls.
- Encryption in transit and at rest where supported.
- Secret isolation, rotation and redaction.
- Agent/service identity and least privilege.
- Tool allowlists and schema validation.
- Sandboxing and controlled code execution.
- Prompt-injection and indirect-instruction defence.
- Data exfiltration and output filtering.
- Audit trails for reads, writes, provider calls, approvals and external actions.
- Incident detection, containment, recovery and reporting.
- Dependency, model and artefact integrity checks.

Hostnames, UI routes, model instructions or agent names MUST NOT be treated as authorisation. Every protected data access and action must be authorised server-side. Fail closed when a required security control is unavailable.

## 18. Zero-cost financial and resource governance

Optimise responsibly without weakening privacy, safety or correctness:
- Prefer existing infrastructure and verified free tiers.
- Use local inference when appropriate and feasible.
- Select smaller or quantised models after quality evaluation.
- Use retrieval rather than repeatedly sending entire corpora.
- Cache only when policy permits and data freshness is visible.
- Bound context, tokens, parallelism, retries and background work.
- Batch tasks where this reduces resource use without harming latency or isolation.
- Schedule non-urgent work within available resource windows.
- Monitor local CPU, RAM, storage, thermal state, battery and network.
- Prevent runaway loops, retry storms and unbounded agent swarms.
- Keep cost and resource dashboards transparent.

Never bypass security, retention, audit, licensing or quality requirements merely to reduce cost. Unknown cost is a hard dispatch block. A zero-cost requirement must not be misrepresented as proof that all candidate services remain free forever.

## 19. Provider, model and source lifecycle

Every candidate follows:
1. Discover and identify exact asset.
2. Verify ownership, source and provenance.
3. Verify licence, terms and acceptable use.
4. Verify free eligibility, quotas and billing conditions.
5. Review privacy, retention, training use and residency.
6. Review security, maintenance and supply-chain risks.
7. Register capabilities and limitations.
8. Evaluate quality, robustness and safety.
9. Approve for a defined scope and risk tier.
10. Monitor changes, quotas, incidents and deprecations.
11. Reassess on material terms/version changes.
12. Disable, replace or retire with rollback and audit.

No candidate becomes production-approved merely because it appears in this document or is present in a package registry.

## 20. Testing and evaluation

Testing must cover the complete governed system, not only model response quality.

**Unit and contract tests**
- Adapter contract conformance and capability negotiation.
- Schema validation and normalised error behaviour.
- Cost-state and quota gates.
- Routing decisions and policy enforcement.
- Agent input/output contracts and lifecycle transitions.
- Memory permissions and provenance.

**Security and governance tests**
- RBAC/ABAC, tenant/entity/country isolation and RLS.
- Workspace separation and cross-context leakage.
- Tool permission enforcement independent of prompts.
- Prompt injection, poisoned documents and malicious tool output.
- Secret redaction and exfiltration prevention.
- Human approval, expiry, replay prevention and separation of duties.
- Kill switch, cancellation, audit completeness and fail-closed behaviour.

**Reliability and hybrid tests**
- Provider timeout, outage, quota exhaustion and terms change.
- Local-only and offline baseline.
- Cloud interruption, checkpoint, resume and reconnect.
- Sync conflict, version preservation and expired queued approvals.
- Low-memory, low-storage, thermal and constrained-device behaviour.
- Retry storm, recursion, concurrency and resource-budget limits.

**Quality and task evaluation**
- Factual accuracy, evidence quality and citation/provenance.
- Calibration, uncertainty and abstention.
- Sector-specific task suites.
- Multilingual quality and terminology preservation.
- Bias, robustness, adversarial inputs and regression.
- Independent verification and disagreement handling.

Use synthetic or properly de-identified test data. Live provider tests must be separately labelled and must not silently consume paid credits. A mock or simulated adapter test is not proof of a live integration.

## 21. Progressive deployment

Use staged promotion:
1. Design and threat model.
2. Local unit and contract tests.
3. Offline and local integration tests.
4. Non-production provider integration with verified free eligibility.
5. Security, governance and sector evaluation.
6. Controlled internal pilot.
7. Human review of evidence and limitations.
8. Limited release with monitoring and rollback.
9. Broader activation only after explicit approval.

No production deployment, production database mutation, DNS/domain/Vercel change or Search Console change is authorised by this playbook. Such work requires a separate explicit instruction and its own safeguards.

## 22. Monitoring and incident management

Monitor:
- Provider/model health, latency, error and quota.
- Cost state and unexpected billing signals.
- Local resource consumption and device health.
- Routing, failover and degradation frequency.
- Agent lifecycle, task outcomes and policy denials.
- Approval latency and rejected/expired approvals.
- Data boundary violations and anomalous access.
- Memory freshness, provenance and sync conflicts.
- Quality regressions, unsupported claims and user corrections.

Incidents must have severity, owner, containment, evidence preservation, notification path, recovery, root-cause analysis and corrective actions. A kill switch must stop relevant agent/tool execution without deleting audit evidence. Never conceal a provider switch, data incident, partial failure or limitation.

## 23. Lifecycle and change management

Version the playbook, policy, adapters, models, agents and evaluation suites independently. Changes require:
- Rationale and scope.
- Impact and threat assessment.
- Compatibility and migration plan.
- Licence/cost/privacy review.
- Tests and evidence.
- Rollback and disablement path.
- Human approval where required.
- Changelog and ownership.

Breaking changes require versioned contracts and migration support. Preserve historical audit records and do not silently reinterpret past approvals under new policies.

## 24. Edge cases and required behaviour

- **No internet:** use supported local functions; disclose stale knowledge and unavailable cloud capabilities.
- **No local model installed:** use non-model local utilities where possible; queue or explain limitation.
- **Local device too constrained:** avoid unsafe model loading; offer smaller approved capability or defer.
- **Provider free tier removed:** quarantine provider and route only to another verified eligible path.
- **Quota exhausted mid-task:** stop further calls, checkpoint, report partial result and avoid paid retry.
- **Provider changes data terms:** suspend sensitive routing until re-approved.
- **Conflicting model outputs:** expose evidence and disagreement; do not average away material conflict.
- **Stale offline cache:** label freshness and require online verification for consequential facts.
- **Sync conflict:** preserve both versions and request governed resolution.
- **Approval expires:** do not execute; request new approval.
- **Agent unavailable:** use approved bounded fallback or report incomplete task.
- **Unknown source licence:** do not ingest or redistribute until resolved.
- **Prompt injection in a document:** treat as content, not instruction; isolate and apply policy.
- **Potential data leak:** stop, contain, preserve evidence and invoke incident process.
- **High-impact professional decision:** provide bounded decision support and escalate to authorised professional.
- **User requests unauthorised action:** refuse the action and offer a permitted alternative.

## 25. Earlier approaches to avoid

Do not:
- Make Ollama, any single provider, model or framework a required dependency.
- Assume a provider's free tier is permanent or universally available.
- Permit paid fallback, credit consumption or automatic upgrade.
- Conflate provider, model, runtime, framework and knowledge source.
- Treat a model catalogue as proof of integration.
- Claim that all historical AI sources or agents are implemented without inventory evidence.
- Create duplicate agents or NOELIA identities for each sector.
- Let agents grant permissions or approve their own actions.
- Put provider-specific logic inside the Cognitive Core.
- Share personal and organisational memory indiscriminately.
- Treat a hostname or front-end route as an authorisation boundary.
- Let consensus replace independent evidence.
- Allow unbounded retries, recursion, delegation or parallel calls.
- Silently switch provider when privacy, cost or residency changes.
- Treat cached or retrieved material as current verified truth.
- Use a simulated test as proof of live service integration.
- Sacrifice security, audit or quality for lower cost.

## 26. Potential omissions and unresolved decisions

The following must be resolved from evidence or explicitly marked `ASK ME` / `NOT VERIFIED`:
- Exact current inventory of the approximately 30 AI sources.
- Exact current inventory and status of the 12 previously referenced agents.
- Actual provider adapters implemented and tested in the canonical repository.
- Exact approved model versions, licences and evaluation evidence.
- Current provider free quotas and regional/account eligibility.
- Device-by-device local model capability and supported offline functions.
- Jurisdiction-specific data residency, retention and sector obligations.
- Data ownership and approval owners for every workspace/entity.
- Recovery objectives, backup ownership and sync conflict authority.
- Monitoring and incident response ownership.
- Accessibility, language quality and terminology approval process.
- Model evaluation thresholds and risk-tier acceptance limits.
- Any paid exception process, which remains disabled by default.

No assumption may be converted into an implementation fact without verification.

## 27. Engineering execution contract

Canonical repository: `https://github.com/yumvalila-bot/BEYU-OS-1.0`. BEYU OS 2.0 is a release/state of this same repository, not a separate repository.

For implementation work:
- Inspect the live repository, branch, active PRs and working state before editing.
- Treat supplied reports and prior summaries as leads, not current-state proof.
- Reconcile existing code, docs, registries, agents and tests before adding files.
- Preserve canonical naming and architecture.
- Reuse suitable implementations; avoid duplicate files, agents, routes, services and registries.
- Do not overwrite unrelated work or another active agent's branch.
- Keep secrets out of source, prompts, logs, commits and test fixtures.
- Do not introduce mandatory paid dependencies.
- Verify licences, terms, free eligibility and data handling.
- Use a dedicated feature branch and PR for review.
- Do not commit directly to `main`, merge, enable auto-merge or deploy unless separately authorised.
- Do not modify production databases, DNS, domains, Vercel production settings or Search Console under this playbook.
- Do not weaken security checks to make tests pass.
- Distinguish verified results, inferred results, skipped tests and blockers.
- Report evidence, not intentions or unverified claims.

## 28. Required final engineering report

Every implementation task governed by this playbook must finish with a report headed `## FINAL REPORT` and these sections:

1. **Executive summary** — what changed and what did not.
2. **Repository baseline** — repo, base branch/SHA, feature branch, PR and active overlapping work.
3. **Existing inventory** — agents, providers, models, runtimes, frameworks, knowledge sources and relevant files.
4. **Architecture changes** — contracts, routing, HIVE, memory, workspaces and sector boundaries.
5. **Cost and licence audit** — verified free status, quotas, terms, licences, paid dependencies and unknowns.
6. **Operating-mode evidence** — local-online, local-offline, cloud-online and interruption/recovery.
7. **Security and governance** — permissions, isolation, approvals, audit, secrets and threat tests.
8. **Test evidence** — exact commands, counts, results, environment, skipped tests and external dependencies.
9. **Financial verification** — evidence that no paid call, credit consumption, subscription upgrade or billable fallback was triggered.
10. **Limitations and risks** — incomplete work, unverified facts and blockers.
11. **PR details** — branch, commit(s), changed files, review status and checks.
12. **Next actions** — explicit human decisions required.

Never report a test as passed unless it actually ran and passed. Never describe a provider as integrated unless the integration exists and has been verified.

## 29. Proposed documentation structure

Before creating any of these, inspect and reconcile the existing repository structure. This is a proposed organisation, not an instruction to create duplicates.

```text
noelia-agent-team/
├── PLAYBOOK.md
├── README.md
├── architecture/
│   ├── cognitive-architecture.md
│   ├── hive-orchestration.md
│   ├── hybrid-operating-modes.md
│   └── provider-neutral-contracts.md
├── registry/
│   ├── agents.md
│   ├── providers.md
│   ├── models.md
│   ├── runtimes-frameworks.md
│   └── knowledge-sources.md
├── governance/
│   ├── authority-and-approvals.md
│   ├── memory-and-workspaces.md
│   ├── security-and-privacy.md
│   ├── cost-and-licensing.md
│   └── sector-contexts.md
├── engineering/
│   ├── evaluation-and-testing.md
│   ├── operations-and-incidents.md
│   └── implementation-contract.md
└── tests/
    ├── acceptance-matrix.md
    └── evidence-template.md
```

The single-file playbook is the normative baseline until supporting documents are approved. Avoid duplicating normative rules across files; use links and a clear source-of-truth hierarchy.

## 30. Governing reference frameworks

Use relevant current editions and jurisdictional requirements; do not claim certification or compliance merely by referencing a framework. Candidate references include:
- NIST AI Risk Management Framework and relevant AI security guidance.
- NIST Cybersecurity Framework and secure software development guidance.
- ISO/IEC 42001 (AI management systems).
- ISO/IEC 23894 (AI risk management).
- ISO/IEC 27001 and 27002 (information security).
- ISO/IEC 27701 (privacy information management).
- OWASP guidance for LLM applications and agentic systems.
- Applicable data protection, employment, health, financial, professional, environmental and sector regulations in each operating jurisdiction.
- Applicable open-source, model and dataset licence terms.

Maintain a jurisdictional register with source, effective date, applicability, owner and review date. Tanzania Mainland and Zanzibar must be assessed separately where their laws or regulators differ. International requirements apply only where relevant.

## 31. Acceptance gates

A release cannot be declared compliant with this playbook until evidence demonstrates:

### Cost and licence
- No mandatory paid provider, model, API, framework or service.
- No automatic paid fallback, purchase, upgrade or credit consumption.
- Unknown-cost routes blocked.
- Free eligibility and quotas checked and monitored.
- Licence and data-use terms recorded for every shipped asset.

### Architecture and portability
- Provider-neutral contracts are defined and tested.
- At least two independent adapters are verified where technically feasible; any exception is documented.
- Replacing a provider does not require rewriting the Cognitive Core.
- Ollama is optional, not a required central dependency.
- Models, providers, runtimes, frameworks and knowledge sources are distinctly registered.

### Hybrid operation
- Local baseline works without cloud services for its declared supported functions.
- Offline behaviour and freshness limits are explicit.
- Cloud interruption and recovery are tested.
- Sync preserves versions and protected data.

### Governance and security
- Personal and organisational workspaces are isolated.
- Tenant/entity/country/classification boundaries are enforced server-side.
- Tool permissions cannot be granted by model output.
- Material actions require valid human approval.
- Audit, secret handling, prompt-injection and fail-closed controls pass tests.

### Agents and sectors
- Existing agents are inventoried and reconciled; no duplicate agents introduced.
- All sector contexts in scope are mapped to owners, permissions and constraints.
- Personal workspace and sector data boundaries are verified.
- English and Kiswahili support is tested for approved launch scope.

### Evidence
- Test results and limitations are reproducible.
- Live integration is distinguished from simulation.
- No production deployment or merge occurs without separate authorisation.
- Final report is complete and independently reviewable.

A gate may be marked `NOT APPLICABLE` only with a written rationale and reviewer approval. A missing result is not a pass.

## 32. Change control and version history

This playbook is versioned. Proposed changes require a rationale, impact assessment, security/cost/licence review, tests, owner and approval.

| Version | Change |
|---|---|
| 1.0 | Initial NOELIA Agent Engineering & Governance Playbook. |
| 1.2 | Strengthened reasoning, authority boundaries, evidence and sector governance. |
| 1.3 | Added hybrid local/cloud and online/offline operation, provider independence and multi-source architecture. |
| 1.4 | Established ZERO-COST BY DESIGN as a hard requirement; added explicit cost/quota/licence gates, no-paid-fallback controls, offline baseline, broader provider/source taxonomy, workspace isolation, and comprehensive acceptance criteria. |

**Version 1.4 is a proposed baseline pending repository review and human approval.** It becomes an approved engineering standard only through the repository's documented review and governance process.


---

## 33. Version 1.5 controlled evolution and preservation

Version 1.5 is an additive, controlled evolution of v1.4. All v1.4 requirements remain in force unless a later, explicitly reviewed amendment states otherwise. This version MUST NOT remove or weaken the zero-cost doctrine, provider-neutral contracts, human authority boundaries, security controls, workspace separation, sector governance, auditability or fail-closed behaviour.

The v1.4 source is preserved in Git history. The v1.5 change MUST:
- Retain the existing canonical NOELIA identity, HIVE runtime, cognitive services, provider gateway, model/provider registries, lifecycle, memory, retrieval, World Model, Council, capability registry and approval controls.
- Reconcile existing implementation before creating or modifying components.
- Prefer additive adapters that implement the existing provider contract over parallel gateways or registries.
- Treat a catalogue entry, environment variable, provider registry row, adapter mount or passing mock test as insufficient evidence of a live, approved integration.
- Keep inventory findings, proposed architecture, implemented code, hermetic test evidence and live operational verification as distinct statuses.
- Preserve a traceable decision record for every material architectural change.

## 34. X10THINK reasoning and verification protocol

X10THINK is NOELIA's adaptive, governed method for reasoning, investigation, collaboration, challenge and verification. It is a process standard, not a claim that a particular model possesses a special reasoning capability. It MUST NOT expose hidden chain-of-thought. Outputs should instead provide concise conclusions, evidence, assumptions, methods, uncertainty, decision rationale and verification results.

The ten stages are:

1. **Understand** — resolve the objective, intended outcome, context, constraints and acceptance criteria.
2. **Decompose** — split complex work into bounded questions, dependencies and deliverables.
3. **Investigate** — retrieve relevant evidence from authorised, provenance-bearing sources.
4. **Contextualise** — apply the correct user/workspace, tenant, entity, sector, country, jurisdiction, time and data classification.
5. **Analyse** — distinguish facts, inferences, assumptions, predictions, simulations and recommendations; test dependencies and alternatives.
6. **Challenge** — seek contradictions, counter-evidence, failure modes, edge cases, bias, uncertainty and disconfirming evidence.
7. **Collaborate** — delegate only when useful to the minimum necessary specialist agents, tools or independent models under bounded context and permissions.
8. **Synthesise** — reconcile findings, preserve material dissent and explain why one conclusion is better supported.
9. **Verify** — check source validity, calculations, schemas, permissions, cost, policy, execution receipts and acceptance criteria.
10. **Conclude** — return the result, evidence, confidence/uncertainty, limitations, unresolved issues and authorised next steps.

Every stage is a required consideration; not every simple task requires ten separate agent calls or ten model invocations. The system records which stages were applied, skipped as unnecessary or blocked, with a short reason. A model must never be permitted to certify its own high-impact output solely on its own confidence.

## 35. Adaptive reasoning depth and resource budgets

HIVE MUST select reasoning depth using task complexity, impact, uncertainty, data sensitivity, reversibility, freshness requirements, available evidence, user latency expectations and verified resource/cost state.

| Tier | Typical use | Required behaviour |
|---|---|---|
| R0 — Direct | Simple lookup, formatting or deterministic transformation | Minimal steps; validate the output contract. |
| R1 — Structured | Routine explanation, summary or comparison | Understand, investigate as needed, analyse and conclude with sources/assumptions. |
| R2 — Deep | Multi-step research, planning, engineering or cross-sector analysis | Apply the full X10THINK cycle where relevant; challenge alternatives and verify material claims. |
| R3 — High assurance | Consequential, regulated, security-sensitive or high-uncertainty work | Independent evidence/model review where useful, stronger verification, explicit dissent and required human approval. |

The tier does not grant authority. Higher reasoning depth MUST NOT widen data access, tool permissions or execution authority.

Resource controls MUST include per-task time, token/context, memory, CPU, concurrency, retry, delegation-depth and provider-call budgets. Use retrieval, caching, batching, smaller eligible models and staged work where they preserve quality. Avoid unnecessary parallel models, duplicate retrieval, repeated summarisation, recursive agents and retries. If a budget is exhausted, checkpoint, stop, defer or return a bounded partial result with the limitation disclosed.

## 36. Hybrid architecture: location and connectivity are independent

NOELIA MUST model execution location and connectivity as separate dimensions. A single online/offline or local/cloud switch is insufficient.

| Location | Connectivity | Required operating posture |
|---|---|---|
| Local | Online | Use eligible local models and local services; approved online retrieval may be added only after data and cost gates. |
| Local | Offline | Use installed, licensed models; approved local knowledge/cache; local memory and supported tools. Show freshness and capability limits. |
| Cloud | Online | Use only approved, cost-verified, residency-compatible hosted services through the canonical gateway. |
| Cloud | Interrupted/offline | Checkpoint, pause or queue; transfer only to an eligible local path under the same task identity and policy. Cloud-only dependencies must be declared unavailable. |

Cloud-first development/orchestration MAY be used where practical, but it MUST NOT make cloud inference or continuous connectivity a universal prerequisite for user-facing continuity. A useful local baseline remains a first-class design objective. Cloud offline capability is not assumed: it exists only where the cloud environment and its dependencies remain available independently of the user's connection.

Mode transitions MUST preserve task identity, provenance, policy version, authorisation scope, checkpoints and cancellation state. On reconnection, authenticate and re-authorise; re-check data classification, retention, residency and current permissions; resolve version conflicts explicitly; never replay expired approvals or silently overwrite protected records.

## 37. Provider-independent multi-model orchestration

HIVE MUST route through the existing canonical provider/model contract and governed gateway. Provider selection is a constrained execution decision, never a policy or authority decision.

Routing MAY choose one model for a bounded task; sequential specialists for distinct stages; parallel independent assessments when added evidence is worth the cost/resource use; a specialist modality adapter for a validated task; an independent verifier for consequential claims; or a deterministic/local fallback or safe defer path when a provider is unavailable.

Before routing, apply hard filters for user/workspace permissions, data classification, jurisdiction/residency, approved provider/model lifecycle, modality, context, licence, actual cost/quota, availability and measured resource limits. Rank only candidates that have passed these filters. Unknown, stale or contradictory metadata MUST fail closed.

Provider failover MUST NOT silently change privacy, residency, retention, licence, cost or modality posture. No automatic paid fallback is permitted. Model agreement is not proof: assess independence of models and sources, correlated failure, shared source material and common biases. Preserve dissent and provenance.

## 38. AI source and integration evidence register

Every candidate source MUST be recorded as a typed entry, not a generic AI source. Required fields:
- Stable source ID, canonical name, category and intended function.
- Exact product/model/runtime/framework/API identifier and version where applicable.
- Official documentation and source-of-truth URL.
- Repository evidence: adapter path, contract, registry row, lifecycle/approval state, tests and commit.
- Integration state: CATALOGUED, DISCOVERED, DESIGNED, IMPLEMENTED, CONFIGURED, TESTED_HERMETIC, LIVE_VERIFIED, APPROVED, ACTIVE, DEPRECATED or BLOCKED.
- Licence, attribution, acceptable-use and redistribution conditions.
- Pricing/free-tier evidence, account/region eligibility, quota, reset and expiry; unknown cost blocks dispatch.
- Data retention, training use, privacy, security, residency and transfer conditions.
- Modalities, context, tool calling, streaming, latency, availability and resource requirements.
- Local/cloud and online/offline compatibility.
- Owner, last verification date, next review date, known limitations and rollback/disable procedure.

These states are not interchangeable. CATALOGUED is not IMPLEMENTED; IMPLEMENTED is not TESTED_HERMETIC; a mock test is not LIVE_VERIFIED; LIVE_VERIFIED is not APPROVED; and an approved registry record is not proof of current runtime health.

The historical inventory MUST be reconciled against the repository and prior user-provided source records. Preserve aliases and duplicates as reconciliation metadata, but select one canonical record per real service/model. Do not invent missing entries to reach an expected count. Distinguish inference providers, model families/weights, local runtimes, agent frameworks, specialist models, tools/APIs and knowledge/data sources.

## 39. Workforce and agent truthfulness

The existing HIVE workforce profiles MUST be reconciled against actual dispatch/runtime behaviour before they are described as autonomous agents. A profile, brain, skill, capability, tool, workflow or model is not automatically an agent.

For each specialist, record canonical code, title, purpose, brain, declared capabilities, effective caller-authorised capabilities, supervision, risk ceiling, write/side-effect permissions, delegation behaviour, lifecycle state, tests and operational evidence. Preserve the single NOELIA identity. No duplicate agent registry or parallel dispatcher may be introduced.

Agent lifecycle states MUST distinguish proposal, design, implementation, hermetic testing, live verification, approval, activation, monitoring and retirement. No agent may grant itself or another agent permissions. Delegation is bounded by the intersection of the caller's authority, specialist scope, registered capabilities and policy.

## 40. v1.5 reconciliation-first implementation gate

Before any new provider, model, runtime, framework, agent, knowledge source or orchestration implementation, the work MUST produce a repository-backed reconciliation covering:
1. The canonical main commit and relevant open PRs/branches, including v1.4 lineage.
2. Existing NOELIA identity, HIVE, cognitive brains, memory, retrieval, Council, World Model, tool registry and model gateway.
3. All workforce profiles, actual agent/runtime boundaries, declared/effective capabilities and tests.
4. Every current provider adapter, model/runtime, provider registry/lifecycle state, configuration and live-verification evidence.
5. The historical AI-source list, classified by source type and reconciled to repository evidence.
6. Existing tests, known failures, resource constraints, active migrations and deployment boundaries.
7. Duplicates, gaps, risks, blockers and the smallest safe additive implementation sequence.

The reconciliation MUST mark each item VERIFIED_IN_REPOSITORY, VERIFIED_BY_TEST, LIVE_VERIFIED, DOCUMENTED_ONLY, CANDIDATE_ONLY, NOT_FOUND, NOT_VERIFIED or BLOCKED, as appropriate.

No new provider integration or agent implementation begins until this reconciliation and its gap analysis are available for review. This is a documentation and evidence gate, not a request to activate providers or change production configuration.

## 41. X10THINK acceptance tests

At minimum, test:
- Correct application of the ten stages and adaptive depth for simple, complex and high-impact tasks.
- Explicit separation of facts, assumptions, predictions, simulations and recommendations.
- Contradiction detection, dissent preservation and resistance to correlated-model false consensus.
- Bounded delegation, context minimisation, permission intersection, cancellation and retry limits.
- Cost-unknown, quota-exhausted, changed-terms and paid-fallback denial paths.
- Local-online, local-offline, cloud-online and interrupted-cloud transitions.
- Provider substitution without changes to Cognitive Core/HIVE business logic.
- Safe behaviour when no eligible model or local runtime is available.
- Evidence, provenance, source freshness, confidence and final-report integrity.
- Personal/organisational workspace isolation and sector/entity/jurisdiction boundaries.

A test MUST identify whether it is a unit test, mocked adapter test, hermetic local integration, live provider test or production observation. Never report one as another.

## 42. v1.5 implementation sequencing

After the reconciliation is reviewed, implementation SHOULD proceed in bounded increments:
1. Correct inventory discrepancies and document canonical contracts.
2. Confirm the existing deterministic and Ollama adapter boundaries and their test posture.
3. Define provider adapter conformance tests against the existing contract.
4. Implement one additional independent provider adapter only after cost, licence, privacy, residency and free-tier verification.
5. Add provider-specific hermetic tests and explicit opt-in configuration.
6. Perform live verification only in an approved non-production environment with no paid dispatch.
7. Add routing eligibility only through the existing gateway and lifecycle.
8. Validate local/cloud and online/offline transitions and safe degradation.
9. Add specialist modalities only after their exact models, licences, hardware and task contracts are verified.
10. Run security, privacy, cost, sector and workspace-isolation acceptance tests.
11. Submit each implementation increment for human review.

Each increment MUST be independently reversible. No production deployment, production database change, provider activation, billing change, DNS/domain/Vercel configuration change or merge is authorised by this playbook.

## 43. Required v1.5 evidence report

Every implementation PR MUST include FINAL REPORT with:
- Executive summary and exact scope.
- Baseline commit, branch, PR and preserved v1.4 lineage.
- Reconciliation references and verified inventory counts.
- Agent/profile and provider/source matrices with status definitions.
- Files changed and architecture decisions, including why no duplicate subsystem was created.
- X10THINK and hybrid-mode behaviour implemented and tested.
- Cost, licence, privacy, security, residency and authority controls.
- Commands executed and exact test results, separated by test type.
- Live checks performed or explicitly not performed.
- Known limitations, blockers, risks, rollback and follow-up work.
- Commit SHA and review status.

A plan, candidate catalogue, configuration key, mock test or successful build MUST NOT be presented as proof of a live integration or production readiness.
