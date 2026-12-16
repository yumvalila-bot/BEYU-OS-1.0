-- 0107 — Agriculture foundation FORCE RLS hardening
--
-- Migration 0031 enabled RLS on the original ten Agriculture foundation
-- tables; 0032 replaced the legacy tenant GUC predicates with the canonical
-- beyu_tenant_ids() policies but did not FORCE RLS. The additive 0034 tables
-- and 0039 export tables already use FORCE. Make the foundation consistent so
-- table owners (unless they are PostgreSQL superusers or BYPASSRLS roles) are
-- also subject to the tenant policies. No policy or table shape is changed.

ALTER TABLE public.agriculture_farms FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.agriculture_fields FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.agriculture_crop_types FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.agriculture_crop_cycles FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.agriculture_inputs FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.agriculture_input_applications FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.agriculture_harvests FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.agriculture_livestock_types FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.agriculture_livestock_herds FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.agriculture_livestock_events FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

DO $$
DECLARE
  table_name text;
  row_security_enabled boolean;
  row_security_forced boolean;
  policy_count integer;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'agriculture_farms',
    'agriculture_fields',
    'agriculture_crop_types',
    'agriculture_crop_cycles',
    'agriculture_inputs',
    'agriculture_input_applications',
    'agriculture_harvests',
    'agriculture_livestock_types',
    'agriculture_livestock_herds',
    'agriculture_livestock_events'
  ]
  LOOP
    SELECT c.relrowsecurity, c.relforcerowsecurity
      INTO row_security_enabled, row_security_forced
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relname = table_name;

    IF row_security_enabled IS DISTINCT FROM true OR row_security_forced IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Agriculture RLS hardening failed for %: ENABLE and FORCE are required', table_name;
    END IF;

    SELECT count(*)
      INTO policy_count
      FROM pg_policies
     WHERE schemaname = 'public'
       AND tablename = table_name
       AND qual LIKE '%beyu_tenant_ids()%'
       AND with_check LIKE '%beyu_tenant_ids()%';

    IF policy_count = 0 THEN
      RAISE EXCEPTION 'Agriculture RLS hardening failed for %: canonical USING and WITH CHECK tenant policy required', table_name;
    END IF;
  END LOOP;
END $$;
