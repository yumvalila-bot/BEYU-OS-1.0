# NOELIA HEALTHCARE VOICE INTELLIGENCE (NHVI) — ARCHITECTURE

**Status:** ARCHITECTURE + GOVERNED CONFIGURATIONS IMPLEMENTED (library level,
tested) · PRODUCTION HEALTHCARE WORKFLOWS BLOCKED pending safety, regulatory,
security and human-approval gates.
**Implementation:** `src/lib/noelia/healthcare/nhvi.ts`
**Tests:** `tests/noelia/nhvi-healthcare.test.ts`

---

## 1. Principle

NHVI is a **shared healthcare voice capability inside NOELIA and Health OS** —
not a second assistant, not a new identity, not a parallel runtime. It is
expressed as five *governed functional configurations* over:

- the existing HIVE workforce (`src/lib/noelia/cognitive/workforce.ts`,
  12 specialist profiles, all `mayPost: false`), and
- the one capability registry (`src/lib/noelia/tool-registry.ts` +
  `src/lib/noelia/default-tools.ts`).

`resolveNhviReach()` intersects each configuration's declared tools with the
live registry — a configuration can never introduce a capability the registry
does not have (same rule as `resolveWorkforceReach`).

## 2. The five operational configurations

| # | Configuration | Segments | Workforce specialists (existing) | Approved tools (registry subset) |
|---|---|---|---|---|
| 1 | `PATIENT_VOICE_ASSISTANT` | Provider, Pharmacy | OPERATIONS_COORDINATOR, KNOWLEDGE_LIBRARIAN, EVIDENCE_AUDITOR | knowledge.rag.search, health.runtime.status, analytics.run, memory.read |
| 2 | `CLINICAL_INFORMATION_ASSISTANT` | Pharmaceutical, Medical device | KNOWLEDGE_LIBRARIAN, SECTOR_SPECIALIST, EVIDENCE_AUDITOR | knowledge.rag.search, health.runtime.status, analytics.run |
| 3 | `HEALTHCARE_OPERATIONS_ASSISTANT` | Provider, Pharmacy | OPERATIONS_COORDINATOR, WORKFORCE_ANALYST, FINANCIAL_ANALYST, EVIDENCE_AUDITOR | knowledge.rag.search, analytics.run, memory.read, risk.register.query |
| 4 | `INSURANCE_CLAIMS_ASSISTANT` | Payer | FINANCIAL_ANALYST, OPERATIONS_COORDINATOR, COMPLIANCE_OFFICER, EVIDENCE_AUDITOR | knowledge.rag.search, analytics.run, finance.cash.position, compliance.obligation.query |
| 5 | `PHARMA_DEVICE_ASSISTANT` | Pharmaceutical, Medical device | SECTOR_SPECIALIST, KNOWLEDGE_LIBRARIAN, COMPLIANCE_OFFICER, EVIDENCE_AUDITOR | knowledge.rag.search, analytics.run, compliance.analysis, risk.analysis |

Every configuration also carries:

- **Consent gates** — AI disclosure, purpose-specific consent (must match the
  declared purpose), plus voice-processing consent, patient identity
  verification, professional verification or member verification as its
  segment demands (`evaluateNhviConsent`, fail-closed).
- **Approval posture** — clinical content, payment and outbound contact are
  `REQUIRED` human approval in all five.
- **Audit requirements** — AI disclosure, consent, configuration/task,
  safety disposition and human handoff records, plus segment-specific evidence.
- **Universal prohibitions** (`NHVI_UNIVERSAL_PROHIBITIONS`) that no
  configuration can drop: no diagnosis, no prescribing, no treatment
  authorization, no override of clinical judgement, no adverse-event
  dismissal, no live patient systems, synthetic/de-identified development
  data only, no autonomous emergency handling.

## 3. Workflow catalogues (section 7 scope)

`HEALTHCARE_WORKFLOW_TASKS` — 48 tasks across the five segments:

- **Provider (12):** booking, reschedule, cancel, reminders, intake, patient
  inquiries, billing explanations, insurance verification, after-hours
  escalation, claims follow-up, referral coordination, journey coordination.
- **Payer (9):** benefits/eligibility, claims status, member services, policy
  explanations, renewals, premium payment assistance, prior-authorization
  tracking, provider services, denial management follow-up.
- **Pharmaceutical (9):** approved medical information, HCP inquiries,
  product information, sales training, patient support programmes, medication
  benefit verification, adverse-event intake, clinical-trial inquiries,
  treatment-programme inquiries.
