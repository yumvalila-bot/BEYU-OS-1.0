-- ============================================================================
-- 0087_standards_accreditation_framework.sql
--
-- ADDITIVE. Extends the existing master compliance architecture
-- (`assurance.compliance_obligations` / `compliance_assessments`, `controls`,
-- `metric_definitions`) with the standards-specific record model required to
-- manage FOUR DISTINCT compliance layers without collapsing their legal
-- force, scope or certification status:
--
--   1. STATUTORY_LAW / REGULATORY_REQUIREMENT / TREATY_OBLIGATION /
--      CONTRACTUAL_REQUIREMENT / INTERNAL_BEYU_POLICY / PROFESSIONAL_GUIDANCE /
--      BEST_PRACTICE — legal and internal force.
--   2. ISO_STANDARD — voluntary unless adopted, contractually required,
--      pursued for certification, or made binding by a specific law,
--      regulator or contract. Never recorded as certified on the strength of
--      internal implementation alone.
--   3. NABH_ACCREDITATION — India's National Accreditation Board for Hospitals
--      & Healthcare Providers under the Quality Council of India. NOT a
--      Tanzanian regulator, NOT a substitute for Tanzanian licensing, and NOT
--      automatically applicable. Hospital Accreditation Standards 6th Edition
--      (effective 2025-01-01) are scoped to operating healthcare organisations
--      with more than 50 sanctioned inpatient beds and to the whole
--      organisation; smaller or specialised providers must be assessed under
--      the appropriate NABH programme or found not applicable.
--   4. WHO_NORMATIVE_GUIDANCE — WHO guidance, frameworks and action plans.
--      Not Tanzanian legislation unless a specific domestic instrument gives
--      it legal force; adoption is a separate, governed act.
--
-- STRUCTURE
--   * standards_catalogue        — global, version-aware reference catalogue
--                                  (read-only for the runtime role) holding
--                                  OFFICIAL METADATA ONLY (number, title,
--                                  edition, status, verification).
--                                  ISO standards are copyrighted; NO full ISO
--                                  text is stored here.
--   * compliance_standards_records — tenant-scoped standards-specific
--                                  obligation records (PART-55 model),
--                                  optionally linked 1:1 to a legal-layer
--                                  compliance_obligations row.
--   * standards_crosswalk        — tenant-scoped operational-domain crosswalk
--                                  (PART 54): legal baseline ↔ ISO ↔ NABH ↔
--                                  WHO ↔ BEYU policy ↔ control ↔ evidence ↔
--                                  indicator ↔ owner.
--   * standards_change_monitor   — tenant-scoped source-change monitoring
--                                  (PART 59) with preserved history.
--
-- HONESTY CONSTRAINTS (enforced, not documented)
--   * certification_or_accreditation_status in ('CERTIFICATE_VERIFIED',
--     'ACCREDITATION_VERIFIED') REQUIRES certificate_reference AND
--     certification_verified_at to be present. An empty certificate reference
--     can never present as verified.
--   * implementation_status = 'CERTIFIED' requires
--     certification_or_accreditation_status in ('CERTIFICATE_VERIFIED',
--     'ACCREDITATION_VERIFIED'). Internal alignment is INTERNAL_ALIGNMENT_ONLY
--     and can never read as certification.
--   * requires_human_review = true is forced on every standards_change_monitor
--     row: NOELIA/HIVE may detect and recommend; it can never close a change.
--
-- BREAKPOINT DISCIPLINE: every statement is followed by exactly one breakpoint
-- marker; the breakpoint marker never appears inside a comment (see 0084/0085).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Version-aware standards catalogue (global reference; read-only runtime).
-- ---------------------------------------------------------------------------
CREATE TABLE "standards_catalogue" (
  "code" text PRIMARY KEY NOT NULL,
  "source_class" text NOT NULL,
  "issuing_organisation" text NOT NULL,
  "official_title" text NOT NULL,
  "current_edition" text,
  "amendment_reference" text,
  "publication_date" date,
  "transition_deadline" date,
  "catalogue_status" text NOT NULL DEFAULT 'PUBLISHED',
  "certifiable" boolean NOT NULL DEFAULT false,
  "applicability" text NOT NULL DEFAULT 'ENTERPRISE',
  "verification_status" text NOT NULL DEFAULT 'NOT_VERIFIED',
  "verified_at" date,
  "verification_notes" text NOT NULL,
  "source_url" text NOT NULL,
  "source_access_date" date NOT NULL,
  "notes" text,
  CONSTRAINT "standards_catalogue_source_class_check" CHECK ("source_class" IN ('STATUTORY_LAW','REGULATORY_REQUIREMENT','TREATY_OBLIGATION','ISO_STANDARD','NABH_ACCREDITATION','WHO_NORMATIVE_GUIDANCE','CONTRACTUAL_REQUIREMENT','INTERNAL_BEYU_POLICY','PROFESSIONAL_GUIDANCE','BEST_PRACTICE')),
  CONSTRAINT "standards_catalogue_status_check" CHECK ("catalogue_status" IN ('PUBLISHED','WITHDRAWN','SUPERSEDED','UNDER_DEVELOPMENT','GUIDANCE','UNKNOWN')),
  CONSTRAINT "standards_catalogue_applicability_check" CHECK ("applicability" IN ('ENTERPRISE','HEALTH_OS','ACTIVITY_TRIGGERED','POLICY_GUIDANCE')),
  CONSTRAINT "standards_catalogue_verification_check" CHECK ("verification_status" IN ('VERIFIED','PARTIALLY_VERIFIED','NOT_VERIFIED'))
);--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 2. Standards-specific obligation records (tenant-scoped).
-- ---------------------------------------------------------------------------
CREATE TABLE "compliance_standards_records" (
  "tenant_id" text NOT NULL REFERENCES "tenants"("id"),
  "standards_record_id" text PRIMARY KEY NOT NULL,
  "source_class" text NOT NULL,
  "issuing_organisation" text NOT NULL,
  "standard_or_framework_code" text NOT NULL,
  "official_title" text NOT NULL,
  "edition" text,
  "publication_date" date,
  "effective_date" date,
  "amendment_reference" text,
  "withdrawal_or_replacement_status" text NOT NULL DEFAULT 'UNKNOWN',
  "requirement_reference" text,
  "requirement_description" text,
  "legal_force_classification" text NOT NULL,
  "adoption_basis" text NOT NULL DEFAULT 'NOT_ADOPTED',
  "country_code" text NOT NULL DEFAULT 'TZ',
  "jurisdiction_code" text,
  "legal_entity_id" text REFERENCES "legal_entities"("id"),
  "facility_id" text,
  "sector_code" text,
  "business_activity_id" text,
  "applicability_status" text NOT NULL DEFAULT 'PENDING_REVIEW',
  "implementation_status" text NOT NULL DEFAULT 'NOT_ASSESSED',
  "responsible_department" text,
  "responsible_officer_id" text REFERENCES "users"("id"),
  "approver_id" text REFERENCES "users"("id"),
  "control_id" text REFERENCES "controls"("id"),
  "evidence_reference" text,
  "performance_indicator_id" text REFERENCES "metric_definitions"("code"),
  "audit_frequency" text,
  "last_assessed_at" timestamp with time zone,
  "next_review_at" date,
  "certification_or_accreditation_status" text NOT NULL DEFAULT 'NOT_CERTIFIED',
  "certificate_reference" text,
  "certificate_valid_until" date,
  "certification_verified_at" timestamp with time zone,
  "corrective_action_reference" text,
  "source_url" text NOT NULL,
  "source_access_date" date,
  "legal_or_technical_review_status" text NOT NULL DEFAULT 'NOT_REVIEWED',
  "change_history" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "obligation_id" text REFERENCES "compliance_obligations"("id"),
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "standards_records_source_class_check" CHECK ("source_class" IN ('STATUTORY_LAW','REGULATORY_REQUIREMENT','TREATY_OBLIGATION','ISO_STANDARD','NABH_ACCREDITATION','WHO_NORMATIVE_GUIDANCE','CONTRACTUAL_REQUIREMENT','INTERNAL_BEYU_POLICY','PROFESSIONAL_GUIDANCE','BEST_PRACTICE')),
  CONSTRAINT "standards_records_withdrawal_check" CHECK ("withdrawal_or_replacement_status" IN ('CURRENT','AMENDED','WITHDRAWN','SUPERSEDED','NOT_YET_IN_FORCE','UNKNOWN')),
  CONSTRAINT "standards_records_legal_force_check" CHECK ("legal_force_classification" IN ('LEGALLY_MANDATORY','REGULATOR_MANDATED','ACCREDITATION_REQUIRED','CERTIFICATION_REQUIRED','CONTRACTUALLY_REQUIRED','INTERNALLY_ADOPTED','RECOMMENDED_GUIDANCE','VOLUNTARY_IMPROVEMENT')),
  CONSTRAINT "standards_records_adoption_basis_check" CHECK ("adoption_basis" IN ('LAW','REGULATOR','TREATY','CONTRACT','INTERNAL_ADOPTION','CERTIFICATION_PURSUIT','VOLUNTARY','NOT_ADOPTED')),
  CONSTRAINT "standards_records_applicability_check" CHECK ("applicability_status" IN ('PENDING_REVIEW','APPLICABLE','NOT_APPLICABLE','CONDITIONALLY_APPLICABLE','UNDER_REVIEW')),
  CONSTRAINT "standards_records_implementation_check" CHECK ("implementation_status" IN ('NOT_ASSESSED','APPLICABLE_NOT_ADOPTED','ADOPTED_NOT_IMPLEMENTED','IMPLEMENTATION_IN_PROGRESS','INTERNAL_AUDIT_PENDING','READY_FOR_EXTERNAL_ASSESSMENT','CERTIFIED','CERTIFICATION_SUSPENDED','CERTIFICATION_EXPIRED','SUPERSEDED','NOT_APPLICABLE')),
  CONSTRAINT "standards_records_cert_status_check" CHECK ("certification_or_accreditation_status" IN ('NOT_CERTIFIED','NOT_ACCREDITED','NOT_APPLICABLE','INTERNAL_ALIGNMENT_ONLY','CERTIFICATE_VERIFIED','ACCREDITATION_VERIFIED','CERTIFICATION_SUSPENDED','CERTIFICATION_EXPIRED','ACCREDITATION_SUSPENDED','ACCREDITATION_EXPIRED')),
  CONSTRAINT "standards_records_review_status_check" CHECK ("legal_or_technical_review_status" IN ('NOT_REVIEWED','LEGAL_REVIEWED','TECHNICAL_REVIEWED','LEGAL_AND_TECHNICAL_REVIEWED','REVIEW_REJECTED')),
  CONSTRAINT "standards_records_verified_evidence_check" CHECK (NOT (("certification_or_accreditation_status" IN ('CERTIFICATE_VERIFIED','ACCREDITATION_VERIFIED'))) OR ("certificate_reference" IS NOT NULL AND "certification_verified_at" IS NOT NULL)),
  CONSTRAINT "standards_records_certified_consistency_check" CHECK (NOT ("implementation_status" = 'CERTIFIED') OR ("certification_or_accreditation_status" IN ('CERTIFICATE_VERIFIED','ACCREDITATION_VERIFIED')))
);--> statement-breakpoint

