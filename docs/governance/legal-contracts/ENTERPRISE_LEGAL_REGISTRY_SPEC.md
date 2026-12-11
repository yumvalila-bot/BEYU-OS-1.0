# Enterprise Legal Registry — Implementation Specification

**Status:** IMPLEMENTED AND VERIFIED (see §12 for evidence)
**Date:** 2026-12-09/10 (UTC)
**Branch:** `arena/6587d062-beyu-os-1-0` (PR #146, open for human review)
**Preceded by:** `PHASE_0_ENTERPRISE_REALITY_AUDIT.md` (same directory)
**Controlling language:** English. A Kiswahili translation is planned later and must carry identical legal meaning.

---

## 1. Purpose and scope

This specification describes the X10THINK enterprise legal/contractual lifecycle layer
implemented in BEYU OS: one authoritative registry for every legal document,
contract, obligation, smart-contract legal link, approval and evidence trail across
BeYu Family Trust → BEYU Holding → Country Holdings → Sector OSs (Health / Finance /
Agriculture / Ujenzi) → Family Office → BEYU Foundation → HCM → NOELIA/HIVE.

Hard scope rules honoured by this implementation:

- **No duplicate OS.** There is no separate "Contract OS", "Blockchain OS" or
  "Legal OS" product surface. The layer extends the existing `/os/legal` page and
  the existing `src/lib/contracts`, `src/lib/blockchain`, `src/lib/smart-contracts`
  and `src/lib/authority` modules.
- **Finance OS remains the sole accounting authority.** Nothing in this layer
  posts, mirrors or re-states accounting entries. `CAP_POSTING` remains LOCKED.
- **Server-side authorization, RLS, deny-by-default.** Every API route resolves a
  principal server-side and checks an explicit permission; every table carries
  tenant-scoped RLS; an empty entity scope reads nothing.
- **No fabrication.** No signatures, statutory provisions, fees, identity numbers,
  names or asset values are invented. Unverifiable claims are marked
  `UNVERIFIED – PROFESSIONAL LEGAL CONFIRMATION REQUIRED`. Nothing is marked
  signed/adopted/executed/registered without real evidence.

## 2. Data model (`src/db/schema/legal.ts`, migration `drizzle/0104_enterprise_legal_registry.sql`)

Four tables plus enum support, all tenant-scoped:

| Table | Purpose | Delete policy (runtime allowlist) |
|---|---|---|
| `legal_document_registry` | The master registry row per legal document | NO_DELETE (registry rows are never deleted; lifecycle terminates them) |
| `legal_document_transitions` | Append-only transition/evidence ledger | INSERT_ONLY |
| `smart_contract_legal_links` | Legal-document ↔ smart-contract agreement links + consistency status | NO_DELETE |
| `blockchain_network_governance` | Network governance metadata (6 seeded networks: `network_key` UNIQUE) | READ_ONLY |

- `LEGAL_ENTITY_CODES` — 19 codes covering Trust, Holding, Country Holdings, the
  four Sector OSs, Family Office, Foundation, HCM, NOELIA/HIVE, individuals and
  multi-institution rows.
- Document categories: enum values A–L (matching the 234-document framework
  categories) plus `SUPPORTING`.
- `registryCode` format: `BEYU-LGL-<inventoryId>` (e.g. `BEYU-LGL-0007`).
- RLS: `tenant_id`-scoped policies on all four tables; the runtime role
  (`beyu_runtime`, non-superuser, non-bypassrls) receives only the finite
  privileges classified in `scripts/runtime-privilege-allowlist.ts`.
- Migration policy: 0104 (renumbered from 0089 when main's migrations 0089–0103 merged) is hand-authored SQL + journal entry (no fabricated
  snapshot), registered in `KNOWN_METADATA_DEBT.missingSnapshot` — the same
  reviewable policy as 0063–0088. The applied DDL is verified against the Drizzle
  schema by `scripts/migration/schema-drift.ts` (PASSED).

## 3. Framework inventory integration (workstream B)

- Source of truth: `docs/legal/` inventory — **241 rows = 234 numbered documents +
  7 supporting rows** (RES, DECX, DOAX, SOPX, RSK, RDM, QA).
  **Discrepancy note:** the mandate text said "5 supporting rows"; the
  authoritative inventory contains 7. Nothing was dropped; the discrepancy is
  reported rather than silently reconciled.
- Export artifact: `scripts/legalgen/export_registry_json.py` → deterministic JSON
  used by the seed.
- **No renumbering, no overwriting.** Existing inventory IDs are preserved
  verbatim; seed is insert-skip so human edits to registry rows always win;
  duplicate inventory IDs classify as `DUPLICATE_INVENTORY_ID` rather than
  overwriting.
- Seed mapping: inventory folder → entity code (TRUST→`BEYU_FAMILY_TRUST`,
  FAMILY→`BEYU_FAMILY`, PERSONAL→`INDIVIDUAL_FAMILY_MEMBER`, HOLDING→`BEYU_HOLDING`,
  FO→`BEYU_FAMILY_OFFICE`, MULTI→`MULTI_INSTITUTION`, NOELIA→`BEYU_HIVE`;
  `parentEntityCode=BEYU_HOLDING`), category = inventory letter else `SUPPORTING`,
  jurisdiction facet KE/UG/RW/BD else TZ (ZANZIBAR/MAINLAND from text), all rows
  start `IDENTIFIED` with source `FRAMEWORK`.

## 4. Lifecycle engine (`src/lib/legal/lifecycle.ts`)

`evaluateLegalLifecycleTransition(documentType, from, to)` →
`{ allowed, reason, requiresAuthority, requiresEvidence }`.

- **CONSEQUENTIAL states** (require `contracts:authority`): APPROVED, EXECUTED,
  FILED, REGISTERED, ACTIVE, AMENDED, RENEWED, TERMINATED, SUPERSEDED, ARCHIVED,
  REJECTED, VOIDED, DISPOSED.
- **EVIDENCE_REQUIRED states**: DISPUTED, EXECUTED, FILED, REGISTERED.
- Reason minimum length 5 → `REASON_REQUIRED`; unknown edge →
  `INVALID_TRANSITION`; optimistic-concurrency mismatch → `CONFLICT`.
- Transitions are recorded in `legal_document_transitions` with actor, reason,
  evidence reference and resulting state — the append-only evidence trail.

### §22 mirror (contract status ↔ registry lifecycle)

On `(tenant, documentId, versionNumber=1)` the engine mirrors the Part XI/§22
contract status into the registry (and the result carries `mirroredSection22`):

| Contract status | Registry lifecycle |
|---|---|
| DRAFTING | DRAFT |
| reviews / APPROVAL_PENDING | UNDER_REVIEW |
| APPROVED | APPROVED |
| execution / filing / registration / ACTIVE / AMENDED / RENEWED | EXECUTED |
| AMENDMENT_PENDING / RENEWAL_PENDING / REVIEW_DUE | UNDER_REVIEW |
| TERMINATED / EXPIRED | EXPIRED |
| SUPERSEDED / WITHDRAWN / ARCHIVED / LEGAL_HOLD | same value |
| anything else | no mirror (null) |

### 4a. Applicability engine (Phase 0 gap G-12) — `src/lib/legal/applicability.ts`

Pure module (no I/O, no DB, no clock): answers "does this registry document apply
to this target context?" from facets already stored on registry rows (entity
code, jurisdiction facet, optional sector facet). Fail-closed: unknown/missing
facet → `applicable: false` with an explicit reason. Mainland and Zanzibar are
separated (a Mainland facet never applies in Zanzibar and vice versa; `TZ` covers
both unless narrowed); entity scoping follows the parent chain or
`MULTI_INSTITUTION`; sector facets only ever narrow (conflict denies). It never
decides legal validity — only facet compatibility (`PENDING_COUNSEL` remains for
legal effect). Tests: `tests/legal/applicability.test.ts` — 22/22.

