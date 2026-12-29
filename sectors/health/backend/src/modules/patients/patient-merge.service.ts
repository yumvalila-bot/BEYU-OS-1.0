/**
 * Patient duplicate reconciliation — propose, review, merge, revert.
 *
 * Why this file exists at all: `health.patient_merge_proposals` and
 * `health.patient_identifiers` were created in migration 037, the permission
 * `patient:merge` is granted to the `admin` role, and **nothing implemented it**.
 * A granted permission with no code is a dangling authority: the day someone
 * builds a merge screen against the raw table, none of the rules below exist.
 *
 * The rules, in order of how much damage getting them wrong would cause:
 *
 *  1. FOUR EYES. The reviewer of a proposal may not be the person who raised it,
 *     and a merge can only happen from an *approved* proposal. There is no
 *     single-actor path from "these look like the same person" to "these are
 *     now the same person".
 *  2. NO MID-EPISODE MERGE. A patient with an open encounter (checked_in or
 *     in_progress) is refused: merging re-points clinical history while a
 *     clinician may be documenting against it.
 *  3. SAME TENANT, BOTH ACTIVE. Cross-tenant and voided patients are refused;
 *     a merge never becomes a vehicle for reading another tenant's record.
 *  4. REVERSIBLE, WITH THE SAME AUDIT WEIGHT. Reverting restores the duplicate
 *     record exactly, records who did it, and is itself audited. A merge that
 *     cannot be undone is a decision made permanently by a tired clerk.
 *  5. ONE OPEN PROPOSAL PER DUPLICATE. Nothing here decides which of two
 *     conflicting proposals wins; the second is simply refused.
 *
 * Deliberately NOT done in this increment (stated, not hidden):
 *  - identifiers are not consolidated onto the survivor. `patient_identifiers`
 *    has UNIQUE (tenant, scheme, normalized_value), so moving a value the
 *    survivor already holds is a conflict, and choosing which value to keep is
 *    a records-governance decision, not a join. The duplicate's identifiers stay
 *    attached to the (now voided) row and are preserved.
 *  - clinical rows are not re-pointed. Voiding the duplicate hides it from
 *    list/get/search; the history stays where it was written.
 *  - no automatic duplicate detection. `match_score` and `matched_on` are
 *    recorded evidence supplied by a human or a future matcher, never invented
 *    here.
 */
import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "crypto";
import { DbConnection, DB_CONNECTION } from "../identity/db-connection";
import { TenantContext } from "../../common/security/tenant-context";
import { AuditService } from "../audit/audit.service";
import { currentCorrelationId } from "../../common/observability/correlation-id.middleware";
import { DomainError } from "../../common/errors/domain.error";

export type MergeOrigin =
  "manual" | "registration" | "emergency" | "screening" | "import";

export type MergeStatus =
  "proposed" | "approved" | "rejected" | "merged" | "reverted";

export interface MergeProposal extends Record<string, unknown> {
  proposal_id: string;
  tenant_id: string;
  survivor_patient_id: string;
  duplicate_patient_id: string;
  origin: MergeOrigin;
  matched_on: string[];
  match_score: string | null;
  rationale: string | null;
  status: MergeStatus;
  proposed_by: string | null;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  review_note: string | null;
  merged_at: Date | null;
  reverted_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface ProposeMergeInput {
  survivor_patient_id: string;
  duplicate_patient_id: string;
  origin?: MergeOrigin;
  matched_on?: string[];
  match_score?: number;
  rationale?: string;
}

const OPEN_STATUSES: MergeStatus[] = ["proposed", "approved"];

@Injectable()
export class PatientMergeService {
  constructor(
    @Inject(DB_CONNECTION) private readonly db: DbConnection,
    private readonly tenantCtx: TenantContext,
    private readonly audit: AuditService,
  ) {}

