/**
 * Patient duplicate reconciliation endpoints.
 *
 * Every route requires `patient:merge`. The write routes also carry the clinical
 * decorators the endpoint-tier matrix demands of a CLINICAL write
 * (`@RequireHcmPractitioner`, `@RequiresClinicalSafety`) rather than being
 * exempted for being "administrative" — merging two records changes which chart
 * a clinician opens, so it is a clinical act.
 *
 * Base path `api/patients/merge` is deliberately distinct from `api/patients/:id`
 * so no route can be shadowed by the `:id` handler.
 */
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { PatientMergeService, MergeStatus } from "./patient-merge.service";
import {
  ProposeMergeDto,
  ReviewMergeDto,
  RevertMergeDto,
} from "./dto/patient-merge.dto";
import { JwtAuthGuard } from "../auth/guards/jwt.guard";
import { RequirePermission } from "../../common/security/require-permission.decorator";
import { PermissionsGuard } from "../../common/security/permissions.guard";
import { RequireHcmPractitioner } from "../../integrations/beyu/guards/hcm-authorization.guard";
import { RequiresClinicalSafety } from "../../common/security/clinical-safety.guard";

@ApiTags("patients")
@ApiBearerAuth("access-token")
@Controller("api/patients/merge")
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class PatientMergeController {
  constructor(private readonly service: PatientMergeService) {}

  @Get("proposals")
  @RequirePermission("patient:merge")
  @ApiOperation({ summary: "List duplicate-reconciliation proposals" })
  list(@Query("status") status?: MergeStatus) {
    return this.service.list(status);
  }

  @Get("proposals/:proposalId")
  @RequirePermission("patient:merge")
  @ApiOperation({ summary: "Get one proposal with its review state" })
  get(@Param("proposalId") proposalId: string) {
    return this.service.get(proposalId);
  }

  @Post("proposals")
  @RequirePermission("patient:merge")
  @RequireHcmPractitioner("patient.merge", { scope: ["patient:merge"] })
  @RequiresClinicalSafety("general")
  @ApiOperation({
    summary: "Propose merging a duplicate patient into a survivor",
  })
  propose(@Body() dto: ProposeMergeDto) {
    return this.service.propose(dto);
  }

  @Post("proposals/:proposalId/review")
  @RequirePermission("patient:merge")
  @RequireHcmPractitioner("patient.merge", { scope: ["patient:merge"] })
  @RequiresClinicalSafety("general")
  @ApiOperation({ summary: "Approve or reject a proposal (four-eyes)" })
  review(@Param("proposalId") proposalId: string, @Body() dto: ReviewMergeDto) {
    return this.service.review(proposalId, dto.decision, dto.note);
  }

  @Post("proposals/:proposalId/execute")
  @RequirePermission("patient:merge")
  @RequireHcmPractitioner("patient.merge", { scope: ["patient:merge"] })
  @RequiresClinicalSafety("general")
  @ApiOperation({ summary: "Execute an approved merge" })
  execute(@Param("proposalId") proposalId: string) {
    return this.service.execute(proposalId);
  }

  @Post("proposals/:proposalId/revert")
  @RequirePermission("patient:merge")
  @RequireHcmPractitioner("patient.merge", { scope: ["patient:merge"] })
  @RequiresClinicalSafety("general")
  @ApiOperation({ summary: "Revert a merge, restoring the duplicate record" })
  revert(@Param("proposalId") proposalId: string, @Body() dto: RevertMergeDto) {
    return this.service.revert(proposalId, dto.reason);
  }
}
