/**
 * Clinical research domain (migration 054).
 *
 * Scope: protocols, ethics submissions (recording an INDEPENDENT committee's
 * decision), amendments, participants, protocol visits, adverse events,
 * protocol deviations and research datasets with access grants.
 *
 * THE RULES THAT MATTER MOST
 *
 *  1. BEYU does not approve research. `recordEthicsDecision` stores what a
 *     named external committee decided, together with that committee's own
 *     reference. A decision of anything other than `pending` without a
 *     `committee_reference` is refused here AND by a CHECK constraint in the
 *     schema. No code path in this platform can mint an approval.
 *
 *  2. Enrolment is gated, in this order:
 *       protocol.status === 'active'
 *       → an ethics decision of approved / approved_with_conditions that has
 *         not expired
 *       → a verified, active `health.consents` row with purpose 'research'
 *         belonging to the SAME patient
 *       → a canonical patient link
 *     Every gate throws a DomainError; nothing is best-effort. A study
 *     participant who exists without consent is a research-integrity failure,
 *     not a data-entry inconvenience.
 *
 *  3. The study identifier (`participant_code`) is assigned by the protocol and
 *     is NOT the medical record number. The MRN link stays inside
 *     `patient_id`, so a study extract cannot be joined back to a hospital
 *     record by accident.
 *
 *  4. Datasets: `release` requires permission `research:data_release` (held by
 *     the ethics administrator, not the researcher), and the schema refuses to
 *     move a dataset with `deidentification = 'none'` out of `draft`.
 *
 *  5. Adverse-event relatedness and severity are RECORDED CLINICAL JUDGEMENTS
 *     supplied by a named investigator. Nothing in this file computes them, and
 *     NOELIA may never write them (the AI module has no route to this service).
 *
 * NO EXTERNAL SYSTEM IS CONTACTED FROM HERE. Regulatory submission (e.g. a
 * national research register) is an explicit, separately authorised adapter and
 * is NOT implemented — `authority_reported_at` may only be set together with a
 * `authority_reference` supplied by a human who did the submission.
 */
import { Inject, Injectable } from "@nestjs/common";
import {
  ResourceDomainService,
  ResourceRepository,
  ResourceSpec,
} from "../../common/db/resource-kit";
import { DbConnection, DB_CONNECTION } from "../identity/db-connection";
import { TenantContext } from "../../common/security/tenant-context";
import { AuditService } from "../audit/audit.service";
import { EventOutboxService } from "../events/event-outbox.service";
import { DomainError } from "../../common/errors/domain.error";

const DESIGN_VALUES = [
  "observational",
  "interventional",
  "qualitative",
  "mixed_methods",
  "registry",
  "secondary_data",
  "diagnostic_accuracy",
  "other",
] as const;
const PHASE_VALUES = ["not_applicable", "i", "ii", "iii", "iv"] as const;
const RISK_VALUES = ["minimal", "low", "moderate", "high"] as const;
const SEVERITY_VALUES = [
  "mild",
  "moderate",
  "severe",
  "life_threatening",
  "fatal",
] as const;
const RELATEDNESS_VALUES = [
  "unrelated",
  "unlikely",
  "possible",
  "probable",
  "definite",
] as const;
const OUTCOME_VALUES = [
  "recovered",
  "recovering",
  "not_recovered",
  "fatal",
  "unknown",
] as const;
const DEVIATION_CATEGORIES = [
  "eligibility",
  "consent",
  "procedure",
  "data_capture",
  "safety_reporting",
  "other",
] as const;
const DEVIATION_SEVERITY = ["minor", "major", "critical"] as const;
const DEIDENTIFICATION = ["pseudonymized", "anonymized", "none"] as const;
const ACCESS_LEVELS = [
  "internal",
  "named_researchers",
  "external_approved",
] as const;

/** Ethics decisions that authorise enrolment. */
const AUTHORISING_DECISIONS = new Set(["approved", "approved_with_conditions"]);

// ── specs ────────────────────────────────────────────────────────────────────
export const PROTOCOL_SPEC: ResourceSpec = {
  table: "health.research_protocols",
  pk: "protocol_id",
  insertColumns: [
    "title",
    "short_title",
    "research_question",
    "design",
    "phase",
    "sponsor_name",
    "funder_name",
    "institution",
    "principal_investigator_id",
    "facility_id",
    "department_id",
    "target_enrolment",
    "planned_start",
    "planned_end",
    "protocol_version",
    "risk_level",
    "summary",
    "idempotency_key",
  ],
  updateColumns: [
    "title",
    "short_title",
    "research_question",
    "design",
    "phase",
    "sponsor_name",
    "funder_name",
    "institution",
    "principal_investigator_id",
    "facility_id",
    "department_id",
    "target_enrolment",
    "planned_start",
    "planned_end",
    "risk_level",
    "summary",
  ],
  resourceType: "research_protocol",
  auditPrefix: "research_protocol",
  idempotencyColumn: "idempotency_key",
  numberColumn: "protocol_no",
  numberPrefix: "RSP",
  listOrder: "health.research_protocols.created_at DESC",
  event: {
    eventType: "health.research.protocol_state_changed",
    domain: "clinical",
    operation: "research.protocol",
    subjectType: "research_protocol",
    classification: "CONFIDENTIAL",
  },
};

export const ETHICS_SPEC: ResourceSpec = {
  table: "health.research_ethics_submissions",
  pk: "submission_id",
  insertColumns: [
    "protocol_id",
    "committee_name",
    "approval_authority",
    "committee_reference",
    "submitted_at",
    "valid_from",
    "valid_until",
    "approved_scope",
    "evidence_document_id",
    "idempotency_key",
  ],
  updateColumns: [
    "committee_name",
    "approval_authority",
    "valid_from",
    "valid_until",
    "conditions",
    "approved_scope",
    "evidence_document_id",
  ],
  resourceType: "research_ethics_submission",
  auditPrefix: "research_ethics",
  idempotencyColumn: "idempotency_key",
  numberColumn: "submission_no",
  numberPrefix: "ETH",
  listOrder: "health.research_ethics_submissions.created_at DESC",
  event: {
    eventType: "health.research.ethics_decided",
    domain: "clinical",
    operation: "research.ethics",
    subjectType: "research_ethics_submission",
    classification: "RESTRICTED",
  },
};

