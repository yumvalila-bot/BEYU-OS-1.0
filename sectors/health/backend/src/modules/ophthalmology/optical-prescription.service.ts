import { Injectable, Optional } from "@nestjs/common";
import { DomainError } from "../../common/errors/domain.error";
import { TenantContext } from "../../common/security/tenant-context";
import { AuditService } from "../audit/audit.service";
import { SignaturesService } from "../records/signatures.service";
import { HcmAdapter } from "../../integrations/beyu/hcm/hcm.adapter";
import {
  OpticalPrescription,
  OpticalPrescriptionRepository,
} from "./optical-prescription.repository";
import { validateStructuredFindings } from "./optometry.contract";

@Injectable()
export class OpticalPrescriptionService {
  constructor(
    private readonly repo: OpticalPrescriptionRepository,
    private readonly audit: AuditService,
    private readonly tenantCtx: TenantContext,
    private readonly signatures: SignaturesService,
    @Optional() private readonly hcm?: HcmAdapter,
  ) {}

  list(patientId: string) {
    return this.repo.list(patientId);
  }
  async get(id: string, patientId?: string): Promise<OpticalPrescription> {
    return this.repo.withIsolation(async (tx) => {
      const row = await this.repo.find(id, tx);
      if (!row) throw DomainError.notFound("Optical prescription", id);
      if (patientId && row.patient_id !== patientId)
        throw DomainError.forbidden("Optical prescription patient mismatch");
      if (
        this.tenantCtx.current()?.facilityId &&
        row.facility_id !== this.tenantCtx.current()?.facilityId
      )
        throw DomainError.forbidden("Facility mismatch");
      return row;
    });
  }
  async create(input: Record<string, unknown>): Promise<OpticalPrescription> {
    this.permission("rx:write");
    if (
      !input.patient_id ||
      ![
        "spectacle",
        "contact_lens",
        "ophthalmic_medication",
        "low_vision",
      ].includes(String(input.prescription_type))
    )
      throw DomainError.validation(
        "patient_id and a supported prescription_type required",
      );
    if (
      input.prescriber_id !== undefined ||
      input.prescriber_global_user_id !== undefined ||
      input.status !== undefined ||
      input.workflow_status !== undefined ||
      input.signed_payload !== undefined
    )
      throw DomainError.validation(
        "Prescriber and prescription status are server controlled",
      );
    const facility = this.facility(input);
    if (input.clinical_data !== undefined)
      validateStructuredFindings(input.clinical_data);
    if (
      input.expires_at !== undefined &&
      input.expires_at !== null &&
      (typeof input.expires_at !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(input.expires_at) ||
        Number.isNaN(Date.parse(`${input.expires_at}T00:00:00Z`)) ||
        new Date(`${input.expires_at}T00:00:00Z`).toISOString().slice(0, 10) !==
          input.expires_at)
    )
      throw DomainError.validation("expires_at must be an ISO date");
    return this.repo.withIsolation(async (tx) => {
      if (input.eye_exam_id)
        await this.repo.assertExam(
          String(input.patient_id),
          String(input.eye_exam_id),
          tx,
        );
      if (input.encounter_id)
        await this.repo.assertEncounter(
          String(input.patient_id),
          String(input.encounter_id),
          tx,
        );
      const row = await this.repo.create(
        { ...input, facility_id: facility },
        tx,
      );
      await this.audit.record(tx, {
        operation: "optical_prescription.create",
        resourceType: "ophthalmic_prescription",
        resourceId: row.prescription_id,
        after: row,
        metadata: {
          patientId: row.patient_id,
          encounterId: row.encounter_id,
          facilityId: row.facility_id,
        },
      });
      return row;
    });
  }
  async review(id: string): Promise<OpticalPrescription> {
    this.permission("rx:write");
    return this.change(
      id,
      "reviewed",
      "authored",
      ["draft"],
      "optical_prescription.review",
    );
  }
  async sign(id: string): Promise<OpticalPrescription> {
    this.permission("note:sign");
    if (!this.hcm) throw DomainError.forbidden("HCM verification unavailable");
    const actor = this.tenantCtx.require();
    return this.repo.withIsolation(async (tx) => {
      const row = await this.repo.find(id, tx, true);
      if (!row) throw DomainError.notFound("Optical prescription", id);
      this.facility({ facility_id: row.facility_id });
      if (!row.facility_id)
        throw DomainError.forbidden(
          "Verified facility context required to sign prescription",
        );
      if (row.workflow_status !== "reviewed")
        throw DomainError.invalidState(
          "Only reviewed prescriptions can be signed",
        );
      if (row.signed_payload || row.signature_id)
        throw DomainError.invalidState("Prescription already signed");
      const authorization = await this.hcm!.authorizeClinicalActor({
        action: "ophthalmology.sign",
        facilityId: row.facility_id,
        requiredScope: ["ophthalmology:sign", "note:sign"],
      });
      if (
        !authorization.authorized ||
        !authorization.record.practitionerId ||
        !authorization.record.licenceNumber ||
        authorization.record.licenceState !== "verified" ||
        authorization.record.externalVerificationRequired
      )
        throw DomainError.forbidden(
          authorization.reason ??
            "Verified practitioner and registration required",
        );
      const rec = authorization.record;
      if (row.facility_id && !rec.facilityIds.includes(row.facility_id))
        throw DomainError.forbidden("HCM_FACILITY_AUTHORIZATION_REQUIRED");
      const payload = {
        prescription: row,
        prescriberGlobalUserId: actor.userId,
        practitionerId: rec.practitionerId,
        professionalRegistration: rec.licenceNumber,
        licensingAuthority: rec.licensingAuthority,
        facilityId: row.facility_id,
        version: row.version,
        authorization: {
          action: "ophthalmology.sign",
          state: rec.licenceState,
        },
      };
      const signature = await this.signatures.sign(
        {
          resourceType: "ophthalmic_prescription",
          resourceId: id,
          action: "sign",
          payloadToSign: payload,
          practitionerId: rec.practitionerId,
          professionalLicenseNumber: rec.licenceNumber,
        },
        tx,
      );
      const signed = await this.repo.transition(
        id,
        "signed",
        "authorized",
        tx,
        {
          signature_id: signature.signature_id,
          signed_payload: payload,
          prescriber_id: rec.practitionerId,
          prescriber_global_user_id: actor.userId,
        },
      );
      await this.audit.record(tx, {
        operation: "optical_prescription.sign",
        resourceType: "ophthalmic_prescription",
        resourceId: id,
        before: { workflow_status: row.workflow_status },
        after: {
          workflow_status: signed.workflow_status,
          signature_id: signature.signature_id,
          version: signed.version,
        },
        metadata: {
          patientId: row.patient_id,
          encounterId: row.encounter_id,
          facilityId: row.facility_id,
        },
      });
      return signed;
    });
  }
  async issue(id: string): Promise<OpticalPrescription> {
    this.permission("rx:write");
    return this.change(
      id,
      "issued",
      "authorized",
      ["signed"],
      "optical_prescription.issue",
    );
  }
  async expire(id: string): Promise<OpticalPrescription> {
    this.permission("rx:write");
    return this.repo.withIsolation(async (tx) => {
      const row = await this.repo.find(id, tx, true);
      if (!row) throw DomainError.notFound("Optical prescription", id);
      this.facility({ facility_id: row.facility_id });
      if (row.workflow_status === "expired") return row;
      if (
        !["signed", "issued"].includes(row.workflow_status) ||
        !row.expires_at ||
        this.expiryDate(row.expires_at) >= this.today()
      )
        throw DomainError.invalidState(
          "Prescription is not eligible for expiry",
        );
      const updated = await this.repo.transition(id, "expired", "expired", tx);
      await this.audit.record(tx, {
        operation: "optical_prescription.expire",
        resourceType: "ophthalmic_prescription",
        resourceId: id,
        before: { workflow_status: row.workflow_status },
        after: { workflow_status: updated.workflow_status },
      });
      return updated;
    });
  }
  listDispenses(patientId: string) {
    return this.repo.listDispenses(patientId);
  }
  listDevices() {
    return this.repo.listDevices();
  }
  async dispense(id: string, input: Record<string, unknown>) {
    this.permission("rx:dispense");
    const actor = this.tenantCtx.require();
    const facilityId = actor.facilityId;
    if (!facilityId)
      throw DomainError.forbidden(
        "Verified facility context required to dispense optical device",
      );
    if (!this.hcm) throw DomainError.forbidden("HCM verification unavailable");
    const uuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (typeof input.device_id !== "string" || !uuid.test(input.device_id))
      throw DomainError.validation("device_id must be a valid UUID");
    if (typeof input.patient_id !== "string" || !uuid.test(input.patient_id))
      throw DomainError.validation("patient_id must be a valid UUID");
    if (
      typeof input.idempotency_key !== "string" ||
      !input.idempotency_key.trim() ||
      input.idempotency_key.length > 128
    )
      throw DomainError.validation(
        "idempotency_key is required (maximum 128 characters)",
      );
    const quantity = input.quantity ?? 1;
    if (
      typeof quantity !== "number" ||
      !Number.isInteger(quantity) ||
      quantity < 1
    )
      throw DomainError.validation("quantity must be a positive integer");
    if (input.dispensingVerified !== true)
      throw DomainError.validation(
        "Explicit human dispensing verification required",
      );
    if (
      input.patient_acknowledged !== undefined &&
      typeof input.patient_acknowledged !== "boolean"
    )
      throw DomainError.validation("patient_acknowledged must be boolean");
    if (
      input.measurements !== undefined ||
      input.quality_control !== undefined
    ) {
      if (
        input.measurements !== undefined &&
        (typeof input.measurements !== "object" ||
          input.measurements === null ||
          Array.isArray(input.measurements))
      )
        throw DomainError.validation("measurements must be an object");
      if (
        input.quality_control !== undefined &&
        (typeof input.quality_control !== "object" ||
          input.quality_control === null ||
          Array.isArray(input.quality_control))
      )
        throw DomainError.validation("quality_control must be an object");
      if (input.measurements !== undefined)
        validateStructuredFindings({ dispensing: input.measurements });
    }
    return this.repo.withIsolation(async (tx) => {
      const existing = await this.repo.findDispenseByKey(
        input.idempotency_key as string,
        tx,
      );
      const matches = (item: Record<string, unknown>) =>
        item.prescription_id === id &&
        item.patient_id === input.patient_id &&
        item.device_id === input.device_id &&
        item.facility_id === facilityId &&
        item.quantity === quantity;
      if (existing) {
        if (!matches(existing))
          throw DomainError.conflict(
            "Optical dispensing idempotency key reused with different input",
          );
        return existing;
      }
      const row = await this.repo.find(id, tx, true);
      if (!row) throw DomainError.notFound("Optical prescription", id);
      this.facility({ facility_id: row.facility_id });
      if (input.patient_id !== row.patient_id)
        throw DomainError.forbidden("Optical prescription patient mismatch");
      const concurrent = await this.repo.findDispenseByKey(
        input.idempotency_key as string,
        tx,
      );
      if (concurrent) {
        if (!matches(concurrent))
          throw DomainError.conflict(
            "Optical dispensing idempotency key reused with different input",
          );
        return concurrent;
      }
      if (
        row.workflow_status !== "issued" ||
        !row.signed_payload ||
        !row.signature_id
      )
        throw DomainError.invalidState(
          "Only an issued, signed optical prescription can be dispensed",
        );
      if (row.expires_at && this.expiryDate(row.expires_at) < this.today())
        throw DomainError.invalidState("Prescription expired");
      const device = await this.repo.device(input.device_id as string, tx);
      if (!device)
        throw DomainError.notFound("Optical device", input.device_id as string);
      if (device.facility_id !== facilityId)
        throw DomainError.forbidden("Optical device facility mismatch");
      if (device.status !== "available")
        throw DomainError.conflict("Optical device is not available");
      if (
        device.expiry_date &&
        this.expiryDate(device.expiry_date) < this.today()
      )
        throw DomainError.conflict("Optical device expired");
      const lot =
        typeof input.lot_number === "string" && input.lot_number.trim()
          ? input.lot_number.trim()
          : device.lot_number;
      if (!lot || (device.lot_number && lot !== device.lot_number))
        throw DomainError.validation(
          "Optical device lot traceability required and must match the device",
        );
      const authorization = await this.hcm!.authorizeClinicalActor({
        action: "ophthalmology.dispense",
        facilityId,
        requiredScope: ["optical:dispense"],
      });
      const rec = authorization.record;
      if (
        !authorization.authorized ||
        !rec.practitionerId ||
        !rec.licenceNumber ||
        rec.licenceState !== "verified" ||
        rec.externalVerificationRequired ||
        !rec.facilityIds.includes(facilityId)
      )
        throw DomainError.forbidden(
          authorization.reason ??
            "Verified optical dispenser and facility required",
        );
      const dispensed = await this.repo.createDispense(
        row,
        { ...input, quantity, lot_number: lot },
        rec.practitionerId,
        tx,
      );
      if (!dispensed)
        throw DomainError.conflict("Optical dispensing idempotency key reused");
      if (!(await this.repo.decrementDevice(device.device_id, quantity, tx)))
        throw DomainError.conflict("Insufficient optical device stock");
      await this.audit.record(tx, {
        operation: "optical_prescription.dispense",
        resourceType: "optical_dispensing",
        resourceId: String(dispensed.dispensing_id),
        after: {
          prescription_id: id,
          device_id: device.device_id,
          quantity,
          lot_number: lot,
          facility_id: facilityId,
        },
        metadata: {
          patientId: row.patient_id,
          idempotencyKey: input.idempotency_key,
        },
      });
      return dispensed;
    });
  }
  async cancel(id: string, reason: string): Promise<OpticalPrescription> {
    this.permission("rx:write");
    if (!reason?.trim())
      throw DomainError.validation("Cancellation reason required");
    return this.change(
      id,
      "cancelled",
      "cancelled",
      ["draft", "reviewed", "signed", "issued"],
      "optical_prescription.cancel",
      reason,
    );
  }
  async amend(
    id: string,
    input: Record<string, unknown>,
  ): Promise<OpticalPrescription> {
    this.permission("rx:write");
    if (typeof input.reason !== "string" || !input.reason.trim())
      throw DomainError.validation("Amendment reason required");
    if (
      input.expires_at !== undefined &&
      input.expires_at !== null &&
      (typeof input.expires_at !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(input.expires_at) ||
        Number.isNaN(Date.parse(`${input.expires_at}T00:00:00Z`)) ||
        new Date(`${input.expires_at}T00:00:00Z`).toISOString().slice(0, 10) !==
          input.expires_at)
    )
      throw DomainError.validation("expires_at must be an ISO date");
    if (input.clinical_data !== undefined)
      validateStructuredFindings(input.clinical_data);
    if (
      input.patient_id !== undefined ||
      input.encounter_id !== undefined ||
      input.eye_exam_id !== undefined ||
      input.facility_id !== undefined ||
      input.prescription_type !== undefined ||
      input.prescriber_id !== undefined ||
      input.prescriber_global_user_id !== undefined ||
      input.status !== undefined ||
      input.workflow_status !== undefined ||
      input.signed_payload !== undefined
    )
      throw DomainError.validation(
        "Amendment cannot change patient, encounter, examination, facility, type, prescriber or status",
      );
    return this.repo.withIsolation(async (tx) => {
      const row = await this.repo.find(id, tx, true);
      if (!row) throw DomainError.notFound("Optical prescription", id);
      this.facility({ facility_id: row.facility_id });
      if (
        !["signed", "issued", "expired"].includes(row.workflow_status) ||
        !row.signed_payload
      )
        throw DomainError.invalidState(
          "Only signed prescriptions can be amended",
        );
      const amended = await this.repo.amend(row, input, tx);
      await this.repo.transition(id, "superseded", "amended", tx);
      await this.audit.record(tx, {
        operation: "optical_prescription.amend",
        resourceType: "ophthalmic_prescription",
        resourceId: amended.prescription_id,
        before: {
          prescriptionId: id,
          version: row.version,
          signatureId: row.signature_id,
        },
        after: {
          prescriptionId: amended.prescription_id,
          version: amended.version,
        },
        metadata: {
          reason: input.reason,
          patientId: row.patient_id,
          encounterId: row.encounter_id,
        },
      });
      return amended;
    });
  }
  private change(
    id: string,
    to: string,
    legacy: string,
    allowed: string[],
    operation: string,
    reason?: string,
  ): Promise<OpticalPrescription> {
    return this.repo.withIsolation(async (tx) => {
      const row = await this.repo.find(id, tx, true);
      if (!row) throw DomainError.notFound("Optical prescription", id);
      this.facility({ facility_id: row.facility_id });
      if (!allowed.includes(row.workflow_status))
        throw DomainError.invalidState(
          `Cannot transition prescription from ${row.workflow_status} to ${to}`,
        );
      if (
        to === "issued" &&
        row.expires_at &&
        this.expiryDate(row.expires_at) < this.today()
      )
        throw DomainError.invalidState("Prescription expired");
      const updated = await this.repo.transition(id, to, legacy, tx);
      await this.audit.record(tx, {
        operation,
        resourceType: "ophthalmic_prescription",
        resourceId: id,
        before: { workflow_status: row.workflow_status },
        after: { workflow_status: updated.workflow_status },
        metadata: {
          patientId: row.patient_id,
          encounterId: row.encounter_id,
          reason: reason ?? null,
        },
      });
      return updated;
    });
  }
  private expiryDate(value: string | Date): string {
    return value instanceof Date
      ? value.toISOString().slice(0, 10)
      : String(value).slice(0, 10);
  }
  private today(): string {
    return new Date().toISOString().slice(0, 10);
  }
  private permission(name: string): void {
    const actor = this.tenantCtx.current();
    if (!actor?.permissions?.includes(name))
      throw DomainError.forbidden(`${name} required`);
  }
  private facility(input: Record<string, unknown>): string | null {
    const actor = this.tenantCtx.require();
    const facility =
      (input.facility_id as string | undefined) ?? actor.facilityId ?? null;
    if (input.facility_id && input.facility_id !== actor.facilityId)
      throw DomainError.forbidden(
        "Facility mismatch or unverified facility context",
      );
    return facility;
  }
}
