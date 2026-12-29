/**
 * Community health & outreach domain (migration 055).
 *
 * Scope: programmes, sites, field sessions and screenings, including a bounded
 * offline/deferred capture path.
 *
 * THE RULES THAT MATTER MOST
 *
 *  1. Foundation independence is structural, not editorial. A programme marked
 *     `foundation_programme` requires a `foundation_approval_ref` supplied by the
 *     Foundation's own governance — the database CHECK refuses the row without
 *     it, so commercial Health OS can neither approve nor silently adopt a
 *     Foundation programme. This service never sets that reference; it is
 *     supplied by the caller that holds the Foundation's decision.
 *
 *  2. Segregation of duties: the coordinator who proposes and runs a programme
 *     (`outreach:write`) does not approve it (`outreach:approve`).
 *
 *  3. Screening consent: a screening result is a health fact about a person.
 *     Recording one without `consent_captured` is refused unless the outcome is
 *     explicitly `declined` — which records the refusal, not a finding.
 *
 *  4. Privacy by default: a screening may carry a `participant_ref` and no
 *     identity at all, and sites may carry ward-level geography. Precise
 *     coordinates require `geo_precision = 'point'` (schema CHECK).
 *
 *  5. Offline is honest. `syncSession` accepts a batch captured on a device,
 *     keyed by `client_capture_id`. A retried upload converges on the same row
 *     (unique index per session), and a session only reads `synced_at` once the
 *     upload actually happened. Nothing here signs, approves or merges.
 *
 * NON-DUPLICATION
 *   Referrals stay in `health.referrals` (035), recall stays in
 *   `health.followups` (034), identity stays in `health.patients` (004), money
 *   stays in Finance OS. This module links; it never re-implements those.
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

const PROGRAMME_TYPES = [
  "screening",
  "immunisation",
  "maternal_child",
  "eye_health",
  "ncd",
  "school_health",
  "workplace_health",
  "mobile_clinic",
  "health_education",
  "other",
] as const;
const SPONSOR_TYPES = [
  "facility",
  "foundation",
  "donor",
  "government",
  "partnership",
] as const;
const CLASSIFICATIONS = [
  "normal",
  "abnormal",
  "inconclusive",
  "referred",
  "declined",
] as const;
const GEO_PRECISION = ["none", "ward", "village", "point"] as const;

export const PROGRAMME_SPEC: ResourceSpec = {
  table: "health.outreach_programmes",
  pk: "programme_id",
  insertColumns: [
    "name",
    "programme_type",
    "description",
    "objective",
    "sponsor_type",
    "funder_name",
    "foundation_programme",
    "foundation_approval_ref",
    "facility_id",
    "target_population",
    "target_beneficiaries",
    "planned_start",
    "planned_end",
    "budget_note",
    "idempotency_key",
  ],
  updateColumns: [
    "name",
    "programme_type",
    "description",
    "objective",
    "sponsor_type",
    "funder_name",
    "facility_id",
    "target_population",
    "target_beneficiaries",
    "planned_start",
    "planned_end",
    "budget_note",
  ],
  resourceType: "outreach_programme",
  auditPrefix: "outreach_programme",
  idempotencyColumn: "idempotency_key",
  numberColumn: "programme_no",
  numberPrefix: "OTP",
  listOrder: "health.outreach_programmes.created_at DESC",
  event: {
    eventType: "health.outreach.programme_state_changed",
    domain: "operations",
    operation: "outreach.programme",
    subjectType: "outreach_programme",
    classification: "INTERNAL",
  },
};

export const SITE_SPEC: ResourceSpec = {
  table: "health.outreach_sites",
  pk: "site_id",
  insertColumns: [
    "programme_id",
    "name",
    "region",
    "district",
    "ward",
    "village",
    "geo_precision",
    "latitude",
    "longitude",
    "notes",
  ],
  updateColumns: [
    "name",
    "region",
    "district",
    "ward",
    "village",
    "geo_precision",
    "latitude",
    "longitude",
    "notes",
  ],
  resourceType: "outreach_site",
  auditPrefix: "outreach_site",
  listOrder: "health.outreach_sites.name ASC",
};

export const SESSION_SPEC: ResourceSpec = {
  table: "health.outreach_sessions",
  pk: "session_id",
  insertColumns: [
    "programme_id",
    "site_id",
    "facility_id",
    "session_date",
    "team_lead_global_user_id",
    "services_offered",
    "participant_count",
    "consent_briefing_completed",
    "capture_mode",
    "notes",
  ],
  updateColumns: [
    "site_id",
    "facility_id",
    "session_date",
    "team_lead_global_user_id",
    "services_offered",
    "participant_count",
    "consent_briefing_completed",
    "notes",
  ],
  resourceType: "outreach_session",
  auditPrefix: "outreach_session",
  numberColumn: "session_no",
  numberPrefix: "OTS",
  listOrder: "health.outreach_sessions.session_date DESC",
  event: {
    eventType: "health.outreach.session_state_changed",
    domain: "operations",
    operation: "outreach.session",
    subjectType: "outreach_session",
    classification: "INTERNAL",
  },
};

export const SCREENING_SPEC: ResourceSpec = {
  table: "health.outreach_screenings",
  pk: "screening_id",
  insertColumns: [
    "session_id",
    "participant_ref",
    "patient_id",
    "screening_type",
    "result_summary",
    "result_classification",
    "consent_captured",
    "consent_id",
    "follow_up_required",
    "followup_id",
    "referred",
    "referral_id",
    "offline_captured",
    "client_capture_id",
  ],
  updateColumns: [
    "result_summary",
    "result_classification",
    "consent_captured",
    "consent_id",
    "follow_up_required",
    "followup_id",
  ],
  resourceType: "outreach_screening",
  auditPrefix: "outreach_screening",
  numberColumn: "screening_no",
  numberPrefix: "OSC",
  listOrder: "health.outreach_screenings.recorded_at DESC",
  event: {
    eventType: "health.outreach.screening_recorded",
    domain: "operations",
    operation: "outreach.screening",
    subjectType: "outreach_screening",
    classification: "CONFIDENTIAL",
  },
};

@Injectable()
export class OutreachProgrammeRepository extends ResourceRepository {
  constructor(@Inject(DB_CONNECTION) db: DbConnection, ctx: TenantContext) {
    super(db, ctx, PROGRAMME_SPEC);
  }
}
@Injectable()
export class OutreachSiteRepository extends ResourceRepository {
  constructor(@Inject(DB_CONNECTION) db: DbConnection, ctx: TenantContext) {
    super(db, ctx, SITE_SPEC);
  }
}
@Injectable()
export class OutreachSessionRepository extends ResourceRepository {
  constructor(@Inject(DB_CONNECTION) db: DbConnection, ctx: TenantContext) {
    super(db, ctx, SESSION_SPEC);
  }
}
@Injectable()
export class OutreachScreeningRepository extends ResourceRepository {
  constructor(@Inject(DB_CONNECTION) db: DbConnection, ctx: TenantContext) {
    super(db, ctx, SCREENING_SPEC);
  }
}

/**
 * Programme lifecycle. `approved` is reachable ONLY through approveProgramme(),
 * which is the point: a status patch can never fake an approval.
 */
