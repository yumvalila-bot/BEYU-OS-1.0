import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module";
import { AuthModule } from "../auth/auth.module";
import { AuditModule } from "../audit/audit.module";
import { FacilitiesController } from "./facilities.controller";
import { FacilitiesRepository } from "./facilities.repository";
import { FacilitiesService } from "./facilities.service";

@Module({
  imports: [IdentityModule, AuthModule, AuditModule],
  controllers: [FacilitiesController],
  providers: [FacilitiesRepository, FacilitiesService],
  exports: [FacilitiesService],
})
export class TenantsModule {}
