# Constitutional namespace base alignment — Health OS base (2026-12-02)

**Status:** PREPARED — not yet executed against production. Owner execution required.
**Owner action required:** run `scripts/prepare-namespace-base.ts` against the live root
database (`siyzygezdmlxbvwttrdz`) with the admin/migration DSN, after reading this runbook.

---

## 1. What this is

One governed, audited, idempotent, one-time data operation that creates exactly four rows
in the live root database:

| Row | Id | Purpose |
|---|---|---|
| BEYU-TZ country tenant | `TEN_BEYU_TZ` | Parent of the Health sector tenant (same ids/values as the application seed) |
| BEYU Health OS sector tenant | `TEN_BEYU_HEALTH` | Namespace owner required by migration 0082's gated INSERT and the Health mount namespace gate |
| Canonical Health OS registry authority | `OSR_HEALTH_OS` | `HEALTH_OS` SECTOR_OS authority, `ACTIVE` — the single registry source of truth the namespace references |
| Health OS base domain | `TDM_HEALTH_OS_BASE` | `health.beyu.co.tz` OS_BASE, ACTIVE, `DOCUMENTED` / `PLATFORM_DEPLOYMENT_CONFIG` — the registry row that lets the root application RECOGNISE the Health namespace |

It creates **no** user, credential, MFA material, role assignment, legal entity, tenant
binding, or demo/reference data. It writes one audit event
(`bootstrap.namespace_base.prepared`) if and only if it creates something. It never patches
an existing row: any divergence fails closed before writes.

## 2. Why not `npm run seed` (the full constitutional seed)

Running the application seed against the live production root database would additionally
insert, among other things:

- thirteen **fictional people** with a shared `BEYU_BOOTSTRAP_PASSWORD` as ACTIVE users with
  system-generated TOTP secrets — and the seed **resets all of their credentials on every
  run**, including any that an enrollment ceremony later repaired;
- fictional companies, registration numbers and TIN identifiers;
- a fictional ownership tree, constitution, policies, resolutions, treasury/waterfall runs
  and tax strategies.

The production database was deliberately provisioned with the **minimal** constitutional
foundation instead (`prepare-constitutional-foundation` → `TEN_BEYU_GROUP` +
`ROL_PLATFORM_ADMIN`; `prepare-admin-bootstrap` → `USR_PLATFORM_ADMIN`, email
`beyufamilytrust@gmail.com`, enrollable-only; owner account `USR_01K3QKFTB26WMCG00RTGAG`,
`yumva58@gmail.com`, status CREATED). The full seed's production guard exists precisely to
prevent contaminating this state; do not bypass it.

## 3. Root cause being closed

Migration `0082_canonical_namespace_alignment` renamed `familyoffice.beyu.co.tz` (applied and
verified) and attempted to bootstrap `TDM_HEALTH_OS_BASE` via a gated INSERT requiring a
`BEYU-HEALTH` tenant. That tenant does not exist in the live production registry (by design
of the minimal foundation), so the INSERT was a correct, silent no-op. No `beyuos.co.tz`
rows remain; `familyoffice.beyu.co.tz` is ACTIVE. This operation is the intended follow-
through, expressed as a separately auditable owner-run step — 0082 itself is checksummed
and must not be edited.

## 4. Preconditions (all must hold)

1. `BEYU_ADMIN_DATABASE_URL` (fallback `DATABASE_URL`) — Supabase **session pooler** DSN for
   project `siyzygezdmlxbvwttrdz`, `sslmode=verify-full` pinned CA. Admin/migration role.
   The runtime role must NOT be used.
2. Canonical constitutional foundation present and exact (the script asserts this; if it
   fails, run `npm run prepare:constitutional-foundation` first and investigate divergence).
3. `countries` contains `TZ` (verified present 2026-12-02: AE, GB, KE, MU, TZ).
4. Backup/restore point established: Supabase PITR or an on-demand backup of the root
   project taken **before** the run. These rows are trivially re-creatable, but the audit
   record is the durable evidence — treat it as such.
5. A human has decided the Health namespace should be recognised by the root deployment.
   If production health traffic is terminated entirely outside the root app, the row is
   still harmless (it grants nothing by itself), but the decision is yours to make.

## 5. Procedure

```bash
# (1) Read-only preflight — expect: foundation matches; report what would be created.
BEYU_ADMIN_DATABASE_URL='<pooler DSN>' npm run ops:prepare-namespace-base -- --dry-run

# (2) Execute (idempotent — running it "twice" is safe, the second run is a
#     no-op that reports what already existed). The acknowledgement is a
#     deliberate operator gate; do not set it in shared CI.
BEYU_ADMIN_DATABASE_URL='<pooler DSN>' \
BEYU_NAMESPACE_BOOTSTRAP_ACK=PREPARE_HEALTH_OS_NAMESPACE \
  npm run ops:prepare-namespace-base

# (3) Immediate independent read-back (read-only).
BEYU_ADMIN_DATABASE_URL='<pooler DSN>' \
BEYU_EXPECT_NAMESPACE_BOOTSTRAP_AUDIT=1 \
  npm run verify:health-namespace-base -- --surface https://health.beyu.co.tz
```

