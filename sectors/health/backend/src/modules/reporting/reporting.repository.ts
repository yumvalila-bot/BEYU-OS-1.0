import { Injectable } from "@nestjs/common";
import { BaseRepository } from "../../common/db/base.repository";
import { DbConnection } from "../identity/db-connection";

type Tx = DbConnection;

/** Deterministic, tenant/facility-scoped aggregations. No official form identifiers are embedded. */
@Injectable()
export class ReportingRepository extends BaseRepository {
  tenant(): string {
    return this.tenantContext.tenantId();
  }
  actor(): string | null {
    return this.actorId();
  }
  facility(): string | null {
    return this.tenantContext.current()?.facilityId ?? null;
  }
  permissions(): string[] {
    return this.tenantContext.current()?.permissions ?? [];
  }
  correlation(): string {
    return this.correlationId();
  }

  opdHeadcount(start: string, end: string, tx?: Tx, facility?: string | null) {
    const sql = `SELECT COUNT(*) AS total_visits, COUNT(DISTINCT e.patient_id) AS unique_patients,
      COUNT(*) FILTER (WHERE p.sex='male' AND p.dob IS NOT NULL AND EXTRACT(YEAR FROM AGE(e.started_at,p.dob))<5) AS male_u5,
      COUNT(*) FILTER (WHERE p.sex='female' AND p.dob IS NOT NULL AND EXTRACT(YEAR FROM AGE(e.started_at,p.dob))<5) AS female_u5,
      COUNT(*) FILTER (WHERE p.sex='male' AND p.dob IS NOT NULL AND EXTRACT(YEAR FROM AGE(e.started_at,p.dob))>=5) AS male_5plus,
      COUNT(*) FILTER (WHERE p.sex='female' AND p.dob IS NOT NULL AND EXTRACT(YEAR FROM AGE(e.started_at,p.dob))>=5) AS female_5plus,
      COUNT(*) FILTER (WHERE p.dob IS NULL) AS unknown_age,
      COUNT(*) FILTER (WHERE p.sex IS NULL OR p.sex NOT IN ('male','female')) AS unknown_sex,
      COUNT(*) FILTER (WHERE e.disposition='referred') AS referrals_out,
      COUNT(*) FILTER (WHERE e.disposition='admitted') AS admissions,
      COUNT(*) FILTER (WHERE e.disposition='died') AS deaths
      FROM health.encounters e JOIN health.patients p ON p.patient_id=e.patient_id AND p.tenant_id=e.tenant_id
      WHERE e.tenant_id=$1 AND e.kind IN ('ambulatory','emergency') AND e.status='completed' AND e.started_at >= $2::date AND e.started_at < $3::date
        AND ($4::uuid IS NULL OR e.facility_id=$4::uuid) AND e.voided_at IS NULL`;
    const run = (c: Tx) =>
      c
        .query(sql, [this.tenant(), start, end, facility ?? null])
        .then((r) => r[0] ?? null);
    return tx ? run(tx) : this.withIsolation(run);
  }

  labVolume(start: string, end: string, tx?: Tx, facility?: string | null) {
    const sql = `SELECT lt.code, lt.name, COUNT(*) AS total, COUNT(*) FILTER (WHERE loi.abnormal_flag IN ('low','high','critical_low','critical_high')) AS abnormal
      FROM health.lab_order_items loi JOIN health.lab_tests lt ON lt.test_id=loi.test_id JOIN health.lab_orders lo ON lo.order_id=loi.order_id
      WHERE lo.tenant_id=$1 AND loi.status='completed' AND loi.result_entered_at >= $2::date AND loi.result_entered_at < $3::date
        AND ($4::uuid IS NULL OR lo.facility_id=$4::uuid) AND loi.voided_at IS NULL GROUP BY lt.code,lt.name ORDER BY total DESC`;
    const run = (c: Tx) =>
      c.query(sql, [this.tenant(), start, end, facility ?? null]);
    return tx ? run(tx) : this.withIsolation(run);
  }

  imagingVolume(start: string, end: string, tx?: Tx, facility?: string | null) {
    const sql = `SELECT modality, COUNT(*) AS total FROM health.imaging_orders WHERE tenant_id=$1 AND status IN ('preliminary','final')
      AND completed_at >= $2::date AND completed_at < $3::date AND ($4::uuid IS NULL OR facility_id=$4::uuid) AND voided_at IS NULL GROUP BY modality ORDER BY total DESC`;
    const run = (c: Tx) =>
      c.query(sql, [this.tenant(), start, end, facility ?? null]);
    return tx ? run(tx) : this.withIsolation(run);
  }

