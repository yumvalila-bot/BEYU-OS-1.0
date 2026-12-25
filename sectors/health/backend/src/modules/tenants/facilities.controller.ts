import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../auth/guards/jwt.guard";
import { PermissionsGuard } from "../../common/security/permissions.guard";
import { RequirePermission } from "../../common/security/require-permission.decorator";
import { FacilitiesService } from "./facilities.service";

@ApiTags("facilities")
@ApiBearerAuth("access-token")
@Controller("api/facilities")
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class FacilitiesController {
  constructor(private readonly service: FacilitiesService) {}
  @Get() list() {
    return this.service.list();
  }
  @Post(":id/memberships")
  @RequirePermission("tenant:admin")
  assign(
    @Param("id") id: string,
    @Body() body: { global_user_id: string; status?: string },
  ) {
    return this.service.assign(id, body.global_user_id, body.status);
  }
  @Patch(":id/memberships/:userId")
  @RequirePermission("tenant:admin")
  update(
    @Param("id") id: string,
    @Param("userId") user: string,
    @Body() body: { status: string },
  ) {
    return this.service.assign(id, user, body.status);
  }
}
