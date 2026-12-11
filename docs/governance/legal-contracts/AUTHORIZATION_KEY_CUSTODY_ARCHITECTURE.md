# Authorization, Key-Custody and Multisig Architecture (Workstream E)

**Status:** ARCHITECTURE RECORDED — NO REAL KEYS, NO CUSTODY IMPLEMENTATION
**Date:** 2026-12-10 · **Branch:** `arena/6587d062-beyu-os-1-0` (PR #146)
**Boundary:** This document records verified existing machinery and the design
boundary. It deliberately implements NOTHING that touches key material, signing,
wallets, HSMs or production transactions. Those are `BLOCKED_BY_HUMAN_AUTHORITY`.

---

## 1. What exists today (verified by source inspection — Phase 0 audit)

| Capability | Where | Status |
|---|---|---|
| Authority engines, thresholds, determinations | `src/lib/authority/{engines,service,model}.ts` — `tests/authority/authority.test.ts` green (16 real decisions, all correctly **not ratified** today) | EXISTS_AND_VERIFIED |
| Capability registry with provenance chains, fail-closed on missing authority | `src/lib/decision-authority.ts` (421 lines) — tests assert every sensitive capability is **LOCKED** today | EXISTS_AND_VERIFIED |
| RBAC check `can(principal, permission)` | `src/lib/authz.ts` | EXISTS_AND_VERIFIED |
| Guarded HTTP wrapper (server-side principal, tenant/RLS) | `guarded()` used by API routes | EXISTS_AND_VERIFIED |
| Signing records + authority thresholds for contracts | `src/lib/contracts/signing.ts`, tables `contractSignatures`, `contractAuthorityChecks` | EXISTS_AND_VERIFIED |
| Immutable, hash-chained event log | `enterpriseEvents` (`schema/platform.ts`) | EXISTS_AND_VERIFIED |
| Audit trail | `src/lib/audit.ts`, `/api/v1/audit-events` | EXISTS_AND_VERIFIED |
| Smart-contract deployment gate: upgrade authority MUST be multisig/timelock, never a bare EOA | `src/lib/smart-contracts/registry.ts` gate logic; `tests/smart-contracts/governance-enforcement.test.ts` green | EXISTS_AND_VERIFIED |
| Network governance metadata (6 networks, `network_key` UNIQUE, READ_ONLY) | `blockchain_network_governance` (migration 0089) | EXISTS_AND_VERIFIED (this mandate) |
| Consequential-transition authority split (`contracts:authority`) | legal lifecycle engine (this mandate) | EXISTS_AND_VERIFIED (this mandate) |

## 2. Architecture (the layering rule)

```
principal → authz.can(permission)            — RBAC grant check
          → decision-authority capability    — provenance + LOCKED posture
          → contracts:authority              — consequential legal transitions
          → server-side handler             — tenant scope + RLS, deny-by-default
          → enterpriseEvents + audit log     — immutable evidence of the act
```

There is exactly ONE authorization system (`decision-authority.ts` + `authz.can()`).
This mandate added no second system; the legal layer only consumes the existing
permission model (`documents:registry.read/manage`, `contracts:read/manage/authority`).

## 3. Multisig / timelock posture

- **Existing rule (verified):** the smart-contract deployment gate refuses any
  upgrade path whose authority is a bare EOA; multisig or timelock is required
  at the registry level (`registry.ts`, governance-enforcement tests green).
- **Existing fields:** `smartContractRegistry` carries multisig/timelock
  descriptors and an `execution posture` API (`/api/v1/blockchain/execution-posture`).
- **What is NOT done (and must not be done autonomously):** no safe is deployed,
  no multisig is configured on any chain, no signer set is chosen, no threshold
  is ratified. The registry FIELDS exist as metadata only; populating them with a
  real safe address / signer set is a human act → `BLOCKED_BY_HUMAN_AUTHORITY`.

## 4. Key custody — explicitly BLOCKED

| Item | Posture |
|---|---|
| Hardware key custody / HSM integration | `BLOCKED_BY_HUMAN_AUTHORITY` (Phase 0 gap G-14). No HSM, KMS, enclave or signer code is written. |
| Production wallets / private keys | `BLOCKED_BY_HUMAN_AUTHORITY`. Never generated, never stored, never imported. |
| Signing ceremonies (document or contract) | `BLOCKED_BY_HUMAN_AUTHORITY` + `PENDING_COUNSEL`. No signature image, no signing key, no "signed" status anywhere. |
| Seed/recovery phrase handling | Out of scope entirely; no mechanism exists or is planned autonomously. |
| Local development keys | The EIP-712 and anchor-verification layers are verified against **fixtures and local testnets only**; fixtures are excluded from any "verified" claim (`src/lib/blockchain/model.ts`). |

Design principle recorded for future implementers: **custody must be
external to this repository.** The application may hold *references*
(registry rows, anchor digests, approval records) but never *material*
(keys, seeds, passphrases). Any future PR that introduces key material into
the repo is a violation of this architecture and must be rejected.

## 5. What a future human-approved implementation would add (design only)

1. An external custodian integration (HSM/MPC/safe) behind an interface whose
   implementation lives outside the repo or in an explicitly isolated module
   gated by `BLOCKED_BY_HUMAN_AUTHORITY`.
2. Multisig configuration records (safe address, threshold, signers as
   *public* identifiers only) written through the existing registry gate.
3. Signing ceremony records that reference external signatures — never
   generating signatures in-process for anything beyond test fixtures.

*End of Workstream E architecture record.*