export const AMENDMENT_SPEC: ResourceSpec = {
  table: "health.research_protocol_amendments",
  pk: "amendment_id",
  insertColumns: [
    "protocol_id",
    "description",
    "changes_summary",
    "affects_participant_safety",
    "requires_reconsent",
    "ethics_submission_id",
    "idempotency_key",
  ],
  updateColumns: [
    "description",
    "changes_summary",
    "affects_participant_safety",
    "requires_reconsent",
    "ethics_submission_id",
  ],
  resourceType: "research_amendment",
  auditPrefix: "research_amendment",
  idempotencyColumn: "idempotency_key",
  numberColumn: "amendment_no",
  numberPrefix: "AMD",
  listOrder: "health.research_protocol_amendments.created_at DESC",
};

export const PARTICIPANT_SPEC: ResourceSpec = {
  table: "health.research_participants",
  pk: "participant_id",
  insertColumns: [
    "participant_code",
    "protocol_id",
    "patient_id",
    "facility_id",
    "data_use_scope",
    "idempotency_key",
  ],
  updateColumns: ["data_use_scope", "facility_id"],
  resourceType: "research_participant",
  auditPrefix: "research_participant",
  idempotencyColumn: "idempotency_key",
  numberColumn: "participant_no",
  numberPrefix: "PST",
  listOrder: "health.research_participants.created_at DESC",
  event: {
    eventType: "health.research.participant_state_changed",
    domain: "clinical",
    operation: "research.participant",
    subjectType: "research_participant",
    classification: "HIGHLY_RESTRICTED",
  },
};

export const VISIT_SPEC: ResourceSpec = {
  table: "health.research_visits",
  pk: "visit_id",
  insertColumns: [
    "participant_id",
    "visit_code",
    "scheduled_date",
    "window_start",
    "window_end",
    "procedure_summary",
  ],
  updateColumns: [
    "scheduled_date",
    "window_start",
    "window_end",
    "procedure_summary",
  ],
  resourceType: "research_visit",
  auditPrefix: "research_visit",
  numberColumn: "visit_no",
  numberPrefix: "RSV",
  listOrder: "health.research_visits.scheduled_date ASC",
};

export const ADVERSE_EVENT_SPEC: ResourceSpec = {
  table: "health.research_adverse_events",
  pk: "ae_id",
  insertColumns: [
    "protocol_id",
    "participant_id",
    "term",
    "onset_date",
    "severity",
    "relatedness",
    "serious",
    "seriousness_criteria",
    "outcome",
    "resolved_at",
    "authority_report_required",
  ],
  updateColumns: [
    "term",
    "onset_date",
    "severity",
    "relatedness",
    "serious",
    "seriousness_criteria",
    "outcome",
    "resolved_at",
    "authority_report_required",
  ],
  resourceType: "research_adverse_event",
  auditPrefix: "research_ae",
  numberColumn: "ae_no",
  numberPrefix: "RAE",
  listOrder: "health.research_adverse_events.reported_at DESC",
  event: {
    eventType: "health.research.adverse_event_reported",
    domain: "clinical",
    operation: "research.adverse_event",
    subjectType: "research_adverse_event",
    classification: "RESTRICTED",
  },
};

export const DEVIATION_SPEC: ResourceSpec = {
  table: "health.research_protocol_deviations",
  pk: "deviation_id",
  insertColumns: [
    "protocol_id",
    "participant_id",
    "category",
    "description",
    "severity",
    "occurred_on",
    "identified_on",
    "corrective_action",
    "preventive_action",
    "ethics_submission_id",
  ],
  updateColumns: [
    "description",
    "severity",
    "corrective_action",
    "preventive_action",
    "ethics_submission_id",
  ],
  resourceType: "research_deviation",
  auditPrefix: "research_deviation",
  numberColumn: "deviation_no",
  numberPrefix: "RDV",
  listOrder: "health.research_protocol_deviations.created_at DESC",
};

export const DATASET_SPEC: ResourceSpec = {
  table: "health.research_datasets",
  pk: "dataset_id",
  insertColumns: [
    "protocol_id",
    "name",
    "purpose",
    "deidentification",
    "row_scope_note",
    "version",
    "lineage_note",
    "retention_until",
    "access_level",
  ],
  updateColumns: [
    "name",
    "purpose",
    "row_scope_note",
    "version",
    "lineage_note",
    "retention_until",
    "access_level",
  ],
  resourceType: "research_dataset",
  auditPrefix: "research_dataset",
  numberColumn: "dataset_no",
  numberPrefix: "RDS",
  listOrder: "health.research_datasets.created_at DESC",
  event: {
    eventType: "health.research.dataset_state_changed",
    domain: "clinical",
    operation: "research.dataset",
    subjectType: "research_dataset",
    classification: "RESTRICTED",
  },
};

export const DATASET_GRANT_SPEC: ResourceSpec = {
  table: "health.research_dataset_grants",
  pk: "grant_id",
  insertColumns: ["dataset_id", "global_user_id", "purpose", "valid_until"],
  updateColumns: ["purpose", "valid_until"],
  resourceType: "research_dataset_grant",
  auditPrefix: "research_dataset_grant",
  statusColumn: "status",
  listOrder: "health.research_dataset_grants.created_at DESC",
  event: {
    eventType: "health.research.dataset_access_granted",
    domain: "clinical",
    operation: "research.dataset_grant",
    subjectType: "research_dataset_grant",
    classification: "RESTRICTED",
  },
};

