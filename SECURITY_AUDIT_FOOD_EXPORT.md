# Security Audit — Agriculture OS Food Export Capability (0039)

Date: 2026-12-08
Branch: arena/a3ae89ba-beyu-os-1-0
Scope: Food Export extension inside existing Agriculture OS

## 1. Source-of-Truth Hierarchy Compliance
- Repo state > schema/migrations > code/tests > security/authz > BEYU constitutional > Agriculture conventions > prompt > history — respected.
- Zero destructive change: existing tables, policies, APIs, and UI are preserved. Migration 0105 only forces RLS on the ten original Agriculture foundation tables; it does not change table shapes or policies.
- Working-tree protection: no git reset --hard, clean -fd, checkout -- ., restore .

## 2. Zero-Repetition / Reuse Verification
- Checked existence before creation:
  - buyers → agriculture_buyers (reused)
  - products → agriculture_products (reused)
  - inventory_lots → agriculture_inventory_lots (reused)
  - trace_batches → agriculture_trace_batches (reused)
  - warehouses, shipments, documents, inspections, certificates (reused)
  - offline → agriculture_sync_envelopes (reused)
- No duplicate OS, no second stock balance, no duplicate buyer/product/country models.
- New tables minimum delta:
  - agriculture_export_orders
  - agriculture_export_lot_allocations
  - agriculture_export_compliance_requirements
  - agriculture_export_compliance_checks
  - agriculture_export_shipments
  - agriculture_export_document_links
  - agriculture_export_holds

## 3. Schema Safety
- Searched semantic equivalents before creating export_orders etc. — confirmed no equivalent.
- Migration 0039:
  - Export tables have tenant_id FKs, RLS ENABLE + FORCE, and canonical tenant USING/WITH CHECK policies
  - Runtime grants, scoped references, allocation/hold checks, and duplicate-allocation indexes are preserved
- Migration 0105:
  - Forces RLS on the ten original Agriculture foundation tables
  - Verifies RLS is both enabled and forced and that each table retains a canonical tenant policy
  - Changes no table shape, policy definition, or grant
- No Finance tables touched, no HCM tables touched.

## 4. Finance Boundary — CAP_POSTING LOCKED
- export.ts and index.ts emit journalsPosted: false, financeBoundary: FINANCE_OS_ONLY
- No insertion into journalEntries, capitalRequests, ledger, treasury
- Events: EXPORT_ORDER_CREATED, EXPORT_LOT_ALLOCATED, EXPORT_SHIPMENT_PREPARED, EXPORT_SHIPMENT_DISPATCHED, EXPORT_COMPLIANCE_HOLD/CLEARED — all with journalsPosted false
- API routes: no finance posting, only audit with agriculture:data.manage
- UI metrics: FINANCE_OS_ONLY, CAP_POSTING LOCKED
- Noelia read-services: headline notes harvests HARVEST_RECORDED and export EXPORT_* events never post journals
- TypeScript: tsc --noEmit passes

## 5. RBAC/ABAC/RLS Enforcement
- All export API routes use guarded() with permission agriculture:data.read or manage
- Tenant isolation via eq(tenantId) and RLS policy beyu_tenant_ids()
- Actor tenant check: assertActorTenant
- Legal entity and country validation for export orders (buyer/product/country existence)
- Buyer, product, country FKs validated
- No self-auth: actor from agriActor(ctx) which uses principal from guarded context

## 6. Noelia/HIVE Governed
- 6 tools registered in agriculture-export-tools.ts:
  - agriculture.export.orders.summary
  - agriculture.export.traceability.query
  - agriculture.export.compliance.readiness
  - agriculture.export.documents.missing
  - agriculture.export.shipment.exceptions
  - agriculture.export.analytics
- All tools:
  - permission agriculture:data.read
  - classification CONFIDENTIAL
  - risk LOW
  - sideEffects NONE, idempotent true, timeout 8-10s
  - auditRequirements event NOELIA_TOOL_INVOKED objectType AI_DECISION
  - Require canonical DB context via hasDatabaseTransactionContext()
  - No write, no approval, no hold release, no shipment authorization, no finance posting
  - Findings use NoeliaEpistemicStatus OBSERVED/REQUIRES_HUMAN_REVIEW/UNAVAILABLE
