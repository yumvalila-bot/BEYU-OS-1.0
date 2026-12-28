# HEALTH OS — Security Architecture

**Measured:** 2026-12-28. This describes the controls that **exist and are tested**, the controls this change **added**, and the residual risks that remain. It is not a certification.

---

## 1. Defence in depth (as implemented)

```mermaid
graph TB
  A["TLS termination (deployment contract)"] --> B["JwtAuthGuard<br/>tenant membership claim"]
  B --> C["CsrfDoubleSubmitGuard<br/>(cookie-auth mutations)"]
  C --> D["PermissionsGuard<br/>@RequirePermission"]
  D --> E["ClinicalSafetyGuard<br/>@RequiresClinicalSafety"]
  E --> F["MfaStepUpGuard<br/>@RequiresMfaStepUp (sensitive)"]
  F --> G["LegalHoldGuard"]
  G --> H["TenantContext (ALS)<br/>actor from credential, never from body"]
  H --> I["Repository: withIsolation()<br/>set_config app.tenant_id/country/entity"]
  I --> J["PostgreSQL RLS<br/>+ tenant_matches_boundary()"]
  J --> K["Tenant-parent FK trigger<br/>ensure_tenant_parent_match()"]
  K --> L["AuditService.record()<br/>same transaction, hash chain"]
  L --> M["Transactional outbox<br/>same transaction"]
```

Each layer is independent: RLS does not trust the guards, and the FK trigger does not trust RLS.

## 2. Tenant isolation — proven, not asserted

| Control | Mechanism | Proof |
|---|---|---|
| Row-level isolation | `ENABLE ROW LEVEL SECURITY` + `health_<table>_isolation` policy on **every** `health.*` table | `rls-coverage-matrix.spec.ts` fails if a migration forgets RLS or a policy |
| Fail-closed default | Empty `app.tenant_id` yields zero rows | `rls-adversarial.spec.ts`, and this change's isolation spec |
| Non-owner enforcement | Specs run as a **NOLOGIN non-owner role** (`rls_app`, `rls_research`) — as owner, RLS is bypassed and a broken policy would look fine | same |
| Cross-tenant FK write | `ensure_tenant_parent_match()` — since migration 057 it walks the table's **actual foreign keys** (single-column uuid FKs into tenant-scoped parents), not just columns named `patient_id`/`parent_id` | `cross-tenant-parent-integrity.spec.ts` (real PG) + `tenant-parent-trigger-coverage.spec.ts`: the required set is derived from the live catalog, so a new FK without a guard fails the build; cross-tenant `beds→wards`, `invoice_items→invoices`, `invoices→patients` refused, same-tenant accepted |
| Cross-tenant update | RLS `WITH CHECK` | new spec asserts 0 rows updated |
| Isolation across storage/search/reporting/AI/cache/export | Not uniformly proven; search and reporting rely on the same RLS | **Residual gap** (see §7) |

## 3. Authorization model (and what this change added)

Permissions are a closed TypeScript union, mirrored 1:1 into the database by a parity spec that fails in **both** directions.

**Added by migration 056 / `permissions.ts`:**

| Role | New permissions | Deliberate exclusion |
|---|---|---|
| `researcher` | `research:read`, `research:write`, `research:enroll`, `research:ae_report`, `research:deviation` | **no** `research:ethics`, **no** `research:data_release` |
| `research-ethics-admin` | `research:read`, `research:ethics`, `research:data_release` | **no** `research:write`/`:enroll` |
| `outreach-coordinator` | `outreach:read`, `outreach:write`, `outreach:screen`, `outreach:sync` | **no** `outreach:approve` |
| `admin` (existing) | `+ outreach:read`, `outreach:approve`, `research:read` | no enrolment, no ethics, no release |
| `cmo` (existing) | `+ research:read`, `outreach:read` | oversight read only |

