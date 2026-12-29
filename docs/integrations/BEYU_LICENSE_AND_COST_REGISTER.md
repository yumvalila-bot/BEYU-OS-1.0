# BEYU LICENSE AND COST REGISTER

**Base commit:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66` · **Branch:** `arena/27eca6bc-beyu-os-1-0`
**Companion documents:** `docs/noelia/X10THINK_LICENSE_REGISTER.md` (licence text
observations per candidate) and `docs/noelia/X10THINK_ZERO_COST_REGISTER.md`
(additions from the previous cycle). This register records the **programme-level**
cost position and does not duplicate those tables.

---

## 1. Cost position of this programme

| Item | Position | Evidence |
|---|---|---|
| New software licences | **$0** | No dependency added; `package.json` unchanged in this cycle |
| New hosted services | **$0** | No service provisioned or configured |
| New paid APIs | **$0** | No provider client added |
| New hardware | **$0** | No GPU, no inference host required by anything delivered |
| New cloud storage | **$0** | No table, bucket or file store added |
| Model downloads | **0 bytes** | No model referenced, pulled or pinned |
| Data egress to third parties | **0 requests** | No network call in any new module |
| Recurring BEYU-attributable cost | **$0** | Pure functions; one additional indexed predicate on an existing query path |

### Total cost of ownership — the honest statement

**Zero mandatory paid subscriptions is not zero total operating cost.** BEYU already
pays for, or provides: PostgreSQL hosting (production is Supabase-managed),
compute for the Next.js application, bandwidth, backups, staff time and security
maintenance. Those costs are `NOT INSPECTED` from inside the repository and this
document does not claim they are zero. `ZERO_COST_ATTESTATION.accountBillingVerified`
remains `false` in `src/lib/noelia/zero-cost-policy.ts`.

Any future adoption in §4 adds **operational** cost even when the licence is free:

| Adoption | Hidden recurring cost |
|---|---|
| PowerSync self-hosted | One more service to run, patch, back up and monitor; sync traffic; device support burden |
| MarkItDown | CPU for conversion runs; storage for derived text; sandbox maintenance |
| OpenProject / Chatwoot / Cal | Containers, database, upgrades, backups, SSO glue, staff training |
| Ollama with a large model | RAM/VRAM, electricity, thermal load, admin time; a 120B model is **not** feasible on the reference client hardware |
| ComfyUI / Wan | GPU compute, storage for media, review workflow |
| Any FREE_HOSTED tier | Quota cliffs, inactivity suspension, future pricing change, data-handling terms |

## 2. Cost classification of everything delivered in this cycle

| Artefact | Classification | Note |
|---|---|---|
| `src/lib/offline/policy.ts` | LOCAL_FREE | Pure TypeScript; no I/O |
| `tests/offline/offline-policy.test.ts` | LOCAL_FREE | Deterministic; no DB needed |
| `src/lib/agriculture/index.ts` (one call added) | LOCAL_FREE | No measurable cost: pure function, no additional query |
| `docs/transformation/**`, `docs/architecture/**`, `docs/integrations/**`, `docs/offline/**`, `docs/security/**`, `docs/testing/**`, `docs/operations/**`, `docs/ai/**` | LOCAL_FREE | Documentation |

`TRIAL`, `PAID`, `UNKNOWN` remain disabled by default. No candidate classified
`UNKNOWN` was integrated — several were refused *because* they were `UNKNOWN`
(Qwen3-TTS, OpenWhispr, Cap, OpenSEO, CLI-Anything, craft-anything, NOCA).

## 3. Supply-chain position

* No new npm package; `package-lock.json` untouched → no new transitive dependency.
* No vendored source, no copied implementation, no model weights.
* SBOM tooling already exists in-repo (`npm run sbom`); it was **not run** in this
  cycle (no dependency change to inventory). Status: `NOT TESTED` for this cycle,
  `IMPLEMENTED` capability.
* All licences of candidates are recorded in
  `docs/noelia/X10THINK_LICENSE_REGISTER.md` with `NOASSERTION` flagged as
  *manual review required*.

## 4. Conditions before any future spend is proposed

1. A written statement of the business capability the spend buys, and which BEYU
   owner approves it.
2. A `LOCAL_FREE` alternative evaluated and documented as insufficient.
3. A cost ceiling and an exit plan (what BEYU loses if the service is cancelled).
4. Confirmation that no institutional authority moves to the vendor.
5. Data-processing terms reviewed before any institutional record leaves BEYU.
