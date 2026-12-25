import { Injectable } from "@nestjs/common";
import { ClinicalRepository } from "./clinical.repository";
import { AuditService } from "../audit/audit.service";
import { DomainError } from "../../common/errors/domain.error";
import { DbConnection } from "../identity/db-connection";

@Injectable()
export class ClinicalService {
  constructor(
    private readonly repo: ClinicalRepository,
    private readonly audit: AuditService,
  ) {}

  listProblems(patientId: string) {
    return this.repo.listProblems(patientId);
  }
  addProblem(input: Record<string, unknown>) {
    return this.write(
      "problem.add",
      "problem",
      input,
      (tx) => this.repo.addProblem(input, tx),
      (row) => row.problem_id,
    );
  }

  listObservations(patientId: string, category?: string) {
    return this.repo.listObservations(patientId, category);
  }
  addObservation(input: Record<string, unknown>) {
    return this.write(
      "observation.add",
      "observation",
      input,
      (tx) => this.repo.addObservation(input, tx),
      (row) => row.observation_id,
    );
  }

  listMedications(patientId: string, activeOnly = true) {
    return this.repo.listMedications(patientId, activeOnly);
  }
  addMedication(input: Record<string, unknown>) {
    return this.write(
      "medication.add",
      "medication",
      input,
      (tx) => this.repo.addMedication(input, tx),
      (row) => row.medication_id,
    );
  }

  listAllergies(patientId: string) {
    return this.repo.listAllergies(patientId);
  }
  addAllergy(input: Record<string, unknown>) {
    return this.write(
      "allergy.add",
      "allergy",
      input,
      (tx) => this.repo.addAllergy(input, tx),
      (row) => row.allergy_id,
    );
  }

  private write<T>(
    operation: string,
    resourceType: string,
    input: Record<string, unknown>,
    work: (tx: DbConnection) => Promise<T>,
    id: (row: T) => string,
  ): Promise<T> {
    return this.repo.withIsolation(async (tx) => {
      if (typeof input.patient_id !== "string" || !input.patient_id)
        throw DomainError.validation("patient_id required");
      if (input.encounter_id !== undefined && input.encounter_id !== null) {
        if (typeof input.encounter_id !== "string" || !input.encounter_id)
          throw DomainError.validation(
            "encounter_id must be a non-empty identifier",
          );
        const encounter = await tx.query<{ encounter_id: string }>(
          `SELECT e.encounter_id FROM health.encounters e JOIN health.patients p ON p.patient_id=e.patient_id AND p.tenant_id=e.tenant_id
           WHERE e.encounter_id=$1 AND e.patient_id=$2 AND e.tenant_id=$3 AND e.voided_at IS NULL AND p.voided_at IS NULL`,
          [input.encounter_id, input.patient_id, this.repo.getTenantId()],
        );
        if (!encounter.length)
          throw DomainError.notFound("Encounter for patient");
      }
      const row = await work(tx);
      if (!row)
        throw DomainError.invalidState("Clinical mutation produced no result");
      await this.audit.record(tx, {
        operation,
        resourceType,
        resourceId: id(row),
        after: row,
        metadata: {
          patientId: input.patient_id,
          encounterId: input.encounter_id ?? null,
        },
      });
      return row;
    });
  }
}