Unchanged and re-verified: `trustee`/`board`/`patient`/`finance`/`hr-director` gain **nothing**; `trustee` remains read-only on PHI; `pharmacy` still cannot prescribe. The parity spec re-proves all of this against the migrated database.

## 4. Endpoint classification for the new surface

`endpoint-tier.classification.ts` was **not** modified. Consequences by construction:

* Research and outreach routes fall to the `PRIVILEGED` tier (audit + explicit permission + rate limit), which is what they are: governed operational write paths.
* `POST api/research/participants/:id/consent` contains the substring `consent`, so the classifier ranks it `CLINICAL`. Rather than rename the route to dodge the classifier, the controller carries `@RequiresClinicalSafety("general")` — a consent-to-research link **is** a disclosure decision.
* `GET` routes whose path contains `board` classify `ADMINISTRATIVE`; both are reads, so no MFA step-up is implied (step-up applies to non-read operations).
* No path contains `ai`, which would have made the whole surface `AI_HIGH_RISK` by substring accident — the trap the referral controller's own comment warns about.
* The regenerated registry reports these endpoints with **no implementable gaps**; the only blockers on the whole API are the pre-existing HCM/Governance adapter dependencies (`EXTERNAL_BLOCKED`, fail-closed).

## 5. Data protection in the new domains

| Control | Implementation |
|---|---|
| Minimisation | A screening may carry **no identity** (`participant_ref` only); a research participant carries a pseudonymous `participant_code`, never the MRN |
| Geography | Precise coordinates refused unless `geo_precision='point'` is declared; default is `ward` |
| Research re-identification | `deidentification='none'` datasets cannot leave `draft`; release requires permission the researcher lacks |
| Consent binding | Consent re-read at the point of use, must be `active`, `purpose='research'`, same patient, unexpired |
| Classification | Domain events carry `CONFIDENTIAL` (participation, screenings) and `RESTRICTED` (ethics, datasets, AE) |
| No real patient data | All tests use synthetic actors/patients seeded by `test-bed.ts` |
| Secrets | No credential added. Federation reader credential remains a provisioning-script action, never a migration |

## 6. Auditability

Every mutation in the new modules writes exactly one `health.audit_log` entry **inside the same transaction** as the business row (`atomicWrite`). Proven by a test asserting the audit row set for a protocol equals `['research_protocol.create']`. The chain is append-only with DB triggers rejecting `DELETE` and mutation of hash columns.

## 7. Residual security risks (accepted, disclosed)

1. **Isolation breadth**: cache, search index and AI-retrieval isolation are not separately proven. Today those layers read through the same RLS-subject connection, but that is an argument, not a test.
2. **Offline device trust**: the batch-sync contract authenticates the *user*, not the device; there is no device registration/revocation yet. The directive lists that as a requirement — it is not implemented, and no local patient data store exists to protect.
3. **Break-glass**: `breakglass:request/approve` exist; a dedicated time-limited, reviewed break-glass path for the new domains is not separately tested.
4. **Export controls**: `phi:export` exists; research/outreach exports are not route-level restricted beyond their permissions.
5. ~~Backend lint gate broken (A1)~~ / ~~root typecheck OOM (A2)~~ — **both repaired**; `npm run lint` and `npm run typecheck` now exit 0 in this environment. The security value is that a rule which never runs cannot catch an interpolated SQL string: it runs now.
6. ~~Migrations 034–053 lack the tenant-parent trigger (G3)~~ — **closed by migration 057**, and the underlying function was worse than reported (blind to every FK column except `patient_id`/`parent_id`). Coverage is now asserted from the live catalog.

## 8. What would make me say "security-ready" — and it is not true today

Owner-signed threat model for the research/outreach surface · automated cross-tenant test for every storage layer · device registration/revocation · working lint gate in CI · a completed tenant-parent re-attachment migration (057) with per-table adversarial tests · penetration test of the deployed topology. **None** of these is claimed.
