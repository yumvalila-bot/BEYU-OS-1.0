-- 0103: persist the tax-event authority reference (mandate §6/§10).
--
-- 0102 made an explicit authority reference the lawful alternative to a
-- versioned rate rule (REQUIRES_AUTHORITY otherwise) but never persisted the
-- citation — a genuine audit-lineage gap. This additive migration stores it on
-- the obligation row and extends the immutable-identity guard to freeze it
-- like every other identity field: a correction is a superseding event, never
-- an edit. Additive, reversible (DROP COLUMN), no data rewritten.

ALTER TABLE "tax_events" ADD COLUMN IF NOT EXISTS "authority_ref" text;--> statement-breakpoint
COMMENT ON COLUMN "tax_events"."authority_ref" IS 'Explicit human authority citation used when no versioned rate rule determined this obligation. Frozen by the identity guard; REQUIRES_AUTHORITY remains the answer when neither rule nor authority exists.';--> statement-breakpoint
CREATE OR REPLACE FUNCTION beyu_guard_event_row_mutation() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION '% % cannot be deleted, the lineage is append-only', TG_TABLE_NAME, OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_TABLE_NAME = 'business_events' THEN
    IF ROW(OLD.id, OLD.tenant_id, OLD.legal_entity_id, OLD.jurisdiction_code, OLD.subnational_jurisdiction,
           OLD.source_system, OLD.source_record_id, OLD.event_type, OLD.event_classification,
           OLD.event_date, OLD.accounting_date, OLD.tax_point_date, OLD.currency, OLD.amount_exact,
           OLD.idempotency_key, OLD.evidence_document_ids, OLD.approval_ref, OLD.delegation_ref,
           OLD.supersedes_event_id, OLD.created_by, OLD.audit_ref, OLD.created_at)
      IS DISTINCT FROM
      ROW(NEW.id, NEW.tenant_id, NEW.legal_entity_id, NEW.jurisdiction_code, NEW.subnational_jurisdiction,
           NEW.source_system, NEW.source_record_id, NEW.event_type, NEW.event_classification,
           NEW.event_date, NEW.accounting_date, NEW.tax_point_date, NEW.currency, NEW.amount_exact,
           NEW.idempotency_key, NEW.evidence_document_ids, NEW.approval_ref, NEW.delegation_ref,
           NEW.supersedes_event_id, NEW.created_by, NEW.audit_ref, NEW.created_at) THEN
      RAISE EXCEPTION 'business event % identity and amounts are immutable, record a superseding event', OLD.id
        USING ERRCODE = 'restrict_violation';
    END IF;
  ELSIF TG_TABLE_NAME = 'tax_events' THEN
    IF ROW(OLD.id, OLD.tenant_id, OLD.business_event_id, OLD.legal_entity_id, OLD.jurisdiction_code,
           OLD.subnational_jurisdiction, OLD.tax_registration_ref, OLD.tax_type, OLD.taxable_event_classification,
           OLD.tax_point_date, OLD.reporting_period_ref, OLD.tax_base_exact, OLD.rate_rule_id, OLD.rate_rule_version,
           OLD.tax_amount_exact, OLD.currency, OLD.exemption_relief_basis, OLD.withholding_ref, OLD.certificate_ref,
           OLD.assessment_ref, OLD.return_ref, OLD.payment_ref, OLD.authority_ref, OLD.idempotency_key,
           OLD.supersedes_tax_event_id, OLD.created_by, OLD.audit_ref, OLD.created_at)
      IS DISTINCT FROM
      ROW(NEW.id, NEW.tenant_id, NEW.business_event_id, NEW.legal_entity_id, NEW.jurisdiction_code,
           NEW.subnational_jurisdiction, NEW.tax_registration_ref, NEW.tax_type, NEW.taxable_event_classification,
           NEW.tax_point_date, NEW.reporting_period_ref, NEW.tax_base_exact, NEW.rate_rule_id, NEW.rate_rule_version,
           NEW.tax_amount_exact, NEW.currency, NEW.exemption_relief_basis, NEW.withholding_ref, NEW.certificate_ref,
           NEW.assessment_ref, NEW.return_ref, NEW.payment_ref, NEW.authority_ref, NEW.idempotency_key,
           NEW.supersedes_tax_event_id, NEW.created_by, NEW.audit_ref, NEW.created_at) THEN
      RAISE EXCEPTION 'tax event % identity and amounts are immutable, record a superseding tax event', OLD.id
        USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  IF NEW.version < OLD.version THEN
    RAISE EXCEPTION '% % version cannot decrease', TG_TABLE_NAME, OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