CREATE INDEX "compliance_standards_records_source_class_idx" ON "compliance_standards_records" USING btree ("source_class");--> statement-breakpoint

CREATE INDEX "compliance_standards_records_implementation_idx" ON "compliance_standards_records" USING btree ("implementation_status");--> statement-breakpoint

CREATE INDEX "compliance_standards_records_next_review_idx" ON "compliance_standards_records" USING btree ("next_review_at");--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 3. Crosswalk (PART 54): legal baseline <-> ISO <-> NABH <-> WHO <-> BEYU.
-- ---------------------------------------------------------------------------
CREATE TABLE "standards_crosswalk" (
  "id" text PRIMARY KEY NOT NULL,
  "tenant_id" text NOT NULL REFERENCES "tenants"("id"),
  "operational_domain" text NOT NULL,
  "legal_requirement" text NOT NULL,
  "iso_mapping" text,
  "nabh_mapping" text,
  "who_mapping" text,
  "standards_record_id" text REFERENCES "compliance_standards_records"("standards_record_id"),
  "beyu_policy_reference" text,
  "control_id" text REFERENCES "controls"("id"),
  "evidence_reference" text,
  "performance_indicator_id" text REFERENCES "metric_definitions"("code"),
  "owner_role" text,
  "verification_status" text NOT NULL DEFAULT 'MAPPING_UNVERIFIED',
  "notes" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "standards_crosswalk_domain_check" CHECK ("verification_status" IN ('MAPPING_UNVERIFIED','VERIFIED_BY_LEGAL','VERIFIED_BY_QUALITY','VERIFIED_BY_CLINICAL_GOVERNANCE'))
);--> statement-breakpoint