  /** One transaction, tenant GUCs set, actor taken from the credential only. */
  private tx<T>(fn: (tx: DbConnection) => Promise<T>): Promise<T> {
    const actor = this.tenantCtx.require();
    return this.db.transaction(async (tx) => {
      await tx.query(
        `SELECT set_config('app.tenant_id', $1, true),
                set_config('app.country_code', $2, true),
                set_config('app.entity_code',  $3, true)`,
        [actor.tenantId, actor.countryCode ?? "", actor.entityCode ?? ""],
      );
      return fn(tx);
    });
  }

  private async loadPatient(
    tx: DbConnection,
    patientId: string,
    label: string,
  ): Promise<{
    patient_id: string;
    tenant_id: string;
    medical_record: string;
    voided_at: Date | null;
  }> {
    const rows = await tx.query<{
      patient_id: string;
      tenant_id: string;
      medical_record: string;
      voided_at: Date | null;
    }>(
      `SELECT patient_id, tenant_id, medical_record, voided_at
         FROM health.patients WHERE patient_id = $1`,
      [patientId],
    );
    const row = rows[0];
    // Not found and out-of-tenant are deliberately indistinguishable.
    if (!row) throw DomainError.notFound(`${label} patient`, patientId);
    if (row.tenant_id !== this.tenantCtx.tenantId())
      throw DomainError.notFound(`${label} patient`, patientId);
    return row;
  }

  private async loadProposal(
    tx: DbConnection,
    proposalId: string,
  ): Promise<MergeProposal> {
    const rows = await tx.query<MergeProposal>(
      `SELECT * FROM health.patient_merge_proposals WHERE proposal_id = $1`,
      [proposalId],
    );
    if (!rows[0]) throw DomainError.notFound("Merge proposal", proposalId);
    return rows[0];
  }

  async propose(input: ProposeMergeInput): Promise<MergeProposal> {
    const actor = this.tenantCtx.require();
    for (const key of [
      "survivor_patient_id",
      "duplicate_patient_id",
    ] as const) {
      if (typeof input[key] !== "string" || !input[key])
        throw DomainError.validation(`${key} is required`);
    }
    if (input.survivor_patient_id === input.duplicate_patient_id)
      throw DomainError.validation("A patient cannot be merged into itself");
    if (
      input.match_score !== undefined &&
      (typeof input.match_score !== "number" ||
        input.match_score < 0 ||
        input.match_score > 1)
    )
      throw DomainError.validation("match_score must be between 0 and 1");

    return this.tx(async (tx) => {
      const survivor = await this.loadPatient(
        tx,
        input.survivor_patient_id,
        "Survivor",
      );
      const duplicate = await this.loadPatient(
        tx,
        input.duplicate_patient_id,
        "Duplicate",
      );
      if (survivor.voided_at)
        throw DomainError.conflict(
          "Survivor patient is voided; a merge cannot target a retired record",
        );
      if (duplicate.voided_at)
        throw DomainError.conflict(
          "Duplicate patient is already voided (merged or retired)",
        );

      const open = await tx.query<{ proposal_id: string; status: string }>(
        `SELECT proposal_id, status FROM health.patient_merge_proposals
          WHERE duplicate_patient_id = $1 AND status = ANY($2::text[])`,
        [input.duplicate_patient_id, OPEN_STATUSES],
      );
      if (open.length)
        throw DomainError.conflict(
          `An open merge proposal already exists for this duplicate (${open[0].proposal_id})`,
        );

      const merged = await tx.query<{ proposal_id: string }>(
        `SELECT proposal_id FROM health.patient_merge_proposals
          WHERE duplicate_patient_id = $1 AND status = 'merged'`,
        [input.duplicate_patient_id],
      );
      if (merged.length)
        throw DomainError.conflict(
          "Duplicate patient was already merged by another proposal",
        );

      const rows = await tx.query<MergeProposal>(
        `INSERT INTO health.patient_merge_proposals
           (proposal_id, tenant_id, entity_code, country_code,
            survivor_patient_id, duplicate_patient_id, origin, matched_on,
            match_score, rationale, status, proposed_by, created_by, updated_by,
            correlation_id)
         VALUES ($1::uuid, current_setting('app.tenant_id', true)::uuid,
                 current_setting('app.entity_code', true),
                 current_setting('app.country_code', true),
                 $2::uuid, $3::uuid, $4, $5::text[], $6, $7, 'proposed', $8, $8, $8,
                 $9)
         RETURNING *`,
        [
          randomUUID(),
          input.survivor_patient_id,
          input.duplicate_patient_id,
          input.origin ?? "manual",
          input.matched_on ?? [],
          input.match_score ?? null,
          input.rationale ?? null,
          actor.userId,
          currentCorrelationId(),
        ],
      );

      await this.audit.record(tx, {
        operation: "patient.merge.propose",
        resourceType: "patient_merge_proposal",
        resourceId: rows[0].proposal_id,
        after: rows[0],
        metadata: {
          survivorPatientId: input.survivor_patient_id,
          duplicatePatientId: input.duplicate_patient_id,
        },
      });
      return rows[0];
    });
  }

