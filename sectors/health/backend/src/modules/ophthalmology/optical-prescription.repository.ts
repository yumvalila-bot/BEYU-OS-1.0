import { Injectable } from "@nestjs/common";
import { BaseRepository } from "../../common/db/base.repository";
import { DbConnection } from "../identity/db-connection";
import { DomainError } from "../../common/errors/domain.error";

export interface OpticalPrescription extends Record<string, unknown> {
  prescription_id: string;
  tenant_id: string;
  patient_id: string;
  encounter_id: string | null;
  eye_exam_id: string | null;
  facility_id: string | null;
  prescriber_id: string | null;
  prescriber_global_user_id: string | null;
  prescription_type: string;
  status: string;
  workflow_status: string;
  version: number;
  amendment_of: string | null;
  amendment_reason: string | null;
  signed_payload: Record<string, unknown> | null;
  signature_id: string | null;
  clinical_data: Record<string, unknown>;
  expires_at: string | Date | null;
  authorized_at: string | null;
}

const clinicalColumns = [
  "rx_od_sph",
  "rx_od_cyl",
  "rx_od_axis",
  "rx_od_add",
  "rx_od_prism",
  "rx_os_sph",
  "rx_os_cyl",
  "rx_os_axis",
  "rx_os_add",
  "rx_os_prism",
  "rx_ou_add",
  "contact_lens_od",
  "contact_lens_os",
  "lens_material",
  "lens_type",
  "frame_type",
  "medication_id",
  "diagnosis",
  "special_instructions",
];

@Injectable()
export class OpticalPrescriptionRepository extends BaseRepository {
  tenant(): string {
    return this.tenantContext.tenantId();
  }
  actor(): string | null {
    return this.actorId();
  }
  correlation(): string {
    return this.correlationId();
  }