const PROGRAMME_TRANSITIONS: Record<string, Set<string>> = {
  proposed: new Set(["cancelled"]),
  approved: new Set(["active", "cancelled"]),
  active: new Set(["suspended", "completed", "cancelled"]),
  suspended: new Set(["active", "completed", "cancelled"]),
  completed: new Set([]),
  cancelled: new Set([]),
};

const SESSION_TRANSITIONS: Record<string, Set<string>> = {
  planned: new Set(["in_progress", "cancelled"]),
  in_progress: new Set(["completed", "cancelled"]),
  completed: new Set([]),
  cancelled: new Set([]),
};

export interface FieldScreeningInput {
  client_capture_id?: string;
  participant_ref?: string;
  patient_id?: string;
  screening_type?: string;
  result_summary?: string;
  result_classification?: string;
  consent_captured?: boolean;
}

@Injectable()
export class OutreachService extends ResourceDomainService {
  constructor(
    @Inject(DB_CONNECTION) db: DbConnection,
    private readonly ctx: TenantContext,
    audit: AuditService,
    private readonly events: EventOutboxService,
    private readonly programmes: OutreachProgrammeRepository,
    private readonly sites: OutreachSiteRepository,
    private readonly sessions: OutreachSessionRepository,
    private readonly screenings: OutreachScreeningRepository,
  ) {
    super(
      { repo: programmes, audit, db, tenantCtx: ctx, outbox: events },
      PROGRAMME_SPEC,
      {
        transitions: PROGRAMME_TRANSITIONS,
        validateCreate: (input) => {
          const errors: Record<string, string[]> = {};
          if (!input.name || String(input.name).trim() === "")
            errors.name = ["required"];
          if (
            input.programme_type !== undefined &&
            !PROGRAMME_TYPES.includes(input.programme_type as any)
          )
            errors.programme_type = [
              `must be one of ${PROGRAMME_TYPES.join(", ")}`,
            ];
          if (
            input.sponsor_type !== undefined &&
            !SPONSOR_TYPES.includes(input.sponsor_type as any)
          )
            errors.sponsor_type = [
              `must be one of ${SPONSOR_TYPES.join(", ")}`,
            ];
          if (
            input.foundation_programme === true &&
            !input.foundation_approval_ref
          )
            errors.foundation_approval_ref = [
              "a Foundation programme requires the Foundation's own approval reference; commercial Health OS cannot approve it",
            ];
          if (Object.keys(errors).length) throw DomainError.validation(errors);
        },
        eventPayload: (kind, row) => ({
          programmeId: String(row.programme_id),
          programmeNo: row.programme_no ?? null,
          status: row.status ?? null,
          kind,
        }),
      },
    );
  }

