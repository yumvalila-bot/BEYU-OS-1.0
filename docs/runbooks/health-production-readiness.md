# HEALTH_OS Production Readiness Runbooks

Status: **OPERATOR-CONTROLLED — no production change is authorized by this file.**
These are the six human-approved runbooks for the BEYU/HEALTH production-readiness
controls. Each state-changing step requires a change/approval reference, a named
approver, a maintenance window and the owning operator role. Nothing here runs in
CI, and nothing here is evidence that a production resource exists.

## Shared safety contract

* Repository scope: `yumvalila-bot/BEYU-OS-1.0`. Canonical BEYU Health surface:
  `https://health.beyu.co.tz/` and `https://health.beyu.co.tz/os/health` (legacy
  alias `/health/os`). There is **no** `/os/health/auth/*` endpoint family.
* The separately operated Health NestJS API/IdP origin is a deployment fact. It
  is supplied as `HEALTH_API_URL` from the approved deployment inventory. The
  repository does **not** assert a production hostname for it. Never substitute
  `health.beyu.co.tz` (the BEYU surface) for the Health API origin.
* `BEYU_HEALTH_DATABASE_URL` is the server-only Health **read** DSN. `HEALTH_API_URL`
  is the Health **call** origin. Validate them independently. Neither value is a
  browser setting, and neither may be inferred from the other.
* Keep DSNs, passwords, MFA material and private keys in the approved secret
  manager. Export them only into a protected operator shell; never paste them
  into Git, tickets, command lines, shell history, logs, screenshots or client
  bundles. Every command below references an environment variable and prints no
  secret.
* Production/staging DSNs use the repository's verify-full TLS policy
  (`src/db/tls.ts`), including hostname verification and pinned Supabase trust
  anchors. Never use `NODE_TLS_REJECT_UNAUTHORIZED=0`, `sslmode=disable`,
  `sslmode=no-verify`, or an unapproved CA.
* Migrate only a disposable test database during engineering verification, via
  the repository migration runner (`npm run db:migrate` at the root and the
  Health `migration-runner.ts` for the Health source). Never use
  `drizzle-kit push` against a shared, staging or production database. Never run
  migrations as the runtime role.
* Role separation: migration owner ≠ runtime role ≠ federation reader. The
  reader is `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS
  INHERIT CONNECTION LIMIT 5`, owns nothing, has no direct grants and can read
  only the column-minimized federation relations/columns from migrations
  `032` + `049`.
* Identity: preserve existing authentication, MFA, sessions, RBAC/ABAC, tenant
  isolation, RLS and audit. Activation uses the existing
  `beyu_identity.beyu_identity_links` contract and canonical BEYU `USR_…`
  GlobalUserID. It never creates a canonical user, Health user, membership,
  credential, session, role or permission.
* Registration: only `ops:prepare-namespace-base` may write the canonical
  `HEALTH_OS` registry row and `TDM_HEALTH_OS_BASE`. Never insert arbitrary
  registry/domain rows; never use the retired `health.beyuos.co.tz` namespace.
* Classification: `PASS` requires the stated command/evidence. Code or a runbook
  alone is `PARTIAL`; missing external state is `NOT VERIFIED`; a failed
  assertion is `FAIL`.

## Automated regression coverage (engineer-run, not an operator step)

The controls in this runbook are pinned by
`tests/federation/health-production-readiness.test.ts` (root vitest suite):

* **Code contracts, no database:** argument/approval/acknowledgement parsing for
  identity activation, the least-privilege verdict for every role attribute,
  migration `048`/`049` source invariants, and the independent validation of
  both Health URL planes (including the TLS-escape-hatch refusal).
* **Database contracts:** the same suite re-reads the provisioned reader role
  and proves the reader DSN cannot select `password_hash`/`mfa_enrolled`. Those
  cases run only when BOTH disposable-database variables are supplied:

  ```sh
  export BEYU_HEALTH_READINESS_TEST_ADMIN_URL="$DISPOSABLE_HEALTH_ADMIN_DSN"
  export BEYU_HEALTH_READINESS_TEST_DATABASE_URL="$DISPOSABLE_READER_DSN"
  npx vitest run tests/federation/health-production-readiness.test.ts
  ```

  There is intentionally no fallback to `DATABASE_URL` or
  `BEYU_HEALTH_DATABASE_URL`: a test must never inherit a deployment DSN.

Passing this suite proves the CODE fails closed. It is **not** provisioning
evidence — that requires the operator-run steps below.

