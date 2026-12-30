-- 0109 — Device Trust Registry (X10THINK executable upgrade, Phase P0)
--
-- ADDITIVE, EXPAND-ONLY. Two tables: "devices" and "device_offline_authorizations".
--
-- WHY: src/lib/offline/policy.ts already refuses mutations from revoked devices
-- (DENIED_DEVICE_REVOKED) and bounds an offline authorization at 24 hours, but no
-- authoritative store existed for the backend to consult. This migration is that
-- store. A device row binds to the ONE canonical GlobalUserID (users.id) and a
-- canonical tenant; trust confers NO permission, and DEVICE_REGISTRATION_CHANGE
-- remains a PROHIBITED offline action — registration happens online only.
--
-- Zero GRANT/REVOKE statements here; privileges are managed exclusively by
-- scripts/runtime-privilege-allowlist.ts and scripts/setup-db-role.ts
-- (both tables are NO_DELETE for the runtime role: trust history is never erased).
-- Both tables enforce ENABLE + FORCE ROW LEVEL SECURITY via the canonical
-- beyu_tenant_ids() and beyu_global_scope() policies.
--
-- The ≤24h offline-authorization ceiling (DEFAULT_OFFLINE_POLICY.maximumOfflineAuthorizationMs)
-- is enforced at the database boundary by device_offline_auth_window_chk, so the
-- application cannot issue a longer window even if its own clamp regresses.

CREATE TABLE "devices" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"user_id" text NOT NULL,
	"device_name" text NOT NULL,
	"platform" text NOT NULL,
	"fingerprint_hash" text NOT NULL,
	"trust_status" text DEFAULT 'PENDING' NOT NULL,
	"registered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revoked_by" text,
	"revoked_reason" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "devices_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "devices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id"),
	CONSTRAINT "devices_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "users"("id"),
	CONSTRAINT "devices_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id"),
	CONSTRAINT "devices_platform_chk" CHECK (platform IN ('WEB','ANDROID','IOS','WINDOWS','MACOS','LINUX')),
	CONSTRAINT "devices_trust_status_chk" CHECK (trust_status IN ('PENDING','TRUSTED','SUSPENDED','REVOKED')),
	CONSTRAINT "devices_fingerprint_sha256_chk" CHECK (fingerprint_hash ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "devices_revocation_evidence_chk" CHECK ((trust_status = 'REVOKED') = (revoked_at IS NOT NULL AND revoked_by IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "devices_tenant_user_fingerprint_uidx" ON "devices" ("tenant_id","user_id","fingerprint_hash");--> statement-breakpoint
CREATE INDEX "devices_tenant_status_idx" ON "devices" ("tenant_id","trust_status");--> statement-breakpoint

CREATE TABLE "device_offline_authorizations" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"device_id" text NOT NULL,
	"user_id" text NOT NULL,
	"issued_by" text NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by" text,
	"scope_action_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "device_offline_authorizations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id"),
	CONSTRAINT "device_offline_authorizations_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "devices"("id"),
	CONSTRAINT "device_offline_authorizations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id"),
	CONSTRAINT "device_offline_authorizations_issued_by_users_id_fk" FOREIGN KEY ("issued_by") REFERENCES "users"("id"),
	CONSTRAINT "device_offline_authorizations_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "users"("id"),
	CONSTRAINT "device_offline_auth_window_chk" CHECK (expires_at > issued_at AND expires_at <= issued_at + interval '24 hours')
);
--> statement-breakpoint
CREATE INDEX "device_offline_auth_tenant_device_idx" ON "device_offline_authorizations" ("tenant_id","device_id","expires_at");--> statement-breakpoint
CREATE INDEX "device_offline_auth_user_idx" ON "device_offline_authorizations" ("tenant_id","user_id");--> statement-breakpoint

-- ============================================================================
-- ROW LEVEL SECURITY — ENABLE + FORCE + canonical tenant policy on both tables
-- ============================================================================

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'devices',
    'device_offline_authorizations'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_tenant_isolation', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I USING ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope()) WITH CHECK ("tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope())',
      tbl || '_tenant_isolation',
      tbl
    );
  END LOOP;
END $$;--> statement-breakpoint

-- ============================================================================
-- VERIFICATION — fail the migration if the security posture did not apply
-- ============================================================================

DO $$
DECLARE
  tbl text;
  rls_enabled boolean;
  rls_forced boolean;
  policy_count integer;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'devices',
    'device_offline_authorizations'
  ]
  LOOP
    SELECT c.relrowsecurity, c.relforcerowsecurity
      INTO rls_enabled, rls_forced
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relname = tbl;

    IF NOT COALESCE(rls_enabled, false) OR NOT COALESCE(rls_forced, false) THEN
      RAISE EXCEPTION '0109 verification failed: % must have ENABLE and FORCE ROW LEVEL SECURITY', tbl;
    END IF;

    SELECT count(*) INTO policy_count
      FROM pg_policies
     WHERE schemaname = 'public' AND tablename = tbl AND policyname = tbl || '_tenant_isolation';

    IF policy_count <> 1 THEN
      RAISE EXCEPTION '0109 verification failed: % must carry exactly one tenant isolation policy', tbl;
    END IF;
  END LOOP;
END $$;