- Hold release block:
  - releaseHold() checks actor.userId prefix NOELIA/HIVE/noelia/hive and throws SCOPE
  - API route export-holds POST release uses same function
  - Noelia tools never call releaseHold
- Read-services agriculture() uses agricultureDashboardWithExport, headline includes export count, findings add Export holds with REQUIRES_HUMAN_REVIEW if active

## 7. Country-Aware, No Hardcoded Tanzania
- destinationCountryCode is FK to countries(code), configurable per order
- applicableRequirementsForOrder filters by countryCode, productId, buyerId — all nullable configurable
- No hardcoded "TZ" in export.ts core logic (verified via grep)
- UI shows destinationCountryCode as provided, not hardcoded
- Noelia analytics groups by destination country dynamically

## 8. Government Integrations — DISABLED/SANDBOX/MOCK
- No fetch to government APIs, no customs/phytosanitary live calls
- Code comments: government submission requires human authority, Noelia cannot certify or submit
- Compliance checks are internal derived, verification requires human actor

## 9. TLS Verification — No Bypass
- No rejectUnauthorized: false in export code
- No custom https Agent disabling verification
- All DB connections use standard pool

## 10. Secrets — No Secrets in Source
- No password, secret, api_key in export.ts or API routes
- No env secrets read

## 11. Offline Reconciliation
- Reuses agriculture_sync_envelopes table (existing offline queue)
- The registered operation is `RECORD_HARVEST` only; unsupported export operations are rejected rather than stored as accepted work
- `acceptSyncEnvelope` commits the envelope claim, harvest, yield row, audit entry, and `HARVEST_RECORDED` event atomically
- Idempotent replay binds tenant/envelope ID, operation, device, actor, occurrence timestamp, and canonical payload; conflicting reuse returns `SYNC_CONFLICT`
- Envelopes older than seven days are stored as `REJECTED_STALE` with an audit failure and rejected before harvest application; timestamps more than five minutes in the future are rejected; stale replay remains rejected
- `processOfflineExportOperation` is a compatibility entry point that delegates to the harvest-only sync handler; it does not independently enqueue or accept export mutations
- Sync API POST `/api/v1/agriculture/sync` accepts only the audited harvest handler

## 12. Event & Audit Contracts
- Authenticated API mutations use `withAuditTransaction` and `auditBase` so the domain write and audit append commit or roll back together:
  - tenantId, actorUserId, actorType HUMAN, action, objectType AGRICULTURE_*, outcome, authority agriculture:data.manage, traceId, ip, userAgent
- Export lifecycle events use the shared event publisher with tenant, subject, actor, classification, trace, and authority context; they do not post journals
- Harvest sync commits the envelope claim, harvest, yield row, audit entry, and `HARVEST_RECORDED` event in one transaction
- Actorless service entry points remain for trusted internal/legacy use and do not emit actor audit or domain events; guarded mutation routes always supply an authenticated actor
- No Finance posting or hidden Finance side effects

## 13. State Machine — Fail-Closed
- EXPORT_ORDER_STATUSES 14 states defined
- ALLOWED_TRANSITIONS map explicit, no wildcard
- `transitionExportOrder`:
  - Validates the target status and explicit current-to-target transition
  - `LOT_ALLOCATED` requires exact allocated quantity to cover the order
  - Quality/compliance review and shipment readiness apply hold and compliance-readiness gates
  - Active holds are resolved across the order and its linked export/base shipments and block normal progression
  - Uses `AgriDomainError` with `INVALID_STATE`, `NOT_FOUND`, or `SCOPE`, mapped by the API
- `transitionExportShipment`:
  - Validates the shipment transition, locks the shipment/order/base-shipment rows, and uses conditional updates
  - Active holds block progression; terminal export orders cannot advance linked shipments (only shipment cancellation remains available)
  - Linked order state is advanced atomically with shipment state when the matching lifecycle step is reached
