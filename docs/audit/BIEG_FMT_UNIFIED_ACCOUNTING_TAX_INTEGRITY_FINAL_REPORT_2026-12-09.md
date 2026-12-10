# BEYU OS 1.0 — X10THINK Unified Accounting & Tax Integrity (BIEG-FMT)

**Branch** `arena/d75c87ed-beyu-os-1-0` · **PR** #145 (open, unmerged, MERGEABLE) ·
**Head** `12a2031a` (base `7febb5ac`) · **Report date** 2026-12-09

## FINAL REPORT

Evidence labels used in every item — these are distinct claims and are never
interchangeable:

| Label | Meaning |
|---|---|
| **IMPLEMENTED** | Code/schema exists in the PR. |
| **LOCALLY TESTED** | Automated tests executed on the local scratch PostgreSQL and passed. |
| **CI VERIFIED** | The PostgreSQL-backed CI gate on GitHub Actions ran and passed on this head. |
| **SANDBOX TESTED** | Driven end-to-end against the real running application server. |
| **PRODUCTION APPROVED** | A qualified human has approved a production change. **Nothing in this report carries this label.** No production deployment, migration, filing or payment was performed or attempted. |

---

### 1. Scope, discovery and implementation map (mandate §1–§3)

A deep discovery of the existing codebase preceded any implementation: the
Finance OS ledger (`ledgerAccounts`/`journalEntries`/`journalLines`), the
existing tax return draft register (migration 0081), the Tax Knowledge Engine
sources (0080/0091), the automation/`register_mappings` layer, the
`automationDeliveries` at-most-once delivery ledger, the permission registry
(`src/lib/constants.ts`) and the RLS/role fabric were all mapped first. No
competing accounting application was created: everything extends Finance OS.
The 131-worksheet workbook conversion provided by the user was used as the
authorized baseline **sample** for the register crosswalk, with provenance
recorded honestly (`workbook/X10THINK_MASTER_131_SHEET_MANIFEST.md` —
conversion sample, not the verified xlsx binary; the 13-sheet workbook is
preserved separately). The register crosswalk stands at 41 MAPPED /
34 PENDING_BASELINE_WORKBOOK, captured in migration 0102 so CI's fresh
database matches local state.
**Status: IMPLEMENTED, LOCALLY TESTED** (crosswalk state verified through the
migration gates).

### 2. Architecture and constitutional principle

"Capture once. Classify once. Generate balanced double-entry records
automatically. Synchronize all authorized registers. Reconcile continuously.
Preserve a complete audit trail." Single-entry **source capture** is modeled
as business events; bookkeeping stays double-entry (journal proposals only —
posting remains behind the locked `CAP_POSTING` gate). Business event,
journal, tax event, assessment, return and tax payment are SEPARATE
identities, traceably related. A register update never creates a taxable
event. The architecture adds one capture point and one tax-integrity layer to
the existing Finance OS — no parallel ledger.
**Status: IMPLEMENTED** (structure embodied by migrations 0102/0103 + the
event/tax engines); **LOCALLY TESTED** (identity and idempotency invariants).

### 3. Business-event capture engine (mandate §4)

`src/lib/finance/event-engine.ts` + `business_events` / `event_status_history`
(migration 0102, immutable-identity triggers `beyu_guard_event_row_mutation` +
`beyu_event_status_history_immutable`, RLS + least-privilege grants):

- Stable event ID; idempotent over (tenant | sourceSystem | sourceRecordId |
  eventType | eventDate) — a replay returns the ORIGINAL event, never a second
  one; concurrency-safe via the DB unique index.
- Legal entity must belong to the capturing tenant (BOUNDARY_REFUSED
  otherwise — cross-tenant attribution is a boundary, not a convention).
- Amounts as exact NUMERIC text through the exact-money domain (ISO 4217
  scale enforced; overflow refused; no floats).
- Status transitions journaled to the append-only `event_status_history`;
  corrections are SUPERSEDING events carrying `supersedesEventId` at INSERT —
  identity, amounts, evidence/approval/delegation refs are frozen by trigger
  (UPDATE refused; DELETE refused; version cannot decrease).
