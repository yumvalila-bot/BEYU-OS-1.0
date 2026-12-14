-- ============================================================================
-- 0106_noelia_private_memory_isolation.sql
--
-- P0 remediation. Private memory (USER, SESSION, WORKING, TASK classes, and
-- anything in the PERSONAL space) belongs to its owner. Tenant membership and
-- enterprise administration do not grant access to it. The only other path is
-- an explicit, time-limited, read-only exception created by the owner.
-- PERSONAL space rows are reachable only from a personal surface and never
-- through an exception. Expand-only: no data is removed or rewritten.
-- ============================================================================

ALTER TABLE "enterprise_memory" ADD COLUMN "memory_space" text DEFAULT 'ORGANIZATIONAL' NOT NULL;--> statement-breakpoint
ALTER TABLE "enterprise_memory" ADD CONSTRAINT "enterprise_memory_space_ck" CHECK (memory_space IN ('ORGANIZATIONAL', 'PERSONAL'));--> statement-breakpoint

CREATE TABLE "noelia_memory_exceptions" (
  "id" text PRIMARY KEY NOT NULL,
  "tenant_id" text NOT NULL,
  "owner_user_id" text NOT NULL,
  "grantee_user_id" text NOT NULL,
  "purpose" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "revoked_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "noelia_memory_exceptions_parties_ck" CHECK (owner_user_id <> grantee_user_id)
);--> statement-breakpoint
ALTER TABLE "noelia_memory_exceptions" ADD CONSTRAINT "noelia_memory_exceptions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id");--> statement-breakpoint
ALTER TABLE "noelia_memory_exceptions" ADD CONSTRAINT "noelia_memory_exceptions_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id");--> statement-breakpoint
ALTER TABLE "noelia_memory_exceptions" ADD CONSTRAINT "noelia_memory_exceptions_grantee_user_id_users_id_fk" FOREIGN KEY ("grantee_user_id") REFERENCES "public"."users"("id");--> statement-breakpoint
CREATE INDEX "noelia_memory_exceptions_grantee_idx" ON "noelia_memory_exceptions" USING btree ("grantee_user_id","tenant_id");--> statement-breakpoint

ALTER TABLE "noelia_memory_exceptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "noelia_memory_exceptions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "noelia_memory_exceptions_party_read" ON "noelia_memory_exceptions"
  FOR SELECT
  USING (
    "tenant_id" = ANY(beyu_tenant_ids())
    AND current_setting('beyu.actor_user_id', true) IN ("owner_user_id", "grantee_user_id")
  );--> statement-breakpoint
CREATE POLICY "noelia_memory_exceptions_owner_insert" ON "noelia_memory_exceptions"
  FOR INSERT
  WITH CHECK (
    "tenant_id" = ANY(beyu_tenant_ids())
    AND "owner_user_id" = current_setting('beyu.actor_user_id', true)
  );--> statement-breakpoint
CREATE POLICY "noelia_memory_exceptions_owner_update" ON "noelia_memory_exceptions"
  FOR UPDATE
  USING (
    "tenant_id" = ANY(beyu_tenant_ids())
    AND "owner_user_id" = current_setting('beyu.actor_user_id', true)
  )
  WITH CHECK (
    "tenant_id" = ANY(beyu_tenant_ids())
    AND "owner_user_id" = current_setting('beyu.actor_user_id', true)
  );--> statement-breakpoint

DROP POLICY IF EXISTS "enterprise_memory_tenant_isolation" ON "enterprise_memory";--> statement-breakpoint
CREATE POLICY "enterprise_memory_tenant_isolation" ON "enterprise_memory"
  USING (
    "tenant_id" = ANY(beyu_tenant_ids())
    AND (
      ("memory_space" = 'ORGANIZATIONAL' AND "memory_class" NOT IN ('USER', 'SESSION', 'WORKING', 'TASK'))
      OR (
        "owner_user_id" = current_setting('beyu.actor_user_id', true)
        AND ("memory_space" <> 'PERSONAL' OR current_setting('beyu.noelia_surface', true) = 'PERSONAL')
      )
    )
  )
  WITH CHECK (
    "tenant_id" = ANY(beyu_tenant_ids())
    AND (
      ("memory_space" = 'ORGANIZATIONAL' AND "memory_class" NOT IN ('USER', 'SESSION', 'WORKING', 'TASK'))
      OR (
        "owner_user_id" = current_setting('beyu.actor_user_id', true)
        AND ("memory_space" <> 'PERSONAL' OR current_setting('beyu.noelia_surface', true) = 'PERSONAL')
      )
    )
  );--> statement-breakpoint
CREATE POLICY "enterprise_memory_owner_exception_read" ON "enterprise_memory"
  FOR SELECT
  USING (
    "tenant_id" = ANY(beyu_tenant_ids())
    AND "memory_space" = 'ORGANIZATIONAL'
    AND EXISTS (
      SELECT 1 FROM "noelia_memory_exceptions" e
      WHERE e."tenant_id" = "enterprise_memory"."tenant_id"
        AND e."owner_user_id" = "enterprise_memory"."owner_user_id"
        AND e."grantee_user_id" = current_setting('beyu.actor_user_id', true)
        AND e."revoked_at" IS NULL
        AND e."expires_at" > now()
    )
  );