  private get tenantId(): string {
    return this.ctx.tenantId();
  }

  // ── programmes ────────────────────────────────────────────────────────────
  createProgramme(input: Record<string, unknown>) {
    return super.create({ ...input, status: "proposed" });
  }

  getProgramme(programmeId: string) {
    return super.get(programmeId);
  }

  /**
   * Approve a programme. Segregated from `outreach:write` at the controller, and
   * here additionally refuses a Foundation programme it cannot evidence.
   */
  approveProgramme(programmeId: string) {
    return this.atomic(
      "outreach_programme.approve",
      "outreach_programme",
      async (tx) => {
        const row = await this.programmes.findById(programmeId, tx);
        if (!row) throw DomainError.notFound("outreach_programme", programmeId);
        if (String(row.status) !== "proposed")
          throw DomainError.conflict(
            `programme is ${row.status}, not proposed`,
          );
        if (row.foundation_programme && !row.foundation_approval_ref)
          throw DomainError.conflict(
            "A Foundation programme cannot be approved here: the Foundation's own approval reference is required",
          );
        const rows = await tx.query<any>(
          `UPDATE health.outreach_programmes
              SET status = 'approved', approved_at = now(), approved_by = $2,
                  updated_by = $2
            WHERE programme_id = $1 AND tenant_id = $3 AND voided_at IS NULL
          RETURNING *`,
          [programmeId, this.requireActor().userId, this.tenantId],
        );
        const updated = rows[0] ?? null;
        if (!updated)
          throw DomainError.notFound("outreach_programme", programmeId);
        return updated;
      },
      () => programmeId,
    );
  }

  async transitionProgramme(programmeId: string, to: string) {
    if (to === "approved")
      throw DomainError.validation({
        to: ["approval is a separate governed action; use the approve route"],
      });
    return this.transition(programmeId, to);
  }

  // ── sites ─────────────────────────────────────────────────────────────────
  createSite(programmeId: string, input: Record<string, unknown>) {
    return this.atomic(
      "outreach_site.create",
      "outreach_site",
      async (tx) => {
        const programme = await this.programmes.findById(programmeId, tx);
        if (!programme)
          throw DomainError.notFound("outreach_programme", programmeId);
        const errors: Record<string, string[]> = {};
        if (!input.name) errors.name = ["required"];
        if (
          input.geo_precision !== undefined &&
          !GEO_PRECISION.includes(input.geo_precision as any)
        )
          errors.geo_precision = [`must be one of ${GEO_PRECISION.join(", ")}`];
        if (
          input.geo_precision !== "point" &&
          (input.latitude != null || input.longitude != null)
        )
          errors.geo_precision = [
            "precise coordinates require geo_precision='point'; declare the precision you are actually keeping",
          ];
        if (Object.keys(errors).length) throw DomainError.validation(errors);
        return this.sites.insert(tx, { ...input, programme_id: programmeId });
      },
      () => programmeId,
    );
  }