- Register synchronization is at-most-once through `automationDeliveries`
  and NEVER creates a tax event by itself.

**Status: IMPLEMENTED, LOCALLY TESTED** (tax-integrity suite: capture-once,
replay, supersede, immutability refusals), **SANDBOX TESTED**
(finance-events-http: capture idempotency over the real server),
**CI VERIFIED** (step 28 full regression).

### 4. Double-entry engine posture (mandate §5)

Journal generation remains the existing Finance OS proposal pipeline
(classified events → approved rules → draft/simulate/validate/review only).
Nothing in this mandate posts to the GL; `CAP_POSTING` stays locked and no
test or API path can unlock it (constitutional-invariants suite). Exact
decimal arithmetic rules from the earlier exact-money work (`7a9444e` and
follow-ups) govern every amount; REQUIRES_AUTHORITY is returned where policy
or evidence is unavailable.
**Status: IMPLEMENTED (extends existing engine — no new poster), LOCALLY
TESTED, CI VERIFIED** (balance/rounding suites inside the gate).

### 5. Unified tax integrity — obligation identity (mandate §6)

`src/lib/finance/tax-engine.ts` + `tax_events` (0102/0103): a ~20-field
jurisdiction-aware obligation record (taxpayer entity, jurisdiction +
subnational, registration ref, tax type, taxable-event classification, tax
point, reporting period, exact base/amount, currency, rate rule id+version OR
explicit authority ref (0103 persists the citation and freezes it),
withholding/certificate/assessment/return/payment refs, filing/payment/
reconciliation statuses, idempotency key over the LEGAL identity
(tenant|entity|jurisdiction|subnational|taxType|businessEvent|taxPoint) —
so no processing step can create a duplicate obligation, while genuinely
distinct obligations remain distinct. Filing/settlement statuses require the
evidence they name (`SUBMITTED` needs `finance:tax.submit`; acceptance /
`CONFIRMED_SETTLED` need `finance:tax.receipt` + evidenceRef; uncertain
payments resolve only via `statusInquiryRef` — never a blind retry). Without
a versioned rate rule or authority reference the engine answers
REQUIRES_AUTHORITY and creates nothing — rates and treatments are never
invented.
**Status: IMPLEMENTED, LOCALLY TESTED, SANDBOX TESTED** (transport: 422
REQUIRES_AUTHORITY with no obligation row; obligation replay returns the same
id), **CI VERIFIED**.

### 6. Duplicate taxation prevention (mandate §7)

`detectDuplicateTaxCandidates` produces EXPLAINABLE candidates
(`duplicate_tax_reviews`: matchBasis, ruleBasis, confidence) and is strictly
non-destructive: HIGH = identity overlap at the same tax point; MEDIUM =
amount/period similarity which is a SIGNAL ONLY and never a suppression
basis. Nothing is deleted, merged or suppressed — suspects enter an exception
queue for authorized human resolution (`resolveDuplicateReview` records who
and why; both obligations survive every decision). Idempotent on OPEN pairs.
The DB itself enforces at-most-once obligation identity (UNIQUE
idempotencyKey) and refuses DELETE on events and history.
**Status: IMPLEMENTED, LOCALLY TESTED** (17/17 matrix incl. non-destructive
detection and resolution evidence), **SANDBOX TESTED** (duplicates API
capability gate: a capture-capable CFO is refused resolution),
**CI VERIFIED**.

### 7. Credits, withholding and reliefs (mandate §8)

`tax_credit_claims`: one claim per (tenant | taxpayer | kind | originating
obligation | period) — enforced by UNIQUE constraint and a no-delete trigger.
Without eligibility evidence the claim is preserved as a DRAFT review object
and the call answers REQUIRES_AUTHORITY — recovery is never assumed; gross vs
withholding vs net vs expense vs recoverable remain distinct fields. A repeat
claim returns the first claim's identity (at-most-once), never a merged or
doubled record.
**Status: IMPLEMENTED, LOCALLY TESTED** (double-claim refusal at engine AND
DB level), **SANDBOX TESTED** (transport: 422 + replay + row-count == 1),
**CI VERIFIED**.

### 8. Entity, intercompany and jurisdiction separation (mandate §9–§11)

Independent per-entity books are preserved: cross-entity tax attribution is
refused by the engine (BOUNDARY_REFUSED); capture refuses foreign entities;
consolidation eliminations (existing consolidation-scope work, migration
0090) never erase entity-level statutory obligations. Trust is modeled as its
own books/tax records (Trust finance migrations 0098+, never an operating
company); BEYU Foundation stays a separate nonprofit sister; the Family
Office is a shared coordination capability, never an owner — its dashboard
lives under `/os/family/office` and the domain guard
(family-office-capability-domain, 93 tests green) keeps it out of the Sector
OS catalogue and launcher. Mainland Tanzania and Zanzibar are distinct
jurisdictions end to end (jurisdictionCode + subnationalJurisdiction in both
event and obligation identity; UI labels say so explicitly).
**Status: IMPLEMENTED, LOCALLY TESTED, CI VERIFIED.** Intercompany counterparty
matching and TP-evidence flags exist at schema level; a full intercompany
matching UI is listed under gaps.

### 9. Registers, payments and advisory boundaries (mandate §12–§14)

Register synchronization flows through the governed automation layer
(at-most-once delivery ledger; failures visible and recoverable; events are
never silently dropped). Banking/tax-payment honesty rules are enforced at
the status model: manual vs sandbox vs certified vs production integration
states are distinct (CRDB/NMB adapters report their own verification status
and nothing claims production connectivity), bank auth ≠ internal approval,
and an uncertain payment requires a status inquiry before any retry. NOELIA
and its HIVE runtime remain advisory-only: no code path added here lets any
AI approve treatment, authorize returns, post journals, file, release
payments or change delegations (authorization suites pin these denials).
**Status: IMPLEMENTED (constraints enforced), LOCALLY TESTED, CI VERIFIED.**

### 10. Security (mandate §15)

All new surfaces are capability-guarded (`guarded()` — server-side permission
validation, tenant binding from the principal, rate limits, audit records),
RLS on every new table, least-privilege runtime grants reconciled from the
finite allowlist (`scripts/runtime-privilege-allowlist.ts` → 5 tables incl.
`event_status_history`; privilege audit `ok: true`), SoD preserved
(self-approval refusal in the FO lifecycle; no new authority class invented —
tax acts map onto the existing `finance:tax.assess/.review/.submit/.receipt`
capabilities). Immutable audit: identity-guard triggers + append-only status
history + the existing `audit_log`. The credential-history scanner now fails
closed on shallow checkouts and its exact (commit, path, line-hash) exception
triples cover this PR's own synthetic-merge fixtures (9/9).
**Status: IMPLEMENTED, LOCALLY TESTED, CI VERIFIED** (security gate job green).

### 11. UI — Finance OS panels and Family Office dashboard (mandate §16)

Extended Finance OS (same guard/tenant/brand patterns; exact-decimal text
amounts — never floats):

- `/os/finance/events` — business-event register + capture panel +
  append-only status history.
- `/os/tax/events` — obligation register (jurisdiction incl. TZ Mainland vs
  Zanzibar, rule/authority column, filing/payment/reconciliation badges,
  evidence column) + draft form + evidence-backed status form (client refuses
  evidence-less settlement and blind payment retries).
- `/os/tax/credits` — credits/withholding/reliefs register + claim form.
- `/os/tax/duplicates` — duplicate-exception queue + detect/resolve actions.
- `/os/family/office` — FO coordination dashboard: task register + governed
  lifecycle transitions + delegations with revocation paths; expense tasks
  require a named legal payer (PAYER_REQUIRED surfaced; the Trust is never
  auto-charged).

All states are honest: loading/disabled, empty, validation errors, refusal
codes (REQUIRES_AUTHORITY, PAYER_REQUIRED, EVIDENCE_REQUIRED) and success/
replay are surfaced; nothing claims filed or settled without evidence.
**Status: IMPLEMENTED, LOCALLY TESTED** (build + domain-guard suites),
**SANDBOX TESTED** (APIs driven end-to-end against the running server; pages
render behind session guard), **CI VERIFIED** (browser suite in the gate).

### 12. Tests, migrations, CI evidence and acceptance criteria (§17–§20)

Test evidence (all executed — never inferred):

- `tests/finance/tax-integrity.test.ts` — **17/17** (§17 core matrix:
  one event → many registers without duplicate tax events; distinct
  obligations preserved; credit double-claim prevention; explainable
  non-destructive duplicates; status authority + frozen-identity
  immutability; cross-entity refusal; exact minor-unit arithmetic incl.
  non-2dp currencies).
- `tests/finance/finance-events-http.test.ts` — **7/7 SANDBOX** (RBAC
  denial, capture-once, REQUIRES_AUTHORITY, obligation replay, credit
  at-most-once with DB row-count proof, review-capability gate).
- Consolidated local full suite in 4 chunks: **6 770 tests passed** /
  99 skipped / 31 todo (one chunk-4 failure — the FO-surface domain guard —
  found, root-caused, fixed (`12a2031a`) and re-verified green).
- Migrations 0000→0103 on scratch PostgreSQL: **integrity PASSED +
  schema-drift PASSED**; deterministic re-run applies nothing;
  ledger-reconciled; DR drill green; runtime-privilege audit `ok: true`.

**CI VERIFIED on head `12a2031a`** (PR #145, pull_request merge-ref checkout):

- `BEYU OS CI — PostgreSQL-backed security gate` run **48423826709 =
  SUCCESS** — including step 28 **Full root regression (PostgreSQL-backed +
  HTTP/E2E)**, production builds (incl. no-runtime-secrets parity), seed,
  migrations 0000-0103 + determinism + drift + DR drill, Chromium browser
  suite, and the no-silent-skip assertion. Root causes of the two earlier
  step-28 failures (depth-1 history scan misattribution; audit-ledger
  inventory attribution) were fixed at the root in `673298d3`.
- `BEYU OS — database release` run 48423826755 = SUCCESS.
- `BEYU SEO policy validation` run 48423826687 = SUCCESS.
- Committed secret scan = SUCCESS (scanner hardened, never weakened).

Acceptance criteria (§20): one authoritative capture ✓ (idempotent
`business_events`); balanced proposals only, no unauthorized posting ✓
(CAP_POSTING locked); idempotent sync ✓ (`automationDeliveries`); no duplicate
taxable events ✓ (legal-identity UNIQUE); distinct obligations preserved ✓;
credits un-double-claimable ✓ (UNIQUE + no-delete); entity independence ✓;
consolidation never erases statutory obligations ✓; TZ Mainland/Zanzibar
distinguishable ✓; exact arithmetic ✓ (exact-money domain); complete audit
lineage ✓ (supersede refs + append-only history + frozen identity); filing/
settlement claims require evidence ✓; unauthorized posting/filing/payments
blocked ✓ (capability gates + engine refusals); CAP_POSTING locked ✓.

**Gaps and next steps (honest):** (a) the original 131-sheet xlsx binary is
still absent — formula-level import needs it; (b) intercompany counterparty
matching and TP-evidence flows have schema + engine boundaries but no
dedicated matching UI; (c) Tax Knowledge Engine rule rows are wired by id +
version, but the versioned rule-authoring UI/effective-date editor is
outstanding; (d) duplicate-resolution and tax-review capabilities are
provisioned to TAX_* roles which have no seeded human identity yet; (e) no
production approval has been sought or granted — everything here is PR-level
work awaiting human review and a governed release.

**Status of this item: IMPLEMENTED, LOCALLY TESTED, CI VERIFIED. Production
approval: NOT REQUESTED, NOT GRANTED.**
