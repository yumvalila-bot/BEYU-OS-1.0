# BEYU INTEGRATION CONTRACT

**Base commit:** `92cea2c9ed88ac704c44cc2a7e6e97ebbdc6cb66` · **Branch:** `arena/27eca6bc-beyu-os-1-0`

## 1. There is already a contract — this document maps onto it

The programme says: *"Implement or extend a shared integration contract only if the
existing repository lacks an equivalent."* The repository has one:

`src/lib/interoperability/contract.ts` — `InteroperabilityEnvelope`, carrying
`messageId`, `messageType` (`DOMAIN_EVENT|COMMAND|QUERY|REFERENCE|DOCUMENT|STATUS`),
`eventType`, `eventVersion`, `schemaVersion`, `sourceDomain`/`destinationDomain`,
`operation`, `globalUserId`, `principalId`, `actorType` (HUMAN|SERVICE|AI),
`tenantId`, `legalEntityId`, `traceId`, `correlationId`, `causationId`,
`occurredAt`, `classification`, `authorityContext`
(`authorityId`/`decisionId`/`capabilityCode`/`permissionCode`/`policyVersion`) and
`payload`. It is a **contract, not a second event bus or authorization engine**; the
canonical writer remains `src/lib/audit.ts`.

**Decision: KEEP and comply. No second contract was written.**

## 2. Requirement → implementation map

| Programme requirement for every adapter | Where it is satisfied today | Status |
|---|---|---|
| Unique integration identity | `InteroperabilityEnvelope.messageId` + `sourceDomain` | IMPLEMENTED |
| Capability declaration | `capabilityCode` in `authorityContext`; registry entries in `default-tools.ts` for AI tools | IMPLEMENTED |
| Version / compatibility | `eventVersion`, `schemaVersion`, `policyVersion` | IMPLEMENTED |
| Tenant & legal-entity context | `tenantId`, `legalEntityId` + RLS | IMPLEMENTED |
| Authorization | `src/lib/authz*` (`can()`), `guarded()` route wrapper | IMPLEMENTED |
| Input/output schema validation | `zod` at every route and at `acceptSyncEnvelope` | IMPLEMENTED |
| Timeouts / retries / idempotency | tool metadata (`timeoutMs`, `retryPolicy`); envelope idempotency key (`envelopeId`) | IMPLEMENTED |
| Structured errors | domain error classes (`AgriDomainError`, `InteroperabilityContractError`) | IMPLEMENTED |
| Audit events | `recordAuditTx`, `publishEventTx` | IMPLEMENTED |
| Observability | `traceId`/`correlationId` in the envelope; `src/lib/noelia/observability.ts` | PARTIAL (no external export) |
| Feature flags | tool registry presence + env flags (e.g. remote inference off by default) | IMPLEMENTED |
| Graceful degradation | retrieval skips unavailable channels; provider gateway degrades | IMPLEMENTED |
| Disablement / rollback | absence of a registry entry disables a tool; see rollback doc | IMPLEMENTED |
| License + cost declaration | `docs/integrations/BEYU_LICENSE_AND_COST_REGISTER.md` | IMPLEMENTED (this cycle) |
| Data retention | classification-driven; see data authority matrix | PARTIAL |
| **Action-class safety for offline origin** | **new**: `src/lib/offline/policy.ts` | **IMPLEMENTED this cycle** |

## 3. Rules any future adapter must satisfy (non-negotiable)

1. **No unrestricted credentials.** An external service receives a scoped credential
   for a specific capability; never a BEYU database DSN or an admin token.
2. **No transaction authority.** An adapter may request a mutation; only the
   authoritative BEYU path may commit it.
3. **Envelope compliance.** Cross-domain calls carry the interoperability envelope so
   trace, tenant, entity, classification and authority context survive the boundary.
4. **Provisional-by-default.** Anything arriving from outside the trust boundary
   (device, model, external system) is provisional until validated.
5. **Fail isolated.** Adapter failure must not stop core institutional operations.
6. **Removable.** Removing the adapter must leave the platform coherent; no data may
   live only inside the adapter.
7. **Cost-declared.** `LOCAL_FREE`/`FREE_HOSTED`/`TRIAL`/`PAID`/`UNKNOWN` is recorded
   before adoption; `TRIAL`, `PAID` and `UNKNOWN` are disabled by default.

## 4. Compliance evidence for this cycle's only production-reaching change

`src/lib/offline/policy.ts` is called from `src/lib/agriculture/index.ts#acceptSyncEnvelope`.
It is a pure function: no I/O, no clock read (the caller passes `now`), no
authorization grant. It returns a verdict plus the authoritative revalidation list.
It cannot commit anything, and it introduces no new permission code.

Tests: `tests/offline/offline-policy.test.ts` (24 cases, including a source-level
assertion that the Agriculture path keeps its own staleness/replay evidence).