## RB-01 — Production federation database role and reader secret

Purpose: provision the login used by `BEYU_HEALTH_DATABASE_URL` and prove its
least-privilege boundary by independent read-back.

Prerequisites: Health migrations `001`–`049` have been proven in a disposable
PostgreSQL 16 database. In production, `048_health_federation_production_reader`
and `049_federation_read_column_minimization` are applied by the Health migration
owner through the governed Health migration runner. The root `HEALTH_OS`
namespace/registry step (RB-03) is separately approved.
Authorization: HEALTH DBA + BEYU platform administrator, with a change ticket.
Responsible role: Health migration owner for apply; independent security
reviewer for read-back. Required migration-owner env:
`BEYU_HEALTH_ADMIN_DATABASE_URL` (never the runtime or reader DSN).

1. **Read-only preflight / plan.** From the repository root:

   ```sh
   export BEYU_HEALTH_ADMIN_DATABASE_URL="$HEALTH_MIGRATION_OWNER_DSN"
   npm run db:plan-health-federation-reader
   ```

   Expected: `dryRun: true`; `migrationApplied: true`; `roleState` shows the
   constrained role; `intended` is the finite allowlist above. If
   `migrationApplied` is false, stop and apply 048/049 through the governed
   runner. A plan that says `REMOVE_DIRECT_GRANTS_AND_OWNERSHIP (manual review
   required)` stops for human reconciliation; the tooling must not silently
   strip an unknown grant.

2. **Apply migrations through the existing Health runner.** From
   `sectors/health/backend`, using only the migration-owner DSN:

   ```sh
   npm run migration:identity:up
   ```

   Expected: the runner applies the pending 048/049 source files and records
   their checksums. Do not run raw DDL and do not use a production runtime DSN.
   This repository's engineering verification must only run this against a
   disposable database.

3. **Provision the generated secret (owner-run, idempotent attributes).** Export
   a generated, shell-special-character-free value from the approved secret
   manager as `BEYU_HEALTH_FEDERATION_READER_PASSWORD` (32–256 chars), then:

   ```sh
   export BEYU_HEALTH_ADMIN_DATABASE_URL="$HEALTH_MIGRATION_OWNER_DSN"
   export BEYU_HEALTH_FEDERATION_READER_PASSWORD="$FEDERATION_READER_PASSWORD"
   export BEYU_HEALTH_FEDERATION_READER_ACK=PROVISION_HEALTH_FEDERATION_READER
   npm run db:provision-health-federation-reader -- --probe-user-id USR_<canonical-id>
   ```

   Expected: `passwordSet: true`; the role remains non-owner/non-superuser/
   `NOBYPASSRLS`, `connectionLimit: 5`, member only of
   `beyu_health_federation_read`, no direct grants, no clinical-schema usage.
   Re-running with the same approved secret converges the same state; changing
   the secret is a separately approved rotation.

4. **Independent verification.** A different operator/session, with both the
   owner DSN (role read-back) and the exact reader DSN (effective-session
   read-back):

   ```sh
   export BEYU_HEALTH_ADMIN_DATABASE_URL="$HEALTH_MIGRATION_OWNER_DSN"
   export BEYU_HEALTH_DATABASE_URL="$FEDERATION_READER_DSN"
   npm run db:verify-health-federation-reader -- --probe-user-id USR_<canonical-id>
   ```

   Expected: `ok: true`; role `LOGIN`, `hasPassword`, no elevated attributes,
   `connectionLimit: 5`, membership exactly the read group, `ownedObjects: 0`,
   `directTableGrants: []`, `directRoutineGrants: []`,
   `clinicalSchemaUsage: false`; the reader connection reports
   `readProbe: AUTHORIZED_QUERY_SUCCEEDED` and
   `activeLinkProbe: ACTIVE_LINK_PRESENT` after RB-04. Before RB-04,
   `NO_ACTIVE_LINK` is expected for an unlinked test subject and is not a
   production PASS.

5. **Stop conditions.** The reader owns an object; has any direct or write
   privilege; can read `password_hash`, `mfa_enrolled` or clinical relations;
   is `SUPERUSER`/`BYPASSRLS`/owner; authenticates as the runtime role; or the
   DSN does not negotiate the repository-verified TLS policy.

Rollback: RB-06.A.

## RB-02 — Configure and validate `BEYU_HEALTH_DATABASE_URL` and `HEALTH_API_URL`

Purpose: configure the two independent Health planes without leaking either
into a client bundle.