// ── repositories ─────────────────────────────────────────────────────────────
@Injectable()
export class ResearchProtocolRepository extends ResourceRepository {
  constructor(@Inject(DB_CONNECTION) db: DbConnection, ctx: TenantContext) {
    super(db, ctx, PROTOCOL_SPEC);
  }
}
@Injectable()
export class ResearchEthicsRepository extends ResourceRepository {
  constructor(@Inject(DB_CONNECTION) db: DbConnection, ctx: TenantContext) {
    super(db, ctx, ETHICS_SPEC);
  }
}
@Injectable()
export class ResearchAmendmentRepository extends ResourceRepository {
  constructor(@Inject(DB_CONNECTION) db: DbConnection, ctx: TenantContext) {
    super(db, ctx, AMENDMENT_SPEC);
  }
}
@Injectable()
export class ResearchParticipantRepository extends ResourceRepository {
  constructor(@Inject(DB_CONNECTION) db: DbConnection, ctx: TenantContext) {
    super(db, ctx, PARTICIPANT_SPEC);
  }
}
@Injectable()
export class ResearchVisitRepository extends ResourceRepository {
  constructor(@Inject(DB_CONNECTION) db: DbConnection, ctx: TenantContext) {
    super(db, ctx, VISIT_SPEC);
  }
}
@Injectable()
export class ResearchAdverseEventRepository extends ResourceRepository {
  constructor(@Inject(DB_CONNECTION) db: DbConnection, ctx: TenantContext) {
    super(db, ctx, ADVERSE_EVENT_SPEC);
  }
}
@Injectable()
export class ResearchDeviationRepository extends ResourceRepository {
  constructor(@Inject(DB_CONNECTION) db: DbConnection, ctx: TenantContext) {
    super(db, ctx, DEVIATION_SPEC);
  }
}
@Injectable()
export class ResearchDatasetRepository extends ResourceRepository {
  constructor(@Inject(DB_CONNECTION) db: DbConnection, ctx: TenantContext) {
    super(db, ctx, DATASET_SPEC);
  }
}
@Injectable()
export class ResearchDatasetGrantRepository extends ResourceRepository {
  constructor(@Inject(DB_CONNECTION) db: DbConnection, ctx: TenantContext) {
    super(db, ctx, DATASET_GRANT_SPEC);
  }
}

/** Protocol lifecycle. Anything not listed is refused. */
const PROTOCOL_TRANSITIONS: Record<string, Set<string>> = {
  draft: new Set(["submitted", "withdrawn"]),
  submitted: new Set(["approved", "draft", "withdrawn"]),
  approved: new Set(["active", "withdrawn"]),
  active: new Set(["suspended", "closed"]),
  suspended: new Set(["active", "closed", "withdrawn"]),
  closed: new Set([]),
  withdrawn: new Set([]),
};

const PARTICIPANT_TRANSITIONS: Record<string, Set<string>> = {
  screened: new Set(["eligible", "ineligible", "screen_failed", "withdrawn"]),
  eligible: new Set(["enrolled", "withdrawn"]),
  ineligible: new Set([]),
  screen_failed: new Set([]),
  enrolled: new Set(["active", "withdrawn", "lost_to_followup", "completed"]),
  active: new Set(["completed", "withdrawn", "lost_to_followup"]),
  completed: new Set([]),
  withdrawn: new Set([]),
  lost_to_followup: new Set([]),
};

@Injectable()
export class ResearchService extends ResourceDomainService {
  constructor(
    @Inject(DB_CONNECTION) db: DbConnection,
    private readonly ctx: TenantContext,
    audit: AuditService,
    private readonly events: EventOutboxService,
    private readonly protocols: ResearchProtocolRepository,
    private readonly ethics: ResearchEthicsRepository,
    private readonly amendments: ResearchAmendmentRepository,
    private readonly participants: ResearchParticipantRepository,
    private readonly visits: ResearchVisitRepository,
    private readonly adverseEvents: ResearchAdverseEventRepository,
    private readonly deviations: ResearchDeviationRepository,
    private readonly datasets: ResearchDatasetRepository,
    private readonly datasetGrants: ResearchDatasetGrantRepository,
  ) {
    super(
      { repo: protocols, audit, db, tenantCtx: ctx, outbox: events },
      PROTOCOL_SPEC,
      {
        transitions: PROTOCOL_TRANSITIONS,
        closedAtColumn: null as unknown as string, // protocols have no closed_at column
        validateCreate: (input) => {
          const errors: Record<string, string[]> = {};
          if (!input.title || String(input.title).trim().length === 0)
            errors.title = ["required"];
          if (
            input.design !== undefined &&
            !DESIGN_VALUES.includes(input.design as any)
          )
            errors.design = [`must be one of ${DESIGN_VALUES.join(", ")}`];
          if (
            input.phase !== undefined &&
            !PHASE_VALUES.includes(input.phase as any)
          )
            errors.phase = [`must be one of ${PHASE_VALUES.join(", ")}`];
          if (
            input.risk_level !== undefined &&
            !RISK_VALUES.includes(input.risk_level as any)
          )
            errors.risk_level = [`must be one of ${RISK_VALUES.join(", ")}`];
          if (Object.keys(errors).length) throw DomainError.validation(errors);
        },
        eventPayload: (kind, row) => ({
          protocolId: String(row.protocol_id),
          protocolNo: row.protocol_no ?? null,
          status: row.status ?? null,
          kind,
        }),
      },
    );
  }

  private get tenantId(): string {
    return this.ctx.tenantId();
  }

  // ── protocols ─────────────────────────────────────────────────────────────
  createProtocol(input: Record<string, unknown>) {
    return super.create({ ...input, status: "draft" });
  }

  getProtocol(protocolId: string) {
    return super.get(protocolId);
  }

  updateProtocol(protocolId: string, patch: Record<string, unknown>) {
    return this.atomic(
      "research_protocol.update",
      "research_protocol",
      async (tx) => {
        const row = await this.protocols.findById(protocolId, tx);
        if (!row) throw DomainError.notFound("research_protocol", protocolId);
        if (!["draft", "submitted"].includes(String(row.status)))
          throw DomainError.conflict(
            "An approved or active protocol is changed by an amendment, not by editing the approved document",
          );
        return this.protocols.patch(tx, protocolId, patch);
      },
      () => protocolId,
    );
  }