## 5. Consistency engine (`src/lib/legal/consistency.ts`)

Links smart contracts to legal documents with a verifiable agreement version:

- Statuses: `NOT_VERIFIED`, `CONSISTENT`, `REVIEW_REQUIRED`, `AMENDMENT_PENDING`,
  `INCONSISTENT`.
- Uniqueness: `(smartContractId, agreementVersion, legalDocumentId)` — a
  duplicate is surfaced as `CONFLICT` (SQLSTATE 23505 detected through the
  `err.cause` chain, since drizzle omits the index name from `err.message`).
- **Verdicts are human-only.** No API route, tool or automated path writes a
  verdict; reads require `contracts:read`, link writes require `contracts:manage`.
- Amending a registry document to `AMENDED` flips all of its links to
  `AMENDMENT_PENDING` (never silently CONSISTENT).

## 6. Permissions and principals

Permission strings used (server-side only):

| Permission | Grants |
|---|---|
| `documents:registry.read` | Scoped registry reads + summary + NOELIA registry tools |
| `documents:registry.manage` | Create/update registry rows, run transitions (non-consequential) |
| `contracts:read` | Consistency reads + `legal.consistency.check` tool |
| `contracts:manage` | Link writes (never verdicts) |
| `contracts:authority` | CONsequential lifecycle transitions (APPROVED, EXECUTED, FILED, REGISTERED, …) |

Test principals (fixtures): GRACE_KILELE (CHIEF_GOVERNANCE_OFFICER — the only
principal holding BOTH `documents:registry.manage` AND `contracts:authority`),
AMANI_BEYU (CEO — manage only → `AUTHORITY_REQUIRED` on consequential moves),
SARA_LEMA (outsider tenant — empty scoped reads, `FORBIDDEN` on every write).

## 7. API surface (`src/app/api/v1/legal/`)

