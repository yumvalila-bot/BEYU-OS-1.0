import { Injectable } from "@nestjs/common";
import { createHash } from "crypto";
import { ReportingRepository } from "./reporting.repository";
import { DomainError } from "../../common/errors/domain.error";
import { AuditService } from "../audit/audit.service";
import {
  INTERNAL_MTUHA_INDICATORS,
  MtuhaJurisdiction,
  MtuhaWorkflow,
  transitionMtuha,
  validateMtuhaCounts,
  validateMtuhaJurisdiction,
  validateMtuhaPeriod,
} from "../mtuha/mtuha.contract";

export interface PeriodReport {
  period_start: string;
  period_end: string;
  facility_id: string | null;
  jurisdiction: MtuhaJurisdiction;
  opd: Record<string, unknown>;
  lab: any[];
  imaging: any[];
  pharmacy: any[];
  ambulance: any[];
  mapping_status: "complete" | "incomplete";
  missing_mappings: string[];
  scope: "INTERNAL_BEYU";
  submission_status: "BLOCKED";
  indicators: typeof INTERNAL_MTUHA_INDICATORS;
}
interface SnapshotInput {
  period_start: string;
  period_end: string;
  facility_id?: string | null;
  jurisdiction?: string;
}
export interface SnapshotRow {
  report_id: string;
  workflow_status: MtuhaWorkflow;
  facility_id: string | null;
  jurisdiction: MtuhaJurisdiction;
  period_start: string;
  period_end: string;
  prepared_by: string | null;
  reviewed_by: string | null;
  approved_by: string | null;
  snapshot: PeriodReport;
  snapshot_hash: string;
  validation: string[];
  amendment_of: string | null;
  amendment_reason: string | null;
  [key: string]: unknown;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "null";
}
function date(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}
function scopeFacility(
  input: string | null | undefined,
  actorFacility: string | null,
): string | null {
  if (input && actorFacility && input !== actorFacility)
    throw DomainError.forbidden("Reporting facility mismatch");
  if (input && !actorFacility)
    throw DomainError.forbidden("Verified facility context required");
  return actorFacility ?? null;
}

@Injectable()
export class ReportingService {
  constructor(
    private readonly repo: ReportingRepository,
    private readonly audit: AuditService,
  ) {}

  async generatePeriodReport(
    periodStart: string,
    periodEnd: string,
    options: { facility_id?: string | null; jurisdiction?: string } = {},
  ): Promise<PeriodReport> {
    validateMtuhaPeriod(periodStart, periodEnd);
    const facility = scopeFacility(options.facility_id, this.repo.facility());
    const jurisdiction = validateMtuhaJurisdiction(options.jurisdiction);
    return this.repo.withIsolation(async (tx) => {
      const opd = await this.repo.opdHeadcount(
        periodStart,
        periodEnd,
        tx,
        facility,
      );
      if (!opd)
        throw DomainError.unavailable(
          "MTUHA source aggregate unavailable; no zero fabricated",
        );
      const lab = await this.repo.labVolume(
        periodStart,
        periodEnd,
        tx,
        facility,
      );
      const imaging = await this.repo.imagingVolume(
        periodStart,
        periodEnd,
        tx,
        facility,
      );
      const pharmacy = await this.repo.pharmacyDispenses(
        periodStart,
        periodEnd,
        tx,
        facility,
      );
      const ambulance = await this.repo.ambulanceVolume(
        periodStart,
        periodEnd,
        tx,
        facility,
      );
      const report: PeriodReport = {
        period_start: periodStart,
        period_end: periodEnd,
        facility_id: facility,
        jurisdiction,
        opd,
        lab,
        imaging,
        pharmacy,
        ambulance,
        mapping_status: "incomplete",
        missing_mappings: [
          "mtuha.national_catalogue_unverified",
          "mtuha.jurisdiction_mapping_unverified",
        ],
        scope: "INTERNAL_BEYU",
        submission_status: "BLOCKED",
        indicators: INTERNAL_MTUHA_INDICATORS,
      };
      await this.audit.record(tx, {
        operation: "reporting.mtuha.generate",
        resourceType: "mtuha_report",
        resourceId: `${periodStart}:${periodEnd}`,
        after: {
          period_start: periodStart,
          period_end: periodEnd,
          facility_id: facility,
          jurisdiction,
        },
        metadata: { scope: "INTERNAL_BEYU", mapping_status: "incomplete" },
      });
      return report;
    });
  }

