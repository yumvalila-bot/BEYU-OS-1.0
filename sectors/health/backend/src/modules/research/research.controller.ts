import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { ResearchService } from "./research.service";
import { JwtAuthGuard } from "../auth/guards/jwt.guard";
import { PermissionsGuard } from "../../common/security/permissions.guard";
import { RequirePermission } from "../../common/security/require-permission.decorator";
import { RequiresClinicalSafety } from "../../common/security/clinical-safety.guard";

/**
 * Clinical research API (migration 054).
 *
 * AUTHORITY BOUNDARIES, BY PERMISSION
 *   research:write        protocol authoring, amendments, visits, datasets (draft)
 *   research:enroll       screening, consent linking, enrolment, withdrawal
 *   research:ae_report    adverse events
 *   research:deviation    protocol deviations
 *   research:ethics       recording an INDEPENDENT committee's decision,
 *                         approving an amendment
 *   research:data_release releasing a dataset and granting access to it
 *   research:read         reads, board, ethics currency
 *
 * The split is deliberate: the researcher who enrols a participant cannot
 * record the ethics decision that authorises the study, and cannot release the
 * dataset built from it. No route here can mint an ethics approval or submit to
 * a regulator — `POST /adverse-events/:aeId/authority-report` records a report a
 * HUMAN already made, and demands the authority's reference.
 *
 * Route-name note (endpoint-tier.classification.ts): no path here contains the
 * substring `ai`, which would classify the endpoint AI_HIGH_RISK. The consent
 * link route is a genuine disclosure decision and therefore carries
 * @RequiresClinicalSafety explicitly rather than relying on the tier heuristic.
 */
