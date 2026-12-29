# HEALTH OS — NOELIA & HIVE Integration

**Doctrine (unchanged):** NOELIA is BEYU's canonical AI identity. HIVE is the sole orchestrator. This sector provides *tools and governance*, never a second personality, orchestrator, memory or agent runtime.

---

## 1. What exists in the sector today

| Component | Path | Function | Status |
|---|---|---|---|
| AI governance service | `src/modules/ai/ai-governance.service.ts` (244 lines) | tool registry, risk tiering, cost classification, human-review requirement, fail-closed | **VERIFIED** by `ai-governance.fail-closed.spec.ts` |
| Operational tool tables | `044_noelia_operational_tools` | which tools exist, who may grant them | **VERIFIED** as schema |
| AI permissions | `ai:configure`, `ai:killswitch`, `ai:override`, `noelia:review`, `noelia:tool_grant` | held by `ai-safety-officer`, `cto`, `cmo` per catalogue | **VERIFIED** (parity spec) |
| Cost policy | LOCAL_FREE / FREE_HOSTED / TRIAL / PAID / UNKNOWN; TRIAL, PAID, UNKNOWN disabled by default | enforced in governance service | **VERIFIED** in spec |
| HF/healthcare foundation | `src/lib/noelia/nhvi/` (root) | knowledge foundation for healthcare | **PARTIAL** |

## 2. What this change did — and did not do

**Did:** deliberately **nothing** in the AI path. The new research and outreach modules have **no dependency on, import of, or route to** `modules/ai`, and no new tool was registered. There is also no route in the other direction: the AI module cannot write a protocol, enrol a participant, judge an adverse event, release a dataset or approve a programme.

**Did not:** no competing assistant, no second memory store, no retrieval index over research/outreach data, no embedding of an external "medical AI" project (see the open-source register: the Multi-Agent Medical Assistant was rejected precisely because it is a competing orchestrator).

An automated check supports this: `grep -r "modules/ai" src/modules/research src/modules/outreach` → no results.

## 3. Permitted future uses (require separate authorisation)

| Candidate capability | Data it would touch | Gate before it may exist |
|---|---|---|
| Literature search / evidence synthesis (Scientific Agent Skills, MedSci Skills — both MIT, **verified**) | public literature only | AI Governance approval + sandbox + provenance capture; **no patient data** |
| Research protocol review *assistance* | protocol text (author's own, not patient data) | human-in-the-loop; output never becomes an approval |
| Outreach programme evaluation *drafting* | **aggregate** counts only | aggregation enforced server-side before the tool sees anything |
| Clinical documentation drafting | patient record | **not authorised** — would need a DPIA, EHR-access design and clinical sign-off |
| Population health analytics narrative | aggregates | MoH data-sharing authority if any identifiable element is involved |

## 4. Hard prohibitions (unchanged and re-affirmed by this change)

NOELIA must never, and currently cannot: diagnose, prescribe, approve treatment, triage, approve enrolment, approve ethics, sign a clinical record, authorise money, approve a claim, release confidential data, act as a licensed professional, or act as a legal decision-maker. In the new domains the equivalent list is: **cannot record an ethics decision, cannot release a dataset, cannot enrol, cannot approve an outreach programme, cannot set AE relatedness or screening classification.**

The schema enforces part of this (no AI identity column exists in any of the 13 tables); the permission model enforces the rest (no AI role holds a research/outreach write permission).

## 5. Provenance requirements if NOELIA is ever enabled here

Source citations · model provenance · prompt provenance · output history · human reviewer identity · confidence and limitations · audit trail · access restriction · data minimisation. None of this is implemented for research/outreach today because no AI capability is enabled for them — and the first increment of an AI feature must ship with all nine, not with a subset.

## 6. Cost discipline

No paid model, no trial key, no hosted endpoint is referenced anywhere in this change. The governance service's default posture (TRIAL/PAID/UNKNOWN disabled) was not modified.

## 7. Handover to the AI Governance Architect

1. Decide whether any research assistance capability is authorised at all, and under which cost class.
2. If yes: define the sandbox, the data contract (aggregate-only), and the provenance record shape **before** any tool is registered.
3. Keep HIVE as the only orchestrator: a sector tool is a *tool*, invoked by HIVE, never a loop of its own.