  async createSnapshot(input: SnapshotInput): Promise<SnapshotRow> {
    this.permission("report:submit");
    validateMtuhaPeriod(input.period_start, input.period_end);
    const facility = scopeFacility(input.facility_id, this.repo.facility());
    const jurisdiction = validateMtuhaJurisdiction(input.jurisdiction);
    const key = [
      facility ?? "tenant",
      jurisdiction,
      input.period_start,
      input.period_end,
    ].join(":");
    return this.repo.withIsolation(async (tx) => {
      const existing = await this.repo.findKey(key, tx);
      if (existing) return existing as unknown as SnapshotRow;
      const report = await this.generatePeriodReport(
        input.period_start,
        input.period_end,
        { facility_id: facility, jurisdiction },
      );
      const validation = validateMtuhaCounts(report.opd);
      const row = await this.repo.snapshot(
        {
          ...input,
          facility_id: facility,
          jurisdiction,
          report_key: key,
          snapshot: report,
          snapshot_hash: createHash("sha256")
            .update(canonical(report))
            .digest("hex"),
          validation,
        },
        tx,
      );
      if (!row) {
        const concurrent = await this.repo.findKey(key, tx);
        if (!concurrent) throw DomainError.conflict("MTUHA snapshot conflict");
        return concurrent as unknown as SnapshotRow;
      }
      await this.audit.record(tx, {
        operation: "reporting.mtuha.snapshot",
        resourceType: "mtuha_report",
        resourceId: String(row.report_id),
        after: {
          workflow_status: row.workflow_status,
          snapshot_hash: row.snapshot_hash,
          scope: "INTERNAL_BEYU",
        },
      });
      return row as unknown as SnapshotRow;
    });
  }

  async getSnapshot(id: string): Promise<SnapshotRow> {
    this.permission("report:read");
    return this.repo.withIsolation(async (tx) => {
      const row = await this.repo.findSnapshot(id, tx);
      if (!row) throw DomainError.notFound("MTUHA report", id);
      if (this.repo.facility() && row.facility_id !== this.repo.facility())
        throw DomainError.forbidden("Reporting facility mismatch");
      return row as unknown as SnapshotRow;
    });
  }

  async transitionSnapshot(
    id: string,
    to: MtuhaWorkflow,
    options: { file_ref?: string } = {},
  ): Promise<SnapshotRow> {
    this.permission("report:submit");
    return this.repo.withIsolation(async (tx) => {
      const row = (await this.repo.findSnapshot(
        id,
        tx,
        true,
      )) as unknown as SnapshotRow | null;
      if (!row) throw DomainError.notFound("MTUHA report", id);
      if (this.repo.facility() && row.facility_id !== this.repo.facility())
        throw DomainError.forbidden("Reporting facility mismatch");
      transitionMtuha(row.workflow_status, to);
      const actor = this.repo.actor();
      if (to === "validated" && row.validation?.length)
        throw DomainError.invalidState("MTUHA validation failed");
      if (to === "under_review" && row.prepared_by === actor)
        throw DomainError.forbidden("MTUHA review requires a different human");
      if (
        to === "approved" &&
        (row.reviewed_by === actor || row.prepared_by === actor)
      )
        throw DomainError.forbidden("MTUHA approval requires a separate human");
      if (to === "submitted")
        throw DomainError.forbidden(
          "Live government submission BLOCKED; use explicit manual reference recording only",
        );
      if (to === "exported" && !options.file_ref?.trim())
        throw DomainError.validation("Export file reference required");
      const updated = await this.repo.transition(id, to, tx, {
        file_ref: options.file_ref,
      });
      await this.audit.record(tx, {
        operation: `reporting.mtuha.${to}`,
        resourceType: "mtuha_report",
        resourceId: id,
        before: { workflow_status: row.workflow_status },
        after: { workflow_status: to },
        metadata: { manual: false },
      });
      return updated as unknown as SnapshotRow;
    });
  }

  async amendSnapshot(id: string, reason: string): Promise<SnapshotRow> {
    this.permission("report:submit");
    if (!reason?.trim())
      throw DomainError.validation("Amendment reason required");
    return this.repo.withIsolation(async (tx) => {
      const row = (await this.repo.findSnapshot(
        id,
        tx,
        true,
      )) as unknown as SnapshotRow | null;
      if (!row) throw DomainError.notFound("MTUHA report", id);
      if (this.repo.facility() && row.facility_id !== this.repo.facility())
        throw DomainError.forbidden("Reporting facility mismatch");
      transitionMtuha(row.workflow_status, "amended");
      const report = await this.generatePeriodReport(
        date(row.period_start),
        date(row.period_end),
        { facility_id: row.facility_id, jurisdiction: row.jurisdiction },
      );
      const key = `amend:${id}`;
      const existing = await this.repo.findKey(key, tx);
      if (existing) return existing as unknown as SnapshotRow;
      const amended = await this.repo.snapshot(
        {
          period_start: date(row.period_start),
          period_end: date(row.period_end),
          facility_id: row.facility_id,
          jurisdiction: row.jurisdiction,
          report_key: key,
          snapshot: report,
          snapshot_hash: createHash("sha256")
            .update(canonical(report))
            .digest("hex"),
          amendment_of: id,
          amendment_reason: reason,
          validation: validateMtuhaCounts(report.opd),
        },
        tx,
      );
      if (!amended) {
        const concurrent = await this.repo.findKey(key, tx);
        if (!concurrent) throw DomainError.conflict("MTUHA amendment conflict");
        return concurrent as unknown as SnapshotRow;
      }
      await this.repo.transition(id, "amended", tx);
      await this.audit.record(tx, {
        operation: "reporting.mtuha.amend",
        resourceType: "mtuha_report",
        resourceId: String(amended.report_id),
        before: { report_id: id },
        after: { report_id: amended.report_id, reason },
      });
      return amended as unknown as SnapshotRow;
    });
  }

