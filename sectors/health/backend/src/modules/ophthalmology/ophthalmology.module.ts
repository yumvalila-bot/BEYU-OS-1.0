import { Module } from "@nestjs/common";
import { OphthalmologyController } from "./ophthalmology.controller";
import { OphthalmologyService } from "./ophthalmology.service";
import { OphthalmologyRepository } from "./ophthalmology.repository";
import { IdentityModule } from "../identity/identity.module";
import { AuthModule } from "../auth/auth.module";
import { AuditModule } from "../audit/audit.module";
import { RecordsModule } from "../records/records.module";
import { OpticalPrescriptionController } from "./optical-prescription.controller";
import { OpticalPrescriptionService } from "./optical-prescription.service";
import { OpticalPrescriptionRepository } from "./optical-prescription.repository";
import { BeyuIntegrationModule } from "../../integrations/beyu/beyu.module";
@Module({
  imports: [
    IdentityModule,
    AuthModule,
    AuditModule,
    RecordsModule,
    BeyuIntegrationModule,
  ],
  controllers: [OphthalmologyController, OpticalPrescriptionController],
  providers: [
    OphthalmologyService,
    OphthalmologyRepository,
    OpticalPrescriptionService,
    OpticalPrescriptionRepository,
  ],
  exports: [
    OphthalmologyService,
    OphthalmologyRepository,
    OpticalPrescriptionService,
    OpticalPrescriptionRepository,
  ],
})
export class OphthalmologyModule {}