  async transitionProtocol(protocolId: string, to: string) {
    if (
      !PROTOCOL_TRANSITIONS[to] &&
      !Object.values(PROTOCOL_TRANSITIONS).some((s) => s.has(to))
    )
      throw DomainError.validation({ status: [`unknown status '${to}'`] });
    return this.transition(protocolId, to);
  }

  // ── ethics ────────────────────────────────────────────────────────────────
  /** Register a submission with a committee. This asserts nothing about it. */
  createEthicsSubmission(protocolId: string, input: Record<string, unknown>) {
    return this.atomic(
      "research_ethics.create",
      "research_ethics_submission",
      async (tx) => {
        const protocol = await this.protocols.findById(protocolId, tx);
        if (!protocol)
          throw DomainError.notFound("research_protocol", protocolId);
        const errors: Record<string, string[]> = {};
        if (!input.committee_name)
          errors.committee_name = ["the named committee is required"];
        if (!input.approval_authority)
          errors.approval_authority = [
            "the authority that decides must be named; BEYU is never the approving authority",
          ];
        if (Object.keys(errors).length) throw DomainError.validation(errors);
        // insertWith is used (not the whitelisted insert) because `status` and
        // `decision` are server-owned columns: a caller may never set them.
        return this.ethics.insertWith(tx, {
          protocol_id: protocolId,
          submission_no: this.ethics.newReference(),
          committee_name: input.committee_name,
          approval_authority: input.approval_authority,
          committee_reference: input.committee_reference ?? null,
          submitted_at: input.submitted_at ?? new Date().toISOString(),
          valid_from: input.valid_from ?? null,
          valid_until: input.valid_until ?? null,
          approved_scope: input.approved_scope ?? null,
          evidence_document_id: input.evidence_document_id ?? null,
          status: "pending",
          decision: "pending",
        });
      },
      () => protocolId,
    );
  }

  /**
   * Record the committee's decision. `committee_reference` is that committee's
   * own approval number — the evidence that a human authority outside this
   * platform decided.
   */
  recordEthicsDecision(
    submissionId: string,
    input: {
      decision: string;
      committee_reference?: string;
      decided_at?: string;
      valid_from?: string;
      valid_until?: string;
      conditions?: string;
      approved_scope?: string;
    },
  ) {
    const decision = String(input?.decision ?? "");
    const allowed = [
      "approved",
      "approved_with_conditions",
      "rejected",
      "withdrawn",
      "expired",
    ];
    return this.atomic(
      "research_ethics.decision",
      "research_ethics_submission",
      async (tx) => {
        const row = await this.ethics.findById(submissionId, tx);
        if (!row)
          throw DomainError.notFound(
            "research_ethics_submission",
            submissionId,
          );
        if (!allowed.includes(decision))
          throw DomainError.validation({
            decision: [`must be one of ${allowed.join(", ")}`],
          });
        if (
          !input.committee_reference ||
          String(input.committee_reference).trim() === ""
        )
          throw DomainError.validation({
            committee_reference: [
              "the committee's own reference is required: this platform records an external decision, it does not make one",
            ],
          });
        if (
          AUTHORISING_DECISIONS.has(decision) &&
          !(input.valid_until ?? row.valid_until)
        )
          throw DomainError.validation({
            valid_until: [
              "an approval must carry an expiry date; an approval with no end date is an approval nobody reviews",
            ],
          });
        const decidedAt = input.decided_at
          ? new Date(input.decided_at)
          : new Date();
        const updated = await this.ethics.patch(tx, submissionId, {
          conditions: input.conditions,
          approved_scope: input.approved_scope,
          valid_from: input.valid_from,
          valid_until: input.valid_until,
        });
        const rows = await tx.query<any>(
          `UPDATE health.research_ethics_submissions
              SET status = $2, decision = $2, decided_at = $3,
                  committee_reference = $4, updated_by = $5
            WHERE submission_id = $1 AND tenant_id = $6 AND voided_at IS NULL
          RETURNING *`,
          [
            submissionId,
            decision,
            decidedAt.toISOString(),
            input.committee_reference,
            this.requireActor().userId,
            this.tenantId,
          ],
        );
        void updated;
        const result = rows[0] ?? null;
        if (!result)
          throw DomainError.notFound(
            "research_ethics_submission",
            submissionId,
          );
        // An approval decays: the protocol does not silently stay approved once
        // the committee's validity window closes.
        if (decision === "expired" || decision === "withdrawn") {
          await tx.query(
            `UPDATE health.research_protocols
                SET status = 'suspended', updated_by = $3
              WHERE protocol_id = $1 AND tenant_id = $2 AND status = 'active' AND voided_at IS NULL`,
            [row.protocol_id, this.tenantId, this.requireActor().userId],
          );
        }
        return result;
      },
      () => submissionId,
    );
  }

  listEthics(protocolId: string) {
    return this.ethics.query<any>(
      `SELECT * FROM health.research_ethics_submissions
        WHERE protocol_id = $1 AND tenant_id = $2 AND voided_at IS NULL
        ORDER BY created_at DESC`,
      [protocolId, this.tenantId],
    );
  }

  /**
   * The single source of truth for "may this protocol enrol anyone right now?".
   * Returns the authorising submission or throws. Used by enrol().
   */
  private async requireAuthorisingEthics(tx: DbConnection, protocolId: string) {
    const row = (
      await tx.query<any>(
        `SELECT submission_id, decision, valid_until, conditions, committee_reference
           FROM health.research_ethics_submissions
          WHERE protocol_id = $1 AND tenant_id = $2 AND voided_at IS NULL
            AND decision IN ('approved','approved_with_conditions')
            AND (valid_until IS NULL OR valid_until >= current_date)
          ORDER BY decided_at DESC NULLS LAST
          LIMIT 1`,
        [protocolId, this.tenantId],
      )
    )[0];
    if (!row)
      throw DomainError.conflict(
        "No current ethics approval: enrolment requires a committee decision of approved/approved_with_conditions that has not expired",
      );
    return row;
  }