  async markSubmitted(input: {
    period_start: string;
    period_end: string;
    book_code: string;
    file_ref?: string;
    report_id?: string;
    facility_id?: string;
    jurisdiction?: string;
  }) {
    this.permission("report:submit");
    if (!input.file_ref?.trim())
      throw DomainError.validation("Manual submission reference required");
    validateMtuhaPeriod(input.period_start, input.period_end);
    const facility = scopeFacility(input.facility_id, this.repo.facility());
    const jurisdiction = validateMtuhaJurisdiction(input.jurisdiction);
    return this.repo.withIsolation(async (tx) => {
      if (input.report_id) {
        const row = (await this.repo.findSnapshot(
          input.report_id,
          tx,
          true,
        )) as unknown as SnapshotRow | null;
        if (!row) throw DomainError.notFound("MTUHA report", input.report_id);
        if (
          row.facility_id !== facility ||
          row.jurisdiction !== jurisdiction ||
          date(row.period_start) !== input.period_start ||
          date(row.period_end) !== input.period_end
        )
          throw DomainError.forbidden(
            "Manual reference does not match snapshot",
          );
        if (!["locked", "exported"].includes(row.workflow_status))
          throw DomainError.invalidState(
            "Manual reference requires locked or exported snapshot",
          );
        const updated = await this.repo.transition(
          input.report_id,
          "submitted",
          tx,
          { file_ref: input.file_ref, submission_mode: "manual_recorded" },
        );
        await this.audit.record(tx, {
          operation: "reporting.mtuha.manual_reference",
          resourceType: "mtuha_report",
          resourceId: input.report_id,
          after: {
            reference: input.file_ref,
            manual: true,
            government_submission: false,
          },
        });
        return updated;
      }
      const rec = await this.repo.recordReport(
        {
          ...input,
          facility_id: facility,
          jurisdiction,
          status: "submitted",
          submission_mode: "manual_recorded",
        },
        tx,
      );
      await this.audit.record(tx, {
        operation: "reporting.mtuha.manual_reference",
        resourceType: "mtuha_report",
        resourceId: String(rec.report_id),
        after: {
          reference: input.file_ref,
          manual: true,
          government_submission: false,
        },
      });
      return rec;
    });
  }

  listReports(start: string, end: string) {
    validateMtuhaPeriod(start, end);
    return this.repo.listReports(start, end);
  }
  catalogue(jurisdiction?: string) {
    return this.repo.catalogue(
      jurisdiction ? validateMtuhaJurisdiction(jurisdiction) : undefined,
    );
  }
  async registerCatalogue(input: Record<string, unknown>) {
    this.permission("tenant:admin");
    if (
      typeof input.form_identifier !== "string" ||
      !input.form_identifier.trim() ||
      typeof input.form_title !== "string" ||
      !input.form_title.trim()
    )
      throw DomainError.validation("Catalogue identifier and title required");
    if (
      input.scope &&
      !["NATIONAL", "INTERNAL_BEYU"].includes(String(input.scope))
    )
      throw DomainError.validation("Invalid catalogue scope");
    if (
      input.verification_status !== undefined ||
      input.verified_at !== undefined ||
      input.verified_by !== undefined
    )
      throw DomainError.validation(
        "Verification is not granted through this endpoint",
      );
    const jurisdiction = validateMtuhaJurisdiction(input.jurisdiction);
    return this.repo.withIsolation(async (tx) => {
      const row = await this.repo.registerCatalogue(
        { ...input, jurisdiction },
        tx,
      );
      if (!row)
        throw DomainError.conflict("MTUHA catalogue entry already exists");
      await this.audit.record(tx, {
        operation: "reporting.mtuha.catalogue.register",
        resourceType: "mtuha_catalogue",
        resourceId: String(row.catalogue_id),
        after: { verification_status: "UNVERIFIED" },
      });
      return row;
    });
  }
  private permission(name: string): void {
    if (!this.repo.permissions().includes(name))
      throw DomainError.forbidden(`${name} required`);
  }
}