CREATE INDEX "standards_crosswalk_domain_idx" ON "standards_crosswalk" USING btree ("operational_domain");--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 4. Source-change monitoring (PART 59). NOELIA/HIVE may detect and recommend
--    only; closure always requires a human (requires_human_review is forced).
-- ---------------------------------------------------------------------------
CREATE TABLE "standards_change_monitor" (
  "id" text PRIMARY KEY NOT NULL,
  "tenant_id" text NOT NULL REFERENCES "tenants"("id"),
  "watch_code" text NOT NULL,
  "source_class" text NOT NULL,
  "detected_at" timestamp with time zone NOT NULL DEFAULT now(),
  "detection_channel" text NOT NULL DEFAULT 'MANUAL',
  "change_type" text NOT NULL,
  "previous_reference" text,
  "new_reference" text,
  "affected_entities" text,
  "affected_controls" text,
  "transition_deadline" date,
  "status" text NOT NULL DEFAULT 'DETECTED',
  "requires_human_review" boolean NOT NULL DEFAULT true,
  "detected_by" text,
  "reviewed_by" text,
  "review_decision" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "standards_change_monitor_source_class_check" CHECK ("source_class" IN ('STATUTORY_LAW','REGULATORY_REQUIREMENT','TREATY_OBLIGATION','ISO_STANDARD','NABH_ACCREDITATION','WHO_NORMATIVE_GUIDANCE','CONTRACTUAL_REQUIREMENT','INTERNAL_BEYU_POLICY','PROFESSIONAL_GUIDANCE','BEST_PRACTICE')),
  CONSTRAINT "standards_change_monitor_channel_check" CHECK ("detection_channel" IN ('MANUAL','NOELIA_HIVE','REGULATOR_FEED','CERTIFICATION_BODY','ACCREDITATION_BODY','PRESS_NOTICE')),
  CONSTRAINT "standards_change_monitor_change_type_check" CHECK ("change_type" IN ('REVISION','AMENDMENT','CORRIGENDUM','WITHDRAWAL','REPLACEMENT','NEW_PUBLICATION','STATUS_CONFIRMATION','NO_CHANGE')),
  CONSTRAINT "standards_change_monitor_status_check" CHECK ("status" IN ('DETECTED','AUTHENTICITY_VERIFIED','IMPACT_ASSESSED','LEGAL_REVIEW_PENDING','QUALITY_REVIEW_PENDING','APPROVED_FOR_REVALIDATION','APPLIED','REJECTED','NOT_ACTIONABLE')),
  CONSTRAINT "standards_change_monitor_human_review_check" CHECK ("requires_human_review" = true)
);--> statement-breakpoint