  // ── amendments ────────────────────────────────────────────────────────────
  createAmendment(protocolId: string, input: Record<string, unknown>) {
    return this.atomic(
      "research_amendment.create",
      "research_amendment",
      async (tx) => {
        const protocol = await this.protocols.findById(protocolId, tx);
        if (!protocol)
          throw DomainError.notFound("research_protocol", protocolId);
        if (!input.description)
          throw DomainError.validation({ description: ["required"] });
        return this.amendments.insertWith(tx, {
          protocol_id: protocolId,
          amendment_no: this.amendments.newReference(),
          description: input.description,
          changes_summary: input.changes_summary ?? null,
          affects_participant_safety: !!input.affects_participant_safety,
          requires_reconsent: !!input.requires_reconsent,
          ethics_submission_id: input.ethics_submission_id ?? null,
          status: "draft",
        });
      },
      () => protocolId,
    );
  }

  approveAmendment(amendmentId: string) {
    return this.atomic(
      "research_amendment.approve",
      "research_amendment",
      async (tx) => {
        const row = await this.amendments.findById(amendmentId, tx);
        if (!row) throw DomainError.notFound("research_amendment", amendmentId);
        if (row.status === "approved")
          throw DomainError.conflict("amendment is already approved");
        const rows = await tx.query<any>(
          `UPDATE health.research_protocol_amendments
              SET status = 'approved', approved_at = now(), updated_by = $2
            WHERE amendment_id = $1 AND tenant_id = $3 AND voided_at IS NULL
          RETURNING *`,
          [amendmentId, this.requireActor().userId, this.tenantId],
        );
        const updated = rows[0] ?? null;
        if (!updated)
          throw DomainError.notFound("research_amendment", amendmentId);
        // A protocol whose amendment is approved moves to a new version label.
        if (updated.affects_participant_safety) {
          await tx.query(
            `UPDATE health.research_protocols
                SET protocol_version = protocol_version || '.a', updated_by = $3
              WHERE protocol_id = $1 AND tenant_id = $2 AND voided_at IS NULL`,
            [updated.protocol_id, this.tenantId, this.requireActor().userId],
          );
        }
        return updated;
      },
      () => amendmentId,
    );
  }

  // ── participants ──────────────────────────────────────────────────────────
  /** Screen a person for a protocol. Identity optional; code mandatory. */
  screenParticipant(protocolId: string, input: Record<string, unknown>) {
    return this.atomic(
      "research_participant.screen",
      "research_participant",
      async (tx) => {
        const protocol = await this.protocols.findById(protocolId, tx);
        if (!protocol)
          throw DomainError.notFound("research_protocol", protocolId);
        if (!input.participant_code)
          throw DomainError.validation({
            participant_code: [
              "a study identifier is required; the medical record number is never the study identifier",
            ],
          });
        if (input.patient_id) {
          const patient = (
            await tx.query<any>(
              `SELECT patient_id FROM health.patients
                WHERE patient_id = $1 AND tenant_id = $2 AND voided_at IS NULL`,
              [input.patient_id, this.tenantId],
            )
          )[0];
          if (!patient)
            throw DomainError.notFound("patient", String(input.patient_id));
        }
        return this.participants.insertWith(tx, {
          participant_no: this.participants.newReference(),
          participant_code: input.participant_code,
          protocol_id: protocolId,
          patient_id: input.patient_id ?? null,
          facility_id: input.facility_id ?? null,
          data_use_scope: input.data_use_scope ?? [],
          status: "screened",
          screened_at: new Date().toISOString(),
        });
      },
      () => protocolId,
    );
  }

  /**
   * Link evidence of consent to a participant. The consent row is re-verified
   * independently of its own lifecycle state: purpose must be 'research', it
   * must be active, unexpired, and belong to the same patient.
   */
  linkConsent(participantId: string, consentId: string) {
    return this.atomic(
      "research_participant.consent_link",
      "research_participant",
      async (tx) => {
        const participant = await this.participants.findById(participantId, tx);
        if (!participant)
          throw DomainError.notFound("research_participant", participantId);
        if (!participant.patient_id)
          throw DomainError.conflict(
            "Register the participant against the canonical patient record before recording research consent",
          );
        const consent = (
          await tx.query<any>(
            `SELECT consent_id, status, purpose, patient_id, effective_until
               FROM health.consents
              WHERE consent_id = $1 AND tenant_id = $2 AND voided_at IS NULL`,
            [consentId, this.tenantId],
          )
        )[0];
        if (!consent) throw DomainError.notFound("consent", consentId);
        if (String(consent.status) !== "active")
          throw DomainError.conflict(
            `Consent is ${consent.status}; only an active consent authorises research participation`,
          );
        if (String(consent.purpose).toLowerCase() !== "research")
          throw DomainError.conflict(
            `Consent purpose is '${consent.purpose}', not 'research' — treatment consent does not authorise research`,
          );
        if (consent.patient_id !== participant.patient_id)
          throw DomainError.conflict(
            "The consent belongs to a different patient",
          );
        if (
          consent.effective_until &&
          new Date(consent.effective_until) < new Date()
        )
          throw DomainError.conflict("Consent has expired");
        const rows = await tx.query<any>(
          `UPDATE health.research_participants
              SET consent_id = $2, consent_verified = true, updated_by = $3
            WHERE participant_id = $1 AND tenant_id = $4 AND voided_at IS NULL
          RETURNING *`,
          [participantId, consentId, this.requireActor().userId, this.tenantId],
        );
        const updated = rows[0] ?? null;
        if (!updated)
          throw DomainError.notFound("research_participant", participantId);
        return updated;
      },
      () => participantId,
    );
  }