| Route | Methods | Guard |
|---|---|---|
| `/api/v1/legal/registry` | GET (scoped list), POST (create) | read / manage |
| `/api/v1/legal/registry/[id]` | GET, PATCH | read / manage |
| `/api/v1/legal/registry/[id]/transition` | POST | manage + authority check per state |
| `/api/v1/legal/registry/summary` | GET | read |
| `/api/v1/legal/consistency` | GET, POST | read / `contracts:manage` |
| `/api/v1/legal/consistency/[id]/review` | POST | `contracts:manage` (human review of links — never an automated verdict) |

Every handler: server-side principal resolution → explicit permission check →
tenant-scoped query → deny-by-default. No client-supplied tenant or entity scope
is trusted.

## 8. NOELIA legal-intelligence tools (`src/lib/noelia/legal-intelligence-tools.ts`)

Four read-only tools registered in `src/lib/noelia/default-tools.ts`:

| Tool | Permission | Side effects |
|---|---|---|
| `legal.registry.search` | `documents:registry.read` | NONE |
| `legal.registry.lifecycle` | `documents:registry.read` | NONE |
| `legal.registry.summary` | `documents:registry.read` | NONE |
| `legal.consistency.check` | `contracts:read` | NONE |

**Advisory only.** There is NO tool that writes registry rows, performs
transitions, or records a consistency verdict. The frozen tool-name guard
(`tests/noelia/agent-surface-guard.test.ts`) lists the four names explicitly.

## 9. UI integration

- `/os/legal` (existing route, rewritten sections — no new route): registry table
  gated by `can(principal, "documents:registry.read")`; entity scope resolved
  server-side via id→code lookup; empty scope renders an empty view (fail-closed).
- Navigation label: **"Legal & Contracts"** (`src/app/os/capabilities.ts`) — the
  capability entry for the layer.

## 10. Migration, gates and repairs

- `drizzle/0104_enterprise_legal_registry.sql` — FROZEN. Further DDL requires a
  NEW 0105 file. Journal: 105 entries (idx 0–104).
- **Snapshot collision repair (metadata-only):** the historical 0038/0039
  collision (identical snapshot ids; 0039.prevId → 0037) was repaired: 0039 got
  a fresh unique id with prevId=0038, and 0048.prevId was repointed. No SQL file
  was rewritten. `KNOWN_METADATA_DEBT.chainCollision` is now empty — a
  re-introduced collision is UNACKNOWLEDGED and fails the gate (fail-closed).
  `scripts/migration/gate-selftest.ts` case 7 now asserts the repaired chain
  plus the fail-closed rule (an error reported with exit 0 never passes).
- Gates run green: `scripts/migration/schema-drift.ts` → `SCHEMA DRIFT PASSED`;
  migration-integrity reconcile → no unacknowledged issues.
- CI labels (` (post-merge).github/workflows/ci.yml`) updated to range `0000-0104` (post-merge).

## 11. Testing

| Layer | Location | Result |
|---|---|---|
| Lifecycle engine unit | `tests/legal/lifecycle.test.ts` | green |
| Registry + seed unit | `tests/legal/registry.test.ts` | green |
| Consistency unit | `tests/legal/consistency.test.ts` | green |
| Applicability unit (gap G-12) | `tests/legal/applicability.test.ts` | 22/22 green |
| **Total `tests/legal`** | | **65/65 PASS** |
| Contract/authority regression | `tests/contracts tests/smart-contracts tests/blockchain tests/authority` | 6 files, 251 passed, 0 failed |
| Migration gates + head labels | `tests/migration`, `tests/compliance/standards-framework`, sector head-tag tests | green after deliberate 0104 updates |
| Full CI-equivalent regression | `npm test` with production server (`BEYU_TEST_BASE_URL`, canonical domain env) | **424 files: 420 passed, 4 skipped, 0 failed · 6776 tests: 6728 passed, 0 failed** |

No test was weakened to achieve green: the three head-tag assertions were updated
deliberately (their own comments designate them as deliberate updates), the
collision assertions were rewritten to assert the *repair*, and the frozen-tool
guard was extended with an explicit comment.

## 12. Boundaries observed (human-controlled stops)

- `BLOCKED_BY_HUMAN_AUTHORITY` — consequential transitions beyond the test
  principals' grants; any real approval/filing/registration act.
- `PENDING_COUNSEL` — statutory interpretation, official forms, executable
  opinions. No statutory form is invented; conditional templates carry trigger
  conditions.
- No signing, filing, registration, asset transfer, payment, token issuance,
  production transaction/key operation, legal notice, DNS/Vercel change, or
  production migration was performed. The PR stays OPEN for human review; nothing
  was merged or pushed to `main`.
- Confidential family/beneficiary/financial records are not in git; no secrets in
  code, logs or commits.

## 13. Verification commands

```bash
NODE_OPTIONS="--max-old-space-size=6144" npx tsc --noEmit   # 0 errors
npm run lint                                                  # 0 errors
npx vitest run tests/legal                                   # 65/65 (43 + applicability 22)
npx tsx --env-file=.env scripts/migration/schema-drift.ts    # SCHEMA DRIFT PASSED
npm test                                                     # full regression
```
