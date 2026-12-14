-- ============================================================================
-- 0105_noelia_kill_switch_tenant_isolation.sql
--
-- P0 remediation. A tenant owns its own stop rows. Platform-wide rows (no
-- tenant) stay readable by every tenant, but only global governance scope may
-- create or change them. Stop rows are never deleted by the runtime, so there
-- is deliberately no DELETE policy. No data is removed or rewritten.
-- ============================================================================

DROP INDEX IF EXISTS "noelia_kill_switch_target_uidx";--> statement-breakpoint
CREATE UNIQUE INDEX "noelia_kill_switch_target_uidx" ON "noelia_kill_switch" USING btree ("target_type","target_ref","tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "noelia_kill_switch_platform_target_uidx" ON "noelia_kill_switch" USING btree ("target_type","target_ref") WHERE "tenant_id" is null;--> statement-breakpoint

DROP POLICY IF EXISTS "noelia_kill_switch_tenant_isolation" ON "noelia_kill_switch";--> statement-breakpoint
CREATE POLICY "noelia_kill_switch_tenant_isolation" ON "noelia_kill_switch"
  FOR SELECT
  USING ("tenant_id" IS NULL OR "tenant_id" = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint
CREATE POLICY "noelia_kill_switch_owner_insert" ON "noelia_kill_switch"
  FOR INSERT
  WITH CHECK (beyu_global_scope() OR ("tenant_id" IS NOT NULL AND "tenant_id" = ANY(beyu_tenant_ids())));--> statement-breakpoint
CREATE POLICY "noelia_kill_switch_owner_update" ON "noelia_kill_switch"
  FOR UPDATE
  USING (beyu_global_scope() OR ("tenant_id" IS NOT NULL AND "tenant_id" = ANY(beyu_tenant_ids())))
  WITH CHECK (beyu_global_scope() OR ("tenant_id" IS NOT NULL AND "tenant_id" = ANY(beyu_tenant_ids())));