## 6. Post-run verification (read-only)

```sql
SELECT id, code, type, parent_tenant_id, country_code, status
  FROM tenants
 WHERE code IN ('BEYU-GROUP','BEYU-TZ','BEYU-HEALTH') ORDER BY id;
-- expect 3 rows; TZ parent = TEN_BEYU_GROUP; HEALTH parent = TEN_BEYU_TZ.

SELECT id, tenant_id, os, hostname, domain_type, status,
       verification_state, verification_method, classification
  FROM tenant_domains
 WHERE id = 'TDM_HEALTH_OS_BASE';
-- expect 1 row: TEN_BEYU_HEALTH, HEALTH_OS, health.beyu.co.tz, OS_BASE,
--               ACTIVE, DOCUMENTED, PLATFORM_DEPLOYMENT_CONFIG, INTERNAL.

SELECT action, object_id, outcome, created_at
  FROM audit_log
 WHERE action = 'bootstrap.namespace_base.prepared';
-- expect exactly one row for the run that created something; outcome SUCCESS.

SELECT count(*) AS users FROM users;   -- expect unchanged (2 at time of writing)
SELECT count(*) AS legal_entities FROM legal_entities;   -- expect unchanged (0 at time of writing)
```

The application recognises the namespace only after this row exists **and** the request host
is `health.beyu.co.tz`; DNS record, wildcard certificate and the Vercel domain mapping
remain human-controlled platform steps (`docs/architecture/TENANT_DOMAIN_ARCHITECTURE.md`).
`ACTIVE` + `DOCUMENTED` means "the application will recognise the namespace; a human
configured the platform" — it is **never** a runtime-verified DNS claim.

## 7. Expected output

First (creating) run:

```
Health OS namespace base verified.
  - BEYU-TZ country tenant: created.
  - BEYU-HEALTH sector tenant: created.
  - Canonical os_registry HEALTH_OS: created.
  - TDM_HEALTH_OS_BASE (health.beyu.co.tz, ACTIVE, DOCUMENTED): created.
```

Re-run: all four report `already present`/`already present and exact`. Any other output shape — in particular any
"conflicts … Refusing to patch" / "already assigned" / "diverges" error — means the run
aborted **without writing anything**; reconcile the registry by hand under change control.
Never edit the script to force convergence, and never edit applied migration 0082.

## 8. Rollback

Do not perform an ad-hoc `DELETE` of the registry rows. If the bootstrap must be reversed,
the TDM owner uses the approved registry lifecycle/change process to retire or suspend the
entry, records a rollback audit event, and re-runs `verify:health-namespace-base`. If a
pre-change backup must be restored, the database owner executes that recovery under a
separate approved plan. The original bootstrap audit event remains regardless; that is
intentional.

## 9. Platform layer reality check (2026-12-02, verified by public HTTPS fetch + read-only DB inspection)

| Layer | State | Evidence |
|---|---|---|
| DNS `health.beyu.co.tz` | **DONE** | Public HTTPS fetch of `https://health.beyu.co.tz/` returns the Health OS public destination page; `/sign-in` renders the governed sign-in form; `https://beyu.co.tz/` apex serves and redirects/proxies to `www.beyu.co.tz` |
| TLS certificate | **DONE (Vercel-managed)** | Same fetches succeeded over HTTPS; Vercel auto-issues and renews certificates for attached domains. Not independently re-verified header-by-header (no HTTP-header introspection available in this environment) |
| Vercel domain mapping | **DONE** | All eight destination hostnames (`beyu.co.tz`, `finance`, `health`, `agriculture`, `ujenzi`, `foundation`, `familyoffice`, `noelia.<apex>`) serve over HTTPS; `beyu-os-1-0.vercel.app/api/health` reports `{"ok":true,"checks":{"database":"UP"}}` (latency ~709 ms) |
| Root registry row `TDM_HEALTH_OS_BASE` | **MISSING** | §1–§8 of this runbook. Without it, `unknown.health.beyu.co.tz` is indistinguishable from an unrelated unregistered host: the mount's cross-OS refusal and the resolver's in-namespace fail-closed (`UNKNOWN_TENANT_HOST`) are both inactive |
| Root app → root DB `beyu_identity.beyu_identity_links` | **SUPERSEDED — option (a) implemented, not yet provisioned** | Verified read-only 2026-12-02: the root database (`siyzygezdmlxbvwttrdz`) carries **no `beyu_identity` schema at all**. As of this runbook's update, `checkHealthOSAuthorization()` no longer reads the root database; it reads the HEALTH database via the server-only `BEYU_HEALTH_DATABASE_URL` secret (see option (a) below). The gate remains fail-closed for every account until the owner provisions the production login role + secret and the health-side link exists |
| Health DB `beyu_identity.beyu_identity_links` | **EMPTY (0 rows)** | Health project `ztulvqnvtxmiejnvdcit`, `beyu_identity_links` count = 0 (read-only). Even with Gates 3 + 2 fixed, no account is linked, so authorization would still refuse — correctly |
| Health SPA sign-in (`/health-os/auth/*`) | **Fenced by design** | No sector-backend rewrite in `next.config.ts`; calls hit a 404; the session→sector bridge is an unimplemented, documented decision requiring security approval |
| Sector runtime (NestJS backend, Redis, JWT secrets) | **Not deployed** | Per 2026-08-30 topology audit; superseded in part by the in-root SPA mount, but the sector backend itself still has no production runtime |