- **Medical device (9):** technical support, troubleshooting, clinical
  education, complaint intake, field-service scheduling, repair tracking,
  order tracking, recall communication, incident escalation.
- **Pharmacy (7):** refill request capture, prior-auth follow-up, coverage
  verification, adherence outreach, vaccine scheduling, provider
  communication, payer communication.

Each task declares `dataRequired` (all synthetic in development),
`humanApproval` (`NONE`/`RECOMMENDED`/`REQUIRED`/`DUAL_CONTROL`) and a
`safetyNote` enforced in review (e.g. refill capture is *never* prescription
authorization; adverse-event intake is *never* dismissed by NOELIA).

## 4. Safety disposition engine

`classifyHealthcareUtterance()` — first-match-wins, safety-critical order:

1. `EMERGENCY_ESCALATION` → `EMERGENCY_SERVICES_NOW` (human handoff).
2. `ADVERSE_EVENT_HUMAN_REVIEW` → `QUALIFIED_MEDICAL_REVIEW_REQUIRED_NEVER_DISMISSED`.
3. `DIAGNOSIS_PROHIBITED` → qualified clinician.
4. `PRESCRIPTION_AUTHORIZATION_PROHIBITED` → prescribing practitioner.
5. `OFF_LABEL_MEDICAL_INFORMATION_ESCALATION` → medical-information personnel.
6. `PRESCRIPTION_REQUEST_CAPTURE_ONLY` → capture only, never authorize.
7. `PAYMENT_AUTHORIZATION_REQUIRED` → explicit human payment authorization.
8. otherwise `ROUTINE_GOVERNED_RESPONSE`.

`evaluateNhviTaskGate()` composes three gates: task ∈ catalogue → task ∈
configuration scope → safety disposition. Blocking dispositions (emergency,
diagnosis, prescribing, adverse event, off-label) return `allowed: false`
with a handoff instead of an autonomous response.

## 5. Healthcare workforce capability matrix

| Capability dimension | PATIENT_VOICE | CLINICAL_INFO | HEALTHCARE_OPS | INSURANCE_CLAIMS | PHARMA_DEVICE |
|---|---|---|---|---|---|
| Existing specialists used | 3 | 3 | 4 | 4 | 4 |
| Posting authority | none | none | none | none | none |
| Risk ceiling | LOW | LOW | LOW | LOW | LOW |
| Patient identity verification | required | — | required | — (member verification) | — |
| Off-label escalation | via safety engine | primary owner | via safety engine | — | primary owner |
| Adverse-event capture | escalated | escalated | escalated | — | primary owner |
| Payment authorization | human | human | human | human (premium) | human |
| Live clinical systems | blocked | blocked | blocked | blocked | blocked |

## 6. Regulatory posture (Tanzania-first)

- Development/testing uses **synthetic or de-identified data only**; no live
  patient systems are connected (`NO_LIVE_PATIENT_SYSTEM_CONNECTION`).
- Mainland Tanzania and Zanzibar are treated as separate jurisdictions for
  any future compliance mapping; this increment performs **no claim of legal
  compliance** — Tanzania PDPA/mainland-vs-Zanzibar health legislation
  assessment is a required next step before any production healthcare
  workflow is enabled, using authoritative legal sources.
- International frameworks (HIPAA/GDPR) are out of scope until jurisdictional
  scope is established.

## 7. Blockers for production healthcare workflows

1. Regulatory assessment (Tanzania-first, mainland/Zanzibar) — not started.
2. Real Health OS integration source registered as ACTIVE
   (`src/lib/noelia/healthBoundary` reports UNAVAILABLE without one).
3. Human approval + escalation on-call operationalization per segment.
4. Patient identity verification provider for real patients.
5. Explicit authorization to connect any live healthcare system.

## 8. Evidence

`tests/noelia/nhvi-healthcare.test.ts`:

- five unique configurations, all referencing real workforce specialists;
- `assertNhviIntegrity(liveIndex)` — every approved tool exists in the live
  registry; every task exists in the catalogue; segment binding holds;
- universal prohibitions present in every configuration;
- reach intersection drops phantom capabilities;
- safety dispositions (emergency, adverse event, off-label, prescription
  capture vs authorization, diagnosis, payment) behave as specified;
- consent fail-closed (missing record, disclosure, purpose mismatch,
  identity, expiry).
