import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import {
  OutreachService,
  type FieldScreeningInput,
} from "./outreach.service";
import { JwtAuthGuard } from "../auth/guards/jwt.guard";
import { PermissionsGuard } from "../../common/security/permissions.guard";
import { RequirePermission } from "../../common/security/require-permission.decorator";

/**
 * Community outreach API (migration 055).
 *
 * AUTHORITY BOUNDARIES, BY PERMISSION
 *   outreach:write      propose programmes, sites, sessions
 *   outreach:approve    approve a programme (segregated from write: the person
 *                       who proposed it is not the person who approves it)
 *   outreach:screen     record and verify screenings
 *   outreach:sync       upload a batch captured offline
 *   outreach:read       reads and boards
 *
 * WHAT IS NOT HERE: any route that creates a referral, closes a follow-up,
 * touches a ledger, or transfers data to the Foundation or a donor. Those stay
 * with their own owners (`health.referrals`, `health.followups`, Finance OS,
 * and the Foundation's separate governance).
 */
@ApiTags("outreach")
@ApiBearerAuth("access-token")
@Controller("api/outreach")
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class OutreachController {
  constructor(private readonly svc: OutreachService) {}

  // ── programmes ────────────────────────────────────────────────────────────
  @Post("programmes")
  @RequirePermission("outreach:write")
  createProgramme(@Body() dto: Record<string, unknown>) {
    return this.svc.createProgramme(dto);
  }

  @Get("programmes")
  @RequirePermission("outreach:read")
  listProgrammes(
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
  ) {
    return this.svc.list({
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
    });
  }

  @Get("programmes/:programmeId")
  @RequirePermission("outreach:read")
  getProgramme(@Param("programmeId", ParseUUIDPipe) programmeId: string) {
    return this.svc.getProgramme(programmeId);
  }

  @Post("programmes/:programmeId/approve")
  @RequirePermission("outreach:approve")
  approveProgramme(@Param("programmeId", ParseUUIDPipe) programmeId: string) {
    return this.svc.approveProgramme(programmeId);
  }

  @Post("programmes/:programmeId/transition")
  @RequirePermission("outreach:write")
  transitionProgramme(
    @Param("programmeId", ParseUUIDPipe) programmeId: string,
    @Body() dto: { to: string },
  ) {
    return this.svc.transitionProgramme(programmeId, dto?.to);
  }

  @Get("programmes/:programmeId/board")
  @RequirePermission("outreach:read")
  programmeBoard(@Param("programmeId", ParseUUIDPipe) programmeId: string) {
    return this.svc.programmeBoard(programmeId);
  }

  @Get("programmes/:programmeId/follow-up-gap")
  @RequirePermission("outreach:read")
  followUpGap(@Param("programmeId", ParseUUIDPipe) programmeId: string) {
    return this.svc.followUpGap(programmeId);
  }

  // ── sites ─────────────────────────────────────────────────────────────────
  @Post("programmes/:programmeId/sites")
  @RequirePermission("outreach:write")
  createSite(
    @Param("programmeId", ParseUUIDPipe) programmeId: string,
    @Body() dto: Record<string, unknown>,
  ) {
    return this.svc.createSite(programmeId, dto ?? {});
  }

  // ── sessions ──────────────────────────────────────────────────────────────
  @Post("programmes/:programmeId/sessions")
  @RequirePermission("outreach:write")
  createSession(
    @Param("programmeId", ParseUUIDPipe) programmeId: string,
    @Body() dto: Record<string, unknown>,
  ) {
    return this.svc.createSession(programmeId, dto ?? {});
  }

  @Post("sessions/:sessionId/transition")
  @RequirePermission("outreach:write")
  transitionSession(
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Body() dto: { to: string },
  ) {
    return this.svc.transitionSession(sessionId, dto?.to);
  }

  // ── screenings ────────────────────────────────────────────────────────────
  @Post("sessions/:sessionId/screenings")
  @RequirePermission("outreach:screen")
  recordScreening(
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Body() dto: FieldScreeningInput,
  ) {
    return this.svc.recordScreening(sessionId, dto ?? {});
  }

  @Post("screenings/:screeningId/verify")
  @RequirePermission("outreach:screen")
  verifyScreening(@Param("screeningId", ParseUUIDPipe) screeningId: string) {
    return this.svc.verifyScreening(screeningId);
  }

  @Post("screenings/:screeningId/referral")
  @RequirePermission("outreach:screen")
  linkReferral(
    @Param("screeningId", ParseUUIDPipe) screeningId: string,
    @Body() dto: { referral_id: string },
  ) {
    return this.svc.linkReferral(screeningId, dto?.referral_id);
  }

  // ── offline batch upload ──────────────────────────────────────────────────
  @Post("sessions/:sessionId/sync")
  @RequirePermission("outreach:sync")
  syncSession(
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Body() dto: { items: FieldScreeningInput[] },
  ) {
    return this.svc.syncSession(sessionId, dto?.items);
  }
}