**What this means:** the public destination surface of Health OS is live on
`https://health.beyu.co.tz` — DNS, TLS and Vercel domain mapping are done and require no
further work. The authenticated workspace (`/os/health`) is behind three independent
fail-closed gates (registry row → federation link → link presence). Only the first is a
one-command owner action (this runbook). The second was a **governed architecture decision**:
the root app originally read the link table in the root database, but the table lives only
in the Health database. Candidate resolutions (choose one, do not improvise):
(a) a dedicated least-privilege federation-reader path from the root app to the Health
    database (health migration 032 created `beyu_health_federation_read` — SELECT-only on
    `users`, `beyu_identity_links`, `tenants` — for exactly this; needs a login role granted
    that role + a root-app code change + `BEYU_HEALTH_DATABASE_URL`-style secret in Vercel);
(b) outbox-based replication of link lifecycle events into a root-side table (pattern the
    repo already has for cross-boundary evidence);
(c) shared-database topology (root + Health in one database — previously rejected /
    explicitly deferred as "an architectural decision for humans" in migration-ledger.ts).

**Option (a) is now implemented in code (2026-12-02, this branch), pending owner provisioning.**
`src/lib/health-os-authorization.ts` no longer imports the root drizzle schema; it delegates
to `src/lib/health-federation.ts`, which lazily opens a small `pg` pool (max 3, 5 s
connection/statement timeouts, verify-full TLS via `buildPgConnectionConfig`) against
`BEYU_HEALTH_DATABASE_URL` and runs exactly one parameterized statement:
`SELECT global_user_id, status, linked_at FROM beyu_identity.beyu_identity_links
 WHERE beyu_user_id = $1 AND status = 'active' LIMIT 1`.
Failure semantics are fail-closed: unset DSN, wrong credentials, unreachable host, or query
error ⇒ `AUTHORIZATION_SERVICE_UNAVAILABLE` (with a sanitized warn-once log); absent active
row ⇒ `NOT_LINKED`; never a grant on error. The reader needs ONLY the group role from
health migration 032 plus a login role granted it (`beyu_health_federation_read`); it cannot
write (scratch-verified `42501`), cannot reach clinical tables (no grants exist), and the
`tenants` table is further constrained by RLS. End-to-end scratch rehearsal (local embedded
PostgreSQL 16, migrations 001/002/003/031/032 applied — never production): scratch user with
an active link ⇒ `authorized: true`; unknown user ⇒ `NOT_LINKED`; wrong password / unset
secret ⇒ `AUTHORIZATION_SERVICE_UNAVAILABLE`. Targeted vitest suites and `tsc --noEmit` are
green; DB-backed suites fail only with the same environmental `DATABASE_URL is required`
signature as the pristine base.

Still missing before Gate 2 can open in production (all owner actions):
(1) create the production login role (governed health-side migration or manual role SQL
    granted `beyu_health_federation_read`) and set `BEYU_HEALTH_DATABASE_URL` in the Vercel
    production environment — without it the gate keeps failing closed;
(2) the registry row (this runbook);
(3) a health-side governed link for the owner account (BeyuIdentityBridge flow) — the live
    Health link table has 0 rows;
(4) deployment of the Health sector runtime (SPA auth endpoints remain 404).
The third (creating the first link for the owner account) is a health-side governed act
(BeyuIdentityBridge.linkIdentity or equivalent) — it must not be improvised via ad-hoc SQL
outside an audited flow.


## 10. Residual gaps (honest)

- `verification_state` for the base row will remain `DOCUMENTED` until a DNS_TXT challenge
  flow verifies the hostname through the application (a future, separate, governed act).
- `/os/health` does not become usable merely by running this runbook: the federation-link
  gate (§9) requires the owner-provisioned `BEYU_HEALTH_DATABASE_URL` login role + secret, and
  a health-side account link is a separate act with its own gates. Option (a) being in code
  is NOT the same as the gate being open; until the secret is set the gate fails closed.
- The root application mount (`/os/health`) cut-over to serving real users will still
  require its own approval; this runbook only closes the registry gap.
- The constitutional dataset (constitution, policies, sector people, legal entities) is
  intentionally NOT created; the registry is minimal by design.