@ApiTags("research")
@ApiBearerAuth("access-token")
@Controller("api/research")
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ResearchController {
  constructor(private readonly svc: ResearchService) {}

  // ── protocols ─────────────────────────────────────────────────────────────
  @Post("protocols")
  @RequirePermission("research:write")
  createProtocol(@Body() dto: Record<string, unknown>) {
    return this.svc.createProtocol(dto);
  }

  @Get("protocols")
  @RequirePermission("research:read")
  listProtocols(
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
  ) {
    return this.svc.list({
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
    });
  }

  @Get("protocols/:protocolId")
  @RequirePermission("research:read")
  getProtocol(@Param("protocolId", ParseUUIDPipe) protocolId: string) {
    return this.svc.getProtocol(protocolId);
  }

  @Patch("protocols/:protocolId")
  @RequirePermission("research:write")
  updateProtocol(
    @Param("protocolId", ParseUUIDPipe) protocolId: string,
    @Body() dto: Record<string, unknown>,
  ) {
    return this.svc.updateProtocol(protocolId, dto);
  }

  @Post("protocols/:protocolId/transition")
  @RequirePermission("research:write")
  transitionProtocol(
    @Param("protocolId", ParseUUIDPipe) protocolId: string,
    @Body() dto: { to: string },
  ) {
    return this.svc.transitionProtocol(protocolId, dto?.to);
  }

  // ── ethics ────────────────────────────────────────────────────────────────
  @Post("protocols/:protocolId/ethics")
  @RequirePermission("research:ethics")
  createEthicsSubmission(
    @Param("protocolId", ParseUUIDPipe) protocolId: string,
    @Body() dto: Record<string, unknown>,
  ) {
    return this.svc.createEthicsSubmission(protocolId, dto ?? {});
  }

  @Get("protocols/:protocolId/ethics")
  @RequirePermission("research:read")
  listEthics(@Param("protocolId", ParseUUIDPipe) protocolId: string) {
    return this.svc.listEthics(protocolId);
  }

  @Post("ethics/:submissionId/decision")
  @RequirePermission("research:ethics")
  recordDecision(
    @Param("submissionId", ParseUUIDPipe) submissionId: string,
    @Body()
    dto: {
      decision: string;
      committee_reference?: string;
      decided_at?: string;
      valid_from?: string;
      valid_until?: string;
      conditions?: string;
      approved_scope?: string;
    },
  ) {
    return this.svc.recordEthicsDecision(submissionId, dto);
  }

  // ── amendments ────────────────────────────────────────────────────────────
  @Post("protocols/:protocolId/amendments")
  @RequirePermission("research:write")
  createAmendment(
    @Param("protocolId", ParseUUIDPipe) protocolId: string,
    @Body() dto: Record<string, unknown>,
  ) {
    return this.svc.createAmendment(protocolId, dto ?? {});
  }

  @Post("amendments/:amendmentId/approve")
  @RequirePermission("research:ethics")
  approveAmendment(@Param("amendmentId", ParseUUIDPipe) amendmentId: string) {
    return this.svc.approveAmendment(amendmentId);
  }

  // ── participants ──────────────────────────────────────────────────────────
  @Post("protocols/:protocolId/participants")
  @RequirePermission("research:enroll")
  screenParticipant(
    @Param("protocolId", ParseUUIDPipe) protocolId: string,
    @Body() dto: Record<string, unknown>,
  ) {
    return this.svc.screenParticipant(protocolId, dto ?? {});
  }

  @Get("protocols/:protocolId/participants")
  @RequirePermission("research:read")
  listParticipants(@Param("protocolId", ParseUUIDPipe) protocolId: string) {
    return this.svc.listParticipants(protocolId);
  }

  /**
   * Link the canonical consent record. Gated by the clinical-safety check as
   * well as the permission, because a research consent is a disclosure
   * decision, not a clerical attachment.
   */
  @Post("participants/:participantId/consent")
  @RequirePermission("research:enroll")
  @RequiresClinicalSafety("general")
  linkConsent(
    @Param("participantId", ParseUUIDPipe) participantId: string,
    @Body() dto: { consent_id: string },
  ) {
    return this.svc.linkConsent(participantId, dto?.consent_id);
  }

  @Post("participants/:participantId/enrol")
  @RequirePermission("research:enroll")
  enrolParticipant(
    @Param("participantId", ParseUUIDPipe) participantId: string,
  ) {
    return this.svc.enrolParticipant(participantId);
  }

  @Post("participants/:participantId/withdraw")
  @RequirePermission("research:enroll")
  withdrawParticipant(
    @Param("participantId", ParseUUIDPipe) participantId: string,
    @Body() dto: { reason: string },
  ) {
    return this.svc.withdrawParticipant(participantId, dto?.reason);
  }

  // ── visits ────────────────────────────────────────────────────────────────
  @Post("participants/:participantId/visits")
  @RequirePermission("research:write")
  scheduleVisit(
    @Param("participantId", ParseUUIDPipe) participantId: string,
    @Body() dto: Record<string, unknown>,
  ) {
    return this.svc.scheduleVisit(participantId, dto ?? {});
  }

  @Post("visits/:visitId/complete")
  @RequirePermission("research:write")
  completeVisit(
    @Param("visitId", ParseUUIDPipe) visitId: string,
    @Body() dto: { encounter_id?: string },
  ) {
    return this.svc.completeVisit(visitId, dto ?? {});
  }

  // ── adverse events ────────────────────────────────────────────────────────
  @Post("protocols/:protocolId/adverse-events")
  @RequirePermission("research:ae_report")
  reportAdverseEvent(
    @Param("protocolId", ParseUUIDPipe) protocolId: string,
    @Body() dto: Record<string, unknown>,
  ) {
    return this.svc.reportAdverseEvent(protocolId, dto ?? {});
  }

  @Get("protocols/:protocolId/adverse-events")
  @RequirePermission("research:read")
  listAdverseEvents(@Param("protocolId", ParseUUIDPipe) protocolId: string) {
    return this.svc.listAdverseEvents(protocolId);
  }

  @Post("adverse-events/:aeId/authority-report")
  @RequirePermission("research:ae_report")
  recordAuthorityReport(
    @Param("aeId", ParseUUIDPipe) aeId: string,
    @Body() dto: { authority_reference: string; reported_at?: string },
  ) {
    return this.svc.recordAuthorityReport(aeId, dto);
  }

  // ── deviations ────────────────────────────────────────────────────────────
  @Post("protocols/:protocolId/deviations")
  @RequirePermission("research:deviation")
  reportDeviation(
    @Param("protocolId", ParseUUIDPipe) protocolId: string,
    @Body() dto: Record<string, unknown>,
  ) {
    return this.svc.reportDeviation(protocolId, dto ?? {});
  }

  // ── datasets ──────────────────────────────────────────────────────────────
  @Post("protocols/:protocolId/datasets")
  @RequirePermission("research:write")
  createDataset(
    @Param("protocolId", ParseUUIDPipe) protocolId: string,
    @Body() dto: Record<string, unknown>,
  ) {
    return this.svc.createDataset(protocolId, dto ?? {});
  }

  @Post("datasets/:datasetId/release")
  @RequirePermission("research:data_release")
  releaseDataset(@Param("datasetId", ParseUUIDPipe) datasetId: string) {
    return this.svc.releaseDataset(datasetId);
  }

  @Post("datasets/:datasetId/grants")
  @RequirePermission("research:data_release")
  grantAccess(
    @Param("datasetId", ParseUUIDPipe) datasetId: string,
    @Body() dto: Record<string, unknown>,
  ) {
    return this.svc.grantDatasetAccess(datasetId, dto ?? {});
  }

  @Post("grants/:grantId/revoke")
  @RequirePermission("research:data_release")
  revokeGrant(@Param("grantId", ParseUUIDPipe) grantId: string) {
    return this.svc.revokeDatasetAccess(grantId);
  }

  // ── portfolio views ───────────────────────────────────────────────────────
  @Get("board")
  @RequirePermission("research:read")
  board() {
    return this.svc.board();
  }

  @Get("ethics-currency")
  @RequirePermission("research:read")
  ethicsCurrency() {
    return this.svc.ethicsCurrency();
  }
}
