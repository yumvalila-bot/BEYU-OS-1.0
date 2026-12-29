import { randomUUID } from "crypto";
import { AuditService } from "../audit/audit.service";
import { TenantContext } from "../../common/security/tenant-context";
import { DomainError } from "../../common/errors/domain.error";
import { inTx } from "../../common/db/crud-factory";
import { DbConnection } from "../identity/db-connection";
import { validateMtuhaPeriod } from "./mtuha.contract";

export type MtuhaDomain =
  | "opd"
  | "ipd"
  | "laboratory"
  | "imaging"
  | "pharmacy"
  | "ambulance"
  | "public_health"
  | "mortality"
  | "maternal_perinatal"
  | "disease_surveillance";
export interface MtuhaPeriod {
  startInclusive: string;
  endExclusive: string;
}
export interface MtuhaAggregate {
  domain: MtuhaDomain;
  metric: string;
  value: number | Record<string, number> | null;
  sourceRecordIds: string[];
  evidence: "RECORDED" | "DERIVED" | "UNAVAILABLE";
}
export interface MtuhaReport {
  reportId: string;
  facilityId: string | null;
  tenantId: string;
  entityCode: string | null;
  countryCode: string;
  period: MtuhaPeriod;
  generatedAt: string;
  aggregates: MtuhaAggregate[];
  mappingVersion: string | null;
  mappingStatus: "complete" | "incomplete";
  missingMappings: string[];
  submissionStatus: "DRAFT" | "READY" | "BLOCKED" | "SUBMITTED" | "FAILED";
  liveSubmissionStatus: "BLOCKED";
  submissionBlockedReason?: string;
  auditRecordId: string | null;
}
interface Mapping {
  internalMetric: string;
  nationalCode: string | null;
  description: string;
  verified: boolean;
}

export class MtuhaMappingRegistry {
  private mappings: Record<MtuhaDomain, Mapping[]> = {
    opd: [],
    ipd: [],
    laboratory: [],
    imaging: [],
    pharmacy: [],
    ambulance: [],
    public_health: [],
    mortality: [],
    maternal_perinatal: [],
    disease_surveillance: [],
  };
  registerMapping(
    domain: MtuhaDomain,
    internalMetric: string,
    nationalCode: string | null,
    description: string,
    verified = false,
  ): void {
    if (this.mappings[domain].some((m) => m.internalMetric === internalMetric))
      throw DomainError.conflict("Duplicate MTUHA metric mapping");
    this.mappings[domain].push({
      internalMetric,
      nationalCode,
      description,
      verified,
    });
  }
  codeFor(domain: MtuhaDomain, internalMetric: string): string | null {
    const m = this.mappings[domain].find(
      (item) => item.internalMetric === internalMetric,
    );
    return m?.verified ? m.nationalCode : null;
  }
  count(): number {
    return Object.values(this.mappings).reduce((n, list) => n + list.length, 0);
  }
  missing(): Array<{ domain: MtuhaDomain; internalMetric: string }> {
    const out: Array<{ domain: MtuhaDomain; internalMetric: string }> = [];
    for (const d of Object.keys(this.mappings) as MtuhaDomain[])
      for (const m of this.mappings[d])
        if (!m.nationalCode || !m.verified)
          out.push({ domain: d, internalMetric: m.internalMetric });
    return out;
  }
}

