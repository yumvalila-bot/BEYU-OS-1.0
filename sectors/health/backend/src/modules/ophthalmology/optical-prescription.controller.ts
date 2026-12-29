import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../auth/guards/jwt.guard";
import { PermissionsGuard } from "../../common/security/permissions.guard";
import { RequirePermission } from "../../common/security/require-permission.decorator";
import { RequiresClinicalSafety } from "../../common/security/clinical-safety.guard";
import { RequireHcmPractitioner } from "../../integrations/beyu/guards/hcm-authorization.guard";
import { RequiresConsent } from "../../common/security/consent.guard";
import { OpticalPrescriptionService } from "./optical-prescription.service";

@ApiTags("ophthalmology")
@ApiBearerAuth("access-token")
@Controller("api/optical-prescriptions")
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class OpticalPrescriptionController {
  constructor(private readonly service: OpticalPrescriptionService) {}
  @Get()
  @RequirePermission("phi:read")
  @RequiresConsent("clinical:read", "optical_prescription")
  list(@Query("patient_id") patientId: string) {
    return this.service.list(patientId);
  }
  @Get("devices") @RequirePermission("inventory:read") devices() {
    return this.service.listDevices();
  }
  @Get(":id")
  @RequirePermission("phi:read")
  @RequiresConsent("clinical:read", "optical_prescription")
  get(@Param("id") id: string, @Query("patient_id") patientId: string) {
    return this.service.get(id, patientId);
  }
  @Post()
  @RequirePermission("rx:write")
  @RequireHcmPractitioner("optical.prescription.create", {
    scope: ["rx:prescribe", "clinical:write"],
  })
  @RequiresClinicalSafety("general")
  create(@Body() input: Record<string, unknown>) {
    return this.service.create(input);
  }
  @Post(":id/review")
  @RequirePermission("rx:write")
  @RequireHcmPractitioner("optical.prescription.review", {
    scope: ["rx:prescribe", "clinical:write"],
  })
  @RequiresClinicalSafety("general")
  review(@Param("id") id: string) {
    return this.service.review(id);
  }
  @Post(":id/sign")
  @RequirePermission("note:sign")
  @RequireHcmPractitioner("ophthalmology.sign", {
    scope: ["ophthalmology:sign", "note:sign"],
  })
  @RequiresClinicalSafety("ophthalmology")
  sign(@Param("id") id: string) {
    return this.service.sign(id);
  }
  @Get("dispenses/patient")
  @RequirePermission("phi:read")
  @RequiresConsent("clinical:read", "optical_dispensing")
  listDispenses(@Query("patient_id") patientId: string) {
    return this.service.listDispenses(patientId);
  }
  @Post(":id/dispense")
  @RequirePermission("rx:dispense")
  @RequireHcmPractitioner("ophthalmology.dispense", {
    scope: ["optical:dispense"],
  })
  @RequiresClinicalSafety("ophthalmology")
  @RequiresConsent("clinical:write", "optical_dispensing")
  dispense(@Param("id") id: string, @Body() input: Record<string, unknown>) {
    return this.service.dispense(id, input);
  }
  @Post(":id/issue")
  @RequirePermission("rx:write")
  @RequireHcmPractitioner("optical.prescription.issue", {
    scope: ["rx:prescribe", "clinical:write"],
  })
  @RequiresClinicalSafety("general")
  issue(@Param("id") id: string) {
    return this.service.issue(id);
  }
  @Post(":id/expire")
  @RequirePermission("rx:write")
  @RequireHcmPractitioner("optical.prescription.expire", {
    scope: ["rx:prescribe", "clinical:write"],
  })
  @RequiresClinicalSafety("general")
  expire(@Param("id") id: string) {
    return this.service.expire(id);
  }
  @Post(":id/cancel")
  @RequirePermission("rx:write")
  @RequireHcmPractitioner("optical.prescription.cancel", {
    scope: ["rx:prescribe", "clinical:write"],
  })
  @RequiresClinicalSafety("general")
  cancel(@Param("id") id: string, @Body() input: { reason: string }) {
    return this.service.cancel(id, input.reason);
  }
  @Post(":id/amend")
  @RequirePermission("rx:write")
  @RequireHcmPractitioner("optical.prescription.amend", {
    scope: ["rx:prescribe", "clinical:write"],
  })
  @RequiresClinicalSafety("general")
  amend(@Param("id") id: string, @Body() input: Record<string, unknown>) {
    return this.service.amend(id, input);
  }
}