Prerequisites: RB-01 complete for the reader; the Health backend's approved
deployment origin is recorded in the deployment inventory (if the backend is
not deployed, leave `HEALTH_API_URL` unset and classify runtime `NOT VERIFIED`).
Authorization: platform administrator + secret-manager custodian.
Responsible role: deployment engineer; security reviewer independently verifies.

1. **Read plane.** Store the RB-01 reader DSN as the server-side
   `BEYU_HEALTH_DATABASE_URL` secret in the deployment platform. Do not reuse
   the Health migration-owner DSN, the root runtime DSN, or the Health runtime
   DSN. The Health project/ref must not be the root database.

2. **Call plane.** Set `HEALTH_API_URL` to the exact HTTPS origin from the
   approved deployment inventory (no credentials, path, query or fragment).
   Do not invent an origin and do not point it at `health.beyu.co.tz`. If the
   inventory has no approved origin, leave it unset.

3. **Validate independently:**

   ```sh
   export BEYU_ADMIN_DATABASE_URL="$ROOT_MIGRATION_OWNER_DSN"
   export BEYU_HEALTH_DATABASE_URL="$FEDERATION_READER_DSN"
   export HEALTH_API_URL="${HEALTH_API_URL:?set from the approved deployment inventory}"
   export BEYU_HEALTH_FEDERATION_READER_ACK=PROVISION_HEALTH_FEDERATION_READER
   npm run db:verify-health-federation-reader -- --probe-user-id USR_<canonical-id>
   npm run verify:health-runtime -- --beyu https://health.beyu.co.tz \
     --include-identity --probe-user-id USR_<canonical-id>
   ```

   Expected: reader read-back `ok: true`; runtime output's `health.url_separation`
   is PASS with both planes independently valid; backend checks use the
   backend's existing `/health/live`, `/health/ready`, `/auth/me` and
   `/api/patients` contracts and a migration fingerprint computed from the
   committed Health migration source. An absent `HEALTH_API_URL` is
   `NOT_VERIFIED`/`NOT_CONFIGURED`, never PASS. `HEALTH_API_URL` must never be
   derived from the database DSN.

4. **Build/client-bundle gate.** With the same approved server-side values in
   the protected build shell:

   ```sh
   npm ci
   npm run build
   node scripts/check-health-client-secrets.mjs
   ```

   Expected: the build's `check-health-runtime-config` prints a coarse
   `healthDatabase`/`healthApi` status and fails on any invalid configured
   value; the post-build checker prints `HEALTH_CLIENT_SECRET_CHECK_OK`.

Rollback: restore the previous approved secret/configuration version in the
secret manager, redeploy, and repeat step 3. Never edit a live secret in place
without a recorded rollback version.

## RB-03 — Authoritative `HEALTH_OS` / `TDM_HEALTH_OS_BASE` registration

Purpose: register the canonical `HEALTH_OS` authority and the
`TDM_HEALTH_OS_BASE` namespace through the governed writer, then prove them with
a separate read-back.

Prerequisites: DNS/TLS/Vercel ownership for `health.beyu.co.tz` is approved and
implemented by the platform owner; the root constitutional foundation exists;
`BEYU_ADMIN_DATABASE_URL` is the root migration-owner DSN (never runtime).
Authorization: TDM/platform owner + change ticket + second-person verification.
Responsible role: namespace administrator; independent reviewer for read-back.

1. **Read-only preflight.** Before registration, a missing `HEALTH_OS` row may
   make the registry check FAIL; namespace-collision checks must still be
   understood. Any unexpected existing row stops the procedure:

   ```sh
   export BEYU_ADMIN_DATABASE_URL="$ROOT_MIGRATION_OWNER_DSN"
   npm run verify:health-namespace-base
   ```

2. **Read-only dry run.** This executes the full convergence logic in a
   transaction that is deliberately rolled back, including its audit event:

   ```sh
   export BEYU_ADMIN_DATABASE_URL="$ROOT_MIGRATION_OWNER_DSN"
   npm run ops:prepare-namespace-base -- --dry-run
   ```

   Expected `wouldCreate` values for `tz`, `healthTenant`, `healthOsRegistry`
   and `tdmHealthOsBase`. No other object may be created.

