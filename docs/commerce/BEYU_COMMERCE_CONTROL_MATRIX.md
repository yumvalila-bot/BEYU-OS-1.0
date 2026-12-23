# BEYU OS Enterprise Commerce — Control Matrix

**Programme Phase:** Phase 1 — Architecture & Gap Closure

| Control ID | Domain | Control Description | Enforcement Layer | Failure Mode / Result |
|---|---|---|---|---|
| CTL-COM-01 | Constitution | Four Sector OSs only; no `TELECOM_OS`/`COMMERCE_OS` | `src/lib/operating-system-catalog.ts` + `tests/architecture/constitutional-invariants.test.ts` | Build/test failure |
| CTL-COM-02 | Finance | `CAP_POSTING` remains locked; `commerce_financial_evidence.journals_posted = false` | DB CHECK + `requireCapability("CAP_POSTING")` | Throw `CAPABILITY_LOCKED` / SQL CHECK violation |
| CTL-COM-03 | Finance | No competing wallet or customer deposit ledger in float management | DB CHECK `is_legally_held_customer_funds = false` | SQL CHECK violation |
| CTL-COM-04 | Tenant Isolation | Missing tenant context fails closed; all 21 tables FORCE RLS | `withTenantDatabaseContext` + `beyu_tenant_ids()` | Throw error / zero rows / SQL RLS violation |
| CTL-COM-05 | AuthZ | Server-side RBAC + ABAC + classification ceiling on every API/page | `guarded()` + `requireAccess()` + `can()` | HTTP 401/403 |
| CTL-COM-06 | Agent Privacy | Agents only read/act on own records (or authorized subordinate subtree) | Server-side SQL predicate in `distribution/agents.ts` & API | HTTP 403 / empty filtered set |
| CTL-COM-07 | Pricing Integrity | Markup vs margin arithmetic enforced at code and DB level; discount ceiling & min margin | `pricing/costing.ts` + DB CHECK on `commerce_products` | Rejected write (422 / SQL CHECK) |
| CTL-COM-08 | SoD (Maker-Checker) | Proposer/creator/requester cannot approve supplier verification, product, commission plan, commission payout, or settlement | DB CHECK (`approved_by <> created_by/proposed_by/requested_by`) + service check | HTTP 409 / SQL CHECK violation |
| CTL-COM-09 | Order Lifecycle | Explicit default-deny transitions; payment verified ≠ fulfilled | `src/lib/commerce/orders.ts` state tables + `commerce_order_events` | Throw `CommerceTransitionError` (409) |
| CTL-COM-10 | Idempotency | Duplicate orders, fulfilments, commissions prevented under concurrency | API `withIdempotency` + UNIQUE `(tenant_id, idempotency_key)` | Replay or 409 conflict |
| CTL-COM-11 | Payment Evidence | Screenshots/unverified claims rejected; requires verified provider state | `verifyOrderPayment()` checks `payment_transactions` verification/trust status | HTTP 409 `PAYMENT_NOT_VERIFIED` |
| CTL-COM-12 | Telecom Gate | Real fulfilment disabled unless verified agreement + license + creds + non-mock | DB CHECK on `telecom_providers` + `fulfilment.ts` gate | Refused (`PROVIDER_NOT_AUTHORIZED`) |
| CTL-COM-13 | Ambiguous Timeout | Unknown provider outcome quarantined to `MANUAL_REVIEW`; auto-retry blocked | `telecom_fulfilment_requests.status = 'TIMEOUT_AMBIGUOUS'` guard | Refused (`AMBIGUOUS_OUTCOME_LOCKED`) |
| CTL-COM-14 | Operator Policy | Unverified consumer rules labeled `UNVERIFIED_EXAMPLE`; no SIM rotation/evasion | `telecom_operator_policies` + `policy-engine.ts` | Policy violation blocks submission |
| CTL-COM-15 | Hierarchy Integrity | No self-parent or circular agent hierarchy | DB CHECK + transactional ancestor walk | HTTP 409 `CIRCULAR_HIERARCHY` |
| CTL-COM-16 | Commission Eligibility | No commission accrual on failed/cancelled/refunded orders; reversal on refund | `commissions.ts` order-state gate | Zero accrual / explicit `REVERSAL` entry |
| CTL-COM-17 | Webhook Security | HMAC-SHA256 signature verification + timestamp skew window; fail-closed without secret | `whatsapp/webhook/route.ts` reusing `verifyHmac` | HTTP 401/503 |
| CTL-COM-18 | PDPA Minimization | Recipient MSISDNs masked + hashed; promotional consent required | `commerce/money.ts` (`maskMsisdn`, `hashMsisdn`) + consent check | Masked output; promo blocked |
| CTL-COM-19 | AI Governance | NOELIA tools read-only (`sideEffects: "NONE"`), advisory, evidence-classified | `src/lib/noelia/commerce-tools.ts` + `NoeliaToolRegistry` | Cannot write/approve/post/activate |
| CTL-COM-20 | Audit Atomicity | Domain writes + audit log + enterprise event in single DB transaction | `recordAuditTx()` + `publishEventTx()` | Rollback if audit fails |