- Over-allocation prevention:
  - Uses exact NUMERIC(16,4) integer units, never JavaScript floating-point arithmetic
  - Locks the export order and source inventory lot/trace batch before checking current allocations
  - Checks source availability, blocked trace-batch states, duplicate allocations, and order total within one transaction
  - Allocation release is allowed only in early order states and is audited transactionally
- Hold creation:
  - holdType validated against HOLD_TYPES
  - reason must be >=5 chars explicit
  - At least one export-order/shipment parent is required; every supplied parent is tenant-scoped and cross-checked for linkage
  - Auto transitions a linked order to ON_HOLD if it is not terminal
  - Holds attached to linked orders, export shipments, or base shipments block the related order/shipment lifecycle
- Hold release:
  - Blocked for Noelia/HIVE principals
  - Only ACTIVE holds can be released
  - Records releasedBy, releasedAt
  - Does NOT auto-transition from ON_HOLD — requires explicit transition (governed)

## 14. UI Preservation
- src/app/os/agriculture/page.tsx extended additively:
  - Imports exportOrders, exportHolds, exportShipments
  - Calls exportDashboard with catch fallback (zero regression if migration not applied)
  - Adds 2 metric grids: Export orders/draft/ready/holds and shipments/finance/traceability/documents
  - Adds 3 panels: Export orders lifecycle, Export holds governed, Export shipments reuse logistics
  - Existing farms/cycles/harvests/herds/work/hazards/cases unchanged
  - Uses requireAccess agriculture:data.read, withTenantDatabaseContext

## 15. Test Coverage
- `tests/agriculture/export.test.ts` — 19 architecture/boundary checks
- `tests/agriculture/export-hardening.test.ts` — 14 DB-backed checks for compliance read purity, tenant/parent scope, lifecycle, holds, quantity locks, and rollback
- Agriculture suite plus migration-integrity validation: 125 tests passed, including all 15 HTTP tests; TypeScript typecheck passed
- Coverage also includes harvest/livestock/sync validation, stale-envelope rejection, replay conflicts, and Agriculture foundation RLS

## 16. Continuous Reconciliation
- exportDashboard counts total/draft/ready/holds/shipments — operational truth
- complianceReadiness derived from applicable requirements and checks — recalculated on transition to READY_FOR_SHIPMENT
- Traceability lineage derived from existing trace_links, harvests, farms — no second graph
- Document links count vs applicable requirements — missing detection

## 17. Deployment
- Migration 0039 adds the export capability; migration 0105 is an idempotent RLS hardening migration for existing Agriculture foundation tables
- Runtime grants and tenant-policy verification remain in place; the 0105 DO block fails if ENABLE/FORCE RLS or a canonical tenant policy is missing
- No new environment variables or external services are required

## 18. Residual Risks & Mitigations
- Inventory allocation concurrency is serialized on the export order and source lot/batch rows; retain the concurrent-allocation regression tests as this path evolves
- Offline operations older than seven days and timestamps more than five minutes in the future are rejected; stale envelopes are retained as `REJECTED_STALE` and require human resubmission/reconciliation
- Risk: Noelia tools could be used to infer sensitive buyer data
  - Mitigation: tools require agriculture:data.read, CONFIDENTIAL classification, RLS tenant isolation, clearance check via visibleClassifications
- Risk: Export holds auto-transition to ON_HOLD but release does not auto-transition back
  - Mitigation: intentional governed behavior — requires explicit human transition after hold clearance

## Conclusion
Food Export capability extends Agriculture OS safely, preserves all existing functionality, schema, security, compliance, offline, event, UI, API, deployment contracts. Lifecycle Producer→Farm/Production→Harvest→Lot→Aggregation→Quality→Processing→Packaging→Export Order→Compliance→Shipment→Destination→Buyer implemented via reuse of existing order/commercial, lot/inventory, traceability, quality, compliance, document, shipment, buyer, offline, events, RLS, RBAC/ABAC. Finance boundary CAP_POSTING LOCKED, Noelia/HIVE governed, country-aware, no hardcoded Tanzania, no live government integrations, no TLS bypass, no secrets, zero-destructive-change, zero-regression, fail-closed, continuous reconciliation.