  async review(
    proposalId: string,
    decision: "approve" | "reject",
    note?: string,
  ): Promise<MergeProposal> {
    if (decision !== "approve" && decision !== "reject")
      throw DomainError.validation("decision must be 'approve' or 'reject'");
    if (decision === "reject" && !note?.trim())
      throw DomainError.validation("A rejection must record a reason");

    const actor = this.tenantCtx.require();
    return this.tx(async (tx) => {
      const proposal = await this.loadProposal(tx, proposalId);
      if (proposal.status !== "proposed")
        throw DomainError.invalidState(
          `Cannot review a proposal in status ${proposal.status}`,
        );
      // Rule 1: four eyes. Checked against the stored proposer, not the request.
      if (proposal.proposed_by && proposal.proposed_by === actor.userId)
        throw DomainError.forbidden(
          "The reviewer of a merge proposal may not be the person who proposed it",
        );

      const rows = await tx.query<MergeProposal>(
        `UPDATE health.patient_merge_proposals
            SET status = $2, reviewed_by = $3, reviewed_at = now(),
                review_note = $4, updated_by = $3, correlation_id = $5
          WHERE proposal_id = $1
          RETURNING *`,
        [
          proposalId,
          decision === "approve" ? "approved" : "rejected",
          actor.userId,
          note ?? null,
          currentCorrelationId(),
        ],
      );

      await this.audit.record(tx, {
        operation:
          decision === "approve"
            ? "patient.merge.approve"
            : "patient.merge.reject",
        resourceType: "patient_merge_proposal",
        resourceId: proposalId,
        before: { status: proposal.status },
        after: { status: rows[0].status, review_note: rows[0].review_note },
      });
      return rows[0];
    });
  }

