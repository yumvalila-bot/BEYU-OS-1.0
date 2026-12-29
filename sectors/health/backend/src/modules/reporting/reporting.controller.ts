import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Param,
  UseGuards,
} from "@nestjs/common";
import { ReportingService } from "./reporting.service";
import { PermissionsGuard } from "../../common/security/permissions.guard";
import { RequirePermission } from "../../common/security/require-permission.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt.guard";
import { MtuhaWorkflow } from "../mtuha/mtuha.contract";

@Controller(["reporting", "api/reporting"])
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ReportingController {
  constructor(private readonly svc: ReportingService) {}

  @Get("mtuha")
  @RequirePermission("report:read")
  generate(
    @Query("period_start") start: string,
    @Query("period_end") end: string,
    @Query("facility_id") facility?: string,
    @Query("jurisdiction") jurisdiction?: string,
  ) {
    return this.svc.generatePeriodReport(start, end, {
      facility_id: facility,
      jurisdiction,
    });
  }
  @Get("mtuha/submissions")
  @RequirePermission("report:read")
  list(@Query("period_start") start: string, @Query("period_end") end: string) {
    return this.svc.listReports(start, end);
  }
  @Post("mtuha/mark-submitted")
  @RequirePermission("report:submit")
  markSubmitted(@Body() body: any) {
    return this.svc.markSubmitted(body);
  }
  @Post("mtuha/snapshots")
  @RequirePermission("report:submit")
  snapshot(
    @Body()
    body: {
      period_start: string;
      period_end: string;
      facility_id?: string;
      jurisdiction?: string;
    },
  ) {
    return this.svc.createSnapshot(body);
  }
  @Get("mtuha/snapshots/:id")
  @RequirePermission("report:read")
  getSnapshot(@Param("id") id: string) {
    return this.svc.getSnapshot(id);
  }
  @Post("mtuha/snapshots/:id/transition")
  @RequirePermission("report:submit")
  transition(
    @Param("id") id: string,
    @Body() body: { to: MtuhaWorkflow; file_ref?: string },
  ) {
    return this.svc.transitionSnapshot(id, body.to, body);
  }
  @Post("mtuha/snapshots/:id/amend")
  @RequirePermission("report:submit")
  amend(@Param("id") id: string, @Body() body: { reason: string }) {
    return this.svc.amendSnapshot(id, body.reason);
  }
  @Get("mtuha/catalogue")
  @RequirePermission("report:read")
  catalogue(@Query("jurisdiction") jurisdiction?: string) {
    return this.svc.catalogue(jurisdiction);
  }
  @Post("mtuha/catalogue")
  @RequirePermission("tenant:admin")
  registerCatalogue(@Body() body: Record<string, unknown>) {
    return this.svc.registerCatalogue(body);
  }
}