CREATE INDEX "standards_change_monitor_watch_idx" ON "standards_change_monitor" USING btree ("watch_code");--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 5. Tenant isolation: ENABLE + FORCE RLS, same predicate as every governed
--    tenant table (0001 kernel gate).
-- ---------------------------------------------------------------------------
ALTER TABLE "compliance_standards_records" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

ALTER TABLE "compliance_standards_records" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

DROP POLICY IF EXISTS compliance_standards_records_tenant_isolation ON "compliance_standards_records";--> statement-breakpoint

CREATE POLICY compliance_standards_records_tenant_isolation ON "compliance_standards_records" USING (tenant_id = ANY(beyu_tenant_ids()) OR beyu_global_scope()) WITH CHECK (tenant_id = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

ALTER TABLE "standards_crosswalk" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

ALTER TABLE "standards_crosswalk" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

DROP POLICY IF EXISTS standards_crosswalk_tenant_isolation ON "standards_crosswalk";--> statement-breakpoint

CREATE POLICY standards_crosswalk_tenant_isolation ON "standards_crosswalk" USING (tenant_id = ANY(beyu_tenant_ids()) OR beyu_global_scope()) WITH CHECK (tenant_id = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

ALTER TABLE "standards_change_monitor" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

ALTER TABLE "standards_change_monitor" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

DROP POLICY IF EXISTS standards_change_monitor_tenant_isolation ON "standards_change_monitor";--> statement-breakpoint

CREATE POLICY standards_change_monitor_tenant_isolation ON "standards_change_monitor" USING (tenant_id = ANY(beyu_tenant_ids()) OR beyu_global_scope()) WITH CHECK (tenant_id = ANY(beyu_tenant_ids()) OR beyu_global_scope());--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 6. Version-aware catalogue seed (OFFICIAL METADATA ONLY — no ISO text).
--    verification_notes state exactly what was checked, when, and on what
--    basis. Anything marked NOT_VERIFIED or PARTIALLY_VERIFIED must be
--    confirmed against the issuing body before reliance. Access date is
--    2026-12-02 for every row below (the date of this review).
-- ---------------------------------------------------------------------------
INSERT INTO "standards_catalogue" ("code","source_class","issuing_organisation","official_title","current_edition","amendment_reference","publication_date","transition_deadline","catalogue_status","certifiable","applicability","verification_status","verified_at","verification_notes","source_url","source_access_date") VALUES
('ISO-9001','ISO_STANDARD','ISO','Quality management systems — Requirements','ISO 9001:2026 (sixth edition)','Amendment 1:2024 content incorporated in the 2026 edition','2026-09-16','2029-09-30','PUBLISHED',true,'ENTERPRISE','VERIFIED','2026-12-02','Confirmed against official iso.org news (ISO launches update to the world’s most widely used quality management standard), accessed 2026-12-02: ISO 9001:2026 published 2026-09-16 (sixth edition), replacing ISO 9001:2015 and incorporating the 2024 climate-action amendment; three-year transition to 2029-09-30; accredited certification bodies expected ready by 2027-03-31 (TC 176 communications). Confirm the specific certificate and scope with the certification body before relying on any certification.','https://www.iso.org/management-system-standards.html','2026-12-02'),
('ISO-14001','ISO_STANDARD','ISO','Environmental management systems — Requirements with guidance for use','ISO 14001:2026 (fourth edition)','Amendment 1:2024 content incorporated in the 2026 edition','2026-04-15','2029-04-30','PUBLISHED',true,'ENTERPRISE','VERIFIED','2026-12-02','Confirmed against iso.org news (ISO 14001:2026 published – raising the bar for environmental performance), accessed 2026-12-02: fourth edition published 2026-04-15, replacing ISO 14001:2015; ISO 14001:2015 withdrawn; three-year transition to 2029-04-30; new section 6.3 on change management and strengthened section 4 context (pollution, natural resources, climate change, biodiversity).','https://www.iso.org/management-system-standards.html','2026-12-02'),
('ISO-37301','ISO_STANDARD','ISO','Compliance management systems — Requirements with guidance for use','ISO 37301:2021 (first edition, confirmed at review in 2026, stage 90.93)','ISO 37301:2021/Amd 1:2024 (climate action), free amendment','2021-04-01',NULL,'PUBLISHED',true,'ENTERPRISE','VERIFIED','2026-12-02','Confirmed against iso.org/standard/75080.html, accessed 2026-12-02: ISO 37301:2021 first edition (2021-04) is current; stage 90.93 International Standard confirmed 2026-08-03 at systematic review; ISO 37301:2021/Amd 1:2024 (climate action) is a free amendment; ISO 19600:2014 withdrawn; no successor edition published.','https://www.iso.org/standard/75080.html','2026-12-02'),
('ISO-31000','ISO_STANDARD','ISO','Risk management — Guidelines','ISO 31000:2018 (second edition)','Amendment 1:2024 (climate action) expected to apply','2018-02-01',NULL,'PUBLISHED',false,'ENTERPRISE','NOT_VERIFIED',NULL,'Widely reported as the current edition; NOT independently confirmed against iso.org in this review. Guidelines standard — not certifiable. Confirm current status on iso.org before reliance.','https://www.iso.org/management-system-standards.html','2026-12-02'),
('ISO-IEC-27001','ISO_STANDARD','ISO/IEC','Information security, cybersecurity and privacy protection — Information security management systems — Requirements','ISO/IEC 27001:2022 (third edition)','ISO/IEC 27001:2022/Amd 1:2024 (climate action, published 2024-02)','2022-10-25',NULL,'PUBLISHED',true,'ENTERPRISE','PARTIALLY_VERIFIED','2026-12-02','ISO/IEC 27001:2022 current; Amendment 1:2024 adds climate consideration to clauses 4.1/4.2; transition from 2013 edition closed 2025-10-31. No ISO/IEC 27001:2026 edition exists as of 2026-12; ISO/IEC 27000:2026 (vocabulary) published 2026-07 does not change requirements. Confirm on iso.org/iso.org/IEC catalogue before reliance.','https://www.iso.org/standard/27001','2026-12-02'),
('ISO-22301','ISO_STANDARD','ISO','Security and resilience — Business continuity management systems — Requirements','ISO 22301:2019 (second edition)','ISO 22301:2019/Amd 1:2024 (climate action)','2019-10-30',NULL,'PUBLISHED',true,'ENTERPRISE','PARTIALLY_VERIFIED','2026-12-02','Current published requirements edition with Amendment 1:2024; a revision is in development at committee stage but is NOT the current standard. Confirm on iso.org before reliance.','https://www.iso.org/management-system-standards.html','2026-12-02'),
('ISO-45001','ISO_STANDARD','ISO','Occupational health and safety management systems — Requirements with guidance for use','ISO 45001:2018 (first edition)','ISO 45001:2018/Amd 1:2024 (climate action, published 2024-02)','2018-03-12',NULL,'PUBLISHED',true,'ENTERPRISE','PARTIALLY_VERIFIED','2026-12-02','Current published requirements edition; revised edition at ISO/DIS 45001 stage and must NOT be treated as published. ISO 45001 replaces OHSAS 18001. Confirm on iso.org before reliance.','https://www.iso.org/standard/45001','2026-12-02'),
('ISO-19011','ISO_STANDARD','ISO','Guidelines for auditing management systems','ISO 19011:2026 (fourth edition)',NULL,'2026-05-27',NULL,'PUBLISHED',false,'ENTERPRISE','PARTIALLY_VERIFIED','2026-12-02','Fourth edition published 2026-05-27, cancelling/replacing ISO 19011:2018 same day; guidance (not certifiable); no transition period; adds remote/hybrid auditing guidance. Confirm on iso.org before reliance.','https://www.iso.org/management-system-standards.html','2026-12-02'),
('ISO-IEC-42001','ISO_STANDARD','ISO/IEC','Information technology — Artificial intelligence — Management system','ISO/IEC 42001:2023 (first edition, stage 60.60)',NULL,'2023-12-18',NULL,'PUBLISHED',true,'ENTERPRISE','PARTIALLY_VERIFIED','2026-12-02','First edition published 2023-12-18; stage 60.60; no amendment or revision registered as of 2026-10 (per ISO catalogue snapshots quoted by secondary sources). The only certifiable member of the ISO/IEC 42000 series. Confirm on iso.org before reliance.','https://www.iso.org/management-system-standards.html','2026-12-02'),
('ISO-26000','ISO_STANDARD','ISO','Social responsibility — Guidance','ISO 26000:2010','Amendment 1:2024 (climate action) expected to apply','2010-11-01',NULL,'PUBLISHED',false,'ENTERPRISE','NOT_VERIFIED',NULL,'Widely reported as current edition; NOT independently confirmed against iso.org in this review. Guidance standard — explicitly not certifiable. Confirm on iso.org before reliance.','https://www.iso.org/management-system-standards.html','2026-12-02'),
('ISO-22000','ISO_STANDARD','ISO','Food safety management systems — Requirements for any organization in the food chain','ISO 22000:2018 (second edition)','ISO 22000:2018/Amd 1:2024 (climate action)','2018-06-19',NULL,'PUBLISHED',true,'ACTIVITY_TRIGGERED','PARTIALLY_VERIFIED','2026-12-02','Current edition reported confirmed 2023 with Amendment 1:2024 on climate action; ISO 9001/14001 conversations must not drag food safety into them. Confirm on iso.org before reliance.','https://www.iso.org/management-system-standards.html','2026-12-02'),
('ISO-50001','ISO_STANDARD','ISO','Energy management systems — Requirements with guidance for use','ISO 50001:2018 (second edition)','Amendment 1:2024 (climate action) expected to apply','2018-08-21',NULL,'PUBLISHED',true,'ACTIVITY_TRIGGERED','NOT_VERIFIED',NULL,'Widely reported as current edition; NOT independently confirmed against iso.org in this review. Confirm on iso.org before reliance.','https://www.iso.org/management-system-standards.html','2026-12-02'),
('ISO-37001','ISO_STANDARD','ISO','Anti-bribery management systems — Requirements with guidance for use','ISO 37001:2025 (second edition)','ISO 37001:2016 and its Amd 1:2024 withdrawn; climate content incorporated in 2025 edition','2025-02-01','2027-02-28','PUBLISHED',true,'ACTIVITY_TRIGGERED','PARTIALLY_VERIFIED','2026-12-02','Second edition published 2025-02 cancelling/replacing ISO 37001:2016 (stage 95.99); IAF MD 30:2025 transition ends 2027-02-28; initial certification/recertification to 2025 edition only from 2026-08-31. Confirm on iso.org and with the certification body before reliance.','https://www.iso.org/management-system-standards.html','2026-12-02'),
('ISO-37002','ISO_STANDARD','ISO','Whistleblowing management systems — Guidelines','ISO 37002:2021 (first edition)','Amendment 1:2024 (climate action) expected to apply','2021-06-01',NULL,'PUBLISHED',false,'ACTIVITY_TRIGGERED','NOT_VERIFIED',NULL,'Widely reported as current edition; NOT independently confirmed against iso.org in this review. Guidelines — not certifiable. Confirm on iso.org before reliance.','https://www.iso.org/management-system-standards.html','2026-12-02'),
('ISO-45003','ISO_STANDARD','ISO','Occupational health and safety management — Psychological health and safety at work — Guidelines for managing psychosocial risks','ISO 45003:2021','Amendment 1:2024 (climate action) expected to apply','2021-06-01',NULL,'PUBLISHED',false,'ACTIVITY_TRIGGERED','NOT_VERIFIED',NULL,'Widely reported as current edition; NOT independently confirmed against iso.org in this review. Guidelines — not certifiable. Confirm on iso.org before reliance.','https://www.iso.org/management-system-standards.html','2026-12-02'),
('ISO-20400','ISO_STANDARD','ISO','Sustainable procurement — Guidance','ISO 20400:2017',NULL,'2017-04-01',NULL,'PUBLISHED',false,'ACTIVITY_TRIGGERED','NOT_VERIFIED',NULL,'Widely reported as current edition; NOT independently confirmed against iso.org in this review. Guidance — not certifiable. Confirm on iso.org before reliance.','https://www.iso.org/management-system-standards.html','2026-12-02'),
('ISO-55001','ISO_STANDARD','ISO','Asset management — Asset management system — Requirements','ISO 55001:2024 (second edition)',NULL,'2024-07-17',NULL,'PUBLISHED',true,'ACTIVITY_TRIGGERED','PARTIALLY_VERIFIED','2026-12-02','Second edition published 2024-07 cancelling/replacing ISO 55001:2014 (technically revised, harmonised structure). Confirmed against the published ISO 55001:2024 document preview. Confirm stage on iso.org before reliance.','https://cdn.standards.iteh.ai/samples/83054/377bcfc492d34363a3338dbc4bfb2704/ISO-55001-2024.pdf','2026-12-02'),
('ISO-41001','ISO_STANDARD','ISO','Facility management — Management systems — Requirements with guidance for use','ISO 41001:2018','Amendment 1:2024 (climate action) expected to apply','2018-10-29',NULL,'PUBLISHED',true,'ACTIVITY_TRIGGERED','NOT_VERIFIED',NULL,'Widely reported as current edition; NOT independently confirmed against iso.org in this review. Confirm on iso.org before reliance.','https://www.iso.org/management-system-standards.html','2026-12-02'),
('ISO-IEC-27701','ISO_STANDARD','ISO/IEC','Security techniques — Extension to ISO/IEC 27001 and ISO/IEC 27002 for privacy information management — Requirements and guidelines','ISO/IEC 27701:2025 (second edition, standalone PIMS)',NULL,'2025-10-14',NULL,'PUBLISHED',true,'ACTIVITY_TRIGGERED','PARTIALLY_VERIFIED','2026-12-02','Second edition published 2025-10-14 as a standalone requirements standard, replacing the 2019 edition (withdrawn); ANAB-accredited certification transition reported to 2027-07-30. Scope and applicability to controller/processor roles must be assessed before certification pursuit. Confirm on iso.org before reliance.','https://www.iso.org/management-system-standards.html','2026-12-02'),
('ISO-7101','ISO_STANDARD','ISO','Healthcare organization management — Management systems for quality in healthcare organizations — Requirements','ISO 7101:2023 (first edition, stage 60.60)',NULL,'2023-10-03',NULL,'PUBLISHED',true,'HEALTH_OS','VERIFIED','2026-12-02','Confirmed against iso.org/standard/81647.html, accessed 2026-12-02: ISO 7101:2023 first edition (2023-10), stage 60.60, ISO/TC 304 Healthcare organization management; the current published edition; healthcare-specific quality-management requirements.','https://www.iso.org/standard/81647.html','2026-12-02'),
('ISO-15189','ISO_STANDARD','ISO','Medical laboratories — Requirements for quality and competence','ISO 15189:2022 (fourth edition)',NULL,'2022-12-01',NULL,'PUBLISHED',true,'HEALTH_OS','PARTIALLY_VERIFIED','2026-12-02','Fourth edition published 2022-12; cancelled/replaced ISO 15189:2012; absorbed ISO 22870 (point-of-care testing, withdrawn); 2012→2022 transition closed 2025-12-06. Apply ONLY where a medical laboratory or applicable point-of-care testing activity exists. Confirm current stage on iso.org before reliance.','https://committee.iso.org/standard/15189','2026-12-02'),
('ISO-13485','ISO_STANDARD','ISO','Medical devices — Quality management systems — Requirements for regulatory purposes','ISO 13485:2016 (third edition)',NULL,'2016-03-01',NULL,'PUBLISHED',true,'HEALTH_OS','NOT_VERIFIED',NULL,'The prompt and the ISO source reviewed for it indicate ISO 13485:2016 remains the confirmed published edition; NOT independently confirmed against iso.org in this review. Apply ONLY where activities fall within the medical-device scope (design/production/installation/servicing). Confirm on iso.org before reliance.','https://www.iso.org/standard/13485','2026-12-02'),
('ISO-35001','ISO_STANDARD','ISO','Biorisk management for laboratories and other related organisations — Requirements','ISO 35001:2019',NULL,'2019-03-01',NULL,'PUBLISHED',true,'HEALTH_OS','NOT_VERIFIED',NULL,'Cited in the task as a current edition for biorisk management; NOT independently confirmed against iso.org in this review. Apply ONLY to laboratories and operations with biological-risk exposure. Confirm on iso.org before reliance.','https://www.iso.org/management-system-standards.html','2026-12-02'),
('NABH-HOSP-6E','NABH_ACCREDITATION','NABH (Quality Council of India)','NABH Hospital Accreditation Standards, 6th Edition','6th Edition (January 2025), effective 2025-01-01',NULL,'2025-01-01',NULL,'PUBLISHED',true,'HEALTH_OS','VERIFIED','2026-12-02','Confirmed by reading the official NABH 6th Edition document (portal.nabh.co …/NABH%20Hospital%20Accreditation%20Standard%206th%20Edition%20January%202025.pdf), accessed 2026-12-02: effective 2025-01-01; applies to any operating HCO with more than 50 sanctioned inpatient beds, whole organisation; ten chapters AAC, COP, MOM, PRE, IPC, PSQ, ROM, FMS, HRM, IMS; 639 objective elements (105 Core mandatory each assessment; 457 Commitment at final assessment; 60 Achievement at surveillance; 17 Excellence at reaccreditation); ISBN 978-81-965264-9-8; ISQua EEA accredited programme; NABH certificates valid four years. Objective-element text is copyrighted — not reproduced; NABH is not Tanzanian law; confirm programme eligibility with NABH per facility before reliance.','https://portal.nabh.co/images/Standards/NABH%20Hospital%20Accreditation%20Standard%206th%20Edition%20January%202025.pdf','2026-12-02'),
('WHO-GPSAP-2021','WHO_NORMATIVE_GUIDANCE','WHO','Global Patient Safety Action Plan 2021–2030: towards eliminating avoidable harm in health care','2021 (first and current edition)',NULL,'2021-08-03',NULL,'GUIDANCE',false,'HEALTH_OS','VERIFIED','2026-12-02','Published 2021-08-03; ISBN 978-92-4-003270-5; developed in response to WHA72.6; adopted by WHA74; seven strategic objectives/35 strategies; based on seven guiding principles; monitoring framework with core and advanced indicators. WHO guidance — not Tanzanian legislation; legal status and domestic implementation assessed separately.','https://www.who.int/publications/i/item/9789240032705','2026-12-02'),
('WHO-IPC-GAPMF-2024','WHO_NORMATIVE_GUIDANCE','WHO','Global action plan and monitoring framework on infection prevention and control (IPC), 2024–2030','2024 (first edition)',NULL,'2024-05-27',NULL,'GUIDANCE',false,'HEALTH_OS','VERIFIED','2026-12-02','Adopted by WHA77 (May 2024) via Decision WHA77(9); implements the WHO Global Strategy on IPC (2023); eight strategic directions; actions, indicators and targets at global/national/subnational/facility level; eight national + four facility core targets. WHO guidance — not Tanzanian legislation; legal status and domestic implementation assessed separately.','https://www.who.int/teams/integrated-health-services/infection-prevention-control/draft-global-action-plan-and-monitoring-framework-on-ipc/','2026-12-02'),
('WHO-MEDWITHOUTHARM-2017','WHO_NORMATIVE_GUIDANCE','WHO','Medication Without Harm — third WHO Global Patient Safety Challenge','2017 (ongoing initiative; strategic framework updated with WHO guidance)',NULL,'2017-03-29',NULL,'GUIDANCE',false,'HEALTH_OS','VERIFIED','2026-12-02','Launched 2017-03-29 at the Second Global Ministerial Patient Safety Summit (Bonn); aims to reduce severe avoidable medication-related harm by 50% globally in five years; three priority action areas (high-risk situations, polypharmacy, transitions of care); four domains (patients & public, health care professionals, medicines, systems & practices). WHO guidance — not Tanzanian legislation; legal status and domestic implementation assessed separately.','https://www.who.int/initiatives/medication-without-harm','2026-12-02'),
('WHO-WASH-GFA-2024','WHO_NORMATIVE_GUIDANCE','WHO/UNICEF','Universal water, sanitation, hygiene, waste and electricity services in all health care facilities to achieve quality care — Global Framework for Action 2024–2030','2024 (first edition)',NULL,'2024-06-22',NULL,'GUIDANCE',false,'HEALTH_OS','VERIFIED','2026-12-02','Published 2024-06-22; ISBN 978-92-4-009536-6 (electronic) / 978-92-4-009537-3 (print); WHO/UNICEF; provides the operational roadmap implementing UNGA resolution A/78/L.14 (2023); covers water, sanitation, hygiene, health care waste, electricity and climate resilience. WHO/UNICEF guidance — not Tanzanian legislation; legal status and domestic implementation assessed separately.','https://www.who.int/publications/i/item/9789240095366','2026-12-02')
ON CONFLICT ("code") DO NOTHING;--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 7. The SEVEN separate HEALTH_OS Quality, Standards & Accreditation metrics.
--    Deliberately never combined. A definition exists without a value: until
--    real assessments exist, the values are NOT_ASSESSED and every surface
--    must render exactly that. Authority status AUTHORITATIVE applies to the
--    definition (owner, source of truth, calculation), never to a fabricated
--    measurement.
-- ---------------------------------------------------------------------------
INSERT INTO "metric_definitions" ("code","name","definition","domain","source_of_truth","owner_role","calculation","period","unit","version","authority_status") VALUES
('QS-LEGAL-COMPLIANCE','Legal compliance (domestic and international legal obligations)','Share of assessed legal-layer obligations (STATUTORY_LAW, REGULATORY_REQUIREMENT, TREATY_OBLIGATION) whose latest assessment state is COMPLIANT, per legal entity and facility. Excludes ISO, NABH, WHO and internal-policy records by construction.','COMPLIANCE','compliance_assessments (latest per obligation) joined to compliance_obligations and compliance_standards_records filtered to legal source classes','CHIEF_RISK_COMPLIANCE','COUNT(latest=COMPLIANT legal) / NULLIF(COUNT(assessed legal),0)','MONTHLY','PERCENT','1.0.0','AUTHORITATIVE'),
('QS-ISO-IMPLEMENTATION','ISO implementation (internal implementation only)','Share of ISO standards records assessed APPLICABLE and ADOPTED that have reached IMPLEMENTATION_IN_PROGRESS or beyond, EXCLUDING anything implying certification. Internal alignment is never certification.','COMPLIANCE','compliance_standards_records where source_class=ISO_STANDARD','QUALITY_MANAGER','COUNT(implementation_status IN (IMPLEMENTATION_IN_PROGRESS, INTERNAL_AUDIT_PENDING, READY_FOR_EXTERNAL_ASSESSMENT, CERTIFIED)) / NULLIF(COUNT(assessed applicable adopted ISO records),0)','MONTHLY','PERCENT','1.0.0','AUTHORITATIVE'),
('QS-ISO-CERTIFICATION','ISO certification (independently verified only)','Count of ISO standards records with certification_or_accreditation_status = CERTIFICATE_VERIFIED (valid certificate, appropriately accredited body, verified by BEYU). Internal implementation never increments this metric.','COMPLIANCE','compliance_standards_records where source_class=ISO_STANDARD AND certification_or_accreditation_status=CERTIFICATE_VERIFIED','QUALITY_MANAGER','COUNT(CERTIFICATE_VERIFIED)','MONTHLY','COUNT','1.0.0','AUTHORITATIVE'),
('QS-NABH-READINESS','NABH accreditation readiness','Objective-element coverage/closure for facilities ELIGIBLE for an NABH programme and pursuing accreditation (gap assessment reference). NOT applicable to facilities outside the programme scope; NOT a claim of accreditation.','HEALTH','HEALTH_OS NABH gap assessments (health.nabh_assessment_events) per facility','HEALTH_OS_QUALITY_LEAD','closed_objective_elements / NULLIF(applicable_objective_elements,0) per facility','MONTHLY','PERCENT','1.0.0','AUTHORITATIVE'),
('QS-NABH-STATUS','NABH accreditation status','Count of facilities with an independently verified CURRENT NABH accreditation decision and certificate for the applicable programme and edition. Never self-awarded.','HEALTH','compliance_standards_records where source_class=NABH_ACCREDITATION AND certification_or_accreditation_status=ACCREDITATION_VERIFIED','HEALTH_OS_QUALITY_LEAD','COUNT(ACCREDITATION_VERIFIED facilities)','MONTHLY','COUNT','1.0.0','AUTHORITATIVE'),
('QS-WHO-ADOPTION','WHO guidance adoption','Share of mapped WHO frameworks/publications with a RECORDED domestic adoption decision through approved clinical/governance processes (adopted, partially adopted or deliberately not adopted with reasons). WHO status is NEVER represented as Tanzanian law.','HEALTH','compliance_standards_records where source_class=WHO_NORMATIVE_GUIDANCE; adoption decision recorded in change_history/review status','CLINICAL_GOVERNANCE_COMMITTEE','COUNT(adoption_basis IS NOT NULL AND legal_or_technical_review_status != NOT_REVIEWED) / NULLIF(COUNT(applicable WHO records),0)','MONTHLY','PERCENT','1.0.0','AUTHORITATIVE'),
('QS-INTERNAL-POLICY','Internal BEYU policy compliance','Share of internal policy obligations (INTERNAL_BEYU_POLICY) whose latest assessment is COMPLIANT. Internal policy compliance is distinct from legal, ISO, NABH and WHO statuses.','COMPLIANCE','compliance_assessments joined to compliance_standards_records where source_class=INTERNAL_BEYU_POLICY','CHIEF_RISK_COMPLIANCE','COUNT(latest=COMPLIANT internal policy) / NULLIF(COUNT(assessed internal policy),0)','MONTHLY','PERCENT','1.0.0','AUTHORITATIVE')
ON CONFLICT ("code") DO NOTHING;--> statement-breakpoint
