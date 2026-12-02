-- 047_health_standards_framework.down.sql
-- DEVELOPMENT CONVENIENCE ONLY. These tables hold accreditation/adoption
-- evidence; dropping them destroys history. Refuses to run on populated data.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM health.nabh_assessment_events LIMIT 1)
     OR EXISTS (SELECT 1 FROM health.who_framework_adoptions LIMIT 1)
     OR EXISTS (SELECT 1 FROM health.healthcare_standards_profile LIMIT 1) THEN
    RAISE EXCEPTION '047 is evidence-bearing; refusing to drop populated standards framework tables';
  END IF;
END $$;

DROP TABLE IF EXISTS health.who_framework_adoptions;
DROP TABLE IF EXISTS health.nabh_assessment_events;
DROP TABLE IF EXISTS health.healthcare_standards_profile;
