import { Module } from "@nestjs/common";
import { PatientsController } from "./patients.controller";
import { PatientMergeController } from "./patient-merge.controller";
import { PatientsService } from "./patients.service";
import { PatientMergeService } from "./patient-merge.service";
import { PatientRepository } from "./patient.repository";
import { IdentityModule } from "../identity/identity.module";
import { AuthModule } from "../auth/auth.module";

@Module({
  imports: [IdentityModule, AuthModule],
  controllers: [PatientsController, PatientMergeController],
  providers: [PatientsService, PatientMergeService, PatientRepository],
  exports: [PatientsService, PatientMergeService, PatientRepository],
})
export class PatientsModule {}