  pharmacyDispenses(
    start: string,
    end: string,
    tx?: Tx,
    facility?: string | null,
  ) {
    const sql = `SELECT i.sku,i.name,SUM(d.qty) AS total_qty,COUNT(*) AS dispense_events FROM health.dispenses d JOIN health.pharmacy_items i ON i.item_id=d.item_id
      WHERE d.tenant_id=$1 AND d.status='dispensed' AND d.dispensed_at >= $2::date AND d.dispensed_at < $3::date
        AND ($4::uuid IS NULL OR d.facility_id=$4::uuid) AND d.voided_at IS NULL GROUP BY i.sku,i.name ORDER BY total_qty DESC`;
    const run = (c: Tx) =>
      c.query(sql, [this.tenant(), start, end, facility ?? null]);
    return tx ? run(tx) : this.withIsolation(run);
  }

  ambulanceVolume(
    start: string,
    end: string,
    tx?: Tx,
    facility?: string | null,
  ) {
    const sql = `SELECT priority,COUNT(*) FILTER (WHERE status='delivered') AS delivered,COUNT(*) FILTER (WHERE status='cancelled') AS cancelled,
      COUNT(*) FILTER (WHERE status='no_transport') AS no_transport FROM health.ambulance_requests WHERE tenant_id=$1 AND created_at >= $2::date AND created_at < $3::date
        AND ($4::uuid IS NULL OR facility_id=$4::uuid) AND voided_at IS NULL GROUP BY priority`;
    const run = (c: Tx) =>
      c.query(sql, [this.tenant(), start, end, facility ?? null]);
    return tx ? run(tx) : this.withIsolation(run);
  }

  listReports(start: string, end: string, tx?: Tx) {
    const sql = `SELECT report_id,period_start,period_end,book_code,submitted_at,submitted_by,file_ref,status,workflow_status,submission_mode,facility_id,jurisdiction,created_at
      FROM health.mtuha_reports WHERE tenant_id=$1 AND period_start >= $2 AND period_end <= $3 AND ($4::uuid IS NULL OR facility_id=$4::uuid) AND voided_at IS NULL ORDER BY period_start DESC`;
    const run = (c: Tx) =>
      c.query(sql, [this.tenant(), start, end, this.facility()]);
    return tx ? run(tx) : this.withIsolation(run);
  }

  recordReport(input: Record<string, unknown>, tx?: Tx) {
    const sql = `INSERT INTO health.mtuha_reports (tenant_id,entity_code,country_code,period_start,period_end,book_code,status,file_ref,submitted_by,submitted_at,created_by,updated_by,correlation_id,facility_id,jurisdiction,workflow_status,submission_mode)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,CASE WHEN $7='submitted' THEN now() ELSE NULL END,$9,$9,$10,$11,$12,$13,$14) RETURNING *`;
    const params = [
      this.tenant(),
      this.tenantContext.current()?.entityCode ?? null,
      this.tenantContext.current()?.countryCode ?? null,
      input.period_start,
      input.period_end,
      input.book_code ?? null,
      input.status ?? "generated",
      input.file_ref ?? null,
      this.actor(),
      this.correlation(),
      input.facility_id ?? this.facility(),
      input.jurisdiction ?? "UNSPECIFIED",
      input.workflow_status ?? input.status ?? "generated",
      input.submission_mode ?? "none",
    ];
    const run = (c: Tx) => c.query(sql, params).then((r) => r[0]);
    return tx ? run(tx) : this.withIsolation(run);
  }