  /**
   * Enrol. Refused unless the protocol is active, ethics is current, consent is
   * verified and the canonical patient link exists. No partially-enrolled state
   * is created.
   */
  enrolParticipant(participantId: string) {
    return this.atomic(
      "research_participant.enrol",
      "research_participant",
      async (tx) => {
        const participant = await this.participants.findById(participantId, tx);
        if (!participant)
          throw DomainError.notFound("research_participant", participantId);
        const protocol = await this.protocols.findById(
          String(participant.protocol_id),
          tx,
        );
        if (!protocol)
          throw DomainError.notFound(
            "research_protocol",
            String(participant.protocol_id),
          );
        if (String(protocol.status) !== "active")
          throw DomainError.conflict(
            `Protocol is ${protocol.status}; only an active protocol enrols participants`,
          );
        const ethics = await this.requireAuthorisingEthics(
          tx,
          String(protocol.protocol_id),
        );
        if (!participant.consent_verified || !participant.consent_id)
          throw DomainError.conflict(
            "Consent is not verified for this participant; enrolment without verified research consent is refused",
          );
        if (!participant.patient_id)
          throw DomainError.conflict(
            "A participant cannot be enrolled without the canonical patient link",
          );
        const current = String(participant.status);
        if (!(PARTICIPANT_TRANSITIONS[current] ?? new Set()).has("enrolled"))
          throw DomainError.conflict(
            `participant ${current} → enrolled is not allowed`,
          );
        const rows = await tx.query<any>(
          `UPDATE health.research_participants
              SET status = 'enrolled', enrolled_at = now(), updated_by = $2
            WHERE participant_id = $1 AND tenant_id = $3 AND voided_at IS NULL
          RETURNING *`,
          [participantId, this.requireActor().userId, this.tenantId],
        );
        const updated = rows[0] ?? null;
        if (!updated)
          throw DomainError.notFound("research_participant", participantId);
        return { ...updated, ethics_submission_id: ethics.submission_id };
      },
      () => participantId,
    );
  }

  withdrawParticipant(participantId: string, reason: string) {
    return this.atomic(
      "research_participant.withdraw",
      "research_participant",
      async (tx) => {
        const participant = await this.participants.findById(participantId, tx);
        if (!participant)
          throw DomainError.notFound("research_participant", participantId);
        const current = String(participant.status);
        if (["withdrawn", "completed"].includes(current))
          throw DomainError.conflict(`participant is already ${current}`);
        if (!reason || String(reason).trim() === "")
          throw DomainError.validation({
            withdrawal_reason: [
              "a withdrawal reason is required for research integrity review",
            ],
          });
        const rows = await tx.query<any>(
          `UPDATE health.research_participants
              SET status = 'withdrawn', withdrawn_at = now(),
                  withdrawal_reason = $2, updated_by = $3
            WHERE participant_id = $1 AND tenant_id = $4 AND voided_at IS NULL
          RETURNING *`,
          [participantId, reason, this.requireActor().userId, this.tenantId],
        );
        const updated = rows[0] ?? null;
        if (!updated)
          throw DomainError.notFound("research_participant", participantId);
        // Withdrawal stops future visits but never deletes collected data: the
        // record of participation is itself research evidence.
        await tx.query(
          `UPDATE health.research_visits
              SET status = 'withdrawn', updated_by = $2
            WHERE participant_id = $1 AND tenant_id = $3
              AND status IN ('scheduled','not_due') AND voided_at IS NULL`,
          [participantId, this.requireActor().userId, this.tenantId],
        );
        return updated;
      },
      () => participantId,
    );
  }

  listParticipants(protocolId: string) {
    return this.participants.query<any>(
      `SELECT participant_id, participant_no, participant_code, status,
              screened_at, enrolled_at, withdrawn_at, consent_verified
         FROM health.research_participants
        WHERE protocol_id = $1 AND tenant_id = $2 AND voided_at IS NULL
        ORDER BY created_at DESC LIMIT 500`,
      [protocolId, this.tenantId],
    );
  }

  // ── visits ────────────────────────────────────────────────────────────────
  scheduleVisit(participantId: string, input: Record<string, unknown>) {
    return this.atomic(
      "research_visit.schedule",
      "research_visit",
      async (tx) => {
        const participant = await this.participants.findById(participantId, tx);
        if (!participant)
          throw DomainError.notFound("research_participant", participantId);
        if (!input.visit_code)
          throw DomainError.validation({ visit_code: ["required"] });
        return this.visits.insertWith(tx, {
          participant_id: participantId,
          visit_no: this.visits.newReference(),
          visit_code: input.visit_code,
          scheduled_date: input.scheduled_date ?? null,
          window_start: input.window_start ?? null,
          window_end: input.window_end ?? null,
          procedure_summary: input.procedure_summary ?? null,
          status: input.scheduled_date ? "scheduled" : "not_due",
        });
      },
      () => participantId,
    );
  }

  completeVisit(visitId: string, input: { encounter_id?: string } = {}) {
    return this.atomic(
      "research_visit.complete",
      "research_visit",
      async (tx) => {
        const visit = await this.visits.findById(visitId, tx);
        if (!visit) throw DomainError.notFound("research_visit", visitId);
        if (String(visit.status) === "withdrawn")
          throw DomainError.conflict(
            "The participant has withdrawn; a withdrawn visit is not completed",
          );
        if (input.encounter_id) {
          const encounter = (
            await tx.query<any>(
              `SELECT encounter_id FROM health.encounters
                WHERE encounter_id = $1 AND tenant_id = $2 AND voided_at IS NULL`,
              [input.encounter_id, this.tenantId],
            )
          )[0];
          if (!encounter)
            throw DomainError.notFound("encounter", input.encounter_id);
        }
        const rows = await tx.query<any>(
          `UPDATE health.research_visits
              SET status = 'completed', completed_at = now(),
                  encounter_id = COALESCE($2, encounter_id), updated_by = $3
            WHERE visit_id = $1 AND tenant_id = $4 AND voided_at IS NULL
          RETURNING *`,
          [
            visitId,
            input.encounter_id ?? null,
            this.requireActor().userId,
            this.tenantId,
          ],
        );
        const updated = rows[0] ?? null;
        if (!updated) throw DomainError.notFound("research_visit", visitId);
        return updated;
      },
      () => visitId,
    );
  }