3. **Approve and apply.** The writer requires an explicit acknowledgement:

   ```sh
   export BEYU_ADMIN_DATABASE_URL="$ROOT_MIGRATION_OWNER_DSN"
   export BEYU_NAMESPACE_BOOTSTRAP_ACK=PREPARE_HEALTH_OS_NAMESPACE
   npm run ops:prepare-namespace-base
   ```

   Expected: `HEALTH_OS` registry row, `BEYU-TZ`, `BEYU-HEALTH`, and
   `TDM_HEALTH_OS_BASE` (`health.beyu.co.tz`, `OS_BASE`, `ACTIVE`,
   `DOCUMENTED` / `PLATFORM_DEPLOYMENT_CONFIG`) are created or already exact;
   one `bootstrap.namespace_base.prepared` audit event exists for the creating
   run. No user, credential, MFA material, role assignment, tenant binding or
   demo data is created. A second run is a no-op.

4. **Independent read-back.** A different operator/session runs:

   ```sh
   export BEYU_ADMIN_DATABASE_URL="$ROOT_MIGRATION_OWNER_DSN"
   export BEYU_EXPECT_NAMESPACE_BOOTSTRAP_AUDIT=1
   npm run verify:health-namespace-base -- --surface https://health.beyu.co.tz
   ```

   Expected: exit `0`; canonical tenant hierarchy, exact `os_registry.HEALTH_OS`
   authority, exact `TDM_HEALTH_OS_BASE`, no collision or retired base, and the
   governed bootstrap audit all PASS. The independent HTTPS checks confirm
   process liveness, database readiness, runtime identity, and that both
   `/os/health` and `/health/os` redirect anonymous users to the canonical
   sign-in gate rather than serving the workspace. DNS/TLS/Vercel mappings
   remain human platform evidence; `DOCUMENTED` is not a runtime DNS claim.

5. **Endpoint ownership/readiness before activation.** After the registry and
   surface pass, configure the approved `HEALTH_API_URL` and run
   `npm run verify:health-runtime -- --include-identity --probe-user-id USR_<canonical-id>`
   (RB-02). Only then may
   the runtime activation decision proceed. A later change of the TDM
   verification state is a separate governed TDM workflow, never an ad-hoc
   `UPDATE`.

Rollback: RB-06.C.

## RB-04 — Governed BEYU-to-HEALTH identity-link activation

Purpose: bind an existing canonical BEYU `USR_…` GlobalUserID to an existing
active HEALTH user/membership through the existing federation contract.

Prerequisites: RB-01 and RB-02 pass. The Health subject has an ACTIVE
`beyu_identity.users` row and ACTIVE membership in an ACTIVE Health tenant;
`beyu_identity.tenants.beyu_tenant_id` equals the canonical user's active
primary tenant. `linked-by` is an ACTIVE canonical `PLATFORM_ADMIN`. The write
uses the **separate Health migration-owner DSN** (`BEYU_HEALTH_ADMIN_DATABASE_URL`)
— never the reader or runtime DSN. The canonical read uses
`BEYU_ADMIN_DATABASE_URL` (root migration-owner read only).
Authorization: identity governance owner + HEALTH data owner; ticket records
subject, operator, approver and expiry.
Responsible role: identity administrator; independent reviewer re-runs the
reader gate.

1. **Read-only readiness.** With the reader DSN:

   ```sh
   export BEYU_HEALTH_ADMIN_DATABASE_URL="$HEALTH_MIGRATION_OWNER_DSN"
   export BEYU_HEALTH_DATABASE_URL="$FEDERATION_READER_DSN"
   npm run db:verify-health-federation-reader -- --probe-user-id USR_<canonical-id>
   ```

   `NO_ACTIVE_LINK` is expected before activation. Confirm the intended subject
   and tenant out of band. This command does not authorize link creation.

2. **Activate transactionally and idempotently:**

   ```sh
   export BEYU_ADMIN_DATABASE_URL="$ROOT_MIGRATION_OWNER_DSN"
   export BEYU_HEALTH_ADMIN_DATABASE_URL="$HEALTH_MIGRATION_OWNER_DSN"
   export BEYU_HEALTH_DATABASE_URL="$FEDERATION_READER_DSN"
   export BEYU_HEALTH_IDENTITY_LINK_ACK=ACTIVATE_HEALTH_IDENTITY_LINK
   npm run identity:health-link -- \
     --beyu-user-id USR_<canonical-id> \
     --health-user-id <HEALTH-user-UUID> \
     --health-tenant-id <HEALTH-tenant-UUID> \
     --linked-by USR_<platform-admin-id> \
     --approval-ref <CHG-...> \
     --reason "approved HEALTH federation onboarding"
   ```

   Expected: `mode: "activated"`; an exact repeat reports
   `mode: "already-active"`; the result includes an independent reader-backed
   gate probe. A conflict (different pairing, tenant mismatch, inactive
   subject, non-admin `linked-by`) rolls back the transaction. Re-activation of
   a revoked/expired link requires a new approval and `--reactivate`.