  // ── sessions ──────────────────────────────────────────────────────────────
  createSession(programmeId: string, input: Record<string, unknown>) {
    return this.atomic(
      "outreach_session.create",
      "outreach_session",
      async (tx) => {
        const programme = await this.programmes.findById(programmeId, tx);
        if (!programme)
          throw DomainError.notFound("outreach_programme", programmeId);
        if (
          !["approved", "active", "suspended"].includes(
            String(programme.status),
          )
        )
          throw DomainError.conflict(
            `programme is ${programme.status}; a session requires an approved programme`,
          );
        const errors: Record<string, string[]> = {};
        if (!input.session_date) errors.session_date = ["required"];
        if (
          input.capture_mode !== undefined &&
          !["online", "offline_deferred"].includes(String(input.capture_mode))
        )
          errors.capture_mode = ["must be one of online, offline_deferred"];
        if (input.site_id) {
          const site = await this.sites.findById(String(input.site_id), tx);
          if (!site)
            throw DomainError.notFound("outreach_site", String(input.site_id));
          if (String(site.programme_id) !== String(programmeId))
            throw DomainError.conflict(
              "The site belongs to a different programme",
            );
        }
        if (Object.keys(errors).length) throw DomainError.validation(errors);
        return this.sessions.insert(tx, {
          ...input,
          programme_id: programmeId,
          status: "planned",
        });
      },
      () => programmeId,
    );
  }

  transitionSession(sessionId: string, to: string) {
    return this.atomic(
      `outreach_session.${to}`,
      "outreach_session",
      async (tx) => {
        const row = await this.sessions.findById(sessionId, tx);
        if (!row) throw DomainError.notFound("outreach_session", sessionId);
        const from = String(row.status);
        if (!(SESSION_TRANSITIONS[from] ?? new Set()).has(to))
          throw DomainError.conflict(`session ${from} → ${to} is not allowed`);
        const rows = await tx.query<any>(
          `UPDATE health.outreach_sessions
              SET status = $2, updated_by = $3
            WHERE session_id = $1 AND tenant_id = $4 AND voided_at IS NULL
          RETURNING *`,
          [sessionId, to, this.requireActor().userId, this.tenantId],
        );
        const updated = rows[0] ?? null;
        if (!updated) throw DomainError.notFound("outreach_session", sessionId);
        return { ...updated, previous_status: from };
      },
      () => sessionId,
    );
  }