  async execute(proposalId: string): Promise<MergeProposal> {
    const actor = this.tenantCtx.require();
    return this.tx(async (tx) => {
      const proposal = await this.loadProposal(tx, proposalId);
      if (proposal.status !== "approved")
        throw DomainError.invalidState(
          `A merge requires an approved proposal; status is ${proposal.status}`,
        );
      if (!proposal.reviewed_by || !proposal.reviewed_at)
        throw DomainError.invalidState(
          "Approved proposal has no recorded reviewer",
        );

      const survivor = await this.loadPatient(
        tx,
        proposal.survivor_patient_id,
        "Survivor",
      );
      const duplicate = await this.loadPatient(
        tx,
        proposal.duplicate_patient_id,
        "Duplicate",
      );
      if (survivor.voided_at)
        throw DomainError.conflict("Survivor patient is voided");
      if (duplicate.voided_at)
        throw DomainError.conflict("Duplicate patient is already voided");

      // Rule 2: never re-point history under an open episode of care.
      const open = await tx.query<{ encounter_id: string }>(
        `SELECT encounter_id FROM health.encounters
          WHERE patient_id = $1 AND voided_at IS NULL
            AND status IN ('checked_in', 'in_progress')
          LIMIT 1`,
        [proposal.duplicate_patient_id],
      );
      if (open.length)
        throw DomainError.conflict(
          "Duplicate patient has an open encounter; close it before merging",
        );

      const voided = await tx.query<{
        patient_id: string;
        voided_at: Date | null;
        voided_by: string | null;
      }>(
        `UPDATE health.patients
            SET voided_at = now(), voided_by = $2, updated_by = $2
          WHERE patient_id = $1 AND voided_at IS NULL
          RETURNING patient_id, voided_at, voided_by`,
        [proposal.duplicate_patient_id, actor.userId],
      );
      if (!voided.length)
        throw DomainError.conflict("Duplicate patient could not be voided");

      const rows = await tx.query<MergeProposal>(
        `UPDATE health.patient_merge_proposals
            SET status = 'merged', merged_at = now(), updated_by = $2
          WHERE proposal_id = $1
          RETURNING *`,
        [proposalId, actor.userId],
      );

      await this.audit.record(tx, {
        operation: "patient.merge.execute",
        resourceType: "patient_merge_proposal",
        resourceId: proposalId,
        before: { status: proposal.status },
        after: {
          status: rows[0].status,
          merged_at: rows[0].merged_at,
          duplicateVoidedAt: voided[0].voided_at,
        },
        metadata: {
          survivorPatientId: proposal.survivor_patient_id,
          duplicatePatientId: proposal.duplicate_patient_id,
          reviewedBy: proposal.reviewed_by,
        },
      });
      return rows[0];
    });
  }

  async revert(proposalId: string, reason: string): Promise<MergeProposal> {
    if (!reason?.trim())
      throw DomainError.validation("A revert must record a reason");
    const actor = this.tenantCtx.require();

    return this.tx(async (tx) => {
      const proposal = await this.loadProposal(tx, proposalId);
      if (proposal.status !== "merged")
        throw DomainError.invalidState(
          `Only a merged proposal can be reverted; status is ${proposal.status}`,
        );

      const survivor = await this.loadPatient(
        tx,
        proposal.survivor_patient_id,
        "Survivor",
      );
      if (survivor.voided_at)
        throw DomainError.conflict(
          "Survivor patient is itself voided; restore that record first",
        );

      const restored = await tx.query<{ patient_id: string }>(
        `UPDATE health.patients
            SET voided_at = NULL, voided_by = NULL, updated_by = $2
          WHERE patient_id = $1 AND voided_at IS NOT NULL
          RETURNING patient_id`,
        [proposal.duplicate_patient_id, actor.userId],
      );
      if (!restored.length)
        throw DomainError.conflict(
          "Duplicate patient was not voided; nothing to restore",
        );

      const rows = await tx.query<MergeProposal>(
        `UPDATE health.patient_merge_proposals
            SET status = 'reverted', reverted_at = now(), updated_by = $2,
                review_note = coalesce(review_note || ' | ', '') || $3
          WHERE proposal_id = $1
          RETURNING *`,
        [proposalId, actor.userId, `reverted: ${reason.trim()}`],
      );

      await this.audit.record(tx, {
        operation: "patient.merge.revert",
        resourceType: "patient_merge_proposal",
        resourceId: proposalId,
        before: { status: proposal.status },
        after: {
          status: rows[0].status,
          restoredPatientId: restored[0].patient_id,
        },
        metadata: { reason: reason.trim() },
      });
      return rows[0];
    });
  }

  async get(proposalId: string): Promise<MergeProposal> {
    return this.tx((tx) => this.loadProposal(tx, proposalId));
  }

  async list(status?: MergeStatus): Promise<MergeProposal[]> {
    if (
      status &&
      !["proposed", "approved", "rejected", "merged", "reverted"].includes(
        status,
      )
    )
      throw DomainError.validation(`Unknown merge status '${status}'`);
    return this.tx((tx) =>
      tx.query<MergeProposal>(
        `SELECT * FROM health.patient_merge_proposals
          ${status ? "WHERE status = $1" : ""}
          ORDER BY created_at DESC
          LIMIT 200`,
        status ? [status] : [],
      ),
    );
  }
}