3. **Revoke at offboarding or on compromise:**

   ```sh
   npm run identity:health-link -- \
     --beyu-user-id USR_<canonical-id> \
     --health-user-id <HEALTH-user-UUID> \
     --health-tenant-id <HEALTH-tenant-UUID> \
     --linked-by USR_<platform-admin-id> \
     --approval-ref <CHG-...> \
     --reason "approved offboarding/compromise" --revoke
   ```

   Expected: `mode: "revoked"`; the row and audit history are preserved, never
   deleted. Verify `activeLinkProbe: NO_ACTIVE_LINK` and that the federation
   gate denies.

4. **Independent verification.** The reviewer runs:

   ```sh
   export BEYU_HEALTH_ADMIN_DATABASE_URL="$HEALTH_MIGRATION_OWNER_DSN"
   export BEYU_HEALTH_DATABASE_URL="$FEDERATION_READER_DSN"
   npm run db:verify-health-federation-reader -- --probe-user-id USR_<canonical-id>
   export HEALTH_API_URL="${HEALTH_API_URL:?set from the approved deployment inventory}"
   npm run verify:health-runtime -- --include-identity --probe-user-id USR_<canonical-id>
   ```

   Expected: `ACTIVE_LINK_PRESENT` for activation or `NO_ACTIVE_LINK` for
   revocation; the runtime/session gate behavior is unchanged.

   `--include-identity` is what makes the identity leg a REQUIRED verdict: the
   check `beyu.health_federation_identity_link` connects through
   `BEYU_HEALTH_DATABASE_URL` (the least-privilege reader, never the owner DSN)
   and reports only `PRESENT`/`ABSENT`. Without the flag the leg is reported
   `NOT_VERIFIED` and can never be mistaken for a pass. If
   `BEYU_HEALTH_DATABASE_URL` is unset while the flag is passed, the leg is
   `NOT_VERIFIED` and the command exits non-zero. Existing Health
   authentication, MFA, sessions, RBAC/ABAC, tenant/entity/classification
   boundaries and revocation continue to decide every request.

Rollback: RB-04 step 3 with an incident/rollback reference.

## RB-05 — HEALTH_OS runtime deployment and smoke test

Purpose: prove the BEYU-hosted Health surface and the separately operated
Health backend startup/readiness in production-like conditions.

Prerequisites: RB-01 through RB-04 complete; DNS/TLS/Vercel and the Health
backend deployment are owned and approved by their platform owners;
production-like secrets exist only in the deployment platform; migrations were
proven in a disposable database.
Authorization: release manager + HEALTH OS operator + security reviewer.
Responsible role: deployment engineer; release manager retains evidence.

1. **Build/startup configuration gate:**

   ```sh
   npm ci
   export BEYU_HEALTH_DATABASE_URL="$FEDERATION_READER_DSN"
   export HEALTH_API_URL="${HEALTH_API_URL:?set from the approved deployment inventory}"
   npm run build
   node scripts/check-health-client-secrets.mjs
   ```

   Expected: `check-health-runtime-config` accepts both configured planes; an
   invalid value fails the build; `HEALTH_CLIENT_SECRET_CHECK_OK` proves the
   configured DSN/origin was not emitted into `.next/static`.

2. **Liveness/readiness contracts.** Use the existing endpoints; do not invent
   replacements:

   * BEYU process: `GET https://health.beyu.co.tz/api/health/live` → `200`,
     `checks.process=ALIVE`.
   * BEYU readiness: `GET https://health.beyu.co.tz/api/health` → `200`,
     `checks.database=UP` (or `503` when not ready).
   * BEYU runtime identity: `GET https://health.beyu.co.tz/api/health/identity`
     → `200`, version tuple, no secrets.
   * Health backend: `GET $HEALTH_API_URL/health/live` → `200`;
     `GET $HEALTH_API_URL/health/ready` → `200` with `status=ready`,
     `checks.database.status=up`, `checks.migrations.status=up`, ledger
     `HEALTH`, and the exact committed migration count/latest/fingerprint;
     `/auth/me` and `/api/patients` return `401` anonymously. Any network/TLS
     failure is `NOT_VERIFIED`, not PASS.

