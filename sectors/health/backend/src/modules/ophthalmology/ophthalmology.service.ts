import { Injectable } from "@nestjs/common";
import { OphthalmologyRepository } from "./ophthalmology.repository";
import { DomainError } from "../../common/errors/domain.error";
import { AuditService } from "../audit/audit.service";
import { Inject } from "@nestjs/common";
import { DbConnection, DB_CONNECTION } from "../identity/db-connection";
import { TenantContext } from "../../common/security/tenant-context";
import { atomicWrite } from "../../common/db/crud-factory";
import { validateStructuredFindings } from "./optometry.contract";

@Injectable()
export class OphthalmologyService {
  constructor(
    private readonly repo: OphthalmologyRepository,
    private readonly audit: AuditService,
    @Inject(DB_CONNECTION) private readonly db: DbConnection,
    private readonly tenantCtx: TenantContext,
  ) {}
  listForPatient(pid: string) {
    return this.repo.listForPatient(pid);
  }
  async addExam(input: Record<string, unknown>) {
    if (!input.patient_id) throw DomainError.validation("patient_id required");
    const findings = validateStructuredFindings(input.structured_findings);
    const actor = this.tenantCtx.current();
    const facility =
      (input.facility_id as string | undefined) ?? actor?.facilityId ?? null;
    if (input.facility_id && input.facility_id !== actor?.facilityId)
      throw DomainError.forbidden(
        "Facility mismatch or unverified facility context",
      );
    if (
      input.encounter_id &&
      (typeof input.encounter_id !== "string" || !input.encounter_id)
    )
      throw DomainError.validation(
        "encounter_id must be a non-empty identifier",
      );
    return atomicWrite(
      this.db,
      this.tenantCtx,
      this.audit,
      "eye_exam.create",
      "eye_exam",
      async (tx) => {
        if (input.encounter_id) {
          const rows = await tx.query<{
            encounter_id: string;
            facility_id: string | null;
          }>(
            `SELECT encounter_id,facility_id FROM health.encounters WHERE encounter_id=$1 AND patient_id=$2 AND tenant_id=$3 AND voided_at IS NULL`,
            [input.encounter_id, input.patient_id, this.tenantCtx.tenantId()],
          );
          if (!rows.length) throw DomainError.notFound("Encounter for patient");
          if (
            facility &&
            rows[0].facility_id &&
            rows[0].facility_id !== facility
          )
            throw DomainError.forbidden("Eye exam encounter facility mismatch");
        }
        return this.repo.addExam(
          { ...input, structured_findings: findings, facility_id: facility },
          tx,
        );
      },
      (r) => r.exam_id,
    );
  }
  async sign(id: string, _meta?: Record<string, unknown>) {
    const actor = this.tenantCtx.current();
    if (!actor?.permissions?.includes("note:sign"))
      throw DomainError.forbidden("note:sign required");
    return atomicWrite(
      this.db,
      this.tenantCtx,
      this.audit,
      "eye_exam.sign",
      "eye_exam",
      async (tx) => {
        const cur = await this.repo.find(id, tx);
        if (!cur) throw DomainError.notFound("EyeExam", id);
        if (actor?.facilityId && cur.facility_id !== actor.facilityId)
          throw DomainError.forbidden("Eye exam facility mismatch");
        if (cur.signed_at)
          throw DomainError.invalidState("Exam already signed");
        const signed = await this.repo.sign(id, tx);
        if (!signed) throw DomainError.invalidState("Exam signing conflict");
        return signed;
      },
      (r) => r.exam_id,
    );
  }
}