  // ── screenings ────────────────────────────────────────────────────────────
  /**
   * Record one screening. Idempotent on `client_capture_id` within a session so
   * a device retry converges instead of duplicating a person's result.
   */
  recordScreening(sessionId: string, input: FieldScreeningInput) {
    return this.atomic(
      "outreach_screening.record",
      "outreach_screening",
      async (tx) => {
        const session = await this.sessions.findById(sessionId, tx);
        if (!session) throw DomainError.notFound("outreach_session", sessionId);
        if (String(session.status) === "cancelled")
          throw DomainError.conflict(
            "A cancelled session records no screenings",
          );
        if (!input.screening_type)
          throw DomainError.validation({ screening_type: ["required"] });
        const classification = String(
          input.result_classification ?? "inconclusive",
        );
        if (!CLASSIFICATIONS.includes(classification as any))
          throw DomainError.validation({
            result_classification: [
              `must be one of ${CLASSIFICATIONS.join(", ")}`,
            ],
          });
        // Consent gate: a finding requires consent; a refusal is recordable.
        if (!input.consent_captured && classification !== "declined")
          throw DomainError.validation({
            consent_captured: [
              "a screening finding requires captured consent; record result_classification='declined' when consent was refused",
            ],
          });
        if (!input.patient_id && !input.participant_ref)
          throw DomainError.validation({
            participant_ref: [
              "record a locally assigned participant reference when there is no registered patient",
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
          if (!patient) throw DomainError.notFound("patient", input.patient_id);
        }
        if (input.client_capture_id) {
          const existing = (
            await tx.query<any>(
              `SELECT * FROM health.outreach_screenings
                WHERE tenant_id = $1 AND session_id = $2 AND client_capture_id = $3
                  AND voided_at IS NULL`,
              [this.tenantId, sessionId, input.client_capture_id],
            )
          )[0];
          if (existing) return existing;
        }
        return this.screenings.insertWith(tx, {
          session_id: sessionId,
          screening_no: this.screenings.newReference(),
          participant_ref: input.participant_ref ?? null,
          patient_id: input.patient_id ?? null,
          screening_type: input.screening_type,
          result_summary: input.result_summary ?? null,
          result_classification: classification,
          consent_captured: !!input.consent_captured,
          offline_captured: String(session.capture_mode) === "offline_deferred",
          client_capture_id: input.client_capture_id ?? null,
          recorded_by: this.requireActor().userId,
          status: "recorded",
        });
      },
      () => sessionId,
    );
  }

  /** Verify a recorded screening (a second pair of eyes, not a second result). */
  verifyScreening(screeningId: string) {
    return this.atomic(
      "outreach_screening.verify",
      "outreach_screening",
      async (tx) => {
        const row = await this.screenings.findById(screeningId, tx);
        if (!row) throw DomainError.notFound("outreach_screening", screeningId);
        if (String(row.status) !== "recorded")
          throw DomainError.conflict(`screening is ${row.status}`);
        const rows = await tx.query<any>(
          `UPDATE health.outreach_screenings
              SET status = 'verified', updated_by = $2
            WHERE screening_id = $1 AND tenant_id = $3 AND voided_at IS NULL
          RETURNING *`,
          [screeningId, this.requireActor().userId, this.tenantId],
        );
        const updated = rows[0] ?? null;
        if (!updated)
          throw DomainError.notFound("outreach_screening", screeningId);
        return updated;
      },
      () => screeningId,
    );
  }

  /**
   * Link a screening to the canonical referral raised for it. The referral must
   * already exist in `health.referrals`; this never creates one implicitly.
   */
  linkReferral(screeningId: string, referralId: string) {
    return this.atomic(
      "outreach_screening.referral_link",
      "outreach_screening",
      async (tx) => {
        const screening = await this.screenings.findById(screeningId, tx);
        if (!screening)
          throw DomainError.notFound("outreach_screening", screeningId);
        const referral = (
          await tx.query<any>(
            `SELECT referral_id, patient_id, status FROM health.referrals
              WHERE referral_id = $1 AND tenant_id = $2 AND voided_at IS NULL`,
            [referralId, this.tenantId],
          )
        )[0];
        if (!referral) throw DomainError.notFound("referral", referralId);
        if (
          screening.patient_id &&
          referral.patient_id &&
          String(screening.patient_id) !== String(referral.patient_id)
        )
          throw DomainError.conflict(
            "The referral belongs to a different patient than the screening",
          );
        const rows = await tx.query<any>(
          `UPDATE health.outreach_screenings
              SET referral_id = $2, referred = true,
                  result_classification = 'referred', updated_by = $3
            WHERE screening_id = $1 AND tenant_id = $4 AND voided_at IS NULL
          RETURNING *`,
          [screeningId, referralId, this.requireActor().userId, this.tenantId],
        );
        const updated = rows[0] ?? null;
        if (!updated)
          throw DomainError.notFound("outreach_screening", screeningId);
        return updated;
      },
      () => screeningId,
    );
  }

  /**
   * Upload a batch captured offline. Every item must carry a
   * `client_capture_id`; items are applied one by one so a single bad row does
   * not discard the rest. The session is stamped `synced_at` only after the
   * batch has been applied.
   */
  syncSession(sessionId: string, items: FieldScreeningInput[]) {
    return this.atomic(
      "outreach_session.sync",
      "outreach_session",
      async (tx) => {
        const session = await this.sessions.findById(sessionId, tx);
        if (!session) throw DomainError.notFound("outreach_session", sessionId);
        if (!Array.isArray(items) || items.length === 0)
          throw DomainError.validation({
            items: ["at least one captured item is required"],
          });
        if (items.length > 500)
          throw DomainError.validation({
            items: ["a batch is limited to 500 screenings"],
          });
        const applied: string[] = [];
        const duplicates: string[] = [];
        const rejected: Array<{
          client_capture_id: string | null;
          reason: string;
        }> = [];
        for (const item of items) {
          if (!item?.client_capture_id) {
            rejected.push({
              client_capture_id: item?.client_capture_id ?? null,
              reason: "client_capture_id is required for an offline capture",
            });
            continue;
          }
          try {
            const existing = (
              await tx.query<any>(
                `SELECT screening_id FROM health.outreach_screenings
                  WHERE tenant_id = $1 AND session_id = $2 AND client_capture_id = $3
                    AND voided_at IS NULL`,
                [this.tenantId, sessionId, item.client_capture_id],
              )
            )[0];
            if (existing) {
              duplicates.push(item.client_capture_id);
              continue;
            }
            if (!item.screening_type) {
              rejected.push({
                client_capture_id: item.client_capture_id,
                reason: "screening_type is required",
              });
              continue;
            }
            const classification = String(
              item.result_classification ?? "inconclusive",
            );
            if (!CLASSIFICATIONS.includes(classification as any)) {
              rejected.push({
                client_capture_id: item.client_capture_id,
                reason: `result_classification must be one of ${CLASSIFICATIONS.join(", ")}`,
              });
              continue;
            }
            if (!item.consent_captured && classification !== "declined") {
              rejected.push({
                client_capture_id: item.client_capture_id,
                reason: "consent_captured is required for a screening finding",
              });
              continue;
            }
            if (!item.patient_id && !item.participant_ref) {
              rejected.push({
                client_capture_id: item.client_capture_id,
                reason: "participant_ref is required when there is no patient",
              });
              continue;
            }
            const row = await this.screenings.insertWith(tx, {
              session_id: sessionId,
              screening_no: this.screenings.newReference(),
              participant_ref: item.participant_ref ?? null,
              patient_id: item.patient_id ?? null,
              screening_type: item.screening_type,
              result_summary: item.result_summary ?? null,
              result_classification: classification,
              consent_captured: !!item.consent_captured,
              offline_captured: true,
              client_capture_id: item.client_capture_id,
              recorded_by: this.requireActor().userId,
              status: "recorded",
            });
            applied.push(String((row as any)?.screening_id ?? ""));
          } catch (err) {
            rejected.push({
              client_capture_id: item.client_capture_id,
              reason: err instanceof Error ? err.message : "rejected",
            });
          }
        }
        await tx.query(
          `UPDATE health.outreach_sessions
              SET synced_at = now(), updated_by = $2
            WHERE session_id = $1 AND tenant_id = $3 AND voided_at IS NULL`,
          [sessionId, this.requireActor().userId, this.tenantId],
        );
        return {
          session_id: sessionId,
          applied: applied.length,
          duplicates: duplicates.length,
          rejected: rejected.length,
          rejected_items: rejected,
        };
      },
      () => sessionId,
    );
  }

  // ── views ─────────────────────────────────────────────────────────────────
  /** Programme delivery to date. Counts only — no participant identity. */
  programmeBoard(programmeId: string) {
    return this.query(
      `SELECT s.session_id, s.session_no, s.session_date, s.status,
              s.capture_mode, s.synced_at, s.participant_count,
              count(sc.screening_id)::int AS screenings,
              count(*) FILTER (WHERE sc.result_classification = 'referred')::int AS referred,
              count(*) FILTER (WHERE sc.result_classification = 'abnormal')::int AS abnormal,
              count(*) FILTER (WHERE sc.referred AND sc.referral_id IS NULL)::int AS referral_unlinked
         FROM health.outreach_sessions s
         LEFT JOIN health.outreach_screenings sc
           ON sc.session_id = s.session_id AND sc.voided_at IS NULL
        WHERE s.programme_id = $1 AND s.tenant_id = $2 AND s.voided_at IS NULL
        GROUP BY s.session_id, s.session_no, s.session_date, s.status,
                 s.capture_mode, s.synced_at, s.participant_count
        ORDER BY s.session_date DESC
        LIMIT 200`,
      [programmeId, this.tenantId],
    );
  }

  /**
   * Follow-up completion for a programme: screenings that asked for follow-up
   * and whether the recorded follow-up was actually closed.
   */
  followUpGap(programmeId: string) {
    return this.query(
      `SELECT sc.screening_id, sc.screening_no, sc.result_classification,
              sc.follow_up_required, sc.followup_id,
              f.status AS followup_status, f.due_date
         FROM health.outreach_screenings sc
         JOIN health.outreach_sessions s ON s.session_id = sc.session_id
         LEFT JOIN health.followups f
           ON f.followup_id = sc.followup_id AND f.voided_at IS NULL
        WHERE s.programme_id = $1 AND sc.tenant_id = $2
          AND sc.voided_at IS NULL AND sc.follow_up_required
          AND (sc.followup_id IS NULL OR f.followup_id IS NULL
               OR f.status NOT IN ('completed','closed','cancelled'))
        ORDER BY sc.recorded_at ASC
        LIMIT 200`,
      [programmeId, this.tenantId],
    );
  }
}