  async findSnapshot(id: string, tx: Tx, lock = false) {
    const rows = await tx.query(
      `SELECT * FROM health.mtuha_reports WHERE report_id=$1 AND tenant_id=$2 AND voided_at IS NULL${lock ? " FOR UPDATE" : ""}`,
      [id, this.tenant()],
    );
    return rows[0] ?? null;
  }
  async findKey(key: string, tx: Tx) {
    const rows = await tx.query(
      `SELECT * FROM health.mtuha_reports WHERE report_key=$1 AND tenant_id=$2 AND voided_at IS NULL`,
      [key, this.tenant()],
    );
    return rows[0] ?? null;
  }
  async snapshot(input: Record<string, unknown>, tx: Tx) {
    const rows = await tx.query(
      `INSERT INTO health.mtuha_reports (tenant_id,entity_code,country_code,facility_id,jurisdiction,period_start,period_end,workflow_status,report_key,snapshot,snapshot_hash,prepared_by,amendment_of,amendment_reason,validation,created_by,updated_by,correlation_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,'draft',$8,$9::jsonb,$10,$11,$12,$13,$14::jsonb,$11,$11,$15)
      ON CONFLICT (tenant_id,report_key) WHERE report_key IS NOT NULL DO NOTHING RETURNING *`,
      [
        this.tenant(),
        this.tenantContext.current()?.entityCode ?? null,
        this.tenantContext.current()?.countryCode ?? null,
        input.facility_id ?? null,
        input.jurisdiction,
        input.period_start,
        input.period_end,
        input.report_key,
        JSON.stringify(input.snapshot),
        input.snapshot_hash,
        this.actor(),
        input.amendment_of ?? null,
        input.amendment_reason ?? null,
        JSON.stringify(input.validation ?? []),
        this.correlation(),
      ],
    );
    return rows[0] ?? null;
  }
  async transition(
    id: string,
    to: string,
    tx: Tx,
    extra: { file_ref?: string; submission_mode?: string } = {},
  ) {
    const rows = await tx.query(
      `UPDATE health.mtuha_reports SET workflow_status=$3,status=CASE WHEN $3 IN ('submitted','acknowledged') THEN $3 ELSE status END,
      reviewed_by=CASE WHEN $3='under_review' THEN $4 ELSE reviewed_by END,
      approved_by=CASE WHEN $3='approved' THEN $4 ELSE approved_by END,approved_at=CASE WHEN $3='approved' THEN now() ELSE approved_at END,
      locked_by=CASE WHEN $3='locked' THEN $4 ELSE locked_by END,locked_at=CASE WHEN $3='locked' THEN now() ELSE locked_at END,
      file_ref=COALESCE($5,file_ref),submission_mode=COALESCE($6,submission_mode),submitted_by=CASE WHEN $3='submitted' THEN $4 ELSE submitted_by END,
      submitted_at=CASE WHEN $3='submitted' THEN now() ELSE submitted_at END,updated_by=$4,updated_at=now(),correlation_id=$7
      WHERE report_id=$1 AND tenant_id=$2 AND voided_at IS NULL RETURNING *`,
      [
        id,
        this.tenant(),
        to,
        this.actor(),
        extra.file_ref ?? null,
        extra.submission_mode ?? null,
        this.correlation(),
      ],
    );
    return rows[0];
  }
  catalogue(jurisdiction?: string) {
    return this.withIsolation((tx) =>
      tx.query(
        `SELECT * FROM health.mtuha_catalogue WHERE tenant_id=$1 AND ($2::text IS NULL OR jurisdiction=$2) ORDER BY created_at DESC`,
        [this.tenant(), jurisdiction ?? null],
      ),
    );
  }
  registerCatalogue(input: Record<string, unknown>, tx: Tx) {
    return tx
      .query(
        `INSERT INTO health.mtuha_catalogue (tenant_id,jurisdiction,scope,form_identifier,form_title,source_document,source_url,publication_version,publication_date,effective_date,facility_level,service,reporting_frequency,reporting_period,reporting_deadline,data_elements,indicators,validation_rules,submission_requirements,dhis2_mappings)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17::jsonb,$18::jsonb,$19::jsonb,$20::jsonb)
      ON CONFLICT (tenant_id,jurisdiction,scope,form_identifier,COALESCE(publication_version,'')) DO NOTHING RETURNING *`,
        [
          this.tenant(),
          input.jurisdiction,
          input.scope ?? "NATIONAL",
          input.form_identifier,
          input.form_title,
          input.source_document ?? null,
          input.source_url ?? null,
          input.publication_version ?? null,
          input.publication_date ?? null,
          input.effective_date ?? null,
          input.facility_level ?? null,
          input.service ?? null,
          input.reporting_frequency ?? null,
          input.reporting_period ?? null,
          input.reporting_deadline ?? null,
          JSON.stringify(input.data_elements ?? []),
          JSON.stringify(input.indicators ?? []),
          JSON.stringify(input.validation_rules ?? []),
          JSON.stringify(input.submission_requirements ?? {}),
          JSON.stringify(input.dhis2_mappings ?? {}),
        ],
      )
      .then((r) => r[0] ?? null);
  }
}