  // ── adverse events ────────────────────────────────────────────────────────
  reportAdverseEvent(protocolId: string, input: Record<string, unknown>) {
    return this.atomic(
      "research_ae.report",
      "research_adverse_event",
      async (tx) => {
        const protocol = await this.protocols.findById(protocolId, tx);
        if (!protocol)
          throw DomainError.notFound("research_protocol", protocolId);
        const errors: Record<string, string[]> = {};
        if (!input.term) errors.term = ["required"];
        if (
          input.severity !== undefined &&
          !SEVERITY_VALUES.includes(input.severity as any)
        )
          errors.severity = [`must be one of ${SEVERITY_VALUES.join(", ")}`];
        if (
          input.relatedness !== undefined &&
          !RELATEDNESS_VALUES.includes(input.relatedness as any)
        )
          errors.relatedness = [
            `must be one of ${RELATEDNESS_VALUES.join(", ")}`,
          ];
        if (
          input.outcome !== undefined &&
          !OUTCOME_VALUES.includes(input.outcome as any)
        )
          errors.outcome = [`must be one of ${OUTCOME_VALUES.join(", ")}`];
        if (Object.keys(errors).length) throw DomainError.validation(errors);
        if (input.participant_id) {
          const participant = await this.participants.findById(
            String(input.participant_id),
            tx,
          );
          if (!participant)
            throw DomainError.notFound(
              "research_participant",
              String(input.participant_id),
            );
          if (String(participant.protocol_id) !== String(protocolId))
            throw DomainError.conflict(
              "The participant belongs to a different protocol",
            );
        }
        return this.adverseEvents.insertWith(tx, {
          protocol_id: protocolId,
          ae_no: this.adverseEvents.newReference(),
          participant_id: input.participant_id ?? null,
          term: input.term,
          onset_date: input.onset_date ?? null,
          severity: input.severity ?? "mild",
          relatedness: input.relatedness ?? "unrelated",
          serious: !!input.serious,
          seriousness_criteria: input.seriousness_criteria ?? [],
          outcome: input.outcome ?? "unknown",
          resolved_at: input.resolved_at ?? null,
          authority_report_required: !!input.authority_report_required,
          reported_by: this.requireActor().userId,
          status: "open",
        });
      },
      () => protocolId,
    );
  }

  /** Record that a human submitted a report to an authority, with its reference. */
  recordAuthorityReport(
    aeId: string,
    input: { authority_reference: string; reported_at?: string },
  ) {
    return this.atomic(
      "research_ae.authority_report",
      "research_adverse_event",
      async (tx) => {
        const ae = await this.adverseEvents.findById(aeId, tx);
        if (!ae) throw DomainError.notFound("research_adverse_event", aeId);
        if (
          !input.authority_reference ||
          String(input.authority_reference).trim() === ""
        )
          throw DomainError.validation({
            authority_reference: [
              "an authority submission reference is required; this platform does not submit to regulators",
            ],
          });
        const rows = await tx.query<any>(
          `UPDATE health.research_adverse_events
              SET authority_report_required = true,
                  authority_reported_at = COALESCE($2::timestamptz, now()),
                  authority_reference = $3, updated_by = $4
            WHERE ae_id = $1 AND tenant_id = $5 AND voided_at IS NULL
          RETURNING *`,
          [
            aeId,
            input.reported_at ?? null,
            input.authority_reference,
            this.requireActor().userId,
            this.tenantId,
          ],
        );
        const updated = rows[0] ?? null;
        if (!updated)
          throw DomainError.notFound("research_adverse_event", aeId);
        return updated;
      },
      () => aeId,
    );
  }

  listAdverseEvents(protocolId: string) {
    return this.adverseEvents.query<any>(
      `SELECT * FROM health.research_adverse_events
        WHERE protocol_id = $1 AND tenant_id = $2 AND voided_at IS NULL
        ORDER BY reported_at DESC LIMIT 500`,
      [protocolId, this.tenantId],
    );
  }

  // ── deviations ────────────────────────────────────────────────────────────
  reportDeviation(protocolId: string, input: Record<string, unknown>) {
    return this.atomic(
      "research_deviation.report",
      "research_deviation",
      async (tx) => {
        const protocol = await this.protocols.findById(protocolId, tx);
        if (!protocol)
          throw DomainError.notFound("research_protocol", protocolId);
        const errors: Record<string, string[]> = {};
        if (!input.description) errors.description = ["required"];
        if (
          input.category !== undefined &&
          !DEVIATION_CATEGORIES.includes(input.category as any)
        )
          errors.category = [
            `must be one of ${DEVIATION_CATEGORIES.join(", ")}`,
          ];
        if (
          input.severity !== undefined &&
          !DEVIATION_SEVERITY.includes(input.severity as any)
        )
          errors.severity = [`must be one of ${DEVIATION_SEVERITY.join(", ")}`];
        if (Object.keys(errors).length) throw DomainError.validation(errors);
        return this.deviations.insertWith(tx, {
          protocol_id: protocolId,
          deviation_no: this.deviations.newReference(),
          participant_id: input.participant_id ?? null,
          category: input.category ?? "other",
          description: input.description,
          severity: input.severity ?? "minor",
          occurred_on: input.occurred_on ?? null,
          identified_on:
            input.identified_on ?? new Date().toISOString().slice(0, 10),
          corrective_action: input.corrective_action ?? null,
          preventive_action: input.preventive_action ?? null,
          ethics_submission_id: input.ethics_submission_id ?? null,
          status: "open",
        });
      },
      () => protocolId,
    );
  }