/** Internal deterministic aggregates; an empty registry never produces an official national code. */
export async function buildMtuhaReport(
  db: DbConnection,
  tenantId: string,
  entityCode: string | null,
  countryCode: string,
  facilityId: string | null,
  period: MtuhaPeriod,
  mappings: MtuhaMappingRegistry,
  actorGlobalUserId: string,
  audit: AuditService,
  tenantCtx: TenantContext,
): Promise<MtuhaReport> {
  validateMtuhaPeriod(period.startInclusive, period.endExclusive);
  const ambient = tenantCtx.require();
  const ambientActorId = ambient.globalUserId ?? ambient.userId;
  if (actorGlobalUserId && ambientActorId !== actorGlobalUserId)
    throw DomainError.unauthorized(
      `MTUHA actor mismatch: caller supplied ${actorGlobalUserId} but the authenticated actor is ${ambientActorId}`,
    );
  if (ambient.tenantId !== tenantId)
    throw DomainError.forbidden("MTUHA tenant mismatch");
  if (entityCode && ambient.entityCode && ambient.entityCode !== entityCode)
    throw DomainError.forbidden("MTUHA entity mismatch");
  if (ambient.countryCode && ambient.countryCode !== countryCode)
    throw DomainError.forbidden("MTUHA country mismatch");
  if (facilityId && !ambient.facilityId)
    throw DomainError.forbidden("MTUHA facility context unverified");
  if (ambient.facilityId && facilityId && ambient.facilityId !== facilityId)
    throw DomainError.forbidden("MTUHA facility mismatch");
  const effectiveFacility = facilityId ?? ambient.facilityId ?? null;
  const aggregates: MtuhaAggregate[] = [];
  return inTx(db, tenantCtx, async (tx) => {
    const opd = await tx.query<{ n: number; unique_patients: number }>(
      `SELECT count(*)::int AS n, count(DISTINCT patient_id)::int AS unique_patients FROM health.encounters
      WHERE tenant_id=$1::uuid AND started_at >= $2::date AND started_at < $3::date AND voided_at IS NULL
        AND kind IN ('ambulatory','emergency') AND status='completed' AND ($4::uuid IS NULL OR facility_id=$4::uuid)`,
      [tenantId, period.startInclusive, period.endExclusive, effectiveFacility],
    );
    const ph = await tx.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM health.dispenses WHERE tenant_id=$1::uuid AND dispensed_at >= $2::date AND dispensed_at < $3::date AND voided_at IS NULL AND status='dispensed' AND ($4::uuid IS NULL OR facility_id=$4::uuid)`,
      [tenantId, period.startInclusive, period.endExclusive, effectiveFacility],
    );
    if (!opd[0] || !ph[0])
      throw DomainError.unavailable(
        "MTUHA source aggregate unavailable; no zero was fabricated",
      );
    aggregates.push({
      domain: "opd",
      metric: "opd_encounters_total",
      value: Number(opd[0].n),
      sourceRecordIds: [],
      evidence: "DERIVED",
    });
    aggregates.push({
      domain: "opd",
      metric: "opd_unique_patients",
      value: Number(opd[0].unique_patients),
      sourceRecordIds: [],
      evidence: "DERIVED",
    });
    aggregates.push({
      domain: "pharmacy",
      metric: "pharmacy_dispenses_total",
      value: Number(ph[0].n),
      sourceRecordIds: [],
      evidence: "DERIVED",
    });
    const missing = mappings.missing();
    for (const a of aggregates)
      if (
        !mappings.codeFor(a.domain, a.metric) &&
        !missing.some(
          (m) => m.domain === a.domain && m.internalMetric === a.metric,
        )
      )
        missing.push({ domain: a.domain, internalMetric: a.metric });
    const required = aggregates.every(
      (a) => mappings.codeFor(a.domain, a.metric) !== null,
    );
    const mappingStatus =
      mappings.count() > 0 && required && missing.length === 0
        ? "complete"
        : "incomplete";
    const submissionStatus = "BLOCKED";
    const auditRecordId = await audit.record(tx, {
      operation: "mtuha.report.generate",
      resourceType: "mtuha_report",
      resourceId: `${period.startInclusive}:${period.endExclusive}`,
      metadata: {
        period,
        mappingStatus,
        submissionStatus,
        facilityId: effectiveFacility,
      },
      sourceService: "health-api",
    });
    return {
      reportId: `mtuha-${randomUUID()}`,
      facilityId: effectiveFacility,
      tenantId,
      entityCode,
      countryCode,
      period,
      generatedAt: new Date().toISOString(),
      aggregates,
      mappingVersion: null,
      mappingStatus,
      missingMappings: missing.map((m) => `${m.domain}:${m.internalMetric}`),
      submissionStatus,
      liveSubmissionStatus: "BLOCKED",
      submissionBlockedReason:
        mappingStatus === "incomplete"
          ? "MTUHA_MAPPINGS_INCOMPLETE"
          : "MTUHA_LIVE_SUBMISSION_DISABLED",
      auditRecordId,
    };
  });
}