3. **Automated read-only smoke:**

   ```sh
   export BEYU_ADMIN_DATABASE_URL="$ROOT_MIGRATION_OWNER_DSN"
   export BEYU_HEALTH_DATABASE_URL="$FEDERATION_READER_DSN"
   export HEALTH_API_URL="${HEALTH_API_URL:?set from the approved deployment inventory}"
   export BEYU_EXPECT_NAMESPACE_BOOTSTRAP_AUDIT=1
   npm run verify:health-namespace-base -- --surface https://health.beyu.co.tz
   npm run verify:health-runtime -- --beyu https://health.beyu.co.tz \
     --include-identity --probe-user-id USR_<canonical-id>
   npm run db:verify-health-federation-reader -- --probe-user-id USR_<canonical-id>
   npm run db:audit-runtime-privileges
   ```

   Expected: all Health verifiers exit `0`; the root runtime privilege audit
   reports `ok: true` with the expected finite runtime matrix. Retain sanitized
   JSON, not DSNs or cookies.

4. **Manual smoke with an approved test identity only.** Complete the normal
   `/os/health` sign-in/MFA flow; confirm the Health session, tenant/entity/
   classification authorization and a cross-tenant/cross-sector denial. An
   anonymous `/os/health` request must redirect to `/`; legacy `/health/os`
   must enforce the same gate. `/health-os/auth/*` remains unavailable unless
   the separately approved session-federation/routing decision is implemented
   and verified — `HEALTH_API_URL` alone does not enable it.

5. **Evidence.** Record commit SHA, image/version, operator, approver, ticket,
   timestamps, command exit codes, sanitized JSON, DNS/TLS evidence, and the
   test identity used. Never record DSNs, passwords, session cookies, MFA
   material or private keys.

Rollback: redeploy the prior approved image/configuration; revoke any newly
activated links via RB-04; execute RB-06 if the reader/API configuration is
implicated.

## RB-06 — Rollback and recovery

Purpose: remove runtime access and restore the last known-good namespace,
identity and configuration state without destroying audit evidence.

Authorization: incident commander + database owner + identity governance owner.
Responsible role: owner of the affected control.

### A. Disable the federation reader (contained access removal)

As the Health migration owner, with the incident reference in the reason:

```sh
export BEYU_HEALTH_ADMIN_DATABASE_URL="$HEALTH_MIGRATION_OWNER_DSN"
export BEYU_HEALTH_FEDERATION_READER_ACK=PROVISION_HEALTH_FEDERATION_READER
export BEYU_HEALTH_REVOKE_REASON="INC-<...> — <reason>"
npm run db:revoke-health-federation-reader
```

Expected: the role is retained for audit with `NOLOGIN`, `CONNECTION LIMIT 0`,
and the read-group membership revoked. The password is not printed or deleted;
rotate/remove the corresponding secret in the secret manager under the same
change. Verify the reader DSN can no longer authenticate and that the root
Health gate fails closed (`AUTHORIZATION_SERVICE_UNAVAILABLE`). Never drop the
role, tables, schemas or audit rows during an incident.

### B. Revoke a federated identity

Use RB-04 step 3 with the same canonical/Health subject IDs and an incident
reference. Verify `NO_ACTIVE_LINK`.

### C. Namespace/registry recovery

Do not `DELETE` a namespace row as a routine rollback. If the bootstrap must be
reversed, the TDM owner uses the approved registry lifecycle/change process to
retire/suspend the entry and records a rollback audit event. A failed writer
transaction rolls back automatically; reconcile divergence under change
control and re-run RB-03 read-back. Restore from the pre-change backup only
under the database owner's approved recovery plan.

### D. Runtime rollback

Redeploy the previous approved image and secret version, then run
`npm run verify:health-runtime -- --surface-only` and the reader read-back.
Restore traffic only after the security reviewer confirms the registry and
reader checks pass.

### E. Database recovery

Rehearse only in an isolated disposable database using the repository migration
runner. Production restoration follows the platform backup/PITR procedure and
requires the database owner; these scripts never perform production restoration.

## Evidence and honest completion criteria

A production readiness claim requires sanitized, timestamped evidence for all
six runbooks, named approvers and change references, and independent read-back.
Until that exists, classify the affected control `NOT VERIFIED` or `PARTIAL`
even when code and tests pass. Never include a DSN, password, session cookie,
MFA seed or private key in the evidence bundle.