  // ── datasets ──────────────────────────────────────────────────────────────
  createDataset(protocolId: string, input: Record<string, unknown>) {
    return this.atomic(
      "research_dataset.create",
      "research_dataset",
      async (tx) => {
        const protocol = await this.protocols.findById(protocolId, tx);
        if (!protocol)
          throw DomainError.notFound("research_protocol", protocolId);
        const errors: Record<string, string[]> = {};
        if (!input.name) errors.name = ["required"];
        if (
          input.deidentification !== undefined &&
          !DEIDENTIFICATION.includes(input.deidentification as any)
        )
          errors.deidentification = [
            `must be one of ${DEIDENTIFICATION.join(", ")}`,
          ];
        if (
          input.access_level !== undefined &&
          !ACCESS_LEVELS.includes(input.access_level as any)
        )
          errors.access_level = [`must be one of ${ACCESS_LEVELS.join(", ")}`];
        if (Object.keys(errors).length) throw DomainError.validation(errors);
        return this.datasets.insertWith(tx, {
          protocol_id: protocolId,
          dataset_no: this.datasets.newReference(),
          name: input.name,
          purpose: input.purpose ?? null,
          deidentification: input.deidentification ?? "pseudonymized",
          row_scope_note: input.row_scope_note ?? null,
          version: input.version ?? "1.0",
          lineage_note: input.lineage_note ?? null,
          retention_until: input.retention_until ?? null,
          access_level: input.access_level ?? "internal",
          status: "draft",
        });
      },
      () => protocolId,
    );
  }

  /**
   * Release a dataset. The database refuses to release anything whose
   * `deidentification` is 'none'; this service additionally refuses a release
   * while the protocol's ethics approval is not current.
   */
  releaseDataset(datasetId: string) {
    return this.atomic(
      "research_dataset.release",
      "research_dataset",
      async (tx) => {
        const dataset = await this.datasets.findById(datasetId, tx);
        if (!dataset) throw DomainError.notFound("research_dataset", datasetId);
        if (String(dataset.status) === "released")
          throw DomainError.conflict("dataset is already released");
        if (String(dataset.deidentification) === "none")
          throw DomainError.conflict(
            "Identifiable research data cannot be released: declare pseudonymized or anonymized first",
          );
        await this.requireAuthorisingEthics(tx, String(dataset.protocol_id));
        const rows = await tx.query<any>(
          `UPDATE health.research_datasets
              SET status = 'released', released_at = now(), released_by = $2,
                  updated_by = $2
            WHERE dataset_id = $1 AND tenant_id = $3 AND voided_at IS NULL
          RETURNING *`,
          [datasetId, this.requireActor().userId, this.tenantId],
        );
        const updated = rows[0] ?? null;
        if (!updated) throw DomainError.notFound("research_dataset", datasetId);
        return updated;
      },
      () => datasetId,
    );
  }

  grantDatasetAccess(datasetId: string, input: Record<string, unknown>) {
    return this.atomic(
      "research_dataset_grant.create",
      "research_dataset_grant",
      async (tx) => {
        const dataset = await this.datasets.findById(datasetId, tx);
        if (!dataset) throw DomainError.notFound("research_dataset", datasetId);
        if (String(dataset.status) !== "released")
          throw DomainError.conflict(
            "Access can only be granted to a released dataset",
          );
        const errors: Record<string, string[]> = {};
        if (!input.global_user_id) errors.global_user_id = ["required"];
        if (!input.purpose) errors.purpose = ["required"];
        if (Object.keys(errors).length) throw DomainError.validation(errors);
        const user = (
          await tx.query<any>(
            `SELECT global_user_id FROM beyu_identity.users WHERE global_user_id = $1`,
            [input.global_user_id],
          )
        )[0];
        if (!user)
          throw DomainError.notFound("user", String(input.global_user_id));
        return this.datasetGrants.insertWith(tx, {
          dataset_id: datasetId,
          global_user_id: input.global_user_id,
          purpose: input.purpose,
          valid_until: input.valid_until ?? null,
          approved_by: this.requireActor().userId,
          status: "active",
        });
      },
      () => datasetId,
    );
  }

  revokeDatasetAccess(grantId: string) {
    return this.atomic(
      "research_dataset_grant.revoke",
      "research_dataset_grant",
      async (tx) => {
        const rows = await tx.query<any>(
          `UPDATE health.research_dataset_grants
              SET status = 'revoked', revoked_at = now(), updated_by = $2
            WHERE grant_id = $1 AND tenant_id = $3 AND voided_at IS NULL
          RETURNING *`,
          [grantId, this.requireActor().userId, this.tenantId],
        );
        const updated = rows[0] ?? null;
        if (!updated)
          throw DomainError.notFound("research_dataset_grant", grantId);
        return updated;
      },
      () => grantId,
    );
  }

  // ── research board ────────────────────────────────────────────────────────
  /**
   * Aggregate research portfolio view. Counts only — no participant identity is
   * returned, so an executive dashboard does not become a PHI surface.
   */
  board() {
    return this.query(
      `SELECT p.status,
              count(*)::int AS protocols,
              coalesce(sum(p.target_enrolment), 0)::int AS target_enrolment
         FROM health.research_protocols p
        WHERE p.tenant_id = $1 AND p.voided_at IS NULL
        GROUP BY p.status
        ORDER BY p.status`,
      [this.tenantId],
    );
  }

  /** Ethics currency across the portfolio: the expiry clock, per protocol. */
  ethicsCurrency() {
    return this.query(
      `SELECT pr.protocol_id, pr.protocol_no, pr.status AS protocol_status,
              es.decision, es.valid_until, es.committee_reference,
              (es.valid_until IS NOT NULL AND es.valid_until < current_date) AS expired,
              (es.valid_until IS NULL) AS no_expiry_recorded
         FROM health.research_protocols pr
         LEFT JOIN LATERAL (
           SELECT decision, valid_until, committee_reference
             FROM health.research_ethics_submissions s
            WHERE s.protocol_id = pr.protocol_id AND s.tenant_id = pr.tenant_id
              AND s.voided_at IS NULL
            ORDER BY s.decided_at DESC NULLS LAST LIMIT 1
         ) es ON true
        WHERE pr.tenant_id = $1 AND pr.voided_at IS NULL
        ORDER BY es.valid_until NULLS LAST`,
      [this.tenantId],
    );
  }
}