  async find(
    id: string,
    tx: DbConnection,
    lock = false,
  ): Promise<OpticalPrescription | null> {
    const rows = await tx.query<OpticalPrescription>(
      `SELECT * FROM health.ophthalmic_prescriptions WHERE prescription_id=$1 AND tenant_id=$2 AND voided_at IS NULL${lock ? " FOR UPDATE" : ""}`,
      [id, this.tenant()],
    );
    return rows[0] ?? null;
  }
  list(patientId: string): Promise<OpticalPrescription[]> {
    return this.withIsolation((tx) =>
      tx.query<OpticalPrescription>(
        `SELECT * FROM health.ophthalmic_prescriptions WHERE tenant_id=$1 AND patient_id=$2 AND voided_at IS NULL AND ($3::uuid IS NULL OR facility_id=$3::uuid) ORDER BY created_at DESC`,
        [
          this.tenant(),
          patientId,
          this.tenantContext.current()?.facilityId ?? null,
        ],
      ),
    );
  }
  async create(
    input: Record<string, unknown>,
    tx: DbConnection,
  ): Promise<OpticalPrescription> {
    const cols = [
      "tenant_id",
      "entity_code",
      "country_code",
      "patient_id",
      "encounter_id",
      "eye_exam_id",
      "facility_id",
      "prescription_type",
      "clinical_data",
      "expires_at",
      "created_by",
      "updated_by",
      "correlation_id",
      ...clinicalColumns,
    ];
    const data = [
      this.tenant(),
      this.tenantContext.current()?.entityCode ?? null,
      this.tenantContext.current()?.countryCode ?? null,
      input.patient_id,
      input.encounter_id ?? null,
      input.eye_exam_id ?? null,
      input.facility_id ?? null,
      input.prescription_type,
      JSON.stringify(input.clinical_data ?? {}),
      input.expires_at ?? null,
      this.actor(),
      this.actor(),
      this.correlation(),
      ...clinicalColumns.map((key) => input[key] ?? null),
    ];
    const rows = await tx.query<OpticalPrescription>(
      `INSERT INTO health.ophthalmic_prescriptions (${cols.join(",")}) VALUES (${data.map((_, i) => `$${i + 1}`).join(",")}) RETURNING *`,
      data,
    );
    return rows[0];
  }
  async amend(
    parent: OpticalPrescription,
    input: Record<string, unknown>,
    tx: DbConnection,
  ): Promise<OpticalPrescription> {
    const base = Object.fromEntries(
      clinicalColumns.map((key) => [
        key,
        input[key] !== undefined ? input[key] : parent[key],
      ]),
    );
    const cols = [
      "tenant_id",
      "entity_code",
      "country_code",
      "patient_id",
      "encounter_id",
      "eye_exam_id",
      "facility_id",
      "prescription_type",
      "clinical_data",
      "expires_at",
      "amendment_of",
      "amendment_reason",
      "version",
      "created_by",
      "updated_by",
      "correlation_id",
      ...clinicalColumns,
    ];
    const data = [
      this.tenant(),
      parent.entity_code ?? null,
      parent.country_code ?? null,
      parent.patient_id,
      parent.encounter_id,
      parent.eye_exam_id,
      parent.facility_id,
      parent.prescription_type,
      JSON.stringify(input.clinical_data ?? parent.clinical_data ?? {}),
      input.expires_at ?? parent.expires_at,
      parent.prescription_id,
      input.reason,
      parent.version + 1,
      this.actor(),
      this.actor(),
      this.correlation(),
      ...clinicalColumns.map((key) => base[key] ?? null),
    ];
    const rows = await tx.query<OpticalPrescription>(
      `INSERT INTO health.ophthalmic_prescriptions (${cols.join(",")}) VALUES (${data.map((_, i) => `$${i + 1}`).join(",")}) RETURNING *`,
      data,
    );
    return rows[0];
  }
  async transition(
    id: string,
    workflow: string,
    legacy: string,
    tx: DbConnection,
    extra: {
      signature_id?: string;
      signed_payload?: Record<string, unknown>;
      prescriber_id?: string | null;
      prescriber_global_user_id?: string | null;
    } = {},
  ): Promise<OpticalPrescription> {
    const rows = await tx.query<OpticalPrescription>(
      `UPDATE health.ophthalmic_prescriptions SET workflow_status=$3,status=$4,updated_by=$5,correlation_id=$6,
      signature_id=COALESCE($7::uuid,signature_id),signed_payload=COALESCE($8::jsonb,signed_payload),prescriber_id=COALESCE($9::uuid,prescriber_id),
      prescriber_global_user_id=COALESCE($10::uuid,prescriber_global_user_id),authorized_by=CASE WHEN $3='signed' THEN $5 ELSE authorized_by END,authorized_at=CASE WHEN $3='signed' THEN now() ELSE authorized_at END
      WHERE prescription_id=$1 AND tenant_id=$2 AND voided_at IS NULL RETURNING *`,
      [
        id,
        this.tenant(),
        workflow,
        legacy,
        this.actor(),
        this.correlation(),
        extra.signature_id ?? null,
        extra.signed_payload ? JSON.stringify(extra.signed_payload) : null,
        extra.prescriber_id ?? null,
        extra.prescriber_global_user_id ?? null,
      ],
    );
    return rows[0];
  }
  async findDispenseByKey(key: string, tx: DbConnection) {
    const rows = await tx.query(
      `SELECT * FROM health.optical_dispensing WHERE tenant_id=$1 AND idempotency_key=$2`,
      [this.tenant(), key],
    );
    return rows[0] ?? null;
  }
  async device(id: string, tx: DbConnection) {
    const rows = await tx.query<{
      device_id: string;
      facility_id: string | null;
      status: string;
      quantity_on_hand: number;
      expiry_date: string | Date | null;
      lot_number: string | null;
      sku: string;
    }>(
      `SELECT device_id,facility_id,status,quantity_on_hand,expiry_date,lot_number,sku FROM health.optical_devices WHERE device_id=$1 AND tenant_id=$2 FOR UPDATE`,
      [id, this.tenant()],
    );
    return rows[0] ?? null;
  }
  async decrementDevice(id: string, quantity: number, tx: DbConnection) {
    const rows = await tx.query(
      `UPDATE health.optical_devices SET quantity_on_hand=quantity_on_hand-$3,updated_at=now() WHERE device_id=$1 AND tenant_id=$2 AND status='available' AND quantity_on_hand >= $3 RETURNING device_id,quantity_on_hand`,
      [id, this.tenant(), quantity],
    );
    return rows[0] ?? null;
  }
  async createDispense(
    prescription: OpticalPrescription,
    input: Record<string, unknown>,
    practitionerId: string,
    tx: DbConnection,
  ) {
    const rows = await tx.query(
      `INSERT INTO health.optical_dispensing (tenant_id,entity_code,country_code,prescription_id,patient_id,device_id,dispenser_id,dispenser_global_user_id,facility_id,frame_sku,lens_sku,lot_number,patient_acknowledged,notes,measurements,quality_control,quantity,idempotency_key,created_by,updated_by,correlation_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16::jsonb,$17,$18,$8,$8,$19)
      ON CONFLICT (tenant_id,idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING RETURNING *`,
      [
        this.tenant(),
        this.tenantContext.current()?.entityCode ?? null,
        this.tenantContext.current()?.countryCode ?? null,
        prescription.prescription_id,
        prescription.patient_id,
        input.device_id,
        practitionerId,
        this.actor(),
        prescription.facility_id,
        input.frame_sku ?? null,
        input.lens_sku ?? null,
        input.lot_number,
        input.patient_acknowledged === true,
        input.notes ?? null,
        JSON.stringify(input.measurements ?? {}),
        JSON.stringify(input.quality_control ?? {}),
        input.quantity ?? 1,
        input.idempotency_key,
        this.correlation(),
      ],
    );
    return rows[0] ?? null;
  }
  listDispenses(patientId: string) {
    return this.withIsolation((tx) =>
      tx.query(
        `SELECT * FROM health.optical_dispensing WHERE tenant_id=$1 AND patient_id=$2 AND ($3::uuid IS NULL OR facility_id=$3::uuid) ORDER BY dispensed_at DESC`,
        [
          this.tenant(),
          patientId,
          this.tenantContext.current()?.facilityId ?? null,
        ],
      ),
    );
  }
  listDevices() {
    return this.withIsolation((tx) =>
      tx.query(
        `SELECT device_id,sku,device_type,brand,model,lot_number,expiry_date,quantity_on_hand,facility_id FROM health.optical_devices WHERE tenant_id=$1 AND status='available' AND quantity_on_hand>0 AND (expiry_date IS NULL OR expiry_date>=current_date) AND ($2::uuid IS NULL OR facility_id=$2::uuid) ORDER BY sku`,
        [this.tenant(), this.tenantContext.current()?.facilityId ?? null],
      ),
    );
  }
  async assertExam(
    patient: string,
    exam: string,
    tx: DbConnection,
  ): Promise<void> {
    const rows = await tx.query<{
      exam_id: string;
      facility_id: string | null;
    }>(
      `SELECT exam_id,facility_id FROM health.eye_exams WHERE exam_id=$1 AND patient_id=$2 AND tenant_id=$3 AND voided_at IS NULL`,
      [exam, patient, this.tenant()],
    );
    if (!rows.length) throw DomainError.notFound("Eye exam for patient");
    const facility = this.tenantContext.current()?.facilityId;
    if (facility && rows[0].facility_id && rows[0].facility_id !== facility)
      throw DomainError.forbidden("Eye exam facility mismatch");
  }
  async assertEncounter(
    patient: string,
    encounter: string,
    tx: DbConnection,
  ): Promise<void> {
    const rows = await tx.query<{
      encounter_id: string;
      facility_id: string | null;
    }>(
      `SELECT encounter_id,facility_id FROM health.encounters WHERE encounter_id=$1 AND patient_id=$2 AND tenant_id=$3 AND voided_at IS NULL`,
      [encounter, patient, this.tenant()],
    );
    if (!rows.length) throw DomainError.notFound("Encounter for patient");
    const facility = this.tenantContext.current()?.facilityId;
    if (facility && rows[0].facility_id && rows[0].facility_id !== facility)
      throw DomainError.forbidden("Encounter facility mismatch");
  }
}
